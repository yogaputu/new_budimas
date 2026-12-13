import assert from 'node:assert/strict';
import test from 'node:test';
import { choosePrintOrientation } from '../../src/utils/printOrientation.js';

const { parseHTML } = await import(process.env.PRINT_TEST_DOM_MODULE || 'linkedom');

test('changing orientation regenerates preview and confirms only the selected document', async () => {
  const { document, Event } = parseHTML('<html><body></body></html>');
  globalThis.document = document;
  const createElement = document.createElement.bind(document);
  document.createElement = tag => {
    const element = createElement(tag);
    if (tag === 'dialog') {
      element.showModal = () => { element.open = true; };
    }
    return element;
  };
  const pending = choosePrintOrientation(async orientation => ({
    html: `<html><head></head><body>${orientation}</body></html>`,
    paper: orientation === 'portrait'
      ? { widthInches: 8, heightInches: 11 }
      : { widthInches: 11, heightInches: 8 }
  }));
  const dialog = document.querySelector('dialog');
  const iframe = dialog.querySelector('iframe');
  await Promise.resolve();
  assert.equal(iframe.style.width, '8in');
  dialog.querySelector('[value="portrait"]').removeAttribute('checked');
  dialog.querySelector('[value="landscape"]').setAttribute('checked', '');
  dialog.querySelector('[value="landscape"]').dispatchEvent(new Event('change'));
  assert.equal(dialog.querySelector('[value="print"]').disabled, true);
  await Promise.resolve();
  assert.equal(iframe.style.width, '11in');
  assert.match(iframe.srcdoc, /<body>portrait/);
  dialog.returnValue = 'print';
  dialog.dispatchEvent(new Event('close'));
  const confirmed = await pending;
  assert.match(confirmed.html, /<body>landscape/);
  assert.equal(document.querySelector('dialog'), null);
});
