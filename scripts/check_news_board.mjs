import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { readSiteAppSource, readSiteStyleSource } from "./site_frontend_sources.mjs";

const root = process.cwd();
const source = fs.readFileSync(path.join(root, "site", "news-data.js"), "utf8");
const index = fs.readFileSync(path.join(root, "site", "index.html"), "utf8");
const match = source.match(/window\.VIC3_NEWS_DATA\s*=\s*(\[[\s\S]*\]);\s*$/);
assert(match, "news-data.js must define VIC3_NEWS_DATA");
const items = JSON.parse(match[1]);

const categories = new Set(["patch", "diary", "qa", "special"]);
assert(items.every((item) => categories.has(item.category)), "news data categories must be patch, diary, qa or special (site announcements come from announcement-data.js)");
assert(new Set(items.map((item) => item.id)).size === items.length, "news ids must be unique");
assert(items.every((item) => /^\d{4}-\d{2}-\d{2}$/.test(item.date)), "news items must have ISO dates");
assert(items.every((item) => typeof item.title === "string" ? item.title : item.title?.zh || item.title?.en), "news items must have a title (string or {zh,en})");
assert(items.every((item) => Array.isArray(item.links) && item.links.length > 0), "news items need at least one link");
for (const item of items) {
  for (const link of item.links) {
    assert(/^https:\/\//.test(link.url), `news URL must use HTTPS: ${item.id}`);
    assert(["zh", "en"].includes(link.lang), `news link lang must be zh or en: ${item.id}`);
    assert(["steam", "bilibili", "youtube", "forum", "web"].includes(link.source), `unknown news link source ${link.source}: ${item.id}`);
  }
}
for (const id of ["patch-1.13.10", "patch-1.13.11", "patch-1.15.2", "patch-1.15.3"]) assert(items.some((item) => item.id === id), `news data must contain ${id}`);
const diaryItems = items.filter((item) => item.category === "diary");
assert(diaryItems.length >= 190, "news data must contain the developer diaries");
assert(diaryItems.every((item) => /^#\d+\s/.test(item.title)), "developer diary titles must begin with their number");
assert(diaryItems.some((item) => item.title.startsWith("#1 ")), "developer diary #1 title must be labeled");
assert(diaryItems.some((item) => item.title.startsWith("#184 ")), "developer diary #184 title must be labeled");
const diaryVideo = items.find((item) => item.id === "other-76");
assert.equal(diaryVideo?.category, "diary", "official videos titled Dev Diary must appear under developer diaries");
assert.match(diaryVideo?.title || "", /^#174 The Great Wave & Volume 3$/, "developer diary videos must display their diary number");
assert(items.some((item) => item.category === "special"), "news data must contain official videos and specials");
assert(items.some((item) => item.links.some((link) => link.lang === "zh" && link.source === "bilibili")), "news data must keep the Bilibili Chinese links");
assert.match(index, /src="news-data\.js\?v=/, "index must load the news data before the app scripts");
assert.match(index, /src="app\/news\.js\?v=/, "index must load the news board script");
assert.match(index, /<button id="newsNavButton"[^>]*data-nav-view="news"[^>]*>\s*<img[^>]*megaphone\.svg/, "the top-right News button must use the megaphone icon");
assert.doesNotMatch(index.match(/<nav class="topbar-nav"[\s\S]*?<\/nav>/)?.[0] || "", /data-nav-view="news"/, "the left navigation must not have a News entry");
assert.match(index, /class="news-unread-dot"/, "the News button must carry the unread dot");

const app = readSiteAppSource(root);
assert.match(app, /parts\[0\]\s*===\s*"news"/, "hash routing must handle the news board");
assert.match(app, /state\.newsSelected\s*=\s*parts\[1\]/, "hash routing must handle #/news/<id>");
assert.match(app, /function renderNewsBoard\(/, "news board renderer must exist");
assert.match(app, /function renderHomeNewsHtml\(/, "home news panel renderer must exist");
assert.match(app, /const HOME_NEWS_PAGE_SIZE = 8/, "home news panel shows eight items");
assert.match(app, /const NEWS_PAGE_SIZE = 25/, "news board page size must be twenty-five");
assert.match(app, /const newsCategoryKeys = \["all", "site", "patch", "diary", "special"\]/, "news board must list the five categories (no QA tab)");
assert.match(app, /data-news-category="\$\{key\}"/, "news category buttons must expose category values");
assert.match(app, /data-news-year=/, "news board must offer year filters");
assert.match(app, /id="newsSearchInput"/, "news board must offer search");
assert.match(app, /data-news-more/, "home news must expose the view-all button");
assert.match(app, /newsRailHtml/, "news board must reserve the external links rail");
assert.match(app, /localeRuntime\.current === "en" \? value\.en \|\| value\.zh : value\.zh \|\| value\.en/, "news titles must fall back between zh and en");
assert.match(app, /Number\(right\.lang === preferred\) - Number\(left\.lang === preferred\)/, "news links must put the interface language first");
assert.doesNotMatch(app, /newsCategoryLabels|visibleNewsItems/, "legacy news renderer must be removed");

const locales = ["zh-Hans", "en"].map((id) => fs.readFileSync(path.join(root, "site", "locales", `ui.${id}.js`), "utf8"));
for (const key of ["nav.news", "news.category.site", "news.category.special", "news.viewAll", "news.searchPlaceholder", "news.year", "news.backToList", "news.copyLink", "news.externalLinks", "news.source.bilibili", "news.source.steam"]) {
  for (const text of locales) assert(new RegExp(`"${key.replaceAll(".", "\\.")}":\\s*"[^"]+"`).test(text), `locale must define ${key}`);
}

// 外部链接图标必须内联（CSS mask 引用 SVG 文件在 file:// 下会被拦截，图标不显示）。
const linkIcons = fs.readFileSync(path.join(root, "site", "app", "link-icons.js"), "utf8");
assert.match(index, /src="app\/link-icons\.js\?v=[^"]+"[\s\S]*src="app\/news\.js/, "link-icons.js must load before news.js");
assert.doesNotMatch(app, /mask-image|-webkit-mask/, "news.js must not use CSS mask for link icons");
assert.doesNotMatch(readSiteStyleSource(root), /\.link-icon\s*\{[^}]*mask/, "link icon styles must not use mask");
for (const key of ["steam", "discord", "youtube", "reddit", "bilibili", "baidu", "tencentqq", "victoria3Wiki", "paradoxForum", "paradoxMods", "messagesSquare", "puzzle"]) {
  assert.match(linkIcons, new RegExp(`^  ${key}: "<svg`, "m"), `link-icons.js must define ${key}`);
}
assert(!/<script|\son\w+=/i.test(linkIcons), "inline link icons must not contain scripts or event handlers");
for (const [, key] of app.matchAll(/icon: "([A-Za-z0-9]+)"/g)) assert(new RegExp(`^  ${key}: `, "m").test(linkIcons), `catalog icon ${key} is missing from link-icons.js`);
{
  // 生成物与源文件同步：重新生成后内容不能变化
  const { execFileSync } = await import("node:child_process");
  const before = linkIcons;
  execFileSync(process.execPath, [path.join(root, "scripts", "build_link_icons.mjs")], { cwd: root, stdio: "ignore" });
  assert.equal(fs.readFileSync(path.join(root, "site", "app", "link-icons.js"), "utf8"), before, "link-icons.js is stale; run node scripts/build_link_icons.mjs");
}

const styles = readSiteStyleSource(root).replaceAll("\r\n", "\n");
for (const selector of [".news-board", ".news-board-split", ".news-pagination", ".news-reader", ".news-chip--site", ".home-news-tabs", ".home-news-more", ".home-links-strip"]) {
  assert(styles.includes(selector), `news styles must define ${selector}`);
}
assert.match(styles, /body\[data-view="news"\]\s+\.map-panel/, "news view must hide the map");
assert.match(styles, /\.news-board-panel\[data-reading="true"\]\s+\.news-board-listcol/, "narrow screens must switch between list and reader");

console.log(JSON.stringify({
  newsBoard: "ok",
  total: items.length,
  categories: Object.fromEntries([...categories].map((category) => [category, items.filter((item) => item.category === category).length])),
}, null, 2));
