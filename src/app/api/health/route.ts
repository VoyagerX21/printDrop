import { NextResponse } from "next/server";
import { getStorageMode, pingStorage } from "@/lib/store";
import { NO_STORE_HEADERS } from "@/lib/server-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const ok = await pingStorage();
  return NextResponse.json(
    { ok, storageMode: getStorageMode() },
    { status: ok ? 200 : 503, headers: NO_STORE_HEADERS }
  );
}
