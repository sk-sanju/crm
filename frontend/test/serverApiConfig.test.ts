import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loadConfig = () => import('../src/config/serverApiConfig');

describe('serverApiConfig', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('targets the local API and download host by default', async () => {
    const config = await loadConfig();

    expect(config.API_BASE_URL).toBe('http://localhost:8888/api/');
    expect(config.DOWNLOAD_BASE_URL).toBe('http://localhost:8888/download/');
    expect(config.ACCESS_TOKEN_NAME).toBe('x-auth-token');
  });

  it('uses VITE_BACKEND_SERVER in remote dev mode', async () => {
    vi.stubEnv('VITE_DEV_REMOTE', 'remote');
    vi.stubEnv('VITE_BACKEND_SERVER', 'https://api.example.com/');
    vi.resetModules();

    const config = await loadConfig();

    expect(config.API_BASE_URL).toBe('https://api.example.com/api/');
    expect(config.DOWNLOAD_BASE_URL).toBe('https://api.example.com/download/');
  });

  it('normalizes missing trailing slashes and root-relative "/" backend URLs', async () => {
    const { resolveBackendConfig } = await loadConfig();

    expect(
      resolveBackendConfig({
        PROD: true,
        VITE_BACKEND_SERVER: 'https://api.example.com',
      })
    ).toEqual({
      API_BASE_URL: 'https://api.example.com/api/',
      BASE_URL: 'https://api.example.com/',
      DOWNLOAD_BASE_URL: 'https://api.example.com/download/',
      FILE_BASE_URL: 'https://api.example.com/',
    });

    expect(
      resolveBackendConfig({
        PROD: true,
        VITE_BACKEND_SERVER: '/',
      })
    ).toEqual({
      API_BASE_URL: '/api/',
      BASE_URL: '/',
      DOWNLOAD_BASE_URL: '/download/',
      FILE_BASE_URL: '/',
    });
  });

  it('ignores non-"remote" VITE_DEV_REMOTE values and rejects missing/placeholder PROD backend URLs', async () => {
    const { resolveBackendConfig } = await loadConfig();

    const local = resolveBackendConfig({
      PROD: false,
      VITE_DEV_REMOTE: 'false',
      VITE_BACKEND_SERVER: '',
    });
    expect(local.API_BASE_URL).toBe('http://localhost:8888/api/');

    expect(() =>
      resolveBackendConfig({ PROD: true, VITE_BACKEND_SERVER: '' })
    ).toThrow(/VITE_BACKEND_SERVER/);

    expect(() =>
      resolveBackendConfig({
        PROD: true,
        VITE_BACKEND_SERVER: 'http://your_backend_url_server.com/',
      })
    ).toThrow(/VITE_BACKEND_SERVER/);
  });
});
