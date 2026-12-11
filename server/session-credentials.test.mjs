import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withSessionCredentials } from './session-credentials.mjs';

test('new sessions use current broker credentials and cannot override controlled env', async () => {
  let token = 'first-broker-token-fixture';
  const sent = [];
  const connection = withSessionCredentials({ send: async input => sent.push(input) }, async () => {
    if (!token) throw new Error('deleted');
    return {
      models: [{ id: 'vendor/model' }],
      env: {
        OPENGATEWAY_PROXY_KEY: token,
        OPENCODE_CONFIG_CONTENT: `config-for-${token}`,
      },
    };
  });
  const input = { type: 'session.open', config: { model: 'opengateway/vendor/model', env: {
    EXISTING: 'yes',
    OPENGATEWAY_API_KEY: 'caller-controlled-direct-key-fixture',
    opengateway_proxy_key: 'caller-controlled-proxy-token-fixture',
    OPENCODE_CONFIG_CONTENT: 'caller-controlled-config-fixture',
  } } };
  await connection.send(input);
  assert.equal(sent[0].config.env.OPENGATEWAY_PROXY_KEY, 'first-broker-token-fixture');
  assert.equal(sent[0].config.env.OPENCODE_CONFIG_CONTENT, 'config-for-first-broker-token-fixture');
  assert.equal(sent[0].config.env.OPENGATEWAY_API_KEY, undefined);
  assert.equal(sent[0].config.env.opengateway_proxy_key, undefined);
  assert.equal(sent[0].config.env.EXISTING, 'yes');
  assert.equal(sent[0].config.model, 'opengateway/vendor/model');
  assert.equal(input.config.env.OPENGATEWAY_PROXY_KEY, undefined);
  token = 'replacement-broker-token-fixture';
  await connection.send(input);
  assert.equal(sent[1].config.env.OPENGATEWAY_PROXY_KEY, 'replacement-broker-token-fixture');
  assert.equal(sent[1].config.env.OPENCODE_CONFIG_CONTENT, 'config-for-replacement-broker-token-fixture');
  token = null;
  await assert.rejects(connection.send(input), /deleted/);
  assert.equal(sent.length, 2);
});

test('a model outside the gateway catalog is rejected before dispatch', async () => {
  let sent = false;
  const connection = withSessionCredentials({ send: async () => { sent = true; } }, async () => ({
    models: [{ id: 'vendor/model' }],
    env: { OPENGATEWAY_PROXY_KEY: 'fixture', OPENCODE_CONFIG_CONTENT: '{}' },
  }));
  await assert.rejects(connection.send({ type: 'session.open', config: { model: 'other/model', env: {} } }));
  assert.equal(sent, false);
});
