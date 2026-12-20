import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { API_BASE_URL } from '@/config/serverApiConfig';
import {
  getAccessToken,
  notifySessionInvalidated,
  runSingleFlightRefresh,
  setAccessToken,
} from '@/auth/tokenStore';

const AUTH_SKIP_REFRESH_PATHS = [
  'login',
  'auth/refresh',
  'forgetpassword',
  'resetpassword',
  'setup',
  'logout',
];

function shouldSkipRefresh(url: string | undefined): boolean {
  if (!url) return false;
  const normalized = url.toLowerCase();
  return AUTH_SKIP_REFRESH_PATHS.some(
    (segment) => normalized.includes(`/${segment}`) || normalized.startsWith(segment)
  );
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'X-Requested-With': 'XMLHttpRequest',
  },
});

export async function refreshAccessToken(): Promise<string | null> {
  return runSingleFlightRefresh(async () => {
    try {
      const res = await axios.post(
        `${API_BASE_URL}auth/refresh`,
        {},
        {
          withCredentials: true,
          headers: {
            'X-Requested-With': 'XMLHttpRequest',
          },
        }
      );
      const token = res?.data?.result?.token;
      if (res?.data?.success === true && typeof token === 'string' && token) {
        setAccessToken(token);
        return token;
      }
      return null;
    } catch {
      return null;
    }
  });
}

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccessToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers['Authorization'] = `Bearer ${token}`;
  }
  return config;
});

type RetryableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const status = error.response?.status;
    const originalConfig = error.config as RetryableConfig | undefined;

    if (
      status === 401 &&
      originalConfig &&
      !originalConfig._retry &&
      !shouldSkipRefresh(originalConfig.url)
    ) {
      originalConfig._retry = true;
      const freshToken = await refreshAccessToken();
      if (freshToken) {
        originalConfig.headers = originalConfig.headers || {};
        originalConfig.headers['Authorization'] = `Bearer ${freshToken}`;
        return apiClient(originalConfig);
      }
      notifySessionInvalidated();
    }

    return Promise.reject(error);
  }
);
