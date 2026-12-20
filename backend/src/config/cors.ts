import type { CorsOptions } from 'cors';

const DEFAULT_DEV_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === '*') {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getAllowedCorsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = String(env.CORS_ORIGINS ?? '').trim();
  const isProduction = String(env.NODE_ENV || '').trim() === 'production';

  if (raw === '*') {
    // Wildcards with credentials=true are forbidden by CORS and security baseline.
    return [];
  }

  if (raw !== '') {
    const allowed = new Set<string>();
    for (const part of raw.split(',')) {
      const normalized = normalizeOrigin(part);
      if (normalized) {
        allowed.add(normalized);
      }
    }
    return [...allowed];
  }

  return isProduction ? [] : [...DEFAULT_DEV_ORIGINS];
}

export function createCorsOptions(env: NodeJS.ProcessEnv = process.env): CorsOptions {
  const allowedOrigins = new Set(getAllowedCorsOrigins(env));

  return {
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Request-Id'],
    exposedHeaders: ['Content-Disposition', 'X-Request-Id'],
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      // Allow same-origin/non-browser calls without an Origin header (curl, server-to-server, Supertest).
      if (!origin) {
        return callback(null, true);
      }
      const normalized = normalizeOrigin(origin);
      return callback(null, Boolean(normalized && allowedOrigins.has(normalized)));
    },
  };
}
