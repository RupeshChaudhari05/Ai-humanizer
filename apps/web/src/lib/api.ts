import axios from 'axios';
import { useAuthStore } from '../store/auth-store';

const API_BASE = '/api/v1';

export const api = axios.create({ baseURL: API_BASE, withCredentials: true });

// Attach access token to every request
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  config.headers = config.headers ?? {};
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  } else {
    console.debug('[api] no auth token for request', config.method, config.url);
  }
  return config;
});

// Auto-refresh on 401
let refreshing = false;
api.interceptors.response.use(
  (r) => r,
  async (error) => {
    if (error.response?.status === 403) {
      console.error('[api] 403 forbidden', error.config?.url, error.config?.method, error.response?.data);
    }
    if (error.response?.status === 401 && !refreshing) {
      refreshing = true;
      try {
        const { data } = await axios.post(`${API_BASE}/auth/refresh`, {}, { withCredentials: true });
        useAuthStore.getState().setAuth(data.accessToken, useAuthStore.getState().user!);
        error.config.headers = error.config.headers ?? {};
        error.config.headers.Authorization = `Bearer ${data.accessToken}`;
        return api(error.config);
      } catch {
        useAuthStore.getState().logout();
      } finally {
        refreshing = false;
      }
    }
    return Promise.reject(error);
  },
);
