import api from './axios';

export function uploadSalesOrderImportPreview(formData, config = {}) {
  return api.post('/api/extra/data-import/sales-order/preview', formData, {
    ...config,
    importStep: 'Preview file',
    headers: { 'Content-Type': 'multipart/form-data', ...config.headers }
  });
}

export function getSalesOrderImportBatches(params) {
  return api.get('/api/extra/data-import/sales-order/batches', { params });
}

export function getSalesOrderImportBatch(batchId) {
  return api.get(`/api/extra/data-import/sales-order/batches/${batchId}`);
}

export function processSalesOrderImportBatch(batchId, headerIds) {
  return api.post(`/api/extra/data-import/sales-order/process/${batchId}`, { header_ids: headerIds }, { importStep: 'Impor nota' });
}

export function revalidateSalesOrderImportBatch(batchId, config) {
  return api.post(`/api/extra/data-import/sales-order/revalidate/${batchId}`, undefined, { ...config, importStep: 'Validasi ulang' });
}

export function saveProductExternalMapping(payload) {
  return api.post('/api/extra/data-import/product-mapping', payload);
}

export function saveCustomerExternalMapping(payload) {
  return api.post('/api/extra/data-import/customer-mapping', payload);
}

export function getLegacySyncStatus() {
  return api.get('/api/extra/legacy-sync/status');
}
