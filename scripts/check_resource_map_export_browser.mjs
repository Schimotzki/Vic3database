import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = path.resolve("site");
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  const target = path.resolve(root, `.${pathname}`);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) return response.writeHead(403).end();
  fs.readFile(target, (error, body) => {
    if (error) return response.writeHead(404).end();
    const extension = path.extname(target);
    const contentType = { ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2" }[extension] || "text/html";
    response.writeHead(200, { "Content-Type": contentType }).end(body);
  });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({
  headless: true,
  ...(process.env.VC_CHROME_PATH ? { executablePath: process.env.VC_CHROME_PATH } : {}),
});

try {
  for (const site of ["index.html", "vc/index.html"]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/${site}#/region`, { waitUntil: "networkidle" });
    await page.locator("[data-resource-filter='building_iron_mine']").click();
    await page.waitForFunction(() => window.eval("mapRuntime.ready") && window.eval("state.mapMode") === "resourceSelection");
    const result = await page.evaluate(() => {
      const features = window.eval("mapRuntime.featureByStateKey");
      const values = [...features.values()].map((feature) => feature.value).filter((value) => value > 0);
      const resourceMapBreaks = window.eval("resourceMapBreaks");
      const resourceMapGradientColor = window.eval("resourceMapGradientColor");
      const breaks = resourceMapBreaks("building_iron_mine", values);
      const samples = values.slice(0, 30).map((value) => ({ value, expected: resourceMapGradientColor("building_iron_mine", value, Math.max(...values), breaks) }));
      const actual = [...features.values()].filter((feature) => feature.value > 0).slice(0, 30).map((feature) => ({ value: feature.value, color: feature.color }));
      return {
        width: window.eval("mapRuntime.width"),
        height: window.eval("mapRuntime.height"),
        legendVisible: !document.querySelector("#resourceMapLegend").hidden,
        legendText: document.querySelector("#resourceMapLegend").textContent,
        buttonVisible: !document.querySelector("#mapExportButton").hidden,
        breaks, samples, actual,
      };
    });
    assert.equal(result.legendVisible, true, `${site}: resource legend should be visible`);
    assert.equal(result.buttonVisible, true, `${site}: export button should be visible`);
    assert.match(result.legendText, /铁矿/, `${site}: resource legend should name the resource`);
    assert(result.breaks.length > 0, `${site}: iron should use quantity bands`);
    assert.deepEqual(result.actual, result.samples.map(({ value, expected }) => ({ value, color: expected })), `${site}: map colors should match the legend scale`);
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 120000 }),
      page.locator("#mapExportButton").click(),
    ]);
    assert.match(download.suggestedFilename(), /^Vic3_(?:VC_)?[\w.-]+_.+_\d{8}_8K\.png$/);
    const file = await download.path();
    const header = Buffer.alloc(24);
    const handle = fs.openSync(file, "r");
    try { fs.readSync(handle, header, 0, header.length, 0); } finally { fs.closeSync(handle); }
    assert.equal(header.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `${site}: download should be a PNG`);
    assert.equal(header.readUInt32BE(16), result.width, `${site}: exported width should equal source resolution`);
    assert.equal(header.readUInt32BE(20), result.height, `${site}: exported height should equal source resolution`);
    assert(result.width >= 8192 && result.height >= 3616, `${site}: source map should be at least 8K`);
    assert.deepEqual(errors, [], `${site}: browser errors`);
    if (site === "vc/index.html") {
      const destination = path.join(os.tmpdir(), "vic3-resource-map-8k-vc-iron.png");
      fs.copyFileSync(file, destination);
      console.log(`VC exported image: ${destination}`);
    }
    console.log(`${site}: resource legend and ${result.width}x${result.height} export passed`);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
