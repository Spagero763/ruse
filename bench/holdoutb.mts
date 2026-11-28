// Hold-out set: phishing that appeared in the feeds after the tuning set was frozen,
// plus legitimate sites never used for tuning. Run after downloading fresh feeds into data/holdout/.
import fs from "node:fs";
import { parse } from "tldts";

const dir = new URL("./data/", import.meta.url).pathname;
const lines = (f: string) => fs.readFileSync(f, "utf8").split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("#"));
const reg = (u: string) => {
  try {
    return parse(new URL(/^https?:\/\//.test(u) ? u : "http://" + u).hostname, { allowPrivateDomains: true }).domain;
  } catch {
    return null;
  }
};

const tuned: { url: string }[] = [...JSON.parse(fs.readFileSync(dir + "set.json", "utf8")), ...JSON.parse(fs.readFileSync(dir + "holdout.json", "utf8"))];
const seen = new Set(tuned.map((r) => reg(r.url)).filter(Boolean) as string[]);

const phishing: { url: string; source: string; feed: string }[] = [];
for (const [file, source, feed] of [
  ["holdout/none.txt", "phishunt.io", "https://phishunt.io/feed.txt"],
  ["holdout/none.txt", "openphish.com", "https://openphish.com/feed.txt"],
  ["holdout/phishdb_b.txt", "Phishing.Database", "https://github.com/Phishing-Database/Phishing.Database"],
  ["holdout/army_b.txt", "Phishing Army", "https://phishing.army/"],
] as const) {
  if (!fs.existsSync(dir + file)) continue;
  for (const url of lines(dir + file)) {
    const d = reg(url);
    if (!d || seen.has(d) || url.length > 300) continue;
    seen.add(d);
    phishing.push({ url, source, feed });
  }
}

const tranco = lines(dir + "tranco.csv").map((l) => {
  const [rank, domain] = l.split(",");
  return { rank: Number(rank), domain };
});
let seed = 777;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = (pool: { domain: string }[], n: number) => {
  const out = new Set<string>();
  while (out.size < n) {
    const d = pool[Math.floor(rand() * pool.length)].domain;
    if (!seen.has(d)) out.add(d);
  }
  return [...out];
};
const top = pick(tranco.filter((r) => r.rank <= 100_000), 150);
const tail = pick(tranco.filter((r) => r.rank > 100_000), 250);

const rows = [
  ...phishing.map((p) => ({ url: p.url, label: "phishing", source: p.source, feed: p.feed })),
  ...top.map((d) => ({ url: `https://${d}/`, label: "legitimate", source: "tranco top 100k", feed: "https://tranco-list.eu/" })),
  ...tail.map((d) => ({ url: `https://${d}/`, label: "legitimate", source: "tranco rank > 100k", feed: "https://tranco-list.eu/" })),
];
fs.writeFileSync(dir + "holdout_b.json", JSON.stringify(rows, null, 1));
console.log(`hold-out B: phishing ${phishing.length}, legitimate ${top.length + tail.length}`);
