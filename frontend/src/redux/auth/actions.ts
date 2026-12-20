import * as actionTypes from './types';
import * as authService from '@/auth';
import { request } from '@/request';
import { clearAccessToken, purgeLegacyAuthStorage, setAccessToken } from '@/auth/tokenStore';

function stripToken(result: Record<string, any> | undefined | null): Record<string, any> {
  if (!result || typeof result !== 'object') return {};
  const { token: _token, ...profile } = result;
  return profile;
}

export const login =
  ({ loginData }: any) =>
  async (dispatch: any) => {
    dispatch({
      type: actionTypes.REQUEST_LOADING,
    });
    const data = await authService.login({ loginData });

    if (data?.success === true && data.result?.token) {
      purgeLegacyAuthStorage();
      setAccessToken(String(data.result.token));
      dispatch({
        type: actionTypes.REQUEST_SUCCESS,
        payload: stripToken(data.result),
      });
    } else {
      clearAccessToken();
      dispatch({
        type: actionTypes.REQUEST_FAILED,
      });
    }
  };

export const bootstrapSession = () => async (dispatch: any) => {
  purgeLegacyAuthStorage();
  const data = await authService.refresh();
  if (data?.success === true && data.result?.token) {
    setAccessToken(String(data.result.token), false);
    dispatch({
      type: actionTypes.REQUEST_SUCCESS,
      payload: stripToken(data.result),
    });
    return true;
  }
  clearAccessToken(false);
  dispatch({
    type: actionTypes.LOGOUT_SUCCESS,
  });
  return false;
};

export const register =
  ({ registerData }: any) =>
  async (dispatch: any) => {
    dispatch({
      type: actionTypes.REQUEST_LOADING,
    });
    const data = await authService.register({ registerData });

    if (data?.success === true) {
      dispatch({
        type: actionTypes.REGISTER_SUCCESS,
      });
    } else {
      dispatch({
        type: actionTypes.REQUEST_FAILED,
      });
    }
  };

export const verify =
  ({ userId, emailToken }: any) =>
  async (dispatch: any) => {
    dispatch({
      type: actionTypes.REQUEST_LOADING,
    });
    const data = await authService.verify({ userId, emailToken });

    if (data?.success === true && data.result?.token) {
      setAccessToken(String(data.result.token));
      dispatch({
        type: actionTypes.REQUEST_SUCCESS,
        payload: stripToken(data.result),
      });
    } else {
      clearAccessToken();
      dispatch({
        type: actionTypes.REQUEST_FAILED,
      });
    }
  };

export const resetPassword =
  ({ resetPasswordData }: any) =>
  async (dispatch: any) => {
    dispatch({
      type: actionTypes.REQUEST_LOADING,
    });
    const data = await authService.resetPassword({ resetPasswordData });

    clearAccessToken();
    purgeLegacyAuthStorage();

    if (data?.success === true) {
      dispatch({
        type: actionTypes.RESET_PASSWORD_SUCCESS,
      });
      return true;
    } else {
      dispatch({
        type: actionTypes.REQUEST_FAILED,
      });
      return false;
    }
  };

export const logout = () => async (dispatch: any) => {
  clearAccessToken();
  purgeLegacyAuthStorage();
  window.localStorage.removeItem('settings');
  dispatch({
    type: actionTypes.LOGOUT_SUCCESS,
  });
  await authService.logout();
};

export const updateProfile =
  ({ entity, jsonData }: any) =>
  async (dispatch: any) => {
    const data = await request.updateAndUpload({ entity, id: '', jsonData });

    if (data?.success === true) {
      dispatch({
        type: actionTypes.REQUEST_SUCCESS,
        payload: stripToken(data.result as Record<string, any>),
      });
    }
    return data;
  };
