import api from './axios';
export const createSalesProfile = payload => api.post('/api/master/sales-onboarding', payload);
export const updateSalesProfile = (id, payload) => api.put(`/api/master/sales-onboarding/${id}`, payload);
export const deleteSalesProfile = id => api.delete(`/api/master/sales-onboarding/${id}`);
export const getAvailableSalesUsers = () => api.get('/api/master/sales-onboarding/available-users');
export const getSalesForAccount = () => api.get('/api/master/sales-onboarding/pending-accounts');
export const createAccountFromSales = (id, payload) => api.post(`/api/master/sales-onboarding/${id}/account`, payload);
