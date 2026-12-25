"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Clock,
  Cpu,
  FileImage,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  Stamp,
  UploadCloud,
  X,
} from "lucide-react";
import {
  encryptDocumentEnvelope,
  generateEncryptionKey,
  hashPinClient,
  zeroBuffer,
} from "@/lib/crypto";
import {
  ALLOWED_MIME_TYPES,
  formatBytes,
  MAX_FILE_SIZE_BYTES,
  type AllowedMimeType,
  type AllowedTtlSeconds,
} from "@/lib/types";
import type { JevAdviceResult } from "@/app/api/advise/route";

const DEFAULT_WATERMARK = "ONE-TIME PRINT • DO NOT RETAIN • [TIMESTAMP]";

const TTL_OPTIONS: { value: AllowedTtlSeconds; label: string }[] = [
  { value: 300, label: "5 min" },
  { value: 600, label: "10 min" },
  { value: 1800, label: "30 min" },
];

type UploadStage =
  | "idle"
  | "reading"
  | "encrypting"
  | "uploading"
  | "redirecting";

function inferMimeType(file: File): AllowedMimeType | null {
  if ((ALLOWED_MIME_TYPES as readonly string[]).includes(file.type)) {
    return file.type as AllowedMimeType;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  return null;
}

const CATEGORY_LABELS: Record<JevAdviceResult["category"], string> = {
  identity: "IDENTITY_DOC",
  financial: "FINANCIAL_RECORD",
  employment_legal: "EMPLOYMENT_LEGAL",
  everyday: "EVERYDAY_PRINT",
};

export function SenderUploadForm() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [mimeType, setMimeType] = useState<AllowedMimeType | null>(null);
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [ttlSeconds, setTtlSeconds] = useState<AllowedTtlSeconds>(600);
  const [usePin, setUsePin] = useState(false);
  const [pin, setPin] = useState("");
  const [useWatermark, setUseWatermark] = useState(true);
  const [watermarkText, setWatermarkText] = useState(DEFAULT_WATERMARK);

  // Optional Jev System One advisor (inspects ONLY filename/label — never file bytes)
  const [jevLoading, setJevLoading] = useState(false);
  const [jevAdvice, setJevAdvice] = useState<JevAdviceResult | null>(null);
  const [jevError, setJevError] = useState<string | null>(null);

  const [stage, setStage] = useState<UploadStage>("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      setThumbnailUrl(null);
    };
  }, []);

  const validateAndSetFile = useCallback((candidate: File | null) => {
    setError(null);
    setJevAdvice(null);
    setJevError(null);
    if (!candidate) return;

    const detectedMime = inferMimeType(candidate);
    if (!detectedMime) {
      setError("Only PDF, JPG, and PNG files are supported.");
      return;
    }

    if (candidate.size === 0) {
      setError("The selected file appears to be empty.");
      return;
    }

    if (candidate.size > MAX_FILE_SIZE_BYTES) {
      setError(`This file is ${formatBytes(candidate.size)}. The maximum allowed size is 15 MB.`);
      return;
    }

    setFile(candidate);
    setMimeType(detectedMime);

    if (detectedMime.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") setThumbnailUrl(reader.result);
      };
      reader.readAsDataURL(candidate);
    } else {
      setThumbnailUrl(null);
    }
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      const dropped = e.dataTransfer.files?.[0] ?? null;
      validateAndSetFile(dropped);
    },
    [validateAndSetFile]
  );

  const clearFile = () => {
    setFile(null);
    setMimeType(null);
    setThumbnailUrl(null);
    setJevAdvice(null);
    setJevError(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleAskJev = async () => {
    if (!file || !mimeType) return;
    setJevLoading(true);
    setJevError(null);
    try {
      const res = await fetch("/api/advise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: file.name, mimeType }),
        cache: "no-store",
      });
      const data = (await res.json()) as JevAdviceResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Jev advisor is unavailable.");
      }
      setJevAdvice(data);
    } catch (err) {
      setJevError(err instanceof Error ? err.message : "Could not reach Jev advisor.");
    } finally {
      setJevLoading(false);
    }
  };

  const applyJevPreset = () => {
    if (!jevAdvice) return;
    setTtlSeconds(jevAdvice.recommendedTtlSeconds);
    setUseWatermark(jevAdvice.recommendWatermark);
    if (jevAdvice.recommendPin) {
      setUsePin(true);
      if (!/^\d{4}$/.test(pin)) {
        const randPin = String(Math.floor(1000 + Math.random() * 9000));
        setPin(randPin);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!file || !mimeType) {
      setError("Please select a PDF, JPG, or PNG document first.");
      return;
    }

    if (usePin && !/^\d{4}$/.test(pin)) {
      setError("Enter a 4-digit PIN, or switch verbal PIN protection off.");
      return;
    }

    const effectiveWatermark = useWatermark
      ? watermarkText.trim() || DEFAULT_WATERMARK
      : null;

    let rawFileBytes: Uint8Array | null = null;
    try {
      setStage("reading");
      const fileBuffer = await file.arrayBuffer();
      rawFileBytes = new Uint8Array(fileBuffer);

      setStage("encrypting");
      const { key, keyBase64Url } = await generateEncryptionKey();
      const { ciphertext, ivBase64Url } = await encryptDocumentEnvelope(
        rawFileBytes,
        {
          mimeType,
          watermarkText: effectiveWatermark,
          fileSize: rawFileBytes.byteLength,
          createdAt: Date.now(),
        },
        key
      );

      zeroBuffer(rawFileBytes);
      rawFileBytes = null;

      let pinHash: string | null = null;
      if (usePin) {
        pinHash = await hashPinClient(pin);
      }

      setStage("uploading");
      const formData = new FormData();
      const cipherCopy = new ArrayBuffer(ciphertext.byteLength);
      new Uint8Array(cipherCopy).set(ciphertext);
      ciphertext.fill(0);

      formData.append(
        "payload",
        new Blob([cipherCopy], { type: "application/octet-stream" }),
        "encrypted.bin"
      );
      formData.append("iv", ivBase64Url);
      formData.append("mimeType", mimeType);
      formData.append("ttlSeconds", String(ttlSeconds));
      formData.append("hasWatermark", String(Boolean(effectiveWatermark)));
      if (pinHash) {
        formData.append("pinHash", pinHash);
      }

      const res = await fetch("/api/sessions", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });

      const data = (await res.json()) as {
        sessionId?: string;
        senderToken?: string;
        error?: string;
      };

      if (!res.ok || !data.sessionId || !data.senderToken) {
        throw new Error(data.error || "Upload failed. Please try again.");
      }

      try {
        sessionStorage.setItem(`printdrop:key:${data.sessionId}`, keyBase64Url);
      } catch {
        // URL hash fragment still carries the key
      }

      setThumbnailUrl(null);
      setStage("redirecting");
      router.push(
        `/s/${encodeURIComponent(data.sessionId)}?token=${encodeURIComponent(data.senderToken)}#${keyBase64Url}`
      );
    } catch (err) {
      if (rawFileBytes) zeroBuffer(rawFileBytes);
      setStage("idle");
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while encrypting your document."
      );
    }
  };

  const busy = stage !== "idle";
  const pinIncomplete = usePin && !/^\d{4}$/.test(pin);
  const submitDisabled = busy || !file || pinIncomplete;

  const disabledHint = !file
    ? "Select a PDF, JPG, or PNG file to continue."
    : pinIncomplete
      ? "Enter all 4 digits for the verbal PIN to continue."
      : null;

  const stageLabel: Record<UploadStage, string> = {
    idle: "Encrypt & create one-time link",
    reading: "Reading document…",
    encrypting: "Encrypting AES-256-GCM…",
    uploading: "Storing blind ciphertext…",
    redirecting: "Opening session controls…",
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="grid w-full grid-cols-1 gap-7 lg:grid-cols-12 lg:items-start"
    >
      <input
        ref={fileInputRef}
        id="printdrop-file-input"
        type="file"
        accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
        className="sr-only"
        onChange={(e) => validateAndSetFile(e.target.files?.[0] ?? null)}
        disabled={busy}
      />

      {/* LEFT: Document Dropzone + Opt-in Jev System One Advisor */}
      <section className="space-y-5 lg:col-span-6">
        <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[#434E68]">
          <span className="font-bold text-[#193061]">[01 // DOCUMENT]</span>
          <span>PDF / JPG / PNG • MAX 15 MB</span>
        </div>

        {!file ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            aria-label="Upload document"
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`jev-panel group flex min-h-[340px] cursor-pointer flex-col items-center justify-center border-2 border-dashed px-6 py-12 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#77CF45] ${
              isDragging
                ? "border-[#77CF45] bg-[#D3E2B9]/30"
                : "border-[#D4D0C5] bg-[#FFFFFF] hover:border-[#193061]"
            }`}
          >
            <div className="mb-5 flex h-14 w-14 items-center justify-center border border-[#05070E] bg-[#05070E] text-[#77CF45] transition-transform group-hover:-translate-y-0.5">
              <UploadCloud className="h-6 w-6" />
            </div>
            <p className="font-display text-xl font-bold text-[#05070E]">
              Drop your document here
            </p>
            <p className="mt-2 text-sm text-[#434E68]">
              or{" "}
              <span className="font-semibold text-[#193061] underline decoration-[#77CF45] decoration-2 underline-offset-4">
                browse your device
              </span>
            </p>
            <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#818BA6]">
              LOCAL_ENCRYPT_BEFORE_UPLOAD
            </p>
          </div>
        ) : (
          <div className="jev-panel flex min-h-[340px] flex-col justify-between border border-[#05070E] bg-[#FFFFFF] p-6">
            <div className="flex items-start justify-between gap-4 border-b border-[#D4D0C5] pb-4">
              <div className="flex min-w-0 items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center bg-[#05070E] text-[#77CF45]">
                  {mimeType === "application/pdf" ? (
                    <FileText className="h-5 w-5" />
                  ) : (
                    <FileImage className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#05070E]">
                    {file.name}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#434E68]">
                    {mimeType === "application/pdf" ? "PDF" : "IMAGE"} •{" "}
                    {formatBytes(file.size)}
                  </p>
                </div>
              </div>
              <span className="shrink-0 bg-[#D3E2B9] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#05070E]">
                READY
              </span>
            </div>

            <div className="my-5 flex flex-1 items-center justify-center border border-[#D4D0C5] bg-[#F4F1EA] p-4">
              {thumbnailUrl ? (
                <img
                  src={thumbnailUrl}
                  alt={`Preview of ${file.name}`}
                  className="max-h-44 border border-[#D4D0C5] bg-white object-contain"
                />
              ) : (
                <div className="flex h-36 w-28 flex-col justify-between border border-[#05070E]/30 bg-white p-3">
                  <div className="space-y-2">
                    <div className="h-2 w-12 bg-[#05070E]" />
                    <div className="h-1.5 w-full bg-[#D4D0C5]" />
                    <div className="h-1.5 w-5/6 bg-[#D4D0C5]" />
                    <div className="h-1.5 w-4/5 bg-[#D4D0C5]" />
                  </div>
                  <div className="flex items-center justify-between border-t border-[#D4D0C5] pt-1.5 font-mono text-[9px] text-[#434E68]">
                    <span>PDF</span>
                    <Lock className="h-2.5 w-2.5 text-[#69B649]" />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-sm border border-[#D4D0C5] bg-[#F4F1EA] px-3.5 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#05070E] hover:border-[#05070E] disabled:opacity-40"
              >
                Replace
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={clearFile}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-[#434E68] hover:text-[#B9382C] disabled:opacity-40"
              >
                <X className="h-3.5 w-3.5" />
                Remove
              </button>
            </div>
          </div>
        )}

        {/* Opt-in Jev System One Advisor */}
        {file && (
          <div className="border border-[#05070E] bg-[#05070E] p-5 text-[#F4F1EA]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Cpu className="h-4 w-4 text-[#77CF45]" />
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#77CF45]">
                    JEV_SYSTEM_ONE // OPTIONAL
                  </p>
                  <p className="text-xs text-[#818BA6]">
                    Classify filename only (never uploads file bytes) to suggest preset rules.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={jevLoading || busy}
                onClick={() => void handleAskJev()}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[#77CF45]/50 bg-[#77CF45]/10 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#77CF45] transition-colors hover:bg-[#77CF45] hover:text-[#05070E] disabled:opacity-50"
              >
                {jevLoading && <Loader2 className="h-3 w-3 animate-spin" />}
                {jevAdvice ? "Re-run" : "Analyze label"}
              </button>
            </div>

            {jevError && (
              <p className="mt-3 border-l-2 border-[#B9382C] pl-3 font-mono text-[11px] text-[#F4F1EA]/80">
                {jevError}
              </p>
            )}

            {jevAdvice && (
              <div className="mt-4 space-y-3 border-t border-white/10 pt-4 font-mono text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#818BA6]">
                    CLASS:{" "}
                    <strong className="text-[#F4F1EA]">
                      {CATEGORY_LABELS[jevAdvice.category]}
                    </strong>
                  </span>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                      jevAdvice.sensitivity === "high"
                        ? "bg-[#B9382C] text-white"
                        : jevAdvice.sensitivity === "medium"
                          ? "bg-[#5D4EAB] text-white"
                          : "bg-[#D3E2B9] text-[#05070E]"
                    }`}
                  >
                    RISK::{jevAdvice.sensitivity}
                  </span>
                </div>

                {/* Probability Bars */}
                <div className="space-y-2">
                  <div>
                    <div className="flex justify-between text-[10px] text-[#D3E2B9]">
                      <span>noul::recommend_pin</span>
                      <span>{Math.round(jevAdvice.pinProbability * 100)}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full bg-white/10">
                      <div
                        className="h-full bg-[#77CF45] transition-all"
                        style={{ width: `${Math.round(jevAdvice.pinProbability * 100)}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-[#D3E2B9]">
                      <span>noul::recommend_watermark</span>
                      <span>{Math.round(jevAdvice.watermarkProbability * 100)}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full bg-white/10">
                      <div
                        className="h-full bg-[#77CF45] transition-all"
                        style={{ width: `${Math.round(jevAdvice.watermarkProbability * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] text-[#818BA6]">
                    Suggested TTL: {jevAdvice.recommendedTtlSeconds / 60} min
                  </span>
                  <button
                    type="button"
                    onClick={applyJevPreset}
                    className="rounded-sm bg-[#77CF45] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#05070E] hover:bg-[#D3E2B9]"
                  >
                    Apply preset
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* RIGHT: Access Rules */}
      <section className="space-y-5 lg:col-span-6">
        <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#193061]">
          [02 // PRINT_RULES]
        </div>

        <div className="border border-[#D4D0C5] bg-[#EAE6DC] p-6 space-y-6">
          {/* Expiration segmented control */}
          <div>
            <label className="mb-2.5 flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.08em] text-[#05070E]">
              <Clock className="h-3.5 w-3.5 text-[#69B649]" />
              Expiration timer
            </label>
            <div
              role="radiogroup"
              aria-label="Expiration timer"
              className="grid grid-cols-3 border border-[#D4D0C5] bg-[#F4F1EA] p-1"
            >
              {TTL_OPTIONS.map((opt) => {
                const active = ttlSeconds === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={busy}
                    onClick={() => setTtlSeconds(opt.value)}
                    className={`py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em] transition-colors ${
                      active
                        ? "bg-[#05070E] text-[#77CF45]"
                        : "text-[#434E68] hover:text-[#05070E]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-[#434E68]">
              Session expires automatically after this window even if unopened.
            </p>
          </div>

          <div className="border-t border-[#D4D0C5] pt-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[#193061]" />
                <div>
                  <p className="text-sm font-semibold text-[#05070E]">Verbal PIN</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#434E68]">
                    Require the shop to enter a 4-digit code before opening your document.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={usePin}
                aria-label="Enable verbal PIN"
                disabled={busy}
                onClick={() => {
                  setUsePin((prev) => !prev);
                  setError(null);
                }}
                className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-sm border transition-colors ${
                  usePin
                    ? "border-[#05070E] bg-[#77CF45]"
                    : "border-[#D4D0C5] bg-[#F4F1EA]"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform bg-[#05070E] transition-transform ${
                    usePin ? "translate-x-5.5" : "translate-x-0.5"
                  }`}
                />
              </button>
            </div>

            {usePin && (
              <div className="mt-4 flex flex-wrap items-center gap-3 pl-7">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  value={pin}
                  disabled={busy}
                  onChange={(e) =>
                    setPin(e.target.value.replace(/\D/g, "").slice(0, 4))
                  }
                  placeholder="4829"
                  aria-label="Four-digit verbal PIN"
                  className="w-36 border border-[#05070E] bg-[#FFFFFF] px-3 py-2 text-center font-mono text-lg font-bold tracking-[0.35em] text-[#05070E] focus:border-[#193061] focus:outline-none focus:ring-2 focus:ring-[#77CF45]/40"
                />
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#434E68]">
                  LOCKS_AFTER_5_FAILS
                </span>
              </div>
            )}
          </div>

          <div className="border-t border-[#D4D0C5] pt-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <Stamp className="mt-0.5 h-4 w-4 shrink-0 text-[#193061]" />
                <div>
                  <p className="text-sm font-semibold text-[#05070E]">Print watermark</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#434E68]">
                    Stamp diagonal text directly onto each rendered page canvas.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={useWatermark}
                aria-label="Enable print watermark"
                disabled={busy}
                onClick={() => setUseWatermark((prev) => !prev)}
                className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-sm border transition-colors ${
                  useWatermark
                    ? "border-[#05070E] bg-[#77CF45]"
                    : "border-[#D4D0C5] bg-[#F4F1EA]"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform bg-[#05070E] transition-transform ${
                    useWatermark ? "translate-x-5.5" : "translate-x-0.5"
                  }`}
                />
              </button>
            </div>

            {useWatermark && (
              <div className="mt-4 pl-7">
                <input
                  type="text"
                  maxLength={80}
                  value={watermarkText}
                  disabled={busy}
                  onChange={(e) => setWatermarkText(e.target.value)}
                  aria-label="Watermark text"
                  className="w-full border border-[#D4D0C5] bg-[#FFFFFF] px-3 py-2 font-mono text-xs text-[#05070E] focus:border-[#05070E] focus:outline-none focus:ring-2 focus:ring-[#77CF45]/40"
                />
                <p className="mt-1.5 text-[11px] text-[#434E68]">
                  <code className="font-mono text-[#05070E]">[TIMESTAMP]</code> populates
                  automatically at print render time.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Summary strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[#D4D0C5] bg-[#FFFFFF] px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#434E68]">
          <span>
            AES-256-GCM <span className="mx-1.5 text-[#77CF45]">|</span> {ttlSeconds / 60} MIN{" "}
            <span className="mx-1.5 text-[#77CF45]">|</span> PIN {usePin ? "ON" : "OFF"}{" "}
            <span className="mx-1.5 text-[#77CF45]">|</span> WATERMARK{" "}
            {useWatermark ? "ON" : "OFF"}
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 border border-[#B9382C]/40 bg-[#B9382C]/10 px-4 py-3 text-xs font-medium text-[#7A241B]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B9382C]" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <button
            type="submit"
            disabled={submitDisabled}
            className="flex w-full items-center justify-center gap-2 rounded-sm bg-[#05070E] px-6 py-4 font-mono text-xs font-bold uppercase tracking-[0.1em] text-[#F4F1EA] transition-colors hover:bg-[#193061] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#77CF45] disabled:cursor-not-allowed disabled:bg-[#D4D0C5] disabled:text-[#434E68]"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#77CF45]" />
            ) : (
              <Lock className="h-4 w-4 text-[#77CF45]" />
            )}
            <span>{stageLabel[stage]}</span>
          </button>

          {disabledHint && !busy && (
            <p className="mt-2 text-center font-mono text-[11px] text-[#434E68]">{disabledHint}</p>
          )}
        </div>
      </section>
    </form>
  );
}
