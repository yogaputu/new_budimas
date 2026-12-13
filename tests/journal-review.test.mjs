import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const path='../src/modules/finance/pages/JournalReviewPage.vue';
const source=readFileSync(new URL(path,import.meta.url),'utf8');
test('Review page has only read-only catalog/context and explicit simulation calls',()=>{
  assert.match(source,/api\.post\('\/api\/akuntansi\/journal-review\/preview'/);
  assert(!/api\.(put|delete|patch)\(/.test(source));
  assert(!/api\.post\('(?!\/api\/akuntansi\/journal-review\/preview')/.test(source));
  assert.match(source,/MODE REVIEW — BELUM DIPOSTING/);
  assert.match(source,/Penjadwalan dan posting otomatis belum diaktifkan/);
});
test('Changed input clears stale output and old assets require explicit opening verification',()=>{
  assert.match(source,/watch\(\(\)=>JSON\.stringify\(form\),\(\)=>\{plan\.value=null;/);
  assert.match(source,/context\.type==='asset'\)form\.opening_accumulated=''/);
  assert.match(source,/first_month_policy:''/);
  assert.match(source,/if\(busy\.value \|\| loading\.value \|\| sourceBlocked\.value\)return/);
});
test('Retired journal review is absent from ERP menus and old bookmarks use the normal journal',()=>{
  const navigation=readFileSync(new URL('../src/shared/constants/navigation.js',import.meta.url),'utf8');
  const router=readFileSync(new URL('../src/app/router/index.js',import.meta.url),'utf8');
  assert.doesNotMatch(navigation,/\/finance\/journal-review/);
  assert.match(router,/path: 'finance\/journal-review', redirect: \{ name: 'finance-journal' \}/);
  assert.doesNotMatch(router,/JournalReviewPage\.vue/);
  for(const file of ['finance/pages/EmployeeAdvancePage.vue','finance/pages/CashierExpensePage.vue','finance/pages/InventoryAssetsPage.vue','stock-opname/pages/StockOpnameListPage.vue']){
    const body=readFileSync(new URL('../src/modules/'+file,import.meta.url),'utf8');
    assert.doesNotMatch(body,/\/finance\/journal-review/);
  }
});
