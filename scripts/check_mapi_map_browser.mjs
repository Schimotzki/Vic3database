import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = path.resolve("site");
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  const target = path.resolve(root, `.${pathname}`);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403).end();
    return;
  }
  fs.readFile(target, (error, body) => {
    if (error) response.writeHead(404).end();
    else {
      const mimeTypes = {
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".png": "image/png",
        ".webp": "image/webp",
        ".svg": "image/svg+xml",
        ".json": "application/json; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".woff2": "font/woff2",
      };
      const ext = path.extname(target).toLowerCase();
      response.writeHead(200, { "Content-Type": mimeTypes[ext] || "application/octet-stream" }).end(body);
    }
  });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({
  headless: true,
  ...(process.env.VC_CHROME_PATH ? { executablePath: process.env.VC_CHROME_PATH } : {}),
});

try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 900 },
    deviceScaleFactor: Number(process.env.MAPI_DEVICE_SCALE || 1),
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const site = process.argv[2] === "vc" ? "vc/index.html" : "index.html";
  await page.goto(`http://127.0.0.1:${server.address().port}/${site}#/region`, { waitUntil: "networkidle" });
  assert.equal(await page.locator("#mapiMapViewButton").count(), 0);
  await page.locator("#mapiViewButton").click();
  await page.waitForFunction(() => window.eval("state.mapMode") === "mapi" && window.eval("mapRuntime.featureByStateKey")?.size > 0);
  const result = await page.evaluate(() => {
    const regions = window.eval("landStateRegions");
    const features = window.eval("mapRuntime.featureByStateKey");
    const stateRegionMapiBonus = window.eval("stateRegionMapiBonus");
    const formatMapiBonus = window.eval("formatMapiBonus");
    const multi = regions.find((region) => region.key === "STATE_HOLLAND");
    const total = (region) => (region.traits || []).flatMap((trait) => trait.modifiers || [])
      .filter((modifier) => modifier.key === "state_market_access_price_impact")
      .reduce((sum, modifier) => sum + Number(modifier.value), 0);
    return {
      mode: window.eval("state.mapMode"),
      pressed: document.querySelector("#mapiViewButton").getAttribute("aria-pressed"),
      expected: total(multi),
      actual: features.get(multi.key).value,
      label: features.get(multi.key).label,
      color: features.get(multi.key).color,
      laPlataColor: window.eval("strategicRegions").find((region) => region.key === "region_la_plata").map_color.hex,
      colorByBonus: [0.025, 0.05, 0.075, 0.1, 0.125, 0.15, 0.175].map((bonus) => window.eval("mapiBonusColor")(bonus, "#00cc66")),
      tooltip: window.eval("mapTooltipRowsForView")(multi, features.get(multi.key)).map(([label, value]) => label),
      zero: features.get(regions.find((region) => total(region) === 0).key).label,
      sample: formatMapiBonus(stateRegionMapiBonus({ traits: [
        { modifiers: [{ key: "state_market_access_price_impact", value: 0.025 }] },
        { modifiers: [{ key: "state_market_access_price_impact", value: 0.05 }] },
      ] })),
      regionCount: regions.length,
    };
  });
  assert.equal(result.mode, "mapi");
  assert.equal(result.pressed, "true");
  assert.equal(result.expected, site.startsWith("vc/") ? 0.175 : 0.1);
  assert.equal(result.actual, result.expected);
  assert.equal(result.label, site.startsWith("vc/") ? "17.5" : "10");
  assert.equal(result.laPlataColor, "#00cc66");
  assert.deepEqual(result.colorByBonus, ["#b7ddc6", "#69b98b", "#389f87", "#258a91", "#247789", "#28677d", "#31586e"]);
  assert.equal(result.color, site.startsWith("vc/") ? "#31586e" : "#258a91");
  assert.deepEqual(result.tooltip, [site.startsWith("vc/") ? "战略区域" : "战略区域", "MAPI"]);
  assert.equal(result.zero, "");
  assert.equal(result.sample, "7.5");
  assert.equal(result.regionCount, 676);
  const readability = await page.evaluate(() => {
    const runtime = window.eval("mapRuntime");
    const plan = window.eval("planMapiMapLabels");
    const canvas = document.querySelector("#mapCanvas");
    const viewport = document.querySelector("#mapViewport").getBoundingClientRect();
    const context = canvas.getContext("2d");
    context.font = "700 17px Arial, sans-serif";
    const full = plan(context, { start: 0, end: 0 }, runtime.transform, viewport);
    const center = runtime.stateCenters.get("STATE_HOLLAND");
    const zoomed = plan(context, { start: 0, end: 0 }, { scale: 1.5, x: 900 - center.x * 1.5, y: 500 - center.y * 1.5 }, { width: 1800, height: 1000 });
    const overlaps = zoomed.some((left, index) => zoomed.slice(index + 1).some((right) => left.box.left < right.box.right
      && left.box.right > right.box.left && left.box.top < right.box.bottom && left.box.bottom > right.box.top));
    const legend = document.querySelector("#mapiMapLegend");
    return {
      fullCount: full.length, zoomedCount: zoomed.length, overlaps,
      legendVisible: !legend.hidden, legendItems: legend.querySelectorAll(".mapi-map-legend-item").length,
      borderPaths: Boolean(runtime.mapiBorderPaths?.highlighted),
      coastPaths: Boolean(runtime.mapiBorderPaths?.highlightedCoasts),
      canvasRatio: canvas.width / canvas.getBoundingClientRect().width,
      deviceScale: window.devicePixelRatio,
      simplifiedLine: window.eval("simplifyMapiBorderLine")([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20], 100, 0.75),
    };
  });
  assert.equal(readability.fullCount, 0, "whole world view should hide numeric labels");
  assert(readability.zoomedCount > 0, "zoomed view should show readable labels");
  assert.equal(readability.overlaps, false, "zoomed labels should not overlap");
  assert.equal(readability.legendVisible, true, "MAPI view should show its color legend");
  assert(readability.legendItems >= 4, "legend should explain the visible color levels");
  assert.equal(readability.borderPaths, true, "MAPI view should draw a separate border layer");
  assert.equal(readability.coastPaths, true, "coastlines should retain their unsmoothed shape");
  assert.deepEqual(readability.simplifiedLine, [[0, 0], [20, 0]], "long straight shared borders should simplify without moving endpoints");
  assert(readability.canvasRatio >= readability.deviceScale, "canvas backing pixels should cover device pixels");
  if (process.env.MAPI_SCREENSHOT_DIR) {
    fs.mkdirSync(process.env.MAPI_SCREENSHOT_DIR, { recursive: true });
    await page.evaluate(() => {
      document.querySelector("#mapViewport").style.height = "900px";
      window.eval("resetMapTransform")();
      window.eval("paintMapCanvas")();
    });
    await page.locator("#mapViewport").screenshot({ path: path.join(process.env.MAPI_SCREENSHOT_DIR, `${site.startsWith("vc/") ? "vc" : "main"}-full.png`) });
    await page.evaluate(() => {
      const runtime = window.eval("mapRuntime");
      const center = runtime.stateCenters.get("STATE_HOLLAND");
      const rect = document.querySelector("#mapViewport").getBoundingClientRect();
      runtime.transform = { scale: 1.5, x: rect.width / 2 - center.x * 1.5, y: rect.height / 2 - center.y * 1.5 };
      window.eval("paintMapCanvas")();
    });
    await page.locator("#mapViewport").screenshot({ path: path.join(process.env.MAPI_SCREENSHOT_DIR, `${site.startsWith("vc/") ? "vc" : "main"}-zoom.png`) });
  }
  assert.deepEqual(errors, []);
  await page.locator("#terrainMapViewButton").click();
  assert.equal(await page.evaluate(() => window.eval("state.mapMode")), "terrain");
  assert.equal(await page.locator("#mapiViewButton").getAttribute("aria-pressed"), "false");
  console.log("MAPI map browser check passed");
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
