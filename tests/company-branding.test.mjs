import assert from 'node:assert/strict';
import { test } from 'node:test';
import { erpBrandForUser } from '../src/shared/utils/companyBranding.js';

const logoCodes = user => erpBrandForUser(user).logos.map(({ code }) => code);

test('ERP branding uses the primary company even for a multi-company account', () => {
  assert.deepEqual(logoCodes({ perusahaan: { id: 2, nama: 'PT. Tiga Mutiara Prima' }, perusahaan_ids: ['1', '2'] }), ['TMP']);
  assert.deepEqual(logoCodes({ id_perusahaan: 1 }), ['BMM']);
  assert.deepEqual(erpBrandForUser({ id_perusahaan: 3, nama_perusahaan: 'PT Merpati Putih Mulia' }), {
    name: 'PT Merpati Putih Mulia', logos: []
  });
});

test('ERP branding gives both logos to the Super User position', () => {
  assert.deepEqual(logoCodes({ id_perusahaan: 2, jabatan: { id: 99, nama: 'SUPER USER' } }), ['BMM', 'TMP']);
  assert.deepEqual(logoCodes({ id_perusahaan: 1, id_jabatan: '2' }), ['BMM', 'TMP']);
  assert.deepEqual(logoCodes({ id_perusahaan: 2, nama: 'Super User', nama_jabatan: 'Staf' }), ['TMP']);
});
