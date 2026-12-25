# PrintOnce — OWASP Top 10 (2025) Security Coverage & Audit

**Date:** 2026-12-24  
**Target:** `http://localhost:3000` (Next.js `16.5.3` dev server, in-memory fallback store)  
**Test run:** `26 passed / 3 failed` (live negative-path suite) • `npm audit`: `0` vulnerabilities  
**Scope note:** Automated negative-path API/header checks + static sink scan + dependency audit. CLI scanners (`semgrep`, `osv-scanner`, `trufflehog`, `syft`, OWASP ZAP) are **not installed** in this local environment yet.

---

## Summary Table (OWASP Top 10 — 2025)

| Category | Status | Live Tests / Evidence | Gaps / Action Required |
|---|---|---|---|
| **A01: Broken Access Control** | **PASS** | 7/7 passed: cross-session `senderToken` GET/DELETE/SSE (`401`), unauth SSE (`401`), `senderToken` rejected on receiver `/status` (`401`), path traversal (`404`), `/meta` exposes no secrets. No external-URL `fetch()` calls (no SSRF surface). | `senderToken` / `receiverToken` are scoped per-session. Shared-computer cleanup runs on receiver wipe (`clearRect`, buffer zero, `hash` cleared, `Cache-Control: no-store`). |
| **A02: Security Misconfiguration** | **PARTIAL** (8/9) | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cache-Control: no-store` on `/p/[id]`, `X-Powered-By` removed, `TRACE` rejected, WhatsApp preview bot UA leaves session `UPLOADED`. | **FAIL:** Missing `Strict-Transport-Security` (HSTS) header for production HTTPS. |
| **A03: Software Supply Chain Failures** | **PARTIAL** | `npm audit --json`: `0` info/low/moderate/high/critical vulnerabilities. `package-lock.json` present. | No CI pipeline wired yet for **OSV-Scanner**, SBOM (Syft), build provenance (`attest-build-provenance`), or `npm ci` PR gating. |
| **A04: Cryptographic Failures** | **PASS** | 2/2 passed: malformed/short GCM IV rejected (`400`), malformed `pinHash` digest rejected (`400`). Client-side `AES-256-GCM` with 12-byte random IV; key stays in URL `#fragment`; per-session salted `scrypt` PIN hash; `timingSafeEqual` token comparison. | Accepted design caveat: 4-digit PIN is gated server-side (10,000 combinations), not key-wrapping the ciphertext. Consider optional 6-digit PIN for high-sensitivity drops. |
| **A05: Injection** | **PASS** | 2/2 passed: reflected `<script>` in `/p/[id]` neutralized by React escaping, `image/svg+xml` upload blocked (`400`). Static scan found `0` `dangerouslySetInnerHTML`, `eval()`, `new Function()`, `child_process`, or SQL sinks (`innerHTML = ""` only clears the canvas container). | Keep CSP (see A08) to reinforce XSS defense in depth. |
| **A06: Insecure Design** | **PARTIAL** (2/3) | Concurrent 15-request wrong-PIN burst in memory mode locked accurately (`403×4, 423×1, 410×10`). Arbitrary TTL (`99999999`) rejected (`400`). | **FAIL:** No rate limiting (`429`) on `POST /api/sessions` (15 rapid uploads all returned `201`) — RAM/storage DoS risk. **Code note:** In multi-instance **Upstash Redis** mode, `failedPinAttempts` uses non-atomic `readMeta`/`writeMeta` (use Redis `INCR` to close the parallel-burst race). |
| **A07: Authentication Failures** | **PASS** | Replay after remote wipe rejected (`410`). Missing/wrong PIN rejected (`401`/`403`). Receiver kill-switch token strictly scoped (`receiverToken` cannot read sender snapshot or delete session). | Accepted caveat: shopkeeper endpoint is intentionally trusted to decrypt for printing; DevTools / Print-to-PDF / extensions remain outside web-app enforcement (mitigated by diagonal watermarking). |
| **A08: Software or Data Integrity Failures** | **FAIL** | Static scan confirmed zero external CDN scripts (`pdf.worker.min.mjs` is served locally from `public/`). | **FAIL:** `Content-Security-Policy` header is **missing** on all routes. Add a strict CSP (`default-src 'self'`, `script-src 'self'`, `worker-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`). |
| **A09: Security Logging and Alerting Failures** | **PARTIAL** | Session lifecycle events (`UPLOADED`, `LINK_OPENED`, `PRINT_TRIGGERED`, `WIPED`, `PIN_LOCKOUT`) push to sender live timeline without logging keys, PINs, or ciphertext. | No structured server-side security logging or alerting on repeated `401`/`403`/`423` spikes. |
| **A10: Mishandling of Exceptional Conditions** | **PASS** | 4/4 passed: malformed JSON (`400`, no stack trace), invalid `status` type (`400`), empty multipart upload fails closed (`400`), oversized `>15 MB` upload rejected (`413`). | Confirm production `NODE_ENV=production` disables any verbose Next.js error overlay. |

---

## Detailed Failing Checks (From Live Run)

1. **`[FAIL] A08 | Content-Security-Policy header present -> MISSING`**
   - **Risk:** Without CSP, any future XSS or injected extension script can read `window.location.hash` and exfiltrate the decryption key.
   - **Fix:** Add a strict `Content-Security-Policy` header in `next.config.ts` (note: Next.js may need nonces or dev-mode allowances for HMR).

2. **`[FAIL] A06 | Rate limit (429) on POST /api/sessions -> NO 429 (statuses: 201)`**
   - **Risk:** An attacker can rapidly upload 15 MB blobs to exhaust Node RAM (in-memory mode) or Upstash Redis bandwidth/storage.
   - **Fix:** Add per-IP sliding-window rate limiting on `POST /api/sessions` and `POST /api/sessions/[id]/consume`, returning HTTP `429` with `Retry-After`.

3. **`[FAIL] A02 | Strict-Transport-Security (HSTS) header -> MISSING`**
   - **Risk:** On HTTP/HTTPS production hosts, clients could be downgraded on first visit before TLS + Web Crypto enforcement kicks in.
   - **Fix:** Emit `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload` in production (`process.env.NODE_ENV === "production"` or at the reverse proxy/Vercel edge).

---

## Static Code Review Notes

- Searched all files under `src/` for `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, `new Function`, `child_process`, `execSync`, `sql`, and `fetch(`.
- **Result:** Clean — all `fetch()` calls target relative `/api/sessions/...` endpoints; `innerHTML = ""` appears solely to clear the canvas DOM container before rendering or during wipe.
- **No hardcoded secrets** found in source files (only optional env var names in `.env.example`).

---

## Recommended Next Hardening Steps

1. Add `Content-Security-Policy` and production `Strict-Transport-Security` headers in `next.config.ts`.
2. Add per-IP rate limiting (`429`) on `POST /api/sessions` and `POST /api/sessions/[id]/consume`.
3. Switch `failedPinAttempts` in `src/lib/store.ts` to atomic Redis `INCR` for multi-instance production deployments.
4. Wire CI scanning: **OSV-Scanner**, **Semgrep (`p/owasp-top-ten`)**, **TruffleHog (`--only-verified`)**, and **OWASP ZAP baseline**.
