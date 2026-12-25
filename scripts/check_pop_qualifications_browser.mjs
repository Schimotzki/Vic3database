import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const mainBaseUrl = process.argv[2] || "http://127.0.0.1:4960/index.html";
const vcBaseUrl = process.argv[3] || "http://127.0.0.1:4961/index.html";
const chromePath = process.env.VC_CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const debugPort = 9244;

const chrome = spawn(chromePath, [
  `--remote-debugging-port=${debugPort}`,
  "--headless=new",
  "--disable-gpu",
  "--no-first-run",
  "--no-default-browser-check",
  "about:blank",
], { stdio: "ignore", windowsHide: true });

try {
  const page = await openPage({ width: 1680, height: 1050 });
  await checkHomeAndTopbar(page);
  await checkProfessionsMasterDetail(page);
  await checkCalculatorTab(page);
  await checkModifiersMasterDetail(page);
  await checkLegacyRedirectsAndGoodsNeeds(page);
  await checkGlobalSearchDirectPopRoutes(page);
  await checkEnglishUi(page);
  await checkVcSite(page);
  assert.deepEqual(page.problems, [], `desktop qualifications raised browser errors: ${JSON.stringify(page.problems)}`);
  await page.close();

  const narrow = await openPage({ width: 390, height: 844 });
  await narrow.goto(routeUrl(mainBaseUrl, "zh-Hans", "qualifications/professions"));
  await narrow.waitFor(() => document.querySelectorAll(".pop-qual-list-item").length === 15, "narrow professions list");
  const narrowMetrics = await narrow.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    resultsTop: document.querySelector(".results")?.getBoundingClientRect().top || 0,
    topbarBottom: document.querySelector(".topbar")?.getBoundingClientRect().bottom || 0,
  }));
  assert(narrowMetrics.scrollWidth <= narrowMetrics.clientWidth + 1, `narrow pop page horizontal overflow: ${JSON.stringify(narrowMetrics)}`);
  assert(narrowMetrics.resultsTop <= narrowMetrics.topbarBottom + 24, `narrow pop page blank gap: ${JSON.stringify(narrowMetrics)}`);

  await narrow.click('[data-pop-panel="calculator"]');
  await narrow.waitFor(() => document.querySelectorAll("[data-pop-calc-result]").length === 11, "narrow calculator tab");
  const narrowCalcMetrics = await narrow.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert(narrowCalcMetrics.scrollWidth <= narrowCalcMetrics.clientWidth + 1, `narrow calculator overflow: ${JSON.stringify(narrowCalcMetrics)}`);

  await narrow.click('[data-pop-panel="modifiers"]');
  await narrow.waitFor(() => document.querySelectorAll("[data-pop-mod-select]").length >= 25 && Boolean(document.querySelector(".pop-qual-mod-detail-row")), "narrow modifiers master-detail tab");
  const narrowModMetrics = await narrow.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert(narrowModMetrics.scrollWidth <= narrowModMetrics.clientWidth + 1, `narrow modifiers overflow: ${JSON.stringify(narrowModMetrics)}`);
  assert.deepEqual(narrow.problems, [], `narrow qualifications raised browser errors: ${JSON.stringify(narrow.problems)}`);
  await narrow.close();

  console.log(JSON.stringify({
    pop_qualifications_browser: "ok",
    main: mainBaseUrl,
    vc: vcBaseUrl,
    verified: [
      "home-card",
      "topbar-society-qual-nav-trimmed",
      "economy-goods-needs-nav",
      "subtab-professions-master-detail",
      "font-size-baseline",
      "pdx-3views",
      "subtab-calculator-presets-eta-sort",
      "subtab-modifiers-master-detail",
      "modifier-to-calculator-link",
      "legacy-pop-redirects",
      "english-i18n",
      "vc-modifiers",
      "mobile-390-all-tabs",
      "ime-chinese-composition",
      "source-flag-sync-and-acc60-hint",
      "religion-filter-and-share-url",
      "global-search-subtab-direct-links",
    ],
  }, null, 2));
} finally {
  chrome.kill();
}

async function checkHomeAndTopbar(page) {
  await page.goto(routeUrl(mainBaseUrl, "zh-Hans", "home"));
  await page.waitFor(() => Boolean(document.querySelector('[data-home-view="pop"]')), "home qualifications card");
  const homeInfo = await page.evaluate(() => {
    const card = document.querySelector('[data-home-view="pop"]');
    const img = card?.querySelector("img");
    const societyLinks = [...document.querySelectorAll('[data-nav-group="society"] .topbar-nav-popover button')].map((b) => [
      b.dataset.navView || b.dataset.navRoute,
      b.textContent.trim(),
    ]);
    const economyLinks = [...document.querySelectorAll('[data-nav-group="economy"] .topbar-nav-popover button')].map((b) => (
      b.dataset.navView || b.dataset.navRoute
    ));
    return {
      homeCardTitle: card?.querySelector("strong")?.textContent.trim() || "",
      brokenHomeImgs: [...document.querySelectorAll(".home-entry img")].filter((i) => i.complete && i.naturalWidth === 0).length,
      imgReady: Boolean(img && img.complete && img.naturalWidth > 0),
      societyLinks,
      economyHasSubstitutes: economyLinks.includes("/goods/needs/substitutes"),
      economyHasWealth: economyLinks.includes("/goods/needs/wealth"),
    };
  });
  assert.equal(homeInfo.brokenHomeImgs, 0, "home entry icons must load without broken images");
  assert.equal(homeInfo.imgReady, true, "home qualifications card icon must load");
  assert.equal(homeInfo.homeCardTitle, "资质");
  assert(homeInfo.societyLinks.some(([id, txt]) => id === "pop" && txt === "资质"), "society dropdown must include qualifications board");
  assert.equal(homeInfo.societyLinks.some(([id]) => id === "/qualifications/professions"), false, "topbar must not duplicate default professions subtab");
  assert(homeInfo.societyLinks.some(([id]) => id === "/qualifications/calculator"), "society dropdown must include calculator subtab");
  assert(homeInfo.societyLinks.some(([id]) => id === "/qualifications/modifiers"), "society dropdown must include modifiers subtab");
  assert.equal(homeInfo.economyHasSubstitutes && homeInfo.economyHasWealth, true, "economy dropdown must retain goods needs subroutes");

  await page.click('[data-home-view="pop"]');
  await page.waitFor(() => document.body.dataset.view === "pop" && document.querySelectorAll(".pop-qual-list-item").length === 15, "navigate to qualifications professions from home");
  const meta = await page.evaluate(() => ({
    hash: location.hash,
    title: document.title,
    tabs: [...document.querySelectorAll("[data-pop-panel]")].map((b) => [b.dataset.popPanel, b.querySelector("span")?.textContent.trim() || ""]),
  }));
  assert.equal(meta.hash, "#/qualifications/professions");
  assert.equal(meta.title, "资质 - Vic3database");
  assert.deepEqual(meta.tabs, [
    ["professions", "职业资质"],
    ["calculator", "资质计算器"],
    ["modifiers", "修正来源"],
  ]);
}

async function checkProfessionsMasterDetail(page) {
  // Verify IME composition guard on profession search input
  const profImeAudit = await page.evaluate(() => {
    const input = document.querySelector("[data-pop-qual-search]");
    if (!input) return null;
    input.focus();
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "" }));
    input.value = "xue";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const sameDuringComp = document.querySelector("[data-pop-qual-search]") === input;
    const countDuringComp = document.querySelectorAll(".pop-qual-list-item").length;
    input.value = "学者";
    input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "学者" }));
    const countAfterComp = document.querySelectorAll(".pop-qual-list-item").length;
    const matchedAcademics = Boolean(document.querySelector('[data-pop-select="academics"]'));
    const restoredInput = document.querySelector("[data-pop-qual-search]");
    if (restoredInput) {
      restoredInput.value = "";
      restoredInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return { sameDuringComp, countDuringComp, countAfterComp, matchedAcademics };
  });
  assert.equal(profImeAudit?.sameDuringComp, true, "profession search input must not rebuild DOM during IME composition");
  assert.equal(profImeAudit?.countDuringComp, 15, "profession list must wait until compositionend before filtering");
  assert(profImeAudit?.countAfterComp >= 1 && profImeAudit?.countAfterComp < 15 && profImeAudit?.matchedAcademics, `expected Chinese IME search for '学者' to match academics: ${JSON.stringify(profImeAudit)}`);

  await page.click('[data-pop-strata-filter="upper"]');
  await page.waitFor(() => document.querySelectorAll(".pop-qual-list-item").length === 2, "filter upper strata (2 items)");
  await page.click('[data-pop-strata-filter="all"]');
  await page.waitFor(() => document.querySelectorAll(".pop-qual-list-item").length === 15, "reset strata filter");

  await page.click('[data-pop-select="academics"]');
  await page.waitFor(() => location.hash === "#/qualifications/professions/academics" && document.querySelector(".pop-qual-detail-key")?.textContent.trim() === "academics", "select academics detail");
  await page.waitFor(() => Boolean(document.querySelector(".pop-qual-detail-pane .pdx-card")), "academics Pdx interpreter card");
  await page.click('.pop-qual-detail-pane [data-pdx-view="annotated"]');
  assert.equal(await page.evaluate(() => document.querySelector(".pop-qual-detail-pane .pdx-card")?.getAttribute("data-pdx-view")), "annotated");
  await page.click('.pop-qual-detail-pane [data-pdx-view="raw"]');
  assert.equal(await page.evaluate(() => document.querySelector(".pop-qual-detail-pane .pdx-card")?.getAttribute("data-pdx-view")), "raw");
  await page.click('.pop-qual-detail-pane [data-pdx-view="plain"]');

  const detailCheck = await page.evaluate(() => {
    const list = document.querySelector(".pop-qual-list");
    const items = [...document.querySelectorAll(".pop-qual-list-item")];
    const overflowItems = items.filter((item) => {
      const r = item.getBoundingClientRect();
      const badge = item.querySelector(".pop-qual-list-badges");
      const br = badge?.getBoundingClientRect();
      const copy = item.querySelector(".pop-qual-list-copy");
      const cr = copy?.getBoundingClientRect();
      return (
        item.scrollHeight > item.clientHeight + 2
        || (br && (br.bottom > r.bottom + 1 || br.top < r.top - 1))
        || (cr && (cr.bottom > r.bottom + 1 || cr.top < r.top - 1))
      );
    }).length;
    const pdxLabel = document.querySelector(".pop-qual-detail-pane .pdx-row-label");
    const subnavRail = document.querySelector(".pop-qual-shell > .v3-subnav-rail");
    const firstTab = subnavRail?.querySelector(".v3-subnav-tab");
    const defineBar = document.querySelector(".pop-qual-define-bar");
    const listPane = document.querySelector(".pop-qual-list-pane");
    return {
      brokenImages: [...document.querySelectorAll(".pop-qual-shell img")].filter((i) => i.complete && i.naturalWidth === 0).length,
      relatedRows: document.querySelectorAll(".pop-qual-detail-pane .pop-qual-related-row").length,
      listFont: parseFloat(getComputedStyle(document.querySelector(".pop-qual-list-copy strong")).fontSize),
      descFont: parseFloat(getComputedStyle(document.querySelector(".pop-qual-official-desc")).fontSize),
      listOverflowY: getComputedStyle(list).overflowY,
      listCanScroll: Boolean(list && list.scrollHeight > list.clientHeight + 2),
      overflowItems,
      pdxLabelText: pdxLabel?.textContent.trim() || "",
      pdxLabelOverflow: pdxLabel ? pdxLabel.scrollWidth > pdxLabel.clientWidth + 1 : false,
      detailOverflowY: getComputedStyle(document.querySelector(".pop-qual-detail-pane")).overflowY,
      shellText: document.querySelector(".pop-qual-shell")?.innerText || "",
      subnavBg: subnavRail ? getComputedStyle(subnavRail).backgroundColor : "",
      subnavPadLeft: subnavRail ? getComputedStyle(subnavRail).paddingLeft : "",
      subnavAlignDiff: firstTab && defineBar ? Math.abs(firstTab.getBoundingClientRect().left - defineBar.getBoundingClientRect().left) : 999,
      listPaneWidth: listPane ? listPane.getBoundingClientRect().width : 0,
    };
  });
  assert.equal(detailCheck.brokenImages, 0, "professions tab must have 0 broken images");
  assert(detailCheck.relatedRows >= 1, "profession detail must show compact related modifiers list");
  assert(detailCheck.listFont >= 14, `expected readable list font >= 14px, got ${detailCheck.listFont}`);
  assert(detailCheck.descFont >= 15, `expected readable desc font >= 15px, got ${detailCheck.descFont}`);
  assert.equal(detailCheck.listOverflowY, "auto", "professions left list must scroll independently");
  assert.equal(detailCheck.overflowItems, 0, `list items must not clip or overflow: ${JSON.stringify(detailCheck)}`);
  assert.equal(detailCheck.listCanScroll, true, "professions list must remain scrollable");
  assert.equal(detailCheck.pdxLabelText, "资质公式", `expected 4-char script label, got ${detailCheck.pdxLabelText}`);
  assert.equal(detailCheck.pdxLabelOverflow, false, "pdx-row-label must not truncate");
  assert.equal(detailCheck.detailOverflowY, "auto", "professions right detail must scroll independently");
  assert.equal(detailCheck.subnavBg, "rgba(0, 0, 0, 0)", `subnav rail background must be transparent like goods subnav, got ${detailCheck.subnavBg}`);
  assert.equal(detailCheck.subnavPadLeft, "0px", `subnav rail left padding must be 0px, got ${detailCheck.subnavPadLeft}`);
  assert(detailCheck.subnavAlignDiff <= 2, `subnav first tab must align left with body content, diff=${detailCheck.subnavAlignDiff}`);
  assert(detailCheck.listPaneWidth >= 440 && detailCheck.listPaneWidth <= 540, `expected balanced 1680px list pane width (440-540), got ${detailCheck.listPaneWidth}`);
  assert.doesNotMatch(detailCheck.shellText, /彻底分离|农民征召|武士种姓/);

  // Test inline expand/collapse of related modifiers in Tab 1 (stays on professions tab)
  const firstModId = await page.evaluate(() => document.querySelector("[data-pop-toggle-related-mod]")?.dataset.popToggleRelatedMod || "");
  assert(firstModId, "must find a related modifier toggle button");
  await page.click(`[data-pop-toggle-related-mod="${firstModId}"]`);
  await page.waitFor(() => Boolean(document.querySelector(".pop-qual-related-card.is-expanded .pop-qual-related-body .pop-qual-mod-detail-row")), "inline expand related modifier body");
  assert(await page.evaluate(() => location.hash.startsWith("#/qualifications/professions/")), "expanding related modifier must keep user on professions tab");
  await page.click(`[data-pop-toggle-related-mod="${firstModId}"]`);
  await page.waitFor(() => !document.querySelector(".pop-qual-related-card.is-expanded .pop-qual-related-body"), "collapse related modifier body");
  // Re-expand and test Jump-to-Modifiers link inside expanded body
  await page.click(`[data-pop-toggle-related-mod="${firstModId}"]`);
  await page.waitFor(() => Boolean(document.querySelector(".pop-qual-related-card.is-expanded [data-pop-jump-mod]")), "expanded card must expose jump to modifiers button");

  await page.click('[data-pop-select="laborers"]');
  await page.waitFor(() => document.querySelector(".pop-qual-detail-key")?.textContent.trim() === "laborers" && Boolean(document.querySelector(".pop-qual-always-explain")), "select always-hire laborers");

  // Re-select academics and jump from expanded related card to Tab 3 modifier detail
  await page.click('[data-pop-select="academics"]');
  await page.waitFor(() => document.querySelector(".pop-qual-detail-key")?.textContent.trim() === "academics" && Boolean(document.querySelector("[data-pop-toggle-related-mod]")), "reselect academics");
  const modJumpExists = await page.evaluate(() => Boolean(document.querySelector("[data-pop-jump-mod]")));
  if (!modJumpExists) {
    await page.click("[data-pop-toggle-related-mod]");
    await page.waitFor(() => Boolean(document.querySelector("[data-pop-jump-mod]")), "wait for jump button inside expanded modifier");
  }
  await page.click("[data-pop-jump-mod]");
  await page.waitFor(() => location.hash.startsWith("#/qualifications/modifiers/") && Boolean(document.querySelector(".pop-qual-mod-detail-row")), "jump from related modifier to modifiers master-detail");

  // Return to academics and click "Simulate in Calculator"
  await page.goto(routeUrl(mainBaseUrl, "zh-Hans", "qualifications/professions/academics"));
  await page.waitFor(() => document.querySelector(".pop-qual-detail-key")?.textContent.trim() === "academics", "load academics route");
  await page.click('[data-pop-try-calc="academics"]');
  await page.waitFor(() => location.hash === "#/qualifications/calculator" && document.querySelectorAll("[data-pop-calc-result]").length === 11, "jump to calculator tab");
  assert.equal(await page.evaluate(() => document.querySelector('[data-pop-calc-result="academics"]')?.classList.contains("is-focused-target")), true, "calculator must highlight focused target profession");
}

async function checkCalculatorTab(page) {
  assert.equal(await page.evaluate(() => document.title), "资质 - Vic3database");
  // Verify scenario preset + condition icons + official names + sort + combined acceptance + ETA
  await page.waitFor(() => {
    const imgs = [...document.querySelectorAll(".pop-qual-cond-btn img")];
    return imgs.length === 6 && imgs.every((i) => i.complete && i.naturalWidth > 0);
  }, "calculator law/special condition icons loaded");
  const condMeta = await page.evaluate(() => ({
    count: document.querySelectorAll(".pop-qual-cond-btn").length,
    descCount: document.querySelectorAll(".pop-qual-cond-btn small").length,
    text: document.querySelector(".pop-qual-shell")?.innerText || "",
  }));
  assert.equal(condMeta.count, 6);
  assert.equal(condMeta.descCount, 6);
  assert.doesNotMatch(condMeta.text, /彻底分离|农民征召|武士种姓/);

  await page.click('[data-pop-calc-preset="serfPeasant"]');
  await page.waitFor(() => document.querySelector('[data-pop-calc-flag="isSerfdomPeasant"]')?.getAttribute("aria-pressed") === "true", "apply serf peasant preset");
  // Switching source away from peasants must clear/deactivate isSerfdomPeasant; clicking isSerfdomPeasant must auto-switch back to peasants
  await page.click('[data-pop-calc-source="clerks"]');
  await page.waitFor(() => {
    const serfBtn = document.querySelector('[data-pop-calc-flag="isSerfdomPeasant"]');
    return Boolean(serfBtn && serfBtn.getAttribute("aria-pressed") === "false" && serfBtn.classList.contains("is-conditional-inactive"));
  }, "non-peasant source deactivates serfdom peasant condition");
  await page.click('[data-pop-calc-flag="isSerfdomPeasant"]');
  await page.waitFor(() => (
    document.querySelector('[data-pop-calc-source="peasants"]')?.getAttribute("aria-pressed") === "true"
    && document.querySelector('[data-pop-calc-flag="isSerfdomPeasant"]')?.getAttribute("aria-pressed") === "true"
  ), "enabling serfdom peasant switches source pop back to peasants");

  // Switching to deployedWar auto-switches source to soldiers
  await page.click('[data-pop-calc-flag="deployedWar"]');
  await page.waitFor(() => (
    document.querySelector('[data-pop-calc-source="soldiers"]')?.getAttribute("aria-pressed") === "true"
    && document.querySelector('[data-pop-calc-flag="deployedWar"]')?.getAttribute("aria-pressed") === "true"
    && document.querySelector('[data-pop-calc-flag="isSerfdomPeasant"]')?.getAttribute("aria-pressed") === "false"
  ), "enabling deployedWar switches source pop to soldiers");

  await page.click('[data-pop-calc-reset]');
  await page.waitFor(() => document.querySelector('[data-pop-calc-flag="isSerfdomPeasant"]')?.getAttribute("aria-pressed") === "false", "reset calculator defaults");

  const initialAcad = await page.evaluate(() => document.querySelector('[data-pop-calc-result="academics"] .pop-qual-result-num b')?.textContent.trim() || "");
  await page.click('[data-pop-calc-source="clerks"]');
  await page.evaluate(() => {
    const litInput = document.querySelector('[data-pop-calc-input="literacy"]');
    litInput.value = "50";
    litInput.dispatchEvent(new Event("input", { bubbles: true }));
    const wInput = document.querySelector('[data-pop-calc-input="wealth"]');
    wInput.value = "10";
    wInput.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const afterAcad = await page.evaluate(() => ({
    monthly: document.querySelector('[data-pop-calc-result="academics"] .pop-qual-result-num b')?.textContent.trim() || "",
    eta: document.querySelector('[data-pop-calc-result="academics"] .pop-qual-result-eta')?.textContent.trim() || "",
    combinedAcc: document.querySelector("[data-pop-calc-combined-acc]")?.textContent.trim() || "",
  }));
  assert.notEqual(afterAcad.monthly, initialAcad, "calculator output must react to input changes");
  assert.match(afterAcad.monthly, /^\+105\/月$/, `expected +105/月 for academics from clerks (50% lit, 10 wealth), got ${afterAcad.monthly}`);
  assert.match(afterAcad.eta, /1,000.*10\s*月/, `expected ~10 months ETA for 1000 goal, got ${afterAcad.eta}`);
  assert.match(afterAcad.combinedAcc, /100\s*·\s*完全接纳/, `expected combined acceptance 100 · 完全接纳, got ${afterAcad.combinedAcc}`);

  await page.click('[data-pop-calc-mult-preset="25"]');
  const boostedAcad = await page.evaluate(() => document.querySelector('[data-pop-calc-result="academics"] .pop-qual-result-num b')?.textContent.trim() || "");
  assert.match(boostedAcad, /^\+131/, `expected +131/月 after +25% boost, got ${boostedAcad}`);

  // Test automatic acceptance calculation by laws/amendments/relations/homeland + Total Separation sync
  await page.click('[data-pop-acc-cit="law_ethnostate"]');
  await page.click('[data-pop-acc-church="law_total_separation"]');
  await page.waitFor(() => document.querySelector('[data-pop-calc-flag="totalSeparation"]')?.getAttribute("aria-pressed") === "true", "Total Separation law syncs condition button");
  await page.click('[data-pop-acc-primary="false"]');
  await page.click('[data-pop-acc-rel="heritageMatch:none"]');
  await page.click('[data-pop-acc-rel="languageMatch:none"]');
  await page.click('[data-pop-acc-rel="religionMatch:none"]');
  const lowAccCheck = await page.evaluate(() => ({
    combined: document.querySelector("[data-pop-calc-combined-acc]")?.textContent.trim() || "",
    clergyCard: document.querySelector('[data-pop-calc-result="clergymen"]')?.innerText || "",
    acadCard: document.querySelector('[data-pop-calc-result="academics"]')?.innerText || "",
  }));
  // Ethnostate(-10) + Total Separation(+15 religion) -> cultural=0, combined=5 (<20 Violent Hostility)
  assert.match(lowAccCheck.combined, /5\s*·/, `expected combined acceptance 5 under ethnostate no match + total separation, got ${lowAccCheck.combined}`);
  assert.match(lowAccCheck.acadCard, /文化低接纳度惩罚/, "academics must show cultural discrimination penalty when cultural < 60");
  assert.match(lowAccCheck.clergyCard, /完全分离/, "clergymen must show Total Separation penalty");

  // Verify desktop independent two-column scrolling inside Calculator tab
  const calcScrollAudit = await page.evaluate(() => {
    const ctrl = document.querySelector(".pop-qual-calc-controls");
    const res = document.querySelector(".pop-qual-calc-results-pane");
    const firstCard = res?.querySelector("[data-pop-calc-result]");
    const beforeCardTop = firstCard?.getBoundingClientRect().top ?? 0;
    if (ctrl) ctrl.scrollTop = 320;
    const afterCardTop = firstCard?.getBoundingClientRect().top ?? 0;
    return {
      ctrlOverflowY: ctrl ? getComputedStyle(ctrl).overflowY : "",
      resOverflowY: res ? getComputedStyle(res).overflowY : "",
      ctrlCanScroll: Boolean(ctrl && ctrl.scrollHeight > ctrl.clientHeight),
      ctrlScrollTop: ctrl?.scrollTop ?? 0,
      resScrollTop: res?.scrollTop ?? 0,
      cardShift: Math.abs(afterCardTop - beforeCardTop),
    };
  });
  assert.equal(calcScrollAudit.ctrlOverflowY, "auto", "calculator left controls must scroll independently on desktop");
  assert.equal(calcScrollAudit.resOverflowY, "auto", "calculator right results must scroll independently on desktop");
  assert.equal(calcScrollAudit.ctrlCanScroll, true, "calculator left controls must overflow vertically");
  assert(calcScrollAudit.ctrlScrollTop > 100, `calculator left controls must scroll independently: ${JSON.stringify(calcScrollAudit)}`);
  assert.equal(calcScrollAudit.resScrollTop, 0, "scrolling calculator controls must not scroll results pane");
  assert(calcScrollAudit.cardShift <= 1, `scrolling calculator controls shifted results pane: ${JSON.stringify(calcScrollAudit)}`);

  // Verify exact Cultural=60 boundary warning for Officers (>60 strictly):
  // Cultural Exclusion + non-primary + non-homeland + no heritage(+10) + same language(+50) + no tradition(0) = 60
  await page.click('[data-pop-acc-cit="law_cultural_exclusion"]');
  await page.click('[data-pop-acc-primary="false"]');
  await page.click('[data-pop-acc-rel="heritageMatch:none"]');
  await page.click('[data-pop-acc-rel="languageMatch:same"]');
  await page.click('[data-pop-acc-rel="traditionMatch:none"]');
  const acc60Info = await page.evaluate(() => {
    const hlBtn = document.querySelector("[data-pop-acc-homeland]");
    if (hlBtn && hlBtn.getAttribute("aria-pressed") === "true") hlBtn.click();
    return document.querySelector("[data-pop-acc-breakdown]")?.innerText || "";
  });
  assert.match(acc60Info, /文化接纳\s*=\s*60.*军官.*>\s*60/, `expected Officers >60 boundary note when cultural=60: ${acc60Info}`);

  // Switch to built-in Culture & Religion matching calculator (on-demand loads culture chunk)
  await page.click('[data-pop-acc-mode="entities"]');
  await page.waitFor(() => Boolean(document.querySelector('[data-pop-acc-entity="primaryCultureKey"]')) && Boolean(document.querySelector('[data-pop-acc-entity="popReligionKey"]')), "built-in culture/religion calculator loads options");
  // Verify State Atheism forces State Religion to Atheist
  await page.click('[data-pop-acc-church="law_state_atheism"]');
  await page.waitFor(() => {
    const srSel = document.querySelector('[data-pop-acc-entity="stateReligionKey"]');
    return Boolean(srSel && srSel.disabled && srSel.value === "atheist");
  }, "State Atheism locks State Religion selector to atheist");

  await page.evaluate(() => {
    const pSel = document.querySelector('[data-pop-acc-entity="primaryCultureKey"]');
    const cSel = document.querySelector('[data-pop-acc-entity="popCultureKey"]');
    const prSel = document.querySelector('[data-pop-acc-entity="popReligionKey"]');
    if (pSel && [...pSel.options].some((o) => o.value === "north_german")) {
      pSel.value = "north_german";
      pSel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (cSel && [...cSel.options].some((o) => o.value === "han")) {
      cSel.value = "han";
      cSel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (prSel && [...prSel.options].some((o) => o.value === "atheist")) {
      prSel.value = "atheist";
      prSel.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  await page.waitFor(() => document.querySelector('[data-pop-calc-flag="isAtheist"]')?.getAttribute("aria-pressed") === "true", "selecting atheist religion syncs isAtheist condition");
  // Add a second primary culture (manchu) and verify multi-primary tag pill renders
  await page.click("[data-pop-add-primary]");
  await page.waitFor(() => document.querySelectorAll("[data-pop-primary-tag]").length === 2, "multi-primary cultures allow adding a second primary culture");

  // Verify Chinese IME composition works smoothly inside calculator culture filter without rebuilding <input>
  const calcImeAudit = await page.evaluate(() => {
    const input = document.querySelector('[data-pop-acc-filter="primary"]');
    const sel = document.querySelector('[data-pop-acc-entity="primaryCultureKey"]');
    if (!input || !sel) return null;
    const totalOptions = sel.options.length;
    input.focus();
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "" }));
    input.value = "han";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const sameDuringComp = document.querySelector('[data-pop-acc-filter="primary"]') === input;
    const focusedDuringComp = document.activeElement === input;
    const optsDuringComp = sel.options.length;
    input.value = "汉";
    input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "汉" }));
    const sameAfterComp = document.querySelector('[data-pop-acc-filter="primary"]') === input;
    const focusedAfterComp = document.activeElement === input;
    const filteredTexts = [...sel.options].map((o) => o.textContent || "");
    const hasHan = filteredTexts.some((t) => t.includes("汉"));
    const optsAfterComp = sel.options.length;
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return {
      totalOptions,
      sameDuringComp,
      focusedDuringComp,
      optsDuringComp,
      sameAfterComp,
      focusedAfterComp,
      optsAfterComp,
      hasHan,
    };
  });
  assert.equal(calcImeAudit?.sameDuringComp, true, "calculator culture filter input must keep the same DOM element during IME composition");
  assert.equal(calcImeAudit?.focusedDuringComp, true, "calculator culture filter input must keep focus during IME composition");
  assert.equal(calcImeAudit?.optsDuringComp, calcImeAudit?.totalOptions, "calculator culture select must not re-filter mid-composition");
  assert.equal(calcImeAudit?.sameAfterComp, true, "calculator culture filter input must stay intact after compositionend");
  assert.equal(calcImeAudit?.focusedAfterComp, true, "calculator culture filter input must retain focus after compositionend");
  assert(calcImeAudit?.hasHan && calcImeAudit?.optsAfterComp < calcImeAudit?.totalOptions, `expected Chinese filter '汉' to narrow culture options: ${JSON.stringify(calcImeAudit)}`);

  // Verify religion filter IME + match count + Enter quick-select, and culture match count + Enter
  const filterAudit = await page.evaluate(() => {
    const cInput = document.querySelector('[data-pop-acc-filter="primary"]');
    const cSel = document.querySelector('[data-pop-acc-entity="primaryCultureKey"]');
    const cCount = document.querySelector('[data-pop-acc-filter-count="primary"]');
    if (!cInput || !cSel || !cCount) return null;
    cInput.focus();
    cInput.value = "汉";
    cInput.dispatchEvent(new Event("input", { bubbles: true }));
    const countText = cCount.textContent.trim();
    cInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    const pickedCulture = cSel.value;

    const rInput = document.querySelector('[data-pop-acc-rel-filter="pop"]');
    const rSel = document.querySelector('[data-pop-acc-entity="popReligionKey"]');
    const rCount = document.querySelector('[data-pop-acc-rel-filter-count="pop"]');
    rInput.focus();
    rInput.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "" }));
    rInput.value = "ru";
    rInput.dispatchEvent(new Event("input", { bubbles: true }));
    const rCountDuring = rCount.textContent.trim();
    rInput.value = "儒";
    rInput.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "儒" }));
    const rCountAfter = rCount.textContent.trim();
    rInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    const pickedReligion = rSel.value;
    return { countText, pickedCulture, rCountDuring, rCountAfter, pickedReligion };
  });
  assert.match(filterAudit?.countText || "", /匹配\s*\d+\s*项/, `expected culture match count badge, got ${filterAudit?.countText}`);
  assert(filterAudit?.pickedCulture && filterAudit.pickedCulture.includes("han"), `expected Enter on '汉' to select first matched Han culture, got ${filterAudit?.pickedCulture}`);
  assert.equal(filterAudit?.rCountDuring, "", "religion filter must wait for compositionend");
  assert.match(filterAudit?.rCountAfter || "", /匹配\s*\d+\s*项/, `expected religion match count badge, got ${filterAudit?.rCountAfter}`);
  assert.equal(filterAudit?.pickedReligion, "confucian", `expected Enter on '儒' to select confucian, got ${filterAudit?.pickedReligion}`);

  // Test Group 5: Caste hierarchy law + hierarchy scope hint + stackable modifier toggles
  await page.click('[data-pop-calc-hierarchy="law_hindu_caste_enforced"]');
  await page.click('[data-pop-calc-mod-toggle="production_method:pm_philosophy_department"]');
  const grp5Info = await page.evaluate(() => ({
    cardText: document.querySelector('[data-pop-calc-result="engineers"]')?.innerText || "",
    hintText: document.querySelector(".pop-qual-hierarchy-note")?.innerText || "",
  }));
  assert.match(grp5Info.cardText, /社会等级法律倍率|叠加修正来源倍率/, `expected social hierarchy & stacked modifier badges on result card, got ${grp5Info.cardText}`);
  assert.match(grp5Info.hintText, /印度教人群/, `expected Hindu scope hint note in group 5, got ${grp5Info.hintText}`);

  // Test Share Link serialization + full roundtrip restore (including mode=entities + hierarchy + mods)
  await page.click("[data-pop-calc-share]");
  const sharedHash = await page.evaluate(() => location.hash);
  assert(sharedHash.startsWith("#/qualifications/calculator?"), `share button must serialize state into hash query, got ${sharedHash}`);
  assert(sharedHash.includes("mode=entities") && sharedHash.includes("hier=law_hindu_caste_enforced"), `share hash missing expected params: ${sharedHash}`);

  // Reset then navigate to saved share URL to verify complete restoration
  await page.click("[data-pop-calc-reset]");
  await page.waitFor(() => document.querySelector('[data-pop-acc-mode="relations"]')?.getAttribute("aria-selected") === "true", "reset restores relation acceptance mode");
  const shareFullUrl = new URL(mainBaseUrl);
  shareFullUrl.searchParams.set("lang", "zh-Hans");
  shareFullUrl.hash = sharedHash.slice(1);
  await page.goto(shareFullUrl.href);
  await page.waitFor(() => (
    document.querySelector('[data-pop-acc-mode="entities"]')?.getAttribute("aria-selected") === "true"
    && document.querySelector('[data-pop-calc-hierarchy="law_hindu_caste_enforced"]')?.getAttribute("aria-pressed") === "true"
    && Boolean(document.querySelector('[data-pop-calc-entity="popReligionKey"]') || document.querySelector('[data-pop-acc-entity="popReligionKey"]'))
  ), "opening shared calculator URL restores entities mode and hierarchy law");

  // Clean reset before continuing
  await page.click("[data-pop-calc-reset]");
  await page.waitFor(() => document.querySelector('[data-pop-acc-mode="relations"]')?.getAttribute("aria-selected") === "true", "clean reset after share URL verify");

  // Switch sort order to strata and back to monthly
  await page.click('[data-pop-calc-sort="strata"]');
  await page.waitFor(() => document.querySelector('[data-pop-calc-sort="strata"]')?.getAttribute("aria-pressed") === "true", "switch calc sort to strata");
  await page.click('[data-pop-calc-sort="monthly"]');
  await page.waitFor(() => document.querySelector('[data-pop-calc-sort="monthly"]')?.getAttribute("aria-pressed") === "true", "switch calc sort back to monthly");

  // Jump from calculator result card back to profession rules
  await page.click('[data-pop-calc-view-rule="engineers"]');
  await page.waitFor(() => location.hash === "#/qualifications/professions/engineers" && document.querySelector(".pop-qual-detail-key")?.textContent.trim() === "engineers", "jump from calculator card to engineers rule");
}

async function checkModifiersMasterDetail(page) {
  await page.click('[data-pop-panel="modifiers"]');
  await page.waitFor(() => location.hash.startsWith("#/qualifications/modifiers") && document.querySelectorAll("[data-pop-mod-select]").length >= 25 && Boolean(document.querySelector(".pop-qual-mod-detail-row")), "open modifiers master-detail subtab");
  assert.equal(await page.evaluate(() => document.title), "资质 - Vic3database");

  // Wait for all modifier icons to load (scroll bottom into view briefly to trigger lazy images)
  await page.evaluate(() => {
    const list = document.querySelector(".pop-qual-list");
    if (list) list.scrollTop = list.scrollHeight;
  });
  await page.waitFor(() => {
    const imgs = [...document.querySelectorAll("[data-pop-mod-select] img")];
    return imgs.length >= 29 && imgs.every((i) => i.complete && i.naturalWidth > 0);
  }, "all 29 modifier source real icons loaded");
  await page.evaluate(() => {
    const list = document.querySelector(".pop-qual-list");
    if (list) list.scrollTop = 0;
  });

  const scrollAudit = await page.evaluate(() => {
    const list = document.querySelector(".pop-qual-list");
    const detail = document.querySelector(".pop-qual-detail-pane");
    const results = document.querySelector(".results");
    const detailHead = detail?.querySelector(".pop-qual-detail-head");
    const beforeHeadTop = detailHead?.getBoundingClientRect().top ?? 0;
    const beforeDetailTop = detail?.scrollTop ?? 0;
    list.scrollTop = 240;
    const afterHeadTop = detailHead?.getBoundingClientRect().top ?? 0;
    return {
      listScrollHeight: list.scrollHeight,
      listClientHeight: list.clientHeight,
      listScrollTop: list.scrollTop,
      detailScrollTop: detail.scrollTop,
      resultsScrollTop: results.scrollTop,
      headShift: Math.abs(afterHeadTop - beforeHeadTop),
      beforeDetailTop,
    };
  });
  assert(scrollAudit.listScrollHeight > scrollAudit.listClientHeight, `modifiers list must overflow independently: ${JSON.stringify(scrollAudit)}`);
  assert(scrollAudit.listScrollTop > 100, `modifiers list failed to scroll independently: ${JSON.stringify(scrollAudit)}`);
  assert.equal(scrollAudit.detailScrollTop, 0, "scrolling left list must not scroll right detail");
  assert.equal(scrollAudit.resultsScrollTop, 0, "scrolling left list must not scroll outer results container");
  assert(scrollAudit.headShift <= 1, `scrolling left list shifted right detail head: ${JSON.stringify(scrollAudit)}`);

  const modStats = await page.evaluate(() => ({
    items: document.querySelectorAll("[data-pop-mod-select]").length,
    loadedImgs: [...document.querySelectorAll("[data-pop-mod-select] img")].filter((i) => i.complete && i.naturalWidth > 0).length,
    fallbackPlaceholders: document.querySelectorAll(".pop-qual-list .pop-qual-list-icon-fallback").length,
    brokenImages: [...document.querySelectorAll(".pop-qual-shell img")].filter((i) => i.complete && i.naturalWidth === 0).length,
    effectFont: parseFloat(getComputedStyle(document.querySelector(".pop-qual-mod-effect-name")).fontSize),
  }));
  assert(modStats.items >= 25, `expected >= 25 modifier list items, got ${modStats.items}`);
  assert.equal(modStats.loadedImgs, modStats.items, `expected all ${modStats.items} modifiers to have real loaded icons, got ${modStats.loadedImgs}`);
  assert.equal(modStats.fallbackPlaceholders, 0, "modifiers list must have 0 diamond fallback placeholders");
  assert.equal(modStats.brokenImages, 0, "modifiers subtab must have 0 broken images");
  assert(modStats.effectFont >= 15, `expected readable modifier effect font >= 15px, got ${modStats.effectFont}`);

  // In full list, scroll down and click a late item -> left list must NOT jump back to top
  const targetModId = await page.evaluate(() => {
    const list = document.querySelector(".pop-qual-list");
    const items = [...document.querySelectorAll("[data-pop-mod-select]")];
    const picked = items[Math.max(0, items.length - 4)];
    if (list) list.scrollTop = Math.max(240, list.scrollHeight - list.clientHeight - 60);
    return picked?.dataset.popModSelect || "";
  });
  assert(targetModId, "must find a late modifier item");
  await page.click(`[data-pop-mod-select="${targetModId}"]`);
  await page.waitFor(() => {
    const sel = document.querySelector(".pop-qual-list-item.is-selected");
    return Boolean(sel && location.hash.includes(encodeURIComponent(sel.dataset.popModSelect || "")));
  }, "select late modifier without scrolling back to top");
  const modScrollAfterClick = await page.evaluate(() => {
    const list = document.querySelector(".pop-qual-list");
    const selected = list?.querySelector(".pop-qual-list-item.is-selected");
    const lr = list?.getBoundingClientRect();
    const sr = selected?.getBoundingClientRect();
    return {
      scrollTop: list?.scrollTop || 0,
      visibleInList: Boolean(lr && sr && sr.top >= lr.top - 1 && sr.bottom <= lr.bottom + 1),
    };
  });
  assert(modScrollAfterClick.scrollTop >= 180, `clicking modifier must preserve left list scroll instead of resetting to top: ${JSON.stringify(modScrollAfterClick)}`);
  assert.equal(modScrollAfterClick.visibleInList, true, "clicked modifier must stay visible in left list");

  // Deep-link directly to promote social mobility decree -> left list must auto-reveal selected item
  await page.goto(routeUrl(mainBaseUrl, "zh-Hans", "qualifications/modifiers/" + encodeURIComponent("decree:decree_promote_social_mobility")));
  await page.waitFor(() => location.hash.includes("decree_promote_social_mobility") && Boolean(document.querySelector("[data-pop-mod-apply-calc]")), "deep-link promote social mobility decree detail");
  const modRevealAudit = await page.evaluate(() => {
    const list = document.querySelector(".pop-qual-list");
    const selected = list?.querySelector(".pop-qual-list-item.is-selected");
    const lr = list?.getBoundingClientRect();
    const sr = selected?.getBoundingClientRect();
    return {
      selectedId: selected?.dataset.popModSelect || "",
      scrollTop: list?.scrollTop || 0,
      visibleInList: Boolean(lr && sr && sr.top >= lr.top - 1 && sr.bottom <= lr.bottom + 1),
    };
  });
  assert.equal(modRevealAudit.selectedId, "decree:decree_promote_social_mobility");
  assert(modRevealAudit.scrollTop > 0, `deep-linked late modifier must scroll left list automatically: ${JSON.stringify(modRevealAudit)}`);
  assert.equal(modRevealAudit.visibleInList, true, `deep-linked modifier must be visible in left list: ${JSON.stringify(modRevealAudit)}`);

  // Also test category filter and Chinese IME composition on modifier search
  const modImeAudit = await page.evaluate(() => {
    const input = document.querySelector("[data-pop-mod-search]");
    if (!input) return null;
    const initialCount = document.querySelectorAll("[data-pop-mod-select]").length;
    input.focus();
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "" }));
    input.value = "daxue";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const sameDuringComp = document.querySelector("[data-pop-mod-search]") === input;
    const countDuringComp = document.querySelectorAll("[data-pop-mod-select]").length;
    input.value = "哲学";
    input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "哲学" }));
    const countAfterComp = document.querySelectorAll("[data-pop-mod-select]").length;
    const restoredInput = document.querySelector("[data-pop-mod-search]");
    if (restoredInput) {
      restoredInput.value = "";
      restoredInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return { initialCount, sameDuringComp, countDuringComp, countAfterComp };
  });
  assert.equal(modImeAudit?.sameDuringComp, true, "modifier search input must not rebuild DOM during IME composition");
  assert.equal(modImeAudit?.countDuringComp, modImeAudit?.initialCount, "modifier list must wait until compositionend before filtering");
  assert(modImeAudit?.countAfterComp >= 1 && modImeAudit?.countAfterComp < modImeAudit?.initialCount, `expected Chinese IME search for '哲学' to filter modifiers: ${JSON.stringify(modImeAudit)}`);

  await page.click('[data-pop-mod-cat="decree"]');
  await page.waitFor(() => {
    const n = document.querySelectorAll("[data-pop-mod-select]").length;
    return n >= 1 && n <= 5;
  }, "filter decree modifiers");
  await page.click('[data-pop-mod-cat="all"]');
  await page.waitFor(() => document.querySelectorAll("[data-pop-mod-select]").length >= 25, "reset modifier category");

  await page.click('[data-pop-mod-select="static_modifier:tides_of_change"]');
  await page.waitFor(() => Boolean(document.querySelector(".pop-qual-source-ref-link")), "static modifier must display clickable in-game event/journal source link");

  await page.click('[data-pop-mod-select="decree:decree_promote_social_mobility"]');
  await page.waitFor(() => location.hash.includes("decree_promote_social_mobility") && Boolean(document.querySelector("[data-pop-mod-apply-calc]")), "reselect social mobility decree");
  await page.click("[data-pop-mod-apply-calc]");
  await page.waitFor(() => location.hash === "#/qualifications/calculator" && Boolean(document.querySelector('[data-pop-calc-mod-toggle="decree:decree_promote_social_mobility"].is-active')), "apply modifier stacks into group 5 calculator");

  // Return to modifiers and jump to a law page
  await page.click('[data-pop-panel="modifiers"]');
  await page.waitFor(() => document.querySelectorAll("[data-pop-mod-select]").length >= 25, "reopen modifiers");
  await page.click('.pop-qual-detail-actions a[href^="#/law/"]');
  await page.waitFor(() => document.body.dataset.view === "law" && location.hash.startsWith("#/law/"), "jump from modifier detail to law page");
}

async function checkLegacyRedirectsAndGoodsNeeds(page) {
  await page.goto(routeUrl(mainBaseUrl, "zh-Hans", "pop/qualifications/engineers"));
  await page.waitFor(() => location.hash === "#/qualifications/professions/engineers" && document.querySelector(".pop-qual-detail-key")?.textContent.trim() === "engineers", "legacy /pop/qualifications/engineers redirect");

  await page.goto(routeUrl(mainBaseUrl, "zh-Hans", "pop/needs/wealth"));
  await page.waitFor(() => location.hash === "#/goods/needs/wealth" && document.body.dataset.view === "goods" && document.querySelectorAll(".needs-wealth-head-level").length === 99, "legacy /pop/needs/wealth redirect to /goods/needs/wealth");
  assert.equal(await page.evaluate(() => document.title), "财富等级需求表 - Vic3database");
}

async function checkGlobalSearchDirectPopRoutes(page) {
  await page.click("#globalSearchButton");
  await page.waitFor(() => Boolean(document.querySelector("#globalSearchDialogInput")), "open global search dialog");
  await page.evaluate(() => {
    const input = document.querySelector("#globalSearchDialogInput");
    input.value = "资质计算器";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitFor(() => Boolean(document.querySelector('[data-global-dialog-result="popBoard:/qualifications/calculator"]')), "global search exposes direct calculator link");
  await page.click('[data-global-dialog-result="popBoard:/qualifications/calculator"]');
  await page.waitFor(() => location.hash === "#/qualifications/calculator" && document.querySelectorAll("[data-pop-calc-result]").length === 11, "navigate directly to calculator from global search");
}

async function checkEnglishUi(page) {
  await page.goto(routeUrl(mainBaseUrl, "en", "qualifications/professions"));
  await page.waitFor(() => document.documentElement.lang === "en" && document.querySelectorAll(".pop-qual-list-item").length === 15, "English qualifications professions");
  const enInfo = await page.evaluate(() => ({
    title: document.title,
    text: document.querySelector(".pop-qual-shell")?.innerText || "",
    tabs: [...document.querySelectorAll("[data-pop-panel]")].map((b) => b.querySelector("span")?.textContent.trim() || ""),
  }));
  assert.equal(enInfo.title, "Qualifications - Vic3database");
  assert.deepEqual(enInfo.tabs, ["Profession Qualifications", "Qualifications Calculator", "Qualification Modifiers"]);
  assert.doesNotMatch(enInfo.text, /board\.pop\.|nav\.pop|nav\.qual|pop\.strata\./);

  await page.click('[data-pop-panel="calculator"]');
  await page.waitFor(() => document.querySelectorAll("[data-pop-calc-result]").length === 11, "English calculator");
  assert.equal(await page.evaluate(() => document.title), "Qualifications - Vic3database");
  assert.doesNotMatch(await page.evaluate(() => document.querySelector(".pop-qual-shell")?.innerText || ""), /board\.pop\.|nav\.pop|nav\.qual|pop\.strata\./);

  await page.click('[data-pop-panel="modifiers"]');
  await page.waitFor(() => document.querySelectorAll("[data-pop-mod-select]").length >= 25 && Boolean(document.querySelector(".pop-qual-mod-detail-row")), "English modifiers");
  assert.equal(await page.evaluate(() => document.title), "Qualifications - Vic3database");
  assert.doesNotMatch(await page.evaluate(() => document.querySelector(".pop-qual-shell")?.innerText || ""), /board\.pop\.|nav\.pop|nav\.qual|pop\.strata\./);
}

async function checkVcSite(page) {
  await page.goto(routeUrl(vcBaseUrl, "zh-Hans", "qualifications/modifiers"));
  await page.waitFor(() => document.querySelectorAll("[data-pop-mod-select]").length >= 40 && Boolean(document.querySelector(".pop-qual-mod-detail-row")), "VC modifiers master-detail subtab");
  const vcInfo = await page.evaluate(() => ({
    vcBadges: document.querySelectorAll(".pop-qual-list .tag-vc").length,
    brokenImages: [...document.querySelectorAll(".pop-qual-shell img")].filter((i) => i.complete && i.naturalWidth === 0).length,
    hasVcBtn: Boolean(document.querySelector("[data-pop-mod-vc-only]")),
  }));
  assert(vcInfo.vcBadges >= 10, `VC site must show VC change badges in modifiers list, got ${vcInfo.vcBadges}`);
  assert.equal(vcInfo.brokenImages, 0, "VC modifiers subtab must have 0 broken images");
  assert.equal(vcInfo.hasVcBtn, true);

  await page.click("[data-pop-mod-vc-only]");
  await page.waitFor(() => {
    const items = document.querySelectorAll("[data-pop-mod-select]").length;
    return items >= 10 && items < 40;
  }, "VC-only modifier filter");

  // Verify VC exclusive citizenship law (Pan-Islamism), acceptance amendments, and Group 5 tifayifu act in Calculator
  await page.click('[data-pop-panel="calculator"]');
  await page.waitFor(() => Boolean(document.querySelector('[data-pop-acc-cit="law_pan_islamism"]')), "VC calculator exposes law_pan_islamism");
  const vcCalcInfo = await page.evaluate(() => ({
    hasFirstAmendment: Boolean(document.querySelector('[data-pop-acc-bonus="amendment_american_first_amendment"]')),
    hasTifayifuInGroup5: Boolean(document.querySelector('[data-pop-calc-mod-toggle="amendment:amendment_tifayifu_act"]')),
    brokenImages: [...document.querySelectorAll(".pop-qual-shell img")].filter((i) => i.complete && i.naturalWidth === 0).length,
  }));
  assert.equal(vcCalcInfo.hasFirstAmendment, true, "VC calculator must show VC acceptance amendments");
  assert.equal(vcCalcInfo.hasTifayifuInGroup5, true, "VC calculator Group 5 must include amendment_tifayifu_act");
  assert.equal(vcCalcInfo.brokenImages, 0, "VC calculator must have 0 broken images");
}

function routeUrl(base, locale, route) {
  const url = new URL(base);
  url.searchParams.set("lang", locale);
  url.hash = `/${route}`;
  return url.href;
}

async function openPage(viewport) {
  await waitForTargets();
  const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: "PUT" })).json();
  const session = await connect(target.webSocketDebuggerUrl);
  await session.send("Page.enable");
  await session.send("Runtime.enable");
  await session.send("Emulation.setDeviceMetricsOverride", { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false });
  return {
    goto: async (url) => {
      const loaded = session.next("Page.loadEventFired");
      const hashNavigated = session.next("Page.navigatedWithinDocument");
      await session.send("Page.navigate", { url });
      await Promise.race([loaded, hashNavigated]);
      await new Promise((resolve) => setTimeout(resolve, 180));
    },
    click: async (selector) => {
      const result = await session.send("Runtime.evaluate", { expression: `document.querySelector(${JSON.stringify(selector)})?.click()`, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || `cannot click ${selector}`);
    },
    evaluate: async (expression, ...args) => {
      const serializedArgs = args.map((value) => JSON.stringify(value)).join(",");
      const value = await session.send("Runtime.evaluate", { expression: `(${expression})(${serializedArgs})`, returnByValue: true, awaitPromise: true });
      if (value.exceptionDetails) throw new Error(value.exceptionDetails.text || "browser evaluation failed");
      return value.result.value;
    },
    waitFor: async (predicate, description = "browser condition") => {
      const end = Date.now() + 25000;
      while (Date.now() < end) {
        if (await session.evaluate(predicate)) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`${description} timed out`);
    },
    close: async () => session.close(),
    problems: session.problems,
  };
}

async function waitForTargets() {
  const end = Date.now() + 10000;
  while (Date.now() < end) {
    try { await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json(); return; } catch { await new Promise((resolve) => setTimeout(resolve, 50)); }
  }
  throw new Error("Chrome debugging endpoint did not start");
}

async function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  const events = new Map();
  const problems = [];
  let sequence = 0;
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) { const deferred = pending.get(message.id); pending.delete(message.id); deferred?.resolve(message); return; }
    if (message.method === "Runtime.exceptionThrown") problems.push(message.params?.exceptionDetails?.exception?.description || message.params?.exceptionDetails?.text || "runtime exception");
    if (message.method === "Runtime.consoleAPICalled" && message.params?.type === "error") problems.push((message.params.args || []).map((argument) => argument.value || argument.description || "").join(" "));
    const waiters = events.get(message.method) || [];
    events.delete(message.method);
    waiters.forEach((deferred) => deferred.resolve(message));
  });
  return {
    send(method, params = {}) {
      const id = ++sequence;
      const response = new Promise((resolve) => pending.set(id, { resolve }));
      socket.send(JSON.stringify({ id, method, params }));
      return response.then((message) => { if (message.error) throw new Error(message.error.message); return message.result || {}; });
    },
    next(method) { return new Promise((resolve) => events.set(method, [...(events.get(method) || []), { resolve }])); },
    async evaluate(predicate) {
      const result = await this.send("Runtime.evaluate", { expression: `Boolean((${predicate})())`, returnByValue: true, awaitPromise: true });
      return Boolean(result.result.value);
    },
    problems,
    close() { socket.close(); },
  };
}
