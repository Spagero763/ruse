// Signs and uploads a JSONL file of evaluation rows to the node's pool for one intent.
import fs from "node:fs";
import crypto from "node:crypto";
import { ethers } from "ethers";

const NODE = "https://devnode.telegraphprotocol.com";
const [intent, file] = [process.argv[2] ?? "URL_SAFE_GENERAL", process.argv[3] ?? new URL("./data/url_safe_rows.jsonl", import.meta.url).pathname];
const env = fs.readFileSync(new URL("../web/.env.local", import.meta.url), "utf8");
const key = env.match(/^TELEGRAPH_BUYER_KEY=(.+)$/m)?.[1].trim();
if (!key) throw new Error("no contributor key in web/.env.local");
const wallet = new ethers.Wallet(key);

const body = fs.readFileSync(file);
const sha = crypto.createHash("sha256").update(body).digest("hex");
const nonce = crypto.randomBytes(16).toString("hex");
const message = ["Telegraph eval-pool submission v1", `intent_id: ${intent}`, `body_sha256: ${sha}`, `nonce: ${nonce}`, "chain_id: 11155111"].join("\n");
const signature = await wallet.signMessage(message);

const res = await fetch(`${NODE}/api/evalpool/submissions?intent_id=${intent}&submitter=${wallet.address}`, {
  method: "POST",
  headers: { "content-type": "application/x-ndjson", "x-evalpool-signature": signature, "x-evalpool-nonce": nonce },
  body,
});
console.log("submitter", wallet.address);
console.log(res.status, (await res.text()).slice(0, 1500));
