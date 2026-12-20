require('./registerAliases');
const path = require('path');

// Make sure we are running node 20+
const [major] = process.versions.node.split('.').map(parseFloat);
if (major < 20) {
  console.log('Please upgrade your node.js version at least 20 or greater. 👌\n ');
  process.exit();
}

// import environmental variables from our .env files
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', '.env.local') });

const { isConfigured, connectDatabase } = require('./config/database');
const { registerModels } = require('./models/utils/registerModels');

if (!process.env.JWT_SECRET) {
  console.error('🚫 JWT_SECRET is not set. Logins will fail until it is configured.');
}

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
