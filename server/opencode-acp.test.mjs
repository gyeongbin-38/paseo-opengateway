import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openCodeConfig } from './catalog.mjs';
import { startOpenGatewayProxy } from './gateway-proxy.mjs';

import { findOpenCode } from './setup.mjs';
const executable = findOpenCode(process.env, existsSync, true) ?? join(process.env.APPDATA || '', 'npm', 'node_modules', 'opencode-ai', 'bin', 'opencode.exe');
test('OpenCode ACP advertises and selects the exact OpenGateway model without inference', { skip: !existsSync(executable), timeout: 180000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'opengateway-acp-test-'));
  const upstreamAuthorizations = [];
  const upstream = createServer((request, response) => {
    upstreamAuthorizations.push([request.method, request.url, request.headers.authorization]);
    response.writeHead(200, { 'content-type': 'application/json' });
    if (request.url === '/v1/models') response.end(JSON.stringify({ data: [] }));
    else response.end(JSON.stringify({ object: 'chat.completion', choices: [] }));
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  const upstreamPort = upstream.address().port;
  const proxy = await startOpenGatewayProxy({
    key: 'not-a-real-key-no-inference',
    upstream: `http://127.0.0.1:${upstreamPort}/v1`,
  });
  const model = 'opengateway/fixture/model';
  const config = openCodeConfig([{ id: 'fixture/model', context: 128000 }], {
    baseURL: proxy.baseUrl,
    apiKeyVariable: 'OPENGATEWAY_PROXY_KEY',
  });
  assert.ok(!config.includes('not-a-real-key-no-inference'));
  const childEnv = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/API_KEY|TOKEN|SECRET/i.test(name))),
    XDG_CONFIG_HOME: join(directory, 'config'), XDG_DATA_HOME: join(directory, 'data'),
    XDG_CACHE_HOME: join(directory, 'cache'), XDG_STATE_HOME: join(directory, 'state'),
    OPENGATEWAY_PROXY_KEY: proxy.token,
    OPENCODE_CONFIG_CONTENT: config,
  };
  assert.equal(childEnv.OPENGATEWAY_API_KEY, undefined);
  const child = spawn(executable, ['acp'], { cwd: directory, windowsHide: true, stdio: ['pipe','pipe','pipe'], env: childEnv });
  const pending = new Map();
  let buffer = '';
  let sequence = 0;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffer += chunk;
    while (buffer.includes('\n')) {
      const end = buffer.indexOf('\n');
      const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
      let frame;
      try { frame = JSON.parse(line); } catch { continue; }
      if (pending.has(frame.id)) { pending.get(frame.id)(frame); pending.delete(frame.id); }
    }
  });
  child.stderr.resume();
  const call = (method, params) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`ACP ${method} timed out`)); }, 90000);
    pending.set(id, frame => { clearTimeout(timer); frame.error ? reject(new Error(`ACP ${method} failed: ${frame.error.message}`)) : resolve(frame.result); });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  try {
    await call('initialize', { protocolVersion: 1, clientInfo: { name: 'gateway-test', version: '1' }, clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: true } });
    const session = await call('session/new', { cwd: directory, mcpServers: [] });
    assert.ok(session.sessionId);
    const advertised = JSON.stringify(session);
    assert.ok(advertised.includes(model), 'ACP catalog must preserve the provider and creator prefixes');
    await call('session/set_model', { sessionId: session.sessionId, modelId: model });
    for (const [_method, _url, authorization] of upstreamAuthorizations) {
      assert.equal(authorization, 'Bearer not-a-real-key-no-inference');
    }
  } finally {
    child.stdin.end();
    child.kill();
    await new Promise(resolve => { if (child.exitCode !== null) resolve(); else { child.once('exit', resolve); setTimeout(resolve, 5000); } });
    await proxy.close();
    upstream.closeAllConnections?.();
    await new Promise(resolve => upstream.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
