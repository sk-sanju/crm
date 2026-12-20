import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import test from 'node:test';
import { backendDir, require } from './load-source.mjs';
import { startApp } from './setup/helpers/app.mjs';

const errorHandlers = require(resolve(backendDir, 'src/handlers/errorHandlers.ts'));

const startMiniServer = async (expressApp) => {
  const server = createServer(expressApp);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    close: () => new Promise((r) => server.close(r)),
  };
};

test('app sets Helmet security headers, request IDs, enforces 1MB JSON limit, and maps malformed JSON to 400', async () => {
  process.env.DATABASE = '';
  process.env.DATABASE_URL = '';
  process.env.CORS_ORIGINS = 'https://app.example.com';
  process.env.TRUST_PROXY = '1';
  const app = await startApp();
  try {
    const res = await fetch(`${app.baseUrl}/nonexistent-endpoint`, {
      headers: {
        Origin: 'https://evil.example',
        'X-Request-Id': 'req-12345678',
      },
    });
    assert.equal(res.status, 404);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(res.headers.get('x-frame-options'));
    assert.ok(res.headers.get('content-security-policy'));
    assert.equal(res.headers.get('x-request-id'), 'req-12345678');

    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.errorCode, 'NOT_FOUND');
    assert.equal(body.requestId, 'req-12345678');
    assert.equal(body.error, undefined);

    // Malformed JSON -> 400 without stack/error object leak
    const badJson = await fetch(`${app.baseUrl}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken": ',
    });
    assert.equal(badJson.status, 400);
    const badJsonBody = await badJson.json();
    assert.equal(badJsonBody.success, false);
    assert.equal(badJsonBody.errorCode, 'INVALID_JSON');
    assert.ok(badJsonBody.requestId);
    assert.equal(badJsonBody.error, undefined);

    // > 1MB JSON body -> 413 PAYLOAD_TOO_LARGE
    const largePayload = JSON.stringify({ pad: 'a'.repeat(1_200_000) });
    const tooLarge = await fetch(`${app.baseUrl}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: largePayload,
    });
    assert.equal(tooLarge.status, 413);
    const tooLargeBody = await tooLarge.json();
    assert.equal(tooLargeBody.success, false);
    assert.equal(tooLargeBody.errorCode, 'PAYLOAD_TOO_LARGE');
    assert.ok(tooLargeBody.requestId);
  } finally {
    await app.close();
  }
});

test('central error handler sanitizes 500 leaks and maps typed errors cleanly', async () => {
  const mini = express();
  mini.use(errorHandlers.requestContext);
  mini.get(
    '/val',
    errorHandlers.catchErrors(async () => {
      const err = new Error('Validation details');
      err.name = 'ValidationError';
      throw err;
    })
  );
  mini.get(
    '/auth',
    errorHandlers.catchErrors(async () => {
      throw new errorHandlers.ForbiddenError('Access denied.');
    })
  );
  mini.get(
    '/boom',
    errorHandlers.catchErrors(async () => {
      throw new Error('postgresql://postgres:super-secret-password@internal:5432/crm');
    })
  );
  mini.use(errorHandlers.notFound);
  mini.use(errorHandlers.errorHandler);

  const srv = await startMiniServer(mini);
  try {
    const valRes = await fetch(`${srv.baseUrl}/val`);
    assert.equal(valRes.status, 400);
    const valBody = await valRes.json();
    assert.equal(valBody.errorCode, 'VALIDATION_ERROR');
    assert.equal(valBody.error, undefined);
    assert.equal(valBody.controller, undefined);
    assert.ok(valBody.requestId);

    const authRes = await fetch(`${srv.baseUrl}/auth`);
    assert.equal(authRes.status, 403);
    const authBody = await authRes.json();
    assert.equal(authBody.errorCode, 'FORBIDDEN');
    assert.equal(authBody.message, 'Access denied.');

    const boomRes = await fetch(`${srv.baseUrl}/boom`);
    assert.equal(boomRes.status, 500);
    const boomText = await boomRes.text();
    assert.equal(boomText.includes('super-secret-password'), false);
    assert.equal(boomText.includes('postgresql://'), false);
    const boomBody = JSON.parse(boomText);
    assert.equal(boomBody.success, false);
    assert.equal(boomBody.errorCode, 'INTERNAL_ERROR');
    assert.equal(boomBody.message, 'Internal server error.');
    assert.equal(boomBody.error, undefined);
    assert.equal(boomBody.stack, undefined);
    assert.ok(boomBody.requestId);
  } finally {
    await srv.close();
  }
});

test('auth endpoints (/login, /forgetpassword, /resetpassword) enforce rate limits with 429', async () => {
  process.env.DATABASE = '';
  process.env.DATABASE_URL = '';
  const app = await startApp();
  try {
    const loginStatuses = [];
    for (let i = 0; i < 11; i += 1) {
      const res = await app.request('POST', '/api/login', {
        body: { email: 'user@example.com', password: 'WrongPassword1' },
      });
      loginStatuses.push(res.status);
    }
    assert.equal(loginStatuses[10], 429);

    const forgetStatuses = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await app.request('POST', '/api/forgetpassword', {
        body: { email: 'user@example.com' },
      });
      forgetStatuses.push(res.status);
    }
    assert.equal(forgetStatuses[5], 429);

    const resetStatuses = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await app.request('POST', '/api/resetpassword', {
        body: { userId: 'abc', resetToken: 'tok', password: 'NewPassword1' },
      });
      resetStatuses.push(res.status);
    }
    assert.equal(resetStatuses[5], 429);
  } finally {
    await app.close();
  }
});
