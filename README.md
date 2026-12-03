# slop-to-post

> **Remove AI slop from drafts — get clean, human posts** — detect (Slop Score 0-100) and rewrite with strict language matching.


CLI tool: detect AI slop in drafts and rewrite them into clean, authentic human posts in the matching source language.

## Purpose

Given a draft, post, or article (as raw text or a file path), `slop-to-post` analyzes it for AI slop patterns and rewrites it into clean, direct human prose using your configured AI CLI provider (e.g. Claude Code `claude -p`).

### Key Features
1. **AI Slop Detection (`slop-to-post detect`):** Instantly scans text for throat-clearing openers, empty sycophancy, AI clichés (`delve`, `leverage`, `testament`, `занурюватися`, `є свідченням`), and artificial formatting, returning an itemized report and a **Slop Score (0-100)**.
2. **Text De-Sloping & Modification:** Rewrites text to remove AI slop while keeping core facts, code snippets, and ideas intact.
3. **Strict Language Matching:** Automatically detects the source language (Ukrainian, English, etc.) and writes the clean post in that exact same language.
4. **Word Count Limits (`-w <n>`):** Optional word count limit for the clean output.

## Install from a git clone (recommended)

Needs git and Node 22.18 or newer. No `npm install`, no build step; the package is not on the npm registry.

```bash
git clone https://github.com/MIt9/slop-to-post.git ~/work/slop-to-post
mkdir -p ~/.local/bin
ln -sf ~/work/slop-to-post/src/index.ts ~/.local/bin/slop-to-post
slop-to-post --version   # ~/.local/bin must be on PATH
```

Update with `git -C ~/work/slop-to-post pull --ff-only`. Without Node, run `bun ~/work/slop-to-post/src/index.ts`.

## Install a release binary (macOS arm64, no Node/git required)

A release can lag behind `main`; check `slop-to-post --version`.

```bash
curl -fsSL https://raw.githubusercontent.com/MIt9/slop-to-post/main/install.sh | sh
```

Downloads the latest executable to `~/.local/bin/slop-to-post` and checks if it's on your `PATH`. Then run the setup wizard to configure your AI provider (e.g. Claude Code `claude -p`):

```bash
slop-to-post setup
```

## AI Agent Skill (Claude Code / AGY)

This repository includes a skill definition for AI agents at [skills/slop-to-post/SKILL.md](skills/slop-to-post/SKILL.md). When using Claude Code or Antigravity, the skill will be automatically discovered.

## Quick Start

```bash
# 1. Detect AI slop in a draft file
slop-to-post detect draft.txt

# 2. De-slop text directly into clean post
slop-to-post "In today's fast-paced world, it's pivotal to leverage AI."

# 3. De-slop file with max 80 words and save to file
slop-to-post draft.txt -w 80 -o clean_post.md
```

## Using `detect` as a gate

```bash
slop-to-post detect post.md --gate --json   # fails on score 20 or more
slop-to-post detect post.md --max-score 0   # fails on any finding
```

| Exit code | Meaning |
|-----------|---------|
| 0 | Passed |
| 1 | Failed: score above the limit |
| 2 | Not checked: missing or empty file, more than one file, unknown option, bad `--max-score` |

The gate takes one file path, never literal text. Without `--gate` / `--max-score`, `detect` exits 0 whatever the score. JSON output has `slopScore`, `isSlop`, `summary` and `matches[]` (`rule`, `match`, `line`, `severity`, `description`); gate runs add `passed` and `maxScore`.

## Scoring

Each rule scores once, however often it hits; the total is capped at 100 and 20 or more is slop.

- Fails alone (25): staged openers, sycophancy, chatbot residue, not-X-but-Y contrasts, stock one-line closers, knowledge-limit disclaimers, three or more different AI words.
- Needs company (5 to 15, or 20 when frequent): AI words, inflation, sales wording, unnamed authority, "No X. No Y." fragments, arguing with no one, deep-sounding sayings, -ing riders, stacked qualifiers, repeated triads and sentence openings, dashes, bold list labels, emoji decoration.

Frontmatter, code blocks, inline code, URLs, HTML comments and `>` quotations are ignored. English has the widest coverage; Ukrainian covers openers, contrasts, closers, AI and hype words, with a much higher dash allowance.

## What the detector does not check

These need judgment, so a human or an LLM (for example the [humanizer](https://github.com/blader/humanizer) skill) has to read the text. A passing score does not mean they are absent.

- Closers and fragments that are not one of the stock phrases, for example a last line that restates the paragraph.
- Contrasts without a marker such as "not just" or "it's not X, it's Y"; "X rather than Y"; clipped tails.
- Whether three items are really three, beyond repeated one-word triads.
- Vague connections, passive voice, hyphenation, headings written for effect or in title case, curly quotes.
- Rejected alternatives and objections nobody raised, beyond the stock phrases.
- Text that describes itself, repeats its heading, or re-explains what the reader already knows.
- Facts, invented experience, and uniform sentence rhythm.

Rules and word lists are partly adapted from the humanizer skill (MIT), see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## CLI Surface

```
slop-to-post <text_or_file_path> [options]       De-slop & modify text into clean post
slop-to-post detect <text_or_file_path> [options] Scan text & report AI slop patterns
slop-to-post <command> [options]

Commands:
  detect                  Detect and score AI slop patterns in text/file without modifying
  setup                   Interactive wizard to configure AI CLI provider
  init                    Scaffold slop-to-post.config.json + prompts/deslop.txt
  update                  Update a release binary (a git clone updates with git pull)

Detect gate (file path only):
  --gate                  Exit 1 if the file is slop (score 20 or more)
  --max-score <n>         Exit 1 if the score is above n (implies --gate)

Options:
  --max-words, -w <n>     Maximum word count limit for output clean text
  --out, -o <path>        Save output clean text or report to specified file
  --json                  Output result as formatted JSON
  --config <path>         Path to config file (default: ./slop-to-post.config.json)
  --version, -v           Show version
  --help, -h              Show this help
```

## Config Schema (`slop-to-post.config.json`)

```jsonc
{
  "ai": {
    "default": "claude",
    "providers": {
      "claude": {
        "command": ["claude", "-p"],
        "timeoutSec": 120
      }
    }
  }
}
```

## Building & Testing

```bash
bun test             # Run test suite
bun run typecheck    # Typecheck with tsc
bun run build        # Build standalone binary
```