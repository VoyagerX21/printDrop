import { NextRequest, NextResponse } from "next/server";
import { getPublicSessionMeta } from "@/lib/store";
import { NO_STORE_HEADERS } from "@/lib/server-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!id || id.length > 64) {
    return NextResponse.json(
      { exists: false, status: "NOT_FOUND" },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  const meta = await getPublicSessionMeta(id);
  return NextResponse.json(meta, {
    status: meta.exists ? 200 : 404,
    headers: NO_STORE_HEADERS,
  });
}
