import { configureStore } from '@reduxjs/toolkit';

import rootReducer from './rootReducer';
import { LOGOUT_SUCCESS } from './auth/types';
import { purgeLegacyAuthStorage, registerAuthCallbacks } from '@/auth/tokenStore';

purgeLegacyAuthStorage();

const AUTH_INITIAL_STATE = {
  current: {},
  isLoggedIn: false,
  isLoading: false,
  isSuccess: false,
};

const store = configureStore({
  reducer: rootReducer,
  preloadedState: { auth: AUTH_INITIAL_STATE },
  devTools: import.meta.env.PROD === false,
});

registerAuthCallbacks({
  onInvalidated: () => {
    store.dispatch({ type: LOGOUT_SUCCESS });
  },
});

export type RootState = ReturnType<typeof rootReducer>;
export type AppDispatch = typeof store.dispatch;

export default store;
