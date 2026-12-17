import assert from 'node:assert/strict';
import test, { after, before, beforeEach } from 'node:test';
import { runScript } from './helpers/cli.mjs';
import { connect, coreModels, disconnect, lockTable, resetDatabase, startPostgres } from './helpers/pg.mjs';
import { readSeedSettings } from './helpers/seed.mjs';

// `npm run setup` / `npm run reset` run against a real temporary PostgreSQL database.
let pg;
let models;
const seedCount = readSeedSettings().length;

before(async () => {
  pg = await startPostgres();
  models = coreModels();
  await connect(pg.uri());
});
beforeEach(resetDatabase);
after(async () => {
  await disconnect();
  await pg.stop();
});

const setup = (env = {}) => runScript('setup.ts', { DATABASE_URL: pg.uri(), ...env });
const reset = (env = {}) => runScript('reset.ts', { DATABASE_URL: pg.uri(), ...env });

test('npm run setup creates the default owner (admin@admin.com) and all settings', async () => {
  const { code, stdout, stderr } = await setup();
  assert.equal(code, 0, stderr);
  assert.match(stdout, /Setup completed/);

  const admin = await models.Admin.findOne({ email: 'admin@admin.com' });
  assert.ok(admin);
  const credentials = await models.AdminPassword.findOne({ user: admin._id });
  assert.equal(credentials.validPassword(credentials.salt, 'admin123'), true);
  assert.equal(await models.Setting.countDocuments({}), seedCount);
  assert.equal(await lockTable.countDocuments({}), 0);
});

test('npm run setup honours SETUP_ADMIN_EMAIL and SETUP_ADMIN_PASSWORD', async () => {
  const { code, stderr } = await setup({
    SETUP_ADMIN_EMAIL: 'boss@example.com',
    SETUP_ADMIN_PASSWORD: 'Str0ngPass!',
  });
  assert.equal(code, 0, stderr);

  const admin = await models.Admin.findOne({ email: 'boss@example.com' });
  assert.ok(admin);
  const credentials = await models.AdminPassword.findOne({ user: admin._id });
  assert.equal(credentials.validPassword(credentials.salt, 'Str0ngPass!'), true);
  assert.equal(credentials.validPassword(credentials.salt, 'admin123'), false);
});

test('running npm run setup twice fails clearly and keeps the first owner', async () => {
  assert.equal((await setup()).code, 0);

  const second = await setup({ SETUP_ADMIN_EMAIL: 'other@example.com' });
  assert.equal(second.code, 1);
  assert.match(second.stderr, /Setup failed: Application is already installed\./);
  assert.equal(await models.Admin.countDocuments({}), 1);
  assert.equal(await models.Admin.countDocuments({ email: 'admin@admin.com' }), 1);
});

test('npm run reset wipes owner, settings and a stale setup lock so setup can run again', async () => {
  assert.equal((await setup()).code, 0);
  await lockTable.insertOne({ _id: 'install', createdAt: new Date() });

  const wiped = await reset();
  assert.equal(wiped.code, 0, wiped.stderr);
  assert.match(wiped.stdout, /Admin and Settings deleted/);
  assert.deepEqual(
    [
      await models.Admin.countDocuments({}),
      await models.AdminPassword.countDocuments({}),
      await models.Setting.countDocuments({}),
      await lockTable.countDocuments({}),
    ],
    [0, 0, 0, 0]
  );

  const again = await setup({ SETUP_ADMIN_EMAIL: 'fresh@example.com' });
  assert.equal(again.code, 0, again.stderr);
  assert.equal(await models.Admin.countDocuments({ email: 'fresh@example.com' }), 1);
});

test('both scripts stop with a clear message when DATABASE_URL is not set', async () => {
  for (const run of [() => runScript('setup.ts'), () => runScript('reset.ts')]) {
    const { code, stderr } = await run();
    assert.equal(code, 1);
    assert.match(stderr, /DATABASE_URL is not set/);
  }
});

test('npm run setup reports a DATABASE_URL that is not a postgresql url', async () => {
  const { code, stderr } = await setup({ DATABASE_URL: 'http://localhost:5432/crm' });
  assert.equal(code, 1);
  assert.match(stderr, /Invalid DATABASE_URL url\. Use postgresql:\/\/ or postgres:\/\//);
});
