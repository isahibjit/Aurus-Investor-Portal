import axios from 'axios';
import { getLoginPathForPathname, isPublicPath } from './authRouting';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/v1',
  withCredentials: true,
});

let tokenRefreshFailed = false;
const SESSION_INVALIDATED_EVENT_NAME = 'aurus:session-invalidated';

export const resetTokenRefreshState = () => {
  tokenRefreshFailed = false;
};

const dispatchSessionInvalidated = () => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SESSION_INVALIDATED_EVENT_NAME));
};

export { SESSION_INVALIDATED_EVENT_NAME };

export const buildApiUrl = (path: string) => {
  const baseUrl = api.defaults.baseURL || '/api/v1';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const normalizedPath = path.startsWith('/') ? path.slice(1) : path;

  if (typeof window === 'undefined') {
    return `${normalizedBase}${normalizedPath}`;
  }

  return new URL(`${normalizedBase}${normalizedPath}`, window.location.origin).toString();
};

api.interceptors.request.use((config) => {
  // Ensure baseURL ends with / if present
  if (config.baseURL && !config.baseURL.endsWith('/')) {
    config.baseURL += '/';
  }
  // Remove leading slash from path to ensure it appends to the full path of baseURL
  if (config.url?.startsWith('/')) {
    config.url = config.url.substring(1);
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const isAuthPath = originalRequest.url?.match(/\/?auth\//);
    const loginPath = getLoginPathForPathname(window.location.pathname);
    const isLoginPath = window.location.pathname === loginPath;

    const shouldAttemptRefresh =
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !isAuthPath &&
      !tokenRefreshFailed;

    if (shouldAttemptRefresh) {
      originalRequest._retry = true;
        try {
          await api.post('auth/refresh');
          tokenRefreshFailed = false;
          return api(originalRequest);
        } catch (refreshError) {
          tokenRefreshFailed = true;
          const isPublic = isPublicPath(window.location.pathname);
          if (!isLoginPath && !isPublic) {
            window.location.href = loginPath;
            dispatchSessionInvalidated();
          }
          return Promise.reject(refreshError);
        }
      }

    if (error.response?.status === 401 && isAuthPath) {
      return Promise.reject(error);
    }

    if (error.response?.status === 401) {
      tokenRefreshFailed = true;
      const isPublic = isPublicPath(window.location.pathname);
      if (!isLoginPath && !isPublic) {
        window.location.href = loginPath;
        dispatchSessionInvalidated();
      }
    }

    return Promise.reject(error);
  }
);

export default api;
