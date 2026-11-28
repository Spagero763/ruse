import fs from "node:fs";
import { check } from "../engine/src/index.ts";

const dir = new URL("./data/", import.meta.url).pathname;
const setFile = process.argv[3] ?? "set.json";
const rows: { url: string; label: string; source: string }[] = JSON.parse(fs.readFileSync(dir + setFile, "utf8"));
const popular = new Map<string, number>();
for (const l of fs.readFileSync(dir + "tranco.csv", "utf8").split("\n")) {
  const [r, d] = l.trim().split(",");
  if (Number(r) <= 100_000) popular.set(d, Number(r));
  else break;
}

const mode = process.argv[2] ?? "offline";
const ctx = mode === "live" ? { popular, rdap: true, dns: false, timeoutMs: 5000 } : { popular };
const results: any[] = [];
const batch = mode === "live" ? 8 : 200;
for (let i = 0; i < rows.length; i += batch) {
  const part = await Promise.all(rows.slice(i, i + batch).map(async (r) => ({ ...r, report: await check(r.url, ctx) })));
  results.push(...part);
}

const flagged = (v: string) => v === "Suspicious" || v === "Malicious";
const by = (pred: (x: any) => boolean) => results.filter(pred);
const tp = by((x) => x.label === "phishing" && flagged(x.report.verdict)).length;
const fn = by((x) => x.label === "phishing" && !flagged(x.report.verdict)).length;
const fp = by((x) => x.label === "legitimate" && flagged(x.report.verdict)).length;
const tn = by((x) => x.label === "legitimate" && !flagged(x.report.verdict)).length;
const pct = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) + "%" : "-");
console.log(`mode ${mode}: phishing caught ${tp}/${tp + fn} (${pct(tp, tp + fn)}), legitimate wrongly flagged ${fp}/${fp + tn} (${pct(fp, fp + tn)})`);
for (const src of [...new Set(rows.map((r) => r.source))]) {
  const s = by((x) => x.source === src);
  const f = s.filter((x) => flagged(x.report.verdict)).length;
  console.log(`  ${src}: flagged ${f}/${s.length} (${pct(f, s.length)})`);
}
const imp = by((x) => x.label === "phishing" && x.report.impersonates).length;
console.log(`  phishing with a named brand: ${imp}/${tp + fn}`);
fs.writeFileSync(dir + `results-${setFile.replace(".json", "")}-${mode}.json`, JSON.stringify(results.map((x) => ({ url: x.url, label: x.label, source: x.source, verdict: x.report.verdict, score: x.report.score, brand: x.report.impersonates, codes: x.report.signals.map((s: any) => s.code) })), null, 1));
