"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { Mark, Report } from "@ruse/engine";

type Opinion = { ok: boolean; verdict: string | null; provider: string | null; costUsd: number | null; receipt: string | null; error?: string };

const TRIES = [
  "https://gtbank-online.ng-secure-login.com/ibank",
  "https://paypa1-secure-login.com/verify",
  "https://ibank.gtbank.com/ibank3/login.aspx",
];

const TONE: Record<Report["verdict"], { chip: string; label: string; line: (r: Report) => string }> = {
  Malicious: { chip: "danger", label: "Malicious", line: (r) => (r.impersonates ? `A fake ${r.impersonates} page. Do not open it or pay.` : "A known scam page. Do not open it or pay.") },
  Suspicious: { chip: "caution", label: "Suspicious", line: (r) => (r.impersonates ? `This looks like a fake ${r.impersonates} page` : "This link shows warning signs") },
  Safe: { chip: "clear", label: "No warning signs", line: () => "Nothing here pretends to be someone else" },
  Unknown: { chip: "unknown", label: "Unreadable", line: () => "That could not be read as a link" },
};

function pieces(host: string, marks: Mark[]) {
  const owner = marks.find((m) => m.kind === "owner");
  const tells = marks.filter((m) => m.kind !== "owner");
  const out: { text: string; tell: Mark["kind"] | null; owned: boolean }[] = [];
  for (let i = 0; i < host.length; i++) {
    const tell = tells.find((m) => i >= m.start && i < m.end)?.kind ?? null;
    const owned = owner ? i >= owner.start && i < owner.end : false;
    const last = out[out.length - 1];
    if (last && last.tell === tell && last.owned === owned) last.text += host[i];
    else out.push({ text: host[i], tell, owned });
  }
  return out;
}

function Address({ report, instant }: { report: Report; instant?: boolean }) {
  const still = useReducedMotion() || instant;
  const a = report.anatomy;
  if (!a) return null;
  const parts = pieces(a.host, a.marks);
  let path = "";
  try {
    const u = new URL(report.url);
    path = (u.pathname === "/" ? "" : u.pathname) + u.search;
  } catch {}
  const kinds = new Set(a.marks.map((m) => m.kind));
  return (
    <>
      <div className="address mono" aria-label={`Address ${a.host}`}>
        {parts.map((p, i) => (
          <motion.span
            key={i}
            className={[p.tell ? `tell ${p.tell}` : "seg", p.owned ? "owner" : ""].join(" ")}
            initial={still ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: still ? 0 : 0.04 * i, duration: 0.22 }}
          >
            {p.text.split(/(?<=[.-])/).map((bit, j) => (
              <span key={j}>
                {bit}
                <wbr />
              </span>
            ))}
          </motion.span>
        ))}
        {path && <span style={{ color: "var(--muted)", fontSize: "0.7em" }}>{path.length > 48 ? path.slice(0, 48) + "…" : path}</span>}
      </div>
      <div className="legend">
        {(kinds.has("brand") || kinds.has("swap")) && (
          <span>
            <i style={{ background: "var(--danger-wash)", outline: "1px solid var(--danger)" }} />
            {kinds.has("swap") ? "a brand name, misspelled" : "a brand name it does not own"}
          </span>
        )}
        {kinds.has("bait") && (
          <span>
            <i style={{ background: "var(--caution-wash)", outline: "1px solid var(--caution)" }} />
            words meant to rush you
          </span>
        )}
        {a.owner && (
          <span>
            <i style={{ background: "var(--ink)", height: 2, verticalAlign: 3 }} />
            who really owns it: <span className="mono">{a.owner}</span>
          </span>
        )}
      </div>
    </>
  );
}

export function Checker({ example }: { example?: Report }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [opinion, setOpinion] = useState<Opinion | "pending" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);
  const still = useReducedMotion();

  async function check(input: string) {
    const text = input.trim();
    if (!text) return;
    const id = ++run.current;
    setBusy(true);
    setError(null);
    setReport(null);
    setOpinion(null);
    try {
      const res = await fetch("/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: text }) });
      const body = await res.json();
      if (id !== run.current) return;
      if (!res.ok) throw new Error(body.error ?? "Something went wrong.");
      setReport(body as Report);
      if ((body as Report).verdict === "Unknown") return;
      setOpinion("pending");
      const second = await fetch("/api/second-opinion", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: text }) })
        .then((r) => r.json() as Promise<Opinion>)
        .catch(() => ({ ok: false, verdict: null, provider: null, costUsd: null, receipt: null }));
      if (id === run.current) setOpinion(second);
    } catch (e) {
      if (id === run.current) setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      if (id === run.current) setBusy(false);
    }
  }

  // A shared link like /?u=<address> runs its check on arrival.
  useEffect(() => {
    const u = new URLSearchParams(window.location.search).get("u");
    if (u) {
      setValue(u);
      check(u);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = report ?? (busy || error ? null : (example ?? null));
  const isExample = !report && Boolean(shown);
  const tone = shown ? TONE[shown.verdict] : null;
  const reasons = shown
    ? shown.verdict === "Safe"
      ? shown.signals.filter((s) => s.weight < 0).slice(0, 3)
      : shown.signals.filter((s) => s.weight > 0).sort((a, b) => b.weight - a.weight).slice(0, 4)
    : [];
  const disagree = report && opinion && opinion !== "pending" && opinion.ok && report.verdict !== "Safe" && /safe|unknown/i.test(opinion.verdict ?? "");

  return (
    <div>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          check(value);
        }}
      >
        <input
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="Paste a link"
          aria-label="Link to check"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button type="submit" disabled={busy || !value.trim()}>
          {busy && !report ? "Checking" : "Check"}
        </button>
      </form>
      <div className="tries">
        <span>Try:</span>
        {TRIES.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setValue(t);
              check(t);
            }}
          >
            {t.replace(/^https:\/\//, "").split("/")[0]}
          </button>
        ))}
      </div>

      {error && <p className="error">{error}</p>}

      {isExample && <p className="example-tag">What a check looks like</p>}
      {shown && tone && (
        <motion.div key={shown.url} className="result" initial={still || isExample ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} aria-live="polite">
          <div className="verdict">
            <span className={`chip ${tone.chip}`}>{tone.label}</span>
            <strong>{tone.line(shown)}</strong>
          </div>
          <Address report={shown} instant={isExample} />
          {reasons.length > 0 && (
            <motion.ul className="reasons" initial={still || isExample ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: still ? 0 : 0.5, duration: 0.3 }}>
              {reasons.map((s) => (
                <li key={s.code + s.detail}>{s.detail}</li>
              ))}
            </motion.ul>
          )}
          {shown.verdict === "Safe" && <p className="note">A clean result is not a guarantee. Never share a PIN, OTP or seed phrase on any site.</p>}
          {opinion && (
            <div className="network">
              {opinion === "pending" ? (
                <span>Buying a second opinion from the Telegraph network, where requests are public. This usually takes 10 to 40 seconds.</span>
              ) : opinion.ok ? (
                <>
                  <span>
                    Second opinion from the Telegraph network{opinion.provider ? ` (${opinion.provider})` : ""}: <b>{opinion.verdict}</b>
                  </span>
                  {opinion.costUsd != null && <span className="mono">${opinion.costUsd.toFixed(2)}</span>}
                  {opinion.receipt && (
                    <a href={opinion.receipt} target="_blank" rel="noreferrer">
                      Receipt
                    </a>
                  )}
                  {disagree && <span style={{ flexBasis: "100%" }}>The network&apos;s top-ranked provider did not catch this one.</span>}
                </>
              ) : (
                <span>The Telegraph network did not answer in time. The verdict above is from Ruse alone.</span>
              )}
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
}
