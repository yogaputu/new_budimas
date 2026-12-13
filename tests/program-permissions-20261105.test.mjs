import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { canProgramAction, programPermissions } from '../src/modules/finance/utils/programPermissions.js';

const auth = grants => ({
  permissions: grants,
  hasPermission: permission => grants.includes('*') || grants.includes(permission)
});

for (const [kind, menus] of [['kasbon', ['ak', 'kk']], ['promo', ['jk', 'dk']]]) {
  for (const menu of menus) test(`${kind}: checked ${menu} create/edit stay independent`, () => {
    for (const grant of ['view', 'create', 'update']) {
      const user = auth([`m.promo.${menu}.${grant}`]);
      for (const action of ['view', 'create', 'update', 'approve', 'disburse', 'settle']) {
        assert.equal(canProgramAction(user, kind, action), action === grant, `${grant} must not imply ${action}`);
      }
    }
  });
}

test('program grants never cross unrelated workflows', () => {
  assert.equal(canProgramAction(auth(['m.promo.ak.create']), 'promo', 'create'), false);
  assert.equal(canProgramAction(auth(['m.promo.jk.create']), 'kasbon', 'create'), false);
  assert.equal(canProgramAction(auth(['purchase.principal-claims.create']), 'kasbon', 'create'), false);
  assert.equal(canProgramAction(auth(['m.promo.ak.update']), 'claims', 'update'), false);
});

test('approval, payout, settlement and legacy action grants remain explicit', () => {
  assert.equal(canProgramAction(auth(['m.supervisor-sales.kb.approve']), 'kasbon', 'approve'), true);
  assert.equal(canProgramAction(auth(['m.supervisor-sales.kb.view']), 'kasbon', 'approve'), false);
  assert.equal(canProgramAction(auth(['m.promo.ap.approve']), 'promo', 'approve'), true);
  assert.equal(canProgramAction(auth(['finance.cashier-expenses.approve']), 'kasbon', 'disburse'), true);
  assert.equal(canProgramAction(auth(['m.purchase.kpr.approve']), 'claims', 'settle'), true);
  assert.equal(canProgramAction(auth(['promo.kasbon.create']), 'kasbon', 'create'), true);
  assert.equal(canProgramAction(auth(['distribution.orders.create']), 'kasbon', 'create'), true);
  assert.equal(canProgramAction(auth(['*']), 'kasbon', 'create'), true);
  assert.equal(canProgramAction(auth(['*']), 'unknown', 'create'), false);
});

test('legacy broad action does not enable a button when granular menu rights are active', () => {
  const user = auth(['m.promo.ak.view', 'distribution.orders.create']);
  assert.equal(canProgramAction(user, 'kasbon', 'create'), false);
});

test('API and frontend action lists agree exactly', () => {
  const result = spawnSync('python3', ['-c', "import json,runpy; print(json.dumps(runpy.run_path('/Users/macairm2/www/API/apps/lib/program_permissions.py')['PROGRAM_PERMISSIONS']))"], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(programPermissions, JSON.parse(result.stdout));
});
