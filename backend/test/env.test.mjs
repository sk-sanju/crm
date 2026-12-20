import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { backendDir, require } from './load-source.mjs';

const VALID_SECRET = '0123456789abcdef0123456789abcdef'; // 32 bytes
const VALID_DB = 'postgresql://postgres:postgres@127.0.0.1:5432/crm';

test('validateEnv accepts valid configuration and rejects missing/weak/unsafe values', () => {
  const { validateEnv } = require(resolve(backendDir, 'src/config/env.ts'));

  const ok = validateEnv({
    DATABASE_URL: VALID_DB,
    JWT_SECRET: VALID_SECRET,
    PORT: '8888',
    NODE_ENV: 'production',
    PUBLIC_SERVER_FILE: 'https://erp.example.com/',
  });
  assert.equal(ok.databaseUrl, VALID_DB);
  assert.equal(ok.port, 8888);

  assert.throws(
    () => validateEnv({ JWT_SECRET: VALID_SECRET }),
    /DATABASE_URL/
  );

  assert.throws(
    () => validateEnv({ DATABASE_URL: 'http://localhost:5432/crm', JWT_SECRET: VALID_SECRET }),
    /DATABASE_URL/
  );

  assert.throws(
    () => validateEnv({ DATABASE_URL: VALID_DB, JWT_SECRET: 'too-short' }),
    /JWT_SECRET/
  );

  assert.throws(
    () =>
      validateEnv({
        DATABASE_URL: VALID_DB,
        JWT_SECRET: 'your_private_jwt_secret_key_padded_to_32_bytes',
      }),
    /placeholder/i
  );

  assert.throws(
    () => validateEnv({ DATABASE_URL: VALID_DB, JWT_SECRET: VALID_SECRET, PORT: 'abc' }),
    /PORT/
  );

  assert.throws(
    () =>
      validateEnv({
        DATABASE_URL: VALID_DB,
        JWT_SECRET: VALID_SECRET,
        PUBLIC_SERVER_FILE: 'ftp://example.com',
      }),
    /PUBLIC_SERVER_FILE/
  );

  assert.throws(
    () =>
      validateEnv({
        DATABASE_URL: VALID_DB,
        JWT_SECRET: VALID_SECRET,
        NODE_ENV: 'production',
        DEMO: 'true',
      }),
    /DEMO/
  );

  assert.throws(
    () =>
      validateEnv({
        DATABASE_URL: VALID_DB,
        JWT_SECRET: VALID_SECRET,
        NODE_ENV: 'production',
        CORS_ORIGINS: '*',
      }),
    /CORS_ORIGINS/
  );

  assert.throws(
    () =>
      validateEnv({
        DATABASE_URL: VALID_DB,
        JWT_SECRET: VALID_SECRET,
        TRUST_PROXY: 'true',
      }),
    /TRUST_PROXY/
  );

  assert.throws(
    () =>
      validateEnv({
        DATABASE_URL: VALID_DB,
        JWT_SECRET: VALID_SECRET,
        FRONTEND_URL: 'ftp://example.com',
      }),
    /FRONTEND_URL/
  );

  const proxyEnv = validateEnv({
    DATABASE_URL: VALID_DB,
    JWT_SECRET: VALID_SECRET,
    TRUST_PROXY: '1',
    FRONTEND_URL: 'https://app.example.com/',
  });
  assert.equal(proxyEnv.trustProxy, 1);
  assert.equal(proxyEnv.frontendUrl, 'https://app.example.com/');
});

test('loadBackendEnv prioritizes .env.local over .env without overwriting process.env', () => {
  const { loadBackendEnv } = require(resolve(backendDir, 'src/config/env.ts'));
  const dir = mkdtempSync(join(tmpdir(), 'env-precedence-'));
  const prevJwt = process.env.TEST_ENV_PRECEDENCE_KEY;
  const prevOnlyBase = process.env.TEST_ENV_BASE_ONLY_KEY;
  const prevPreset = process.env.TEST_ENV_PRESET_KEY;
  try {
    delete process.env.TEST_ENV_PRECEDENCE_KEY;
    delete process.env.TEST_ENV_BASE_ONLY_KEY;
    process.env.TEST_ENV_PRESET_KEY = 'from-process';

    writeFileSync(
      join(dir, '.env'),
      'TEST_ENV_PRECEDENCE_KEY=from-env\nTEST_ENV_BASE_ONLY_KEY=base-only\nTEST_ENV_PRESET_KEY=from-env\n',
      'utf8'
    );
    writeFileSync(join(dir, '.env.local'), 'TEST_ENV_PRECEDENCE_KEY=from-local\n', 'utf8');

    loadBackendEnv(dir);
    assert.equal(process.env.TEST_ENV_PRECEDENCE_KEY, 'from-local');
    assert.equal(process.env.TEST_ENV_BASE_ONLY_KEY, 'base-only');
    assert.equal(process.env.TEST_ENV_PRESET_KEY, 'from-process');
  } finally {
    if (prevJwt === undefined) delete process.env.TEST_ENV_PRECEDENCE_KEY;
    else process.env.TEST_ENV_PRECEDENCE_KEY = prevJwt;
    if (prevOnlyBase === undefined) delete process.env.TEST_ENV_BASE_ONLY_KEY;
    else process.env.TEST_ENV_BASE_ONLY_KEY = prevOnlyBase;
    if (prevPreset === undefined) delete process.env.TEST_ENV_PRESET_KEY;
    else process.env.TEST_ENV_PRESET_KEY = prevPreset;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('server boot fails fast with exit code 1 when JWT_SECRET or DATABASE_URL is invalid', () => {
  const tsxCli = resolve(backendDir, 'node_modules/tsx/dist/cli.mjs');
  const res = spawnSync(
    process.execPath,
    [tsxCli, resolve(backendDir, 'src/server.ts')],
    {
      cwd: backendDir,
      env: {
        ...process.env,
        PORT: '0',
        DATABASE_URL: '',
        DATABASE: '',
        JWT_SECRET: 'short',
      },
      encoding: 'utf8',
      timeout: 10000,
    }
  );
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /Environment validation failed/i);
  assert.match(res.stderr, /JWT_SECRET/);
  assert.match(res.stderr, /DATABASE_URL/);
});
