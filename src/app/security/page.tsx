import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, Info, Lock, ShieldAlert } from "lucide-react";
import { SiteNav } from "@/components/SiteNav";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Security",
  description:
    "How PrintOnce encrypts documents in the browser with AES-256-GCM, isolates decryption keys in the URL fragment, and where OS and printer boundaries begin.",
  alternates: { canonical: "/security" },
};

export default function SecurityPage() {
  return (
    <div className="min-h-screen bg-[#F4F1EA] text-[#05070E]">
      <SiteNav />

      <main>
        <section className="jev-dot-grid border-b border-[#D4D0C5] bg-[#F4F1EA] py-16 sm:py-20">
          <div className="mx-auto max-w-5xl px-5 sm:px-8">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#5D4EAB]">
              [SPEC // SECURITY_MODEL]
            </span>
            <h1 className="mt-4 font-display text-3xl leading-[1.15] font-bold tracking-[-0.02em] text-[#05070E] sm:text-5xl">
              Clear guarantees. Honest boundaries.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#434E68]">
              Good security documentation states both what the system enforces and where external OS
              or hardware limits begin.
            </p>
          </div>
        </section>

        <section className="border-b border-[#D4D0C5] bg-[#EAE6DC] py-16">
          <div className="mx-auto max-w-5xl space-y-12 px-5 sm:px-8">
            <div>
              <h2 className="flex items-center gap-2.5 font-display text-2xl font-bold text-[#05070E]">
                <CheckCircle2 className="h-5 w-5 text-[#69B649]" />
                Application-enforced protections
              </h2>
              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {[
                  {
                    title: "Client-side AES-256-GCM",
                    desc: "Fresh 256-bit key and 12-byte IV generated in browser RAM. Both document bytes and watermark text are encrypted before upload.",
                  },
                  {
                    title: "URL #fragment key isolation",
                    desc: "Decryption keys live after '#' in share links and are stripped by browsers from standard HTTP requests.",
                  },
                  {
                    title: "Atomic single-use fetch",
                    desc: "Unlocking executes Redis GETDEL (or RAM zero-delete) so payloads cannot be downloaded a second time.",
                  },
                  {
                    title: "Verbal PIN + atomic lockout",
                    desc: "4-digit PINs are hashed client-side (SHA-256), salted server-side with scrypt, and locked out atomically after 5 failed attempts.",
                  },
                  {
                    title: "Preview bot protection",
                    desc: "Messaging crawlers (WhatsApp, Telegram, Slack, Discord, Twitter, Facebook) receive static metadata only and never consume the session.",
                  },
                  {
                    title: "Canvas printing & cleanup",
                    desc: "Renders to HTML5 canvas elements rather than downloadable PDF URLs. Clears canvas dimensions, zeros buffers, and strips URL hashes on cleanup.",
                  },
                ].map((item) => (
                  <div key={item.title} className="jev-panel border border-[#D4D0C5] bg-[#FFFFFF] p-5">
                    <h3 className="font-display text-base font-bold text-[#05070E]">{item.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#434E68]">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            <div id="limits" className="border-t border-[#D4D0C5] pt-10 scroll-mt-20">
              <h2 className="flex items-center gap-2.5 font-display text-2xl font-bold text-[#05070E]">
                <ShieldAlert className="h-5 w-5 text-[#5D4EAB]" />
                External boundaries outside browser control
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#434E68]">
                Because the print shop&apos;s machine must decrypt the document to print it, a web
                app cannot control:
              </p>
              <ul className="mt-5 space-y-3 text-sm text-[#05070E]">
                {[
                  "OS print dialogs: Selecting Save as PDF or a virtual printer inside the native print fallback writes a file to disk.",
                  "OS & printer spoolers: Windows, macOS, Linux CUPS, and printer memory may retain temporary spool data.",
                  "Physical capture: Phone cameras and photocopiers cannot be stopped by software.",
                  "Hostile browser control: Extensions, screen recorders, or DevTools on the recipient machine can inspect decrypted content.",
                  "Physical completion: Calling window.print() does not confirm whether paper actually emerged from the printer.",
                ].map((line) => (
                  <li
                    key={line}
                    className="flex items-start gap-3 border-l-2 border-[#5D4EAB] bg-[#FFFFFF] py-3 pr-4 pl-4"
                  >
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#5D4EAB]" />
                    <span className="leading-relaxed text-[#434E68]">{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border border-[#05070E] bg-[#05070E] p-6 text-[#F4F1EA]">
              <div className="flex items-center gap-3">
                <Lock className="h-5 w-5 text-[#77CF45]" />
                <p className="text-sm text-[#D3E2B9]">
                  Best practice: enable the <strong className="text-[#F4F1EA]">4-digit verbal PIN</strong> and{" "}
                  <strong className="text-[#F4F1EA]">print watermark</strong> for confidential files.
                </p>
              </div>
              <Link
                href="/upload"
                className="inline-flex items-center gap-1.5 rounded-sm bg-[#77CF45] px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em] text-[#05070E] hover:bg-[#D3E2B9]"
              >
                Start printing
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
