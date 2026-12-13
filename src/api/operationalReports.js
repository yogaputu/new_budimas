import api from './axios';
export const getReportOptions = () => api.get('/api/extra/operational-reports/options');
export const getOperationalReport = (kind, params, signal) => api.get(`/api/extra/operational-reports/${kind}`, { params, signal });
export const exportOperationalReport = (kind, params, signal) => api.get(`/api/extra/operational-reports/${kind}`, { params: { ...params, format: 'csv' }, responseType: 'blob', signal });
