import { spawn } from "node:child_process";
import type { ProviderConfig, ProviderResult } from "./types.ts";

export function runProvider(
  provider: ProviderConfig,
  input: { textInput: string; prompt: string },
): Promise<ProviderResult> {
  const base = Array.isArray(provider.command) ? provider.command : provider.command.split(" ");
  const fullPrompt = `${input.prompt}\n\nSOURCE TEXT:\n${input.textInput}`;
  const [command = "", ...args] = provider.stdin ? base : [...base, fullPrompt];

  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, {
      stdio: [provider.stdin ? "pipe" : "ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        SLOP2POST_SOURCE_TEXT: input.textInput,
        SLOP2POST_PROMPT: input.prompt,
      },
    });

    let stdout = "";
    let stderr = "";
    proc.stdout!.setEncoding("utf-8").on("data", (chunk) => (stdout += chunk));
    proc.stderr!.setEncoding("utf-8").on("data", (chunk) => (stderr += chunk));

    const timer = setTimeout(() => {
      proc.kill();
      resolve({ ok: false, stdout: "", stderr: `timeout after ${provider.timeoutSec}s` });
    }, (provider.timeoutSec || 120) * 1000);

    proc.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, stdout, stderr });
    });

    if (provider.stdin) {
      proc.stdin!.on("error", () => {}); // provider may exit without reading
      proc.stdin!.end(fullPrompt);
    }
  });
}
