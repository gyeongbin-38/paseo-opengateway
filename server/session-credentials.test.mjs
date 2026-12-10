import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withSessionCredentials } from './session-credentials.mjs';

test('new sessions use the current key and preserve the exact nested model ID', async () => {
  let key = 'first-fixture';
  const sent = [];
  const connection = withSessionCredentials({ send: async input => sent.push(input) }, async () => {
    if (!key) throw new Error('deleted');
    return { key, models: [{ id: 'vendor/model' }], config: '{}' };
  });
  const input = { type: 'session.open', config: { model: 'opengateway/vendor/model', env: { EXISTING: 'yes' } } };
  await connection.send(input);
  assert.equal(sent[0].config.env.OPENGATEWAY_API_KEY, 'first-fixture');
  assert.equal(sent[0].config.model, 'opengateway/vendor/model');
  assert.equal(input.config.env.OPENGATEWAY_API_KEY, undefined);
  key = 'replacement-fixture';
  await connection.send(input);
  assert.equal(sent[1].config.env.OPENGATEWAY_API_KEY, 'replacement-fixture');
  key = null;
  await assert.rejects(connection.send(input), /deleted/);
  assert.equal(sent.length, 2);
});
test('a model outside the gateway catalog is rejected before dispatch', async () => {
  let sent = false;
  const connection = withSessionCredentials({ send: async () => { sent = true; } }, async () => ({ key: 'fixture', models: [{ id: 'vendor/model' }], config: '{}' }));
  await assert.rejects(connection.send({ type: 'session.open', config: { model: 'other/model', env: {} } }));
  assert.equal(sent, false);
});
