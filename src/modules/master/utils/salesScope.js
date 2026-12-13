import { getRowBranchIds, getRowCompanyIds } from '@/utils/accessScope';

export const scopeIds = values => [...new Set((Array.isArray(values) ? values : String(values || '').split(',')).map(String).map(v => v.trim()).filter(Boolean))];

export function branchInCompanies(branch, companies, companyIds) {
  return companyIds.some(id => getRowCompanyIds(branch).includes(String(id)) || companies.some(company => String(company.id) === String(id) && getRowBranchIds(company).includes(String(branch.id))));
}

export function salesScopePayload(form, companies, branches, principals = []) {
  const companyIds = scopeIds(form.company_ids), branchIds = scopeIds(form.branch_ids);
  if (!companyIds.length || !branchIds.length) throw new Error('Pilih perusahaan dan cabang penugasan Sales.');
  const pairs = companyIds.flatMap(company => branches.filter(branch => branchIds.includes(String(branch.id)) && branchInCompanies(branch, companies, [company])).map(branch => [company, String(branch.id)]));
  if (companyIds.some(id => !pairs.some(([co]) => co === id)) || branchIds.some(id => !pairs.some(([,branch]) => branch === id))) throw new Error('Setiap perusahaan dan cabang harus saling terhubung dalam penugasan yang dipilih.');
  const principal = principals.find(item => String(item.id) === String(form.id_principal));
  const eligible = principal ? pairs.filter(([co, branch]) => getRowCompanyIds(principal).includes(co) && (!getRowBranchIds(principal).length || getRowBranchIds(principal).includes(branch))) : pairs;
  if (!eligible.length) throw new Error('Principal utama tidak tersedia pada penugasan yang dipilih.');
  const primary = eligible.find(([co, branch]) => co === String(form.id_perusahaan) && branch === String(form.id_cabang)) || eligible[0];
  return { id_perusahaan: primary[0], id_cabang: primary[1], id_perusahaan_list: companyIds, id_cabang_list: branchIds };
}
