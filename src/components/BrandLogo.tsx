import React from "react";

interface BrandLogoProps {
  compact?: boolean;
  tone?: "light" | "dark";
}

export function BrandLogo({ compact = false, tone = "light" }: BrandLogoProps) {
  const isDark = tone === "dark";

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`relative flex h-8 w-8 items-center justify-center rounded-sm border ${
          isDark
            ? "border-[#77CF45]/40 bg-[#0D1321] text-[#F4F1EA]"
            : "border-[#05070E] bg-[#05070E] text-[#F4F1EA]"
        }`}
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M7 8.5V4.8C7 3.8 7.8 3 8.8 3h6.4c1 0 1.8.8 1.8 1.8v3.7"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="square"
          />
          <rect
            x="3.5"
            y="8.5"
            width="17"
            height="7"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M7.5 13h9v7.5h-9V13Z"
            fill="#77CF45"
            fillOpacity="0.22"
            stroke="#77CF45"
            strokeWidth="1.8"
          />
          <rect x="10.8" y="15.4" width="2.4" height="2.4" fill="#77CF45" />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span
            className={`font-display text-[17px] font-bold tracking-[-0.03em] ${
              isDark ? "text-[#F4F1EA]" : "text-[#05070E]"
            }`}
          >
            PRINT<span className="text-[#69B649]">ONCE</span>
          </span>
          <span
            className={`mt-1 font-mono text-[9px] font-medium uppercase tracking-[0.18em] ${
              isDark ? "text-[#818BA6]" : "text-[#434E68]"
            }`}
          >
            sys::one-time-print
          </span>
        </div>
      )}
    </div>
  );
}
