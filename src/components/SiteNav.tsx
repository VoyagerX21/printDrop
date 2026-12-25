"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

export function SiteNav() {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { href: "/#how-it-works", label: "HOW_IT_WORKS" },
    { href: "/#why-printonce", label: "WHY_PRINTONCE" },
    { href: "/security", label: "SECURITY" },
    { href: "/#faq", label: "FAQ" },
  ];

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#D4D0C5] bg-[#F4F1EA]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
        <Link
          href="/"
          className="rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#77CF45]"
        >
          <BrandLogo />
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-7 md:flex">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="font-mono text-[11px] font-medium tracking-[0.1em] text-[#434E68] transition-colors hover:text-[#05070E]"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <span className="inline-flex items-center gap-1.5 border border-[#D4D0C5] bg-[#EAE6DC] px-2.5 py-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[#193061]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#77CF45]" aria-hidden="true" />
            AES-256-GCM
          </span>
          <Link
            href="/upload"
            className="inline-flex items-center gap-1.5 rounded-sm bg-[#05070E] px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#F4F1EA] transition-colors hover:bg-[#193061] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#77CF45]"
          >
            Start printing
            <ArrowUpRight className="h-3.5 w-3.5 text-[#77CF45]" />
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation menu"
          className="inline-flex items-center justify-center rounded-sm border border-[#D4D0C5] bg-[#EAE6DC] p-2 text-[#05070E] md:hidden"
        >
          {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#D4D0C5] bg-[#F4F1EA] px-5 py-4 md:hidden">
          <nav className="flex flex-col space-y-3" aria-label="Mobile navigation">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="py-1 font-mono text-xs font-medium tracking-[0.1em] text-[#05070E]"
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/upload"
              onClick={() => setMobileOpen(false)}
              className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-sm bg-[#05070E] px-4 py-3 font-mono text-xs font-bold uppercase tracking-[0.08em] text-[#F4F1EA]"
            >
              Start printing
              <ArrowUpRight className="h-3.5 w-3.5 text-[#77CF45]" />
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}
