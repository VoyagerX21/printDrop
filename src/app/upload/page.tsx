import type { Metadata } from "next";
import Link from "next/link";
import { Lock } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { SenderUploadForm } from "@/components/SenderUploadForm";

export const metadata: Metadata = {
  title: "Prepare Document",
  description:
    "Upload a PDF, JPG, or PNG, set an expiration timer, optional verbal PIN, and watermark, and generate an encrypted one-time print link right in your browser.",
  alternates: { canonical: "/upload" },
};

export default function UploadPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F4F1EA] text-[#05070E]">
      <header className="w-full border-b border-[#D4D0C5] bg-[#F4F1EA]">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
          <Link
            href="/"
            className="rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#77CF45]"
          >
            <BrandLogo />
          </Link>
          <div className="flex items-center gap-4">
            <Link
              href="/security"
              className="hidden font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[#434E68] hover:text-[#05070E] sm:inline"
            >
              SECURITY
            </Link>
            <span className="inline-flex items-center gap-1.5 border border-[#D4D0C5] bg-[#D3E2B9]/60 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#05070E]">
              <Lock className="h-3 w-3 text-[#69B649]" />
              CLIENT_ENCRYPTED
            </span>
          </div>
        </div>
      </header>

      <main className="jev-dot-grid mx-auto flex w-full max-w-7xl flex-1 flex-col px-5 py-9 sm:px-8 sm:py-12">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[#D4D0C5] pb-5">
          <div>
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#193061]">
              [WORKSPACE // CREATE_SESSION]
            </span>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-[-0.02em] text-[#05070E] sm:text-4xl">
              Prepare your document for printing.
            </h1>
          </div>
          <p className="max-w-sm text-xs leading-relaxed text-[#434E68]">
            Upload your document, configure access rules, and optionally classify its filename with
            Jev System One.
          </p>
        </div>

        <SenderUploadForm />
      </main>
    </div>
  );
}
