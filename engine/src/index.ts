import { domainToUnicode } from "node:url";
import { anatomy, type Anatomy } from "./anatomy.js";
import { inspect, type Signal } from "./inspect.js";
import { listSignals, liveSignals, popularitySignal, type LiveContext } from "./live.js";

export type Verdict = "Safe" | "Suspicious" | "Malicious" | "Unknown";

export interface Report {
  url: string;
  host: string | null;
  domain: string | null;
  verdict: Verdict;
  score: number;
  detections: number;
  impersonates: string | null;
  signals: Signal[];
  summary: string;
  anatomy: Anatomy | null;
}

const PLANTED = new Set(["brand_in_subdomain", "brand_domain_in_subdomain", "brand_in_path", "bait_words_path", "random_label", "date_in_host", "program_download"]);

const IMPERSONATION = new Set(["homoglyph", "brand_suffix_swap", "brand_leet", "brand_in_domain", "typosquat", "brand_domain_in_subdomain", "brand_in_subdomain", "brand_path_on_ip"]);

export function decide(signals: Signal[], official: string | null): { verdict: Verdict; score: number } {
  if (signals.some((s) => s.code === "unparseable")) return { verdict: "Unknown", score: 0 };
  const score = signals.reduce((n, s) => n + s.weight, 0);
  if (signals.some((s) => s.code === "blocklisted")) return { verdict: "Malicious", score };
  if (official) return { verdict: "Safe", score };
  if (score >= 90) return { verdict: "Malicious", score };
  if (score >= 30) return { verdict: "Suspicious", score };
  return { verdict: "Safe", score };
}

function summarise(r: Omit<Report, "summary" | "anatomy">): string {
  const shown = r.signals.filter((s) => s.weight > 0).sort((a, b) => b.weight - a.weight).slice(0, 2).map((s) => s.detail);
  const host = r.host ?? r.url;
  if (r.verdict === "Unknown") return "This could not be read as a web address.";
  if (r.verdict === "Safe") {
    const why = r.signals.find((s) => s.weight < 0)?.detail;
    return why ? `${why}. No sign of impersonation.` : `No sign that ${host} impersonates a known brand, and it is on no blocklist checked.`;
  }
  const lead = r.impersonates ? `${host} looks like a fake ${r.impersonates} site.` : r.verdict === "Malicious" ? `${host} is a known malicious site.` : `${host} shows warning signs.`;
  return `${lead} ${shown.join(". ")}.`.replace(/\.\./g, ".");
}

export async function check(input: string, ctx: LiveContext = {}): Promise<Report> {
  const ins = inspect(input);
  const signals = [...ins.signals];
  if (ins.host && !ins.official) {
    signals.push(...listSignals(ins.host, ins.domain, ins.url, ctx.lists));
    if (!ins.freeHost) signals.push(...popularitySignal(ins.domain, ctx.popular));
    if (ctx.rdap || ctx.dns) signals.push(...(await liveSignals(ins.host, ins.registry, ctx, Boolean(ins.freeHost))));
    const fresh = signals.some((s) => s.code === "new_domain" || s.code === "young_domain" || s.code === "recent_domain");
    if (fresh && signals.some((s) => s.code === "risky_tld" || s.code === "gibberish_name")) {
      signals.push({ code: "new_cheap_site", weight: 12, detail: "A newly registered site on a cheap, throwaway-style name" });
    }
  }
  // An old domain vouches for its name, not for pages planted under it on a hacked site.
  const planted = signals.some((s) => PLANTED.has(s.code));
  if (planted) for (const s of signals) if (s.code === "aged_domain") s.weight = Math.max(s.weight, -5);
  const popular = signals.some((s) => s.code === "popular_domain");
  const kept = popular ? signals.filter((s) => !IMPERSONATION.has(s.code) || s.code === "homoglyph") : signals;
  const { verdict, score } = decide(kept, ins.official);
  const impersonates = verdict === "Safe" ? null : (kept.find((s) => IMPERSONATION.has(s.code))?.brand ?? null);
  const detections = kept.filter((s) => s.code === "blocklisted").length + (impersonates ? 1 : 0) + (kept.some((s) => s.code === "new_domain" || s.code === "young_domain") ? 1 : 0);
  const base = { url: ins.url ?? ins.input, host: ins.host, domain: ins.domain, verdict, score, detections, impersonates, signals: kept };
  const shown = ins.host && ins.host.includes("xn--") ? domainToUnicode(ins.host) : undefined;
  const shownDomain = shown && ins.domain ? domainToUnicode(ins.domain) : ins.domain;
  const map = verdict === "Safe" || verdict === "Unknown" ? anatomy(ins.host, shownDomain, [], shown) : anatomy(ins.host, shownDomain, kept, shown);
  return { ...base, summary: summarise(base), anatomy: map };
}

export { inspect } from "./inspect.js";
export type { Signal } from "./inspect.js";
export type { Blocklist, LiveContext } from "./live.js";
export { BRANDS } from "./brands.js";
export type { Anatomy, Mark } from "./anatomy.js";
