/**
 * Browser end-to-end verification for the Realism AI History Line (RA) standalone characters-only subsite (site/ra).
 *
 * Usage:
 *   node scripts/check_realism_ai_character_site_browser.mjs
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { sleep, startChrome } from "./lib/qa-cdp.mjs";

const root = process.cwd();
const siteDir = path.join(root, "site", "ra");
const port = await freePort();
const debugPort = await freePort();

const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

const httpErrors = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
  const pathname = decodeURIComponent(url.pathname);
  const requested = path.resolve(siteDir, pathname === "/" ? "" : pathname.slice(1));
  if (requested !== siteDir && !requested.startsWith(`${siteDir}${path.sep}`)) {
    res.writeHead(403);
    res.end("Forbidden");
    httpErrors.push({ status: 403, url: req.url });
    return;
  }
  const target = fs.statSync(requested, { throwIfNoEntry: false })?.isDirectory()
    ? path.join(requested, "index.html")
    : requested;
  fs.readFile(target, (error, body) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      if (!pathname.endsWith("/favicon.ico")) {
        httpErrors.push({ status: 404, url: req.url });
      }
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      "Content-Type": mime[ext] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(body);
  });
});

await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
const chrome = await startChrome(debugPort);

try {
  const page = await chrome.openPage({ width: 1440, height: 960 });

  // 注入 console.error 收集器并适配 RA 专属首页跳转
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans`);
  await page.waitFor(
    () => Boolean(document.querySelector('[data-ra-home-action="characters"]')) || document.querySelectorAll(".character-dense-card").length >= 10,
    "RA home or characters loaded (zh-Hans)",
  );
  await page.evaluate(() => {
    window.__raConsoleErrors = [];
    const origErr = console.error;
    console.error = (...args) => {
      window.__raConsoleErrors.push(args.map(String).join(" "));
      return origErr.apply(console, args);
    };
  });

  const homeState = await page.evaluate(() => {
    const detailEl = document.querySelector("#detail");
    const badgesText = document.querySelector("#raHeroBadges")?.textContent || "";
    const noticeText = document.querySelector("#raScopeNotice")?.textContent || "";
    const raImgs = [...document.querySelectorAll('img[src*="dlc_ra_plus.png"]')];
    return {
      view: document.body.dataset.view,
      hasCharactersBtn: Boolean(document.querySelector('[data-ra-home-action="characters"]')),
      actionCards: document.querySelectorAll(".ra-action-card").length,
      detailHiddenOnHome: detailEl ? getComputedStyle(detailEl).display === "none" : true,
      hasSearchInput: Boolean(document.querySelector("#raInlineSearch")),
      badgesText,
      noticeText,
      raIconSquare: raImgs.length > 0 && raImgs.every((img) => img.complete && img.naturalWidth > 0 && img.naturalWidth === img.naturalHeight),
      brokenImages: [...document.querySelectorAll("img")].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.getAttribute("src")),
    };
  });
  assert.equal(homeState.view, "home", "RA subsite should land on home view");
  assert.equal(homeState.detailHiddenOnHome, true, "home view should hide #detail for centered single-column layout");
  assert.equal(homeState.hasSearchInput, true, "home view should render #raInlineSearch");
  assert.equal(homeState.actionCards, 4, "home view should render 4 .ra-action-card portals");
  assert.match(homeState.badgesText, /仅人物资料/, "home badges should state characters-only scope");
  assert.match(homeState.badgesText, /授权/, "home badges should state RA authors authorization");
  assert.match(homeState.noticeText, /不包含.*其他内容/, "scope notice should state no other RA mod content is included");
  assert.match(homeState.noticeText, /授权/, "scope notice should state RA authors authorization");
  assert.equal(homeState.raIconSquare, true, "dlc_ra_plus.png should be square-centered with naturalWidth === naturalHeight");
  assert.deepEqual(homeState.brokenImages, [], `broken images on home view: ${homeState.brokenImages}`);

  // 0a. 默认开启“隐藏玩家彩蛋”时，首页卡片计数与即时搜索均应隐藏彩蛋条目（24 名角色 / 18 项特质）
  const homeCardSummary = await page.evaluate(() => (
    [...document.querySelectorAll(".ra-action-card")].map((c) => c.textContent || "").join(" | ")
  ));
  assert.match(homeCardSummary, /3[，,]?380|3380/, `expected 3380 default visible characters on home cards, got ${homeCardSummary}`);
  assert.match(homeCardSummary, /193/, `expected 193 default visible traits on home cards, got ${homeCardSummary}`);
  for (const hiddenQuery of ["布花鼠", "邓三科", "raroles"]) {
    await page.evaluate((q) => {
      const input = document.querySelector("#raInlineSearch");
      input.value = q;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, hiddenQuery);
    await page.waitFor(
      () => !document.querySelector("#raSearchDropdown")?.hidden,
      `inline dropdown settled for hidden query ${hiddenQuery}`,
    );
    const hiddenDropdownState = await page.evaluate(() => ({
      picks: document.querySelectorAll('#raSearchDropdown [data-ra-pick-kind="character"], #raSearchDropdown [data-ra-pick-kind="trait"]').length,
      hasEmpty: Boolean(document.querySelector("#raSearchDropdown .ra-search-empty")),
      text: document.querySelector("#raSearchDropdown")?.textContent?.trim() || "",
    }));
    assert.equal(hiddenDropdownState.picks, 0, `player easter-egg query ${hiddenQuery} should be hidden by default, got ${hiddenDropdownState.text}`);
    assert.equal(hiddenDropdownState.hasEmpty, true, `expected empty search hint for hidden query ${hiddenQuery}`);
  }
  await page.evaluate(() => {
    const input = document.querySelector("#raInlineSearch");
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

  // 0b. 实测首页即时搜索交互：输入“孙逸仙” -> 出现下拉匹配 -> 点击直达详情页，再返回首页
  await page.evaluate(() => {
    const input = document.querySelector("#raInlineSearch");
    input.value = "孙逸仙";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitFor(
    () => document.querySelectorAll('#raSearchDropdown [data-ra-pick-kind="character"]').length > 0,
    "home inline search dropdown populated for 孙逸仙",
  );
  await page.evaluate(() => {
    document.querySelector('#raSearchDropdown [data-ra-pick-kind="character"]')?.click();
  });
  await page.waitFor(
    () => document.body.dataset.view === "character" && document.body.classList.contains("detail-page") && Boolean(document.querySelector(".character-detail")),
    "inline search item navigates to character detail page",
  );
  await page.evaluate(() => { window.location.hash = "#/home"; });
  await page.waitFor(() => document.body.dataset.view === "home" && Boolean(document.querySelector('[data-ra-home-action="characters"]')), "returned to RA home view");

  if (homeState.hasCharactersBtn) {
    await page.evaluate(() => {
      document.querySelector('[data-ra-home-action="characters"]')?.click();
    });
    await page.waitFor(() => document.querySelectorAll(".character-dense-card").length >= 10, "RA characters loaded from home (zh-Hans)");
  }

  // 1. 进入人物列表，验证人物数、2 个 Tab、RA 筛选按钮及图元完整性
  const zhSummary = await page.evaluate(() => {
    const tabs = [...document.querySelectorAll("[data-character-tab]")].map((b) => b.dataset.characterTab);
    const raAddedBtn = document.querySelector('[data-char-vc-change="added"]');
    const raAdjBtn = document.querySelector('[data-char-vc-change="adjusted"]');
    return {
      view: document.body.dataset.view,
      title: document.title,
      tabs,
      resultCount: document.querySelector("#resultCount")?.textContent || "",
      cards: document.querySelectorAll(".character-dense-card").length,
      portraitBadges: document.querySelectorAll(".character-avatar-badge.is-portrait img").length,
      raAddedText: raAddedBtn?.textContent?.trim() || "",
      raAdjText: raAdjBtn?.textContent?.trim() || "",
      topbarNavs: [...document.querySelectorAll(".topbar-nav button")].map((b) => b.textContent.trim()),
      brokenImages: [...document.querySelectorAll("img")].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.getAttribute("src")),
    };
  });
  assert.equal(zhSummary.view, "character");
  assert.match(zhSummary.title, /RA历史时间线/);
  assert.deepEqual(zhSummary.tabs, ["characters", "traits"], "characters-only subsite should show exact 2 tabs");
  assert.match(zhSummary.resultCount, /3[，,]?380|3380/, `expected 3380 characters with default easter-egg hiding, got ${zhSummary.resultCount}`);
  assert.equal(zhSummary.raAddedText, "RA 新增");
  assert.equal(zhSummary.raAdjText, "RA 修改");
  assert.deepEqual(zhSummary.brokenImages, [], `broken images on initial load: ${zhSummary.brokenImages}`);

  if (zhSummary.portraitBadges > 0) {
    await page.evaluate(() => {
      document.querySelector('[data-character-view-mode="gallery"]')?.click();
    });
    await page.waitFor(() => document.querySelectorAll(".character-gallery-card img").length >= 6, "gallery portrait cards rendered", 15000);
    await page.waitFor(() => [...document.querySelectorAll(".character-gallery-card img")].every((img) => img.complete), "gallery portrait imgs loaded", 15000);
    const galleryBroken = await page.evaluate(() => (
      [...document.querySelectorAll(".character-gallery-card img")]
        .filter((img) => img.naturalWidth === 0)
        .map((img) => img.getAttribute("src"))
    ));
    assert.deepEqual(galleryBroken, [], `broken gallery portrait images: ${galleryBroken}`);
    await page.evaluate(() => {
      document.querySelector('[data-character-view-mode="list"]')?.click();
    });
    await page.waitFor(() => document.querySelectorAll(".character-dense-card").length >= 10, "switch back to list view", 15000);
  }

  // 2. 展开全部折叠筛选组，检验 RA 新增意识形态/宗教图标无破图
  await page.evaluate(() => {
    document.querySelectorAll("#characterFilters details.character-filter-group").forEach((d) => { d.open = true; });
  });
  await page.waitFor(() => [...document.querySelectorAll("#characterFilters img")].every((img) => img.complete), "filter icons complete");
  const filterBroken = await page.evaluate(() => (
    [...document.querySelectorAll("#characterFilters img")]
      .filter((img) => img.naturalWidth === 0)
      .map((img) => img.getAttribute("src"))
  ));
  assert.deepEqual(filterBroken, [], `broken icons in RA filter panel: ${filterBroken}`);

  // 3. 点击 "RA 新增" 筛选，校验角标为 dlc_ra_plus.png 且图片加载正常，以及全部元数据分块均已就位
  await page.evaluate(() => {
    document.querySelector('[data-char-vc-change="added"]').click();
  });
  await page.waitFor(() => !/3[，,]?380/.test(document.querySelector("#resultCount")?.textContent || ""), "RA 新增 filter applied");
  await page.waitFor(() => [...document.querySelectorAll(".character-dense-card img")].every((img) => img.complete), "RA filtered card imgs loaded");
  const raAddedState = await page.evaluate(() => {
    const cornerImgs = [...document.querySelectorAll(".character-corner-icon.is-vc img")];
    return {
      resultCount: document.querySelector("#resultCount")?.textContent || "",
      cards: document.querySelectorAll(".character-dense-card").length,
      cornerCount: cornerImgs.length,
      allUseRaPng: cornerImgs.length > 0 && cornerImgs.every((img) => img.getAttribute("src") === "assets/dlc/dlc_ra_plus.png" && img.naturalWidth > 0),
      broken: [...document.querySelectorAll("img")].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.getAttribute("src")),
      runtimeCounts: {
        laws: typeof laws !== "undefined" ? laws.length : 0,
        lawGroups: typeof lawGroups !== "undefined" ? lawGroups.length : 0,
        ideologies: typeof ideologies !== "undefined" ? ideologies.length : 0,
        technologies: typeof technologies !== "undefined" ? technologies.length : 0,
        companies: typeof companies !== "undefined" ? companies.length : 0,
        contentEvents: typeof contentEvents !== "undefined" ? contentEvents.length : 0,
        journalEntries: typeof journalEntries !== "undefined" ? journalEntries.length : 0,
        decisions: typeof decisions !== "undefined" ? decisions.length : 0,
      },
    };
  });
  assert.ok(raAddedState.cards > 0 && raAddedState.allUseRaPng, "RA Added filter cards should show dlc_ra_plus.png");
  assert.deepEqual(raAddedState.broken, [], `broken images after RA filter: ${raAddedState.broken}`);
  assert.ok(raAddedState.runtimeCounts.laws >= 180, `expected >= 180 laws, got ${raAddedState.runtimeCounts.laws}`);
  assert.ok(raAddedState.runtimeCounts.lawGroups >= 26, `expected >= 26 lawGroups, got ${raAddedState.runtimeCounts.lawGroups}`);
  assert.ok(raAddedState.runtimeCounts.ideologies >= 300, `expected >= 300 ideologies, got ${raAddedState.runtimeCounts.ideologies}`);
  assert.ok(raAddedState.runtimeCounts.technologies >= 190, `expected >= 190 technologies, got ${raAddedState.runtimeCounts.technologies}`);
  assert.ok(raAddedState.runtimeCounts.companies >= 240, `expected >= 240 companies, got ${raAddedState.runtimeCounts.companies}`);
  assert.ok(raAddedState.runtimeCounts.contentEvents >= 300, `expected >= 300 contentEvents, got ${raAddedState.runtimeCounts.contentEvents}`);

  // 3b. 验证悬停带有法律立场的意识形态图标时，Tooltip 能渲染出完整的中文法律态度行
  const hoveredIdeologyKey = await page.evaluate(() => {
    const chips = [...document.querySelectorAll('[data-concept-kind="ideology"]')];
    const target = chips.find((el) => {
      const ideo = typeof ideologyByKey !== "undefined" ? ideologyByKey.get(el.dataset.conceptKey) : null;
      return ideo && (ideo.law_stances || []).length > 0;
    });
    if (!target) return "";
    const rect = target.getBoundingClientRect();
    target.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, clientX: rect.left + 4, clientY: rect.top + 4 }));
    return target.dataset.conceptKey || "";
  });
  assert.ok(hoveredIdeologyKey, "expected an ideology chip with law_stances");
  await page.waitFor(() => !document.querySelector("#conceptTooltip")?.hidden, "ideology tooltip visible", 5000);
  const tooltipCheck = await page.evaluate((ideologyKey) => {
    const tip = document.querySelector("#conceptTooltip");
    const lines = [...(tip?.querySelectorAll(".ideology-tooltip-attitude-line") || [])].map((n) => n.textContent.trim());
    const hasRawLawKey = lines.some((l) => /\blaw_[a-z0-9_]+\b/.test(l));
    return {
      tested: true,
      ideologyKey,
      tipVisible: Boolean(tip && !tip.hidden),
      lineCount: lines.length,
      hasRawLawKey,
      sampleLine: lines[0] || "",
    };
  }, hoveredIdeologyKey);
  assert.equal(tooltipCheck.tipVisible, true, "ideology tooltip should be visible on hover");
  assert.ok(tooltipCheck.lineCount > 0, "ideology tooltip should show law stance attitude lines");
  assert.equal(tooltipCheck.hasRawLawKey, false, `tooltip contains raw untranslated law_ key: ${tooltipCheck.sampleLine}`);

  // 3c. 验证关联公司详情卡（公司图标正常加载）及关联 RA 事件/日志标题（非裸 ID）
  const refTargets = await page.evaluate(() => {
    const withCompany = (characterRecords || []).find((c) => (c.references?.companies || []).length > 0);
    const withRaEvent = (characterRecords || []).find((c) => c.vc_change_kind === "added" && (c.references?.events || []).length > 0);
    return {
      companyCharKey: withCompany?.key || "",
      eventCharKey: withRaEvent?.key || "",
    };
  });
  if (refTargets.companyCharKey) {
    await page.evaluate((k) => { window.location.hash = `#/character/${encodeURIComponent(k)}`; }, refTargets.companyCharKey);
    await page.waitFor(() => Boolean(document.querySelector(".character-company-ref-card")), "company ref card opened");
    await page.waitFor(() => [...document.querySelectorAll(".character-company-ref-card img")].every((img) => img.complete), "company icon loaded");
    const compBroken = await page.evaluate(() => [...document.querySelectorAll(".character-company-ref-card img")].filter((img) => img.naturalWidth === 0).map((img) => img.getAttribute("src")));
    assert.deepEqual(compBroken, [], `broken company icon(s): ${compBroken}`);
  }
  if (refTargets.eventCharKey) {
    await page.evaluate((k) => { window.location.hash = `#/character/${encodeURIComponent(k)}`; }, refTargets.eventCharKey);
    await page.waitFor(() => Boolean(document.querySelector(".character-content-link")), "event/journal ref card opened");
    const evLinks = await page.evaluate(() => [...document.querySelectorAll(".character-content-link")].map((el) => ({
      title: el.querySelector("strong")?.textContent?.trim() || "",
      id: el.querySelector("code")?.textContent?.trim() || "",
    })));
    assert.ok(evLinks.length > 0 && evLinks.every((x) => x.title.length > 0), "content reference cards should have titles");
    const deadLinks = await page.evaluate(() => (
      [...document.querySelectorAll('.character-detail a[href^="#/event/"], .character-detail a[href^="#/decision/"], .character-detail a[href^="#/journal/"], .character-detail a[href^="#/company/"], .character-detail a[href^="#/country/"], .character-detail a[href^="#/ideology/"], .character-detail a[href^="#/culture/"], .character-detail a[href^="#/religion/"], .character-detail a[href^="#/interest-group/"]')].length
    ));
    assert.equal(deadLinks, 0, "RA detail page must render unenabled board references as static non-linking badges");
  }

  // 返回列表页再跑后续测试
  await page.evaluate(() => { window.location.hash = "#/character"; });
  await page.waitFor(() => document.querySelectorAll(".character-dense-card").length >= 10, "returned to list view");
  await page.evaluate(() => { document.querySelector("[data-char-reset]").click(); });
  await page.waitFor(() => /3[，,]?380/.test(document.querySelector("#resultCount")?.textContent || ""), "reset before vc added filter");
  await page.evaluate(() => { document.querySelector('[data-char-vc-change="added"]').click(); });
  await page.waitFor(() => !/3[，,]?380/.test(document.querySelector("#resultCount")?.textContent || ""), "RA 新增 filter re-applied");

  // 4. 点开一名带国家胶囊的 RA 新增人物详情页，再点击国家胶囊触发反向筛选
  await page.evaluate(() => {
    const card = [...document.querySelectorAll(".character-dense-card")].find((el) => el.querySelector('.pill[data-concept-kind="country"]'));
    card?.click();
  });
  await page.waitFor(() => Boolean(document.querySelector(".character-detail")), "character detail opened");
  const detailState = await page.evaluate(() => {
    const countryLink = document.querySelector('.character-detail .pill[data-concept-kind="country"]');
    return {
      hasHero: Boolean(document.querySelector(".character-detail-hero")),
      title: document.querySelector(".character-hero-title-row h2")?.textContent?.trim() || "",
      countryHref: countryLink?.getAttribute("href") || "",
      broken: [...document.querySelectorAll(".character-detail img")].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.getAttribute("src")),
    };
  });
  assert.equal(detailState.hasHero, true);
  assert.ok(detailState.title.length > 0);
  assert.deepEqual(detailState.broken, [], `broken images in detail: ${detailState.broken}`);
  assert.equal(detailState.countryHref, "", "country pill in RA character detail must render as non-linking <span> without dead href");

  await page.evaluate(() => {
    const pill = document.querySelector('.character-detail .pill[data-concept-kind="country"]');
    pill.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  });
  await page.waitFor(() => !document.body.classList.contains("detail-page") && document.querySelectorAll(".character-dense-card").length > 0 && state.characterSearch.length > 0, "right-clicking country pill returns to filtered list");

  // 4b. 验证详情页浏览器 history.back() 返回列表，以及访问隐藏子路由 #/character/name-pools 被重定向回 #/character
  await page.evaluate(() => {
    document.querySelector(".character-dense-card")?.click();
  });
  await page.waitFor(() => document.body.classList.contains("detail-page") && Boolean(document.querySelector(".character-detail")), "open detail for history.back() check");
  await page.evaluate(() => { history.back(); });
  await page.waitFor(() => !document.body.classList.contains("detail-page") && document.querySelectorAll(".character-dense-card").length > 0, "history.back() from character detail restores list");

  await page.evaluate(() => { window.location.hash = "#/character/name-pools"; });
  await page.waitFor(() => location.hash.startsWith("#/character") && !location.hash.includes("name-pools") && state.characterTab === "characters", "RA #/character/name-pools redirects to #/character");

  // 5b. 核验 2 例补拍人物详情页肖像正常加载
  const recapturedTargets = [
    { templateKey: "fra_buisson_character_template", expectedFile: "dna_ferdinand_buisson.webp" },
    { templateKey: "ecchi_tib_dorzhiev_character_template", expectedFile: "ecchi_dna_agvan_dorzhiev.webp" },
  ];
  const recapturedChecks = [];
  for (const target of recapturedTargets) {
    await page.evaluate((key) => {
      location.hash = `#/character/${key}`;
    }, target.templateKey);
    await page.waitFor(
      () => document.body.classList.contains("detail-page") && Boolean(document.querySelector(".character-detail-portrait img")),
      `recaptured portrait detail loaded (${target.templateKey})`,
    );
    await page.waitFor(
      () => {
        const img = document.querySelector(".character-detail-portrait img");
        return Boolean(img && img.complete);
      },
      `recaptured portrait img settled (${target.templateKey})`,
    );
    const shotState = await page.evaluate(() => {
      const img = document.querySelector(".character-detail-portrait img");
      return {
        src: img?.getAttribute("src") || "",
        complete: Boolean(img?.complete),
        naturalWidth: img?.naturalWidth || 0,
        naturalHeight: img?.naturalHeight || 0,
      };
    });
    assert.ok(shotState.src.includes(target.expectedFile), `expected ${target.expectedFile}, got ${shotState.src}`);
    assert.ok(shotState.complete && shotState.naturalWidth > 0 && shotState.naturalHeight > 0, `recaptured portrait failed to load: ${JSON.stringify(shotState)}`);
    recapturedChecks.push({ template: target.templateKey, ...shotState });
  }
  await page.evaluate(() => {
    document.querySelector("[data-character-detail-back]")?.click();
  });
  await page.waitFor(() => !document.body.classList.contains("detail-page"), "back to list after recaptured portrait checks");

  // 清空筛选并切至「人物特质」Tab（默认隐藏 18 项彩蛋特质，共 193 个特质）
  await page.evaluate(() => { document.querySelector("[data-char-reset]").click(); });
  await page.waitFor(() => /3[，,]?380/.test(document.querySelector("#resultCount")?.textContent || ""), "reset restored 3380");
  await page.evaluate(() => { document.querySelector('[data-character-tab="traits"]').click(); });
  await page.waitFor(() => document.querySelectorAll(".character-trait-card").length === 193, "193 character traits rendered", 20000);
  await page.evaluate(async () => {
    const scroller = document.querySelector(".results") || document.scrollingElement;
    if (scroller) {
      for (let y = 0; y <= scroller.scrollHeight; y += 300) {
        scroller.scrollTop = y;
        await new Promise((r) => setTimeout(r, 30));
      }
      scroller.scrollTop = 0;
    }
    for (const img of document.querySelectorAll(".character-trait-card img")) {
      if (!img.complete) img.loading = "eager";
    }
  });
  await page.waitFor(() => [...document.querySelectorAll(".character-trait-card img")].every((img) => img.complete), "trait icons loaded", 20000);
  const traitsState = await page.evaluate(() => ({
    count: document.querySelectorAll(".character-trait-card").length,
    resultCount: document.querySelector("#resultCount")?.textContent || "",
    raIcons: document.querySelectorAll(".character-trait-card .character-corner-icon.is-vc").length,
    broken: [...document.querySelectorAll(".character-trait-card img")].filter((img) => img.naturalWidth === 0).map((img) => img.getAttribute("src")),
  }));
  assert.equal(traitsState.count, 193);
  assert.ok(traitsState.raIcons >= 65, `expected >= 65 RA added/adjusted trait icons when easter eggs hidden, got ${traitsState.raIcons}`);
  assert.deepEqual(traitsState.broken, [], `broken trait icons: ${traitsState.broken}`);

  // 6. 打开一名 RA 新增特质详情页
  await page.evaluate(() => {
    const card = [...document.querySelectorAll(".character-trait-card")].find((el) => el.querySelector(".character-corner-icon.is-vc"));
    card?.click();
  });
  await page.waitFor(() => Boolean(document.querySelector(".character-trait-detail")), "RA trait detail rendered");

  // 7. 打开全局搜索弹窗（搜索 Bismarck 有结果；搜索彩蛋角色/特质应无结果）以及“关于”弹窗
  await page.evaluate(() => { document.querySelector("#globalSearchButton").click(); });
  await page.waitFor(() => !document.querySelector("#globalSearchDialog")?.hidden, "global search opened");
  for (const hiddenQuery of ["布花鼠", "raroles"]) {
    await page.evaluate((q) => {
      const input = document.querySelector("#globalSearchDialogInput");
      input.value = q;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, hiddenQuery);
    await sleep(80);
    const hiddenHits = await page.evaluate(() => document.querySelectorAll("[data-global-dialog-result]").length);
    assert.equal(hiddenHits, 0, `global search should hide ${hiddenQuery} by default`);
  }
  await page.evaluate(() => {
    const input = document.querySelector("#globalSearchDialogInput");
    input.value = "Bismarck";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitFor(() => document.querySelectorAll("[data-global-dialog-result]").length > 0, "global search returned Bismarck");
  await page.evaluate(() => { document.querySelector("#globalSearchCloseButton").click(); });

  await page.evaluate(() => { document.querySelector("#aboutNavButton").click(); });
  await page.waitFor(() => !document.querySelector("#infoDialog")?.hidden, "about dialog opened");
  const aboutText = await page.evaluate(() => document.querySelector("#infoDialogBody")?.textContent || "");
  assert.match(aboutText, /Realism AI History Line/);
  assert.match(aboutText, /授权/);
  assert.match(aboutText, /3[，,]?380/);
  assert.match(aboutText, /193/);
  await page.evaluate(() => { document.querySelector("#infoDialogCloseButton").click(); });

  // 7b. 设置弹窗精简校验 & 开关隐藏玩家彩蛋（3380/193 <-> 3404/211）与 localStorage 持久化校验
  await page.evaluate(() => { window.location.hash = "#/character"; });
  await page.waitFor(() => /3[，,]?380/.test(document.querySelector("#resultCount")?.textContent || ""), "back on character list 3380 before settings check");
  await page.evaluate(() => { document.querySelector("#settingsNavButton").click(); });
  await page.waitFor(() => !document.querySelector("#infoDialog")?.hidden && Boolean(document.querySelector("#hidePlayerEasterEggsSetting")), "settings dialog opened with easter-egg toggle");
  const settingsInitial = await page.evaluate(() => ({
    checkboxIds: [...document.querySelectorAll('#infoDialogBody input[type="checkbox"]')].map((el) => el.id),
    checked: Boolean(document.querySelector("#hidePlayerEasterEggsSetting")?.checked),
    bodyText: document.querySelector("#infoDialogBody")?.textContent || "",
  }));
  assert.deepEqual(settingsInitial.checkboxIds, ["hidePlayerEasterEggsSetting"], "RA settings should hide legacy 4 toggles and show only #hidePlayerEasterEggsSetting");
  assert.equal(settingsInitial.checked, true, "hidePlayerEasterEggsSetting should default to checked");
  assert.match(settingsInitial.bodyText, /隐藏玩家彩蛋/);

  // 关闭隐藏 -> 人物恢复 3,404，特质恢复 211，全球搜索可查到“布花鼠”与“raroles”
  await page.evaluate(() => { document.querySelector("#hidePlayerEasterEggsSetting").click(); });
  await page.waitFor(() => /3[，,]?404/.test(document.querySelector("#resultCount")?.textContent || ""), "disabling easter-egg filter restores 3404 characters");
  await page.evaluate(() => { document.querySelector("#infoDialogCloseButton").click(); });

  await page.evaluate(() => { document.querySelector('[data-character-tab="traits"]').click(); });
  await page.waitFor(() => document.querySelectorAll(".character-trait-card").length === 211, "disabling easter-egg filter restores 211 traits", 20000);

  await page.evaluate(() => { document.querySelector("#globalSearchButton").click(); });
  await page.waitFor(() => !document.querySelector("#globalSearchDialog")?.hidden, "global search opened with easter eggs visible");
  for (const visibleQuery of ["布花鼠", "raroles"]) {
    await page.evaluate((q) => {
      const input = document.querySelector("#globalSearchDialogInput");
      input.value = q;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, visibleQuery);
    await page.waitFor(() => document.querySelectorAll("[data-global-dialog-result]").length > 0, `global search finds ${visibleQuery} once easter eggs shown`);
  }
  await page.evaluate(() => { document.querySelector("#globalSearchCloseButton").click(); });

  await page.evaluate(() => { document.querySelector("#aboutNavButton").click(); });
  await page.waitFor(() => !document.querySelector("#infoDialog")?.hidden, "about dialog reopened with full dataset");
  const aboutFullText = await page.evaluate(() => document.querySelector("#infoDialogBody")?.textContent || "");
  assert.match(aboutFullText, /3[，,]?404/);
  assert.match(aboutFullText, /211/);
  await page.evaluate(() => { document.querySelector("#infoDialogCloseButton").click(); });

  // 刷新页面验证 localStorage 持久化（先跳出再重新加载整页以执行完整冷启动 init）
  await page.goto("about:blank");
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/character`);
  await page.waitFor(() => /3[，,]?404/.test(document.querySelector("#resultCount")?.textContent || ""), "persisted unhidden state (3404) after reload");
  await page.evaluate(() => { document.querySelector("#settingsNavButton").click(); });
  await page.waitFor(() => Boolean(document.querySelector("#hidePlayerEasterEggsSetting")), "settings reopened after reload");
  const persistedChecked = await page.evaluate(() => Boolean(document.querySelector("#hidePlayerEasterEggsSetting")?.checked));
  assert.equal(persistedChecked, false, "hidePlayerEasterEggsSetting=false should persist across reload");

  // 重新开启恢复默认隐藏态 (3,380 / 193)
  await page.evaluate(() => { document.querySelector("#hidePlayerEasterEggsSetting").click(); });
  await page.waitFor(() => /3[，,]?380/.test(document.querySelector("#resultCount")?.textContent || ""), "re-enabling easter-egg filter restores 3380 characters");
  await page.evaluate(() => { document.querySelector("#infoDialogCloseButton").click(); });
  await page.evaluate(() => { document.querySelector('[data-character-tab="traits"]').click(); });
  await page.waitFor(() => document.querySelectorAll(".character-trait-card").length === 193, "re-enabling easter-egg filter restores 193 traits", 20000);

  // 8. 切换到英文首页，校验即时搜索前缀不截断（输入 "li"）+ history.back() 回首页 + 英文人物列表/设置弹窗
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=en#/home`);
  await page.waitFor(() => Boolean(document.querySelector("#raInlineSearch")), "RA English home loaded");
  await page.evaluate(() => {
    window.__raConsoleErrors = [];
    const origErr = console.error;
    console.error = (...args) => {
      window.__raConsoleErrors.push(args.map(String).join(" "));
      return origErr.apply(console, args);
    };
    const input = document.querySelector("#raInlineSearch");
    input.value = "li";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitFor(() => document.querySelectorAll('#raSearchDropdown [data-ra-pick-kind="character"]').length > 0, "EN inline search 'li' dropdown");
  const liPrefixHitCount = await page.evaluate(() => (
    [...document.querySelectorAll('#raSearchDropdown [data-ra-pick-kind="character"] strong')]
      .filter((el) => /^li/i.test((el.textContent || "").trim())).length
  ));
  assert.ok(liPrefixHitCount >= 3, `EN inline search 'li' must preserve prefix matches, got ${liPrefixHitCount}`);

  await page.evaluate(() => { document.querySelector('[data-ra-home-action="characters"]')?.click(); });
  await page.waitFor(() => document.body.dataset.view === "character" && document.querySelectorAll(".character-dense-card").length >= 10, "RA characters loaded from EN home card");
  await page.evaluate(() => { history.back(); });
  await page.waitFor(() => document.body.dataset.view === "home" && Boolean(document.querySelector("#raInlineSearch")), "history.back() from EN character list returns to RA home");

  await page.goto(`http://127.0.0.1:${port}/index.html?lang=en#/character`);
  await page.waitFor(() => document.querySelectorAll(".character-dense-card").length >= 10, "RA characters loaded (en)");
  await page.evaluate(() => {
    window.__raConsoleErrors = [];
    const origErr = console.error;
    console.error = (...args) => {
      window.__raConsoleErrors.push(args.map(String).join(" "));
      return origErr.apply(console, args);
    };
  });
  await page.evaluate(() => { document.querySelector("#settingsNavButton").click(); });
  await page.waitFor(() => Boolean(document.querySelector("#hidePlayerEasterEggsSetting")), "en settings dialog opened");
  const enSettingsState = await page.evaluate(() => ({
    checkboxIds: [...document.querySelectorAll('#infoDialogBody input[type="checkbox"]')].map((el) => el.id),
    text: document.querySelector("#infoDialogBody")?.textContent || "",
  }));
  assert.deepEqual(enSettingsState.checkboxIds, ["hidePlayerEasterEggsSetting"]);
  assert.match(enSettingsState.text, /Hide player easter-egg/);
  await page.evaluate(() => { document.querySelector("#infoDialogCloseButton").click(); });
  const enSummary = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    title: document.title,
    raAddedText: document.querySelector('[data-char-vc-change="added"]')?.textContent?.trim() || "",
    raAdjText: document.querySelector('[data-char-vc-change="adjusted"]')?.textContent?.trim() || "",
    consoleErrors: window.__raConsoleErrors || [],
  }));
  assert.equal(enSummary.lang, "en");
  assert.match(enSummary.title, /Realism AI History Line/);
  assert.equal(enSummary.raAddedText, "RA Added");
  assert.equal(enSummary.raAdjText, "RA Modified");
  assert.deepEqual(enSummary.consoleErrors, [], `EN console.error entries: ${enSummary.consoleErrors.join(" | ")}`);

  // 9. 移动端窄屏（375x812）#navigationDrawer 导航抽屉可打开且含可点击板块按钮
  const mobilePage = await chrome.openPage({ width: 375, height: 812 });
  try {
    await mobilePage.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/home`);
    await mobilePage.waitFor(() => Boolean(document.querySelector("#navigationDrawerButton")), "mobile drawer button ready");
    await mobilePage.evaluate(() => { document.querySelector("#navigationDrawerButton").click(); });
    await mobilePage.waitFor(() => Boolean(document.querySelector("#navigationDrawer")?.open), "mobile navigation drawer opened");
    const drawerCheck = await mobilePage.evaluate(() => {
      const buttons = [...document.querySelectorAll("#navigationDrawerContent button")].map((b) => ({
        text: (b.textContent || "").trim(),
        navView: b.dataset.navView || "",
        navRoute: b.dataset.navRoute || "",
      }));
      return {
        buttons,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
      };
    });
    assert.ok(drawerCheck.buttons.length >= 2, `mobile drawer must show flat nav tabs, got ${JSON.stringify(drawerCheck.buttons)}`);
    assert.equal(drawerCheck.overflow, false, "mobile 375px RA home must not overflow horizontally");
    await mobilePage.evaluate(() => {
      document.querySelector('#navigationDrawerContent button[data-nav-route="/character/traits"]')?.click();
    });
    await mobilePage.waitFor(() => document.body.dataset.view === "character" && document.querySelectorAll(".character-trait-card").length === 193, "mobile drawer switches to traits");
    assert.deepEqual(mobilePage.errors, [], `Mobile page errors: ${mobilePage.errors.join(" | ")}`);
  } finally {
    mobilePage.close();
  }

  await sleep(300);
  assert.deepEqual(page.errors, [], `Runtime page errors: ${page.errors.join(" | ")}`);
  assert.deepEqual(httpErrors, [], `HTTP >=400 requests: ${JSON.stringify(httpErrors)}`);

  console.log(JSON.stringify({
    check_realism_ai_character_site_browser: "ok",
    home_landing_tested: homeState.hasCharactersBtn && homeState.view === "home",
    zh_result_count: zhSummary.resultCount,
    portrait_badges_on_page1: zhSummary.portraitBadges,
    ra_added_sample_count: raAddedState.resultCount,
    runtime_counts: raAddedState.runtimeCounts,
    ideology_tooltip_check: tooltipCheck,
    recaptured_portraits_checked: recapturedChecks,
    traits_count: traitsState.count,
    traits_with_ra_badge: traitsState.raIcons,
    en_labels: [enSummary.raAddedText, enSummary.raAdjText],
    http_errors: httpErrors.length,
    page_errors: page.errors.length,
  }, null, 2));
} finally {
  chrome.kill();
  server.close();
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port: p } = srv.address();
      srv.close(() => resolve(p));
    });
  });
}
