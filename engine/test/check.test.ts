import { test } from "node:test";
import assert from "node:assert/strict";
import { domainToASCII } from "node:url";
import { check, inspect } from "../src/index.ts";
import { deleet, editDistance, skeleton } from "../src/text.ts";

const flagged = async (u: string, ctx = {}) => {
  const r = await check(u, ctx);
  return r.verdict === "Suspicious" || r.verdict === "Malicious";
};

test("official domains and their subdomains are safe", async () => {
  for (const u of ["https://accounts.google.com/signin", "https://login.microsoftonline.com/", "https://ibank.gtbank.com/ibank3/login.aspx", "https://www.jumia.com.ng/customer/account/login/", "https://web.whatsapp.com/"]) {
    const r = await check(u);
    assert.equal(r.verdict, "Safe", u);
    assert.ok(r.signals.some((s) => s.code === "official_domain"), u);
  }
});

test("brand glued to bait words is flagged and names the brand", async () => {
  const r = await check("https://paypa1-secure-login.com/verify");
  assert.equal(r.impersonates, "PayPal");
  assert.notEqual(r.verdict, "Safe");
  assert.equal((await check("https://zenithbank-alert.com")).impersonates, "Zenith Bank");
  assert.equal((await check("https://opay-verify.online")).impersonates, "Opay");
});

test("leet and swapped characters are caught", async () => {
  assert.equal((await check("https://micros0ft-365-login.com/auth")).impersonates, "Microsoft");
  assert.equal((await check("https://rnetamask.io")).impersonates, "MetaMask");
  assert.ok(await flagged("https://amaz0n-prime-renewal.shop/account"));
});

test("typosquats one keystroke away are caught", async () => {
  const r = await check("https://uniswaap.org");
  assert.equal(r.impersonates, "Uniswap");
  assert.ok(r.signals.some((s) => s.code === "typosquat"));
});

test("an official domain placed in front of another domain is caught", async () => {
  const r = await check("https://appleid.apple.com.account-verify-support.top/signin");
  assert.ok(r.signals.some((s) => s.code === "brand_domain_in_subdomain"));
  assert.equal(r.verdict, "Malicious");
});

test("lookalike characters in an internationalised name are caught", async () => {
  const ascii = domainToASCII("metamаsk.io");
  assert.ok(ascii.startsWith("xn--"));
  const r = await check(`https://${ascii}/`);
  assert.ok(r.signals.some((s) => s.code === "homoglyph"));
  assert.equal(r.impersonates, "MetaMask");
});

test("a brand folder on an unrelated host is flagged", async () => {
  assert.ok(await flagged("https://pay.paykmc.com/paypal/8xgzenct.html"));
});

test("bare IP hosts that name a brand in the path are flagged", async () => {
  assert.ok(await flagged("http://192.168.44.12/wellsfargo/login.php"));
});

test("mass-produced throwaway pages on free hosts are flagged", async () => {
  assert.ok(await flagged("https://0a5d9-mrc-4aqy-7fp5y-04-10-2026-hh.pages.dev/"));
});

test("ordinary words containing a brand are not mistaken for it", async () => {
  assert.equal((await check("https://www.purchase.com")).verdict, "Safe");
  assert.equal((await check("https://www.nasa.gov")).verdict, "Safe");
});

test("a popular site that contains a brand name is not flagged", async () => {
  const popular = new Map([["applebees.com", 28923], ["outlookindia.com", 5950]]);
  assert.equal((await check("https://applebees.com", { popular })).verdict, "Safe");
  assert.equal((await check("https://outlookindia.com", { popular })).verdict, "Safe");
});

test("a blocklisted host is malicious with one detection per list", async () => {
  const lists = [{ name: "Test list", hosts: new Set(["evil.example"]) }];
  const r = await check("https://evil.example/login", { lists });
  assert.equal(r.verdict, "Malicious");
  assert.equal(r.detections, 1);
});

test("garbage input is unknown", async () => {
  assert.equal((await check("http://")).verdict, "Unknown");
});

test("inspect never throws on odd input", () => {
  for (const s of ["", " ", "javascript:alert(1)", "http://[::1]/", "ftp://x.y/z", "https://xn--/", "@@@", "https://a..b/"]) {
    assert.doesNotThrow(() => inspect(s), s);
  }
});

test("text helpers", () => {
  assert.equal(deleet("micros0ft"), "microsoft");
  assert.equal(deleet("rnetamask"), "metamask");
  assert.equal(skeleton("раураl"), "paypal");
  assert.equal(editDistance("uniswaap", "uniswap"), 1);
  assert.equal(editDistance("paypla", "paypal"), 1);
});

test("a link that downloads a program is flagged", async () => {
  const apk = await check("https://gtb-update.net/files/GTWorld.apk");
  assert.ok(apk.signals.some((s) => s.code === "program_download"));
  assert.notEqual(apk.verdict, "Safe");
  const r = inspect("http://malware.wicar.org/data/eicar.com");
  assert.ok(r.signals.some((s) => s.code === "program_download"));
  assert.ok(await flagged("http://old-site.org/x/setup.exe", { lists: [] }));
  assert.equal((await check("https://play.google.com/store/apps/details?id=com.gtbank.gtworldv1")).verdict, "Safe");
  assert.equal((await check("https://www.example.org/report.pdf")).signals.some((s) => s.code === "program_download"), false);
  assert.equal((await check("https://site.ng/%E0%A4%A")).verdict === "Unknown", false);
});
