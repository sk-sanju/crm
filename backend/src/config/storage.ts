const path = require('path');

export const ALLOWED_UPLOAD_DIRECTORIES = new Set(['admin', 'setting']);
export const ALLOWED_SETTING_UPLOAD_KEYS = new Set(['company_logo', 'company_icon']);

export function getStorageRoot(): string {
  const configured = String(process.env.STORAGE_DIR || '').trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(__dirname, '..', '..', 'storage');
}

export function getUploadsRoot(): string {
  return path.join(getStorageRoot(), 'uploads');
}

export function getBundledUploadsRoot(): string {
  return path.resolve(__dirname, '..', 'public', 'uploads');
}

export function getPdfCacheRoot(): string {
  return path.join(getStorageRoot(), 'pdf-cache');
}
