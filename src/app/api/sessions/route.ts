import { NextRequest, NextResponse } from "next/server";
import { createSession } from "@/lib/store";
import { isValidSha256Hex } from "@/lib/server-crypto";
import { NO_STORE_HEADERS } from "@/lib/server-http";
import {
  isAllowedMimeType,
  isAllowedTtlSeconds,
  MAX_FILE_SIZE_BYTES,
} from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CIPHERTEXT_BYTES = MAX_FILE_SIZE_BYTES + 64 * 1024; // envelope + AES-GCM tag headroom

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const payloadField = formData.get("payload");
    const ivField = formData.get("iv");
    const mimeField = formData.get("mimeType");
    const ttlField = formData.get("ttlSeconds");
    const pinHashField = formData.get("pinHash");
    const hasWatermarkField = formData.get("hasWatermark");

    if (!(payloadField instanceof Blob) || payloadField.size === 0) {
      return NextResponse.json(
        { error: "Missing encrypted payload." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (payloadField.size > MAX_CIPHERTEXT_BYTES) {
      return NextResponse.json(
        { error: "Encrypted document exceeds the 15 MB limit." },
        { status: 413, headers: NO_STORE_HEADERS }
      );
    }

    const iv = typeof ivField === "string" ? ivField.trim() : "";
    // 12 bytes encoded in base64url is 16 chars
    if (!/^[A-Za-z0-9_-]{16}$/.test(iv)) {
      return NextResponse.json(
        { error: "Invalid initialization vector." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const mimeType = typeof mimeField === "string" ? mimeField.trim() : "";
    if (!isAllowedMimeType(mimeType)) {
      return NextResponse.json(
        { error: "Unsupported document type. Allowed: PDF, JPG, PNG." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const ttlNum = Number(ttlField);
    if (!isAllowedTtlSeconds(ttlNum)) {
      return NextResponse.json(
        { error: "Invalid TTL. Allowed: 300, 600, or 1800 seconds." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    let clientPinHash: string | null = null;
    if (typeof pinHashField === "string" && pinHashField.trim().length > 0) {
      const trimmed = pinHashField.trim();
      if (!isValidSha256Hex(trimmed)) {
        return NextResponse.json(
          { error: "Invalid PIN digest format." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      clientPinHash = trimmed;
    }

    const hasWatermark = hasWatermarkField === "true";

    const arrayBuf = await payloadField.arrayBuffer();
    const ciphertext = new Uint8Array(arrayBuf);

    const { sessionId, senderToken, snapshot } = await createSession({
      ciphertext,
      iv,
      mimeType,
      ttlSeconds: ttlNum,
      clientPinHash,
      hasWatermark,
    });

    return NextResponse.json(
      {
        sessionId,
        senderToken,
        expiresAt: snapshot.expiresAt,
        ttlSeconds: snapshot.ttlSeconds,
        hasPin: snapshot.hasPin,
        hasWatermark: snapshot.hasWatermark,
        mimeType: snapshot.mimeType,
        storageMode: snapshot.storageMode,
      },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("[POST /api/sessions]", err);
    return NextResponse.json(
      { error: "Failed to store encrypted print session." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
