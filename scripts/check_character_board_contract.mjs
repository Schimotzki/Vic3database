import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const readGlobal = (file, name) => {
  const ctx = { window: {} };
  vm.runInNewContext(read(file), ctx, { filename: file });
  return ctx.window[name];
};

const html = read("site/index.html");
const stylesCss = read("site/styles.css");
const runtime = read("site/app/runtime.js");
const data = read("site/app/data.js");
const ui = read("site/app/ui.js");
const boards = read("site/app/boards.js");
const charactersJs = read("site/app/characters.js");
const charactersCss = read("site/styles/characters.css");
const presentation = read("site/app/presentation.js");
const journals = read("site/app/journals.js");
const events = read("site/app/events.js");
const decisions = read("site/app/decisions.js");

const uiZh = read("site/locales/ui.zh-Hans.js");

// 1. 导航、样式、状态与路由契约
assert.match(html, /data-nav-group="society"[\s\S]*?data-nav-view="character"/, "character nav must live under society group");
assert.match(html, /id="characterFilters"/, "missing characterFilters sidebar");
assert.match(stylesCss, /styles\/characters\.css/, "styles.css must import styles/characters.css");
assert.match(runtime, /let characterRecords = \[\];/, "runtime must declare characterRecords");
assert.match(runtime, /let characterTraits = \[\];/, "runtime must declare characterTraits");
assert.match(data, /byCharacter = new Map\(/, "data.js must index byCharacter");
assert.match(data, /characterTraitByKey = new Map\(/, "data.js must index characterTraitByKey");
assert.match(data, /view === "character"/, "data.js must load character view chunks");
assert.match(ui, /countryDetailTabKeys[\s\S]*"characters"/, "country detail tabs must include characters");
assert.match(ui, /renderCharacterBoard\(\)/, "ui.js must dispatch renderCharacterBoard");
assert.match(ui, /parts\[0\] === "character"/, "ui.js must handle /character routes");

// 2. 前端 UI 契约（双 Tab、双视图、兜底徽章、自适应详情、双向挂载）
assert.match(charactersJs, /data-character-tab="characters"/, "missing characters tab");
assert.match(charactersJs, /data-character-tab="traits"/, "missing character traits tab");
assert.match(charactersJs, /data-character-view-mode="list"/, "missing list view switch");
assert.match(charactersJs, /data-character-view-mode="gallery"/, "missing portrait gallery view switch");
assert.doesNotMatch(charactersJs, /data-character-view-mode="compact"/, "compact view mode must replace list instead of staying separate");
assert.doesNotMatch(charactersJs, /function characterCompactCardHtml\(/, "legacy characterCompactCardHtml must be removed");
assert.match(charactersJs, /function characterDenseCardHtml\(/, "missing characterDenseCardHtml renderer");
assert.match(charactersJs, /function computeCharacterPageSize\(/, "missing viewport-adaptive computeCharacterPageSize");
assert.match(charactersJs, /function characterReligionIconPath\(/, "missing characterReligionIconPath helper");
assert.match(charactersJs, /character-avatar-badge is-fallback/, "missing compact fallback badge");
assert.match(charactersJs, /character-detail-hero has-portrait/, "missing adaptive two-column detail layout");
assert.match(charactersJs, /character-detail-hero no-portrait/, "missing adaptive single-column no-portrait header");
assert.match(charactersJs, /character-overview-grid/, "missing overview card grid");
assert.match(boards, /identification_documents\.png/, "home board must use identification_documents.png for character entry");
assert.match(charactersJs, /renderParadoxConditionCardHtml/, "character detail must reuse condition interpreter");
assert.match(charactersJs, /renderParadoxWeightBlockHtml/, "character trait detail must reuse weight interpreter");
assert.match(charactersJs, /function renderRelatedCharactersSectionHtml\(/, "missing shared related characters helper");
assert.match(charactersJs, /function renderCountryCharactersTabHtml\(/, "missing country characters tab helper");
assert.doesNotMatch(charactersJs, /countryFlagIconHtml/, "character board must not render country flags");
assert.match(charactersCss, /body\[data-view="character"\]/, "characters.css must style character board");

for (const [roleKey, label] of [
  ["ruler", "统治者"],
  ["heir", "继任者"],
  ["politician", "政治家"],
  ["agitator", "鼓动者"],
  ["executive", "执行官"],
  ["magnate", "权贵"],
  ["notable", "重要角色"],
]) {
  assert.match(uiZh, new RegExp(`"enum\\.characterRole\\.${roleKey}":\\s*"${label}"`), `ui.zh-Hans.js must use official translation for ${roleKey}`);
}

// 3. 双向挂载与全局搜索契约
assert.match(presentation, /renderCountryCharactersTabHtml\(country\)/, "country detail must render characters tab");
assert.match(presentation, /renderRelatedCharactersSectionHtml\("company"/, "company detail must render historical executives");
assert.match(journals, /renderRelatedCharactersSectionHtml\("journal"/, "journal detail must render related characters");
assert.match(events, /renderRelatedCharactersSectionHtml\("event"/, "event detail must render related characters");
assert.match(decisions, /renderRelatedCharactersSectionHtml\("decision"/, "decision detail must render related characters");
assert.match(boards, /kind === "characterTrait"/, "global search must route to characterTrait");

// 4. 1.15.3 与 VC 数据包与静态肖像完整性校验
for (const target of ["site/versions/1.15.3", "Victorian Century Database", "site/vc"]) {
  const index = readGlobal(`${target}/data-index.js`, "VIC3_DATA_INDEX");
  assert(index?.chunks?.character, `${target} missing character chunk in data-index.js`);
  assert(index.chunks.character.files.includes("data-character-portraits.js"), `${target} missing data-character-portraits.js in data-index.js`);
  const chunk = readGlobal(`${target}/data-characters.js`, "VIC3_DATA_CHUNK");
  assert(Array.isArray(chunk.characters) && chunk.characters.length > 2000, `${target} characters count unexpected`);
  assert(Array.isArray(chunk.characterTraits) && chunk.characterTraits.length >= 127, `${target} characterTraits count unexpected`);
  assert(chunk.characterRefs && chunk.characterRefs.byCountry, `${target} missing characterRefs`);

  const portraitChunk = readGlobal(`${target}/data-character-portraits.js`, "VIC3_DATA_CHUNK");
  const portraitEntries = Object.values(portraitChunk?.characterPortraits || {});
  assert(portraitEntries.length >= 620, `${target} expected >= 620 portrait entries, got ${portraitEntries.length}`);
  const assetRoot = target.startsWith("site/versions/") ? path.join(root, "site") : path.join(root, target);
  assert(fs.existsSync(path.join(assetRoot, "assets/character-roles/default-portrait.webp")), `${target} missing default-portrait.webp`);
  for (const portrait of portraitEntries) {
    assert(fs.existsSync(path.join(assetRoot, portrait.thumb)), `${target} missing thumb ${portrait.thumb}`);
    const portraitAbs = path.join(assetRoot, portrait.portrait);
    assert(fs.existsSync(portraitAbs), `${target} missing portrait ${portrait.portrait}`);
    assert.match(portrait.portrait, /^assets\/character-portraits\/portraits\/.+\.webp$/, `${target} portrait must point to portraits/*.webp: ${portrait.portrait}`);
    const dim = readWebpDimensions(portraitAbs);
    assert(dim && dim.width === 640 && dim.height === 800, `${target} portrait ${portrait.portrait} expected 640x800, got ${dim ? `${dim.width}x${dim.height}` : "unknown"}`);
  }

  for (const ch of chunk.characters) {
    if (ch.dna_source_file) {
      assert(!/common\/dna_data\/common\/dna_data\//i.test(ch.dna_source_file), `${target} character ${ch.key} has duplicated dna_source_file: ${ch.dna_source_file}`);
    }
  }

  if (target !== "site/versions/1.15.3") {
    const enLocaleCtx = { window: { VIC3_LOCALE_CHUNKS: {} } };
    vm.runInNewContext(read(`${target}/locale-characters.en.js`), enLocaleCtx, { filename: `${target}/locale-characters.en.js` });
    const enMessages = Object.values(enLocaleCtx.window.VIC3_LOCALE_CHUNKS)[0]?.messages || {};
    const addedTraits = chunk.characterTraits.filter((tr) => tr.vc_change_kind === "added");
    assert.equal(addedTraits.length, 12, `${target} expected 12 added VC traits`);
    for (const tr of addedTraits) {
      const label = enMessages[`character_trait:${tr.key}.name`] || "";
      assert(label && label !== tr.key.replaceAll("_", " "), `${target} VC trait ${tr.key} missing formal EN localization: "${label}"`);
    }
  }

  const appearances = new Set(chunk.characters.map((c) => c.primary_appearance));
  assert(appearances.has("starting") && appearances.has("template") && appearances.has("event_inline"), `${target} must contain all 3 appearance types`);

  const withValidDna = chunk.characters.filter((c) => c.has_valid_dna);
  assert(withValidDna.length >= 600, `${target} expected >= 600 valid DNA records, got ${withValidDna.length}`);

  for (const tr of chunk.characterTraits) {
    assert(fs.existsSync(path.join(root, "site", tr.icon)), `${target} missing trait icon ${tr.icon}`);
  }

  const search = readGlobal(`${target}/search-index.js`, "VIC3_SEARCH_INDEX");
  assert(search.entries.some((e) => e.kind === "character"), `${target} search index missing character entries`);
  assert(search.entries.some((e) => e.kind === "characterTrait"), `${target} search index missing characterTrait entries`);
}

console.log("character_board_contract: ok");

function readWebpDimensions(filePath) {
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(32);
    fs.readSync(fd, buf, 0, 32, 0);
    if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") return null;
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8X") {
      return {
        width: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)),
        height: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)),
      };
    }
    if (chunk === "VP8 ") {
      return {
        width: (buf[26] | (buf[27] << 8)) & 0x3fff,
        height: (buf[28] | (buf[29] << 8)) & 0x3fff,
      };
    }
    if (chunk === "VP8L") {
      const bits = buf[21] | (buf[22] << 8) | (buf[23] << 16) | (buf[24] << 24);
      return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1,
      };
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}
