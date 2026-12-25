import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.argv[2] || "http://127.0.0.1:8896/vc/";
const output = process.env.REAL_RESOURCES_CHECK_OUTPUT || "output/real-resources-20261106";
fs.mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.VC_CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const errors = [];
const checks = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
  const route = async (hash, locale = "zh-Hans") => {
    await page.goto(`${base}?lang=${locale}#${hash}`);
    await page.waitForFunction(() => typeof state !== "undefined" && document.querySelector("[data-home-view], [data-state-region], .detail-title h2, #stateStatisticsPanel:not([hidden])"));
    await page.waitForFunction(() => !document.body.textContent.includes("ReferenceError"));
    checks.push({ route: hash, locale });
  };
  await route("/home");
  assert.equal(await page.locator("[data-home-view]").count(), 15);
  assert.equal(await page.locator("[data-home-view]:disabled").count(), 14);
  assert.equal(await page.locator("[data-home-tool]").count(), 4);
  assert.equal(await page.locator("[data-home-tool]:disabled").count(), 3);
  assert.equal(await page.locator("[data-nav-view]:disabled").count(), 14);
  assert.equal(await page.locator('[data-home-view="region"]').isEnabled(), true);
  await page.screenshot({ path: `${output}/home-disabled.png`, fullPage: true });
  // Actual click from the home page exercises lazy loading and route state.
  await page.locator('[data-home-view="region"]').click();
  await page.waitForFunction(() => mapRuntime.ready && stateRegions.length === 782);
  const resources = await page.evaluate(() => visibleResourceFilterGroups().flatMap((g) => g.filters).map((f) => f.key));
  assert(resources.includes("building_copper_mine"));
  const totals = await page.evaluate(() => {
    const result = {};
    for (const filter of visibleResourceFilterGroups().flatMap((g) => g.filters)) {
      state.resourceFilters = new Set([filter.key]);
      state.stateTraitFilters.clear();
      render();
      const features = filter.mapMode === "subsistenceBuildings" ? null : buildSelectedResourceMapFeatures();
      result[filter.key] = features ? [...features.values()].reduce((sum, feature) => sum + feature.value, 0) : null;
    }
    return result;
  });
  assert.equal(totals.building_copper_mine, 8767);
  await route("/region/resource/building_copper_mine");
  await page.waitForFunction(() => mapRuntime.ready && state.mapMode === "resourceSelection");
  assert.equal(await page.evaluate(() => state.resourceFilters.has("building_copper_mine")), true);
  assert.match(await page.locator("#mapResourceContext").innerText(), /铜矿/);
  await page.screenshot({ path: `${output}/map-copper.png`, fullPage: true });
  for (const key of ["STATE_SARATOV", "STATE_LITHUANIA", "STATE_VOLOGDA", "STATE_TULA", "STATE_KOSTROMA", "STATE_SVEALAND", "STATE_SOUTH_AUSTRALIA"]) {
    await route(`/state-region/${key}`);
    await page.waitForSelector(".detail-title h2");
    assert.equal(await page.evaluate(() => state.selectedStateRegion), key);
    assert(!(await page.locator(".detail-title h2").innerText()).startsWith("STATE_"));
    assert.equal(await page.locator('.detail a[href^="#/country/"]:not([aria-disabled="true"])').count(), 0);
  }
  await route("/region");
  await page.waitForFunction(() => mapRuntime.ready);
  await page.evaluate(() => { state.stateTraitFilters.add("resources"); render(); });
  assert.equal(await page.evaluate(() => state.mapMode), "traitIcons");
  await page.waitForFunction(() => mapRuntime.stateTraitIconImages.size > 0);
  const trait = await page.evaluate(async () => {
    await openGlobalSearchDialog(); state.globalSearch = "法伦大铜山"; renderGlobalSearchDialogResults();
    return globalSearchResults(state.globalSearch)[0];
  });
  assert.equal(trait.kind, "stateTrait");
  assert.equal(trait.typeLabel, "地区特质");
  await page.locator('[data-global-dialog-result][data-result-kind="stateTrait"]').first().click();
  assert.equal(await page.evaluate(() => state.view), "region");
  assert((await page.locator("#countryList").innerText()).includes("斯韦阿兰"));
  await route("/region/statistics");
  await page.waitForFunction(() => state.detailKind === "stateStatistics" && !els.stateStatisticsPanel.hidden);
  assert.equal(await page.evaluate(() => stateStatisticsResourceGroupKey({ key: "building_copper_mine" })), "mining");
  for (const blocked of ["/country/RUS", "/culture/incorporation", "/company/solver", "/company/composer", "/journal/je_abolish_monarchy", "/event/test", "/law/law_monarchy", "/building/building_copper_mine", "/goods/needs/wealth"]) {
    await route(blocked);
    assert.equal(await page.evaluate(() => state.view), "home", blocked);
    assert.equal(await page.evaluate(() => loadedDataChunks.has("content")), false);
  }
  await route("/region/resource/building_copper_mine", "en");
  await page.waitForFunction(() => mapRuntime.ready);
  assert.match(await page.locator("#mapResourceContext").innerText(), /Copper/);
  await page.evaluate(async () => { await openGlobalSearchDialog(); state.globalSearch = "state_trait_falun_copperfield"; renderGlobalSearchDialogResults(); });
  assert.equal(await page.locator('[data-result-kind="stateTrait"]').count(), 1);
  await page.evaluate(() => closeGlobalSearchDialog());
  await page.setViewportSize({ width: 390, height: 844 });
  await route("/home");
  assert.equal(await page.locator("[data-home-view]:disabled").count(), 14);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
  await page.screenshot({ path: `${output}/mobile-home.png`, fullPage: true });
  await route("/region/resource/building_copper_mine");
  await page.waitForFunction(() => mapRuntime.ready);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
  await page.screenshot({ path: `${output}/mobile-copper.png`, fullPage: true });
  const broken = await page.evaluate(() => [...document.images].filter((img) => img.getBoundingClientRect().width > 0 && img.complete && !img.naturalWidth).map((img) => img.src));
  assert.deepEqual(broken, []);
  assert.deepEqual(errors, []);
  fs.writeFileSync(`${output}/browser-check.json`, JSON.stringify({ real_resources_browser: "ok", base, checks, resources, totals, errors }, null, 2));
  console.log(JSON.stringify({ real_resources_browser: "ok", base, routes: checks.length, resource_filters: resources.length, copper: totals.building_copper_mine }, null, 2));
} finally {
  await browser.close();
}
