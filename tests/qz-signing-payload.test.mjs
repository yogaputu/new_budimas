import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serializeQzSigningPayload } from '../src/utils/qzSigningPayload.js';

test('QZ signature preimage preserves the exact call, params, and timestamp fields', () => {
  const message = {
    call: 'printers.find',
    params: {},
    timestamp: 1730000000000,
    uid: 'ignored-by-QZ-signing'
  };
  const payload = serializeQzSigningPayload(message);
  assert.equal(payload, '{"call":"printers.find","params":{},"timestamp":1730000000000}');
  assert.equal(createHash('sha256').update(payload).digest('hex').length, 64);
});

test('QZ signature preimage assigns a timestamp when QZ has not yet done so', () => {
  const payload = serializeQzSigningPayload({ call: 'printers.find', params: {} });
  assert.match(payload, /^\{"call":"printers\.find","params":\{\},"timestamp":\d+\}$/);
});

test('QZ signature preimage omits promise fields like the QZ connector serializer', () => {
  const payload = serializeQzSigningPayload({
    call: 'print',
    params: { options: { copies: 1, promise: 'ignored' } },
    timestamp: 1730000000000
  });
  assert.equal(payload, '{"call":"print","params":{"options":{"copies":1}},"timestamp":1730000000000}');
});
