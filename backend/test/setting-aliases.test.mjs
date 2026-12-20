import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test, { after, before, beforeEach } from 'node:test';
import { backendDir, require } from './load-source.mjs';
import { startApp, validWizardPayload } from './setup/helpers/app.mjs';
import { connect, coreModels, disconnect, resetDatabase, startPostgres } from './setup/helpers/pg.mjs';

let pg;
let app;
let models;

before(async () => {
  process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef';
  process.env.DATABASE = '';
  pg = await startPostgres();
  process.env.DATABASE_URL = pg.uri();
  await connect(pg.uri());
  models = coreModels();
  app = await startApp();
});

beforeEach(async () => {
  await resetDatabase();
});

after(async () => {
  await app.close();
  await disconnect();
  await pg.stop();
});

test('pre-Phase-3 legacy app setting keys normalize to xeno_app_* on read and upgrade cleanly on save', async () => {
  const payload = validWizardPayload();
  assert.equal((await app.request('POST', '/api/setup', { body: payload })).status, 200);
  const login = await app.request('POST', '/api/login', {
    body: { email: payload.email, password: payload.password },
  });
  const token = login.body.result.token;

  // Simulate pre-rebrand DB rows stored before the Phase 3 SQL migration runs.
  const legacyKey = ['idurar', 'app', 'date', 'format'].join('_');
  await models.Setting.deleteMany({ settingKey: 'xeno_app_date_format' });
  await new models.Setting({
    settingCategory: 'app_settings',
    settingKey: legacyKey,
    settingValue: 'YYYY-MM-DD',
    valueType: 'string',
    enabled: true,
  }).save();

  const listRes = await app.request('GET', '/api/setting/listAll', { token });
  assert.equal(listRes.status, 200);
  const dateSetting = listRes.body.result.find((s) => s.settingKey === 'xeno_app_date_format');
  assert.ok(dateSetting);
  assert.equal(dateSetting.settingValue, 'YYYY-MM-DD');

  const readRes = await app.request('GET', '/api/setting/readBySettingKey/xeno_app_date_format', { token });
  assert.equal(readRes.status, 200);
  assert.equal(readRes.body.result.settingKey, 'xeno_app_date_format');
  assert.equal(readRes.body.result.settingValue, 'YYYY-MM-DD');

  // Updating via canonical key migrates the DB row to xeno_app_* cleanly.
  const updateRes = await app.request('PATCH', '/api/setting/updateManySetting', {
    token,
    body: { settings: [{ settingKey: 'xeno_app_date_format', settingValue: 'DD-MM-YYYY' }] },
  });
  assert.equal(updateRes.status, 200, updateRes.text);

  const migratedRow = await models.Setting.findOne({ settingKey: 'xeno_app_date_format' });
  assert.ok(migratedRow);
  assert.equal(migratedRow.settingValue, 'DD-MM-YYYY');
  assert.equal(await models.Setting.countDocuments({ settingKey: legacyKey }), 0);
});
