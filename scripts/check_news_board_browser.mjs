// 资讯板块浏览器检查：路由与深链、分类/分页/搜索（含输入法组合输入）、文本转义、未读小红点、窄屏阅读、外部链接区、VC 站与 ERWR。
// 用法：node scripts/check_news_board_browser.mjs [mainUrl] [vcUrl] [erwrUrl]
// 需要先起三个预览服务，例如 scripts/serve_site.mjs site 4950 / site/vc 4951 / site/explorable-real-world-resources 4952。
import { startChrome, sleep } from "./lib/qa-cdp.mjs";

const [mainUrl = "http://127.0.0.1:4950/", vcUrl = "http://127.0.0.1:4951/", erwrUrl = "http://127.0.0.1:4952/"] = process.argv.slice(2);
const chrome = await startChrome(9344);
const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  -- ${detail}` : ""}`);
}

const desktop = { width: 1440, height: 900 };
const narrow = { width: 390, height: 844 };
const newsReady = () => document.querySelectorAll(".news-row").length > 0;
const homeReady = () => Boolean(document.querySelector(".home-links-icons, .home-links-strip"));

async function open(size, url, query, hash, ready) {
  const page = await chrome.openPage(size);
  await page.goto(`${url}${query}${hash}`);
  await page.waitFor(ready, `${url}${hash}`, 120000);
  await sleep(300);
  return page;
}
const pageErrors = (label, page) => check(`${label}: 0 JS 报错`, page.errors.length === 0, page.errors.slice(0, 2).join(" | "));

try {
  // ---------- 主站，中文 ----------
  let p = await open(desktop, mainUrl, "?lang=zh-Hans", "#/news", newsReady);
  const board = await p.evaluate(() => ({
    tabs: [...document.querySelectorAll(".news-board-tab")].map((b) => b.dataset.newsCategory),
    rows: document.querySelectorAll(".news-row").length,
    prevDisabled: document.querySelector('[data-news-page="previous"]').disabled,
    pageText: document.querySelector(".news-pagination span").textContent,
    qaLeft: /QA|Q&A/.test(document.querySelector(".news-board-tabs").textContent),
    navInLeft: Boolean(document.querySelector('.topbar-nav [data-nav-view="news"]')),
    button: (() => { const b = document.querySelector("#newsNavButton"); return b && !b.closest(".topbar-nav") && b.querySelector("img")?.src.includes("megaphone") && b.offsetParent !== null; })(),
  }));
  check("资讯页：5 个分类、无 QA", board.tabs.join() === "all,site,patch,diary,special" && !board.qaLeft, board.tabs.join());
  check("资讯页：每页 25 条、第 1 页上一页禁用", board.rows === 25 && board.prevDisabled, `${board.rows} ${board.pageText}`);
  check("右上角是喇叭按钮，左侧导航里没有资讯入口", board.button === true && !board.navInLeft);
  await p.evaluate(() => document.querySelector('[data-news-page="next"]').click());
  const page2 = await p.evaluate(() => document.querySelector(".news-pagination span").textContent);
  check("分页：下一页到第 2 页", /^第 2 \//.test(page2), page2);
  await p.evaluate(() => document.querySelector('[data-news-year="2025"]').click());
  check("年份筛选：只剩 2025 年", await p.evaluate(() => [...document.querySelectorAll(".news-row time")].every((t) => t.textContent.startsWith("2025"))));
  await p.evaluate(() => document.querySelector('[data-news-year="all"]').click());

  // 搜索：普通输入
  await p.evaluate(() => { const i = document.querySelector("#newsSearchInput"); i.focus(); i.value = "1.15"; i.dispatchEvent(new Event("input", { bubbles: true })); });
  const search = await p.evaluate(() => ({ rows: document.querySelectorAll(".news-row").length, focus: document.activeElement?.id }));
  check("搜索「1.15」：有结果且少于全部，输入框保持焦点", search.rows > 0 && search.rows < 25 + 1 && search.focus === "newsSearchInput", JSON.stringify(search));
  // 搜索：输入法组合输入——组合期间不重绘，结束后才筛选
  const ime = await p.evaluate(() => {
    const input = document.querySelector("#newsSearchInput");
    input.value = ""; input.dispatchEvent(new Event("input", { bubbles: true }));
    const fresh = document.querySelector("#newsSearchInput");
    fresh.focus(); fresh.__marker = true;
    const before = document.querySelectorAll(".news-row").length;
    fresh.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    fresh.value = "站";
    fresh.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true, data: "站" }));
    const duringSame = document.querySelector("#newsSearchInput") === fresh && fresh.__marker === true && document.querySelectorAll(".news-row").length === before;
    fresh.value = "站点";
    fresh.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "站点" }));
    const after = document.querySelector("#newsSearchInput");
    return {
      duringSame,
      afterValue: after.value,
      afterFocus: document.activeElement === after,
      onlySite: document.querySelectorAll(".news-row").length > 0 && [...document.querySelectorAll(".news-row")].every((r) => r.classList.contains("news-row--site")),
    };
  });
  check("输入法：组合期间不重绘", ime.duringSame);
  check("输入法：组合结束后按「站点」筛选，焦点与内容保留", ime.afterValue === "站点" && ime.afterFocus && ime.onlySite, JSON.stringify(ime));

  // 文本转义与链接协议
  const xss = await p.evaluate(() => {
    const parse = (html) => { const t = document.createElement("template"); t.innerHTML = html; return t.content; };
    const body = parse(newsBodyHtml('<img src=x onerror=window.__xss=1>\n【<script>1</script>】\n· <b>bold</b> "q" \'s\' &amp;'));
    const item = { id: 'x"><img src=x>', category: "patch", date: "2026-01-01", title: '"><img src=x onerror=window.__xss=1><script>1</script>', links: [{ lang: "en", source: "steam", url: "javascript:alert(1)" }, { lang: "en", source: "steam", url: 'https://example.com/?a="><img src=x>' }] };
    const row = parse(newsRowHtml(item));
    const home = parse(homeNewsItemHtml(item));
    const hrefs = (frag) => [...frag.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    return {
      bodyInjected: body.querySelectorAll("img,script,b").length,
      rowInjected: row.querySelectorAll("img,script").length + home.querySelectorAll("img,script").length,
      jsHref: [...hrefs(row), ...hrefs(home)].filter((h) => /^javascript:/i.test(h)).length,
      rowHrefs: hrefs(row),
      ran: window.__xss !== undefined,
    };
  });
  check("转义：正文与标题里的 HTML 不会生成标签", xss.bodyInjected === 0 && xss.rowInjected === 0 && !xss.ran, JSON.stringify(xss));
  check("链接只保留 https，javascript: 被丢弃", xss.jsHref === 0 && new Set(xss.rowHrefs).size === 1 && xss.rowHrefs[0].startsWith("https://example.com/"), JSON.stringify(xss.rowHrefs));
  pageErrors("主站资讯页", p);
  p.close();

  // 深链、无效 id、英文
  p = await open(desktop, mainUrl, "?lang=zh-Hans", "#/news/site-1.7.000", () => Boolean(document.querySelector(".news-reader")));
  const deep = await p.evaluate(() => ({
    title: document.querySelector(".news-reader h3")?.textContent,
    selected: document.querySelector(".news-row.is-selected strong")?.textContent,
    category: document.querySelector('.news-board-tab[aria-pressed="true"]')?.dataset.newsCategory,
    hash: location.hash,
  }));
  check("深链 #/news/site-1.7.000：阅读区、选中行、分类正确", deep.title === "站点 1.7.000" && deep.selected === "站点 1.7.000" && ["all", "site"].includes(deep.category), JSON.stringify(deep));
  await p.evaluate(() => { location.hash = "#/news/site-9.9.9"; });
  await p.waitFor(() => location.hash === "#/news" && document.querySelectorAll(".news-row").length > 0, "invalid id falls back");
  check("无效 id 回到 #/news", true);
  p.close();
  p = await open(desktop, mainUrl, "?lang=en", "#/news/site-1.7.000", () => Boolean(document.querySelector(".news-reader")));
  check("英文深链：标题与正文用英文", await p.evaluate(() => document.querySelector(".news-reader h3")?.textContent === "Site 1.7.000" && /News/.test(document.querySelector(".news-reader-body").textContent)));
  p.close();

  // 外部链接区（无阅读时右栏）
  for (const [lang, expectedGroups, expectedLinks, banned] of [["zh-Hans", 3, 7, "Parawikis"], ["en", 3, 7, "Parawikis"]]) {
    p = await open(desktop, mainUrl, `?lang=${lang}`, "#/news", () => Boolean(document.querySelector(".news-rail-box")));
    const rail = await p.evaluate(() => ({
      groups: document.querySelectorAll(".news-rail-group").length,
      links: [...document.querySelectorAll(".news-rail-group a")].map((a) => a.href),
      names: [...document.querySelectorAll(".news-rail-group a span:nth-child(2)")].map((s) => s.textContent),
      icons: document.querySelectorAll(".news-rail-group .link-icon").length,
    }));
    check(`外部链接区（${lang}）：${expectedGroups} 组 ${expectedLinks} 个、全是 https、都有图标、无 ${banned}`, rail.groups === expectedGroups && rail.links.length === expectedLinks && rail.links.every((h) => h.startsWith("https://")) && rail.icons === expectedLinks && !rail.names.join().includes(banned), rail.names.join(" / "));
    p.close();
  }

  // 未读小红点
  p = await open(desktop, mainUrl, "?lang=zh-Hans", "#/home", homeReady);
  await p.evaluate(() => { localStorage.removeItem("vicdata-news-seen"); location.reload(); });
  await p.waitFor(() => Boolean(document.querySelector(".home-links-icons")), "reload home");
  await sleep(600);
  const dot = () => p.evaluate(() => { const b = document.querySelector("#newsNavButton"); return { visible: !b.querySelector(".news-unread-dot").hidden, label: b.getAttribute("aria-label"), stored: localStorage.getItem("vicdata-news-seen"), latest: newsLatestSiteId() }; });
  let d = await dot();
  check("未读：首次访问显示小红点，aria-label 带「有新公告」", d.visible && d.label.includes("有新公告"), JSON.stringify(d));
  await p.evaluate(() => document.querySelector("#newsNavButton").click());
  await p.waitFor(newsReady, "news after click");
  d = await dot();
  check("未读：点开资讯后小红点消失并记住最新公告", !d.visible && d.stored === d.latest && !d.label.includes("有新公告"), JSON.stringify(d));
  await p.evaluate(() => { location.hash = "#/home"; location.reload(); });
  await p.waitFor(() => Boolean(document.querySelector(".home-links-icons")), "reload home 2");
  await sleep(600);
  d = await dot();
  check("未读：刷新首页后仍不显示", !d.visible, JSON.stringify(d));
  await p.evaluate(() => { localStorage.setItem("vicdata-news-seen", "site-0.0.1"); location.reload(); });
  await p.waitFor(() => Boolean(document.querySelector(".home-links-icons")), "reload home 3");
  await sleep(600);
  d = await dot();
  check("未读：有更新的公告时再次显示", d.visible, JSON.stringify(d));
  pageErrors("主站首页", p);
  p.close();

  // 窄屏阅读
  p = await open(narrow, mainUrl, "?lang=zh-Hans", "#/news/site-1.7.000", () => Boolean(document.querySelector(".news-reader")));
  const reading = await p.evaluate(() => ({
    reading: document.querySelector(".news-board-panel").dataset.reading,
    listHidden: getComputedStyle(document.querySelector(".news-board-listcol")).display === "none",
    back: getComputedStyle(document.querySelector(".news-reader-back")).display !== "none",
    button: document.querySelector("#newsNavButton").offsetParent !== null,
    overflow: document.documentElement.scrollWidth > innerWidth + 1,
  }));
  check("窄屏阅读：只显示阅读区、有返回链接、顶栏喇叭可见、无横向溢出", reading.reading === "true" && reading.listHidden && reading.back && reading.button && !reading.overflow, JSON.stringify(reading));
  await p.evaluate(() => document.querySelector(".news-reader-back").click());
  await p.waitFor(() => document.querySelector(".news-board-panel")?.dataset.reading === "false", "back to list");
  check("窄屏：返回后显示列表", await p.evaluate(() => getComputedStyle(document.querySelector(".news-board-listcol")).display !== "none" && location.hash === "#/news"));
  pageErrors("主站窄屏资讯页", p);
  p.close();

  // ---------- VC 站 ----------
  p = await open(desktop, vcUrl, "?lang=zh-Hans", "#/news", newsReady);
  const vc = await p.evaluate(() => ({
    tabs: [...document.querySelectorAll(".news-board-tab")].map((b) => b.dataset.newsCategory).join(),
    button: (() => { const b = document.querySelector("#newsNavButton"); return Boolean(b) && !b.hidden && b.offsetParent !== null; })(),
    reader: null,
  }));
  check("VC 站资讯板块：5 个分类，右上角按钮可见", vc.tabs === "all,site,patch,diary,special" && vc.button, vc.tabs);
  pageErrors("VC 资讯页", p);
  p.close();
  p = await open(desktop, vcUrl, "?lang=zh-Hans", "#/news/site-1.7.000", () => Boolean(document.querySelector(".news-reader")));
  check("VC 站：站内公告深链可读", await p.evaluate(() => document.querySelector(".news-reader h3")?.textContent === "站点 1.7.000"));
  p.close();
  p = await open(desktop, vcUrl, "?lang=zh-Hans", "#/home", homeReady);
  check("VC 首页：显示资讯/更新面板并保留文字链接", await p.evaluate(() => Boolean(document.querySelector(".home-news-panel")) && document.querySelectorAll(".home-links-strip a").length >= 3));
  pageErrors("VC 首页", p);
  p.close();

  // ---------- 真实资源站：没有资讯 ----------
  p = await open(desktop, erwrUrl, "?lang=zh-Hans", "#/news", () => Boolean(document.body.dataset.view));
  await sleep(1500);
  check("真实资源站：没有资讯按钮，#/news 回到首页", await p.evaluate(() => !document.querySelector("#newsNavButton") && document.body.dataset.view === "home"));
  pageErrors("真实资源站", p);
  p.close();
} finally {
  chrome.kill();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
process.exit(failed.length ? 1 : 0);
