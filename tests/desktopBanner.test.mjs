import test from 'node:test';
import assert from 'node:assert/strict';
import { createDesktopPresenter, showTestBanner, desktopActivityCopy } from '../src/notifications/desktopBanner.js';

test('each supervisor activity has a specific title, explanation and Budimas icon', async()=>{
  for(const event of ['check_in','check_out','sales_order_created']){
    const {state,show}=fixture();await show({data:{notification_id:'103',event_type:event}});
    assert.equal(state.calls[0][0],desktopActivityCopy(event)[0]);
    assert.equal(state.calls[0][1].body,desktopActivityCopy(event)[1]);
    assert.equal(state.calls[0][1].icon,'/assets/branding/20261031/logo-bmm-color-notext.png');
  }
});

function fixture() {
  const state = { owner: true, permission: 'granted', calls: [], stored: new Map(), existing: [] };
  const options = {
    userId: 8, isOwner: () => state.owner, permission: () => state.permission,
    storage: { getItem: k => state.stored.get(k), setItem: (k, v) => state.stored.set(k, v) },
    registration: {
      getNotifications: async () => state.existing,
      showNotification: async (...args) => { state.calls.push(args); },
    },
  };
  return { state, options, show: createDesktopPresenter(options) };
}
const payload = { data: { notification_id: '102', event_type: 'check_in' }, notification: { body: 'Private customer details' } };

test('foreground delivery requests a native banner with generic content; a retry is deduplicated', async () => {
  const { state, show } = fixture();
  assert.equal(await show(payload), true);
  assert.equal(await show(payload), false);
  assert.equal(state.calls.length, 1);
  assert.equal(state.calls[0][1].tag, 'budimas-activity-102');
  assert(!JSON.stringify(state.calls).includes('Private customer'));
});
test('disabled, wrong owner and denied permissions cannot display banners', async () => {
  const { state, show } = fixture();
  state.owner = false; assert.equal(await show(payload), false);
  state.owner = true; state.permission = 'denied'; assert.equal(await show(payload), false);
  assert.equal(state.calls.length, 0);
});
test('unknown events and invalid IDs do not present content', async () => {
  const { state, show } = fixture();
  for (const data of [{ notification_id: '102', event_type: 'other' }, { notification_id: 'x', event_type: 'check_in' }, {}]) {
    assert.equal(await show({ data }), false);
  }
  assert.equal(state.calls.length, 0);
});
test('visible existing background notification is not displayed again', async () => {
  const { state, show } = fixture(); state.existing = [{}];
  await show(payload); assert.equal(state.calls.length, 0);
});
test('logout while obtaining notifications prevents display', async () => {
  const { state, options } = fixture();
  options.registration.getNotifications = async () => { state.owner = false; return []; };
  assert.equal(await createDesktopPresenter(options)(payload), false);
  assert.equal(state.calls.length, 0);
});
test('multiple tabs use one shared lock and persistent delivery receipt', async () => {
  const { state, options } = fixture();
  let tail = Promise.resolve();
  options.locks = { request: (_, work) => { const next = tail.then(work); tail = next; return next; } };
  await Promise.all([createDesktopPresenter(options)(payload), createDesktopPresenter(options)(payload)]);
  assert.equal(state.calls.length, 1);
});
test('display failures remain retryable; storage corruption does not block notification', async () => {
  const { state, options } = fixture(); state.stored.set('budimas.push.presented', '{broken');
  options.registration.showNotification = async () => { throw Error('OS rejected'); };
  await assert.rejects(createDesktopPresenter(options)(payload));
  options.registration.showNotification = async (...args) => { state.calls.push(args); };
  await createDesktopPresenter(options)(payload); assert.equal(state.calls.length, 1);
});
test('explicit test banner uses native API and requires opt-in', async () => {
  const { state, options } = fixture();
  await showTestBanner(options); assert.equal(state.calls[0][0], 'Budimas · Tes banner perangkat');
  state.owner = false; await assert.rejects(showTestBanner(options));
  assert.equal(state.calls.length, 1);
});
