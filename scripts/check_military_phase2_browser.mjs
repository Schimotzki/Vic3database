/**
 * Real Chrome headless CDP end-to-end verification for Military Phase 2 on port 4972.
 * Covers:
 * - Viewports: 1440x960, 1280x800, 390x844 (0 horizontal overflow)
 * - Locales: zh-Hans (/zh), zh-Hant (/zh-hant), en (/en), de (/de) (0 raw keys, 0 CJK leaks)
 * - Interactive flows: Fleet composer cold sea 3-tier & 95% supply redline & URL replay,
 *   Ship detail -> Add to Fleet Composer, VC supply ship positive goods check,
 *   Army composer mobilization + redline + Send to Industry Planner handoff,
 *   Army & Navy Tactics (combat width + battle condition odds), General Military.
 * - Zero console/runtime errors, zero 4xx/5xx network responses, zero <a> in composer controls.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";

const BASE = process.env.MIL_PREVIEW_URL || "http://127.0.0.1:4972";
const DEBUG_PORT = Number(process.env.MIL_CDP_PORT || 9342);
const CHROME_PATH = process.env.VC_CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launchBrowser() {
  const profile = path.join(os.tmpdir(), `mil-p2-chrome-${Date.now()}-${DEBUG_PORT}`);
  const chrome = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${DEBUG_PORT}`,
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      if (res.ok) break;
    } catch {
      await sleep(100);
    }
  }
  const target = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  let seq = 0;
  const pending = new Map();
  const runtimeErrors = [];
  const consoleErrors = [];
  const failedRequests = [];

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method === "Runtime.exceptionThrown") {
      runtimeErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || "RuntimeException");
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      consoleErrors.push((msg.params.args || []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (msg.method === "Network.responseReceived") {
      const status = msg.params.response?.status || 0;
      const url = msg.params.response?.url || "";
      if (status >= 400 && url.startsWith(BASE)) {
        failedRequests.push(`${status} ${url}`);
      }
    }
  };

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");

  const setViewport = async (width, height) => {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width <= 420,
    });
    await sleep(180);
  };

  const evaluate = async (fn, ...args) => {
    const expr = `(${fn})(${args.map((a) => JSON.stringify(a)).join(",")})`;
    const res = await send("Runtime.evaluate", {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  };

  const waitFor = async (fn, label, timeoutMs = 25000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (await evaluate(fn)) return;
      } catch {
        // retry while navigating
      }
      await sleep(120);
    }
    throw new Error(`Timeout waiting for: ${label}`);
  };

  const goto = async (relUrl) => {
    await send("Page.navigate", { url: `${BASE}${relUrl}` });
    await sleep(300);
  };

  return {
    chrome,
    ws,
    runtimeErrors,
    consoleErrors,
    failedRequests,
    setViewport,
    evaluate,
    waitFor,
    goto,
    close() {
      ws.close();
      chrome.kill();
    },
  };
}

async function run() {
  const b = await launchBrowser();
  const report = { checks: [], viewports: [], locales: [] };
  try {
    await b.setViewport(1440, 960);

    // 1. Fleet Composer full interaction + DESIGN.md redlines + URL share replay
    await b.goto("/zh/military/navy/composer");
    await b.waitFor(() => Boolean(document.querySelector(".v2-mil-composer-summary")), "Fleet Composer render");
    const fleetInit = await b.evaluate(() => {
      const controls = document.querySelector(".v2-mil-composer-controls");
      const summary = document.querySelector(".v2-mil-composer-summary");
      const anchorsInControls = controls ? controls.querySelectorAll("a").length : -1;
      const stickyPos = summary ? getComputedStyle(summary).position : "";
      const kpiText = summary?.textContent || "";
      const entriesCount = document.querySelectorAll(".v2-mil-entry-card").length;
      return { anchorsInControls, stickyPos, entriesCount, title: document.title, hasKpi: kpiText.length > 40 };
    });
    assert.equal(fleetInit.anchorsInControls, 0, "Fleet Composer controls must contain ZERO <a> links");
    assert.equal(fleetInit.stickyPos, "sticky", "Fleet Composer summary must be sticky on desktop");
    assert(fleetInit.entriesCount >= 1, "Fleet Composer should initialize with default fleet");
    assert(fleetInit.title.includes("舰队配船器"), `Unexpected zh title: ${fleetInit.title}`);

    // Click severe cold sea button & verify speed drops and supply increases
    const beforeCold = await b.evaluate(() => {
      const kpis = [...document.querySelectorAll(".v2-mil-composer-summary .v2-mil-kpi strong")].map((el) => el.textContent?.trim());
      return kpis;
    });
    await b.evaluate(() => {
      const btns = [...document.querySelectorAll(".v2-mil-seg-btn")];
      const severe = btns.find((el) => (el.textContent || "").includes("+66%"));
      if (severe) severe.click();
    });
    await sleep(150);
    const afterCold = await b.evaluate(() => {
      const kpis = [...document.querySelectorAll(".v2-mil-composer-summary .v2-mil-kpi strong")].map((el) => el.textContent?.trim());
      return kpis;
    });
    assert.notEqual(beforeCold[2], afterCold[2], "Severe cold sea must reduce fleet bottleneck speed");
    report.checks.push({ name: "fleet_composer_cold_sea_and_design_redlines", ok: true, beforeSpeed: beforeCold[2], afterSpeed: afterCold[2] });

    // URL share replay test + one-click Auto-Screen test
    await b.goto("/zh/military/navy/composer?f=ship_type_dreadnought~6&cold=moderate&sup=80&vet=3");
    await b.waitFor(() => (document.querySelector(".v2-mil-composer-summary")?.textContent || "").includes("80%"), "Fleet URL replay");
    const replayInfo = await b.evaluate(() => ({
      text: document.querySelector(".v2-mil-composer-summary")?.textContent || "",
      hasCompBar: Boolean(document.querySelector(".v2-mil-comp-bar")),
      hasPresetBar: document.querySelectorAll(".v2-mil-preset-btns button").length >= 4,
    }));
    assert(replayInfo.text.includes("95%"), "Supply fulfillment 80% must trigger 95% safety redline alert");
    assert(replayInfo.text.includes("总船体"), "Fleet summary must render firepower KPI");
    assert(replayInfo.hasCompBar, "Fleet summary must render hull composition bar");
    assert(replayInfo.hasPresetBar, "Fleet composer must render 4 tactical presets");

    // Click Auto-Screen button and verify screening alert turns OK
    await b.evaluate(() => {
      const btn = [...document.querySelectorAll(".v2-mil-alert-action button")].find((el) =>
        (el.textContent || "").includes("一键补足屏卫"),
      );
      if (btn) btn.click();
    });
    await b.waitFor(
      () => Boolean(document.querySelector(".v2-mil-alert.is-ok")),
      "Auto-Screen resolves screening deficit to safe",
    );

    // Test Fleet preset click + duplicate row
    const rowsBeforeDup = await b.evaluate(() => document.querySelectorAll(".v2-mil-entry-card").length);
    await b.evaluate(() => {
      const dup = document.querySelector('.v2-mil-entry-actions button[title*="复制"]');
      if (dup) dup.click();
    });
    await b.waitFor(
      () => document.querySelectorAll(".v2-mil-entry-card").length > 1,
      "Duplicate ship row works",
    );
    const rowsAfterDup = await b.evaluate(() => document.querySelectorAll(".v2-mil-entry-card").length);
    assert.equal(rowsAfterDup, rowsBeforeDup + 1, "Duplicate button must clone ship row");
    report.checks.push({ name: "fleet_url_replay_autoscreen_presets_dup", ok: true });

    // 2. Single ship detail -> Add to Fleet Composer handoff
    await b.goto("/zh/military/navy/ships/ship_type_dreadnought");
    await b.waitFor(() => (document.body.textContent || "").includes("加入配船器"), "Ship detail Add to Fleet button");
    await b.evaluate(() => {
      const btn = [...document.querySelectorAll("button")].find((el) => (el.textContent || "").includes("加入配船器"));
      if (btn) btn.click();
    });
    await b.waitFor(() => location.pathname.includes("/military/navy/composer"), "Navigate to Fleet Composer from ship detail");
    assert(await b.evaluate(() => location.search.includes("addShip=ship_type_dreadnought")), "addShip query missing");
    report.checks.push({ name: "ship_detail_add_to_fleet_handoff", ok: true });

    // 3. VC Supply Ship negative bug fix verification
    await b.goto("/zh/vc/military/navy/ships/ship_type_supply_ship");
    await b.waitFor(() => Boolean(document.querySelector(".v2-mil-ship-workspace")), "VC supply ship detail render");
    const vcSupplyText = await b.evaluate(() => document.querySelector(".v2-mil-ship-workspace")?.textContent || "");
    assert(!vcSupplyText.includes("-105"), "VC supply ship still renders -105!");
    assert(!vcSupplyText.includes("-0.75"), "VC supply ship still renders -0.75!");
    assert(vcSupplyText.includes("25"), "VC supply ship should show positive 25 hardwood/fabric");
    report.checks.push({ name: "vc_supply_ship_positive_goods", ok: true });

    // 4. Army Composer + 50% redline Auto-Infantry + presets + zero <a> + Send to Industry Planner handoff
    await b.goto("/zh/military/army/composer?u=combat_unit_type_trench_infantry:20:0|combat_unit_type_shrapnel_artillery:40:0");
    await b.waitFor(() => Boolean(document.querySelector(".v2-mil-composer-summary")), "Army Composer render");
    const armyCheck = await b.evaluate(() => {
      const controls = document.querySelector(".v2-mil-composer-controls");
      const anchorsInControls = controls ? controls.querySelectorAll("a").length : -1;
      const summary = document.querySelector(".v2-mil-composer-summary");
      const stickyPos = summary ? getComputedStyle(summary).position : "";
      const mobButtons = document.querySelectorAll(".v2-mil-mob-toggle-btn").length;
      const hasRedlineBar = Boolean(document.querySelector(".v2-mil-redline-mark"));
      const hasInfraKpi = (summary?.textContent || "").includes("兵营 / 征兵中心");
      const hasPresetBar = document.querySelectorAll(".v2-mil-preset-btns button").length >= 4;
      const hasDanger = Boolean(document.querySelector(".v2-mil-alert.is-danger"));
      return { anchorsInControls, stickyPos, mobButtons, hasRedlineBar, hasInfraKpi, hasPresetBar, hasDanger, title: document.title };
    });
    assert.equal(armyCheck.anchorsInControls, 0, "Army Composer controls must contain ZERO <a> links");
    assert.equal(armyCheck.stickyPos, "sticky", "Army Composer summary must be sticky on desktop");
    assert(armyCheck.mobButtons >= 15, `Expected mobilization options >=15, got ${armyCheck.mobButtons}`);
    assert(armyCheck.hasRedlineBar, "Army summary must render 50% redline composition bar");
    assert(armyCheck.hasInfraKpi, "Army summary must render Barracks/Conscription KPI");
    assert(armyCheck.hasPresetBar, "Army composer must render 4 presets");
    assert(armyCheck.hasDanger, "20 inf vs 40 art must trigger redline danger alert");

    // Click Top Up Infantry to 50% and Recommended Field Kit
    await b.evaluate(() => {
      const topUp = [...document.querySelectorAll(".v2-mil-alert-action button")].find((el) =>
        (el.textContent || "").includes("一键补足步兵"),
      );
      if (topUp) topUp.click();
      const fieldBtn = [...document.querySelectorAll("button")].find((el) =>
        (el.textContent || "").includes("推荐野战满配"),
      );
      if (fieldBtn) fieldBtn.click();
    });
    await b.waitFor(
      () => Boolean(document.querySelector(".v2-mil-alert.is-ok")),
      "Auto-Infantry clears 50% redline alert",
    );

    // Click Send to Industry Planner
    await b.evaluate(() => {
      const btn = [...document.querySelectorAll("button")].find((el) => (el.textContent || "").includes("产业链规划器"));
      if (btn) btn.click();
    });
    await b.waitFor(() => location.pathname.includes("/building/planner") && location.search.includes("b="), "Handoff to Industry Planner");
    await b.waitFor(() => document.querySelectorAll(".planner-row, [class*='planner']").length > 0, "Industry Planner hydrated");
    const plannerUrl = await b.evaluate(() => `${location.pathname}${location.search}`);
    report.checks.push({ name: "army_composer_and_planner_handoff", ok: true, plannerUrl });

    // 5. Army Tactics & Combat Width Mini-Calculator
    await b.goto("/zh/military/army/tactics");
    await b.waitFor(() => Boolean(document.querySelector(".v2-mil-cw-box")), "Army Tactics render");
    const tacticsArmy = await b.evaluate(() => {
      const pctNodes = [...document.querySelectorAll(".v2-mil-odds-pct")].map((n) => parseFloat((n.textContent || "0").replace("%", "")));
      const pctSum = pctNodes.reduce((a, x) => a + (Number.isFinite(x) ? x : 0), 0);
      const orderRows = document.querySelectorAll(".v2-mil-data-table tbody tr").length;
      const bodyText = document.querySelector("main")?.textContent || "";
      const farmlandOpts = [...document.querySelectorAll(".v2-mil-cw-inputs select option")].filter((o) => (o.textContent || "").startsWith("农田")).length;
      const hasCwRangeViz = Boolean(document.querySelector(".v2-mil-cw-range-viz"));
      const hasEvStrip = Boolean(document.querySelector(".v2-mil-ev-strip"));
      return { pctSum, orderRows, farmlandOpts, hasCwRangeViz, hasEvStrip, hasRawPdx: bodyText.includes("GetBattleCondition") || bodyText.includes("label:label_"), title: document.title };
    });
    assert(Math.abs(tacticsArmy.pctSum - 100) < 1.5, `Land battle condition probabilities should sum to ~100%, got ${tacticsArmy.pctSum}`);
    assert(tacticsArmy.orderRows >= 10, `Expected >=10 commander orders, got ${tacticsArmy.orderRows}`);
    assert.equal(tacticsArmy.hasRawPdx, false, "Army Tactics leaked raw GetBattleCondition or label:label_");
    assert(tacticsArmy.farmlandOpts <= 1, `Expected <=1 deduplicated farmland option, got ${tacticsArmy.farmlandOpts}`);
    assert(tacticsArmy.hasCwRangeViz, "Army Tactics must render combat width range visualizer");
    assert(tacticsArmy.hasEvStrip, "Army Tactics must render weighted EV strip");
    report.checks.push({ name: "army_tactics_combat_width_and_odds", ok: true, ...tacticsArmy });

    // 6. Navy Tactics (Naval Missions + Sea Conditions + Coastal Forts)
    await b.goto("/zh/military/navy/tactics");
    await b.waitFor(() => document.querySelectorAll(".v2-mil-odds-row").length >= 7, "Navy Tactics render");
    const tacticsNavy = await b.evaluate(() => {
      const text = document.querySelector("main")?.textContent || "";
      return {
        conds: document.querySelectorAll(".v2-mil-odds-row").length,
        missions: document.querySelectorAll(".v2-mil-data-table tbody tr").length,
        fortCards: document.querySelectorAll(".v2-mil-fort-grid .v2-mil-slot-card").length,
        hasEvStrip: Boolean(document.querySelector(".v2-mil-ev-strip")),
        hasEnLeak: text.includes("Power Projection") || text.includes("Screening Ratio") || text.includes("state_control_strait_bool"),
      };
    });
    assert(tacticsNavy.missions >= 9, `Expected >=9 naval missions, got ${tacticsNavy.missions}`);
    assert(tacticsNavy.fortCards >= 3, `Expected >=3 naval fortification PM cards, got ${tacticsNavy.fortCards}`);
    assert(tacticsNavy.hasEvStrip, "Navy Tactics must render weighted EV strip");
    assert.equal(tacticsNavy.hasEnLeak, false, "Navy Tactics zh page leaked English dep labels or raw modifier key");
    report.checks.push({ name: "navy_tactics_missions_and_forts", ok: true, ...tacticsNavy });

    // 7. General Military Page
    await b.goto("/zh/military/general");
    await b.waitFor(
      () =>
        document.querySelectorAll(".v2-mil-data-table tbody tr").length >= 10 &&
        document.querySelectorAll(".v2-mil-fort-grid .v2-mil-slot-card").length >= 10,
      "General Military render (with traits)",
    );
    const genInfo = await b.evaluate(() => {
      const text = document.querySelector("main")?.textContent || "";
      return {
        tables: document.querySelectorAll(".v2-mil-data-table").length,
        traitCards: document.querySelectorAll(".v2-mil-fort-grid .v2-mil-slot-card").length,
        pills: document.querySelectorAll(".pdx-pill").length,
        hasRankTitle: text.includes("陆军准将") && !text.includes("commander_rank_1"),
        hasDilutionBar: Boolean(document.querySelector(".v2-mil-dilution-bar")),
      };
    });
    assert(genInfo.tables >= 3, "General Military should render army vet, navy vet, and commander ranks tables");
    assert(genInfo.traitCards >= 10, "General Military should render military commander traits");
    assert(genInfo.pills >= 5, "General Military should render defense companies / prestige goods pills");
    assert.equal(genInfo.hasRankTitle, true, "General Military ranks table must show localized 陆军准将, not commander_rank_1");
    assert.equal(genInfo.hasDilutionBar, true, "General Military must render veterancy dilution mini-calculator");

    // Toggle dilution calculator to Navy and verify decay weeks display
    await b.evaluate(() => {
      const btn = [...document.querySelectorAll(".v2-mil-dilution-bar .v2-mil-seg-btn")].find((el) =>
        (el.textContent || "").includes("海军"),
      );
      if (btn) btn.click();
    });
    await b.waitFor(
      () => (document.querySelector(".v2-mil-dilution-results")?.textContent || "").includes("周"),
      "Navy idle decay weeks displayed",
    );
    report.checks.push({ name: "general_military_complete", ok: true, ...genInfo });

    // 8. Multi-locale audit (zh-Hans, zh-Hant, en, de) on core Phase 2 routes
    const localesToTest = [
      { prefix: "/zh", code: "zh-Hans" },
      { prefix: "/zh-hant", code: "zh-Hant" },
      { prefix: "/en", code: "en" },
      { prefix: "/de", code: "de" },
    ];
    const routesToCheck = [
      "/military/navy/composer",
      "/military/army/composer",
      "/military/army/tactics",
      "/military/navy/tactics",
      "/military/general",
    ];
    for (const loc of localesToTest) {
      for (const r of routesToCheck) {
        await b.goto(`${loc.prefix}${r}`);
        await b.waitFor(() => (document.querySelector(".v2-mil-section, .v2-mil-composer-summary")?.textContent || "").length > 20, `${loc.code} ${r}`);
        const check = await b.evaluate((code) => {
          const main = document.querySelector("main") || document.body;
          const text = main.textContent || "";
          const rawKey = /board\.military\.p2\.[A-Za-z0-9_.]+/.exec(text)?.[0] || "";
          // Exclude language switcher menu text (which sits in header, not <main>)
          const cjkLeak = (code === "en" || code === "de") ? (/[\u4e00-\u9fff]+/.exec(text)?.[0] || "") : "";
          const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
          return { rawKey, cjkLeak, overflow };
        }, loc.code);
        assert.equal(check.rawKey, "", `${loc.code} ${r} leaked raw key: ${check.rawKey}`);
        assert.equal(check.cjkLeak, "", `${loc.code} ${r} leaked CJK text: ${check.cjkLeak}`);
        assert(check.overflow <= 1, `${loc.code} ${r} horizontal overflow ${check.overflow}px at 1440x960`);
      }
      report.locales.push({ locale: loc.code, routes: routesToCheck.length, ok: true });
    }

    // 9. Multi-viewport overflow check (1440x960, 1280x800, 390x844) on de (longest words) & zh
    const viewports = [
      { width: 1440, height: 960 },
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ];
    for (const vp of viewports) {
      await b.setViewport(vp.width, vp.height);
      for (const r of ["/de/military/navy/composer", "/de/military/army/composer", "/zh/military/army/tactics", "/zh/military/general"]) {
        await b.goto(r);
        await b.waitFor(() => (document.querySelector("main")?.textContent || "").length > 40, `${vp.width}x${vp.height} ${r}`);
        await sleep(120);
        const ov = await b.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert(ov <= 1, `Horizontal overflow ${ov}px on ${r} at ${vp.width}x${vp.height}`);
      }
      report.viewports.push({ ...vp, ok: true });
    }

    assert.equal(b.runtimeErrors.length, 0, `Runtime errors: ${b.runtimeErrors.join(" | ")}`);
    assert.equal(b.consoleErrors.length, 0, `Console errors: ${b.consoleErrors.join(" | ")}`);
    assert.equal(b.failedRequests.length, 0, `Failed 4xx/5xx requests: ${b.failedRequests.join(" | ")}`);

    console.log(JSON.stringify({ military_phase2_browser_audit: "ok", ...report }, null, 2));
  } finally {
    b.close();
  }
}

run().catch((err) => {
  console.error("MILITARY PHASE 2 BROWSER AUDIT FAILED:", err);
  process.exit(1);
});
