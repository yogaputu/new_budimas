import test from 'node:test';
import assert from 'node:assert/strict';
import {validateAssetPosting} from '../src/modules/finance/assetPosting.js';
const form={depreciation_method:'straight_line',kategori_asset:'Peralatan IT',acquisition_date:'2026-10-30'};
const posting={useful_months:48,ready_date:'2026-10-30',first_month_policy:'DAILY_PRORATA'};
const categories=[{value:'Peralatan IT'}];
test('asset creation validates explicit commercial months, not fiscal group alone',()=>{
  for(const v of ['',null,true,'1.5',0,1201])assert.match(validateAssetPosting(form,{...posting,useful_months:v},categories,'2026-10-30'),/1–1200/);
  assert.equal(validateAssetPosting(form,posting,categories,'2026-10-30'),'');
});
test('asset method, category and first month policy cannot silently default',()=>{
  assert.match(validateAssetPosting({...form,depreciation_method:'declining_balance'},posting,categories,'2026-10-30'),/garis lurus/);
  assert.match(validateAssetPosting({...form,kategori_asset:'IT'},posting,categories,'2026-10-30'),/kategori/);
  assert.match(validateAssetPosting(form,{...posting,first_month_policy:''},categories,'2026-10-30'),/kebijakan/);
});
