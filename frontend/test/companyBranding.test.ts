import { describe, expect, it } from 'vitest';

import {
  DEFAULT_COMPANY_LOGO_PATH,
  DEFAULT_COMPANY_NAME,
  DEFAULT_COMPANY_NAME_PLACEHOLDER,
  resolveCompanyDisplayName,
  resolveCustomCompanyLogoUrl,
  resolveCustomCompanyName,
  resolveSettingAssetUrl,
} from '../src/utils/companyBranding';

describe('companyBranding', () => {
  it('returns null from resolveCustomCompanyLogoUrl for empty values and the seed placeholder', () => {
    expect(resolveCustomCompanyLogoUrl(undefined)).toBeNull();
    expect(resolveCustomCompanyLogoUrl('')).toBeNull();
    expect(resolveCustomCompanyLogoUrl(DEFAULT_COMPANY_LOGO_PATH)).toBeNull();
  });

  it('preserves uploaded remote URLs and resolves relative custom upload paths against BASE_URL', () => {
    expect(resolveCustomCompanyLogoUrl('https://cdn.example.com/custom-logo.png')).toBe(
      'https://cdn.example.com/custom-logo.png'
    );
    expect(resolveCustomCompanyLogoUrl('public/uploads/setting/custom-logo.png')).toBe(
      'http://localhost:8888/public/uploads/setting/custom-logo.png'
    );
  });

  it('resolves the seed placeholder for settings preview via resolveSettingAssetUrl', () => {
    expect(resolveSettingAssetUrl(DEFAULT_COMPANY_LOGO_PATH)).toBe(
      'http://localhost:8888/public/uploads/setting/company-logo.png'
    );
  });

  it('resolves custom company names while falling back cleanly for empty or seed placeholder values', () => {
    expect(resolveCustomCompanyName(undefined)).toBeNull();
    expect(resolveCustomCompanyName('')).toBeNull();
    expect(resolveCustomCompanyName(DEFAULT_COMPANY_NAME_PLACEHOLDER)).toBeNull();
    expect(resolveCustomCompanyName('  Sri Lakshmi Traders  ')).toBe('Sri Lakshmi Traders');
    expect(resolveCompanyDisplayName(DEFAULT_COMPANY_NAME_PLACEHOLDER)).toBe(DEFAULT_COMPANY_NAME);
    expect(resolveCompanyDisplayName('Sri Lakshmi Traders')).toBe('Sri Lakshmi Traders');
  });
});
