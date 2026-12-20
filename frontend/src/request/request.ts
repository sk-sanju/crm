import axios from 'axios';
import { apiClient } from './apiClient';
import errorHandler from './errorHandler';
import successHandler from './successHandler';

export type ApiResponse<T = unknown> = {
  success?: boolean;
  result?: T;
  message?: string;
  pagination?: unknown;
  [key: string]: unknown;
};

export type ListResponse = ApiResponse & {
  result?: unknown;
  pagination?: { page?: string | number; count?: string | number };
};

export function buildQueryString(options: Record<string, unknown> = {}): string {
  const entries = Object.entries(options).filter(
    ([, value]) => value !== undefined && value !== null
  );
  if (entries.length === 0) return '';
  return (
    '?' +
    entries
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
      .join('&')
  );
}

const request = {
  create: async ({
    entity,
    jsonData,
  }: {
    entity: string;
    jsonData: Record<string, unknown>;
  }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.post(entity + '/create', jsonData);
      successHandler(response, {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },
  createAndUpload: async ({
    entity,
    jsonData,
  }: {
    entity: string;
    jsonData: Record<string, unknown>;
  }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.post(entity + '/create', jsonData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      successHandler(response, {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },
  read: async ({ entity, id }: { entity: string; id: string }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.get(entity + '/read/' + id);
      successHandler(response, {
        notifyOnSuccess: false,
        notifyOnFailed: true,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },
  update: async ({
    entity,
    id,
    jsonData,
  }: {
    entity: string;
    id: string;
    jsonData: Record<string, unknown>;
  }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.patch(entity + '/update/' + id, jsonData);
      successHandler(response, {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },
  updateAndUpload: async ({
    entity,
    id,
    jsonData,
  }: {
    entity: string;
    id: string;
    jsonData: Record<string, unknown>;
  }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.patch(entity + '/update/' + id, jsonData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      successHandler(response, {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },

  delete: async ({ entity, id }: { entity: string; id: string }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.delete(entity + '/delete/' + id);
      successHandler(response, {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },

  del: async ({ entity }: { entity: string }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.delete(entity);
      successHandler(response, {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },

  filter: async ({
    entity,
    options = {},
  }: {
    entity: string;
    options?: Record<string, unknown>;
  }): Promise<ApiResponse> => {
    try {
      const query = buildQueryString(options);
      const response = await apiClient.get(entity + '/filter' + query);
      successHandler(response, {
        notifyOnSuccess: false,
        notifyOnFailed: false,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },

  search: async ({
    entity,
    options = {},
  }: {
    entity: string;
    options?: Record<string, unknown>;
  }): Promise<ApiResponse> => {
    try {
      const query = buildQueryString(options);
      const response = await apiClient.get(entity + '/search' + query);
      successHandler(response, {
        notifyOnSuccess: false,
        notifyOnFailed: false,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },

  list: async ({
    entity,
    options = {},
  }: {
    entity: string;
    options?: Record<string, unknown>;
  }): Promise<ApiResponse> => {
    try {
      const query = buildQueryString(options);
      const response = await apiClient.get(entity + '/list' + query);
      successHandler(response, {
        notifyOnSuccess: false,
        notifyOnFailed: false,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },
  listAll: async ({
    entity,
    options = {},
  }: {
    entity: string;
    options?: Record<string, unknown>;
  }): Promise<ApiResponse> => {
    try {
      const query = buildQueryString(options);
      const response = await apiClient.get(entity + '/listAll' + query);
      successHandler(response, {
        notifyOnSuccess: false,
        notifyOnFailed: false,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },

  post: async ({
    entity,
    jsonData,
  }: {
    entity: string;
    jsonData: Record<string, unknown>;
  }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.post(entity, jsonData);
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },
  get: async ({ entity }: { entity: string }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.get(entity);
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },
  patch: async ({
    entity,
    jsonData,
  }: {
    entity: string;
    jsonData: Record<string, unknown>;
  }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.patch(entity, jsonData);
      successHandler(response, {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },

  upload: async ({
    entity,
    id,
    jsonData,
  }: {
    entity: string;
    id: string;
    jsonData: Record<string, unknown>;
  }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.patch(entity + '/upload/' + id, jsonData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      successHandler(response, {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },

  source: () => {
    const CancelToken = axios.CancelToken;
    return CancelToken.source();
  },

  summary: async ({
    entity,
    options = {},
  }: {
    entity: string;
    options?: Record<string, unknown>;
  }): Promise<ApiResponse> => {
    try {
      const query = buildQueryString(options);
      const response = await apiClient.get(entity + '/summary' + query);
      successHandler(response, {
        notifyOnSuccess: false,
        notifyOnFailed: false,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },

  setupStatus: async (): Promise<ApiResponse> => {
    try {
      const response = await apiClient.get('setup/status');
      return response.data;
    } catch (error) {
      return errorHandler(error, { notifyOnFailed: false }) as ApiResponse;
    }
  },

  setup: async ({ jsonData }: { jsonData: Record<string, unknown> }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.post('setup', jsonData);
      successHandler(response, {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },

  mail: async ({
    entity,
    jsonData,
  }: {
    entity: string;
    jsonData: Record<string, unknown>;
  }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.post(entity + '/mail/', jsonData);
      successHandler(response, {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },

  convert: async ({ entity, id }: { entity: string; id: string }): Promise<ApiResponse> => {
    try {
      const response = await apiClient.get(`${entity}/convert/${id}`);
      successHandler(response, {
        notifyOnSuccess: true,
        notifyOnFailed: true,
      });
      return response.data;
    } catch (error) {
      return errorHandler(error) as ApiResponse;
    }
  },
};
export default request;
