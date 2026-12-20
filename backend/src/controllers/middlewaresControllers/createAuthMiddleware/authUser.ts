const {
  ACCESS_TOKEN_TTL_SECONDS,
  LOCKOUT_DURATION_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
  MAX_SESSIONS_PER_USER,
  REFRESH_COOKIE_NAME,
  buildRefreshCookieOptions,
  createSessionEntry,
  pruneAndCapSessions,
  signAccessToken,
  verifyDummyPassword,
} = require('./sessionHelpers');

import type { Request, Response } from 'express';

const INVALID_CREDENTIALS_RESPONSE = {
  success: false,
  result: null,
  message: 'Invalid email or password.',
  errorCode: 'INVALID_CREDENTIALS',
};

const authUser = async (
  req: Request,
  res: Response,
  {
    user,
    databasePassword,
    password,
    remember = false,
    UserPasswordModel,
  }: {
    user: any;
    databasePassword: any;
    password: string;
    remember?: boolean;
    UserPasswordModel: any;
  }
) => {
  const lockedUntilMs = databasePassword.lockedUntil ? Date.parse(databasePassword.lockedUntil) : 0;
  if (Number.isFinite(lockedUntilMs) && lockedUntilMs > Date.now()) {
    await verifyDummyPassword(password);
    return res.status(401).json(INVALID_CREDENTIALS_RESPONSE);
  }

  const isMatch = await databasePassword.validPassword(password);
  if (!isMatch) {
    const nextAttempts = Number(databasePassword.failedLoginAttempts || 0) + 1;
    const shouldLock = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;
    await UserPasswordModel.findOneAndUpdate(
      { user: user._id, removed: false },
      {
        $set: {
          failedLoginAttempts: nextAttempts,
          lockedUntil: shouldLock ? new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString() : null,
        },
      }
    ).exec();
    return res.status(401).json(INVALID_CREDENTIALS_RESPONSE);
  }

  const updates: Record<string, unknown> = {
    failedLoginAttempts: 0,
    lockedUntil: null,
  };

  // Transparently rehash legacy bcrypt hashes to argon2id on successful login.
  const needsRehash =
    databasePassword.passwordAlgo !== 'argon2id' ||
    !String(databasePassword.password || '').startsWith('$argon2');
  if (needsRehash) {
    updates.password = await databasePassword.generateHash(password);
    updates.passwordAlgo = 'argon2id';
    updates.salt = '';
  }

  const existingSessions = pruneAndCapSessions(
    databasePassword.sessions,
    Date.now(),
    MAX_SESSIONS_PER_USER - 1
  );
  const { session, cookieValue } = createSessionEntry(remember);
  updates.sessions = [...existingSessions, session];

  await UserPasswordModel.findOneAndUpdate(
    { user: user._id, removed: false },
    { $set: updates },
    { new: true }
  ).exec();

  const token = signAccessToken(user, session.sid);
  res.cookie(REFRESH_COOKIE_NAME, cookieValue, buildRefreshCookieOptions(req, { remember }));

  return res.status(200).json({
    success: true,
    result: {
      _id: user._id,
      name: user.name,
      surname: user.surname,
      role: user.role,
      email: user.email,
      photo: user.photo,
      token,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      maxAge: remember ? 30 : null,
    },
    message: 'Successfully login user',
  });
};

module.exports = authUser;

export {};
