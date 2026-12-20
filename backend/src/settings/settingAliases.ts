// Transition alias for pre-Phase-3 PostgreSQL databases until SQL migration rewrites legacy rows.
const LEGACY_APP_PREFIX = 'idurar_app_';
const CANONICAL_APP_PREFIX = 'xeno_app_';

export function canonicalSettingKey(key: string): string {
  return key.startsWith(LEGACY_APP_PREFIX)
    ? `${CANONICAL_APP_PREFIX}${key.slice(LEGACY_APP_PREFIX.length)}`
    : key;
}

export function legacySettingKey(key: string): string | null {
  return key.startsWith(CANONICAL_APP_PREFIX)
    ? `${LEGACY_APP_PREFIX}${key.slice(CANONICAL_APP_PREFIX.length)}`
    : null;
}

export function settingKeyCandidates(key: string): string[] {
  const canonical = canonicalSettingKey(key);
  const legacy = legacySettingKey(canonical);
  return legacy && legacy !== canonical ? [canonical, legacy] : [canonical];
}

export function normalizeSettingDocs<T extends { settingKey?: string }>(docs: T[]): T[] {
  const canonicalPresent = new Set<string>();
  for (const doc of docs) {
    const key = String(doc?.settingKey || '');
    if (key.startsWith(CANONICAL_APP_PREFIX)) {
      canonicalPresent.add(key);
    }
  }

  const normalized: T[] = [];
  for (const doc of docs) {
    const rawKey = String(doc?.settingKey || '');
    const canonical = canonicalSettingKey(rawKey);
    if (rawKey.startsWith(LEGACY_APP_PREFIX) && canonicalPresent.has(canonical)) {
      continue;
    }
    if (rawKey !== canonical) {
      normalized.push({ ...doc, settingKey: canonical });
    } else {
      normalized.push(doc);
    }
  }
  return normalized;
}
