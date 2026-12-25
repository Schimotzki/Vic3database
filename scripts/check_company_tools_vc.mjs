import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const siteRoot = path.join(root, "site");
const vcCandidates = [
  path.join(siteRoot, "vc"),
  path.resolve(root, "../../site/vc"),
];
const vcRoot = vcCandidates.find((candidate) => fs.existsSync(path.join(candidate, "data-companies.js")));
if (!vcRoot) {
  console.log("company_tools_vc: skipped (site/vc dataset not found)");
  process.exit(0);
}

const chromePath = process.env.VC_CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const debugPort = 9276;
const chromeProfile = fs.mkdtempSync(path.join(os.tmpdir(), "vicdata-company-vc-"));
const chrome = spawn(chromePath, [
  "--remote-debugging-port=" + debugPort,
  "--user-data-dir=" + chromeProfile,
  "--headless=new",
  "--disable-gpu",
  "--no-first-run",
  "--no-default-browser-check",
  "about:blank",
], { stdio: "ignore", windowsHide: true });

const worktreeOwnedPrefixes = [
  "app/boards.js",
  "app/company-composer-core.js",
  "app/company-composer.js",
  "app/company-solver-core.js",
  "app/company-solver-worker.js",
  "app/company-solver.js",
  "app/filters.js",
  "app/runtime.js",
  "app/ui.js",
  "locales/manifest.js",
  "locales/ui.zh-Hans.js",
  "locales/ui.en.js",
  "styles.css",
  "styles/company.css",
  "styles/company-responsive.css",
  "styles/filters.css",
  "styles/records.css",
  "styles/shell.css",
  "styles/theme-palette.css",
];

function patchVcHtmlForRevamp(html) {
  let out = html;
  if (!out.includes("companySolverFilterPanel")) {
    if (!out.includes("companyComposerCountrySection")) {
    out = out.replace(
      '<details class="filter-section region-only company-visible">',
      '<section id="companyComposerCountrySection" class="filter-section company-composer-only" hidden></section>\n\n        <details class="filter-section region-only company-visible">',
    );
  }
  out = out.replace(
      '<section id="stateStatisticsPanel" class="culture-incorporation-panel" hidden></section>',
      '<section id="stateStatisticsPanel" class="culture-incorporation-panel" hidden></section>\n        <section id="companySolverFilterPanel" class="company-solver-filter-panel" hidden></section>',
    );
  }
  if (!out.includes("companyComposerCountrySection")) {
    out = out.replace(
      '<details class="filter-section region-only company-visible">',
      '<section id="companyComposerCountrySection" class="filter-section company-composer-only" hidden></section>\n\n        <details class="filter-section region-only company-visible">',
    );
  }
  out = out.replace(
    /<script src="app\/company-solver-core-fallback\.js[^"]*"><\/script>\s*<script src="app\/company-solver-async-fallback\.js[^"]*"><\/script>/,
    '<script src="app/company-solver-core.js?v=site-1.14.010"></script>',
  );
  return out;
}

const server = await startVcPreviewServer(siteRoot, vcRoot);
try {
  const page = await openPage({ width: 1440, height: 900 });
  try {
    await page.goto(server.url + "/vc/index.html?lang=zh-Hans#/company/solver");
    await page.waitFor(
      () => document.body.dataset.companySolver === "true"
        && typeof companies !== "undefined"
        && companies.length >= 240
        && document.querySelectorAll(".cs-picker-card [data-company-solver-building]").length >= 48,
      "vc solver entry",
    );

    const vcMeta = await page.evaluate(() => ({
      companyCount: companies.length,
      buildingButtons: document.querySelectorAll(".cs-picker-card [data-company-solver-building]").length,
      hasCompanyTab: Boolean(document.querySelector('[data-nav-view="company"]')),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      unrestrictedCountBefore: solverCompaniesForRequest().length,
      kaipingInAll: companies.some((c) => c.key === "company_kaiping_mining"),
    }));
    assert.ok(vcMeta.companyCount >= 240, "VC should load >= 240 companies: " + JSON.stringify(vcMeta));
    assert.ok(vcMeta.buildingButtons >= 48, "VC solver should dynamically list buildings: " + JSON.stringify(vcMeta));
    assert.equal(vcMeta.overflow, false, "VC solver must not overflow horizontally");
    assert.equal(vcMeta.kaipingInAll, true, "VC dataset should include company_kaiping_mining");

    // 勾选煤矿、铁矿、炼钢厂并执行求解
    for (const key of ["building_coal_mine", "building_iron_mine", "building_steel_mill"]) {
      await page.click(`.cs-picker-card [data-company-solver-building='${key}']`);
    }
    await page.click("[data-company-solver-run]");
    await page.waitFor(
      () => state.companySolver.status === "complete" && document.querySelectorAll(".company-solver-card").length > 0,
      "vc solver solutions",
    );

    // 验证 VC新增 / VC调整 筛选器在 VC 求解器中生效
    const hasVcAddedBtn = await page.evaluate(() => Boolean(document.querySelector("[data-company-solver-vc-change='added']")));
    assert.equal(hasVcAddedBtn, true, "VC solver should expose VC added filter inside Type & DLC");
    await page.click("[data-company-solver-vc-change='added']");
    assert.equal(await page.evaluate(() => solverCompaniesForRequest().every((c) => c.vc_change_kind === "added") && solverCompaniesForRequest().length > 0), true, "VC added filter keeps only vc_change_kind === added");
    await page.click("[data-company-solver-vc-change='added']");

    // 验证不限制文化或国家开关在 VC 数据上确实剔除受限公司
    await page.click("[data-company-solver-unrestricted-only]");
    const unrestrictedCheck = await page.evaluate(() => {
      const list = solverCompaniesForRequest();
      return {
        filteredCount: list.length,
        hasKaiping: list.some((c) => c.key === "company_kaiping_mining"),
      };
    });
    assert.equal(unrestrictedCheck.hasKaiping, false, "VC unrestricted filter should exclude Kaiping Mining Administration");
    assert.ok(unrestrictedCheck.filteredCount < vcMeta.unrestrictedCountBefore, "VC unrestricted filter should reduce candidates");
    await page.click("[data-company-solver-unrestricted-only]");
    await page.click("[data-company-solver-run]");
    await page.waitFor(
      () => state.companySolver.status === "complete" && document.querySelectorAll(".company-solver-card").length > 0,
      "vc solver rerun solutions",
    );

    // 打开方案 1 详情并验证 Paradox Script Interpreter v3 渲染
    await page.click("[data-company-solver-open]");
    await page.waitFor(
      () => document.querySelectorAll(".company-solver-company-detail .pdx-card, .company-solver-company-detail .pdx-interpreter, .company-solver-company-detail .pdx-section").length > 0,
      "vc solver v3 detail",
    );
    assert.equal(
      await page.evaluate(() => document.querySelectorAll(".company-solver-company-detail details.raw-details").length),
      0,
      "VC solver detail should not fall back to raw script details",
    );

    if (process.env.VC_SCREENSHOT_PATH) {
      await page.screenshot(process.env.VC_SCREENSHOT_PATH);
    }

    // 切换到 VC 公司建筑组合器并验证渲染与汇总
    await page.click('#boardSubnav [data-company-subnav="composer"]');
    await page.waitFor(
      () => document.body.dataset.companyComposer === "true" && document.querySelectorAll(".company-composer-card").length >= 240,
      "vc composer entry",
    );
    const vcComposerPick = await page.evaluate(() => (
      Array.from(document.querySelectorAll("[data-company-composer-company]")).slice(0, 2).map((n) => n.dataset.companyComposerCompany)
    ));
    assert.equal(await page.evaluate(() => {
      const countrySec = document.getElementById("companyComposerCountrySection");
      const resSec = document.getElementById("resourceFilters")?.closest(".filter-section");
      return Boolean(countrySec && resSec && (countrySec.compareDocumentPosition(resSec) & Node.DOCUMENT_POSITION_FOLLOWING));
    }), true, "VC composer country perspective must appear above resource filters");
    assert.equal(vcComposerPick.length, 2, "VC composer should render company cards");
    for (const key of vcComposerPick) {
      await page.click(`[data-company-composer-company='${key}']`);
    }
    await page.waitFor(
      () => document.querySelectorAll(".company-composer-selected [data-company-composer-company]").length === 2
        && Boolean(document.querySelector(".cc-summary-sticky-head")),
      "vc composer summary",
    );
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth),
      false,
      "VC composer must not overflow horizontally",
    );

    assert.equal(page.runtimeErrors.length, 0, "VC runtime errors: " + JSON.stringify(page.runtimeErrors));
    console.log(JSON.stringify({
      company_tools_vc: "ok",
      companies: vcMeta.companyCount,
      buildings: vcMeta.buildingButtons,
      solutions: await page.evaluate(() => state.companySolver.total),
      composerSelected: vcComposerPick,
    }, null, 2));
  } finally {
    page.close();
  }
} finally {
  chrome.kill();
  try { fs.rmSync(chromeProfile, { recursive: true, force: true }); } catch {}
  await server.close();
}

async function startVcPreviewServer(mainSiteDir, vcDir) {
  const resolvedMain = path.resolve(mainSiteDir);
  const resolvedVc = path.resolve(vcDir);
  const server = http.createServer((request, response) => {
    const rawPath = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    let relative = rawPath.replace(/^\/+/, "");
    if (relative.startsWith("vc/")) relative = relative.slice(3);
    if (!relative) relative = "index.html";

    if (relative === "index.html") {
      const html = patchVcHtmlForRevamp(fs.readFileSync(path.join(resolvedVc, "index.html"), "utf8"));
      response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      response.end(html);
      return;
    }

    const useWorktree = worktreeOwnedPrefixes.includes(relative);
    const primaryRoot = useWorktree ? resolvedMain : resolvedVc;
    const secondaryRoot = useWorktree ? resolvedVc : resolvedMain;
    const candidateA = path.resolve(primaryRoot, relative);
    const candidateB = path.resolve(secondaryRoot, relative);

    const allowedA = candidateA.startsWith(primaryRoot + path.sep) && fs.existsSync(candidateA) && !fs.statSync(candidateA).isDirectory();
    const allowedB = candidateB.startsWith(secondaryRoot + path.sep) && fs.existsSync(candidateB) && !fs.statSync(candidateB).isDirectory();
    const file = allowedA ? candidateA : (allowedB ? candidateB : "");
    if (!file) return response.writeHead(404).end();
    response.writeHead(200, { "content-type": contentType(file), "cache-control": "no-store" });
    fs.createReadStream(file).pipe(response);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: "http://127.0.0.1:" + server.address().port, close: () => new Promise((resolve) => server.close(resolve)) };
}

async function openPage(viewport) {
  await waitForDebugEndpoint();
  const target = await (await fetch("http://127.0.0.1:" + debugPort + "/json/new?about:blank", { method: "PUT" })).json();
  const session = await connect(target.webSocketDebuggerUrl);
  const runtimeErrors = [];
  session.listen("Runtime.exceptionThrown", (message) => {
    const detail = message.params && message.params.exceptionDetails;
    runtimeErrors.push(detail?.exception?.description || detail?.text || "runtime exception");
  });
  await session.send("Page.enable");
  await session.send("Runtime.enable");
  await session.send("Emulation.setDeviceMetricsOverride", { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false });
  return {
    runtimeErrors,
    async goto(url) { const loaded = session.next("Page.loadEventFired"); await session.send("Page.navigate", { url }); await loaded; },
    async evaluate(expression, ...args) {
      const call = "(" + expression.toString() + ")(" + args.map((value) => JSON.stringify(value)).join(",") + ")";
      const result = await session.send("Runtime.evaluate", { expression: call, returnByValue: true, awaitPromise: true });
      if (result.result && result.result.exceptionDetails) throw new Error(result.result.exceptionDetails.text || "browser evaluation failed");
      return result.result && result.result.result ? result.result.result.value : undefined;
    },
    async click(selector) {
      assert.equal(await this.evaluate((value) => { const node = document.querySelector(value); if (!node) return false; node.click(); return true; }, selector), true, "missing " + selector);
    },
    async screenshot(outFile) {
      const res = await session.send("Page.captureScreenshot", { format: "png" });
      fs.mkdirSync(path.dirname(outFile), { recursive: true });
      fs.writeFileSync(outFile, Buffer.from(res.result.data, "base64"));
    },
    async waitFor(predicate, description) {
      const end = Date.now() + 60000;
      while (Date.now() < end) {
        if (await this.evaluate(predicate)) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const diagnostic = await this.evaluate(() => ({
        href: location.href,
        view: document.body?.dataset.view,
        solver: document.body?.dataset.companySolver,
        composer: document.body?.dataset.companyComposer,
        companiesCount: typeof companies !== "undefined" ? companies.length : -1,
        body: (document.body?.innerText || "").slice(0, 600),
      }));
      throw new Error(description + " timed out: " + JSON.stringify({ diagnostic, runtimeErrors }));
    },
    close() { session.close(); },
  };
}

async function waitForDebugEndpoint() {
  const end = Date.now() + 10000;
  while (Date.now() < end) {
    try { if ((await fetch("http://127.0.0.1:" + debugPort + "/json/version")).ok) return; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Chrome debug endpoint timed out");
}

async function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  const listeners = new Map();
  let id = 0;
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    const callback = pending.get(message.id);
    if (callback) { pending.delete(message.id); callback(message); }
    const queue = listeners.get(message.method);
    if (queue && queue.length) queue.shift()(message);
  });
  await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
  return {
    send(method, params = {}) { return new Promise((resolve) => { const requestId = ++id; pending.set(requestId, resolve); socket.send(JSON.stringify({ id: requestId, method, params })); }); },
    next(method) { return new Promise((resolve) => { if (!listeners.has(method)) listeners.set(method, []); listeners.get(method).push(resolve); }); },
    listen(method, callback) { if (!listeners.has(method)) listeners.set(method, []); listeners.get(method).push(callback); },
    close() { socket.close(); },
  };
}

function contentType(file) {
  return ({ ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".mjs": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" })[path.extname(file).toLowerCase()] || "application/octet-stream";
}
