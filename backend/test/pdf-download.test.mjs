import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test, { after, before } from 'node:test';
import { backendDir, require } from './load-source.mjs';
import { validWizardPayload } from './setup/helpers/app.mjs';
import { disconnect, registerAllModels, startPostgres } from './setup/helpers/pg.mjs';

let pg;
let server;
let baseUrl;
let token;
let testStorageDir;

before(async () => {
  process.env.JWT_SECRET = 'test-pdf-download-secret-0123456789abcdef';
  process.env.DATABASE = '';
  testStorageDir = join(tmpdir(), `xeno-pdf-dl-test-${Date.now()}`);
  mkdirSync(testStorageDir, { recursive: true });
  process.env.STORAGE_DIR = testStorageDir;
  pg = await startPostgres();
  process.env.DATABASE_URL = pg.uri();

  registerAllModels();
  const app = require(resolve(backendDir, 'src/app.ts'));
  server = await new Promise((done) => {
    const listening = app.listen(0, '127.0.0.1', () => done(listening));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  const payload = validWizardPayload();
  const setupRes = await fetch(`${baseUrl}/api/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  assert.equal(setupRes.status, 200);

  const loginRes = await fetch(`${baseUrl}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: payload.email, password: payload.password }),
  });
  assert.equal(loginRes.status, 200);
  const loginJson = await loginRes.json();
  token = loginJson.result.token;
});

after(async () => {
  await new Promise((done) => {
    server.close(done);
    server.closeAllConnections();
  });
  await disconnect();
  await pg.stop();
  rmSync(testStorageDir, { recursive: true, force: true });
  delete process.env.STORAGE_DIR;
});

test('findChrome locates a browser binary on this machine', () => {
  const { findChrome } = require(resolve(backendDir, 'src/controllers/pdfController/index.ts'));
  const chromePath = findChrome();
  assert.ok(chromePath, 'Expected findChrome() to locate Chrome, Chromium, or Edge');
  assert.ok(existsSync(chromePath), `Expected browser binary to exist at ${chromePath}`);
});

test('GET /download/invoice/invoice-<id>.pdf generates and downloads a valid PDF and rejects invalid/deleted requests', async () => {
  const clientRes = await fetch(`${baseUrl}/api/client/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name: 'PDF Test Client', email: 'pdf@example.com' }),
  });
  assert.equal(clientRes.status, 200);
  const clientId = (await clientRes.json()).result._id;

  const invRes = await fetch(`${baseUrl}/api/invoice/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      client: clientId,
      date: '2026-12-17T00:00:00.000Z',
      expiredDate: '2027-01-16T00:00:00.000Z',
      taxRate: 18,
      status: 'sent',
      items: [{ itemName: 'Widget', quantity: 2, price: 50 }],
    }),
  });
  assert.equal(invRes.status, 200);
  const invoiceId = (await invRes.json()).result._id;

  const pdfPath = join(testStorageDir, 'pdf-cache', 'invoice', `invoice-${invoiceId}.pdf`);

  const downloadRes = await fetch(`${baseUrl}/download/invoice/invoice-${invoiceId}.pdf`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(downloadRes.status, 200);
  assert.match(downloadRes.headers.get('content-type') || '', /application\/pdf/i);
  assert.match(
    downloadRes.headers.get('content-disposition') || '',
    new RegExp(`invoice-${invoiceId}\\.pdf`)
  );

  const pdfBytes = Buffer.from(await downloadRes.arrayBuffer());
  assert.ok(pdfBytes.subarray(0, 5).toString('ascii') === '%PDF-', 'Response must start with %PDF-');
  assert.ok(pdfBytes.length > 1000, 'Generated PDF should not be empty');
  assert.equal(existsSync(pdfPath), true, 'Generated PDF should reside in STORAGE_DIR/pdf-cache');

  const badFilenameRes = await fetch(`${baseUrl}/download/invoice/not-a-valid-file.txt`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(badFilenameRes.status, 400);

  const deleteRes = await fetch(`${baseUrl}/api/invoice/delete/${invoiceId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(deleteRes.status, 200);

  const deletedDownloadRes = await fetch(`${baseUrl}/download/invoice/invoice-${invoiceId}.pdf`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(deletedDownloadRes.status, 404);
});
