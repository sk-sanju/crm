const { Pool } = require('pg');

import type { Pool as PgPool, PoolClient } from 'pg';
import type { Request, Response, NextFunction } from 'express';

const PG_URI_PATTERN = /^postgres(ql)?:\/\//i;

type SchemaInitializer = (pool: PgPool) => Promise<void>;

let pool: PgPool | null = null;
let activeConnectionString: string | null = null;
let activeConnectionPromise: Promise<PgPool> | null = null;
let connected = false;
let lastConnectionError: unknown = null;
const schemaInitializers: SchemaInitializer[] = [];

const registerSchemaInitializer = (initializer: SchemaInitializer) => {
  schemaInitializers.push(initializer);
};

// DATABASE_URL (or DATABASE) must come from the environment (.env or server env).
// It is never accepted from the setup wizard and never stored in the database.
const getDatabaseUrl = () =>
  String(process.env.DATABASE_URL || process.env.DATABASE || '').trim();
const isConfiguredByEnv = () => Boolean(getDatabaseUrl());
const isConfigured = isConfiguredByEnv;
const isConnected = () => Boolean(pool && connected);
const getLastConnectionError = () => lastConnectionError;

const getPool = (): PgPool => {
  if (!pool || !connected) {
    throw new Error('PostgreSQL database is not connected.');
  }
  return pool;
};

const isValidDatabaseUrl = (uri: string | undefined) =>
  PG_URI_PATTERN.test(String(uri || '').trim());

// Hides the password in postgresql://user:PASS@host:port/db so the URL is safe to log or return.
const maskDatabaseUrl = (uri: string | undefined) =>
  String(uri || '')
    .trim()
    .replace(/:\/\/([^:/@]+):([^@/]+)@/, '://$1:****@');

async function connectDatabase(override?: string): Promise<PgPool> {
  const uri = String(override || getDatabaseUrl()).trim();
  if (!uri) {
    lastConnectionError = new Error(
      'DATABASE_URL environment variable is missing. Add it to backend/.env or the server environment.'
    );
    throw lastConnectionError;
  }
  if (!isValidDatabaseUrl(uri)) {
    lastConnectionError = new Error(
      'Invalid DATABASE_URL. Use postgresql:// or postgres://.'
    );
    throw lastConnectionError;
  }

  if (pool && connected && activeConnectionString === uri) {
    lastConnectionError = null;
    return pool;
  }

  if (pool && activeConnectionString !== uri) {
    const oldPool = pool;
    pool = null;
    connected = false;
    activeConnectionString = null;
    await oldPool.end().catch(() => {});
  }

  if (!activeConnectionPromise) {
    activeConnectionPromise = (async () => {
      const nextPool: PgPool = new Pool({
        connectionString: uri,
        connectionTimeoutMillis: 10000,
      });
      nextPool.on('error', (error: unknown) => {
        lastConnectionError = error;
      });
      try {
        await nextPool.query('SELECT 1');
        for (const initializer of schemaInitializers) {
          await initializer(nextPool);
        }
        pool = nextPool;
        activeConnectionString = uri;
        connected = true;
        lastConnectionError = null;
        return nextPool;
      } catch (error: unknown) {
        connected = false;
        pool = null;
        activeConnectionString = null;
        lastConnectionError = error;
        await nextPool.end().catch(() => {});
        throw error;
      } finally {
        activeConnectionPromise = null;
      }
    })();
  }

  return activeConnectionPromise;
}

async function disconnectDatabase(): Promise<void> {
  activeConnectionPromise = null;
  connected = false;
  activeConnectionString = null;
  if (pool) {
    const current = pool;
    pool = null;
    await current.end().catch(() => {});
  }
}

async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

const requireDatabase = (req: Request, res: Response, next: NextFunction) => {
  if (isConnected()) return next();
  const configured = isConfigured();
  return res.status(503).json({
    success: false,
    result: null,
    message: configured
      ? 'Database is not connected yet. Please retry shortly.'
      : 'DATABASE_URL environment variable is not set. Add it to backend/.env or the server environment.',
    setupRequired: !configured,
    connected: false,
    configured,
  });
};

module.exports = {
  isConfigured,
  isConfiguredByEnv,
  isValidDatabaseUrl,
  maskDatabaseUrl,
  isConnected,
  getLastConnectionError,
  getDatabaseUrl,
  getPool,
  connectDatabase,
  disconnectDatabase,
  withTransaction,
  registerSchemaInitializer,
  requireDatabase,
};

export {};
