"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Clock,
  EyeOff,
  FileImage,
  FileText,
  Flame,
  KeyRound,
  Loader2,
  Lock,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Stamp,
  Trash2,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { PrinterPickerModal } from "@/components/PrinterPickerModal";
import type { PrintMethod } from "@/lib/direct-print";
import {
  decryptDocumentEnvelope,
  hashPinClient,
  importDecryptionKey,
  zeroBuffer,
} from "@/lib/crypto";
import {
  formatCountdown,
  type PublicSessionMeta,
  type SseReceiverEvent,
  type WipeReason,
} from "@/lib/types";

interface ReceiverPrintClientProps {
  sessionId: string;
}

type ReceiverStage =
  | "loading"
  | "ready"
  | "decrypting"
  | "rendering"
  | "printing"
  | "cleaning"
  | "wiped"
  | "error";

const MAX_CANVAS_SIDE = 4096;
const MAX_CANVAS_PIXELS = 16_000_000;

function formatWatermarkTimestamp(): string {
  return new Date().toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function drawWatermarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rawTemplate: string
) {
  const text = rawTemplate.replace(/\[TIMESTAMP\]/gi, formatWatermarkTimestamp());
  ctx.save();

  const fontSize = Math.max(18, Math.round(Math.min(width, height) * 0.026));
  ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.fillStyle = "rgba(21, 27, 44, 0.14)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const metrics = ctx.measureText(text);
  const stepX = Math.max(Math.round(metrics.width * 1.45), Math.round(width * 0.48));
  const stepY = Math.max(fontSize * 7, Math.round(height * 0.2));

  ctx.translate(width / 2, height / 2);
  ctx.rotate((-30 * Math.PI) / 180);

  const diag = Math.hypot(width, height);
  for (let y = -diag; y <= diag; y += stepY) {
    for (let x = -diag; x <= diag; x += stepX) {
      ctx.fillText(text, x, y);
    }
  }

  ctx.restore();
}

export function ReceiverPrintClient({ sessionId }: ReceiverPrintClientProps) {
  const [stage, setStage] = useState<ReceiverStage>("loading");
  const [meta, setMeta] = useState<PublicSessionMeta | null>(null);
  const [hasKeyFragment, setHasKeyFragment] = useState(true);
  const [pin, setPin] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const [wipeReason, setWipeReason] = useState<WipeReason | null>(null);
  const [privacyBlurred, setPrivacyBlurred] = useState(false);
  const [printerModalOpen, setPrinterModalOpen] = useState(false);
  const [lifecycleNote, setLifecycleNote] = useState<string>("Waiting for authorization");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [antiLeakToast, setAntiLeakToast] = useState<string | null>(null);

  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasesRef = useRef<HTMLCanvasElement[]>([]);
  const buffersRef = useRef<Array<Uint8Array | ArrayBuffer>>([]);
  const keyFragmentRef = useRef<string>("");
  const receiverTokenRef = useRef<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const wipedRef = useRef(false);
  const isUnlockingRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setAntiLeakToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setAntiLeakToast(null), 2600);
  }, []);

  const reportStatus = useCallback(
    async (
      status: "PRINT_TRIGGERED" | "WIPED",
      reason?: WipeReason,
      method?: PrintMethod
    ) => {
      const token = receiverTokenRef.current;
      if (!token) return;
      try {
        await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/status`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Receiver-Token": token,
          },
          body: JSON.stringify({ status, reason, method }),
          cache: "no-store",
          keepalive: true,
        });
      } catch {
        // best-effort notification
      }
    },
    [sessionId]
  );

  const wipeMemoryAndDom = useCallback(
    (reason: WipeReason, notifyServer: boolean) => {
      if (wipedRef.current) return;
      wipedRef.current = true;
      setLifecycleNote("Session cleanup initiated");
      setStage("cleaning");

      for (const canvas of canvasesRef.current) {
        try {
          const ctx = canvas.getContext("2d");
          if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
          canvas.width = 0;
          canvas.height = 0;
          canvas.remove();
        } catch {
          // ignore
        }
      }
      canvasesRef.current = [];
      if (canvasContainerRef.current) {
        canvasContainerRef.current.innerHTML = "";
      }

      for (const buf of buffersRef.current) zeroBuffer(buf);
      buffersRef.current = [];

      keyFragmentRef.current = "";
      try {
        if (window.location.hash) {
          window.history.replaceState(null, "", window.location.pathname);
        }
      } catch {
        // ignore
      }

      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }

      if (notifyServer) {
        void reportStatus("WIPED", reason);
      }

      receiverTokenRef.current = null;
      setPrinterModalOpen(false);
      setWipeReason(reason);
      setPageCount(0);
      setPrivacyBlurred(false);
      setLifecycleNote(reason === "EXPIRED" ? "Session expired" : "Session destroyed");
      setStage("wiped");
    },
    [reportStatus]
  );

  useEffect(() => {
    const hashKey = window.location.hash.replace(/^#/, "").trim();
    keyFragmentRef.current = hashKey;
    setHasKeyFragment(hashKey.length >= 40);

    fetch(`/api/sessions/${encodeURIComponent(sessionId)}/meta`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json()) as PublicSessionMeta;
        setMeta(data);

        if (!data.exists) {
          setErrorMsg("This print link does not exist or is no longer available.");
          setStage("error");
          return;
        }
        if (data.status === "EXPIRED") {
          setWipeReason("EXPIRED");
          setLifecycleNote("Session expired");
          setStage("wiped");
          return;
        }
        if (data.status === "WIPED") {
          setWipeReason(data.wipeReason ?? "REMOTE_KILL");
          setLifecycleNote("Session destroyed");
          setStage("wiped");
          return;
        }
        if (data.status !== "UPLOADED") {
          setErrorMsg(
            "This one-time print link has already been opened and removed from the server."
          );
          setStage("error");
          return;
        }
        setLifecycleNote("Waiting for authorization");
        setStage("ready");
      })
      .catch(() => {
        setErrorMsg("Unable to reach PrintDrop. Please check your connection and try again.");
        setStage("error");
      });
  }, [sessionId]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      showToast("Right-click is disabled inside this temporary session.");
    };

    const handleDragStart = (e: DragEvent) => {
      e.preventDefault();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && (key === "s" || key === "p" || key === "u" || key === "c")) {
        e.preventDefault();
        e.stopPropagation();
        showToast(
          key === "p"
            ? "Use the PrintDrop print button — direct Ctrl+P is disabled."
            : "Saving and copying shortcuts are disabled in this session."
        );
      }
      if (e.key === "PrintScreen") {
        setPrivacyBlurred(true);
        showToast("Preview blurred while switching capture context.");
        setTimeout(() => {
          if (document.hasFocus()) setPrivacyBlurred(false);
        }, 1800);
      }
    };

    const handleBlur = () => setPrivacyBlurred(true);
    const handleFocus = () => setPrivacyBlurred(false);
    const handleVisibility = () => {
      setPrivacyBlurred(document.visibilityState !== "visible");
    };
    const handleAfterPrint = () => {
      if (!wipedRef.current && receiverTokenRef.current) {
        wipeMemoryAndDom("PRINTED", true);
      }
    };

    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("dragstart", handleDragStart);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("afterprint", handleAfterPrint);

    return () => {
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("dragstart", handleDragStart);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("afterprint", handleAfterPrint);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [showToast, wipeMemoryAndDom]);

  useEffect(() => {
    const handleUnload = () => {
      if (!wipedRef.current && receiverTokenRef.current) {
        for (const buf of buffersRef.current) zeroBuffer(buf);
        buffersRef.current = [];
        for (const canvas of canvasesRef.current) {
          const ctx = canvas.getContext("2d");
          if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
          canvas.width = 0;
          canvas.height = 0;
        }
      }
    };
    window.addEventListener("beforeunload", handleUnload);
    return () => window.removeEventListener("beforeunload", handleUnload);
  }, []);

  const connectKillSwitchSse = useCallback(
    (receiverToken: string) => {
      if (eventSourceRef.current) eventSourceRef.current.close();
      const es = new EventSource(
        `/api/sessions/${encodeURIComponent(sessionId)}/events?receiverToken=${encodeURIComponent(receiverToken)}`
      );
      es.addEventListener("kill", (raw: MessageEvent<string>) => {
        try {
          const parsed = JSON.parse(raw.data) as SseReceiverEvent;
          wipeMemoryAndDom(parsed.reason ?? "REMOTE_KILL", false);
        } catch {
          wipeMemoryAndDom("REMOTE_KILL", false);
        }
      });
      eventSourceRef.current = es;
    },
    [sessionId, wipeMemoryAndDom]
  );

  const renderPdfToCanvases = async (
    pdfBytes: Uint8Array,
    watermarkText: string | null
  ): Promise<number> => {
    const container = canvasContainerRef.current;
    if (!container) throw new Error("Canvas container unavailable.");
    container.innerHTML = "";
    canvasesRef.current = [];

    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

    const workerCopy = new Uint8Array(pdfBytes.byteLength);
    workerCopy.set(pdfBytes);
    buffersRef.current.push(workerCopy);

    const loadingTask = pdfjs.getDocument({
      data: workerCopy,
      disableCreateObjectURL: true,
      isEvalSupported: false,
    } as Parameters<typeof pdfjs.getDocument>[0]);

    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;

    try {
      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        if (wipedRef.current) break;

        const page = await pdfDoc.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1.0 });

        let scale = 3.0;
        const maxSideScale = MAX_CANVAS_SIDE / Math.max(baseViewport.width, baseViewport.height);
        const maxAreaScale = Math.sqrt(
          MAX_CANVAS_PIXELS / Math.max(1, baseViewport.width * baseViewport.height)
        );
        scale = Math.max(1.25, Math.min(scale, maxSideScale, maxAreaScale));

        const viewport = page.getViewport({ scale });
        const wrapper = document.createElement("div");
        wrapper.className =
          "print-canvas-wrapper relative overflow-hidden rounded-md border border-[#DCDDD4] bg-white";

        const canvas = document.createElement("canvas");
        canvas.className = "print-canvas-page";
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);

        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) throw new Error("Failed to initialize 2D canvas context.");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({
          canvas,
          canvasContext: ctx,
          viewport,
          intent: "print",
        }).promise;

        if (watermarkText) {
          drawWatermarkOnCanvas(ctx, canvas.width, canvas.height, watermarkText);
        }

        wrapper.appendChild(canvas);
        container.appendChild(wrapper);
        canvasesRef.current.push(canvas);
        page.cleanup();
      }
    } finally {
      try {
        await loadingTask.destroy();
      } catch {
        // ignore
      }
      zeroBuffer(workerCopy);
    }

    return totalPages;
  };

  const renderImageToCanvas = async (
    imageBytes: Uint8Array,
    mimeType: string,
    watermarkText: string | null
  ): Promise<number> => {
    const container = canvasContainerRef.current;
    if (!container) throw new Error("Canvas container unavailable.");
    container.innerHTML = "";
    canvasesRef.current = [];

    const blobBuffer = new ArrayBuffer(imageBytes.byteLength);
    new Uint8Array(blobBuffer).set(imageBytes);
    const blob = new Blob([blobBuffer], { type: mimeType });

    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(blob);

      const isLandscape = bitmap.width > bitmap.height;
      const canvasW = isLandscape ? 3508 : 2480;
      const canvasH = isLandscape ? 2480 : 3508;
      const margin = 90;

      const drawMaxW = canvasW - margin * 2;
      const drawMaxH = canvasH - margin * 2;
      const fitScale = Math.min(drawMaxW / bitmap.width, drawMaxH / bitmap.height);
      const drawW = Math.round(bitmap.width * fitScale);
      const drawH = Math.round(bitmap.height * fitScale);
      const offsetX = Math.round((canvasW - drawW) / 2);
      const offsetY = Math.round((canvasH - drawH) / 2);

      const wrapper = document.createElement("div");
      wrapper.className =
        "print-canvas-wrapper relative overflow-hidden rounded-md border border-[#DCDDD4] bg-white";

      const canvas = document.createElement("canvas");
      canvas.className = "print-canvas-page";
      canvas.width = canvasW;
      canvas.height = canvasH;

      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) throw new Error("Failed to initialize 2D canvas context.");

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvasW, canvasH);
      ctx.drawImage(bitmap, offsetX, offsetY, drawW, drawH);

      if (watermarkText) {
        drawWatermarkOnCanvas(ctx, canvasW, canvasH, watermarkText);
      }

      wrapper.appendChild(canvas);
      container.appendChild(wrapper);
      canvasesRef.current.push(canvas);
    } finally {
      if (bitmap) bitmap.close();
      zeroBuffer(blobBuffer);
    }

    return 1;
  };

  const handleUnlockAndPrint = async () => {
    if (isUnlockingRef.current || wipedRef.current) return;
    setPinError(null);
    setErrorMsg(null);

    const keyBase64 = keyFragmentRef.current;
    if (!keyBase64) {
      setErrorMsg(
        "The decryption key is missing from the link fragment (#...). Please ask the sender to share the complete link."
      );
      return;
    }

    let pinHash: string | undefined;
    if (meta?.hasPin) {
      if (!/^\d{4}$/.test(pin)) {
        setPinError("Enter the 4-digit PIN provided by the sender.");
        return;
      }
      pinHash = await hashPinClient(pin);
    }

    isUnlockingRef.current = true;
    setLifecycleNote("Decrypting document");
    setStage("decrypting");

    let ciphertextBuffer: ArrayBuffer | null = null;
    let plainFileBytes: Uint8Array | null = null;

    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/consume`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pinHash ? { pinHash } : {}),
        cache: "no-store",
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
        };

        if (data.code === "PIN_INVALID" || data.code === "PIN_REQUIRED") {
          setPinError(data.error || "Incorrect PIN.");
          setLifecycleNote("Waiting for authorization");
          setStage("ready");
          isUnlockingRef.current = false;
          return;
        }
        if (data.code === "PIN_LOCKOUT") {
          wipeMemoryAndDom("PIN_LOCKOUT", false);
          return;
        }
        if (data.code === "EXPIRED") {
          wipeMemoryAndDom("EXPIRED", false);
          return;
        }
        if (data.code === "WIPED") {
          wipeMemoryAndDom("REMOTE_KILL", false);
          return;
        }

        setErrorMsg(data.error || "Could not unlock this document.");
        setStage("error");
        isUnlockingRef.current = false;
        return;
      }

      const ivBase64Url = res.headers.get("X-PrintDrop-IV") || "";
      const receiverToken = res.headers.get("X-PrintDrop-Receiver-Token") || "";
      if (!ivBase64Url || !receiverToken) {
        throw new Error("Server returned incomplete encryption headers.");
      }

      receiverTokenRef.current = receiverToken;
      connectKillSwitchSse(receiverToken);

      ciphertextBuffer = await res.arrayBuffer();
      buffersRef.current.push(ciphertextBuffer);

      const cryptoKey = await importDecryptionKey(keyBase64);
      const { meta: envMeta, fileBytes } = await decryptDocumentEnvelope(
        ciphertextBuffer,
        ivBase64Url,
        cryptoKey
      );

      zeroBuffer(ciphertextBuffer);
      ciphertextBuffer = null;

      plainFileBytes = fileBytes;
      buffersRef.current.push(plainFileBytes);

      if (wipedRef.current) {
        zeroBuffer(plainFileBytes);
        return;
      }

      setLifecycleNote("Preparing print canvas");
      setStage("rendering");

      let renderedPages = 0;
      if (envMeta.mimeType === "application/pdf") {
        renderedPages = await renderPdfToCanvases(plainFileBytes, envMeta.watermarkText);
      } else {
        renderedPages = await renderImageToCanvas(
          plainFileBytes,
          envMeta.mimeType,
          envMeta.watermarkText
        );
      }

      zeroBuffer(plainFileBytes);
      plainFileBytes = null;

      if (wipedRef.current) return;

      setPageCount(renderedPages);
      setLifecycleNote("Printing initiated");
      setStage("printing");

      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );

      if (!wipedRef.current) {
        setPrinterModalOpen(true);
      }
    } catch (err) {
      if (ciphertextBuffer) zeroBuffer(ciphertextBuffer);
      if (plainFileBytes) zeroBuffer(plainFileBytes);
      if (!wipedRef.current) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Decryption failed. The link key may be invalid or corrupted."
        );
        setStage("error");
      }
    } finally {
      isUnlockingRef.current = false;
    }
  };

  const handleDirectPrintSuccess = useCallback(
    async (method: PrintMethod) => {
      setLifecycleNote("Printing initiated");
      await reportStatus("PRINT_TRIGGERED", undefined, method);
      setTimeout(() => {
        if (!wipedRef.current) {
          wipeMemoryAndDom("PRINTED", true);
        }
      }, 650);
    },
    [reportStatus, wipeMemoryAndDom]
  );

  const handleFallbackBrowserPrint = useCallback(async () => {
    setPrinterModalOpen(false);
    setLifecycleNote("Print dialog opened");
    await reportStatus("PRINT_TRIGGERED", undefined, "BROWSER_PRINT");
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 120)))
    );
    if (!wipedRef.current) {
      window.print();
    }
  }, [reportStatus]);

  const remainingSeconds = meta?.expiresAt
    ? Math.max(0, Math.ceil((meta.expiresAt - nowMs) / 1000))
    : 0;

  return (
    <div className="print-root no-leak-surface flex min-h-screen flex-col bg-[#F5F2E9] text-[#151B2C]">
      {/* Privacy blur overlay when unfocused */}
      {privacyBlurred && stage !== "wiped" && stage !== "error" && (
        <div className="no-print fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#05070E]/90 px-6 text-center text-[#F4F1EA] backdrop-blur-xl">
          <EyeOff className="mb-3 h-10 w-10 text-[#77CF45]" />
          <h2 className="font-display text-xl font-bold">PREVIEW_PAUSED</h2>
          <p className="mt-2 max-w-sm text-sm text-[#818BA6]">
            Blurred while this tab is unfocused. Return here to continue printing.
          </p>
        </div>
      )}

      {/* Anti-leak Toast */}
      {antiLeakToast && (
        <div className="no-print fixed bottom-5 left-1/2 z-50 -translate-x-1/2 border border-[#77CF45]/40 bg-[#05070E] px-4 py-2 font-mono text-xs text-[#F4F1EA] shadow-lg">
          {antiLeakToast}
        </div>
      )}

      {/* Header */}
      <header
        className={`no-print w-full border-b border-[#D4D0C5] bg-[#F4F1EA] ${
          privacyBlurred && stage !== "wiped" ? "privacy-shield-blur" : ""
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
          <Link href="/" className="rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#77CF45]">
            <BrandLogo />
          </Link>
          <span className="inline-flex items-center gap-1.5 border border-[#05070E] bg-[#05070E] px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#77CF45]">
            <Lock className="h-3 w-3" />
            TEMP_PRINT_SESSION
          </span>
        </div>
      </header>

      {/* Main content */}
      <div
        className={`no-print jev-dot-grid mx-auto flex w-full max-w-7xl flex-1 flex-col px-5 sm:px-8 ${
          stage === "printing" ? "py-6" : "justify-center py-10 sm:py-14"
        } ${privacyBlurred && stage !== "wiped" ? "privacy-shield-blur" : ""}`}
      >
        {/* Loading */}
        {stage === "loading" && (
          <div className="mx-auto flex w-full max-w-md flex-col items-center justify-center rounded-lg border border-[#DCDDD4] bg-[#FFFFFF] px-6 py-16 text-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#387D5B]" />
            <p className="mt-4 font-serif text-xl text-[#151B2C]">Checking print link…</p>
            <p className="mt-1 text-xs text-[#525866]">This does not consume the session.</p>
          </div>
        )}

        {/* Ready Gate */}
        {stage === "ready" && meta && (
          <div className="jev-panel grid w-full grid-cols-1 overflow-hidden border border-[#05070E] bg-[#FFFFFF] lg:grid-cols-12">
            {/* Left: Blurred Document Preview */}
            <div className="relative flex min-h-[300px] flex-col items-center justify-center border-b border-[#D4D0C5] bg-[#EAE6DC] p-10 lg:col-span-5 lg:border-r lg:border-b-0">
              <div
                aria-hidden="true"
                className="pointer-events-none flex h-60 w-44 flex-col gap-3 border border-[#D4D0C5] bg-white p-5 shadow-md blur-[5px]"
              >
                <div className="h-3 w-20 bg-[#05070E]/80" />
                <div className="h-2 w-full bg-[#D4D0C5]" />
                <div className="h-2 w-5/6 bg-[#D4D0C5]" />
                <div className="h-2 w-4/5 bg-[#D4D0C5]" />
                <div className="mt-2 h-12 w-full bg-[#D3E2B9]" />
                <div className="h-2 w-full bg-[#D4D0C5]" />
                <div className="h-2 w-2/3 bg-[#D4D0C5]" />
              </div>

              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#05070E]/15">
                <div className="inline-flex items-center gap-2 bg-[#05070E] px-4 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#77CF45]">
                  {meta.mimeType === "application/pdf" ? (
                    <FileText className="h-3.5 w-3.5" />
                  ) : (
                    <FileImage className="h-3.5 w-3.5" />
                  )}
                  <span>{meta.mimeType === "application/pdf" ? "ENCRYPTED_PDF" : "ENCRYPTED_IMAGE"}</span>
                </div>
                <p className="mt-2.5 border border-[#D4D0C5] bg-[#F4F1EA] px-3 py-1 font-mono text-[10px] text-[#434E68]">
                  LOCKED_UNTIL_UNLOCK
                </p>
              </div>
            </div>

            {/* Right: Authorization & Print Button */}
            <div className="flex flex-col justify-between p-7 sm:p-10 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#193061]">
                    [{lifecycleNote}]
                  </span>
                  <span className="inline-flex items-center gap-1.5 border border-[#05070E] bg-[#05070E] px-2.5 py-1 font-mono text-xs font-bold text-[#77CF45]">
                    <Clock className="h-3.5 w-3.5" />
                    {formatCountdown(remainingSeconds)}
                  </span>
                </div>

                <h1 className="mt-4 font-display text-2xl leading-[1.15] font-bold tracking-[-0.02em] text-[#05070E] sm:text-4xl">
                  Your document is ready to print.
                </h1>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#434E68]">
                  Your document will be prepared in the browser for printing. No ordinary
                  file-download action is required.
                </p>

                <div className="mt-6 flex flex-wrap gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em]">
                  {meta.hasPin && (
                    <span className="inline-flex items-center gap-1.5 bg-[#5D4EAB]/12 px-2.5 py-1.5 text-[#5D4EAB]">
                      <KeyRound className="h-3.5 w-3.5" />
                      PIN_REQUIRED
                    </span>
                  )}
                  {meta.hasWatermark && (
                    <span className="inline-flex items-center gap-1.5 bg-[#EAE6DC] px-2.5 py-1.5 text-[#05070E]">
                      <Stamp className="h-3.5 w-3.5 text-[#193061]" />
                      WATERMARK_ON
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 bg-[#D3E2B9] px-2.5 py-1.5 text-[#05070E]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#69B649]" />
                    ONE_TIME_ACCESS
                  </span>
                </div>

                {!hasKeyFragment && (
                  <div className="mt-5 flex items-start gap-2.5 border border-[#B9382C]/40 bg-[#B9382C]/10 p-3.5 text-xs font-medium text-[#7A241B]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B9382C]" />
                    <span>
                      The key fragment (<code className="font-mono">#...</code>) is missing from
                      this URL. Ask the customer to resend the full link.
                    </span>
                  </div>
                )}

                {meta.hasPin && (
                  <div className="mt-6">
                    <label
                      htmlFor="receiver-pin-input"
                      className="mb-2 block font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#434E68]"
                    >
                      Four-digit verbal PIN
                    </label>
                    <input
                      id="receiver-pin-input"
                      type="text"
                      inputMode="numeric"
                      pattern="\d{4}"
                      maxLength={4}
                      autoFocus
                      value={pin}
                      onChange={(e) => {
                        setPin(e.target.value.replace(/\D/g, "").slice(0, 4));
                        setPinError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && pin.length === 4) {
                          void handleUnlockAndPrint();
                        }
                      }}
                      placeholder="••••"
                      className="w-full max-w-xs border border-[#05070E] bg-[#F4F1EA] px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.55em] text-[#05070E] focus:border-[#193061] focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#77CF45]/40"
                    />
                    {pinError && (
                      <p className="mt-2 text-xs font-semibold text-[#B9382C]">{pinError}</p>
                    )}
                  </div>
                )}

                {errorMsg && (
                  <div className="mt-5 border border-[#B9382C]/40 bg-[#B9382C]/10 p-3.5 text-xs font-medium text-[#7A241B]">
                    {errorMsg}
                  </div>
                )}
              </div>

              <div className="mt-8 border-t border-[#D4D0C5] pt-6">
                <button
                  type="button"
                  disabled={!hasKeyFragment || (Boolean(meta.hasPin) && pin.length !== 4)}
                  onClick={() => void handleUnlockAndPrint()}
                  className="flex w-full items-center justify-center gap-2.5 rounded-sm bg-[#05070E] px-6 py-4 font-mono text-xs font-bold uppercase tracking-[0.1em] text-[#F4F1EA] transition-colors hover:bg-[#193061] disabled:cursor-not-allowed disabled:bg-[#D4D0C5] disabled:text-[#434E68]"
                >
                  <Printer className="h-4 w-4 text-[#77CF45]" />
                  Unlock &amp; print document
                </button>
                <p className="mt-2.5 text-center font-mono text-[10px] text-[#434E68]">
                  SINGLE_USE_SESSION // NO_ORDINARY_DOWNLOAD
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Decrypting / Rendering / Cleaning */}
        {(stage === "decrypting" || stage === "rendering" || stage === "cleaning") && (
          <div className="mx-auto flex w-full max-w-md flex-col items-center justify-center rounded-lg border border-[#DCDDD4] bg-[#FFFFFF] px-8 py-16 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#387D5B]" />
            <h2 className="mt-5 font-serif text-2xl text-[#151B2C]">
              {stage === "decrypting"
                ? "Decrypting document"
                : stage === "rendering"
                  ? "Preparing print canvas"
                  : "Session cleanup initiated"}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#525866]">
              {stage === "decrypting"
                ? "The encrypted server copy has been removed on unlock."
                : stage === "rendering"
                  ? "Rendering crisp high-DPI pages inside browser memory."
                  : "Clearing application-managed canvases, keys, and buffers."}
            </p>
          </div>
        )}

        {/* Printing Active Notice */}
        {stage === "printing" && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#DCDDD4] bg-[#EAE8DE] px-6 py-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#387D5B]">
                {lifecycleNote}
              </p>
              <h2 className="mt-0.5 font-serif text-xl text-[#151B2C]">
                {pageCount} page{pageCount === 1 ? "" : "s"} prepared for printing
              </h2>
              <p className="mt-0.5 text-xs text-[#525866]">
                Pages stay blurred on screen and clear when printed. Note: browsers do not confirm physical printer completion.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setPrinterModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#172820] px-4 py-2 text-xs font-semibold text-[#F5F2E9] hover:bg-[#387D5B]"
              >
                <Printer className="h-3.5 w-3.5" />
                Choose printer
              </button>
              <button
                type="button"
                onClick={() => void handleFallbackBrowserPrint()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDDD4] bg-[#F5F2E9] px-4 py-2 text-xs font-semibold text-[#151B2C] hover:border-[#172820]"
              >
                System print
              </button>
              <button
                type="button"
                onClick={() => wipeMemoryAndDom("MANUAL_WIPE", true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#9E3328] px-4 py-2 text-xs font-semibold text-[#F5F2E9] hover:bg-[#7A241B]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Finish &amp; destroy
              </button>
            </div>
          </div>
        )}

        {/* Section 7: Elevated Session Destroyed Screen */}
        {stage === "wiped" && (
          <div className="jev-panel animate-pd-scale mx-auto w-full max-w-xl border border-[#05070E] bg-[#FFFFFF] px-8 py-14 text-center sm:px-12">
            <div className="mx-auto flex h-14 w-14 items-center justify-center bg-[#05070E] text-[#77CF45]">
              <Flame className="h-7 w-7" />
            </div>
            <p className="mt-6 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#69B649]">
              TEMPORARY_ACCESS_REVOKED
            </p>
            <h1 className="mt-2 font-display text-2xl leading-[1.2] font-bold text-[#05070E] sm:text-3xl">
              Session destroyed. Safe to close.
            </h1>
            <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-[#434E68]">
              {wipeReason === "EXPIRED"
                ? "The expiration timer ended and available application-managed document data and credentials were cleared."
                : wipeReason === "PIN_LOCKOUT"
                  ? "This session ended after too many incorrect PIN attempts. Available application-managed data was cleared."
                  : "The temporary print session has ended. Available application-managed document data and access credentials have been cleared."}
            </p>
            <div className="mt-8 border-t border-[#D4D0C5] pt-5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#818BA6]">
              OS print spoolers &amp; printer memory sit outside browser control
            </div>
          </div>
        )}

        {/* Error Screen */}
        {stage === "error" && (
          <div className="mx-auto w-full max-w-md rounded-lg border border-[#DCDDD4] bg-[#FFFFFF] px-8 py-14 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#9E3328]/10 text-[#9E3328]">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <h1 className="mt-5 font-serif text-2xl text-[#151B2C]">
              Unable to open print link
            </h1>
            <p className="mx-auto mt-2.5 text-sm leading-relaxed text-[#525866]">
              {errorMsg || "This link is no longer valid."}
            </p>
          </div>
        )}
      </div>

      {/* Print-Only Canvas Surface: blurred on screen, sharp in @media print */}
      <div
        ref={canvasContainerRef}
        aria-label="Protected print canvas container"
        className={`print-only-container mx-auto w-full max-w-6xl gap-5 px-5 pb-12 sm:px-8 md:grid-cols-2 ${
          stage === "printing" || stage === "rendering" ? "grid" : "hidden"
        } ${privacyBlurred ? "privacy-shield-blur" : ""}`}
      />

      {/* Custom Printer Picker Modal */}
      <PrinterPickerModal
        open={printerModalOpen && stage === "printing"}
        pageCount={pageCount}
        getCanvases={() => canvasesRef.current}
        onDirectPrintSuccess={(method) => void handleDirectPrintSuccess(method)}
        onFallbackBrowserPrint={() => void handleFallbackBrowserPrint()}
        onCancelAndDestroy={() => wipeMemoryAndDom("MANUAL_WIPE", true)}
        onClose={() => setPrinterModalOpen(false)}
      />
    </div>
  );
}
