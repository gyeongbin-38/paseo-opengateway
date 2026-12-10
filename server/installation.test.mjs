import { test } from "node:test";
import assert from "node:assert/strict";
import { inspectOpenCodeInstallation } from "./installation.ts";

test("OpenCode installation inspection reports an unresolved executable as not installed", async () => {
  let called = false;
  const result = await inspectOpenCodeInstallation(
    { command: "opencode", args: ["acp"], env: {}, resolved: false },
    new AbortController().signal,
    () => { called = true; throw new Error("must not execute"); },
  );
  assert.deepEqual(result, { status: "not_installed" });
  assert.equal(called, false);
});

test("OpenCode installation inspection reads the CLI version without the ACP subcommand", async () => {
  const signal = new AbortController().signal;
  const calls = [];
  const result = await inspectOpenCodeInstallation(
    { command: "C:\\tools\\opencode.exe", args: ["acp"], env: { PATH: "fixture" }, resolved: true },
    signal,
    async (command, args, options) => {
      calls.push({ command, args, options });
      return { stdout: "noise\n1.19.6\n" };
    },
  );
  assert.deepEqual(result, { status: "installed", version: "1.19.6" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, "C:\\tools\\opencode.exe");
  assert.deepEqual(calls[0].args, ["--version"]);
  assert.equal(calls[0].options.timeout, 10000);
  assert.equal(calls[0].options.signal, signal);
  assert.deepEqual(calls[0].options.env, { PATH: "fixture" });
});
