import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { sleep, startChrome } from "./lib/qa-cdp.mjs";

const root = process.cwd();
const port = await freePort();
const debugPort = await freePort();

const server = spawn(process.execPath, ["scripts/serve_site.mjs", path.join(root, "site"), String(port)], {
  stdio: "ignore",
  windowsHide: true,
});
const chrome = await startChrome(debugPort);

async function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on("error", reject);
  });
}

async function waitServer(url) {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* retry */ }
    await sleep(100);
  }
  throw new Error(`Server timeout: ${url}`);
}

async function checkVisibleImages(page, label) {
  await page.waitFor(() => (
    [...document.querySelectorAll("img")]
      .filter((img) => {
        if (img.hidden) return false;
        const rect = img.getBoundingClientRect();
        return rect.width > 0 || rect.height > 0;
      })
      .every((img) => img.complete)
  ), `${label}: images finish loading`, 5000);
  const broken = await page.evaluate(() => (
    [...document.querySelectorAll("img")]
      .filter((img) => {
        if (img.hidden) return false;
        const rect = img.getBoundingClientRect();
        return rect.width > 0 || rect.height > 0;
      })
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.getAttribute("src"))
  ));
  assert.deepEqual(broken, [], `${label}: broken images: ${broken.join(", ")}`);
}

async function checkNoRawKeys(page, label) {
  const raw = await page.evaluate(() => {
    const txt = document.body.innerText || "";
    const patterns = [/\bboard\.military\.[A-Za-z0-9_.]+/, /\bnav\.military[A-Za-z0-9_.]*/, /\bitem:0:[^\s]+/, /\bentity\.(?:combatUnit|mobilizationOption|shipType|shipModification)\b/];
    return patterns.map((p) => txt.match(p)?.[0]).filter(Boolean);
  });
  assert.deepEqual(raw, [], `${label}: raw localization keys detected: ${raw.join(", ")}`);
}

async function checkNoArmyGreenUi(page, label) {
  const styles = await page.evaluate(() => {
    const els = [
      document.querySelector(".results"),
      document.querySelector(".detail"),
      document.querySelector(".military-card"),
    ].filter(Boolean);
    return els.map((el) => {
      const cs = getComputedStyle(el);
      return `${cs.backgroundColor} | ${cs.backgroundImage}`;
    });
  });
  for (const s of styles) {
    assert.ok(!s.includes("154, 166, 90"), `${label}: unexpected army green tint in ${s}`);
    assert.ok(!s.includes("36, 40, 29"), `${label}: unexpected dark army green background in ${s}`);
    assert.ok(!s.includes("29, 33, 29"), `${label}: unexpected green-tinted card background in ${s}`);
  }
}

try {
  await waitServer(`http://127.0.0.1:${port}/index.html`);
  const page = await chrome.openPage({ width: 1440, height: 960 });

  // 1. 首页与顶栏入口
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/home`);
  await page.waitFor(() => Boolean(document.querySelector('[data-home-view="military"]')), "home military entry");
  const homeState = await page.evaluate(() => ({
    cardIcon: document.querySelector('[data-home-view="military"] img')?.getAttribute("src") || "",
    navRoutes: [...document.querySelectorAll('[data-nav-group="military"] [data-nav-route]')].map((el) => el.dataset.navRoute),
  }));
  assert.ok(homeState.cardIcon.includes("line_infantry.png"), "home military card should use line_infantry.png");
  assert.deepEqual(homeState.navRoutes, ["/military/army", "/military/navy", "/military/general"]);

  // 2. 陆军兵种大图照片墙：文化视觉切换、悬停科技标签、动员商品、无军绿 UI
  await page.evaluate(() => document.querySelector('[data-home-view="military"]').click());
  await page.waitFor(() => document.querySelectorAll(".military-unit-card").length === 19, "19 land unit cards");
  assert.equal(await page.evaluate(() => document.querySelectorAll(".military-group-filters").length), 0, "group filter strip should be removed");
  assert.equal(await page.evaluate(() => document.querySelectorAll("[data-military-culture]").length), 7, "7 cultural graphics switches");
  await checkNoArmyGreenUi(page, "zh-army-units-wall");

  const unitWallCheck = await page.evaluate(() => {
    const img = document.querySelector('[data-combat-unit-key="combat_unit_type_trench_infantry"] .military-card-visual img');
    const card = document.querySelector('[data-combat-unit-key="combat_unit_type_trench_infantry"]');
    const irregularCard = document.querySelector('[data-combat-unit-key="combat_unit_type_irregular_infantry"]');
    const techPill = card?.querySelector('.pill.tag-technology[data-concept-kind="technology"]');
    const activeTab = document.querySelector(".military-branch-tab.is-active");
    const topicTop = document.querySelector(".military-topic-bar")?.getBoundingClientRect().top ?? 0;
    const searchTop = document.querySelector(".military-inline-search")?.getBoundingClientRect().top ?? 0;
    return {
      imgHeight: img?.getBoundingClientRect().height || 0,
      imgBg: img ? getComputedStyle(img).backgroundColor : "",
      hasTechPill: Boolean(techPill && techPill.dataset.conceptCategory && techPill.dataset.conceptKey === "trench_works"),
      tinyTechIcons: document.querySelectorAll(".military-shell .technology-reference-icon").length,
      oldBlueTechCount: document.querySelectorAll(".military-card-tech").length,
      statIconCount: card?.querySelectorAll(".military-stat-icon").length || 0,
      goodsCount: card?.querySelectorAll(".military-card-goods .military-good-inline").length || 0,
      irregularNoUpkeep: irregularCard?.querySelector(".military-no-upkeep")?.innerText || "",
      tabBoxShadow: activeTab ? getComputedStyle(activeTab).boxShadow : "",
      searchInlineWithTopic: Math.abs(searchTop - topicTop) < 16,
    };
  });
  assert.ok(unitWallCheck.imgHeight >= 160, `land unit portrait wall height should be large (>=160px), got ${unitWallCheck.imgHeight}`);
  assert.equal(unitWallCheck.imgBg, "rgba(0, 0, 0, 0)", "unit portrait must have transparent background");
  assert.equal(unitWallCheck.hasTechPill, true, "unit card must render hoverable technology pill with tooltip metadata");
  assert.equal(unitWallCheck.tinyTechIcons, 0, "blurry micro technology icons must be removed");
  assert.equal(unitWallCheck.tabBoxShadow, "none", "active branch tab must not render double bottom box-shadow");
  assert.equal(unitWallCheck.searchInlineWithTopic, true, "inline search box should align with topic bar on same row");
  assert.equal(unitWallCheck.oldBlueTechCount, 0, "legacy plain blue tech label should be removed");
  assert.equal(unitWallCheck.statIconCount, 2, "unit card should show offense and defense icons");
  assert.equal(unitWallCheck.goodsCount, 2, "trench infantry card should show small_arms and ammunition upkeep icons");
  assert.equal(unitWallCheck.irregularNoUpkeep, "无动员消耗", `irregular infantry should show 无动员消耗, got ${unitWallCheck.irregularNoUpkeep}`);

  // 实测悬停科技标签可触发全站 #conceptTooltip 浮窗
  await page.evaluate(() => {
    const pill = document.querySelector('[data-combat-unit-key="combat_unit_type_trench_infantry"] .pill.tag-technology');
    pill.scrollIntoView({ block: "center" });
    const r = pill.getBoundingClientRect();
    pill.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, clientX: r.left + 8, clientY: r.top + 8 }));
  });
  await page.waitFor(() => {
    const tip = document.querySelector("#conceptTooltip");
    return Boolean(tip && !tip.hidden && (tip.innerText || "").includes("堑壕工事"));
  }, "hovering technology pill on unit card opens #conceptTooltip");

  const beforeSrc = await page.evaluate(() => document.querySelector('[data-combat-unit-key="combat_unit_type_line_infantry"] .military-card-visual img')?.getAttribute("src") || "");
  await page.evaluate(() => document.querySelector('[data-military-culture="east_asian"]').click());
  await page.waitFor(() => (document.querySelector('[data-combat-unit-key="combat_unit_type_line_infantry"] .military-card-visual img')?.getAttribute("src") || "").includes("east_asian"), "culture switch to east_asian");
  const afterSrc = await page.evaluate(() => document.querySelector('[data-combat-unit-key="combat_unit_type_line_infantry"] .military-card-visual img')?.getAttribute("src") || "");
  assert.notEqual(afterSrc, beforeSrc, "culture switch should change unit visual");
  await checkVisibleImages(page, "zh-army-units-east-asian");

  // 点击卡片内的科技标签跳转科技页面
  await page.evaluate(() => document.querySelector('[data-combat-unit-key="combat_unit_type_trench_infantry"] .pill.tag-technology').click());
  await page.waitFor(() => location.hash === "#/technology/trench_works", "click tech pill inside unit card navigates to technology");

  // 3. 陆军兵种详情页：3:7 分栏 + 紧凑多列属性网格 + 无升级序列
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/military/army/units/combat_unit_type_trench_infantry`);
  await page.waitFor(() => document.body.classList.contains("detail-page") && Boolean(document.querySelector(".military-detail")), "trench infantry detail");
  await checkNoArmyGreenUi(page, "zh-army-unit-detail");
  const unitDetailCheck = await page.evaluate(() => {
    const resultsWidth = document.querySelector(".results")?.getBoundingClientRect().width || 0;
    const detailWidth = document.querySelector(".detail")?.getBoundingClientRect().width || 0;
    const modRows = [...document.querySelectorAll(".military-detail .military-mod-row")];
    const maxRowWidth = modRows.reduce((m, el) => Math.max(m, el.getBoundingClientRect().width), 0);
    const headings = [...document.querySelectorAll(".military-detail h3")].map((h) => h.innerText.trim());
    const badgesText = document.querySelector(".military-detail-badges")?.innerText || "";
    const cultureSelect = document.querySelector("[data-military-culture-select]");
    const cultureSelectVisible = Boolean(cultureSelect && getComputedStyle(cultureSelect).display !== "none");
    return {
      text: document.querySelector(".military-detail")?.innerText || "",
      badgesText,
      hasInlineTech: Boolean(document.querySelector(".military-title-row .pill.tag-technology")),
      hasSeparateTechSection: headings.includes("解锁科技"),
      hasOverviewSection: headings.includes("基础参数"),
      compareRows: document.querySelectorAll(".military-compare-table tbody tr").length,
      hasCurrentCompareRow: Boolean(document.querySelector(".military-compare-table tbody tr.is-current")),
      cultureSelectVisible,
      hasGraphicsCollapse: Boolean(document.querySelector(".military-graphics-list")),
      goodsLinks: document.querySelectorAll(".military-detail a.military-good-inline").length,
      goodsCount: document.querySelectorAll(".military-detail .military-good-inline").length,
      resultsWidth,
      detailWidth,
      maxRowWidth,
      ratio: resultsWidth / window.innerWidth,
    };
  });
  assert.ok(unitDetailCheck.text.includes("堑壕步兵"), "unit detail should show Chinese name");
  assert.equal(unitDetailCheck.hasInlineTech, true, "unlock technology pill should sit beside unit title");
  assert.equal(unitDetailCheck.hasSeparateTechSection, false, "standalone unlock technology section should be removed");
  assert.equal(unitDetailCheck.hasOverviewSection, false, "redundant overview block should move into top badges");
  assert.ok(unitDetailCheck.badgesText.includes("最大人力") && unitDetailCheck.badgesText.includes("补给容量"), "top badges should show max manpower and supply capacity");
  assert.equal(unitDetailCheck.compareRows, 6, "trench infantry group comparison table should list all 6 infantry tiers");
  assert.equal(unitDetailCheck.hasCurrentCompareRow, true, "current unit row in comparison table should be highlighted");
  assert.equal(unitDetailCheck.cultureSelectVisible, true, "detail sidebar should show compact culture dropdown");
  assert.ok(!unitDetailCheck.text.includes("升级与同组序列"), "upgrade sequence section must be removed");
  assert.equal(unitDetailCheck.hasGraphicsCollapse, false, "graphics collapse list must be removed");
  assert.equal(unitDetailCheck.goodsLinks, 0, "consumption goods must not use links");
  assert.ok(unitDetailCheck.goodsCount >= 2, "consumption goods should render inline icons + numbers");
  assert.ok(unitDetailCheck.ratio >= 0.24 && unitDetailCheck.ratio <= 0.35, `detail layout should be ~3:7 split, got ratio=${unitDetailCheck.ratio}`);
  assert.ok(unitDetailCheck.maxRowWidth > 0 && unitDetailCheck.maxRowWidth < unitDetailCheck.detailWidth * 0.65, `mod rows should form compact grid (${unitDetailCheck.maxRowWidth} vs ${unitDetailCheck.detailWidth})`);

  // 在详情模式下拉框切换文化立绘并验证左右立绘同步更新
  await page.evaluate(() => {
    const sel = document.querySelector("[data-military-culture-select]");
    sel.value = "african";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitFor(() => (document.querySelector(".military-detail-thumb img")?.getAttribute("src") || "").includes("african"), "detail dropdown switches culture to african");
  await page.evaluate(() => {
    const sel = document.querySelector("[data-military-culture-select]");
    sel.value = "default";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitFor(() => (document.querySelector(".military-detail-thumb img")?.getAttribute("src") || "").includes("infantry_eu_trench"), "detail dropdown resets culture back to default");

  // 4. 陆军动员选项：宽屏每两类一行 + 动员卡片展示商品图标 + 详情模式折叠单列 + 初始可用不拉伸 + 惩罚展示
  await page.evaluate(() => document.querySelector('[data-military-route="/military/army/mobilization"]').click());
  await page.waitFor(() => document.querySelectorAll(".military-mob-card").length === 18, "18 mobilization cards");
  const mobTwoColCheck = await page.evaluate(() => {
    const groups = [...document.querySelectorAll(".military-groups.is-mob-two-col > .military-group-section")];
    const r0 = groups[0]?.getBoundingClientRect();
    const r1 = groups[1]?.getBoundingClientRect();
    const fieldHospGoods = document.querySelectorAll('[data-mobilization-key="mobilization_option_field_hospitals"] .military-card-goods .military-good-inline').length;
    const basicSuppliesText = document.querySelector('[data-mobilization-key="mobilization_option_basic_supplies"]')?.innerText || "";
    return {
      count: groups.length,
      sideBySide: Boolean(r0 && r1 && Math.abs(r0.top - r1.top) < 4 && r1.left > r0.right),
      fieldHospGoods,
      basicSuppliesText,
    };
  });
  assert.equal(mobTwoColCheck.count, 6, "mobilization should have 6 grouped sections");
  assert.equal(mobTwoColCheck.sideBySide, true, "mobilization groups should display 2 categories per row on wide screens");
  assert.equal(mobTwoColCheck.fieldHospGoods, 2, "mobilization card should display upkeep goods icons");
  assert.ok(mobTwoColCheck.basicSuppliesText.includes("基础军需消耗 +50%"), `basic supplies card should display 基础军需消耗 +50%, got: ${mobTwoColCheck.basicSuppliesText}`);
  assert.ok(!mobTwoColCheck.basicSuppliesText.includes("1 项商品消耗"), `basic supplies card should not repeat 1 项商品消耗, got: ${mobTwoColCheck.basicSuppliesText}`);

  await page.evaluate(() => document.querySelector('[data-mobilization-key="mobilization_option_basic_supplies"]').click());
  await page.waitFor(() => document.body.classList.contains("detail-page") && (document.querySelector(".military-detail")?.innerText || "").includes("mobilization_option_basic_supplies"), "basic supplies detail");
  const basicMobCheck = await page.evaluate(() => {
    const tag = document.querySelector(".military-title-row .military-base-tag");
    const headings = [...document.querySelectorAll(".military-detail h3")].map((h) => h.innerText.trim());
    const groups = [...document.querySelectorAll(".military-groups.is-mob-two-col > .military-group-section")];
    const r0 = groups[0]?.getBoundingClientRect();
    const r1 = groups[1]?.getBoundingClientRect();
    return {
      width: tag?.getBoundingClientRect().width || 0,
      hasSeparateTechSection: headings.includes("解锁科技"),
      detailListStacked: Boolean(r0 && r1 && r1.top > r0.top + 20),
    };
  });
  assert.ok(basicMobCheck.width > 0 && basicMobCheck.width < 200, `baseUnlock badge beside title must not stretch, got ${basicMobCheck.width}px`);
  assert.equal(basicMobCheck.hasSeparateTechSection, false, "mobilization detail should not have standalone unlock tech section");
  assert.equal(basicMobCheck.detailListStacked, true, "mobilization detail sidebar should collapse back to 1 column");

  const truckCardText = await page.evaluate(() => document.querySelector('[data-mobilization-key="mobilization_option_truck_transport"]')?.innerText || "");
  assert.ok(truckCardText.includes("组织度") && truckCardText.includes("-50%"), `truck card should show -50% organization penalty, got: ${truckCardText}`);
  await page.evaluate(() => document.querySelector('[data-mobilization-key="mobilization_option_field_hospitals"]').click());
  await page.waitFor(() => document.body.classList.contains("detail-page") && (document.querySelector(".military-detail")?.innerText || "").includes("mobilization_option_field_hospitals"), "field hospitals detail");
  const mobDetailCheck = await page.evaluate(() => ({
    detailText: document.querySelector(".military-detail")?.innerText || "",
    penaltyText: document.querySelector(".military-warning-section")?.innerText || "",
  }));
  assert.ok(!mobDetailCheck.detailText.includes("战时可否关闭"), "redundant canTurnOff badge must be removed");
  assert.ok(mobDetailCheck.penaltyText.includes("组织度") && mobDetailCheck.penaltyText.includes("-25%") && mobDetailCheck.penaltyText.includes("士气") && mobDetailCheck.penaltyText.includes("-50%"), `field hospitals should list organization -25% and morale -50%, got: ${mobDetailCheck.penaltyText}`);
  await checkVisibleImages(page, "zh-mobilization-detail");

  // 5. 海军舰型照片墙（放大剪影 + 科技悬停标签 + 默认中档数值）& 独立改装专题
  await page.evaluate(() => document.querySelector('[data-military-route="/military/navy/ships"]').click());
  await page.waitFor(() => document.querySelectorAll(".military-ship-card").length === 22, "22 ship cards");
  assert.equal(await page.evaluate(() => document.querySelectorAll(".military-utility-card").length), 0, "ships page should no longer embed utility modification wall");
  assert.equal(await page.evaluate(() => document.querySelectorAll('[data-military-route="/military/navy/modifications"]').length), 1, "navy should have dedicated modifications topic tab");

  await checkVisibleImages(page, "zh-navy-ships");
  const wallCheck = await page.evaluate(() => {
    const imgs = [...document.querySelectorAll(".military-ship-silhouette img")];
    const ratioOk = imgs.length === 22 && imgs.every((img) => {
      const rect = img.getBoundingClientRect();
      if (!rect.height || !img.naturalHeight) return false;
      const renderedRatio = rect.width / rect.height;
      const naturalRatio = img.naturalWidth / img.naturalHeight;
      return rect.height >= 60 && renderedRatio > 1.5 && Math.abs(renderedRatio - naturalRatio) < 0.05;
    });
    const dreadCard = document.querySelector('[data-ship-type-key="ship_type_dreadnought"]');
    return {
      ratioOk,
      statIcons: document.querySelectorAll(".military-ship-card .military-stat-icon").length,
      bg: getComputedStyle(document.querySelector(".military-ship-silhouette")).backgroundColor,
      dreadArmorText: dreadCard?.querySelector('.military-stat-pill[title="装甲"] b')?.innerText || "",
      dreadHasTechPill: Boolean(dreadCard?.querySelector('.pill.tag-technology[data-concept-kind="technology"]')),
      countNoteText: document.querySelector(".military-count-note")?.innerText || "",
    };
  });
  assert.equal(wallCheck.ratioOk, true, "ship wall silhouettes should be enlarged (>=60px) and keep wide ratio");
  assert.ok(wallCheck.statIcons >= 80, "ship wall cards should render native stat icons");
  assert.equal(wallCheck.bg, "rgba(0, 0, 0, 0)", "ship silhouette container must have transparent background");
  assert.equal(wallCheck.dreadHasTechPill, true, "ship wall card must include hoverable tech pill");
  assert.equal(wallCheck.dreadArmorText, "255", "dreadnought wall card should show medium-tier default armor (255 = 100 + 155)");
  assert.ok(wallCheck.countNoteText.includes("默认按中档改装计"), `ships page should display default medium note, got: ${wallCheck.countNoteText}`);

  // 6. 舰船改装独立专题 + 探照灯绿色验证 + 全图标左对齐 + 1920x1080 4列布局
  await page.evaluate(() => document.querySelector('[data-military-route="/military/navy/modifications"]').click());
  await page.waitFor(() => document.querySelectorAll(".military-utility-card").length === 11, "11 ship modifications on dedicated topic");
  await checkVisibleImages(page, "zh-navy-modifications");
  const modCheck1440 = await page.evaluate(() => {
    const card = document.querySelector('[data-utility-mod-key="utility_mod_searchlights"]');
    const row = [...(card?.querySelectorAll(".military-mod-row") || [])].find((r) => r.innerText.includes("精确性惩罚"));
    const val = row?.querySelector(".military-mod-val");
    const modRows = [...document.querySelectorAll(".military-utility-card .military-mod-row")];
    const missingIconRows = modRows.filter((r) => !r.querySelector(".military-stat-icon")).map((r) => r.innerText);
    return {
      searchlightGreen: Boolean(val && val.classList.contains("is-good") && val.innerText.includes("-50%")),
      modRowsCount: modRows.length,
      missingIconRows,
    };
  });
  assert.equal(modCheck1440.searchlightGreen, true, "searchlights battle condition accuracy penalty -50% must be green (.is-good)");
  assert.ok(modCheck1440.modRowsCount >= 18, "utility modification cards should render modifier rows");
  assert.deepEqual(modCheck1440.missingIconRows, [], `all utility mod rows must render stat icons: ${modCheck1440.missingIconRows.join(", ")}`);

  const modsPage1080 = await chrome.openPage({ width: 1920, height: 1080 });
  await modsPage1080.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/military/navy/modifications`);
  await modsPage1080.waitFor(() => document.querySelectorAll(".military-utility-card").length === 11, "11 mods at 1920x1080");
  const firstRowCols1920 = await modsPage1080.evaluate(() => {
    const cards = [...document.querySelectorAll(".military-utility-card")];
    const top0 = cards[0]?.getBoundingClientRect().top ?? 0;
    return cards.filter((c) => Math.abs(c.getBoundingClientRect().top - top0) < 4).length;
  });
  assert.equal(firstRowCols1920, 4, `utility mod grid at 1920x1080 should use 4 columns, got ${firstRowCols1920}`);
  await modsPage1080.close();

  // 7. 舰型详情：顶对齐双栏 + 舰船改装名称与科技同行 + 通用槽位白字 + 去效果黑框 + 条件宽标签不溢出
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/military/navy/ships/ship_type_frigate`);
  await page.waitFor(() => document.body.classList.contains("detail-page") && (document.querySelector(".military-detail")?.innerText || "").includes("ship_type_frigate"), "frigate detail");
  const frigateCheck = await page.evaluate(() => {
    const pdxCard = document.querySelector(".pdx-card");
    const pdxLabels = [...document.querySelectorAll(".pdx-row-label")];
    const noOverflow = pdxLabels.length > 0 && pdxLabels.every((el) => el.scrollWidth <= el.clientWidth + 1);
    return {
      tierTechCount: document.querySelectorAll(".military-slot-grid .military-mod-title-row .pill.tag-technology").length,
      oldTierTechCount: document.querySelectorAll(".military-tier-tech").length,
      hasWidePdxClass: Boolean(pdxCard && pdxCard.classList.contains("pdx-card-wide-label")),
      noOverflow,
    };
  });
  assert.ok(frigateCheck.tierTechCount >= 3, `frigate modification matrix should show unlock tech pills beside titles, got ${frigateCheck.tierTechCount}`);
  assert.equal(frigateCheck.oldTierTechCount, 0, "standalone .military-tier-tech row should be removed");
  assert.equal(frigateCheck.hasWidePdxClass, true, "condition interpreter card must use pdx-card-wide-label");
  assert.equal(frigateCheck.noOverflow, true, "condition interpreter .pdx-row-label must not overflow horizontally");

  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/military/navy/ships/ship_type_dreadnought`);
  await page.waitFor(() => document.body.classList.contains("detail-page") && (document.querySelector(".military-detail")?.innerText || "").includes("ship_type_dreadnought"), "dreadnought detail");
  const initialShipCheck = await page.evaluate(() => {
    const detailText = document.querySelector(".military-detail")?.innerText || "";
    const aside = document.querySelector(".military-ship-stats-aside");
    const mainCol = document.querySelector(".military-ship-main-col");
    const asideRect = aside?.getBoundingClientRect();
    const mainRect = mainCol?.getBoundingClientRect();
    const rows = [...(aside?.querySelectorAll(".military-mod-row") || [])];
    const armorRow = rows.find((r) => r.innerText.includes("装甲"));
    const kpiCards = [...(aside?.querySelectorAll(".military-kpi-card") || [])];
    const maxKpiWidth = kpiCards.reduce((m, el) => Math.max(m, el.getBoundingClientRect().width), 0);
    const kpiValFontPx = Number.parseFloat(getComputedStyle(aside?.querySelector(".military-kpi-card .military-mod-val")).fontSize || "0");
    const quotaEl = document.querySelector(".military-slot-quota");
    const utilRow = document.querySelector(".military-utility-toggle .military-mod-row");
    const utilRowCs = utilRow ? getComputedStyle(utilRow) : null;
    const slotGridTop = document.querySelector(".military-slot-grid")?.getBoundingClientRect().top ?? 0;
    const secondaryTop = document.querySelector(".military-secondary-panel")?.getBoundingClientRect().top ?? 0;
    const headings = [...document.querySelectorAll(".military-detail h3")].map((h) => h.innerText.trim());
    const resetBtn = document.querySelector("[data-ship-reset-mods]");
    const projectPowerImg = aside?.querySelector('img[src*="project_power.webp"]') || document.querySelector('.military-slot-grid img[src*="project_power.webp"]');
    return {
      detailText,
      headings,
      armorText: armorRow?.innerText || "",
      armorVal: armorRow?.querySelector(".military-mod-val")?.innerText || "",
      selectedMediums: document.querySelectorAll('[data-ship-mod$="_medium"].is-selected').length,
      utilityTechCount: document.querySelectorAll(".military-utility-toggle .military-mod-title-row .pill.tag-technology").length,
      maxKpiWidth,
      kpiValFontPx,
      quotaIsPrimaryWhite: Boolean(quotaEl && getComputedStyle(quotaEl).color === getComputedStyle(document.body).color),
      utilRowTransparent: Boolean(utilRowCs && utilRowCs.backgroundColor === "rgba(0, 0, 0, 0)" && utilRowCs.borderTopWidth === "0px"),
      asideToRight: Boolean(asideRect && mainRect && asideRect.left > mainRect.left + 300 && Math.abs(asideRect.top - mainRect.top) < 10),
      asideHasCoreGrid: Boolean(aside?.querySelector(".military-ship-kpi-grid")),
      asideHasSecondaryGrid: Boolean(aside?.querySelector(".military-ship-secondary-grid")),
      asideHasGoods: Boolean(aside?.querySelector(".military-goods-row")),
      slotBeforeSecondary: slotGridTop > 0 && secondaryTop > slotGridTop,
      miniBadgeCount: document.querySelectorAll(".military-mini-badge").length,
      matrixStatIcons: document.querySelectorAll(".military-tier-item .military-icon-stat .military-stat-icon").length,
      hasInlineTech: Boolean(document.querySelector(".military-title-row .pill.tag-technology")),
      hasSeparateTechSection: headings.includes("解锁科技"),
      resetInitiallyDisabled: Boolean(resetBtn && resetBtn.disabled),
      hasProjectPowerIcon: Boolean(projectPowerImg && projectPowerImg.complete && projectPowerImg.naturalWidth > 0),
    };
  });
  assert.ok(!initialShipCheck.detailText.includes("4 维专属改装矩阵"), "jargon heading must be replaced");
  assert.ok(initialShipCheck.headings.includes("舰船改装") && initialShipCheck.headings.includes("通用改装"), "ship headings should use natural terms");
  assert.equal(initialShipCheck.selectedMediums, 4, "all 4 core modification slots should default to medium tier");
  assert.ok(initialShipCheck.utilityTechCount >= 5, `utility mods should show unlock tech pills beside titles, got ${initialShipCheck.utilityTechCount}`);
  assert.equal(initialShipCheck.armorVal, "255", "dreadnought default medium-tier armor should be 255");
  assert.ok(!initialShipCheck.armorText.includes("("), "default configuration should display clean value without delta");
  assert.equal(initialShipCheck.asideToRight, true, "ship stats aside should top-align at right side of workspace");
  assert.equal(initialShipCheck.asideHasCoreGrid, true, "aside should contain core stats KPI grid");
  assert.equal(initialShipCheck.asideHasSecondaryGrid, true, "aside should contain secondary recon/logistics grid");
  assert.equal(initialShipCheck.asideHasGoods, true, "aside should contain construction/materiel goods");
  assert.ok(initialShipCheck.kpiValFontPx >= 15, `aside KPI value font-size should be enlarged (>=15px), got ${initialShipCheck.kpiValFontPx}`);
  assert.equal(initialShipCheck.quotaIsPrimaryWhite, true, "utility slot quota text must use bright primary white color");
  assert.equal(initialShipCheck.utilRowTransparent, true, "utility modification effect rows must not wrap in individual dark boxes");
  assert.ok(initialShipCheck.maxKpiWidth > 0 && initialShipCheck.maxKpiWidth < 230, `aside KPI card should stay compact (<230px), got ${initialShipCheck.maxKpiWidth}`);
  assert.equal(initialShipCheck.slotBeforeSecondary, true, "modification matrix must appear above secondary info");
  assert.equal(initialShipCheck.miniBadgeCount, 0, "default tier mini-badge should be removed");
  assert.ok(initialShipCheck.matrixStatIcons >= 10, `modification matrix should display compact stat icons, got ${initialShipCheck.matrixStatIcons}`);
  assert.equal(initialShipCheck.hasInlineTech, true, "ship unlock technology pill should sit beside ship title");
  assert.equal(initialShipCheck.hasSeparateTechSection, false, "standalone unlock technology section should be removed");
  assert.equal(initialShipCheck.resetInitiallyDisabled, true, "reset button should be disabled when ship uses default config");
  assert.equal(initialShipCheck.hasProjectPowerIcon, true, "ship_power_projection_add must render project_power.webp icon");

  // 切换重型装甲 & 探照灯通用改装
  await page.evaluate(() => document.querySelector('[data-ship-mod="ship_mod_dreadnought_armor_high"]').click());
  await page.evaluate(() => document.querySelector('[data-ship-utility-mod="utility_mod_searchlights"]').click());
  await page.waitFor(() => {
    const aside = document.querySelector(".military-ship-stats-aside");
    const rows = [...(aside?.querySelectorAll(".military-mod-row") || [])];
    const armorVal = rows.find((r) => r.innerText.includes("装甲"))?.querySelector(".military-mod-val")?.innerText || "";
    const bonusText = aside?.querySelector(".military-bonus-section")?.innerText || "";
    return armorVal === "395" && bonusText.includes("精确性惩罚");
  }, "dreadnought stats update dynamically in aside after selecting high armor and searchlights");

  const updatedCheck = await page.evaluate(() => {
    const aside = document.querySelector(".military-ship-stats-aside");
    const rows = [...(aside?.querySelectorAll(".military-mod-row") || [])];
    const armorRow = rows.find((r) => r.innerText.includes("装甲"))?.innerText || "";
    const quota = document.querySelector(".military-slot-quota")?.innerText || "";
    const bonusRows = [...(aside?.querySelectorAll(".military-bonus-section .military-mod-row") || [])];
    const accRow = bonusRows.find((r) => r.innerText.includes("精确性惩罚"));
    const accVal = accRow?.querySelector(".military-mod-val");
    const resetBtn = document.querySelector("[data-ship-reset-mods]");
    return {
      armorRow,
      quota,
      accGreen: Boolean(accVal && accVal.classList.contains("is-good") && accVal.innerText.includes("-50%")),
      resetEnabledAfterChange: Boolean(resetBtn && !resetBtn.disabled),
    };
  });
  assert.ok(updatedCheck.armorRow.includes("395") && updatedCheck.armorRow.includes("+140"), `armor should become 395 (+140 vs medium default), got: ${updatedCheck.armorRow}`);
  assert.ok(updatedCheck.quota.includes("1/2"), `dreadnought utility quota should be 1/2, got ${updatedCheck.quota}`);
  assert.equal(updatedCheck.accGreen, true, "accuracy penalty -50% bonus row must be green");
  assert.equal(updatedCheck.resetEnabledAfterChange, true, "reset button should become enabled after modifying ship slots");

  // 点击查看白板 & 重置默认
  await page.evaluate(() => document.querySelector("[data-ship-clear-mods]").click());
  await page.waitFor(() => {
    const rows = [...document.querySelectorAll(".military-ship-stat-sections .military-mod-row")];
    return rows.find((r) => r.innerText.includes("装甲"))?.innerText.includes("100");
  }, "clear mods shows base hull 100");
  await page.evaluate(() => document.querySelector("[data-ship-reset-mods]").click());
  await page.waitFor(() => {
    const rows = [...document.querySelectorAll(".military-ship-stat-sections .military-mod-row")];
    const resetBtn = document.querySelector("[data-ship-reset-mods]");
    return rows.find((r) => r.innerText.includes("装甲"))?.querySelector(".military-mod-val")?.innerText === "255" && Boolean(resetBtn && resetBtn.disabled);
  }, "reset mods restores medium default 255 and disables reset button");

  // 超级无畏舰：3 位小数精度（1.625）及 1920x1080 首屏闭环校验
  const shipPage1080 = await chrome.openPage({ width: 1920, height: 1080 });
  await shipPage1080.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/military/navy/ships/ship_type_super_dreadnought`);
  await shipPage1080.waitFor(() => (document.querySelector(".military-detail")?.innerText || "").includes("ship_type_super_dreadnought"), "super dreadnought detail 1920x1080");
  await checkVisibleImages(shipPage1080, "zh-super-dreadnought-1080");
  const superCheck = await shipPage1080.evaluate(() => {
    const marineCap = document.querySelector('[data-ship-stat-key="ship_marine_capacity_add"] .military-mod-val')?.innerText || "";
    const aside = document.querySelector(".military-ship-stats-aside");
    const asideBottom = aside?.getBoundingClientRect().bottom ?? 9999;
    const superCard = document.querySelector('[data-ship-type-key="ship_type_super_dreadnought"]');
    const statsPreview = superCard?.querySelector(".military-ship-stats-preview");
    const titleEl = superCard?.querySelector(".military-card-title");
    const flagEl = superCard?.querySelector(".military-flagship-icon");
    const statsPreviewVisible = Boolean(statsPreview && getComputedStyle(statsPreview).display !== "none" && statsPreview.getBoundingClientRect().height > 0);
    const flagGap = titleEl && flagEl ? flagEl.getBoundingClientRect().left - titleEl.getBoundingClientRect().right : 999;
    return { marineCap, asideBottom, statsPreviewVisible, flagGap };
  });
  assert.equal(superCheck.marineCap, "1.625", `marine capacity should keep 3 decimal places without rounding to 1.63, got: ${superCheck.marineCap}`);
  assert.ok(superCheck.asideBottom <= 1080, `super dreadnought stats aside must fit inside 1080p viewport, bottom=${superCheck.asideBottom}`);
  assert.equal(superCheck.statsPreviewVisible, true, "navy detail sidebar cards should show compact .military-ship-stats-preview");
  assert.ok(superCheck.flagGap >= 0 && superCheck.flagGap < 24, `flagship crown should sit right next to ship title, gap=${superCheck.flagGap}`);
  await shipPage1080.close();

  // 8. 科技跳转 + 全局搜索跳转 + 英文模式 + 历史版本降级
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/technology/dreadnought_tech`);
  await page.waitFor(() => Boolean(document.querySelector('a.technology-related-item[href="#/military/navy/ships/ship_type_dreadnought"]')), "tech link to dreadnought");
  await page.evaluate(() => document.querySelector("#globalSearchButton").click());
  await page.waitFor(() => Boolean(document.querySelector("#globalSearchDialog:not([hidden])")), "global search open");
  await page.evaluate(() => {
    const input = document.querySelector("#globalSearchDialogInput");
    input.value = "探照灯";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitFor(() => [...document.querySelectorAll("[data-global-dialog-result]")].some((el) => el.dataset.resultKey === "utility_mod_searchlights"), "global search searchlights");
  await page.evaluate(() => document.querySelector('[data-global-dialog-result][data-result-key="utility_mod_searchlights"]').click());
  await page.waitFor(() => location.hash === "#/military/navy/modifications/utility_mod_searchlights", "global search jump to modification");

  for (const hash of ["#/military/army/units", "#/military/army/units/combat_unit_type_trench_infantry", "#/military/navy/ships", "#/military/navy/ships/ship_type_dreadnought", "#/military/navy/modifications", "#/military/general"]) {
    await page.goto(`http://127.0.0.1:${port}/index.html?lang=en${hash}`);
    await page.waitFor(() => document.body.dataset.view === "military" && Boolean(document.querySelector(".military-shell")), `en load ${hash}`);
    await checkNoRawKeys(page, `en ${hash}`);
    await checkVisibleImages(page, `en ${hash}`);
  }

  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans&version=1.15.2#/military/army/units`);
  await page.waitFor(() => document.body.dataset.view === "military" && Boolean(document.querySelector(".military-notice-card")), "legacy 1.15.2 fallback");

  console.log(JSON.stringify({ military_board_browser_v3: "ok", checks: 8, js_errors: page.errors.length }, null, 2));
} finally {
  chrome.kill();
  server.kill("SIGTERM");
}
