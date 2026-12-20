const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const multer = require('multer');
const {
  ALLOWED_SETTING_UPLOAD_KEYS,
  ALLOWED_UPLOAD_DIRECTORIES,
  getUploadsRoot,
} = require('@/config/storage');
const { ValidationError } = require('@/handlers/errorHandlers');
const { detectImageFormat } = require('@/utils/magicBytes');
const { isPathInside } = require('@/utils/is-path-inside');

import type { Request, Response, NextFunction } from 'express';

const MAX_UPLOAD_SIZE_BYTES = 2 * 1024 * 1024; // 2MB

type LocalUploadOptions = {
  directory: 'admin' | 'setting';
  fieldName?: string;
  required?: boolean;
  settingKeyParam?: string;
};

type RequestWithFile = Request & {
  file?: {
    buffer: Buffer;
    mimetype: string;
    originalname: string;
    size: number;
  };
  uploadedFileUrl?: string;
};

function validateSettingUploadKey(
  req: Request,
  settingKeyParam: string | undefined,
  fromBody = false
): string | null {
  if (!settingKeyParam) return null;
  const paramValue = req.params?.[settingKeyParam];
  const rawKey = fromBody
    ? paramValue ?? (req.body as Record<string, unknown> | undefined)?.settingKey
    : paramValue;

  if (rawKey === undefined || rawKey === null || rawKey === '') {
    return null;
  }

  const normalized = String(rawKey).trim().toLowerCase();
  if (!ALLOWED_SETTING_UPLOAD_KEYS.has(normalized)) {
    throw new ValidationError(
      `Setting key '${normalized}' does not support file uploads.`,
      'INVALID_UPLOAD_KEY'
    );
  }
  return normalized;
}

const localUpload = ({
  directory,
  fieldName = 'settingValue',
  required = true,
  settingKeyParam,
}: LocalUploadOptions) => {
  if (!ALLOWED_UPLOAD_DIRECTORIES.has(directory)) {
    throw new Error(`Unsupported upload directory: ${directory}`);
  }

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_UPLOAD_SIZE_BYTES,
      files: 1,
    },
  }).single('file');

  return (req: Request, res: Response, next: NextFunction) => {
    try {
      validateSettingUploadKey(req, settingKeyParam, false);
    } catch (error) {
      return next(error);
    }

    upload(req, res, (err: unknown) => {
      if (err) {
        return next(err);
      }

      try {
        validateSettingUploadKey(req, settingKeyParam, true);

        const typedReq = req as RequestWithFile;
        const file = typedReq.file;
        if (!file) {
          if (!required) {
            return next();
          }
          return next(new ValidationError('No file provided.', 'MISSING_FILE'));
        }

        const detected = detectImageFormat(file.buffer);
        if (!detected) {
          return next(
            new ValidationError(
              'Unsupported image format. Allowed types: PNG, JPEG, GIF, and WebP.',
              'UNSUPPORTED_FILE_TYPE'
            )
          );
        }

        const targetDir = path.resolve(getUploadsRoot(), directory);
        fs.mkdirSync(targetDir, { recursive: true });

        const filename = `${crypto.randomUUID()}${detected.ext}`;
        const destination = path.resolve(targetDir, filename);
        if (!isPathInside(destination, targetDir)) {
          return next(new ValidationError('Invalid upload path.', 'INVALID_UPLOAD_PATH'));
        }

        fs.writeFileSync(destination, file.buffer, { mode: 0o644 });

        const publicRelativeUrl = `public/uploads/${directory}/${filename}`;
        typedReq.uploadedFileUrl = publicRelativeUrl;
        typedReq.body = typedReq.body || {};
        (typedReq.body as Record<string, unknown>)[fieldName] = publicRelativeUrl;

        return next();
      } catch (saveError) {
        return next(saveError);
      }
    });
  };
};

module.exports = localUpload;

export {};
