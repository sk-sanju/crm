import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { globSync } from 'glob';
import { backendDir, require } from './load-source.mjs';

test('all PostgreSQL models register with their original names', () => {
  const pgOrm = require(resolve(backendDir, 'src/db/pgOrm.ts'));
  const modelFiles = globSync('src/models/{appModels,coreModels}/*.{js,ts}', {
    cwd: backendDir,
    absolute: true,
  });
  assert.equal(modelFiles.length, 20);
  for (const file of modelFiles) require(file);

  // 'Upload ' (with a trailing space) is a legacy name that API contracts rely on.
  assert.deepEqual(pgOrm.modelNames().sort(), [
    'Admin',
    'AdminPassword',
    'Client',
    'InventoryStock',
    'Invoice',
    'Lead',
    'POS',
    'POSLoyalty',
    'POSOrder',
    'POSShift',
    'POSTable',
    'Payment',
    'PaymentMode',
    'Product',
    'ProductCategory',
    'Quote',
    'SalesOrder',
    'Setting',
    'Taxes',
    'Upload ',
  ]);
});

test('registerModels logs registered models and fails loudly when directory has no models', () => {
  const { registerModels } = require(resolve(backendDir, 'src/models/utils/registerModels.ts'));
  const logs = [];

  const result = registerModels({
    modelsDir: resolve(backendDir, 'src/models'),
    logger: (msg) => logs.push(msg),
  });

  assert.equal(result.filesLoaded, 20);
  assert.equal(result.registeredModels.length, 20);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /Registered 20 models:/);
  assert.match(logs[0], /Invoice/);

  const emptyDir = mkdtempSync(join(tmpdir(), 'empty-models-'));
  try {
    assert.throws(
      () => registerModels({ modelsDir: emptyDir, logger: () => {} }),
      /No model files discovered/
    );

    writeFileSync(join(emptyDir, 'notAModel.js'), 'module.exports = {};\n', 'utf8');
    assert.throws(
      () =>
        registerModels({
          modelsDir: emptyDir,
          getModelNames: () => [],
          logger: () => {},
        }),
      /no models were registered/i
    );
  } finally {
    rmSync(emptyDir, { recursive: true, force: true });
  }
});
