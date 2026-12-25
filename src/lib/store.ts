import { EventEmitter } from "node:events";
import IORedis from "ioredis";
import { Redis as UpstashRedis } from "@upstash/redis";
import {
  MAX_PIN_ATTEMPTS,
  type AllowedMimeType,
  type AllowedTtlSeconds,
  type PublicSessionMeta,
  type SenderSessionSnapshot,
  type SessionRecord,
  type SessionStatus,
  type SseReceiverEvent,
  type SseSenderEvent,
  type WipeReason,
} from "./types";
import {
  generateOpaqueToken,
  generateSessionId,
  saltAndHashPinDigest,
  sha256Hex,
  verifyOpaqueToken,
  verifyPinDigest,
} from "./server-crypto";

const META_KEY_PREFIX = "printdrop:meta:";
const BLOB_KEY_PREFIX = "printdrop:blob:";
const POST_CONSUME_RETENTION_SECONDS = 15 * 60; // keep status timeline alive briefly after consume/wipe

interface MemoryStoreState {
  meta: Map<string, SessionRecord>;
  blobs: Map<string, Uint8Array>;
  timers: Map<string, NodeJS.Timeout>;
  emitter: EventEmitter;
}

const globalForPrintDrop = globalThis as typeof globalThis & {
  __printDropMemoryStore?: MemoryStoreState;
  __printDropTcpRedis?: IORedis | null;
  __printDropUpstashRedis?: UpstashRedis | null;
};

function getMemoryStore(): MemoryStoreState {
  if (!globalForPrintDrop.__printDropMemoryStore) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalForPrintDrop.__printDropMemoryStore = {
      meta: new Map(),
      blobs: new Map(),
      timers: new Map(),
      emitter,
    };
  }
  return globalForPrintDrop.__printDropMemoryStore;
}

function getTcpRedis(): IORedis | null {
  if (globalForPrintDrop.__printDropTcpRedis !== undefined) {
    return globalForPrintDrop.__printDropTcpRedis;
  }
  const redisUrl = process.env.REDIS_URL?.trim();
  if (redisUrl) {
    const client = new IORedis(redisUrl, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    });
    client.on("error", (err) => {
      console.error("[redis] connection error:", err.message);
    });
    globalForPrintDrop.__printDropTcpRedis = client;
  } else {
    globalForPrintDrop.__printDropTcpRedis = null;
  }
  return globalForPrintDrop.__printDropTcpRedis;
}

function getUpstashRedis(): UpstashRedis | null {
  if (getTcpRedis()) return null;
  if (globalForPrintDrop.__printDropUpstashRedis !== undefined) {
    return globalForPrintDrop.__printDropUpstashRedis;
  }
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) {
    globalForPrintDrop.__printDropUpstashRedis = new UpstashRedis({ url, token });
  } else {
    globalForPrintDrop.__printDropUpstashRedis = null;
  }
  return globalForPrintDrop.__printDropUpstashRedis;
}

export function getStorageMode(): "redis" | "memory" {
  if (getTcpRedis() || getUpstashRedis()) return "redis";
  return "memory";
}

export async function pingStorage(): Promise<boolean> {
  try {
    const tcp = getTcpRedis();
    if (tcp) {
      const pong = await tcp.ping();
      return pong === "PONG";
    }
    const upstash = getUpstashRedis();
    if (upstash) {
      const pong = await upstash.ping();
      return pong === "PONG";
    }
    return true;
  } catch (err) {
    console.error("[pingStorage] failed:", err);
    return false;
  }
}

function clearTimer(id: string): void {
  const store = getMemoryStore();
  const existing = store.timers.get(id);
  if (existing) {
    clearTimeout(existing);
    store.timers.delete(id);
  }
}

function zeroAndDeleteMemoryBlob(id: string): Uint8Array | null {
  const store = getMemoryStore();
  const buf = store.blobs.get(id);
  if (!buf) return null;
  store.blobs.delete(id);
  return buf;
}

function wipeMemoryBlobImmediately(id: string): void {
  const buf = zeroAndDeleteMemoryBlob(id);
  if (buf && buf.byteLength > 0) {
    buf.fill(0);
  }
}

function toSenderSnapshot(record: SessionRecord): SenderSessionSnapshot {
  return {
    id: record.id,
    status: record.status,
    mimeType: record.mimeType,
    ttlSeconds: record.ttlSeconds,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    hasPin: record.hasPin,
    hasWatermark: record.hasWatermark,
    ciphertextSize: record.ciphertextSize,
    ciphertextConsumed: record.ciphertextConsumed,
    wipeReason: record.wipeReason,
    failedPinAttempts: record.failedPinAttempts,
    timeline: record.timeline,
    storageMode: getStorageMode(),
  };
}

function senderChannel(id: string): string {
  return `sender:${id}`;
}

function receiverChannel(id: string): string {
  return `receiver:${id}`;
}

function emitSenderEvent(record: SessionRecord, type: SseSenderEvent["type"]): void {
  const store = getMemoryStore();
  const event: SseSenderEvent = {
    type,
    session: toSenderSnapshot(record),
    at: Date.now(),
  };
  store.emitter.emit(senderChannel(record.id), event);
}

function emitReceiverKill(id: string, status: SessionStatus, reason: WipeReason | null): void {
  const store = getMemoryStore();
  const event: SseReceiverEvent = {
    type: "kill",
    status,
    reason,
    at: Date.now(),
  };
  store.emitter.emit(receiverChannel(id), event);
}

export function subscribeSenderEvents(
  id: string,
  listener: (event: SseSenderEvent) => void
): () => void {
  const store = getMemoryStore();
  const ch = senderChannel(id);
  store.emitter.on(ch, listener);
  return () => {
    store.emitter.off(ch, listener);
  };
}

export function subscribeReceiverEvents(
  id: string,
  listener: (event: SseReceiverEvent) => void
): () => void {
  const store = getMemoryStore();
  const ch = receiverChannel(id);
  store.emitter.on(ch, listener);
  return () => {
    store.emitter.off(ch, listener);
  };
}

function scheduleMemoryExpiry(id: string, delayMs: number, isCleanupOnly = false): void {
  clearTimer(id);
  const store = getMemoryStore();
  const safeDelay = Math.max(100, delayMs);

  const timer = setTimeout(() => {
    store.timers.delete(id);
    if (isCleanupOnly) {
      wipeMemoryBlobImmediately(id);
      store.meta.delete(id);
      return;
    }

    const record = store.meta.get(id);
    if (!record) return;

    wipeMemoryBlobImmediately(id);
    if (
      record.status === "UPLOADED" ||
      record.status === "LINK_OPENED" ||
      record.status === "PRINT_TRIGGERED"
    ) {
      const now = Date.now();
      record.ciphertextConsumed = true;
      record.status = record.status === "UPLOADED" ? "EXPIRED" : "WIPED";
      record.wipeReason = "EXPIRED";
      record.timeline.push({
        status: record.status,
        at: now,
        note: "TTL expired — encrypted payload purged automatically.",
      });
      store.meta.set(id, record);
      emitSenderEvent(record, record.status === "EXPIRED" ? "expired" : "wiped");
      emitReceiverKill(id, record.status, "EXPIRED");
    }

    scheduleMemoryExpiry(id, POST_CONSUME_RETENTION_SECONDS * 1000, true);
  }, safeDelay);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
  store.timers.set(id, timer);
}

async function readMeta(id: string): Promise<SessionRecord | null> {
  const tcp = getTcpRedis();
  if (tcp) {
    const raw = await tcp.get(`${META_KEY_PREFIX}${id}`);
    return raw ? (JSON.parse(raw) as SessionRecord) : null;
  }
  const upstash = getUpstashRedis();
  if (upstash) {
    const raw = await upstash.get<SessionRecord>(`${META_KEY_PREFIX}${id}`);
    return raw ?? null;
  }
  const store = getMemoryStore();
  return store.meta.get(id) ?? null;
}

async function writeMeta(record: SessionRecord, ttlSeconds: number): Promise<void> {
  const safeTtl = Math.max(1, Math.ceil(ttlSeconds));
  const tcp = getTcpRedis();
  if (tcp) {
    await tcp.set(`${META_KEY_PREFIX}${record.id}`, JSON.stringify(record), "EX", safeTtl);
    return;
  }
  const upstash = getUpstashRedis();
  if (upstash) {
    await upstash.set(`${META_KEY_PREFIX}${record.id}`, record, { ex: safeTtl });
    return;
  }
  const store = getMemoryStore();
  store.meta.set(record.id, record);
}

async function deleteBlob(id: string): Promise<void> {
  const tcp = getTcpRedis();
  if (tcp) {
    await tcp.del(`${BLOB_KEY_PREFIX}${id}`);
    return;
  }
  const upstash = getUpstashRedis();
  if (upstash) {
    await upstash.del(`${BLOB_KEY_PREFIX}${id}`);
    return;
  }
  wipeMemoryBlobImmediately(id);
}

async function atomicGetDelBlob(id: string): Promise<Uint8Array | null> {
  const key = `${BLOB_KEY_PREFIX}${id}`;

  const tcp = getTcpRedis();
  if (tcp) {
    const buf = (await tcp.getdelBuffer(key)) as Buffer | null;
    if (!buf) return null;
    const copy = new Uint8Array(buf.byteLength);
    copy.set(buf);
    buf.fill(0);
    return copy;
  }

  const upstash = getUpstashRedis();
  if (upstash) {
    const base64Blob = await upstash.getdel<string>(key);
    if (!base64Blob) return null;
    const buf = Buffer.from(base64Blob, "base64");
    const copy = new Uint8Array(buf.byteLength);
    copy.set(buf);
    buf.fill(0);
    return copy;
  }

  const memBlob = zeroAndDeleteMemoryBlob(id);
  if (!memBlob) return null;
  const copy = new Uint8Array(memBlob.byteLength);
  copy.set(memBlob);
  memBlob.fill(0);
  return copy;
}

async function checkAndExpireIfNeeded(record: SessionRecord): Promise<SessionRecord> {
  const now = Date.now();
  if (
    now >= record.expiresAt &&
    (record.status === "UPLOADED" ||
      record.status === "LINK_OPENED" ||
      record.status === "PRINT_TRIGGERED")
  ) {
    await deleteBlob(record.id);
    record.ciphertextConsumed = true;
    record.status = record.status === "UPLOADED" ? "EXPIRED" : "WIPED";
    record.wipeReason = "EXPIRED";
    record.timeline.push({
      status: record.status,
      at: now,
      note: "TTL expired — encrypted payload purged automatically.",
    });
    await writeMeta(record, POST_CONSUME_RETENTION_SECONDS);
    emitSenderEvent(record, record.status === "EXPIRED" ? "expired" : "wiped");
    emitReceiverKill(record.id, record.status, "EXPIRED");
  }
  return record;
}

export interface CreateSessionInput {
  ciphertext: Uint8Array;
  iv: string;
  mimeType: AllowedMimeType;
  ttlSeconds: AllowedTtlSeconds;
  clientPinHash: string | null;
  hasWatermark: boolean;
}

export interface CreateSessionOutput {
  sessionId: string;
  senderToken: string;
  snapshot: SenderSessionSnapshot;
}

export async function createSession(input: CreateSessionInput): Promise<CreateSessionOutput> {
  const sessionId = generateSessionId();
  const senderToken = generateOpaqueToken();
  const now = Date.now();
  const expiresAt = now + input.ttlSeconds * 1000;

  const record: SessionRecord = {
    id: sessionId,
    mimeType: input.mimeType,
    ttlSeconds: input.ttlSeconds,
    createdAt: now,
    expiresAt,
    iv: input.iv,
    ciphertextSize: input.ciphertext.byteLength,
    hasPin: Boolean(input.clientPinHash),
    pinSaltHash: input.clientPinHash ? saltAndHashPinDigest(input.clientPinHash) : null,
    failedPinAttempts: 0,
    hasWatermark: input.hasWatermark,
    senderTokenHash: sha256Hex(senderToken),
    receiverTokenHash: null,
    status: "UPLOADED",
    wipeReason: null,
    ciphertextConsumed: false,
    timeline: [
      {
        status: "UPLOADED",
        at: now,
        note: `Encrypted ciphertext stored (${input.ttlSeconds / 60}m TTL). Key remains in URL hash.`,
      },
    ],
  };

  const tcp = getTcpRedis();
  const upstash = getUpstashRedis();
  if (tcp) {
    const rawBuf = Buffer.from(
      input.ciphertext.buffer,
      input.ciphertext.byteOffset,
      input.ciphertext.byteLength
    );
    await Promise.all([
      tcp.set(`${BLOB_KEY_PREFIX}${sessionId}`, rawBuf, "EX", input.ttlSeconds),
      tcp.set(
        `${META_KEY_PREFIX}${sessionId}`,
        JSON.stringify(record),
        "EX",
        input.ttlSeconds + POST_CONSUME_RETENTION_SECONDS
      ),
    ]);
    input.ciphertext.fill(0);
  } else if (upstash) {
    const base64Blob = Buffer.from(input.ciphertext).toString("base64");
    await Promise.all([
      upstash.set(`${BLOB_KEY_PREFIX}${sessionId}`, base64Blob, { ex: input.ttlSeconds }),
      upstash.set(`${META_KEY_PREFIX}${sessionId}`, record, {
        ex: input.ttlSeconds + POST_CONSUME_RETENTION_SECONDS,
      }),
    ]);
    input.ciphertext.fill(0);
  } else {
    const store = getMemoryStore();
    const ownedCopy = new Uint8Array(input.ciphertext.byteLength);
    ownedCopy.set(input.ciphertext);
    input.ciphertext.fill(0);

    store.blobs.set(sessionId, ownedCopy);
    store.meta.set(sessionId, record);
    scheduleMemoryExpiry(sessionId, input.ttlSeconds * 1000, false);
  }

  emitSenderEvent(record, "status");

  return {
    sessionId,
    senderToken,
    snapshot: toSenderSnapshot(record),
  };
}

export async function getPublicSessionMeta(id: string): Promise<PublicSessionMeta> {
  const existing = await readMeta(id);
  if (!existing) {
    return { exists: false, status: "NOT_FOUND" };
  }
  const record = await checkAndExpireIfNeeded(existing);
  const remainingSeconds = Math.max(0, Math.floor((record.expiresAt - Date.now()) / 1000));
  return {
    exists: true,
    status: record.status,
    mimeType: record.mimeType,
    hasPin: record.hasPin,
    hasWatermark: record.hasWatermark,
    expiresAt: record.expiresAt,
    remainingSeconds,
    wipeReason: record.wipeReason,
    maxPinAttempts: MAX_PIN_ATTEMPTS,
    failedPinAttempts: record.failedPinAttempts,
  };
}

export async function getSenderSnapshot(
  id: string,
  senderToken: string | null
): Promise<{ ok: true; snapshot: SenderSessionSnapshot } | { ok: false; status: 401 | 404 }> {
  const existing = await readMeta(id);
  if (!existing) return { ok: false, status: 404 };
  if (!verifyOpaqueToken(senderToken, existing.senderTokenHash)) {
    return { ok: false, status: 401 };
  }
  const record = await checkAndExpireIfNeeded(existing);
  return { ok: true, snapshot: toSenderSnapshot(record) };
}

export async function verifyReceiverToken(
  id: string,
  receiverToken: string | null
): Promise<boolean> {
  const existing = await readMeta(id);
  if (!existing || !existing.receiverTokenHash) return false;
  return verifyOpaqueToken(receiverToken, existing.receiverTokenHash);
}

export type ConsumeResult =
  | {
      ok: true;
      ciphertext: Uint8Array;
      iv: string;
      mimeType: AllowedMimeType;
      hasWatermark: boolean;
      receiverToken: string;
      expiresAt: number;
    }
  | {
      ok: false;
      code:
        | "NOT_FOUND"
        | "EXPIRED"
        | "ALREADY_CONSUMED"
        | "WIPED"
        | "PIN_REQUIRED"
        | "PIN_INVALID"
        | "PIN_LOCKOUT";
      remainingAttempts?: number;
      wipeReason?: WipeReason | null;
    };

export async function consumeSession(
  id: string,
  clientPinHash: string | null
): Promise<ConsumeResult> {
  const existing = await readMeta(id);
  if (!existing) {
    return { ok: false, code: "NOT_FOUND" };
  }

  const record = await checkAndExpireIfNeeded(existing);

  if (record.status === "EXPIRED") {
    return { ok: false, code: "EXPIRED", wipeReason: "EXPIRED" };
  }
  if (record.status === "WIPED") {
    return { ok: false, code: "WIPED", wipeReason: record.wipeReason };
  }
  if (record.ciphertextConsumed || record.status !== "UPLOADED") {
    return { ok: false, code: "ALREADY_CONSUMED" };
  }

  if (record.hasPin) {
    if (!clientPinHash) {
      return {
        ok: false,
        code: "PIN_REQUIRED",
        remainingAttempts: Math.max(0, MAX_PIN_ATTEMPTS - record.failedPinAttempts),
      };
    }

    const pinValid = verifyPinDigest(clientPinHash, record.pinSaltHash);
    if (!pinValid) {
      // Use atomic Redis INCR when available to block parallel-burst PIN races
      let attempts: number;
      const tcp = getTcpRedis();
      const upstash = getUpstashRedis();
      const pinKey = `printdrop:pinfail:${id}`;
      const pinTtl = Math.max(
        POST_CONSUME_RETENTION_SECONDS,
        Math.ceil((record.expiresAt - Date.now()) / 1000)
      );

      if (tcp) {
        attempts = await tcp.incr(pinKey);
        await tcp.expire(pinKey, pinTtl);
      } else if (upstash) {
        attempts = await upstash.incr(pinKey);
        await upstash.expire(pinKey, pinTtl);
      } else {
        attempts = record.failedPinAttempts + 1;
      }

      record.failedPinAttempts = attempts;
      const now = Date.now();
      if (attempts >= MAX_PIN_ATTEMPTS) {
        await deleteBlob(id);
        record.ciphertextConsumed = true;
        record.status = "WIPED";
        record.wipeReason = "PIN_LOCKOUT";
        record.timeline.push({
          status: "WIPED",
          at: now,
          note: `Destroyed after ${MAX_PIN_ATTEMPTS} invalid PIN attempts.`,
        });
        await writeMeta(record, POST_CONSUME_RETENTION_SECONDS);
        emitSenderEvent(record, "wiped");
        emitReceiverKill(id, "WIPED", "PIN_LOCKOUT");
        return { ok: false, code: "PIN_LOCKOUT", wipeReason: "PIN_LOCKOUT" };
      }

      await writeMeta(record, pinTtl);
      return {
        ok: false,
        code: "PIN_INVALID",
        remainingAttempts: Math.max(0, MAX_PIN_ATTEMPTS - attempts),
      };
    }
  }

  // Atomic one-time fetch & delete of ciphertext
  const ciphertextCopy = await atomicGetDelBlob(id);
  if (!ciphertextCopy) {
    record.ciphertextConsumed = true;
    await writeMeta(record, POST_CONSUME_RETENTION_SECONDS);
    return { ok: false, code: "ALREADY_CONSUMED" };
  }

  const receiverToken = generateOpaqueToken();
  const now = Date.now();
  record.ciphertextConsumed = true;
  record.receiverTokenHash = sha256Hex(receiverToken);
  record.status = "LINK_OPENED";
  record.timeline.push({
    status: "LINK_OPENED",
    at: now,
    note: "Shopkeeper unlocked document. Ciphertext purged from server storage.",
  });

  const keepAliveTtl = Math.max(
    POST_CONSUME_RETENTION_SECONDS,
    Math.ceil((record.expiresAt - now) / 1000)
  );
  await writeMeta(record, keepAliveTtl);
  emitSenderEvent(record, "status");

  return {
    ok: true,
    ciphertext: ciphertextCopy,
    iv: record.iv,
    mimeType: record.mimeType,
    hasWatermark: record.hasWatermark,
    receiverToken,
    expiresAt: record.expiresAt,
  };
}

export async function updateReceiverStatus(
  id: string,
  receiverToken: string | null,
  nextStatus: "PRINT_TRIGGERED" | "WIPED",
  reason?: WipeReason,
  customNote?: string
): Promise<{ ok: true; snapshot: SenderSessionSnapshot } | { ok: false; status: 401 | 404 | 409 }> {
  const existing = await readMeta(id);
  if (!existing) return { ok: false, status: 404 };
  if (!verifyOpaqueToken(receiverToken, existing.receiverTokenHash)) {
    return { ok: false, status: 401 };
  }

  const record = await checkAndExpireIfNeeded(existing);
  const now = Date.now();

  if (record.status === "WIPED" || record.status === "EXPIRED") {
    return { ok: true, snapshot: toSenderSnapshot(record) };
  }

  if (nextStatus === "PRINT_TRIGGERED") {
    const safeNote =
      typeof customNote === "string" && customNote.trim().length > 0
        ? customNote.trim().slice(0, 140)
        : "300-DPI canvases rendered in RAM. Print dialog invoked.";
    if (record.status === "LINK_OPENED") {
      record.status = "PRINT_TRIGGERED";
      record.timeline.push({
        status: "PRINT_TRIGGERED",
        at: now,
        note: safeNote,
      });
      await writeMeta(record, POST_CONSUME_RETENTION_SECONDS);
      emitSenderEvent(record, "status");
    }
    return { ok: true, snapshot: toSenderSnapshot(record) };
  }

  const finalReason: WipeReason = reason === "MANUAL_WIPE" ? "MANUAL_WIPE" : "PRINTED";
  await deleteBlob(id);
  if (getStorageMode() === "memory") {
    scheduleMemoryExpiry(id, POST_CONSUME_RETENTION_SECONDS * 1000, true);
  }
  record.ciphertextConsumed = true;
  record.status = "WIPED";
  record.wipeReason = finalReason;
  record.timeline.push({
    status: "WIPED",
    at: now,
    note:
      finalReason === "MANUAL_WIPE"
        ? "Receiver manually destroyed session & wiped RAM."
        : "Print complete — canvases cleared and memory buffers zeroed.",
  });
  await writeMeta(record, POST_CONSUME_RETENTION_SECONDS);
  emitSenderEvent(record, "wiped");
  emitReceiverKill(id, "WIPED", finalReason);
  return { ok: true, snapshot: toSenderSnapshot(record) };
}

export async function destroySessionBySender(
  id: string,
  senderToken: string | null
): Promise<{ ok: true; snapshot: SenderSessionSnapshot } | { ok: false; status: 401 | 404 }> {
  const existing = await readMeta(id);
  if (!existing) return { ok: false, status: 404 };
  if (!verifyOpaqueToken(senderToken, existing.senderTokenHash)) {
    return { ok: false, status: 401 };
  }

  await deleteBlob(id);
  if (getStorageMode() === "memory") {
    scheduleMemoryExpiry(id, POST_CONSUME_RETENTION_SECONDS * 1000, true);
  }

  const now = Date.now();
  existing.ciphertextConsumed = true;
  if (existing.status !== "WIPED") {
    existing.status = "WIPED";
    existing.wipeReason = "REMOTE_KILL";
    existing.timeline.push({
      status: "WIPED",
      at: now,
      note: "Remote kill switch activated by sender. Session destroyed immediately.",
    });
    await writeMeta(existing, POST_CONSUME_RETENTION_SECONDS);
  }

  emitSenderEvent(existing, "wiped");
  emitReceiverKill(id, "WIPED", existing.wipeReason ?? "REMOTE_KILL");

  return { ok: true, snapshot: toSenderSnapshot(existing) };
}
