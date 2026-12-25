// 真实资源站（ERWR）的数据层瘦身：只改数据文件，不改界面、不改前端代码。
//
// 背景：ERWR 只开放首页与地域板块（见 site/app/runtime.js 的 siteRouteAvailable），但地域页会加载
// region/country/culture/company/technology/building 六个数据块，其中国家数据 58 MB，绝大部分是地域页用不到的字段。
// 实测（docs/worklog/2026-11-28-rrr-slimming.md）：裁剪后地域页数据由约 80 MB 降到约 16 MB，
// 中英文、11 条地域路由的页面文本与完整版逐字一致。
//
// 规则都是显式的：白名单（国家字段）或黑名单（其余），并且每一条都在上面的对比里验证过。
// 不要凭字段名新增裁剪项：例如 region 的 dynamic_name_variants 看上去像冗余，实际驱动州详情页的“名称变体”，
// 第一次实验误删它时，对比脚本发现了 185 个地域的州名别名消失。
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

// 国家：地域页只用标签、名称、颜色、首都、开局州、主流文化与宗教等。其余（利益集团约 12 MB、开局法律、科技模板等）全部不用。
export const COUNTRY_FIELDS = Object.freeze([
  "tag", "id", "loc", "colorHex", "capital", "countryType", "tier", "existsAtStart",
  "startingStates", "primaryCultures", "religion", "isDualHeritage",
]);

const COUNTRY_FIELD_SET = new Set(COUNTRY_FIELDS);

// 文化：这四项只出现在文化详情页（presentation.js 的“同传承组文化/同语言组文化/同语言文化”），ERWR 不开放文化页。
export const CULTURE_DROP_FIELDS = Object.freeze([
  "same_trait_group_cultures", "same_heritage_group_cultures", "same_language_group_cultures", "same_language_cultures",
]);

// 公司/科技：脚本原文与来源路径，页面不读取。
export const COMPANY_DROP_FIELDS = Object.freeze(["possible_raw", "source_file", "source_files"]);
export const TECHNOLOGY_DROP_FIELDS = Object.freeze(["source_file", "source_files"]);

// 国家语言包：只需要国家名称等；下列前缀的消息在别的语言包里都有同名副本（已逐前缀核对），
// 只有 country_interest_group 独此一份，但它只服务国家页与利益集团页，ERWR 不开放这两个页面。
export const COUNTRY_LOCALE_DROP_PREFIXES = Object.freeze([
  "country_interest_group", "interest_group_trait", "interest_group", "ideology", "law",
  "culture_trait", "culture_trait_group", "state_region", "technology", "building",
]);

function readChunk(file) {
  const text = fs.readFileSync(file, "utf8");
  const start = text.indexOf("{");
  return { head: text.slice(0, start), body: JSON.parse(text.slice(start, text.lastIndexOf("}") + 1)) };
}

function writeChunk(file, chunk) {
  fs.writeFileSync(file, `${chunk.head}${JSON.stringify(chunk.body)};\n`);
}

function readLocaleChunk(file) {
  const text = fs.readFileSync(file, "utf8");
  const start = text.indexOf('= {"locale"') + 2;
  return { head: text.slice(0, start), body: JSON.parse(text.slice(start, text.lastIndexOf("}") + 1)) };
}

function omit(row, fields) {
  const next = { ...row };
  for (const field of fields) delete next[field];
  return next;
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/**
 * 对 siteRoot 里的 ERWR 数据文件做瘦身，并把 data-index.js 里被改写的语言包指纹同步更新。
 * 返回每个文件的前后字节数，供构建脚本打印。
 */
export function slimResourceDataset(siteRoot) {
  const sizes = {};
  const track = (file, work) => {
    const before = fs.statSync(file).size;
    work();
    sizes[path.basename(file)] = [before, fs.statSync(file).size];
  };

  const indexFile = path.join(siteRoot, "data-index.js");
  const indexContext = { window: {} };
  vm.runInNewContext(fs.readFileSync(indexFile, "utf8"), indexContext);
  const index = indexContext.window.VIC3_DATA_INDEX;

  for (const file of index.chunks.country.files) {
    const target = path.join(siteRoot, file);
    track(target, () => {
      const chunk = readChunk(target);
      if (chunk.body.countries) chunk.body.countries = chunk.body.countries.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => COUNTRY_FIELD_SET.has(key))));
      writeChunk(target, chunk);
    });
  }

  for (const [key, field, drop] of [
    ["culture", "cultures", CULTURE_DROP_FIELDS],
    ["company", "companies", COMPANY_DROP_FIELDS],
    ["technology", "technologies", TECHNOLOGY_DROP_FIELDS],
  ]) {
    for (const file of index.chunks[key].files) {
      const target = path.join(siteRoot, file);
      track(target, () => {
        const chunk = readChunk(target);
        if (chunk.body[field]) chunk.body[field] = chunk.body[field].map((row) => omit(row, drop));
        writeChunk(target, chunk);
      });
    }
  }

  const dropped = new RegExp(`^(?:${COUNTRY_LOCALE_DROP_PREFIXES.join("|")}):`);
  for (const locale of index.locales.supported) {
    const descriptor = index.locales.chunks[locale].country;
    for (const entry of descriptor.files) {
      const target = path.join(siteRoot, entry.path);
      track(target, () => {
        const chunk = readLocaleChunk(target);
        chunk.body.messages = Object.fromEntries(Object.entries(chunk.body.messages).filter(([key]) => !dropped.test(key)));
        fs.writeFileSync(target, `${chunk.head}${JSON.stringify(chunk.body)};\n`);
        entry.sha256 = sha256(target);
        entry.missing = Object.values(chunk.body.messages).filter((value) => !value).length;
      });
    }
    descriptor.missing = descriptor.files.reduce((total, entry) => total + entry.missing, 0);
  }
  fs.writeFileSync(indexFile, `window.VIC3_DATA_INDEX = ${JSON.stringify(index)};\n`);
  return sizes;
}

/** 指纹自洽检查：data-index.js 里每个语言包的 sha256 必须等于文件实际内容。返回不一致的路径。 */
export function localeFingerprintMismatches(siteRoot) {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(siteRoot, "data-index.js"), "utf8"), context);
  const index = context.window.VIC3_DATA_INDEX;
  const bad = [];
  for (const locale of index.locales.supported) {
    for (const board of Object.values(index.locales.chunks[locale])) {
      for (const file of board.files) if (sha256(path.join(siteRoot, file.path)) !== file.sha256) bad.push(file.path);
    }
  }
  return bad;
}
