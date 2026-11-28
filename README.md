# Ruse

Check a link before you pay. Ruse reads a payment, delivery or login link and says which brand it is pretending to be and who really owns the domain. It judges the address without loading the page.

- Site: https://ruse-ten.vercel.app
- Telegram: [@RuseCheckBot](https://t.me/RuseCheckBot), forward any message with a link
- Provider endpoint: `GET https://ruse-ten.vercel.app/url-safe?url=<link>`, registered on the Telegraph network for `URL_SAFE_GENERAL` (registration 6221, Ethereum Sepolia, [tx](https://sepolia.etherscan.io/tx/0x280bc027a24b02271524707008e134ba4629046c0d51263acb247f06f263104f))

## How it decides

1. **Brand match.** The host is compared with about 170 brands, including Nigerian banks, fintechs, telcos and stores. It catches swapped letters (`paypa1`), lookalike Unicode characters, misspellings within a small edit distance, and a real brand placed in front of someone else's domain (`gtbank-online.ng-secure-login.com`).
2. **Ownership and age.** RDAP, through the IANA bootstrap, gives the registration date and registrar. Days-old domains count against a link; brand-protection registrars count for it.
3. **Popularity.** The Tranco top 100k marks established sites.
4. **Known lists.** OpenPhish and Phishing Army, refreshed every 30 minutes.

The signals are weighted into Safe, Suspicious or Malicious, with the reasons shown. The site and bot also buy a second opinion from the Telegraph network over x402 and link its public receipt.

## Accuracy

Measured on a hold-out set Ruse was never tuned on: 1,171 phishing links from Phishing.Database and Phishing Army and 400 ordinary sites from Tranco, with the public lists switched off.

| | |
|---|---|
| Phishing that puts a listed brand in the address | 95.8% caught (of 191) |
| All phishing | 37.0% caught |
| Ordinary sites flagged | 1.3% |
| Official bank and wallet logins flagged | 0 of 30 |

Phishing that copies no brand, such as fake shops with made-up names, is the weak spot. The set and per-link results are in `bench/data/holdout_b.json` and `bench/data/results-holdout_b-live.json`.

## Layout

```
engine/   the checker: brands, text normalisation, signals, RDAP and list lookups, verdict
web/      Next.js site, /url-safe provider route, Telegram webhook, network purchase
bench/    benchmark builders and runner
```

## Run it

Node 20 or later.

```bash
npm install
npm test                      # engine tests
npm run build -w @ruse/engine
cd web && npm run dev         # http://localhost:3000
```

The checker, the site and `/url-safe` need no keys. For the network second opinion and the bot, copy `web/.env.example` to `web/.env.local` and fill in:

- `TELEGRAPH_BUYER_KEY`: a test wallet holding Base Sepolia USDC, used to pay for network requests
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`: for the bot webhook at `/api/telegram`

## Reproduce the benchmark

```bash
cd bench/data
curl -LO https://tranco-list.eu/top-1m.csv.zip && unzip -p top-1m.csv.zip > tranco.csv
cd ..
npx tsx build.mts                          # tuning set with the 30 official logins
npx tsx run.mts live set.json
npx tsx run.mts live holdout_b.json
npx tsx summary.mts results-holdout_b-live.json ../web/data/accuracy.json
```

File arguments are relative to `bench/data`. Live mode queries RDAP for every domain, so a full run takes 20 to 40 minutes. Results shift slightly as domains expire or get re-registered.
