export type SessionStatus =
  | "UPLOADED"
  | "LINK_OPENED"
  | "PRINT_TRIGGERED"
  | "WIPED"
  | "EXPIRED";

export type WipeReason =
  | "PRINTED"
  | "REMOTE_KILL"
  | "EXPIRED"
  | "PIN_LOCKOUT"
  | "MANUAL_WIPE";

export type AllowedMimeType = "application/pdf" | "image/jpeg" | "image/png";

export type AllowedTtlSeconds = 300 | 600 | 1800;

export const ALLOWED_MIME_TYPES: readonly AllowedMimeType[] = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

export const ALLOWED_TTL_SECONDS: readonly AllowedTtlSeconds[] = [
  300, 600, 1800,
] as const;

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_PIN_ATTEMPTS = 5;

export interface SessionTimelineEntry {
  status: SessionStatus;
  at: number;
  note?: string;
}

export interface SessionRecord {
  id: string;
  mimeType: AllowedMimeType;
  ttlSeconds: AllowedTtlSeconds;
  createdAt: number;
  expiresAt: number;
  iv: string; // base64url 12-byte GCM IV
  ciphertextSize: number;
  hasPin: boolean;
  pinSaltHash: string | null; // "saltHex:scryptHashHex"
  failedPinAttempts: number;
  hasWatermark: boolean;
  senderTokenHash: string; // SHA-256 hex
  receiverTokenHash: string | null; // SHA-256 hex, issued on consume
  status: SessionStatus;
  wipeReason: WipeReason | null;
  timeline: SessionTimelineEntry[];
  ciphertextConsumed: boolean;
}

export interface PublicSessionMeta {
  exists: boolean;
  status: SessionStatus | "NOT_FOUND";
  mimeType?: AllowedMimeType;
  hasPin?: boolean;
  hasWatermark?: boolean;
  expiresAt?: number;
  remainingSeconds?: number;
  wipeReason?: WipeReason | null;
  maxPinAttempts?: number;
  failedPinAttempts?: number;
}

export interface SenderSessionSnapshot {
  id: string;
  status: SessionStatus;
  mimeType: AllowedMimeType;
  ttlSeconds: AllowedTtlSeconds;
  createdAt: number;
  expiresAt: number;
  hasPin: boolean;
  hasWatermark: boolean;
  ciphertextSize: number;
  ciphertextConsumed: boolean;
  wipeReason: WipeReason | null;
  failedPinAttempts: number;
  timeline: SessionTimelineEntry[];
  storageMode: "redis" | "memory";
}

export interface EncryptedEnvelopeMeta {
  mimeType: AllowedMimeType;
  watermarkText: string | null;
  fileSize: number;
  createdAt: number;
}

export interface SseSenderEvent {
  type: "snapshot" | "status" | "wiped" | "expired";
  session: SenderSessionSnapshot;
  at: number;
}

export interface SseReceiverEvent {
  type: "connected" | "kill";
  status: SessionStatus;
  reason: WipeReason | null;
  at: number;
}

export function isAllowedMimeType(value: string): value is AllowedMimeType {
  return (ALLOWED_MIME_TYPES as readonly string[]).includes(value);
}

export function isAllowedTtlSeconds(value: number): value is AllowedTtlSeconds {
  return (ALLOWED_TTL_SECONDS as readonly number[]).includes(value);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatCountdown(remainingSeconds: number): string {
  const clamped = Math.max(0, Math.floor(remainingSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
