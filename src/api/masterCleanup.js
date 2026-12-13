import api from './axios';

export const previewMasterCleanup = (kind, id, replacementId, deleteProducts, deletePrincipalLinks) =>
  api.get(`/api/base/${kind}/cleanup/preview`, {
    params: {
      id, replacement_id: replacementId || undefined, delete_products: deleteProducts ? 1 : undefined,
      delete_principal_links: deletePrincipalLinks ? 1 : undefined
    }
  });

export const executeMasterCleanup = (kind, payload) =>
  api.post(`/api/base/${kind}/cleanup`, payload);
