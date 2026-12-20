const Joi = require('joi');
const mongoose = require('@/db/pgOrm');
const authUser = require('./authUser');
const { verifyDummyPassword } = require('./sessionHelpers');

import type { Request, Response } from 'express';

const loginSchema = Joi.object({
  email: Joi.string()
    .trim()
    .lowercase()
    .email({ tlds: { allow: false } })
    .max(254)
    .required(),
  password: Joi.string().min(1).max(256).required(),
  remember: Joi.boolean().optional(),
});

const login = async (req: Request, res: Response, { userModel }: { userModel: string }) => {
  const UserPasswordModel = mongoose.model(userModel + 'Password');
  const UserModel = mongoose.model(userModel);

  const { error, value } = loginSchema.validate(req.body || {}, { stripUnknown: true });
  if (error) {
    return res.status(400).json({
      success: false,
      result: null,
      message: 'Valid email and password are required.',
      errorCode: 'VALIDATION_ERROR',
    });
  }

  const user = await UserModel.findOne({ email: value.email, removed: false });
  const databasePassword = user
    ? await UserPasswordModel.findOne({ user: user._id, removed: false })
    : null;

  if (!user || !databasePassword || !user.enabled) {
    await verifyDummyPassword(value.password);
    return res.status(401).json({
      success: false,
      result: null,
      message: 'Invalid email or password.',
      errorCode: 'INVALID_CREDENTIALS',
    });
  }

  return authUser(req, res, {
    user,
    databasePassword,
    password: value.password,
    remember: Boolean(value.remember),
    UserPasswordModel,
  });
};

module.exports = login;

export {};
