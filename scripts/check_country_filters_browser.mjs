import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const standalone = process.argv.includes("--standalone");
const isVc = process.argv.includes("--vc");
const entryPath = isVc ? "vc/index.html" : "index.html";
const server = await startPreviewServer(path.join(process.cwd(), standalone ? "Victorian Century Database" : "site"));
const chromePath = process.env.VC_CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch({
  headless: true,
  ...(fs.existsSync(chromePath) ? { executablePath: chromePath } : {}),
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });

try {
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("response", (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });

  await page.goto(`${server.url}/${entryPath}`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForFunction(() => window.eval("appBootReady === true") && Boolean(document.querySelector('[data-home-view="country"]')), { timeout: 30000 });

  await page.locator('[data-home-view="country"]').first().click();
  await page.waitForFunction(
    () => document.body.dataset.view === "country" && document.querySelectorAll("#countryList [data-country]").length > 50,
    { timeout: 30000 },
  );

  const initialState = await page.evaluate(() => {
    const tierButtons = [...document.querySelectorAll("#tierFilters [data-tier]")];
    const typeButtons = [...document.querySelectorAll("#countryTypeFilters [data-type]")];
    return {
      tiers: tierButtons.map((btn) => ({
        value: btn.dataset.tier,
        text: btn.textContent?.trim() || "",
        visible: btn.offsetParent !== null,
      })),
      types: typeButtons.map((btn) => ({
        value: btn.dataset.type,
        text: btn.textContent?.trim() || "",
        visible: btn.offsetParent !== null,
      })),
      heritageCount: document.querySelectorAll("#heritageGroupFilters [data-filter-token]").length,
      languageCount: document.querySelectorAll("#languageGroupFilters [data-filter-token]").length,
      traditionCount: document.querySelectorAll("#traditionFilters [data-filter-token]").length,
      countryCount: document.querySelectorAll("#countryList [data-country]").length,
    };
  });

  assert.deepEqual(
    initialState.tiers.map((item) => item.value),
    ["hegemony", "empire", "kingdom", "grand_principality", "principality", "city_state"],
    `expected 6 country tier filter buttons in order, got: ${JSON.stringify(initialState.tiers)}`,
  );
  for (const item of initialState.tiers) {
    assert(item.text.length > 0 && item.visible, `tier filter button must be non-empty and visible: ${JSON.stringify(item)}`);
  }
  assert.equal(initialState.types.length, 5, `expected 5 country type filter buttons, got ${initialState.types.length}`);
  assert(initialState.heritageCount > 0, "expected heritageGroupFilters to be populated");
  assert(initialState.languageCount > 0, "expected languageGroupFilters to be populated");
  assert(initialState.traditionCount > 0, "expected traditionFilters to be populated");

  await page.locator('#tierFilters [data-tier="empire"]').click();
  await page.waitForFunction(
    (total) => document.querySelector('#tierFilters [data-tier="empire"]')?.getAttribute("aria-pressed") === "true"
      && document.querySelectorAll("#countryList [data-country]").length < total,
    initialState.countryCount,
    { timeout: 10000 },
  );

  const empireFiltered = await page.evaluate(() => {
    const byTag = window.eval("byTag");
    const tags = [...document.querySelectorAll("#countryList [data-country]")].map((row) => row.dataset.country);
    return {
      count: tags.length,
      allEmpire: tags.length > 0 && tags.every((tag) => byTag.get(tag)?.tier === "empire"),
    };
  });
  assert(empireFiltered.allEmpire, `expected all filtered countries to have tier=empire: ${JSON.stringify(empireFiltered)}`);

  await page.locator('#tierFilters [data-tier="empire"]').click();
  await page.waitForFunction(
    (total) => document.querySelector('#tierFilters [data-tier="empire"]')?.getAttribute("aria-pressed") === "false"
      && document.querySelectorAll("#countryList [data-country]").length === total,
    initialState.countryCount,
    { timeout: 10000 },
  );

  await page.locator('#countryTypeFilters [data-type="recognized"]').click();
  await page.waitForFunction(
    (total) => document.querySelector('#countryTypeFilters [data-type="recognized"]')?.getAttribute("aria-pressed") === "true"
      && document.querySelectorAll("#countryList [data-country]").length < total,
    initialState.countryCount,
    { timeout: 10000 },
  );
  const recognizedFiltered = await page.evaluate(() => {
    const byTag = window.eval("byTag");
    const tags = [...document.querySelectorAll("#countryList [data-country]")].map((row) => row.dataset.country);
    return {
      count: tags.length,
      allRecognized: tags.length > 0 && tags.every((tag) => byTag.get(tag)?.countryType === "recognized"),
    };
  });
  assert(recognizedFiltered.allRecognized, `expected all filtered countries to have countryType=recognized: ${JSON.stringify(recognizedFiltered)}`);

  await page.locator('#countryTypeFilters [data-type="recognized"]').click();
  await page.waitForFunction(
    (total) => document.querySelector('#countryTypeFilters [data-type="recognized"]')?.getAttribute("aria-pressed") === "false"
      && document.querySelectorAll("#countryList [data-country]").length === total,
    initialState.countryCount,
    { timeout: 10000 },
  );

  await page.evaluate(() => window.eval('switchLocale("en")'));
  await page.waitForFunction(
    () => document.querySelector('#tierFilters [data-tier="kingdom"]')?.textContent?.trim() === "Kingdom",
    { timeout: 20000 },
  );

  await page.locator('#tierFilters [data-tier="kingdom"]').click();
  await page.waitForFunction(
    (total) => document.querySelector('#tierFilters [data-tier="kingdom"]')?.getAttribute("aria-pressed") === "true"
      && document.querySelectorAll("#countryList [data-country]").length < total,
    initialState.countryCount,
    { timeout: 10000 },
  );
  const kingdomFiltered = await page.evaluate(() => {
    const byTag = window.eval("byTag");
    const tags = [...document.querySelectorAll("#countryList [data-country]")].map((row) => row.dataset.country);
    return {
      count: tags.length,
      allKingdom: tags.length > 0 && tags.every((tag) => byTag.get(tag)?.tier === "kingdom"),
    };
  });
  assert(kingdomFiltered.allKingdom, `expected all filtered countries after locale switch to have tier=kingdom: ${JSON.stringify(kingdomFiltered)}`);

  assert.deepEqual(errors, [], `page errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    country_filters_browser: "ok",
    entryPath,
    tiers: initialState.tiers.map((item) => item.value),
    initialCountryCount: initialState.countryCount,
    empireCount: empireFiltered.count,
    recognizedCount: recognizedFiltered.count,
    kingdomCountEn: kingdomFiltered.count,
  }, null, 2));
} finally {
  await context.close();
  await browser.close();
  await server.close();
}

function startPreviewServer(root) {
  const mime = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
  };
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url || "/", "http://localhost").pathname);
    const requested = path.resolve(root, pathname.slice(1));
    if (requested !== root && !requested.startsWith(`${root}${path.sep}`)) {
      response.writeHead(403);
      response.end("Forbidden");
      return;
    }
    const target = fs.statSync(requested, { throwIfNoEntry: false })?.isDirectory()
      ? path.join(requested, "index.html")
      : requested;
    fs.readFile(target, (error, body) => {
      if (error) {
        response.writeHead(404);
        response.end("Not found");
        return;
      }
      response.writeHead(200, { "Cache-Control": "no-store", "Content-Type": mime[path.extname(target).toLowerCase()] || "application/octet-stream" });
      response.end(body);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}
