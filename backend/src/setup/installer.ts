const fs = require('fs');
const path = require('path');

const { getPool, withTransaction } = require('../config/database');
const { Types } = require('../db/pgOrm');
const Admin = require('../models/coreModels/Admin');
const AdminPassword = require('../models/coreModels/AdminPassword');
const Setting = require('../models/coreModels/Setting');
const { validatePasswordStrength } = require('../utils/passwordPolicy');

import type { PoolClient } from 'pg';

const SETTINGS_DIR = path.resolve(__dirname, 'defaultSettings');
const LOCK_TABLE = 'setup_lock';
const LOCK_TTL_MS = 5 * 60 * 1000;

class SetupError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'SetupError';
    this.code = code;
  }
}

const isInstalled = async () => (await Admin.countDocuments({})) > 0;

function loadDefaultSettings(overrides: Record<string, unknown> = {}, settingsDir: string = SETTINGS_DIR) {
  const files = fs
    .globSync('**/*.json', { cwd: settingsDir })
    .map((filePath: string) => path.resolve(settingsDir, filePath));
  if (files.length === 0) {
    throw new SetupError('SETTINGS_DIR_MISSING', `No default settings files found in ${settingsDir}.`);
  }

  const settings = [];

  for (const file of files) {
    let content;
    try {
      content = JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch (error: unknown) {
      const err = error as { message?: string };
      throw new SetupError('SETTINGS_UNREADABLE', `Cannot read ${path.basename(file)}: ${err?.message}`);
    }
    const items = Array.isArray(content) ? content : [];
    if (items.length === 0) {
      throw new SetupError('SETTINGS_EMPTY', `${path.basename(file)} contains no settings to seed.`);
    }
    for (const item of items) {
      if (!item || !item.settingKey) {
        throw new SetupError('SETTINGS_INVALID_KEY', `${path.basename(file)} has an item without settingKey.`);
      }
      const value = overrides[item.settingKey];
      settings.push(value ? { ...item, settingValue: value } : { ...item });
    }
  }

  if (settings.length === 0) {
    throw new SetupError('SETTINGS_MISSING', 'No default settings found to seed.');
  }
  return settings;
}

// PostgreSQL-level lock so concurrent instances cannot install at once.
async function acquireLock() {
  const pool = getPool();
  const attempt = () =>
    pool.query(`INSERT INTO ${LOCK_TABLE} (id, created_at) VALUES ('install', NOW())`);

  try {
    await attempt();
  } catch (error: unknown) {
    const err = error as { code?: string };
    if (err?.code !== '23505') throw error;
    const staleThreshold = new Date(Date.now() - LOCK_TTL_MS).toISOString();
    const stale = await pool.query(
      `DELETE FROM ${LOCK_TABLE} WHERE id = 'install' AND created_at < $1::timestamptz`,
      [staleThreshold]
    );
    if (!stale.rowCount) {
      throw new SetupError('IN_PROGRESS', 'Setup is already running.');
    }
    await attempt().catch((retryError: unknown) => {
      const retryErr = retryError as { code?: string };
      if (retryErr?.code === '23505') throw new SetupError('IN_PROGRESS', 'Setup is already running.');
      throw retryError;
    });
  }
  return () => pool.query(`DELETE FROM ${LOCK_TABLE} WHERE id = 'install'`).catch(() => {});
}

/**
 * Creates the owner account and default settings inside a PostgreSQL transaction.
 */
interface InstallInput {
  name: string;
  email: string;
  password: string;
  language?: string;
  timezone?: string;
  country?: string;
  companyName?: string;
  currency?: string;
  surname?: string;
}

interface InstallOptions {
  settingsDir?: string;
}

async function install(
  { name, email, password, language = 'en_us', timezone, country, companyName, currency, surname }: InstallInput,
  { settingsDir = SETTINGS_DIR }: InstallOptions = {}
) {
  const settingData = loadDefaultSettings(
    {
      idurar_app_email: email,
      idurar_app_company_email: email,
      idurar_app_timezone: timezone || undefined,
      idurar_app_country: country || undefined,
      idurar_app_language: language || 'en_us',
      company_name: companyName || undefined,
      default_currency_code: currency || undefined,
    },
    settingsDir
  ).map((setting) => ({ ...setting, _id: new Types.ObjectId().toString() }));

  const release = await acquireLock();

  try {
    return await withTransaction(async (client: PoolClient) => {
      const existingAdmins = await Admin.countDocuments({}).session(client);
      if (existingAdmins > 0) {
        throw new SetupError('ALREADY_INSTALLED', 'Application is already installed.');
      }

      const passwordError = validatePasswordStrength(password);
      if (passwordError) {
        throw new SetupError('INVALID_PASSWORD', passwordError);
      }

      const hash = await new AdminPassword().generateHash(password);

      const admin = await new Admin({
        email,
        name,
        surname,
        enabled: true,
        role: 'owner',
      }).save({ session: client });

      await new AdminPassword({
        password: hash,
        passwordAlgo: 'argon2id',
        emailVerified: true,
        salt: '',
        user: admin._id,
      }).save({ session: client });

      const settings = await Setting.insertMany(settingData, { session: client });

      return { adminId: admin._id, settingsCount: settings.length };
    });
  } finally {
    await release();
  }
}

module.exports = { install, isInstalled, loadDefaultSettings, SetupError };

export {};
