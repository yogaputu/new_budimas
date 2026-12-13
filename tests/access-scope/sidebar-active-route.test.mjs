import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
const source=fs.readFileSync('src/app/layouts/MainLayout.vue','utf8');
const body=source.slice(source.indexOf('function itemIsActive('),source.indexOf('function shouldShowChildren('));
const flattenItems=items=>items.flatMap(item=>[item,...flattenItems(item.children||[])]);
const sections=[{items:[{to:'/reports/route-customers'}]},{items:[{to:'/reports'},{to:'/reports/sales'}]}];
function active(path){return new Function('route','permittedSections','flattenItems',body+'; return itemIsActive;')({path},{value:sections},flattenItems)}
test('most-specific menu wins across groups, including nested detail paths',()=>{
 for(const path of ['/reports/route-customers','/reports/route-customers/123']) {
  const check=active(path);assert.equal(check(sections[0],sections[0].items[0]),true);assert.equal(check(sections[1],sections[1].items[0]),false);
 }
 assert.equal(active('/reports')(sections[1],sections[1].items[0]),true);
 assert.equal(active('/reports/sales/123')(sections[1],sections[1].items[1]),true);
 assert.equal(active('/reports/sales/123')(sections[1],sections[1].items[0]),false);
 assert.equal(active('/reports-other')(sections[1],sections[1].items[0]),false);
});
