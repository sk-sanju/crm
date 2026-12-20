const Joi = require('joi');
const mongoose = require('@/db/pgOrm');

import type { Request, Response } from 'express';

const updateProfileSchema = Joi.object({
  email: Joi.string()
    .trim()
    .lowercase()
    .email({ tlds: { allow: false } })
    .max(254)
    .required(),
  name: Joi.string().trim().min(1).max(100).required(),
  surname: Joi.string().trim().allow('').max(100).optional(),
});

const updateProfile = async (userModel: string, req: Request, res: Response) => {
  const User = mongoose.model(userModel);

  const reqUserName = userModel.toLowerCase();
  const userProfile = (req as unknown as Record<string, unknown>)[reqUserName] as {
    _id: string;
    email: string;
    name: string;
    surname: string;
    photo?: string;
    role?: string;
    enabled?: boolean;
  };

  if (process.env.DEMO === 'true') {
    return res.status(403).json({
      success: false,
      result: null,
      message: 'Profile updates are disabled in demo mode.',
      errorCode: 'DEMO_MODE',
    });
  }

  const rawBody = req.body || {};
  const { error, value } = updateProfileSchema.validate(
    {
      email: rawBody.email ?? userProfile.email,
      name: rawBody.name ?? userProfile.name,
      surname: rawBody.surname ?? userProfile.surname ?? '',
    },
    { stripUnknown: true }
  );

  if (error) {
    return res.status(400).json({
      success: false,
      result: null,
      message: error.message || 'Invalid profile data.',
      errorCode: 'VALIDATION_ERROR',
    });
  }

  if (value.email !== String(userProfile.email).toLowerCase()) {
    const duplicate = await User.findOne({
      email: value.email,
      removed: false,
      _id: { $ne: userProfile._id },
    });
    if (duplicate) {
      return res.status(409).json({
        success: false,
        result: null,
        message: 'Email is already in use.',
        errorCode: 'EMAIL_CONFLICT',
      });
    }
  }

  const uploadedPhotoPath = (req as unknown as { uploadedFileUrl?: string }).uploadedFileUrl;
  const updates: Record<string, unknown> = {
    email: value.email,
    name: value.name,
    surname: value.surname,
  };
  if (uploadedPhotoPath) {
    updates.photo = uploadedPhotoPath;
  } else if (typeof rawBody.photo === 'string' && rawBody.photo.startsWith('https://img402.dev/')) {
    updates.photo = rawBody.photo;
  }

  const result = await User.findOneAndUpdate(
    { _id: userProfile._id, removed: false },
    { $set: updates },
    { new: true }
  ).exec();

  if (!result) {
    return res.status(404).json({
      success: false,
      result: null,
      message: 'Profile not found.',
      errorCode: 'NOT_FOUND',
    });
  }

  return res.status(200).json({
    success: true,
    result: {
      _id: result._id,
      enabled: result.enabled,
      email: result.email,
      name: result.name,
      surname: result.surname,
      photo: result.photo,
      role: result.role,
    },
    message: 'Profile updated successfully.',
  });
};

module.exports = updateProfile;

export {};
