const mongoose = require('@/db/pgOrm');
const {
  REFRESH_COOKIE_NAME,
  assertSameOriginCsrf,
  buildRefreshCookieOptions,
  extractBearerToken,
  parseRefreshCookie,
  pruneAndCapSessions,
  verifyAccessToken,
} = require('./sessionHelpers');

import type { Request, Response } from 'express';
import type { AuthSessionRecord } from '@/models/coreModels/AdminPassword';

const logout = async (req: Request, res: Response, { userModel }: { userModel: string }) => {
  assertSameOriginCsrf(req);

  const UserPassword = mongoose.model(userModel + 'Password');
  const bearerToken = extractBearerToken(req);
  const refreshCookie = parseRefreshCookie(req);

  let targetUserId: string | null = null;
  let targetSid: string | null = refreshCookie?.sid ?? null;

  if (bearerToken) {
    try {
      const claims = verifyAccessToken(bearerToken, 'JWT_SECRET', { ignoreExpiration: true });
      if (claims?.id) targetUserId = String(claims.id);
      if (claims?.sid && !targetSid) targetSid = String(claims.sid);
    } catch {
      // Malformed bearer still allows cookie revocation and logout cleanup.
    }
  }

  let passwordDoc = null;
  if (targetUserId) {
    passwordDoc = await UserPassword.findOne({ user: targetUserId, removed: false });
  } else if (targetSid) {
    const allDocs = await UserPassword.find({ removed: false });
    passwordDoc =
      allDocs.find((doc: { sessions?: AuthSessionRecord[] }) =>
        Array.isArray(doc.sessions) && doc.sessions.some((s) => s?.sid === targetSid)
      ) || null;
  }

  if (passwordDoc) {
    const remainingSessions = targetSid
      ? pruneAndCapSessions(passwordDoc.sessions).filter((s: AuthSessionRecord) => s.sid !== targetSid)
      : [];
    const remainingLegacy = bearerToken
      ? (Array.isArray(passwordDoc.loggedSessions) ? passwordDoc.loggedSessions : []).filter(
          (t: string) => t !== bearerToken
        )
      : [];

    await UserPassword.findOneAndUpdate(
      { _id: passwordDoc._id },
      { $set: { sessions: remainingSessions, loggedSessions: remainingLegacy } },
      { new: true }
    ).exec();
  }

  res.clearCookie(REFRESH_COOKIE_NAME, buildRefreshCookieOptions(req, { clear: true }));

  return res.status(200).json({
    success: true,
    result: {},
    message: 'Successfully logout',
  });
};

module.exports = logout;

export {};
