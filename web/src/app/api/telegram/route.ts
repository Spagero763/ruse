import { NextRequest } from "next/server";
import { after } from "next/server";
import { handle, type Update } from "@/lib/bot";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret && req.headers.get("x-telegram-bot-api-secret-token") !== secret) return new Response("forbidden", { status: 403 });
  const update = (await req.json().catch(() => null)) as Update | null;
  if (update) after(() => handle(update));
  return new Response("ok");
}
