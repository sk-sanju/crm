import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test, { after, before } from 'node:test';
import { backendDir, require } from './load-source.mjs';
import { validWizardPayload } from './setup/helpers/app.mjs';
import { disconnect, registerAllModels, startPostgres } from './setup/helpers/pg.mjs';

const PUBLIC_ALLOWLIST = new Set([
  'GET /api/setup/status',
  'POST /api/setup',
  'POST /api/login',
  'POST /api/auth/refresh',
  'POST /api/forgetpassword',
  'POST /api/resetpassword',
  'POST /api/logout',
]);

const SAMPLE_ID = '507f1f77bcf86cd799439011';

function extractMountPrefix(layer) {
  if (!Array.isArray(layer?.matchers) || layer.matchers.length === 0) return '';
  const candidates = ['/api/probe', '/download/probe/file.pdf', '/public/uploads/setting/logo.png', '/probe'];
  for (const matcher of layer.matchers) {
    for (const candidate of candidates) {
      try {
        const matched = matcher(candidate);
        if (matched && typeof matched.path === 'string' && matched.path !== '/') {
          return matched.path;
        }
      } catch {
        // ignore matcher failures
      }
    }
  }
  return '';
}

function collectRoutes(stack, prefix = '') {
  const routes = [];
  for (const layer of stack || []) {
    if (layer?.route) {
      const routePath = `${prefix}${layer.route.path === '/' ? '' : layer.route.path}`;
      const methods = Object.keys(layer.route.methods || {})
        .filter((m) => Boolean(layer.route.methods[m]))
        .map((m) => m.toUpperCase());
      for (const method of methods) {
        routes.push({ method, path: routePath });
      }
      continue;
    }

    if (layer?.name === 'router' && layer?.handle?.stack) {
      const layerPrefix = extractMountPrefix(layer);
      routes.push(...collectRoutes(layer.handle.stack, `${prefix}${layerPrefix}`));
    }
  }
  return routes;
}

function materializeRoutePath(template) {
  return template
    .replace('/:directory/:file', `/invoice/invoice-${SAMPLE_ID}.pdf`)
    .replace('/:subPath/:directory/:file', '/uploads/setting/company-logo.png')
    .replace(/:id\b/g, SAMPLE_ID)
    .replace(/:orderId\b/g, SAMPLE_ID)
    .replace(/:itemId\b/g, SAMPLE_ID)
    .replace(/:tableId\b/g, SAMPLE_ID)
    .replace(/:shiftId\b/g, SAMPLE_ID)
    .replace(/:settingKey\b/g, 'company_logo');
}

let pg;
let app;
let server;
let baseUrl;
let token;
let posId;
let deletedClientId;

before(async () => {
  process.env.JWT_SECRET = 'phase2-queries-routes-secret-0123456789abcdef';
  process.env.DATABASE = '';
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

  const clientCreate = await fetch(`${baseUrl}/api/client/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: 'SoftDeleted Secret Client', email: 'deleted@example.com' }),
  });
  assert.equal(clientCreate.status, 200);
  deletedClientId = (await clientCreate.json()).result._id;

  const clientDelete = await fetch(`${baseUrl}/api/client/delete/${deletedClientId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(clientDelete.status, 200);

  const posCreate = await fetch(`${baseUrl}/api/pos/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: 'Main Register', type: 'retail' }),
  });
  assert.equal(posCreate.status, 200);
  posId = (await posCreate.json()).result._id;
});

after(async () => {
  await new Promise((done) => {
    server.close(done);
    server.closeAllConnections();
  });
  await disconnect();
  await pg.stop();
});

test('Dynamic route sweep: every non-allowlisted /api/** and /download/** route rejects unauthenticated requests with 401', async () => {
  const routes = collectRoutes(app.router.stack);
  const protectedRoutes = routes.filter((route) => {
    if (!route.path.startsWith('/api/') && !route.path.startsWith('/download/')) {
      return false;
    }
    return !PUBLIC_ALLOWLIST.has(`${route.method} ${route.path}`);
  });

  assert.ok(protectedRoutes.length > 150, `Expected >150 protected routes, got ${protectedRoutes.length}`);

  const failures = [];
  for (const route of protectedRoutes) {
    const concretePath = materializeRoutePath(route.path);
    const hasBody = route.method === 'POST' || route.method === 'PATCH' || route.method === 'PUT';
    const res = await fetch(`${baseUrl}${concretePath}`, {
      method: route.method,
      headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
      body: hasBody ? '{}' : undefined,
    });
    if (res.status !== 401) {
      failures.push(`${route.method} ${route.path} -> HTTP ${res.status}`);
    }
  }

  assert.deepEqual(failures, [], `Routes failed unauthenticated 401 sweep:\n${failures.join('\n')}`);

  const statusRes = await fetch(`${baseUrl}/api/setup/status`);
  assert.equal(statusRes.status, 200);
});

test('Query endpoints allowlist model fields and block removed overrides or operator injection', async () => {
  const auth = { Authorization: `Bearer ${token}` };

  const protoFields = await fetch(`${baseUrl}/api/client/list?fields=name,__proto__.polluted`, {
    headers: auth,
  });
  assert.equal(protoFields.status, 400);

  const badSort = await fetch(`${baseUrl}/api/client/list?sortBy=constructor`, {
    headers: auth,
  });
  assert.equal(badSort.status, 400);

  const removedFilter = await fetch(`${baseUrl}/api/client/list?filter=removed&equal=true`, {
    headers: auth,
  });
  assert.equal(removedFilter.status, 400);

  const nestedOpFilter = await fetch(`${baseUrl}/api/client/list?filter=name&equal[$ne]=foo`, {
    headers: auth,
  });
  assert.equal(nestedOpFilter.status, 400);

  const searchBadField = await fetch(`${baseUrl}/api/client/search?fields=password&q=a`, {
    headers: auth,
  });
  assert.equal(searchBadField.status, 400);

  const filterBadField = await fetch(`${baseUrl}/api/client/filter?filter=secretField&equal=x`, {
    headers: auth,
  });
  assert.equal(filterBadField.status, 400);

  const summaryBadField = await fetch(`${baseUrl}/api/client/summary?filter=__proto__&equal=x`, {
    headers: auth,
  });
  assert.equal(summaryBadField.status, 400);

  const invoiceRemovedFilter = await fetch(`${baseUrl}/api/invoice/list?filter=removed&equal=true`, {
    headers: auth,
  });
  assert.equal(invoiceRemovedFilter.status, 400);

  const invoiceBadFields = await fetch(`${baseUrl}/api/invoice/list?fields=unknownField&q=1`, {
    headers: auth,
  });
  assert.equal(invoiceBadFields.status, 400);

  const invStockBadFields = await fetch(`${baseUrl}/api/inventorystock/list?fields=unknownField&q=1`, {
    headers: auth,
  });
  assert.equal(invStockBadFields.status, 400);

  const invStockValidFields = await fetch(`${baseUrl}/api/inventorystock/list?fields=product.name,notes&q=w`, {
    headers: auth,
  });
  assert.ok([200, 203].includes(invStockValidFields.status));

  const paymentDefaultList = await fetch(`${baseUrl}/api/payment/list`, { headers: auth });
  assert.ok([200, 203].includes(paymentDefaultList.status));

  const salesOrderSearch = await fetch(`${baseUrl}/api/salesorder/list?fields=number,notes&q=1`, {
    headers: auth,
  });
  assert.ok([200, 203].includes(salesOrderSearch.status));
});

test('Query regex escaping, pagination limits, POS dates, and dashboard bounds reject or clamp adversarial inputs', async () => {
  const auth = { Authorization: `Bearer ${token}` };

  for (const url of [
    '/api/client/search?fields=name&q=(unclosed[regex*',
    '/api/invoice/list?fields=status&q=(unclosed[regex*',
    '/api/inventorystock/list?fields=notes&q=(unclosed[regex*',
    '/api/inventorystock/search?fields=notes&q=(unclosed[regex*',
    `/api/pos/${posId}/orders?q=(unclosed[regex*`,
  ]) {
    const res = await fetch(`${baseUrl}${url}`, { headers: auth });
    assert.ok(res.status < 500, `Unexpected 5xx on ${url}: ${res.status}`);
  }

  const bigPageClient = await fetch(`${baseUrl}/api/client/list?page=999999`, { headers: auth });
  assert.equal(bigPageClient.status, 400);

  const bigPageInvoice = await fetch(`${baseUrl}/api/invoice/list?page=999999`, { headers: auth });
  assert.equal(bigPageInvoice.status, 400);

  const hugeItems = await fetch(`${baseUrl}/api/client/list?items=99999`, { headers: auth });
  assert.ok([200, 203].includes(hugeItems.status));

  const badPosFrom = await fetch(`${baseUrl}/api/pos/${posId}/orders?from=not-a-date`, {
    headers: auth,
  });
  assert.equal(badPosFrom.status, 400);

  const badPosAnalytics = await fetch(`${baseUrl}/api/pos/${posId}/analytics?to=not-a-date`, {
    headers: auth,
  });
  assert.equal(badPosAnalytics.status, 400);

  const hugeDaysDash = await fetch(`${baseUrl}/api/dashboard/top-products?days=99999999&limit=500`, {
    headers: auth,
  });
  assert.equal(hugeDaysDash.status, 200);
});

test('Setting routes strictly exclude isPrivate: true records from read/list/search/filter/update', async () => {
  const auth = { Authorization: `Bearer ${token}` };
  const pgOrm = require(resolve(backendDir, 'src/db/pgOrm.ts'));
  const Setting = pgOrm.model('Setting');

  const privDoc = await new Setting({
    settingCategory: 'app_settings',
    settingKey: 'phase2_private_secret',
    settingValue: 'hidden-secret-value',
    valueType: 'string',
    isPrivate: true,
    isCoreSetting: true,
    removed: false,
  }).save();

  for (const path of [
    '/api/setting/list?items=100',
    '/api/setting/listAll',
    '/api/setting/filter?filter=settingCategory&equal=app_settings',
    '/api/setting/search?fields=settingKey&q=phase2_private_secret',
    '/api/setting/listBySettingKey?settingKeyArray=phase2_private_secret',
  ]) {
    const res = await fetch(`${baseUrl}${path}`, { headers: auth });
    const body = await res.json();
    const rows = Array.isArray(body.result) ? body.result : [];
    const leaked = rows.some((row) => row.settingKey === 'phase2_private_secret');
    assert.equal(leaked, false, `Private setting leaked on ${path}`);
  }

  const readRes = await fetch(`${baseUrl}/api/setting/read/${privDoc._id}`, { headers: auth });
  assert.equal(readRes.status, 404);

  const patchRes = await fetch(`${baseUrl}/api/setting/update/${privDoc._id}`, {
    method: 'PATCH',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ settingValue: 'tampered' }),
  });
  assert.equal(patchRes.status, 404);

  const createPriv = await fetch(`${baseUrl}/api/setting/create`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      settingCategory: 'app_settings',
      settingKey: 'client_cannot_mark_private',
      settingValue: 'abc',
      isPrivate: true,
    }),
  });
  assert.equal(createPriv.status, 200);
  const createdJson = await createPriv.json();
  assert.equal(createdJson.result.isPrivate, false);
});

test('pgOrm rejects prototype keys, deep logical trees, and invalid numeric/date filters', async () => {
  const pgOrm = require(resolve(backendDir, 'src/db/pgOrm.ts'));
  const Client = pgOrm.model('Client');

  await assert.rejects(
    () => Client.find(Object.fromEntries([['__proto__', 'admin']])).exec(),
    (err) => err?.name === 'QueryValidationError'
  );
  await assert.rejects(
    () => Client.find({ 'constructor.prototype': 'pollute' }).exec(),
    (err) => err?.name === 'QueryValidationError'
  );

  const deepFilter = {
    $or: [{ $or: [{ $or: [{ $or: [{ $or: [{ name: 'a' }] }] }] }] }],
  };
  await assert.rejects(
    () => Client.find(deepFilter).exec(),
    (err) => err?.name === 'QueryValidationError'
  );

  await assert.rejects(
    () => Client.find({ created: { $gte: 'not-a-valid-date' } }).exec(),
    (err) => err?.name === 'QueryValidationError'
  );

  const Invoice = pgOrm.model('Invoice');
  await assert.rejects(
    () => Invoice.find({ total: { $gt: Number.NaN } }).exec(),
    (err) => err?.name === 'QueryValidationError'
  );
});
