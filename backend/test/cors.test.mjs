import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { backendDir, require } from './load-source.mjs';

const { createCorsOptions } = require(resolve(backendDir, 'src/config/cors.ts'));

const checkOrigin = (options, origin) => {
  let result;
  options.origin(origin, (error, allow) => {
    assert.equal(error, null);
    result = allow;
  });
  return result;
};

test('CORS allows only configured CORS_ORIGINS with credentials and rejects others', () => {
  const options = createCorsOptions({
    NODE_ENV: 'production',
    CORS_ORIGINS: 'https://app.example.com/, https://pos.example.com',
  });
  assert.equal(options.credentials, true);
  assert.equal(checkOrigin(options, 'https://app.example.com'), true);
  assert.equal(checkOrigin(options, 'https://pos.example.com'), true);
  assert.equal(checkOrigin(options, 'https://evil.example'), false);
  assert.equal(checkOrigin(options, undefined), true);
});

test('CORS fails closed in production when CORS_ORIGINS is unset or wildcard', () => {
  const unsetProd = createCorsOptions({ NODE_ENV: 'production', CORS_ORIGINS: '' });
  assert.equal(checkOrigin(unsetProd, 'http://localhost:3000'), false);
  assert.equal(checkOrigin(unsetProd, 'https://app.example.com'), false);
  assert.equal(checkOrigin(unsetProd, undefined), true);

  const wildcardProd = createCorsOptions({ NODE_ENV: 'production', CORS_ORIGINS: '*' });
  assert.equal(checkOrigin(wildcardProd, 'https://app.example.com'), false);
});

test('CORS falls back to local dev origins only in non-production when CORS_ORIGINS is unset', () => {
  const devOptions = createCorsOptions({ NODE_ENV: 'development', CORS_ORIGINS: '' });
  assert.equal(checkOrigin(devOptions, 'http://localhost:3000'), true);
  assert.equal(checkOrigin(devOptions, 'http://127.0.0.1:3000'), true);
  assert.equal(checkOrigin(devOptions, 'https://evil.example'), false);
});
