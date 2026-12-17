/**
 * WR-05: a set PLAYWRIGHT_MODULE_PATH must load and export chromium, otherwise the smoke
 * fails loudly and never falls back to another Playwright. Every case stops at the override
 * stage, before any build, server or browser is involved.
 */
import { afterAll, describe, expect, it } from "vitest";

// No @types/node in this repo: describe the few Node APIs used and load them dynamically.
interface SpawnResult {
  status: number | null;
  stdout: string | null;
}
interface ChildProcessModule {
  spawnSync(
    command: string,
    args: string[],
    options: { cwd: string; env: Record<string, string | undefined>; encoding: "utf8"; timeout: number },
  ): SpawnResult;
}
interface FsModule {
  mkdtempSync(prefix: string): string;
  rmSync(path: string, options: { recursive: boolean; force: boolean }): void;
  writeFileSync(path: string, data: string): void;
}
interface OsModule {
  tmpdir(): string;
}
interface PathModule {
  join(...paths: string[]): string;
  resolve(...paths: string[]): string;
  dirname(p: string): string;
}
interface UrlModule {
  fileURLToPath(url: string): string;
}
interface ProcessModule {
  execPath: string;
  env: Record<string, string | undefined>;
}

async function loadNodeModule<T>(specifier: string): Promise<T> {
  return (await import(/* @vite-ignore */ specifier)) as T;
}

const { spawnSync } = await loadNodeModule<ChildProcessModule>("node:child_process");
const { mkdtempSync, rmSync, writeFileSync } = await loadNodeModule<FsModule>("node:fs");
const { tmpdir } = await loadNodeModule<OsModule>("node:os");
const path = await loadNodeModule<PathModule>("node:path");
const { fileURLToPath } = await loadNodeModule<UrlModule>("node:url");
const nodeProcess = await loadNodeModule<ProcessModule>("node:process");

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const script = path.join(repoRoot, "scripts", "smoke-webgl-pages.mjs");
const fixtureDir = mkdtempSync(path.join(tmpdir(), "ogv-smoke-override-"));

afterAll(() => rmSync(fixtureDir, { recursive: true, force: true }));

function runWith(modulePath: string) {
  const result = spawnSync(nodeProcess.execPath, [script], {
    cwd: repoRoot,
    env: { ...nodeProcess.env, PLAYWRIGHT_MODULE_PATH: modulePath },
    encoding: "utf8",
    timeout: 60_000,
  });
  return { status: result.status, stdout: result.stdout ?? "" };
}

function expectLoudFailure(run: { status: number | null; stdout: string }, modulePath: string) {
  expect(run.status).toBe(1);
  expect(run.stdout).toMatch(/^SMOKE FAIL: .*PLAYWRIGHT_MODULE_PATH/m);
  expect(run.stdout).toContain(modulePath);
  expect(run.stdout).not.toContain("SMOKE PASS");
}

describe("PLAYWRIGHT_MODULE_PATH override", () => {
  it("fails for a module that does not exist", () => {
    const missing = path.join(fixtureDir, "missing", "index.mjs");
    expectLoudFailure(runWith(missing), missing);
  });

  it("fails for a module that exports no chromium", () => {
    const file = path.join(fixtureDir, "no-chromium.mjs");
    writeFileSync(file, "export const something = 1;\n");
    const run = runWith(file);
    expectLoudFailure(run, file);
    expect(run.stdout).toContain("chromium");
  });

  it("fails for a module that throws on import and carries the import error", () => {
    const file = path.join(fixtureDir, "throws.mjs");
    writeFileSync(file, 'throw new Error("boom-from-fixture");\n');
    const run = runWith(file);
    expectLoudFailure(run, file);
    expect(run.stdout).toContain("boom-from-fixture");
  });
});
