// Browser checks for the 2026-11 external QA audit fixes (site-1.5.002).
// Usage: node scripts/check_qa_audit_browser.mjs [mainUrl] [vcUrl] [erwrUrl]
// Needs the three sites served, e.g. scripts/serve_site.mjs site 4950 / site/vc 4951 / site/explorable-real-world-resources 4952.
import { startChrome, sleep } from "./lib/qa-cdp.mjs";

const [mainUrl = "http://127.0.0.1:4950/", vcUrl = "http://127.0.0.1:4951/", erwrUrl = "http://127.0.0.1:4952/"] = process.argv.slice(2);
const sites = [["main", mainUrl], ["VC", vcUrl], ["ERWR", erwrUrl]];
const chrome = await startChrome(9333);
const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  -- ${detail}` : ""}`);
}

async function loaded(page, url, hash) {
  await page.goto(`${url}?lang=zh-Hans${hash}`);
  await page.waitFor(() => typeof summarizeStateRegions === "function" && document.body.dataset.view, "app boot");
}
async function fresh(size, url, hash, settle = 7000) {
  const page = await chrome.openPage(size);
  await loaded(page, url, hash);
  await sleep(settle);
  return page;
}
const rects = (page, selectors) => page.evaluate((sels) => Object.fromEntries(sels.map((s) => {
  const e = document.querySelector(s);
  if (!e) return [s, null];
  const b = e.getBoundingClientRect();
  return [s, { x: b.x, y: b.y, w: b.width, h: b.height, display: getComputedStyle(e).display }];
})), selectors);

try {
  const wide = await chrome.openPage({ width: 1920, height: 1080 });

  // ================= Phase 1 =================
  // P0-2: statistics must equal the region list (discovered + undiscovered)
  for (const [label, url] of [["VC", vcUrl], ["ERWR", erwrUrl]]) {
    await loaded(wide, url, "#/region");
    await wide.waitFor(() => byStateRegion?.has?.("STATE_SVEALAND"), `${label} region data`);
    const stats = await wide.evaluate(() => {
      const region = byStateRegion.get("STATE_SVEALAND");
      const summary = summarizeStateRegions([region]);
      const out = {};
      for (const [key, item] of summary.discoverableResources) out[key] = item.deposit_amount;
      const listed = {};
      for (const item of region.discoverable_resources || []) listed[item.key] = discoverableResourceAmount(item);
      return { out, listed };
    });
    check(`P0-2 ${label} statistics == region list for every Svealand mineral`, JSON.stringify(stats.out) === JSON.stringify(stats.listed) && Object.keys(stats.out).length >= 5, JSON.stringify(stats.out));
  }

  // P0-5: global search Enter flow
  for (const [label, url] of [["main", mainUrl], ["VC", vcUrl]]) {
    await loaded(wide, url, "#/home");
    await wide.evaluate(() => openGlobalSearchDialog());
    await wide.waitFor(() => document.body.classList.contains("global-search-dialog-open"), `${label} search open`, 120000);
    await wide.evaluate(() => { const i = document.querySelector("#globalSearchDialogInput"); i.focus(); i.value = "大清"; });
    await wide.key("Enter");
    await sleep(500);
    const first = await wide.evaluate(() => ({ rows: document.querySelectorAll("[data-global-dialog-result]").length, hash: location.hash }));
    check(`P0-5 ${label} Enter submits query "大清"`, first.rows > 0 && first.hash === "#/home", JSON.stringify(first));
    await wide.key("Enter");
    await wide.waitFor(() => location.hash !== "#/home", `${label} second Enter navigates`, 120000);
    await sleep(800);
    const after = await wide.evaluate(() => ({ hash: location.hash, dialogHidden: document.querySelector("#globalSearchDialog").hidden, bodyOpen: document.body.classList.contains("global-search-dialog-open") }));
    check(`P0-5 ${label} second Enter opens the result and closes dialog`, /^#\/country\/[A-Z0-9]{3}/i.test(after.hash) && after.dialogHidden && !after.bodyOpen, JSON.stringify(after));
  }
  await loaded(wide, mainUrl, "#/home");
  await wide.evaluate(() => openGlobalSearchDialog());
  await wide.waitFor(() => document.body.classList.contains("global-search-dialog-open"), "search open", 120000);
  await wide.evaluate(() => { const i = document.querySelector("#globalSearchDialogInput"); i.focus(); i.value = "斯韦阿兰"; });
  await wide.key("Enter");
  await sleep(500);
  check("P0-5 main search '斯韦阿兰' has results", (await wide.evaluate(() => document.querySelectorAll("[data-global-dialog-result]").length)) > 0);

  // P0-3: loading bar while data chunks load
  const barPage = await chrome.openPage({ width: 1920, height: 1080 });
  await loaded(barPage, mainUrl, "#/home");
  const sawBar = await barPage.evaluate(async () => {
    let seen = false;
    const observer = new MutationObserver(() => { if (document.body.classList.contains("data-loading")) seen = true; });
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    await setView("country");
    observer.disconnect();
    return { seen, stuck: document.body.classList.contains("data-loading") };
  });
  check("P0-3 loading bar shown during first navigation and cleared afterwards", sawBar.seen && !sawBar.stuck, JSON.stringify(sawBar));
  barPage.close();

  // ================= Phase 2 =================
  for (const [label, url] of sites) {
    for (const size of [{ width: 1280, height: 900 }, { width: 1024, height: 768 }, { width: 390, height: 844 }]) {
      const tag = `${label} ${size.width}x${size.height}`;
      // P0-1 region detail
      const p = await fresh(size, url, "#/state-region/STATE_SVEALAND");
      const r = await rects(p, ["#detail", ".filters", ".results"]);
      check(`P0-1 ${tag} region detail visible in first screen, list hidden`, r["#detail"] && r["#detail"].y < size.height * 0.2 && r["#detail"].h > 300 && r[".results"].display === "none" && r[".filters"].display === "none", JSON.stringify(r["#detail"]));
      check(`P0-1 ${tag} region detail has back button`, await p.evaluate(() => Boolean(document.querySelector("#detail .detail-back-button"))));
      check(`P0-1 ${tag} no horizontal overflow on region detail`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      p.close();
    }
    // region list: no horizontal overflow
    const list = await fresh({ width: 1024, height: 768 }, url, "#/region");
    check(`P0-4 ${label} 1024x768 region list: no horizontal overflow`, await list.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    list.close();
    // 1920 keeps the three-column desktop layout
    const desk = await fresh({ width: 1920, height: 1080 }, url, "#/state-region/STATE_SVEALAND");
    const dr = await rects(desk, ["#detail", ".results", ".filters"]);
    check(`P0-1 ${label} 1920x1080 keeps filters | list | detail columns`, dr[".filters"].x < dr[".results"].x && dr[".results"].x < dr["#detail"].x && dr["#detail"].y < 120, JSON.stringify(dr));
    desk.close();
  }

  // P0-4 toggles in the stacked layout (ERWR and main)
  for (const [label, url] of [["ERWR", erwrUrl], ["main", mainUrl]]) {
    const p = await fresh({ width: 1280, height: 900 }, url, "#/region", 9000);
    const toolbar = () => p.evaluate(() => Math.round(document.querySelector(".map-toolbar").getBoundingClientRect().x));
    const shown = (sel) => p.evaluate((s) => getComputedStyle(document.querySelector(s)).display !== "none", sel);
    const x0 = await toolbar();
    await p.evaluate(() => document.querySelector("#leftPanelToggle").click()); await sleep(400);
    check(`P0-4 ${label} first toolbar button hides the filter panel and keeps toolbar in place`, !(await shown(".filters")) && (await toolbar()) === x0, `toolbar x ${x0}`);
    await p.evaluate(() => document.querySelector("#leftPanelToggle").click()); await sleep(400);
    await p.evaluate(() => document.querySelector("#bottomPanelToggle").click()); await sleep(400);
    check(`P0-4 ${label} second toolbar button hides the list (no sideways slide)`, !(await shown(".results")) && (await shown(".filters")));
    await p.evaluate(() => document.querySelector("#bottomPanelToggle").click()); await sleep(400);
    check(`P0-4 ${label} list comes back`, await shown(".results"));
    p.close();
  }

  // P1-1 home overlap at 3:2-ish sizes
  for (const [label, url] of [["main", mainUrl], ["VC", vcUrl]]) {
    for (const size of [{ width: 1280, height: 900 }, { width: 1024, height: 768 }, { width: 1920, height: 1080 }]) {
      const p = await fresh(size, url, "#/home", 5000);
      const r = await rects(p, [".home-left-column", "#detail", ".home-links", ".results"]);
      const left = r[".home-left-column"], det = r["#detail"], links = r[".home-links"], res = r[".results"];
      const overlapsDetail = det && det.w > 0 && det.display !== "none" && left.x + left.w > det.x + 1;
      const linksOverlapResults = links && res && links.y < res.y + res.h - 1 && links.y + links.h > res.y;
      check(`P1-1 ${label} ${size.width}x${size.height} home: left column does not cover announcements`, !overlapsDetail, JSON.stringify({ left, det }));
      check(`P1-1 ${label} ${size.width}x${size.height} home: links do not overlap cards`, !linksOverlapResults, JSON.stringify({ links, res }));
      p.close();
    }
  }

  // P1-2 blank top space on achievement / solver, and solver placeholder pane
  for (const [label, url] of [["main", mainUrl], ["VC", vcUrl]]) {
    for (const size of [{ width: 1280, height: 900 }, { width: 1024, height: 768 }]) {
      for (const hash of ["#/achievement", "#/company/solver"]) {
        const p = await fresh(size, url, hash, 4000);
        const pad = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".layout")).paddingTop));
        check(`P1-2 ${label} ${size.width}x${size.height} ${hash}: no reserved map space at the top`, pad === 0, `padding-top ${pad}`);
        p.close();
      }
    }
    const p = await fresh({ width: 1920, height: 1080 }, url, "#/company/solver", 4000);
    check(`P1-2 ${label} solver right pane shows its prompt (not an empty box)`, await p.evaluate(() => document.querySelector("#companySolverDetailPane").textContent.trim().length > 0));
    p.close();
  }

  // ================= Phase 3 =================
  // P1-3: culture subtitle separators
  for (const [label, url] of [["main", mainUrl], ["VC", vcUrl]]) {
    const p = await fresh({ width: 1920, height: 1080 }, url, "#/culture", 4000);
    await p.waitFor(() => document.querySelectorAll(".culture-row").length > 0, `${label} culture rows`, 120000);
    const info = await p.evaluate(() => {
      const texts = [...document.querySelectorAll(".culture-row .minor")].map((e) => e.textContent);
      return { rows: texts.length, withQuestionMark: texts.filter((t) => t.includes("?")).length, sample: texts.find((t) => t.includes("·")) || "" };
    });
    check(`P1-3 ${label} culture subtitles have no "?" separators`, info.rows > 0 && info.withQuestionMark === 0 && info.sample.length > 0, JSON.stringify(info));
    p.close();
  }

  // P1-4: about dialog numbers
  for (const [label, url] of [["main", mainUrl], ["VC", vcUrl]]) {
    const p = await fresh({ width: 1920, height: 1080 }, url, "#/home", 3000);
    await p.evaluate(() => openInfoDialog("about"));
    await p.waitFor(() => { const v = [...document.querySelectorAll(".about-stat strong")].map((e) => e.textContent.trim()); return v.length >= 6 && v.slice(1).every((x) => x !== "0" && x !== ""); }, `${label} about stats`, 120000).catch(() => {});
    const stats = await p.evaluate(() => [...document.querySelectorAll(".about-stat strong")].map((e) => e.textContent.trim()));
    check(`P1-4 ${label} about dialog shows real counts`, stats.length >= 6 && stats.slice(1).every((x) => x !== "0" && x !== ""), JSON.stringify(stats));
    p.close();
  }

  // P1-5: search text must not leak between economy boards; search button must not wrap
  {
    const p = await fresh({ width: 390, height: 844 }, mainUrl, "#/building", 3000);
    await p.waitFor(() => document.querySelector("#economySearchInput"), "economy search", 60000);
    await p.evaluate(async () => { state.economySearch = "煤矿"; await setView("goods"); render(); });
    await sleep(800);
    const info = await p.evaluate(() => {
      const button = document.querySelector(".economy-search button");
      const b = button?.getBoundingClientRect();
      return { search: state.economySearch, inputValue: document.querySelector("#economySearchInput")?.value, cards: document.querySelectorAll(".economy-card, .goods-card, [data-good]").length, buttonW: b?.width, buttonH: b?.height };
    });
    check("P1-5 goods page starts with an empty search", info.search === "" && info.inputValue === "", JSON.stringify(info));
    check("P1-5 search button text stays on one line on a phone", info.buttonW > 40 && info.buttonH < 56, `${info.buttonW}x${info.buttonH}`);
    p.close();
  }

  // P1-6: company filter sections stay open when the session started on another board
  for (const [label, url] of [["main", mainUrl], ["VC", vcUrl]]) {
    const p = await fresh({ width: 1920, height: 1080 }, url, "#/home", 3000);
    await p.evaluate(async () => { await setView("company"); render(); });
    await sleep(1500);
    const closed = await p.evaluate(() => [...document.querySelectorAll(".filter-section")].filter((s) => !s.classList.contains("geographic-region-filter") && !s.hidden && s.getClientRects().length && !s.open).map((s) => s.querySelector("summary")?.textContent.trim()));
    check(`P1-6 ${label} company filter sections are all open`, closed.length === 0, JSON.stringify(closed));
    p.close();
  }

  // P1-7: VC change filter on events + hidden-event marker
  {
    const p = await fresh({ width: 1920, height: 1080 }, vcUrl, "#/event", 3000);
    await p.waitFor(() => typeof events !== "undefined" && events.length > 3000, "vc events", 180000);
    await sleep(800);
    const info = await p.evaluate(() => {
      const section = document.querySelector("#eventChangeFilters")?.closest("details");
      const buttons = [...document.querySelectorAll("#eventChangeFilters button")].map((b) => b.dataset.eventChangeFilter);
      return { hidden: section?.hidden, buttons };
    });
    check("P1-7 VC event page shows the VC change filter", info.hidden === false && info.buttons.join() === "added,adjusted", JSON.stringify(info));
    await p.evaluate(() => document.querySelector('#eventChangeFilters [data-event-change-filter="added"]').click());
    await sleep(800);
    const added = await p.evaluate(() => ({ visible: events.filter(eventVisible).length, allAdded: events.filter(eventVisible).every((e) => e.vc_change_kind === "added"), cards: document.querySelectorAll(".event-card").length, badges: document.querySelectorAll(".event-card .vc-change-added").length }));
    check("P1-7 VC 'added' filter keeps only added events and shows their badge", added.visible > 600 && added.allAdded && added.cards > 0 && added.badges === added.cards, JSON.stringify(added));
    p.close();
    const m = await fresh({ width: 1920, height: 1080 }, mainUrl, "#/event", 3000);
    await m.waitFor(() => typeof events !== "undefined" && events.length > 2000, "main events", 180000);
    const hid = await m.evaluate(() => ({
      sectionHidden: document.querySelector("#eventChangeFilters")?.closest("details")?.hidden,
      hiddenCard: eventCardHtml(eventByKey.get("goldrush.6")).includes("event-hidden-marker"),
      normalCard: eventCardHtml(events.find((e) => !e.hidden)).includes("event-hidden-marker"),
    }));
    check("P1-7 main site hides the VC filter; hidden events get a marker, normal ones do not", hid.sectionHidden === true && hid.hiddenCard && !hid.normalCard, JSON.stringify(hid));
    m.close();
  }
  for (const [label, hash, selectFn] of [["country", "#/country", "selectCountryMobileFilter"], ["culture", "#/culture", "selectCultureMobileFilter"]]) {
    const p = await fresh({ width: 390, height: 844 }, vcUrl, hash, 3000);
    await p.waitFor(() => document.querySelector("#mobileCountryToolbar:not([hidden]), #mobileCultureToolbar:not([hidden])"), `${label} mobile toolbar`, 180000);
    const info = await p.evaluate((fn) => {
      const cats = (document.body.dataset.view === "country" ? countryMobileFilterCategories() : cultureMobileFilterCategories()).map((c) => c.key);
      window[fn]?.("vcChange", "added");
      const set = [...state.victorianCenturyChangeKinds];
      return { cats, set };
    }, selectFn).catch((e) => ({ error: String(e) }));
    check(`P1-7 VC narrow ${label} filter has the VC change category`, info.cats?.includes("vcChange") && info.set?.join() === "added", JSON.stringify(info));
    p.close();
  }

  // English announcements
  for (const [lang, expected] of [["en", "Site 1.7.000"], ["zh-Hans", "站点 1.7.000"]]) {
    const p = await chrome.openPage({ width: 1920, height: 1080 });
    await p.goto(`${mainUrl}?lang=${lang}#/home`);
    await p.waitFor(() => document.querySelector(".home-news-item strong"), "announcements", 120000);
    const title = await p.evaluate(() => document.querySelector(".home-news-item strong").textContent.trim());
    check(`announcements (${lang}) first title is "${expected}"`, title === expected, title);
    p.close();
  }

  // ================= Phase 4 =================
  // P2-1: no VC source filter on vanilla journals/decisions; no test journal entries on VC
  {
    const m = await fresh({ width: 1920, height: 1080 }, mainUrl, "#/journal", 3000);
    await m.waitFor(() => typeof journalEntries !== "undefined" && journalEntries.length > 300, "main journals", 180000);
    const hid = await m.evaluate(() => ({
      journal: document.querySelector("#journalSourceFilters")?.closest("details")?.hidden,
      decision: document.querySelector("#decisionSourceFilters")?.closest("details")?.hidden,
    }));
    check("P2-1 main journal page does not offer the Victorian Century source filter", hid.journal === true, JSON.stringify(hid));
    await m.evaluate(async () => { await setView("decision"); render(); });
    await sleep(1500);
    check("P2-1 main decision page does not offer the Victorian Century source filter", await m.evaluate(() => document.querySelector("#decisionSourceFilters")?.closest("details")?.hidden === true));
    m.close();
    const v = await fresh({ width: 1920, height: 1080 }, vcUrl, "#/journal", 3000);
    await v.waitFor(() => typeof journalEntries !== "undefined" && journalEntries.length > 800, "vc journals", 180000);
    const test = await v.evaluate(() => ({ count: journalEntries.length, testRows: journalEntries.filter((r) => /^je_(test_sample|global_test)$/.test(r.id) || r.content_class === "test").length, sandboxText: document.body.innerText.includes("Sandbox") }));
    check("P2-1 VC journals contain no test/sandbox entries", test.testRows === 0 && !test.sandboxText, JSON.stringify(test));
    v.close();
  }

  // P2-2: stray "·" in a VC event type; interest group keys break at underscores
  {
    const v = await fresh({ width: 1920, height: 1080 }, vcUrl, "#/event", 3000);
    await v.waitFor(() => typeof events !== "undefined" && events.length > 3000, "vc events", 180000);
    const types = await v.evaluate(() => [...new Set(events.map((e) => e.event_type))].filter((t) => /[·]/.test(t || "")));
    check("P2-2 VC event types have no trailing '·'", types.length === 0, JSON.stringify(types));
    v.close();
    const g = await fresh({ width: 1280, height: 900 }, mainUrl, "#/interest-group", 4000);
    await g.waitFor(() => document.querySelectorAll(".interest-group-board-title small").length > 0, "ig titles", 120000);
    check("P2-2 interest group keys use break points at underscores", await g.evaluate(() => [...document.querySelectorAll(".interest-group-board-title small")].every((s) => s.querySelector("wbr"))));
    g.close();
  }

  // P2-3: footer links translate
  for (const [label, url] of [["main", mainUrl], ["VC", vcUrl]]) {
    const p = await chrome.openPage({ width: 1920, height: 1080 });
    await p.goto(`${url}?lang=en#/home`);
    await p.waitFor(() => document.querySelectorAll(".home-links-strip a, .home-links-icons a").length >= 3, "home links", 120000);
    await sleep(500);
    const texts = await p.evaluate(() => [...document.querySelectorAll(".home-links-strip a, .home-links-icons a")].map((a) => (a.getAttribute("aria-label") || a.textContent).trim()));
    check(`P2-3 ${label} English home links have no Chinese`, texts.length >= 3 && !texts.some((t) => /[\u3400-\u9fff]/.test(t)), JSON.stringify(texts));
    p.close();
  }

  // P2-5: statistics rows show resource names, ERWR start button is readable, incorporation title matches the menu
  for (const [label, url] of [["VC", vcUrl], ["ERWR", erwrUrl]]) {
    const p = await fresh({ width: 1920, height: 1080 }, url, "#/region/statistics", 6000);
    await p.waitFor(() => document.querySelector("[data-state-statistics-start]") && byStateRegion?.has?.("STATE_SVEALAND"), `${label} stats page`, 180000);
    await p.evaluate(() => { state.stateStatisticsCalculatorSelected = new Set(["STATE_SVEALAND"]); stateStatisticsCalculatorStart(); });
    await sleep(800);
    const info = await p.evaluate(() => {
      const names = [...document.querySelectorAll(".state-statistics-resource-name")].map((e) => e.textContent.trim());
      const btn = document.querySelector("[data-state-statistics-start]");
      const cs = getComputedStyle(btn);
      const lum = (rgb) => { const c = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
      const a = lum(cs.color), b = lum(cs.backgroundColor);
      return { names: names.slice(0, 4), count: names.length, contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
    });
    check(`P2-5 ${label} statistics rows show resource names`, info.count >= 5 && info.names.every(Boolean), JSON.stringify(info.names));
    if (label === "ERWR") check("P2-5 ERWR 'start statistics' button contrast >= 4.5", info.contrast >= 4.5, info.contrast.toFixed(2));
    p.close();
  }
  {
    const p = await fresh({ width: 1920, height: 1080 }, mainUrl, "#/home", 2000);
    check("P2-5 incorporation calculator title equals its menu name", await p.evaluate(() => t("board.culture.incorporation.title") === t("nav.cultureIncorporationEntry")));
    p.close();
  }

  // P2-4 / P2-6: icons not lazy on goods; #/search does not leave a dead URL
  {
    const p = await fresh({ width: 1920, height: 1080 }, mainUrl, "#/goods", 3000);
    await p.waitFor(() => document.querySelectorAll(".results img").length > 10, "goods icons", 120000);
    check("P2-4 goods icons are not lazy-loaded", await p.evaluate(() => document.querySelectorAll('.results img[loading="lazy"]').length === 0));
    p.close();
    const s = await chrome.openPage({ width: 1920, height: 1080 });
    await s.goto(`${mainUrl}?lang=zh-Hans#/search`);
    await s.waitFor(() => document.body.dataset.view, "boot", 120000);
    await sleep(3000);
    const r = await s.evaluate(() => ({ hash: location.hash, view: document.body.dataset.view }));
    check("P2-6 '#/search' redirects to home instead of a dead page", r.hash === "#/home" && r.view === "home", JSON.stringify(r));
    s.close();
  }

  // ================= Phase 5 (1.5.003) =================
  for (const [label, url] of [["main", mainUrl], ["VC", vcUrl]]) {
    // search dialog opens quickly even before data chunks are loaded
    const p = await chrome.openPage({ width: 1920, height: 1080 });
    await p.goto(`${url}?lang=zh-Hans#/home`);
    await p.waitFor(() => document.body.dataset.view, "boot", 120000);
    await sleep(2500);
    const t0 = Date.now();
    await p.evaluate(() => document.querySelector("#globalSearchButton").click());
    await p.waitFor(() => document.body.classList.contains("global-search-dialog-open"), "dialog open", 20000).catch(() => {});
    const secs = (Date.now() - t0) / 1000;
    const opened = await p.evaluate(() => document.body.classList.contains("global-search-dialog-open"));
    check(`1.5.003 ${label} magnifier opens the search dialog within 3 s`, opened && secs < 3, `${secs}s`);
    const tQuery = Date.now();
    await p.evaluate(() => { const i = document.querySelector("#globalSearchDialogInput"); i.focus(); i.value = "斯韦阿兰"; });
    await p.key("Enter");
    await p.waitFor(() => document.querySelectorAll("[data-global-dialog-result]").length > 0, "instant results", 5000);
    const querySecs = (Date.now() - tQuery) / 1000;
    check(`1.5.003 ${label} search returns results immediately (< 1.5 s) without waiting for 130 MB chunks`, querySecs < 1.5, `${querySecs}s`);
    await p.key("Enter");
    await p.waitFor(() => location.hash.startsWith("#/state-region/"), "navigated", 120000);
    await p.evaluate(() => setView("culture"));
    await sleep(2500);
    const left = await p.evaluate(() => ({ g: state.globalSearch, active: document.body.classList.contains("global-search-active"), text: /全局：/.test(document.querySelector("#activeHint")?.textContent || "") }));
    check(`1.5.003 ${label} no "全局：…" leftover after jumping from a search result`, left.g === "" && !left.active && !left.text, JSON.stringify(left));
    p.close();
  }
  {
    const p = await chrome.openPage({ width: 1920, height: 1080 });
    await p.goto(`${mainUrl}?lang=en#/home`);
    await p.waitFor(() => document.querySelector(".home-news-panel a small"), "news", 120000);
    const zh = await p.evaluate(() => [...document.querySelectorAll(".home-news-panel a small")].filter((e) => /[\u3400-\u9fff]/.test(e.textContent)).length);
    check("1.5.003 English home: news category labels are English", zh === 0, `${zh} Chinese labels`);
    p.close();
    const r = await chrome.openPage({ width: 1920, height: 1080 });
    await r.goto(`${erwrUrl}?lang=zh-Hans#/home`);
    await r.waitFor(() => document.body.dataset.view, "boot", 120000);
    await sleep(2500);
    await r.evaluate(() => document.querySelector('.erwr-action-card[data-nav-view="region"]').click());
    await sleep(300);
    const pill = await r.evaluate(() => ({ cls: document.body.classList.contains("data-loading"), text: document.body.dataset.loadingText, shown: getComputedStyle(document.body, "::after").content }));
    check("1.5.003 ERWR: clicking the region card immediately shows a loading hint", pill.cls && /加载/.test(pill.text || "") && /加载/.test(pill.shown), JSON.stringify(pill));
    r.close();

    const rDetail = await chrome.openPage({ width: 1280, height: 900 });
    await rDetail.goto(`${erwrUrl}?lang=zh-Hans#/state-region/STATE_SVEALAND`);
    await rDetail.waitFor(() => document.querySelector("#detail .detail-back-button .lucide-icon"), "erwr back icon", 120000);
    const backOpacity = await rDetail.evaluate(() => getComputedStyle(document.querySelector("#detail .detail-back-button .lucide-icon")).opacity);
    check("1.5.003 ERWR: detail back arrow opacity is 1", backOpacity === "1", `opacity=${backOpacity}`);
    rDetail.close();

    const sPill = await chrome.openPage({ width: 1440, height: 900 });
    await sPill.goto(`${mainUrl}?lang=zh-Hans#/home`);
    await sPill.waitFor(() => document.body.dataset.view, "boot", 120000);
    const pillHiddenWhenDialogOpen = await sPill.evaluate(() => {
      document.body.classList.add("global-search-dialog-open", "data-loading");
      document.body.dataset.loadingText = "test";
      const d = getComputedStyle(document.body, "::after").display;
      document.body.classList.remove("global-search-dialog-open", "data-loading");
      return d;
    });
    check("1.5.003 global search dialog suppresses overlapping top loading pill", pillHiddenWhenDialogOpen === "none", pillHiddenWhenDialogOpen);
    sPill.close();

    // Fresh home page (country chunk NOT loaded): search interestGroupFlavor by localized country name + entity icon badges + concurrent preserveState + locale loadingText
    const sEdge = await chrome.openPage({ width: 1440, height: 900 });
    await sEdge.goto(`${mainUrl}?lang=zh-Hans#/home`);
    await sEdge.waitFor(() => document.body.dataset.view === "home" && Boolean(window.VIC3_SEARCH_INDEX?.entries?.length), "home index ready", 120000);
    await sEdge.evaluate(() => document.querySelector("#globalSearchButton").click());
    await sEdge.waitFor(() => document.body.classList.contains("global-search-dialog-open"), "dialog open", 5000);
    const countryLoadedBefore = await sEdge.evaluate(() => loadedDataChunks.has("country"));
    await sEdge.evaluate(() => { const i = document.querySelector("#globalSearchDialogInput"); i.focus(); i.value = "东印度公司"; });
    await sEdge.key("Enter");
    const flavorInfo = await sEdge.evaluate(() => {
      const row = document.querySelector('[data-result-kind="interestGroupFlavor"][data-result-key="ig_armed_forces:ig_presidency_armies"]');
      return {
        found: Boolean(row),
        subtitle: row?.querySelector(".country-meta")?.textContent?.trim() || "",
        countryChunkStillUnloaded: !loadedDataChunks.has("country"),
      };
    });
    check(
      "1.5.003 fresh home search matches interestGroupFlavor by localized country alias and shows group subtitle without loading 60 MB country chunk",
      !countryLoadedBefore && flavorInfo.found && flavorInfo.subtitle === "军队" && flavorInfo.countryChunkStillUnloaded,
      JSON.stringify(flavorInfo),
    );

    // Search company immediately BEFORE warm-up finishes, then verify warmGlobalSearchBadgeChunks automatically re-renders the icon badge
    await sEdge.evaluate(() => { const i = document.querySelector("#globalSearchDialogInput"); i.focus(); i.value = "马克沃尔德"; });
    await sEdge.key("Enter");
    await sEdge.waitFor(() => Boolean(document.querySelector('[data-result-kind="company"] img')), "company badge auto-rendered", 20000);
    const hasCompanyImg = await sEdge.evaluate(() => Boolean(document.querySelector('[data-result-kind="company"] img')?.getAttribute("src")));
    check("1.5.003 global search renders company icon badge via lightweight background warm-up", hasCompanyImg);

    // Concurrent ensureDataChunks: non-preserve load started first + preserveState waiter joins -> search dialog input & page filter state preserved
    const concurrentPreserved = await sEdge.evaluate(async () => {
      state.tiers.add("empire");
      const i = document.querySelector("#globalSearchDialogInput");
      i.value = "大清";
      state.globalSearch = "大清";
      const p1 = ensureDataChunks(["character"]);
      const p2 = ensureDataChunks(["name-pool"], { preserveState: true, silent: true });
      await Promise.all([p1, p2]);
      return {
        tierKept: state.tiers.has("empire"),
        queryKept: state.globalSearch === "大清",
        inputKept: document.querySelector("#globalSearchDialogInput").value === "大清",
      };
    });
    check(
      "1.5.003 concurrent ensureDataChunks honors preserveState waiter and keeps open search dialog input",
      concurrentPreserved.tierKept && concurrentPreserved.queryKept && concurrentPreserved.inputKept,
      JSON.stringify(concurrentPreserved),
    );

    // Switching locale while data-loading is active updates body.dataset.loadingText
    const localeUpdatedText = await sEdge.evaluate(async () => {
      document.body.classList.add("data-loading");
      document.body.dataset.loadingText = t("ui.loadingPill");
      await switchLocale("en");
      const textEn = document.body.dataset.loadingText;
      document.body.classList.remove("data-loading");
      return textEn;
    });
    check("1.5.003 switching locale during loading updates loadingText", /Loading data/i.test(localeUpdatedText || ""), localeUpdatedText);
    sEdge.close();
  }

  check("no page errors (wide)", wide.errors.length === 0, wide.errors.slice(0, 2).join(" | "));
  wide.close();
} catch (error) {
  check("harness", false, error.stack || String(error));
} finally {
  chrome.kill();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
