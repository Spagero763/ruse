import { NextRequest } from "next/server";
import { checkUrl } from "@/lib/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Provider endpoint for URL_SCAN_VERDICT: one yes or no on whether the link is safe to open.
// Only a Safe verdict counts as safe; Suspicious, Malicious and Unknown all answer false.
export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url")?.trim();
  if (!url) {
    return Response.json({ url: "", safe: false, verdict: "Unknown", summary: "No url parameter was given." }, { status: 400 });
  }
  if (url.length > 2048) {
    return Response.json({ url: url.slice(0, 2048), safe: false, verdict: "Unknown", summary: "The url is longer than 2048 characters." }, { status: 400 });
  }
  const r = await checkUrl(url);
  const safe = r.verdict === "Safe";
  const answer = safe
    ? `Yes, ${r.url} looks safe to open. ${r.summary}`
    : r.verdict === "Unknown"
      ? `No, ${url} cannot be confirmed safe: it is not a readable web address.`
      : `No, do not open ${r.url}. ${r.summary}`;
  return Response.json(
    {
      answer,
      url: r.url,
      safe,
      verdict: r.verdict,
      summary: r.summary,
      impersonates: r.impersonates,
      signals: r.signals.filter((s) => s.weight !== 0).map((s) => ({ code: s.code, detail: s.detail })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
