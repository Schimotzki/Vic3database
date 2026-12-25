import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createMetaServerHandler } from "../server/meta-server.mjs";
import { sleep, startChrome } from "./lib/qa-cdp.mjs";

const ROOT = process.cwd();
const SITE_DIR = path.join(ROOT, "site");

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function checkSharedFrontendParity() {
  const mainAppDir = path.join(SITE_DIR, "app");
  const mainFiles = fs.readdirSync(mainAppDir).filter((f) => f.endsWith(".js")).sort();
  assert(mainFiles.length > 10, "expected shared app/*.js files in site/app/");
  assert(mainFiles.includes("site-manifest.js"), "site/app/site-manifest.js must exist");
  assert(mainFiles.includes("router.js"), "site/app/router.js must exist");

  const compareDirs = [
    { dir: path.join(SITE_DIR, "vc", "app"), ignore: new Set() },
    { dir: path.join(SITE_DIR, "ra", "app"), ignore: new Set() },
    { dir: path.join(SITE_DIR, "explorable-real-world-resources", "app"), ignore: new Set(["trigger-renderer.js"]) },
    { dir: path.join(ROOT, "Victorian Century Database", "app"), ignore: new Set() },
  ];

  for (const file of mainFiles) {
    const expectedHash = sha256File(path.join(mainAppDir, file));
    for (const target of compareDirs) {
      if (target.ignore.has(file)) continue;
      const candidate = path.join(target.dir, file);
      assert(fs.existsSync(candidate), `missing synced frontend file: ${path.relative(ROOT, candidate)}`);
      assert.equal(
        sha256File(candidate),
        expectedHash,
        `shared frontend file mismatch vs site/app/${file}: ${path.relative(ROOT, candidate)}`
      );
    }
  }

  const raBuildSrc = fs.readFileSync(path.join(ROOT, "scripts", "build_realism_ai_character_site.mjs"), "utf8");
  assert(!/patchRaAppScripts|patchRaLocales/.test(raBuildSrc), "RA build script must not contain string monkey-patchers");
}

async function fetchRaw(url, headers = {}) {
  const res = await fetch(url, { redirect: "manual", headers });
  const body = await res.text();
  return { status: res.status, headers: res.headers, body };
}

async function assertMetaHttpContracts(baseUrl, origin) {
  const health = await fetchRaw(`${baseUrl}/healthz`);
  assert.equal(health.status, 200, "/healthz must return 200");
  const healthJson = JSON.parse(health.body);
  assert.equal(healthJson.ok, true);
  assert(healthJson.rssMB < 128, `meta-server rssMB (${healthJson.rssMB}) must stay below 128 MB`);
  assert(healthJson.entryCounts.vic3 > 5000, "vic3 meta routes should exceed 5000");
  assert(healthJson.entryCounts.vc > 5000, "vc meta routes should exceed 5000");
  assert(healthJson.entryCounts.ra > 3000, "ra meta routes should exceed 3000");
  assert(healthJson.entryCounts.erwr > 500, "erwr meta routes should exceed 500");

  for (const assetPath of [
    "/robots.txt",
    "/sitemap.xml",
    "/sitemaps/sitemap-vic3.xml",
    "/sitemaps/sitemap-vc.xml",
    "/sitemaps/sitemap-ra.xml",
    "/sitemaps/sitemap-erwr.xml",
  ]) {
    const r = await fetchRaw(`${baseUrl}${assetPath}`);
    assert.equal(r.status, 200, `${assetPath} must return 200`);
  }

  const realResRedirect = await fetchRaw(`${baseUrl}/zh/real-resources/`);
  assert.equal(realResRedirect.status, 301, "/zh/real-resources/ must 301 redirect");
  assert.equal(realResRedirect.headers.get("location"), "/zh/explorable-real-world-resources/");

  const rootZhRedirect = await fetchRaw(`${baseUrl}/`, { "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8" });
  assert.equal(rootZhRedirect.status, 302, "/ with zh Accept-Language must 302 redirect");
  assert.equal(rootZhRedirect.headers.get("location"), "/zh/");

  const rootEnRedirect = await fetchRaw(`${baseUrl}/`, { "Accept-Language": "en-US,en;q=0.9" });
  assert.equal(rootEnRedirect.status, 302, "/ with en Accept-Language must 302 redirect");
  assert.equal(rootEnRedirect.headers.get("location"), "/en/");

  const expected200Pages = [
    { url: "/zh/law/law_census_voting", lang: "zh-Hans", base: "/", titleIncludes: "资格性选举制", canonical: `${origin}/zh/law/law_census_voting` },
    { url: "/en/law/law_census_voting", lang: "en", base: "/", titleIncludes: "Census Suffrage", canonical: `${origin}/en/law/law_census_voting` },
    { url: "/zh/vc/", lang: "zh-Hans", base: "/vc/", titleIncludes: "Victorian Century Database", canonical: `${origin}/zh/vc/` },
    { url: "/zh/ra/character/27_afg_mohammad_nadir_template", lang: "zh-Hans", base: "/ra/", titleIncludes: "穆罕默德", canonical: `${origin}/zh/ra/character/27_afg_mohammad_nadir_template` },
    { url: "/zh/explorable-real-world-resources/state-region/STATE_HOME_COUNTIES", lang: "zh-Hans", base: "/explorable-real-world-resources/", titleIncludes: "伦敦周边", canonical: `${origin}/zh/explorable-real-world-resources/state-region/STATE_HOME_COUNTIES` },
  ];

  for (const spec of expected200Pages) {
    const res = await fetchRaw(`${baseUrl}${spec.url}`);
    assert.equal(res.status, 200, `${spec.url} must return 200`);
    assert(res.body.includes(`<html lang="${spec.lang}"`), `${spec.url} must set <html lang="${spec.lang}">`);
    assert(res.body.includes(`<base href="${spec.base}">`), `${spec.url} must inject <base href="${spec.base}">`);
    assert(res.body.includes("window.__VICDATA_HISTORY_ROUTING__=true;"), `${spec.url} must enable history routing flag`);
    assert(res.body.includes(`<link rel="canonical" href="${spec.canonical}">`), `${spec.url} canonical mismatch`);
    assert(res.body.includes('rel="alternate" hreflang="zh-Hans"'), `${spec.url} missing zh-Hans hreflang`);
    assert(res.body.includes('rel="alternate" hreflang="en"'), `${spec.url} missing en hreflang`);
    assert(res.body.includes('<meta property="og:title"'), `${spec.url} missing og:title`);
    assert(res.body.includes('<meta property="og:description"'), `${spec.url} missing og:description`);
    assert(res.body.includes('<noscript class="seo-fallback"><main><h1>'), `${spec.url} missing noscript fallback`);
    const titleMatch = res.body.match(/<title>([^<]+)<\/title>/);
    assert(titleMatch && titleMatch[1].includes(spec.titleIncludes), `${spec.url} unexpected <title>: ${titleMatch?.[1]}`);

    const ogImgMatch = res.body.match(/<meta property="og:image" content="([^"]+)">/);
    assert(ogImgMatch && ogImgMatch[1], `${spec.url} missing og:image`);
    const imgRes = await fetch(ogImgMatch[1]);
    assert.equal(imgRes.status, 200, `og:image must return 200 for ${spec.url}: ${ogImgMatch[1]}`);
  }

  const versioned = await fetchRaw(`${baseUrl}/zh/law/law_census_voting?version=1.15.0`);
  assert.equal(versioned.status, 200, "versioned URL must return 200");
  assert(versioned.body.includes('<meta name="robots" content="noindex,follow">'), "versioned URL must set noindex,follow");
  assert(versioned.body.includes(`<link rel="canonical" href="${origin}/zh/law/law_census_voting">`), "versioned canonical must strip version param");

  for (const badUrl of [
    "/zh/ra/law/law_census_voting",
    "/zh/explorable-real-world-resources/character/ada_lovelace_template",
    "/zh/law/nonexistent_entity_xyz",
  ]) {
    const r = await fetchRaw(`${baseUrl}${badUrl}`);
    assert.equal(r.status, 404, `${badUrl} must return HTTP 404`);
    assert(r.body.includes('<meta name="robots" content="noindex,nofollow">'), `${badUrl} 404 must inject noindex,nofollow`);
  }

  return healthJson;
}

async function attachErrorTracking(page) {
  await page.evaluate(() => {
    window.__qaConsoleErrors = [];
    const origError = console.error;
    console.error = (...args) => {
      window.__qaConsoleErrors.push(args.map((a) => String(a)).join(" "));
      return origError.apply(console, args);
    };
  });
}

async function collectPageHealth(page) {
  return page.evaluate(() => {
    const imgs = [...document.querySelectorAll("img")].filter((img) => {
      const style = window.getComputedStyle(img);
      return style.display !== "none" && img.getAttribute("src");
    });
    const brokenImgs = imgs
      .filter((img) => {
        if (img.complete && img.naturalWidth === 0) return true;
        const rect = img.getBoundingClientRect();
        const inViewport = rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight && rect.bottom > 0;
        return (img.loading !== "lazy" || inViewport) && (!img.complete || img.naturalWidth === 0);
      })
      .map((img) => img.getAttribute("src"));
    return {
      href: location.href,
      pathname: location.pathname,
      hash: location.hash,
      lang: document.documentElement.lang,
      consoleErrors: window.__qaConsoleErrors || [],
      brokenImgs,
      imgCount: imgs.length,
    };
  });
}

async function runBrowserHistoryTests(baseUrl) {
  const unexpected404s = [];
  const chrome = await startChrome(9341);
  const page = await chrome.openPage({ width: 1440, height: 960 });

  const assertCleanRuntime = async (label) => {
    await page.waitFor(() => {
      const visible = [...document.querySelectorAll("img")].filter((img) => {
        const s = window.getComputedStyle(img);
        if (s.display === "none" || !img.getAttribute("src")) return false;
        const r = img.getBoundingClientRect();
        return img.loading !== "lazy" || (r.width > 0 && r.height > 0 && r.top < window.innerHeight && r.bottom > 0);
      });
      return visible.every((img) => img.complete);
    }, `${label}: visible images settled`, 10000);
    const health = await collectPageHealth(page);
    assert.deepEqual(page.errors, [], `${label}: uncaught runtime errors: ${page.errors.join("; ")}`);
    assert.deepEqual(health.consoleErrors, [], `${label}: console.error: ${health.consoleErrors.join("; ")}`);
    assert.deepEqual(health.brokenImgs, [], `${label}: broken images: ${health.brokenImgs.join(", ")}`);
    return health;
  };

  try {
    // 1. Main site: clean URL + pushState + back/forward + locale switch + legacy hash upgrade
    await page.goto(`${baseUrl}/zh/law/law_census_voting`);
    await attachErrorTracking(page);
    await page.waitFor(
      () => document.body?.dataset?.detailOpen === "true" && document.querySelector("#detail")?.textContent?.includes("资格性选举制") && document.querySelector("#detail .detail-title"),
      "main site law detail rendered",
      60000
    );
    let h = await assertCleanRuntime("main:/zh/law/law_census_voting");
    assert.equal(h.pathname, "/zh/law/law_census_voting");
    assert.equal(h.hash, "");

    // Trigger in-app <a> navigation -> verify pushState clean URL to /zh/technology/democracy
    await page.evaluate(() => {
      document.querySelector('#detail a[href="/zh/technology/democracy"]')?.click();
    });
    await page.waitFor(
      () => location.pathname === "/zh/technology/democracy" && document.body?.dataset?.view === "technology" && document.querySelector("#detail")?.textContent?.includes("民主"),
      "pushState to /zh/technology/democracy",
      30000
    );
    await assertCleanRuntime("main:pushState:/zh/technology/democracy");

    // history.back() -> returns to law detail; history.forward() -> returns to technology detail
    await page.evaluate(() => history.back());
    await page.waitFor(
      () => location.pathname === "/zh/law/law_census_voting" && document.querySelector("#detail")?.textContent?.includes("资格性选举制"),
      "history.back() restored law detail",
      15000
    );
    await page.evaluate(() => history.forward());
    await page.waitFor(
      () => location.pathname === "/zh/technology/democracy" && document.body?.dataset?.view === "technology",
      "history.forward() restored technology detail",
      15000
    );

    // Trigger board switch to /zh/country
    await page.evaluate(() => {
      document.querySelector('[data-nav-view="country"]')?.click();
    });
    await page.waitFor(
      () => location.pathname === "/zh/country" && document.body?.dataset?.view === "country" && document.querySelectorAll("#countryList [data-tag], #countryList .country-row").length > 10,
      "board switch to /zh/country",
      30000
    );

    // Language switch to English -> pathname moves to /en/...
    await page.evaluate(() => {
      document.querySelector('[data-locale="en"]')?.click();
    });
    await page.waitFor(() => location.pathname.startsWith("/en/") && document.documentElement.lang === "en", "language switch updated pathname to /en/", 20000);
    await assertCleanRuntime("main:locale-switch-en");

    // Legacy hash URL auto-upgrade to History API clean path
    await page.goto(`${baseUrl}/zh/#/law/law_census_voting`);
    await attachErrorTracking(page);
    await page.waitFor(
      () => location.pathname === "/zh/law/law_census_voting" && !location.hash && document.querySelector("#detail")?.textContent?.includes("资格性选举制"),
      "legacy hash auto-upgraded to History API path",
      45000
    );
    await assertCleanRuntime("main:legacy-hash-upgrade");

    // 2. VC subsite
    await page.goto(`${baseUrl}/zh/vc/country/GBR`);
    await attachErrorTracking(page);
    await page.waitFor(
      () => document.body?.dataset?.detailOpen === "true" && document.querySelector("#detail")?.textContent?.includes("大不列颠") && document.querySelector("#detail .detail-title"),
      "VC country detail rendered",
      60000
    );
    h = await assertCleanRuntime("vc:/zh/vc/country/GBR");
    assert.equal(h.pathname, "/zh/vc/country/GBR");

    // 3. RA subsite: portrait loads + non-whitelist entities never render dangling dead links
    await page.goto(`${baseUrl}/zh/ra/character/27_afg_mohammad_nadir_template`);
    await attachErrorTracking(page);
    await page.waitFor(
      () => document.querySelector("#detail")?.textContent?.includes("穆罕默德") && document.querySelector("#detail img[src*='character-portraits']"),
      "RA character detail and portrait rendered",
      60000
    );
    const raCheck = await page.evaluate(() => {
      const imgs = [...document.querySelectorAll("#detail img[src*='character-portraits']")];
      const portraitLoaded = imgs.some((img) => img.complete && img.naturalWidth > 0);
      const allHrefs = [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href") || "");
      const danglingNonWhitelist = allHrefs.filter((href) => /\/(?:law|technology|building|goods|company|journal|event|decision|country|culture|religion|ideology|interest-group)\b/i.test(href));
      const interactiveFilterPills = document.querySelectorAll("#detail [data-character-filter-kind], #detail [data-concept-kind]").length;
      return { portraitLoaded, danglingNonWhitelist, interactiveFilterPills };
    });
    assert.equal(raCheck.portraitLoaded, true, "RA character portrait must load with naturalWidth > 0");
    assert.deepEqual(raCheck.danglingNonWhitelist, [], `RA detail must not emit non-whitelist links: ${raCheck.danglingNonWhitelist.join(", ")}`);
    assert(raCheck.interactiveFilterPills > 0, "RA detail should keep non-link filter/tooltip badges");
    h = await assertCleanRuntime("ra:/zh/ra/character/27_afg_mohammad_nadir_template");
    assert.equal(h.pathname, "/zh/ra/character/27_afg_mohammad_nadir_template");

    // 4. ERWR subsite: state-region detail + arable land + resources
    await page.goto(`${baseUrl}/zh/explorable-real-world-resources/state-region/STATE_HOME_COUNTIES`);
    await attachErrorTracking(page);
    await page.waitFor(
      () => document.querySelector("#detail")?.textContent?.includes("伦敦周边") && document.querySelector("#detail")?.textContent?.includes("134"),
      "ERWR state-region detail rendered",
      60000
    );
    const erwrCheck = await page.evaluate(() => {
      const allHrefs = [...document.querySelectorAll("#detail a[href]")].map((a) => a.getAttribute("href") || "");
      const forbiddenCrossLinks = allHrefs.filter((href) => /\/(?:country|culture|law|company|character|event|journal|decision)\b/i.test(href));
      return { forbiddenCrossLinks };
    });
    assert.deepEqual(erwrCheck.forbiddenCrossLinks, [], `ERWR must disable non-region entity links: ${erwrCheck.forbiddenCrossLinks.join(", ")}`);
    h = await assertCleanRuntime("erwr:/zh/explorable-real-world-resources/state-region/STATE_HOME_COUNTIES");
    assert.equal(h.pathname, "/zh/explorable-real-world-resources/state-region/STATE_HOME_COUNTIES");

    return { unexpected404s };
  } finally {
    page.close();
    chrome.kill();
    await sleep(300);
  }
}

async function main() {
  checkSharedFrontendParity();

  const unexpected404s = [];
  const baseHandler = createMetaServerHandler({ siteDir: SITE_DIR, serveStatic: true }).handler;
  const server = http.createServer((req, res) => {
    const urlPath = (req.url || "").split("?")[0];
    const origWriteHead = res.writeHead.bind(res);
    res.writeHead = (statusCode, ...rest) => {
      if (statusCode === 404 && !urlPath.includes("nonexistent_entity_xyz") && !urlPath.startsWith("/zh/ra/law/") && !urlPath.startsWith("/zh/explorable-real-world-resources/character/")) {
        unexpected404s.push(req.url);
      }
      return origWriteHead(statusCode, ...rest);
    };
    return baseHandler(req, res);
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const health = await assertMetaHttpContracts(baseUrl, baseUrl);
    await runBrowserHistoryTests(baseUrl);
    assert.deepEqual(unexpected404s, [], `unexpected 404 responses during browser session: ${unexpected404s.join(", ")}`);
    console.log(JSON.stringify({
      check_site_manifest_and_routing: "ok",
      rssMB: health.rssMB,
      entryCounts: health.entryCounts,
      sitesTestedInChrome: ["vic3", "vc", "ra", "erwr"],
    }, null, 2));
  } finally {
    server.close();
  }
}

main();
