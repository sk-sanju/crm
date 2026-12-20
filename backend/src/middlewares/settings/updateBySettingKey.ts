const mongoose = require('@/db/pgOrm');
const { canonicalSettingKey, settingKeyCandidates } = require('@/settings/settingAliases');

const Model = mongoose.model('Setting');

const updateBySettingKey = async ({
  settingKey,
  settingValue,
}: {
  settingKey: string;
  settingValue: unknown;
}) => {
  try {
    if (!settingKey || settingValue === undefined) {
      return null;
    }

    const candidates = settingKeyCandidates(settingKey);
    const canonical = canonicalSettingKey(settingKey);
    const result = await Model.findOneAndUpdate(
      {
        settingKey: candidates.length > 1 ? { $in: candidates } : candidates[0],
        removed: false,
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

    return result || null;
  } catch {
    return null;
  }
};

module.exports = updateBySettingKey;

export {};
