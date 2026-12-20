import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { AuthSessionRecord } from '@/models/coreModels/AdminPassword';

const { withTransaction } = require('@/config/database');
const mongoose = require('@/db/pgOrm');
const {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_COOKIE_NAME,
  REMEMBER_SESSION_MS,
  SESSION_IDLE_MS,
  assertSameOriginCsrf,
  buildRefreshCookieOptions,
  constantTimeEqualHex,
  parseRefreshCookie,
  pruneAndCapSessions,
  sha256Hex,
  signAccessToken,
} = require('./sessionHelpers');

const unauthorizedRefresh = (req: Request, res: Response, message = 'Refresh session expired or invalid.') => {
  res.clearCookie(REFRESH_COOKIE_NAME, buildRefreshCookieOptions(req, { clear: true }));
  return res.status(401).json({
    success: false,
    result: null,
    message,
    errorCode: 'UNAUTHORIZED',
    jwtExpired: true,
  });
};

const refreshToken = async (req: Request, res: Response, { userModel }: { userModel: string }) => {
  assertSameOriginCsrf(req);

  const parsed = parseRefreshCookie(req);
  if (!parsed) {
    return unauthorizedRefresh(req, res, 'Missing or invalid refresh session.');
  }

  const UserModel = mongoose.model(userModel);
  const UserPasswordModel = mongoose.model(userModel + 'Password');
  const tableName = UserPasswordModel.tableName || 'admin_passwords';

  const txOutcome = await withTransaction(async (client: any) => {
    const locked = await client.query(
      `SELECT _id, data FROM "${tableName}"
       WHERE removed = FALSE
         AND EXISTS (
           SELECT 1
           FROM jsonb_array_elements(COALESCE(data->'sessions', '[]'::jsonb)) elem
           WHERE elem->>'sid' = $1
         )
       FOR UPDATE`,
      [parsed.sid]
    );

    if (locked.rows.length === 0) {
      return { ok: false as const, reason: 'missing' };
    }

    const row = locked.rows[0];
    const data = { ...(row.data || {}) };
    const nowMs = Date.now();
    const rawSessions = Array.isArray(data.sessions) ? (data.sessions as AuthSessionRecord[]) : [];
    const targetSession = rawSessions.find((s) => s?.sid === parsed.sid);

    if (!targetSession) {
      return { ok: false as const, reason: 'missing' };
    }

    const activeSessions: AuthSessionRecord[] = pruneAndCapSessions(rawSessions, nowMs);
    const activeTarget = activeSessions.find((s: AuthSessionRecord) => s.sid === parsed.sid);
    if (!activeTarget) {
      data.sessions = activeSessions;
      await client.query(`UPDATE "${tableName}" SET data = $1::jsonb, updated = NOW() WHERE _id = $2`, [
        JSON.stringify(data),
        row._id,
      ]);
      return { ok: false as const, reason: 'expired' };
    }

    const presentedHash = sha256Hex(parsed.secret);
    if (!constantTimeEqualHex(presentedHash, activeTarget.tokenHash)) {
      // Refresh token reuse detected: revoke every active session for this user.
      data.sessions = [];
      data.loggedSessions = [];
      await client.query(`UPDATE "${tableName}" SET data = $1::jsonb, updated = NOW() WHERE _id = $2`, [
        JSON.stringify(data),
        row._id,
      ]);
      return { ok: false as const, reason: 'reuse_detected' };
    }

    const newSecret = crypto.randomBytes(32).toString('hex');
    const remember = Boolean(activeTarget.remember);
    const ttlMs = remember ? REMEMBER_SESSION_MS : SESSION_IDLE_MS;
    const nowIso = new Date(nowMs).toISOString();

    data.sessions = activeSessions.map((session: AuthSessionRecord) =>
      session.sid === parsed.sid
        ? {
            ...session,
            tokenHash: sha256Hex(newSecret),
            lastUsedAt: nowIso,
            expiresAt: new Date(nowMs + ttlMs).toISOString(),
          }
        : session
    );

    await client.query(`UPDATE "${tableName}" SET data = $1::jsonb, updated = NOW() WHERE _id = $2`, [
      JSON.stringify(data),
      row._id,
    ]);

    return {
      ok: true as const,
      userId: String(data.user),
      sid: parsed.sid,
      remember,
      cookieValue: `${parsed.sid}.${newSecret}`,
    };
  });

  if (!txOutcome.ok) {
    return unauthorizedRefresh(
      req,
      res,
      txOutcome.reason === 'reuse_detected'
        ? 'Session invalidated due to token reuse.'
        : 'Refresh session expired or invalid.'
    );
  }

  const user = await UserModel.findOne({ _id: txOutcome.userId, removed: false });
  if (!user || !user.enabled) {
    return unauthorizedRefresh(req, res, 'Account unavailable or disabled.');
  }

  const accessToken = signAccessToken(user, txOutcome.sid);
  res.cookie(
    REFRESH_COOKIE_NAME,
    txOutcome.cookieValue,
    buildRefreshCookieOptions(req, { remember: txOutcome.remember })
  );

  return res.status(200).json({
    success: true,
    result: {
      _id: user._id,
      name: user.name,
      surname: user.surname,
      role: user.role,
      email: user.email,
      photo: user.photo,
      token: accessToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      maxAge: txOutcome.remember ? 30 : null,
    },
    message: 'Session refreshed.',
  });
};

module.exports = refreshToken;

export {};
