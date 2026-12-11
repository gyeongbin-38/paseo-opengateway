import { spawn } from "node:child_process";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";

const defaultDirectory = join(homedir(), ".paseo", "opengateway");
const script = (mode: "protect" | "unprotect") => `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $inputText=[Console]::In.ReadToEnd(); $bytes=[Convert]::FromBase64String($inputText); $result=[Security.Cryptography.ProtectedData]::${mode === "protect" ? "Protect" : "Unprotect"}($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($result))`;

async function crypt(mode: "protect" | "unprotect", data: Buffer): Promise<Buffer> {
  if (process.platform !== "win32") throw new Error("This plugin can protect credentials only on Windows hosts.");
  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script(mode)], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
    let output = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => { output += chunk; });
    child.on("error", () => reject(new Error("The Windows credential store is unavailable.")));
    child.on("close", (code) => code === 0 ? resolve(Buffer.from(output, "base64")) : reject(new Error("Windows credential processing failed.")));
    child.stdin.on("error", () => {});
    child.stdin.end(data.toString("base64"));
  });
}

export async function credentialRevision(directory = defaultDirectory): Promise<string> {
  try {
    const encrypted = await readFile(join(directory, "credential.dpapi"));
    return createHash("sha256").update(encrypted).digest("hex");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "absent";
    throw new Error("Could not inspect the saved OpenGateway key state.");
  }
}

export async function readKey(directory = defaultDirectory): Promise<string | null> {
  const file = join(directory, "credential.dpapi");
  let encrypted: Buffer;
  try { encrypted = await readFile(file); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new Error("Could not read the saved OpenGateway key.");
  }
  return (await crypt("unprotect", encrypted)).toString("utf8");
}

export async function saveKey(key: string, directory = defaultDirectory): Promise<void> {
  const file = join(directory, "credential.dpapi");
  const encrypted = await crypt("protect", Buffer.from(key, "utf8"));
  await mkdir(directory, { recursive: true });
  const temp = join(directory, `credential-${randomUUID()}.tmp`);
  try { await writeFile(temp, encrypted, { mode: 0o600 }); await rename(temp, file); }
  finally { await rm(temp, { force: true }); }
}

export async function deleteKey(directory = defaultDirectory): Promise<void> { await rm(join(directory, "credential.dpapi"), { force: true }); }
