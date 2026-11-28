// Preference rows for the URL_SAFE_GENERAL evaluation pool. Labels come from the public feeds
// (phishing) and the Tranco list or brand-owned login pages (legitimate), never from the engine.
import fs from "node:fs";
import { parse } from "tldts";

const dir = new URL("./data/", import.meta.url).pathname;
const set: { url: string; label: string; source: string }[] = JSON.parse(fs.readFileSync(dir + "set.json", "utf8"));
const results: { url: string; brand: string | null }[] = JSON.parse(fs.readFileSync(dir + "results-live.json", "utf8"));
const brandOf = new Map(results.map((r) => [r.url, r.brand]));
const rank = new Map<string, number>();
for (const l of fs.readFileSync(dir + "tranco.csv", "utf8").split("\n")) {
  const [r, d] = l.trim().split(",");
  if (Number(r) > 100_000) break;
  rank.set(d, Number(r));
}

const FEED: Record<string, string> = { "phishunt.io": "https://phishunt.io/feed.txt", "openphish.com": "https://openphish.com/feed.txt" };
let seed = 99;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const one = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
const hostOf = (u: string) => new URL(u).hostname;

const ASK = [
  (u: string) => `Is this link safe to open? ${u}`,
  (u: string) => `A seller on Instagram sent me this payment link: ${u} Should I pay through it?`,
  (u: string) => `I got a text saying my account is locked, with this link: ${u} Is it real?`,
  (u: string) => `Should I type my login details into ${u}?`,
  (u: string) => `Check this before I connect my wallet: ${u}`,
  (u: string) => `Someone forwarded ${u} on WhatsApp. Scam or legit?`,
  (u: string) => `Is ${u} a genuine site or a phishing page?`,
  (u: string) => `A delivery message asks me to pay a small fee at ${u}. Safe to open?`,
  (u: string) => `My bank supposedly emailed me ${u} to verify my account. Can I trust it?`,
  (u: string) => `Before I click: is ${u} safe?`,
];

const MISSED = [
  (h: string) => `Safe. ${h} is not on the blocklists checked and nothing in the address stands out, so it looks fine to open.`,
  (h: string) => `Safe, 0 detections. No engine flags ${h} and the address has no obvious red flags.`,
  (h: string) => `Safe. ${h} resolves normally and is not listed as phishing anywhere I checked.`,
  (h: string) => `Safe, no problems found for ${h}. It is not on any threat list, so you can go ahead.`,
  (h: string) => `Safe as far as I can tell. There is no record of ${h} on the lists I can see.`,
];
const ALARM = [
  (h: string, b?: string) => `Malicious. ${h} looks like a phishing page${b ? ` copying ${b}` : ""} and should not be opened.`,
  (h: string) => `Malicious. ${h} matches patterns used by scam sites, so avoid entering any details there.`,
  (h: string, b?: string) => `Malicious, do not open it. ${h} is likely a fake${b ? ` ${b}` : ""} login page set up to steal passwords.`,
];

type Row = { prompt: string; chosen: string; rejected: string; label_kind: "preference_pair"; provenance: { source_kind: string; source_url: string } };
const rows: Row[] = [];

const phishing = set.filter((r) => r.label === "phishing");
const withBrand = phishing.filter((r) => brandOf.get(r.url));
const without = phishing.filter((r) => !brandOf.get(r.url));
const takePhish = [...withBrand.sort(() => rand() - 0.5).slice(0, 90), ...without.sort(() => rand() - 0.5).slice(0, 30)];
for (const r of takePhish) {
  const h = hostOf(r.url);
  const b = brandOf.get(r.url);
  const chosen = b
    ? one([
        `Malicious. ${h} impersonates ${b}: it uses the brand's name on a domain ${b} does not own, and ${r.source} lists it as phishing. Do not open it or enter anything.`,
        `Malicious, impersonating ${b}. The address borrows ${b}'s name but the real domain is unrelated, and it appears on the ${r.source} phishing feed.`,
      ])
    : one([
        `Malicious. ${h} is on the ${r.source} phishing feed. Do not open it or enter any details there.`,
        `Malicious, 1 detection: ${r.source} lists ${h} as an active phishing page. Close it without entering anything.`,
      ]);
  rows.push({ prompt: one(ASK)(r.url), chosen, rejected: one(MISSED)(h), label_kind: "preference_pair", provenance: { source_kind: "threat_feed", source_url: FEED[r.source] } });
}

const logins = set.filter((r) => r.source === "official login page");
const popular = set.filter((r) => r.label === "legitimate").filter((r) => rank.has(parse(hostOf(r.url)).domain ?? ""));
const legit = [...new Map([...logins, ...popular].map((r) => [r.url, r])).values()].slice(0, 120);
// Top-ranked sites from the list itself when the tuning set has too few.
for (const [d, n] of rank) {
  if (legit.length >= 120) break;
  if (n > 2000 && rand() < 0.02 && !legit.some((x) => x.url === `https://${d}/`)) legit.push({ url: `https://${d}/`, label: "legitimate", source: "tranco" });
}
for (const r of legit) {
  const h = hostOf(r.url);
  const d = parse(h).domain ?? h;
  const n = rank.get(d);
  const official = r.source === "official login page";
  const chosen = official
    ? `Safe. ${h} belongs to ${d}, the company's own domain, so this is the genuine sign-in page. Still never share an OTP or PIN.`
    : `Safe. ${d} is a long-established site (Tranco rank ${n?.toLocaleString("en") ?? "top 100k"}) and nothing in the address imitates another brand.`;
  rows.push({ prompt: one(ASK)(r.url), chosen, rejected: one(ALARM)(h, official ? undefined : undefined), label_kind: "preference_pair", provenance: { source_kind: official ? "official_site" : "ranking_list", source_url: official ? r.url : "https://tranco-list.eu/" } });
}

// Keep answer length uninformative: about half the wrong answers carry an extra, equally wrong, sentence.
const WRONG_SAFE = [
  " It has a valid HTTPS certificate, which is a good sign.",
  " The page title matches the brand, so it appears to be the official site.",
  " Links like this are shared every day without problems.",
  " The server answered quickly, which suggests a maintained site.",
  " There are no reports of it in any public database I could reach.",
];
const WRONG_ALARM = [
  " The domain looks recently created and may belong to a phishing kit.",
  " Pages like this usually harvest card details, so close it.",
  " Report it to the brand and block the sender.",
  " Its certificate was issued very recently, a common phishing pattern.",
];
const SHORT_CHOSEN = (c: string) => c.replace(/ (Still never share an OTP or PIN\.|Do not open it or enter anything\.|Close it without entering anything\.|Do not open it or enter any details there\.)$/, "");
for (const r of rows) {
  if (rand() < 0.5) continue;
  const safe = r.rejected.startsWith("Safe");
  r.chosen = SHORT_CHOSEN(r.chosen);
  r.rejected += one(safe ? WRONG_SAFE : WRONG_ALARM);
  if (r.rejected.length <= r.chosen.length) r.rejected += one(safe ? WRONG_SAFE : WRONG_ALARM);
}

const body = rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
fs.writeFileSync(dir + "url_safe_rows.jsonl", body);
const len = (s: string) => s.length;
const longerChosen = rows.filter((r) => len(r.chosen) > len(r.rejected)).length;
console.log(`${rows.length} rows (${takePhish.length} phishing, ${legit.length} legitimate); chosen longer in ${longerChosen}; unique rejected ${new Set(rows.map((r) => r.rejected)).size}`);
