// Builds the labelled set: live phishing from two public feeds against legitimate sites,
// including hard negatives (real but less-known domains that contain a brand's name).
import fs from "node:fs";
import { parse } from "tldts";
import { BRANDS } from "../engine/src/brands.ts";
import { flat } from "../engine/src/text.ts";

const dir = new URL("./data/", import.meta.url).pathname;
const read = (f: string) => fs.readFileSync(dir + f, "utf8").split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("#"));
const reg = (u: string) => {
  try {
    return parse(new URL(/^https?:\/\//.test(u) ? u : "http://" + u).hostname, { allowPrivateDomains: true }).domain;
  } catch {
    return null;
  }
};

const seen = new Set<string>();
const phishing: { url: string; source: string }[] = [];
for (const [file, source] of [["phishunt.txt", "phishunt.io"], ["openphish.txt", "openphish.com"]] as const) {
  if (!fs.existsSync(dir + file)) continue;
  for (const url of read(file)) {
    const d = reg(url);
    if (!d || seen.has(d) || url.length > 300) continue;
    seen.add(d);
    phishing.push({ url, source });
  }
}

const tranco = read("tranco.csv").map((l) => {
  const [rank, domain] = l.split(",");
  return { rank: Number(rank), domain };
});
const tokens = BRANDS.flatMap((b) => b.tokens.filter((t) => t.length >= 5).map((t) => ({ t, b })));
const official = new Set(BRANDS.flatMap((b) => b.domains));

// Legitimate, outside the top 100k so the popularity allowlist cannot help.
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const tail = tranco.filter((r) => r.rank > 100_000 && !seen.has(r.domain));
const plain: string[] = [];
while (plain.length < 400) {
  const r = tail[Math.floor(rand() * tail.length)];
  if (!plain.includes(r.domain)) plain.push(r.domain);
}
const hard = tail.filter((r) => !official.has(r.domain) && tokens.some(({ t }) => flat(r.domain.split(".")[0]).includes(t))).map((r) => r.domain);
const hardPick: string[] = [];
for (const d of hard) {
  if (hardPick.length >= 200) break;
  if (rand() < 0.5) hardPick.push(d);
}

const logins = [
  "https://accounts.google.com/signin", "https://login.microsoftonline.com/", "https://secure.bankofamerica.com/login/sign-in/signOnV2Screen.go", "https://id.atlassian.com/login",
  "https://appleid.apple.com/sign-in", "https://www.paypal.com/ng/signin", "https://ibank.gtbank.com/ibank3/login.aspx", "https://signin.aws.amazon.com/signin", "https://auth.openai.com/log-in",
  "https://login.live.com/", "https://www.binance.com/en/login", "https://github.com/login", "https://secure.chase.com/web/auth/dashboard", "https://my.dhl.com/", "https://www.netflix.com/login",
  "https://metamask.io/download/", "https://www.zenithbank.com/", "https://login.coinbase.com/signin", "https://x.com/i/flow/login", "https://www.jumia.com.ng/customer/account/login/",
  "https://ibank.accessbankplc.com/", "https://www.opayweb.com/", "https://dashboard.paystack.com/#/login", "https://app.flutterwave.com/login", "https://www.kuda.com/", "https://app.uniswap.org/",
  "https://opensea.io/", "https://www.instagram.com/accounts/login/", "https://web.whatsapp.com/", "https://www.facebook.com/login/",
];

const rows = [
  ...phishing.map((p) => ({ url: p.url, label: "phishing", source: p.source })),
  ...logins.map((url) => ({ url, label: "legitimate", source: "official login page" })),
  ...plain.map((d) => ({ url: `https://${d}/`, label: "legitimate", source: "tranco rank > 100k" })),
  ...hardPick.map((d) => ({ url: `https://${d}/`, label: "legitimate", source: "tranco rank > 100k, contains a brand name" })),
];
fs.writeFileSync(dir + "set.json", JSON.stringify(rows, null, 1));
const count = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
console.log(`phishing ${count((r) => r.label === "phishing")}, legitimate ${count((r) => r.label === "legitimate")} (hard ${hardPick.length}, of ${hard.length} candidates)`);
