import { canProgramAction } from './programPermissions.js';

const views = {
  submission: {
    title: 'Ajukan Klaim Promo', resource: 'm.promo.jk', actions: ['view', 'create'],
    description: 'Ajukan klaim dari realisasi Promo All-in yang sudah selesai. Jenis klaim menggunakan on-discount.'
  },
  list: {
    title: 'Daftar Klaim Promo', resource: 'm.promo.dk', actions: ['view'],
    description: 'Lihat seluruh pengajuan klaim promo, status keputusan, dan rincian dokumennya.'
  },
  approval: {
    title: 'Approval Promo Klaim', resource: 'm.promo.ap', actions: ['view', 'approve'],
    description: 'Tinjau pengajuan yang menunggu keputusan, lalu setujui atau tolak sesuai hak akses.'
  }
};

export function promoClaimView(mode) {
  return views[mode] || views.list;
}

export function programViewMode(kind, mode, legacy) {
  if (kind === 'kasbon') return mode === 'approval' || legacy === 'kasbonApproval' ? 'approval' : 'submission';
  if (kind !== 'promo') return 'manage';
  if (Object.hasOwn(views, mode)) return mode;
  return ({ promoCreate: 'submission', promoApproval: 'approval', promo: 'list' })[legacy] || 'list';
}

export function canPromoClaimAction(auth, mode, action) {
  const view = promoClaimView(mode);
  if (!view.actions.includes(action) || !auth || typeof auth.hasPermission !== 'function') return false;
  const granular = Array.isArray(auth.permissions) && auth.permissions.some(p => p === '*' || String(p).startsWith('m.'));
  return granular ? auth.hasPermission(`${view.resource}.${action}`) : canProgramAction(auth, 'promo', action);
}

export function promoDocumentState(mode, selectedState = '') {
  return mode === 'approval' ? 'SUBMITTED' : selectedState;
}

export function filterPromoDocuments(rows, mode, filters = {}) {
  const state = promoDocumentState(mode, filters.status);
  const search = String(filters.search || '').trim().toLowerCase();
  return rows.filter(row => (!state || (row.state || row.status) === state) &&
    (!search || [row.number, row.principal_name, row.program_name, row.program_number, row.note].join(' ').toLowerCase().includes(search)));
}

export function filterPromoSources(rows, filters = {}) {
  const search = String(filters.search || '').trim().toLowerCase();
  return rows.filter(row => (!search || [row.kode_promo, row.nama_promo, row.principal_name].join(' ').toLowerCase().includes(search)) &&
    (!filters.from || !row.periode_selesai || String(row.periode_selesai).slice(0,10) >= filters.from) &&
    (!filters.to || !row.periode_mulai || String(row.periode_mulai).slice(0,10) <= filters.to));
}
