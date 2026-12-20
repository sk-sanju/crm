const Joi = require('joi');
const mongoose = require('@/db/pgOrm');
const { passwordJoiSchema } = require('@/utils/passwordPolicy');
const {
  REFRESH_COOKIE_NAME,
  buildRefreshCookieOptions,
  constantTimeEqualHex,
  sha256Hex,
} = require('./sessionHelpers');

import type { Request, Response } from 'express';

const resetPasswordSchema = Joi.object({
  password: passwordJoiSchema,
  userId: Joi.string().trim().min(8).max(64).required(),
  resetToken: Joi.string().trim().min(16).max(256).required(),
});

const resetPassword = async (req: Request, res: Response, { userModel }: { userModel: string }) => {
  const { error, value } = resetPasswordSchema.validate(req.body || {}, { stripUnknown: true });
  if (error) {
    return res.status(400).json({
      success: false,
      result: null,
      message: error.message || 'Invalid password reset request.',
      errorCode: 'VALIDATION_ERROR',
    });
  }

  const UserPassword = mongoose.model(userModel + 'Password');
  const User = mongoose.model(userModel);

  const [databasePassword, user] = await Promise.all([
    UserPassword.findOne({ user: value.userId, removed: false }),
    User.findOne({ _id: value.userId, removed: false }).exec(),
  ]);

  if (!user || !user.enabled || !databasePassword) {
    return res.status(403).json({
      success: false,
      result: null,
      message: 'Invalid or expired reset token.',
      errorCode: 'INVALID_RESET_TOKEN',
    });
  }

  const storedHash = databasePassword.resetTokenHash;
  const expiresAtMs = databasePassword.resetTokenExpiresAt
    ? Date.parse(databasePassword.resetTokenExpiresAt)
    : 0;

  const isExpired = !Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now();
  const isValidHash = Boolean(storedHash) && constantTimeEqualHex(sha256Hex(value.resetToken), storedHash);

  if (isExpired || !isValidHash) {
    return res.status(403).json({
      success: false,
      result: null,
      message: 'Invalid or expired reset token.',
      errorCode: 'INVALID_RESET_TOKEN',
    });
  }

  const hashedPassword = await databasePassword.generateHash(value.password);

  await UserPassword.findOneAndUpdate(
    { user: user._id, removed: false },
    {
      $set: {
        password: hashedPassword,
        passwordAlgo: 'argon2id',
        salt: '',
        resetToken: null,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
        emailVerified: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        sessions: [],
        loggedSessions: [],
      },
    },
    { new: true }
  ).exec();

  res.clearCookie(REFRESH_COOKIE_NAME, buildRefreshCookieOptions(req, { clear: true }));

  return res.status(200).json({
    success: true,
    result: { reset: true },
    message: 'Password reset successful. Please sign in with your new password.',
  });
};

module.exports = resetPassword;

export {};
