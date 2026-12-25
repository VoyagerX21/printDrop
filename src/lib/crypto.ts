import type { AllowedMimeType, EncryptedEnvelopeMeta } from "./types";

const AES_ALGORITHM = "AES-GCM";
const AES_KEY_LENGTH = 256;
const IV_BYTE_LENGTH = 12;

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function zeroBuffer(buffer: Uint8Array | ArrayBuffer | null | undefined): void {
  if (!buffer) return;
  try {
    if (buffer instanceof Uint8Array) {
      if (buffer.byteLength > 0) buffer.fill(0);
    } else if (buffer.byteLength > 0) {
      new Uint8Array(buffer).fill(0);
    }
  } catch {
    // Buffer may already be detached after transfer to a Worker; safe to ignore.
  }
}

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      "Web Crypto API is unavailable. Please open PrintOnce over HTTPS or localhost."
    );
  }
  return subtle;
}

export async function generateEncryptionKey(): Promise<{
  key: CryptoKey;
  keyBase64Url: string;
}> {
  const subtle = getSubtle();
  const key = await subtle.generateKey(
    { name: AES_ALGORITHM, length: AES_KEY_LENGTH },
    true,
    ["encrypt", "decrypt"]
  );
  const raw = new Uint8Array(await subtle.exportKey("raw", key));
  try {
    return { key, keyBase64Url: bytesToBase64Url(raw) };
  } finally {
    zeroBuffer(raw);
  }
}

export async function importDecryptionKey(keyBase64Url: string): Promise<CryptoKey> {
  const subtle = getSubtle();
  const raw = base64UrlToBytes(keyBase64Url.trim());
  if (raw.byteLength !== 32) {
    zeroBuffer(raw);
    throw new Error("Invalid decryption key length in URL fragment.");
  }
  try {
    return await subtle.importKey(
      "raw",
      raw as BufferSource,
      { name: AES_ALGORITHM, length: AES_KEY_LENGTH },
      false,
      ["decrypt"]
    );
  } finally {
    zeroBuffer(raw);
  }
}

/**
 * Packs metadata + raw file bytes into a single binary envelope:
 *   [4-byte uint32 BE metaLength][UTF-8 JSON meta][raw file bytes]
 * Encrypts the entire envelope so even the watermark text stays zero-knowledge.
 */
export async function encryptDocumentEnvelope(
  fileBytes: Uint8Array,
  meta: EncryptedEnvelopeMeta,
  key: CryptoKey
): Promise<{ ciphertext: Uint8Array; ivBase64Url: string }> {
  const subtle = getSubtle();
  const encoder = new TextEncoder();
  const metaBytes = encoder.encode(JSON.stringify(meta));
  const envelope = new Uint8Array(4 + metaBytes.byteLength + fileBytes.byteLength);

  try {
    const view = new DataView(envelope.buffer, envelope.byteOffset, envelope.byteLength);
    view.setUint32(0, metaBytes.byteLength, false);
    envelope.set(metaBytes, 4);
    envelope.set(fileBytes, 4 + metaBytes.byteLength);

    const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTE_LENGTH));
    const encrypted = await subtle.encrypt(
      { name: AES_ALGORITHM, iv: iv as BufferSource },
      key,
      envelope as BufferSource
    );

    const ivBase64Url = bytesToBase64Url(iv);
    zeroBuffer(iv);
    return {
      ciphertext: new Uint8Array(encrypted),
      ivBase64Url,
    };
  } finally {
    zeroBuffer(metaBytes);
    zeroBuffer(envelope);
  }
}

export async function decryptDocumentEnvelope(
  ciphertext: ArrayBuffer | Uint8Array,
  ivBase64Url: string,
  key: CryptoKey
): Promise<{ meta: EncryptedEnvelopeMeta; fileBytes: Uint8Array }> {
  const subtle = getSubtle();
  const iv = base64UrlToBytes(ivBase64Url);
  if (iv.byteLength !== IV_BYTE_LENGTH) {
    zeroBuffer(iv);
    throw new Error("Invalid initialization vector.");
  }

  let decryptedBuffer: ArrayBuffer | null = null;
  try {
    const cipherSource =
      ciphertext instanceof Uint8Array
        ? (ciphertext as BufferSource)
        : (new Uint8Array(ciphertext) as BufferSource);

    decryptedBuffer = await subtle.decrypt(
      { name: AES_ALGORITHM, iv: iv as BufferSource },
      key,
      cipherSource
    );

    const envelope = new Uint8Array(decryptedBuffer);
    if (envelope.byteLength < 4) {
      throw new Error("Corrupted document envelope.");
    }

    const view = new DataView(envelope.buffer, envelope.byteOffset, envelope.byteLength);
    const metaLength = view.getUint32(0, false);
    if (metaLength <= 0 || 4 + metaLength > envelope.byteLength) {
      throw new Error("Invalid document envelope header.");
    }

    const metaSlice = envelope.subarray(4, 4 + metaLength);
    const decoder = new TextDecoder();
    const parsed = JSON.parse(decoder.decode(metaSlice)) as EncryptedEnvelopeMeta;

    // Copy file bytes into an owned Uint8Array so caller can zero the envelope safely.
    const fileSlice = envelope.subarray(4 + metaLength);
    const fileBytes = new Uint8Array(fileSlice.byteLength);
    fileBytes.set(fileSlice);

    return {
      meta: {
        mimeType: parsed.mimeType as AllowedMimeType,
        watermarkText:
          typeof parsed.watermarkText === "string" && parsed.watermarkText.trim().length > 0
            ? parsed.watermarkText.trim()
            : null,
        fileSize: parsed.fileSize,
        createdAt: parsed.createdAt,
      },
      fileBytes,
    };
  } finally {
    zeroBuffer(iv);
    zeroBuffer(decryptedBuffer);
  }
}

/**
 * Computes a domain-separated SHA-256 hex digest of a 4-digit PIN in the browser
 * so the raw PIN string never crosses the wire. Server adds per-session scrypt salting.
 */
export async function hashPinClient(pin: string): Promise<string> {
  const normalized = pin.trim();
  if (!/^\d{4}$/.test(normalized)) {
    throw new Error("PIN must be exactly 4 digits.");
  }
  const subtle = getSubtle();
  const encoded = new TextEncoder().encode(`printonce:v1:pin:${normalized}`);
  const digest = await subtle.digest("SHA-256", encoded);
  zeroBuffer(encoded);
  const hashBytes = new Uint8Array(digest);
  return Array.from(hashBytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
