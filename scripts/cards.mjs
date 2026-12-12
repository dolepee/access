// Share cards: one stat per pathological company, 1200x630.
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";

const cards = [
  {
    slug: "abbott",
    name: "Abbott",
    big: "12.54",
    unit: "USDC back from 1,000",
    sub: "Abbott on xStocks. The same entry on Ondo returns 982.69.",
    foot: "Round trip at 1,000 USDC · 12 December 2026 · quotes only",
  },
  {
    slug: "accenture",
    name: "Accenture",
    big: "74.97",
    unit: "USDC back from 1,000",
    sub: "Accenture on xStocks. The same entry on Ondo returns 957.64.",
    foot: "Round trip at 1,000 USDC · 12 December 2026 · quotes only",
  },
  {
    slug: "oracle",
    name: "Oracle",
    big: "0.17%",
    unit: "back at 2,000 USDC",
    sub: "Oracle on xStocks quoted 89.18% at 1,000. At 2,000 the exit is worth 1.70 USDC.",
    foot: "Quote decay · 12 December 2026 · quotes only",
  },
];

mkdirSync("web-src/assets/cards", { recursive: true });
for (const c of cards) {
  const html = `<!doctype html><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;width:1200px;height:630px;background:#0e0f0c;color:#f4f1e8;
  font-family:"Iowan Old Style",Georgia,serif;display:flex;flex-direction:column;justify-content:space-between;padding:64px}
  .k{font:600 15px/1 ui-sans-serif,system-ui;letter-spacing:.16em;text-transform:uppercase;color:#c8b98f}
  .n{font-size:44px;margin:18px 0 0}
  .big{font-size:170px;line-height:.92;letter-spacing:-.03em;margin:8px 0 0}
  .u{font:400 30px/1.2 ui-sans-serif,system-ui;margin-top:10px;color:#e8e2d2}
  .s{font-size:26px;line-height:1.3;max-width:900px;margin-top:28px;color:#cfc9b8}
  .f{font:500 16px/1 ui-sans-serif,system-ui;color:#8f8a7c;letter-spacing:.02em}</style>
  <div><p class="k">Access · Solana tokenised stocks</p><p class="n">${c.name}</p></div>
  <div><p class="big">${c.big}</p><p class="u">${c.unit}</p><p class="s">${c.sub}</p></div>
  <p class="f">${c.foot}</p>`;
  writeFileSync(`/tmp/card-${c.slug}.html`, html);
  execFileSync("chromium", ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
    "--window-size=1200,630", `--screenshot=web-src/assets/cards/${c.slug}.png`, `/tmp/card-${c.slug}.html`], { stdio: "ignore" });
  console.log("card", c.slug);
}
