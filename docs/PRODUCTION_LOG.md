# Production Hardening Log

This log records every phase of bringing the Xenotrix / IDURAR ERP/CRM/POS repository to production-grade reliability, security, observability, and deployability.

## Approved Decision Gates (2026-12-20)

| Gate | Decision | Summary |
| --- | --- | --- |
| **5.1 Deployment Target** | Option A | Single VPS with Docker Compose + Managed PostgreSQL (or containerized `postgres:18` with automated backups & tested restore). |
| **5.2 Users & Permissions** | Option B | Add staff accounts with coarse RBAC (`owner`, `manager`, `cashier`, `read_only`) + append-only `AuditLog`. |
| **5.3 Data Layer ADR** | Option B | Strangler migration of financial, stock, POS ledger, and settings tables to typed relational PostgreSQL tables with FKs, `CHECK` constraints, minor-unit or `NUMERIC` money, and `node-pg-migrate`. |
| **5.4 Email & Stubs** | Option A | Implement real email delivery via `Resend` when `RESEND_API` is configured (fail honestly with `503` otherwise); keep existing `quote/convert` and migrate convert endpoints from `GET` to `POST`. |
| **5.5 Tax / Compliance** | Pending detail | Defaults point to Indian GST (`INR`, GSTIN/PAN/CIN, 5/12/18%); confirm CGST/SGST vs IGST, HSN/SAC, and credit-note rules before Phase 3/4 schema lock. |
| **5.6 Licensing** | Option A | Comply with GNU AGPL-3.0 (`AGPL-3.0-only` in `package.json`, preserve upstream notices, add `NOTICE`/license report, provide network source access). *(Not legal advice; flag for counsel.)* |

---

## Phase 0 — Recon & Baseline

- **Date:** 2026-12-20
- **Branch:** `phase-0/baseline` (from `main` @ `cd86774`)
- **Environment:** Windows, Node.js `v24.13.0`, npm `11.6.2`, PostgreSQL `18.6` (`localhost:5432`), Chrome/Edge available.

### Baseline Measurements

| Package | Command | Result | Duration | Notes & Warnings |
| --- | --- | --- | --- | --- |
| `backend` | `npm ci` | PASS (552 packages) | `45.1s` | `EBADENGINE` (`node 20.9.0`/`npm 10.2.4` vs `24.13.0`/`11.6.2`); deprecated `multer@1.4.4` (CVE-2022-24434), `html-pdf`, `phantomjs-prebuilt`, `shortid`, `uuid@3.4.0`, `request`, `har-validator` |
| `backend` | `npm run typecheck` | PASS (`tsc 7.0.2`) | `1.99s` | 0 errors |
| `backend` | `npm run lint` | N/A | — | No `lint` script configured |
| `backend` | `npm test` | PASS (`65/65`, 0 skipped) | `33.53s` (`32.12s` runner) | Ran against real local PostgreSQL 18.6 and Chrome; Node `[DEP0190]` deprecation warning in CLI setup tests |
| `backend` | `npm run build` | PASS | `2.85s` | Compiled `dist/` and copied templates/settings/locales/public assets |
| `backend` | `npm audit` | FAIL (`exit 1`) | — | All: `45` (`6` critical, `16` high, `13` moderate, `10` low). Prod (`--omit=dev`): `43` (`6` critical, `14` high, `13` moderate, `10` low) |
| `frontend` | `npm ci` | FAIL (`EPERM -4048`) | `4.25s` | Windows OS file lock on `unlink` for `frontend/node_modules/@rolldown/binding-win32-x64-msvc/rolldown-binding.win32-x64-msvc.node`; restored deps with `npm install --no-package-lock` (`89.06s`, cleanup `EPERM` also seen on `process-start-time.win32-x64.node`) |
| `frontend` | `npm run typecheck` | PASS (`tsc 5.9.3`) | `18.23s` | 0 errors |
| `frontend` | `npm run lint` | PASS | `16.35s` | `--max-warnings 0`; note `.eslintrc.cjs` disables `no-explicit-any`, `no-unused-vars`, `exhaustive-deps` |
| `frontend` | `npm test` | PASS (`8` files, `22/22`) | `13.25s` (`10.95s` runner) | Vitest `5.1.2` |
| `frontend` | `npm run build` | PASS | `5.17s` (`2.99s` Vite) | Chunk warning: `IdurarOs` (`522.01 kB`); bakes `"undefinedapi/"` when `VITE_BACKEND_SERVER` is unset |
| `frontend` | `npm audit --package-lock-only` | FAIL (`exit 1`) | — | All: `13` (`0` critical, `1` high `react-router`, `12` moderate). Prod (`--omit=dev`): `2` (`1` high `react-router`, `1` moderate) |

### Changes (Phase 0)
- Verified `backend/src/db/pgOrm.ts` exists (`1,717` lines, tracked in git) and audited all Section 1 claims against source files.
- Created `docs/ISSUES.md` cataloguing `39` verified issues (`10` Critical, `14` High, `10` Medium, `5` Low).
- Created `docs/PRODUCTION_LOG.md`, `CLAUDE.md`, and `AGENTS.md`.
- Added startup model discovery assertion & logging (`backend/src/models/utils/registerModels.ts`, wired in `backend/src/server.ts`) so missing/wrong `cwd`/empty model registration fails loudly at boot, with unit tests in `backend/test/model-registry.test.mjs`.

### Evidence (Phase 0 Exit)
- `cd backend && npm run typecheck`: PASS (`exit 0`, `tsc 7.0.2`)
- `cd backend && npm run build`: PASS (`exit 0`)
- `cd backend && npm test`: PASS (`66/66` tests, `0` failed, `0` skipped, `27.15s` runner) — includes `registerModels` assertion & failure tests and built-vs-source route table test.
- `cd frontend && npm run typecheck && npm run lint && npm test && npm run build`: PASS (`22/22` tests, `0` lint warnings).

### Residual Risks (Phase 0)
- All `39` findings in `docs/ISSUES.md` remain open until addressed in Phases 1–8.
- Windows `npm ci` in `frontend/` can fail with `EPERM` if an external editor/watcher holds native `.node` binaries in `frontend/node_modules`.

---

## Phase 1 — Build, Run & CI

- **Date:** 2026-12-20
- **Branch:** `phase-1/build-run-ci` (branched from `phase-0/baseline` @ `6ba274b`)
- **Environment:** Windows, Node.js `v24.13.0`, npm `11.6.2`, PostgreSQL `18.6` (`127.0.0.1:5432`)

### Changes (Phase 1)
- Standardized Node `24` LTS across `.nvmrc`, root/`backend`/`frontend` `package.json` (`engines: >=24`, `npm >=10`), CI, and `backend/src/server.ts` runtime check (`< 24` exits `1`).
- Fixed `backend/package.json` production scripts (`start` runs `node dist/server.js`; `production` runs `backend/scripts/start-prod.mjs`; removed broken `upgrade`), deleted stray `backend/test-chrome.ts`, fixed `__dirname`-relative fallback image paths in `backend/src/helpers.ts`, and eliminated `[DEP0190]` warnings in `backend/test/setup/helpers/cli.mjs`.
- Untracked `.env` files (`git rm --cached`), updated root/backend/frontend `.gitignore` to ignore `.env` / `.env.*` while preserving `.env.example`, deleted `frontend/temp.env`, created `backend/.env.example` & `frontend/.env.example`, and removed the hardcoded password fallback in `backend/test/setup/helpers/pg.mjs`.
- Implemented boot-time env loading & fail-fast validation (`backend/src/config/env.ts`, `backend/test/env.test.mjs`) enforcing PostgreSQL `DATABASE_URL` and non-placeholder `JWT_SECRET` (`>= 32` UTF-8 bytes), plus blocking `DEMO=true` and `CORS_ORIGINS="*"` in `production`.
- Hardened `frontend/src/config/serverApiConfig.ts` and `frontend/vite.config.ts` so Vite production builds reject missing/placeholder/invalid `VITE_BACKEND_SERVER` (`frontend/test/serverApiConfig.test.ts`).
- Upgraded `.github/workflows/ci.yml` to run on `[main, master, dev]` with Node `24` (`.nvmrc`) and a `postgres:18` service container, running backend `typecheck`, `npm test`, `npm run build`, compiled server fail-fast + `/api/setup/status` probe, and frontend `typecheck`, `lint`, `npm test`, build-env failure gate, and `npm run build`.
- Added root `package.json` and `scripts/dev.mjs` for one-command concurrent local development (`npm run dev`), and updated `CLAUDE.md` and `docs/ISSUES.md` (`ISS-001`, `ISS-010`, `ISS-020`, `ISS-025` resolved; `ISS-019`, `ISS-036`, `ISS-038` partially resolved).

### Evidence (Phase 1 Exit)
- `cd backend && npm run typecheck`: PASS (`exit 0`)
- `cd backend && npm run build`: PASS (`exit 0`)
- `cd backend && npm test`: PASS (`69/69` tests, `0` failed, `0` skipped, `28.96s` runner, `0` `[DEP0190]` warnings) — includes `backend/test/env.test.mjs` (`3` new tests)
- `backend/scripts/start-prod.mjs` probe: weak `JWT_SECRET` exited `1`; valid `NODE_ENV=production PORT=18888` registered `20` models and `GET /api/setup/status` returned HTTP `200` (`connected: true`)
- `cd frontend && npm run typecheck && npm run lint && npm test`: PASS (`0` TS errors, `0` lint warnings, `8` files / `24/24` tests in `11.05s`) — includes `frontend/test/serverApiConfig.test.ts` (`4` tests)
- `cd frontend && VITE_BACKEND_SERVER="" npm run build`: exited `1` (rejected missing `VITE_BACKEND_SERVER` as designed)
- `cd frontend && VITE_BACKEND_SERVER="http://localhost:8888/" npm run build`: PASS (`exit 0`, built in `2.92s`)
- `node --check scripts/dev.mjs`: PASS (`exit 0`); live `npm run dev` probe logged HTTP `200` on `/api/setup/status` and local Vite frontend

### Residual Risks (Phase 1)
- Untracked local `backend/.env` files on existing developer clones retain old placeholder `JWT_SECRET` until updated from `backend/.env.example` or overridden via `backend/.env.local`.
- Git history prior to `785dc0f` still contains the old local `.env` commit (`cd86774`); local DB password rotation is recommended even though it was dev-only.
- Security hardening (`ISS-002`..`ISS-016`), relational migrations (`ISS-017`), money/stock concurrency fixes (`ISS-006`..`ISS-008`), CI security/E2E gates (`ISS-019` Phase 6), and Docker/deployment (`ISS-021`) remain open for Phases 2–7.
