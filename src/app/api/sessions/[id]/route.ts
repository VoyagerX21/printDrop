import { NextRequest, NextResponse } from "next/server";
import { destroySessionBySender, getSenderSnapshot } from "@/lib/store";
import { extractSenderToken, NO_STORE_HEADERS } from "@/lib/server-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const senderToken = extractSenderToken(req);

  const result = await getSenderSnapshot(id, senderToken);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.status === 404 ? "Session not found." : "Unauthorized." },
      { status: result.status, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(result.snapshot, { headers: NO_STORE_HEADERS });
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const senderToken = extractSenderToken(req);

  const result = await destroySessionBySender(id, senderToken);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.status === 404 ? "Session not found." : "Unauthorized." },
      { status: result.status, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { wiped: true, session: result.snapshot },
    { headers: NO_STORE_HEADERS }
  );
}
