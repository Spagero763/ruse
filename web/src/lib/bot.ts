import "server-only";
import type { Report } from "@ruse/engine";
import { checkUrl } from "@/lib/engine";
import { buy, receiptUrl, type Purchase } from "@/lib/telegraph";
import { allow } from "@/lib/limit";

const API = () => `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}`;

type Entity = { type: string; offset: number; length: number; url?: string };
export type Update = {
  update_id: number;
  message?: { message_id: number; chat: { id: number; type: string }; text?: string; caption?: string; entities?: Entity[]; caption_entities?: Entity[] };
};

async function tg<T = unknown>(method: string, body: Record<string, unknown>): Promise<T | null> {
  const res = await fetch(`${API()}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!res) return null;
  const j = (await res.json().catch(() => null)) as { ok: boolean; result: T } | null;
  return j?.ok ? j.result : null;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Break links so Telegram does not turn a scam address into something tappable.
const defang = (s: string) => esc(s.replace(/^https?:\/\//, "").replace(/\./g, "[.]"));
const defangText = (s: string) => esc(s.replace(/\b((?:[a-z0-9-]+\.)+[a-z]{2,})\b/gi, (d) => d.replace(/\./g, "[.]")));

export function findLink(text: string, entities: Entity[] = []): string | null {
  for (const e of entities) {
    if (e.type === "text_link" && e.url) return e.url;
    if (e.type === "url") return [...text].slice(e.offset, e.offset + e.length).join("");
  }
  const m = text.match(/\b((?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s]*)?)/i);
  return m ? m[1] : null;
}

const HEAD: Record<Report["verdict"], string> = {
  Malicious: "⛔ <b>Do not open or pay.</b>",
  Suspicious: "⚠️ <b>Be careful.</b>",
  Safe: "✅ <b>No warning signs found.</b>",
  Unknown: "❔ <b>Could not read that as a link.</b>",
};

export function card(r: Report, n: Purchase | null | "pending"): string {
  const lines = [HEAD[r.verdict], ""];
  if (r.impersonates && r.verdict !== "Safe") lines.push(`This looks like a fake <b>${esc(r.impersonates)}</b> page.`, "");
  lines.push(`<code>${defang(r.host ?? r.url)}</code>`, "");
  const reasons = r.signals.filter((s) => s.weight > 0).sort((a, b) => b.weight - a.weight).slice(0, 3);
  const comfort = r.signals.filter((s) => s.weight < 0).slice(0, 2);
  for (const s of r.verdict === "Safe" ? comfort : reasons) lines.push(`• ${defangText(s.detail)}`);
  if (r.verdict === "Safe") lines.push("", "<i>A clean result is not a guarantee. Never share a PIN, OTP or seed phrase on any site.</i>");
  if (n === "pending") {
    lines.push("", "<i>Buying a second opinion from the Telegraph network…</i>");
  } else if (n?.ok && n.result && typeof n.result === "object") {
    const v = String((n.result as { verdict?: string }).verdict ?? "?");
    lines.push("", `Second opinion bought from the Telegraph network (${esc(n.miner ?? "ranked provider")}): <b>${esc(v)}</b>`);
    if (n.signalHash) lines.push(`<a href="${receiptUrl(n.signalHash)}">Receipt</a>`);
  } else if (n) {
    lines.push("", "<i>The Telegraph network did not answer in time, so this verdict is from Ruse alone.</i>");
  }
  return lines.join("\n");
}

const START = [
  "Send me a link before you log in, pay or connect a wallet.",
  "",
  "I check whether it pretends to be a bank, wallet, delivery company or store, how new the site is, and whether it is on public scam lists.",
  "",
  "Forward a message with a link, or paste one here.",
  "",
  "Each check also asks the Telegraph network for a second opinion. Requests there are public, so do not send links that contain private details.",
].join("\n");

export async function handle(update: Update): Promise<void> {
  const m = update.message;
  if (!m) return;
  const text = m.text ?? m.caption ?? "";
  if (/^\/(start|help)\b/.test(text)) {
    await tg("sendMessage", { chat_id: m.chat.id, text: START });
    return;
  }
  const link = findLink(text, m.entities ?? m.caption_entities);
  if (!link) {
    if (m.chat.type === "private") await tg("sendMessage", { chat_id: m.chat.id, text: "Send a link to check, like a payment page, a store or a login page." });
    return;
  }
  const wait = await tg<{ message_id: number }>("sendMessage", { chat_id: m.chat.id, text: `Checking ${link.replace(/^https?:\/\//, "").replace(/\./g, "[.]")} …`, reply_to_message_id: m.message_id, disable_web_page_preview: true });
  const purchase = allow("tg:" + m.chat.id, 6, 10 * 60_000) ? buy("URL_SAFE_GENERAL", { url: link }, { timeoutMs: 55_000 }) : Promise.resolve(null);
  const report = await checkUrl(link);
  const base = { chat_id: m.chat.id, parse_mode: "HTML", disable_web_page_preview: true };
  let id = wait?.message_id;
  if (id) await tg("editMessageText", { ...base, message_id: id, text: card(report, "pending") });
  else id = (await tg<{ message_id: number }>("sendMessage", { ...base, text: card(report, "pending") }))?.message_id;
  const network = await purchase;
  if (id) await tg("editMessageText", { ...base, message_id: id, text: card(report, network) });
}
