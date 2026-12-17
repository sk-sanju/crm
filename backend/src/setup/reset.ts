const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env.local') });

require('../registerAliases');
const {
  connectDatabase,
  disconnectDatabase,
  getDatabaseUrl,
  getPool,
  maskDatabaseUrl,
} = require('../config/database');

async function deleteData() {
  const dbUrl = getDatabaseUrl();
  if (!dbUrl) {
    console.error('🚫 DATABASE_URL is not set. Add it to backend/.env or the environment.');
    process.exit(1);
  }
  try {
    await connectDatabase();

    const Admin = require('../models/coreModels/Admin');
    const AdminPassword = require('../models/coreModels/AdminPassword');
    const Setting = require('../models/coreModels/Setting');

    await Admin.deleteMany({});
    await AdminPassword.deleteMany({});
    await Setting.deleteMany({});
    await getPool().query('DELETE FROM setup_lock');
    console.log('👍 Admin and Settings deleted. To set up again, run\n\n\t npm run setup\n');
    await disconnectDatabase();
    process.exit(0);
  } catch (error: unknown) {
    const err = error as { code?: string; message?: string };
    const isConnectionError =
      (err?.message && err.message.includes('ECONNREFUSED')) ||
      (err?.message && err.message.includes('timeout')) ||
      err?.code === '28P01' ||
      err?.code === '3D000' ||
      err?.code === 'ENOTFOUND';

    if (isConnectionError) {
      console.error(
        '🚫 Reset failed: cannot connect to PostgreSQL. Make sure PostgreSQL is running and your DATABASE_URL in backend/.env is correct.'
      );
      console.error(`   DATABASE_URL = ${maskDatabaseUrl(dbUrl)}`);
      console.error(`   Original error: ${err?.message}`);
    } else {
      console.error('🚫 Reset failed:', err?.message);
    }
    await disconnectDatabase().catch(() => {});
    process.exit(1);
  }
}

deleteData();

export {};
