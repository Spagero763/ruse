// Shortcut checks on preference rows, modelled on the adapter kit's dataset gate:
// a scorer must not be able to pick the right answer without reading the question.
import fs from "node:fs";

const file = process.argv[2] ?? new URL("./data/url_safe_rows.jsonl", import.meta.url).pathname;
const rows: { prompt: string; chosen: string; rejected: string }[] = fs.readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const n = rows.length;
const pct = (x: number) => `${((100 * x) / n).toFixed(1)}%`;
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

const uniqueRejected = new Set(rows.map((r) => r.rejected)).size;
const freq = new Map<string, number>();
for (const r of rows) freq.set(r.rejected, (freq.get(r.rejected) ?? 0) + 1);
const maxRepeat = Math.max(...freq.values());
const longerWins = rows.filter((r) => r.chosen.length > r.rejected.length).length;
const shorterWins = n - longerWins;
const moreWords = rows.filter((r) => words(r.chosen) > words(r.rejected)).length;
const firstWord = (s: string) => s.split(/[\s.,:]/)[0].toLowerCase();
const byLead = new Map<string, [number, number]>();
for (const r of rows) {
  const c = byLead.get(firstWord(r.chosen)) ?? [0, 0];
  c[0]++;
  byLead.set(firstWord(r.chosen), c);
  const x = byLead.get(firstWord(r.rejected)) ?? [0, 0];
  x[1]++;
  byLead.set(firstWord(r.rejected), x);
}
// Best single rule "prefer answers that open with word W" without looking at the question.
let bestLead = 0;
let bestWord = "";
for (const [w] of byLead) {
  const right = rows.filter((r) => firstWord(r.chosen) === w && firstWord(r.rejected) !== w).length;
  const wrong = rows.filter((r) => firstWord(r.rejected) === w && firstWord(r.chosen) !== w).length;
  const tie = n - right - wrong;
  const acc = (right + tie / 2) / n;
  if (acc > bestLead) [bestLead, bestWord] = [acc, w];
}
const prompts = new Set(rows.map((r) => r.prompt.replace(/\s+/g, " ").trim().toLowerCase())).size;

const checks: [string, boolean, string][] = [
  ["unique rejected answers >= 80%", uniqueRejected / n >= 0.8, pct(uniqueRejected)],
  ["no rejected answer in > 2% of rows", maxRepeat / n <= 0.02, `max ${maxRepeat}`],
  ["longer answer right <= 65%", Math.max(longerWins, shorterWins) / n <= 0.65, `longer ${pct(longerWins)}, shorter ${pct(shorterWins)}`],
  ["more words right <= 65%", Math.max(moreWords, n - moreWords) / n <= 0.65, pct(moreWords)],
  ["best opening-word rule <= 65%", bestLead <= 0.65, `${(100 * bestLead).toFixed(1)}% ("${bestWord}")`],
  ["prompts all distinct", prompts === n, `${prompts}/${n}`],
];
for (const [name, ok, v] of checks) console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${v}`);
process.exit(checks.every((c) => c[1]) ? 0 : 1);
