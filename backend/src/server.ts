require('./registerAliases');
const { globSync } = require('glob');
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

if (!process.env.JWT_SECRET) {
  console.error('🚫 JWT_SECRET is not set. Logins will fail until it is configured.');
}

// Discovery must work from both `src/` (dev) and `dist/` (built), and from any
// working directory. Prefer `.ts` over `.js` when both exist during migration.
const modelFilesByBasename = new Map();
const modelFiles = globSync('**/*.{js,ts}', {
  cwd: path.join(__dirname, 'models'),
  absolute: true,
  ignore: ['utils/**'],
});

for (const filePath of modelFiles) {
  const basename = path.basename(filePath, path.extname(filePath));
  const previous = modelFilesByBasename.get(basename);
  if (!previous || (!previous.endsWith('.ts') && filePath.endsWith('.ts'))) {
    modelFilesByBasename.set(basename, filePath);
  }
}

for (const filePath of modelFilesByBasename.values()) {
  require(filePath);
}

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
