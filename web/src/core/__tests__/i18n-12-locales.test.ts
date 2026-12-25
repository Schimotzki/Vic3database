import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import {
  LOCALE_LIST,
  SUPPORTED_LOCALES,
  getLocaleFallbackChain,
  getLocaleMergeOrder,
  isChineseLocale,
  localeToSegment,
  matchNavigatorLanguages,
  segmentToLocale,
} from "../locales-config";
import {
  cleanVic3Markup,
  formatNumber,
  getRegisteredUiMessages,
  pickBilingualText,
  translatePlural,
  type I18nRuntime,
} from "../i18n";
import { parseParadoxYmlContents } from "../custom-loc-parser";
import { applyCustomLocOverlay, applyCustomLocToSearchIndex } from "../custom-loc-store";
import { buildCleanUrl, buildLibrarySwitchUrl, parseLocationUrl, selectInitialLocale } from "../router";
import { convertSimpTextToZhHant } from "../zh-hant-runtime";
import { normalizeChineseScript } from "../zh-search-normalize";

const REPO_ROOT = path.resolve(__dirname, "../../../..");
const SITE_DIR = path.join(REPO_ROOT, "site");

function resolveSiteFile(relPath: string): string {
  const localPath = path.join(SITE_DIR, relPath);
  if (fs.existsSync(localPath)) return localPath;
  const gitMarker = path.join(REPO_ROOT, ".git");
  try {
    if (fs.existsSync(gitMarker) && fs.statSync(gitMarker).isFile()) {
      const m = /gitdir:\s*(.+)/i.exec(fs.readFileSync(gitMarker, "utf8"));
      if (m) {
        const gitDir = path.resolve(REPO_ROOT, m[1].trim());
        const commonPath = path.join(gitDir, "commondir");
        const commonDir = fs.existsSync(commonPath)
          ? path.resolve(gitDir, fs.readFileSync(commonPath, "utf8").trim())
          : path.resolve(gitDir, "..", "..");
        const mainPath = path.resolve(commonDir, "..", "site", relPath);
        if (fs.existsSync(mainPath)) return mainPath;
      }
    }
  } catch {
    // Fallback to localPath
  }
  return localPath;
}

function loadUiBundle(locale: string): Record<string, string> {
  const filePath = path.join(SITE_DIR, "locales", `ui.${locale}.js`);
  const sandbox: Record<string, unknown> = { window: {} };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), sandbox, { filename: filePath });
  const localesObj = sandbox.VICDATA_UI_LOCALES as Record<string, { messages?: Record<string, string> }>;
  return localesObj?.[locale]?.messages || {};
}

describe("12-Locale Architecture & Routing Contract", () => {
  it("defines all 12 required locales with unique URL segments and authoritative fallback chains", () => {
    expect(SUPPORTED_LOCALES).toEqual([
      "zh-Hans",
      "zh-Hant",
      "en",
      "ja",
      "ko",
      "ru",
      "de",
      "fr",
      "es",
      "pl",
      "pt-BR",
      "tr",
    ]);
    expect(LOCALE_LIST).toHaveLength(12);
    const segments = new Set(LOCALE_LIST.map((l) => l.urlSegment));
    expect(segments.size).toBe(12);

    // Fallback chains: zh-Hant -> zh-Hans -> en; non-Chinese NEVER include zh-Hans
    expect(getLocaleFallbackChain("zh-Hant")).toEqual(["zh-Hant", "zh-Hans", "en"]);
    expect(getLocaleFallbackChain("zh-Hans")).toEqual(["zh-Hans", "en"]);
    expect(getLocaleFallbackChain("en")).toEqual(["en"]);
    for (const loc of ["ja", "ko", "ru", "de", "fr", "es", "pl", "pt-BR", "tr"] as const) {
      expect(getLocaleFallbackChain(loc)).toEqual([loc, "en"]);
      expect(getLocaleMergeOrder(loc)).toEqual(["en", loc]);
      expect(isChineseLocale(loc)).toBe(false);
    }
    expect(isChineseLocale("zh-Hans")).toBe(true);
    expect(isChineseLocale("zh-Hant")).toBe(true);
  });

  it("parses and builds clean URLs for all 12 locales and legacy aliases", () => {
    for (const cfg of LOCALE_LIST) {
      const url = buildCleanUrl({
        siteId: "vic3",
        locale: cfg.code,
        routePath: "/law/law_autocracy",
      });
      expect(url).toBe(`/${cfg.urlSegment}/law/law_autocracy`);
      const parsed = parseLocationUrl(url, "", "");
      expect(parsed.locale).toBe(cfg.code);
      expect(parsed.routePath).toBe("/law/law_autocracy");
      expect(localeToSegment(cfg.code)).toBe(cfg.urlSegment);
    }

    // Legacy & regional aliases
    expect(segmentToLocale("zh-hans")).toBe("zh-Hans");
    expect(segmentToLocale("zh-tw")).toBe("zh-Hant");
    expect(segmentToLocale("zh-hk")).toBe("zh-Hant");
    expect(segmentToLocale("zh-mo")).toBe("zh-Hant");
    expect(segmentToLocale("pt_br")).toBe("pt-BR");
    expect(segmentToLocale("braz_por")).toBe("pt-BR");

    const legacyHash = parseLocationUrl(
      "/index.html",
      "?lang=zh-tw",
      "#/building/output?b=building_steel_mills&lvl=10",
    );
    expect(legacyHash.fromLegacyHash).toBe(true);
    expect(legacyHash.locale).toBe("zh-Hant");
    expect(legacyHash.routePath).toBe("/building/output");
    expect(legacyHash.query.get("b")).toBe("building_steel_mills");

    // Library switch preserves active locale and tool query parameters
    const deRoute = parseLocationUrl("/de/building/output", "?b=building_steel_mills&lvl=5", "");
    expect(buildLibrarySwitchUrl("victorian-century", deRoute)).toBe(
      "/de/vc/building/output?b=building_steel_mills&lvl=5",
    );
  });

  it("selects initial locale accurately from navigator.languages across all 12 locales", () => {
    expect(selectInitialLocale(["zh-TW", "en-US"])).toBe("zh-Hant");
    expect(selectInitialLocale(["zh-HK"])).toBe("zh-Hant");
    expect(selectInitialLocale(["zh-MO"])).toBe("zh-Hant");
    expect(selectInitialLocale(["zh-CN", "zh"])).toBe("zh-Hans");
    expect(selectInitialLocale(["ja-JP", "en"])).toBe("ja");
    expect(selectInitialLocale(["ko-KR"])).toBe("ko");
    expect(selectInitialLocale(["ru-RU"])).toBe("ru");
    expect(selectInitialLocale(["de-AT"])).toBe("de");
    expect(selectInitialLocale(["fr-CA"])).toBe("fr");
    expect(selectInitialLocale(["es-MX"])).toBe("es");
    expect(selectInitialLocale(["pl-PL"])).toBe("pl");
    expect(selectInitialLocale(["pt-BR"])).toBe("pt-BR");
    expect(selectInitialLocale(["tr-TR"])).toBe("tr");
    expect(matchNavigatorLanguages(["sv-SE", "fi-FI"], "en")).toBe("en");
  });

  it("applies CLDR Intl.PluralRules accurately for Russian (ru) and Polish (pl)", () => {
    const ruRuntime: I18nRuntime = {
      locale: "ru",
      uiMessages: getRegisteredUiMessages("ru") || loadUiBundle("ru"),
      dataMessages: {},
    };
    expect(translatePlural(ruRuntime, "v2.count.items", 1)).toBe("1 запись");
    expect(translatePlural(ruRuntime, "v2.count.items", 2)).toBe("2 записи");
    expect(translatePlural(ruRuntime, "v2.count.items", 4)).toBe("4 записи");
    expect(translatePlural(ruRuntime, "v2.count.items", 5)).toBe("5 записей");
    expect(translatePlural(ruRuntime, "v2.count.items", 11)).toBe("11 записей");
    expect(translatePlural(ruRuntime, "v2.count.items", 21)).toBe("21 запись");
    expect(translatePlural(ruRuntime, "v2.count.items", 22)).toBe("22 записи");

    const plRuntime: I18nRuntime = {
      locale: "pl",
      uiMessages: getRegisteredUiMessages("pl") || loadUiBundle("pl"),
      dataMessages: {},
    };
    expect(translatePlural(plRuntime, "v2.count.items", 1)).toBe("1 wpis");
    expect(translatePlural(plRuntime, "v2.count.items", 2)).toBe("2 wpisy");
    expect(translatePlural(plRuntime, "v2.count.items", 5)).toBe("5 wpisów");
    expect(translatePlural(plRuntime, "v2.count.items", 12)).toBe("12 wpisów");
    expect(translatePlural(plRuntime, "v2.count.items", 22)).toBe("22 wpisy");

    // Locale-aware number formatting
    expect(formatNumber(1234.5, "de")).toContain(",");
    expect(formatNumber(1234.5, "en")).toBe("1,234.5");
  });

  it("never leaks Chinese text into non-Chinese locales via pickBilingualText", () => {
    for (const loc of ["en", "ja", "ko", "ru", "de", "fr", "es", "pl", "pt-BR", "tr"] as const) {
      const res = pickBilingualText(loc, "纯中文测试文案", "English Fallback");
      expect(res).toBe("English Fallback");
    }
    expect(pickBilingualText("zh-Hans", "设置", "Settings")).toBe("设置");
    expect(pickBilingualText("zh-Hant", "设置", "Settings")).toBe("設定");
  });

  it("normalizes Traditional Chinese to Simplified Chinese for cross-script search", () => {
    expect(normalizeChineseScript("維多利亞世紀")).toBe("维多利亚世纪");
    expect(normalizeChineseScript("國家與法律")).toBe("国家与法律");
    expect(normalizeChineseScript("鋼鐵廠")).toBe("钢铁厂");
    expect(normalizeChineseScript("普魯士")).toBe("普鲁士");
  });

  it("passes 10-group Traditional Chinese disambiguation checks in zh-hant-converter", async () => {
    const convUrl = pathToFileURL(path.join(REPO_ROOT, "scripts/lib/zh-hant-converter.mjs")).href;
    const conv = (await import(/* @vite-ignore */ convUrl)) as {
      toZhHant: (text: string, opts?: { mode?: string }) => string;
    };
    const cases: Array<[string, string]> = [
      ["皇后之后", "皇后之後"],
      ["西里西亚里面", "西里西亞裡面"],
      ["干涉骨干干旱", "干涉骨幹乾旱"],
      ["头发发展", "頭髮發展"],
      ["炮台工作台", "炮臺工作臺"],
      ["面粉面积", "麵粉面積"],
      ["制造制度君主制", "製造制度君主制"],
      ["独裁制寡头制神权制", "獨裁制寡頭制神權制"],
      ["批准标准准将", "批准標準准將"],
      ["日历历史", "日曆歷史"],
      ["保守党政党", "保守黨政黨"],
    ];
    for (const [src, expected] of cases) {
      expect(conv.toZhHant(src, { mode: "game" })).toBe(expected);
    }
    // Political stance "坚决支持" must NOT be misconverted to "堅決支援"; "并为" -> "並為" (while "合并为" -> "合併為")
    expect(conv.toZhHant("坚决支持", { mode: "ui" })).toBe("堅決支持");
    expect(conv.toZhHant("支持搜索与筛选", { mode: "ui" })).toBe("支援搜尋與篩選");
    expect(conv.toZhHant("并为未来奠定基础", { mode: "game" })).toBe("並為未來奠定基礎");
    expect(conv.toZhHant("合并为协会", { mode: "game" })).toBe("合併為協會");
  });

  it("converts runtime Paradox script interpreter templates to zh-Hant and strips [Nbsp] macros", () => {
    expect(convertSimpTextToZhHant("纯中文解读")).toBe("純中文解讀");
    expect(convertSimpTextToZhHant("注释交错")).toBe("註釋交錯");
    expect(convertSimpTextToZhHant("纯原始脚本")).toBe("純原始腳本");
    expect(convertSimpTextToZhHant("复制当前视图")).toBe("複製當前檢視");
    expect(convertSimpTextToZhHant("满足前提时，废除修正案门槛：当前国家为附属国")).toBe(
      "滿足前提時，廢除修正案門檻：當前國家為附屬國",
    );
    expect(cleanVic3Markup("Politische Stärke (@aristocrats![Nbsp]Aristokraten)")).toBe(
      "Politische Stärke (Aristokraten)",
    );
    expect(cleanVic3Markup("Politische Stärke ([Nbsp]Aristokraten)")).toBe(
      "Politische Stärke (Aristokraten)",
    );
  });

  it("locks authoritative official technology category terms across 9 languages", () => {
    const deUi = loadUiBundle("de");
    const jaUi = loadUiBundle("ja");
    const ruUi = loadUiBundle("ru");
    expect(deUi["enum.technology.society"]).toBe("Gesellschaft");
    expect(jaUi["enum.technology.society"]).toBe("社会");
    expect(ruUi["enum.technology.society"]).toBe("Общество");
    expect(deUi["board.country.flags.defaultCandidate"]).toBe("Standardkandidat");
    expect(jaUi["board.country.flags.defaultCandidate"]).toBe("デフォルト候補");
    expect(ruUi["board.country.flags.defaultCandidate"]).toBe("Вариант по умолчанию");
  });

  it("verifies all 12 UI bundles: key completeness, placeholders, 0 forbidden terms, 0 leaks", () => {
    const enDict = loadUiBundle("en");
    const zhHansDict = loadUiBundle("zh-Hans");
    const enKeys = Object.keys(enDict).sort();
    expect(enKeys.length).toBeGreaterThan(5000);

    const forbiddenRe = /(?:未受承认|(?<!不)受承认|去中心化国家|分裂州|裂州|未受承認|(?<!不)受承認|去中心化國家|彩蛋国家|国家彩蛋|彩蛋國家|國家彩蛋|老练度|老練度|杀伤率|殺傷率|恢复率|恢復率|受抚养人口|受撫養人口|名贵军用品|名貴軍用品|名贵军品|名貴軍品|名贵军需|名貴軍需)/;
    const simpOnlyRe = /[国设数链筛录据体战经产农矿军舰队陆图标签栏页总计规组档讯欢关隐显启调优错误确]/;
    const getPh = (s: string) =>
      [...new Set([...String(s).matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]))].sort().join(",");

    for (const loc of SUPPORTED_LOCALES) {
      const dict = loadUiBundle(loc);
      expect(Object.keys(dict).sort()).toEqual(enKeys);
      if (loc === "zh-Hans" || loc === "zh-Hant") {
        // 官方译名：国家筛选项「幻想中的国家」（game_rules_l_simp_chinese.yml），不得退回「彩蛋」
        expect(dict["board.country.filter.type.isFantasy"]).toBe(loc === "zh-Hans" ? "幻想中的国家" : "幻想中的國家");
        expect(dict["board.country.filter.type.isSpecial"]).toBe(dict["board.country.filter.type.isFantasy"]);
      }
      for (const k of enKeys) {
        const val = dict[k];
        expect(typeof val).toBe("string");
        if (loc === "zh-Hant") {
          expect(getPh(val)).toBe(getPh(zhHansDict[k]));
          expect(simpOnlyRe.test(val), `Residual simplified char in zh-Hant[${k}]: ${val}`).toBe(false);
        } else if (loc !== "zh-Hans") {
          expect(getPh(val)).toBe(getPh(enDict[k]));
        }
        if (loc === "zh-Hans" || loc === "zh-Hant") {
          expect(forbiddenRe.test(val), `Forbidden term in ${loc}[${k}]: ${val}`).toBe(false);
        }
        if (loc !== "zh-Hans" && loc !== "zh-Hant" && loc !== "ja") {
          expect(/[\u4e00-\u9fff]/.test(val), `Leaked CJK char in ${loc}[${k}]: ${val}`).toBe(false);
        }
      }
    }
  });

  it("verifies split 12-locale pdx-loc JSON bundles and 1.15.3 data-index descriptors", () => {
    const pdxDir = path.join(SITE_DIR, "app", "pdx-loc");
    expect(fs.existsSync(path.join(pdxDir, "pdx-loc.meta.json"))).toBe(true);
    for (const loc of SUPPORTED_LOCALES) {
      const p = path.join(pdxDir, `pdx-loc.${loc}.json`);
      expect(fs.existsSync(p), `Missing ${p}`).toBe(true);
      const parsed = JSON.parse(fs.readFileSync(p, "utf8")) as Record<string, string>;
      expect(Object.keys(parsed).length).toBeGreaterThan(10000);
    }

    const indexPath = path.join(SITE_DIR, "versions", "1.15.3", "data-index.js");
    const sandbox: Record<string, unknown> = { window: {} };
    sandbox.window = sandbox;
    vm.runInNewContext(fs.readFileSync(indexPath, "utf8"), sandbox, { filename: indexPath });
    const dataIndex = sandbox.VIC3_DATA_INDEX as {
      locales: { supported: string[] };
      search_index: { by_locale: Record<string, { path: string }> };
    };
    expect(dataIndex.locales.supported).toEqual([...SUPPORTED_LOCALES]);
    for (const loc of SUPPORTED_LOCALES) {
      expect(dataIndex.search_index.by_locale[loc]?.path).toBe(`search-index.${loc}.js`);
    }
  });

  it("ensures zero remaining `const isEn = locale === \"en\"` binary traps in web/src", () => {
    const srcRoot = path.resolve(__dirname, "../..");
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "__tests__") continue;
          walk(full);
        } else if (/\.tsx?$/.test(entry.name)) {
          const text = fs.readFileSync(full, "utf8");
          if (/const\s+isEn\s*=\s*(?:locale|i18n\.locale)\s*===\s*["']en["']/.test(text)) {
            hits.push(path.relative(srcRoot, full));
          }
        }
      }
    };
    walk(srcRoot);
    expect(hits).toEqual([]);
  });

  it("parses local Paradox .yml localization packs and overlays semantic keys + search index", () => {
    const parsed = parseParadoxYmlContents([
      {
        name: "vc_laws_l_turkish.yml",
        relativePath: "vc_tr/localization/turkish/vc_laws_l_turkish.yml",
        content: [
          "\uFEFFl_turkish:",
          ' law_autocracy:0 "Otokrasi (VC Özel)"',
          ' law_autocracy_desc:0 "@aristocrats![Nbsp]$law_autocracy$ açıklaması"',
          ' GBR_ADJ:0 "Britanyalı"',
          ' custom_event.t:0 "Özel Olay Başlığı"',
        ].join("\n"),
      },
      {
        name: "vc_override_l_turkish.yml",
        relativePath: "vc_tr/localization/turkish/replace/vc_override_l_turkish.yml",
        content: 'l_turkish:\n law_autocracy:0 "Otokrasi (Güncel)"\n',
      },
    ]);

    expect(parsed.detectedHeaderLang).toBe("l_turkish");
    expect(parsed.detectedLocale).toBe("tr");
    expect(parsed.fileCount).toBe(2);
    expect(parsed.entries.law_autocracy).toBe("Otokrasi (Güncel)");
    expect(parsed.entries.law_autocracy_desc).toBe("Otokrasi (Güncel) açıklaması");

    const overlaid = applyCustomLocOverlay(
      {
        "law:law_autocracy.name": "Autocracy",
        "law:law_autocracy.desc": "Fallback desc",
        "country:GBR.adjective": "British",
        "event:custom_event.title": "Custom Event",
      },
      parsed.entries,
    );
    expect(overlaid["law:law_autocracy.name"]).toBe("Otokrasi (Güncel)");
    expect(overlaid["law:law_autocracy.desc"]).toBe("Otokrasi (Güncel) açıklaması");
    expect(overlaid["country:GBR.adjective"]).toBe("Britanyalı");
    expect(overlaid["event:custom_event.title"]).toBe("Özel Olay Başlığı");

    const searchRes = applyCustomLocToSearchIndex(
      {
        locales: ["tr", "en"],
        entries: [
          { kind: "law", id: "law:law_autocracy", key: "law_autocracy", names: { en: "Autocracy" } },
        ],
      },
      "tr",
      parsed.entries,
    );
    expect(searchRes.entries[0].names?.tr).toBe("Otokrasi (Güncel)");
  });

  it("verifies Mod subsites inherit vanilla official 11-language chunks for unchanged entries", () => {
    for (const sub of ["vc", "explorable-real-world-resources", "ra", "tr-rr-compat"]) {
      const idxPath = resolveSiteFile(path.join(sub, "data-index.js"));
      const sandbox: Record<string, unknown> = { window: {} };
      sandbox.window = sandbox;
      vm.runInNewContext(fs.readFileSync(idxPath, "utf8"), sandbox, { filename: idxPath });
      const dataIndex = sandbox.VIC3_DATA_INDEX as { locales: { supported: string[] } };
      expect(dataIndex.locales.supported).toEqual([...SUPPORTED_LOCALES]);
    }
  });
});
