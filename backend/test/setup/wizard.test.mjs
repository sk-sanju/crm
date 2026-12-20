import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { startApp, validWizardPayload } from './helpers/app.mjs';
import {
  clearFailpoints,
  coreModels,
  disconnect,
  failNextWrite,
  lockTable,
  startPostgres,
} from './helpers/pg.mjs';
import { readSeedSettings } from './helpers/seed.mjs';

// The owner's first-run journey over HTTP: real Express app, real routes and middlewares,
// real PostgreSQL, real login. Tests share one database and run in order, like a real install.
let pg;
let app;
let models;
const seedCount = readSeedSettings().length;

const countAll = async () => ({
  admins: await models.Admin.countDocuments({}),
  passwords: await models.AdminPassword.countDocuments({}),
  settings: await models.Setting.countDocuments({}),
});

before(async () => {
  process.env.JWT_SECRET = 'test-secret';
  process.env.DATABASE = '';
  process.env.DATABASE_URL = '';
  pg = await startPostgres();
  app = await startApp();
  models = coreModels();
});
after(async () => {
  await app.close();
  await disconnect();
  await pg.stop();
});

test('status tells the owner DATABASE_URL is missing', async () => {
  const { status, body } = await app.request('GET', '/api/setup/status');
  assert.equal(status, 200);
  assert.deepEqual(
    {
      installed: body.result.installed,
      configured: body.result.configured,
      needsDatabaseUrl: body.result.needsDatabaseUrl,
    },
    { installed: false, configured: false, needsDatabaseUrl: true }
  );
});

test('setup refuses to run while DATABASE_URL is missing', async () => {
  const { status, body } = await app.request('POST', '/api/setup', { body: validWizardPayload() });
  assert.equal(status, 503);
  assert.equal(body.success, false);
  assert.equal(body.configured, false);
  assert.match(body.message, /DATABASE_URL environment variable is not set/);
});

test('a DATABASE_URL that is not a postgresql url is reported clearly', async () => {
  process.env.DATABASE_URL = 'http://localhost:5432/crm';

  const setup = await app.request('POST', '/api/setup', { body: validWizardPayload() });
  assert.equal(setup.status, 503);
  assert.match(setup.body.message, /Invalid DATABASE_URL url/);

  const status = await app.request('GET', '/api/setup/status');
  assert.equal(status.status, 503);
  assert.match(status.body.result.connectionError, /Invalid DATABASE_URL url/);
});

test('status connects on demand and reports a database that is not installed yet', async () => {
  process.env.DATABASE_URL = pg.uri();

  const { status, body } = await app.request('GET', '/api/setup/status');
  assert.equal(status, 200);
  assert.deepEqual(
    {
      installed: body.result.installed,
      configured: body.result.configured,
      connected: body.result.connected,
      error: body.result.connectionError,
    },
    { installed: false, configured: true, connected: true, error: null }
  );
});

test('setup is refused with 409 while another instance is installing', async () => {
  await lockTable.insertOne({ _id: 'install', createdAt: new Date() });
  try {
    const { status, body } = await app.request('POST', '/api/setup', { body: validWizardPayload() });
    assert.equal(status, 409);
    assert.equal(body.message, 'Setup is already running.');
    assert.deepEqual(await countAll(), { admins: 0, passwords: 0, settings: 0 });
  } finally {
    await lockTable.deleteMany();
  }
});

test('an unexpected database failure returns 500, leaves nothing behind, and can be retried', async () => {
  await failNextWrite({ table: models.Setting.tableName });
  try {
    const { status, body } = await app.request('POST', '/api/setup', { body: validWizardPayload() });
    assert.equal(status, 500);
    assert.equal(body.success, false);
    assert.equal(body.errorCode, 'SETUP_ERROR');
    assert.ok(body.requestId);
    assert.equal(String(body.message || '').includes('failCommand'), false);
    assert.deepEqual(await countAll(), { admins: 0, passwords: 0, settings: 0 });
  } finally {
    await clearFailpoints();
  }
});

test('the wizard installs the owner and settings, then the owner can log in and use the API', async () => {
  const payload = validWizardPayload();
  const setup = await app.request('POST', '/api/setup', { body: payload });
  assert.equal(setup.status, 200, setup.text);
  assert.equal(setup.body.success, true);
  assert.equal(setup.body.result.installed, true);
  assert.deepEqual(await countAll(), { admins: 1, passwords: 1, settings: seedCount });

  const status = await app.request('GET', '/api/setup/status');
  assert.equal(status.body.result.installed, true);

  // Wizard answers are persisted where the app reads them.
  const company = await models.Setting.findOne({ settingKey: 'company_name' });
  assert.equal(company.settingValue, 'Acme Ltd');

  // Wrong credentials and unknown email return uniform 401 without enumeration.
  const wrongPassword = await app.request('POST', '/api/login', {
    body: { email: payload.email, password: 'Wrong12345' },
  });
  assert.equal(wrongPassword.status, 401);
  const unknownEmail = await app.request('POST', '/api/login', {
    body: { email: 'nobody@example.com', password: payload.password },
  });
  assert.equal(unknownEmail.status, 401);
  assert.equal(wrongPassword.body.message, unknownEmail.body.message);

  // The credentials typed in the wizard work, and the token opens the protected API.
  const login = await app.request('POST', '/api/login', {
    body: { email: payload.email, password: payload.password },
  });
  assert.equal(login.status, 200, login.text);
  assert.equal(login.body.result.email, payload.email);
  assert.equal(login.body.result.role, 'owner');
  const token = login.body.result.token;
  assert.ok(token);

  const anonymous = await app.request('GET', '/api/setting/listAll');
  assert.equal(anonymous.status, 401);

  const settings = await app.request('GET', '/api/setting/listAll', { token });
  assert.equal(settings.status, 200);
  assert.equal(settings.body.result.length, seedCount);

  const client = await app.request('POST', '/api/client/create', { token, body: { name: 'First client' } });
  assert.equal(client.status, 200, client.text);
  assert.equal(String(client.body.result.createdBy), String(login.body.result._id));
});

test('a second setup attempt is refused with 409 and changes nothing', async () => {
  const { status, body } = await app.request('POST', '/api/setup', {
    body: validWizardPayload({ email: 'intruder@example.com', name: 'Intruder' }),
  });
  assert.equal(status, 409);
  assert.equal(body.message, 'Application is already installed.');
  assert.deepEqual(await countAll(), { admins: 1, passwords: 1, settings: seedCount });
  assert.equal((await models.Admin.findOne({})).email, 'jane@example.com');
});
