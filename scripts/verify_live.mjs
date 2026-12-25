// 部署后线上核验（只读）。覆盖 docs/RELEASING.md "部署后：必须核验"里能自动做的项，并兼容 History API / Meta 模式与四站检查。
// 用法：node scripts/verify_live.mjs <版本，如 1.13.000> <清单文件> [基址，默认 https://vic3database.org/]
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { startChrome } from "./lib/qa-cdp.mjs";

const [version, listFile, baseArg] = process.argv.slice(2);
if (!version || !listFile) {
  console.error("用法：node scripts/verify_live.mjs <版本> <清单文件> [基址]");
  process.exit(2);
}
const BASE = (baseArg || "https://vic3database.org/").replace(/\/?$/, "/");
const SITE = path.resolve("site") + path.sep;
const list = fs.readFileSync(listFile, "utf8").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  -- ${detail}` : ""}`);
};
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");

async function get(url, options = {}) {
  const sep = url.includes("?") ? "&" : "?";
  const target = options.noQuery ? url : `${url}${sep}nocache=${Date.now()}`;
  const r = await fetch(target, { cache: "no-store", redirect: options.redirect || "follow" });
  return { status: r.status, url: r.url, buf: Buffer.from(await r.arrayBuffer()) };
}

for (const [name, p] of [
  ["main", ""],
  ["vc", "vc/"],
  ["ra", "ra/"],
  ["erwr", "explorable-real-world-resources/"],
  ["trrr", "tr-rr-compat/"],
]) {
  const r = await get(BASE + p);
  check(`${name} 首页 200`, r.status === 200, `status ${r.status} -> ${r.url}`);
  const hasBom = r.buf.length >= 3 && r.buf[0] === 0xEF && r.buf[1] === 0xBB && r.buf[2] === 0xBF;
  const html = r.buf.toString("utf8");
  const hasMojibake = /鍐呮斂|绛涢€|璧勬枡|缁村鍒╀簹/.test(html);
  const hasBrokenTags = /\?\/[a-zA-Z0-9]+>/.test(html);
  const hasBrokenAttrs = /\?\s+data-i18n/.test(html);
  check(`${name} 首页 UTF-8 无 BOM 且标签完整`, !hasBom && !hasMojibake && !hasBrokenTags && !hasBrokenAttrs, `bom=${hasBom}, mojibake=${hasMojibake}, brokenTags=${hasBrokenTags}, brokenAttrs=${hasBrokenAttrs}`);
}

const bad = [];
for (const f of list) {
  const r = await get(BASE + encodeURI(f));
  if (!(r.status === 200 && sha(r.buf) === sha(fs.readFileSync(SITE + f)))) {
    bad.push(`${f} (${r.status})`);
  }
}
check(`清单 ${list.length} 个文件线上与本机逐字一致`, bad.length === 0, bad.slice(0, 8).join(", "));

// 探测服务端是否已开启 History API + Meta 注入模式
const mainProbe = await get(BASE);
const mainHtml = mainProbe.buf.toString("utf8");
const historyMetaEnabled = mainHtml.includes("window.__VICDATA_HISTORY_ROUTING__=true");

if (historyMetaEnabled) {
  const robotsRes = await get(`${BASE}robots.txt`, { noQuery: true });
  check("robots.txt 200", robotsRes.status === 200, `status ${robotsRes.status}`);
  const sitemapRes = await get(`${BASE}sitemap.xml`, { noQuery: true });
  check("sitemap.xml 200", sitemapRes.status === 200, `status ${sitemapRes.status}`);

  for (const [label, metaPath] of [
    ["主站法案元信息", "zh/law/law_census_voting"],
    ["RA 首页元信息", "zh/ra/"],
  ]) {
    const r = await get(BASE + metaPath, { noQuery: true });
    const html = r.buf.toString("utf8");
    const hasTags = html.includes('property="og:title"')
      && html.includes('rel="canonical"')
      && html.includes('hreflang="zh-Hans"')
      && html.includes('hreflang="en"');
    check(`${label} 200 且含 OG/Canonical/hreflang`, r.status === 200 && hasTags, `status ${r.status}`);
  }

  const disabledRouteRes = await get(`${BASE}zh/ra/law/law_census_voting`, { noQuery: true, redirect: "manual" });
  check("RA 停用模块真实 HTTP 404", disabledRouteRes.status === 404, `status ${disabledRouteRes.status}`);
}

const chrome = await startChrome(9741);
async function open(url, ready, label) {
  const p = await chrome.openPage({ width: 1440, height: 900 });
  await p.goto(BASE + url);
  await p.waitFor(ready, label, 120000);
  await new Promise((r) => setTimeout(r, 2500));
  return p;
}

try {
  const firstAnnouncement = () => document.querySelector(".home-news-item strong")?.textContent.trim();
  const mainLangTargets = historyMetaEnabled
    ? [["zh-Hans", "zh/", `站点 ${version}`], ["en", "en/", `Site ${version}`]]
    : [["zh-Hans", "?lang=zh-Hans#/home", `站点 ${version}`], ["en", "?lang=en#/home", `Site ${version}`]];

  for (const [lang, targetUrl, expected] of mainLangTargets) {
    const p = await open(targetUrl, () => Boolean(document.querySelector(".home-news-item strong")), `main ${lang}`);
    check(`主站 ${lang} 首条公告 = ${expected}`, (await p.evaluate(firstAnnouncement)) === expected);
    const raw = await p.evaluate(() =>
      [...document.querySelectorAll(".topbar-nav-item, .home-entry strong")]
        .map((e) => e.textContent.trim())
        .filter((t) => /^[a-z][a-z0-9]*([._][a-z0-9]+)+$/.test(t))
    );
    check(`主站 ${lang} 顶栏与首页入口无原始键名`, raw.length === 0, raw.join(", "));
    check(`主站 ${lang} 首页 0 JS 报错`, p.errors.length === 0, p.errors.slice(0, 2).join(" | "));
    p.close();
  }

  const subTargets = historyMetaEnabled
    ? [["VC", "vc/"], ["RA", "ra/"], ["ERWR", "explorable-real-world-resources/"], ["TRRR", "tr-rr-compat/"]]
    : [["VC", "vc/?lang=zh-Hans#/home"], ["RA", "ra/?lang=zh-Hans#/home"], ["ERWR", "explorable-real-world-resources/?lang=zh-Hans#/home"], ["TRRR", "tr-rr-compat/?lang=zh-Hans#/home"]];

  for (const [name, url] of subTargets) {
    const p = await open(url, () => Boolean(document.body.dataset.view), `${name} home`);
    check(`${name} 首页 0 JS 报错`, p.errors.length === 0, p.errors.slice(0, 2).join(" | "));
    p.close();
  }

  const vcHomeUrl = historyMetaEnabled ? "vc/" : "vc/index.html?lang=zh-Hans#/home";
  const vcHome = await open(
    vcHomeUrl,
    () => Boolean(document.querySelector("#homeWelcome h1")?.textContent?.trim()),
    "VC home title"
  );
  const vcHomeState = await vcHome.evaluate(() => ({
    h1: document.querySelector("#homeWelcome h1")?.textContent?.trim() || "",
    filterTitles: document.querySelectorAll("#filterPanelTitle").length,
  }));
  check("VC 首页标题与筛选栏 DOM 完整", vcHomeState.h1 === "维多利亚世纪模组资料站" && vcHomeState.filterTitles === 1, JSON.stringify(vcHomeState));
  vcHome.close();

  const vcJournalUrl = "vc/index.html?lang=zh-Hans#/journal/first_economic_crisis";
  const vcJournal = await open(
    vcJournalUrl,
    () => Boolean(document.querySelector("#detail h1, #detail h2")),
    "VC journal detail"
  );
  const vcJournalState = await vcJournal.evaluate(() => {
    const jf = document.querySelector("#journalFilters");
    const rect = jf?.getBoundingClientRect();
    return {
      hidden: Boolean(jf?.hidden),
      width: Math.round(rect?.width || 0),
    };
  });
  check("VC 日志页左侧筛选栏正常展开", !vcJournalState.hidden && vcJournalState.width > 150 && vcJournal.errors.length === 0, JSON.stringify(vcJournalState));
  vcJournal.close();

  if (historyMetaEnabled) {
    const legacy = await open(
      "?lang=zh-Hans#/law/law_census_voting",
      () => location.pathname === "/zh/law/law_census_voting" && !location.hash && Boolean(document.querySelector("#detail .detail-title")),
      "legacy hash upgrade"
    );
    check("旧版 #/ 链接自动升级为 History 干净路径", legacy.errors.length === 0, legacy.errors.slice(0, 2).join(" | "));
    legacy.close();
  }
} finally {
  chrome.kill();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
process.exit(failed.length ? 1 : 0);
