import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAccessToken,
  getAccessToken,
  notifySessionInvalidated,
  purgeLegacyAuthStorage,
  registerAuthCallbacks,
  runSingleFlightRefresh,
  setAccessToken,
} from '@/auth/tokenStore';
import { apiClient } from '@/request/apiClient';
import { downloadPdfDocument } from '@/request/downloadPdf';

function makeLocalStorageStub() {
  const store = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => (store.has(key) ? store.get(key)! : null)),
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, String(value));
    }),
    removeItem: vi.fn((key: string) => {
      store.delete(key);
    }),
    clear: vi.fn(() => store.clear()),
    dump: () => Object.fromEntries(store.entries()),
  };
}

describe('Frontend in-memory auth session & blob PDF downloads', () => {
  const originalAdapter = apiClient.defaults.adapter;
  const originalWindow = (globalThis as Record<string, unknown>).window;
  const originalLocalStorage = (globalThis as Record<string, unknown>).localStorage;
  const originalDocument = (globalThis as Record<string, unknown>).document;
  const originalUrl = globalThis.URL;

  beforeEach(() => {
    clearAccessToken(false);
    registerAuthCallbacks({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    apiClient.defaults.adapter = originalAdapter;
    clearAccessToken(false);
    registerAuthCallbacks({});
    (globalThis as Record<string, unknown>).window = originalWindow;
    (globalThis as Record<string, unknown>).localStorage = originalLocalStorage;
    (globalThis as Record<string, unknown>).document = originalDocument;
    globalThis.URL = originalUrl;
  });

  it('stores access tokens in memory only and purges legacy auth localStorage keys', () => {
    const storage = makeLocalStorageStub();
    storage.setItem('auth', '{"current":{"token":"stale-jwt"},"isLoggedIn":true}');
    storage.setItem('isLogout', 'false');
    storage.setItem.mockClear();

    (globalThis as Record<string, unknown>).window = {
      localStorage: storage,
      setTimeout: globalThis.setTimeout.bind(globalThis),
    };
    (globalThis as Record<string, unknown>).localStorage = storage;

    purgeLegacyAuthStorage();
    expect(storage.removeItem).toHaveBeenCalledWith('auth');
    expect(storage.removeItem).toHaveBeenCalledWith('isLogout');

    setAccessToken('fresh-access-token', false);
    expect(getAccessToken()).toBe('fresh-access-token');
    expect(storage.setItem).not.toHaveBeenCalled();

    const onInvalidated = vi.fn();
    registerAuthCallbacks({ onInvalidated });
    notifySessionInvalidated();

    expect(getAccessToken()).toBeNull();
    expect(onInvalidated).toHaveBeenCalledTimes(1);
    expect(storage.dump()).toEqual({});
  });

  it('deduplicates concurrent refresh attempts via runSingleFlightRefresh', async () => {
    let resolveRefresh!: (token: string | null) => void;
    const executor = vi.fn(
      () =>
        new Promise<string | null>((resolve) => {
          resolveRefresh = resolve;
        })
    );

    const p1 = runSingleFlightRefresh(executor);
    const p2 = runSingleFlightRefresh(executor);
    const p3 = runSingleFlightRefresh(executor);

    expect(executor).toHaveBeenCalledTimes(1);
    resolveRefresh('rotated-jwt');

    await expect(Promise.all([p1, p2, p3])).resolves.toEqual([
      'rotated-jwt',
      'rotated-jwt',
      'rotated-jwt',
    ]);
  });

  it('attaches Bearer token, refreshes once on 401, and retries the original request', async () => {
    setAccessToken('expired-access-token', false);
    const seenHeaders: Array<string | undefined> = [];

    apiClient.defaults.adapter = vi.fn(async (config) => {
      const authHeader =
        typeof config.headers?.get === 'function'
          ? (config.headers.get('Authorization') as string | undefined)
          : (config.headers?.Authorization as string | undefined);
      seenHeaders.push(authHeader);

      if (authHeader === 'Bearer expired-access-token') {
        throw new axios.AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
          status: 401,
          statusText: 'Unauthorized',
          headers: {},
          config,
          data: { success: false, jwtExpired: true },
        });
      }

      return {
        data: { success: true, result: [{ _id: '1' }] },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    });

    const postSpy = vi.spyOn(axios, 'post').mockResolvedValue({
      data: { success: true, result: { token: 'new-access-token' } },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });

    const res = await apiClient.get('invoice/list');

    expect(res.data).toEqual({ success: true, result: [{ _id: '1' }] });
    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(postSpy).toHaveBeenCalledWith(
      expect.stringMatching(/auth\/refresh$/),
      {},
      expect.objectContaining({
        withCredentials: true,
        headers: expect.objectContaining({ 'X-Requested-With': 'XMLHttpRequest' }),
      })
    );
    expect(seenHeaders).toEqual(['Bearer expired-access-token', 'Bearer new-access-token']);
    expect(getAccessToken()).toBe('new-access-token');
  });

  it('invalidates session without infinite retry when refresh fails or when login returns 401', async () => {
    setAccessToken('expired-token', false);
    const onInvalidated = vi.fn();
    registerAuthCallbacks({ onInvalidated });

    apiClient.defaults.adapter = vi.fn(async (config) => {
      throw new axios.AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config,
        data: { success: false },
      });
    });

    const postSpy = vi.spyOn(axios, 'post').mockRejectedValue(new Error('Refresh rejected'));

    await expect(apiClient.get('client/list')).rejects.toBeDefined();
    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(onInvalidated).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();

    postSpy.mockClear();
    onInvalidated.mockClear();

    await expect(apiClient.post('login', { email: 'a@b.com', password: 'wrong' })).rejects.toBeDefined();
    expect(postSpy).not.toHaveBeenCalled();
    expect(onInvalidated).not.toHaveBeenCalled();
  });

  it('downloads PDFs via authenticated apiClient blob fetch rather than window.open', async () => {
    setAccessToken('pdf-bearer-token', false);

    const anchorClick = vi.fn();
    const anchorRemove = vi.fn();
    const anchor = {
      href: '',
      download: '',
      click: anchorClick,
      remove: anchorRemove,
    };
    const appendChild = vi.fn();
    const openSpy = vi.fn();

    (globalThis as Record<string, unknown>).document = {
      createElement: vi.fn(() => anchor),
      body: { appendChild },
    };
    (globalThis as Record<string, unknown>).window = {
      open: openSpy,
      setTimeout: globalThis.setTimeout.bind(globalThis),
    };
    const createObjectURL = vi.fn(() => 'blob:http://localhost/pdf-1');
    const revokeObjectURL = vi.fn();
    globalThis.URL = {
      ...originalUrl,
      createObjectURL,
      revokeObjectURL,
    } as typeof URL;

    let capturedUrl = '';
    let capturedResponseType: unknown;
    let capturedAuth: unknown;
    apiClient.defaults.adapter = vi.fn(async (config) => {
      capturedUrl = String(config.url);
      capturedResponseType = config.responseType;
      capturedAuth =
        typeof config.headers?.get === 'function'
          ? config.headers.get('Authorization')
          : config.headers?.Authorization;
      return {
        data: new Blob(['%PDF-1.4\n'], { type: 'application/pdf' }),
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    });

    await downloadPdfDocument('invoice', '507f1f77bcf86cd799439011');

    expect(openSpy).not.toHaveBeenCalled();
    expect(capturedUrl).toMatch(/download\/invoice\/invoice-507f1f77bcf86cd799439011\.pdf$/);
    expect(capturedResponseType).toBe('blob');
    expect(capturedAuth).toBe('Bearer pdf-bearer-token');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(anchor.download).toBe('invoice-507f1f77bcf86cd799439011.pdf');
    expect(appendChild).toHaveBeenCalledWith(anchor);
    expect(anchorClick).toHaveBeenCalledTimes(1);
    expect(anchorRemove).toHaveBeenCalledTimes(1);
  });
});
