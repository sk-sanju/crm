# CLAUDE.md

Working instructions and verified project conventions for AI agents and engineers in `d:\GitHub\crm`.

## Architecture Overview

- **Monorepo root (`./`)**: Node.js `24` LTS (`.nvmrc`, `engines: >=24`); one-command local dev via `npm run dev` (`scripts/dev.mjs`).
- **Backend (`backend/`)**: TypeScript, Express 5, PostgreSQL (`pg` + custom Mongoose-compatible JSONB ORM in `backend/src/db/pgOrm.ts`), Joi validation, JWT auth, `currency.js`, Pug + headless Chrome PDF generation, Resend email.
- **Frontend (`frontend/`)**: React 19, TypeScript 5, Vite 8, Ant Design 6, Redux Toolkit, React Router 6, Recharts, Axios, Day.js, Vitest.
- **Shared types (`shared/types/`)**: Type-only `.d.ts` definitions referenced via `@shared/*`.
- **Conventions**:
  - `backend/src/models/appModels/*.ts` auto-register models and mount CRUD routes under `/api/<lowercase_model>/*` via `backend/src/models/utils/index.ts` and `backend/src/routes/appRoutes/appApi.ts`.
  - Keep model helper utilities under `backend/src/models/utils/` (ignored by model glob discovery) so non-model files are not registered as models.
  - `'Upload '` in `backend/src/models/coreModels/Upload.ts` intentionally retains its legacy trailing space until API/test contracts are migrated (`backend/test/model-registry.test.mjs`).
  - Environment files (`backend/.env`, `frontend/.env`, `.env.local`) are untracked; copy `backend/.env.example` and `frontend/.env.example` before starting. Backend refuses to boot without a valid `DATABASE_URL` and a non-placeholder `JWT_SECRET` (`>= 32` UTF-8 bytes), and Vite production builds fail if `VITE_BACKEND_SERVER` is unset.
  - `doc/*.md` and `INSTALLATION-INSTRUCTIONS.md` contain stale MongoDB references; **always verify against source code** until Phase 8 docs sync completes.

## Verified Commands

### Root (`./`)
- `npm run dev` — start both backend (`:8888`) and frontend (`:3000`) concurrently in watch mode (`scripts/dev.mjs`)
- `npm start` — start compiled backend in production mode (`node backend/scripts/start-prod.mjs`, requires prior `backend` build)

### Backend (`cd backend`)
- `npm ci` — clean install dependencies
- `npm run dev` — run TypeScript API in watch mode (`tsx watch src/server.ts --exclude public/`)
- `npm run typecheck` — `tsc --noEmit` (TypeScript 7)
- `npm run build` — `tsc -p tsconfig.build.json && node scripts/copy-assets.mjs`
- `npm start` — run compiled server (`node dist/server.js`)
- `npm run production` — run compiled server with `NODE_ENV=production` (`node scripts/start-prod.mjs`)
- `npm test` — `node --test test/*.test.mjs test/setup/*.test.mjs` (requires reachable PostgreSQL; override admin URL with `TEST_PG_ADMIN_URL`)
- `npm run setup` — headless CLI owner + default settings setup
- `npm run seed:sample` — seed sample categories, products, and leads
- `npm run reset` — **destructive**: wipes admin, password, settings, and setup lock (never run against real data without explicit approval and backup)

### Frontend (`cd frontend`)
- `npm ci` — clean install dependencies (on Windows, close any Vite/IDE watchers holding `.node` binaries if `EPERM` occurs)
- `npm run dev` — Vite dev server on `:3000` (proxies `/api` to `:8888`)
- `npm run typecheck` — `tsc --noEmit`
- `npm run lint` — `eslint . --ext js,jsx,ts,tsx --report-unused-disable-directives --max-warnings 0`
- `npm test` — `vitest run`
- `npm run build` — `vite build` (fails unless `VITE_BACKEND_SERVER` is set to `/` or an `http(s)://` URL)

## Engineering Rules & Hardening Roadmap

- Track progress in `docs/PRODUCTION_LOG.md` and issues in `docs/ISSUES.md`.
- One phase per branch, small conventional commits, tests first for bugs, never weaken/skip tests, never run destructive DB commands without backup + confirmation.
- Follow approved Decision Gates (`docs/PRODUCTION_LOG.md`): Single VPS + Docker Compose + managed/containerized Postgres 18 (5.1), RBAC + AuditLog (5.2), Strangler relational migration for money/stock/POS/settings (5.3), Resend real email + POST converts (5.4), Indian GST confirmation (5.5), AGPL-3.0 compliance (5.6).
