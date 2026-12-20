const mongoose = require('@/db/pgOrm');
const { normalizeSettingDocs } = require('@/settings/settingAliases');

const Model = mongoose.model('Setting');

const listAllSettings = async () => {
  try {
    const result = await Model.find({
      removed: false,
    }).exec();

    if (result.length > 0) {
      return normalizeSettingDocs(result);
    } else {
      return [];
    }
  } catch {
    return [];
  }
};

module.exports = listAllSettings;

export {};
