const PLACEHOLDER_RE = /(your_backend_url_server|your_url_backend_server)/i;

function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || PLACEHOLDER_RE.test(trimmed)) {
    throw new Error(
      'VITE_BACKEND_SERVER must be set to a valid backend URL (e.g. "https://api.example.com/" or "/").'
    );
  }
  if (trimmed !== '/' && !/^https?:\/\//i.test(trimmed)) {
    throw new Error(
      'VITE_BACKEND_SERVER must be "/" or an http(s):// URL.'
    );
  }
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

export function resolveBackendConfig(env: {
  PROD?: boolean;
  VITE_DEV_REMOTE?: string;
  VITE_BACKEND_SERVER?: string;
  VITE_FILE_BASE_URL?: string;
}) {
  const useRemote = Boolean(env.PROD) || env.VITE_DEV_REMOTE === 'remote';
  const baseUrl = useRemote
    ? normalizeBaseUrl(String(env.VITE_BACKEND_SERVER ?? ''))
    : 'http://localhost:8888/';

  const rawFileBase = String(env.VITE_FILE_BASE_URL ?? '').trim();
  const fileBaseUrl = rawFileBase ? normalizeBaseUrl(rawFileBase) : baseUrl;

  return {
    API_BASE_URL: `${baseUrl}api/`,
    BASE_URL: baseUrl,
    DOWNLOAD_BASE_URL: `${baseUrl}download/`,
    FILE_BASE_URL: fileBaseUrl,
  };
}

const resolved = resolveBackendConfig({
  PROD: import.meta.env.PROD,
  VITE_DEV_REMOTE: import.meta.env.VITE_DEV_REMOTE,
  VITE_BACKEND_SERVER: import.meta.env.VITE_BACKEND_SERVER,
  VITE_FILE_BASE_URL: import.meta.env.VITE_FILE_BASE_URL,
});

export const API_BASE_URL = resolved.API_BASE_URL;
export const BASE_URL = resolved.BASE_URL;
export const WEBSITE_URL =
  typeof window !== 'undefined' ? window.location.origin + '/' : 'http://localhost:3000/';
export const DOWNLOAD_BASE_URL = resolved.DOWNLOAD_BASE_URL;
export const ACCESS_TOKEN_NAME = 'x-auth-token';
export const FILE_BASE_URL = resolved.FILE_BASE_URL;
