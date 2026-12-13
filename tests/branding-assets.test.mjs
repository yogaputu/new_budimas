import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root = fileURLToPath(new URL('../', import.meta.url));
const workspace = path.dirname(root.replace(/\/$/, ''));
const assets = path.join(root, 'public/assets/branding/20261031');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function exists(file) { try { await fs.access(file); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; } }
function dimensions(bytes) {
  if (bytes.subarray(1,4).toString() === 'PNG') return {width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};
  assert.equal(bytes.subarray(8,12).toString(),'WEBP');
  for(let pos=12;pos+8<=bytes.length;) {
    const kind=bytes.subarray(pos,pos+4).toString(),size=bytes.readUInt32LE(pos+4);
    if(kind==='VP8X')return {width:bytes.readUIntLE(pos+12,3)+1,height:bytes.readUIntLE(pos+15,3)+1};
    if(kind==='VP8L') {assert.equal(bytes[pos+8],0x2f);const bits=bytes.readUInt32LE(pos+9);return {width:(bits&0x3fff)+1,height:((bits>>>14)&0x3fff)+1};}
    pos+=8+size+(size%2);
  }
  throw new Error('Expected PNG or generated lossless WebP');
}

test('all packaged branding files match the recorded generated/source checksums', async () => {
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'docs/branding-20261031/asset-manifest.json')));
  for (const asset of manifest.outputs) {
    const local=asset.file.startsWith('new_budimas/')?path.join(root,asset.file.slice('new_budimas/'.length)):path.join(workspace,asset.file);
    // The ERP-only checkout need not contain the three sibling Android repos.
    if(!asset.file.startsWith('new_budimas/')&&!await exists(local))continue;
    assert.equal(sha(await fs.readFile(local)), asset.sha256, asset.file);
  }
  assert.equal(manifest.source_artwork_unchanged, true);
});
test('incorrect TMP full white wordmark is held for review, not shipped', async () => {
  await assert.rejects(fs.access(path.join(assets, 'logo-tmp-white.png')));
  assert((await fs.readFile(path.join(assets, 'logo-tmp-color.png'))).length > 80000);
  for (const brand of ['bmm', 'tmp']) for (const tone of ['color', 'white']) {
    const ico = await fs.readFile(path.join(assets, `favicon-${brand}-${tone}.ico`));
    assert.equal(ico.readUInt16LE(0), 0); assert.equal(ico.readUInt16LE(2), 1);
    assert(ico.readUInt16LE(4) > 0);
  }
});
for (const [project, res, ext] of [['budimas-mobile','android/app/src/main/res','webp'], ['wms_android','app/src/main/res','png'], ['driver_helper_mobile','app/src/main/res','png']]) {
  test(`${project}: five raster densities and adaptive resources resolve correctly`, {skip:!await exists(path.join(workspace,project,res))}, async () => {
    const resources = path.join(workspace, project, res);
    for (const [density, scale] of [['mdpi',1], ['hdpi',1.5], ['xhdpi',2], ['xxhdpi',3], ['xxxhdpi',4]]) {
      for (const name of ['ic_launcher', 'ic_launcher_round', 'ic_launcher_foreground']) {
        const file = path.join(resources, `mipmap-${density}/${name}.${ext}`);
        const metadata = dimensions(await fs.readFile(file));
        assert.equal(metadata.width, Math.round((name.endsWith('foreground') ? 108 : 48)*scale));
        assert.equal(metadata.width, metadata.height);
      }
    }
    for (const name of ['ic_launcher', 'ic_launcher_round']) {
      const xml = await fs.readFile(path.join(resources, `mipmap-anydpi-v26/${name}.xml`),'utf8');
      assert(xml.includes('@color/ic_launcher_background')); assert(xml.includes('@mipmap/ic_launcher_foreground'));
    }
  });
}
test('native branding does not require renaming application IDs', async () => {
  for (const [project,file,id] of [['budimas-mobile','android/app/build.gradle','com.budimas.app'],['wms_android','app/build.gradle','com.budimas.wms'],['driver_helper_mobile','app/build.gradle','com.budimas.driverhelper']]) {
    if(!await exists(path.join(workspace,project,file)))continue;
    assert((await fs.readFile(path.join(workspace, project, file),'utf8')).includes(`"${id}"`));
  }
});
