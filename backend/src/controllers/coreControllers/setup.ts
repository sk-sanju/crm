const Joi = require('joi');
const { install, isInstalled, SetupError } = require('@/setup/installer');
const Setting = require('@/models/coreModels/Setting');
const {
  isConnected,
  isConfigured,
  isValidDatabaseUrl,
  maskDatabaseUrl,
  getDatabaseUrl,
  connectDatabase,
} = require('@/config/database');

import type { Request, Response } from 'express';

const { getRequestId } = require('@/handlers/errorHandlers');

const appInfo = { name: 'Xenotrix Technologies', version: '4.1.0' };

const errorFor = (error: unknown) => {
  const err = error as { code?: string; message?: string };
  if (!error) return 'Unknown error.';
  if (err.message && err.message.includes('ECONNREFUSED')) {
    return 'Connection refused. Make sure PostgreSQL is running and reachable at the configured DATABASE_URL.';
  }
  if (err.code === '28P01') {
    return 'PostgreSQL authentication failed. Check the username and password in DATABASE_URL.';
  }
  if (err.code === '3D000') {
    return 'PostgreSQL database does not exist. Create the database and retry.';
  }
  if (err.message && err.message.includes('Invalid DATABASE_URL')) {
    return 'Invalid DATABASE_URL url. Use postgresql:// or postgres://.';
  }
  return 'Unexpected database connection error.';
};

const getDatabaseUrlSafe = () => maskDatabaseUrl(getDatabaseUrl());

const setupStatus = async (req: Request, res: Response) => {
  const configured = isConfigured();

  if (!configured) {
    return res.status(200).json({
      success: true,
      result: {
        installed: false,
        configured: false,
        connected: false,
        needsDatabaseUrl: true,
        connectionError: 'DATABASE_URL environment variable is not set.',
        app: appInfo,
      },
      message: 'PostgreSQL URL required',
    });
  }

  try {
    await connectDatabase();
  } catch (error: unknown) {
    return res.status(503).json({
      success: false,
      result: {
        installed: false,
        configured: true,
        connected: false,
        needsDatabaseUrl: false,
        connectionError: errorFor(error),
        databaseUrl: getDatabaseUrlSafe(),
        app: appInfo,
      },
      message: 'Cannot connect to PostgreSQL',
    });
  }

  const installed = await isInstalled();
  let companyLogo: string | null = null;
  let companyName: string | null = null;
  if (installed) {
    try {
      const [logoSetting, nameSetting] = await Promise.all([
        Setting.findOne({ settingKey: 'company_logo', removed: false }).exec(),
        Setting.findOne({ settingKey: 'company_name', removed: false }).exec(),
      ]);
      companyLogo =
        typeof logoSetting?.settingValue === 'string' ? logoSetting.settingValue : null;
      companyName =
        typeof nameSetting?.settingValue === 'string' ? nameSetting.settingValue : null;
    } catch {
      companyLogo = null;
      companyName = null;
    }
  }

  return res.status(200).json({
    success: true,
    result: {
      installed,
      configured: true,
      connected: isConnected(),
      needsDatabaseUrl: false,
      connectionError: null,
      companyLogo,
      companyName,
      app: appInfo,
    },
    message: 'Setup status',
  });
};

const schema = Joi.object({
  name: Joi.string().trim().min(1).max(120).required().messages({
    'string.empty': 'Full name is required.',
    'any.required': 'Full name is required.',
  }),
  email: Joi.string().email({ tlds: { allow: true } }).lowercase().trim().required().messages({
    'string.email': 'Please enter a valid email address.',
    'any.required': 'Email is required.',
  }),
  password: Joi.string()
    .min(8)
    .max(128)
    .pattern(/[a-z]/, 'lowercase')
    .pattern(/[0-9]/, 'number')
    .required()
    .messages({
      'string.pattern.name': 'Password must contain at least one {#name} character.',
      'string.min': 'Password must be at least 8 characters.',
      'any.required': 'Password is required.',
    }),
  confirmPassword: Joi.string().valid(Joi.ref('password')).required().messages({
    'any.only': 'Passwords do not match.',
    'any.required': 'Please confirm your password.',
  }),
  companyName: Joi.string().trim().max(160).allow(''),
  country: Joi.string().trim().max(80).allow(''),
  timezone: Joi.string().trim().max(80).allow(''),
  language: Joi.string().trim().max(20).allow(''),
  currency: Joi.string().trim().max(10).allow(''),
});

const statusByCode: Record<string, number> = {
  ALREADY_INSTALLED: 409,
  IN_PROGRESS: 409,
  INVALID_PASSWORD: 400,
};

const runSetup = async (req: Request, res: Response) => {
  const { error, value } = schema.validate(req.body, { abortEarly: false, stripUnknown: true });
  if (error) {
    return res.status(400).json({
      success: false,
      result: null,
      message: 'Invalid setup data.',
      errorMessage: error.details.map((d: { message: string }) => d.message).join('; '),
    });
  }

  const installData = value;

  if (!isConfigured()) {
    return res.status(503).json({
      success: false,
      result: null,
      configured: false,
      message:
        'DATABASE_URL environment variable is not set. Add it to backend/.env or the server environment, then restart the server.',
    });
  }

  const databaseUrl = getDatabaseUrl();
  if (!isValidDatabaseUrl(databaseUrl)) {
    return res.status(503).json({
      success: false,
      result: null,
      configured: true,
      message:
        'Invalid DATABASE_URL url. Use postgresql:// or postgres:// (e.g. postgresql://postgres:password@localhost:5432/crm).',
    });
  }

  try {
    await connectDatabase();
  } catch (dbError: unknown) {
    return res.status(503).json({
      success: false,
      result: null,
      configured: true,
      connected: false,
      connectionError: errorFor(dbError),
      message: 'Cannot connect to PostgreSQL. Make sure PostgreSQL is running and your DATABASE_URL is correct.',
    });
  }

  try {
    await install(installData);
    return res.status(200).json({
      success: true,
      result: {
        installed: true,
        configured: true,
        connected: true,
        warnings: [],
      },
      message: 'Successfully Xenotrix Technologies App Setup',
    });
  } catch (err: unknown) {
    const setupErr = err as { code?: string; message?: string };
    if (err instanceof SetupError) {
      return res.status(statusByCode[setupErr.code ?? ''] || 500).json({
        success: false,
        result: null,
        message: setupErr.message,
      });
    }
    const requestId = getRequestId(req);
    console.error('[setup]', { requestId, code: setupErr.code, message: setupErr.message });
    return res.status(500).json({
      success: false,
      result: null,
      message: 'Unexpected setup error.',
      errorCode: 'SETUP_ERROR',
      requestId,
    });
  }
};

module.exports = { setupStatus, runSetup };

export {};
