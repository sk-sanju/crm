import assert from 'node:assert/strict';
import { resolve } from 'node:path';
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
