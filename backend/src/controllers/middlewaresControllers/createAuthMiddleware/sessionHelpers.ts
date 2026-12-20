import crypto from 'node:crypto';
import type { CookieOptions, Request } from 'express';
import type { AuthSessionRecord } from '@/models/coreModels/AdminPassword';

const argon2 = require('argon2');
const jwt = require('jsonwebtoken');
const { getAllowedCorsOrigins } = require('@/config/cors');
const { ForbiddenError } = require('@/handlers/errorHandlers');

export const ACCESS_TOKEN_TTL = '15m';
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const SESSION_IDLE_MS = 24 * 60 * 60 * 1000;
export const REMEMBER_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
export const MAX_SESSIONS_PER_USER = 10;
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
export const REFRESH_COOKIE_NAME = 'crm_refresh';
export const JWT_ISSUER = 'crm-api';
export const JWT_AUDIENCE = 'crm-app';

let dummyHashPromise: Promise<string> | null = null;

function getDummyArgon2Hash(): Promise<string> {
  if (!dummyHashPromise) {
    const created: Promise<string> = argon2.hash(crypto.randomBytes(24).toString('hex'), {
      type: argon2.argon2id,
    });
    dummyHashPromise = created;
    return created;
  }
  return dummyHashPromise;
}

export async function verifyDummyPassword(candidate: string): Promise<void> {
  try {
    const dummyHash = await getDummyArgon2Hash();
    await argon2.verify(dummyHash, candidate || 'dummy-password');
  } catch {
    // Timing mitigation only.
  }
}

export function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function constantTimeEqualHex(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

export interface AccessTokenClaims {
  id: string;
  sid: string;
  role?: string;
}

export function signAccessToken(user: { _id: string; role?: string }, sid: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured.');
  }
  return jwt.sign(
    {
      id: String(user._id),
      sid,
      role: user.role || 'owner',
    },
    secret,
    {
      algorithm: 'HS256',
      expiresIn: ACCESS_TOKEN_TTL,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      jwtid: crypto.randomUUID(),
    }
  );
}

export function verifyAccessToken(
  token: string,
  secretEnvKey = 'JWT_SECRET',
  options: { ignoreExpiration?: boolean } = {}
): AccessTokenClaims {
  const secret = process.env[secretEnvKey];
  if (!secret) {
    throw new Error(`${secretEnvKey} is not configured.`);
  }
  return jwt.verify(token, secret, {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    ignoreExpiration: Boolean(options.ignoreExpiration),
  }) as AccessTokenClaims;
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers['authorization'];
  if (typeof authHeader !== 'string') return null;
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    return null;
  }
  return parts[1];
}

export function parseRefreshCookie(req: Request): { sid: string; secret: string } | null {
  const raw = req.cookies?.[REFRESH_COOKIE_NAME];
  if (typeof raw !== 'string') return null;
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0 || dotIdx === raw.length - 1) return null;
  const sid = raw.slice(0, dotIdx);
  const secret = raw.slice(dotIdx + 1);
  if (!/^[a-f0-9]{16,64}$/i.test(sid) || !/^[a-f0-9]{32,128}$/i.test(secret)) {
    return null;
  }
  return { sid, secret };
}

function isSecureRequest(req: Request): boolean {
  if (String(process.env.COOKIE_SECURE || '').toLowerCase() === 'true') {
    return true;
  }
  if (req.secure) return true;
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return forwardedProto === 'https';
}

export function buildRefreshCookieOptions(
  req: Request,
  options: { remember?: boolean; clear?: boolean } = {}
): CookieOptions {
  const rawSameSite = String(process.env.COOKIE_SAMESITE || 'lax').trim().toLowerCase();
  const sameSite: 'lax' | 'strict' | 'none' =
    rawSameSite === 'strict' || rawSameSite === 'none' ? rawSameSite : 'lax';
  const secure = sameSite === 'none' ? true : isSecureRequest(req);

  const base: CookieOptions = {
    httpOnly: true,
    sameSite,
    secure,
    path: '/api',
  };

  if (!options.clear && options.remember) {
    base.maxAge = REMEMBER_SESSION_MS;
  }

  return base;
}

export function pruneAndCapSessions(
  rawSessions: unknown,
  nowMs = Date.now(),
  maxSessions = MAX_SESSIONS_PER_USER
): AuthSessionRecord[] {
  const list = Array.isArray(rawSessions) ? (rawSessions as AuthSessionRecord[]) : [];
  const valid = list.filter((item) => {
    if (!item || typeof item.sid !== 'string' || typeof item.tokenHash !== 'string') return false;
    const exp = Date.parse(item.expiresAt);
    return Number.isFinite(exp) && exp > nowMs;
  });

  if (valid.length <= maxSessions) {
    return valid;
  }

  return valid.slice(valid.length - maxSessions);
}

export function createSessionEntry(remember: boolean, nowMs = Date.now()): {
  session: AuthSessionRecord;
  cookieValue: string;
} {
  const sid = crypto.randomBytes(16).toString('hex');
  const secret = crypto.randomBytes(32).toString('hex');
  const ttlMs = remember ? REMEMBER_SESSION_MS : SESSION_IDLE_MS;
  const nowIso = new Date(nowMs).toISOString();

  return {
    session: {
      sid,
      tokenHash: sha256Hex(secret),
      remember: Boolean(remember),
      createdAt: nowIso,
      lastUsedAt: nowIso,
      expiresAt: new Date(nowMs + ttlMs).toISOString(),
    },
    cookieValue: `${sid}.${secret}`,
  };
}

export function assertSameOriginCsrf(req: Request): void {
  const allowed = new Set<string>(getAllowedCorsOrigins(process.env));
  const originHeader = typeof req.headers['origin'] === 'string' ? req.headers['origin'].trim() : '';
  const refererHeader = typeof req.headers['referer'] === 'string' ? req.headers['referer'].trim() : '';

  const checkOriginUrl = (rawUrl: string) => {
    try {
      const origin = new URL(rawUrl).origin;
      return allowed.has(origin);
    } catch {
      return false;
    }
  };

  if (originHeader) {
    if (!checkOriginUrl(originHeader) || req.headers['x-requested-with'] !== 'XMLHttpRequest') {
      throw new ForbiddenError('Origin verification failed.', 'CSRF_FORBIDDEN');
    }
    return;
  }

  if (refererHeader && !checkOriginUrl(refererHeader)) {
    throw new ForbiddenError('Referer verification failed.', 'CSRF_FORBIDDEN');
  }
}
