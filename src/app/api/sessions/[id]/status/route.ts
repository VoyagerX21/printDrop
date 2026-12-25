import { NextRequest, NextResponse } from "next/server";
import { updateReceiverStatus } from "@/lib/store";
import { extractReceiverToken, NO_STORE_HEADERS } from "@/lib/server-http";
import type { WipeReason } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;

  let body: { status?: unknown; receiverToken?: unknown; reason?: unknown; method?: unknown };
  try {
    body = (await req.json()) as {
      status?: unknown;
      receiverToken?: unknown;
      reason?: unknown;
      method?: unknown;
    };
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const status = body.status;
  if (status !== "PRINT_TRIGGERED" && status !== "WIPED") {
    return NextResponse.json(
      { error: "Invalid status transition." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const methodNotes: Record<string, string> = {
    DIRECT_BLUETOOTH: "Sent directly to Bluetooth printer (no browser print dialog).",
    DIRECT_USB: "Sent directly to USB cable printer (no browser print dialog).",
    DIRECT_SERIAL: "Sent directly to Serial/Classic BT printer (no browser print dialog).",
    LOCAL_AGENT: "Sent directly to verified physical printer via local agent.",
    BROWSER_PRINT: "Shopkeeper reported no direct printer — used browser print fallback.",
  };
  const customNote =
    typeof body.method === "string" ? methodNotes[body.method] : undefined;

  const bodyToken = typeof body.receiverToken === "string" ? body.receiverToken : null;
  const receiverToken = extractReceiverToken(req, bodyToken);
  const reason: WipeReason | undefined =
    body.reason === "MANUAL_WIPE" ? "MANUAL_WIPE" : "PRINTED";

  const result = await updateReceiverStatus(id, receiverToken, status, reason, customNote);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.status === 404 ? "Session not found." : "Unauthorized." },
      { status: result.status, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, status: result.snapshot.status },
    { headers: NO_STORE_HEADERS }
  );
}
