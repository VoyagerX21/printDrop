import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";

export function SiteFooter() {
  return (
    <footer className="border-t border-[#D4D0C5] bg-[#05070E] text-[#F4F1EA]">
      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <BrandLogo tone="dark" />
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#818BA6]">
              Your document is meant to be printed, not stored on someone else&apos;s computer.
              Encrypted one-time print links built for cyber cafes and print counters.
            </p>
            <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.14em] text-[#77CF45]">
              &gt; Print it. Don&apos;t leave it.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            <div>
              <h3 className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#818BA6]">
                [PRODUCT]
              </h3>
              <ul className="mt-3 space-y-2.5 text-sm">
                <li>
                  <Link href="/upload" className="text-[#F4F1EA]/85 hover:text-[#77CF45]">
                    Start printing
                  </Link>
                </li>
                <li>
                  <Link href="/#how-it-works" className="text-[#F4F1EA]/85 hover:text-[#77CF45]">
                    How it works
                  </Link>
                </li>
                <li>
                  <Link href="/#why-printonce" className="text-[#F4F1EA]/85 hover:text-[#77CF45]">
                    Why PrintOnce
                  </Link>
                </li>
                <li>
                  <Link href="/#faq" className="text-[#F4F1EA]/85 hover:text-[#77CF45]">
                    FAQ
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#818BA6]">
                [TRUST]
              </h3>
              <ul className="mt-3 space-y-2.5 text-sm">
                <li>
                  <Link href="/security" className="text-[#F4F1EA]/85 hover:text-[#77CF45]">
                    Security model
                  </Link>
                </li>
                <li>
                  <Link href="/security#limits" className="text-[#F4F1EA]/85 hover:text-[#77CF45]">
                    Privacy policy
                  </Link>
                </li>
                <li>
                  <Link href="/security#limits" className="text-[#F4F1EA]/85 hover:text-[#77CF45]">
                    Terms of service
                  </Link>
                </li>
              </ul>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <h3 className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#818BA6]">
                [CONTACT]
              </h3>
              <ul className="mt-3 space-y-2.5 text-sm">
                <li className="text-[#818BA6]">Feedback &amp; notes</li>
                <li>
                  <a
                    href="mailto:hello@printonce.local"
                    className="font-mono text-xs text-[#D3E2B9] underline decoration-[#77CF45]/60 underline-offset-4 hover:text-[#77CF45]"
                  >
                    hello@printonce.local
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-6 font-mono text-[11px] text-[#818BA6] sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} PrintOnce // Ephemeral print bridge</p>
          <p>AES-256-GCM • CLIENT_KEY_FRAGMENT • JEV_ADVISOR_OPTIONAL</p>
        </div>
      </div>
    </footer>
  );
}
