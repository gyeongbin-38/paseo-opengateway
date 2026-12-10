import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { credentialRevision, readKey, saveKey, deleteKey } from "./vault.ts";

test("DPAPI protects, replaces, and deletes the credential", { skip: process.platform !== "win32" }, async () => {
  const directory = await mkdtemp(join(tmpdir(), "gateway-vault-test-"));
  try {
    assert.equal(await readKey(directory), null);
    assert.equal(await credentialRevision(directory), "absent");
    await saveKey("fixture-not-a-real-key", directory);
    assert.equal(await readKey(directory), "fixture-not-a-real-key");
    assert.match(await credentialRevision(directory), /^[0-9a-f]{64}$/);
    const ciphertext = await readFile(join(directory, "credential.dpapi"));
    assert.equal(ciphertext.includes("fixture-not-a-real-key"), false);
    await saveKey("replacement-not-a-real-key", directory);
    assert.equal(await readKey(directory), "replacement-not-a-real-key");
    await deleteKey(directory);
    assert.equal(await readKey(directory), null);
    assert.equal(await credentialRevision(directory), "absent");
  } finally { await rm(directory, { recursive: true, force: true }); }
});
