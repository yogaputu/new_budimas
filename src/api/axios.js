import axios from 'axios';
import { trackRequestActivity } from './requestActivity';
import {correctionContext} from '@/utils/closingContext';
import { getAccessToken, clearAuthSession } from '@/utils/session';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '',
  timeout: 30000,
  withCredentials: false
});

trackRequestActivity(api);

api.interceptors.request.use((config) => {
  const token = getAccessToken();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  const correction=correctionContext();
  if(correction)config.headers['X-Accounting-Correction']=String(correction.id);
  return config;
}, undefined, { synchronous: true });

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      clearAuthSession();

      if (window.location.pathname !== '/login') {
        const { pathname, search, hash } = window.location;
        window.location.href = pathname === '/wms/monitoring-picking'
          ? `/login?redirect=${encodeURIComponent(pathname + search + hash)}`
          : '/login';
      }
    }

    return Promise.reject(error);
  }
);

export default api;
