import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

class CdpClient {
  static connect(url) { return new Promise((resolve, reject) => { const socket = new WebSocket(url); const pending = new Map(); let id = 0; socket.addEventListener("error", (event) => reject(event.error || new Error("WebSocket failed")), { once: true }); socket.addEventListener("open", () => resolve({ send(method, params = {}) { const requestId = ++id; socket.send(JSON.stringify({ id: requestId, method, params })); return new Promise((done, fail) => pending.set(requestId, { done, fail })); }, async evaluate(expression) { const result = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "Runtime evaluation failed"); return result.result?.value; }, close() { socket.close(); } })); socket.addEventListener("message", (event) => { const message = JSON.parse(event.data); const request = pending.get(message.id); if (!request) return; pending.delete(message.id); if (message.error) request.fail(new Error(message.error.message)); else request.done(message.result); }); }); }
}

const root = process.cwd();
const siteRoot = path.join(root, "site");
const chromePath = process.env.VC_CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
assert.ok(fs.existsSync(chromePath), `Chrome was not found at ${chromePath}`);
const server = await startPreviewServer(siteRoot);
const port = await freePort();
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "vicdata-party-browser-"));
const chrome = spawn(chromePath, ["--headless=new", "--disable-gpu", "--disable-extensions", "--no-first-run", "--no-default-browser-check", "--remote-allow-origins=*", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore", windowsHide: true });

try {
  const version = await waitFor(() => requestJson(`http://127.0.0.1:${port}/json/version`), "Chrome debugging endpoint");
  const browser = await CdpClient.connect(version.webSocketDebuggerUrl);
  try {
    // 全新页面直接打开国家风味页：政党数据块要由国家视图自己加载，不能依赖先访问过政党页。
    const freshPage = await openPage(browser, { width: 1440, height: 1000 }, port);
    const freshCountryPartyFlavor = await checkFreshCountryPartyFlavor(freshPage, server.url);
    freshPage.close();
    const desktop = await openPage(browser, { width: 1440, height: 1000 }, port);
    const desktopBoard = await checkBoard(desktop, server.url, 4);
    const medium = await openPage(browser, { width: 1000, height: 900 }, port);
    const mediumBoard = await checkBoard(medium, server.url, 3);
    const liberal = await checkDetail(desktop, server.url, "liberal_party", "自由党");
    const liberalFlavor = await checkFlavorDetail(desktop, server.url, "liberal_party", "party_whigs", "辉格党");
    const countryPartyFlavor = await checkCountryPartyFlavor(desktop, server.url);
    const revolutionary = await checkDetail(desktop, server.url, "revolutionary_party", "革命联盟");
    const search = await checkSearch(desktop, server.url, "托利党");
    const mobile = await openPage(browser, { width: 390, height: 844 }, port);
    const mobileBoard = await checkBoard(mobile, server.url, 2);
    console.log(JSON.stringify({ party_board_browser: "ok", freshCountryPartyFlavor, desktop: desktopBoard, medium: mediumBoard, liberal, liberalFlavor, countryPartyFlavor, revolutionary, search, mobile: mobileBoard }, null, 2));
    desktop.close();
    medium.close();
    mobile.close();
  } finally {
    browser.close();
  }
} finally {
  chrome.kill();
  await server.close();
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch (error) {
    console.warn(`party browser profile cleanup skipped: ${error.code || error.message}`);
  }
}

async function checkBoard(page, baseUrl, expectedColumns) {
  await navigate(page, `${baseUrl}/index.html?lang=zh-Hans#/party`, () => document.body.dataset.view === "party" && document.querySelectorAll(".party-board-card").length === 12);
  const result = await page.evaluate(`(() => { const grid = document.querySelector('.party-board-grid'); return { view: document.body.dataset.view, cards: document.querySelectorAll('.party-board-card').length, grids: document.querySelectorAll('.party-board-grid').length, columns: getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length, scrollWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth, revolutionaryIndex: [...document.querySelectorAll('.party-board-card')].findIndex((node) => node.dataset.partyKey === 'revolutionary_party') }; })()`);
  assert.equal(result.cards, 12, "party board must show all twelve party cards");
  assert.equal(result.grids, 1, "all party cards must share one grid");
  assert.equal(result.revolutionaryIndex >= 0, true, "the revolutionary coalition must be in the shared grid");
  assert.equal(result.scrollWidth <= result.viewportWidth + 1, true, "party board must not overflow horizontally");
  assert.equal(result.columns, expectedColumns, "party board columns must match viewport");
  return result;
}

async function checkDetail(page, baseUrl, key, expectedName) {
  await navigate(page, `${baseUrl}/index.html?lang=zh-Hans#/party/${key}`, () => document.body.dataset.view === "party" && Boolean(document.querySelector('.party-board-detail')));
  const result = await page.evaluate(`(() => ({ text: document.querySelector('.party-board-detail')?.innerText || '', back: document.querySelector('.party-board-detail .detail-back-button')?.getAttribute('href') || '', icon: document.querySelector('.party-board-detail img.party-detail-icon')?.getAttribute('src') || '', sections: document.querySelectorAll('.party-detail-section').length, flavorLinks: document.querySelectorAll('.party-flavor-name-links a').length, sourceLabels: [...document.querySelectorAll('.party-board-detail *')].filter((node) => node.textContent?.includes('定义文件')).length, interpreterCards: document.querySelectorAll('.party-board-detail .pdx-card').length, weightCards: document.querySelectorAll('.party-board-detail .pdx-weight-card').length }))()`);
  assert.match(result.text, new RegExp(expectedName));
  assert.equal(result.back, "#/party", "party detail must link back to the party board");
  assert.ok(result.icon.includes("political-parties"), "party detail must show the party icon");
  assert.ok(result.sections >= 4, "party detail must show conditions, join weight, and flavor names");
  assert.ok(result.flavorLinks > 0, "party detail must show flavor names as header links");
  assert.equal(result.sourceLabels, 0, "party detail must not show source labels");
  assert.ok(result.interpreterCards > 0, "party detail must show interpreter condition cards");
  assert.ok(result.weightCards > 0, "party detail must show interpreter join-weight cards");
  return { key, ...result, textLength: result.text.length };
}

async function checkFlavorDetail(page, baseUrl, partyKey, flavorKey, expectedName) {
  await navigate(page, `${baseUrl}/index.html?lang=zh-Hans#/party/${partyKey}/flavor/${flavorKey}`, () => document.body.dataset.view === "party" && Boolean(document.querySelector('.party-flavor-detail')));
  const result = await page.evaluate(`(() => ({ text: document.querySelector('.party-flavor-detail')?.innerText || '', back: document.querySelector('.party-flavor-detail .detail-back-button')?.getAttribute('href') || '', partyHref: document.querySelector('.party-flavor-detail a.party-flavor-parent')?.getAttribute('href') || '', sections: document.querySelectorAll('.party-detail-section').length, sourceLabels: [...document.querySelectorAll('.party-flavor-detail *')].filter((node) => node.textContent?.includes('定义文件')).length }))()`);
  assert.match(result.text, new RegExp(expectedName));
  assert.equal(result.back, `#/party/${partyKey}`, "party flavor detail must link back to the parent party");
  assert.equal(result.partyHref, `#/party/${partyKey}`, "party flavor detail must link to the parent party");
  assert.ok(result.sections >= 1, "party flavor detail must show a condition section");
  assert.equal(result.sourceLabels, 0, "party flavor detail must not show source labels");
  return { partyKey, flavorKey, ...result, textLength: result.text.length };
}

async function checkCountryPartyFlavor(page, baseUrl) {
  await navigate(page, `${baseUrl}/index.html?lang=zh-Hans#/country/GBR?tab=flavor`, () => document.body.dataset.view === "country" && Boolean(document.querySelector('[data-country-detail-panel="flavor"]')));
  const result = await page.evaluate(`(() => ({ links: [...document.querySelectorAll('.country-party-flavor-link')].map((node) => ({ text: node.innerText.trim(), href: node.getAttribute('href') || '' })), text: document.querySelector('[data-country-detail-panel="flavor"]')?.innerText || '' }))()`);
  const whigs = result.links.find((item) => item.href === "#/party/liberal_party/flavor/party_whigs");
  assert.ok(whigs, "GBR country detail must link to the Whigs party flavor page");
  assert.match(result.text, /辉格党/);
  await page.evaluate(`document.querySelector('a[href="#/party/liberal_party/flavor/party_whigs"]')?.click()`);
  await waitFor(async () => page.evaluate(`location.hash === "#/party/liberal_party/flavor/party_whigs" && Boolean(document.querySelector('.party-flavor-detail'))`), "country party flavor child route");
  return { links: result.links.length, whigsHref: whigs.href };
}

async function checkFreshCountryPartyFlavor(page, baseUrl) {
  await navigate(page, `${baseUrl}/index.html?lang=zh-Hans#/country/GBR?tab=flavor`, () => document.body.dataset.view === "country" && Boolean(document.querySelector('[data-country-detail-panel="flavor"]')));
  await waitFor(async () => page.evaluate(`document.querySelectorAll('.country-party-flavor-link').length > 0`), "party flavor links on a freshly loaded country page");
  const hrefs = await page.evaluate(`[...document.querySelectorAll('.country-party-flavor-link')].map((node) => node.getAttribute('href'))`);
  assert.ok(hrefs.includes("#/party/liberal_party/flavor/party_whigs"), "a freshly loaded GBR flavor tab must link to the Whig party page");
  return { links: hrefs.length };
}

async function checkSearch(page, baseUrl, query) {
  await navigate(page, `${baseUrl}/index.html?lang=zh-Hans#/home`, () => document.body.dataset.view === "home");
  await page.evaluate(`(() => { document.querySelector('#globalSearchButton')?.click(); const input = document.querySelector('#globalSearchDialogInput'); input.value = ${JSON.stringify(query)}; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })); })()`);
  await waitFor(async () => page.evaluate(`Boolean([...document.querySelectorAll('[data-global-dialog-result]')].find((item) => item.dataset.resultKind === 'party'))`), "party search result");
  const result = await page.evaluate(`(() => { const item = [...document.querySelectorAll('[data-global-dialog-result]')].find((node) => node.dataset.resultKind === 'party'); return { kind: item?.dataset.resultKind || '', key: item?.dataset.resultKey || '', title: item?.innerText?.trim() || '' }; })()`);
  assert.equal(result.kind, "party");
  assert.equal(result.key, "conservative_party");
  return result;
}

async function navigate(page, url, condition) {
  await page.send("Page.navigate", { url });
  await waitFor(async () => (await page.evaluate(`(${condition.toString()})()`)) === true, url);
}

async function openPage(browser, viewport, debugPort) {
  const target = await browser.send("Target.createTarget", { url: "about:blank" });
  const item = await waitFor(async () => (await requestJson(`http://127.0.0.1:${debugPort}/json/list`)).find((entry) => entry.id === target.targetId), "page target");
  const page = await CdpClient.connect(item.webSocketDebuggerUrl);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Emulation.setDeviceMetricsOverride", { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false });
  return page;
}

function startPreviewServer(rootDir) {
  const mime = { ".css": "text/css", ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp" };
  const server = http.createServer((request, response) => {
    const requested = path.resolve(rootDir, decodeURIComponent(new URL(request.url || "/", "http://localhost").pathname).slice(1));
    if (requested !== rootDir && !requested.startsWith(`${rootDir}${path.sep}`)) { response.writeHead(403); response.end(); return; }
    const target = fs.statSync(requested, { throwIfNoEntry: false })?.isDirectory() ? path.join(requested, "index.html") : requested;
    fs.readFile(target, (error, body) => { response.writeHead(error ? 404 : 200, { "Cache-Control": "no-store", "Content-Type": mime[path.extname(target).toLowerCase()] || "application/octet-stream" }); response.end(error ? "Not found" : body); });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((done) => server.close(done)) })));
}

async function freePort() { const listener = http.createServer(); await new Promise((resolve) => listener.listen(0, "127.0.0.1", resolve)); const value = listener.address().port; await new Promise((resolve) => listener.close(resolve)); return value; }
async function requestJson(url) { return new Promise((resolve, reject) => http.get(url, (response) => { let body = ""; response.setEncoding("utf8"); response.on("data", (chunk) => { body += chunk; }); response.on("end", () => { try { resolve(JSON.parse(body)); } catch (error) { reject(error); } }); }).on("error", reject)); }
async function waitFor(check, label) { const deadline = Date.now() + 60000; let lastError = null; while (Date.now() < deadline) { try { const result = await check(); if (result) return result; } catch (error) { lastError = error; } await new Promise((resolve) => setTimeout(resolve, 100)); } throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ""}`); }
