// Turns a results file into the figures the web page shows.
// "Names a brand" is decided by plain string match on the host, independent of the verdict.
import fs from "node:fs";
import { parse } from "tldts";
import { BRANDS } from "../engine/src/brands.ts";
import { deleet, flat } from "../engine/src/text.ts";

const dir = new URL("./data/", import.meta.url).pathname;
const file = process.argv[2] ?? "results-holdout_b-live.json";
const rows: { url: string; label: string; source: string; verdict: string }[] = JSON.parse(fs.readFileSync(dir + file, "utf8"));
const loginRows: { source: string; verdict: string }[] = JSON.parse(fs.readFileSync(dir + "results-set-live.json", "utf8")).filter((r: { source: string }) => r.source === "official login page");

const flagged = (v: string) => v === "Suspicious" || v === "Malicious";
const official = new Set(BRANDS.flatMap((b) => b.domains));
const tokens = BRANDS.flatMap((b) => b.tokens).filter((t) => t.length >= 4);
const namesBrand = (u: string) => {
  try {
    const host = new URL(/^https?:\/\//.test(u) ? u : "http://" + u).hostname;
    if (official.has(parse(host).domain ?? "")) return false;
    return tokens.some((t) => flat(host).includes(t) || deleet(host).includes(t));
  } catch {
    return false;
  }
};

const phish = rows.filter((r) => r.label === "phishing");
const legit = rows.filter((r) => r.label === "legitimate");
const branded = phish.filter((r) => namesBrand(r.url));
const pct = (a: number, b: number) => Math.round((1000 * a) / b) / 10;
const out = {
  phishing: phish.length,
  legitimate: legit.length,
  sources: [...new Set(phish.map((r) => r.source))].join(" and "),
  caughtAll: pct(phish.filter((r) => flagged(r.verdict)).length, phish.length),
  brandedCount: branded.length,
  caughtImpersonation: pct(branded.filter((r) => flagged(r.verdict)).length, branded.length),
  falseAlarm: pct(legit.filter((r) => flagged(r.verdict)).length, legit.length),
  loginsFlagged: loginRows.filter((r) => flagged(r.verdict)).length,
  logins: loginRows.length,
  date: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long" }),
};
console.log(JSON.stringify(out, null, 2));
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 2) + "\n");
