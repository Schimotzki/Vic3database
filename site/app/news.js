// 资讯板块（#/news）、首页「资讯」面板与首页链接行。
// 数据：站内公告 announcement-data.js（title/body 中英）+ news-data.js（外链资讯）。
// 站内公告在板块内阅读（#/news/<id>，id 由标题里的"站点 x.y.z"得出，如 site-1.6.002）；外链条目点击后在新标签页打开。
const HOME_NEWS_PAGE_SIZE = 8;
const NEWS_PAGE_SIZE = 25;
const newsCategoryKeys = ["all", "site", "patch", "diary", "special"];
const homeNewsCategoryKeys = ["all", "site", "patch", "diary", "special"];
// 外部链接目录。icon 是 linkIconSvg（site/app/link-icons.js，由 scripts/build_link_icons.mjs 从 assets/brand-icons 与 lucide 图标生成）里的键。
// 为什么内联 SVG：用 CSS mask 引用 SVG 文件时，浏览器在 file:// 下会跨源拦截，图标显示不出来。
// 来源：Simple Icons（CC0）、lucide；victoria3Wiki、paradoxMods、paradoxForum 由官方图标位图描摹成单色矢量，见 assets/brand-icons/ATTRIBUTION.md。
// 注意：论坛图标与 Paradox Mods 图标共用 Paradox 盘龙标志，中文界面只放论坛、英文界面只放 Pmod，两者不同屏；以后若要同屏需给其一换图。
// 主站按界面语言分组显示；独立子站（VC）首页用文字链接。hidden:true 的链接暂不显示。
const externalLinkCatalog = {
  steam: { href: "https://store.steampowered.com/app/529340/", labelKey: "link.steam", icon: "steam" },
  bilibili: { href: "https://space.bilibili.com/3546875974126422", labelKey: "home.linkBilibili", icon: "bilibili" },
  forum: { href: "https://forum.paradoxplaza.com/forum/forums/victoria-3.1095/", labelKey: "home.linkForum", icon: "paradoxForum" },
  discord: { href: "https://discord.gg/victoriagamepdx", labelKey: "link.discord", icon: "discord" },
  youtube: { href: "https://www.youtube.com/@Victoria3Official", labelKey: "link.youtube", icon: "youtube" },
  wiki: { href: "https://vic3.paradoxwikis.com/Victoria_3_Wiki", labelKey: "link.wiki", icon: "victoria3Wiki" },
  parawikis: { href: "https://vic3.parawikis.com/wiki/%E9%A6%96%E9%A1%B5", labelKey: "link.parawikis", icon: "messagesSquare", hidden: true },
  tieba: { href: "https://tieba.baidu.com/f?kw=%E7%BB%B4%E5%A4%9A%E5%88%A9%E4%BA%9A3", labelKey: "link.tieba", icon: "baidu" },
  qqChannel: { href: "https://pd.qq.com/s/dv1dyvjbh", labelKey: "link.qqChannel", icon: "tencentqq" },
  reddit: { href: "https://www.reddit.com/r/victoria3/", labelKey: "link.reddit", icon: "reddit" },
  workshop: { href: "https://steamcommunity.com/app/529340/workshop/", labelKey: "link.workshop", icon: "steam" },
  paradoxMods: { href: "https://mods.paradoxplaza.com/games/victoria3", labelKey: "link.paradoxMods", icon: "paradoxMods" },
};
const externalLinkGroups = {
  "zh-Hans": [
    { key: "official", links: ["steam", "bilibili", "forum"] },
    { key: "wiki", links: ["wiki", "parawikis"] },
    { key: "community", links: ["tieba", "qqChannel", "workshop"] },
  ],
  en: [
    { key: "official", links: ["steam", "discord", "youtube"] },
    { key: "wiki", links: ["wiki", "parawikis"] },
    { key: "community", links: ["reddit", "workshop", "paradoxMods"] },
  ],
};
const standaloneExternalLinks = ["wiki", "parawikis", "forum", "bilibili"];

// 过滤 hidden 链接。
function visibleExternalLinks(keys) {
  return keys.filter((key) => !externalLinkCatalog[key].hidden);
}

function externalLinkGroupsForLocale() {
  return externalLinkGroups[localeRuntime.current === "en" ? "en" : "zh-Hans"]
    .map((group) => ({ ...group, links: visibleExternalLinks(group.links) }))
    .filter((group) => group.links.length);
}

function externalLinkIconHtml(link) {
  const svg = linkIconSvg[link.icon];
  return `<span class="link-icon" aria-hidden="true">${svg || ""}</span>`;
}
let newsItemsCache = null;

function newsLocaleText(value) {
  if (value && typeof value === "object") {
    return (localeRuntime.current === "en" ? value.en || value.zh : value.zh || value.en) || "";
  }
  return String(value ?? "");
}

function newsAllItems() {
  if (newsItemsCache) return newsItemsCache;
  // 无版本号的公告：id = site-<日期>-<序号>。公告文件里同一天是最新的在前，序号从最早一条往后数，
  // 所以同一天再新增公告不会改变已有公告的 id（深链稳定）。
  const perDateTotal = new Map();
  announcementItems.forEach((item) => perDateTotal.set(item.date, (perDateTotal.get(item.date) || 0) + 1));
  const perDateSeen = new Map();
  const site = announcementItems.map((item) => {
    const version = String(item.title).match(/站点\s*(\d+(?:\.\d+)+)/)?.[1];
    const position = (perDateSeen.get(item.date) || 0) + 1;
    perDateSeen.set(item.date, position);
    const id = version ? `site-${version}` : `site-${item.date}-${perDateTotal.get(item.date) - position + 1}`;
    return {
      id,
      category: "site",
      date: item.date,
      title: { zh: item.title, en: item.title_en || item.title },
      body: { zh: item.body, en: item.body_en || item.body },
      links: [],
    };
  });
  // 稳定排序：同一天内站内公告在前，其余保持数据文件顺序。
  newsItemsCache = [...site, ...newsItems].sort((left, right) => right.date.localeCompare(left.date));
  return newsItemsCache;
}

// 右上角资讯按钮的未读小红点：记住最后看过的最新站内公告 id；VC 站单独记，互不影响。
function newsSeenKey() {
  return standaloneSiteConfig ? "vicdata-news-seen-vc" : "vicdata-news-seen";
}

function newsLatestSiteId() {
  return newsAllItems().find((item) => item.category === "site")?.id || "";
}

function newsHasUnread() {
  const latest = newsLatestSiteId();
  if (!latest) return false;
  try {
    return localStorage.getItem(newsSeenKey()) !== latest;
  } catch {
    return false;
  }
}

function markNewsSeen() {
  try {
    localStorage.setItem(newsSeenKey(), newsLatestSiteId());
  } catch {
    // 无法写入本地存储时不显示小红点，也不报错。
  }
}

function updateNewsButton() {
  const button = document.querySelector("#newsNavButton");
  if (!button) return;
  const unread = newsHasUnread();
  button.querySelector(".news-unread-dot")?.toggleAttribute("hidden", !unread);
  const label = unread ? `${t("nav.news")} · ${t("news.hasNew")}` : t("nav.news");
  button.setAttribute("aria-label", label);
  button.title = label;
}

function newsTitle(item) {
  return newsLocaleText(item.title);
}

function stripNewsInlineMarkdown(text) {
  return String(text ?? "")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\*\*([^*\n]+?)\*\*/g, "$1");
}

function formatNewsInlineCodeOnly(text) {
  const source = String(text ?? "");
  const codePattern = /`([^`\n]+)`/g;
  let result = "";
  let lastIndex = 0;
  let match;
  while ((match = codePattern.exec(source)) !== null) {
    if (match.index > lastIndex) {
      result += escapeHtml(source.slice(lastIndex, match.index));
    }
    result += `<code class="news-inline-code">${escapeHtml(match[1])}</code>`;
    lastIndex = codePattern.lastIndex;
  }
  if (lastIndex < source.length) {
    result += escapeHtml(source.slice(lastIndex));
  }
  return result;
}

function formatNewsInlineHtml(text) {
  const source = String(text ?? "");
  const tokenPattern = /(`[^`\n]+`|\*\*[^*\n]+?\*\*)/g;
  let result = "";
  let lastIndex = 0;
  let match;
  while ((match = tokenPattern.exec(source)) !== null) {
    if (match.index > lastIndex) {
      result += escapeHtml(source.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("`")) {
      result += `<code class="news-inline-code">${escapeHtml(token.slice(1, -1))}</code>`;
    } else {
      result += `<strong>${formatNewsInlineCodeOnly(token.slice(2, -2))}</strong>`;
    }
    lastIndex = tokenPattern.lastIndex;
  }
  if (lastIndex < source.length) {
    result += escapeHtml(source.slice(lastIndex));
  }
  return result;
}

function newsSummary(item) {
  return stripNewsInlineMarkdown(newsLocaleText(item.body).replaceAll("\r\n", "\n").split(/\n\s*\n/)[0].trim());
}

// 当前界面语言对应的来源排在前面，其余作为备用来源。
function newsLinks(item) {
  const preferred = localeRuntime.current === "en" ? "en" : "zh";
  return (item.links || [])
    .filter((link) => /^https:\/\//i.test(String(link?.url)))
    .sort((left, right) => Number(right.lang === preferred) - Number(left.lang === preferred));
}

function newsLinkLabel(link) {
  return t(`news.source.${link.source}`);
}

function newsChipHtml(category) {
  return `<span class="news-chip news-chip--${category}">${escapeHtml(t(`news.chip.${category}`))}</span>`;
}

function newsLinkButtonsHtml(item) {
  return newsLinks(item).map((link, index) => `<a class="news-link-button${index ? " is-secondary" : ""}" href="${escapeHtml(link.url)}" target="_blank" rel="noreferrer">${escapeHtml(newsLinkLabel(link))} ↗</a>`).join("");
}

function newsBodyHtml(text) {
  const blocks = [];
  let list = null;
  for (const raw of String(text).replaceAll("\r\n", "\n").split("\n")) {
    const line = raw.trim();
    if (!line) {
      list = null;
    } else if (/^[【\[].+[】\]]$/u.test(line)) {
      list = null;
      blocks.push(`<div class="news-section-title">${formatNewsInlineHtml(line)}</div>`);
    } else if (/^[·•]\s*/u.test(line)) {
      if (!list) {
        list = [];
        blocks.push(list);
      }
      list.push(`<li>${formatNewsInlineHtml(line.replace(/^[·•]\s*/u, ""))}</li>`);
    } else {
      list = null;
      blocks.push(`<p>${formatNewsInlineHtml(line)}</p>`);
    }
  }
  return blocks.map((block) => (Array.isArray(block) ? `<ul>${block.join("")}</ul>` : block)).join("");
}

function newsCategoryCount(category) {
  const items = newsAllItems();
  return category === "all" ? items.length : items.filter((item) => item.category === category).length;
}

function newsYears() {
  return [...new Set(newsAllItems().map((item) => item.date.slice(0, 4)))].sort().reverse();
}

function newsFilteredItems() {
  const query = state.newsQuery.trim().toLowerCase();
  return newsAllItems().filter((item) => {
    if (state.newsCategory !== "all" && item.category !== state.newsCategory) return false;
    if (state.newsYear !== "all" && !item.date.startsWith(state.newsYear)) return false;
    if (!query) return true;
    const haystack = [item.id, item.date, newsLocaleText(item.title), typeof item.title === "object" ? Object.values(item.title).join(" ") : ""].join(" ").toLowerCase();
    return haystack.includes(query);
  });
}

function newsSiteItems() {
  return newsAllItems().filter((item) => item.category === "site");
}

// 路由 #/news/<id> 进入时调用：保证选中的站内公告在列表里可见，并翻到它所在的页。
function newsRevealSelected() {
  const item = state.newsSelected ? newsSiteItems().find((entry) => entry.id === state.newsSelected) : null;
  if (!item) {
    state.newsSelected = "";
    return false;
  }
  let list = newsFilteredItems();
  if (!list.includes(item)) {
    state.newsCategory = "site";
    state.newsYear = "all";
    state.newsQuery = "";
    list = newsFilteredItems();
  }
  state.newsPage = Math.floor(list.indexOf(item) / NEWS_PAGE_SIZE) + 1;
  return true;
}

function newsRowHtml(item) {
  const title = escapeHtml(newsTitle(item));
  const toUrl = (routePath) => (typeof buildAppUrl === "function" ? buildAppUrl(routePath) : `#${routePath}`);
  if (item.category === "site") {
    const selected = state.newsSelected === item.id;
    return `
      <a class="news-row news-row--site${selected ? " is-selected" : ""}" href="${escapeHtml(toUrl(`/news/${encodeURIComponent(item.id)}`))}"${selected ? ' aria-current="true"' : ""}>
        <time datetime="${escapeHtml(item.date)}">${escapeHtml(item.date)}</time>
        <strong>${title}</strong>
        <span class="news-row-meta">${newsChipHtml(item.category)}</span>
      </a>
    `;
  }
  const primary = newsLinks(item)[0];
  return `
    <article class="news-row">
      <time datetime="${escapeHtml(item.date)}">${escapeHtml(item.date)}</time>
      <strong>${primary ? `<a href="${escapeHtml(primary.url)}" target="_blank" rel="noreferrer">${title}</a>` : title}</strong>
      <span class="news-row-meta">${newsChipHtml(item.category)}${newsLinkButtonsHtml(item)}</span>
    </article>
  `;
}

function newsReaderHtml(item) {
  const siteItems = newsSiteItems();
  const index = siteItems.indexOf(item);
  const older = siteItems[index + 1];
  const newer = siteItems[index - 1];
  const toUrl = (routePath) => (typeof buildAppUrl === "function" ? buildAppUrl(routePath) : `#${routePath}`);
  const navLink = (target, label, arrowBefore) => (target
    ? `<a href="${escapeHtml(toUrl(`/news/${encodeURIComponent(target.id)}`))}">${arrowBefore ? "← " : ""}${escapeHtml(label)}　${escapeHtml(newsTitle(target))}${arrowBefore ? "" : " →"}</a>`
    : "");
  return `
    <article class="news-reader" aria-label="${escapeHtml(newsTitle(item))}">
      <a class="news-reader-back" href="${escapeHtml(toUrl("/news"))}">← ${escapeHtml(t("news.backToList"))}</a>
      <h3>${escapeHtml(newsTitle(item))}</h3>
      <div class="news-reader-meta">${newsChipHtml(item.category)}<time datetime="${escapeHtml(item.date)}">${escapeHtml(item.date)}</time><span>·</span><span>${escapeHtml(item.id)}</span></div>
      <div class="news-reader-body">${newsBodyHtml(newsLocaleText(item.body))}</div>
      <div class="news-reader-actions"><button type="button" class="news-link-button" data-news-copy="${escapeHtml(item.id)}">${escapeHtml(t("news.copyLink"))}</button></div>
      <nav class="news-reader-nav" aria-label="${escapeHtml(t("news.pagination"))}">
        <span>${navLink(older, t("news.older"), true) || escapeHtml(t("news.earliest"))}</span>
        <span>${navLink(newer, t("news.newer"), false) || escapeHtml(t("news.latest"))}</span>
      </nav>
    </article>
  `;
}

function newsRailHtml() {
  return `
    <aside class="news-rail">
      <section class="news-rail-box">
        <h3>${escapeHtml(t("news.externalLinks"))}</h3>
        ${externalLinkGroupsForLocale().map((group) => `
          <div class="news-rail-group">
            <h4>${escapeHtml(t(`news.linkGroup.${group.key}`))}</h4>
            <ul>${group.links.map((key) => {
    const link = externalLinkCatalog[key];
    return `<li><a href="${escapeHtml(link.href)}" target="_blank" rel="noreferrer">${externalLinkIconHtml(link)}<span>${escapeHtml(t(link.labelKey))}</span><em aria-hidden="true">↗</em></a></li>`;
  }).join("")}</ul>
          </div>
        `).join("")}
      </section>
    </aside>
  `;
}

function renderNewsBoard() {
  mapRuntime.filteredCountryTags = new Set();
  markNewsSeen();
  updateNewsButton();
  const searchHadFocus = document.activeElement?.id === "newsSearchInput";
  const caret = searchHadFocus ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  const items = newsFilteredItems();
  const pageCount = Math.max(1, Math.ceil(items.length / NEWS_PAGE_SIZE));
  state.newsPage = Math.min(Math.max(1, state.newsPage), pageCount);
  const pageItems = items.slice((state.newsPage - 1) * NEWS_PAGE_SIZE, state.newsPage * NEWS_PAGE_SIZE);
  const selected = state.newsSelected ? newsSiteItems().find((item) => item.id === state.newsSelected) : null;
  // 在「站内公告」分类下没有显式选中时，阅读区默认显示最新一条。
  const reader = selected || (state.newsCategory === "site" ? items[0] : null);
  els.resultCount.textContent = t("nav.news");
  els.activeHint.textContent = t("news.categoryCount", { category: t(`news.category.${state.newsCategory}`), count: localizedNumber(items.length) });
  els.countryList.className = "country-list news-board";
  els.detail.innerHTML = "";
  const emptyText = t("news.empty");
  els.countryList.innerHTML = `
    <section class="news-board-panel" aria-label="${escapeHtml(t("nav.news"))}" data-reading="${selected ? "true" : "false"}">
      <div class="news-board-heading">
        <div><h2>${escapeHtml(t("nav.news"))}</h2><p>${escapeHtml(t("news.description"))}</p></div>
        <label class="news-search"><span aria-hidden="true">⌕</span><input id="newsSearchInput" type="search" value="${escapeHtml(state.newsQuery)}" placeholder="${escapeHtml(t("news.searchPlaceholder"))}" aria-label="${escapeHtml(t("news.searchPlaceholder"))}" autocomplete="off"></label>
      </div>
      <nav class="news-board-tabs v3-subnav-rail" aria-label="${escapeHtml(t("news.categories"))}">
        ${typeof renderSubnavRailInnerHtml === "function"
          ? renderSubnavRailInnerHtml({
              ariaLabel: t("news.categories"),
              tablistClass: "news-board-tablist",
              tabs: newsCategoryKeys.map((key) => ({
                label: t(`news.category.${key}`),
                prefixHtml: key === "all" ? "" : `<i class="news-dot news-dot--${key}" aria-hidden="true"></i>`,
                active: state.newsCategory === key,
                showCount: true,
                count: localizedNumber(newsCategoryCount(key)),
                extraClass: "news-board-tab",
                attrs: [`data-news-category="${key}"`, `aria-pressed="${String(state.newsCategory === key)}"`],
              })),
            })
          : ""}
      </nav>
      <div class="news-board-years" role="group" aria-label="${escapeHtml(t("news.year"))}">
        <span>${escapeHtml(t("news.year"))}</span>
        ${["all", ...newsYears()].map((year) => `<button class="news-year" type="button" data-news-year="${year}" aria-pressed="${state.newsYear === year}">${year === "all" ? escapeHtml(t("news.category.all")) : year}</button>`).join("")}
      </div>
      <div class="news-board-split">
        <div class="news-board-listcol">
          <div class="news-board-list">${pageItems.length ? pageItems.map(newsRowHtml).join("") : `<p class="empty">${escapeHtml(emptyText)}</p>`}</div>
          <div class="news-pagination" aria-label="${escapeHtml(t("news.pagination"))}">
            <button type="button" data-news-page="previous"${state.newsPage === 1 ? " disabled" : ""}>${escapeHtml(t("news.previous"))}</button>
            <span>${escapeHtml(t("news.page", { page: localizedNumber(state.newsPage), count: localizedNumber(pageCount) }))}</span>
            <button type="button" data-news-page="next"${state.newsPage === pageCount ? " disabled" : ""}>${escapeHtml(t("news.next"))}</button>
          </div>
        </div>
        <div class="news-board-side" data-side="${reader ? "reader" : "rail"}">${reader ? newsReaderHtml(reader) : newsRailHtml()}</div>
      </div>
    </section>
  `;
  bindNewsBoardControls(items);
  if (searchHadFocus) {
    const input = els.countryList.querySelector("#newsSearchInput");
    input?.focus();
    if (caret && input) input.setSelectionRange(caret[0], caret[1]);
  }
  renderMap([]);
}

function bindNewsBoardControls() {
  const root = els.countryList;
  root.querySelectorAll("[data-news-category]").forEach((button) => {
    button.addEventListener("click", () => {
      state.newsCategory = button.dataset.newsCategory || "all";
      state.newsPage = 1;
      // 切换分类时离开站内公告详情，避免选中项不在新分类里。
      if (state.newsSelected) {
        state.newsSelected = "";
        replaceHash("/news");
      }
      renderNewsBoard();
    });
  });
  root.querySelectorAll("[data-news-year]").forEach((button) => {
    button.addEventListener("click", () => {
      state.newsYear = button.dataset.newsYear || "all";
      state.newsPage = 1;
      renderNewsBoard();
    });
  });
  root.querySelectorAll("[data-news-page]").forEach((button) => {
    button.addEventListener("click", () => {
      state.newsPage += button.dataset.newsPage === "next" ? 1 : -1;
      renderNewsBoard();
    });
  });
  const search = root.querySelector("#newsSearchInput");
  const applySearch = () => {
    if (state.newsQuery === search.value) return;
    state.newsQuery = search.value;
    state.newsPage = 1;
    renderNewsBoard();
  };
  bindSearchInput(search, applySearch);
  root.querySelector("[data-news-copy]")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    try {
      await navigator.clipboard.writeText(location.href);
      button.textContent = t("news.copied");
    } catch {
      button.textContent = location.href;
    }
  });
  if (typeof syncSubnavRailOverflow === "function") syncSubnavRailOverflow(root);
}

function newsHomeDate(date) {
  const newest = newsAllItems()[0]?.date.slice(0, 4);
  return date.startsWith(newest) ? date.slice(5) : date.slice(2);
}

function homeNewsItemHtml(item) {
  const title = escapeHtml(newsTitle(item));
  const isSite = item.category === "site";
  const primary = isSite ? null : newsLinks(item)[0];
  const href = isSite ? `#/news/${encodeURIComponent(item.id)}` : primary?.url || "#/news";
  const external = !isSite && primary ? ' target="_blank" rel="noreferrer"' : "";
  return `
    <a class="home-news-item" href="${escapeHtml(href)}"${external}>
      <time datetime="${escapeHtml(item.date)}">${escapeHtml(newsHomeDate(item.date))}</time>
      <span class="news-item-copy">
        <strong>${title}</strong>
        <small>${newsChipHtml(item.category)}${isSite ? `<span class="news-item-summary">${escapeHtml(newsSummary(item))}</span>` : ""}</small>
      </span>
    </a>
  `;
}

function newsVcSiteItems() {
  return newsSiteItems().filter((item) => {
    const zh = `${item.title?.zh || ""} ${item.body?.zh || ""}`;
    const en = `${item.title?.en || ""} ${item.body?.en || ""}`;
    const combined = `${zh}\n${en}`;
    if (!/Victorian Century|维多利亚世纪|\bVC\b/i.test(combined)) return false;
    if (/Victorian Century 站不受影响|Victorian Century 站内容不变|主站与真实资源站内容不变/.test(zh)) {
      return /【VC/.test(zh);
    }
    if (/Victorian Century 本次保持现有版本/.test(zh) && !/【VC/.test(zh)) return false;
    return true;
  });
}

function renderVcHomeNewsHtml() {
  const vcItems = newsVcSiteItems();
  const shownItems = vcItems.slice(0, HOME_NEWS_PAGE_SIZE);
  const heading = translateMessage("news.vcHeading", localeRuntime.current === "en" ? "VC Changelog" : "VC 更新记录");
  return `
    <section class="home-side-panel home-news-panel home-vc-news-panel">
      <div class="home-side-heading"><h2>${escapeHtml(heading)}</h2><span>${escapeHtml(t("news.latestCount", { count: localizedNumber(shownItems.length) }))}</span></div>
      <div class="home-news-list">
        ${shownItems.length ? shownItems.map(homeNewsItemHtml).join("") : `<p class="empty">${escapeHtml(t("news.empty"))}</p>`}
      </div>
      <button class="home-news-more" type="button" data-news-more>${escapeHtml(t("news.viewAll"))} →</button>
    </section>
  `;
}

function renderHomeNewsHtml() {
  const items = newsAllItems().filter((item) => state.homeNewsCategory === "all" || item.category === state.homeNewsCategory).slice(0, HOME_NEWS_PAGE_SIZE);
  return `
    <section class="home-side-panel home-news-panel">
      <div class="home-side-heading"><h2>${escapeHtml(t("nav.news"))}</h2><span>${escapeHtml(t("news.latestCount", { count: localizedNumber(HOME_NEWS_PAGE_SIZE) }))}</span></div>
      <div class="home-news-tabs" role="group" aria-label="${escapeHtml(t("news.categories"))}">
        ${homeNewsCategoryKeys.map((key) => `<button class="home-news-tab" type="button" data-home-news-category="${key}" aria-pressed="${state.homeNewsCategory === key}">${escapeHtml(t(`news.homeTab.${key}`))}</button>`).join("")}
      </div>
      <div class="home-news-list">
        ${items.length ? items.map(homeNewsItemHtml).join("") : `<p class="empty">${escapeHtml(t("news.empty"))}</p>`}
      </div>
      <button class="home-news-more" type="button" data-news-more>${escapeHtml(t("news.viewAll"))} →</button>
    </section>
  `;
}

function renderHomeLinksHtml() {
  // 独立子站（VC）暂沿用原来的 4 个文字链接。
  if (standaloneSiteConfig) {
    return `
      <nav class="home-links-strip" aria-label="${escapeHtml(t("home.links"))}">
        <b>${escapeHtml(t("home.links"))}</b>
        ${visibleExternalLinks(standaloneExternalLinks).map((key) => `<a href="${escapeHtml(externalLinkCatalog[key].href)}" target="_blank" rel="noreferrer">${escapeHtml(t(externalLinkCatalog[key].labelKey))}</a>`).join("")}
      </nav>
    `;
  }
  return `
    <nav class="home-links-icons" aria-label="${escapeHtml(t("home.links"))}">
      ${externalLinkGroupsForLocale().map((group) => `
        <span class="home-links-group">${group.links.map((key) => {
    const link = externalLinkCatalog[key];
    const label = t(link.labelKey);
    return `<a href="${escapeHtml(link.href)}" target="_blank" rel="noreferrer" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${externalLinkIconHtml(link)}</a>`;
  }).join("")}</span>
      `).join("")}
    </nav>
  `;
}

function bindHomeNewsControls() {
  els.detail.querySelectorAll("[data-home-news-category]").forEach((button) => {
    button.addEventListener("click", () => {
      state.homeNewsCategory = button.dataset.homeNewsCategory || "all";
      renderHomeBoard();
    });
  });
  els.detail.querySelector("[data-news-more]")?.addEventListener("click", () => {
    pushHash("/news");
    if (typeof handleRouteNavigation === "function") handleRouteNavigation(true);
  });
}
