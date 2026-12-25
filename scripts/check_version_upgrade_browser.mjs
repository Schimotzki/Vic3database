import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const base = process.argv[2] || "http://127.0.0.1:8895/";
const port = 9315;
const output = path.resolve(process.env.VIC3_UPGRADE_CHECK_OUTPUT || "output/rebuild-1.15.3");
fs.mkdirSync(output, { recursive: true });
const chrome = spawn(process.env.VC_CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe", [
  `--remote-debugging-port=${port}`, "--headless=new", "--disable-gpu", "--no-first-run",
  `--user-data-dir=${path.join(output, "chrome-profile")}`, "about:blank",
], { stdio: "ignore", windowsHide: true });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let socket;
const failures = [];
const routes = [];
try {
  for (let i = 0; i < 100; i++) {
    try { await fetch(`http://127.0.0.1:${port}/json/version`); break; } catch { await delay(100); }
  }
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) { const callback = pending.get(message.id); pending.delete(message.id); callback?.(message); }
    if (message.method === "Runtime.exceptionThrown") failures.push(message.params.exceptionDetails);
    if (message.method === "Network.responseReceived" && message.params.response.status >= 400) failures.push(message.params.response);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    pending.set(requestId, (message) => message.error ? reject(new Error(message.error.message)) : resolve(message.result));
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const wait = async (expression) => {
    for (let i = 0; i < 600; i++) { if (await evaluate(expression)) return; await delay(100); }
    throw new Error(`Timed out: ${expression}`);
  };
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `${base}?lang=zh-Hans` });
  await wait('typeof state !== "undefined" && document.querySelectorAll("[data-home-tool]").length === 4');
  assert.equal(await evaluate("loadedDataVersion"), "1.15.3");
  for (const board of ["country", "culture", "religion", "region", "company", "ideology", "interest-group", "law", "technology", "building", "goods", "journal", "event", "decision", "achievement"]) {
    await evaluate(`(async () => { await setView(${JSON.stringify(board)}); render(); return true; })()`);
    await wait(`state.view === ${JSON.stringify(board)} && document.querySelector("#countryList").textContent.trim().length > 0`);
    routes.push({ board, length: await evaluate('document.querySelector("#countryList").textContent.length') });
  }
  async function route(hash, ready) {
    await evaluate(`(async () => { replaceHash(${JSON.stringify(hash)}); await applyHash(); render(); return true; })()`);
    await wait(ready);
    await delay(200);
    const broken = await evaluate('Array.from(document.images).filter(img => img.getBoundingClientRect().width > 0 && img.complete && !img.naturalWidth).map(img => img.src)');
    assert.deepEqual(broken, [], `broken images on ${hash}`);
    routes.push({ route: hash });
  }
  await route("/building/building_cossack_host", 'document.querySelector(".economy-detail") && productionMethods.length > 400');
  await route("/building/building_copper_mine", 'document.querySelector(".economy-detail") && state.selectedBuilding === "building_copper_mine"');
  await route("/journal/je_abolish_monarchy", 'document.querySelectorAll(".journal-outcomes > details").length === 2');
  assert(await evaluate('document.querySelector(".journal-outcomes").textContent.includes("1848.2")'));
  await route("/goods", 'goods.length === 54');
  await route("/goods/needs/wealth", 'document.querySelector(".needs-shell") && needsData.current');
  await route("/technology/tree/production", 'document.querySelector(".technology-graph-viewport")');
  await route("/company/solver", 'companySolverAvailable() && state.detailKind === "companySolver"');
  await evaluate('state.companySolver.selectedBuildings = new Set(["building_copper_mine"]); runCompanySolver();');
  await wait('state.companySolver.status === "complete"');
  assert(await evaluate('state.companySolver.total > 0'), "copper must have company coverage solutions");
  await route("/company/composer", 'companyComposerAvailable() && state.detailKind === "companyComposer"');
  await evaluate('state.companyComposer.selectedCompanyKeys = [companies[0].key]; render();');
  assert(await evaluate('companyComposerSummary().selectedCompanies.length === 1'));
  await route("/culture/incorporation", 'document.querySelector("#cultureIncorporationPanel").textContent.length > 0');
  await route("/region/statistics", 'document.querySelector("#stateStatisticsPanel").textContent.length > 0');
  await route("/country/RUS?tab=resources", 'document.querySelector("[data-country-detail-panel=resources]")');
  await wait('mapRuntime.ready');
  assert.equal(await evaluate('mapRuntime.stateKeysByIndex.length - 1'), 782);
  assert.equal(await evaluate('mapRuntime.imageUrl'), "versions/1.15.3/provinces.png");
  assert(await evaluate('["BKH", "MNL", "RSR", "SVN", "TKI"].every(tag => countryFlagData[tag]?.variants.length > 0)'), "new countries must have flags");
  const assertDetailFits = async (label) => assert(await evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2 && document.querySelector(".detail").getBoundingClientRect().right <= innerWidth'), label);
  await assertDetailFits("country resource detail overflow after tool navigation");
  await send("Page.navigate", { url: `${base}?lang=zh-Hans#/country/RUS?tab=resources` });
  await wait('document.querySelector("[data-country-detail-panel=resources]") && mapRuntime.ready');
  await delay(500);
  await assertDetailFits("country resource detail overflow after direct load");
  const shot = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(output, "country-resources.png"), Buffer.from(shot.data, "base64"));
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await route("/country", 'getComputedStyle(document.querySelector(".map-panel")).display !== "none" && mapRuntime.ready');
  await delay(500);
  assert(await evaluate('document.querySelector("#mapCanvas").getBoundingClientRect().width > 1000'), "desktop map must be visible");
  const mapShot = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(output, "country-map.png"), Buffer.from(mapShot.data, "base64"));
  await send("Page.navigate", { url: `${base}?lang=en#/building/building_cossack_host` });
  await wait('document.querySelector(".economy-detail") && document.documentElement.lang === "en"');
  assert(await evaluate('document.querySelector(".economy-detail").textContent.includes("Cossack")'));
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await route("/country/RUS?tab=resources", 'document.querySelector("[data-country-detail-panel=resources]")');
  await assertDetailFits("mobile country resource detail overflow");
  await route("/home", 'document.querySelectorAll("[data-home-tool]").length === 4');
  assert(await evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2'), "mobile homepage overflow");
  const mobileShot = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(output, "mobile-home.png"), Buffer.from(mobileShot.data, "base64"));
  await send("Page.navigate", { url: `${base}?version=1.15.0&lang=zh-Hans#/home` });
  await wait('typeof loadedDataVersion !== "undefined" && loadedDataVersion === "1.15.0" && document.querySelectorAll("[data-home-tool]").length === 4');
  assert.equal(await evaluate('mapRuntime.imageUrl'), "versions/1.15.0/provinces.png");
  await send("Page.navigate", { url: `${base}vc/?lang=zh-Hans` });
  await wait('typeof standaloneSiteConfig !== "undefined" && standaloneSiteConfig && document.querySelectorAll("[data-home-tool]").length === 4');
  const vcVersion = await evaluate('dataIndex.meta.victoria3_version');
  assert.equal(vcVersion, "1.15.3");
  assert.deepEqual(failures, [], "browser/network failures");
  fs.writeFileSync(path.join(output, "browser-check.json"), JSON.stringify({ ok: true, routes, failures }, null, 2));
  console.log(JSON.stringify({ version_upgrade_browser: "ok", routes: routes.length, languages: 2, widths: [1440, 390], historicalVersion: "1.15.0", vcVersion }));
} catch (error) {
  fs.writeFileSync(path.join(output, "browser-failure.json"), JSON.stringify({ message: error.message, routes, failures }, null, 2));
  throw error;
} finally { socket?.close(); chrome.kill(); }
