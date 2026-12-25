import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const baseUrl = process.argv[2] || process.env.BASE_URL || "http://127.0.0.1:4950/index.html";
const chromePath = process.env.VC_CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const debugPort = Number(process.env.DEBUG_PORT || 9276);
const chrome = spawn(chromePath, [`--remote-debugging-port=${debugPort}`, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "about:blank"], { stdio: "ignore", windowsHide: true });

try {
await waitForDebugger();
const page = await openPage({ width: 1440, height: 1000 });
try {
  await page.goto(`${baseUrl}?lang=zh-Hans#/country/GBR`);
  await page.waitFor(() => Boolean(document.querySelector("[data-country-detail-tab='regions']")), "country regions tab");
  await page.click("[data-country-detail-tab='regions']");
  await page.waitFor(() => Boolean(document.querySelector("[data-state-statistics-country='GBR']")), "country statistics entry");
  await page.click("[data-state-statistics-country='GBR']");
  await page.waitFor(() => location.hash.startsWith("#/region/statistics"), "country statistics route");
  await page.waitFor(() => state.stateStatisticsCalculatorSelected.size > 0, "country starting states preload");
  const countryPreload = await page.evaluate(() => ({
    selected: [...state.stateStatisticsCalculatorSelected],
    applied: [...state.stateStatisticsCalculatorApplied],
    dirty: state.stateStatisticsCalculatorDirty,
  }));
  assert.ok(countryPreload.selected.length > 0);
  assert.deepEqual(countryPreload.applied, []);
  assert.equal(countryPreload.dirty, true);
  await page.click("[data-state-statistics-start]");
  await page.waitFor(() => state.stateStatisticsCalculatorDirty === false, "country statistics submission");
  const countryResult = await page.evaluate(() => ({
    population: document.querySelector("[data-state-statistics-result]")?.textContent || "",
    note: document.querySelector(".state-statistics-split-note")?.textContent || "",
  }));
  assert.ok(countryResult.note, "country statistics should explain split-state resource exclusion");
  assert.match(countryResult.population, /分割地域/);

  await page.goto(`${baseUrl}?lang=zh-Hans#/region/statistics`);
  await page.waitFor(() => Boolean(document.querySelector("[data-state-statistics-calculator]")), "calculator page");
  assert.ok(await page.evaluate(() => document.title.includes("地域资源与人口统计")), "document.title should reflect tool name");
  assert.equal(await page.evaluate(() => state.stateStatisticsCalculatorCountryTag), "", "plain statistics route must clear country context");
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".filters .panel-head")).display), "none", "outer filter title should be hidden in calculator");
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".filter-view-toolbar")).display), "none", "region MAPI/terrain toolbar must stay hidden in calculator");
  assert.deepEqual(await page.evaluate(() => { const h3 = document.querySelector("[data-state-statistics-batch-section] summary h3"); const cs = h3 ? getComputedStyle(h3) : null; return { fontSize: cs?.fontSize, marginTop: cs?.marginTop }; }), { fontSize: "14.5px", marginTop: "0px" }, "mt-details h3 must keep 14.5px and zero top margin");
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.querySelector("[data-state-statistics-selection-section][open] > summary .mt-summary-chevron")).transform), "none", "open selection section chevron must rotate");
  assert.equal(await page.evaluate(() => Boolean(document.querySelector("[data-state-statistics-clear]")?.disabled)), true, "reset button must start disabled when 0 states are selected");
  assert.equal(await page.evaluate(() => { const r = document.querySelector("[data-state-statistics-result]"); return r?.classList.contains("is-empty") && ![...r.querySelectorAll(".empty")].some((el) => el.textContent.trim() === "无"); }), true, "empty result card must use is-empty state without bare 无");
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".state-statistics-calculator-title")).position), "static", "statistics title should scroll with content");
  assert.equal(await page.evaluate(() => document.body.dataset.stateStatistics), "true");
  assert.equal(await page.evaluate(() => document.querySelector("#mapFitWidthButton")?.hidden), false);
  assert.equal(await page.evaluate(() => document.querySelector("#leftPanelToggle")?.hidden), true);
  assert.equal(await page.evaluate(() => document.querySelector("#bottomPanelToggle")?.hidden), true);
  assert.equal(await page.evaluate(() => document.querySelector("#countryIncorporationMapButton")?.hidden), true);
  assert.equal(await page.evaluate(() => document.querySelector("[data-state-statistics-selection-section]")?.open), true);
  assert.match(await page.evaluate(() => document.querySelector("[data-state-statistics-guide]")?.textContent || ""), /右键移除/);
  assert.equal(await page.evaluate(() => document.querySelector("[data-state-statistics-search-section]")?.open), false);
  assert.match(await page.evaluate(() => document.querySelector("[data-state-statistics-selection-section] summary h3")?.textContent || ""), /已选地域/);
  assert.equal(await page.evaluate(() => document.querySelector("[data-state-statistics-selected-count]")?.textContent.trim()), "0");
  assert.equal(await page.evaluate(() => Boolean(document.querySelector("[data-state-statistics-clear] img[src*='refresh-ccw.svg']"))), true);
  assert.equal(await page.evaluate(() => Boolean(document.querySelector("[data-state-statistics-selection-section] .culture-incorporation-clear"))), false);
  assert.equal(await page.evaluate(() => Boolean(document.querySelector("[data-state-statistics-selection-section] summary"))), true);
  assert.equal(await page.evaluate(() => document.querySelectorAll("[data-state-statistics-region]").length > 0), true);
  const searchBeforeEnter = await page.evaluate(() => {
    const input = document.querySelector("[data-state-statistics-search]");
    input.value = "STATE_HOME_COUNTIES";
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    return { state: state.stateStatisticsCalculatorSearch, visible: document.querySelectorAll("[data-state-statistics-region]").length };
  });
  assert.equal(searchBeforeEnter.state, "");
  assert.ok(searchBeforeEnter.visible > 1);
  await page.evaluate(() => document.querySelector("[data-state-statistics-search]")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  await page.waitFor(() => state.stateStatisticsCalculatorSearch === "STATE_HOME_COUNTIES", "search submit by Enter");
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("[data-state-statistics-region]")].map((node) => node.dataset.stateStatisticsRegion)), ["STATE_HOME_COUNTIES"]);

  const initial = await page.evaluate(() => ({
    applied: [...state.stateStatisticsCalculatorApplied],
    selected: [...state.stateStatisticsCalculatorSelected],
    population: document.querySelector("[data-state-statistics-result]")?.textContent || "",
  }));
  assert.deepEqual(initial.applied, []);
  assert.deepEqual(initial.selected, []);

  await page.evaluate(() => {
    const input = document.querySelector("[data-state-statistics-search]");
    input.value = "STATE_HOME_COUNTIES";
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
  await page.waitFor(() => Boolean(document.querySelector("[data-state-statistics-region='STATE_HOME_COUNTIES']")), "population regression state");
  await page.click("[data-state-statistics-region='STATE_HOME_COUNTIES']");
  await page.click("[data-state-statistics-start]");
  await page.waitFor(() => document.querySelector("[data-state-statistics-result]")?.textContent.includes("2,805,996"), "non-zero population result");

  await page.goto(`${baseUrl}?lang=zh-Hans#/region/statistics`);
  await page.waitFor(() => Boolean(document.querySelector("[data-state-statistics-calculator]")), "calculator reset after population regression");
  await page.evaluate(() => { clearStateStatisticsCalculatorState(); renderStateStatisticsCalculator(); const input = document.querySelector("[data-state-statistics-search]"); input.value = ""; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });

  const firstRegionKey = await page.evaluate(() => document.querySelector("[data-state-statistics-region]")?.dataset.stateStatisticsRegion || "");
  assert.ok(firstRegionKey, "calculator should render a selectable state");
  await page.click(`[data-state-statistics-region='${firstRegionKey}']`);
  await page.waitFor((key) => state.stateStatisticsCalculatorSelected.has(key), "list selection", firstRegionKey);
  assert.equal(await page.evaluate(() => Boolean(document.querySelector("[data-state-statistics-clear]")?.disabled)), false, "reset button must enable once states are selected");
  assert.match(await page.evaluate(() => document.querySelector("[data-state-statistics-selection-section] summary h3")?.textContent || ""), /已选地域/);
  assert.equal(await page.evaluate(() => document.querySelector("[data-state-statistics-selected-count]")?.textContent.trim()), "1");
  await page.evaluate(() => document.querySelector("[data-state-statistics-selected]")?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
  await page.waitFor(() => state.stateStatisticsCalculatorSelected.size === 0, "context menu removes selected state");
  assert.match(await page.evaluate(() => document.querySelector("[data-state-statistics-selection-section] summary h3")?.textContent || ""), /已选地域/);
  assert.equal(await page.evaluate(() => document.querySelector("[data-state-statistics-selected-count]")?.textContent.trim()), "0");
  await page.click(`[data-state-statistics-region='${firstRegionKey}']`);
  await page.waitFor((key) => state.stateStatisticsCalculatorSelected.has(key), "list selection after context removal", firstRegionKey);
  const beforeStart = await page.evaluate(() => ({
    selected: [...state.stateStatisticsCalculatorSelected],
    applied: [...state.stateStatisticsCalculatorApplied],
    result: document.querySelector("[data-state-statistics-result]")?.textContent || "",
  }));
  assert.deepEqual(beforeStart.applied, []);
  assert.deepEqual(beforeStart.selected, [firstRegionKey]);
  assert.equal(beforeStart.result, initial.population);

  await page.click("[data-state-statistics-start]");
  await page.waitFor((key) => state.stateStatisticsCalculatorApplied.has(key), "statistics start", firstRegionKey);
  assert.notEqual(await page.evaluate((key) => buildStateStatisticsMapFeatures().get(key)?.color, firstRegionKey), "#e9edeb", "selected region should be colored after statistics start");
  await page.click("[data-state-statistics-clear]");
  await page.waitFor(() => state.stateStatisticsCalculatorSelected.size === 0 && state.stateStatisticsCalculatorApplied.size === 0, "clear statistics selections");
  assert.equal(await page.evaluate((key) => buildStateStatisticsMapFeatures().get(key)?.color, firstRegionKey), "#e9edeb", "clearing selections should clear map colors");
  await page.click(`[data-state-statistics-region='${firstRegionKey}']`);
  await page.waitFor((key) => state.stateStatisticsCalculatorSelected.has(key), "list selection after clear", firstRegionKey);
  await page.click("[data-state-statistics-start]");
  await page.waitFor((key) => state.stateStatisticsCalculatorApplied.has(key), "statistics restart after clear", firstRegionKey);
  const afterStart = await page.evaluate(() => ({
    applied: [...state.stateStatisticsCalculatorApplied],
    result: document.querySelector("[data-state-statistics-result]")?.textContent || "",
  }));
  assert.deepEqual(afterStart.applied, [firstRegionKey]);

  const secondRegionKey = await page.evaluate((first) => [...document.querySelectorAll("[data-state-statistics-region]")].map((node) => node.dataset.stateStatisticsRegion).find((key) => key !== first) || "", firstRegionKey);
  assert.ok(secondRegionKey, "calculator should render a second selectable state");
  await page.click(`[data-state-statistics-region='${secondRegionKey}']`);
  await page.waitFor((key) => state.stateStatisticsCalculatorSelected.has(key), "second selection", secondRegionKey);
  assert.equal(await page.evaluate(() => state.stateStatisticsCalculatorDirty), true);
  assert.deepEqual(await page.evaluate(() => [...state.stateStatisticsCalculatorApplied]), [firstRegionKey]);
  await page.click("[data-state-statistics-start]");
  await page.waitFor((key) => state.stateStatisticsCalculatorApplied.has(key), "second statistics start", secondRegionKey);
  assert.deepEqual(await page.evaluate(() => [...state.stateStatisticsCalculatorApplied].sort()), [firstRegionKey, secondRegionKey].sort());
  assert.ok(await page.evaluate(() => document.querySelectorAll("[data-state-statistics-result] .state-statistics-resource-icon").length > 0), "resource results should use building icons");
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("[data-state-statistics-result] .state-statistics-resource-icon")].some((node) => node.title && node.getAttribute("aria-label"))), true);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("[data-state-statistics-result] .state-statistics-overview")).gridTemplateColumns.split(" ").length), 1, "summary metrics should use one row per metric");
  assert.equal(await page.evaluate(() => Boolean(document.querySelector("[data-state-statistics-result] [data-state-statistics-split-population]"))), false, "empty split population should stay hidden");
  assert.equal(await page.evaluate(() => Boolean(document.querySelector("[data-state-statistics-result].state-statistics-result-emphasis"))), true, "statistics result should use the emphasized result frame");
  assert.equal(await page.evaluate(() => Boolean(document.querySelector("[data-state-statistics-result] .state-statistics-resource-list h4"))), false, "resource groups should not display group labels");
  assert.equal(await page.evaluate(() => Boolean(document.querySelector("[data-state-statistics-result] .state-statistics-discoverable-row"))), false, "discoverable resources should merge into resource groups");

  const search = await page.evaluate((query) => {
    const input = document.querySelector("[data-state-statistics-search]");
    input.value = query;
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    return [...document.querySelectorAll("[data-state-statistics-region]")].map((node) => node.dataset.stateStatisticsRegion);
  }, firstRegionKey);
  assert.ok(search.length > 1, "search draft should not filter before Enter");
  await page.evaluate(() => document.querySelector("[data-state-statistics-search]")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  await page.waitFor((key) => state.stateStatisticsCalculatorSearch === key, "final search submit", firstRegionKey);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("[data-state-statistics-region]")].map((node) => node.dataset.stateStatisticsRegion)), [firstRegionKey]);

  await page.goto(`${baseUrl}?lang=zh-Hans#/country/FRA`);
  await page.waitFor(() => Boolean(document.querySelector("[data-country-detail-tab='regions']")), "France regions tab");
  await page.click("[data-country-detail-tab='regions']");
  await page.waitFor(() => Boolean(document.querySelector("[data-state-statistics-country='FRA']")), "France statistics entry");
  await page.click("[data-state-statistics-country='FRA']");
  await page.waitFor(() => state.stateStatisticsCalculatorSelected.size > 0, "France starting states preload");
  assert.equal(await page.evaluate(() => [...state.stateStatisticsCalculatorSelected].some((key) => isSeaStateRegion(byStateRegion.get(key)))), false, "country preload must exclude sea regions");
  await page.click("[data-state-statistics-start]");
  await page.waitFor(() => Boolean(document.querySelector("[data-state-statistics-split-region]")), "France split region groups");
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("[data-state-statistics-split-region]")].some((node) => node.textContent.includes("board.stateStatistics.splitLabel"))), false);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("[data-state-statistics-split-region]")].some((node) => node.textContent.includes("分属地区"))), true);
  assert.equal(await page.evaluate(() => Boolean(document.querySelector("[data-state-statistics-owner-group]"))), false);
  assert.ok(await page.evaluate(() => [...document.querySelectorAll("[data-state-statistics-split-region]")].some((node) => node.textContent.includes("普罗旺斯") || node.textContent.includes("Provence"))));
  assert.equal(await page.evaluate(() => buildStateStatisticsMapFeatures().get("STATE_PROVENCE")?.color), "#2f5f74", "statistics map should use the unified applied color regardless of country");

  // Verify new features: resource breakdown, map resource highlight, region ranking sort, batch select, and URL states restore
  await page.click("[data-state-statistics-batch-section] summary");
  await page.waitFor(() => Boolean(document.querySelector(".mt-batch-tabs")), "batch tabs");
  const batchTabCheck = await page.evaluate(() => {
    const track = document.querySelector(".mt-batch-tabs");
    const tr = track?.getBoundingClientRect();
    const btns = [...(track?.querySelectorAll("button") || [])].map((b) => ({
      text: b.textContent,
      right: b.getBoundingClientRect().right,
      left: b.getBoundingClientRect().left,
      width: b.getBoundingClientRect().width,
    }));
    return { trackRight: tr?.right || 0, trackLeft: tr?.left || 0, btns };
  });
  assert.equal(batchTabCheck.btns.length, 3, "main site should show 3 batch tabs");
  assert.ok(batchTabCheck.btns.every((b) => b.width > 40 && b.left >= batchTabCheck.trackLeft - 1 && b.right <= batchTabCheck.trackRight + 1), `all 3 batch tabs must fit inside track: ${JSON.stringify(batchTabCheck)}`);

  const firstResBtn = await page.evaluate(() => document.querySelector("[data-state-statistics-toggle-resource]")?.dataset.stateStatisticsToggleResource || "");
  assert.ok(firstResBtn, "should have toggleable resource breakdown row");
  await page.click(`[data-state-statistics-toggle-resource='${firstResBtn}']`);
  await page.waitFor(() => Boolean(document.querySelector(".mt-resource-breakdown")), "resource breakdown expansion");
  await page.click(`[data-state-statistics-highlight-resource='${firstResBtn}']`);
  await page.waitFor((k) => state.stateStatisticsCalculatorHighlightResource === k && Boolean(document.querySelector("[data-state-statistics-highlight-banner]")), "resource map highlight", firstResBtn);
  await page.click("[data-state-statistics-regions-ranking] summary");
  await page.click("[data-state-statistics-region-sort='arable']");
  assert.equal(await page.evaluate(() => state.stateStatisticsCalculatorRegionSort), "arable");

  await page.goto(`${baseUrl}?lang=zh-Hans#/region/statistics?states=STATE_HOME_COUNTIES,STATE_LANCASHIRE`);
  await page.waitFor(() => state.stateStatisticsCalculatorApplied.has("STATE_HOME_COUNTIES") && state.stateStatisticsCalculatorApplied.has("STATE_LANCASHIRE"), "URL states restore and auto calculate");
  const startNames = await page.evaluate(() => ({ chi: countryStartName(byTag.get("CHI"), "CHI"), chiBase: entityText(byTag.get("CHI"), "name", "CHI"), gbr: countryStartName(byTag.get("GBR"), "GBR"), gbrBase: entityText(byTag.get("GBR"), "name", "GBR"), jap: countryStartName(byTag.get("JAP"), "JAP"), tur: countryStartName(byTag.get("TUR"), "TUR") }));
  assert.equal(startNames.chi, "大清", "CHI must use its starting dynamic name");
  assert.notEqual(startNames.chi, startNames.chiBase);
  assert.equal(startNames.gbr, startNames.gbrBase, "GBR has no valid dynamic variant at start");
  assert.equal(startNames.jap, "德川幕府");
  assert.equal(startNames.tur, "奥斯曼帝国");
  await page.goto(`${baseUrl}?lang=zh-Hans#/region/statistics?country=CHI`);
  await page.waitFor(() => Boolean(document.querySelector(".map-country-context-name")?.textContent.trim()), "map country context for CHI");
  assert.equal(await page.evaluate(() => document.querySelector(".map-country-context-name").textContent.trim()), "大清", "map country context should show the starting dynamic name");
  await page.goto(`${baseUrl}?lang=zh-Hans#/country/CHI`);
  await page.waitFor(() => Boolean(document.querySelector(".detail-title h2")?.textContent.trim()), "country detail title");
  assert.equal(await page.evaluate(() => document.querySelector(".detail-title h2").textContent.trim()), "大清", "country detail title should show the starting dynamic name");
} finally {
  page.close();
}

const mobile = await openPage({ width: 390, height: 844 });
try {
  await mobile.goto(`${baseUrl}?lang=en#/region/statistics?states=STATE_HOME_COUNTIES,STATE_LANCASHIRE`);
  await mobile.waitFor(() => Boolean(document.querySelector("[data-state-statistics-calculator]")), "mobile 390px calculator page");
  const overflow = await mobile.evaluate(() => ({
    doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    filters: (() => { const f = document.querySelector(".filters"); return f ? f.scrollWidth - f.clientWidth : 0; })(),
    rankingHiddenInConfig: getComputedStyle(document.querySelector("[data-state-statistics-regions-ranking]")).display === "none",
  }));
  assert.ok(overflow.doc <= 1 && overflow.filters <= 1, `mobile 390px calculator horizontal overflow: ${JSON.stringify(overflow)}`);
  assert.equal(overflow.rankingHiddenInConfig, true, "ranking card should stay hidden on Configure mobile tab");
  await mobile.click("[data-map-tool-view='result']");
  const rankingVisibleInResult = await mobile.evaluate(() => getComputedStyle(document.querySelector("[data-state-statistics-regions-ranking]")).display !== "none");
  assert.equal(rankingVisibleInResult, true, "ranking card should appear on Results mobile tab");
} finally {
  mobile.close();
}
console.log(JSON.stringify({ state_statistics_calculator_browser: "ok" }, null, 2));
} finally {
  chrome.kill();
}

async function openPage(viewport) {
  const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: "PUT" })).json();
  const session = await connect(target.webSocketDebuggerUrl);
  await session.send("Page.enable");
  await session.send("Runtime.enable");
  await session.send("Emulation.setDeviceMetricsOverride", { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.width < 600 });
  return {
    async goto(url) {
      const loaded = session.next("Page.loadEventFired");
      const hash = session.next("Page.navigatedWithinDocument");
      await session.send("Page.navigate", { url });
      await Promise.race([loaded, hash]);
      await new Promise((resolve) => setTimeout(resolve, 700));
    },
    async evaluate(callback, ...args) {
      const expression = `(${callback})(${args.map((value) => JSON.stringify(value)).join(",")})`;
      const result = await session.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "browser evaluation failed");
      return result.result.value;
    },
    async click(selector) { await this.evaluate((value) => document.querySelector(value)?.click(), selector); },
    async waitFor(predicate, description, ...args) {
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        if (await this.evaluate(predicate, ...args)) return;
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
      throw new Error(`${description} timed out`);
    },
    close() { session.close(); },
  };
}

async function waitForDebugger() {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`http://127.0.0.1:${debugPort}/json/version`)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Chrome debug endpoint ${debugPort} timed out`);
}

async function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  const events = new Map();
  let id = 0;
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      pending.get(message.id)?.(message);
      pending.delete(message.id);
    } else {
      (events.get(message.method) || []).forEach((resolve) => resolve(message));
      events.delete(message.method);
    }
  });
  return {
    send(method, params = {}) {
      const requestId = ++id;
      const promise = new Promise((resolve) => pending.set(requestId, resolve));
      socket.send(JSON.stringify({ id: requestId, method, params }));
      return promise.then((message) => {
        if (message.error) throw new Error(`${method}: ${message.error.message}`);
        return message.result || {};
      });
    },
    next(method) { return new Promise((resolve) => events.set(method, [...(events.get(method) || []), resolve])); },
    close() { socket.close(); },
  };
}
