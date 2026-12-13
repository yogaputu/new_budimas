import test from 'node:test';
import assert from 'node:assert/strict';
import { depositGroup, saveAttempt } from '../src/modules/sales-canvas/utils/canvasWorkflow.js';

test('unchanged save retry keeps nonce; changed payload starts another attempt', () => {
  const previous = saveAttempt(null, { payment_ids: [1], reference: 'ABC' });
  assert.equal(saveAttempt(previous, { payment_ids: [1], reference: 'ABC' }).id, previous.id);
  assert.notEqual(saveAttempt(previous, { payment_ids: [2], reference: 'ABC' }).id, previous.id);
});
test('deposit grouping cannot mix source/sales/principal/company/branch', () => {
  const row = { id_sales: 1, id_perusahaan: 1, id_cabang: 5, id_principal: 11, kind: 'CASH' };
  assert.equal(depositGroup([]), false);
  assert.equal(depositGroup([row, { ...row }]), true);
  for (const key of Object.keys(row)) assert.equal(depositGroup([row, { ...row, [key]: 'OTHER' }]), false);
});
