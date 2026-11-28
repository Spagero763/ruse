import { NextRequest } from "next/server";
import { checkUrl } from "@/lib/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Provider endpoint for the URL_SAFE_GENERAL intent. Shape follows the intent's response schema.
export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url")?.trim();
  if (!url) {
    return Response.json({ url: "", verdict: "Unknown", detections: 0, summary: "No url parameter was given." }, { status: 400 });
  }
  if (url.length > 2048) {
    return Response.json({ url: url.slice(0, 2048), verdict: "Unknown", detections: 0, summary: "The url is longer than 2048 characters." }, { status: 400 });
  }
  const r = await checkUrl(url);
  return Response.json(
    {
      url: r.url,
      verdict: r.verdict,
      detections: r.detections,
      summary: r.summary,
      impersonates: r.impersonates,
      signals: r.signals.filter((s) => s.weight !== 0).map((s) => ({ code: s.code, detail: s.detail })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
