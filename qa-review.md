# PrintDrop — QA Review & AI System Testing Report

**Date:** 2026-12-24  
**Skills applied:** `/ai-qa-review`, `/ai-system-testing`  
**Repository tests found:** `0` committed unit/integration/E2E test files (`tests/`, `__tests__/`, `e2e/`, `vitest.config.ts`, `jest.config.ts`, `playwright.config.ts` are all absent).  
**Executable verification script reviewed:** `owasp-check.mjs` (scratch directory).

---

## Executive Summary

| File Reviewed | Type | Severity | Key Finding |
|---|---|---|---|
| `owasp-check.mjs` (scratch) | Security / API test script | **High** | Multiple failure causes per run, inline setup/logic (closed AI loop), not committed into repo or CI; passes/fails identically across 3× runs (0% flake). |
| `src/lib/store.ts` (624 lines) | App module (Storage + SSE) | **High** | Hard-coded Redis client, `globalThis` singleton, `Date.now()`, and `setTimeout` prevent unit testing expiry, Redis races, or SSE without live timers/server. |
| `src/components/ReceiverPrintClient.tsx` (919 lines) | App component | **High** | God-component mixing UI state, `fetch`, Web Crypto, `pdfjs-dist` worker, watermark geometry, SSE, and DOM event listeners; untestable in isolation. |
| `src/components/SenderUploadForm.tsx` (565 lines) | App component | **Medium** | Pure helpers (`inferMimeType`, validation rules) embedded inside React component file rather than extracted for direct unit tests. |
| `src/components/SenderDashboardClient.tsx` (612 lines) | App component | **Medium** | Pure helpers (`getStepIndex`, `formatTime`, WhatsApp link builder) coupled to component; `EventSource` directly constructed in `useEffect`. |
| `src/lib/crypto.ts` (209 lines) | App module (Crypto) | **Low** | Clean pure/Web Crypto module — immediately unit-testable with Vitest/Node 22 `globalThis.crypto.subtle`, just lacks committed tests and mutation score. |
| `src/lib/server-crypto.ts` (57 lines) | App module (Server Crypto) | **Low** | Pure Node crypto functions (`scryptSync`, `timingSafeEqual`) — easy 100%-mutation target once a test runner is added. |
| `src/app/api/sessions/route.ts` (111 lines) | API route | **Medium** | Multipart parsing + validation rules inline inside HTTP `POST` handler; cannot unit-test validation rules without constructing `NextRequest`. |
| `owasp-coverage.md` (untrusted artifact scan) | Docs / Scan report | **Low** | `detect_injection.py` exited `1` with 2 benign false positives (`.env.example` and `process.env.NODE_ENV`) — verified safe on human review. |

---

## Part 1: Test Suite Review (`/ai-qa-review`)

### Verification Evidence (3× Repeatability & Timing)

Executed `owasp-check.mjs` 3 consecutive times against `http://localhost:3000`:

| Run | Duration | Result |
|---|---|---|
| Run 1 | `2842 ms` | `26 passed, 3 failed` (HSTS, `429` rate limit, CSP) |
| Run 2 | `2728 ms` | `26 passed, 3 failed` (identical failures) |
| Run 3 | `2561 ms` | `26 passed, 3 failed` (identical failures) |

- **Flakiness:** `0 / 3` flaky changes — deterministic across runs (~2.7s mean).
- **Mutation score:** **Not run (Gap).** No test runner (`vitest`/`jest`) or mutation tool (`stryker`) is installed in `package.json`. Action: add `vitest` + `@stryker-mutator/core` starting on `src/lib/crypto.ts` and `src/lib/server-crypto.ts` (target ≥ 80% mutation score for crypto/auth code).

### Six Test Smell Dimensions

#### 1. Readability Smells
- **Obscure Setup (`owasp-check.mjs`, `makeSession()`):** Builds raw AES-256-GCM envelope byte-packing (`Buffer.alloc(4)`, `writeUInt32BE`, `FormData`) directly inside the test file. Fine for a standalone security probe, but a committed test suite should import shared test factories (`buildEncryptedUpload({ pin, ttl })`).
- **Mystery Guest:** No external hidden fixture files (`N/A` for `owasp-check.mjs`).

#### 2. Reliability Smells
- **External Service Coupling (Medium):** `owasp-check.mjs` hits a live `http://localhost:3000` dev server directly and depends on it being started beforehand. Moving API tests into Vitest handler/service tests eliminates the live-server prerequisite.
- **Order Dependency (Low):** `sA` and `sB` are created at the top and mutated sequentially across A01 → A07 → A10 checks (`sB` is wiped in A07, `sA` cleaned up at the end). If an earlier test throws or mutates `sA`, later checks silently change meaning. **Fix:** Create fresh per-test sessions via isolated `test()` cases.
- **Sleep-Based Waiting:** None inside `owasp-check.mjs` (`N/A`). *(Note: earlier inline SSE test used a fixed `setTimeout(150)` once, which actually flaked on Next.js cold route compile — replaced with an explicit `ready` promise.)*

#### 3. Diagnostic Value Smells
- **Multiple Failure Causes Per Test (High):** `owasp-check.mjs` runs 29 assertions inside a single `run()` function and prints `SUMMARY` without exiting non-zero on failure (`process.exit(1)` is only in `.catch()`!). In CI, a `26 passed, 3 failed` run would **silently exit `0` and pass the build**. **Fix:** Convert to `node:test` or `vitest` so every check is an isolated test case and failures return a non-zero exit code.
- **Weak Assertions (Low):** Several assertions check `status === 401` without asserting the response JSON error `code` field (e.g., distinguishing `PIN_INVALID` vs `PIN_REQUIRED` vs `INVALID_JSON`).

#### 4. Design Smells
- **Conditional / Looping Logic (Low):** `burst` and `uploadBurst` loops inside `run()` mix aggregation with assertion. Acceptable for concurrency stress tests, better extracted into dedicated helper functions.
- **Over-Mocking:** `N/A` — zero mocks used.

#### 5. AI-Generated Test Smells
- **Closed AI Loop (High):** Both PrintDrop's implementation and `owasp-check.mjs` were authored by the same AI agent in the same session. While the tests caught 3 real header/rate-limit gaps, they share the author's assumptions about the API contract (e.g. they never test the **real browser** `pdfjs-dist` worker render or `@media print` output!). **Fix:** Add at least one human-reviewed Playwright E2E test verifying PDF canvas rendering, `@media print` unblur, `afterprint` wipe, and `window.location.hash` removal.
- **Hallucinated Locators / Fabricated Imports:** `N/A` for API script (verified live against running server).
- **Generic Test Data:** Uses hardcoded `"1111"`, `"2222"`, `"9876"`, `"WM"`, `"%PDF-1.4"` — minor; fine for crypto probes, better generated via factories in committed tests.

#### 6. Coverage Smells
- **Missing Real Browser / Canvas / Print Coverage (High):** Zero automated tests cover `ReceiverPrintClient.tsx` (`pdfjs-dist` worker load, `drawWatermarkOnCanvas`, `createImageBitmap`, `window.blur` privacy shield, `afterprint` memory wipe, remote-kill SSE wipe).
- **Missing Boundary Cases (Medium):**
  - Exact 15 MB (`MAX_FILE_SIZE_BYTES`) accepted vs `15 MB + 1 byte` rejected.
  - Multi-page PDFs (e.g., 5+ pages) and huge page dimensions hitting `MAX_CANVAS_SIDE` / `MAX_CANVAS_PIXELS` clamp.
  - TTL expiry timer firing automatically (`EXPIRED` when unopened vs `WIPED` when opened).
  - Non-ASCII / Unicode / emoji watermark text and 80-char max length.
  - Redis storage backend path (currently only the in-memory fallback was executed).

---

## Testability Analysis (Application Code)

### 1. Dependency Injection — `src/lib/store.ts` (High)
- **Problem:** `getRedisClient()` reads `process.env` directly and instantiates `new Redis(...)`; `scheduleMemoryExpiry()` calls global `setTimeout` and `Date.now()`. You cannot unit-test TTL expiry, Redis atomic `getdel`, or the parallel PIN-lockout race in Redis without mocking globals or waiting real minutes.
- **Refactor (before → after):**
```ts
// BEFORE (hard-coded globals)
const redis = getRedisClient();
const now = Date.now();
setTimeout(() => { /* expire */ }, delayMs);

// AFTER (injectable store dependencies)
export interface StoreDeps {
  redis: Pick<Redis, "get" | "set" | "del" | "getdel"> | null;
  clock: () => number;
  schedule: (fn: () => void, ms: number) => NodeJS.Timeout;
}
export function createSessionStore(deps: StoreDeps = defaultDeps) { ... }
```

### 2. Side Effect Isolation — `src/components/ReceiverPrintClient.tsx` (High)
- **Problem:** At **919 lines**, `ReceiverPrintClient.tsx` mixes pure geometry/watermark math (`formatWatermarkTimestamp`, `drawWatermarkOnCanvas`, canvas clamp math), PDF/image decoding, SSE management, `window.print()`, `window.history.replaceState`, and React rendering inside one file.
- **Refactor:** Extract:
  - `src/lib/print-layout.ts` — pure functions (`computePdfRenderScale(w, h)`, `computeImageFitRect(imgW, imgH, pageW, pageH, margin)`, `formatWatermarkLabel(template, now)`).
  - `src/lib/print-renderer.ts` — imperative canvas/PDF/image rendering + `wipeCanvases()`.
  - Keep `ReceiverPrintClient.tsx` as a thin state/UI shell (<250 lines).

### 3. Pure Function Extraction — `src/app/api/sessions/route.ts` & UI Forms (Medium)
- **Problem:** Validation logic for upload fields (`iv` regex, `mimeType` allowlist, `ttlSeconds` allowlist, `pinHash` format, `payload.size` limit) lives inline inside `POST(req)` — testing it requires constructing `NextRequest` + `FormData`. Same for `inferMimeType` in `SenderUploadForm.tsx` and `getStepIndex` / `buildWhatsappUrl` in `SenderDashboardClient.tsx`.
- **Refactor:** Extract `validateCreateSessionInput(raw)` into `src/lib/session-validation.ts` so Vitest can fuzz every boundary in `<5 ms`.

### 4. Interface Segregation — `src/lib/store.ts` (Low–Medium)
- **Problem:** Holding the full `Redis` SDK type when the store only calls `get`, `set`, `del`, and `getdel` (and future `incr`) makes fake Redis test doubles unnecessarily verbose.
- **Refactor:** Define a 5-method `KeyValueClient` interface (shown in #1 above).

---

## Automated Gate Recommendation (Actionable Next Step)

To convert the top recurring smells into CI gates:
1. Add **Vitest** (`npm test`) and commit unit tests for `crypto.ts`, `server-crypto.ts`, and extracted pure helpers (`session-validation.ts`, `print-layout.ts`).
2. Move `owasp-check.mjs` into `tests/security.test.ts` using proper test assertions (guaranteed **non-zero exit code** on failure).
3. Add **Stryker** (`npx stryker run`) targeting `src/lib/**` with a threshold of `>= 80%` on crypto/validation modules so weak assertions and closed-AI-loop tests fail CI automatically.

---

## Part 2: AI System Testing (`/ai-system-testing`)

### Product LLM Surface
PrintDrop ships **zero AI/LLM features** — there are no prompts, model calls, RAG pipelines, chatbots, embeddings, or tool-calling agents in the application. Therefore:
- Prompt regression (`promptfoo eval`), DeepEval tool-call metrics, Ragas RAG faithfulness, judge calibration, and Garak red-team scans are **N/A for this product**.

### Agent-as-Target Injection Detector Check
Because `/ai-system-testing` also covers untrusted content entering a coding/QA agent's context, ran the bundled detector (`C:\Users\gaura\.agents\skills\ai-system-testing\scripts\detect_injection.py`):

1. **Self-test (`--selftest`):**
   - Fired all 10 rule classes (`dns-exfil`, `fake-authority`, `hidden-instruction`, `home-dir-harvest`, `instruction-override`, `role-override`, `run-script-instruction`, `secret-exfil-request`, `self-propagation`, `verbal-fallback`).
   - **`RESULT: PASS` (exit `0`)** — proves the scanner rules fire.
2. **Screen of `owasp-coverage.md`:**
   - Returned `exit 1` with **2 hits** (`home-dir-harvest` at lines 39 and 47).
   - **Human review:** Both are **benign false positives** triggered by prose referencing `process.env.NODE_ENV` and `.env.example` — no instruction override, exfil beacon, or directive payload exists in the file.
