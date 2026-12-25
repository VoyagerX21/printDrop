"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Bluetooth,
  Cable,
  CheckCircle2,
  Flag,
  Loader2,
  Printer,
  ShieldCheck,
  Trash2,
  Usb,
  X,
} from "lucide-react";
import {
  connectAndPrintBluetooth,
  connectAndPrintSerial,
  connectAndPrintUsb,
  getDirectPrintCapabilities,
  printViaLocalAgent,
  probeLocalAgentPrinters,
  type DirectPrintCapabilities,
  type LocalAgentPrinter,
  type PrintMethod,
} from "@/lib/direct-print";

interface PrinterPickerModalProps {
  open: boolean;
  pageCount: number;
  getCanvases: () => HTMLCanvasElement[];
  onDirectPrintSuccess: (method: PrintMethod, printerName: string) => void;
  onFallbackBrowserPrint: () => void;
  onCancelAndDestroy: () => void;
  onClose?: () => void;
}

export function PrinterPickerModal({
  open,
  pageCount,
  getCanvases,
  onDirectPrintSuccess,
  onFallbackBrowserPrint,
  onCancelAndDestroy,
  onClose,
}: PrinterPickerModalProps) {
  const [caps, setCaps] = useState<DirectPrintCapabilities>({
    webBluetooth: false,
    webUsb: false,
    webSerial: false,
  });
  const [agentPrinters, setAgentPrinters] = useState<LocalAgentPrinter[] | null>(null);
  const [paperWidth, setPaperWidth] = useState<384 | 576>(576);
  const [busyMode, setBusyMode] = useState<PrintMethod | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reportedNoPrinter, setReportedNoPrinter] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCaps(getDirectPrintCapabilities());
    setErrorMsg(null);
    setStatusMsg(null);
    setReportedNoPrinter(false);
    void probeLocalAgentPrinters().then(setAgentPrinters);
  }, [open]);

  if (!open) return null;

  const busy = busyMode !== null;

  const runDirectPrint = async (
    method: PrintMethod,
    runner: (onProgress: (m: string) => void) => Promise<string>
  ) => {
    setErrorMsg(null);
    setBusyMode(method);
    setStatusMsg("Starting printer connection…");
    try {
      const printerName = await runner((msg) => setStatusMsg(msg));
      setStatusMsg(`Sent to ${printerName}. Initiating session cleanup…`);
      onDirectPrintSuccess(method, printerName);
    } catch (err) {
      setStatusMsg(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "No compatible direct printer responded. You can switch to the browser print fallback below."
      );
      setReportedNoPrinter(true);
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="printer-picker-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#05070E]/75 p-4 backdrop-blur-sm"
    >
      <div className="jev-panel animate-pd-scale flex w-full max-w-2xl flex-col overflow-hidden border border-[#05070E] bg-[#F4F1EA] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 bg-[#05070E] px-6 py-4 text-[#F4F1EA]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#77CF45]/40 bg-[#77CF45]/10 text-[#77CF45]">
              <Printer className="h-4 w-4" />
            </div>
            <div>
              <h2 id="printer-picker-title" className="font-display text-base font-bold">
                Connect a printer
              </h2>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#818BA6]">
                {pageCount} page{pageCount === 1 ? "" : "s"} in browser RAM
              </p>
            </div>
          </div>
          {onClose && !busy && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close printer picker"
              className="rounded-sm p-1.5 text-[#818BA6] hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="space-y-4 p-6">
          {agentPrinters && agentPrinters.length > 0 && (
            <div className="border border-[#69B649] bg-[#D3E2B9]/35 p-4">
              <p className="mb-2.5 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#05070E]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#69B649]" />
                LOCAL_AGENT_PHYSICAL_PRINTERS
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {agentPrinters.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runDirectPrint("LOCAL_AGENT", (cb) =>
                        printViaLocalAgent(p.id, getCanvases(), cb)
                      )
                    }
                    className="flex items-center justify-between gap-2 border border-[#05070E] bg-[#FFFFFF] px-3.5 py-2.5 text-left font-mono text-xs font-bold text-[#05070E] hover:bg-[#77CF45] disabled:opacity-50"
                  >
                    <span className="truncate">{p.name}</span>
                    <span className="shrink-0 text-[10px]">PRINT</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={busy || !caps.webBluetooth}
              onClick={() =>
                void runDirectPrint("DIRECT_BLUETOOTH", (cb) =>
                  connectAndPrintBluetooth(getCanvases(), paperWidth, cb)
                )
              }
              className="group flex flex-col justify-between border border-[#D4D0C5] bg-[#FFFFFF] p-4 text-left transition-colors hover:border-[#05070E] disabled:cursor-not-allowed disabled:bg-[#EAE6DC]/70 disabled:opacity-60"
            >
              <div className="flex w-full items-center justify-between">
                <div className="flex h-9 w-9 items-center justify-center border border-[#05070E] bg-[#F4F1EA] text-[#05070E] group-hover:bg-[#05070E] group-hover:text-[#77CF45]">
                  {busyMode === "DIRECT_BLUETOOTH" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Bluetooth className="h-4 w-4" />
                  )}
                </div>
                <span
                  className={`font-mono text-[10px] font-bold uppercase ${
                    caps.webBluetooth ? "text-[#69B649]" : "text-[#818BA6]"
                  }`}
                >
                  {caps.webBluetooth ? "READY" : "N/A"}
                </span>
              </div>
              <div className="mt-4">
                <p className="font-display text-sm font-bold text-[#05070E]">Bluetooth printer</p>
                <p className="mt-1 text-xs text-[#434E68]">
                  BLE thermal or portable ESC/POS printer.
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={busy || !caps.webUsb}
              onClick={() =>
                void runDirectPrint("DIRECT_USB", (cb) =>
                  connectAndPrintUsb(getCanvases(), paperWidth, cb)
                )
              }
              className="group flex flex-col justify-between border border-[#D4D0C5] bg-[#FFFFFF] p-4 text-left transition-colors hover:border-[#05070E] disabled:cursor-not-allowed disabled:bg-[#EAE6DC]/70 disabled:opacity-60"
            >
              <div className="flex w-full items-center justify-between">
                <div className="flex h-9 w-9 items-center justify-center border border-[#05070E] bg-[#F4F1EA] text-[#05070E] group-hover:bg-[#05070E] group-hover:text-[#77CF45]">
                  {busyMode === "DIRECT_USB" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Usb className="h-4 w-4" />
                  )}
                </div>
                <span
                  className={`font-mono text-[10px] font-bold uppercase ${
                    caps.webUsb ? "text-[#69B649]" : "text-[#818BA6]"
                  }`}
                >
                  {caps.webUsb ? "READY" : "N/A"}
                </span>
              </div>
              <div className="mt-4">
                <p className="font-display text-sm font-bold text-[#05070E]">USB cable printer</p>
                <p className="mt-1 text-xs text-[#434E68]">
                  Direct USB without browser print dialog.
                </p>
              </div>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#D4D0C5] bg-[#EAE6DC] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 font-mono text-[11px]">
              <span className="text-[#434E68]">ROLL_WIDTH:</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => setPaperWidth(384)}
                className={`px-2.5 py-1 font-bold ${
                  paperWidth === 384
                    ? "bg-[#05070E] text-[#77CF45]"
                    : "bg-[#F4F1EA] text-[#434E68]"
                }`}
              >
                58mm
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setPaperWidth(576)}
                className={`px-2.5 py-1 font-bold ${
                  paperWidth === 576
                    ? "bg-[#05070E] text-[#77CF45]"
                    : "bg-[#F4F1EA] text-[#434E68]"
                }`}
              >
                80mm
              </button>
            </div>

            {caps.webSerial && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runDirectPrint("DIRECT_SERIAL", (cb) =>
                    connectAndPrintSerial(getCanvases(), paperWidth, cb)
                  )
                }
                className="inline-flex items-center gap-1.5 border border-[#D4D0C5] bg-[#F4F1EA] px-2.5 py-1 font-mono text-[11px] text-[#05070E] hover:border-[#05070E] disabled:opacity-50"
              >
                {busyMode === "DIRECT_SERIAL" ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Cable className="h-3 w-3" />
                )}
                SERIAL_COM
              </button>
            )}
          </div>

          {statusMsg && (
            <div className="flex items-center gap-2.5 border border-[#69B649] bg-[#D3E2B9]/40 px-3.5 py-2.5 font-mono text-xs text-[#05070E]">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#69B649]" />
              <span>{statusMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 border border-[#5D4EAB]/40 bg-[#5D4EAB]/10 px-3.5 py-2.5 text-xs leading-relaxed text-[#05070E]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#5D4EAB]" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="border border-[#D4D0C5] bg-[#EAE6DC] p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-[#05070E]">
                  <Flag className="h-3.5 w-3.5 text-[#5D4EAB]" />
                  {reportedNoPrinter
                    ? "Direct printer unavailable — use fallback"
                    : "No direct printer found or standard A4 printer?"}
                </p>
                <p className="mt-0.5 text-[11px] text-[#434E68]">
                  Opens native browser print dialog and notifies sender.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={onFallbackBrowserPrint}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-sm bg-[#05070E] px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#F4F1EA] hover:bg-[#193061] disabled:opacity-50"
              >
                <Printer className="h-3.5 w-3.5 text-[#77CF45]" />
                Use system print
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D4D0C5] bg-[#EAE6DC]/70 px-6 py-3">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-[#434E68]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#69B649]" />
            CLEANUP_RUNS_AFTER_WORKFLOW
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={onCancelAndDestroy}
            className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#B9382C] hover:underline disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Cancel &amp; destroy
          </button>
        </div>
      </div>
    </div>
  );
}
