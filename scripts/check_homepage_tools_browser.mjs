import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const vanillaUrl = process.argv[2] || "http://127.0.0.1:8878/index.html";
const vcUrl = process.argv[3] || "http://127.0.0.1:8881/index.html";
const siteVcUrl = process.argv[4] || "http://127.0.0.1:8882/index.html";
const erwrUrl = process.argv[5] || new URL("explorable-real-world-resources/index.html", vanillaUrl).href;
const chromePath = process.env.VC_CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const debugPort = 9278;
const chrome = spawn(chromePath, [`--remote-debugging-port=${debugPort}`, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "about:blank"], { stdio: "ignore", windowsHide: true });

try {
  await verifyHomepageTools("vanilla", vanillaUrl, true);
  await verifyHomepageTools("victorian-century", vcUrl, false);
  await verifyHomepageTools("site-vc", siteVcUrl, false);
  await verifyHeroLayouts();
  console.log(JSON.stringify({ homepage_tools_browser: "ok", vanilla: vanillaUrl, victorian_century: vcUrl, site_vc: siteVcUrl, erwr: erwrUrl }, null, 2));
} finally {
  chrome.kill();
}

async function verifyHomepageTools(name, baseUrl, legacyCoverage) {
  const page = await openPage({ width: 1600, height: 900 });
  try {
    await page.goto(`${baseUrl}?version=1.15.3&lang=zh-Hans#/home`);
    await page.waitFor(() => document.querySelectorAll("[data-home-tool]").length === 4, `${name} homepage tools`);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("[data-home-tool]")].map((node) => node.dataset.homeTool)), ["cultureIncorporation", "stateStatistics", "companySolver", "companyComposer"]);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("[data-home-tool]")].map((node) => node.dataset.homeToolRoute)), ["/culture/incorporation", "/region/statistics", "/company/solver", "/company/composer"]);
    assert.equal(await page.evaluate(() => document.querySelectorAll(".home-tool-icon[src*='lucide/icons/']").length), 4);
    assert.ok(await page.evaluate(() => document.querySelector('[data-home-tool="companySolver"]')?.textContent.includes("公司产业求解器")), `${name} homepage should use the unified solver name`);
    assert.equal(await page.evaluate(() => !document.querySelector(".home-tools") && !document.querySelector(".home-tools-heading")), true, `${name} should merge tools into home-wall without a Tools heading`);
    assert.equal(await page.evaluate(() => document.querySelector(".home-wall-heading h2")?.textContent?.trim()), "功能", `${name} unified wall heading should be 功能`);
    assert.equal(await page.evaluate(() => Boolean(document.querySelector(".home-wall .home-entry-grid")?.compareDocumentPosition(document.querySelector(".home-wall .home-tool-grid")) & Node.DOCUMENT_POSITION_FOLLOWING)), true, `${name} entry tiles should sit above tool cards inside home-wall`);
    if (legacyCoverage) assert.ok(await page.evaluate(() => window.VICDATA_ANNOUNCEMENTS.some((item) => item.body.includes("新增整合时间计算器，可以自定义选文化然后计算整合时间，并且做了改变文化本土相关的适配。"))), "homepage should render the calculator update announcement");

    await page.click('[data-home-tool="cultureIncorporation"]');
    await page.waitFor(() => location.hash === "#/culture/incorporation" && Boolean(document.querySelector("[data-culture-incorporation-calculator]")), "calculator direct route");
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#homeWelcome")).display), "none", `${name} hero must be hidden on non-home routes`);
    await page.goto(`${baseUrl}?version=1.15.3&lang=zh-Hans#/home`);
    await page.waitFor(() => document.querySelectorAll("[data-home-tool]").length === 4, "homepage tools after calculator");
    await page.click('[data-home-tool="stateStatistics"]');
    await page.waitFor(() => location.hash === "#/region/statistics" && Boolean(document.querySelector("[data-state-statistics-calculator]")), "state statistics direct route");
    await page.goto(`${baseUrl}?version=1.15.3&lang=zh-Hans#/home`);
    await page.waitFor(() => document.querySelectorAll("[data-home-tool]").length === 4, "homepage tools after state statistics");
    await page.click('[data-home-tool="companySolver"]');
    await page.waitFor(() => location.hash === "#/company/solver" && document.body.dataset.companySolver === "true", "solver direct route");
    await page.goto(`${baseUrl}?version=1.15.3&lang=zh-Hans#/home`);
    await page.waitFor(() => document.querySelectorAll("[data-home-tool]").length === 4, "homepage tools after solver");
    await page.click('[data-home-tool="companyComposer"]');
    await page.waitFor(() => location.hash === "#/company/composer" && document.body.dataset.companyComposer === "true", "composer direct route");

    if (legacyCoverage) {
      await page.goto(`${baseUrl}?version=1.15.0&lang=zh-Hans#/home`);
      await page.waitFor(() => document.querySelectorAll("[data-home-tool]").length === 4, "historical 1.15.0 homepage tools");
    }
  } finally {
    await page.close();
  }

  if (!legacyCoverage) return;
  const mobile = await openPage({ width: 442, height: 844 });
  try {
    await mobile.goto(`${baseUrl}?version=1.15.3&lang=en#/home`);
    await mobile.waitFor(() => document.querySelectorAll("[data-home-tool]").length === 4, "mobile homepage tools");
    assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1));
    assert.equal(await mobile.evaluate(() => getComputedStyle(document.querySelector(".home-tool-grid")).gridTemplateColumns.split(" ").length), 1);
  } finally {
    await mobile.close();
  }
}

async function verifyHeroLayouts() {
  const sites = [
    { name: "vanilla", baseUrl: vanillaUrl, contentSelector: ".home-wall", sisterCount: 2 },
    { name: "victorian-century", baseUrl: vcUrl, contentSelector: ".home-wall", sisterCount: 0 },
    { name: "erwr", baseUrl: erwrUrl, contentSelector: ".erwr-home-body", sisterCount: 0 },
  ];

  for (const site of sites) {
    for (const viewport of [{ width: 1680, height: 960 }, { width: 1280, height: 900 }]) {
      for (const lang of ["zh-Hans", "en"]) {
        const page = await openPage(viewport);
        try {
          await page.goto(`${site.baseUrl}?lang=${lang}#/home`);
          await page.waitFor(
            (sel) => Boolean(document.querySelector("#homeWelcome h1")) && Boolean(document.querySelector(sel)) && Boolean(document.querySelector(".home-footer-note .home-copyright")),
            `${site.name} ${viewport.width} ${lang} hero`,
            site.contentSelector,
          );
          const info = await page.evaluate((sel, siteName) => {
            const hero = document.querySelector("#homeWelcome");
            const heroIcon = hero.querySelector(".home-hero-icon");
            const guideButton = hero.querySelector("#homeGuideButton");
            const sisterCards = [...hero.querySelectorAll(".home-sister-card")].map((card) => {
              const r = card.getBoundingClientRect();
              const iconEl = card.querySelector(".home-sister-icon");
              const iconRect = iconEl?.getBoundingClientRect();
              return {
                site: card.dataset.sisterSite,
                top: Math.round(r.top),
                text: card.textContent || "",
                iconSize: iconRect ? Math.round(iconRect.width) : 0,
                iconBorderTop: iconEl ? getComputedStyle(iconEl).borderTopWidth : "",
              };
            });
            const quote = hero.querySelector("#homeHeroQuote");
            const leftCol = document.querySelector(".home-left-column");
            const content = document.querySelector(sel);
            const footer = document.querySelector(".home-footer-note");
            const introParagraphs = [...hero.querySelectorAll(".erwr-hero-intro p")];
            const factChips = [...hero.querySelectorAll(".erwr-hero-fact")];
            const actionDescs = [...document.querySelectorAll(".erwr-action-card .erwr-action-desc")];
            return {
              documentTitle: document.title,
              heroTitle: hero.querySelector("h1")?.textContent?.trim() || "",
              heroIconNaturalWidth: heroIcon ? heroIcon.naturalWidth : 0,
              heroIconBorderTop: heroIcon ? getComputedStyle(heroIcon).borderTopWidth : "",
              kickerCount: hero.querySelectorAll(".home-kicker").length,
              subtitleCount: hero.querySelectorAll(".home-hero-subtitle").length,
              hasGuideButton: Boolean(guideButton),
              heroHasCopyright: Boolean(hero.querySelector(".home-copyright, .home-footer-note")),
              footerText: footer?.textContent?.trim() || "",
              footerAfterContent: Boolean(content.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING),
              sisterSites: sisterCards.map((c) => c.site),
              sisterRows: new Set(sisterCards.map((c) => c.top)).size,
              sisterTagCount: hero.querySelectorAll(".home-sister-tag").length,
              sisterTexts: sisterCards.map((c) => c.text),
              sisterIconSizes: sisterCards.map((c) => c.iconSize),
              vcSisterIconBorderTop: sisterCards.find((c) => c.site === "vc")?.iconBorderTop || "",
              wallHeading: document.querySelector(".home-wall-heading h2")?.textContent?.trim() || "",
              hasSeparateTools: Boolean(document.querySelector(".home-tools") || document.querySelector(".home-tools-heading")),
              topbarDownloadHref: document.querySelector("#erwrDownloadBtn")?.getAttribute("href") || "",
              heroDownloadHref: document.querySelector("#erwrHeroDownloadBtn")?.getAttribute("href") || "",
              quoteType: quote?.dataset.homeQuote || "",
              quoteText: quote?.textContent || "",
              quoteAuthorHref: quote?.querySelector(".home-quote-author-link")?.getAttribute("href") || "",
              quoteFinaleCount: quote?.querySelectorAll(".home-quote-finale").length || 0,
              nestedLinksInSisters: hero.querySelectorAll(".home-sister-card a").length,
              leftColOverflowY: leftCol ? getComputedStyle(leftCol).overflowY : "",
              introCount: introParagraphs.length,
              factCount: factChips.length,
              actionDescCount: actionDescs.filter((el) => el.textContent.trim().length > 0).length,
              hasErwrText: hero.textContent.includes("ERWR"),
              overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
              siteName,
            };
          }, site.contentSelector, site.name);

          assert.equal(info.heroHasCopyright, false, `${site.name} ${viewport.width} ${lang} hero must not contain disclaimer`);
          assert.equal(info.footerAfterContent, true, `${site.name} ${viewport.width} ${lang} footer must sit below ${site.contentSelector}`);
          assert.ok(info.footerText.includes("Vic3database") && !info.footerText.includes("Vicdata"), `${site.name} footer disclaimer must use Vic3database`);
          assert.equal(info.kickerCount, 0, `${site.name} hero must omit kicker`);
          assert.equal(info.subtitleCount, 0, `${site.name} hero must omit subtitle`);
          assert.equal(info.hasGuideButton, false, `${site.name} hero must omit site guide button`);
          assert.equal(info.sisterTagCount, 0, `${site.name} ${viewport.width} ${lang} must not render sister tags`);
          assert.equal(info.nestedLinksInSisters, 0, `${site.name} sister cards must not contain nested links`);
          assert.equal(info.hasErwrText, false, `${site.name} hero must not show ERWR abbreviation`);
          assert.ok(info.overflow <= 1, `${site.name} ${viewport.width} ${lang} horizontal overflow ${info.overflow}`);

          if (site.name === "vanilla") {
            assert.ok(info.documentTitle.includes("Vic3database"), `vanilla document title should use Vic3database: ${info.documentTitle}`);
            assert.equal(info.heroTitle, lang === "en" ? "Victoria 3 Database" : "维多利亚3资料站");
            assert.equal(info.quoteType, "vanilla");
            assert.ok(info.quoteText.includes(lang === "en" ? "mahogany bookcase" : "实木书架"));
            assert.deepEqual(info.sisterSites, ["vc", "erwr"]);
            assert.equal(info.sisterRows, 1, `vanilla ${viewport.width} ${lang} sister cards should share one row`);
            assert.ok(info.sisterIconSizes.every((size) => size >= 52), `vanilla sister icons should be enlarged: ${JSON.stringify(info.sisterIconSizes)}`);
            assert.equal(info.vcSisterIconBorderTop, "0px", "transparent VC sister icon must not have an outer border");
            assert.ok(info.sisterTexts[0].includes(lang === "en" ? "archangel of progress" : "进步的天使"));
            assert.ok(info.sisterTexts[1].includes("FAOSTAT"));
            assert.equal(info.hasSeparateTools, false);
            assert.equal(info.wallHeading, lang === "en" ? "Features" : "功能");
            assert.equal(info.leftColOverflowY, "auto");
          } else if (site.name === "victorian-century") {
            assert.equal(info.heroTitle, lang === "en" ? "Victorian Century Database" : "维多利亚世纪模组资料站");
            assert.ok(info.heroIconNaturalWidth > 0, "VC hero should display crest icon");
            assert.equal(info.heroIconBorderTop, "0px", "VC hero crest icon must not have an outer border");
            assert.equal(info.quoteType, "vc");
            assert.ok(info.quoteText.includes(lang === "en" ? "a mere interval" : "一个间歇"));
            assert.equal(info.quoteFinaleCount, 1);
            assert.equal(info.quoteAuthorHref, "https://steamcommunity.com/profiles/76561198866770890");
            assert.deepEqual(info.sisterSites, []);
            assert.equal(info.hasSeparateTools, false);
            assert.equal(info.wallHeading, lang === "en" ? "Features" : "功能");
            assert.equal(info.leftColOverflowY, "auto");
          } else if (site.name === "erwr") {
            assert.equal(info.heroTitle, lang === "en" ? "Explorable Real-World Resources Database" : "真实资源储量&耕地模组资料站");
            const expectedDownload = lang === "en" ? "downloads/erwr-maps-en.zip" : "downloads/erwr-maps-zh.zip";
            assert.equal(info.topbarDownloadHref, expectedDownload, `ERWR ${lang} topbar download href should match locale`);
            assert.equal(info.heroDownloadHref, expectedDownload, `ERWR ${lang} hero download href should match locale`);
            assert.deepEqual(info.sisterSites, []);
            assert.equal(info.introCount, 2);
            assert.equal(info.factCount, 0, "ERWR hero must omit feature fact pills");
            assert.equal(info.actionDescCount, 4);
            await page.click('[data-nav-view="region"]');
            await page.waitFor(() => document.body.dataset.view === "region", "erwr region navigation");
            assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#homeWelcome")).display), "none", "erwr hero must be hidden outside home view");
          }
        } finally {
          await page.close();
        }
      }
    }

    const mobile = await openPage({ width: 390, height: 844 });
    try {
      await mobile.goto(`${site.baseUrl}?lang=en#/home`);
      await mobile.waitFor(() => Boolean(document.querySelector("#homeWelcome h1")) && Boolean(document.querySelector(".home-footer-note .home-copyright")), `${site.name} mobile hero`);
      const mobileInfo = await mobile.evaluate(() => {
        const hero = document.querySelector("#homeWelcome");
        const wordBreaks = [];
        for (const el of document.querySelectorAll("#homeWelcome h1, #homeGuideButton strong, .home-sister-title strong, .home-sister-body p, .home-quote p, .erwr-hero-intro p, .erwr-action-copy strong, .erwr-action-desc, .home-wall .home-entry-copy strong")) {
          for (const node of el.childNodes) {
            if (node.nodeType !== Node.TEXT_NODE) continue;
            const raw = node.textContent || "";
            const regex = /[A-Za-z0-9']+/g;
            let m;
            while ((m = regex.exec(raw)) !== null) {
              const range = document.createRange();
              range.setStart(node, m.index);
              range.setEnd(node, m.index + m[0].length);
              if (range.getClientRects().length > 1) wordBreaks.push({ word: m[0], rects: range.getClientRects().length });
            }
          }
        }
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          heroHasCopyright: Boolean(hero.querySelector(".home-copyright, .home-footer-note")),
          sisterCount: hero.querySelectorAll(".home-sister-card").length,
          wordBreaks,
        };
      });
      assert.ok(mobileInfo.overflow <= 1, `${site.name} mobile horizontal overflow ${mobileInfo.overflow}`);
      assert.equal(mobileInfo.heroHasCopyright, false, `${site.name} mobile hero must not contain disclaimer`);
      assert.equal(mobileInfo.sisterCount, site.sisterCount, `${site.name} mobile sister count`);
      assert.deepEqual(mobileInfo.wordBreaks, [], `${site.name} mobile word breaks: ${JSON.stringify(mobileInfo.wordBreaks)}`);
    } finally {
      await mobile.close();
    }
  }
}

async function openPage(viewport) {
  await waitForDebugger();
  const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: "PUT" })).json();
  const session = await connect(target.webSocketDebuggerUrl);
  await session.send("Page.enable"); await session.send("Runtime.enable");
  await session.send("Emulation.setDeviceMetricsOverride", { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.width < 600 });
  return {
    async goto(url) { const loaded = session.next("Page.loadEventFired"); const hash = session.next("Page.navigatedWithinDocument"); await session.send("Page.navigate", { url }); await Promise.race([loaded, hash]); await new Promise((resolve) => setTimeout(resolve, 400)); },
    async evaluate(callback, ...args) { const expression = `(${callback})(${args.map((value) => JSON.stringify(value)).join(",")})`; const result = await session.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "browser evaluation failed"); return result.result.value; },
    async click(selector) { await this.evaluate((targetSelector) => document.querySelector(targetSelector)?.click(), selector); },
    async waitFor(predicate, description, ...args) { const deadline = Date.now() + 20000; while (Date.now() < deadline) { if (await this.evaluate(predicate, ...args)) return; await new Promise((resolve) => setTimeout(resolve, 50)); } throw new Error(`${description} timed out`); },
    close() { session.close(); },
  };
}

async function waitForDebugger() { const deadline = Date.now() + 10000; while (Date.now() < deadline) { try { if ((await fetch(`http://127.0.0.1:${debugPort}/json/version`)).ok) return; } catch {} await new Promise((resolve) => setTimeout(resolve, 50)); } throw new Error("Chrome debug endpoint timed out"); }
async function connect(url) { const socket = new WebSocket(url); const pending = new Map(); const events = new Map(); let id = 0; await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); }); socket.addEventListener("message", ({ data }) => { const message = JSON.parse(data); if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); } else { (events.get(message.method) || []).forEach((resolve) => resolve(message)); events.delete(message.method); } }); return { send(method, params = {}) { const requestId = ++id; return new Promise((resolve) => { pending.set(requestId, resolve); socket.send(JSON.stringify({ id: requestId, method, params })); }).then((message) => { if (message.error) throw new Error(`${method}: ${message.error.message}`); return message.result || {}; }); }, next(method) { return new Promise((resolve) => events.set(method, [...(events.get(method) || []), resolve])); }, close() { socket.close(); } }; }
