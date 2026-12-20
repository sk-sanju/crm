const mongoose = require('@/db/pgOrm');
const {
  extractBearerToken,
  verifyAccessToken,
  pruneAndCapSessions,
} = require('./sessionHelpers');

import type { Request, Response, NextFunction } from 'express';
import type { AuthSessionRecord } from '@/models/coreModels/AdminPassword';

const unauthorized = (res: Response, message: string) =>
  res.status(401).json({
    success: false,
    result: null,
    message,
    errorCode: 'UNAUTHORIZED',
    jwtExpired: true,
  });

const isValidAuthToken = async (
  req: Request,
  res: Response,
  next: NextFunction,
  { userModel, jwtSecret = 'JWT_SECRET' }: { userModel: string; jwtSecret?: string }
) => {
  const UserPassword = mongoose.model(userModel + 'Password');
  const User = mongoose.model(userModel);

  const token = extractBearerToken(req);
  if (!token) {
    return unauthorized(res, 'No authentication token, authorisation denied.');
  }

  let verified: { id?: string; sid?: string };
  try {
    verified = verifyAccessToken(token, jwtSecret);
  } catch {
    return unauthorized(res, 'Token verification failed, authorisation denied.');
  }

  if (!verified?.id || !verified?.sid) {
    return unauthorized(res, 'Invalid authentication token, authorisation denied.');
  }

  const [user, userPassword] = await Promise.all([
    User.findOne({ _id: verified.id, removed: false }),
    UserPassword.findOne({ user: verified.id, removed: false }),
  ]);

  if (!user || !user.enabled || !userPassword) {
    return unauthorized(res, 'Account unavailable or disabled, authorisation denied.');
  }

  const activeSessions: AuthSessionRecord[] = pruneAndCapSessions(userPassword.sessions);
  const matchingSession = activeSessions.find((s) => s.sid === verified.sid);
  if (!matchingSession) {
    return unauthorized(res, 'Session expired or logged out, please log in again.');
  }

  const reqUserName = userModel.toLowerCase();
  (req as unknown as Record<string, unknown>)[reqUserName] = user;
  (req as unknown as Record<string, unknown>).authSessionId = verified.sid;
  return next();
};

module.exports = isValidAuthToken;

export {};
