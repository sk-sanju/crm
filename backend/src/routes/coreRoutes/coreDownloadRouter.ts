const downloadPdf = require('@/handlers/downloadHandler/downloadPdf');
const express = require('express');
const { catchErrors } = require('@/handlers/errorHandlers');

import type { Request, Response } from 'express';

const router = express.Router();

router.route('/:directory/:file').get(
  catchErrors(async function (req: Request, res: Response) {
    const directory = String(req.params.directory || '');
    const file = String(req.params.file || '');
    const expectedPrefix = `${directory.toLowerCase()}-`;

    if (!file.toLowerCase().startsWith(expectedPrefix) || !file.toLowerCase().endsWith('.pdf')) {
      return res.status(400).json({
        success: false,
        result: null,
        message: 'Invalid PDF filename',
      });
    }

    const id = file.slice(expectedPrefix.length, -4);
    if (!id) {
      return res.status(400).json({
        success: false,
        result: null,
        message: 'Invalid PDF filename',
      });
    }

    return downloadPdf(req, res, { directory, id });
  })
);

module.exports = router;

export {};
