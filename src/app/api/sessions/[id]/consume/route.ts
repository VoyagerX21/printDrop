import { NextRequest, NextResponse } from "next/server";
import { consumeSession } from "@/lib/store";
import { isValidSha256Hex } from "@/lib/server-crypto";
import { NO_STORE_HEADERS } from "@/lib/server-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;

  let clientPinHash: string | null = null;
  try {
    const text = await req.text();
    if (text.trim().length > 0) {
      const parsed = JSON.parse(text) as { pinHash?: unknown };
      if (typeof parsed.pinHash === "string" && parsed.pinHash.trim().length > 0) {
        if (!isValidSha256Hex(parsed.pinHash.trim())) {
          return NextResponse.json(
            { error: "Invalid PIN digest.", code: "PIN_INVALID" },
            { status: 400, headers: NO_STORE_HEADERS }
          );
        }
        clientPinHash = parsed.pinHash.trim();
      }
    }
  } catch {
    return NextResponse.json(
      { error: "Malformed request body." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const result = await consumeSession(id, clientPinHash);

  if (!result.ok) {
    switch (result.code) {
      case "NOT_FOUND":
        return NextResponse.json(
          { error: "This print session does not exist or has been purged.", code: result.code },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      case "EXPIRED":
        return NextResponse.json(
          { error: "This print link has expired and the document was destroyed.", code: result.code },
          { status: 410, headers: NO_STORE_HEADERS }
        );
      case "WIPED":
        return NextResponse.json(
          {
            error: "This print session was destroyed by the sender or already printed.",
            code: result.code,
            wipeReason: result.wipeReason,
          },
          { status: 410, headers: NO_STORE_HEADERS }
        );
      case "ALREADY_CONSUMED":
        return NextResponse.json(
          {
            error: "This one-time print link has already been unlocked and purged from the server.",
            code: result.code,
          },
          { status: 410, headers: NO_STORE_HEADERS }
        );
      case "PIN_REQUIRED":
        return NextResponse.json(
          {
            error: "A 4-digit verbal PIN is required to unlock this document.",
            code: result.code,
            remainingAttempts: result.remainingAttempts,
          },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      case "PIN_INVALID":
        return NextResponse.json(
          {
            error: `Incorrect PIN. ${result.remainingAttempts ?? 0} attempt(s) remaining before auto-destruction.`,
            code: result.code,
            remainingAttempts: result.remainingAttempts,
          },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      case "PIN_LOCKOUT":
        return NextResponse.json(
          {
            error: "Too many incorrect PIN attempts. The document has been permanently destroyed.",
            code: result.code,
          },
          { status: 423, headers: NO_STORE_HEADERS }
        );
    }
  }

  // Copy to an owned ArrayBuffer for NextResponse body, then zero server copy
  const bodyCopy = new ArrayBuffer(result.ciphertext.byteLength);
  new Uint8Array(bodyCopy).set(result.ciphertext);
  result.ciphertext.fill(0);

  return new NextResponse(bodyCopy, {
    status: 200,
    headers: {
      ...NO_STORE_HEADERS,
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "inline",
      "X-PrintOnce-IV": result.iv,
      "X-PrintOnce-Mime": result.mimeType,
      "X-PrintOnce-Watermark": result.hasWatermark ? "true" : "false",
      "X-PrintOnce-Receiver-Token": result.receiverToken,
      "X-PrintOnce-Expires-At": String(result.expiresAt),
    },
  });
}
