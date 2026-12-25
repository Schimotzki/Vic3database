import fs from "node:fs";
import path from "node:path";
import { readSiteAppSource, readSiteStyleSource } from "./site_frontend_sources.mjs";

const root = process.cwd();
const indexSource = readText("site/index.html");
const announcementSource = readText("announcements.md");
const appSource = readSiteAppSource(root);
const stylesSource = readSiteStyleSource(root);
const homeFunction = functionSource("renderHomeBoard");
const homeNewsFunction = functionSource("renderHomeNewsHtml");
const failures = [];
const icons = [
  "waving_flag.png",
  "nationalism.png",
  "identification_documents.png",
  "state.png",
  "companies.png",
  "democracy.png",
  "icon_achievements_enabled.png",
  "academia.png",
  "grand_strategy_games_prestige.png",
  "manufacturies.png",
  "law_enforcement.png",
];
const contentIcons = [
  "assets/event-icons/event_icons/event_default.webp",
  "assets/event-icons/event_icons/event_protest.webp",
  "assets/event-icons/event_icons/event_default_option.webp",
  "assets/home/icon_achievements_enabled.png",
];
const categories = ["domestic", "society", "economy", "military", "technology", "game"];

expect(homeFunction.includes("const entries = ["), "homepage should define its entry data");
expect(indexSource.includes('app/characters.js'), "homepage must load the character board module before initialization");
expect(indexSource.includes('app/name-pools.js'), "homepage must load the name-pool board module before initialization");
expect(indexSource.includes('app/military.js'), "homepage must load the military board module before initialization");
expect(indexSource.includes('data-nav-group="military"'), "top navigation must expose the military group");
expect(homeFunction.includes('view: "military"'), "homepage must expose the military entry");
expect(homeFunction.includes('category: "military"'), "homepage must expose a military category");
expect((homeFunction.match(/icon: "/g) || []).length === 22, "homepage should define eighteen board entries and four tool entries");
for (const view of ["country", "law", "ideology", "interest-group", "party", "culture", "character", "religion", "region", "company", "building", "goods", "military", "technology", "journal", "event", "decision", "achievement"]) {
  expect(homeFunction.includes(`view: "${view}"`), `homepage should retain the ${view} entry route`);
}
expect(homeFunction.includes("home-entry-grid"), "homepage should render an entry grid");
expect(homeFunction.includes('class="home-wall"'), "homepage should render a unified feature wall");
expect(homeFunction.includes("home-entry-wide"), "homepage should support Bento wide cards for uneven entry counts");
expect(!homeFunction.includes('class="home-tools"') && !homeFunction.includes("home-tools-heading"), "homepage should merge tools into the unified Features wall without a separate Tools section");
expect(homeFunction.includes('class="home-wall-heading"') && homeFunction.includes('t("home.features", "功能")'), "homepage should label the unified wall as Features");
expect(homeFunction.indexOf('class="home-entry-grid"') < homeFunction.indexOf('class="home-tool-grid"'), "homepage should render the 16 board tiles above the 4 tool cards");
expect(/\.home-sister-card\[data-sister-site="vc"\]\s+\.home-sister-icon\s*\{[\s\S]*border:\s*none/.test(stylesSource), "transparent VC crest icon must not render an outer border");
expect(homeFunction.includes('key: "cultureIncorporation"'), "homepage tools should include the culture incorporation calculator");
expect(homeFunction.includes('key: "stateStatistics"'), "homepage tools should include the state statistics calculator");
expect(homeFunction.includes('key: "companySolver"'), "homepage tools should include the company solver");
expect(homeFunction.includes('key: "companyComposer"'), "homepage tools should include the company composer");
expect(homeFunction.includes('data-home-tool="${escapeHtml(tool.key)}"'), "homepage tool cards should expose their tool keys");
expect(homeFunction.includes('route: "/culture/incorporation"'), "calculator tool should use its direct route");
expect(homeFunction.includes('route: "/region/statistics"'), "state statistics tool should use its direct route");
expect(homeFunction.includes('route: "/company/solver"'), "solver tool should use its direct route");
expect(homeFunction.includes('route: "/company/composer"'), "composer tool should use its direct route");
expect(homeFunction.includes('available: true'), "calculator should always be available on the homepage");
expect(homeFunction.includes('.includes(loadedDataVersion)') && homeFunction.includes("standaloneSiteConfig"), "company tools should follow the current library availability rule before their data chunk loads");
expect(!homeFunction.includes("home-category-card"), "homepage should not render categorized entry cards");
expect(!homeFunction.includes("home-category-heading"), "homepage should not render category headings");
expect(!homeFunction.includes("home-category-list"), "homepage should not render a category list wrapper");
expect((homeFunction.match(/category: "/g) || []).length === 18, "homepage should retain category metadata on all eighteen entries");
for (const category of categories) {
  expect(homeFunction.includes(`category: "${category}"`), `homepage should retain ${category} category metadata`);
}
const topbarGameOrder = ["data-nav-view=\"journal\"", "data-nav-view=\"event\"", "data-nav-view=\"decision\"", "data-nav-view=\"achievement\""].map((needle) => indexSource.indexOf(needle));
expect(topbarGameOrder.every((index) => index >= 0) && topbarGameOrder.every((index, position) => position === 0 || index > topbarGameOrder[position - 1]), "topbar game-content entries should order journal, event, decision, achievement");
expect(!homeFunction.includes("pending: true"), "homepage should not render entries absent from the topbar");
expect(!homeFunction.includes('dataCount("countries", countries)'), "homepage entry cards should not display country counts");
expect(!homeFunction.includes('dataCount("ideologies", ideologies)'), "homepage entry cards should not display ideology counts");
expect(!homeFunction.includes('dataCount("cultures", cultures)'), "homepage entry cards should not display culture counts");
expect(!homeFunction.includes('dataCount("technologies", technologies)'), "homepage entry cards should not display technology counts");
expect(!homeFunction.includes('dataCount("companies", companies)'), "homepage entry cards should not display company counts");
expect(!homeFunction.includes('`${laws.length} 条法律`'), "homepage entry cards should not display law counts");
expect(!homeFunction.includes('`${landStateRegions.length} 个地域`'), "homepage entry cards should not display region counts");
expect(homeFunction.includes('view: "country"') && !homeFunction.includes('text: "nav.country"'), "homepage entry cards should omit the secondary count line");
expect(indexSource.includes('id="homeWelcome"'), "homepage should define a welcome panel outside the navigation list");
expect(announcementSource.includes("## 2026-08-28｜更新"), "homepage should record the calculator update announcement");
expect(announcementSource.includes("新增整合时间计算器，可以自定义选文化然后计算整合时间，并且做了改变文化本土相关的适配。"), "homepage announcement should describe calculator and homeland adaptation");
expect(indexSource.includes('id="vcHomeEntry"'), "homepage should include a Victorian Century entry");
expect(indexSource.includes('id="erwrHomeEntry"'), "homepage should include an ERWR sister entry");
expect(indexSource.includes('id="raHomeEntry"'), "homepage should include an RA sister entry");
expect(indexSource.includes('id="trrrHomeEntry"'), "homepage should include a Tech&Res compat sister entry");
expect(indexSource.includes('href="vc/index.html"'), "homepage VC entry should use a relative vc path");
expect(indexSource.includes('href="explorable-real-world-resources/index.html"'), "homepage ERWR entry should use a relative path");
expect(indexSource.includes('href="ra/index.html"'), "homepage RA entry should use a relative ra path");
expect(indexSource.includes('href="tr-rr-compat/index.html"'), "homepage Tech&Res compat entry should use a relative path");
expect(indexSource.includes('src="assets/home/victorian-century-crystal-palace.webp?v='), "homepage VC entry should use the Workshop thumbnail (Crystal Palace)");
expect(indexSource.includes('src="assets/home/real-world-resources.png?v='), "homepage ERWR entry should use the ERWR thumbnail");
expect(indexSource.includes('src="assets/home/ra-history-line.png?v='), "homepage RA entry should use the RA thumbnail");
expect(indexSource.includes('src="assets/home/tr-rr-compat.png?v='), "homepage Tech&Res compat entry should use the compat thumbnail");
expect(indexSource.includes('class="home-hero-head"') && indexSource.includes('id="homeHeroQuote"') && indexSource.includes('class="home-sister-grid"'), "homepage hero should include header, developer quote, and sister grid");
expect(!indexSource.includes('id="homeGuideButton"'), "main homepage hero should omit the redundant site guide button");
expect(!indexSource.includes('class="home-kicker"') && !indexSource.includes('class="home-hero-subtitle"'), "main homepage hero should omit redundant kicker and subtitle");
expect(!indexSource.includes('class="home-sister-tag"'), "sister cards should not show category tags");
expect(!indexSource.includes('ERWR'), "main homepage hero should use the full Explorable Real-World Resources name rather than ERWR");
expect(
  indexSource.indexOf('id="homeWelcome"') < indexSource.indexOf('id="homeHeroQuote"')
    && indexSource.indexOf('id="homeHeroQuote"') < indexSource.indexOf('id="vcHomeEntry"')
    && indexSource.indexOf('id="vcHomeEntry"') < indexSource.indexOf('class="results"'),
  "homepage should place the quote and sister entries inside the hero before the results section",
);
expect(!indexSource.slice(indexSource.indexOf('id="homeWelcome"'), indexSource.indexOf('class="results"')).includes("home-copyright"), "hero card must not contain the disclaimer");
expect(/body:not\(\[data-view="home"\]\)\s+\.home-welcome\s*\{[\s\S]*display:\s*none\s*!important/.test(stylesSource), "hero panel must stay hidden outside the home view");
expect(/\.home-sister-grid\s*\{[\s\S]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(stylesSource), "homepage should style sister sites in a 2-column grid");
expect(/\.home-sister-card\s*\{[\s\S]*display:\s*flex/.test(stylesSource), "homepage should style sister entries as cards with stacked content");
expect(/@container\s+home-hero\s*\(max-width:\s*720px\)[\s\S]*\.home-sister-grid\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(stylesSource), "sister grid should collapse to 1 column under 720px container width");
expect(/@container\s+home-hero\s*\(max-width:\s*499px\)[\s\S]*\.home-hero-head\s*\{[\s\S]*flex-direction:\s*column/.test(stylesSource), "hero head should stack cleanly under 499px container width");
expect(stylesSource.includes("--vic-sister-vanilla-bg") && stylesSource.includes("--vic-sister-vc-bg") && stylesSource.includes("--vic-sister-erwr-bg") && stylesSource.includes("--vic-sister-ra-bg") && stylesSource.includes("--vic-sister-trrr-bg") && stylesSource.includes("--vic-quote-border"), "theme palette should define CSS variables for sister sites and quotes");
expect(indexSource.includes("<title>Vic3database</title>") && !indexSource.includes("Vicdata"), "main homepage HTML should use Vic3database brand name");
expect(/site_title:\s*"Vic3database"/.test(readText("site/versions.js")), "versions.js should use Vic3database site_title");
expect(!indexSource.includes('<strong>列表</strong>'), "site shell should not impose a generic list heading on every page");
expect(/styles\.css\?v=/.test(indexSource), "homepage stylesheet should have a cache version");
expect(/app\/boards\.js\?v=/.test(indexSource), "homepage board script should have a cache version");
expect(!indexSource.includes('id="homeLinks"'), "homepage links moved into the news column; the old left-column links panel must be gone");
expect(homeFunction.includes("renderHomeLinksHtml()"), "homepage should render the one-line links strip under the news panel");
expect(homeFunction.includes("home-footer-note") && homeFunction.includes("home-copyright"), "homepage renderer should place the disclaimer footer below the tile wall");
expect(!homeFunction.includes("home-intro"), "homepage navigation renderer should not place the welcome copy inside navigation");
expect(!homeFunction.includes("home-guide-button"), "homepage navigation renderer should not place the site guide inside navigation");
expect(!homeFunction.includes("home-link-list"), "homepage navigation renderer should not place external links inside navigation");
expect(appSource.includes('href: "https://vic3.paradoxwikis.com/Victoria_3_Wiki"'), "homepage should link the Victoria 3 Wiki");
expect(appSource.includes('href: "https://vic3.parawikis.com/wiki/%E9%A6%96%E9%A1%B5"'), "homepage should link Parawikis");
expect(appSource.includes('href: "https://forum.paradoxplaza.com/forum/forums/victoria-3.1095/"'), "homepage should link the official forum");
expect(appSource.includes('href: "https://space.bilibili.com/3546875974126422"'), "homepage should include the official Bilibili account link");
expect(!homeFunction.includes("home-announcement"), "the standalone announcement panel was merged into the news panel");
expect(homeNewsFunction.includes("newsAllItems()"), "homepage news panel should list site announcements together with game news");
expect(homeFunction.includes("renderHomeNewsHtml") && homeNewsFunction.includes("home-news-panel"), "homepage should render the news panel");
expect(homeNewsFunction.includes("home-news-tabs"), "homepage news panel should render category tabs");
expect(homeNewsFunction.includes('t("news.viewAll")'), "homepage news panel should provide a localized view-all link");
expect(!homeFunction.includes('const categories = ['), "homepage should not define section category cards");
const gameEntryOrder = ["view: \"journal\"", "view: \"event\"", "view: \"decision\"", "view: \"achievement\""].map((needle) => homeFunction.indexOf(needle));
expect(gameEntryOrder.every((index) => index >= 0) && gameEntryOrder.every((index, position) => position === 0 || index > gameEntryOrder[position - 1]), "homepage game-content entries should order journal, event, decision, achievement");
for (const icon of contentIcons) expect(homeFunction.includes(`icon: "${icon}"`), `homepage should reference ${icon}`);
expect(!homeFunction.includes("const categoryRows ="), "homepage should not merge categories into paired rows");
expect(/\.home-wall\s*\{[\s\S]*border:\s*1px\s+solid\s+rgba\(200,\s*164,\s*91,\s*0?\.3\)/.test(stylesSource), "entry wall should use the elevated gold border");
expect(/\.home-wall\s*\{[\s\S]*background:\s*rgba\(31,\s*33,\s*31,\s*0?\.46\)/.test(stylesSource), "entry wall should use the dark panel background");
expect(/\.home-wall\s*\{[\s\S]*box-shadow:\s*var\(--shadow\)/.test(stylesSource), "entry wall should use the elevated panel shadow");
expect(/\.home-entry-grid\s*\{[\s\S]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)[\s\S]*grid-auto-flow:\s*dense/.test(stylesSource), "homepage entry wall should use a 4-column dense grid");
expect(/\.home-entry\s*\{[\s\S]*grid-template-columns:\s*44px\s+minmax\(0,\s*1fr\)/.test(stylesSource), "homepage entry cards should place icon left and text right on desktop");
expect(/\.home-entry-wide\s*\{[\s\S]*grid-column:\s*span\s+2/.test(stylesSource), "Bento wide entries should span two grid columns");
expect(/\.home-entry\s*\{[\s\S]*background:\s*var\(--surface\)/.test(stylesSource), "homepage entry buttons should retain gray backgrounds");
expect(/\.home-entry-copy strong\s*\{[\s\S]*overflow-wrap:\s*normal[\s\S]*word-break:\s*normal[\s\S]*font-size:\s*var\(--text-base\)/.test(stylesSource), "homepage entry labels should forbid mid-word wrapping and use base text size");
expect(/\.home-tool-grid\s*\{[\s\S]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(stylesSource), "homepage tools should default to two desktop columns");
expect(/@media\s*\(min-width:\s*1680px\)\s*\{[\s\S]*\.home-tool-grid\s*\{[\s\S]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/.test(stylesSource), "homepage tools should expand to four columns on ultrawide viewports");
expect(/\.home-tool-card\s*\{[\s\S]*grid-template-columns:\s*42px\s+minmax\(0,\s*1fr\)\s+auto/.test(stylesSource), "homepage tool cards should use icon, copy, and arrow columns");
expect(/\.home-wall\s*\{[\s\S]*container-type:\s*inline-size[\s\S]*container-name:\s*home-wall/.test(stylesSource), "entry wall should declare a CSS inline-size container");
expect(/@container\s+home-wall\s*\(max-width:\s*819px\)\s*\{[\s\S]*\.home-entry\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)[\s\S]*text-align:\s*center/.test(stylesSource), "narrow entry walls should switch cards to vertical centered layout");
expect(/body\[data-view="home"\]\s+\.results\s*\{[\s\S]*position:\s*static[\s\S]*padding:\s*0[\s\S]*border:\s*0[\s\S]*background:\s*transparent/.test(stylesSource), "homepage category cards should remain outside a shared outer card");
expect(indexSource.includes('class="home-left-column"'), "homepage should group the welcome, navigation, and links into a left flow column");
expect(/\.home-left-column\s*\{[\s\S]*display:\s*contents/.test(stylesSource), "homepage left flow column should preserve non-home layouts");
expect(/body\[data-view="home"\]\s+\.home-left-column\s*\{[\s\S]*grid-template-rows:\s*auto\s+auto[\s\S]*overflow-y:\s*auto/.test(stylesSource), "desktop homepage should scroll the left column naturally by welcome and navigation");
expect(/body\[data-view="home"\]\s+\.results\s*\{[\s\S]*position:\s*static[\s\S]*overflow:\s*auto/.test(stylesSource), "homepage navigation should scroll only when its natural middle row is constrained");
expect(!/body\[data-view="home"\]\s+\.results\s*\{[\s\S]*top:\s*285px/.test(stylesSource), "homepage navigation should not use a fixed top offset");
expect(!/body\[data-view="home"\]\s+\.results\s*\{[\s\S]*bottom:\s*300px/.test(stylesSource), "homepage navigation should not reserve a fixed link area");
expect(/\.home-links-strip\s*\{/.test(stylesSource), "homepage should style the one-line links strip");
expect(/\.home-links-strip a\s*\{[\s\S]*color:\s*var\(--muted\)/.test(stylesSource), "homepage strip links should use muted text");
expect(/body\[data-view="home"\]\s+\.result-head\s*\{[\s\S]*display:\s*none/.test(stylesSource), "homepage should hide the entry and sort controls");
expect(/body\[data-view="home"\]\s+\.filters/.test(stylesSource), "homepage should hide the normal filter panel");
expect(/body\[data-view="home"\]\s+\.detail\s*\{[\s\S]*left:\s*auto[\s\S]*right:\s*12px/.test(stylesSource), "homepage right panel should not overlap the entry grid");

for (const icon of icons) {
  expect(homeFunction.includes(`assets/home/${icon}`), `homepage should reference ${icon}`);
  expect(fs.existsSync(path.join(root, "site", "assets", "home", icon)), `homepage asset should exist: ${icon}`);
}
for (const icon of ["victorian-century-crystal-palace.webp", "real-world-resources.png", "ra-history-line.png", "tr-rr-compat.png", ...contentIcons.map((value) => value.replace(/^assets\//, ""))]) {
  const assetPath = icon.includes("/") ? path.join(root, "site", "assets", icon) : path.join(root, "site", "assets", "home", icon);
  expect(fs.existsSync(assetPath), `homepage asset should exist: ${icon}`);
}

if (failures.length) {
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(JSON.stringify({
  homepage_layout: "ok",
  entries: 17,
  tools: 4,
  icons: icons.length + contentIcons.length + 4,
}, null, 2));

function readText(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8").replace(/^\uFEFF/, "");
}

function functionSource(name) {
  const start = appSource.indexOf(`function ${name}`);
  if (start < 0) return "";
  const bodyStart = appSource.indexOf("{", start);
  let depth = 0;
  for (let index = bodyStart; index < appSource.length; index += 1) {
    if (appSource[index] === "{") depth += 1;
    if (appSource[index] === "}") {
      depth -= 1;
      if (depth === 0) return appSource.slice(start, index + 1);
    }
  }
  return appSource.slice(start);
}

function expect(condition, message) {
  if (!condition) failures.push(message);
}
