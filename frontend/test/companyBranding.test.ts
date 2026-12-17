import { describe, expect, it } from 'vitest';

import {
  DEFAULT_COMPANY_LOGO_PATH,
  resolveCustomCompanyLogoUrl,
  resolveSettingAssetUrl,
} from '../src/utils/companyBranding';

describe('companyBranding', () => {
  it('returns null from resolveCustomCompanyLogoUrl for empty values and the seed placeholder', () => {
    expect(resolveCustomCompanyLogoUrl(undefined)).toBeNull();
    expect(resolveCustomCompanyLogoUrl('')).toBeNull();
    expect(resolveCustomCompanyLogoUrl(DEFAULT_COMPANY_LOGO_PATH)).toBeNull();
  });

  it('preserves uploaded remote URLs and resolves relative custom upload paths against BASE_URL', () => {
    expect(resolveCustomCompanyLogoUrl('https://i.img402.dev/as74fgwayh.jpg')).toBe(
      'https://i.img402.dev/as74fgwayh.jpg'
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
});
