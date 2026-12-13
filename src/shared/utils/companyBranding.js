import { onBeforeUnmount, watch } from 'vue';

const brandAssets = '/assets/branding/20261031';

export const companyBrands = [
  { id: 1, code: 'BMM', shortName: 'Budimas', companyName: 'BUDIMAS MAKMUR MULIA', asset: 'bmm' },
  { id: 2, code: 'TMP', shortName: 'TMP', companyName: 'TIGA MUTIARA PRIMA', asset: 'tmp' }
];

export function companyBrandForName(name) {
  const normalized = String(name ?? '').trim().toUpperCase().replace(/^PT\.?\s+/, '').replace(/\s+/g, ' ');
  return companyBrands.find(({ code, companyName }) => normalized === code || normalized === companyName);
}

export const brandLogo = (brand) => `${brandAssets}/logo-${brand.asset}-color-notext.png`;

export function useCompanyBrandDocument(currentBrand) {
  const savedTitle = document.title;
  const savedIcons = [...document.querySelectorAll('link[rel="icon"]')].map(link => [link, link.getAttribute('href')]);

  watch(currentBrand, ({ title, logos }) => {
    document.title = title;
    const asset = logos.length === 1 ? logos[0].asset : null;
    for (const [link, href] of savedIcons) {
      const variant = link.media.includes('dark') ? 'white' : 'color';
      link.setAttribute('href', asset ? `${brandAssets}/favicon-${asset}-${variant}.ico` : href);
    }
  }, { immediate: true });

  onBeforeUnmount(() => {
    document.title = savedTitle;
    for (const [link, href] of savedIcons) link.setAttribute('href', href);
  });
}

export function erpBrandForUser(user) {
  const roleName = String(user?.jabatan?.nama || user?.user_jabatan_nama || user?.nama_jabatan || '')
    .toLowerCase().replace(/[_-]+/g, ' ').trim().replace(/\s+/g, ' ');
  const roleId = user?.jabatan?.id ?? user?.user_jabatan_id ?? user?.id_jabatan;
  // The ERP also recognizes position 2 on legacy databases.
  if (Number(roleId) === 2 || roleName === 'super user' || roleName === 'superuser') {
    return { name: 'BMM & TMP', logos: companyBrands };
  }

  const companyName = String(user?.perusahaan?.nama || user?.nama_perusahaan || '').trim();
  const companyId = user?.perusahaan?.id ?? user?.id_perusahaan;
  const brand = companyName
    ? companyBrandForName(companyName)
    : companyBrands.find(({ id }) => id === Number(companyId));

  return brand ? { name: brand.shortName, logos: [brand] } : { name: companyName || 'ERP', logos: [] };
}

