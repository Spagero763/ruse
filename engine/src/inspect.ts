import { parse } from "tldts";
import { domainToUnicode } from "node:url";
import { BRANDS, type Brand } from "./brands.js";
import { deleet, editDistance, flat, segments, skeleton } from "./text.js";

export interface Signal {
  code: string;
  weight: number;
  detail: string;
  brand?: string;
}

export interface Inspection {
  input: string;
  url: string | null;
  host: string | null;
  domain: string | null;
  registry: string | null;
  freeHost: string | null;
  official: string | null;
  signals: Signal[];
}

export const HOST_BAIT = ["login", "signin", "logon", "verify", "verification", "secure", "security", "account", "update", "wallet", "seed", "recover", "restore", "airdrop", "claim", "billing", "unlock", "support", "confirm", "auth", "payment", "refund", "bonus", "giveaway", "kyc", "validate", "reward", "helpdesk", "suspend", "locked", "webscr", "redeliver", "parcel", "customs", "invoice", "connect", "dapp", "sync", "migrate", "unblock"];

const RISKY_TLD = new Set(["top", "xyz", "click", "live", "shop", "info", "icu", "cyou", "cfd", "sbs", "rest", "lol", "buzz", "monster", "quest", "gq", "tk", "ml", "cf", "ga", "cn", "ru", "su", "best", "bond", "support", "online", "site", "website", "store", "link", "cc", "pw", "vip", "win", "work", "fit", "mom", "zip", "mov", "help", "services", "life", "today", "digital", "network", "finance", "claims"]);

const FREE_HOSTS = ["pages.dev", "workers.dev", "vercel.app", "netlify.app", "web.app", "firebaseapp.com", "github.io", "gitbook.io", "blogspot.com", "blogspot.co.il", "blogspot.co.uk", "blogspot.com.br", "blogspot.in", "blogspot.ca", "blogspot.fr", "blogspot.de", "blogspot.co.id", "blogspot.mx", "weebly.com", "wixsite.com", "000webhostapp.com", "glitch.me", "repl.co", "replit.app", "ngrok.io", "ngrok-free.app", "r2.dev", "onrender.com", "herokuapp.com", "surge.sh", "framer.app", "webflow.io", "square.site", "godaddysites.com", "carrd.co", "notion.site", "sites.google.com", "s3.amazonaws.com", "azurewebsites.net", "translate.goog", "ipfs.io", "dweb.link", "fleek.co", "previewship.net", "lovable.app", "bolt.new", "myshopify.com", "wordpress.com", "jimdosite.com", "mystrikingly.com", "web3forms.com", "formspree.io", "typedream.app"];

const SHORT_TOKEN = 5;

// Files that install or run something: fake bank-app APKs are the usual one.
const PROGRAM = /\.(apk|xapk|apks|exe|scr|msi|bat|cmd|com|pif|jar|vbs|ps1|hta|lnk|dmg|pkg|iso)$/i;

// Strings no one would pick as a name: long consonant runs or almost no vowels.
export function gibberish(label: string): boolean {
  const s = label.toLowerCase().replace(/[^a-z]/g, "");
  if (s.length < 6) return false;
  const vowels = (s.match(/[aeiouy]/g) ?? []).length;
  return vowels / s.length < 0.2 || /[^aeiouy]{5,}/.test(s);
}

function officialFor(host: string, domain: string | null): Brand | null {
  for (const b of BRANDS) {
    for (const d of b.domains) {
      if (host === d || host.endsWith("." + d) || domain === d) return b;
    }
  }
  return null;
}

// English words that happen to contain a brand token.
const CONTAINERS: Record<string, string[]> = {
  chase: ["purchase", "purchasing", "chaser"],
  stripe: ["striped", "stripes", "pinstripe"],
  apple: ["pineapple", "applesauce", "grapple"],
  amazon: ["amazonas", "amazonia"],
  discord: ["discordia", "discordant"],
  outlook: ["outlooks"],
  kraken: ["krakend"],
  adobe: ["adobeworld"],
  yahoo: ["yahoos"],
  shopee: ["shopeasy"],
  temu: ["temuco"],
};

function stripContainers(s: string, token: string): string {
  let out = s;
  for (const w of CONTAINERS[token] ?? []) out = out.split(w).join("");
  return out;
}

function tokenIn(text: string, token: string): boolean {
  if (token.length >= SHORT_TOKEN) return stripContainers(flat(text), token).includes(token) || stripContainers(deleet(text), token).includes(token);
  const segs = segments(text);
  if (segs.includes(token)) return true;
  const ds = segments(text.replace(/[0-9@$]/g, (c) => ({ "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s" })[c] ?? c));
  if (ds.includes(token)) return true;
  // short brand fused with bait, e.g. dhlparcel, opaylogin
  return segs.some((s) => (s.startsWith(token) || s.endsWith(token)) && HOST_BAIT.some((w) => s === token + w || s === w + token));
}

export function inspect(input: string): Inspection {
  const raw = input.trim();
  const out: Inspection = { input: raw, url: null, host: null, domain: null, registry: null, freeHost: null, official: null, signals: [] };
  const add = (code: string, weight: number, detail: string, brand?: string) => out.signals.push({ code, weight, detail, brand });

  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : "http://" + raw);
  } catch {
    add("unparseable", 0, "Not a URL that can be parsed");
    return out;
  }
  if (!/^https?:$/.test(u.protocol)) {
    add("scheme", 25, `Uses the ${u.protocol.replace(":", "")} scheme, not a web page`);
  }
  out.url = u.href;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  out.host = host;
  if (u.username || /^[^/]*@/.test(raw.replace(/^[a-z]+:\/\//i, ""))) add("userinfo", 30, "Text before an @ in the address hides the real host");

  const p = parse(host, { allowPrivateDomains: true });
  if (p.isIp) {
    add("ip_host", 30, `Host is a bare IP address (${host})`);
    const pathHit = BRANDS.find((b) => b.tokens.some((t) => t.length >= SHORT_TOKEN && flat(u.pathname).includes(t)));
    if (pathHit) add("brand_path_on_ip", 35, `Brand ${pathHit.name} named in the path of an IP-hosted page`, pathHit.name);
    return out;
  }
  const domain = p.domain;
  out.domain = domain;
  if (!domain || !p.publicSuffix) {
    add("no_registrable_domain", 10, "No registrable domain found");
    return out;
  }

  const official = officialFor(host, domain);
  if (official) {
    out.official = official.name;
    add("official_domain", -100, `${domain} is an official ${official.name} domain`, official.name);
    return out;
  }

  const unicodeHost = host.includes("xn--") ? domainToUnicode(host) : host;
  const sld = p.domainWithoutSuffix ?? "";
  const sub = p.subdomain ?? "";
  const tld = p.publicSuffix.split(".").pop() ?? "";
  const freeHost = FREE_HOSTS.find((f) => host === f || host.endsWith("." + f) || p.publicSuffix === f) ?? null;
  out.freeHost = freeHost;
  out.registry = parse(host).domain;

  if (unicodeHost !== host) {
    add("punycode", 15, `Internationalised name, shown as ${unicodeHost}`);
  }
  const uSld = parse(unicodeHost, { allowPrivateDomains: true }).domainWithoutSuffix ?? sld;
  const skel = skeleton(uSld);

  let brandHit = false;
  let pathBrand: string | null = null;
  for (const b of BRANDS) {
    const officialSlds = b.domains.map((d) => parse(d, { allowPrivateDomains: true }).domainWithoutSuffix ?? d);

    if (unicodeHost !== host && officialSlds.some((o) => skel === o || b.tokens.some((t) => t.length >= SHORT_TOKEN && flat(skel).includes(t)))) {
      add("homoglyph", 60, `${unicodeHost} uses lookalike characters to spell ${b.name}`, b.name);
      brandHit = true;
      continue;
    }
    if (officialSlds.includes(sld)) {
      add("brand_suffix_swap", 25, `${b.name}'s name on a suffix it does not use (${domain})`, b.name);
      brandHit = true;
      continue;
    }
    const tok = b.tokens.find((t) => tokenIn(sld, t));
    if (tok) {
      const viaLeet = tok.length >= SHORT_TOKEN && !flat(sld).includes(tok);
      add(viaLeet ? "brand_leet" : "brand_in_domain", viaLeet ? 50 : 30, viaLeet ? `${domain} spells ${b.name} with swapped characters` : `${domain} contains ${b.name}'s name but is not one of its domains`, b.name);
      brandHit = true;
      continue;
    }
    const near = sld.length >= 5 ? officialSlds.find((o) => o.length >= 5 && o !== sld && editDistance(deleet(sld) || sld, o) <= (o.length >= 9 ? 2 : 1)) : undefined;
    if (near) {
      add("typosquat", 45, `${domain} is one or two keystrokes from ${near}, a ${b.name} domain`, b.name);
      brandHit = true;
      continue;
    }
    if (sub) {
      const officialInSub = b.domains.find((d) => sub === d || sub.endsWith("." + d) || sub.includes(d + "."));
      if (officialInSub) {
        add("brand_domain_in_subdomain", 55, `${officialInSub} is placed in front of the real domain ${domain}`, b.name);
        brandHit = true;
        continue;
      }
      const st = b.tokens.find((t) => tokenIn(sub, t));
      if (st) {
        add("brand_in_subdomain", 30, `Subdomain names ${b.name} on ${domain}`, b.name);
        brandHit = true;
        continue;
      }
    }
    if (!brandHit && !pathBrand) {
      const segs = u.pathname.toLowerCase().split(/[/._-]+/).filter(Boolean);
      const folder = b.tokens.find((t) => segs.some((s) => s === t || (t.length >= SHORT_TOKEN && (s.startsWith(t) || s.endsWith(t)))));
      const loose = folder ?? b.tokens.find((t) => t.length >= SHORT_TOKEN && flat(u.pathname + u.search).includes(t));
      if (loose) {
        pathBrand = b.name;
        add("brand_in_path", folder ? 30 : 20, folder ? `A ${b.name} folder sits on an unrelated site` : `Path names ${b.name} on an unrelated site`, b.name);
      }
    }
  }

  const hostBait = HOST_BAIT.filter((w) => flat(host).includes(w));
  if (hostBait.length) add("bait_words_host", Math.min(24, hostBait.length * 8), `Address uses ${hostBait.slice(0, 3).join(", ")}`);
  const pathBait = HOST_BAIT.filter((w) => flat(u.pathname).includes(w));
  if (pathBait.length) add("bait_words_path", Math.min(12, pathBait.length * 4), `Path uses ${pathBait.slice(0, 3).join(", ")}`);

  if (RISKY_TLD.has(tld)) add("risky_tld", 10, `.${tld} is a suffix heavily used for throwaway sites`);
  if (freeHost) add("free_host", brandHit || hostBait.length ? 18 : 12, `Hosted on ${freeHost}, where anyone can publish in minutes`);
  if (pathBrand && (pathBait.length || /\.(php|aspx?)$/i.test(u.pathname))) add("brand_login_path", 15, `A ${pathBrand} sign-in or payment script on someone else's site`);

  const lead = freeHost ? host.slice(0, host.length - freeHost.length - 1).split(".").pop() ?? "" : sub.split(".").pop() || sld;
  if (/(^|[^0-9])\d{2}-\d{2}-20\d{2}([^0-9]|$)/.test(host)) add("date_in_host", 20, "A date is stamped into the address, typical of mass-produced pages");
  if (lead.length >= 12 && (lead.match(/[a-z]\d|\d[a-z]/g) ?? []).length >= 4) add("random_label", freeHost ? 22 : 12, `${lead} reads as machine-generated`);
  else if (freeHost && (/^[a-z]+-[a-z]+-[a-z]+$/.test(lead) || gibberish(lead))) add("random_label", 12, `${lead} reads as an auto-generated name`);
  if (!freeHost && !brandHit && gibberish(sld)) add("gibberish_name", 10, `${sld} is not a word or a name`);
  const labels = host.split(".");
  if (labels.length >= 5) add("deep_subdomain", 8, `${labels.length} levels deep`);
  if ((sld.match(/-/g) ?? []).length >= 3) add("hyphen_chain", 8, "Many hyphens in the domain name");
  if (/[a-z]\d|\d[a-z]/.test(sld) && sld.length > 6) add("mixed_digits", 4, "Digits mixed into the name");
  if (host.length > 50) add("long_host", 6, "Unusually long host name");
  if (/\.(html?|php|aspx?)$/i.test(u.pathname) && pathBait.length) add("form_page", 4, "Points at a script or page file with bait words");
  let file = u.pathname.split("/").pop() ?? "";
  try {
    file = decodeURIComponent(file);
  } catch {}
  if (PROGRAM.test(file)) add("program_download", 35, `Downloads a program (${file}) instead of opening a page`);

  return out;
}
