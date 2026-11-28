import "server-only";

import { ethers } from "ethers";

const NODE = process.env.TELEGRAPH_NODE ?? "https://devnode.telegraphprotocol.com";
const NETWORK = "eip155:84532";
const PER_CALL_CAP = BigInt(50_000); // 0.05 test USDC

export interface Purchase {
  intent: string;
  ok: boolean;
  status: number;
  miner: string | null;
  minerId: string | null;
  costUsd: number | null;
  signalHash: string | null;
  result: Record<string, unknown> | string | null;
  ms: number;
  error?: string;
}

type Accept = { scheme: string; network: string; asset: string; amount: string; payTo: string; maxTimeoutSeconds?: number; extra?: { name?: string; version?: string } };

function buyer(): ethers.Wallet | null {
  const key = process.env.TELEGRAPH_BUYER_KEY?.trim();
  return key ? new ethers.Wallet(key) : null;
}

async function authorize(wallet: ethers.Wallet, accept: Accept): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const auth = {
    from: wallet.address,
    to: ethers.getAddress(accept.payTo),
    value: accept.amount,
    validAfter: String(now - 30),
    validBefore: String(now + Math.max(accept.maxTimeoutSeconds ?? 60, 300)),
    nonce: ethers.hexlify(ethers.randomBytes(32)),
  };
  const signature = await wallet.signTypedData(
    { name: accept.extra?.name ?? "USDC", version: accept.extra?.version ?? "2", chainId: Number(accept.network.split(":")[1]), verifyingContract: ethers.getAddress(accept.asset) },
    {
      TransferWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    { ...auth, value: BigInt(auth.value), validAfter: BigInt(auth.validAfter), validBefore: BigInt(auth.validBefore) },
  );
  const payload = { x402Version: 2, scheme: "exact", network: accept.network, accepted: accept, payload: { signature, authorization: auth }, extensions: {} };
  return Buffer.from(JSON.stringify(payload)).toString("base64");
}

// Buys one typed answer from the network. minerId targets a single provider instead of the ranking.
export async function buy(intent: string, params: Record<string, string>, opts: { minerId?: string; timeoutMs?: number } = {}): Promise<Purchase> {
  const t0 = Date.now();
  const base: Purchase = { intent, ok: false, status: 0, miner: null, minerId: null, costUsd: null, signalHash: null, result: null, ms: 0 };
  const wallet = buyer();
  if (!wallet) return { ...base, error: "No buyer wallet configured" };
  const url = `${NODE}/engine/v1/ask${opts.minerId ? `/${opts.minerId}` : ""}`;
  const body = JSON.stringify({ intent, params });
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 30_000);
  try {
    let res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body, signal });
    if (res.status === 402) {
      const header = res.headers.get("payment-required");
      if (!header) throw new Error("Payment challenge had no header");
      const challenge = JSON.parse(Buffer.from(header, "base64").toString("utf8")) as { accepts: Accept[] };
      const accept = challenge.accepts.find((a) => a.scheme === "exact" && a.network === NETWORK);
      if (!accept) throw new Error("No Base Sepolia payment option offered");
      if (BigInt(accept.amount) > PER_CALL_CAP) throw new Error(`Price ${accept.amount} is above the cap`);
      res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "PAYMENT-SIGNATURE": await authorize(wallet, accept) }, body, signal });
    }
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {}
    return {
      ...base,
      ok: res.ok,
      status: res.status,
      miner: (json.miner_name as string) ?? null,
      minerId: json.miner_id != null ? String(json.miner_id) : null,
      costUsd: typeof json.cost_usd === "number" ? json.cost_usd : null,
      signalHash: (json.signal_hash as string) ?? null,
      result: (json.result as Record<string, unknown>) ?? (res.ok ? null : ((json.message as string) ?? text.slice(0, 200))),
      ms: Date.now() - t0,
    };
  } catch (e) {
    return { ...base, ms: Date.now() - t0, error: e instanceof Error ? e.message : String(e) };
  }
}

export const receiptUrl = (hash: string) => `${NODE}/engine/v1/signal/${hash}`;
