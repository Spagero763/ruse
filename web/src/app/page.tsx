import accuracy from "../../data/accuracy.json";
import { BRANDS } from "@ruse/engine";
import Link from "next/link";
import { check } from "@ruse/engine";
import { Checker } from "./checker";

const nigerian = BRANDS.filter((b) => b.region === "ng").map((b) => b.name);

export default async function Home() {
  const example = await check("https://gtbank-online.ng-secure-login.com/ibank");
  return (
    <div className="wrap">
      <header className="top">
        <Link href="/" className="wordmark">
          ruse
        </Link>
        <nav>
          <a href="#how">How it works</a>
          <a href="https://t.me/RuseCheckBot">Telegram</a>
        </nav>
      </header>

      <main>
        <h1>Check a link before you pay</h1>
        <p className="lede">Paste a payment, delivery or login link. Ruse shows which brand it is pretending to be and who really owns it.</p>
        <Checker example={example} />

        <section className="block" id="how">
          <h2>How Ruse reads a link</h2>
          <ol className="steps">
            <li>
              <b>Who is it pretending to be?</b>
              <p>
                It compares the address with {BRANDS.length} brands people get scammed with, including {nigerian.slice(0, 6).join(", ")} and {nigerian.length - 6} more Nigerian banks,
                fintechs, telcos and stores. It catches swapped letters, lookalike characters and a real brand name placed in front of someone else&apos;s domain.
              </p>
            </li>
            <li>
              <b>Who really owns it, and since when?</b>
              <p>It asks the domain registry when the site was registered and by whom. Scam pages are usually days or weeks old. Big brands register through firms that protect their names.</p>
            </li>
            <li>
              <b>Is it already known?</b>
              <p>It checks public phishing lists that update through the day.</p>
            </li>
            <li>
              <b>What does the network say?</b>
              <p>
                It buys a second opinion from the{" "}
                <a href="https://telegraphprotocol.com" target="_blank" rel="noreferrer">
                  Telegraph network
                </a>
                , paid per request, and shows you the receipt. When the two disagree, you see both. Requests on that network are public, so do not paste links that contain
                private details such as a reset code or your account number.
              </p>
            </li>
          </ol>
        </section>

        <section className="block">
          <h2>How well it works</h2>
          <p className="lede" style={{ marginBottom: 20 }}>
            Tested on {accuracy.phishing.toLocaleString("en")} phishing links that Ruse was never tuned on, from {accuracy.sources}, and {accuracy.legitimate.toLocaleString("en")} ordinary sites. Public
            scam lists were switched off for the test, so this is what Ruse catches on its own.
          </p>
          <div className="figures">
            <div>
              <div className="n">{accuracy.caughtImpersonation}%</div>
              <div className="l">caught, of the {accuracy.brandedCount} that put a listed brand&apos;s name in the address</div>
            </div>
            <div>
              <div className="n">{accuracy.caughtAll}%</div>
              <div className="l">of all phishing links, caught</div>
            </div>
            <div>
              <div className="n">{accuracy.falseAlarm}%</div>
              <div className="l">of ordinary sites wrongly flagged</div>
            </div>
            <div>
              <div className="n">{accuracy.loginsFlagged}</div>
              <div className="l">real bank and wallet login pages flagged, of {accuracy.logins}</div>
            </div>
          </div>
          <p className="small" style={{ marginTop: 12 }}>
            Phishing that copies no brand, such as fake shops with made-up names, is harder to spot from the address alone. With public scam lists switched on, Ruse also catches
            any link already reported. Measured {accuracy.date}.
          </p>
        </section>

        <section className="block">
          <h2>On Telegram</h2>
          <p className="lede">
            Forward any message with a link to{" "}
            <a href="https://t.me/RuseCheckBot" target="_blank" rel="noreferrer">
              @RuseCheckBot
            </a>{" "}
            and get the same answer in the chat, without opening the link.
          </p>
        </section>

        <section className="block">
          <h2>For developers</h2>
          <p className="lede">Ruse answers the Telegraph URL_SAFE intent, and anyone can call it directly.</p>
          <div className="code">GET https://ruse-ten.vercel.app/url-safe?url=https://example.com</div>
          <p className="small" style={{ marginTop: 10 }}>
            Returns a verdict (Safe, Suspicious, Malicious or Unknown), a detection count, a one-line summary and the signals behind it.
          </p>
        </section>
      </main>

      <footer>
        <span>Ruse judges the address without loading the page.</span>
        <a href="https://t.me/RuseCheckBot">@RuseCheckBot</a>
      </footer>
    </div>
  );
}
