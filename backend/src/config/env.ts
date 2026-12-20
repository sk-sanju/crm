const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const DEFAULT_BACKEND_ROOT = path.resolve(__dirname, '..', '..');
const PG_PROTOCOL_RE = /^postgres(ql)?:\/\//i;
const PORT_RE = /^\d+$/;
const MIN_JWT_SECRET_BYTES = 32;

const KNOWN_PLACEHOLDER_SECRETS = new Set([
  'your_private_jwt_secret_key',
  'replace-with-a-strong-random-secret',
  'replace-with-a-32-byte-random-secret',
  'test-secret',
  'secret',
  'changeme',
  'change-me',
  'default',
]);

export type TrustProxySetting = number | false | 'loopback' | 'linklocal' | 'uniquelocal';

export interface ValidatedEnv {
  databaseUrl: string;
  jwtSecret: string;
  port: number;
  nodeEnv: string;
  publicServerFile?: string;
  frontendUrl?: string;
  trustProxy: TrustProxySetting;
}

const TRUST_PROXY_NAMELIST = new Set(['loopback', 'linklocal', 'uniquelocal']);

/**
 * Parses `TRUST_PROXY` cleanly while forbidding literal `true`, which `express-rate-limit` v8
 * rejects as an insecure wildcard IP spoofing configuration.
 */
export function parseTrustProxy(rawValue: string | undefined): TrustProxySetting {
  const normalized = String(rawValue ?? '').trim().toLowerCase();
  if (!normalized || normalized === 'false' || normalized === '0') {
    return false;
  }
  if (TRUST_PROXY_NAMELIST.has(normalized)) {
    return normalized as 'loopback' | 'linklocal' | 'uniquelocal';
  }
  if (/^\d+$/.test(normalized)) {
    const hops = Number(normalized);
    if (hops >= 1 && hops <= 10) {
      return hops;
    }
  }
  throw new Error(
    'TRUST_PROXY must be false, a hop count (0-10), or one of loopback, linklocal, uniquelocal (never "true").'
  );
}

export class EnvValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Environment validation failed:\n- ${issues.join('\n- ')}`);
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

/**
 * Loads `.env.local` before `.env` so local overrides take precedence while
 * never overwriting variables already set in `process.env`.
 */
export function loadBackendEnv(backendRoot: string = DEFAULT_BACKEND_ROOT): void {
  for (const filename of ['.env.local', '.env']) {
    const filePath = path.join(backendRoot, filename);
    if (fs.existsSync(filePath)) {
      dotenv.config({ path: filePath });
    }
  }
}

function isPlaceholderSecret(secret: string): boolean {
  const normalized = secret.trim().toLowerCase();
  if (KNOWN_PLACEHOLDER_SECRETS.has(normalized)) return true;
  if (normalized.startsWith('your_private_jwt_secret')) return true;
  if (normalized.startsWith('replace-with-')) return true;
  return false;
}

/**
 * Validates required and security-sensitive environment variables at server boot.
 * Never includes secret values in error messages.
 */
export function validateEnv(env: NodeJS.ProcessEnv = process.env): ValidatedEnv {
  const issues: string[] = [];
  const nodeEnv = String(env.NODE_ENV || 'development').trim() || 'development';
  const databaseUrl = String(env.DATABASE_URL || env.DATABASE || '').trim();
  const jwtSecret = String(env.JWT_SECRET || '').trim();

  if (!databaseUrl) {
    issues.push('DATABASE_URL is required (set postgresql://... in backend/.env or environment).');
  } else if (!PG_PROTOCOL_RE.test(databaseUrl)) {
    issues.push('DATABASE_URL must start with postgresql:// or postgres://.');
  } else {
    try {
      new URL(databaseUrl);
    } catch {
      issues.push('DATABASE_URL is not a valid URL.');
    }
  }

  if (!jwtSecret) {
    issues.push('JWT_SECRET is required (minimum 32 UTF-8 bytes).');
  } else {
    if (isPlaceholderSecret(jwtSecret)) {
      issues.push('JWT_SECRET must not use a placeholder or default value.');
    }
    if (Buffer.byteLength(jwtSecret, 'utf8') < MIN_JWT_SECRET_BYTES) {
      issues.push(`JWT_SECRET must be at least ${MIN_JWT_SECRET_BYTES} UTF-8 bytes long.`);
    }
  }

  let port = 8888;
  const rawPort = env.PORT !== undefined ? String(env.PORT).trim() : '';
  if (rawPort !== '') {
    if (!PORT_RE.test(rawPort)) {
      issues.push('PORT must be an integer between 1 and 65535.');
    } else {
      const parsedPort = Number(rawPort);
      if (parsedPort < 1 || parsedPort > 65535) {
        issues.push('PORT must be between 1 and 65535.');
      } else {
        port = parsedPort;
      }
    }
  }

  const rawPublicUrl = env.PUBLIC_SERVER_FILE !== undefined ? String(env.PUBLIC_SERVER_FILE).trim() : '';
  if (rawPublicUrl !== '') {
    try {
      const parsed = new URL(rawPublicUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        issues.push('PUBLIC_SERVER_FILE must use http:// or https://.');
      }
    } catch {
      issues.push('PUBLIC_SERVER_FILE must be a valid URL.');
    }
  }

  const rawFrontendUrl = env.FRONTEND_URL !== undefined ? String(env.FRONTEND_URL).trim() : '';
  if (rawFrontendUrl !== '') {
    try {
      const parsed = new URL(rawFrontendUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        issues.push('FRONTEND_URL must use http:// or https://.');
      }
    } catch {
      issues.push('FRONTEND_URL must be a valid URL.');
    }
  }

  let trustProxy: TrustProxySetting = false;
  try {
    trustProxy = parseTrustProxy(env.TRUST_PROXY);
  } catch (error: unknown) {
    const err = error as { message?: string };
    issues.push(err?.message || 'TRUST_PROXY is invalid.');
  }

  if (nodeEnv === 'production') {
    if (String(env.DEMO || '').trim().toLowerCase() === 'true') {
      issues.push('DEMO=true is unsafe and forbidden when NODE_ENV=production.');
    }
    const corsOrigins = String(env.CORS_ORIGINS || '').trim();
    if (corsOrigins === '*') {
      issues.push('CORS_ORIGINS="*" is unsafe when NODE_ENV=production.');
    }
  }

  if (issues.length > 0) {
    throw new EnvValidationError(issues);
  }

  return {
    databaseUrl,
    jwtSecret,
    port,
    nodeEnv,
    trustProxy,
    ...(rawPublicUrl ? { publicServerFile: rawPublicUrl } : {}),
    ...(rawFrontendUrl ? { frontendUrl: rawFrontendUrl } : {}),
  };
}

module.exports = {
  EnvValidationError,
  loadBackendEnv,
  parseTrustProxy,
  validateEnv,
};
