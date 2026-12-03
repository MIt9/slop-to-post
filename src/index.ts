#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFileSync, existsSync, writeFileSync, statSync } from "node:fs";
import { HELP } from "./help.ts";
import { loadConfig } from "./config.ts";
import { initCommand } from "./commands/init.ts";
import { runSetupWizard, createStdioWizardIO } from "./commands/setup.ts";
import { updateCommand } from "./commands/update.ts";
import { modifySlopText } from "./modify.ts";
import { detectSlop, SLOP_THRESHOLD } from "./detector.ts";
import { VERSION } from "./version.ts";

function fail(message: string, code = 1): never {
  console.error(message);
  process.exit(code);
}

const GATE_OPTIONS = ["gate", "max-score", "json", "out", "config"];

// A gate must never pass by accident: anything unclear exits 2 instead of scoring something else.
function readGateInput(values: Record<string, unknown>, inputs: string[]): { text: string; maxScore: number } {
  const unknown = Object.keys(values).filter((key) => !GATE_OPTIONS.includes(key));
  if (unknown.length) fail(`Error: unknown option for detect gate: ${unknown.join(", ")}`, 2);

  const raw = values["max-score"] ?? String(SLOP_THRESHOLD - 1);
  if (typeof raw !== "string" || !/^\d+$/.test(raw) || Number(raw) > 100) fail("Error: --max-score needs a number from 0 to 100.", 2);

  const [path, ...extra] = inputs;
  if (!path || extra.length) fail("Error: detect gate takes exactly one file path.", 2);

  let text = "";
  try {
    if (!statSync(path).isFile()) throw new Error("not a file");
    text = readFileSync(path, "utf-8");
  } catch (err) {
    fail(`Error: cannot read "${path}": ${err instanceof Error ? err.message : String(err)}`, 2);
  }
  if (!text.trim()) fail(`Error: "${path}" is empty.`, 2);

  return { text, maxScore: Number(raw) };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const first = args[0];

  if (first === "--version" || first === "-v" || first === "version") {
    console.log(`slop-to-post v${VERSION}`);
    return;
  }

  if (!first || first === "--help" || first === "-h") {
    console.log(HELP);
    return;
  }

  const { values, positionals } = parseArgs({
    args,
    options: {
      config: { type: "string" },
      "max-words": { type: "string", short: "w" },
      out: { type: "string", short: "o" },
      json: { type: "boolean" },
      gate: { type: "boolean" },
      "max-score": { type: "string" },
      help:{ type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
    allowPositionals: true,
    strict: false,
  });

  if (values.help) {
    console.log(HELP);
    return;
  }

  if (values.version) {
    console.log(`slop-to-post v${VERSION}`);
    return;
  }

  const configPath = typeof values.config === "string" ? values.config : undefined;
  const command = positionals[0];

  switch (command) {
    case "init":
      initCommand(process.cwd(), configPath);
      return;
    case "setup": {
      const io = createStdioWizardIO();
      try {
        await runSetupWizard(process.cwd(), io, configPath);
      } finally {
        io.close();
      }
      return;
    }
    case "update":
      await updateCommand();
      return;
    case "detect": {
      const isGate = values.gate !== undefined || values["max-score"] !== undefined;
      const gate = isGate ? readGateInput(values, positionals.slice(1)) : undefined;

      let text = gate?.text;
      if (text === undefined) {
        const input = positionals[1];
        if (!input) {
          fail("Error: Please provide text or file path to detect slop. Example: slop-to-post detect draft.txt");
        }
        text = input.trim();
        if (existsSync(text)) {
          text = readFileSync(text, "utf-8");
        }
      }

      const result = detectSlop(text);
      const passed = gate ? result.slopScore <= gate.maxScore : undefined;
      let outputText = "";
      if (values.json) {
        outputText = JSON.stringify(gate ? { ...result, passed, maxScore: gate.maxScore } : result, null, 2);
      } else {
        outputText = `=== AI Slop Detection Report ===\n${result.summary}\n`;
        if (result.matches.length > 0) {
          outputText += `\nDetected Slop Items:\n` + result.matches.map((m, i) => `  ${i + 1}. [${m.severity.toUpperCase()}] line ${m.line}: "${m.match}" — ${m.description}`).join("\n");
        }
        if (gate) outputText += `\n\nGate: ${passed ? "PASS" : "FAIL"} (score ${result.slopScore}, max ${gate.maxScore})`;
      }

      const outFile = typeof values.out === "string" ? values.out : undefined;
      if (outFile) {
        writeFileSync(outFile, outputText);
        console.log(`Saved slop report to ${outFile}`);
      } else {
        console.log(outputText);
      }
      if (passed === false) process.exitCode = 1;
      return;
    }
  }

  // Primary action: De-slop text/post
  const textInput = positionals[0];
  if (!textInput) {
    fail("Error: Please provide text or file path to de-slop. Run 'slop-to-post --help' for usage.");
  }

  const maxWords = values["max-words"] ? parseInt(String(values["max-words"]), 10) : undefined;
  const jsonOutput = Boolean(values.json);
  const outFile = typeof values.out === "string" ? values.out : undefined;

  const config = loadConfig(configPath, process.cwd());
  const { outputText } = await modifySlopText(config, {
    textInput,
    maxWords,
    jsonOutput,
    outFile,
  });

  if (!outFile) {
    console.log(outputText);
  } else {
    console.log(`Saved clean post to ${outFile}`);
  }
}

try {
  await main();
} catch (err) {
  // Exit 1 means "gate failed", so a crash during a gate run reports 2.
  const isGate = process.argv.some((a) => a === "--gate" || a.startsWith("--max-score"));
  fail(err instanceof Error ? err.message : String(err), isGate ? 2 : 1);
}
