import { notification } from 'antd';
import type { ApiResponse } from './request';
import codeMessage from './codeMessage';
import { notifySessionInvalidated } from '@/auth/tokenStore';

import { AxiosError } from 'axios';

const errorHandler = (error: AxiosError | unknown, options: Record<string, unknown> = {}): ApiResponse => {
  const { notifyOnFailed = true } = options;

  const response = (error as { response?: any })?.response;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (notifyOnFailed) {
      notification.config({
        duration: 15,
        maxCount: 1,
      });
      notification.error({
        message: 'No internet connection',
        description: 'Cannot connect to the Internet, Check your internet network',
      });
    }
    return {
      success: false,
      result: null,
      message: 'Cannot connect to the server, Check your internet network',
    };
  }

  if (!response) {
    if (notifyOnFailed) {
      notification.config({
        duration: 20,
        maxCount: 1,
      });
    }
    return {
      success: false,
      result: null,
      message: 'Cannot connect to the server, Contact your Account administrator',
    };
  }

  if (response?.status === 401 || response?.data?.jwtExpired) {
    const requestUrl = String((error as AxiosError)?.config?.url || '').toLowerCase();
    const isAuthEndpoint =
      requestUrl.includes('auth/refresh') ||
      requestUrl.includes('login') ||
      requestUrl.includes('logout') ||
      requestUrl.includes('forgetpassword') ||
      requestUrl.includes('resetpassword');

    if (!isAuthEndpoint) {
      notifySessionInvalidated();
    }
  }

  if (response && response.status) {
    const message = response.data && response.data.message;
    const errorText = message || codeMessage[response.status as number];
    const { status } = response;

    if (notifyOnFailed) {
      notification.config({
        duration: 20,
        maxCount: 2,
      });
      notification.error({
        message: `Request error ${status}`,
        description: errorText,
      });
    }

    return response.data;
  }

  if (notifyOnFailed) {
    notification.config({
      duration: 15,
      maxCount: 1,
    });

    if (typeof navigator === 'undefined' || navigator.onLine) {
      notification.error({
        message: 'Problem connecting to server',
        description: 'Cannot connect to the server, Try again later',
      });
    } else {
      notification.error({
        message: 'No internet connection',
        description: 'Cannot connect to the Internet, Check your internet network',
      });
    }
  }
  return {
    success: false,
    result: null,
    message:
      typeof navigator === 'undefined' || navigator.onLine
        ? 'Cannot connect to the server, Contact your Account administrator'
        : 'Cannot connect to the server, Check your internet network',
  };
};

export default errorHandler;
