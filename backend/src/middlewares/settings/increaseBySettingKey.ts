const { getPool } = require('@/config/database');

/**
 * Atomically increment a numeric setting by 1 in PostgreSQL and return the new value.
 *
 * `settingValue` is stored as JSONB and is frequently seeded as a string (e.g. "0"),
 * so we coerce it to numeric before incrementing in a single atomic UPDATE ... RETURNING
 * statement, preventing concurrent requests from colliding on document numbers.
 *
 * @returns the incremented number, or null if the setting does not exist
 */
const increaseBySettingKey = async ({ settingKey }: { settingKey: string }) => {
  try {
    if (!settingKey) {
      return null;
    }

    const res = await getPool().query(
      `UPDATE settings
       SET data = jsonb_set(
         data,
         '{settingValue}',
         to_jsonb(COALESCE(NULLIF(data->>'settingValue', ''), '0')::numeric + 1)
       ),
       updated = NOW()
       WHERE removed = FALSE AND data->>'settingKey' = $1
       RETURNING data->'settingValue' AS setting_value`,
      [settingKey]
    );

    if (res.rows.length === 0) {
      return null;
    }

    const value = Number(res.rows[0].setting_value);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
};

module.exports = increaseBySettingKey;

export {};
