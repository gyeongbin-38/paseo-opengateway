import { test } from 'node:test';
import assert from 'node:assert/strict';
import { delimiter, join, resolve } from 'node:path';
import { findOpenCode, verifyAndSave } from './setup.mjs';

test('PATH discovery supports quoted WinGet paths and ignores relative entries', () => {
  const dir = resolve('Program Files', 'WinGet');
  const executable = join(dir, process.platform === 'win32' ? 'opencode.exe' : 'opencode');
  const Path = ['', '.', 'relative', '"' + dir + '"'].join(delimiter);
  assert.equal(findOpenCode({ Path }, () => true), executable);
  assert.equal(findOpenCode({ Path }, () => false), undefined);
});

test('failed verification never overwrites an existing key', async () => {
  let saved = 'previous';
  const save = async value => { saved = value; };
  await assert.rejects(verifyAndSave('  ', assert.fail, save), /Enter/);
  await assert.rejects(verifyAndSave('new', async () => [], save), /No compatible/);
  await assert.rejects(verifyAndSave('new', async () => { throw Error('offline'); }, save), /offline/);
  assert.equal(saved, 'previous');
});

test('verify before saving and return only public metadata', async () => {
  const calls = [];
  const result = await verifyAndSave('  fixture  ', async key => {
    calls.push(['verify', key]); return [{id:'demo/model'}];
  }, async key => calls.push(['save', key]));
  assert.deepEqual(calls, [['verify','fixture'],['save','fixture']]);
  assert.deepEqual(result, {message:'Key saved.', count:1});
});
