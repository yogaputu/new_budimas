export function validateAssetPosting(form, posting, categories, today) {
  if (form.depreciation_method !== 'straight_line') return 'Posting aset baru menggunakan metode garis lurus.';
  if (!categories.some(c=>c.value===form.kategori_asset)) return 'Pilih kategori aset yang sudah memiliki pemetaan akun lengkap.';
  if (!/^\d+$/.test(String(posting.useful_months)) || Number(posting.useful_months)<1 || Number(posting.useful_months)>1200) return 'Isi masa manfaat komersial antara 1–1200 bulan.';
  if (!['FULL_MONTH','DAILY_PRORATA'].includes(posting.first_month_policy)) return 'Pilih kebijakan penyusutan bulan pertama.';
  if (!posting.ready_date || !form.acquisition_date || posting.ready_date<form.acquisition_date || form.acquisition_date>today) return 'Tanggal siap pakai harus sejak tanggal perolehan; perolehan tidak boleh di masa depan.';
  if (posting.ready_date.slice(0,7)<today.slice(0,7)) return 'Aset sebelum bulan aktivasi memerlukan saldo awal terverifikasi; tidak dijurnal otomatis.';
  return '';
}
