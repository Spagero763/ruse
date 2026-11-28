import { NextRequest } from "next/server";
import { checkUrl } from "@/lib/engine";
import { allow, clientKey } from "@/lib/limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  if (!allow("check:" + clientKey(req), 30, 60_000)) return Response.json({ error: "Too many checks at once. Try again in a minute." }, { status: 429 });
  const { input } = (await req.json().catch(() => ({}))) as { input?: string };
  const text = input?.trim().slice(0, 2000);
  if (!text) return Response.json({ error: "Paste a link to check." }, { status: 400 });
  return Response.json(await checkUrl(text));
}
