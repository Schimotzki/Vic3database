import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { sleep, startChrome } from "./lib/qa-cdp.mjs";

const root = process.cwd();
const port = await freePort();
const debugPort = await freePort();

const srv = spawn(process.execPath, ["scripts/serve_site.mjs", path.join(root, "site"), String(port)], {
  stdio: "ignore",
  windowsHide: true,
});
const chrome = await startChrome(debugPort);

try {
  await waitServer(`http://127.0.0.1:${port}/index.html`);
  const page = await chrome.openPage({ width: 1440, height: 960 });

  // 1. 直接通过路由进入姓名池子板块
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/character/name-pools`);
  await page.waitFor(() => document.querySelectorAll(".name-pool-card").length === 322, "load 322 name pool cards", 20000);

  const overview = await page.evaluate(() => ({
    subbarVisible: !document.querySelector("#characterSubbar")?.hidden,
    subbarTabs: document.querySelectorAll("#characterSubbar [data-character-tab]").length,
    tabSelected: document.querySelector('#characterSubbar [data-character-tab="name-pools"]')?.getAttribute("aria-selected"),
    tabBadge: document.querySelector('#characterSubbar [data-character-tab="name-pools"] small')?.textContent?.trim(),
    cards: document.querySelectorAll(".name-pool-card").length,
    overviewStripCount: document.querySelectorAll(".name-pool-overview-strip").length,
    hasSearchInput: Boolean(document.querySelector(".result-head #namePoolResultSearch #namePoolSearchInput")),
    filtersDisplay: getComputedStyle(document.querySelector("#characterFilters")).display,
    sortDisplay: getComputedStyle(document.querySelector("#sortSelect")).display,
    resultText: document.querySelector("#resultCount")?.textContent?.trim(),
    overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
  }));
  assert.equal(overview.subbarVisible, true, "character subbar must be visible on name pools");
  assert.equal(overview.subbarTabs, 3, "character subbar must expose 3 subboard tabs");
  assert.equal(overview.tabSelected, "true");
  assert.equal(overview.tabBadge, "322");
  assert.equal(overview.cards, 322);
  assert.equal(overview.overviewStripCount, 0, "overview strip must be removed");
  assert.equal(overview.hasSearchInput, true, "top concise search input must render");
  assert.equal(overview.filtersDisplay, "none", "name pools must hide left filter sidebar");
  assert.notEqual(overview.sortDisplay, "none");
  assert.match(overview.resultText, /322/);
  assert.equal(overview.overflow, false, "desktop overview should not overflow horizontally");

  // 2. 跨文化姓名搜索（中/日/俄/韩/女性姓氏/重复块合并，且局部刷新不丢失搜索框焦点）
  const searchCases = [
    ["俾斯麦", "north_german"],
    ["権兵衛", "japanese"],
    ["Александр", "russian"],
    ["박", "korean"],
    ["Alexseyeva", "russian"],
    ["Areeb", "marathi"],
  ];
  for (const [query, expectedCulture] of searchCases) {
    await page.evaluate((q) => {
      window.__qaSearchQuery = q;
      const input = document.querySelector("#namePoolSearchInput");
      input.focus();
      input.value = q;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, query);
    await page.waitFor(
      () => {
        const hint = document.querySelector("#activeHint")?.textContent || "";
        const cards = [...document.querySelectorAll(".name-pool-card")];
        return hint.includes(window.__qaSearchQuery) && cards.length > 0 && cards.length < 322 && document.querySelectorAll(".name-pool-hit-chip").length > 0;
      },
      `cross-culture search for ${query}`,
      5000
    );
    const searchState = await page.evaluate(() => ({
      activeId: document.activeElement?.id || "",
      clearHidden: Boolean(document.querySelector("[data-name-pool-clear-search]")?.hidden),
      keys: [...document.querySelectorAll(".name-pool-card")].map((el) => el.dataset.namePoolKey),
    }));
    assert.equal(searchState.activeId, "namePoolSearchInput", `search "${query}" must keep focus on input`);
    assert.equal(searchState.clearHidden, false, `clear button should show for "${query}"`);
    assert.ok(searchState.keys.includes(expectedCulture), `search "${query}" should include "${expectedCulture}", got: ${searchState.keys.slice(0, 10).join(", ")}`);
  }

  // 点击顶部清除按钮恢复 322 文化
  await page.evaluate(() => {
    document.querySelector("[data-name-pool-clear-search]")?.click();
  });
  await page.waitFor(() => document.querySelectorAll(".name-pool-card").length === 322, "clear search back to 322 cultures");

  // 4. 排序器：按条目数排序，俄罗斯（936 条）应在最前列
  await page.evaluate(() => {
    const sel = document.querySelector("#sortSelect");
    sel.value = "count";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitFor(() => document.querySelector(".name-pool-card")?.dataset.namePoolKey === "russian", "sort by count places russian first");

  // 5. 详情页验证：japanese / russian / north_german / marathi / mashriqi
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/character/name-pools/japanese`);
  await page.waitFor(() => Boolean(document.querySelector(".name-pool-detail")) && document.querySelectorAll(".name-pool-entry-card").length > 100, "japanese detail page");
  const jpState = await page.evaluate(() => ({
    subbarVisible: !document.querySelector("#characterSubbar")?.hidden,
    title: document.querySelector(".name-pool-detail h2")?.textContent?.trim(),
    hasGonnohyoeNative: [...document.querySelectorAll(".name-pool-entry-native")].some((el) => el.textContent.includes("権兵衛")),
    hasLastFirstBadge: document.querySelector(".name-pool-meta-grid")?.textContent?.includes("姓前名后"),
    noticeCount: document.querySelectorAll(".name-pool-native-notice").length,
  }));
  assert.equal(jpState.subbarVisible, true, "character subbar must remain visible on detail page");
  assert.equal(jpState.hasGonnohyoeNative, true, "japanese detail must show native script 権兵衛");
  assert.equal(jpState.hasLastFirstBadge, true, "japanese detail must show last_first order");
  assert.equal(jpState.noticeCount, 0, "japanese should not show romanized_only notice");

  // 分签切换与字段显隐切换
  await page.evaluate(() => {
    document.querySelector('[data-name-pool-detail-pool="common_last_names"]')?.click();
  });
  await page.waitFor(() => document.querySelectorAll('[data-name-pool-section]').length === 1 && document.querySelector('[data-name-pool-section="common_last_names"]'), "switch to common_last_names tab");

  await page.evaluate(() => {
    document.querySelector('[data-name-pool-visible-field="native"]')?.click();
  });
  await page.waitFor(() => document.querySelectorAll(".name-pool-entry-native").length === 0, "hide native field toggle");
  await page.evaluate(() => {
    document.querySelector('[data-name-pool-visible-field="native"]')?.click();
  });
  await page.waitFor(() => document.querySelectorAll(".name-pool-entry-native").length > 0, "restore native field toggle");

  // 页内搜索
  await page.evaluate(() => {
    const input = document.querySelector("#namePoolDetailSearchInput");
    input.value = "Akiyama";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitFor(() => document.querySelectorAll(".name-pool-entry-card").length === 1, "detail search narrows to Akiyama");

  // 检查 mashriqi（仅官方拉丁转写诚实提示）与 marathi（合并 27 条常用姓氏）
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/character/name-pools/mashriqi`);
  await page.waitFor(() => Boolean(document.querySelector(".name-pool-native-notice")), "mashriqi shows romanized_only notice");

  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/character/name-pools/marathi`);
  await page.waitFor(() => Boolean(document.querySelector('[data-name-pool-section="common_last_names"]')), "marathi detail loads");
  const marathiLastCount = await page.evaluate(() => document.querySelectorAll('[data-name-pool-section="common_last_names"] .name-pool-entry-card').length);
  assert.equal(marathiLastCount, 27, "marathi common_last_names must show all 27 merged surnames");

  // 检查关联史实人物卡片（默认展开、最多 3 列、仅头像+名字、无截断）
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/character/name-pools/north_german`);
  await page.waitFor(() => document.querySelectorAll(".name-pool-character-card").length > 60, "north_german renders all related characters without 60-item truncation");
  const relCheck = await page.evaluate(() => {
    const details = document.querySelector(".name-pool-related-characters");
    const grid = document.querySelector(".name-pool-related-grid");
    const cols = grid ? getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length : 0;
    const cards = [...document.querySelectorAll(".name-pool-character-card")];
    const invalid = cards.filter((c) => !c.querySelector(".character-avatar-badge") || !c.querySelector(".name-pool-character-name")?.textContent?.trim()).length;
    return {
      isOpen: Boolean(details?.open),
      cols,
      count: cards.length,
      invalid,
    };
  });
  assert.equal(relCheck.isOpen, true, "related characters section should be open by default");
  assert.equal(relCheck.cols, 3, `related characters grid should have 3 columns on desktop, got ${relCheck.cols}`);
  assert.ok(relCheck.count > 60, `expected >60 north_german characters without truncation, got ${relCheck.count}`);
  assert.equal(relCheck.invalid, 0, "every related character card must contain both avatar and name");

  // 返回列表按钮
  await page.evaluate(() => {
    document.querySelector('[data-character-detail-back="name-pools"]')?.click();
  });
  await page.waitFor(() => location.hash === "#/character/name-pools" && document.querySelectorAll(".name-pool-card").length === 322, "back button returns to 322 list");

  // 5b. 随机姓名生成器测试（列表页可折叠面板 + 回退链 + 筛选联动 + ?generator=1 + 详情页锁定）
  const genInitialOpen = await page.evaluate(() => document.querySelector('[data-name-pool-gen-toggle]')?.getAttribute("aria-expanded"));
  assert.equal(genInitialOpen, "false", "list generator panel should be collapsed by default");

  await page.evaluate(() => {
    document.querySelector('[data-name-pool-gen-toggle]')?.click();
  });
  await page.waitFor(() => Boolean(document.querySelector(".name-pool-generator-body")), "expand generator panel");

  // 俄罗斯 + 女性 + 王室 + 5条
  await page.evaluate(() => {
    const sel = document.querySelector('[data-name-pool-gen-culture]');
    sel.value = "russian";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.evaluate(() => {
    document.querySelector('[data-name-pool-gen-gender="female"]')?.click();
    document.querySelector('[data-name-pool-gen-rank="regal"]')?.click();
    document.querySelector('[data-name-pool-gen-count="5"]')?.click();
    document.querySelector('[data-name-pool-gen-run]')?.click();
  });
  await page.waitFor(() => document.querySelectorAll(".name-pool-gen-card").length === 5, "generate 5 russian female regal names");
  const ruGen = await page.evaluate(() => {
    const cards = [...document.querySelectorAll(".name-pool-gen-card")];
    return {
      count: cards.length,
      allRussian: cards.every((c) => c.querySelector(".name-pool-gen-culture-link")?.getAttribute("href")?.includes("russian")),
      allCyrillic: cards.every((c) => /[\u0400-\u04ff]/.test(c.querySelector(".name-pool-gen-name-sub")?.textContent || "")),
      allFemaleRegalPool: cards.every((c) => c.querySelector(".name-pool-gen-meta")?.textContent?.includes("女性王室")),
    };
  });
  assert.equal(ruGen.count, 5);
  assert.equal(ruGen.allRussian, true, "all generated cards should belong to russian");
  assert.equal(ruGen.allCyrillic, true, "russian generated names should include Cyrillic native text");
  assert.equal(ruGen.allFemaleRegalPool, true, "russian female regal should hit female regal pools");

  // 北德意志 + 男性 + 贵族 + 1条（贵族姓氏命中 noble_last_names 属原版常规配置，不应标记完全池回退）
  await page.evaluate(() => {
    const sel = document.querySelector('[data-name-pool-gen-culture]');
    sel.value = "north_german";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector('[data-name-pool-gen-gender="male"]')?.click();
    document.querySelector('[data-name-pool-gen-rank="noble"]')?.click();
    document.querySelector('[data-name-pool-gen-count="1"]')?.click();
    document.querySelector('[data-name-pool-gen-run]')?.click();
  });
  await page.waitFor(() => document.querySelectorAll(".name-pool-gen-card").length === 1 && document.querySelector(".name-pool-gen-culture-link")?.getAttribute("href")?.includes("north_german"), "generate 1 north_german male noble name");
  const ngGen = await page.evaluate(() => {
    const card = document.querySelector(".name-pool-gen-card");
    return {
      hasFallbackBadge: Boolean(card?.querySelector(".pill.warn")),
      metaText: card?.querySelector(".name-pool-gen-meta")?.textContent || "",
    };
  });
  assert.equal(ngGen.hasFallbackBadge, false, "north_german male noble with noble_last_names should not display full fallback badge");
  assert.ok(ngGen.metaText.includes("男性常用名") && ngGen.metaText.includes("贵族姓氏"), `unexpected pool meta: ${ngGen.metaText}`);

  // 真实完全回退验证：大和 + 男性 + 王室 + 1条（大和无任何王室名/王室姓池，应完整标记池回退）
  await page.evaluate(() => {
    const sel = document.querySelector('[data-name-pool-gen-culture]');
    sel.value = "japanese";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector('[data-name-pool-gen-gender="male"]')?.click();
    document.querySelector('[data-name-pool-gen-rank="regal"]')?.click();
    document.querySelector('[data-name-pool-gen-count="1"]')?.click();
    document.querySelector('[data-name-pool-gen-run]')?.click();
  });
  await page.waitFor(() => document.querySelectorAll(".name-pool-gen-card").length === 1 && document.querySelector(".name-pool-gen-culture-link")?.getAttribute("href")?.includes("japanese"), "generate 1 japanese male regal fallback name");
  const jpRegalGen = await page.evaluate(() => {
    const card = document.querySelector(".name-pool-gen-card");
    return {
      hasFallbackBadge: Boolean(card?.querySelector(".pill.warn")),
      metaText: card?.querySelector(".name-pool-gen-meta")?.textContent || "",
    };
  });
  assert.equal(jpRegalGen.hasFallbackBadge, true, "japanese male regal should display fallback badge when no regal pool exists");
  assert.equal(jpRegalGen.metaText.includes("王室"), false, `japanese regal fallback pool meta should not claim regal tier: ${jpRegalGen.metaText}`);

  // 随机身份加权验证：大和 + 性别随机 + 身份随机 + 20条（仅从存在的平民/贵族池按权重抽样，不出现王室或池回退）
  await page.evaluate(() => {
    document.querySelector('[data-name-pool-gen-gender="random"]')?.click();
    document.querySelector('[data-name-pool-gen-rank="random"]')?.click();
    document.querySelector('[data-name-pool-gen-count="20"]')?.click();
    document.querySelector('[data-name-pool-gen-run]')?.click();
  });
  await page.waitFor(() => document.querySelectorAll(".name-pool-gen-card").length === 20, "generate 20 japanese weighted random rank names");
  const jpWeightedGen = await page.evaluate(() => {
    const cards = [...document.querySelectorAll(".name-pool-gen-card")];
    return {
      count: cards.length,
      fallbackCount: cards.filter((c) => Boolean(c.querySelector(".pill.warn"))).length,
      regalCount: cards.filter((c) => [...c.querySelectorAll(".name-pool-gen-tags .pill")].some((p) => p.textContent.trim() === "王室")).length,
    };
  });
  assert.equal(jpWeightedGen.count, 20);
  assert.equal(jpWeightedGen.fallbackCount, 0, "random rank weighted by existing pools should produce 0 fallback badges for japanese");
  assert.equal(jpWeightedGen.regalCount, 0, "random rank for japanese should never pick non-existent regal tier");

  // 顶部搜索 + __filtered__ 生成器联动
  await page.evaluate(() => {
    const input = document.querySelector("#namePoolSearchInput");
    input.value = "german";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitFor(() => {
    const cnt = document.querySelectorAll(".name-pool-card").length;
    return cnt > 0 && cnt < 322;
  }, "search narrows cultures before generator");
  await page.evaluate(() => {
    const sel = document.querySelector('[data-name-pool-gen-culture]');
    sel.value = "__filtered__";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector('[data-name-pool-gen-count="5"]')?.click();
    document.querySelector('[data-name-pool-gen-run]')?.click();
  });
  await page.waitFor(() => document.querySelectorAll(".name-pool-gen-card").length === 5, "filtered generator yields 5 names from searched cultures");

  await page.evaluate(() => { document.querySelector("[data-name-pool-clear-search]")?.click(); });
  await page.waitFor(() => document.querySelectorAll(".name-pool-card").length === 322, "clear search after generator check");

  // ?generator=1 直达自动展开 + 1920px 下 5 列 & 单次生成 20 条校验
  await page.setViewport({ width: 1920, height: 1080 });
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/character/name-pools?generator=1`);
  await page.waitFor(() => Boolean(document.querySelector(".name-pool-generator-body")), "?generator=1 auto-opens generator panel");
  await page.evaluate(() => {
    document.querySelector('[data-name-pool-gen-count="20"]')?.click();
    document.querySelector('[data-name-pool-gen-run]')?.click();
  });
  await page.waitFor(() => document.querySelectorAll(".name-pool-gen-card").length === 20, "generate 20 names at once");
  const gen20Check = await page.evaluate(() => {
    const grid = document.querySelector(".name-pool-gen-results");
    const cols = grid ? getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length : 0;
    return {
      count: document.querySelectorAll(".name-pool-gen-card").length,
      cols,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
    };
  });
  assert.equal(gen20Check.count, 20);
  assert.equal(gen20Check.cols, 5, `1920px generator grid should have 5 columns, got ${gen20Check.cols}`);
  assert.equal(gen20Check.overflow, false, "1920px 5-column generator should not overflow horizontally");
  await page.setViewport({ width: 1440, height: 960 });

  // 详情页快捷随机条 + 锁定姓氏重随测试
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/character/name-pools/russian`);
  await page.waitFor(() => Boolean(document.querySelector('[data-name-pool-detail-gen-run]')), "detail quick generator loads");
  await page.evaluate(() => {
    document.querySelector('[data-name-pool-detail-gen-run]')?.click();
  });
  await page.waitFor(() => Boolean(document.querySelector(".name-pool-detail-gen-result")), "detail quick generator produces result");
  const firstKeys = await page.evaluate(() => document.querySelector(".name-pool-detail-gen-meta code")?.textContent?.trim() || "");
  const initialLastKey = firstKeys.split("/")[1]?.trim() || "";
  assert.ok(initialLastKey.length > 0, "detail result should contain last name key");

  await page.evaluate(() => {
    document.querySelector('[data-name-pool-detail-lock="last"]')?.click();
  });
  await page.waitFor(() => document.querySelector('[data-name-pool-detail-lock="last"]')?.getAttribute("aria-pressed") === "true", "lock last name");
  await page.evaluate(() => {
    document.querySelector('[data-name-pool-detail-gen-run]')?.click();
  });
  await sleep(100);
  const secondKeys = await page.evaluate(() => document.querySelector(".name-pool-detail-gen-meta code")?.textContent?.trim() || "");
  const nextLastKey = secondKeys.split("/")[1]?.trim() || "";
  assert.equal(nextLastKey, initialLastKey, "locked last name must stay identical after re-roll");

  // 6. 英文界面检查（含生成器展开与抽名，无漏翻键且不出现汉字）
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=en#/character/name-pools?generator=1`);
  await page.waitFor(() => document.querySelectorAll(".name-pool-card").length === 322 && document.documentElement.lang === "en" && Boolean(document.querySelector(".name-pool-generator-body")), "english name pool list with generator open");
  await page.evaluate(() => {
    const sel = document.querySelector('[data-name-pool-gen-culture]');
    sel.value = "north_german";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector('[data-name-pool-gen-count="5"]')?.click();
    document.querySelector('[data-name-pool-gen-run]')?.click();
  });
  await page.waitFor(() => document.querySelectorAll(".name-pool-gen-card").length === 5, "english generator produces 5 cards");
  const enListCheck = await page.evaluate(() => {
    const text = document.body.innerText;
    const hanMatches = text.match(/[\u4e00-\u9fff]+/g) || [];
    return {
      hasRawKey: text.includes("board.namePool."),
      hanMatches,
    };
  });
  assert.equal(enListCheck.hasRawKey, false, "english view must not leak raw i18n keys");
  assert.deepEqual(enListCheck.hanMatches, [], `english list view with generator must contain no Hanzi, found: ${enListCheck.hanMatches.slice(0, 10).join(", ")}`);

  for (const ck of ["north_german", "russian", "mashriqi"]) {
    await page.goto(`http://127.0.0.1:${port}/index.html?lang=en#/character/name-pools/${ck}`);
    await page.waitFor(() => Boolean(document.querySelector(".name-pool-detail")) && document.querySelectorAll(".name-pool-entry-card").length > 0, `english detail ${ck}`);
    const enDetailCheck = await page.evaluate(() => {
      const text = document.body.innerText;
      const hanMatches = text.match(/[\u4e00-\u9fff]+/g) || [];
      return {
        hasZhToggle: Boolean(document.querySelector('[data-name-pool-visible-field="zh"]')),
        hanMatches,
        firstEntryText: document.querySelector(".name-pool-entry-card .name-pool-entry-zh")?.textContent?.trim() || "",
      };
    });
    assert.equal(enDetailCheck.hasZhToggle, false, `english detail ${ck} must hide zh field toggle`);
    assert.deepEqual(enDetailCheck.hanMatches, [], `english detail ${ck} must contain no Hanzi, found: ${enDetailCheck.hanMatches.slice(0, 10).join(", ")}`);
    assert.ok(enDetailCheck.firstEntryText.length > 0, `english detail ${ck} must show primary English name`);
  }

  // 7. 390px 窄屏检查（列表页 + 详情页均无横向溢出）
  await page.setViewport({ width: 390, height: 844 });
  await sleep(250);
  const mobileListOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  assert.equal(mobileListOverflow, false, "mobile 390px list view must not overflow horizontally");

  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh-Hans#/character/name-pools/russian`);
  await page.waitFor(() => Boolean(document.querySelector(".name-pool-detail")), "mobile russian detail");
  await sleep(200);
  const mobileDetailOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  assert.equal(mobileDetailOverflow, false, "mobile 390px detail view must not overflow horizontally");

  assert.deepEqual(page.errors, [], `unexpected runtime errors: ${page.errors.join(" | ")}`);
  console.log("name_pools_browser: ok (322 cultures, search, filters, sort, detail, en, mobile verified)");
} finally {
  chrome.kill();
  srv.kill();
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port: p } = server.address();
      server.close((err) => (err ? reject(err) : resolve(p)));
    });
  });
}

async function waitServer(url) {
  for (let i = 0; i < 50; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* waiting */ }
    await sleep(100);
  }
  throw new Error(`server not ready: ${url}`);
}
