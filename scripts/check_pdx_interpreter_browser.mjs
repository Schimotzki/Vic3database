// Browser check for the interpreter card: node scripts/check_pdx_interpreter_browser.mjs [baseUrl] [outDir]
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const require = createRequire(process.env.PLAYWRIGHT_NODE_MODULES || import.meta.url);
const { chromium } = require("playwright");
const base = process.argv[2] || "http://127.0.0.1:4173/";
const out = process.argv[3] || "screenshots/pdx-v2";
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`); };

async function open(page, hash, lang) {
  await page.goto(`${base}?lang=${lang}${hash}`, { waitUntil: "load" });
  await page.waitForSelector(".pdx-card", { timeout: 20000 });
}

const errors = [];
for (const [label, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 900 }]]) {
  for (const lang of ["zh-Hans", "en"]) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: label === "desktop" ? 1.5 : 2, permissions: ["clipboard-read", "clipboard-write"] });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`${label}/${lang}: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") errors.push(`${label}/${lang} console: ${m.text()}`); });
    await open(page, "#/company/company_anglo_sicilian_sulphur_company", lang);
    const tag = `${label}-${lang}`;
    await page.locator(".pdx-card").first().scrollIntoViewIfNeeded();
    await page.locator(".pdx-card").first().screenshot({ path: path.join(out, `company-plain-${tag}.png`) });

    const rowLabels = await page.$$eval(".pdx-row-label", (els) => els.map((e) => e.textContent.trim()));
    const expectLabels = lang === "en" ? ["Potential condition", "Attainable condition", "Formation condition"] : ["潜在条件", "可获得条件", "成立条件"];
    check(`${tag} section order/labels`, JSON.stringify(rowLabels) === JSON.stringify(expectLabels), rowLabels.join(" > "));
    const bodyText = await page.$eval(".pdx-view-plain", (e) => e.innerText);
    check(`${tag} language of body`, lang === "en" ? /Has|Owns|Requires|Is |in /.test(bodyText) && !/拥有/.test(bodyText) : /拥有|启用/.test(bodyText), bodyText.slice(0, 60).replace(/\s+/g, " "));
    if (label === "desktop") {
      // section labels must fit their own column (English labels are much longer than the Chinese ones)
      const clipped = await page.$$eval(".pdx-row-label", (els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim()));
      check(`${tag} section labels not clipped`, clipped.length === 0, clipped.join(" | "));
      const sameSize = await page.evaluate(() => {
        const label = getComputedStyle(document.querySelector(".pdx-row-label")).fontSize;
        const body = getComputedStyle(document.querySelector(".pdx-row-body")).fontSize;
        return { label, body };
      });
      check(`${tag} label font equals body font`, sameSize.label === sameSize.body, `${sameSize.label} vs ${sameSize.body}`);
      if (lang === "zh-Hans") {
        const colW = await page.$eval(".pdx-row-label", (e) => Math.round(e.getBoundingClientRect().width));
        check(`${tag} first column fits 5 characters but is narrow`, colW <= 130, `${colW}px`);
      }
      const kindTag = await page.$$eval(".detail .tag-prestige-kind", (els) => els.map((e) => e.textContent.trim()));
      check(`${tag} prestige kind tag next to the prestige good`, kindTag.length === 1, kindTag.join(","));
      const noRow = await page.$$eval(".pdx-row[data-pdx-section=\"prestige\"]", (els) => els.length);
      check(`${tag} no prestige-goods condition row`, noRow === 0, String(noRow));
    }
    const pillsOk = await page.$$eval(".pdx-view-plain .pdx-pill", (els) => els.length);
    check(`${tag} pills rendered`, pillsOk > 0, String(pillsOk));

    if (label === "desktop") {
      // pixel-level pill geometry: equal height with/without icon, text vertically centred
      const geo = await page.$$eval(".pdx-view-plain .pdx-pill", (els) => els.map((e) => {
        const r = e.getBoundingClientRect();
        const hasImg = !!e.querySelector("img");
        const text = e.querySelector(".pdx-pill-text") || e;
        const range = document.createRange(); range.selectNodeContents(text);
        const t = range.getBoundingClientRect();
        return { h: Math.round(r.height * 100) / 100, hasImg, gapTop: Math.round((t.top - r.top) * 100) / 100, gapBottom: Math.round((r.bottom - t.bottom) * 100) / 100 };
      }));
      const withImg = geo.filter((g) => g.hasImg).map((g) => g.h), noImg = geo.filter((g) => !g.hasImg).map((g) => g.h);
      const all = new Set(geo.map((g) => g.h));
      check(`${tag} pill height identical (img vs no-img)`, all.size === 1 && all.has(26), `heights=${[...all]} img=${withImg.length} noimg=${noImg.length}`);
      const worst = Math.max(...geo.map((g) => Math.abs(g.gapTop - g.gapBottom)));
      check(`${tag} text vertically centred (|top-bottom| <= 1.5px)`, worst <= 1.5, `worst=${worst}`);
    }

    // three views + copy
    for (const view of ["annotated", "raw", "plain"]) {
      await page.locator(`.pdx-view-btn[data-pdx-view="${view}"]`).first().click();
      const shown = await page.$eval(`.pdx-card .pdx-view-${view}`, (el) => getComputedStyle(el).display);
      check(`${tag} view ${view} visible`, shown !== "none", shown);
      if (view !== "plain") await page.locator(".pdx-card").first().screenshot({ path: path.join(out, `company-${view}-${tag}.png`) });
    }
    await page.locator(".pdx-copy-btn").first().click();
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
    check(`${tag} copy puts text on clipboard`, clip.length > 20, `${clip.length} chars`);

    // no horizontal overflow on mobile
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${tag} no horizontal page overflow`, overflow <= 1, `delta=${overflow}`);
    await ctx.close();
  }
}
// every pill icon of every company must load (catches key-derived file names that do not exist) and
// every pill must show a resolved name instead of a raw script key
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await open(page, "#/company/company_mantetsu", "zh-Hans");
  const scan = await page.evaluate(async () => {
    const srcs = new Map();
    const rawNames = new Set();
    for (const c of companies) {
      for (const f of ["potential_raw", "attainable_raw", "possible_raw"]) {
        if (!c[f]) continue;
        const host = document.createElement("div");
        host.innerHTML = interpretParadoxScriptHtml(c[f], c);
        host.querySelectorAll(".pdx-pill").forEach((p) => {
          const label = p.querySelector(".pdx-pill-text")?.textContent || "";
          if (/^[a-z0-9_ ]+$/.test(label) || /^STATE[ _]/.test(label)) rawNames.add(`${p.dataset.conceptKind}:${label}`);
          p.querySelectorAll("img").forEach((i) => { if (!srcs.has(i.getAttribute("src"))) srcs.set(i.getAttribute("src"), `${p.dataset.conceptKind}:${p.dataset.conceptKey}`); });
        });
      }
    }
    const bad = [];
    await Promise.all([...srcs].map(async ([src, who]) => { const r = await fetch(src, { method: "HEAD" }); if (!r.ok) bad.push(`${who} -> ${src}`); }));
    return { total: srcs.size, bad, rawNames: [...rawNames] };
  });
  check("all pill icons load (no 404)", scan.bad.length === 0, `${scan.total} icons; bad: ${scan.bad.slice(0, 6).join(" | ")}`);
  check("no pill shows a raw script key as its name", scan.rawNames.length === 0, scan.rawNames.slice(0, 8).join(" | "));
  await ctx.close();
}
check("no page errors", errors.length === 0, errors.slice(0, 5).join(" | "));
await browser.close();
fs.writeFileSync(path.join(out, "browser-check.json"), JSON.stringify(results, null, 2));
if (results.some((r) => !r.ok)) process.exit(1);
