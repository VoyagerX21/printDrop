"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Flame,
  KeyRound,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  Radio,
  ShieldAlert,
  Stamp,
  Trash2,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import {
  formatBytes,
  formatCountdown,
  type SenderSessionSnapshot,
  type SessionStatus,
  type SseSenderEvent,
} from "@/lib/types";

interface SenderDashboardClientProps {
  sessionId: string;
  senderToken: string;
}

const STATUS_STEPS: {
  status: SessionStatus;
  num: string;
  label: string;
  desc: string;
}[] = [
  { status: "UPLOADED", num: "01", label: "Uploaded", desc: "Encrypted blob stored with TTL." },
  { status: "LINK_OPENED", num: "02", label: "Opened", desc: "Unlocked by shop; server copy purged." },
  { status: "PRINT_TRIGGERED", num: "03", label: "Printing", desc: "Print workflow initiated in browser." },
  { status: "WIPED", num: "04", label: "Wiped", desc: "Session revoked; app buffers cleared." },
];

function getStepIndex(status: SessionStatus): number {
  if (status === "EXPIRED") return 3;
  return STATUS_STEPS.findIndex((s) => s.status === status);
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function SenderDashboardClient({
  sessionId,
  senderToken,
}: SenderDashboardClientProps) {
  const [snapshot, setSnapshot] = useState<SenderSessionSnapshot | null>(null);
  const [keyFragment, setKeyFragment] = useState<string>("");
  const [origin, setOrigin] = useState<string>("");
  const [sseState, setSseState] = useState<"connecting" | "live" | "error">("connecting");
  const [loadError, setLoadError] = useState<string | null>(null);

  const [copied, setCopied] = useState(false);
  const [confirmKill, setConfirmKill] = useState(false);
  const [killing, setKilling] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
    const hashKey = window.location.hash.replace(/^#/, "").trim();
    if (hashKey) {
      setKeyFragment(hashKey);
      try {
        sessionStorage.setItem(`printonce:key:${sessionId}`, hashKey);
      } catch {
        // ignore storage restrictions
      }
      return;
    }
    try {
      const stored = sessionStorage.getItem(`printonce:key:${sessionId}`);
      if (stored) setKeyFragment(stored);
    } catch {
      // ignore
    }
  }, [sessionId]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!senderToken) {
      setLoadError("Missing sender authorization token in URL.");
      return;
    }

    const url = `/api/sessions/${encodeURIComponent(sessionId)}/events?token=${encodeURIComponent(senderToken)}`;
    const es = new EventSource(url);

    const handleEvent = (raw: MessageEvent<string>) => {
      try {
        const parsed = JSON.parse(raw.data) as SseSenderEvent;
        setSnapshot(parsed.session);
        setSseState("live");
        setLoadError(null);
        if (parsed.session.status === "WIPED" || parsed.session.status === "EXPIRED") {
          try {
            sessionStorage.removeItem(`printonce:key:${sessionId}`);
          } catch {
            // ignore
          }
        }
      } catch {
        // ignore malformed event
      }
    };

    es.onopen = () => setSseState("live");
    es.addEventListener("snapshot", handleEvent);
    es.addEventListener("status", handleEvent);
    es.addEventListener("wiped", handleEvent);
    es.addEventListener("expired", handleEvent);
    es.onerror = () => setSseState("error");

    fetch(
      `/api/sessions/${encodeURIComponent(sessionId)}?token=${encodeURIComponent(senderToken)}`,
      { cache: "no-store" }
    )
      .then(async (res) => {
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setLoadError(data.error || "Session could not be found or token is invalid.");
          es.close();
          return;
        }
        const snap = (await res.json()) as SenderSessionSnapshot;
        setSnapshot(snap);
      })
      .catch(() => {
        // rely on SSE
      });

    return () => {
      es.close();
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, [sessionId, senderToken]);

  const shareUrl = useMemo(() => {
    if (!origin || !keyFragment) return "";
    return `${origin}/p/${encodeURIComponent(sessionId)}#${keyFragment}`;
  }, [origin, sessionId, keyFragment]);

  const whatsappUrl = useMemo(() => {
    if (!shareUrl) return "";
    const pinNote = snapshot?.hasPin
      ? " (I'll share the 4-digit PIN with you separately.)"
      : "";
    const text = `One-time encrypted print link via PrintOnce${pinNote}:\n${shareUrl}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }, [shareUrl, snapshot?.hasPin]);

  const remainingSeconds = useMemo(() => {
    if (!snapshot) return 0;
    return Math.max(0, Math.ceil((snapshot.expiresAt - nowMs) / 1000));
  }, [snapshot, nowMs]);

  const isDestroyed = snapshot?.status === "WIPED" || snapshot?.status === "EXPIRED";

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = shareUrl;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleRemoteKill = async () => {
    if (!confirmKill) {
      setConfirmKill(true);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => setConfirmKill(false), 4500);
      return;
    }

    setKilling(true);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}?token=${encodeURIComponent(senderToken)}`,
        { method: "DELETE", cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as { session: SenderSessionSnapshot };
        setSnapshot(data.session);
        try {
          sessionStorage.removeItem(`printonce:key:${sessionId}`);
        } catch {
          // ignore
        }
      }
    } finally {
      setKilling(false);
      setConfirmKill(false);
    }
  };

  if (loadError && !snapshot) {
    return (
      <div className="jev-dot-grid flex min-h-screen flex-col items-center justify-center bg-[#F4F1EA] px-5 py-12">
        <div className="jev-panel w-full max-w-md border border-[#05070E] bg-[#FFFFFF] p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center bg-[#B9382C]/10 text-[#B9382C]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#05070E]">Session unavailable</h1>
          <p className="mt-2 text-sm leading-relaxed text-[#434E68]">{loadError}</p>
          <Link
            href="/upload"
            className="mt-6 inline-flex items-center gap-2 rounded-sm bg-[#05070E] px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em] text-[#F4F1EA] hover:bg-[#193061]"
          >
            <Plus className="h-4 w-4 text-[#77CF45]" />
            New session
          </Link>
        </div>
      </div>
    );
  }

  const activeIdx = snapshot ? getStepIndex(snapshot.status) : 0;

  return (
    <div className="flex min-h-screen flex-col bg-[#F4F1EA] text-[#05070E]">
      <header className="w-full border-b border-[#D4D0C5] bg-[#F4F1EA]">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
          <Link href="/" className="rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#77CF45]">
            <BrandLogo />
          </Link>
          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 border px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em] ${
                sseState === "live"
                  ? "border-[#05070E] bg-[#05070E] text-[#77CF45]"
                  : sseState === "error"
                    ? "border-[#5D4EAB] bg-[#5D4EAB]/10 text-[#5D4EAB]"
                    : "border-[#D4D0C5] bg-[#EAE6DC] text-[#434E68]"
              }`}
            >
              <Radio className="h-3 w-3" />
              {sseState === "live" ? "SSE_LIVE" : sseState === "error" ? "RECONNECT" : "CONNECTING"}
            </span>
            <Link
              href="/upload"
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#D4D0C5] bg-[#EAE6DC] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#05070E] hover:border-[#05070E]"
            >
              <Plus className="h-3.5 w-3.5" />
              New
            </Link>
          </div>
        </div>
      </header>

      <main className="jev-dot-grid mx-auto flex w-full max-w-7xl flex-1 flex-col px-5 py-9 sm:px-8 sm:py-12">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-6 border-b border-[#D4D0C5] pb-6">
          <div className="max-w-2xl">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#193061]">
              [SESSION // {snapshot?.status ?? "LOADING"}]
            </span>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-[-0.02em] text-[#05070E] sm:text-4xl">
              {snapshot?.status === "WIPED"
                ? "Session destroyed."
                : snapshot?.status === "EXPIRED"
                  ? "This session has expired."
                  : "Your link is ready to share."}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#434E68]">
              {snapshot?.status === "WIPED"
                ? snapshot.wipeReason === "REMOTE_KILL"
                  ? "Access revoked immediately; available cleanup triggered over SSE."
                  : snapshot.wipeReason === "PIN_LOCKOUT"
                    ? "Session destroyed automatically after 5 invalid PIN attempts."
                    : "The temporary print session ended and available app buffers were cleared."
                : snapshot?.status === "EXPIRED"
                  ? "The TTL ended and the encrypted server payload was purged."
                  : "Send this one-time link to your print shop. Monitor status or revoke access anytime."}
            </p>
          </div>

          {!isDestroyed && snapshot && (
            <div className="border border-[#05070E] bg-[#05070E] px-5 py-3 text-right">
              <span className="flex items-center justify-end gap-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-[#818BA6]">
                <Clock className="h-3 w-3 text-[#77CF45]" />
                TTL_REMAINING
              </span>
              <span
                className={`mt-0.5 block font-mono text-3xl font-bold tabular-nums ${
                  remainingSeconds <= 60 ? "text-[#B9382C]" : "text-[#77CF45]"
                }`}
              >
                {formatCountdown(remainingSeconds)}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-7 lg:grid-cols-12 lg:items-start">
          {/* LEFT: Share + Metadata + Kill Switch */}
          <div className="space-y-6 lg:col-span-7">
            {!isDestroyed && !snapshot?.ciphertextConsumed ? (
              <section className="jev-panel border border-[#05070E] bg-[#FFFFFF] p-6 sm:p-7">
                <h2 className="font-display text-lg font-bold text-[#05070E]">
                  Share with the print shop
                </h2>
                <p className="mt-1 text-xs text-[#434E68]">
                  WhatsApp / Telegram preview crawlers are isolated and will not consume your link.
                </p>

                {!keyFragment ? (
                  <div className="mt-5 flex items-start gap-2.5 border border-[#5D4EAB]/40 bg-[#5D4EAB]/10 p-4 text-xs text-[#05070E]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#5D4EAB]" />
                    <span>
                      The key fragment is missing from this tab&apos;s URL. Return to the original
                      tab or create a new link.
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="mt-5 flex items-center gap-2 border border-[#D4D0C5] bg-[#F4F1EA] p-1.5">
                      <input
                        type="text"
                        readOnly
                        value={shareUrl}
                        aria-label="Shareable one-time print link"
                        className="w-full min-w-0 bg-transparent px-2.5 font-mono text-xs text-[#05070E] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-sm bg-[#05070E] px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#F4F1EA] hover:bg-[#193061]"
                      >
                        {copied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#77CF45]" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 rounded-sm bg-[#77CF45] px-5 py-3 font-mono text-xs font-bold uppercase tracking-[0.08em] text-[#05070E] hover:bg-[#D3E2B9]"
                      >
                        <MessageCircle className="h-4 w-4" />
                        Share on WhatsApp
                      </a>
                      <a
                        href={shareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 rounded-sm border border-[#D4D0C5] bg-[#F4F1EA] px-5 py-3 font-mono text-xs font-bold uppercase tracking-[0.08em] text-[#05070E] hover:border-[#05070E]"
                      >
                        <ExternalLink className="h-4 w-4" />
                        Open receiver tab
                      </a>
                    </div>
                  </>
                )}
              </section>
            ) : (
              <section className="jev-panel border border-[#D4D0C5] bg-[#FFFFFF] p-7">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#69B649]">
                  {isDestroyed ? "ACCESS_REVOKED" : "PAYLOAD_PURGED"}
                </span>
                <h2 className="mt-2 font-display text-xl font-bold text-[#05070E]">
                  {isDestroyed
                    ? "This link can no longer be used."
                    : "The shop has unlocked your document."}
                </h2>
                <p className="mt-2 text-sm text-[#434E68]">
                  {isDestroyed
                    ? "The encrypted server payload has been removed."
                    : "Server copy deleted on unlock. Keep this tab open until printing wraps up."}
                </p>
                {isDestroyed && (
                  <Link
                    href="/upload"
                    className="mt-5 inline-flex items-center gap-2 rounded-sm bg-[#05070E] px-5 py-3 font-mono text-xs font-bold uppercase tracking-[0.08em] text-[#F4F1EA] hover:bg-[#193061]"
                  >
                    <Plus className="h-4 w-4 text-[#77CF45]" />
                    New document
                  </Link>
                )}
              </section>
            )}

            {snapshot && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-[#D4D0C5] bg-[#FFFFFF] px-4 py-3 font-mono text-[11px] text-[#434E68]">
                <span>ID::{sessionId.slice(0, 10)}</span>
                <span>
                  {snapshot.mimeType === "application/pdf" ? "PDF" : "IMG"} •{" "}
                  {formatBytes(snapshot.ciphertextSize)}
                </span>
                <span>STORE::{snapshot.storageMode.toUpperCase()}</span>
                {snapshot.hasPin && (
                  <span className="inline-flex items-center gap-1 text-[#05070E]">
                    <KeyRound className="h-3 w-3 text-[#69B649]" /> PIN
                  </span>
                )}
                {snapshot.hasWatermark && (
                  <span className="inline-flex items-center gap-1 text-[#05070E]">
                    <Stamp className="h-3 w-3 text-[#69B649]" /> WATERMARK
                  </span>
                )}
              </div>
            )}

            {!isDestroyed && (
              <section className="border border-[#B9382C]/40 bg-[#B9382C]/[0.06] p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#05070E]">
                      Need to revoke access?
                    </h2>
                    <p className="mt-1 text-xs text-[#434E68]">
                      Immediately invalidate the link and trigger session cleanup.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={killing}
                    onClick={handleRemoteKill}
                    className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-sm px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-white transition-colors disabled:opacity-60 ${
                      confirmKill
                        ? "bg-[#8F281E] ring-2 ring-[#B9382C]/40"
                        : "bg-[#B9382C] hover:bg-[#8F281E]"
                    }`}
                  >
                    {killing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    {confirmKill ? "Confirm destroy" : "Destroy session now"}
                  </button>
                </div>
              </section>
            )}
          </div>

          {/* RIGHT: Live Print Timeline */}
          <section className="border border-[#D4D0C5] bg-[#EAE6DC] p-6 sm:p-7 lg:col-span-5">
            <h2 className="font-display text-lg font-bold text-[#05070E]">Live print timeline</h2>
            <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[#434E68]">
              SERVER_CONFIRMED_EVENTS_ONLY
            </p>

            <ol className="mt-6 space-y-5">
              {STATUS_STEPS.map((step, idx) => {
                const reached = idx <= activeIdx;
                const isCurrent = idx === activeIdx;
                const logEntry = snapshot?.timeline.find(
                  (t) =>
                    t.status === step.status ||
                    (step.status === "WIPED" && t.status === "EXPIRED")
                );
                const label =
                  step.status === "WIPED" && snapshot?.status === "EXPIRED"
                    ? "Expired"
                    : step.label;

                return (
                  <li key={step.status} className="flex items-start gap-4">
                    <div className="flex flex-col items-center">
                      <div
                        className={`flex h-8 w-8 items-center justify-center rounded-sm border font-mono text-[10px] font-bold transition-colors ${
                          isCurrent && isDestroyed
                            ? "border-[#B9382C] bg-[#B9382C] text-white"
                            : reached
                              ? "border-[#05070E] bg-[#05070E] text-[#77CF45]"
                              : "border-[#D4D0C5] bg-[#F4F1EA] text-[#818BA6]"
                        }`}
                      >
                        {isCurrent && isDestroyed ? (
                          <Flame className="h-3.5 w-3.5" />
                        ) : reached ? (
                          step.status === "PRINT_TRIGGERED" ? (
                            <Printer className="h-3.5 w-3.5" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )
                        ) : (
                          step.num
                        )}
                      </div>
                      {idx < STATUS_STEPS.length - 1 && (
                        <div
                          className={`mt-1.5 h-8 w-px ${
                            idx < activeIdx ? "bg-[#77CF45]" : "bg-[#D4D0C5]"
                          }`}
                        />
                      )}
                    </div>

                    <div className="flex-1 pt-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p
                          className={`font-display text-sm font-bold ${
                            reached ? "text-[#05070E]" : "text-[#818BA6]"
                          }`}
                        >
                          [{step.num}] {label}
                        </p>
                        {logEntry && (
                          <span className="font-mono text-[11px] text-[#434E68]">
                            {formatTime(logEntry.at)}
                          </span>
                        )}
                      </div>
                      <p
                        className={`mt-1 text-xs leading-relaxed ${
                          reached ? "text-[#434E68]" : "text-[#818BA6]"
                        }`}
                      >
                        {logEntry?.note || step.desc}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </main>
    </div>
  );
}
