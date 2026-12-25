import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const require = createRequire(import.meta.url);

// Resolve opencc-js installed under web/node_modules (devDependency; never bundled in web initial chunk)
const OpenCC = require(path.resolve(repoRoot, "web/node_modules/opencc-js"));

const rawS2T = OpenCC.Converter({ from: "cn", to: "tw" });
const rawT2S = OpenCC.Converter({ from: "tw", to: "cn" });

/**
 * Post-OpenCC Vic3 domain disambiguation rules targeting the 10 highest-risk
 * Simplified -> Traditional homographs:
 *   后/後、里/裡、干/幹/乾、发/發/髮、台/臺、面/麵、制/製、准/準、历/曆/歷、党/黨
 *
 * Each entry is [RegExp, replacement]. Applied after OpenCC cn->t so any
 * misconverted phrase is corrected deterministically.
 */
export const VIC3_ZH_HANT_CORRECTIONS = Object.freeze([
  // 1. 后 / 後: preserve 皇后/太后/王后/天后/后宮/后妃; fix temporal/spatial 後
  [/皇後/g, "皇后"],
  [/太後/g, "太后"],
  [/王後/g, "王后"],
  [/天後/g, "天后"],
  [/後妃/g, "后妃"],
  [/後宮/g, "后宮"],
  [/帝後/g, "帝后"],
  [/之後|之后/g, "之後"],
  [/以後|以后/g, "以後"],
  [/然後|然后/g, "然後"],
  [/最後|最后/g, "最後"],
  [/背後|背后/g, "背後"],
  [/後續|后续/g, "後續"],
  [/落後|落后/g, "落後"],
  [/隨後|随后/g, "隨後"],
  [/此後|此后/g, "此後"],
  [/前後|前后/g, "前後"],
  [/售後|售后/g, "售後"],
  [/幕後|幕后/g, "幕後"],
  [/事後|事后/g, "事後"],
  [/戰後|战后/g, "戰後"],
  [/往後|往后/g, "往後"],
  [/日後|日后/g, "日後"],
  [/稍後|稍后/g, "稍後"],
  [/隨後|随后/g, "隨後"],

  // 2. 里 / 裡: preserve distance & proper toponyms (公里/英里/海里/西里西亞/密蘇里/巴黎/馬德里/薩里/德里/伯里); fix spatial 裡
  [/公裡/g, "公里"],
  [/英裡/g, "英里"],
  [/海裡/g, "海里"],
  [/裡程/g, "里程"],
  [/故裡/g, "故里"],
  [/鄉裡/g, "鄉里"],
  [/巴裡/g, "巴黎"],
  [/馬德裡/g, "馬德里"],
  [/西裡西亞/g, "西里西亞"],
  [/密蘇裡/g, "密蘇里"],
  [/薩裡/g, "薩里"],
  [/德裡/g, "德里"],
  [/伯裡/g, "伯里"],
  [/卡爾加裡/g, "卡爾加里"],
  [/坎特伯裡/g, "坎特伯里"],
  [/什魯斯伯裡/g, "什魯斯伯里"],
  [/索爾茲伯裡/g, "索爾茲伯里"],
  [/那不勒斯裡/g, "那不勒斯里"],
  [/裏面|里面/g, "裡面"],
  [/這裏|这里/g, "這裡"],
  [/哪裏|哪里/g, "哪裡"],
  [/那裏|那里/g, "那裡"],
  [/心裏|心里/g, "心裡"],
  [/城裏|城里/g, "城裡"],
  [/州裏|州里/g, "州裡"],
  [/家裏|家里/g, "家裡"],
  [/手裏|手里/g, "手裡"],
  [/裏/g, "裡"],

  // 3. 干 / 幹 / 乾: interfere -> 干; backbone/cadre -> 幹; dry/Qianlong -> 乾
  [/幹涉/g, "干涉"],
  [/幹預/g, "干預"],
  [/幹擾/g, "干擾"],
  [/幹戈/g, "干戈"],
  [/若幹/g, "若干"],
  [/相幹/g, "相干"],
  [/骨幹|骨干/g, "骨幹"],
  [/主幹|主干/g, "主幹"],
  [/幹部|干部/g, "幹部"],
  [/能幹|能干/g, "能幹"],
  [/實幹|实干/g, "實幹"],
  [/干淨|乾淨/g, "乾淨"],
  [/干涸|乾涸/g, "乾涸"],
  [/干早|干旱|乾旱/g, "乾旱"],
  [/干燥|乾燥/g, "乾燥"],
  [/干糧|幹糧/g, "乾糧"],
  [/乾隆|干隆/g, "乾隆"],
  [/餅幹|饼干/g, "餅乾"],

  // 4. 发 / 發 / 髮: hair -> 髮; develop/issue/launch -> 發
  [/頭發|頭髮/g, "頭髮"],
  [/理發|理髮/g, "理髮"],
  [/毛發|毛髮/g, "毛髮"],
  [/白發|白髮/g, "白髮"],
  [/紅發|紅髮/g, "紅髮"],
  [/金發|金髮/g, "金髮"],
  [/黑發|黑髮/g, "黑髮"],
  [/假發|假髮/g, "假髮"],
  [/鬚發|鬚髮/g, "鬚髮"],
  [/髮展/g, "發展"],
  [/髮現/g, "發現"],
  [/髮布/g, "發布"],
  [/髮動/g, "發動"],
  [/出髮/g, "出發"],
  [/爆髮/g, "爆發"],

  // 5. 台 / 臺: unify Taiwan/platform/fort/observatory to 臺
  [/台灣/g, "臺灣"],
  [/台北/g, "臺北"],
  [/台南/g, "臺南"],
  [/台中/g, "臺中"],
  [/平台/g, "平臺"],
  [/舞台/g, "舞臺"],
  [/講台/g, "講臺"],
  [/電台/g, "電臺"],
  [/炮台/g, "炮臺"],
  [/砲台/g, "砲臺"],
  [/天文台/g, "天文臺"],
  [/觀象台/g, "觀象臺"],
  [/工作台/g, "工作臺"],
  [/出台/g, "出臺"],

  // 6. 面 / 麵: flour/bread/noodle -> 麵; surface/aspect/interface -> 面
  [/麪粉|面粉/g, "麵粉"],
  [/麪包|面包/g, "麵包"],
  [/麪條|面條/g, "麵條"],
  [/麥麪|麥面/g, "麥麵"],
  [/麪/g, "麵"],
  [/麵積/g, "面積"],
  [/方麵/g, "方面"],
  [/全麵/g, "全面"],
  [/表麵/g, "表面"],
  [/局麵/g, "局面"],
  [/正麵/g, "正面"],
  [/反麵/g, "反面"],
  [/麵對/g, "面對"],
  [/麵臨/g, "面臨"],
  [/頁麵/g, "頁面"],
  [/界麵/g, "界面"],
  [/介麵/g, "介面"],

  // 7. 制 / 製: manufacture/goods -> 製; system/institution/control/polity -> 制
  [/制造/g, "製造"],
  [/制鐵/g, "製鐵"],
  [/制鋼/g, "製鋼"],
  [/制革/g, "製革"],
  [/制衣/g, "製衣"],
  [/制糖/g, "製糖"],
  [/制藥/g, "製藥"],
  [/制瓷/g, "製瓷"],
  [/制紙/g, "製紙"],
  [/制品/g, "製品"],
  [/特制/g, "特製"],
  [/自制/g, "自製"],
  [/精制/g, "精製"],
  [/繪制/g, "繪製"],
  [/復制|複製/g, "複製"],
  [/監制/g, "監製"],
  [/重制/g, "重製"],
  [/(獨裁|寡頭|神權|委員|委員會|協作|世襲|行會|徵召|徵兵|募兵|公辦|私營|酋邦|聯邦|邦聯|君主|共和|民主|專制|農奴|奴隸|普選|財產|學徒|僱傭|雇傭|官僚|配給|統|建|編|規|學|兵|官|稅|幣|法|體|機|改|壓|牽|遏|控|限|強|政|國|軍|民|選|議會|內閣|總統|立憲|封建|莊園|領主|地主|公社|集體|國有|私有|世俗|政教|殖民|自治|多黨|一黨|兩黨)製/g, "$1制"],
  [/製度/g, "制度"],
  [/體製/g, "體制"],
  [/控製/g, "控制"],
  [/限製/g, "限制"],
  [/強製/g, "強制"],
  [/專製/g, "專制"],
  [/機製/g, "機制"],
  [/壓製/g, "壓制"],
  [/牽製/g, "牽制"],
  [/遏製/g, "遏制"],
  [/改製/g, "改制"],
  [/法製/g, "法制"],
  [/兵製/g, "兵制"],
  [/建製/g, "建制"],

  // 8. 准 / 準: approve/brigadier -> 准; standard/accurate/prepare -> 準
  [/批準/g, "批准"],
  [/核準/g, "核准"],
  [/準許/g, "准許"],
  [/恩準/g, "恩准"],
  [/準將/g, "准將"],
  [/準尉/g, "准尉"],
  [/標准/g, "標準"],
  [/准確/g, "準確"],
  [/准備/g, "準備"],
  [/精准/g, "精準"],
  [/基准/g, "基準"],
  [/水准/g, "水準"],
  [/瞄准/g, "瞄準"],
  [/准則/g, "準則"],

  // 9. 历 / 曆 / 歷: calendar -> 曆; history/experience -> 歷
  [/日歷/g, "日曆"],
  [/陽歷/g, "陽曆"],
  [/陰歷/g, "陰曆"],
  [/農歷/g, "農曆"],
  [/西歷/g, "西曆"],
  [/公歷/g, "公曆"],
  [/歷法/g, "曆法"],
  [/歷書/g, "曆書"],
  [/曆史/g, "歷史"],
  [/經曆/g, "經歷"],
  [/曆代/g, "歷代"],
  [/曆年/g, "歷年"],
  [/曆任/g, "歷任"],
  [/履曆/g, "履歷"],
  [/學曆/g, "學歷"],
  [/資曆/g, "資歷"],
  [/來曆/g, "來歷"],

  // 10. 党 / 黨: strictly 黨
  [/党/g, "黨"],

  // 11. 并 / 並 / 併: 合併為 keeps 併; conjunction 並為 / 並且 / 並非 / 並不 uses 並
  [/(?<!合)併為/g, "並為"],
  [/併且/g, "並且"],
  [/併非/g, "並非"],
  [/併不/g, "並不"],
]);

/**
 * UI-only Traditional Chinese terminology polish (applied only when mode === "ui"
 * so official game entity proper names stay strictly faithful to standard s2t).
 */
export const UI_ZH_HANT_TERMS = Object.freeze([
  [/默認/g, "預設"],
  [/設置/g, "設定"],
  [/文件/g, "檔案"],
  [/數據庫/g, "資料庫"],
  [/數據/g, "資料"],
  [/搜索/g, "搜尋"],
  [/鏈接/g, "連結"],
  [/點擊/g, "點擊"],
  [/加載/g, "載入"],
  [/緩存/g, "快取"],
  [/界面/g, "介面"],
  [/信息/g, "資訊"],
  [/軟件/g, "軟體"],
  [/硬件/g, "硬體"],
  [/程序/g, "程式"],
  [/支持(搜尋|按|多|匯出|匯入|拼音|簡繁|篩選|跨|從|查看|以|直接|一鍵|自|同步|拖|快捷鍵)/g, "支援$1"],
  [/兼容/g, "相容"],
  [/自定義/g, "自訂"],
  [/登錄/g, "登入"],
  [/導出/g, "匯出"],
  [/導入/g, "匯入"],
  [/刷新/g, "重新整理"],
  [/瀏覽器/g, "瀏覽器"],
]);

// Protect Paradox localization placeholders, formatting tokens, and {var} template params
// Only protect ASCII [...] macros (e.g. [Concept('...')] / [ROOT.GetCountry]) so Chinese bracketed labels convert normally.
const PROTECTED_TOKEN_RE = /(\$[A-Za-z0-9_.\-|:]+\$|\[[A-Za-z0-9_.'"(),\s|:/-]+\]|@[A-Za-z0-9_]+!|#[A-Za-z0-9_;:]+|#!|\{[A-Za-z0-9_]+\})/g;

let cachedFileOverrides = null;

export function loadStaticZhHantOverrides() {
  if (cachedFileOverrides) return cachedFileOverrides;
  const map = new Map();
  const filePath = path.join(here, "zh-hant-overrides.json");
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      for (const [k, v] of Object.entries(parsed.overrides || {})) {
        if (typeof v === "string" && v) map.set(k, v);
      }
    } catch {
      // Ignore malformed optional overrides
    }
  }
  cachedFileOverrides = map;
  return map;
}

/**
 * Optional loader for Mod native Traditional Chinese files (e.g. localization/trad_chinese/*.yml).
 */
export function loadModTradOverrides(modRoots = []) {
  const merged = new Map(loadStaticZhHantOverrides());
  for (const modRoot of modRoots) {
    if (!modRoot) continue;
    for (const dirName of ["trad_chinese", "traditional_chinese", "zh_hant"]) {
      const dir = path.join(modRoot, "localization", dirName);
      if (!fs.existsSync(dir)) continue;
      const walk = (d) => {
        for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
          const full = path.join(d, entry.name);
          if (entry.isDirectory()) walk(full);
          else if (entry.name.endsWith(".yml")) {
            for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
              const m = line.match(/^\s*([A-Za-z0-9_.\-']+):\d*\s+"(.*)"\s*(?:#.*)?$/);
              if (m) merged.set(m[1], m[2]);
            }
          }
        }
      };
      walk(dir);
    }
  }
  return merged;
}

function convertSegment(segment, mode) {
  if (!segment || !/[\u3400-\u9fff\uf900-\ufaff]/.test(segment)) {
    return segment;
  }
  let out = rawS2T(segment);
  for (const [re, rep] of VIC3_ZH_HANT_CORRECTIONS) {
    out = out.replace(re, rep);
  }
  if (mode === "ui") {
    for (const [re, rep] of UI_ZH_HANT_TERMS) {
      out = out.replace(re, rep);
    }
  }
  return out;
}

/**
 * Converts Simplified Chinese text to Traditional Chinese (`zh-Hant`) using OpenCC `s2t`
 * + Vic3 domain disambiguation whitelist + optional key override layer.
 * Preserves Paradox inline macros (`$...$`, `[...]`, `@...!`, `#...`, `{arg}`).
 */
export function toZhHant(text, options = {}) {
  if (text === null || text === undefined) return "";
  const raw = String(text);
  const { key, mode = "game", overrides } = options;
  if (key && overrides && overrides.has(key)) {
    return overrides.get(key);
  }
  const staticOverrides = loadStaticZhHantOverrides();
  if (key && staticOverrides.has(key)) {
    return staticOverrides.get(key);
  }
  if (!/[\u3400-\u9fff\uf900-\ufaff]/.test(raw)) return raw;

  const parts = raw.split(PROTECTED_TOKEN_RE);
  for (let i = 0; i < parts.length; i += 1) {
    // Odd indices are matched protected tokens
    if (i % 2 === 1) continue;
    parts[i] = convertSegment(parts[i], mode);
  }
  return parts.join("");
}

/**
 * Converts Traditional Chinese text back to Simplified Chinese for search normalization.
 */
export function toZhHans(text) {
  if (!text) return "";
  const raw = String(text);
  if (!/[\u3400-\u9fff\uf900-\ufaff]/.test(raw)) return raw;
  return rawT2S(raw);
}
