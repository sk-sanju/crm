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
