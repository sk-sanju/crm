import crypto from 'node:crypto';
import type { Request, Response } from 'express';

const Joi = require('joi');
const mongoose = require('@/db/pgOrm');
const checkAndCorrectURL = require('./checkAndCorrectURL');
const sendMail = require('./sendMail');
const { useAppSettings } = require('@/settings');
const { RESET_TOKEN_TTL_MS, sha256Hex } = require('./sessionHelpers');

const forgetPasswordSchema = Joi.object({
  email: Joi.string()
    .trim()
    .lowercase()
    .email({ tlds: { allow: false } })
    .max(254)
    .required(),
});

const UNIFORM_FORGET_RESPONSE = {
  success: true,
  result: null,
  message: 'If an account matches that email, a password reset link has been sent.',
};

const forgetPassword = async (req: Request, res: Response, { userModel }: { userModel: string }) => {
  if (!String(process.env.RESEND_API || '').trim()) {
    return res.status(503).json({
      success: false,
      result: null,
      message: 'Password reset email is not configured on this server.',
      errorCode: 'EMAIL_NOT_CONFIGURED',
    });
  }

  const { error, value } = forgetPasswordSchema.validate(req.body || {}, { stripUnknown: true });
  if (error) {
    return res.status(400).json({
      success: false,
      result: null,
      message: 'A valid email address is required.',
      errorCode: 'VALIDATION_ERROR',
    });
  }

  const UserPassword = mongoose.model(userModel + 'Password');
  const User = mongoose.model(userModel);

  const user = await User.findOne({ email: value.email, removed: false });
  if (!user || !user.enabled) {
    return res.status(200).json(UNIFORM_FORGET_RESPONSE);
  }

  const databasePassword = await UserPassword.findOne({ user: user._id, removed: false });
  if (!databasePassword) {
    return res.status(200).json(UNIFORM_FORGET_RESPONSE);
  }

  const rawResetToken = crypto.randomBytes(32).toString('hex');
  const resetTokenHash = sha256Hex(rawResetToken);
  const resetTokenExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS).toISOString();

  await UserPassword.findOneAndUpdate(
    { user: user._id, removed: false },
    {
      $set: {
        resetToken: null,
        resetTokenHash,
        resetTokenExpiresAt,
      },
    },
    { new: true }
  ).exec();

  const settings = useAppSettings();
  const baseUrl = checkAndCorrectURL(settings['idurar_base_url']);
  const link = `${baseUrl}/resetpassword/${user._id}/${rawResetToken}`;

  await sendMail({
    email: user.email,
    name: user.name,
    link,
    subject: 'Reset your password | Xenotrix Technologies',
    idurar_app_email: settings['idurar_app_email'],
    type: 'passwordVerfication',
  });

  return res.status(200).json(UNIFORM_FORGET_RESPONSE);
};

module.exports = forgetPassword;

export {};
