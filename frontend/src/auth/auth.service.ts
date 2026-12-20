import { apiClient } from '@/request/apiClient';
import errorHandler from '@/request/errorHandler';
import successHandler from '@/request/successHandler';

export const login = async ({ loginData }: any) => {
  try {
    const response = await apiClient.post('login', loginData);
    const { status, data } = response;

    successHandler(
      { data, status },
      {
        notifyOnSuccess: false,
        notifyOnFailed: true,
      }
    );
    return data;
  } catch (error) {
    return errorHandler(error);
  }
};

export const refresh = async () => {
  try {
    const response = await apiClient.post('auth/refresh', {});
    return response.data;
  } catch (error) {
    return errorHandler(error, { notifyOnFailed: false });
  }
};

export const register = async ({ registerData }: any) => {
  try {
    const response = await apiClient.post('register', registerData);
    const { status, data } = response;

    successHandler(
      { data, status },
      {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      }
    );
    return data;
  } catch (error) {
    return errorHandler(error);
  }
};

export const verify = async ({ userId, emailToken }: any) => {
  try {
    const response = await apiClient.get(`verify/${userId}/${emailToken}`);
    const { status, data } = response;

    successHandler(
      { data, status },
      {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      }
    );
    return data;
  } catch (error) {
    return errorHandler(error);
  }
};

export const resetPassword = async ({ resetPasswordData }: any) => {
  try {
    const response = await apiClient.post('resetpassword', resetPasswordData);
    const { status, data } = response;

    successHandler(
      { data, status },
      {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      }
    );
    return data;
  } catch (error) {
    return errorHandler(error);
  }
};

export const logout = async () => {
  try {
    const response = await apiClient.post('logout', {});
    const { status, data } = response;

    successHandler(
      { data, status },
      {
        notifyOnSuccess: false,
        notifyOnFailed: false,
      }
    );
    return data;
  } catch (error) {
    return errorHandler(error, { notifyOnFailed: false });
  }
};
