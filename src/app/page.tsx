import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Check, Lock, Minus, Shield } from "lucide-react";
import { SiteNav } from "@/components/SiteNav";
import { SiteFooter } from "@/components/SiteFooter";
import { FaqAccordion } from "@/components/FaqAccordion";
import { FAQ_ITEMS } from "@/lib/faq-data";
import { getSiteUrl, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function HomePage() {
  const siteUrl = getSiteUrl();

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: SITE_NAME,
        url: siteUrl,
        description: SITE_DESCRIPTION,
        applicationCategory: "SecurityApplication",
        operatingSystem: "Any (Modern Web Browser)",
        browserRequirements: "Requires JavaScript and Web Crypto API (HTTPS).",
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "USD",
        },
        featureList: [
          "Client-side AES-256-GCM encryption",
          "One-time encrypted print links with key in URL fragment",
          "Configurable 5, 10, or 30 minute expiration timers",
          "Optional 4-digit verbal PIN with lockout protection",
          "Optional diagonal print watermark",
          "Remote session revocation and live print status",
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: FAQ_ITEMS.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: {
            "@type": "Answer",
            text: item.a,
          },
        })),
      },
    ],
  };

  return (
    <div className="min-h-screen bg-[#F4F1EA] text-[#05070E]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <SiteNav />

      <main>
        {/* Hero — Jev/TypeSafe precision parchment + dot-grid + technical split */}
        <section className="jev-dot-grid relative border-b border-[#D4D0C5] bg-[#F4F1EA]">
          <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-5 pt-14 pb-20 sm:px-8 lg:grid-cols-12 lg:gap-12 lg:pt-18 lg:pb-24">
            {/* Left copy */}
            <div className="animate-pd-enter lg:col-span-7">
              <div className="inline-flex items-center gap-2 border border-[#D4D0C5] bg-[#FFFFFF] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#193061]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#77CF45]" aria-hidden="true" />
                PRINT_BRIDGE // V1.0 — &ldquo;Print it. Don&apos;t leave it.&rdquo;
              </div>

              <h1 className="mt-6 font-display text-[32px] leading-[1.15] font-bold tracking-[-0.03em] text-[#05070E] sm:text-[42px] lg:text-[48px]">
                You went to print a document.
                <span className="block text-[#193061]">Not to leave a copy behind.</span>
              </h1>

              <div className="mt-6 max-w-xl space-y-3.5 text-[15px] leading-[1.7] text-[#434E68] sm:text-[16px]">
                <p>
                  Have you ever visited a cyber cafe, opened Gmail or WhatsApp, and shared a
                  confidential document just to get a printout?
                </p>
                <p>
                  Your Aadhaar card. Your PAN card. Your offer letter. Your bank statement. You
                  collect the paper and leave — while the file may stay on a shared machine.
                </p>
                <p className="font-semibold text-[#05070E]">
                  You only wanted a printout. Why should someone else get a copy?
                </p>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  href="/upload"
                  className="inline-flex items-center gap-2 rounded-sm bg-[#05070E] px-6 py-3.5 font-mono text-xs font-bold uppercase tracking-[0.08em] text-[#F4F1EA] transition-colors hover:bg-[#193061]"
                >
                  Create secure print link
                  <ArrowUpRight className="h-4 w-4 text-[#77CF45]" />
                </Link>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center gap-2 rounded-sm border border-[#D4D0C5] bg-[#FFFFFF] px-5 py-3.5 font-mono text-xs font-medium uppercase tracking-[0.08em] text-[#193061] transition-colors hover:border-[#05070E]"
                >
                  See protocol
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </div>

              {/* Compact system status bar */}
              <div className="mt-10 grid max-w-xl grid-cols-3 divide-x divide-[#D4D0C5] border border-[#D4D0C5] bg-[#FFFFFF] font-mono">
                <div className="px-3.5 py-2.5">
                  <span className="block text-[9px] uppercase tracking-[0.14em] text-[#818BA6]">
                    CIPHER
                  </span>
                  <span className="text-[11px] font-bold text-[#05070E]">AES-256-GCM</span>
                </div>
                <div className="px-3.5 py-2.5">
                  <span className="block text-[9px] uppercase tracking-[0.14em] text-[#818BA6]">
                    KEY_LOC
                  </span>
                  <span className="text-[11px] font-bold text-[#69B649]">URL #FRAGMENT</span>
                </div>
                <div className="px-3.5 py-2.5">
                  <span className="block text-[9px] uppercase tracking-[0.14em] text-[#818BA6]">
                    TTL_MAX
                  </span>
                  <span className="text-[11px] font-bold text-[#05070E]">5 / 10 / 30 MIN</span>
                </div>
              </div>
            </div>

            {/* Right editorial photo framed like a Jev technical viewport */}
            <div className="animate-pd-enter-delay lg:col-span-5">
              <figure className="jev-panel border border-[#D4D0C5] bg-[#05070E] p-2">
                <div className="mb-2 flex items-center justify-between px-2 py-1 font-mono text-[10px] text-[#818BA6]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#77CF45]" />
                    VIEWPORT // CYBER_CAFE_DESK
                  </span>
                  <span>MODE::EPHEMERAL</span>
                </div>
                <div className="overflow-hidden border border-white/10 bg-[#EAE6DC]">
                  <img
                    src="/images/hero-printonce.jpg"
                    alt="Modern print shop counter with a dark laser printer emitting a softly blurred confidential document beside an out-of-focus monitor"
                    className="aspect-[4/3] w-full object-cover"
                  />
                </div>
                <figcaption className="mt-2 flex items-center justify-between px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[#D3E2B9]">
                  <span>Shared computer. Confidential document.</span>
                  <span className="text-[#77CF45]">[ONE_TIME]</span>
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* Section 3: The Problem */}
        <section className="border-b border-[#D4D0C5] bg-[#EAE6DC] py-20 sm:py-24">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#5D4EAB]">
                [01 // PROBLEM_STATE]
              </span>
              <h2 className="mt-3 font-display text-3xl leading-[1.18] font-bold tracking-[-0.02em] text-[#05070E] sm:text-4xl">
                The printout leaves with you. The file might not.
              </h2>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                {
                  num: "01",
                  tag: "INGRESS",
                  title: "You share it.",
                  desc: "You send your PDF or photo through WhatsApp, Gmail, or Telegram just to get it onto the counter PC.",
                },
                {
                  num: "02",
                  tag: "RETENTION",
                  title: "It gets downloaded.",
                  desc: "The shopkeeper saves it to a shared machine — landing in Downloads, browser history, chat media, and temp folders.",
                },
                {
                  num: "03",
                  tag: "EXPOSURE",
                  title: "You leave.",
                  desc: "You walk out holding paper, with no practical way to know if the digital original was deleted or left behind.",
                },
              ].map((stage) => (
                <div
                  key={stage.num}
                  className="jev-panel border border-[#D4D0C5] bg-[#F4F1EA] p-6"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em]">
                    <span className="font-bold text-[#193061]">[{stage.num}]</span>
                    <span className="text-[#818BA6]">{stage.tag}</span>
                  </div>
                  <h3 className="mt-5 font-display text-xl font-bold text-[#05070E]">
                    {stage.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#434E68]">{stage.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 4: Dark Deep-Ink Realization Band */}
        <section className="jev-dot-grid-dark bg-[#05070E] py-24 text-[#F4F1EA] sm:py-28">
          <div className="mx-auto max-w-4xl px-5 text-center sm:px-8">
            <span className="inline-flex items-center gap-2 border border-[#77CF45]/35 bg-[#77CF45]/10 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-[#77CF45]">
              SYSTEM_PRINCIPLE
            </span>
            <h2 className="mt-7 font-display text-[26px] leading-[1.3] font-bold tracking-[-0.02em] sm:text-[36px]">
              You didn&apos;t share that document to give it away.{" "}
              <span className="text-[#77CF45]">
                You shared it because you needed a printout.
              </span>
            </h2>
            <p className="mx-auto mt-6 max-w-2xl text-[15px] leading-[1.75] text-[#818BA6] sm:text-base">
              Your documents hold your identity, finances, and personal records. Printing them
              should not require leaving another copy behind.
            </p>
          </div>
        </section>

        {/* Section 5: Data-Flow Bridge */}
        <section className="border-b border-[#D4D0C5] bg-[#F4F1EA] py-20 sm:py-24">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-7">
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#193061]">
                  [02 // ARCHITECTURE]
                </span>
                <h2 className="mt-3 font-display text-3xl leading-[1.18] font-bold tracking-[-0.02em] text-[#05070E] sm:text-4xl">
                  Meet PrintOnce. The one-time bridge between document and printer.
                </h2>
              </div>
              <p className="text-[15px] leading-relaxed text-[#434E68] lg:col-span-5">
                Encrypt locally, transfer blind ciphertext, decrypt in shopkeeper RAM, print without
                ordinary downloads, and trigger cleanup on exit or revocation.
              </p>
            </div>

            {/* Technical Pipeline Strip */}
            <div className="mt-12 grid grid-cols-1 border border-[#05070E] bg-[#FFFFFF] md:grid-cols-4 md:divide-x md:divide-[#D4D0C5]">
              {[
                {
                  step: "NODE_01",
                  title: "Your device",
                  desc: "AES-256-GCM encryption runs locally before upload. Optional Jev advisor inspects only the label.",
                  badge: "CLIENT_SIDE",
                },
                {
                  step: "NODE_02",
                  title: "One-time link",
                  desc: "Server stores ciphertext with strict TTL. Decryption key remains after # in the URL.",
                  badge: "ZERO_KEY_SRV",
                },
                {
                  step: "NODE_03",
                  title: "Shop browser",
                  desc: "Decrypted in RAM to blurred canvas pixels. Optional direct USB/BLE thermal printing.",
                  badge: "RAM_ONLY",
                },
                {
                  step: "NODE_04",
                  title: "Cleanup",
                  desc: "Server copy purged atomically on unlock; app canvases, keys, and buffers clear afterward.",
                  badge: "AUTO_REVOKE",
                },
              ].map((node, i) => (
                <div key={node.step} className="border-t border-[#D4D0C5] p-6 md:border-t-0">
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="font-bold text-[#193061]">{node.step}</span>
                    {i < 3 ? (
                      <ArrowRight className="hidden h-3.5 w-3.5 text-[#77CF45] md:block" />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-[#77CF45]" />
                    )}
                  </div>
                  <h3 className="mt-4 font-display text-lg font-bold text-[#05070E]">
                    {node.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#434E68]">{node.desc}</p>
                  <span className="mt-4 inline-block bg-[#D3E2B9]/65 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-[#05070E]">
                    {node.badge}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 6: How It Works */}
        <section
          id="how-it-works"
          className="border-b border-[#D4D0C5] bg-[#EAE6DC] py-20 sm:py-24 scroll-mt-16"
        >
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#193061]">
                  [03 // WORKFLOW]
                </span>
                <h2 className="mt-3 font-display text-3xl font-bold tracking-[-0.02em] text-[#05070E] sm:text-4xl">
                  Three steps. One printout.
                </h2>
              </div>
              <Link
                href="/upload"
                className="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-[0.1em] text-[#193061] underline decoration-[#77CF45] decoration-2 underline-offset-4 hover:text-[#05070E]"
              >
                Open workspace
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-3">
              {[
                {
                  step: "STEP_01",
                  title: "Upload & configure",
                  desc: "Pick PDF, JPG, or PNG (≤15 MB). Set TTL, optional 4-digit verbal PIN, and diagonal print watermark — or run the optional Jev sensitivity advisor.",
                  code: "encrypt(envelope, AES_256_GCM)",
                },
                {
                  step: "STEP_02",
                  title: "Share one-time link",
                  desc: "Send via WhatsApp or copy the URL. Messaging preview crawlers receive static metadata and never consume the session.",
                  code: "GET /p/:id#:key (bot-safe)",
                },
                {
                  step: "STEP_03",
                  title: "Print & revoke",
                  desc: "Shopkeeper unlocks and prints via direct printer or native print fallback. Revoke instantly anytime with the remote kill switch.",
                  code: "DELETE /api/sessions/:id",
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="flex flex-col justify-between border border-[#D4D0C5] bg-[#FFFFFF] p-6"
                >
                  <div>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#69B649]">
                      {item.step}
                    </span>
                    <h3 className="mt-3 font-display text-xl font-bold text-[#05070E]">
                      {item.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#434E68]">{item.desc}</p>
                  </div>
                  <code className="mt-6 block border border-[#D4D0C5] bg-[#05070E] px-3 py-2 font-mono text-[11px] text-[#77CF45]">
                    $ {item.code}
                  </code>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 7: Comparison */}
        <section
          id="why-printonce"
          className="border-b border-[#D4D0C5] bg-[#F4F1EA] py-20 sm:py-24 scroll-mt-16"
        >
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#193061]">
              [04 // COMPARISON]
            </span>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-[-0.02em] text-[#05070E] sm:text-4xl">
              Built for printing. Not for keeping.
            </h2>

            <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="border border-[#D4D0C5] bg-[#EAE6DC]/70 p-7 sm:p-8">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#434E68]">
                  LEGACY_SHARING
                </span>
                <h3 className="mt-2 font-display text-2xl font-bold text-[#05070E]">
                  WhatsApp, Gmail &amp; downloads
                </h3>
                <ul className="mt-6 space-y-3.5 text-sm text-[#434E68]">
                  {[
                    "Files download directly onto the shop's computer.",
                    "Attachments remain openable and savable repeatedly.",
                    "No built-in print session expiration.",
                    "No remote revoke or live session timeline.",
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-3">
                      <Minus className="mt-0.5 h-4 w-4 shrink-0 text-[#818BA6]" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="jev-panel border border-[#05070E] bg-[#FFFFFF] p-7 sm:p-8">
                <span className="inline-flex items-center gap-1.5 bg-[#D3E2B9] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#05070E]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#69B649]" />
                  PRINTONCE_PROTOCOL
                </span>
                <h3 className="mt-2.5 font-display text-2xl font-bold text-[#05070E]">
                  Temporary encrypted print bridge
                </h3>
                <ul className="mt-6 space-y-3.5 text-sm text-[#05070E]">
                  {[
                    "AES-256-GCM encryption before upload.",
                    "Single-use links with key isolated in URL #fragment.",
                    "Configurable TTL (5, 10, or 30 minutes).",
                    "Optional verbal PIN (5-attempt lockout) & watermark.",
                    "Direct BLE/USB printer mode with native fallback.",
                    "Sender live SSE timeline & remote kill switch.",
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-3">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#69B649]" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <p className="mt-6 max-w-3xl border-l-2 border-[#5D4EAB] pl-4 text-xs leading-relaxed text-[#434E68]">
              <strong className="font-semibold text-[#05070E]">Honest boundary note:</strong>{" "}
              PrintOnce secures transport and cleans up application-managed buffers. No web app can
              prevent a recipient from photographing a screen, picking &ldquo;Save as PDF&rdquo; in
              an OS dialog, or retaining OS print-spooler data. Pair with a verbal PIN and watermark
              for sensitive records.
            </p>
          </div>
        </section>

        {/* Section 8: Privacy & Security */}
        <section className="border-b border-[#D4D0C5] bg-[#EAE6DC] py-20 sm:py-24">
          <div className="mx-auto grid max-w-7xl grid-cols-1 gap-12 px-5 sm:px-8 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#5D4EAB]">
                [05 // SECURITY_MODEL]
              </span>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-[-0.02em] text-[#05070E] sm:text-4xl">
                Privacy isn&apos;t an add-on. It&apos;s the spec.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-[#434E68]">
                Every session separates transport ciphertext from browser-held decryption keys and
                tracks state via scoped bearer tokens.
              </p>

              <div className="mt-7 border border-[#05070E] bg-[#05070E] p-4 font-mono text-xs text-[#D3E2B9]">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-[#77CF45]">
                  <Lock className="h-3 w-3" />
                  CLIENT_KEY_BOUNDARY
                </div>
                <p className="mt-2 truncate text-[#F4F1EA]">
                  /p/&lt;sessionId&gt;<span className="text-[#77CF45]">#&lt;256bit_key&gt;</span>
                </p>
              </div>

              <Link
                href="/security"
                className="mt-6 inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.1em] text-[#193061] underline decoration-[#77CF45] decoration-2 underline-offset-4 hover:text-[#05070E]"
              >
                <Shield className="h-4 w-4 text-[#69B649]" />
                Read full security spec
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
              {[
                { num: "SEC_01", title: "AES-256-GCM", desc: "Document bytes and watermark text are encrypted locally before leaving your device." },
                { num: "SEC_02", title: "Fragment key isolation", desc: "The key lives after # in the link and is not transmitted in HTTP requests." },
                { num: "SEC_03", title: "Atomic single-use", desc: "Unlocking executes Redis GETDEL (or RAM zero-delete) so payloads cannot be re-fetched." },
                { num: "SEC_04", title: "TTL auto-expiry", desc: "Sessions purge automatically after 5, 10, or 30 minutes even if unopened." },
                { num: "SEC_05", title: "Zero-retention Redis", desc: "Docker Compose disables RDB/AOF disk persistence (`--save \"\" --appendonly no`)." },
                { num: "SEC_06", title: "PIN & remote revoke", desc: "Per-session salted scrypt PIN hash locks out after 5 misses; kill switch fires over SSE." },
              ].map((item) => (
                <div key={item.num} className="border border-[#D4D0C5] bg-[#F4F1EA] p-5">
                  <span className="font-mono text-[10px] font-bold text-[#193061]">{item.num}</span>
                  <h3 className="mt-2 font-display text-base font-bold text-[#05070E]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#434E68]">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="bg-[#F4F1EA] py-20 sm:py-24 scroll-mt-16">
          <div className="mx-auto max-w-4xl px-5 sm:px-8">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#193061]">
              [06 // FAQ]
            </span>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-[-0.02em] text-[#05070E] sm:text-4xl">
              Clear answers, no jargon.
            </h2>
            <div className="mt-10">
              <FaqAccordion />
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="jev-dot-grid-dark border-t border-white/10 bg-[#05070E] py-20 text-[#F4F1EA] sm:py-24">
          <div className="mx-auto max-w-4xl px-5 text-center sm:px-8">
            <h2 className="font-display text-3xl leading-[1.2] font-bold tracking-[-0.02em] sm:text-4xl">
              Next time you print at a shop, leave with the paper.{" "}
              <span className="text-[#77CF45]">Not the worry.</span>
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-[#818BA6] sm:text-base">
              Your document has one job. Let it fulfil that job without becoming another lingering
              copy.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <Link
                href="/upload"
                className="inline-flex items-center gap-2 rounded-sm bg-[#77CF45] px-6 py-3.5 font-mono text-xs font-bold uppercase tracking-[0.08em] text-[#05070E] transition-colors hover:bg-[#D3E2B9]"
              >
                Print privately with PrintOnce
                <ArrowUpRight className="h-4 w-4" />
              </Link>
              <Link
                href="/security"
                className="inline-flex items-center gap-2 rounded-sm border border-white/20 px-5 py-3.5 font-mono text-xs font-medium uppercase tracking-[0.08em] text-[#F4F1EA] transition-colors hover:border-[#77CF45] hover:text-[#77CF45]"
              >
                Inspect security spec
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
