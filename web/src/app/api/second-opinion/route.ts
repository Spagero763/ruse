import { NextRequest } from "next/server";
import { allow, clientKey } from "@/lib/limit";
import { buy, receiptUrl } from "@/lib/telegraph";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Buys the network's ranked answer for the same link, paid per request from the buyer wallet.
export async function POST(req: NextRequest) {
  if (!allow("buy:" + clientKey(req), 6, 10 * 60_000)) return Response.json({ ok: false, error: "limit" }, { status: 429 });
  const { input } = (await req.json().catch(() => ({}))) as { input?: string };
  const url = input?.trim().slice(0, 2000);
  if (!url) return Response.json({ ok: false, error: "missing" }, { status: 400 });
  const p = await buy("URL_SAFE_GENERAL", { url }, { timeoutMs: 55_000 });
  const verdict = p.ok && p.result && typeof p.result === "object" ? String((p.result as { verdict?: unknown }).verdict ?? "") : null;
  return Response.json({
    ok: p.ok && Boolean(verdict),
    verdict,
    provider: p.miner,
    costUsd: p.costUsd,
    ms: p.ms,
    receipt: p.signalHash ? receiptUrl(p.signalHash) : null,
    signalHash: p.signalHash,
  });
}
