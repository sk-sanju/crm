const mongoose = require('@/db/pgOrm');
const { normalizeSettingDocs, settingKeyCandidates } = require('@/settings/settingAliases');

const Model = mongoose.model('Setting');

import type { Request, Response } from 'express';

const readBySettingKey = async (req: Request, res: Response) => {
  const rawKey = req.params.settingKey ? String(req.params.settingKey) : undefined;

  if (!rawKey) {
    return res.status(202).json({
      success: false,
      result: null,
      message: 'No settingKey provided ',
    });
  }

  const candidates = settingKeyCandidates(rawKey);
  const docs = await Model.find({
    settingKey: candidates.length > 1 ? { $in: candidates } : candidates[0],
    removed: false,
    isPrivate: false,
  }).exec();

  const result = normalizeSettingDocs(docs)[0];

  if (!result) {
    return res.status(404).json({
      success: false,
      result: null,
      message: 'No document found by this settingKey: ' + rawKey,
    });
  }

  return res.status(200).json({
    success: true,
    result,
    message: 'we found this document by this settingKey: ' + rawKey,
  });
};

module.exports = readBySettingKey;

export {};
