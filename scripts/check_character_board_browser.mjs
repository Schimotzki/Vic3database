import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { sleep, startChrome } from "./lib/qa-cdp.mjs";

const root = process.cwd();
const mainPort = await freePort();
const vcPort = await freePort();
const debugPort = await freePort();

const mainSrv = spawn(process.execPath, ["scripts/serve_site.mjs", path.join(root, "site"), String(mainPort)], { stdio: "ignore", windowsHide: true });
const vcSrv = spawn(process.execPath, ["scripts/serve_site.mjs", path.join(root, "site", "vc"), String(vcPort)], { stdio: "ignore", windowsHide: true });
const chrome = await startChrome(debugPort);

try {
  await waitServer(`http://127.0.0.1:${mainPort}/index.html`);
  await waitServer(`http://127.0.0.1:${vcPort}/index.html`);

  const page = await chrome.openPage({ width: 1440, height: 960 });

  // 1. 首页入口与主站 1.15.2 中文：通过首页或导航进入人物板块
  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/home`);
  await page.waitFor(() => Boolean(document.querySelector('[data-home-view="character"]')), "home character entry card");
  const homeCharImgOk = await page.evaluate(() => {
    const img = document.querySelector('[data-home-view="character"] img');
    return Boolean(img && img.getAttribute("src")?.includes("identification_documents.png"));
  });
  assert.equal(homeCharImgOk, true, "home character card should use identification_documents.png");
  await page.evaluate(() => {
    document.querySelector('[data-nav-view="character"]').click();
  });
  await page.waitFor(() => document.querySelectorAll(".character-dense-card").length >= 12, "character dense cards page 1");

  const mainOverview = await page.evaluate(() => {
    const results = document.querySelector(".results");
    const sampleChip = document.querySelector(".character-dense-icon-chip");
    const chipStyle = sampleChip ? getComputedStyle(sampleChip) : null;
    const sampleIcon = document.querySelector(".character-dense-icon");
    const iconRect = sampleIcon?.getBoundingClientRect();
    return {
      view: document.body.dataset.view,
      detailPage: document.body.classList.contains("detail-page"),
      subbarVisible: !document.querySelector("#characterSubbar")?.hidden,
      viewSwitchInResultHead: Boolean(document.querySelector(".result-head #characterViewModeSwitch")) && !document.querySelector(".result-head #characterViewModeSwitch")?.hidden,
      viewSwitchButtons: document.querySelectorAll("[data-character-view-mode]").length,
      cards: document.querySelectorAll(".character-dense-card").length,
      paginationBars: document.querySelectorAll(".character-pagination").length,
      resultsScrollHeight: results?.scrollHeight || 0,
      resultsClientHeight: results?.clientHeight || 0,
      resultCount: document.querySelector("#resultCount")?.textContent || "",
      hasPortraitBadges: document.querySelectorAll(".character-avatar-badge.is-portrait img").length,
      hasFallbackBadges: document.querySelectorAll(".character-avatar-badge.is-fallback").length,
      fallbackDefaultLoaded: [...document.querySelectorAll(".character-avatar-badge.is-fallback img")].every((img) => img.getAttribute("src")?.includes("default-portrait.webp") && img.complete && img.naturalWidth > 0),
      flagCount: document.querySelectorAll(".character-avatar-corner-flag, .character-gallery-flag, .character-filter-flag, .character-meta-flag, .character-detail-flag").length,
      countryTagNames: document.querySelectorAll('.character-dense-card .pill[data-concept-kind="country"] .pill-label').length,
      metaRows: document.querySelectorAll(".character-dense-meta-row").length,
      traitsRows: document.querySelectorAll(".character-dense-traits-row").length,
      emptyTraitsRows: [...document.querySelectorAll(".character-dense-traits-row")].filter((el) => el.querySelectorAll(".character-dense-icon-chip").length === 0).length,
      desktopToggleDisplay: (() => {
        const btn = document.querySelector("[data-char-toggle-filters]");
        return btn ? getComputedStyle(btn).display : "";
      })(),
      iconChips: document.querySelectorAll(".character-dense-icon-chip").length,
      chipBorderWidth: chipStyle?.borderTopWidth || "",
      chipBackground: chipStyle?.backgroundColor || "",
      iconWidth: iconRect?.width || 0,
      iconHeight: iconRect?.height || 0,
      vcBadgeCards: document.querySelectorAll(".character-dense-card [data-vc-change], .character-dense-card .tag-vc").length,
      hasDnaCheckbox: Boolean(document.querySelector("[data-char-only-dna]")),
      portraitCheckboxCount: document.querySelectorAll("[data-char-only-portrait]").length,
      roleFilterText: [...document.querySelectorAll("[data-char-role]")].map((el) => el.getAttribute("aria-label") || "").join("|"),
      badgeWidth: document.querySelector(".character-avatar-badge")?.getBoundingClientRect().width || 0,
      resultsWidth: results?.getBoundingClientRect().width || 0,
      brokenImages: [...document.querySelectorAll("img")].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.getAttribute("src")),
      overflowCards: [...document.querySelectorAll(".character-dense-card")].filter((el) => el.scrollWidth > el.clientWidth + 2).length,
      hasEmptyAbU: [...document.querySelectorAll("[data-character-key]")].some((el) => el.dataset.characterKey === "ABU_said_al_qasim"),
    };
  });
  assert.equal(mainOverview.view, "character");
  assert.equal(mainOverview.detailPage, false);
  assert.equal(mainOverview.subbarVisible, true, "character subbar must be visible on character list");
  assert.equal(mainOverview.viewSwitchInResultHead, true, "character view switch must live inside .result-head");
  assert.equal(mainOverview.viewSwitchButtons, 2, "must have exact 2 view switch buttons (list + gallery)");
  assert.ok(mainOverview.cards >= 12 && mainOverview.cards <= 36, `expected viewport-fitted 12..36 cards at 1440x960, got ${mainOverview.cards}`);
  assert.equal(mainOverview.paginationBars, 1, "only top pagination bar should render");
  assert.ok(mainOverview.resultsScrollHeight <= mainOverview.resultsClientHeight + 2, `main character list should have no vertical scrollbar (${mainOverview.resultsScrollHeight} vs ${mainOverview.resultsClientHeight})`);
  assert.match(mainOverview.resultCount, /2[，,]?083|2083/);
  assert.ok(mainOverview.hasPortraitBadges > 0, "expected portrait thumbnail badges");
  assert.ok(mainOverview.hasFallbackBadges > 0, "expected fallback badges");
  assert.equal(mainOverview.fallbackDefaultLoaded, true, "fallback badges must use default-portrait.webp");
  assert.equal(mainOverview.flagCount, 0, "character board must not render country flags");
  assert.ok(mainOverview.countryTagNames > 0, "cards must include country names after tags");
  assert.equal(mainOverview.metaRows, mainOverview.cards, "each card must include line-2 meta row");
  assert.ok(mainOverview.traitsRows <= mainOverview.cards, "traits rows cannot exceed cards");
  assert.equal(mainOverview.emptyTraitsRows, 0, "cards without traits must hide the 3rd row");
  assert.equal(mainOverview.desktopToggleDisplay, "none", "wide viewport must hide filter collapse button");
  assert.ok(mainOverview.iconChips > 0, "cards must include role/IG/ideology/trait icons");
  assert.equal(mainOverview.chipBorderWidth, "0px", "transparent icons must have no border box");
  assert.ok(mainOverview.chipBackground === "rgba(0, 0, 0, 0)" || mainOverview.chipBackground === "transparent", `transparent icons expected, got ${mainOverview.chipBackground}`);
  assert.ok(mainOverview.iconWidth >= 24 && mainOverview.iconHeight >= 24, `icons should be >= 24px, got ${mainOverview.iconWidth}x${mainOverview.iconHeight}`);
  assert.equal(mainOverview.vcBadgeCards, 0, "vanilla cards must not show VC badges or icons");
  assert.equal(mainOverview.hasDnaCheckbox, true, "expected merged DNA/portrait checkbox");
  assert.equal(mainOverview.portraitCheckboxCount, 0, "redundant portrait checkbox should be merged when 100% covered");
  for (const label of ["统治者", "继任者", "政治家", "鼓动者", "执行官", "权贵", "重要角色"]) {
    assert.ok(mainOverview.roleFilterText.includes(label), `missing official Chinese role label: ${label}`);
  }
  assert.equal(Math.round(mainOverview.badgeWidth), 66, "enlarged avatar badge should be 66px square");
  assert.ok(mainOverview.resultsWidth >= 900, `list view should fill right pane width, got ${mainOverview.resultsWidth}`);
  assert.equal(mainOverview.hasEmptyAbU, false, "empty commented template ABU_said_al_qasim must be filtered out");
  assert.deepEqual(mainOverview.brokenImages, [], `broken images in main list: ${mainOverview.brokenImages}`);
  assert.equal(mainOverview.overflowCards, 0, "no horizontal overflow on character cards");

  // 1a. 验证视口从 1440x960 放大至 1920x1080 后自适应增加每页数量且保持零滚动条
  await page.evaluate((n) => { window.__qaPrevCards = n; }, mainOverview.cards);
  await page.setViewport({ width: 1920, height: 1080 });
  await page.waitFor(() => document.querySelectorAll(".character-dense-card").length > window.__qaPrevCards, "1920x1080 increases adaptive page size", 10000);
  const wideOverview = await page.evaluate(() => {
    const results = document.querySelector(".results");
    return {
      cards: document.querySelectorAll(".character-dense-card").length,
      scrollHeight: results?.scrollHeight || 0,
      clientHeight: results?.clientHeight || 0,
    };
  });
  assert.ok(wideOverview.cards > mainOverview.cards, `1920x1080 should fit more cards (${wideOverview.cards} > ${mainOverview.cards})`);
  assert.ok(wideOverview.scrollHeight <= wideOverview.clientHeight + 2, `1920x1080 list should have no vertical scrollbar (${wideOverview.scrollHeight} vs ${wideOverview.clientHeight})`);
  await page.setViewport({ width: 1440, height: 960 });
  await page.waitFor(() => document.querySelectorAll(".character-dense-card").length === window.__qaPrevCards, "1440x960 restores adaptive page size", 10000);

  // 1a-2. 验证窄屏下“收起筛选”真正折叠筛选栏且结果区全宽，然后还原宽屏
  await page.setViewport({ width: 720, height: 960 });
  await page.waitFor(() => {
    const btn = document.querySelector("[data-char-toggle-filters]");
    return Boolean(btn && getComputedStyle(btn).display !== "none");
  }, "narrow viewport shows filter toggle button", 10000);
  await page.evaluate(() => {
    document.querySelector("[data-char-toggle-filters]").click();
  });
  await page.waitFor(() => document.body.dataset.characterFiltersCollapsed === "true", "narrow viewport collapses filters", 10000);
  const mobileCollapsed = await page.evaluate(() => ({
    asideHeight: document.querySelector("#characterFilters")?.getBoundingClientRect().height || 0,
    resultsWidth: document.querySelector(".results")?.getBoundingClientRect().width || 0,
    visibleFilterGroups: [...document.querySelectorAll("#characterFilters .character-filter-group")].filter((el) => el.getBoundingClientRect().height > 0).length,
  }));
  assert.ok(mobileCollapsed.asideHeight > 20 && mobileCollapsed.asideHeight < 70, `collapsed narrow filter aside must shrink to header row, got ${mobileCollapsed.asideHeight}px`);
  assert.equal(mobileCollapsed.visibleFilterGroups, 0, "collapsed narrow filter groups must be hidden");
  assert.ok(mobileCollapsed.resultsWidth >= 660, `collapsed narrow results pane must expand to full width, got ${mobileCollapsed.resultsWidth}px`);
  await page.evaluate(() => {
    document.querySelector("[data-char-toggle-filters]").click();
  });
  await page.waitFor(() => document.body.dataset.characterFiltersCollapsed !== "true", "expand filters back", 10000);
  await page.setViewport({ width: 1440, height: 960 });
  await page.waitFor(() => document.querySelectorAll(".character-dense-card").length === window.__qaPrevCards, "restores 1440x960 after mobile collapse check", 10000);

  // 1b. 展开全部筛选组验证无横向/重叠溢出与图标尺寸，且筛选后不丢失展开状态
  await page.evaluate(() => {
    document.querySelectorAll("#characterFilters details.character-filter-group").forEach((details) => {
      details.open = true;
    });
  });
  await page.waitFor(() => [...document.querySelectorAll("#characterFilters img")].every((img) => img.complete), "filter icons loaded");
  const fullFilterAudit = await page.evaluate(() => {
    const aside = document.querySelector("#characterFilters");
    const imgs = [...aside.querySelectorAll("img")];
    const oversizedImgs = imgs
      .map((img) => {
        const r = img.getBoundingClientRect();
        return { src: img.getAttribute("src"), width: r.width, height: r.height, naturalWidth: img.naturalWidth };
      })
      .filter((item) => item.width > 44 || item.height > 44 || item.naturalWidth === 0);
    const dlcTokens = [...aside.querySelectorAll(".dlc-filter-token")].map((btn) => ({
      text: btn.textContent.trim(),
      overflow: btn.scrollWidth > btn.clientWidth + 2 || btn.scrollHeight > btn.clientHeight + 2,
    }));
    const scrollBoxes = [...aside.querySelectorAll(".character-scroll-filter")].map((scroller) => {
      const details = scroller.closest("details");
      const nextDetails = details?.nextElementSibling;
      const nextSummary = nextDetails?.querySelector(":scope > summary");
      const scrollerRect = scroller.getBoundingClientRect();
      const nextRect = nextSummary?.getBoundingClientRect();
      return {
        group: details?.dataset.charFilterGroup || "",
        overflowY: getComputedStyle(scroller).overflowY,
        clientHeight: scroller.clientHeight,
        scrollHeight: scroller.scrollHeight,
        overlap: nextSummary ? scrollerRect.bottom > nextRect.top + 2 : false,
      };
    });
    const rowSpreadOf = (selector) => {
      const tops = [...aside.querySelectorAll(selector)].map((el) => Math.round(el.getBoundingClientRect().top));
      return { count: tops.length, spread: tops.length ? Math.max(...tops) - Math.min(...tops) : -1 };
    };
    const rowCountOf = (selector) => {
      const ys = [];
      for (const el of aside.querySelectorAll(selector)) {
        const y = Math.round(el.getBoundingClientRect().top);
        if (!ys.some((prev) => Math.abs(prev - y) <= 4)) ys.push(y);
      }
      return ys.length;
    };
    const groupEls = [...aside.querySelectorAll(".character-filter-group")];
    const groupOrder = groupEls.map((el) => el.dataset.charFilterGroup);
    const staticGroups = ["appearance", "dna", "roles", "era", "ig"];
    if (aside.querySelector('[data-char-filter-group="vc"]')) staticGroups.push("vc");
    const staticNotDetails = staticGroups.every((id) => aside.querySelector(`[data-char-filter-group="${id}"]`)?.tagName !== "DETAILS");
    const roleTextCount = [...aside.querySelectorAll("[data-char-role]")].filter((el) => el.textContent.trim() !== "").length;
    const igTextCount = [...aside.querySelectorAll("[data-char-ig]")].filter((el) => el.textContent.trim() !== "").length;
    const ideoTextCount = [...aside.querySelectorAll("[data-char-ideology]")].filter((el) => el.textContent.trim() !== "").length;
    const relTextCount = [...aside.querySelectorAll("[data-char-religion]")].filter((el) => el.textContent.trim() !== "").length;
    const countriesBox = scrollBoxes.find((b) => b.group === "countries");
    return {
      asideWidth: Math.round(aside.getBoundingClientRect().width),
      asideHorizontalOverflow: aside.scrollWidth > aside.clientWidth + 2,
      oversizedImgs,
      dlcBadTokens: dlcTokens.filter((t) => t.text !== "" || t.overflow),
      dlcCount: dlcTokens.length,
      dlcRows: rowCountOf(".dlc-filter-token"),
      appearanceRow: rowSpreadOf("[data-char-appearance]"),
      roleRow: rowSpreadOf("[data-char-role]"),
      igRow: rowSpreadOf("[data-char-ig]"),
      staticNotDetails,
      hasRegionsGroup: Boolean(aside.querySelector('[data-char-filter-group="regions"]')),
      hasYearInputs: Boolean(aside.querySelector("[data-char-year-start]") && aside.querySelector("[data-char-year-end]")),
      groupOrder,
      roleTextCount,
      igTextCount,
      ideoTextCount,
      relTextCount,
      countriesBox,
      anyOverlap: scrollBoxes.some((b) => b.overlap),
    };
  });
  assert.ok(fullFilterAudit.asideWidth >= 315, `expected widened filter sidebar >= 315px, got ${fullFilterAudit.asideWidth}`);
  assert.equal(fullFilterAudit.asideHorizontalOverflow, false, "character filters sidebar must not overflow horizontally");
  assert.deepEqual(fullFilterAudit.oversizedImgs, [], `filter sidebar has oversized or broken icons: ${JSON.stringify(fullFilterAudit.oversizedImgs)}`);
  assert.equal(fullFilterAudit.staticNotDetails, true, "appearance, dna, vc, roles, era and ig groups must not be collapsible <details>");
  assert.equal(fullFilterAudit.hasRegionsGroup, false, "strategic region filter group must be removed");
  assert.equal(fullFilterAudit.hasYearInputs, true, "era filter must render start/end year inputs");
  assert.equal(fullFilterAudit.appearanceRow.count, 3, "expected 3 appearance buttons");
  assert.ok(fullFilterAudit.appearanceRow.spread <= 4, `appearance buttons must stay on 1 row, spread=${fullFilterAudit.appearanceRow.spread}`);
  assert.equal(fullFilterAudit.roleRow.count, 9, "expected 9 role icon buttons");
  assert.ok(fullFilterAudit.roleRow.spread <= 4, `role icons must stay on 1 row, spread=${fullFilterAudit.roleRow.spread}`);
  assert.equal(fullFilterAudit.igRow.count, 8, "expected 8 IG icon buttons");
  assert.ok(fullFilterAudit.igRow.spread <= 4, `IG icons must stay on 1 row, spread=${fullFilterAudit.igRow.spread}`);
  assert.equal(fullFilterAudit.roleTextCount, 0, "role filters must be icon-only");
  assert.equal(fullFilterAudit.igTextCount, 0, "IG filters must be icon-only");
  assert.equal(fullFilterAudit.ideoTextCount, 0, "ideology filters must be icon-only");
  assert.equal(fullFilterAudit.relTextCount, 0, "religion filters must be icon-only");
  assert.equal(fullFilterAudit.groupOrder.at(-2), "countries", `countries filter must be second-to-last, order=${fullFilterAudit.groupOrder.join(",")}`);
  assert.equal(fullFilterAudit.groupOrder.at(-1), "dlc", `dlc filter must be last, order=${fullFilterAudit.groupOrder.join(",")}`);
  assert.ok(fullFilterAudit.dlcCount > 0, "expected DLC filter tokens");
  assert.ok(fullFilterAudit.dlcRows <= 2, `DLC filter tokens must fit within 2 rows, got ${fullFilterAudit.dlcRows}`);
  assert.deepEqual(fullFilterAudit.dlcBadTokens, [], `DLC filter tokens must be icon-only without overflow: ${JSON.stringify(fullFilterAudit.dlcBadTokens)}`);
  assert.equal(fullFilterAudit.countriesBox?.overflowY, "auto", "country filter list must scroll internally");
  assert.ok(fullFilterAudit.countriesBox?.clientHeight > 100 && fullFilterAudit.countriesBox?.clientHeight <= 225, `country filter list height unexpected: ${fullFilterAudit.countriesBox?.clientHeight}`);
  assert.ok(fullFilterAudit.countriesBox?.scrollHeight > fullFilterAudit.countriesBox?.clientHeight, "country filter list must overflow inside scroll box");
  assert.equal(fullFilterAudit.anyOverlap, false, "scroll filter lists must not overlap next group summary");

  // 1c. 验证首末年份输入闭区间过滤与重置清空输入框
  await page.evaluate(() => {
    const startEl = document.querySelector("[data-char-year-start]");
    const endEl = document.querySelector("[data-char-year-end]");
    startEl.focus();
    startEl.value = "1836";
    startEl.dispatchEvent(new Event("input", { bubbles: true }));
    endEl.focus();
    endEl.value = "1836";
    endEl.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitFor(() => {
    const text = document.querySelector("#resultCount")?.textContent || "";
    const m = text.match(/[\d,，]+/);
    const n = m ? Number(m[0].replace(/[,，]/g, "")) : 0;
    return n > 0 && n < 2083;
  }, "year range 1836-1836 narrows characters");
  const yearFilterCheck = await page.evaluate(() => ({
    focusedIsEnd: document.activeElement?.matches("[data-char-year-end]") || false,
    startVal: document.querySelector("[data-char-year-start]")?.value || "",
    endVal: document.querySelector("[data-char-year-end]")?.value || "",
  }));
  assert.equal(yearFilterCheck.focusedIsEnd, true, "typing year must keep input focus");
  assert.equal(yearFilterCheck.startVal, "1836");
  assert.equal(yearFilterCheck.endVal, "1836");
  await page.evaluate(() => {
    document.querySelector("[data-char-reset]").click();
  });
  await page.waitFor(() => /2[，,]?083|2083/.test(document.querySelector("#resultCount")?.textContent || ""), "reset count 2083 after year filter check");
  const yearResetVals = await page.evaluate(() => ({
    startVal: document.querySelector("[data-char-year-start]")?.value || "",
    endVal: document.querySelector("[data-char-year-end]")?.value || "",
  }));
  assert.equal(yearResetVals.startVal, "", "reset must clear start year input");
  assert.equal(yearResetVals.endVal, "", "reset must clear end year input");

  await page.evaluate(() => {
    document.querySelector('[data-char-role="ruler"]').click();
  });
  await page.waitFor(() => Boolean(document.querySelector('[data-char-filter-group="countries"]')?.open), "countries filter group stays open after filtering");
  await page.evaluate(() => {
    document.querySelector("[data-char-reset]").click();
  });
  await page.waitFor(() => /2[，,]?083|2083/.test(document.querySelector("#resultCount")?.textContent || ""), "reset count 2083 after filter check");

  // 2. 筛选“仅看有固定 DNA”并切换至肖像画廊视图（验证有图画廊墙、无国旗角标、零滚动条、4:5 比例、无半幅图加载异常）
  await page.evaluate(() => {
    document.querySelector("[data-char-only-dna]").click();
  });
  await page.waitFor(() => /640/.test(document.querySelector("#resultCount")?.textContent || ""), "filtered DNA count 640");
  await page.evaluate(() => {
    document.querySelector('[data-character-view-mode="gallery"]').click();
  });
  await page.waitFor(() => document.querySelectorAll(".character-gallery-card").length >= 6, "gallery portrait cards");
  await page.waitFor(() => [...document.querySelectorAll(".character-gallery-card img")].every((img) => img.complete && img.naturalWidth > 0 && img.classList.contains("is-loaded")), "gallery images loaded");
  const galleryOverview = await page.evaluate(() => {
    const results = document.querySelector(".results");
    const targetKeys = new Set([
      "AIT_mohamed_al_mokrani",
      "ARG_Juan_Manuel_de_Rosas",
      "ARG_William_Brown",
      "aus_ferdinand_I_habsburg_template",
    ]);
    const targetChecks = [...document.querySelectorAll(".character-gallery-card")]
      .filter((card) => targetKeys.has(card.dataset.characterKey || ""))
      .map((card) => {
        const frameRect = card.querySelector(".character-gallery-frame")?.getBoundingClientRect();
        const img = card.querySelector(".character-gallery-frame img");
        const imgRect = img?.getBoundingClientRect();
        return {
          key: card.dataset.characterKey,
          naturalWidth: img?.naturalWidth || 0,
          naturalHeight: img?.naturalHeight || 0,
          frameRatio: frameRect && frameRect.height ? frameRect.width / frameRect.height : 0,
          imgMatchesFrame: Boolean(frameRect && imgRect && Math.abs(frameRect.width - imgRect.width) <= 2 && Math.abs(frameRect.height - imgRect.height) <= 2),
          loaded: Boolean(img?.classList.contains("is-loaded")),
        };
      });
    return {
      cardCount: document.querySelectorAll(".character-gallery-card").length,
      flagCount: document.querySelectorAll(".character-gallery-flag").length,
      resultsScrollHeight: results?.scrollHeight || 0,
      resultsClientHeight: results?.clientHeight || 0,
      brokenImages: [...document.querySelectorAll(".character-gallery-card img")].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.getAttribute("src")),
      overflowCards: [...document.querySelectorAll(".character-gallery-card")].filter((el) => el.scrollWidth > el.clientWidth + 2).length,
      targetChecks,
    };
  });
  assert.ok(galleryOverview.cardCount >= 6 && galleryOverview.cardCount <= 36, `expected 6..36 viewport-fitted gallery cards at 1440x960, got ${galleryOverview.cardCount}`);
  assert.ok(galleryOverview.resultsScrollHeight <= galleryOverview.resultsClientHeight + 2, `gallery view should have no vertical scrollbar (${galleryOverview.resultsScrollHeight} vs ${galleryOverview.resultsClientHeight})`);
  assert.equal(galleryOverview.flagCount, 0, "gallery portrait cards must not render country flags");
  assert.deepEqual(galleryOverview.brokenImages, [], `broken images in gallery: ${galleryOverview.brokenImages}`);
  assert.equal(galleryOverview.overflowCards, 0, "no horizontal overflow on gallery cards");
  assert.ok(galleryOverview.targetChecks.length >= 4, `expected >= 4 spot-checked gallery cards, got ${galleryOverview.targetChecks.length}`);
  for (const item of galleryOverview.targetChecks) {
    assert.equal(item.naturalWidth, 640, `${item.key} gallery image width must be 640`);
    assert.equal(item.naturalHeight, 800, `${item.key} gallery image height must be 800`);
    assert.ok(Math.abs(item.frameRatio - 0.8) < 0.03, `${item.key} gallery frame must keep 4:5 aspect ratio, got ${item.frameRatio}`);
    assert.equal(item.imgMatchesFrame, true, `${item.key} img must fill gallery frame`);
    assert.equal(item.loaded, true, `${item.key} portrait img must have is-loaded`);
  }

  await page.evaluate(() => {
    document.querySelector('[data-character-view-mode="list"]').click();
    document.querySelector("[data-char-reset]").click();
  });
  await page.waitFor(() => /2[，,]?083|2083/.test(document.querySelector("#resultCount")?.textContent || ""), "reset count 2083");

  // 3. 验证人物详情（双栏有图布局 + 条件解读无重叠 + 公司关联 + 中文中间点人名）
  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/character/BEL_John_Cockerill`);
  await page.waitFor(() => document.querySelector(".character-detail h2")?.textContent?.includes("约翰·科克里尔") && Boolean(document.querySelector(".character-detail-portrait img")?.complete && document.querySelector(".character-detail-portrait img")?.naturalWidth > 0), "John Cockerill portrait detail");
  const cockerillDetail = await page.evaluate(() => {
    const backRect = document.querySelector(".character-back-button")?.getBoundingClientRect();
    const portraitImg = document.querySelector(".character-detail-portrait img");
    const pdxSvgs = [...document.querySelectorAll(".character-detail .pdx-card .pdx-toolbar .pdx-ico svg")];
    return {
      detailPage: document.body.classList.contains("detail-page"),
      hasPortraitHero: Boolean(document.querySelector(".character-detail-hero.has-portrait")),
      portraitNaturalWidth: portraitImg?.naturalWidth || 0,
      dnaStatus: document.querySelector(".character-dna-status")?.textContent || "",
      hasInterpreterCard: Boolean(document.querySelector(".character-detail .pdx-card")),
      pdxToolbarSvgCount: pdxSvgs.length,
      pdxToolbarSvgsSized: pdxSvgs.every((svg) => svg.getBoundingClientRect().width >= 15 && svg.getBoundingClientRect().height >= 15),
      dlcText: document.querySelector(".character-dlc-pill")?.textContent?.trim() || "",
      companyLinks: [...document.querySelectorAll(".character-detail a[href^='#/company/']")].map((a) => a.getAttribute("href")),
      backWidth: backRect?.width || 0,
      backHeight: backRect?.height || 0,
    };
  });
  assert.equal(cockerillDetail.detailPage, true);
  assert.equal(cockerillDetail.hasPortraitHero, true);
  assert.equal(cockerillDetail.portraitNaturalWidth, 640);
  assert.match(cockerillDetail.dnaStatus, /dna_john_cockerill/);
  assert.equal(cockerillDetail.hasInterpreterCard, true);
  assert.ok(cockerillDetail.pdxToolbarSvgCount >= 4 && cockerillDetail.pdxToolbarSvgsSized, `pdx toolbar must render inline SVGs cleanly, got count=${cockerillDetail.pdxToolbarSvgCount}`);
  assert.match(cockerillDetail.dlcText, /Charters of Commerce/);
  assert.ok(cockerillDetail.backWidth >= 90 && cockerillDetail.backHeight <= 46, `character back button should be single-line, got ${cockerillDetail.backWidth}x${cockerillDetail.backHeight}`);
  assert.ok(cockerillDetail.companyLinks.some((h) => h.includes("company_john_cockerill")), "should link to company_john_cockerill");

  // 3b. 验证无 DNA 东亚角色（骆秉章：姓前名后 + 单栏无肖像布局）
  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/character/CHI_bingzhang_luo`);
  await page.waitFor(() => document.querySelector(".character-detail h2")?.textContent?.includes("骆秉章"), "Luo Bingzhang detail");
  const luoHeroNoPortrait = await page.evaluate(() => Boolean(document.querySelector(".character-detail-hero.no-portrait")));
  assert.equal(luoHeroNoPortrait, true, "Luo Bingzhang without DNA should stay single-column no-portrait hero");

  // 3c. 验证 DNA 路径不重复前缀 & On Created 无重复指令（Mazzini / Nicholas I）
  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=en#/character/agitator_giuseppe_mazzini`);
  await page.waitFor(() => document.querySelector(".character-detail h2")?.textContent?.includes("Giuseppe Mazzini"), "Mazzini detail");
  const mazziniDnaSources = await page.evaluate(() => [...document.querySelectorAll(".character-source-line code")].map((el) => el.textContent.trim()));
  assert.equal(mazziniDnaSources.includes("common/dna_data/00_mazzini.txt"), true, `Mazzini DNA path should be single prefix, got ${JSON.stringify(mazziniDnaSources)}`);
  assert.equal(mazziniDnaSources.some((s) => s.includes("common/dna_data/common/dna_data/")), false);

  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=en#/character/RUS_nicholas_i`);
  await page.waitFor(() => document.querySelector(".character-detail h2")?.textContent?.includes("Nikolai Romanov") && Boolean(document.querySelector(".character-detail-portrait img.is-loaded")), "Nicholas I detail");
  const nicholasCheck = await page.evaluate(() => {
    const sources = [...document.querySelectorAll(".character-source-line code")].map((el) => el.textContent.trim());
    const condText = document.querySelector(".character-condition-blocks")?.innerText || "";
    const img = document.querySelector(".character-detail-portrait img");
    const frame = document.querySelector(".character-detail-portrait-frame");
    const frameRect = frame?.getBoundingClientRect();
    const imgRect = img?.getBoundingClientRect();
    return {
      sources,
      condText,
      imgLoaded: Boolean(img?.classList.contains("is-loaded")),
      naturalWidth: img?.naturalWidth || 0,
      naturalHeight: img?.naturalHeight || 0,
      imgMatchesFrame: Boolean(frameRect && imgRect && Math.abs(frameRect.width - imgRect.width) <= 2 && Math.abs(frameRect.height - imgRect.height) <= 2),
    };
  });
  assert.equal(nicholasCheck.sources.includes("common/dna_data/00_tsar_nicolas_01.txt"), true, `Nicholas I DNA path unexpected: ${JSON.stringify(nicholasCheck.sources)}`);
  assert.equal(nicholasCheck.sources.some((s) => s.includes("common/dna_data/common/dna_data/")), false);
  assert.doesNotMatch(nicholasCheck.condText, /set_variable\s+set_variable/, "On Created must not duplicate set_variable");
  assert.match(nicholasCheck.condText, /dynasty_var/, "On Created must include readable variable name");
  assert.match(nicholasCheck.condText, /flag:house_romanov/, "On Created must include variable value");
  assert.equal(nicholasCheck.imgLoaded, true);
  assert.equal(nicholasCheck.naturalWidth, 640);
  assert.equal(nicholasCheck.naturalHeight, 800);
  assert.equal(nicholasCheck.imgMatchesFrame, true);

  // 4. 切换至“人物特质”二级 Tab（照片墙 + 同族成组 + 图标筛选项 + 无框 icon + 官方身份分组 + 正负面着色 + 详情不截断 + 返回按钮不跳转角色一览）
  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/character/traits`);
  await page.waitFor(() => document.querySelectorAll(".character-trait-card").length === 127, "127 trait cards");
  const traitWall = await page.evaluate(() => {
    const iconBox = document.querySelector(".character-trait-card-icon");
    const boxStyle = iconBox ? getComputedStyle(iconBox) : null;
    const filtersPanel = document.querySelector("#characterFilters");
    const traitDetailsCount = document.querySelectorAll("#characterFilters details").length;
    const scopeSummary = document.querySelector('[data-char-filter-group="trait-scope"] .character-filter-group-title')?.textContent?.trim() || "";
    const scopeButtons = [...document.querySelectorAll("[data-char-trait-scope]")];
    const scopeTops = scopeButtons.map((el) => Math.round(el.getBoundingClientRect().top));
    const scopeRowSpread = scopeTops.length ? Math.max(...scopeTops) - Math.min(...scopeTops) : -1;
    const filterOverflow = filtersPanel ? filtersPanel.scrollWidth - filtersPanel.clientWidth : 999;
    const scopeTexts = scopeButtons.map((el) => el.getAttribute("aria-label") || "").join("|");
    const scopeImgs = scopeButtons.flatMap((el) => [...el.querySelectorAll("img.character-trait-scope-icon")]);
    const commandImgs = [...document.querySelectorAll('[data-char-trait-scope="command"] img.character-trait-scope-icon')].map((el) => el.getAttribute("src") || "");
    const scopeNoBorder = scopeButtons.every((el) => {
      const st = getComputedStyle(el);
      return st.borderTopWidth === "0px" && (st.backgroundColor === "rgba(0, 0, 0, 0)" || st.backgroundColor === "transparent");
    });
    const scopeIconsLoaded = scopeImgs.every((img) => img.complete && img.naturalWidth > 0);
    return {
      cardCount: document.querySelectorAll(".character-trait-card").length,
      familyGroups: document.querySelectorAll(".character-trait-family-group").length,
      tierLabelsCount: document.querySelectorAll(".character-trait-card-tier").length,
      hasModPreview: document.querySelectorAll(".character-trait-card-mods").length,
      hasCardCode: document.querySelectorAll(".character-trait-card code").length,
      iconBorderWidth: boxStyle?.borderTopWidth || "",
      iconBg: boxStyle?.backgroundColor || "",
      traitDetailsCount,
      scopeSummary,
      scopeCount: scopeButtons.length,
      scopeRowSpread,
      filterOverflow,
      scopeNoBorder,
      commandImgs,
      scopeTexts,
      scopeIconsLoaded,
    };
  });
  assert.equal(traitWall.cardCount, 127);
  assert.ok(traitWall.familyGroups >= 12, `expected >= 12 trait family groups, got ${traitWall.familyGroups}`);
  assert.equal(traitWall.tierLabelsCount, 0, "trait family cards must not render I/II/III tier labels");
  assert.equal(traitWall.hasModPreview, 0, "trait photo wall must not render modifier previews on cards");
  assert.equal(traitWall.hasCardCode, 0, "trait photo wall must only show icon and name");
  assert.equal(traitWall.iconBorderWidth, "0px", "trait card icon must have no border");
  assert.ok(traitWall.iconBg === "rgba(0, 0, 0, 0)" || traitWall.iconBg === "transparent", `trait card icon bg must be transparent, got ${traitWall.iconBg}`);
  assert.equal(traitWall.traitDetailsCount, 0, "trait filter sidebar must not render collapsible <details>");
  assert.equal(traitWall.scopeSummary, "修正适用身份", "trait scope filter header should be 修正适用身份");
  assert.equal(traitWall.scopeCount, 6, "trait scope filter must have 6 icon buttons");
  assert.ok(traitWall.scopeRowSpread >= 0 && traitWall.scopeRowSpread <= 4, `trait scope filter icons must sit on a single row, spread=${traitWall.scopeRowSpread}`);
  assert.ok(traitWall.filterOverflow <= 2, `trait filter sidebar must not overflow horizontally, overflow=${traitWall.filterOverflow}`);
  assert.equal(traitWall.scopeNoBorder, true, "trait scope filter icons must have no border box");
  assert.equal(traitWall.commandImgs.length, 2, "command scope filter must display both general and admiral icons");
  assert.ok(traitWall.commandImgs.some((s) => s.includes("general.webp")) && traitWall.commandImgs.some((s) => s.includes("admiral.webp")), "command icons must include general.webp and admiral.webp");
  assert.equal(traitWall.scopeIconsLoaded, true, "all trait scope filter icons must load");
  for (const label of ["作为角色", "作为指挥官", "作为统治者", "作为利益集团领袖", "作为鼓动者", "作为执行官"]) {
    assert.ok(traitWall.scopeTexts.includes(label), `missing official role scope label: ${label}`);
  }

  await page.evaluate(() => {
    document.querySelector('[data-character-trait-key="basic_offensive_planner"]').click();
  });
  await page.waitFor(() => Boolean(document.querySelector(".character-trait-detail h2")), "trait detail");
  const traitDetail = await page.evaluate(() => {
    const backBtn = document.querySelector(".character-back-button");
    const backRect = backBtn?.getBoundingClientRect();
    const wideLabel = backBtn?.querySelector(".character-trait-back-label-wide");
    const narrowLabel = backBtn?.querySelector(".character-trait-back-label-narrow");
    const visibleBackText = wideLabel && getComputedStyle(wideLabel).display !== "none"
      ? wideLabel.textContent?.trim()
      : narrowLabel?.textContent?.trim();
    return {
      hasModifiers: document.querySelectorAll(".character-trait-mod-group .pill").length > 0,
      hasWeight: Boolean(document.querySelector(".pdx-weight") || document.querySelector(".character-trait-scalar-weight")),
      hasChineseTech: (document.querySelector(".character-trait-detail .pdx-card")?.textContent || "").includes("拿破仑战术"),
      tierLinks: document.querySelectorAll(".character-trait-tier-switcher .character-trait-tier-link").length,
      brokenIcons: [...document.querySelectorAll("img")].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.getAttribute("src")),
      backWidth: backRect?.width || 0,
      backHeight: backRect?.height || 0,
      visibleBackText,
      filterTitle: document.querySelector("#characterFilters .character-filter-head strong")?.textContent?.trim() || "",
      compactTraitCount: document.querySelectorAll(".character-trait-compact-list [data-character-trait-key]").length,
      compactFamilyCount: document.querySelectorAll(".character-trait-compact-list .character-trait-list-family").length,
      subbarVisible: !document.querySelector("#characterSubbar")?.hidden,
    };
  });
  assert.equal(traitDetail.hasModifiers, true, "trait detail should show modifiers");
  assert.equal(traitDetail.hasWeight, true, "trait detail should show weight");
  assert.equal(traitDetail.hasChineseTech, true, "trait condition should localize napoleonic_warfare in Chinese");
  assert.equal(traitDetail.tierLinks, 3, "offensive planner chain must expose 3 tier switcher links");
  assert.ok(traitDetail.backWidth >= 90 && traitDetail.backHeight <= 46, `trait back button should be single-line, got ${traitDetail.backWidth}x${traitDetail.backHeight}`);
  assert.equal(traitDetail.visibleBackText, "返回图标墙", "desktop 3-column trait back button should read 返回图标墙");
  assert.equal(traitDetail.filterTitle, "特质筛选", "traits tab left sidebar title should read 特质筛选");
  assert.equal(traitDetail.compactTraitCount, 127, "middle column must show 127 traits in compact list");
  assert.ok(traitDetail.compactFamilyCount > 10, "middle column must group upgrade families");
  assert.equal(traitDetail.subbarVisible, true, "subbar must stay visible on 3-column trait detail");
  assert.deepEqual(traitDetail.brokenIcons, [], `broken trait icons: ${traitDetail.brokenIcons}`);

  // 键盘上下键在三栏特质列表中切换
  await page.evaluate(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
  });
  await page.waitFor(() => location.hash !== "#/character/traits/basic_offensive_planner" && Boolean(document.querySelector(".character-trait-detail h2")), "ArrowDown switches to next trait");
  await page.evaluate(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }));
  });
  await page.waitFor(() => location.hash === "#/character/traits/basic_offensive_planner", "ArrowUp switches back to basic_offensive_planner");

  // 从进阶条直接切换高阶特质后再返回特质照片墙
  await page.evaluate(() => {
    document.querySelector('.character-trait-tier-switcher a[href="#/character/traits/expert_offensive_planner"]').click();
  });
  await page.waitFor(() => location.hash === "#/character/traits/expert_offensive_planner" && Boolean(document.querySelector(".character-trait-detail h2")), "switch to tier 3 trait");

  // 点击“返回特质列表”必须回到特质照片墙而不是人物列表
  await page.evaluate(() => {
    document.querySelector("[data-character-detail-back='traits']").click();
  });
  await page.waitFor(() => location.hash === "#/character/traits" && !document.body.classList.contains("detail-page") && document.querySelectorAll(".character-trait-card").length === 127, "back to trait gallery");

  // 验证 direct 与 brave 特质的官方角色身份分组、战斗条件展开、正负面着色及长详情背景完整性（修复图 2 截断）
  await page.evaluate(() => {
    document.querySelector('[data-character-trait-key="direct"]').click();
  });
  await page.waitFor(() => location.hash === "#/character/traits/direct" && Boolean(document.querySelector(".character-trait-detail h2")), "direct trait detail");
  const directCheck = await page.evaluate(() => {
    const iconBox = document.querySelector(".character-trait-detail-icon");
    const boxStyle = iconBox ? getComputedStyle(iconBox) : null;
    const detailEl = document.querySelector(".detail");
    const detailStyle = detailEl ? getComputedStyle(detailEl) : null;
    const detailRect = detailEl?.getBoundingClientRect();
    const chromeHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--chrome-height")) || 0;
    const headers = [...document.querySelectorAll(".character-trait-mod-group h4")].map((el) => el.textContent.trim());
    const headingIcons = document.querySelectorAll(".character-trait-scope-heading-icon").length;
    const pillsText = [...document.querySelectorAll(".character-trait-mod-group .pill")].map((el) => el.textContent.trim()).join("|");
    return {
      detailIconBorder: boxStyle?.borderTopWidth || "",
      detailIconBg: boxStyle?.backgroundColor || "",
      detailOverflowY: detailStyle?.overflowY || "",
      detailHeight: detailRect?.height || 0,
      detailBottom: detailRect?.bottom || 0,
      chromeHeight,
      innerHeight: window.innerHeight,
      headers,
      headingIcons,
      pillsText,
      positiveCount: document.querySelectorAll(".character-trait-mod-group .pill.is-positive").length,
      negativeCount: document.querySelectorAll(".character-trait-mod-group .pill.is-negative").length,
      hasBattleCondKey: Boolean(document.querySelector('[data-battle-condition-key="battle_condition_aggressive_maneuver"]')),
    };
  });
  assert.equal(directCheck.detailIconBorder, "0px", "trait detail icon must have no border");
  assert.ok(directCheck.detailIconBg === "rgba(0, 0, 0, 0)" || directCheck.detailIconBg === "transparent", `trait detail icon bg must be transparent, got ${directCheck.detailIconBg}`);
  assert.ok(directCheck.detailOverflowY === "auto" || directCheck.detailOverflowY === "scroll", `detail pane must scroll internally to avoid background clip, got ${directCheck.detailOverflowY}`);
  assert.ok(
    directCheck.detailHeight >= directCheck.innerHeight - directCheck.chromeHeight - 36 && directCheck.detailBottom >= directCheck.innerHeight - 24,
    `detail background height should cover viewport below chrome, got height=${directCheck.detailHeight}, bottom=${directCheck.detailBottom}, chrome=${directCheck.chromeHeight}, innerHeight=${directCheck.innerHeight}`
  );
  assert.deepEqual(directCheck.headers, ["作为角色", "作为指挥官", "作为统治者", "作为利益集团领袖"]);
  assert.equal(directCheck.headingIcons, 5, "direct trait headers must show 5 role icons (1 character + 2 commander + 1 ruler + 1 IG leader)");
  assert.ok(directCheck.pillsText.includes("冒进机动概率 +100%"), `expected localized battle condition in direct trait, got ${directCheck.pillsText}`);
  assert.equal(directCheck.hasBattleCondKey, true, "battle condition pill must expose data-battle-condition-key");
  assert.ok(directCheck.positiveCount > 0 && directCheck.negativeCount > 0, `direct trait should have both positive and negative modifiers (${directCheck.positiveCount}/${directCheck.negativeCount})`);

  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/character/traits/brave`);
  await page.waitFor(() => location.hash === "#/character/traits/brave" && document.querySelectorAll(".character-trait-mod-group .pill").length > 0, "brave trait detail");
  const braveCheck = await page.evaluate(() => {
    const pills = [...document.querySelectorAll(".character-trait-mod-group .pill")].map((el) => ({
      text: el.textContent.trim(),
      positive: el.classList.contains("is-positive"),
      negative: el.classList.contains("is-negative"),
    }));
    return {
      moraleLoss: pills.find((p) => p.text.includes("士气损失")),
      shipVuln: pills.find((p) => p.text.includes("+25%")),
    };
  });
  assert.equal(braveCheck.moraleLoss?.positive, true, "morale loss -10% must be positive (green)");
  assert.equal(braveCheck.shipVuln?.negative, true, "ship vulnerability +25% must be negative (red)");

  // 5. 双向联动：国家独立人物 Tab、公司详情页历史高管、事件关联人物
  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/country/GBR?tab=characters`);
  await page.waitFor(() => document.querySelectorAll(".country-characters-group .character-mini-chip").length > 10, "GBR characters tab");
  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/company/company_john_cockerill`);
  await page.waitFor(() => Boolean(document.querySelector('.related-characters-section a[href="#/character/BEL_John_Cockerill"]')), "company executive backlink");

  // 6. 全局搜索命中人物与特质
  await page.evaluate(() => {
    document.querySelector("#globalSearchButton").click();
  });
  await page.waitFor(() => !document.querySelector("#globalSearchDialog")?.hidden, "global search dialog open");
  await page.evaluate(() => {
    const input = document.querySelector("#globalSearchDialogInput");
    input.value = "马克思";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitFor(() => [...document.querySelectorAll("#globalSearchDialogResults [data-global-dialog-result]")].some((el) => el.dataset.resultKind === "character"), "global search hits Marx");
  await page.evaluate(() => {
    const hit = [...document.querySelectorAll("#globalSearchDialogResults [data-global-dialog-result]")].find((el) => el.dataset.resultKind === "character");
    hit.click();
  });
  await page.waitFor(() => location.hash.includes("#/character/"), "global search navigates to character");

  // 7. 英文版切换检查
  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=en#/character/ARG_domingo_sarmiento`);
  await page.waitFor(() => document.documentElement.lang === "en" && Boolean(document.querySelector(".character-detail h2")), "EN detail");
  const enText = await page.evaluate(() => ({
    title: document.querySelector(".character-detail h2")?.textContent || "",
    dnaNote: document.querySelector(".character-dna-status")?.textContent || "",
  }));
  assert.match(enText.title, /Sarmiento/);
  assert.match(enText.dnaNote, /No fixed DNA/);

  // 8. 历史版本兼容：1.15.1 隐藏入口且路由回退
  await page.goto(`http://127.0.0.1:${mainPort}/index.html?version=1.15.1#/character`);
  await page.waitFor(() => typeof loadedDataVersion !== "undefined" && loadedDataVersion === "1.15.1" && typeof appBootReady !== "undefined" && appBootReady === true && document.body.dataset.view === "home", "1.15.1 redirects character route to home");
  const navHidden151 = await page.evaluate(() => ({
    main: document.querySelector('[data-nav-view="character"]')?.hidden,
    traitsSub: document.querySelector('[data-nav-route="/character/traits"]')?.hidden,
    namePoolsSub: document.querySelector('[data-nav-route="/character/name-pools"]')?.hidden,
  }));
  assert.equal(navHidden151.main, true, "1.15.1 should hide character nav");
  assert.equal(navHidden151.traitsSub, true, "1.15.1 should hide character traits subnav");
  assert.equal(navHidden151.namePoolsSub, true, "1.15.1 should hide name-pools subnav");

  // 9. VC 站验证
  await page.goto(`http://127.0.0.1:${vcPort}/index.html?lang=zh-Hans#/character`);
  await page.waitFor(() => {
    if (!/2[，,]?630|2630/.test(document.querySelector("#resultCount")?.textContent || "")) return false;
    if (document.querySelectorAll(".character-dense-card").length < 12) return false;
    const vcImgs = [...document.querySelectorAll('.character-dense-card [data-vc-change] img[src*="dlc_vc.png"]')];
    return vcImgs.length > 0 && vcImgs.every((img) => img.complete);
  }, "VC 2630 characters");
  const vcState = await page.evaluate(() => {
    const results = document.querySelector(".results");
    const vcImgs = [...document.querySelectorAll('.character-dense-card [data-vc-change] img[src*="dlc_vc.png"]')];
    return {
      hasVcAddedFilter: Boolean(document.querySelector('[data-char-vc-change="added"]')),
      hasDnaCheckbox: Boolean(document.querySelector("[data-char-only-dna]")),
      portraitCheckboxCount: document.querySelectorAll("[data-char-only-portrait]").length,
      cards: document.querySelectorAll(".character-dense-card").length,
      vcTextBadges: document.querySelectorAll(".character-dense-card .tag-vc").length,
      vcIcons: vcImgs.length,
      vcIconsLoaded: vcImgs.every((img) => img.complete && img.naturalWidth > 0),
      scrollHeight: results?.scrollHeight || 0,
      clientHeight: results?.clientHeight || 0,
    };
  });
  assert.equal(vcState.hasVcAddedFilter, true);
  assert.equal(vcState.hasDnaCheckbox, true);
  assert.equal(vcState.portraitCheckboxCount, 0);
  assert.ok(vcState.cards >= 12 && vcState.cards <= 36, `VC expected 12..36 cards, got ${vcState.cards}`);
  assert.equal(vcState.vcTextBadges, 0, "VC character cards should use dlc_vc.png instead of text .tag-vc badges");
  assert.ok(vcState.vcIcons > 0, "VC character cards must display dlc_vc.png icon");
  assert.equal(vcState.vcIconsLoaded, true, "all VC dlc_vc.png icons must load cleanly");
  assert.ok(vcState.scrollHeight <= vcState.clientHeight + 2, `VC list should have no vertical scrollbar (${vcState.scrollHeight} vs ${vcState.clientHeight})`);

  await page.goto(`http://127.0.0.1:${vcPort}/index.html?lang=zh-Hans#/character/traits`);
  await page.waitFor(() => {
    if (!/139/.test(document.querySelector("#resultCount")?.textContent || "")) return false;
    if (document.querySelectorAll(".character-trait-card").length !== 139) return false;
    const vcImgs = [...document.querySelectorAll('.character-trait-card [data-vc-change] img[src*="dlc_vc.png"]')];
    return vcImgs.length > 0 && vcImgs.every((img) => img.complete);
  }, "VC 139 traits");
  const vcTraitState = await page.evaluate(() => {
    const vcImgs = [...document.querySelectorAll('.character-trait-card [data-vc-change] img[src*="dlc_vc.png"]')];
    return {
      vcTextBadges: document.querySelectorAll(".character-trait-card .tag-vc").length,
      vcIcons: vcImgs.length,
      vcIconsLoaded: vcImgs.every((img) => img.complete && img.naturalWidth > 0),
    };
  });
  assert.equal(vcTraitState.vcTextBadges, 0, "VC trait cards must not render overlapping text .tag-vc pills");
  assert.ok(vcTraitState.vcIcons > 0, "VC trait cards must show dlc_vc.png icons");
  assert.equal(vcTraitState.vcIconsLoaded, true, "VC trait dlc_vc.png icons must load cleanly");

  // 9a-2. VC 英文版筛选 Added in VC 12 项特质全部为正式英文译名，无小写裸键名
  await page.goto(`http://127.0.0.1:${vcPort}/index.html?lang=en#/character/traits`);
  await page.waitFor(() => document.documentElement.lang === "en" && document.querySelectorAll(".character-trait-card").length === 139, "VC EN 139 traits");
  await page.evaluate(() => {
    document.querySelector('[data-char-vc-change="added"]')?.click();
  });
  await page.waitFor(() => document.querySelectorAll(".character-trait-card").length === 12, "VC EN 12 added traits");
  const vcEnAddedTraits = await page.evaluate(() => (
    [...document.querySelectorAll(".character-trait-card")].map((el) => ({
      key: el.dataset.characterTraitKey || "",
      name: el.querySelector(".character-trait-card-name")?.textContent?.trim() || "",
    }))
  ));
  assert.equal(vcEnAddedTraits.length, 12);
  const vcEnByKey = new Map(vcEnAddedTraits.map((item) => [item.key, item.name]));
  assert.equal(vcEnByKey.get("special_ottoman_fatih"), "Fatih");
  assert.equal(vcEnByKey.get("special_prince_governor"), "Son of Osman");
  assert.equal(vcEnByKey.get("special_yellow_flood_leader"), "Hero of Flood Control");
  for (const item of vcEnAddedTraits) {
    assert.notEqual(item.name, item.key.replaceAll("_", " "), `VC EN trait ${item.key} fell back to raw key: ${item.name}`);
  }

  // 9a-3. 主站与 VC 站直接冷启动访问 #/character（含英文模式）均能稳定渲染
  for (const coldUrl of [
    `http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/character`,
    `http://127.0.0.1:${mainPort}/index.html?lang=en#/character`,
    `http://127.0.0.1:${vcPort}/index.html?lang=zh-Hans#/character`,
    `http://127.0.0.1:${vcPort}/index.html?lang=en#/character`,
  ]) {
    const coldPage = await chrome.openPage({ width: 1440, height: 960 });
    await coldPage.goto(coldUrl);
    await coldPage.waitFor(() => (
      typeof appBootReady !== "undefined"
      && appBootReady === true
      && document.querySelectorAll(".character-dense-card").length >= 12
    ), `cold start render for ${coldUrl}`);
    const coldCheck = await coldPage.evaluate(() => ({
      cards: document.querySelectorAll(".character-dense-card").length,
      resultCount: document.querySelector("#resultCount")?.textContent || "",
    }));
    assert.ok(coldCheck.cards >= 12, `cold start ${coldUrl} rendered ${coldCheck.cards} cards`);
    assert.doesNotMatch(coldCheck.resultCount, /^0\b/, `cold start ${coldUrl} stuck at 0 count: ${coldCheck.resultCount}`);
    assert.deepEqual(coldPage.errors, [], `cold start ${coldUrl} page errors: ${coldPage.errors.join("; ")}`);
    coldPage.close();
  }

  // 9b. VC 独有角色（西乡隆盛）有图双栏详情与无断图校验，及原版/VC 东亚勘误人物姓名校验
  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/character/agitator_saigo_takamori`);
  await page.waitFor(() => Boolean(document.querySelector(".character-detail h2")?.textContent?.includes("西乡隆盛")), "vanilla agitator Saigo name fixed");
  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/character/JAP_ii_naonori`);
  await page.waitFor(() => Boolean(document.querySelector(".character-detail h2")?.textContent?.includes("井伊直宪")), "vanilla Ii Naonori name fixed");

  await page.goto(`http://127.0.0.1:${vcPort}/index.html?lang=zh-Hans#/character/JAP_ito_hirobumi`);
  await page.waitFor(() => Boolean(document.querySelector(".character-detail h2")?.textContent?.includes("伊藤博文")), "VC Ito Hirobumi name fixed");
  await page.goto(`http://127.0.0.1:${vcPort}/index.html?lang=zh-Hans#/character/jap_general_masatake`);
  await page.waitFor(() => Boolean(document.querySelector(".character-detail h2")?.textContent?.includes("寺内正毅")), "VC Terauchi Masatake name fixed");

  await page.goto(`http://127.0.0.1:${vcPort}/index.html?lang=zh-Hans#/character/JAP_joi_saigo_takamori`);
  await page.waitFor(() => Boolean(document.querySelector(".character-detail-portrait img")?.complete && document.querySelector(".character-detail-portrait img")?.naturalWidth > 0), "VC Saigo Takamori portrait");
  const vcSaigo = await page.evaluate(() => ({
    hasPortraitHero: Boolean(document.querySelector(".character-detail-hero.has-portrait")),
    src: document.querySelector(".character-detail-portrait img")?.getAttribute("src") || "",
    naturalWidth: document.querySelector(".character-detail-portrait img")?.naturalWidth || 0,
  }));
  assert.equal(vcSaigo.hasPortraitHero, true);
  assert.match(vcSaigo.src, /ecchi_dna_agitator_saigo_takamori\.webp/);
  assert.equal(vcSaigo.naturalWidth, 640);

  // 10. 跨看板侧栏隔离回归断言：进入其他看板时 #characterFilters 必须保持隐藏且宽度为 0，且不得遮挡对应看板侧栏
  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/event`);
  await page.waitFor(() => document.body.dataset.view === "event" && Boolean(document.querySelector("#eventFilters")), "switch to event view");
  const eventSidebarState = await page.evaluate(() => {
    const cf = document.querySelector("#characterFilters");
    const ef = document.querySelector("#eventFilters");
    return {
      cfHidden: Boolean(cf?.hidden),
      cfDisplay: cf ? getComputedStyle(cf).display : "",
      cfWidth: cf ? cf.getBoundingClientRect().width : -1,
      efHidden: Boolean(ef?.hidden),
      efDisplay: ef ? getComputedStyle(ef).display : "",
      efWidth: ef ? ef.getBoundingClientRect().width : -1,
    };
  });
  assert.equal(eventSidebarState.cfHidden, true, "event view must keep #characterFilters hidden");
  assert.equal(eventSidebarState.cfDisplay, "none", "event view must keep #characterFilters display:none");
  assert.equal(eventSidebarState.cfWidth, 0, "event view must keep #characterFilters width 0");
  assert.equal(eventSidebarState.efHidden, false, "event view must show #eventFilters");
  assert.notEqual(eventSidebarState.efDisplay, "none", "event view must keep #eventFilters visible");
  assert.ok(eventSidebarState.efWidth > 100, `event view #eventFilters width should > 100, got ${eventSidebarState.efWidth}`);

  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/journal`);
  await page.waitFor(() => document.body.dataset.view === "journal" && Boolean(document.querySelector("#journalFilters")), "switch to journal view");
  const journalSidebarState = await page.evaluate(() => {
    const cf = document.querySelector("#characterFilters");
    const jf = document.querySelector("#journalFilters");
    return {
      cfHidden: Boolean(cf?.hidden),
      cfDisplay: cf ? getComputedStyle(cf).display : "",
      cfWidth: cf ? cf.getBoundingClientRect().width : -1,
      jfHidden: Boolean(jf?.hidden),
      jfDisplay: jf ? getComputedStyle(jf).display : "",
      jfWidth: jf ? jf.getBoundingClientRect().width : -1,
    };
  });
  assert.equal(journalSidebarState.cfHidden, true, "journal view must keep #characterFilters hidden");
  assert.equal(journalSidebarState.cfDisplay, "none", "journal view must keep #characterFilters display:none");
  assert.equal(journalSidebarState.cfWidth, 0, "journal view must keep #characterFilters width 0");
  assert.equal(journalSidebarState.jfHidden, false, "journal view must show #journalFilters");
  assert.notEqual(journalSidebarState.jfDisplay, "none", "journal view must keep #journalFilters visible");
  assert.ok(journalSidebarState.jfWidth > 100, `journal view #journalFilters width should > 100, got ${journalSidebarState.jfWidth}`);

  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/decision`);
  await page.waitFor(() => document.body.dataset.view === "decision" && Boolean(document.querySelector("#decisionFilters")), "switch to decision view");
  const decisionSidebarState = await page.evaluate(() => {
    const cf = document.querySelector("#characterFilters");
    const df = document.querySelector("#decisionFilters");
    return {
      cfHidden: Boolean(cf?.hidden),
      cfDisplay: cf ? getComputedStyle(cf).display : "",
      cfWidth: cf ? cf.getBoundingClientRect().width : -1,
      dfHidden: Boolean(df?.hidden),
      dfDisplay: df ? getComputedStyle(df).display : "",
      dfWidth: df ? df.getBoundingClientRect().width : -1,
    };
  });
  assert.equal(decisionSidebarState.cfHidden, true, "decision view must keep #characterFilters hidden");
  assert.equal(decisionSidebarState.cfDisplay, "none", "decision view must keep #characterFilters display:none");
  assert.equal(decisionSidebarState.cfWidth, 0, "decision view must keep #characterFilters width 0");
  assert.equal(decisionSidebarState.dfHidden, false, "decision view must show #decisionFilters");
  assert.notEqual(decisionSidebarState.dfDisplay, "none", "decision view must keep #decisionFilters visible");
  assert.ok(decisionSidebarState.dfWidth > 100, `decision view #decisionFilters width should > 100, got ${decisionSidebarState.dfWidth}`);

  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/country`);
  await page.waitFor(() => document.body.dataset.view === "country", "switch to country view");
  const countrySidebarState = await page.evaluate(() => {
    const cf = document.querySelector("#characterFilters");
    const subbar = document.querySelector("#characterSubbar");
    return {
      cfHidden: Boolean(cf?.hidden),
      cfDisplay: cf ? getComputedStyle(cf).display : "",
      cfWidth: cf ? cf.getBoundingClientRect().width : -1,
      subbarHidden: Boolean(subbar?.hidden),
    };
  });
  assert.equal(countrySidebarState.cfHidden, true, "country view must keep #characterFilters hidden");
  assert.equal(countrySidebarState.cfDisplay, "none", "country view must keep #characterFilters display:none");
  assert.equal(countrySidebarState.cfWidth, 0, "country view must keep #characterFilters width 0");
  assert.equal(countrySidebarState.subbarHidden, true, "country view must keep #characterSubbar hidden");

  // 11. 顶栏缩进子入口、姓名池子板块与法律修正案子板块验证
  await page.goto(`http://127.0.0.1:${mainPort}/index.html?lang=zh-Hans#/home`);
  await page.waitFor(() => document.body.dataset.view === "home" && typeof appBootReady !== "undefined" && appBootReady === true, "home ready for subnav test");
  const subnavInfo = await page.evaluate(() => {
    const items = [...document.querySelectorAll(".topbar-nav .topbar-nav-subitem[data-nav-route]")];
    return items.map((el) => ({
      route: el.dataset.navRoute,
      text: el.textContent.trim(),
      hasImg: Boolean(el.querySelector("img")),
      isSubitem: el.classList.contains("topbar-nav-subitem"),
    }));
  });
  assert.equal(subnavInfo.length, 5, "topbar should expose 5 indented sub-board entries");
  assert.equal(subnavInfo.every((x) => !x.hasImg && x.isSubitem), true, "topbar sub-board entries must be text-only .topbar-nav-subitem");
  assert.deepEqual(subnavInfo.map((x) => x.route), [
    "/law/amendments",
    "/character/traits",
    "/character/name-pools",
    "/goods/needs/substitutes",
    "/goods/needs/wealth",
  ]);

  await page.evaluate(() => {
    document.querySelector('.topbar-nav [data-nav-route="/character/name-pools"]')?.click();
  });
  await page.waitFor(() => location.hash === "#/character/name-pools" && document.querySelectorAll(".name-pool-card").length === 322, "navigate to name-pools board");
  const namePoolState = await page.evaluate(() => ({
    tabSelected: document.querySelector('[data-character-tab="name-pools"]')?.getAttribute("aria-selected"),
    navCurrent: document.querySelector('.topbar-nav [data-nav-route="/character/name-pools"]')?.getAttribute("aria-current"),
    parentCurrent: document.querySelector('.topbar-nav [data-nav-view="character"]')?.getAttribute("aria-current"),
    cfDisplay: getComputedStyle(document.querySelector("#characterFilters")).display,
    cards: document.querySelectorAll(".name-pool-card").length,
  }));
  assert.equal(namePoolState.tabSelected, "true");
  assert.equal(namePoolState.navCurrent, "true");
  assert.equal(namePoolState.parentCurrent, "false");
  assert.equal(namePoolState.cfDisplay, "none");
  assert.equal(namePoolState.cards, 322);

  await page.evaluate(() => {
    document.querySelector('[data-character-tab="characters"]')?.click();
  });
  await page.waitFor(() => location.hash === "#/character" && document.querySelectorAll(".character-dense-card").length >= 12, "back to characters from name-pools board");

  await page.evaluate(() => {
    document.querySelector('.topbar-nav [data-nav-route="/law/amendments"]')?.click();
  });
  await page.waitFor(() => location.hash === "#/law/amendments" && document.querySelectorAll("[data-law-amendment-item]").length > 0, "navigate to law amendments board");
  const lawAmendState = await page.evaluate(() => ({
    tabSelected: document.querySelector('[data-law-tab="amendments"]')?.getAttribute("aria-selected"),
    navCurrent: document.querySelector('.topbar-nav [data-nav-route="/law/amendments"]')?.getAttribute("aria-current"),
    parentCurrent: document.querySelector('.topbar-nav [data-nav-view="law"]')?.getAttribute("aria-current"),
    amendmentCount: document.querySelectorAll("[data-law-amendment-item]").length,
  }));
  assert.equal(lawAmendState.tabSelected, "true");
  assert.equal(lawAmendState.navCurrent, "true");
  assert.equal(lawAmendState.parentCurrent, "false");
  assert.ok(lawAmendState.amendmentCount > 0, "law amendments board should render amendment items");

  await page.evaluate(() => {
    document.querySelector('[data-law-tab="laws"]')?.click();
  });
  await page.waitFor(() => location.hash === "#/law" && document.querySelectorAll(".law-row").length > 0, "back to law list from amendments board");

  assert.deepEqual(page.errors, [], `runtime page errors: ${page.errors.join("; ")}`);
  page.close();
  console.log("character_board_browser: ok");
} finally {
  chrome.kill();
  mainSrv.kill();
  vcSrv.kill();
  await sleep(200);
}

async function waitServer(url) {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* wait */ }
    await sleep(150);
  }
  throw new Error(`timeout waiting for ${url}`);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}
