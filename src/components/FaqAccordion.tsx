"use client";

import React, { useState } from "react";
import { Plus, Minus } from "lucide-react";

interface FaqItem {
  q: string;
  a: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    q: "Does the print shop need to install an app or create an account?",
    a: "No. They just open the one-time link you send them in a regular browser and click Unlock & Print. No logins, room codes, or software downloads required.",
  },
  {
    q: "Does sending the link on WhatsApp accidentally consume my one-time link?",
    a: "No. PrintOnce detects messaging preview crawlers (WhatsApp, Telegram, Slack, Discord, Twitter, Facebook) and returns static metadata without touching your encrypted payload.",
  },
  {
    q: "Can PrintOnce's server read my document?",
    a: "No. Your browser encrypts the file with AES-256-GCM before upload. The decryption key lives strictly inside the URL #fragment, which browsers do not transmit in HTTP requests.",
  },
  {
    q: "What does the optional Jev AI advisor see?",
    a: "Only when you click Analyze label, it sends the document filename/label and file type (never file bytes or contents) to TypeSafe AI's Jev System One API to recommend a TTL, PIN, and watermark preset.",
  },
  {
    q: "Can a web app guarantee the shopkeeper cannot screenshot or save the document?",
    a: "No web app can guarantee that. While PrintOnce avoids ordinary download workflows, blurs previews on screen, offers direct BLE/USB printing where supported, and clears its own buffers afterward, the shopkeeper still controls their OS print dialog (Save as PDF), print spooler, and cameras.",
  },
  {
    q: "What file types and sizes are supported?",
    a: "PDF, JPG, and PNG files up to 15 MB.",
  },
];

export function FaqAccordion() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="divide-y divide-[#D4D0C5] border-y border-[#D4D0C5]">
      {FAQ_ITEMS.map((item, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div key={item.q}>
            <button
              type="button"
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-6 py-5 text-left transition-colors hover:text-[#193061] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#77CF45]"
            >
              <span className="font-display text-base font-bold text-[#05070E] sm:text-lg">
                <span className="mr-3 font-mono text-xs text-[#69B649]">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                {item.q}
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-[#D4D0C5] bg-[#FFFFFF] text-[#05070E]">
                {isOpen ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              </span>
            </button>
            {isOpen && (
              <div className="max-w-3xl pb-6 pl-9 pr-12 text-sm leading-relaxed text-[#434E68]">
                {item.a}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
