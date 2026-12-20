const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const {
  ALLOWED_UPLOAD_DIRECTORIES,
  getBundledUploadsRoot,
  getUploadsRoot,
} = require('@/config/storage');
const { isPathInside } = require('@/utils/is-path-inside');
const { mimeForImageExtension } = require('@/utils/magicBytes');

import type { Request, Response } from 'express';

const router = express.Router();
const SAFE_IMAGE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}\.(png|jpe?g|gif|webp)$/i;

function resolveCandidateFile(directory: string, filename: string): {
  filePath: string;
  mime: string;
} | null {
  const mime = mimeForImageExtension(path.extname(filename));
  if (!mime) return null;

  const candidateRoots = [getUploadsRoot(), getBundledUploadsRoot()];
  for (const root of candidateRoots) {
    const resolvedRoot = path.resolve(root);
    const candidate = path.resolve(resolvedRoot, directory, filename);
    if (!isPathInside(candidate, resolvedRoot)) {
      continue;
    }
    if (!fs.existsSync(candidate)) {
      continue;
    }

    const stat = fs.lstatSync(candidate);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      continue;
    }

    const realRoot = fs.realpathSync(resolvedRoot);
    const realCandidate = fs.realpathSync(candidate);
    if (!isPathInside(realCandidate, realRoot)) {
      continue;
    }

    return { filePath: realCandidate, mime };
  }

  return null;
}

router.route('/:subPath/:directory/:file').get(function (req: Request, res: Response) {
  let subPath: string;
  let directory: string;
  let file: string;
  try {
    subPath = decodeURIComponent(String(req.params.subPath || '')).toLowerCase();
    directory = decodeURIComponent(String(req.params.directory || '')).toLowerCase();
    file = decodeURIComponent(String(req.params.file || ''));
  } catch {
    return res.status(400).json({
      success: false,
      result: null,
      message: 'Malformed file path encoding.',
      errorCode: 'VALIDATION_ERROR',
    });
  }

  if (subPath !== 'uploads' || !ALLOWED_UPLOAD_DIRECTORIES.has(directory)) {
    return res.status(404).json({
      success: false,
      result: null,
      message: 'Resource not found.',
      errorCode: 'NOT_FOUND',
    });
  }

  if (!SAFE_IMAGE_FILENAME_RE.test(file) || file.includes('..') || file.includes('/') || file.includes('\\')) {
    return res.status(400).json({
      success: false,
      result: null,
      message: 'Invalid image filename.',
      errorCode: 'VALIDATION_ERROR',
    });
  }

  const resolved = resolveCandidateFile(directory, file);
  if (!resolved) {
    return res.status(404).json({
      success: false,
      result: null,
      message: 'File not found.',
      errorCode: 'NOT_FOUND',
    });
  }

  res.setHeader('Content-Type', resolved.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', 'public, max-age=3600');

  return res.sendFile(resolved.filePath, { dotfiles: 'deny' }, (error: unknown) => {
    if (error && !res.headersSent) {
      return res.status(404).json({
        success: false,
        result: null,
        message: 'File not found.',
        errorCode: 'NOT_FOUND',
      });
    }
  });
});

module.exports = router;

export {};
