const mongoose = require('@/db/pgOrm');
const { canonicalSettingKey, settingKeyCandidates } = require('@/settings/settingAliases');

const Model = mongoose.model('Setting');

import type { Request, Response } from 'express';

const updateManySetting = async (req: Request, res: Response) => {
  let settingsHasError = false;
  const updateDataArray = [];
  const { settings } = req.body || {};

  if (!Array.isArray(settings)) {
    return res.status(400).json({
      success: false,
      result: null,
      message: 'settings array is required.',
      errorCode: 'VALIDATION_ERROR',
    });
  }

  for (const setting of settings) {
    if (
      !setting ||
      !Object.prototype.hasOwnProperty.call(setting, 'settingKey') ||
      !Object.prototype.hasOwnProperty.call(setting, 'settingValue')
    ) {
      settingsHasError = true;
      break;
    }

    const rawKey = String(setting.settingKey);
    const { settingValue } = setting;
    const candidates = settingKeyCandidates(rawKey);
    const canonical = canonicalSettingKey(rawKey);

    updateDataArray.push({
      updateOne: {
        filter: {
          settingKey: candidates.length > 1 ? { $in: candidates } : candidates[0],
          removed: false,
          isPrivate: false,
        },
        update: {
          settingKey: canonical,
          settingValue,
        },
      },
    });
  }

  if (updateDataArray.length === 0) {
    return res.status(202).json({
      success: false,
      result: null,
      message: 'No settings provided ',
    });
  }
  if (settingsHasError) {
    return res.status(202).json({
      success: false,
      result: null,
      message: 'Settings provided has Error',
    });
  }
  const result = await Model.bulkWrite(updateDataArray);

  if (!result || result.nMatched < 1) {
    return res.status(404).json({
      success: false,
      result: null,
      message: 'No settings found by to update',
    });
  }

  return res.status(200).json({
    success: true,
    result: [],
    message: 'we update all settings',
  });
};

module.exports = updateManySetting;

export {};
