import { NextRequest } from "next/server";

export function extractSenderToken(req: NextRequest): string | null {
  const auth = req.headers.get("authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  const headerToken = req.headers.get("x-sender-token")?.trim();
  if (headerToken) return headerToken;
  const queryToken = req.nextUrl.searchParams.get("token")?.trim();
  if (queryToken) return queryToken;
  return null;
}

export function extractReceiverToken(
  req: NextRequest,
  bodyToken?: string | null
): string | null {
  const headerToken = req.headers.get("x-receiver-token")?.trim();
  if (headerToken) return headerToken;
  const queryToken = req.nextUrl.searchParams.get("receiverToken")?.trim();
  if (queryToken) return queryToken;
  if (bodyToken && bodyToken.trim()) return bodyToken.trim();
  return null;
}

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
} as const;
