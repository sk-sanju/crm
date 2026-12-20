const mongoose = require('@/db/pgOrm');
const { canonicalSettingKey, settingKeyCandidates } = require('@/settings/settingAliases');

const Model = mongoose.model('Setting');

import type { Request, Response } from 'express';

const updateBySettingKey = async (req: Request, res: Response) => {
  const rawKey = req.params.settingKey ? String(req.params.settingKey) : undefined;

  if (!rawKey) {
    return res.status(202).json({
      success: false,
      result: null,
      message: 'No settingKey provided ',
    });
  }
  const { settingValue } = req.body || {};

  if (settingValue === undefined || settingValue === null || settingValue === '') {
    return res.status(202).json({
      success: false,
      result: null,
      message: 'No settingValue provided ',
    });
  }

  const candidates = settingKeyCandidates(rawKey);
  const canonical = canonicalSettingKey(rawKey);
  const result = await Model.findOneAndUpdate(
    {
      settingKey: candidates.length > 1 ? { $in: candidates } : candidates[0],
      removed: false,
      isPrivate: false,
    },
    {
      settingKey: canonical,
      settingValue,
    },
    {
      new: true,
      runValidators: true,
    }
  ).exec();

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
    message: 'we update this document by this settingKey: ' + rawKey,
  });
};

module.exports = updateBySettingKey;

export {};
