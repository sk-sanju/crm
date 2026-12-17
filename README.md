<div align="center">
  <img src="./frontend/src/style/images/logo-icon.svg" alt="Xenotrix Technologies" width="64" />
  <h1>Xenotrix Technologies — ERP, CRM &amp; Point of Sale</h1>
  <p>
    Full-stack TypeScript ERP, CRM, Inventory, Invoicing, and Point of Sale (POS) platform built with
    <strong>Express 5</strong>, <strong>PostgreSQL</strong>, <strong>React 19</strong>, <strong>Vite 8</strong>,
    <strong>Ant Design 6</strong>, and <strong>Redux Toolkit</strong>.
  </p>
</div>

> **Architecture note:** Originally derived from IDURAR ERP/CRM (GNU AGPL-3.0), this repository has been migrated from MongoDB/Mongoose to **PostgreSQL** (`pg` + a custom Mongoose-compatible JSONB ORM in [pgOrm.ts](./backend/src/db/pgOrm.ts)) and extended with an analytics **Dashboard**, **Leads**, **Sales Orders**, **Quotes**, **Inventory Management**, and a full **Point of Sale (POS + KDS + Floor Plan + Shifts)** suite.

---

## Features

### Analytics & Dashboard
- **Business Overview (`/`, `/dashboard`)**: Monthly/weekly/yearly revenue KPIs with month-over-month percentage change, invoice counts, outstanding and overdue balances, low-stock/out-of-stock summaries, and customer growth.
- **Visualizations & Reports**: 12-month revenue trend line chart (`Recharts`), top-selling products, tiered low-stock alerts (out of stock, critical, warning), inventory cost/retail valuation with category pie chart, payment method breakdown, top customers leaderboard, and recent invoices/payments activity.

### CRM
- **Customers (`/customer`)**: Full CRUD, search, filtering, and client linkage across quotes, sales orders, invoices, payments, and POS loyalty.
- **Leads (`/lead`)**: Lead capture and pipeline status tracking (`new`, `reached`, `interested`, `not interested`), company/job details, source tracking, and summary metrics.

### Sales, Quoting & Billing
- **Quotes (`/quote`)**: Multi-item proposals with product lookup, server-side subtotal/tax/total calculations, status tracking, and PDF export.
- **Sales Orders (`/salesorder`)**: Order lifecycle (`draft`, `pending`, `confirmed`, `shipped`, `delivered`, `cancelled`, `invoiced`) with automatic inventory reservation on draft/pending orders, stock deduction on confirmation, and one-click conversion to an Invoice (`GET /api/salesorder/convert/:id`).
- **Invoices (`/invoice`)**: Server-side money calculations via `currency.js`, overselling protection and stock movement integration via [stockService.ts](./backend/src/services/stockService.ts), partial/paid status tracking, and PDF generation.
- **Payments (`/payment`), Payment Modes (`/payment/mode`), & Taxes (`/taxes`)**: Payment recording linked to invoices (automatically updating `credit` and `paymentStatus`), payment method management, tax rate configuration, and payment receipt PDFs.
- **PDF Generation**: Pug templates ([Invoice.pug](./backend/src/pdf/Invoice.pug), [Quote.pug](./backend/src/pdf/Quote.pug), [Payment.pug](./backend/src/pdf/Payment.pug), [Offer.pug](./backend/src/pdf/Offer.pug)) rendered via headless Chrome/Chromium at `/download/<entity>/<entity>-<id>.pdf`.

### Inventory Management
- **Products (`/product`) & Categories (`/productcategory`)**: SKU tracking, selling/cost price, `stockQuantity`, `reservedQuantity`, computed `availableQuantity`, `minStock` alert thresholds, `trackStock` and `allowBackorder` flags, POS prep stations (`kitchen`, `barista`, `counter`), prep times, and modifier groups.
- **Stock Ledger (`/inventorystock`)**: Auditable `in`, `out`, and `adjustment` stock movements with product name/SKU search and atomic availability checks.

### Point of Sale (POS)
- **Register (`/pos/:id`)**: Category-grouped catalog, product modifier picker, cart with discounts/tips/notes, multi-method checkout (`cash`, `card`, `mobile`, `other`) that creates an `Invoice` + `Payment` and deducts stock, plus one-click sample menu initialization (`coffee_shop`, `pizza`, etc.).
- **Held Tabs & Offline Queue**: Park/resume open tabs and queue sales in `localStorage` (`pos_offline_sales_v1`) when offline, flushing automatically when connectivity returns.
- **Kitchen Display System (`/pos/:id/kds`)**: Live kitchen queue filterable by station (`kitchen`, `barista`, `counter`, `all`) with per-item preparation status (`queued` → `preparing` → `ready` → `served`).
- **Floor Plan & Tables (`/pos/:id/tables`)**: Interactive table status (`available`, `occupied`, `reserved`, `cleaning`) and floor-plan coordinates.
- **Shifts, Z-Reports & Loyalty (`/pos/:id/reports`)**: Cash-drawer open/close workflow with expected vs. counted cash reconciliation, payment breakdowns, and phone-based stamp-card loyalty (`POSLoyalty`).
- **Silent Thermal Receipt Printing**: Kiosk launcher script at [scripts/launch-pos-kiosk.sh](./scripts/launch-pos-kiosk.sh) starts Chrome/Edge with `--kiosk --kiosk-printing`.

### Setup, Settings & Branding
- **First-Time Setup Wizard (`/setup`)**: Transactional 2-step browser onboarding (owner account + organization defaults) guarded by a PostgreSQL `setup_lock` table.
- **Settings (`/settings`) & Profile (`/profile`)**: General, Company, Company Logo, Currency/Money Format, and Finance settings tabs.
- **Image Uploads**: Company logo and admin avatar uploads use the free [img402](https://img402.dev/api/free) API (`1 MB` max in [img402Upload.ts](./backend/src/middlewares/uploadMiddleware/img402Upload.ts)) and store CDN URLs directly.

---

## Tech Stack & Architecture

```mermaid
flowchart LR
  owner["Single Owner / Browser"] --> ui["React 19 SPA (:3000)"]
  ui -->|"Bearer JWT + JSON (/api/*)"| api["Express 5 API (:8888)"]
  api --> pg[("PostgreSQL (pg + pgOrm JSONB)")]
  api --> pdf["Headless Chrome + Pug (/download/*)"]
  api --> files["Local Public Assets (/public/*)"]
  api --> img["img402 CDN (Logos & Avatars)"]
  api -.->|"Optional (Password Reset)"| mail["Resend API"]
```

| Layer | Technologies | Entry / Key Files |
| --- | --- | --- |
| **Backend** | Node.js 20+, TypeScript (strict), Express 5, `pg` + custom `pgOrm`, Joi, JWT, `bcryptjs`, `currency.js`, Pug, Headless Chrome | [backend/package.json](./backend/package.json), [server.ts](./backend/src/server.ts), [app.ts](./backend/src/app.ts), [pgOrm.ts](./backend/src/db/pgOrm.ts) |
| **Frontend** | React 19, TypeScript 5 (strict), Vite 8, Ant Design 6, Redux Toolkit, React Router 6, Recharts, Axios, Day.js | [frontend/package.json](./frontend/package.json), [routes.tsx](./frontend/src/router/routes.tsx), [Dashboard](./frontend/src/pages/Dashboard/index.tsx), [POS](./frontend/src/pages/POS/index.tsx) |
| **Shared Contracts** | Type-only `.d.ts` definitions (`@shared/*`) | [shared/types/README.md](./shared/types/README.md) |
| **Database** | PostgreSQL JSONB tables (`_id`, `removed`, `created`, `updated`, `data`) with auto-created tables and indexes | [database.ts](./backend/src/config/database.ts) |

### Repository Layout

```text
.
├── backend/
│   ├── scripts/copy-assets.mjs       # Copies Pug templates, defaultSettings, locales, and public assets to dist/
│   ├── src/
│   │   ├── config/                   # PostgreSQL pool/lifecycle (database.ts) and CORS options (cors.ts)
│   │   ├── controllers/              # coreControllers, custom appControllers, CRUD & auth factories, PDF renderer
│   │   ├── db/pgOrm.ts               # Mongoose-compatible ORM backed by PostgreSQL JSONB + transactions
│   │   ├── handlers/                 # Error handlers & PDF download handler
│   │   ├── middlewares/              # Settings, numbering, server data, img402 & local uploads
│   │   ├── models/                   # 4 coreModels + 16 appModels + convention discovery utils
│   │   ├── pdf/                      # Pug templates (Invoice, Quote, Payment, Offer)
│   │   ├── routes/                   # Core auth/API/download/public routers + auto-generated appApi router
│   │   ├── services/stockService.ts  # Atomic stock reserve/release/deduct/restore/adjust operations
│   │   └── setup/                    # Web installer, CLI setup/reset scripts, and defaultSettings/*.json
│   └── test/                         # node:test unit, setup, and PostgreSQL integration tests
├── frontend/
│   ├── src/
│   │   ├── apps/                     # IdurarOs (install/auth gate), ErpApp (shell), Header, Navigation
│   │   ├── components/               # DataTable, modals, drawers, loaders
│   │   ├── forms/                    # DynamicForm + custom Invoice/Quote/Payment/Settings forms
│   │   ├── modules/                  # CrudModule, ErpPanelModule, InvoiceModule, QuoteModule, AuthModule
│   │   ├── pages/                    # Dashboard, Customer, Lead, SalesOrder, Invoice, Payment, Inventory, POS, Settings
│   │   ├── redux/                    # Redux Toolkit store and slices
│   │   ├── request/                  # Axios API client and response handlers
│   │   └── router/                   # AppRouter, AuthRouter, routes.tsx
│   └── test/                         # Vitest unit tests
├── shared/types/                     # Shared TypeScript declaration files (@shared/*)
├── scripts/launch-pos-kiosk.sh       # Cross-platform POS kiosk launcher with silent printing
└── doc/                              # Detailed developer & operations documentation
```

---

## Getting Started

### Prerequisites

- **Node.js**: `20+` required by the backend ([server.ts](./backend/src/server.ts) exits if Node major < 20; frontend `engines` declares `22.12.0`).
- **PostgreSQL**: Running local or hosted PostgreSQL instance with a target database created (for example, `crm`).
- **Google Chrome / Chromium** *(optional, for PDF generation)*: Required when downloading Invoice/Quote/Payment PDFs. Set `CHROME_BIN` (or `PUPPETEER_EXECUTABLE_PATH` / `GOOGLE_CHROME_BIN`) if Chrome is not auto-detected (recommended on Windows).

### 1. Configure Environment Variables

Create or edit `backend/.env` (or `backend/.env.local`). Note that dotenv loads `.env` first and `.env.local` second without overwriting existing keys, so **`.env` takes precedence** on duplicate keys.

```env
# Required PostgreSQL connection string (DATABASE is also accepted as a fallback)
DATABASE_URL="postgresql://postgres:password@localhost:5432/crm"

# Required for signing JWT auth tokens
JWT_SECRET="replace-with-a-strong-random-secret"

# Optional server settings
PORT=8888
NODE_ENV="development"
PUBLIC_SERVER_FILE="http://localhost:8888/"

# Optional: path to Chrome/Chromium executable for PDF generation
# CHROME_BIN="C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"

# Optional: Resend API key for forgot-password emails
# RESEND_API="re_xxxxxxxxx"
```

Frontend configuration lives in `frontend/.env`:
- Local development defaults to `http://localhost:8888/` (and Vite proxies `/api` to `http://localhost:8888/`).
- For production builds or remote backends (`npm run dev:remote`), set `VITE_BACKEND_SERVER` (with a trailing slash, e.g. `https://api.example.com/`) and optionally `VITE_FILE_BASE_URL`.

### 2. Install Dependencies & Start Servers

Run each package from its own directory:

```bash
# Terminal 1 — Backend API (:8888)
cd backend
npm install
npm run dev
```

```bash
# Terminal 2 — Frontend SPA (:3000)
cd frontend
npm install
npm run dev
```

> The backend starts even if PostgreSQL is unreachable and returns `503` on database-backed endpoints until `DATABASE_URL` is valid and PostgreSQL responds.

### 3. Complete First-Time Setup

#### Option A — Browser Setup Wizard (Recommended)
1. Open **http://localhost:3000**.
2. If the database has no owner account yet, the app redirects to `/setup`.
3. Complete the 2-step wizard:
   - **Owner Account**: Full name, email, password (minimum 8 characters, at least one lowercase letter and one number).
   - **Organization**: Company name, country, timezone, language, and currency code.
4. Sign in at `/login` using the credentials you created.

#### Option B — Headless CLI Setup
```bash
cd backend
npm run setup
```
- Uses `SETUP_ADMIN_EMAIL` and `SETUP_ADMIN_PASSWORD` if set; otherwise creates `admin@admin.com` / `admin123`.
- **Important:** Change the default credentials immediately in production. A demo guard in [updateProfilePassword.ts](./backend/src/controllers/middlewaresControllers/createUserController/updateProfilePassword.ts) blocks password updates while the user email is still `admin@admin.com` (or `DEMO=true`), so update the email in `/profile` first or create your account via `/setup`.

To wipe the admin account, password table, settings, and setup lock (destructive, development/scratch databases only):
```bash
cd backend
npm run reset
```

---

## Scripts & Testing

### Backend (`cd backend`)

| Command | Description |
| --- | --- |
| `npm run dev` | Run TypeScript API directly with `tsx watch` on port `8888` |
| `npm run build` | Compile TypeScript to `dist/` and copy Pug templates, settings JSON, locales, and public assets |
| `npm start` | Start backend server (`tsx src/server.ts`) |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm test` | Run `node:test` unit, setup, and PostgreSQL integration suites (`TEST_PG_ADMIN_URL` defaults to local Postgres) |
| `npm run setup` | Seed owner account and default settings via CLI |
| `npm run reset` | Delete admin, password, settings, and setup lock rows |

### Frontend (`cd frontend`)

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server on port `3000` (proxies `/api` to `http://localhost:8888/`) |
| `npm run dev:remote` | Start Vite dev server proxying `/api` to `VITE_BACKEND_SERVER` |
| `npm run build` | Build production bundle with Vite |
| `npm run preview` | Preview production build locally |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint with `--max-warnings 0` |
| `npm test` | Run Vitest unit tests |

### POS Kiosk Mode

Launch Chrome or Edge in fullscreen kiosk mode with silent thermal receipt printing:

```bash
chmod +x scripts/launch-pos-kiosk.sh
./scripts/launch-pos-kiosk.sh http://localhost:3000/pos
```

---

## Architectural Highlights & Current Limitations

### Convention-Driven Engines
1. **Entity → Route Auto-Discovery**: [models/utils/index.ts](./backend/src/models/utils/index.ts) scans `backend/src/models/appModels/` and mounts 9 standard CRUD endpoints (`/create`, `/read/:id`, `/update/:id`, `/delete/:id`, `/search`, `/list`, `/listAll`, `/filter`, `/summary`) per model in [appApi.ts](./backend/src/routes/appRoutes/appApi.ts). Model filenames define the lowercase API entity path (e.g., `SalesOrder.ts` → `/api/salesorder/*`).
2. **Controller Resolution & Factory**: [createCRUDController](./backend/src/controllers/middlewaresControllers/createCRUDController/index.ts) provides the default handlers, while entity directories under `backend/src/controllers/appControllers/<entity>Controller/` override or extend specific actions.
3. **Config-Driven Frontend CRUD**: [CrudModule.tsx](./frontend/src/modules/CrudModule/CrudModule.tsx) + `DynamicForm` generate list, create, read, update, search, and delete views from page field configs (e.g., [Customer/index.tsx](./frontend/src/pages/Customer/index.tsx)).

### Single-Admin Design & Known Notes
- **Single-tenant, single-owner**: `Admin.role` supports `'owner'` only; there is no multi-tenant isolation (`companyId`/`tenantId`) or staff RBAC in the access layer.
- **Soft deletes**: `DELETE` handlers mark `removed = true`; custom queries must filter `removed: false`.
- **CORS configuration**: `CORS_ORIGINS` in `.env` is currently ignored by [cors.ts](./backend/src/config/cors.ts), which reflects any request origin with credentials. Restrict CORS to an explicit allowlist before public deployment.
- **Public download/static paths**: `/download/*` and `/public/*` are unauthenticated so PDF links and assets load directly without bearer tokens.
- **Document email stubs**: `POST /api/invoice/mail`, `/api/quote/mail`, `/api/payment/mail`, and `/api/salesorder/mail` currently return stub responses (`Email feature is not configured`). Password reset emails use `RESEND_API`.
- **Quote conversion stub**: `GET /api/quote/convert/:id` currently returns `Convert to Invoice not implemented` (Sales Order conversion via `GET /api/salesorder/convert/:id` is implemented).
- **Translation lookup**: [useLanguage.ts](./frontend/src/locale/useLanguage.ts) currently converts translation keys to Title Case with the dictionary lookup commented out.
- **Missing `upgrade` script**: `npm run upgrade` in `backend/package.json` references `src/setup/upgrade.js`, which is not present in the repository.

---

## Documentation

In-depth reference guides live in `./doc/`:

| Topic | Document |
| --- | --- |
| First-time setup & CLI reference | [00-first-time-setup.md](./doc/00-first-time-setup.md) |
| System architecture | [01-architecture.md](./doc/01-architecture.md) |
| Backend development conventions | [02-backend-development.md](./doc/02-backend-development.md) |
| Backend HTTP API reference | [03-backend-api-reference.md](./doc/03-backend-api-reference.md) |
| Frontend development conventions | [04-frontend-development.md](./doc/04-frontend-development.md) |
| Frontend component & CRUD playbook | [05-frontend-component-playbook.md](./doc/05-frontend-component-playbook.md) |
| Data models, settings, money & dates | [06-data-model-and-settings.md](./doc/06-data-model-and-settings.md) |
| Authentication & security | [07-authentication-and-security.md](./doc/07-authentication-and-security.md) |
| Extending entities end-to-end | [08-extend-entity-playbook.md](./doc/08-extend-entity-playbook.md) |
| Branding, PDF & workflow customization | [09-customization-playbook.md](./doc/09-customization-playbook.md) |
| Solo-owner operations guide | [10-solo-owner-operations.md](./doc/10-solo-owner-operations.md) |
| Deployment operations | [11-deployment-operations.md](./doc/11-deployment-operations.md) |
| Troubleshooting & known gaps | [12-troubleshooting-and-known-gaps.md](./doc/12-troubleshooting-and-known-gaps.md) |
| Inventory management | [13-inventory-management.md](./doc/13-inventory-management.md) |
| Point of Sale (POS, KDS, tables, shifts) | [14-point-of-sale.md](./doc/14-point-of-sale.md) |

> **Doc sync note:** Several guides in `doc/` and `CLAUDE.md` still describe an earlier MongoDB/Mongoose snapshot (before the PostgreSQL `pgOrm` migration and before Dashboard, Quotes, Payment Modes, and Taxes were wired up). Where `doc/` disagrees with the codebase, treat the source files in `backend/src/` and `frontend/src/` as authoritative.

---

## Contributing, Security & License

- **Contributing**: See [CONTRIBUTING.md](./CONTRIBUTING.md) and [CODE-OF-CONDUCT.md](./CODE-OF-CONDUCT.md).
- **Security**: See [SECURITY.md](./SECURITY.md) for responsible disclosure guidelines.
- **Maintainers**: See [MAINTAINERS.md](./MAINTAINERS.md) and [llms.txt](./llms.txt).
- **License**: Released under the **GNU Affero General Public License v3.0** — see [LICENSE](./LICENSE).
