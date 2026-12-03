import { test, expect } from "bun:test";
import { detectSlop } from "../src/detector.ts";

const rules = (text: string) => [...new Set(detectSlop(text).matches.map((m) => m.rule))];

const HITS: [string, string][] = [
  ["throat_clearing_en", "Here’s the thing: caching is hard."],
  ["throat_clearing_ua", "Кеш готовий. Давайте розберемося, як він працює."],
  ["chatbot_residue", "The cache has two layers. I hope this helps!"],
  ["binary_contrast_en", "It's not just a cache, it's a contract."],
  ["binary_contrast_en", "This isn't just caching. It's architecture."],
  ["binary_contrast_en", "It not only speeds up reads but also cuts cost."],
  ["binary_contrast_en", "This does not mean we are done. It means we can start."],
  ["binary_contrast_ua", "Це не просто кеш, а контракт."],
  ["binary_contrast_ua", "Це не баг, а фіча."],
  ["closer_line", "Retries hide outages.\n\nThat is the real win."],
  ["closer_line", "We shipped it. Let that sink in."],
  ["fragment_row", "We kept it small. No config. No build step."],
  ["arguing_with_no_one", "To be clear, the docs matter."],
  ["deep_saying", "At its core, this is a queue."],
  ["buzzwords_en", "We showcased the intricacies."],
  ["buzzwords_ua", "Варто поринати."],
  ["soft_words_en", "This is crucial. Additionally, logs help."],
  ["inflation", "The release marks a pivotal moment."],
  ["sales_language", "A breathtaking dashboard."],
  ["knowledge_disclaimer", "As of my last update the API was in beta."],
  ["borrowed_authority", "Experts believe the queue is fine."],
  ["ing_rider", "The team shipped weekly, highlighting its focus."],
  ["copula_avoidance", "The file serves as a lock."],
  ["stacked_qualifiers", "It could potentially fail."],
  ["forced_triads", "We want speed, clarity, and focus. It brings trust, scale, and joy to teams, users, and owners."],
  ["repeated_openings", "She noted the door. She noted the lock. She filed both away."],
  ["em_dash_overuse", "The policy — announced today — affects the queue."],
  ["bold_header_spam", "1. **Speed**: faster reads"],
  ["bold_header_spam", "- 🚀 **Speed:** faster reads"],
  ["emoji_decoration", "🚀 Launch\n💡 Insight\n✅ Done"],
];

test.each(HITS)("%s catches: %s", (rule, text) => {
  expect(rules(text)).toContain(rule);
});

const CLEAN: string[] = [
  // contrast words used literally
  "I'm not sure, but the logs point at DNS. It's not working on Safari, and I can't tell why.",
  "The job is not only slow in CI.",
  "Це не працює, але я знаю чому. Не просто знайти причину.",
  // watched words inside ordinary sentences
  "Look at the API key in the settings. Rotate the key every month.",
  "The thing is slow when we explore the graph. We should let users know that I want me too.",
  "There was no response. Nothing else in the logs.",
  "That's the point where the parser gives up on the file.",
  // a single weak signal never counts
  "This is a crucial fix.",
  "We support React, Vue, and Svelte.",
  "The retry queue — added in May, handles every failed delivery from the billing service. It writes each attempt to a table, waits with exponential backoff, and gives up after eight tries. Operators can replay a single message or a whole batch from the admin page. Nothing else about the pipeline changed in this release, and the old cron job is still there for now. We plan to remove it once a full month passes without a manual replay.",
  "Київ — столиця. Сервер — у Франкфурті. Кеш — у пам'яті.",
  "Ports 80–443 and 8000–9000 are open for the pages 3–5.",
  "Run `delve debug` and read https://example.com/tapestry/leverage for details.",
  "```\n// it's not just a test, it's a testament\n```\nThe snippet above is quoted.",
  "> In today's fast-paced world\n\nThat line came from a vendor email.",
  "---\ntitle: Delve into the tapestry\n---\nThe parser reads frontmatter first.",
  "Дякую команді за реліз. Ми виправили чергу.",
  "- Added the retry queue.\n- Added the dead letter table.\n- Added the metrics.",
];

test.each(CLEAN)("stays silent: %s", (text) => {
  expect(detectSlop(text).matches).toEqual([]);
});

test("one strong rule fails, one weak rule does not, two weak rules do", () => {
  expect(detectSlop("Read that again.").isSlop).toBe(true);
  expect(detectSlop("It could potentially fail.").isSlop).toBe(false);
  expect(detectSlop("It could potentially fail, highlighting a gap.").isSlop).toBe(true);
});

test("a rule scores once however often it hits", () => {
  const result = detectSlop("Let that sink in.\nRead that again.");
  expect(result.matches).toHaveLength(2);
  expect(result.slopScore).toBe(25);
});

test("line numbers refer to the input, with frontmatter and leading blanks kept", () => {
  expect(detectSlop("---\ntitle: x\n---\n\nRead that again.").matches[0]?.line).toBe(5);
  expect(detectSlop("\n\nFine.\nRead that again.").matches[0]?.line).toBe(4);
});
