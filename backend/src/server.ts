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

const { isConfigured, connectDatabase, disconnectDatabase } = require('./config/database');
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

let shuttingDown = false;

async function shutdown(signalOrReason: string, exitCode: number) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] Shutting down (${signalOrReason})...`);

  const forceTimer = setTimeout(() => {
    console.error('[server] Forced exit after shutdown timeout.');
    process.exit(exitCode || 1);
  }, 10000);
  forceTimer.unref();

  try {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
    });
  } catch (err: unknown) {
    const e = err as { message?: string };
    console.error('[server] Error closing HTTP server:', e?.message || err);
  }

  try {
    await disconnectDatabase();
  } catch (err: unknown) {
    const e = err as { message?: string };
    console.error('[server] Error disconnecting database:', e?.message || err);
  }

  clearTimeout(forceTimer);
  process.exit(exitCode);
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM', 0);
});
process.on('SIGINT', () => {
  void shutdown('SIGINT', 0);
});

process.on('unhandledRejection', (reason: unknown) => {
  const err = reason as { message?: string };
  console.error('[fatal] Unhandled rejection:', err?.message || reason);
  void shutdown('unhandledRejection', 1);
});

process.on('uncaughtException', (error: Error) => {
  console.error('[fatal] Uncaught exception:', error?.message || error);
  void shutdown('uncaughtException', 1);
});

export {};
