import SIMP_TO_TRAD_CHAR_MAP from "./zh-simp-to-trad-map.json";

const CHAR_MAP: Readonly<Record<string, string>> = SIMP_TO_TRAD_CHAR_MAP;

/**
 * Context-sensitive phrase rules applied BEFORE character-by-character mapping
 * so common homographs (后/後, 里/裡, 干/幹/乾, 发/發/髮, 面/麵, 制/製, 准/準,
 * 历/曆/歷, 并/並/併, 视/視, 默/預, 设/設, 链/連, 复/複) convert accurately in
 * Paradox script interpreter UI labels and condition templates.
 */
const PHRASE_FIXES: ReadonlyArray<readonly [RegExp, string]> = [
  [/纯中文解读/g, "純中文解讀"],
  [/注释交错/g, "註釋交錯"],
  [/纯原始脚本/g, "純原始腳本"],
  [/复制当前视图/g, "複製當前檢視"],
  [/已复制/g, "已複製"],
  [/默认候选/g, "預設候選"],
  [/默认/g, "預設"],
  [/视图/g, "檢視"],
  [/关联/g, "關聯"],
  [/触发/g, "觸發"],
  [/门槛/g, "門檻"],
  [/颁布/g, "頒布"],
  [/废除/g, "廢除"],
  [/满足/g, "滿足"],
  [/常规途径/g, "常規途徑"],
  [/当前国家/g, "當前國家"],
  [/附属国/g, "附屬國"],
  [/皇后/g, "皇后"],
  [/太后/g, "太后"],
  [/王后/g, "王后"],
  [/之后/g, "之後"],
  [/以后/g, "以後"],
  [/然后/g, "然後"],
  [/最后/g, "最後"],
  [/后续/g, "後續"],
  [/落后/g, "落後"],
  [/随后/g, "隨後"],
  [/此后/g, "此後"],
  [/前后/g, "前後"],
  [/公里/g, "公里"],
  [/英里/g, "英里"],
  [/里程/g, "里程"],
  [/里面/g, "裡面"],
  [/这里/g, "這裡"],
  [/哪里/g, "哪裡"],
  [/那里/g, "那裡"],
  [/干涉/g, "干涉"],
  [/干预/g, "干預"],
  [/干扰/g, "干擾"],
  [/若干/g, "若干"],
  [/骨干/g, "骨幹"],
  [/干部/g, "幹部"],
  [/发展/g, "發展"],
  [/发现/g, "發現"],
  [/发布/g, "發布"],
  [/发动/g, "發動"],
  [/爆发/g, "爆發"],
  [/头发/g, "頭髮"],
  [/面积/g, "面積"],
  [/方面/g, "方面"],
  [/全面/g, "全面"],
  [/表面/g, "表面"],
  [/页面/g, "頁面"],
  [/界面/g, "介面"],
  [/面粉/g, "麵粉"],
  [/面包/g, "麵包"],
  [/制造/g, "製造"],
  [/制品/g, "製品"],
  [/复制/g, "複製"],
  [/制度/g, "制度"],
  [/体制/g, "體制"],
  [/控制/g, "控制"],
  [/限制/g, "限制"],
  [/强制/g, "強制"],
  [/专制/g, "專制"],
  [/机制/g, "機制"],
  [/批准/g, "批准"],
  [/标准/g, "標準"],
  [/准确/g, "準確"],
  [/准备/g, "準備"],
  [/精准/g, "精準"],
  [/基准/g, "基準"],
  [/历史/g, "歷史"],
  [/经历/g, "經歷"],
  [/日历/g, "日曆"],
  [/合并/g, "合併"],
  [/并为/g, "並為"],
  [/并且/g, "並且"],
  [/并非/g, "並非"],
  [/并不/g, "並不"],
  [/并行/g, "並行"],
];

const POST_FIXES: ReadonlyArray<readonly [RegExp, string]> = [
  [/皇後/g, "皇后"],
  [/太後/g, "太后"],
  [/王後/g, "王后"],
  [/公裡/g, "公里"],
  [/裡程/g, "里程"],
  [/裏/g, "裡"],
  [/麪/g, "麵"],
  [/製度/g, "制度"],
  [/體製/g, "體制"],
  [/控製/g, "控制"],
  [/限製/g, "限制"],
  [/強製/g, "強制"],
  [/機製/g, "機制"],
  [/(獨裁|寡頭|神權|委員|世襲|行會|徵召|徵兵|募兵|公辦|私營|酋邦|聯邦|邦聯|君主|共和|民主|專|農奴|奴隸|普選|財產|官僚|立憲|封建|殖民|自治|多黨|一黨)製/g, "$1制"],
  [/(?<!合)併為/g, "並為"],
  [/併且/g, "並且"],
  [/並非|併非/g, "並非"],
  [/並不|併不/g, "並不"],
  [/標准/g, "標準"],
  [/准確/g, "準確"],
  [/准備/g, "準備"],
  [/批準/g, "批准"],
  [/曆史/g, "歷史"],
  [/經曆/g, "經歷"],
  [/髮展/g, "發展"],
  [/髮現/g, "發現"],
  [/髮動/g, "發動"],
  [/爆髮/g, "爆發"],
];

/**
 * Converts Simplified Chinese runtime strings (such as Paradox script interpreter templates)
 * to Traditional Chinese (`zh-Hant`). Lazy-loaded only when `locale === "zh-Hant"`.
 */
export function convertSimpTextToZhHant(input: string): string {
  if (!input || !/[\u4e00-\u9fff]/.test(input)) return input;
  let text = input;
  for (const [re, rep] of PHRASE_FIXES) {
    text = text.replace(re, rep);
  }
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    out += CHAR_MAP[ch] ?? ch;
  }
  for (const [re, rep] of POST_FIXES) {
    out = out.replace(re, rep);
  }
  return out;
}

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "PRE", "CODE", "TEXTAREA"]);

/**
 * Safely converts Chinese text nodes and user-facing attributes (`title`, `aria-label`)
 * inside an HTML fragment to Traditional Chinese without corrupting markup or raw script blocks.
 */
export function convertInterpreterHtmlToZhHant(html: string): string {
  if (!html || !/[\u4e00-\u9fff]/.test(html)) return html;
  if (typeof document === "undefined") {
    return html;
  }
  const tpl = document.createElement("template");
  tpl.innerHTML = html;

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const val = node.nodeValue;
      if (val && /[\u4e00-\u9fff]/.test(val)) {
        node.nodeValue = convertSimpTextToZhHant(val);
      }
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      if (SKIP_TAGS.has(el.tagName) || el.classList.contains("pdx-raw-code") || el.classList.contains("pdx-view-raw")) {
        return;
      }
      for (const attr of ["title", "aria-label"]) {
        const attrVal = el.getAttribute(attr);
        if (attrVal && /[\u4e00-\u9fff]/.test(attrVal)) {
          el.setAttribute(attr, convertSimpTextToZhHant(attrVal));
        }
      }
    }
    let child = node.firstChild;
    while (child) {
      walk(child);
      child = child.nextSibling;
    }
  };

  walk(tpl.content);
  return tpl.innerHTML;
}
