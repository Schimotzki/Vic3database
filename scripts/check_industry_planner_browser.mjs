import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const chromePath = process.env.VC_CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const debugPort = 9284;
const chromeProfile = fs.mkdtempSync(path.join(os.tmpdir(), "vicdata-industry-planner-"));
const chrome = spawn(
  chromePath,
  [
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${chromeProfile}`,
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ],
  { stdio: "ignore", windowsHide: true },
);

const server = await startPreviewServer(path.join(root, "site"));

try {
  // 1. Desktop cold start directly on #/building/planner
  const page = await openPage({ width: 1440, height: 1000 });
  try {
    await page.goto(`${server.url}/index.html?lang=zh-Hans#/building/planner`);
    await page.waitFor(
      () => document.body.dataset.industryPlanner === "true" && document.querySelectorAll("[data-planner-entry-card]").length > 0,
      "cold start industry planner",
    );
    assert.equal(await page.evaluate(() => document.title), "产业链规划器 - Vic3database");
    assert.equal(
      await page.evaluate(() => document.querySelector('#boardSubnav [data-building-subnav="planner"]')?.getAttribute("aria-selected")
        || document.querySelector('#boardSubnav [data-building-subnav="planner"]')?.classList.contains("is-active")),
      "true",
    );

    // Capture clean default first-paint desktop screenshot (1440x1000, default 1:1 square icon grid) before stateful mutations
    if (process.env.PLANNER_SCREENSHOT_DIR) {
      await page.captureScreenshot(path.join(process.env.PLANNER_SCREENSHOT_DIR, "planner-v18-default-1440.png"));
    }

    // 1b. Verify default 1:1 square tile catalog with category dividers, full expansion, 1:1 columns, sticky scroll right col, readable fonts
    const catalogAudit = await page.evaluate(() => {
      const chips = [...document.querySelectorAll("[data-planner-add-building]")].map((n) => n.dataset.plannerAddBuilding);
      const tabKeys = [...document.querySelectorAll("[data-planner-building-group]")].map((n) => n.dataset.plannerBuildingGroup);
      const groupHeads = [...document.querySelectorAll("[data-planner-add-group-head]")].map((n) => n.dataset.plannerAddGroupHead);
      const addGrid = document.querySelector(".planner-add-grid");
      const firstSquareChip = document.querySelector(".planner-add-grid.is-square .planner-add-chip");
      const sqRect = firstSquareChip?.getBoundingClientRect();
      const sqName = firstSquareChip?.querySelector(".planner-add-chip-name");
      const sqCost = firstSquareChip?.querySelector(".planner-add-chip-cost");
      const sqImg = firstSquareChip?.querySelector("img");
      const leftBox = document.querySelector(".planner-left-col")?.getBoundingClientRect();
      const rightEl = document.querySelector(".planner-right-col");
      const rightBox = rightEl?.getBoundingClientRect();
      const leftPanelBox = document.querySelector(".planner-left-col .planner-panel")?.getBoundingClientRect();
      const rightPanelBox = document.querySelector(".planner-right-col .planner-panel")?.getBoundingClientRect();
      const ctrlSliderBox = document.querySelector(".planner-control-row .planner-slider-label")?.getBoundingClientRect();
      const ctrlEosBox = document.querySelector(".planner-control-row .planner-eos-group")?.getBoundingClientRect();
      const rightStyle = rightEl ? getComputedStyle(rightEl) : null;
      const smallestChipFont = Math.min(
        ...[...document.querySelectorAll(".planner-entry-pill, .planner-goods-table td")].map(
          (el) => parseFloat(getComputedStyle(el).fontSize || "0"),
        ),
      );
      return {
        chipCount: chips.length,
        hasSteel: chips.includes("building_steel_mill"),
        hasAuto: chips.includes("building_automotive_industry"),
        hasPower: chips.includes("building_power_plant"),
        hasExpandToggle: Boolean(document.querySelector("[data-planner-toggle-catalog-expand]")),
        isSquareDefault: Boolean(document.querySelector(".planner-add-grid.is-square")),
        sqAspectDiff: sqRect ? Math.abs(sqRect.width - sqRect.height) : 999,
        sqNameDisplay: sqName ? getComputedStyle(sqName).display : "",
        sqCostDisplay: sqCost ? getComputedStyle(sqCost).display : "",
        sqImgWidth: sqImg ? sqImg.getBoundingClientRect().width : 0,
        groupHeads,
        gridClipped: addGrid ? (addGrid.scrollHeight > addGrid.clientHeight + 2) : true,
        guideMountedOnInit: Boolean(document.querySelector("[data-planner-guide-panel]")),
        buffsOpenOnInit: Boolean(document.querySelector("[data-planner-buffs-panel]")?.open),
        hasExcluded: ["building_gold_field", "building_urban_center", "building_eiffel_tower", "building_financial_district", "building_conscription_center", "building_barrack", "building_naval_base"]
          .filter((k) => chips.includes(k)),
        tabKeys,
        colDiff: leftBox && rightBox ? Math.abs(leftBox.width - rightBox.width) : 999,
        innerPanelDiff: leftPanelBox && rightPanelBox ? Math.abs(leftPanelBox.width - rightPanelBox.width) : 999,
        ctrlRowDiff: ctrlSliderBox && ctrlEosBox ? Math.abs(ctrlSliderBox.width - ctrlEosBox.width) : 999,
        horizOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
        rightOverflowY: rightStyle?.overflowY || "",
        rightMaxHeight: rightStyle?.maxHeight || "",
        smallestChipFont,
      };
    });
    assert.ok(catalogAudit.chipCount > 45, `catalog must show all buildable buildings (>45), got ${catalogAudit.chipCount}`);
    assert.equal(catalogAudit.hasSteel, true);
    assert.equal(catalogAudit.hasAuto, true);
    assert.equal(catalogAudit.hasPower, true);
    assert.equal(catalogAudit.hasExpandToggle, false, "catalog expand/collapse button must be removed");
    assert.equal(catalogAudit.isSquareDefault, true, "planner catalog must default to 1:1 square icon grid");
    assert.ok(catalogAudit.sqAspectDiff <= 2, `1:1 square tile must have width === height, diff=${catalogAudit.sqAspectDiff}`);
    assert.equal(catalogAudit.sqNameDisplay, "none", "1:1 square tile must hide building name");
    assert.equal(catalogAudit.sqCostDisplay, "none", "1:1 square tile must hide construction cost");
    assert.ok(catalogAudit.sqImgWidth >= 28, `1:1 square tile icon must be visible, got ${catalogAudit.sqImgWidth}`);
    assert.deepEqual(catalogAudit.groupHeads, ["industry", "infrastructure", "resources", "agriculture"], "all-view must show grouped dividers with primary groups placed last");
    assert.equal(catalogAudit.gridClipped, false, "building add grid must render fully without clipping");
    assert.equal(catalogAudit.guideMountedOnInit, false, "guide must not occupy DOM when closed");
    assert.equal(catalogAudit.buffsOpenOnInit, false, "buffs panel must default to collapsed on initial view");
    assert.deepEqual(catalogAudit.hasExcluded, [], `excluded buildings must not appear: ${catalogAudit.hasExcluded}`);
    assert.deepEqual(
      catalogAudit.tabKeys,
      ["all", "industry", "infrastructure", "resources", "agriculture"],
      `primary production tabs must be placed after industry & infrastructure, got ${catalogAudit.tabKeys}`,
    );
    assert.equal(catalogAudit.tabKeys.includes("wonders"), false, "wonders tab must be hidden");
    assert.equal(catalogAudit.tabKeys.includes("ownership"), false, "ownership tab must be hidden");
    assert.equal(catalogAudit.tabKeys.includes("military"), false, "military tab must be removed");
    assert.ok(catalogAudit.colDiff < 2, `left/right columns must be 1:1, diff=${catalogAudit.colDiff}`);
    assert.ok(catalogAudit.innerPanelDiff < 2, `left/right inner panels must be 1:1, diff=${catalogAudit.innerPanelDiff}`);
    assert.ok(catalogAudit.ctrlRowDiff < 2, `top control row must be 1:1, diff=${catalogAudit.ctrlRowDiff}`);
    assert.equal(catalogAudit.horizOverflow, false, "desktop planner must have no horizontal overflow");
    assert.equal(catalogAudit.rightOverflowY, "auto", "desktop right column must scroll independently when tall");
    assert.notEqual(catalogAudit.rightMaxHeight, "none", "desktop right column must set max-height for sticky scroll");
    assert.ok(catalogAudit.smallestChipFont >= 12.5, `font size must be >= 12.5px, got ${catalogAudit.smallestChipFont}`);

    // Switch add grid to equal-width grid mode -> verify 3 equal-width chips & optional screenshot -> switch back to 1:1 square
    await page.click('[data-planner-add-grid-mode="grid"]');
    await page.waitFor(() => Boolean(document.querySelector(".planner-add-grid.is-grid")), "equal grid mode activates");
    const gridAudit = await page.evaluate(() => {
      const firstGridChips = [...document.querySelectorAll(".planner-add-grid.is-grid .planner-add-chip")].slice(0, 3).map((el) => el.getBoundingClientRect().width);
      return {
        gridChipDiff: firstGridChips.length === 3 ? (Math.max(...firstGridChips) - Math.min(...firstGridChips)) : 999,
        gridChipFont: parseFloat(getComputedStyle(document.querySelector(".planner-add-grid.is-grid .planner-add-chip")).fontSize || "0"),
      };
    });
    assert.ok(gridAudit.gridChipDiff < 2, `equal-width grid chips must match width, diff=${gridAudit.gridChipDiff}`);
    assert.ok(gridAudit.gridChipFont >= 12.5, `equal-width grid font must be >= 12.5px, got ${gridAudit.gridChipFont}`);
    if (process.env.PLANNER_SCREENSHOT_DIR) {
      await page.captureScreenshot(path.join(process.env.PLANNER_SCREENSHOT_DIR, "planner-v18-grid-1440.png"));
    }
    await page.click('[data-planner-add-grid-mode="square"]');
    await page.waitFor(() => Boolean(document.querySelector(".planner-add-grid.is-square")), "square grid mode restores");

    // Verify catalog hide/show toggle
    await page.click('[data-planner-toggle-add-catalog]');
    await page.waitFor(() => document.querySelector("[data-planner-building-candidates]")?.hidden === true, "catalog hides when collapsed");
    await page.click('[data-planner-toggle-add-catalog]');
    await page.waitFor(() => document.querySelector("[data-planner-building-candidates]")?.hidden === false, "catalog expands cleanly");

    await page.click("[data-planner-toggle-guide]");
    await page.waitFor(() => Boolean(document.querySelector("[data-planner-guide-panel]")), "guide renders when opened");
    await page.click("[data-planner-toggle-guide]");
    await page.waitFor(() => !document.querySelector("[data-planner-guide-panel]"), "guide unmounts when closed");

    // 1c. Test steelHeavy preset uses pm_steel on tooling workshop + port outputs services with derived tag
    await page.click('[data-planner-preset="steelHeavy"]');
    await page.waitFor(
      () => (window.__industryPlannerDebug()?.entries || []).some((e) => e.buildingKey === "building_tooling_workshop" && e.methodKeys.includes("pm_steel")),
      "steelHeavy preset activates pm_steel",
    );
    await page.click('[data-planner-add-building="building_port"]');
    await page.waitFor(() => Boolean(document.querySelector(".planner-derived-tag")), "services displays derived tag");
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-planner-topup-good="services"]'))), false, "services must never render topUp button");

    // 2. Switch EoS cap to 50% -> load iron construction preset -> Leontief solve -> apply rounded -> verify zero deficits -> undo -> re-apply
    await page.click('[data-planner-eos-cap="50"]');
    await page.click('[data-planner-preset="ironConstruction"]');
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-solve-leontief]')));
    await page.click('[data-planner-solve-leontief]');
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-apply-solve="rounded"]')), "leontief preview");
    await page.click('[data-planner-apply-solve="rounded"]');
    await page.waitFor(() => !document.querySelector('[data-planner-apply-solve]'), "apply rounded solution");
    const afterApply = await page.evaluate(() => window.__industryPlannerDebug());
    assert.ok(afterApply.totals.annualGdp > 0, "GDP must be positive after balancing upstream");
    assert.ok(afterApply.goodsBalance.every((g) => g.net >= -1e-4), "no goods deficit should remain after EoS=50% Leontief balance");

    // 2b. Verify Efficiency Ranking panel renders & sort switching works
    assert.ok(await page.evaluate(() => document.querySelectorAll(".planner-rank-row").length >= 4), "efficiency ranking rows must render");
    await page.click('[data-planner-rank-sort="gdpPer100Cp"]');
    await page.waitFor(() => document.querySelector('[data-planner-rank-sort="gdpPer100Cp"]')?.classList.contains("is-active"), "rank sort switch");

    await page.click('[data-planner-undo-solve]');
    await page.waitFor(() => (window.__industryPlannerDebug()?.entryCount || 0) === 1, "undo solve restores 1 entry");

    // Re-apply and test V1.6 infra top-up railway, entries sorting, lock/unlock all, Markdown summary, PM toggle, global throughput, and advanced price slider
    await page.click('[data-planner-solve-leontief]');
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-apply-solve="rounded"]')));
    await page.click('[data-planner-apply-solve="rounded"]');
    await page.waitFor(() => (window.__industryPlannerDebug()?.entryCount || 0) > 1);

    assert.ok((await page.evaluate(() => window.__industryPlannerDebug().infra?.net)) < 0, "balanced iron chain without railways must have infra deficit");
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-topup-infra]')), "infra fix button appears");
    await page.click('[data-planner-topup-infra]');
    await page.waitFor(() => (window.__industryPlannerDebug()?.infra?.net || -1) >= 0, "clicking railway infra top-up clears infra deficit");

    await page.click('[data-planner-entries-sort="gdp"]');
    await page.waitFor(() => window.__industryPlannerDebug()?.entriesSortBy === "gdp");
    const sortedCheck = await page.evaluate(() => {
      const nums = [...document.querySelectorAll('[data-planner-entry-card]')].map((c) => {
        const m = (c.querySelector('[data-planner-entry-metrics]')?.textContent || '').match(/GDP £([0-9.]+)([KM]?)/);
        if (!m) return 0;
        return Number(m[1]) * (m[2] === 'M' ? 1e6 : (m[2] === 'K' ? 1e3 : 1));
      });
      return nums.length >= 2 && nums[0] >= nums[nums.length - 1];
    });
    assert.equal(sortedCheck, true, "entries sorted by GDP must place higher GDP entries first");
    await page.click('[data-planner-entries-sort="order"]');

    await page.click('[data-planner-lock-all]');
    await page.waitFor(() => (window.__industryPlannerDebug()?.entries || []).every((e) => e.locked), "lock-all locks all rows");
    await page.click('[data-planner-unlock-all]');
    await page.waitFor(() => (window.__industryPlannerDebug()?.entries || []).every((e) => !e.locked), "unlock-all unlocks all rows");

    await page.click('[data-planner-copy-summary]');
    await page.waitFor(() => typeof window.__lastPlannerMarkdownSummary === "string" && window.__lastPlannerMarkdownSummary.includes("# 产业链规划器"), "Markdown summary generated");
    assert.match(await page.evaluate(() => window.__lastPlannerMarkdownSummary), /基础设施净余额/);

    // Undo the railway addition so downstream state checks remain crisp
    await page.click('.planner-entries-panel [data-planner-undo-solve]');
    await page.waitFor(() => !(window.__industryPlannerDebug()?.entries || []).some((e) => e.buildingKey === "building_railway"));

    const beforeTpGdp = await page.evaluate(() => window.__industryPlannerDebug().totals.annualGdp);
    await page.evaluate(() => {
      const num = document.querySelector('[data-planner-global-tp-num]');
      num.value = "20";
      num.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const afterTpGdp = await page.evaluate(() => window.__industryPlannerDebug().totals.annualGdp);
    assert.ok(afterTpGdp > beforeTpGdp, "increasing global throughput must increase annual GDP");

    // PM toggle on an entry
    const pmBtnSelector = await page.evaluate(() => {
      const btn = document.querySelector('[data-planner-pm-toggle]');
      return btn ? `[data-planner-entry-id="${btn.dataset.plannerEntryId}"][data-planner-pm-toggle="${btn.dataset.plannerPmToggle}"]` : "";
    });
    assert.ok(pmBtnSelector, "PM picker button must exist");
    await page.click(pmBtnSelector);
    await page.waitFor(() => Boolean(document.querySelector(".planner-pm-drawer")), "PM drawer opens");
    const altPmSelected = await page.evaluate(() => {
      const options = [...document.querySelectorAll(".planner-pm-option")];
      const alt = options.find((o) => !o.classList.contains("is-active"));
      if (!alt) return false;
      alt.click();
      return true;
    });
    if (altPmSelected) {
      await page.waitFor(() => true);
    }

    // Advanced simulation price slider & live display sync
    await page.evaluate(() => {
      const adv = document.querySelector("[data-planner-advanced-panel]");
      if (adv) adv.open = true;
    });
    const advLiveBefore = await page.evaluate(() => ({
      gdpText: document.querySelector("[data-planner-adv-gdp]")?.textContent || "",
      sliderGood: document.querySelector("[data-planner-price-offset]")?.dataset.plannerPriceOffset || "",
    }));
    const priceBeforeText = await page.evaluate(
      (gk) => document.querySelector(`[data-planner-price-val="${gk}"]`)?.textContent || "",
      advLiveBefore.sliderGood,
    );
    await page.evaluate(() => {
      const slider = document.querySelector("[data-planner-price-offset]");
      if (slider) {
        slider.value = "30";
        slider.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    const afterPriceGdp = await page.evaluate(() => window.__industryPlannerDebug().totals.annualGdp);
    assert.notEqual(afterPriceGdp, afterTpGdp, "adjusting price offset slider must update GDP");
    const priceAfterText = await page.evaluate(
      (gk) => document.querySelector(`[data-planner-price-val="${gk}"]`)?.textContent || "",
      advLiveBefore.sliderGood,
    );
    assert.notEqual(priceAfterText, priceBeforeText, "adjusting price offset slider must update displayed price value");

    // Weekly wage blank initial state & wide width -> input 0.1 -> clear restores Unset
    assert.ok(await page.evaluate(() => (document.querySelector("[data-planner-wage]")?.getBoundingClientRect()?.width || 0) >= 140), "weekly wage input width must be >= 140px so placeholder is not truncated");
    assert.equal(await page.evaluate(() => document.querySelector("[data-planner-wage]")?.value || ""), "", "weekly wage input should start blank instead of 0");
    await page.evaluate(() => {
      const w = document.querySelector("[data-planner-wage]");
      w.value = "0.1";
      w.dispatchEvent(new Event("input", { bubbles: true }));
    });
    assert.doesNotMatch(await page.evaluate(() => document.querySelector("[data-planner-adv-profit]")?.textContent || ""), /未设周薪/);
    await page.evaluate(() => {
      const w = document.querySelector("[data-planner-wage]");
      w.value = "";
      w.dispatchEvent(new Event("input", { bubbles: true }));
    });
    assert.match(await page.evaluate(() => document.querySelector("[data-planner-adv-profit]")?.textContent || ""), /未设周薪/);

    // 4. Bind STATE_SHANXI, test 0-territory TAG filtering (SHN), details open persistence, fillCap + over-limit warning
    await page.click('[data-planner-state-panel] > summary');
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-state-panel]')?.open), "state panel opens");
    await page.evaluate(() => {
      const input = document.querySelector("[data-planner-state-search]");
      input.value = "SHN";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-planner-bind-country-states="SHN"]'))), false, "zero-state TAG SHN must be filtered out");
    await page.evaluate(() => {
      const input = document.querySelector("[data-planner-state-search]");
      input.value = "山西";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-add-state="STATE_SHANXI"]')), "Shanxi candidate appears");
    await page.click('[data-planner-add-state="STATE_SHANXI"]');
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-remove-state="STATE_SHANXI"]')), "Shanxi bound");
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-planner-state-panel]')?.open)), true, "state panel must stay open");
    assert.ok(await page.evaluate(() => Boolean(document.querySelector('[data-planner-state-fill-res="building_coal_mine"]'))), "Shanxi coal fill button must appear");
    await page.click('[data-planner-state-fill-res="building_coal_mine"]');
    await page.waitFor(() => (window.__industryPlannerDebug()?.entries || []).some((e) => e.buildingKey === "building_coal_mine" && e.level >= 116), "fill coal mine to cap");
    await page.click('[data-planner-state-add-res="building_coal_mine"]');
    await page.waitFor(() => Boolean(document.querySelector(".planner-state-res-row.is-over")), "over-limit state warning");
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-planner-state-panel]')?.open)), true, "state panel remains open after +1 click");
    assert.ok(await page.evaluate(() => document.querySelectorAll(".planner-trait-pill").length > 0), "state traits must render");

    assert.ok(await page.evaluate(() => Boolean(document.querySelector('[data-planner-subsistence-box]'))), "subsistence box renders when Shanxi is bound");
    const subFreeBefore = await page.evaluate(() => window.__industryPlannerDebug()?.autoSubsistence?.arableFree ?? -1);
    assert.ok(await page.evaluate(() => Boolean(document.querySelector('[data-planner-state-add-arable="building_wheat_farm"]'))), "Shanxi buildable arable chip must appear");
    const preArableLevels = await page.evaluate(() => (window.__industryPlannerDebug()?.entries || []).filter((e) => e.buildingKey === "building_wheat_farm").reduce((s, e) => s + e.level, 0));
    await page.click('[data-planner-state-add-arable="building_wheat_farm"]');
    await page.waitFor(
      (prev) => (window.__industryPlannerDebug()?.entries || []).filter((e) => e.buildingKey === "building_wheat_farm").reduce((s, e) => s + e.level, 0) > prev,
      "state arable +1 click",
      preArableLevels,
    );
    const subFreeAfter = await page.evaluate(() => window.__industryPlannerDebug()?.autoSubsistence?.arableFree ?? -1);
    assert.equal(Math.round((subFreeBefore - subFreeAfter) * 100) / 100, 1, "adding 1 wheat farm level must reduce free arable subsistence level by 1");

    // Toggle auto subsistence inclusion -> increases total GDP & employment, persists sub=1 in URL, shows read-only auto subsistence card -> toggle back off
    const preSubGdp = await page.evaluate(() => window.__industryPlannerDebug().totals.annualGdp);
    const preSubEmp = await page.evaluate(() => window.__industryPlannerDebug().totals.totalEmployment);
    await page.click('[data-planner-toggle-auto-subsistence]');
    await page.waitFor(() => window.__industryPlannerDebug()?.includeAutoSubsistence === true && Boolean(document.querySelector('[data-planner-auto-sub-card]')), "auto subsistence included");
    assert.ok(await page.evaluate(() => location.hash.includes("sub=1")), "sub=1 must persist in route hash");
    assert.ok((await page.evaluate(() => window.__industryPlannerDebug().totals.annualGdp)) > preSubGdp, "including auto subsistence must increase GDP");
    assert.ok((await page.evaluate(() => window.__industryPlannerDebug().totals.totalEmployment)) > preSubEmp, "including auto subsistence must increase employment");
    await page.click('[data-planner-toggle-auto-subsistence]');
    await page.waitFor(() => window.__industryPlannerDebug()?.includeAutoSubsistence === false && !document.querySelector('[data-planner-auto-sub-card]'), "auto subsistence excluded");
    // Single state Shanxi auto-applies Loess Plateau (+15% bg_agriculture) to wheat farm
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-planner-toggle-state-traits]')?.checked)), true, "single state auto-enables state traits toggle");
    const wheatMetricsWithTrait = await page.evaluate(() => {
      const card = [...document.querySelectorAll("[data-planner-entry-card]")].find((n) => n.querySelector('a[href*="building_wheat_farm"]'));
      return card?.querySelector("[data-planner-entry-metrics]")?.textContent || "";
    });
    assert.match(wheatMetricsWithTrait, /州特质 \+15%/, "wheat farm must display +15% state trait bonus from Shanxi Loess Plateau");
    const gdpWithTrait = await page.evaluate(() => window.__industryPlannerDebug().totals.annualGdp);
    await page.click('[data-planner-toggle-state-traits]');
    await page.waitFor(() => window.__industryPlannerDebug()?.applyStateTraits === false, "state traits disabled");
    const gdpWithoutTrait = await page.evaluate(() => window.__industryPlannerDebug().totals.annualGdp);
    assert.ok(gdpWithoutTrait < gdpWithTrait, "turning off state traits must lower wheat farm GDP contribution");
    await page.click('[data-planner-toggle-state-traits]');
    await page.waitFor(() => window.__industryPlannerDebug()?.applyStateTraits === true, "state traits re-enabled");

    // Multi-state reset guard: adding a 2nd state resets explicit "on" back to "auto" (disabled for multi-state), removing 2nd restores auto-on
    await page.evaluate(() => {
      const input = document.querySelector("[data-planner-state-search]");
      input.value = "STATE_LOWER_SILESIA";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-add-state="STATE_LOWER_SILESIA"]')));
    await page.click('[data-planner-add-state="STATE_LOWER_SILESIA"]');
    await page.waitFor(() => (window.__industryPlannerDebug()?.stateCheck?.stateCount || 0) === 2, "2nd state bound");
    assert.equal(await page.evaluate(() => window.__industryPlannerDebug()?.applyStateTraitsMode), "auto", "adding 2nd state resets applyStateTraitsMode to auto");
    assert.equal(await page.evaluate(() => window.__industryPlannerDebug()?.applyStateTraits), false, "multi-state must default applyStateTraits to false");
    await page.click('[data-planner-remove-state="STATE_LOWER_SILESIA"]');
    await page.waitFor(() => (window.__industryPlannerDebug()?.stateCheck?.stateCount || 0) === 1 && window.__industryPlannerDebug()?.applyStateTraits === true, "removing 2nd state restores single-state auto traits");

    // 4a. Test chain scaling (x2 -> undo) and comparison snapshot (save -> mutate -> verify delta -> restore -> clear)
    const wheatLevelBeforeScale = await page.evaluate(() => window.__industryPlannerDebug().entries.find((e) => e.buildingKey === "building_wheat_farm")?.level || 0);
    await page.click('[data-planner-scale-all="2"]');
    await page.waitFor(
      (prev) => (window.__industryPlannerDebug()?.entries || []).find((e) => e.buildingKey === "building_wheat_farm")?.level === prev * 2,
      "chain x2 scaling doubles levels",
      wheatLevelBeforeScale,
    );
    await page.click('.planner-entries-panel [data-planner-undo-solve]');
    await page.waitFor(
      (prev) => (window.__industryPlannerDebug()?.entries || []).find((e) => e.buildingKey === "building_wheat_farm")?.level === prev,
      "undo restores levels after chain scaling",
      wheatLevelBeforeScale,
    );

    await page.click('[data-planner-save-snapshot]');
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-compare-bar]')), "compare snapshot bar appears");
    await page.evaluate(() => {
      const eraSel = document.querySelector('[data-planner-tech-era]');
      eraSel.value = "4";
      eraSel.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.click('[data-planner-scale-all="2"]');
    await page.waitFor(() => {
      const firstCell = document.querySelector(".planner-compare-cell strong")?.textContent || "";
      return firstCell.startsWith("+");
    }, "compare bar shows positive GDP delta after scaling x2");
    await page.click('[data-planner-restore-snapshot]');
    await page.waitFor(
      (prev) => (window.__industryPlannerDebug()?.entries || []).find((e) => e.buildingKey === "building_wheat_farm")?.level === prev,
      "restore snapshot restores previous chain",
      wheatLevelBeforeScale,
    );
    assert.equal(await page.evaluate(() => document.querySelector('[data-planner-tech-era]')?.value || ""), "", "restore snapshot syncs techEra dropdown UI");
    await page.click('[data-planner-clear-snapshot]');
    await page.waitFor(() => !document.querySelector('[data-planner-compare-bar]'), "compare snapshot bar closes");

    // 4b. Cossack host hidden by default and revealed by special/subsistence toggle
    assert.equal(
      await page.evaluate(() => {
        const inp = document.querySelector('[data-planner-building-search]');
        inp.value = "building_cossack_host";
        inp.dispatchEvent(new Event("input", { bubbles: true }));
        return Boolean(document.querySelector('[data-planner-add-building="building_cossack_host"]'));
      }),
      false,
      "cossack host must be hidden by default",
    );
    await page.click('[data-planner-show-special]');
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-add-building="building_cossack_host"]')), "cossack host visible when special/subsistence toggle checked");
    await page.click('[data-planner-show-special]');
    await page.evaluate(() => {
      const inp = document.querySelector('[data-planner-building-search]');
      inp.value = "";
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    });

    // 4c. Open buffs fold, test Power Bloc Principles + Rank/Prestige + Company auto/manual sync + Decree & Prosperity
    await page.click('[data-planner-buffs-panel] > summary');
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-buffs-panel]')?.open), "buffs panel opens");
    const buffsGridDiff = await page.evaluate(() => {
      const b0 = document.querySelectorAll(".planner-buff-box")[0]?.getBoundingClientRect();
      const b1 = document.querySelectorAll(".planner-buff-box")[1]?.getBoundingClientRect();
      return b0 && b1 ? Math.abs(b0.width - b1.width) : 999;
    });
    assert.ok(buffsGridDiff < 2, `company buffs grid must be 1:1, diff=${buffsGridDiff}`);

    await page.click('[data-planner-toggle-principle="companies"]');
    await page.click('[data-planner-toggle-principle="transport"]');
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-eff-eos-note]')), "effective EoS cap note appears for transport principle");
    assert.match(await page.evaluate(() => document.querySelector('[data-planner-rank-formula]')?.textContent || ""), /\+40%/, "companies principle + rank 1 must give +40% auto company throughput");

    // Typing prestige rank 50 unhighlights great_power pill; pick 2 more principles -> max 4 cap disables 5th & 6th buttons -> revert back to 2
    await page.evaluate(() => {
      const inp = document.querySelector('[data-planner-prestige-rank]');
      inp.value = "50";
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    });
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-planner-country-rank="great_power"]')?.classList.contains("is-active"))), false, "typing prestige rank 50 must unhighlight great_power preset");
    await page.evaluate(() => {
      const inp = document.querySelector('[data-planner-prestige-rank]');
      inp.value = "1";
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    });
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-planner-country-rank="great_power"]')?.classList.contains("is-active"))), true, "typing prestige rank 1 restores great_power active preset");

    await page.click('[data-planner-toggle-principle="construction"]');
    await page.click('[data-planner-toggle-principle="internal_trade"]');
    await page.waitFor(() => (window.__industryPlannerDebug()?.activePrinciples || []).length === 4, "4 principles selected");
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-planner-toggle-principle="military_industry"]')?.disabled)), true, "selecting 4 principles must disable remaining principle buttons");
    await page.click('[data-planner-toggle-principle="construction"]');
    await page.click('[data-planner-toggle-principle="internal_trade"]');

    // Search/click empty recommendation or add company_krupp manually to check Follow Country vs manual pct highlight sync
    await page.evaluate(() => {
      const inp = document.querySelector('[data-planner-company-own-search]');
      inp.value = "company_krupp";
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-add-company-own="company_krupp"]')));
    await page.click('[data-planner-add-company-own="company_krupp"]');
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-set-company-auto="company_krupp"]')?.classList.contains("is-active")), "new company defaults to Follow Country auto bonus");
    assert.match(await page.evaluate(() => document.querySelector('[data-planner-company-card="company_krupp"]')?.textContent || ""), /可选扩展：/);
    await page.evaluate(() => {
      const num = document.querySelector('[data-planner-company-own-pct="company_krupp"]');
      num.value = "30";
      num.dispatchEvent(new Event("input", { bubbles: true }));
    });
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-planner-set-company-auto="company_krupp"]')?.classList.contains("is-active"))), false, "typing manual pct cancels Follow Country active highlight");
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-planner-set-company-own-pct="30"][data-company-key="company_krupp"]')?.classList.contains("is-active"))), true, "typing 30 activates +30% shortcut pill");
    await page.click('[data-planner-set-company-auto="company_krupp"]');

    const gdpBeforeDecree = await page.evaluate(() => window.__industryPlannerDebug().totals.annualGdp);
    await page.click('[data-planner-toggle-decree="resources"]');
    await page.click('[data-planner-decree-tier="25"]');
    await page.waitFor(() => (window.__industryPlannerDebug()?.activeDecrees || []).includes("resources") && window.__industryPlannerDebug()?.decreeTier === 25, "decree enabled");
    const gdpAfterDecree = await page.evaluate(() => window.__industryPlannerDebug().totals.annualGdp);
    assert.ok(gdpAfterDecree > gdpBeforeDecree, "enabling resource decree must increase GDP");

    // Verify single-state mutual-exclusion hint when 2 encourage decrees are toggled on while STATE_SHANXI is bound
    await page.click('[data-planner-toggle-decree="manufacturing"]');
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-decree-conflict-note]')), "single-state decree conflict note appears");
    await page.click('[data-planner-toggle-decree="manufacturing"]');
    await page.waitFor(() => !document.querySelector('[data-planner-decree-conflict-note]'), "decree conflict note clears when down to 1 decree");

    // 5. Era + automation + decree + company prosperity URL state restore roundtrip
    // Test ASCII hyphen normalization when searching Anglo-Persian Oil Company
    await page.evaluate(() => {
      const inp = document.querySelector('[data-planner-company-prosperity-search]');
      inp.value = "盎格鲁-波斯";
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.waitFor(() => Boolean(document.querySelector('[data-planner-add-company-prosperity="company_anglo_persian_oil"]')), "ASCII hyphen matches Anglo-Persian Oil Company");
    await page.click('[data-planner-add-company-prosperity="company_anglo_persian_oil"]');
    await page.waitFor(() => (window.__industryPlannerDebug()?.companyProsperityKeys || []).includes("company_anglo_persian_oil"), "anglo-persian prosperity added");

    // Verify turning off transport principle at Era 5 falls back railway to Era 5 regular PM instead of pm_early_trains
    await page.click('[data-planner-add-building="building_railway"]');
    await page.evaluate(() => {
      const eraSel = document.querySelector('[data-planner-tech-era]');
      eraSel.value = "5";
      eraSel.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.waitFor(
      () => (window.__industryPlannerDebug()?.entries || []).some((e) => e.buildingKey === "building_railway" && e.methodKeys.some((m) => m.includes("principle_transport_3"))),
      "Era 5 railway activates transport principle PM",
    );
    await page.click('[data-planner-toggle-principle="transport"]');
    await page.waitFor(
      () => {
        const rail = (window.__industryPlannerDebug()?.entries || []).find((e) => e.buildingKey === "building_railway");
        return Boolean(rail && !rail.methodKeys.some((m) => m.includes("principle")) && !rail.methodKeys.includes("pm_early_trains"));
      },
      "disabling transport principle falls back railway to era-appropriate PM",
    );
    await page.click('[data-planner-toggle-principle="transport"]');

    await page.evaluate(() => {
      const eraSel = document.querySelector('[data-planner-tech-era]');
      eraSel.value = "3";
      eraSel.dispatchEvent(new Event("change", { bubbles: true }));
      const autoSel = document.querySelector('[data-planner-auto-preset]');
      autoSel.value = "era";
      autoSel.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.evaluate(() => {
      const routes = document.querySelector('[data-planner-routes-panel]');
      if (routes) routes.open = true;
    });
    const savedHash = await page.evaluate(() => location.hash);
    assert.ok(
      savedHash.includes("era=3") && savedHash.includes("auto=era") && savedHash.includes("dec=resources") && savedHash.includes("cp=company_anglo_persian_oil") && savedHash.includes("pb="),
      `hash must persist era/auto/dec/cp/pb: ${savedHash}`,
    );
    assert.ok(savedHash.startsWith("#/building/planner?"), "route hash must encode planner state");
    const restorePage = await openPage({ width: 1280, height: 900 });
    try {
      await restorePage.goto(`${server.url}/index.html?lang=zh-Hans${savedHash}`);
      await restorePage.waitFor(
        () => document.body.dataset.industryPlanner === "true" && Boolean(document.querySelector('[data-planner-remove-state="STATE_SHANXI"]')),
        "URL state restore",
      );
      const restored = await restorePage.evaluate(() => window.__industryPlannerDebug());
      assert.equal(restored.entryCount, await page.evaluate(() => window.__industryPlannerDebug().entryCount));
      assert.deepEqual(restored.activeDecrees, ["resources"]);
      assert.equal(restored.decreeTier, 25);
      assert.deepEqual(restored.activePrinciples, ["companies", "transport"]);
      assert.deepEqual(restored.companyProsperityKeys, ["company_anglo_persian_oil"]);
      assert.equal(await restorePage.evaluate(() => document.querySelector('[data-planner-tech-era]')?.value), "3");
      assert.equal(await restorePage.evaluate(() => document.querySelector('[data-planner-auto-preset]')?.value), "era");
      assert.equal(restorePage.runtimeErrors.length, 0, "restore page must have zero runtime errors");
    } finally {
      restorePage.close();
    }

    assert.deepEqual(page.runtimeErrors, [], `main planner page must have zero runtime errors: ${JSON.stringify(page.runtimeErrors)}`);
  } finally {
    page.close();
  }

  // 1d. 1160x900 dual-column responsive check + screenshot
  const midPage = await openPage({ width: 1160, height: 900 });
  try {
    await midPage.goto(`${server.url}/index.html?lang=zh-Hans#/building/planner`);
    await midPage.waitFor(
      () => document.body.dataset.industryPlanner === "true" && document.querySelectorAll("[data-planner-entry-card]").length > 0,
      "1160px dual-column planner",
    );
    const midAudit = await midPage.evaluate(() => {
      const l = document.querySelector(".planner-left-col")?.getBoundingClientRect();
      const r = document.querySelector(".planner-right-col")?.getBoundingClientRect();
      return {
        sideBySide: Boolean(l && r && r.left > l.left + 100 && Math.abs(l.width - r.width) < 2),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
      };
    });
    assert.equal(midAudit.sideBySide, true, "1160px width must keep 1:1 two-column layout instead of stacking");
    assert.equal(midAudit.overflow, false, "1160px width must not overflow horizontally");
    if (process.env.PLANNER_SCREENSHOT_DIR) {
      await midPage.captureScreenshot(path.join(process.env.PLANNER_SCREENSHOT_DIR, "planner-v15-1160.png"));
    }
    assert.equal(midPage.runtimeErrors.length, 0);
  } finally {
    midPage.close();
  }

  // 2. Homepage entry + building detail regression
  const homePage = await openPage({ width: 1440, height: 960 });
  try {
    await homePage.goto(`${server.url}/index.html?lang=zh-Hans#/home`);
    await homePage.waitFor(() => Boolean(document.querySelector('[data-home-tool="industryPlanner"]')), "homepage planner card");
    await homePage.click('[data-home-tool="industryPlanner"]');
    await homePage.waitFor(
      () => document.body.dataset.industryPlanner === "true" && document.querySelectorAll("[data-planner-entry-card]").length > 0,
      "open planner from homepage",
    );
    // Navigate back to building list & building detail
    await homePage.click('#boardSubnav [data-building-subnav="list"]');
    await homePage.waitFor(
      () => document.body.dataset.view === "building" && document.body.dataset.industryPlanner !== "true" && document.querySelectorAll("[data-building-key]").length > 0,
      "back to building board",
    );
    await homePage.click('[data-building-key="building_steel_mill"]');
    await homePage.waitFor(() => document.body.classList.contains("detail-page") && Boolean(document.querySelector("[data-production-summary]")), "building detail regression");
    assert.equal(homePage.runtimeErrors.length, 0, "homepage + building regression must have zero runtime errors");
  } finally {
    homePage.close();
  }

  // 3. Company composer (with country perspective PRU) -> open in industry planner
  const composerPage = await openPage({ width: 1280, height: 900 });
  try {
    await composerPage.goto(`${server.url}/index.html?lang=zh-Hans#/company/composer?c=company_krupp&ctry=PRU`);
    await composerPage.waitFor(
      () => document.body.dataset.companyComposer === "true" && Boolean(document.querySelector("[data-company-composer-to-planner]")),
      "company composer openInPlanner button",
    );
    await composerPage.click("[data-company-composer-to-planner]");
    await composerPage.waitFor(
      () => document.body.dataset.industryPlanner === "true" && Boolean(document.querySelector(".planner-import-banner")),
      "imported banner in planner",
    );
    const importedState = await composerPage.evaluate(() => window.__industryPlannerDebug());
    assert.ok(importedState.entries.some((e) => e.buildingKey === "building_steel_mill"), "Krupp steel mill must be imported");
    assert.ok(await composerPage.evaluate(() => Boolean(document.querySelector('[data-planner-toggle-imported-own]'))), "company own throughput button must appear");
    assert.ok(await composerPage.evaluate(() => Boolean(document.querySelector('[data-planner-bind-country-states="PRU"]'))), "PRU bind states button must appear");
    // Balance upstream first so iron_mine & coal_mine enter the plan, then verify imported Krupp +20% ONLY affects Krupp's fixed buildings (not unchecked iron_mine, not coal_mine)
    await composerPage.click('[data-planner-solve-leontief]');
    await composerPage.waitFor(() => Boolean(document.querySelector('[data-planner-apply-solve="rounded"]')), "krupp solve preview");
    await composerPage.click('[data-planner-apply-solve="rounded"]');
    await composerPage.waitFor(() => (window.__industryPlannerDebug()?.entries || []).some((e) => e.buildingKey === "building_coal_mine"), "coal mine added by solve");
    const preCompanySteelGdp = await composerPage.evaluate(() => window.__industryPlannerDebug().totals.annualGdp);
    await composerPage.click('[data-planner-toggle-imported-own]');
    await composerPage.waitFor(() => (window.__industryPlannerDebug()?.companyThroughputConfigs || []).length > 0, "krupp own throughput enabled");
    const afterCompanyMetrics = await composerPage.evaluate(() => {
      const textOf = (bk) => {
        const card = [...document.querySelectorAll("[data-planner-entry-card]")].find((n) => n.querySelector(`a[href*="${bk}"]`));
        return card ? card.querySelector("[data-planner-entry-metrics]")?.textContent || "" : "";
      };
      return {
        gdp: window.__industryPlannerDebug().totals.annualGdp,
        steel: textOf("building_steel_mill"),
        iron: textOf("building_iron_mine"),
        coal: textOf("building_coal_mine"),
      };
    });
    assert.ok(afterCompanyMetrics.gdp > preCompanySteelGdp, "enabling Krupp company throughput must raise GDP");
    assert.match(afterCompanyMetrics.steel, /公司 \+30%/, "Krupp steel mill must receive default auto great power +30% company own bonus");
    assert.doesNotMatch(afterCompanyMetrics.iron, /公司 \+/, "unchecked Krupp extension iron mine must NOT receive company bonus");
    assert.doesNotMatch(afterCompanyMetrics.coal, /公司 \+/, "non-company coal mine must NOT receive company bonus");
    assert.ok(await composerPage.evaluate(() => document.querySelector('[data-planner-toggle-imported-own]')?.classList.contains("is-active")), "company tp button must show revert state");
    await composerPage.click('[data-planner-toggle-imported-own]');
    await composerPage.waitFor(() => (window.__industryPlannerDebug()?.companyThroughputConfigs || []).length === 0, "reverting imported company tp");
    await composerPage.click('[data-planner-bind-country-states="PRU"]');
    await composerPage.waitFor(() => (window.__industryPlannerDebug()?.stateCheck?.stateCount || 0) > 1, "PRU states bound");
    assert.equal(await composerPage.evaluate(() => Boolean(document.querySelector('[data-planner-bind-country-states="PRU"]'))), false, "PRU bind button should switch to already-added disabled state");
    assert.ok(await composerPage.evaluate(() => Boolean(document.querySelector(".planner-multi-state-note"))), "multi-state note must display");
    assert.equal(composerPage.runtimeErrors.length, 0, "composer-to-planner flow must have zero runtime errors");
  } finally {
    composerPage.close();
  }

  // 4. English locale + narrow viewport (390x844) overflow check
  const enMobilePage = await openPage({ width: 390, height: 844 });
  try {
    await enMobilePage.goto(`${server.url}/index.html?lang=en#/building/planner`);
    await enMobilePage.waitFor(
      () => document.body.dataset.industryPlanner === "true" && document.querySelectorAll("[data-planner-entry-card]").length > 0,
      "english narrow viewport planner",
    );
    assert.equal(await enMobilePage.evaluate(() => document.title), "Industry Chain Planner - Vic3database");
    const textCheck = await enMobilePage.evaluate(() => {
      const hdr = document.querySelector(".planner-header")?.getBoundingClientRect();
      const act = document.querySelector(".planner-header-primary-actions")?.getBoundingClientRect();
      return {
        text: document.body.innerText,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        headerActionsClipped: Boolean(hdr && act && act.right > hdr.right + 1),
      };
    });
    assert.match(textCheck.text, /Industry Chain Planner/);
    assert.doesNotMatch(textCheck.text, /board\.economy\.planner\./, "no raw i18n keys should leak in English");
    assert.equal(textCheck.overflow, false, `narrow viewport must not overflow: ${JSON.stringify(textCheck)}`);
    assert.equal(textCheck.headerActionsClipped, false, "narrow viewport header action buttons must wrap inside .planner-header");

    // 4d. English i18n check: 1 row singular, Cancel button in solve preview, addGridModeAria, no Chinese leaks
    assert.match(textCheck.text, /Building Plan \(1 row\)/, "1-row plan must display singular '1 row'");
    const gridAria = await enMobilePage.evaluate(() => document.querySelector(".planner-grid-mode-switch")?.getAttribute("aria-label") || "");
    assert.equal(/[\u4e00-\u9fff]/.test(gridAria), false, `addGridModeAria must be translated in English, got: ${gridAria}`);
    await enMobilePage.click("[data-planner-solve-leontief]");
    await enMobilePage.waitFor(() => Boolean(document.querySelector("[data-planner-dismiss-preview]")), "EN solve preview opens");
    const dismissText = await enMobilePage.evaluate(() => {
      const btns = [...document.querySelectorAll(".planner-solve-actions [data-planner-dismiss-preview]")];
      return btns.map((b) => b.textContent.trim()).join("|");
    });
    assert.equal(dismissText, "Cancel", `EN solve preview dismiss button must be 'Cancel', got: ${dismissText}`);

    // 4e. Switching locale clears buildingSearch so catalog isn't stuck at 0 results
    await enMobilePage.evaluate(() => {
      const inp = document.querySelector("[data-planner-building-search]");
      if (inp) {
        inp.value = "纺织厂";
        inp.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await enMobilePage.evaluate(async () => { await switchLocale("zh-Hans"); });
    await enMobilePage.waitFor(() => document.documentElement.lang === "zh-Hans", "switch back to zh-Hans");
    assert.equal(await enMobilePage.evaluate(() => document.querySelector("[data-planner-building-search]")?.value || ""), "", "locale switch must clear planner buildingSearch");
    assert.ok(await enMobilePage.evaluate(() => document.querySelectorAll("[data-planner-add-building]").length > 45), "catalog must show all buildings after locale switch");

    // 4f. Level input updates catalog chip badge & clearing sets live level to 0, restoring 1 on blur
    await enMobilePage.evaluate(() => {
      const lvl = document.querySelector("[data-planner-entry-level]");
      if (lvl) {
        lvl.value = "7";
        lvl.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    const lvl7Badge = await enMobilePage.evaluate(() => {
      const card = document.querySelector("[data-planner-entry-card]");
      const bKey = (card?.querySelector("a[href]")?.getAttribute("href") || "").split("/").pop();
      return document.querySelector(`[data-planner-add-building="${bKey}"] .planner-chip-lvl`)?.textContent?.trim() || "";
    });
    assert.equal(lvl7Badge, "7", "typing level 7 must update catalog badge to 7");
    await enMobilePage.evaluate(() => {
      const lvl = document.querySelector("[data-planner-entry-level]");
      if (lvl) {
        lvl.value = "";
        lvl.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    assert.equal(await enMobilePage.evaluate(() => window.__industryPlannerDebug().entries[0].level), 0, "clearing level input must immediately compute level as 0");
    await enMobilePage.evaluate(() => {
      const lvl = document.querySelector("[data-planner-entry-level]");
      if (lvl) lvl.dispatchEvent(new Event("focusout", { bubbles: true }));
    });
    assert.equal(await enMobilePage.evaluate(() => window.__industryPlannerDebug().entries[0].level), 1, "blurring empty level input must normalize back to 1");

    // 4g. Cross-library URL preservation helper check (main -> VC keeps planner hash)
    const preservedVcUrl = await enMobilePage.evaluate(() => buildLibrarySwitchUrl("victorian-century", "zh-Hans", { routePath: industryPlannerRoutePath() }));
    assert.ok(preservedVcUrl.includes("vc/index.html") && preservedVcUrl.includes("#/building/planner?"), `library switch URL must preserve planner hash: ${preservedVcUrl}`);

    if (process.env.PLANNER_SCREENSHOT_DIR) {
      await enMobilePage.captureScreenshot(path.join(process.env.PLANNER_SCREENSHOT_DIR, "planner-v15-mobile.png"));
    }
    assert.equal(enMobilePage.runtimeErrors.length, 0, "english narrow page must have zero runtime errors");
  } finally {
    enMobilePage.close();
  }

  console.log(JSON.stringify({ industry_planner_browser: "ok" }, null, 2));
} finally {
  chrome.kill();
  await server.close();
}

async function openPage(viewport) {
  await waitForDebugEndpoint();
  const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: "PUT" })).json();
  const session = await connect(target.webSocketDebuggerUrl);
  const runtimeErrors = [];
  session.listen("Runtime.exceptionThrown", (message) => {
    const detail = message.params && message.params.exceptionDetails;
    runtimeErrors.push((detail && detail.exception && detail.exception.description) || (detail && detail.text) || "runtime exception");
  });
  session.listen("Runtime.consoleAPICalled", (message) => {
    if (message.params?.type === "error") {
      const msgText = (message.params.args || []).map((a) => a.value || a.description || "").join(" ");
      runtimeErrors.push(`console.error: ${msgText || "error"}`);
    }
  });
  await session.send("Page.enable");
  await session.send("Runtime.enable");
  await session.send("Emulation.setDeviceMetricsOverride", {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  return {
    runtimeErrors,
    async goto(url) {
      const loaded = session.next("Page.loadEventFired");
      await session.send("Page.navigate", { url });
      await loaded;
    },
    async evaluate(expression, ...args) {
      const call = `(${expression.toString()})(${args.map((v) => JSON.stringify(v)).join(",")})`;
      const result = await session.send("Runtime.evaluate", {
        expression: call,
        returnByValue: true,
        awaitPromise: true,
      });
      if (result.result && result.result.exceptionDetails) {
        throw new Error(result.result.exceptionDetails.text || "browser evaluation failed");
      }
      return result.result && result.result.result ? result.result.result.value : undefined;
    },
    async click(selector) {
      assert.equal(
        await this.evaluate((sel) => {
          const node = document.querySelector(sel);
          if (!node) return false;
          node.click();
          return true;
        }, selector),
        true,
        `missing ${selector}`,
      );
    },
    async waitFor(predicate, description = "condition", ...args) {
      const end = Date.now() + 60000;
      while (Date.now() < end) {
        if (await this.evaluate(predicate, ...args)) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const diagnostic = await this.evaluate(() => ({
        href: location.href,
        view: document.body.dataset.view,
        planner: document.body.dataset.industryPlanner,
        body: document.body.innerText.slice(0, 800),
      }));
      throw new Error(`${description} timed out: ${JSON.stringify({ diagnostic, runtimeErrors })}`);
    },
    async captureScreenshot(outPath) {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      const res = await session.send("Page.captureScreenshot", { format: "png" });
      if (res?.result?.data) {
        fs.writeFileSync(outPath, Buffer.from(res.result.data, "base64"));
      }
    },
    close() {
      session.close();
    },
  };
}

async function waitForDebugEndpoint() {
  const end = Date.now() + 10000;
  while (Date.now() < end) {
    try {
      if ((await fetch(`http://127.0.0.1:${debugPort}/json/version`)).ok) return;
    } catch {}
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
    if (callback) {
      pending.delete(message.id);
      callback(message);
    }
    const queue = listeners.get(message.method);
    if (queue && queue.length) queue.shift()(message);
  });
  await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
  return {
    send(method, params = {}) {
      return new Promise((resolve) => {
        const requestId = ++id;
        pending.set(requestId, resolve);
        socket.send(JSON.stringify({ id: requestId, method, params }));
      });
    },
    next(method) {
      return new Promise((resolve) => {
        if (!listeners.has(method)) listeners.set(method, []);
        listeners.get(method).push(resolve);
      });
    },
    listen(method, callback) {
      if (!listeners.has(method)) listeners.set(method, []);
      listeners.get(method).push(callback);
    },
    close() {
      socket.close();
    },
  };
}

async function startPreviewServer(siteRoot) {
  const resolvedRoot = path.resolve(siteRoot);
  const server = http.createServer((request, response) => {
    const requestPath = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    const relative = requestPath === "/" ? "index.html" : requestPath.replace(/^\/+/, "");
    const file = path.resolve(resolvedRoot, relative);
    if (!file.startsWith(resolvedRoot + path.sep) && file !== path.join(resolvedRoot, "index.html")) {
      return response.writeHead(403).end();
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      return response.writeHead(404).end();
    }
    response.writeHead(200, { "content-type": contentType(file), "cache-control": "no-store" });
    fs.createReadStream(file).pipe(response);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function contentType(file) {
  return ({
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".webp": "image/webp",
  })[path.extname(file).toLowerCase()] || "application/octet-stream";
}
