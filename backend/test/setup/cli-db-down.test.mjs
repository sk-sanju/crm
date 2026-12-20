import assert from 'node:assert/strict';
import test from 'node:test';
import { runScript } from './helpers/cli.mjs';

const unreachable = 'postgresql://owner:s3cret-pass@127.0.0.1:1/crm';

test('setup and reset explain an unreachable PostgreSQL and never print the password', async () => {
  const [setup, reset] = await Promise.all([
    runScript('setup.ts', { DATABASE_URL: unreachable, SETUP_ADMIN_EMAIL: 'owner@example.com' }),
    runScript('reset.ts', { DATABASE_URL: unreachable }),
  ]);

  assert.equal(setup.code, 1);
  assert.match(setup.stderr, /Setup failed: Connection refused\. Make sure PostgreSQL is running/);

  assert.equal(reset.code, 1);
  assert.match(reset.stderr, /Reset failed: cannot connect to PostgreSQL/);
  assert.match(reset.stderr, /DATABASE_URL = postgresql:\/\/owner:\*\*\*\*@127\.0\.0\.1:1\/crm/);

  for (const output of [setup.stdout, setup.stderr, reset.stdout, reset.stderr]) {
    assert.ok(!output.includes('s3cret-pass'), 'password leaked');
  }
});
