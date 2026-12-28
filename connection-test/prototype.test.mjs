import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createPrototype, makeTestCredentials, startLocalPrototype } from './prototype.mjs';
import { packSyncData, validSyncRecords, unpackSyncData } from '../public/sync-data.js';

const credentials = makeTestCredentials();
let server, url, nextId = 0;
before(async () => ({ server, url } = await startLocalPrototype(credentials)));
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); });
function message(method, params = {}) {
  return { jsonrpc: '2.0', id: ++nextId, method, params };
}
async function request(payload, actor = 'Nova', extra = {}) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
      ...(actor ? { Authorization: 'Bearer ' + (credentials[actor] ?? actor) } : {}), ...extra,
    },
    body: JSON.stringify(payload),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}
const call = (name, args, actor = 'Nova') => request(message('tools/call', { name, arguments: args }), actor);
const result = response => {
  assert.equal(response.status, 200);
  assert.equal(response.body.error, undefined);
  return response.body.result.structuredContent;
};

test('requires distinct random credentials, with no insecure default', () => {
  assert.throws(() => createPrototype({}));
  assert.throws(() => createPrototype({ Nova: credentials.Nova, Roxy: credentials.Nova }));
});
test('rejects unauthenticated and wrong-credential access before listing or writing', async () => {
  assert.equal((await request(message('tools/list'), null)).status, 401);
  assert.equal((await call('add_sample_inbox_item', { sampleId: 'demo-follow-up' }, 'f'.repeat(64))).status, 401);
});
test('initializes the MCP-shaped protocol and discovers four narrow tools', async () => {
  const initialized = await request(message('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'local-test', version: '1' } }));
  assert.equal(initialized.body.result.protocolVersion, '2025-11-25');
  const list = await request(message('tools/list'));
  assert.deepEqual(list.body.result.tools.map(t => t.name), [
    'search_sample_tasks', 'read_sample_task', 'add_sample_inbox_item', 'list_sample_inbox',
  ]);
  assert.equal(list.body.result.tools[2].annotations.idempotentHint, true);
  assert.equal((await request({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
});
test('both simulated assistant identities can search and read the same dummy records', async () => {
  const tasks = result(await call('search_sample_tasks', { query: 'PROPERTY' }, 'Nova')).tasks;
  assert.equal(tasks.length, 1);
  assert.equal(result(await call('read_sample_task', { id: tasks[0].id }, 'Roxy')).task.title, tasks[0].title);
  assert.equal(result(await call('search_sample_tasks', { query: 'nonexistent' })).tasks.length, 0);
});
test('blocks arbitrary record IDs, free-form inbox content, and identity spoofing', async () => {
  for (const [name, args] of [
    ['read_sample_task', { id: 'real-task-id' }],
    ['add_sample_inbox_item', { sampleId: 'demo-follow-up', submittedBy: 'Roxy' }],
    ['add_sample_inbox_item', { sampleId: 'not-an-approved-fixture' }],
    ['add_sample_inbox_item', { sampleId: '__proto__' }],
    ['add_sample_inbox_item', { title: 'arbitrary text' }],
    ['delete_task', {}],
  ]) assert.equal((await call(name, args)).body.error.code, -32602);
  const noId = await request({ jsonrpc: '2.0', method: 'tools/call', params: { name: 'add_sample_inbox_item', arguments: { sampleId: 'demo-follow-up' } } });
  assert.equal(noId.status, 202);
  assert.deepEqual(result(await call('list_sample_inbox', {})).items, []);
});
test('one assistant adds one dummy item and the other sees its true source', async () => {
  const added = result(await call('add_sample_inbox_item', { sampleId: 'demo-follow-up' }, 'Nova'));
  assert.equal(added.status, 'created');
  assert.equal(added.item.submittedBy, 'Nova');
  const seen = result(await call('list_sample_inbox', {}, 'Roxy')).items;
  assert.deepEqual(seen, [added.item]);
});
test('retries and cross-assistant submissions of the same sample are deduplicated', async () => {
  const responses = await Promise.all(['Nova','Roxy','Nova','Roxy'].map(actor =>
    call('add_sample_inbox_item', { sampleId: 'demo-follow-up' }, actor)));
  for (const r of responses) {
    assert.equal(result(r).status, 'duplicate');
    assert.equal(result(r).item.submittedBy, 'Nova');
  }
  assert.equal(result(await call('list_sample_inbox', {})).items.length, 1);
});
test('simultaneous first submissions create exactly one record and retain original source', async () => {
  const responses = await Promise.all(['Roxy','Nova','Roxy','Nova'].map(actor =>
    call('add_sample_inbox_item', { sampleId: 'demo-personal' }, actor)));
  const items = responses.map(result);
  assert.equal(items.filter(x => x.status === 'created').length, 1);
  assert.equal(new Set(items.map(x => x.item.submittedBy)).size, 1);
  assert.equal(result(await call('list_sample_inbox', {})).items.length, 2);
});
test('real Tiny sync serializer validates and round-trips the synthetic inbox shape without real data', async () => {
  const items = result(await call('list_sample_inbox', {})).items;
  const records = packSyncData({}, items);
  assert.equal(validSyncRecords(records), true);
  assert.deepEqual(unpackSyncData(records, {}).inbox.map(i => i.id).sort(), items.map(i => i.id).sort());
  assert.deepEqual(unpackSyncData(records, {}).inbox.map(i => i.submittedBy).sort(), items.map(i => i.submittedBy).sort());
});
test('rejects cross-origin calls, unsupported protocol versions, oversized data and URL credentials', async () => {
  assert.equal((await request(message('tools/list'), 'Nova', { Origin: 'https://untrusted.example' })).status, 403);
  assert.equal((await request(message('tools/list'), 'Nova', { 'MCP-Protocol-Version': 'invalid' })).status, 400);
  assert.equal((await request(message('tools/call', { name: 'search_sample_tasks', arguments: { query: 'x'.repeat(9000) } }))).status, 413);
  assert.equal((await fetch(url + '?token=invalid')).status, 404);
});
test('notifications cannot write and protocol errors do not reveal data', async () => {
  const notification = await request({ jsonrpc: '2.0', method: 'tools/call', params: { name: 'add_sample_inbox_item', arguments: { sampleId: 'demo-follow-up' } } });
  assert.equal(notification.status, 202);
  assert.equal((await request(message('not/a/method'))).body.error.code, -32601);
  assert.equal(result(await call('list_sample_inbox', {})).items.length, 2);
});
