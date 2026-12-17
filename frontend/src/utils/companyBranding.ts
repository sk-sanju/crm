import { BASE_URL, FILE_BASE_URL } from '@/config/serverApiConfig';

export const DEFAULT_COMPANY_LOGO_PATH = 'public/uploads/setting/company-logo.png';
export const DEFAULT_COMPANY_NAME = 'Xenotrix Technologies';
export const DEFAULT_COMPANY_NAME_PLACEHOLDER = 'COMPANY Name';
const COMPANY_LOGO_CACHE_KEY = 'company_logo_cache';
const COMPANY_NAME_CACHE_KEY = 'company_name_cache';
const DEFAULT_FAVICON_HREF = '/src/favicon.ico';

export function resolveSettingAssetUrl(rawPath: unknown): string | null {
  if (typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;
  if (/^(https?:\/\/|data:|blob:|\/)/i.test(trimmed)) {
    return trimmed;
  }
  const base = FILE_BASE_URL || BASE_URL || '';
  return `${base.replace(/\/+$/, '')}/${trimmed.replace(/^\/+/, '')}`;
}

export function resolveCustomCompanyLogoUrl(rawLogo: unknown): string | null {
  if (typeof rawLogo !== 'string') return null;
  const trimmed = rawLogo.trim();
  if (!trimmed || trimmed === DEFAULT_COMPANY_LOGO_PATH) {
    return null;
  }
  return resolveSettingAssetUrl(trimmed);
}

export function getCachedCompanyLogoRaw(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(COMPANY_LOGO_CACHE_KEY);
  } catch {
    return null;
  }
}

export function setCachedCompanyLogoRaw(rawLogo: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof rawLogo === 'string' && rawLogo.trim() && rawLogo.trim() !== DEFAULT_COMPANY_LOGO_PATH) {
      window.localStorage.setItem(COMPANY_LOGO_CACHE_KEY, rawLogo.trim());
    } else {
      window.localStorage.removeItem(COMPANY_LOGO_CACHE_KEY);
    }
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function resolveCustomCompanyName(rawName: unknown): string | null {
  if (typeof rawName !== 'string') return null;
  const trimmed = rawName.trim();
  if (!trimmed || trimmed === DEFAULT_COMPANY_NAME_PLACEHOLDER) {
    return null;
  }
  return trimmed;
}

export function resolveCompanyDisplayName(rawName: unknown): string {
  return resolveCustomCompanyName(rawName) || DEFAULT_COMPANY_NAME;
}

export function getCachedCompanyName(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(COMPANY_NAME_CACHE_KEY);
  } catch {
    return null;
  }
}

export function setCachedCompanyName(rawName: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    const resolved = resolveCustomCompanyName(rawName);
    if (resolved) {
      window.localStorage.setItem(COMPANY_NAME_CACHE_KEY, resolved);
    } else {
      window.localStorage.removeItem(COMPANY_NAME_CACHE_KEY);
    }
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function syncBrowserFavicon(logoUrl: string | null): void {
  if (typeof document === 'undefined') return;
  const link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
  if (link) {
    link.href = logoUrl || DEFAULT_FAVICON_HREF;
  }
}

export function syncDocumentTitle(rawName: unknown): void {
  if (typeof document === 'undefined') return;
  document.title = `${resolveCompanyDisplayName(rawName)} | ERP & CRM`;
}
