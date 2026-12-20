# Known Issues & Production Risk Register

Verified against code on branch `phase-0/baseline` (from `main` @ `cd86774`).

## Summary by Severity

| Severity | Count |
| --- | ---: |
| **Critical** | 10 |
| **High** | 14 |
| **Medium** | 10 |
| **Low** | 5 |
| **Total** | **39** |

---

## Section 1 Verification Status

| Section 1 Claim | Status | Verified Code Reality |
| --- | --- | --- |
| `backend/src/db/pgOrm.ts` missing from snapshot | **Refuted** | Exists and committed (`1,717` lines); audited for injection, locks, indexes, soft-delete gaps (`ISS-015`, `ISS-017`). |
| Backend CI runs only `npm ci` on Node 20 | **Confirmed** | `.github/workflows/ci.yml` backend job only runs `npm ci` on Node 20 for `[master, dev]`; repo branch is `main`. |
| Node 20 EOL & exact `engines` pins | **Confirmed** | `backend/package.json` (`20.9.0`/`10.2.4`), `frontend/package.json` (`22.12.0`/`11.20.0`). |
| `npm start` runs `tsx`, `production` no-op, `upgrade` missing | **Confirmed** | `backend/package.json` scripts confirmed; `src/setup/upgrade.js` absent. |
| No Dockerfile, docker-compose, or `.env.example` | **Confirmed** | Absent; additionally `backend/.env` is committed with a real DB password (`ISS-001`). |
| Stray `backend/test-chrome.ts` committed | **Confirmed** | Hardcoded `/Users/macbook/...` paths. |
| Misleading `success: true` on email stubs | **Partially true** | `invoiceController/sendMail.ts` & `paymentController/sendMail.ts` return `200 { success: true }`; `quoteController` & `salesOrderController` return `200 { success: false }`. |
| Quote→Invoice conversion (`GET /api/quote/convert/:id`) is a stub | **Refuted** | Implemented in `quoteController/index.ts` inside `withTransaction` (still uses `GET` and reserves invoice number before transaction). |
| i18n disabled in frontend; backend hardcoded to `en_us` | **Partially true** | `frontend/src/locale/useLanguage.ts` lookup is enabled for `en_us` (no other locales exist); `backend/src/locale/useLanguage.ts` hardcodes `en_us`. |
| CORS reflects all origins with credentials | **Confirmed** | `backend/src/config/cors.ts` returns `callback(null, true)`; `CORS_ORIGINS` ignored. |
| No `helmet`; login/reset unthrottled | **Confirmed** | Only `/setup` uses `express-rate-limit`; no `helmet` or `trust proxy`. |
| `/download/*` & `/public/*` unauthenticated; Chrome `--no-sandbox` | **Partially true** | Unauthenticated, no allowlist/queue, `--no-sandbox` with no network block; **however**, `downloadPdf.ts` already filters `removed: false` and `.pug` templates contain no `!{...}` unescaped output. |
| Auth weaknesses (`isValidAuthToken` 500, `localStorage`, enumeration, reset, `bcryptjs`, defaults, `:8888` reset URL) | **Confirmed** | Verified across `createAuthMiddleware/*`, `useAppSettings.ts`, `AdminPassword.ts`, `setup.ts`, `LoginForm.tsx`. |
| `catchErrors` / `productionErrors` leak raw errors; no crash/shutdown handling | **Confirmed** | `handlers/errorHandlers.ts`, `corePublicRouter.ts`, `server.ts`. |
| Dependency sprawl & CVEs (`openai`, `html-pdf`, `multer@1.4.4`, `shortid`, etc.); `typescript ^7.0.2` | **Confirmed** | `tsc 7.0.2` works; `npm audit --omit=dev` finds `43` backend / `2` frontend prod vulns; `openai`, `lodash`, `node-cache`, `html-pdf`, `express-fileupload`, `@aws-sdk/client-s3` unused. |
| `img402.dev` third-party uploads & MIME-only check | **Confirmed** | `img402Upload.ts` posts logos/avatars to `https://img402.dev/api/free`; `LocalfileFilter.ts` trusts client MIME and allows SVG. |
| Filter/sort/search injection & ReDoS | **Confirmed** | Missing schema whitelisting, `filter.ts` skips `parseFilterQuery`, unescaped regex in `invoiceController/paginatedList.ts` and `inventoryStockController/index.ts`, uncapped page sizes. |
| Floats in JSONB; stock/invoice/payment atomicity gaps | **Confirmed** | `stockService.deductStock` is atomic, but `reserveStock`/`adjustStock(out)`/`confirmReservation` race; invoice/payment/POS multi-step mutations lack `withTransaction`. |
| Negative payments; falsy settings; generic `summary` `.length` bug; `Setting` unique index | **Partially true** | Negative/NaN payments accepted; `updateBySettingKey` rejects falsy values; `Setting` lacks unique index; generic `summary.ts` `.length` bug is **Refuted** (already fixed). |
| POS offline queue (`pos_offline_sales_v1`) | **Partially true** | Server-side price lookup & `clientOrderKey` dedup exist, but lack a unique DB constraint, transaction wrapping, and IndexedDB storage. |
| License metadata mismatch, `features/`, stale Mongo docs, startup model assertion | **Confirmed** | `Fair-code License` vs AGPL-3.0, 42 `features/` files, Mongo docs in `doc/*` & `INSTALLATION-INSTRUCTIONS.md`, no model assertion in `server.ts`. |

---

## Issue Register

### Critical

- **ISS-001** `[Critical]` `[A02/Secrets]` **Committed database credentials and weak placeholder `JWT_SECRET`** — **`[Resolved in Phase 1]`**
  - **Evidence:** `backend/.env` (`DATABASE_URL="postgresql://postgres:Sanjay123@localhost:5432/crm"`, `JWT_SECRET="your_private_jwt_secret_key"`), `backend/test/setup/helpers/pg.mjs` (fallback `'postgresql://postgres:Sanjay123@localhost:5432/postgres'`).
  - **Fix:** Removed `.env` files from git tracking, added `.env.example`, sanitized test fallback, enforced `JWT_SECRET >= 32` bytes and required `DATABASE_URL` at boot (`backend/src/config/env.ts`, `backend/test/env.test.mjs`). **Phase:** 1. **Effort:** S.

- **ISS-002** `[Critical]` `[A01/A02]` **Permissive reflective CORS with credentials**
  - **Evidence:** `backend/src/config/cors.ts` (`origin: (_origin, cb) => cb(null, true)`, `credentials: true`); `CORS_ORIGINS` ignored.
  - **Fix:** Parse explicit `CORS_ORIGINS` allowlist from env; fail closed in production when unset or wildcard with credentials. **Phase:** 2. **Effort:** S.

- **ISS-003** `[Critical]` `[A01/A05]` **Unauthenticated `/download/*` PDF generation spawning `--no-sandbox` Chrome**
  - **Evidence:** `backend/src/app.ts` (`/download` mounted without auth), `backend/src/handlers/downloadHandler/downloadPdf.ts` (checks `mongoose.models[modelName]`), `backend/src/controllers/pdfController/index.ts` (no queue, `--no-sandbox`, no network interception).
  - **Fix:** Require auth or HMAC-signed expiring URLs, allowlist PDF entities, isolate Chromium with network blocking, concurrency queue, timeout, and non-root container. **Phase:** 2 & 7. **Effort:** M.

- **ISS-004** `[Critical]` `[A07]` **Broken JWT error handling & long-lived `localStorage` sessions**
  - **Evidence:** `isValidAuthToken.ts` returns `500` + `error: err` on `jwt.verify` error and crashes on null `userPassword`; `authUser.ts` issues `24h` / `8760h` tokens pushed to unbounded `loggedSessions`; frontend stores tokens in `localStorage`.
  - **Fix:** Return `401` with generic message on invalid/expired JWT; move to short-lived access tokens + rotating `httpOnly; Secure; SameSite` refresh cookie backed by hashed session records; prune/limit sessions; revoke on logout. **Phase:** 2 & 5. **Effort:** L.

- **ISS-005** `[Critical]` `[A07]` **Password reset crashes, weak tokens, no expiry, and wrong origin**
  - **Evidence:** `forgetPassword.ts` reads `user._id` before `!user`; `resetPassword.ts` reads `user.enabled` before `!user`, omits password min-length, leaves `loggedSessions` active; `shortid` unhashed non-expiring `resetToken`; `useAppSettings.ts` uses `PUBLIC_SERVER_FILE` (`:8888`).
  - **Fix:** Reorder null checks, use `crypto.randomBytes(32)` stored hashed with 30m TTL, single-use, revoke all sessions, enforce password policy, point reset link to SPA origin. **Phase:** 2. **Effort:** M.

- **ISS-006** `[Critical]` `[Integrity]` **Non-transactional multi-step financial and inventory writes**
  - **Evidence:** `invoiceController/create.ts` & `update.ts`, `salesOrderController/index.ts`, `paymentController/create.ts`/`update.ts`/`remove.ts`, `posController/index.ts` (`processSale`) mutate invoices, payments, stock, and loyalty across separate queries without `withTransaction` + row locks.
  - **Fix:** Wrap each multi-step workflow in `withTransaction` with `SELECT ... FOR UPDATE`, atomic numbering inside transaction, and ledger-recomputed invoice `credit`/`paymentStatus`. **Phase:** 3 & 4. **Effort:** L.

- **ISS-007** `[Critical]` `[Integrity]` **Stock TOCTOU oversell races in `stockService`**
  - **Evidence:** `backend/src/services/stockService.ts`: `reserveStock`, `adjustStock` (`type === 'out'`), and `confirmReservation` read `Product` then run separate `UPDATE` without `FOR UPDATE` or conditional `WHERE`.
  - **Fix:** Enforce conditional `WHERE` checks or row locks inside transactions across all stock transitions + concurrency tests. **Phase:** 4. **Effort:** M.

- **ISS-008** `[Critical]` `[Integrity]` **Payment endpoints accept negative/NaN amounts and crash on missing invoice**
  - **Evidence:** `paymentController/create.ts` & `update.ts` only check `req.body.amount === 0`, have no Joi validation, and crash when `currentInvoice` is null.
  - **Fix:** Add Joi schema (`amount > 0`, finite), validate invoice existence (`404`), lock invoice row, and recompute `credit` from non-removed payments. **Phase:** 4. **Effort:** M.

- **ISS-009** `[Critical]` `[A03]` **Production dependency vulnerabilities (`npm audit --omit=dev`)**
  - **Evidence:** Backend `--omit=dev`: `6` critical, `14` high, `13` moderate, `10` low (`@aws-sdk/client-s3`, `html-pdf`/`phantomjs-prebuilt`/`request`, `multer@1.4.4`, `shortid`, `compression`, `glob`, `joi`, `lodash`, `cross-spawn`). Frontend `--omit=dev`: `1` high (`react-router`), `1` moderate.
  - **Fix:** Remove unused packages (`@aws-sdk/client-s3`, `html-pdf`, `lodash`, `openai`, `node-cache`, `express-fileupload`), replace `shortid` with `crypto`, upgrade `multer@2.x`, `joi`, `compression`, `glob`, `react-router`. **Phase:** 2. **Effort:** M.

- **ISS-010** `[Critical]` `[Ops/Build]` **Frontend production build succeeds without `VITE_BACKEND_SERVER`** — **`[Resolved in Phase 1]`**
  - **Evidence:** `frontend/.env` comments out `VITE_BACKEND_SERVER`; `npm run build` succeeded and `serverApiConfig.ts` concatenates `import.meta.env.VITE_BACKEND_SERVER + 'api/'` producing `"undefinedapi/"`.
  - **Fix:** Vite production build now fails cleanly if `VITE_BACKEND_SERVER` is missing, placeholder, or invalid (`frontend/vite.config.ts`); `resolveBackendConfig` normalizes `/` and `http(s)://` URLs (`frontend/src/config/serverApiConfig.ts`, `frontend/test/serverApiConfig.test.ts`). **Phase:** 1. **Effort:** S.

### High

- **ISS-011** `[High]` `[A02/A07]` **Missing `helmet` headers, `trust proxy`, body size caps, and auth/PDF rate limits** (`app.ts`, `coreAuth.ts`). **Fix:** Add `helmet`, `trust proxy`, explicit JSON/form body limits, and IP+account rate limiters/backoff. **Phase:** 2. **Effort:** M.
- **ISS-012** `[High]` `[A07]` **Login/reset account enumeration & default `admin@admin.com`/`admin123`** (`login.ts`, `forgetPassword.ts`, `setup.ts`, `LoginForm.tsx`). **Fix:** Uniform error/timing on login/forgetpassword; require env credentials or random one-time password on CLI setup; remove demo placeholders. **Phase:** 2. **Effort:** M.
- **ISS-013** `[High]` `[A07]` **Legacy `bcryptjs` + `shortid` salt concatenation (72-byte truncation)** (`AdminPassword.ts`, `resetPassword.ts`, `updatePassword.ts`, `updateProfilePassword.ts`). **Fix:** Migrate to `argon2id` (or clean `bcryptjs` with `crypto` salt) with rehash-on-login. **Phase:** 2. **Effort:** M.
- **ISS-014** `[High]` `[A10]` **Raw error object leaks & missing global crash/shutdown handling** (`errorHandlers.ts`, `corePublicRouter.ts`, `server.ts`). **Fix:** Central sanitized error handler with request IDs & error codes; map Validation/Auth/NotFound cleanly; handle `unhandledRejection`/`uncaughtException` + `SIGTERM`. **Phase:** 2 & 7. **Effort:** M.
- **ISS-015** `[High]` `[A05/DoS]` **Unwhitelisted query fields, unescaped ReDoS regexes, uncapped pagination** (`pgOrm.ts`, `filterHelper.ts`, `filter.ts`, `paginatedList.ts`, `search.ts`, `invoiceController/paginatedList.ts`, `inventoryStockController/index.ts`). **Fix:** Whitelist filter/sort/search fields against schema, enforce `parseFilterQuery` everywhere, escape regexes & guard ReDoS, cap `limit <= 100`. **Phase:** 2. **Effort:** M.
- **ISS-016** `[High]` `[A04/A08]` **External `img402.dev` dependency, MIME-only upload checks (incl. SVG), missing `nosniff` on `/public/*`** (`img402Upload.ts`, `LocalfileFilter.ts`, `corePublicRouter.ts`). **Fix:** Validate magic bytes, drop SVG/unsafe types, store locally on mounted volume or controlled S3, set `X-Content-Type-Options: nosniff`. **Phase:** 2. **Effort:** M.
- **ISS-017** `[High]` `[Data]` **`pgOrm` schema/migration/index/soft-delete gaps** (`pgOrm.ts`: no migrations, `Schema.index()` ignored, non-unique `settingKey`/`email`, missing `clientOrderKey` unique constraint, `applyPopulates` omits `removed: false`, `updateMany` drops non-`$set` ops). **Fix:** Add `node-pg-migrate`, unique constraints, missing indexes, and Option B relational migration for money/stock/settings/POS. **Phase:** 3. **Effort:** L.
- **ISS-018** `[High]` `[Integrity]` **Float money in JSONB, client-trusted invoice item prices, inconsistent discount math** (`invoiceController/create.ts` & `update.ts`, `quoteController`, `salesOrderController`). **Fix:** Integer minor units or `NUMERIC(14,2)`, server-only pricing/totals, consistent documented rounding & discount rules. **Phase:** 3 & 4. **Effort:** L.
- **ISS-019** `[High]` `[CI]` **Backend CI only runs `npm ci` and triggers on `[master, dev]` instead of `main`** — **`[Partially Resolved in Phase 1 — Phase 6 security/E2E/Docker scans pending]`** (`.github/workflows/ci.yml`). **Fix:** `.github/workflows/ci.yml` now triggers on `[main, master, dev]`, pins Node 24 LTS via `.nvmrc`, provisions `postgres:18`, and runs `typecheck`, `test`, `build`, and compiled server boot checks alongside frontend build env verification; `npm audit`, gitleaks, CodeQL, E2E, and Docker checks remain for Phase 6. **Phase:** 1 & 6. **Effort:** M.
- **ISS-020** `[High]` `[Ops]` **`npm start` runs `tsx`, `production` is no-op, `upgrade` missing, no boot env validation** — **`[Resolved in Phase 1]`** (`backend/package.json`, `backend/scripts/start-prod.mjs`, `backend/src/server.ts`, `backend/src/config/env.ts`). **Fix:** `start` runs `node dist/server.js`, `production` runs `node scripts/start-prod.mjs`, removed `upgrade`, added boot env validation. **Phase:** 1. **Effort:** S.
- **ISS-021** `[High]` `[Ops]` **No Dockerfiles, Compose, health/readiness probes, structured logs, or backup/restore** (repo root, `server.ts`, `app.ts`). **Fix:** Multi-stage Dockerfiles, `docker-compose.yml`, `/healthz` + `/readyz`, `pino` logs, backup & tested restore drill, `RUNBOOK.md`. **Phase:** 7. **Effort:** L.
- **ISS-022** `[High]` `[POS]` **POS offline queue uses `localStorage` + `Math.random`, lacks shift/KDS/loyalty invariant tests** (`frontend/src/pages/POS/posApi.ts`, `posController/index.ts`: `closeShift` ignores `cashDrops`/post-close voids, `openShift` not race-locked). **Fix:** Move queue to IndexedDB + `crypto.randomUUID()`, enforce server idempotency unique index, test shift/loyalty/KDS invariants. **Phase:** 4. **Effort:** M.
- **ISS-023** `[High]` `[API]` **Misleading `success: true` on unconfigured invoice/payment `/mail` endpoints** (`invoiceController/sendMail.ts`, `paymentController/sendMail.ts`, `quoteController`, `salesOrderController`). **Fix:** Implement real `Resend` PDF mailing when configured, return `503` when unconfigured (Decision Gate 5.4 Option A). **Phase:** 4. **Effort:** M.
- **ISS-024** `[High]` `[Logic]` **Settings reject falsy values (`false`, `0`, `''`) and custom queries omit `removed: false`** (`settingController/updateBySettingKey.ts`, `middlewares/settings/updateBySettingKey.ts`, `readBySettingKey.ts`, `PaymentMode`/`Taxes` controllers). **Fix:** Check `settingValue === undefined`, enforce `removed: false` across all queries + static/integration scan test. **Phase:** 4. **Effort:** S.

### Medium

- **ISS-025** `[Medium]` `[Runtime]` **EOL Node 20/22 `engines` pins and missing `.nvmrc`** — **`[Resolved in Phase 1]`** (`.nvmrc`, root/`backend`/`frontend` `package.json`, `backend/src/server.ts`). **Fix:** `.nvmrc` (`24`), `engines: { "node": ">=24", "npm": ">=10" }`, server check rejects `< 24`. **Phase:** 1. **Effort:** S.
- **ISS-026** `[Medium]` `[A03]` **Unused/abandoned packages (`nodemon`, `tsx` in prod deps, `just-compare`, `moment`)**. **Fix:** Prune unused deps, move dev tools to `devDependencies`, replace `moment` with `dayjs`/native `Intl`. **Phase:** 2. **Effort:** M.
- **ISS-027** `[Medium]` `[Reliability]` **`pg` Pool lacks `max`, `idleTimeoutMillis`, `statement_timeout`, TLS config, and drain** (`backend/src/config/database.ts`). **Fix:** Explicit pool limits, timeouts, TLS option, graceful `.end()` on shutdown. **Phase:** 3 & 7. **Effort:** S.
- **ISS-028** `[Medium]` `[Compliance]` **License & attribution mismatch** — **`[Partially Resolved in Phase 2 — CI license report & About.tsx copyright note pending Phase 8]`** (`backend/package.json` & `frontend/package.json` aligned to `AGPL-3.0-only`, root `NOTICE` added; CI license report remains for Phase 8). **Phase:** 2 & 8. **Effort:** S.
- **ISS-029** `[Medium]` `[A01/Design]` **Single-owner only (no RBAC/audit log) & `GET` state-mutating `/convert/:id` routes** (`Admin.ts`, `appApi.ts`). **Fix:** Add RBAC + `AuditLog` (Decision Gate 5.2 Option B) and migrate `convert` endpoints to `POST`. **Phase:** 3 & 4. **Effort:** L.
- **ISS-030** `[Medium]` `[Frontend]` **No ErrorBoundary, settings-load deadlock on `<PageLoader />`, missing double-submit guards, `522 kB` main bundle chunk** (`XenoOs.tsx`, `ErpApp.tsx`, forms, Vite chunks). **Fix:** Error boundaries, retry/error state on settings load, loading/disable guards, route/vendor chunk splitting, a11y + Playwright E2E. **Phase:** 5 & 6. **Effort:** L.
- **ISS-031** `[Medium]` `[i18n]` **Backend PDF locale hardcoded to `en_us`; frontend lacks multi-locale switching** (`backend/src/locale/useLanguage.ts`, `frontend/src/locale/useLanguage.ts`). **Fix:** Honor `xeno_app_language` in backend PDFs and support configured locales cleanly. **Phase:** 5. **Effort:** M.
- **ISS-032** `[Medium]` `[Quality]` **No backend ESLint script; frontend ESLint disables `no-explicit-any` / `exhaustive-deps`** (`backend/package.json`, `frontend/.eslintrc.cjs`: backend ~`131` explicit `any` annotations / `206` matches, frontend ~`782` matches). **Fix:** Add backend ESLint and a `no-explicit-any` ratchet. **Phase:** 5. **Effort:** M.
- **ISS-033** `[Medium]` `[Schema]` **`Payment` schema drops `pdf` field; `'Upload '` model name has trailing space** (`Payment.ts`, `Upload.ts`, `model-registry.test.mjs`). **Fix:** Add `pdf` to `Payment` (or stop writing it); clean up `Upload` during relational/contract alignment. **Phase:** 3. **Effort:** S.
- **ISS-034** `[Medium]` `[Ops]` **No startup model-registration assertion/logging in `server.ts`** — **`[Resolved in Phase 0]`** (`backend/src/server.ts`, `backend/src/models/utils/registerModels.ts`). **Fix:** Asserts non-empty model registry and logs registered model names at boot (`backend/test/model-registry.test.mjs`). **Phase:** 0 (Step 5). **Effort:** S.

### Low

- **ISS-035** `[Low]` `[Docs]` **Stale MongoDB guides in `doc/*`; missing `RUNBOOK.md`** (`INSTALLATION-INSTRUCTIONS.md` refreshed & `llms.txt` removed in Phase 2; full `doc/*` rewrite in Phase 8). **Fix:** Rewrite `doc/*` and add `RUNBOOK.md`. **Phase:** 7 & 8. **Effort:** M.
- **ISS-036** `[Low]` `[Hygiene]` **Stray `backend/test-chrome.ts` & dead `DoSingleStorage.ts`** — **`[Resolved in Phase 2]`**. **Fix:** Deleted `backend/test-chrome.ts` (Phase 1) and `DoSingleStorage.ts` plus other unused upload middlewares (Phase 2). **Phase:** 1–2. **Effort:** S.
- **ISS-037** `[Low]` `[Hygiene]` **Unmaintained 42 files in `features/` & unused `setupConfig.json`** — **`[Resolved in Phase 2]`**. **Fix:** Removed `features/`, `MAINTAINERS.md`, `llms.txt`, and unused `setupConfig.json`. **Phase:** 2. **Effort:** S.
- **ISS-038** `[Low]` `[Logs/Warnings]` **Node `[DEP0190]` warning (`shell: true` with args) in CLI tests & `23` backend `console.log`/`error` calls** — **`[Partially Resolved in Phase 1 — `pino` deferred to Phase 7]`**. **Fix:** Replaced `shell: true` invocation in `backend/test/setup/helpers/cli.mjs` (`0` `[DEP0190]` warnings); `pino` structured logs planned for Phase 7. **Phase:** 1 & 7. **Effort:** S.
- **ISS-039** `[Low]` `[DevEnv]` **Windows `frontend` `npm ci` `EPERM` on locked `@rolldown/binding-win32-x64-msvc` / `napi-windows-process-start-time` `.node` binaries** when external watchers/processes hold file handles. **Fix:** Document closing active Vite/IDE file watchers before `npm ci` on Windows. **Phase:** 1/8. **Effort:** S.
