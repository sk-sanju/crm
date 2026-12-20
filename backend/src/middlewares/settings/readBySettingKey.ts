const mongoose = require('@/db/pgOrm');
const { normalizeSettingDocs, settingKeyCandidates } = require('@/settings/settingAliases');

const Model = mongoose.model('Setting');

const readBySettingKey = async ({ settingKey }: { settingKey: string }) => {
  try {
    if (!settingKey) {
      return null;
    }

    const candidates = settingKeyCandidates(settingKey);
    const docs = await Model.find({
      settingKey: candidates.length > 1 ? { $in: candidates } : candidates[0],
      removed: false,
    }).exec();

    const normalized = normalizeSettingDocs(docs);
    return normalized[0] || null;
  } catch {
    return null;
  }
};

module.exports = readBySettingKey;

export {};
