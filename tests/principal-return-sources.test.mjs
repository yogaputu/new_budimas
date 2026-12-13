import test from 'node:test';
import assert from 'node:assert/strict';
import { groupedReturnSources } from '../src/modules/purchase/returnSources.js';

test('grouped receipt preserves original ledger IDs and UOM details', () => {
  const rows=[{receipt_key:'receipt:1118',purchase_order_ids:[1440],items:[{id:1},{id:2},{id:3}]}];
  assert.deepEqual(groupedReturnSources({rows,group_by:'receipt',has_more:true}),{rows,has_more:true});
});
test('empty grouped response is a valid search result', () => {
  assert.deepEqual(groupedReturnSources({rows:[],group_by:'receipt'}),{rows:[],has_more:false});
});
test('old flat or malformed response fails before rendering', () => {
  for (const value of [null,{}, {rows:[]}, {rows:[{id:1}],group_by:'receipt'},
    {rows:[{receipt_key:'r',purchase_order_ids:null,items:[]}],group_by:'receipt'}]) {
    assert.throws(()=>groupedReturnSources(value),/Format penerimaan PO belum sesuai/);
  }
});
