"use client";

import React, { useState } from "react";
import { Plus, Minus } from "lucide-react";
import { FAQ_ITEMS } from "@/lib/faq-data";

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
