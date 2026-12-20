# Installation Instructions (XenoCRM / Xenotrix Technologies)

## Prerequisites

- **Node.js 24 LTS** (pinned in `.nvmrc`; `npm >= 10`)
- **PostgreSQL 18** running locally or reachable via `DATABASE_URL`
- Chrome, Chromium, or Microsoft Edge installed locally for PDF invoice/quote/payment generation

## Quick Start (Local Development)

1. Copy environment templates:
   - `backend/.env.example` -> `backend/.env`
   - `frontend/.env.example` -> `frontend/.env`
2. Set `DATABASE_URL` and generate a strong random `JWT_SECRET` (`>= 32` UTF-8 bytes) in `backend/.env`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
3. Install dependencies cleanly in both workspaces:
   ```bash
   cd backend && npm ci
   cd ../frontend && npm ci
   ```
4. Initialize the database (either via the browser setup wizard on first launch, or headlessly via CLI):
   ```bash
   cd backend
   SETUP_ADMIN_EMAIL="owner@example.com" npm run setup
   ```
5. Start both backend (`:8888`) and frontend (`:3000`) from the repository root:
   ```bash
   npm run dev
   ```
6. Open `http://localhost:3000/` in your browser.
