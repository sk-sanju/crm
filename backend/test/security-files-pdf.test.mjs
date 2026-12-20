import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test, { after, before } from 'node:test';
import { backendDir, require } from './load-source.mjs';
import { validWizardPayload } from './setup/helpers/app.mjs';
import { disconnect, registerAllModels, startPostgres } from './setup/helpers/pg.mjs';

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0x50,
  0x0f, 0x00, 0x04, 0x85, 0x01, 0x80, 0x84, 0xa9,
  0x8c, 0x21, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45,
  0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
  0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);

let pg;
let app;
let server;
let baseUrl;
let token;
let invoiceId;
let testStorageDir;

before(async () => {
  process.env.JWT_SECRET = 'phase2-files-pdf-secret-0123456789abcdef';
  process.env.DATABASE = '';
  testStorageDir = join(tmpdir(), `xeno-crm-storage-${Date.now()}`);
  mkdirSync(testStorageDir, { recursive: true });
  process.env.STORAGE_DIR = testStorageDir;

  pg = await startPostgres();
  process.env.DATABASE_URL = pg.uri();

  registerAllModels();
  app = require(resolve(backendDir, 'src/app.ts'));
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
  token = (await loginRes.json()).result.token;

  const clientRes = await fetch(`${baseUrl}/api/client/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: 'Acme <script>alert(1)</script>', email: 'secpdf@example.com' }),
  });
  assert.equal(clientRes.status, 200);
  const clientId = (await clientRes.json()).result._id;

  const invRes = await fetch(`${baseUrl}/api/invoice/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      client: clientId,
      date: '2026-12-17T00:00:00.000Z',
      expiredDate: '2027-01-16T00:00:00.000Z',
      taxRate: 18,
      status: 'sent',
      items: [{ itemName: '<b>Locked Item</b>', quantity: 1, price: 100 }],
    }),
  });
  assert.equal(invRes.status, 200);
  invoiceId = (await invRes.json()).result._id;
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

test('GET /download/* requires Bearer JWT or valid non-expired HMAC signature', async () => {
  const unauthRes = await fetch(`${baseUrl}/download/invoice/invoice-${invoiceId}.pdf`);
  assert.equal(unauthRes.status, 401);

  const authRes = await fetch(`${baseUrl}/download/invoice/invoice-${invoiceId}.pdf`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(authRes.status, 200);
  const pdfBuf = Buffer.from(await authRes.arrayBuffer());
  assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');

  const cachedPdf = join(testStorageDir, 'pdf-cache', 'invoice', `invoice-${invoiceId}.pdf`);
  assert.equal(existsSync(cachedPdf), true, 'PDF must be stored in STORAGE_DIR/pdf-cache');

  const publicDownloadDir = resolve(backendDir, 'src/public/download');
  assert.equal(existsSync(publicDownloadDir), false, 'src/public/download must not exist');

  const { createSignedDownloadUrl } = require(resolve(backendDir, 'src/utils/signedUrl.ts'));
  const signedPath = createSignedDownloadUrl('invoice', invoiceId, { expiresInSeconds: 120 });
  const signedRes = await fetch(`${baseUrl}${signedPath}`);
  assert.equal(signedRes.status, 200);

  const tampered = signedPath.slice(0, -2) + (signedPath.endsWith('00') ? '11' : '00');
  const tamperedRes = await fetch(`${baseUrl}${tampered}`);
  assert.equal(tamperedRes.status, 401);

  const expiredPath = createSignedDownloadUrl('invoice', invoiceId, { expiresInSeconds: -10 });
  const expiredRes = await fetch(`${baseUrl}${expiredPath}`);
  assert.equal(expiredRes.status, 401);
});

test('GET /download/* rejects disallowed directories and malformed IDs cleanly', async () => {
  const badDirRes = await fetch(
    `${baseUrl}/download/adminPassword/adminpassword-${invoiceId}.pdf`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.ok([400, 403, 404].includes(badDirRes.status));
  assert.notEqual(badDirRes.status, 200);

  const badIdRes = await fetch(`${baseUrl}/download/invoice/invoice-invalid-id.pdf`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(badIdRes.status, 400);

  const missingRes = await fetch(
    `${baseUrl}/download/invoice/invoice-507f1f77bcf86cd799439099.pdf`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(missingRes.status, 404);
});

test('GET /public/* enforces uploads allowlist, traversal checks, and nosniff/CSP headers', async () => {
  const blockedSubpath = await fetch(`${baseUrl}/public/download/invoice/invoice-${invoiceId}.pdf`);
  assert.equal(blockedSubpath.status, 404);

  const traversalRes = await fetch(`${baseUrl}/public/uploads/setting/%2e%2e%2f%2e%2e%2fpackage.json`);
  assert.ok([400, 404].includes(traversalRes.status));

  const svgAttempt = await fetch(`${baseUrl}/public/uploads/setting/evil.svg`);
  assert.equal(svgAttempt.status, 400);

  const fallbackLogo = await fetch(`${baseUrl}/public/uploads/setting/company-logo.png`);
  assert.equal(fallbackLogo.status, 200);
  assert.equal(fallbackLogo.headers.get('content-type'), 'image/png');
  assert.equal(fallbackLogo.headers.get('x-content-type-options'), 'nosniff');
  assert.match(fallbackLogo.headers.get('content-security-policy') || '', /sandbox/i);
  assert.equal(fallbackLogo.headers.get('cross-origin-resource-policy'), 'cross-origin');
});

test('Local uploads validate magic bytes, enforce key allowlists, and update admin profile optionally', async () => {
  const spoofedForm = new FormData();
  spoofedForm.append('file', new Blob(['<svg onload=alert(1)></svg>'], { type: 'image/png' }), 'evil.png');

  const spoofRes = await fetch(`${baseUrl}/api/setting/upload/company_logo`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: spoofedForm,
  });
  assert.equal(spoofRes.status, 400);

  const badKeyForm = new FormData();
  badKeyForm.append('file', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'logo.png');
  const badKeyRes = await fetch(`${baseUrl}/api/setting/upload/company_email`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: badKeyForm,
  });
  assert.equal(badKeyRes.status, 400);

  const validLogoForm = new FormData();
  validLogoForm.append('file', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'logo.png');
  const logoRes = await fetch(`${baseUrl}/api/setting/upload/company_logo`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: validLogoForm,
  });
  assert.equal(logoRes.status, 200);
  const logoBody = await logoRes.json();
  const uploadedSettingPath = logoBody.result.settingValue;
  assert.match(uploadedSettingPath, /^public\/uploads\/setting\/[a-f0-9-]+\.png$/i);

  const servedUpload = await fetch(`${baseUrl}/${uploadedSettingPath}`);
  assert.equal(servedUpload.status, 200);
  assert.equal(servedUpload.headers.get('content-type'), 'image/png');
  assert.equal(servedUpload.headers.get('x-content-type-options'), 'nosniff');

  // Text-only profile update without a file should succeed and reject injected external URLs
  const profileTextRes = await fetch(`${baseUrl}/api/admin/profile/update`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: 'Updated',
      surname: 'Owner',
      email: validWizardPayload().email,
      photo: 'https://img402.dev/injected.png',
    }),
  });
  assert.equal(profileTextRes.status, 200);
  const profileTextJson = await profileTextRes.json();
  assert.equal(profileTextJson.result.name, 'Updated');
  assert.notEqual(profileTextJson.result.photo, 'https://img402.dev/injected.png');

  // Profile update with real JPEG magic bytes saves to public/uploads/admin/
  const avatarForm = new FormData();
  avatarForm.append('name', 'Avatar');
  avatarForm.append('surname', 'Owner');
  avatarForm.append('email', validWizardPayload().email);
  avatarForm.append('file', new Blob([VALID_JPEG_BYTES], { type: 'image/jpeg' }), 'avatar.jpg');
  const avatarRes = await fetch(`${baseUrl}/api/admin/profile/update`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: avatarForm,
  });
  assert.equal(avatarRes.status, 200);
  const avatarJson = await avatarRes.json();
  assert.match(avatarJson.result.photo, /^public\/uploads\/admin\/[a-f0-9-]+\.jpg$/i);
});

test('PDF renderer blocks external company_logo SSRF and handles concurrent requests cleanly', async () => {
  let probeHits = 0;
  const probeServer = http.createServer((_req, res) => {
    probeHits += 1;
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end(VALID_PNG_BYTES);
  });
  await new Promise((done) => probeServer.listen(0, '127.0.0.1', done));
  const probePort = probeServer.address().port;

  try {
    const ssrfUrlRes = await fetch(`${baseUrl}/api/setting/updateBySettingKey/company_logo`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        settingValue: `http://127.0.0.1:${probePort}/ssrf-probe.png`,
      }),
    });
    assert.equal(ssrfUrlRes.status, 200);

    const results = await Promise.all([
      fetch(`${baseUrl}/download/invoice/invoice-${invoiceId}.pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${baseUrl}/download/invoice/invoice-${invoiceId}.pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${baseUrl}/download/invoice/invoice-${invoiceId}.pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ]);

    for (const r of results) {
      assert.equal(r.status, 200);
      const bytes = Buffer.from(await r.arrayBuffer());
      assert.equal(bytes.subarray(0, 5).toString('ascii'), '%PDF-');
    }

    assert.equal(probeHits, 0, 'Chrome PDF renderer must never fetch arbitrary external URLs');
  } finally {
    await new Promise((done) => probeServer.close(done));
  }
});
