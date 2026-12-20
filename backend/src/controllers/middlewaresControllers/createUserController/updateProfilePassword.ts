const mongoose = require('@/db/pgOrm');
const { validatePasswordStrength } = require('@/utils/passwordPolicy');
const { pruneAndCapSessions } = require('@/controllers/middlewaresControllers/createAuthMiddleware/sessionHelpers');

import type { Request, Response } from 'express';
import type { AuthSessionRecord } from '@/models/coreModels/AdminPassword';

const updateProfilePassword = async (userModel: string, req: Request, res: Response) => {
  const UserPassword = mongoose.model(userModel + 'Password');

  const reqUserName = userModel.toLowerCase();
  const userProfile = (req as unknown as Record<string, unknown>)[reqUserName] as {
    _id: string;
    email: string;
  };
  const currentSid = (req as unknown as { authSessionId?: string }).authSessionId;

  const { currentPassword, password, passwordCheck } = (req.body || {}) as {
    currentPassword?: string;
    password?: string;
    passwordCheck?: string;
  };

  if (!currentPassword || !password || !passwordCheck) {
    return res.status(400).json({
      success: false,
      result: null,
      message: 'Current password, new password, and confirmation are required.',
      errorCode: 'VALIDATION_ERROR',
    });
  }

  if (password !== passwordCheck) {
    return res.status(400).json({
      success: false,
      result: null,
      message: 'Password confirmation does not match.',
      errorCode: 'VALIDATION_ERROR',
    });
  }

  const policyError = validatePasswordStrength(password);
  if (policyError) {
    return res.status(400).json({
      success: false,
      result: null,
      message: policyError,
      errorCode: 'VALIDATION_ERROR',
    });
  }

  const existing = await UserPassword.findOne({ user: userProfile._id, removed: false });
  if (!existing) {
    return res.status(404).json({
      success: false,
      result: null,
      message: 'Credentials record not found.',
      errorCode: 'NOT_FOUND',
    });
  }

  const currentValid = await existing.validPassword(currentPassword);
  if (!currentValid) {
    return res.status(403).json({
      success: false,
      result: null,
      message: 'Current password is incorrect.',
      errorCode: 'INVALID_CURRENT_PASSWORD',
    });
  }

  const passwordHash = await existing.generateHash(password);

  // Revoke all other sessions on password change while keeping the caller's current session active.
  const preservedSessions = currentSid
    ? pruneAndCapSessions(existing.sessions).filter((s: AuthSessionRecord) => s.sid === currentSid)
    : [];

  const resultPassword = await UserPassword.findOneAndUpdate(
    { user: userProfile._id, removed: false },
    {
      $set: {
        password: passwordHash,
        passwordAlgo: 'argon2id',
        salt: '',
        failedLoginAttempts: 0,
        lockedUntil: null,
        sessions: preservedSessions,
        loggedSessions: [],
      },
    },
    { new: true }
  ).exec();

  if (!resultPassword) {
    return res.status(500).json({
      success: false,
      result: null,
      message: 'User password could not be saved.',
      errorCode: 'INTERNAL_ERROR',
    });
  }

  return res.status(200).json({
    success: true,
    result: {},
    message: 'Password updated successfully.',
  });
};

module.exports = updateProfilePassword;

export {};
