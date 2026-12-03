import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { check, type Blocklist, type LiveContext, type Report } from "@ruse/engine";

// URLhaus's own exports need a key since Oct; malware-filter mirrors the online list as host or host/path.
const FEEDS: { name: string; url: string; kind: "urls" | "hosts" | "paths" }[] = [
  { name: "OpenPhish", url: "https://openphish.com/feed.txt", kind: "urls" },
  { name: "Phishing Army", url: "https://phishing.army/download/phishing_army_blocklist.txt", kind: "hosts" },
  { name: "URLhaus", url: "https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-online.txt", kind: "paths" },
];
const REFRESH_MS = 30 * 60_000;

let popular: Promise<Map<string, number>> | null = null;
let lists: { at: number; value: Promise<Blocklist[]> } | null = null;

function loadPopular() {
  popular ??= readFile(path.join(process.cwd(), "data", "popular.txt"), "utf8").then((t) => {
    const m = new Map<string, number>();
    t.split("\n").forEach((d, i) => d && m.set(d.trim(), i + 1));
    return m;
  });
  return popular;
}

async function fetchFeed(f: (typeof FEEDS)[number]): Promise<Blocklist | null> {
  try {
    const res = await fetch(f.url, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "ruse-link-check/0.1" } });
    if (!res.ok) return null;
    const lines = (await res.text()).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && !l.startsWith("!"));
    const hosts = new Set<string>();
    const urls = new Set<string>();
    for (const l of lines) {
      if (f.kind === "hosts") hosts.add(l.toLowerCase());
      else if (f.kind === "paths") {
        const e = l.replace(/^\|\|/, "").replace(/\^?(\$.*)?$/, "");
        if (!e || /[*|]/.test(e)) continue;
        const slash = e.indexOf("/");
        if (slash < 0) hosts.add(e.toLowerCase());
        else for (const s of ["http://", "https://"]) urls.add(s + e.slice(0, slash).toLowerCase() + e.slice(slash));
      } else {
        urls.add(l);
        try {
          const u = new URL(l);
          if (u.pathname === "/" || u.pathname === "") hosts.add(u.hostname.toLowerCase());
        } catch {}
      }
    }
    return { name: f.name, hosts, urls };
  } catch {
    return null;
  }
}

function loadLists() {
  if (!lists || Date.now() - lists.at > REFRESH_MS) {
    const value = Promise.all(FEEDS.map(fetchFeed)).then((r) => r.filter((x): x is Blocklist => x !== null));
    lists = { at: Date.now(), value };
  }
  return lists.value;
}

export async function context(): Promise<LiveContext> {
  const [p, l] = await Promise.all([loadPopular(), loadLists()]);
  return { popular: p, lists: l, rdap: true, timeoutMs: 7000 };
}

export async function checkUrl(input: string): Promise<Report> {
  return check(input, await context());
}
