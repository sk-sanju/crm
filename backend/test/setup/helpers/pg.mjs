// Real PostgreSQL for the setup tests: creates a throwaway database on the local
// PostgreSQL server that the real models and real installer talk to, then drops it on teardown.
import crypto from 'node:crypto';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { backendDir, require } from '../../load-source.mjs';

const dotenv = require('dotenv');
const { Client } = require('pg');
const database = require(resolve(backendDir, 'src/config/database.ts'));

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function resolveTestAdminUrl() {
  if (process.env.TEST_PG_ADMIN_URL) {
    return process.env.TEST_PG_ADMIN_URL;
  }
  for (const envFile of ['.env.local', '.env']) {
    const filePath = resolve(backendDir, envFile);
    if (!existsSync(filePath)) continue;
    const parsed = dotenv.parse(readFileSync(filePath, 'utf8'));
    const candidate = String(parsed.DATABASE_URL || parsed.DATABASE || '').trim();
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
        url.pathname = '/postgres';
        return url.toString();
      }
    } catch {
      // Ignore malformed local env URL
    }
  }
  return 'postgresql://postgres:postgres@127.0.0.1:5432/postgres';
}

const ADMIN_URL = resolveTestAdminUrl();

const loadModel = (relativePath) => require(resolve(backendDir, relativePath));

const registerAllModels = () => {
  const files = globSync('src/models/{appModels,coreModels}/*.ts', { cwd: backendDir }).map((file) =>
    resolve(backendDir, file)
  );
  files.forEach((file) => require(file));
};

const coreModels = () => ({
  Admin: loadModel('src/models/coreModels/Admin.ts'),
  AdminPassword: loadModel('src/models/coreModels/AdminPassword.ts'),
  Setting: loadModel('src/models/coreModels/Setting.ts'),
});

const startPostgres = async () => {
  const dbName = `idurar_test_${crypto.randomBytes(6).toString('hex')}`;
  const adminClient = new Client({ connectionString: ADMIN_URL });
  await adminClient.connect();
  await adminClient.query(`CREATE DATABASE "${dbName}"`);
  await adminClient.end();

  const parsed = new URL(ADMIN_URL);
  parsed.pathname = `/${dbName}`;
  const dbUri = parsed.toString();

  return {
    dbName,
    uri: () => dbUri,
    stop: async () => {
      await database.disconnectDatabase();
      const dropClient = new Client({ connectionString: ADMIN_URL });
      await dropClient.connect();
      await dropClient.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
      await dropClient.end();
    },
  };
};

const lockTable = {
  async countDocuments(filter = {}) {
    const pool = database.getPool();
    if (filter._id) {
      const res = await pool.query('SELECT COUNT(*)::int AS count FROM setup_lock WHERE id = $1', [
        String(filter._id),
      ]);
      return Number(res.rows[0]?.count || 0);
    }
    const res = await pool.query('SELECT COUNT(*)::int AS count FROM setup_lock');
    return Number(res.rows[0]?.count || 0);
  },
  async insertOne({ _id = 'install', createdAt = new Date() } = {}) {
    const pool = database.getPool();
    await pool.query('INSERT INTO setup_lock (id, created_at) VALUES ($1, $2::timestamptz)', [
      String(_id),
      new Date(createdAt).toISOString(),
    ]);
  },
  async deleteMany() {
    const pool = database.getPool();
    await pool.query('DELETE FROM setup_lock');
  },
};

const connect = async (uri) => {
  registerAllModels();
  await database.connectDatabase(uri);
};

const disconnect = () => database.disconnectDatabase();

const resetDatabase = async () => {
  const { Admin, AdminPassword, Setting } = coreModels();
  await Promise.all([
    Admin.deleteMany({}),
    AdminPassword.deleteMany({}),
    Setting.deleteMany({}),
    lockTable.deleteMany(),
  ]);
};

const activeFailTriggers = [];

// Makes the next INSERT into `table` fail inside PostgreSQL itself via a BEFORE INSERT trigger.
const failNextWrite = async ({ table }) => {
  const pool = database.getPool();
  const fnName = `_test_fail_insert_${table}`;
  const trigName = `_test_fail_trigger_${table}`;
  await pool.query(`
    CREATE OR REPLACE FUNCTION "${fnName}"() RETURNS trigger AS $$
    BEGIN
      RAISE EXCEPTION 'failCommand: simulated PostgreSQL write failure on %', TG_TABLE_NAME;
    END;
    $$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS "${trigName}" ON "${table}";
    CREATE TRIGGER "${trigName}" BEFORE INSERT ON "${table}"
    FOR EACH STATEMENT EXECUTE FUNCTION "${fnName}"();
  `);
  activeFailTriggers.push({ table, fnName, trigName });
};

const clearFailpoints = async () => {
  if (activeFailTriggers.length === 0) return;
  const pool = database.getPool();
  while (activeFailTriggers.length > 0) {
    const { table, fnName, trigName } = activeFailTriggers.pop();
    await pool.query(`DROP TRIGGER IF EXISTS "${trigName}" ON "${table}";`);
    await pool.query(`DROP FUNCTION IF EXISTS "${fnName}"();`);
  }
};

export {
  startPostgres,
  registerAllModels,
  coreModels,
  lockTable,
  connect,
  disconnect,
  resetDatabase,
  failNextWrite,
  clearFailpoints,
  loadModel,
};
