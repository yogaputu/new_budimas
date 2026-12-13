import api from './axios';

export function getWmsQuarantineTargetPallets(id,params) {
  return api.get(`/api/quarantine/quarantine/${encodeURIComponent(id)}/target-pallets`,{params});
}
