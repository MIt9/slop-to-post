// Rules and phrase lists are partly adapted from the "humanizer" skill (MIT, Copyright (c) 2025
// Siqi Chen), see THIRD_PARTY_NOTICES.md. Only deterministic patterns belong here; the ones that
// need judgment are listed in README.md ("What the detector does not check").
import type { SlopDetectionResult, SlopMatch } from "./types.ts";

interface PatternRule {
  id: string;
  description: string;
  patterns: RegExp[];
  weight: number; // counted once per rule: >=25 fails alone, less needs another rule
  min?: number; // distinct hits needed before the rule counts
  heavy?: { min: number; weight: number };
}

export const SLOP_THRESHOLD = 20;

// \b is ASCII-only in JS, so word edges are spelled out to work for Cyrillic too.
const words = (alternatives: string) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${alternatives})(?![\\p{L}\\p{N}_])`, "giu");
// Same, but only at the start of a line or sentence (after an optional bullet, emoji or quote).
const opener = (alternatives: string) =>
  new RegExp(`(?<=^[^\\p{L}\\p{N}\\n]*|[.!?…] +)(?:${alternatives})(?![\\p{L}\\p{N}_])`, "gimu");

const SLOP_PATTERNS: PatternRule[] = [
  {
    id: "throat_clearing_en",
    description: "Staged opener or run-up before the point (EN)",
    patterns: [
      words(
        "let's dive in(?:to)?|in today's fast-paced world|in the realm of|first and foremost|at the end of the day|it goes without saying|without further ado|here's what you need to know|let's break (?:this|it) down",
      ),
      opener("let's explore|here's the thing|let's be honest|real talk|honestly\\?"),
    ],
    weight: 25,
  },
  {
    id: "throat_clearing_ua",
    description: "Staged opener or run-up before the point (UA)",
    patterns: [
      words("у сучасному світі|давайте зануримося|варто зазначити|варто підкреслити|перш за все|на сьогоднішній день|не таємниця, що|без зайвих слів|ось що вам треба знати"),
      opener("давайте розберемося|ось у чому річ|чесно кажучи\\?"),
    ],
    weight: 25,
  },
  {
    id: "sycophancy",
    description: "Sycophantic opener or colon reveal",
    patterns: [/^(?:great (?:post|writeup)|thanks for sharing|couldn't agree more|here's my take|чудовий (?:пост|допис)|дякую, що поділилися|ось моя думка)[,!.:]?/giu],
    weight: 25,
  },
  {
    id: "chatbot_residue",
    description: "Chatbot greeting, offer or closing left in the text",
    patterns: [
      words("i hope this helps|great question|you're absolutely right|would you like me to|let me know if you'd like|сподіваюся, це допоможе|чудове запитання"),
      opener("certainly!|of course!|want me to|should i continue\\?|here(?:'s| is) (?:a|an|the) (?:draft|rewrite|revised version)"),
    ],
    weight: 25,
  },
  {
    id: "binary_contrast_en",
    description: "Staged not-X-but-Y contrast (EN)",
    patterns: [
      /\bnot only\b[^.!?\n]{1,80}?\bbut\b/giu,
      /(?:\bnot|n't) (?:just|merely|simply)\b[^.!?\n]{1,80}?(?:[,;:—–] ?(?:but|it's|it is)\b|\. +It(?:'s| is)\b)/giu,
      /\b(?:it's|this is|that's) not\b[^.!?,\n]{1,50}[,;—–] ?(?:it's|it is)\b/giu,
      /\b(?:this|that) (?:doesn't|does not) mean\b[^.!?\n]{1,80}\. +It means\b/giu,
    ],
    weight: 25,
  },
  {
    id: "binary_contrast_ua",
    description: "Staged not-X-but-Y contrast (UA)",
    patterns: [
      /(?<!\p{L})не (?:просто|лише|тільки) [^.!?\n]{1,80}?(?:[,—–] ?(?:а|але й|це)|\. +Це)(?!\p{L})/giu,
      /(?<!\p{L})це не [^.!?,\n]{1,50}, а(?!\p{L})/giu,
    ],
    weight: 25,
  },
  {
    id: "closer_line",
    description: "One-line closer that asks the reader to pause instead of adding a fact",
    patterns: [
      opener(
        "that(?:'s| is) the (?:real|whole) (?:win|point|trick|lesson|story|game)(?=[.!])|that distinction matters(?=[.!])|read that again|let that sink in|every\\. single\\. \\p{L}+|вдумайтесь|і це змінює все|і в цьому вся суть",
      ),
    ],
    weight: 25,
  },
  {
    id: "fragment_row",
    description: "Row of dramatic fragments (No X. No Y.)",
    patterns: [opener("(?:no|без) [^.!?,\\n]{1,25}[.!]\\s+(?:no|без) [^.!?,\\n]{1,25}[.!]")],
    weight: 15,
  },
  {
    id: "arguing_with_no_one",
    description: "Answering an objection nobody raised",
    patterns: [words("don't get me wrong|this is not to say|one might be tempted|you might think|it would be easy to just|a tempting approach"), opener("to be clear,|some might say")],
    weight: 15,
  },
  {
    id: "deep_saying",
    description: "Ordinary point dressed as a hidden truth",
    patterns: [words("the real question is|at its core|what really matters|the deeper issue|the heart of the matter|is the (?:language|currency) of|справжнє питання|що насправді важливо")],
    weight: 15,
  },
  {
    id: "buzzwords_en",
    description: "Overused AI words (EN)",
    patterns: [
      words(
        "delv(?:e|es|ed|ing)|leverage|tapestry|pivotal|testament|game-changer|foster|beacon|intricate|intricacies|meticulous(?:ly)?|interplay|garner(?:s|ed|ing)?|bolster(?:s|ed|ing)?|showcas(?:e|es|ed|ing)|underscor(?:es|ed|ing)|vibrant|enduring",
      ),
    ],
    weight: 15,
    heavy: { min: 3, weight: 25 },
  },
  {
    id: "soft_words_en",
    description: "Cluster of words AI text favours (EN)",
    patterns: [words("crucial|additionally|robust|quietly|valuable|seamless(?:ly)?|deep[- ]dive|align(?:s|ed)? with")],
    weight: 10,
    min: 2,
    heavy: { min: 4, weight: 20 },
  },
  {
    id: "buzzwords_ua",
    description: "Overused AI words (UA)",
    patterns: [words("занурюват(?:ися|ись)|занурю(?:ємося|ється)|поринат\\p{L}*|є свідченням|поворотн\\p{L}+ момент\\p{L}*|багатогранн\\p{L}+|варто підкреслити")],
    weight: 15,
    heavy: { min: 3, weight: 25 },
  },
  {
    id: "inflation",
    description: "Inflated significance or send-off",
    patterns: [
      words(
        "stands as a testament|plays? an? (?:key|crucial|pivotal|vital) role|pivotal moment|evolving landscape|indelible mark|the future looks bright|exciting times|a step in the right direction|continues to thrive|setting the stage for|відіграє ключову роль|знаковий момент",
      ),
    ],
    weight: 15,
  },
  {
    id: "sales_language",
    description: "Sales or hype wording",
    patterns: [words("nestled|in the heart of|breathtaking|must-visit|stunning|groundbreaking|renowned|diverse array|revolutionary|unlock (?:the )?(?:full )?(?:power|potential)|революційн\\p{L}+|колосальн\\p{L}+")],
    weight: 10,
    heavy: { min: 3, weight: 20 },
  },
  {
    id: "knowledge_disclaimer",
    description: "Knowledge-limit disclaimer or gap-filling guess",
    patterns: [words("as of my last|my knowledge cutoff|last training update|based on (?:the )?available information|maintains a low profile|not widely documented")],
    weight: 25,
  },
  {
    id: "borrowed_authority",
    description: "Unnamed authority",
    patterns: [words("experts (?:argue|believe|agree|say)|industry reports|observers have|some critics|експерти вважають")],
    weight: 10,
  },
  {
    id: "ing_rider",
    description: "Shallow -ing rider bolted onto a fact",
    patterns: [/, (?:highlighting|underscoring|emphasizing|symbolizing|showcasing|fostering|reflecting|cultivating|encompassing)\b/giu],
    weight: 10,
  },
  {
    id: "copula_avoidance",
    description: "Longer verb where is/has would do",
    patterns: [words("serves as|stands as|boasts")],
    weight: 5,
  },
  {
    id: "stacked_qualifiers",
    description: "Stacked qualifiers",
    patterns: [words("could potentially|could possibly|might possibly|might arguably|may potentially|potentially possibly")],
    weight: 10,
  },
  {
    // ponytail: only single lowercase words ending a sentence; longer triads need judgment.
    id: "forced_triads",
    description: "Repeated three-item endings",
    patterns: [/(?<!\p{L})\p{Ll}{4,}, \p{Ll}{4,},? (?:and|та|і|й) \p{Ll}{4,}(?=[.!?])/gu],
    weight: 10,
    min: 2,
  },
  {
    id: "bold_header_spam",
    description: "Bold label on list items (- **Header:**)",
    patterns: [/^[ \t]*(?:[-*•]|\d+[.)]) +[^\p{L}\n*]*\*\*[^*\n]{1,60}?(?::\*\*|\*\*:)/gmu],
    weight: 10,
    heavy: { min: 3, weight: 15 }, // technical articles use labelled lists, so never enough alone
  },
  {
    id: "emoji_decoration",
    description: "Emoji used as decoration on lines and headings",
    patterns: [/^[ \t]*(?:#+ +|[-*] +)?\p{Extended_Pictographic}/gmu],
    weight: 10,
    min: 3,
  },
];

interface Hit {
  text: string;
  index: number;
}

interface RuleResult {
  rule: Pick<PatternRule, "id" | "description">;
  weight: number;
  hits: Hit[];
}

// Blank out everything that is not prose, keeping offsets and line numbers intact.
function proseOnly(text: string): string {
  const blank = (s: string) => s.replace(/[^\n]/g, " ");
  return text
    .replace(/[‘’]/g, "'")
    .replace(/^---\r?\n(?=[\w-]+:)[\s\S]*?\n---(?=\r?\n|$)/, blank) // YAML frontmatter
    .replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1/gm, blank)
    .replace(/<!--[\s\S]*?-->|`[^`\n]+`|\]\([^)\n]*\)|https?:\/\/\S+/g, blank)
    .replace(/^[ \t]*>.*$/gm, blank); // quotations
}

function dashRule(text: string): RuleResult | undefined {
  const hits = [...text.matchAll(/(?<!^[ \t]*)(?:—|(?<= )(?:–|--)(?= ))/gm)].map((m) => ({ text: m[0], index: m.index }));
  const wordCount = text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  const cyrillic = (text.match(/\p{Script=Cyrillic}/gu)?.length ?? 0) > (text.match(/[a-z]/gi)?.length ?? 0);
  // Ukrainian uses the dash grammatically, so it gets a much higher allowance.
  const per100 = cyrillic ? 3 : 0.7;
  if (hits.length < (cyrillic ? 4 : 2) ||(hits.length * 100) / wordCount <= per100) return undefined;
  return { rule: { id: "em_dash_overuse", description: `Dash overuse (${hits.length} in ${wordCount} words)` }, weight: hits.length >= 5 ? 20 : 10, hits };
}

// Three sentences in a row starting with the same word. List items are skipped.
function repeatedOpenings(text: string): RuleResult | undefined {
  const hits: Hit[] = [];
  let previous = "";
  let run = 0;
  for (const m of text.matchAll(/[^.!?\n]+[.!?]*/g)) {
    const lineStart = text.lastIndexOf("\n", m.index) + 1;
    const isList = /^[ \t]*(?:[-*•#|]|\d+[.)])/.test(text.slice(lineStart, m.index + m[0].length));
    const first = isList ? "" : (m[0].match(/\p{L}+/u)?.[0].toLowerCase() ?? "");
    if (!first && !isList) continue;
    run = first && first === previous ? run + 1 : 1;
    previous = first;
    if (run === 3) hits.push({ text: m[0], index: m.index });
  }
  if (!hits.length) return undefined;
  return { rule: { id: "repeated_openings", description: "Three sentences in a row start with the same word" }, weight: 10, hits };
}

function patternRule(rule: PatternRule, text: string): RuleResult | undefined {
  const hits = rule.patterns
    .flatMap((regex) => [...text.matchAll(regex)].map((m) => ({ text: m[0], index: m.index })))
    .sort((a, b) => a.index - b.index);
  const distinct = new Set(hits.map((h) => h.text.toLowerCase())).size;
  if (distinct < (rule.min ?? 1)) return undefined;
  const weight = rule.heavy && distinct >= rule.heavy.min ? rule.heavy.weight : rule.weight;
  return { rule, weight, hits };
}

export function detectSlop(text: string): SlopDetectionResult {
  if (!text || !text.trim()) {
    return {
      slopScore: 0,
      isSlop: false,
      matches: [],
      summary: "Empty text.",
    };
  }

  const prose = proseOnly(text.trim());
  // Line numbers refer to the text as passed in, including any leading blank lines.
  const lineOffset = text.slice(0, text.length - text.trimStart().length).split("\n").length;
  const results = [...SLOP_PATTERNS.map((rule) => patternRule(rule, prose)), dashRule(prose), repeatedOpenings(prose)].filter(
    (r) => r !== undefined,
  );

  const matches: SlopMatch[] = results.flatMap(({ rule, weight, hits }) =>
    hits.map((hit) => {
      const line = prose.slice(0, hit.index).split("\n").length;
      // A dash alone says nothing, so show the line around it.
      const shown = rule.id === "em_dash_overuse" ? prose.slice(Math.max(0, hit.index - 20), hit.index + 20).replace(/\n[\s\S]*/, "") : hit.text;
      return {
        rule: rule.id,
        match: shown.replace(/\s+/g, " ").trim().slice(0, 80),
        description: rule.description,
        severity: weight >= 25 ? ("high" as const) : weight >= 15 ? ("medium" as const) : ("low" as const),
        line: line + lineOffset - 1,
      };
    }),
  );

  const slopScore = Math.min(100, results.reduce((sum, r) => sum + r.weight, 0));
  const isSlop = slopScore >= SLOP_THRESHOLD;

  let summary = "";
  if (slopScore === 0) {
    summary = "✅ Clean! No AI slop patterns detected.";
  } else if (slopScore < 40) {
    summary = `⚠️ Moderate slop detected (Score: ${slopScore}/100). ${matches.length} issue(s) found.`;
  } else {
    summary = `🚨 Heavy AI slop detected (Score: ${slopScore}/100). ${matches.length} issue(s) found.`;
  }

  return {
    slopScore,
    isSlop,
    matches,
    summary,
  };
}
