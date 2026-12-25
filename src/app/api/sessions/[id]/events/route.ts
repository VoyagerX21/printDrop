import { NextRequest, NextResponse } from "next/server";
import {
  getSenderSnapshot,
  getStorageMode,
  subscribeReceiverEvents,
  subscribeSenderEvents,
  verifyReceiverToken,
} from "@/lib/store";
import { extractReceiverToken, extractSenderToken, NO_STORE_HEADERS } from "@/lib/server-http";
import type { SseReceiverEvent, SseSenderEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

function encodeSse(event: string, data: unknown): Uint8Array {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  return new TextEncoder().encode(payload);
}

export async function GET(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const senderToken = extractSenderToken(req);
  const receiverToken = extractReceiverToken(req);

  const encoder = new TextEncoder();

  // Mode 1: Sender live dashboard SSE stream
  if (senderToken) {
    const initial = await getSenderSnapshot(id, senderToken);
    if (!initial.ok) {
      return NextResponse.json(
        { error: initial.status === 404 ? "Session not found." : "Unauthorized." },
        { status: initial.status, headers: NO_STORE_HEADERS }
      );
    }

    let unsubscribe: (() => void) | null = null;
    let heartbeat: NodeJS.Timeout | null = null;
    let closed = false;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
      if (heartbeat) {
        clearInterval(heartbeat);
        heartbeat = null;
      }
    };

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const sendEvent = (ev: SseSenderEvent) => {
          if (closed) return;
          try {
            controller.enqueue(encodeSse(ev.type, ev));
          } catch {
            cleanup();
          }
        };

        // Send initial state immediately
        sendEvent({
          type: "snapshot",
          session: initial.snapshot,
          at: Date.now(),
        });

        unsubscribe = subscribeSenderEvents(id, (ev) => {
          sendEvent(ev);
        });

        heartbeat = setInterval(async () => {
          if (closed) return;
          try {
            // In Redis multi-instance deployments, poll fresh state on heartbeat
            if (getStorageMode() === "redis") {
              const latest = await getSenderSnapshot(id, senderToken);
              if (latest.ok) {
                sendEvent({
                  type:
                    latest.snapshot.status === "WIPED"
                      ? "wiped"
                      : latest.snapshot.status === "EXPIRED"
                        ? "expired"
                        : "snapshot",
                  session: latest.snapshot,
                  at: Date.now(),
                });
              }
            } else {
              controller.enqueue(encoder.encode(": heartbeat\n\n"));
            }
          } catch {
            cleanup();
          }
        }, 12_000);

        req.signal.addEventListener("abort", () => {
          cleanup();
          try {
            controller.close();
          } catch {
            // already closed
          }
        });
      },
      cancel() {
        cleanup();
      },
    });

    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  }

  // Mode 2: Receiver kill-switch SSE stream (never leaks sender-only fields)
  if (receiverToken) {
    const valid = await verifyReceiverToken(id, receiverToken);
    if (!valid) {
      return NextResponse.json(
        { error: "Unauthorized." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    let unsubscribe: (() => void) | null = null;
    let heartbeat: NodeJS.Timeout | null = null;
    let closed = false;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
      if (heartbeat) {
        clearInterval(heartbeat);
        heartbeat = null;
      }
    };

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const sendEvent = (ev: SseReceiverEvent) => {
          if (closed) return;
          try {
            controller.enqueue(encodeSse(ev.type, ev));
          } catch {
            cleanup();
          }
        };

        sendEvent({
          type: "connected",
          status: "LINK_OPENED",
          reason: null,
          at: Date.now(),
        });

        unsubscribe = subscribeReceiverEvents(id, (ev) => {
          sendEvent(ev);
        });

        heartbeat = setInterval(() => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(": heartbeat\n\n"));
          } catch {
            cleanup();
          }
        }, 12_000);

        req.signal.addEventListener("abort", () => {
          cleanup();
          try {
            controller.close();
          } catch {
            // already closed
          }
        });
      },
      cancel() {
        cleanup();
      },
    });

    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  }

  return NextResponse.json(
    { error: "Missing authentication token." },
    { status: 401, headers: NO_STORE_HEADERS }
  );
}
