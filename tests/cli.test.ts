import { test, expect, beforeAll, afterAll } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runProvider } from "../src/ai.ts";

const cli = join(import.meta.dir, "../src/index.ts");
let dir = "";

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "slop-"));
  writeFileSync(join(dir, "clean.md"), "We cut p99 latency by 45ms.\n");
  writeFileSync(join(dir, "slop.md"), "Read that again.\n");
  writeFileSync(join(dir, "empty.md"), "\n");
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: "utf-8" });

test("plain detect still exits 0 on slop", () => {
  expect(run("detect", "slop.md").status).toBe(0);
  expect(run("detect", "Read that again.").status).toBe(0);
});

test("gate exits 0 on clean, 1 on slop", () => {
  expect(run("detect", "clean.md", "--gate").status).toBe(0);
  expect(run("detect", "slop.md", "--gate").status).toBe(1);
  expect(run("detect", "slop.md", "--max-score", "25").status).toBe(0);
});

test("gate JSON reports the verdict", () => {
  const result = run("detect", "slop.md", "--gate", "--json");
  expect(JSON.parse(result.stdout)).toMatchObject({ passed: false, maxScore: 19, slopScore: 25, matches: [{ rule: "closer_line", line: 1 }] });
});

test.each([
  [["missing.md", "--gate"]],
  [["empty.md", "--gate"]],
  [[".", "--gate"]],
  [["--gate"]],
  [["clean.md", "slop.md", "--gate"]],
  [["clean.md", "--gate", "--strict"]],
  [["clean.md", "--max-score", "high"]],
  [["clean.md", "--max-score"]],
  [["clean.md", "--gate", "--out", "no/such/dir/report.txt"]],
])("gate exits 2 when it cannot check: %p", (args) => {
  expect(run("detect", ...args).status).toBe(2);
});

test("runProvider passes the prompt on stdin and reports failures", async () => {
  const input = { textInput: "hello", prompt: "Rewrite" };
  const ok = await runProvider({ command: ["cat"], stdin: true, timeoutSec: 5 }, input);
  expect(ok).toMatchObject({ ok: true, stdout: "Rewrite\n\nSOURCE TEXT:\nhello" });
  expect((await runProvider({ command: ["false"], timeoutSec: 5 }, input)).ok).toBe(false);
  expect((await runProvider({ command: ["sleep", "5"], stdin: true, timeoutSec: 0.1 }, input)).stderr).toContain("timeout");
});
