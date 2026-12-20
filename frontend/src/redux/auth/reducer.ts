import * as actionTypes from './types';

const INITIAL_STATE: Record<string, any> = {
  current: {},
  isLoggedIn: false,
  isLoading: false,
  isSuccess: false,
};

const authReducer = (state: any = INITIAL_STATE, action: any): Record<string, any> => {
  switch (action.type) {
    case actionTypes.REQUEST_LOADING:
      return {
        ...state,
        isLoggedIn: false,
        isLoading: true,
        isSuccess: false,
      };
    case actionTypes.REQUEST_FAILED:
      return INITIAL_STATE;

    case actionTypes.REQUEST_SUCCESS:
      return {
        current: action.payload,
        isLoggedIn: true,
        isLoading: false,
        isSuccess: true,
      };

    case actionTypes.REGISTER_SUCCESS:
    case actionTypes.RESET_PASSWORD_SUCCESS:
      return {
        current: {},
        isLoggedIn: false,
        isLoading: false,
        isSuccess: true,
      };

    case actionTypes.LOGOUT_SUCCESS:
    case actionTypes.LOGOUT_FAILED:
      return INITIAL_STATE;

    default:
      return state;
  }
};

export default authReducer;
