// Footer placement check for the sample site.
// Usage: npx playwright install chromium  (once)
//        node tests/layout-check.mjs
// Serves the site folder from file:// URLs; no server needed.

import { chromium } from "playwright";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pages = ["index.html", "about.html", "article.html"];
const viewports = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 800 },
];

const browser = await chromium.launch();
let failures = 0;

for (const vp of viewports) {
  for (const page of pages) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const p = await ctx.newPage();
    await p.goto(pathToFileURL(path.join(root, page)).href);

    const m = await p.evaluate(() => {
      const r = (sel) => document.querySelector(sel).getBoundingClientRect();
      const main = r(".site-main");
      const footer = r(".site-footer");
      return {
        vh: window.innerHeight,
        docH: document.documentElement.scrollHeight,
        docW: document.documentElement.scrollWidth,
        vw: document.documentElement.clientWidth,
        mainBottom: main.bottom,
        footerTop: footer.top,
        footerBottom: footer.bottom,
      };
    });

    const short = m.mainBottom < m.vh; // content ends above the fold
    const checks = {
      // Short page: footer touches the bottom of the viewport, no scrolling.
      "short: footer at viewport bottom": !short || Math.abs(m.footerBottom - m.vh) < 1,
      "short: no vertical scroll": !short || m.docH <= m.vh,
      // Long page: footer directly follows content and is last in the document.
      "long: footer follows main": short || Math.abs(m.footerTop - m.mainBottom) < 1,
      // Nothing overlaps.
      "no overlap main/footer": m.footerTop >= m.mainBottom - 0.5,
      // Footer is the bottom of the document (no extra space after it).
      "footer ends document": Math.abs(m.footerBottom - m.docH) < 1,
      // No horizontal scroll.
      "no horizontal scroll": m.docW <= m.vw,
    };

    const bad = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
    failures += bad.length;
    console.log(
      `${bad.length ? "FAIL" : "ok  "} ${vp.name.padEnd(7)} ${page.padEnd(13)} ` +
        `short=${short} vh=${m.vh} docH=${m.docH} mainBottom=${m.mainBottom.toFixed(0)} ` +
        `footer=[${m.footerTop.toFixed(0)}, ${m.footerBottom.toFixed(0)}]` +
        (bad.length ? `  failed: ${bad.join("; ")}` : "")
    );
    await ctx.close();
  }
}

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exitCode = failures ? 1 : 0;
