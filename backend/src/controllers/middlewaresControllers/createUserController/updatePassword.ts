const mongoose = require('@/db/pgOrm');
const { validatePasswordStrength } = require('@/utils/passwordPolicy');

import type { Request, Response } from 'express';

const updatePassword = async (userModel: string, req: Request, res: Response) => {
  const UserPassword = mongoose.model(userModel + 'Password');

  const reqUserName = userModel.toLowerCase();
  const userProfile = (req as unknown as Record<string, unknown>)[reqUserName] as {
    _id: string;
    email: string;
    role?: string;
  };

  if (String(req.params.id) !== String(userProfile._id)) {
    return res.status(403).json({
      success: false,
      result: null,
      message: 'You are not authorized to update another user password.',
      errorCode: 'FORBIDDEN',
    });
  }

  const { password } = (req.body || {}) as { password?: string };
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

  const passwordHash = await existing.generateHash(password as string);

  const resultPassword = await UserPassword.findOneAndUpdate(
    { user: userProfile._id, removed: false },
    {
      $set: {
        password: passwordHash,
        passwordAlgo: 'argon2id',
        salt: '',
        failedLoginAttempts: 0,
        lockedUntil: null,
        sessions: [],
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

module.exports = updatePassword;

export {};
