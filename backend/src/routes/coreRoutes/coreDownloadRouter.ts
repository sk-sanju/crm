const express = require('express');
const rateLimit = require('express-rate-limit');
const adminAuth = require('@/controllers/coreControllers/adminAuth');
const downloadPdf = require('@/handlers/downloadHandler/downloadPdf');
const { catchErrors, getRequestId } = require('@/handlers/errorHandlers');
const { verifySignedDownloadParams } = require('@/utils/signedUrl');

import type { Request, Response, NextFunction } from 'express';

const ALLOWED_PDF_MODELS: Record<string, string> = {
  invoice: 'Invoice',
  quote: 'Quote',
  payment: 'Payment',
};

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;

const router = express.Router();

const downloadLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req: Request, res: Response) => {
    return res.status(429).json({
      success: false,
      result: null,
      message: 'Too many PDF download requests. Please try again shortly.',
      errorCode: 'RATE_LIMITED',
      requestId: getRequestId(req),
    });
  },
});

function parseDownloadParams(req: Request): {
  directory: string;
  modelName: string;
  id: string;
} | null {
  const directory = String(req.params.directory || '').trim().toLowerCase();
  const modelName = ALLOWED_PDF_MODELS[directory];
  if (!modelName) {
    return null;
  }

  const file = String(req.params.file || '').trim();
  const expectedPrefix = `${directory}-`;
  if (!file.toLowerCase().startsWith(expectedPrefix) || !file.toLowerCase().endsWith('.pdf')) {
    return null;
  }

  const id = file.slice(expectedPrefix.length, -4);
  if (!OBJECT_ID_RE.test(id)) {
    return null;
  }

  return { directory, modelName, id };
}

async function authenticateDownload(req: Request, res: Response, next: NextFunction) {
  const hasSignedParams = req.query?.sig !== undefined || req.query?.exp !== undefined;
  if (hasSignedParams) {
    const parsed = parseDownloadParams(req);
    if (!parsed || !verifySignedDownloadParams(parsed.directory, parsed.id, req.query)) {
      return res.status(401).json({
        success: false,
        result: null,
        message: 'Invalid or expired download signature.',
        errorCode: 'UNAUTHORIZED',
      });
    }
    return next();
  }

  return adminAuth.isValidAuthToken(req, res, next);
}

router.route('/:directory/:file').get(
  downloadLimiter,
  catchErrors(authenticateDownload),
  catchErrors(async function (req: Request, res: Response) {
    const parsed = parseDownloadParams(req);
    if (!parsed) {
      return res.status(400).json({
        success: false,
        result: null,
        message: 'Invalid PDF download request.',
        errorCode: 'VALIDATION_ERROR',
      });
    }

    return downloadPdf(req, res, { directory: parsed.directory, modelName: parsed.modelName, id: parsed.id });
  })
);

module.exports = router;

export {};
