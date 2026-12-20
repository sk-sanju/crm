require('./registerAliases');
const path = require('path');

// Make sure we are running Node 24+ LTS
const [major] = process.versions.node.split('.').map(parseFloat);
if (major < 24) {
  console.error('Node.js 24+ LTS is required to run this server.');
  process.exit(1);
}

const { loadBackendEnv, validateEnv } = require('./config/env');
loadBackendEnv(path.join(__dirname, '..'));

try {
  validateEnv();
} catch (error: unknown) {
  const err = error as { message?: string };
  console.error(`🚫 ${err?.message || 'Environment validation failed.'}`);
  process.exit(1);
}

const { isConfigured, connectDatabase } = require('./config/database');
const { registerModels } = require('./models/utils/registerModels');

registerModels({ modelsDir: path.join(__dirname, 'models') });

if (isConfigured()) {
  connectDatabase().catch((error: unknown) => {
    const err = error as { message?: string };
    console.log(
      `1. 🔥 Common Error caused issue → : check your .env file first and add your PostgreSQL DATABASE_URL`
    );
    console.error(`2. 🚫 Database connection failed → : ${err?.message}`);
  });
}

// Start our app!
const app = require('./app');
app.set('port', process.env.PORT || 8888);
const server = app.listen(app.get('port'), () => {
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : app.get('port');
  console.log(`Express running → On PORT : ${port}`);
});

export {};
