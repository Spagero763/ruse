import { BRANDS } from "./brands.js";
import { HOST_BAIT, type Signal } from "./inspect.js";
import { deleet, flat, skeleton } from "./text.js";

export interface Mark {
  start: number;
  end: number;
  kind: "brand" | "swap" | "bait" | "owner";
  label: string;
}

export interface Anatomy {
  host: string;
  owner: string | null;
  marks: Mark[];
}

const BRAND_CODES = new Set(["homoglyph", "brand_suffix_swap", "brand_leet", "brand_in_domain", "typosquat", "brand_domain_in_subdomain", "brand_in_subdomain"]);

function locate(host: string, token: string): { start: number; end: number; exact: boolean } | null {
  const lower = host.toLowerCase();
  const i = lower.indexOf(token);
  if (i >= 0) return { start: i, end: i + token.length, exact: true };
  for (const len of [token.length, token.length + 1, token.length - 1, token.length + 2]) {
    for (let s = 0; s + len <= lower.length; s++) {
      const w = lower.slice(s, s + len);
      if (/[.]/.test(w)) continue;
      if (deleet(w) === token || flat(skeleton(w)) === token) return { start: s, end: s + len, exact: false };
    }
  }
  return null;
}

// Where each tell sits in the host name, for drawing it on the address itself.
export function anatomy(host: string | null, domain: string | null, signals: Signal[], shownHost?: string): Anatomy | null {
  if (!host) return null;
  const text = shownHost ?? host;
  const marks: Mark[] = [];
  const taken = (a: number, b: number) => marks.some((m) => m.kind !== "owner" && a < m.end && b > m.start);

  for (const s of signals) {
    if (!BRAND_CODES.has(s.code) || !s.brand) continue;
    const brand = BRANDS.find((b) => b.name === s.brand);
    if (!brand) continue;
    const candidates = [...brand.tokens, ...brand.domains.map((d) => d.split(".")[0])].sort((a, b) => b.length - a.length);
    for (const t of candidates) {
      const at = locate(text, t);
      if (at && !taken(at.start, at.end)) {
        const swapped = !at.exact || s.code === "typosquat" || s.code === "brand_leet" || s.code === "homoglyph";
        marks.push({ start: at.start, end: at.end, kind: swapped ? "swap" : "brand", label: swapped ? `${brand.name}, misspelled` : `borrows ${brand.name}` });
        break;
      }
    }
  }
  const lower = text.toLowerCase();
  for (const w of HOST_BAIT) {
    const i = lower.indexOf(w);
    if (i >= 0 && !taken(i, i + w.length)) marks.push({ start: i, end: i + w.length, kind: "bait", label: "bait word" });
  }
  if (domain && lower.endsWith(domain)) {
    const start = lower.length - domain.length;
    marks.push({ start, end: lower.length, kind: "owner", label: "real owner" });
  }
  marks.sort((a, b) => a.start - b.start || (a.kind === "owner" ? 1 : -1));
  return { host: text, owner: domain, marks };
}
