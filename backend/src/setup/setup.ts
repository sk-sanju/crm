const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env.local') });

require('../registerAliases');
const { connectDatabase, disconnectDatabase, getDatabaseUrl } = require('../config/database');
const { install, SetupError } = require('./installer');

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

  try {
    await connectDatabase();
    await install({
      name: 'Xenotrix Technologies',
      surname: 'Admin',
      email: process.env.SETUP_ADMIN_EMAIL || 'admin@admin.com',
      password: process.env.SETUP_ADMIN_PASSWORD || 'admin123',
    });
    console.log('🥳 Setup completed : Success!');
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
