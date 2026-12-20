const path = require('node:path');
const custom = require('@/controllers/pdfController');
const mongoose = require('@/db/pgOrm');
const { getPdfCacheRoot } = require('@/config/storage');
const { NotFoundError, ValidationError } = require('@/handlers/errorHandlers');

import type { Request, Response } from 'express';

const downloadPdf = async (
  _req: Request,
  res: Response,
  { directory, modelName, id }: { directory: string; modelName?: string; id: string }
) => {
  const resolvedModelName =
    modelName || directory.slice(0, 1).toUpperCase() + directory.slice(1).toLowerCase();

  if (!mongoose.models[resolvedModelName]) {
    throw new NotFoundError('Requested document type does not exist.');
  }

  const Model = mongoose.model(resolvedModelName);
  const result = await Model.findOne({
    _id: id,
    removed: false,
  }).exec();

  if (!result) {
    throw new NotFoundError('Requested document was not found.');
  }

  if (!result._id) {
    throw new ValidationError('Invalid document record.');
  }

  const folderPath = resolvedModelName.toLowerCase();
  const fileId = `${folderPath}-${result._id}.pdf`;
  const targetLocation = path.join(getPdfCacheRoot(), folderPath, fileId);

  await custom.generatePdf(
    resolvedModelName,
    { filename: folderPath, format: 'A4', targetLocation },
    result
  );

  return await new Promise<void>((resolve, reject) => {
    res.download(targetLocation, fileId, (error: unknown) => {
      if (error && !res.headersSent) {
        return reject(error);
      }
      return resolve();
    });
  });
};

module.exports = downloadPdf;

export {};
