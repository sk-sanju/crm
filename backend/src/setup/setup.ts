import crypto from 'node:crypto';
const path = require('path');
require('../registerAliases');
const { loadBackendEnv } = require('../config/env');
loadBackendEnv(path.join(__dirname, '..', '..'));
const Joi = require('joi');
const { connectDatabase, disconnectDatabase, getDatabaseUrl } = require('../config/database');
const { validatePasswordStrength } = require('../utils/passwordPolicy');
const { install, SetupError } = require('./installer');

const emailSchema = Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(254).required();

function generatePolicyPassword(): string {
  const lowers = 'abcdefghijkmnopqrstuvwxyz';
  const uppers = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const all = lowers + uppers + digits;
  const pick = (alphabet: string) => alphabet[crypto.randomInt(alphabet.length)];

  const chars = [pick(lowers), pick(uppers), pick(digits)];
  for (let i = 0; i < 15; i += 1) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

const errorFor = (error: unknown) => {
  const err = error as { code?: string; message?: string };
  if (!error) return 'Unknown error.';
  if (err.message && err.message.includes('ECONNREFUSED')) {
    return 'Connection refused. Make sure PostgreSQL is running and reachable at the configured DATABASE_URL.';
  }
  if (err.code === '28P01') {
    return 'PostgreSQL authentication failed. Check the username and password in DATABASE_URL.';
  }
  if (err.code === '3D000') {
    return 'PostgreSQL database does not exist. Create the database and retry.';
  }
  if (err.message && err.message.includes('Invalid DATABASE_URL')) {
    return 'Invalid DATABASE_URL url. Use postgresql:// or postgres://.';
  }
  return err.message || 'Unexpected error.';
};

async function setupApp() {
  if (!getDatabaseUrl()) {
    console.error(
      '🚫 DATABASE_URL is not set. Add it to backend/.env or the server environment, then run npm run setup again.'
    );
    process.exit(1);
  }

  const rawEmail = String(process.env.SETUP_ADMIN_EMAIL || '').trim();
  const { error: emailErr, value: normalizedEmail } = emailSchema.validate(rawEmail);
  if (!rawEmail || emailErr) {
    console.error(
      '🚫 SETUP_ADMIN_EMAIL is required and must be a valid email address (e.g. SETUP_ADMIN_EMAIL="owner@example.com").'
    );
    process.exit(1);
  }

  const providedPassword = process.env.SETUP_ADMIN_PASSWORD;
  const generatedRandom = !providedPassword;
  const password = generatedRandom ? generatePolicyPassword() : String(providedPassword);

  const policyError = validatePasswordStrength(password);
  if (policyError) {
    console.error(`🚫 Invalid SETUP_ADMIN_PASSWORD: ${policyError}`);
    process.exit(1);
  }

  try {
    await connectDatabase();
    await install({
      name: 'Xenotrix Technologies',
      surname: 'Admin',
      email: normalizedEmail,
      password,
    });
    console.log('🥳 Setup completed : Success!');
    if (generatedRandom) {
      console.log(`Initial admin email: ${normalizedEmail}`);
      console.log(`Initial admin password (shown once): ${password}`);
    }
    await disconnectDatabase();
    process.exit(0);
  } catch (error: unknown) {
    console.error(
      '🚫 Setup failed:',
      (error as object) instanceof SetupError ? (error as { message?: string }).message : errorFor(error)
    );
    await disconnectDatabase().catch(() => {});
    process.exit(1);
  }
}

setupApp();

export {};
