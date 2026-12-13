import api from './axios';

export function getDraftTaxInvoices(params) {
  return api.get('/api/pajak/get-draf-list-faktur', { params });
}

export function getFinalTaxInvoices(params) {
  return api.get('/api/pajak/get-final-list-faktur', { params });
}

export function getDraftTaxInvoiceDetail(id) {
  return api.get(`/api/pajak/get-detail-draf-faktur/${id}`);
}

export function exportDraftTaxXml(ids, options = {}) {
  return api.get('/api/pajak/export-xml-draf-pajak', {
    params: {
      id_faktur: ids.join(','),
      format: options.format,
      tanggal_faktur_pajak: options.date || undefined
    },
    responseType: 'blob'
  });
}

export function importDjpExcel(file, company, mode, previewToken) {
  const form = new FormData();
  form.append('file', file);
  form.append('id_perusahaan', company);
  if (previewToken) form.append('preview_token', previewToken);
  return api.post(`/api/pajak/djp-excel/${mode}`, form);
}

export function getTaxInvoicesByFile(noFakturArr) {
  return api.get('/api/pajak/get-faktur-by-file', {
    params: {
      no_faktur_arr: noFakturArr
    }
  });
}

export function addTaxData(payload) {
  return api.post('/api/pajak/add-data-to-pajak', payload);
}

export function getTaxInvoicePdf(invoiceId, metadata = false) {
  return api.get(`/api/pajak/faktur/${invoiceId}/pdf`, metadata
    ? { params: { metadata: '1' } } : { responseType: 'blob' });
}

export function uploadTaxInvoicePdf(invoiceId, file) {
  const form = new FormData();
  form.append('file', file);
  return api.post(`/api/pajak/faktur/${invoiceId}/pdf`, form);
}
