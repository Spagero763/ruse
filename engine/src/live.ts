import { resolve4, resolve6 } from "node:dns/promises";
import type { Signal } from "./inspect.js";

export interface Blocklist {
  name: string;
  hosts: Set<string>;
  urls?: Set<string>;
}

export interface LiveContext {
  lists?: Blocklist[];
  popular?: Map<string, number>;
  rdap?: boolean;
  dns?: boolean;
  timeoutMs?: number;
  now?: () => number;
}

const DAY = 86_400_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

export function listSignals(host: string, domain: string | null, url: string | null, lists: Blocklist[] = []): Signal[] {
  const out: Signal[] = [];
  for (const l of lists) {
    const hit = l.hosts.has(host) || (url ? l.urls?.has(url) || l.urls?.has(url.replace(/\/$/, "")) : false);
    if (hit) out.push({ code: "blocklisted", weight: 100, detail: `Listed by ${l.name}` });
  }
  return out;
}

export function popularitySignal(domain: string | null, popular?: Map<string, number>): Signal[] {
  if (!domain || !popular) return [];
  const rank = popular.get(domain);
  if (rank === undefined) return [];
  return [{ code: "popular_domain", weight: rank <= 10_000 ? -70 : -50, detail: `${domain} is among the most visited sites (rank ${rank.toLocaleString("en")})` }];
}

// Registrars that sell almost only to large companies protecting their names.
const BRAND_REGISTRARS = /markmonitor|csc corporate|corporation service company|com laude|safenames|brandsight|nom-iq|godaddy corporate|lexsynergy|ebrand|authentic web|clarivate|corsearch|fairwinds|appdetex|ascio|instra|netnames/i;

export interface Registration {
  created: number | null;
  registrar: string | null;
}

const UA = "ruse-link-check/0.1 (+https://github.com)";
let bootstrap: Promise<Map<string, string>> | null = null;

// IANA's list of which RDAP server answers for each top-level domain.
function rdapServers(timeoutMs: number): Promise<Map<string, string>> {
  bootstrap ??= (async () => {
    const res = await withTimeout(fetch("https://data.iana.org/rdap/dns.json", { headers: { "user-agent": UA } }), Math.max(timeoutMs, 8000));
    const map = new Map<string, string>();
    if (!res || !res.ok) {
      bootstrap = null;
      return map;
    }
    const body = (await res.json()) as { services: [string[], string[]][] };
    for (const [tlds, urls] of body.services) {
      const base = urls.find((u) => u.startsWith("https://")) ?? urls[0];
      for (const t of tlds) map.set(t.toLowerCase(), base.endsWith("/") ? base : base + "/");
    }
    return map;
  })();
  return bootstrap;
}

export async function registration(domain: string, timeoutMs: number): Promise<Registration | null> {
  const tld = domain.split(".").pop() ?? "";
  const base = (await rdapServers(timeoutMs)).get(tld);
  if (!base) return null;
  const res = await withTimeout(fetch(`${base}domain/${encodeURIComponent(domain)}`, { headers: { accept: "application/rdap+json", "user-agent": UA }, redirect: "follow" }), timeoutMs);
  if (!res || !res.ok) return null;
  type Entity = { roles?: string[]; vcardArray?: [string, [string, object, string, string][]] };
  const body = await withTimeout(res.json() as Promise<{ events?: { eventAction: string; eventDate: string }[]; entities?: Entity[] }>, timeoutMs);
  if (!body) return null;
  const reg = body.events?.find((e) => e.eventAction === "registration")?.eventDate;
  const t = reg ? Date.parse(reg) : NaN;
  const ent = body.entities?.find((e) => e.roles?.includes("registrar"));
  const fn = ent?.vcardArray?.[1]?.find((f) => f[0] === "fn")?.[3] ?? null;
  return { created: Number.isFinite(t) ? t : null, registrar: fn };
}

export async function liveSignals(host: string, domain: string | null, ctx: LiveContext, onPlatform = false): Promise<Signal[]> {
  const out: Signal[] = [];
  const ms = ctx.timeoutMs ?? 4000;
  const now = ctx.now ?? Date.now;
  const tasks: Promise<void>[] = [];

  if (ctx.rdap && domain && !onPlatform) {
    tasks.push(
      registration(domain, ms).then((r) => {
        if (!r) return;
        if (r.registrar && BRAND_REGISTRARS.test(r.registrar)) out.push({ code: "brand_registrar", weight: -60, detail: `Registered through ${r.registrar}, a registrar used by large companies to protect their names` });
        if (r.created === null) return;
        const days = Math.floor((now() - r.created) / DAY);
        if (days < 7) out.push({ code: "new_domain", weight: 35, detail: `Registered ${days} day${days === 1 ? "" : "s"} ago` });
        else if (days < 30) out.push({ code: "young_domain", weight: 25, detail: `Registered ${days} days ago` });
        else if (days < 180) out.push({ code: "recent_domain", weight: 10, detail: `Registered ${Math.round(days / 30)} months ago` });
        else if (days > 1095) out.push({ code: "aged_domain", weight: -25, detail: `Registered ${Math.floor(days / 365)} years ago` });
        else if (days > 365) out.push({ code: "aged_domain", weight: -12, detail: "Registered over a year ago" });
      }),
    );
  }
  if (ctx.dns) {
    tasks.push(
      Promise.all([withTimeout(resolve4(host), ms), withTimeout(resolve6(host), ms)]).then(([a, b]) => {
        if (!a?.length && !b?.length) out.push({ code: "no_dns", weight: 5, detail: "The host does not resolve right now" });
      }),
    );
  }
  await Promise.all(tasks);
  return out;
}
