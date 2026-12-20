const express = require('express');
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = rateLimit;

const router = express.Router();

const { catchErrors, getRequestId } = require('@/handlers/errorHandlers');
const adminAuth = require('@/controllers/coreControllers/adminAuth');
const setup = require('@/controllers/coreControllers/setup');
const { requireDatabase } = require('@/config/database');

import type { Request, Response } from 'express';

const rateLimitHandler = (message: string) => (req: Request, res: Response) => {
  return res.status(429).json({
    success: false,
    result: null,
    message,
    errorCode: 'RATE_LIMITED',
    requestId: getRequestId(req),
  });
};

const setupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: rateLimitHandler('Too many setup attempts. Please try again later.'),
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `${ipKeyGenerator(req.ip || '127.0.0.1')}:${email}`;
  },
  handler: rateLimitHandler('Too many login attempts. Please try again later.'),
});

const forgetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: rateLimitHandler('Too many password reset requests. Please try again later.'),
});

const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: rateLimitHandler('Too many password reset submissions. Please try again later.'),
});

const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: rateLimitHandler('Too many token refresh attempts. Please try again later.'),
});

router.route('/setup/status').get(catchErrors(setup.setupStatus));
router.route('/setup').post(setupLimiter, catchErrors(setup.runSetup));

router.route('/login').post(loginLimiter, requireDatabase, catchErrors(adminAuth.login));
router.route('/auth/refresh').post(refreshLimiter, requireDatabase, catchErrors(adminAuth.refreshToken));
router
  .route('/forgetpassword')
  .post(forgetPasswordLimiter, requireDatabase, catchErrors(adminAuth.forgetPassword));
router
  .route('/resetpassword')
  .post(resetPasswordLimiter, requireDatabase, catchErrors(adminAuth.resetPassword));

router.route('/logout').post(requireDatabase, catchErrors(adminAuth.logout));

module.exports = router;

export {};
