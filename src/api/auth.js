import api from './axios';

export function loginApi(payload) {
  return api.post('/api/auth/login', payload);
}

export function logoutApi() {
  return Promise.resolve({ data: { success: true } });
}

export function meApi(token) {
  const headers = token
    ? {
        Authorization: `Bearer ${token}`
      }
    : undefined;

  return api.get('/api/extra/user/detail-login', { headers });
}

export function permissionsApi() {
  return Promise.resolve({ data: { data: { permissions: [] } } });
}

export function tokenApi() {
  return api.post('/api/auth/token');
}

export function userTokenApi() {
  return api.get('/api/extra/getUserToken');
}

export const ownProfileApi = () => api.get('/api/auth/profile');
export const updateOwnProfileApi = payload => api.patch('/api/auth/profile', payload);
export const changeOwnPasswordApi = payload => api.post('/api/auth/profile/password', payload);
export const ownPhotoApi = () => api.get('/api/auth/profile/photo', { responseType: 'blob' });
export function uploadOwnPhotoApi(file) {
  const form = new FormData();
  form.append('photo', file);
  return api.post('/api/auth/profile/photo', form);
}
export const removeOwnPhotoApi = () => api.delete('/api/auth/profile/photo');
