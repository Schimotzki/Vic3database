import fs from "node:fs";
import path from "node:path";
import { applyDefinitionAssignment, parseDefinitionDirective } from "./lib/clausewitz-definition-patches.mjs";
import { resolveGameLocalizationText } from "./event_effects.mjs";

const root = process.cwd();
const args = parseArgs(process.argv.slice(2));
const gamePath = path.resolve(args["game-path"] || "D:\\SteamLibrary\\steamapps\\common\\Victoria 3");
const gameDir = path.join(gamePath, "game");
const modDir = args["mod-path"] ? path.resolve(args["mod-path"]) : "";
const dbDir = path.resolve(args.database || path.join(root, "database", "vic3_1.15.3"));
const baselineDbDir = args["baseline-database"] ? path.resolve(args["baseline-database"]) : "";

const DLC_FEATURE_TO_KEY = new Map([
  ["voice_of_the_people_preorder", "dlc003"],
  ["voice_of_the_people_content", "dlc004"],
  ["rp1_content", "dlc008"],
  ["ep1_content", "dlc010"],
  ["ip2_content", "dlc011"],
  ["mp1_content", "dlc013"],
  ["ip3_content", "dlc014"],
  ["ip4_content", "dlc016"],
  ["ep2_content", "dlc018"],
  ["ip5_content", "dlc019"],
]);

const ROLE_ORDER = ["ruler", "heir", "executive", "agitator", "politician", "general", "admiral", "magnate", "notable"];

const MODIFIER_CATEGORIES = [
  ["character_modifier", "character"],
  ["command_modifier", "command"],
  ["country_modifier", "country"],
  ["interest_group_modifier", "interest_group"],
  ["agitator_modifier", "agitator"],
  ["executive_modifier", "executive"],
];

/** 游戏源文件显式写反 first_name / last_name 的历史人物精确勘误表（原值精确匹配才交换，防误改） */
const SWAPPED_NAME_FIXES = new Map([
  ["agitator_saigo_takamori", { first: "Saigo", last: "Takamori" }],
  ["JAP_ii_naonori", { first: "Ii", last: "Naonori" }],
  ["JAP_ii_naotada", { first: "Ii", last: "Naotada" }],
  ["JAP_ito_hirobumi", { first: "ItO_", last: "Hirobumi" }],
  ["jap_general_masatake", { first: "Terauchi", last: "Masatake" }],
  ["jap_general_michitsura", { first: "Nozu", last: "Michitsura" }],
  ["jap_general_yamaguchi", { first: "Oku", last: "Yasukata" }],
]);

/** 上游模组 localization/english 缺失的人物特质英文补充映射（仅在原版与 Mod 均未命中时生效） */
const FALLBACK_TRAIT_LOCALIZATION_EN = new Map([
  ["special_ottoman_fatih", "Fatih"],
  ["special_ottoman_fatih_desc", "A true conquering Padishah, Sultan of the Two Seas and Two Lands. Leading his armies, he recreated the glorious triumph of his forebear, Mehmed II the Conqueror, claiming the holiest city after Constantinople: Rome."],
  ["special_prince_governor", "Son of Osman"],
  ["special_prince_governor_desc", "A seasoned commander and ruler who, in accordance with Ottoman dynastic tradition, completed a rigorous military career and provincial governorship in his youth. From these years he gained extensive experience in statecraft and command, earning lasting prestige and affection among the troops he led and the provinces he governed."],
  ["special_yellow_flood_leader", "Hero of Flood Control"],
  ["special_yellow_flood_leader_desc", "A beloved and extraordinary leader who, with unyielding perseverance, recreated the mythic triumph of Yu the Great taming the floods, leading the Han people to permanently pacify the Yellow River floods that had plagued Chinese dynasties for millennia."],
  ["5_rawiner", "RA May Challenge Winner"],
  ["5_rawiner_desc", "Awarded in commemoration of the winner of the May 2026 RA Speedrun Challenge, forming Scandinavia as Sweden on January 5, 1836."],
  ["brave_fox", "Fox of Desperation"],
  ["brave_fox_desc", "Even in desperate straits, this leader can still turn the tide of battle."],
  ["heart_of_iron", "Heart of Iron"],
  ["heart_of_iron_desc", "This leader possesses a heart as unyielding as iron, whose resolve inspires awe."],
  ["inventor", "Background: Inventor"],
  ["inventor_desc", "This character has strong design experience and a keen interest in creating new things."],
  ["love_franz_and_xixi", "Deep Love, Distant Hearts"],
  ["love_franz_and_xixi_desc", "Franz loved and cherished Sisi all his life, yet court constraints and temperament kept their hearts apart despite their devotion."],
  ["love_nap_and_eugenie", "Through Glory and Exile"],
  ["love_nap_and_eugenie_desc", "Napoleon III and Empress Eugénie shared both the splendor of the Second Empire and the trials of its downfall, standing together from triumph to exile."],
  ["love_victoria_and_albert", "Soulmates"],
  ["love_victoria_and_albert_desc", "Victoria and Albert loved one another deeply, remaining each other's sole pillar even in the darkest hours."],
  ["special_old_officers", "Old Marshal"],
  ["special_old_officers_desc", "Once an Imperial Marshal of the Napoleonic Wars, this character is a surviving emblem of the Empire's bygone glory."],
]);

/** 禁止从角色 Key 或文件名片段误推断为国家 Tag 的常见英文三字母词 */
const NON_COUNTRY_PREFIX_TOKENS = new Set([
  "NEW", "OLD", "ALL", "WAR", "THE", "AND", "FOR", "NOT", "MOD", "DLC", "DNA",
  "EXP", "GEN", "ADM", "RUL", "AGI", "EXE", "POL", "MR1", "MR2", "MR3", "ONE",
  "TWO", "SIX", "TEN", "BIG", "RED", "ICE", "AIR", "SEA", "MAN",
]);

if (!fs.statSync(gameDir, { throwIfNoEntry: false })?.isDirectory()) {
  throw new Error(`找不到原版游戏目录：${gameDir}`);
}
fs.mkdirSync(dbDir, { recursive: true });
fs.mkdirSync(path.join(dbDir, "locales"), { recursive: true });

// 1. 加载原版与 VC 的双语本地化与修正极性定义
const locZh = loadMergedLocalization("simp_chinese");
const locEn = loadMergedLocalization("english");
const modifierTypeDefs = loadModifierTypeDefinitions([gameDir, ...(modDir ? [modDir] : [])]);

// 2. 加载现有数据库中的国家、州区、事件、日志、决议索引（用于战略区域映射与国家作用域关联）
const dbCountries = readOptionalJson(path.join(dbDir, "countries.json"), []);
const dbCultures = readOptionalJson(path.join(dbDir, "cultures.json"), []);
const dbStateRegions = readOptionalJson(path.join(dbDir, "state_regions.json"), []);
const dbEvents = readOptionalJson(path.join(dbDir, "events.json"), []);
const dbJournals = readOptionalJson(path.join(dbDir, "journal_entries.json"), []);
const dbDecisions = readOptionalJson(path.join(dbDir, "decisions.json"), []);

const lastFirstCultures = collectLastFirstCultures([gameDir, ...(modDir ? [modDir] : [])]);
const countryPrimaryCultures = new Map(
  dbCountries.map((c) => [
    c.tag || String(c.id || "").replace(/^country:/, ""),
    (c.primary_cultures || []).map((cu) => cu.key || String(cu || "").replace(/^culture:/, "")).filter(Boolean),
  ]),
);

const validCountryTags = new Set(dbCountries.map((c) => c.tag || String(c.id || "").replace(/^country:/, "")).filter(Boolean));
const countryStrategicRegions = new Map(
  dbCountries.map((c) => [
    c.tag || String(c.id || "").replace(/^country:/, ""),
    (c.location_strategic_regions || []).map((r) => r.key).filter(Boolean),
  ]),
);
const countryCapitalRegion = new Map(
  dbCountries.map((c) => [c.tag || String(c.id || "").replace(/^country:/, ""), c.capital?.key || ""]),
);
const stateToStrategicRegion = new Map();
for (const sr of dbStateRegions) {
  const keys = (sr.strategic_regions || []).map((r) => r.key || r).filter(Boolean);
  if (sr.key && keys.length) stateToStrategicRegion.set(sr.key, keys[0]);
}

const contentByKey = {
  event: new Map(dbEvents.map((e) => [e.id || e.script_key, e])),
  journal: new Map(dbJournals.map((j) => [j.id || j.script_key, j])),
  decision: new Map(dbDecisions.map((d) => [d.id || d.script_key, d])),
};

const eventParentJournalCountries = new Map();
for (const j of dbJournals) {
  const scopeTags = (j.country_scope || []).filter((tag) => validCountryTags.has(tag));
  if (!scopeTags.length) continue;
  for (const evId of j.triggered_event_ids || []) {
    const existing = eventParentJournalCountries.get(evId) || [];
    eventParentJournalCountries.set(evId, unique([...existing, ...scopeTags]));
  }
}

// 3. 加载 DNA 定义（原版 + VC）
const dnaDefinitions = collectDnaDefinitions([
  { kind: "vanilla", dir: gameDir },
  ...(modDir ? [{ kind: "vc", dir: modDir }] : []),
]);

// 4. 解析人物特质（common/character_traits）
const traitDefs = loadPatchedDefinitions("common/character_traits");
const characterTraits = buildCharacterTraits(traitDefs);

// 5. 解析人物模板（common/character_templates）
const templateDefs = loadPatchedDefinitions("common/character_templates");

// 6. 解析开局历史（common/history/characters）
const historyInfo = parseHistoryCharacters();

// 7. 解析 scripted_effects / events / journal_entries / decisions 中的 create_character
const contentCharInfo = parseContentCreateCharacters();

// 8. 三源合并生成规范化人物列表
const { characters, stats } = mergeThreeSources({
  templateDefs,
  historyInfo,
  contentCharInfo,
});

// 9. 统计每个特质对应的历史人物数
const traitCounts = new Map();
for (const ch of characters) {
  for (const tr of ch.traits || []) {
    traitCounts.set(tr, (traitCounts.get(tr) || 0) + 1);
  }
}
for (const trait of characterTraits) {
  trait.character_count = traitCounts.get(trait.key) || 0;
}

// 10. 如提供基线数据库（VC 构建），计算 vc_change_kind
if (baselineDbDir && fs.existsSync(path.join(baselineDbDir, "characters.json"))) {
  applyVcDiffMarkers(characters, characterTraits, baselineDbDir);
}

// 11. 构建双向反向关联索引 character_refs.json
const characterRefs = buildCharacterRefs(characters);

// 12. 构建双语语言包 locales/characters.{zh-Hans,en}.json
const { zhMessages, enMessages } = buildCharacterLocales(characters, characterTraits);

// 13. 写入数据库目录
writeJson(path.join(dbDir, "characters.json"), characters);
writeJson(path.join(dbDir, "character_traits.json"), characterTraits);
writeJson(path.join(dbDir, "character_refs.json"), characterRefs);
writeJson(path.join(dbDir, "character_stats.json"), stats);
writeJson(path.join(dbDir, "locales", "characters.zh-Hans.json"), zhMessages);
writeJson(path.join(dbDir, "locales", "characters.en.json"), enMessages);

console.log(JSON.stringify({
  extract_vic3_characters: "ok",
  database: path.relative(root, dbDir).replaceAll("\\", "/"),
  mod_enabled: Boolean(modDir),
  stats,
  traits: characterTraits.length,
  zh_messages: Object.keys(zhMessages).length,
  en_messages: Object.keys(enMessages).length,
}, null, 2));

/* ───────────────────────── 数据源加载与 AST 解析 ───────────────────────── */

function loadPatchedDefinitions(relSubdir) {
  const definitions = new Map();
  const layers = [{ root: gameDir, modStage: false }];
  if (modDir) layers.push({ root: modDir, modStage: true });

  for (const layer of layers) {
    const dir = path.join(layer.root, ...relSubdir.split("/"));
    if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue;
    for (const file of listFiles(dir, ".txt")) {
      const rel = path.relative(layer.root, file).replaceAll("\\", "/");
      const source = readText(file);
      const rootNode = parseClausewitzBlock(source);
      for (const assignment of rootNode.assignments) {
        if (!isNode(assignment.value)) continue;
        applyDefinitionAssignment(definitions, assignment, rel, { modStage: layer.modStage });
      }
    }
  }
  return definitions;
}

function normalizeDnaSourcePath(rawPath) {
  const normalized = String(rawPath || "").replaceAll("\\", "/").replace(/^\/+/, "").trim();
  if (!normalized) return "";
  const stripped = normalized.replace(/^(?:common\/dna_data\/)+/i, "");
  return `common/dna_data/${stripped}`;
}

function collectDnaDefinitions(roots) {
  const map = new Map();
  for (const { dir } of roots) {
    const dnaDir = path.join(dir, "common", "dna_data");
    if (!fs.statSync(dnaDir, { throwIfNoEntry: false })?.isDirectory()) continue;
    for (const file of listFiles(dnaDir, ".txt")) {
      const rel = normalizeDnaSourcePath(path.relative(dir, file));
      const source = readText(file);
      for (const m of source.matchAll(/^\s*([A-Za-z0-9_.:-]+)\s*=\s*\{/gm)) {
        map.set(m[1], rel);
      }
    }
  }
  return map;
}

function parseHistoryCharacters() {
  const byTemplate = new Map();
  let totalBlocks = 0;
  let skippedAnonymous = 0;
  const layers = [gameDir, ...(modDir ? [modDir] : [])];

  // VC 如覆盖同名 history 文件应按相对路径合并/覆写，实际 VC 目前无 history/characters，但仍按标准层叠处理
  const filesByRel = new Map();
  for (const layerDir of layers) {
    const dir = path.join(layerDir, "common", "history", "characters");
    if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue;
    for (const file of listFiles(dir, ".txt")) {
      const rel = path.relative(layerDir, file).replaceAll("\\", "/");
      filesByRel.set(rel, file);
    }
  }

  for (const [rel, file] of [...filesByRel.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const ast = parseClausewitzBlock(readText(file));
    const hits = [];
    collectCreateCharacterNodes(ast, [], hits);
    for (const { node, countryScope } of hits) {
      totalBlocks += 1;
      const tpl = scalarOf(node, "template");
      if (!tpl) {
        skippedAnonymous += 1;
        continue;
      }
      const tag = countryScope || fileTagGuess(rel);
      const list = byTemplate.get(tpl) || [];
      list.push({
        file: rel,
        country_tag: tag,
        overrides: extractCharacterOverrides(node),
        on_created_raw: rawBlockOf(node, "on_created"),
      });
      byTemplate.set(tpl, list);
    }
  }
  return { byTemplate, totalBlocks, skippedAnonymous };
}

function fileTagGuess(relPath) {
  const base = path.basename(relPath, ".txt").toUpperCase();
  const m = base.match(/^([A-Z0-9]{3})\b/);
  return m && validCountryTags.has(m[1]) ? m[1] : "";
}

function extractCharacterOverrides(node) {
  const fields = ["interest_group", "culture", "religion", "ideology", "home_region", "commander_rank", "hq", "role"];
  const flags = ["ig_leader", "ruler", "heir", "is_general", "is_admiral", "is_agitator", "female", "noble"];
  const out = {};
  for (const f of fields) {
    const v = scalarOf(node, f);
    if (v) out[f] = v;
  }
  for (const fl of flags) {
    if (hasYes(node, fl)) out[fl] = true;
  }
  const traits = itemsOf(node, "traits");
  if (traits.length) out.traits = traits;
  return out;
}

function parseContentCreateCharacters() {
  // 先扫描 scripted_effects，找出直接创建人物的 effect
  const scriptedEffectsByName = new Map();
  for (const layerDir of [gameDir, ...(modDir ? [modDir] : [])]) {
    const dir = path.join(layerDir, "common", "scripted_effects");
    if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue;
    for (const file of listFiles(dir, ".txt")) {
      const rel = path.relative(layerDir, file).replaceAll("\\", "/");
      const rootAst = parseClausewitzBlock(readText(file));
      for (const assign of rootAst.assignments) {
        if (!isNode(assign.value)) continue;
        const { key } = parseDefinitionDirective(assign.key);
        const hits = [];
        collectCreateCharacterNodes(assign.value, [], hits);
        if (hits.length) {
          scriptedEffectsByName.set(key, {
            file: rel,
            hits: hits.map((h) => ({ node: h.node, countryScope: h.countryScope })),
          });
        }
      }
    }
  }

  const templateRefs = new Map(); // tpl -> [{ kind, id, file, country_tag, trigger_raw }]
  const inlineRecords = [];

  const scanTargets = [
    { kind: "event", sub: "events", dbMap: contentByKey.event },
    { kind: "journal", sub: "common/journal_entries", dbMap: contentByKey.journal },
    { kind: "decision", sub: "common/decisions", dbMap: contentByKey.decision },
  ];

  for (const target of scanTargets) {
    const filesByRel = new Map();
    for (const layerDir of [gameDir, ...(modDir ? [modDir] : [])]) {
      const dir = path.join(layerDir, ...target.sub.split("/"));
      if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue;
      for (const file of listFiles(dir, ".txt")) {
        const rel = path.relative(layerDir, file).replaceAll("\\", "/");
        filesByRel.set(rel, file);
      }
    }

    for (const [rel, file] of [...filesByRel.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const source = readText(file);
      const rootAst = parseClausewitzBlock(source);
      const namespace = scalarOf(rootAst, "namespace");
      for (const assign of rootAst.assignments) {
        if (!isNode(assign.value)) continue;
        const { key: entryKey } = parseDefinitionDirective(assign.key);
        if (entryKey === "namespace") continue;
        const dbEntry = target.dbMap.get(entryKey);
        if (dbEntry && (dbEntry.content_class === "test" || dbEntry.is_test || dbEntry.is_debug)) continue;

        const directHits = [];
        collectCreateCharacterNodes(assign.value, [], directHits);

        // 二跳查 scripted_effect 调用
        const calledEffects = new Set();
        collectCalledScriptedEffects(assign.value, scriptedEffectsByName, calledEffects);
        const indirectHits = [];
        for (const effKey of calledEffects) {
          const eff = scriptedEffectsByName.get(effKey);
          for (const h of eff.hits) {
            indirectHits.push({ ...h, viaEffect: effKey });
          }
        }

        const allHits = [...directHits, ...indirectHits];
        if (!allHits.length) continue;

        const entryTriggerRaw = rawBlockOf(assign.value, "trigger") || rawBlockOf(assign.value, "possible") || rawBlockOf(assign.value, "is_shown");
        const directCountries = dbEntry?.country_scope || [];
        const fallbackTriggerCountries = directCountries.length ? [] : extractPositiveCountryTags(entryTriggerRaw).filter((tag) => validCountryTags.has(tag));
        const entryCountries = directCountries.length
          ? directCountries
          : (fallbackTriggerCountries.length ? fallbackTriggerCountries : (target.kind === "event" ? (eventParentJournalCountries.get(entryKey) || []) : []));

        let inlineSeq = 0;
        for (const hit of allHits) {
          const tpl = scalarOf(hit.node, "template");
          if (tpl) {
            const list = templateRefs.get(tpl) || [];
            list.push({
              kind: target.kind,
              id: entryKey,
              file: rel,
              country_tag: hit.countryScope || "",
              entry_countries: entryCountries,
              via_effect: hit.viaEffect || "",
              overrides: extractCharacterOverrides(hit.node),
            });
            templateRefs.set(tpl, list);
          } else {
            const firstName = scalarOf(hit.node, "first_name");
            const lastName = scalarOf(hit.node, "last_name");
            if (!firstName && !lastName) continue;
            inlineSeq += 1;
            inlineRecords.push({
              inline_id: `inline__${sanitizeSlug(entryKey)}__${inlineSeq}`,
              kind: target.kind,
              source_entry_id: entryKey,
              source_file: rel,
              via_effect: hit.viaEffect || "",
              country_tag: hit.countryScope || "",
              entry_countries: entryCountries,
              trigger_raw: entryTriggerRaw,
              node: hit.node,
              namespace,
            });
          }
        }
      }
    }
  }

  return { templateRefs, inlineRecords };
}

function collectCreateCharacterNodes(node, scopeStack, out) {
  if (!isNode(node)) return;
  for (const assign of node.assignments || []) {
    const k = assign.key;
    let nextStack = scopeStack;
    const countryTag = extractCountryScopePrefix(k);
    if (countryTag) nextStack = [...scopeStack, countryTag];
    if (k === "create_character" && isNode(assign.value)) {
      const lastCountry = nextStack.length ? nextStack[nextStack.length - 1] : "";
      out.push({ node: assign.value, countryScope: lastCountry });
    } else if (isNode(assign.value)) {
      collectCreateCharacterNodes(assign.value, nextStack, out);
    }
  }
}

function collectCalledScriptedEffects(node, effectMap, out) {
  if (!isNode(node)) return;
  for (const assign of node.assignments || []) {
    if (effectMap.has(assign.key)) out.add(assign.key);
    if (isNode(assign.value)) collectCalledScriptedEffects(assign.value, effectMap, out);
  }
  for (const item of node.items || []) {
    if (effectMap.has(item)) out.add(item);
  }
}

/* ───────────────────────── 三源合并主流程 ───────────────────────── */

function mergeThreeSources({ templateDefs, historyInfo, contentCharInfo }) {
  const rows = [];
  const referencedTemplateKeys = new Set([
    ...historyInfo.byTemplate.keys(),
    ...contentCharInfo.templateRefs.keys(),
  ]);

  let excludedGeneric = 0;
  for (const [key, def] of [...templateDefs.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const node = def.node;
    const isHistorical = hasYes(node, "historical");
    const firstNameKey = scalarOf(node, "first_name");
    const lastNameKey = scalarOf(node, "last_name");
    const hasExplicitName = Boolean(firstNameKey || lastNameKey);
    const isReferenced = referencedTemplateKeys.has(key);

    if (key === "default") {
      excludedGeneric += 1;
      continue;
    }
    if (!node.assignments.length && !node.items.length) {
      excludedGeneric += 1;
      continue;
    }
    if (!isHistorical && !hasExplicitName && !isReferenced) {
      excludedGeneric += 1;
      continue;
    }
    if (key.startsWith("character_template_colonial_governor_") && !isHistorical && !isReferenced) {
      excludedGeneric += 1;
      continue;
    }

    const histEntries = historyInfo.byTemplate.get(key) || [];
    const contentRefs = contentCharInfo.templateRefs.get(key) || [];
    const record = buildCharacterFromNode({
      key,
      sourceKind: "template",
      node,
      sourceFiles: def.source_files || [def.source_file],
      histEntries,
      contentRefs,
      isHistorical,
    });
    rows.push(record);
  }

  // 合并内联具名 create_character（去重同事件内完全同人名与属性的重复块，保留引用列表）
  const inlineDedup = new Map();
  for (const inlineItem of contentCharInfo.inlineRecords) {
    const firstName = scalarOf(inlineItem.node, "first_name");
    const lastName = scalarOf(inlineItem.node, "last_name");
    const dedupSig = `${inlineItem.source_entry_id}::${firstName}::${lastName}`;
    if (inlineDedup.has(dedupSig)) continue;
    const record = buildCharacterFromNode({
      key: inlineItem.inline_id,
      sourceKind: "inline",
      node: inlineItem.node,
      sourceFiles: [inlineItem.source_file],
      histEntries: [],
      contentRefs: [{
        kind: inlineItem.kind,
        id: inlineItem.source_entry_id,
        file: inlineItem.source_file,
        country_tag: inlineItem.country_tag,
        entry_countries: inlineItem.entry_countries,
        via_effect: inlineItem.via_effect,
      }],
      isHistorical: hasYes(inlineItem.node, "historical"),
      inlineTriggerRaw: inlineItem.trigger_raw,
    });
    inlineDedup.set(dedupSig, record);
    rows.push(record);
  }

  rows.sort((a, b) => a.key.localeCompare(b.key));

  const stats = {
    total_characters: rows.length,
    template_characters: rows.filter((r) => r.source_kind === "template").length,
    inline_characters: rows.filter((r) => r.source_kind === "inline").length,
    starting_characters: rows.filter((r) => r.primary_appearance === "starting").length,
    template_only_characters: rows.filter((r) => r.primary_appearance === "template").length,
    event_inline_characters: rows.filter((r) => r.primary_appearance === "event_inline").length,
    with_valid_dna: rows.filter((r) => r.has_valid_dna).length,
    without_valid_dna: rows.filter((r) => !r.has_valid_dna).length,
    invalid_dna_references: rows.filter((r) => r.dna_key && !r.has_valid_dna).length,
    excluded_generic_templates: excludedGeneric,
    skipped_anonymous_history: historyInfo.skippedAnonymous,
  };

  return { characters: rows, stats };
}

function buildCharacterFromNode({
  key,
  sourceKind,
  node,
  sourceFiles,
  histEntries,
  contentRefs,
  isHistorical,
  inlineTriggerRaw = "",
}) {
  const firstNameKey = scalarOf(node, "first_name");
  const lastNameKey = scalarOf(node, "last_name");
  const nameIsDynamic = isDynamicNameToken(firstNameKey) || isDynamicNameToken(lastNameKey);

  const rawCulture = scalarOf(node, "culture");
  const cultureIsPrimary = rawCulture === "primary_culture";
  let cultureKey = normalizeCultureKey(rawCulture);
  const rawReligion = scalarOf(node, "religion");
  let religionKey = normalizeReligionKey(rawReligion);
  let interestGroupKey = normalizeStaticEntityKey(scalarOf(node, "interest_group"));
  let ideologyKey = normalizeStaticEntityKey(scalarOf(node, "ideology"));
  let homeRegionKey = scalarOf(node, "home_region");
  let commanderRank = scalarOf(node, "commander_rank");
  const holdingType = scalarOf(node, "holding_type");
  const hq = scalarOf(node, "hq");
  const birthDate = scalarOf(node, "birth_date");
  const age = scalarOf(node, "age");
  const female = hasYes(node, "female");
  const noble = hasYes(node, "noble");
  const traitsSet = new Set(itemsOf(node, "traits"));

  // 应用开局历史中的覆写（仅补齐未定义字段并记录 starting_overrides）
  const startingOverrides = [];
  for (const he of histEntries) {
    if (Object.keys(he.overrides).length || he.on_created_raw) {
      startingOverrides.push({
        country_tag: he.country_tag,
        file: he.file,
        overrides: he.overrides,
      });
    }
    if (!interestGroupKey && he.overrides.interest_group) interestGroupKey = normalizeStaticEntityKey(he.overrides.interest_group);
    if (!cultureKey && !cultureIsPrimary && he.overrides.culture) cultureKey = normalizeCultureKey(he.overrides.culture);
    if (!religionKey && he.overrides.religion) religionKey = normalizeReligionKey(he.overrides.religion);
    if (!ideologyKey && he.overrides.ideology) ideologyKey = normalizeStaticEntityKey(he.overrides.ideology);
    if (!homeRegionKey && he.overrides.home_region) homeRegionKey = he.overrides.home_region;
    if (!commanderRank && he.overrides.commander_rank) commanderRank = he.overrides.commander_rank;
    for (const tr of he.overrides.traits || []) traitsSet.add(tr);
  }

  // 解析 4 类 usage 块
  const usageKinds = [
    "interest_group_leader_usage",
    "commander_usage",
    "agitator_usage",
    "executive_usage",
  ];
  const usageBlocks = [];
  for (const uk of usageKinds) {
    const block = childNodeOf(node, uk);
    if (!block) continue;
    usageBlocks.push({
      kind: uk,
      earliest_date: scalarOf(block, "earliest_usage_date"),
      latest_date: scalarOf(block, "latest_usage_date"),
      chance: scalarOf(block, "chance") || rawBlockOf(block, "chance"),
      role: scalarOf(block, "role"),
      country_trigger_raw: rawBlockOf(block, "country_trigger"),
      interest_group_trigger_raw: rawBlockOf(block, "interest_group_trigger"),
      company_trigger_raw: rawBlockOf(block, "company_trigger"),
      raw: rawBlockOf(node, uk),
    });
  }

  const earliestDates = usageBlocks.map((u) => u.earliest_date).filter(Boolean).sort(compareDates);
  const latestDates = usageBlocks.map((u) => u.latest_date).filter(Boolean).sort(compareDates);
  const earliestUsageDate = earliestDates[0] || "";
  const latestUsageDate = latestDates[latestDates.length - 1] || "";

  const onCreatedRaw = rawBlockOf(node, "on_created");
  const traitGenerationRaw = rawBlockOf(node, "trait_generation");

  // 公司关联提取
  const companyKeys = new Set();
  const topCompany = scalarOf(node, "company");
  if (topCompany) companyKeys.add(stripPrefix(topCompany, "company:"));
  for (const ub of usageBlocks) {
    if (ub.company_trigger_raw) {
      for (const m of ub.company_trigger_raw.matchAll(/\b(?:is_company_type\s*=\s*company_type:|company\s*=\s*company:)([A-Za-z0-9_-]+)/g)) {
        companyKeys.add(m[1]);
      }
    }
  }
  if (onCreatedRaw) {
    for (const m of onCreatedRaw.matchAll(/\bcompany:([A-Za-z0-9_-]+)/g)) {
      companyKeys.add(m[1]);
    }
  }

  // 角色身份归一化
  const roleFlags = new Set();
  const rawRole = scalarOf(node, "role");
  const checkRoleToken = (val) => {
    if (!val) return;
    if (["character_role_ruler", "ruler", "character_role_emperor_of_japan"].includes(val)) roleFlags.add("ruler");
    else if (["heir", "character_role_heir"].includes(val)) roleFlags.add("heir");
    else if (["character_role_executive", "executive"].includes(val)) roleFlags.add("executive");
    else if (["character_role_agitator", "agitator"].includes(val)) roleFlags.add("agitator");
    else if (["character_role_politician", "politician"].includes(val)) roleFlags.add("politician");
    else if (val === "general") roleFlags.add("general");
    else if (val === "admiral") roleFlags.add("admiral");
    else if (val === "character_role_magnate") roleFlags.add("magnate");
    else if (val === "character_role_notable") roleFlags.add("notable");
  };
  checkRoleToken(rawRole);
  if (hasYes(node, "ruler")) roleFlags.add("ruler");
  if (hasYes(node, "heir")) roleFlags.add("heir");
  if (hasYes(node, "is_agitator")) roleFlags.add("agitator");
  if (hasYes(node, "ig_leader")) roleFlags.add("politician");
  if (hasYes(node, "is_general")) roleFlags.add("general");
  if (hasYes(node, "is_admiral")) roleFlags.add("admiral");
  for (const ub of usageBlocks) {
    if (ub.kind === "interest_group_leader_usage") roleFlags.add("politician");
    if (ub.kind === "agitator_usage") roleFlags.add("agitator");
    if (ub.kind === "executive_usage") roleFlags.add("executive");
    if (ub.kind === "commander_usage") checkRoleToken(ub.role || "general");
  }
  if (companyKeys.size > 0) roleFlags.add("executive");
  for (const he of histEntries) {
    checkRoleToken(he.overrides.role);
    if (he.overrides.ruler) roleFlags.add("ruler");
    if (he.overrides.heir) roleFlags.add("heir");
    if (he.overrides.ig_leader) roleFlags.add("politician");
    if (he.overrides.is_general) roleFlags.add("general");
    if (he.overrides.is_admiral) roleFlags.add("admiral");
    if (he.overrides.is_agitator) roleFlags.add("agitator");
  }
  for (const cr of contentRefs) {
    if (!cr.overrides) continue;
    checkRoleToken(cr.overrides.role);
    if (cr.overrides.ruler) roleFlags.add("ruler");
    if (cr.overrides.heir) roleFlags.add("heir");
    if (cr.overrides.ig_leader) roleFlags.add("politician");
    if (cr.overrides.is_general) roleFlags.add("general");
    if (cr.overrides.is_admiral) roleFlags.add("admiral");
    if (cr.overrides.is_agitator) roleFlags.add("agitator");
  }
  const roles = ROLE_ORDER.filter((r) => roleFlags.has(r));

  // 归属国家汇聚：开局历史 > 模板 usage.country_trigger > key 前缀 / 关联内容条目国家
  const startingCountryTags = unique(histEntries.map((h) => h.country_tag).filter((tag) => validCountryTags.has(tag)));
  const triggerCountryTags = [];
  for (const ub of usageBlocks) {
    if (!ub.country_trigger_raw) continue;
    for (const tag of extractPositiveCountryTags(ub.country_trigger_raw)) {
      if (validCountryTags.has(tag)) triggerCountryTags.push(tag);
    }
  }
  const contentCountryTags = [];
  for (const cr of contentRefs) {
    if (cr.country_tag && validCountryTags.has(cr.country_tag)) contentCountryTags.push(cr.country_tag);
    else if (Array.isArray(cr.entry_countries)) {
      for (const tag of cr.entry_countries) {
        if (validCountryTags.has(tag)) contentCountryTags.push(tag);
      }
    }
  }

  let countryTags = unique([...startingCountryTags, ...triggerCountryTags]);
  if (!countryTags.length && contentCountryTags.length && contentCountryTags.length <= 6) {
    countryTags = unique(contentCountryTags);
  }
  if (!countryTags.length) {
    const pickValidTag = (raw) => {
      const cand = String(raw || "").toUpperCase();
      return cand && !NON_COUNTRY_PREFIX_TOKENS.has(cand) && validCountryTags.has(cand) ? cand : "";
    };
    const prefixTag = pickValidTag(key.match(/^([A-Z0-9]{3})_/)?.[1])
      || pickValidTag(key.match(/^(?:\d+|ecchi|dsk|usfp|ra|cvlm)_([A-Za-z0-9]{3})_/)?.[1])
      || pickValidTag(key.match(/^([a-z0-9]{3})_(?:general|admiral|ruler|heir|agitator|politician|executive|king|queen|president|prince|character)_/i)?.[1])
      || pickValidTag(key.match(/^([a-z0-9]{3})_.*_template$/)?.[1])
      || "";
    if (prefixTag) countryTags = [prefixTag];
  }
  // 注意：若仅来自文件前缀，再补充文件名国家提示（如 country_gbr.txt / ecchi_leaders_AFG.txt）
  if (!countryTags.length) {
    for (const sf of sourceFiles) {
      const base = path.basename(sf, ".txt");
      const m = base.match(/(?:country|joi_country|joi_je|leaders?)_([a-z0-9]{3})(?:$|_)/i)
        || base.match(/^(?:\d+|ecchi|dsk|usfp)_([a-z0-9]{3})(?:$|_)/i);
      const tag = m ? m[1].toUpperCase() : "";
      if (tag && !NON_COUNTRY_PREFIX_TOKENS.has(tag) && validCountryTags.has(tag)) countryTags.push(tag);
    }
    countryTags = unique(countryTags);
  }

  // 战略区域映射
  const strategicRegions = new Set();
  if (homeRegionKey && stateToStrategicRegion.has(homeRegionKey)) {
    strategicRegions.add(stateToStrategicRegion.get(homeRegionKey));
  }
  for (const tag of countryTags) {
    const cap = countryCapitalRegion.get(tag);
    if (cap && stateToStrategicRegion.has(cap)) {
      strategicRegions.add(stateToStrategicRegion.get(cap));
    } else {
      for (const sr of countryStrategicRegions.get(tag) || []) {
        strategicRegions.add(sr);
        break;
      }
    }
  }

  // DLC 标记收集
  const dlcKeys = new Set();
  const dlcScanSources = [
    node.raw,
    inlineTriggerRaw,
    ...usageBlocks.map((u) => u.raw),
    ...contentRefs.map((cr) => contentByKey[cr.kind]?.get(cr.id)?.raw || ""),
  ];
  for (const src of dlcScanSources) {
    if (!src) continue;
    for (const m of src.matchAll(/\bhas_dlc_feature\s*=\s*([A-Za-z0-9_]+)/g)) {
      const mapped = DLC_FEATURE_TO_KEY.get(m[1]);
      if (mapped) dlcKeys.add(mapped);
    }
  }

  // 关联内容去重
  const refJournals = unique(contentRefs.filter((r) => r.kind === "journal").map((r) => r.id));
  const refEvents = unique(contentRefs.filter((r) => r.kind === "event").map((r) => r.id));
  const refDecisions = unique(contentRefs.filter((r) => r.kind === "decision").map((r) => r.id));

  // 登场方式计算
  const appearances = [];
  if (histEntries.length) appearances.push("starting");
  if (sourceKind === "template") appearances.push("template");
  if (sourceKind === "inline" || refEvents.length || refJournals.length || refDecisions.length) {
    appearances.push(sourceKind === "inline" ? "event_inline" : "event");
  }
  const primaryAppearance = histEntries.length
    ? "starting"
    : sourceKind === "template"
      ? "template"
      : "event_inline";

  // DNA 校验
  const dnaKey = scalarOf(node, "dna");
  const dnaSourceFile = dnaKey ? dnaDefinitions.get(dnaKey) || "" : "";
  const hasValidDna = Boolean(dnaKey && dnaSourceFile);

  return {
    key,
    id: `character:${key}`,
    source_kind: sourceKind,
    historical: isHistorical,
    vc_change_kind: "",
    primary_appearance: primaryAppearance,
    appearances: unique(appearances),
    female,
    noble,
    first_name_key: firstNameKey,
    last_name_key: lastNameKey,
    name_is_dynamic: nameIsDynamic,
    birth_date: birthDate,
    age,
    earliest_usage_date: earliestUsageDate,
    latest_usage_date: latestUsageDate,
    country_tags: countryTags,
    starting_country_tags: startingCountryTags,
    home_region_key: homeRegionKey,
    strategic_region_keys: [...strategicRegions],
    culture_key: cultureKey,
    culture_is_primary: cultureIsPrimary,
    religion_key: religionKey,
    roles,
    primary_role: roles[0] || "",
    commander_rank: commanderRank,
    holding_type: holdingType,
    hq,
    interest_group_key: interestGroupKey,
    ideology_key: ideologyKey,
    traits: [...traitsSet],
    dlc_keys: [...dlcKeys].sort(),
    dna_key: dnaKey,
    has_valid_dna: hasValidDna,
    dna_source_file: dnaSourceFile,
    company_keys: [...companyKeys],
    usage_blocks: usageBlocks,
    on_created_raw: onCreatedRaw,
    trait_generation_raw: traitGenerationRaw,
    inline_trigger_raw: inlineTriggerRaw,
    starting_history_files: unique(histEntries.map((h) => h.file)),
    starting_overrides: startingOverrides,
    references: {
      countries: countryTags,
      companies: [...companyKeys],
      journals: refJournals,
      events: refEvents,
      decisions: refDecisions,
    },
    source_files: unique(sourceFiles),
    loc: {
      name: `character:${key}.name`,
    },
  };
}

function extractPositiveCountryTags(triggerRaw) {
  // 解析 AST 避免把 NOT / NOR 里的排除国（如 NOT = { c:SPA ?= THIS }）误当作归属国
  const tags = [];
  const ast = parseClausewitzBlock(unwrapBraces(triggerRaw));
  function walk(node, negated) {
    for (const assign of node.assignments || []) {
      const k = assign.key;
      if ((k === "NOT" || k === "NOR") && isNode(assign.value)) {
        walk(assign.value, true);
        continue;
      }
      if (k === "limit" && isNode(assign.value)) {
        walk(assign.value, negated);
        continue;
      }
      if (!negated) {
        const ck = extractCountryScopePrefix(k);
        if (ck) tags.push(ck);
        if (typeof assign.value === "string") {
          const cv = extractCountryScopePrefix(assign.value);
          if (cv && ["this", "root", "scope:country", "owner"].includes(k.toLowerCase())) {
            tags.push(cv);
          }
          if (k === "exists" && cv) tags.push(cv);
        }
      }
      if (isNode(assign.value)) walk(assign.value, negated);
    }
  }
  walk(ast, false);
  return unique(tags);
}

/* ───────────────────────── 人物特质解析 ───────────────────────── */

function buildCharacterTraits(traitDefs) {
  const rows = [];
  for (const [key, def] of [...traitDefs.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const node = def.node;
    const type = scalarOf(node, "type") || "personality";
    const valueText = scalarOf(node, "value");
    const value = valueText !== "" && Number.isFinite(Number(valueText)) ? Number(valueText) : null;
    const texture = scalarOf(node, "texture");
    const icon = traitIconPath(texture, key);
    const modifiers = {};
    for (const [blockKey, catKey] of MODIFIER_CATEGORIES) {
      const modNode = childNodeOf(node, blockKey);
      const list = [];
      if (modNode) {
        for (const assign of modNode.assignments || []) {
          if (typeof assign.value !== "string") continue;
          const num = Number(assign.value);
          const def = modifierTypeDefs.get(assign.key);
          const bcMatch = assign.key.match(/^character_(battle_condition_[a-z0-9_]+)_mult$/);
          list.push({
            key: assign.key,
            value: Number.isFinite(num) ? num : null,
            value_raw: assign.value,
            ...(def?.color ? { polarity: def.color } : {}),
            ...(def ? { percent: Boolean(def.percent) } : {}),
            ...(def?.boolean ? { boolean: true } : {}),
            ...(bcMatch ? { battle_condition_key: bcMatch[1] } : {}),
            loc: { name: `modifier:${assign.key}.name` },
          });
        }
      }
      modifiers[catKey] = list;
    }

    const replaceKeys = itemsOf(node, "replace");
    const navalMissions = itemsOf(node, "affected_naval_mission_types");
    const possibleRaw = rawBlockOf(node, "possible");
    const weightScalar = scalarOf(node, "weight");
    const weightRaw = rawBlockOf(node, "weight") || (weightScalar ? weightScalar : "");

    rows.push({
      key,
      id: `character_trait:${key}`,
      type,
      value,
      texture,
      icon,
      vc_change_kind: "",
      replace_keys: replaceKeys,
      replaced_by_keys: [],
      affected_naval_mission_types: navalMissions,
      modifiers,
      possible_raw: possibleRaw,
      weight_raw: weightRaw,
      character_count: 0,
      source_file: def.source_file,
      loc: {
        name: `character_trait:${key}.name`,
        desc: `character_trait:${key}.desc`,
      },
    });
  }

  const byKey = new Map(rows.map((r) => [r.key, r]));
  for (const row of rows) {
    for (const targetKey of row.replace_keys) {
      const target = byKey.get(targetKey);
      if (target && !target.replaced_by_keys.includes(row.key)) {
        target.replaced_by_keys.push(row.key);
      }
    }
  }
  return rows;
}

function traitIconPath(texture, fallbackKey) {
  const norm = String(texture || "").replaceAll("\\", "/").replace(/^\/+/, "");
  const prefix = "gfx/interface/icons/character_trait_icons/";
  if (norm.startsWith(prefix)) {
    return `assets/character-traits/${norm.slice(prefix.length).replace(/\.dds$/i, ".webp")}`;
  }
  const base = path.basename(norm || fallbackKey).replace(/\.dds$/i, "");
  return `assets/character-traits/${base}.webp`;
}

/* ───────────────────────── VC 差异计算 ───────────────────────── */

function applyVcDiffMarkers(characters, traits, baseDir) {
  const baseChars = readOptionalJson(path.join(baseDir, "characters.json"), []);
  const baseTraits = readOptionalJson(path.join(baseDir, "character_traits.json"), []);
  const baseCharMap = new Map(baseChars.map((c) => [c.key, charDiffSignature(c)]));
  const baseTraitMap = new Map(baseTraits.map((t) => [t.key, traitDiffSignature(t)]));

  for (const ch of characters) {
    const prev = baseCharMap.get(ch.key);
    if (!prev) ch.vc_change_kind = "added";
    else if (prev !== charDiffSignature(ch)) ch.vc_change_kind = "adjusted";
  }
  for (const tr of traits) {
    const prev = baseTraitMap.get(tr.key);
    if (!prev) tr.vc_change_kind = "added";
    else if (prev !== traitDiffSignature(tr)) tr.vc_change_kind = "adjusted";
  }
}

function charDiffSignature(c) {
  return JSON.stringify({
    first_name_key: c.first_name_key,
    last_name_key: c.last_name_key,
    female: c.female,
    birth_date: c.birth_date,
    culture_key: c.culture_key,
    religion_key: c.religion_key,
    roles: c.roles,
    interest_group_key: c.interest_group_key,
    ideology_key: c.ideology_key,
    traits: c.traits,
    dna_key: c.dna_key,
    country_tags: c.country_tags,
    usage_blocks: c.usage_blocks,
    on_created_raw: c.on_created_raw,
  });
}

function traitDiffSignature(t) {
  return JSON.stringify({
    type: t.type,
    value: t.value,
    replace_keys: t.replace_keys,
    modifiers: t.modifiers,
    possible_raw: t.possible_raw,
    weight_raw: t.weight_raw,
  });
}

/* ───────────────────────── 反向索引与双语包 ───────────────────────── */

function buildCharacterRefs(characters) {
  const byCountry = {};
  const byCompany = {};
  const byJournal = {};
  const byEvent = {};
  const byDecision = {};

  for (const ch of characters) {
    for (const tag of ch.country_tags || []) {
      const bucket = byCountry[tag] || (byCountry[tag] = { starting: [], template: [], event: [] });
      if (ch.starting_country_tags?.includes(tag)) bucket.starting.push(ch.key);
      else if (ch.source_kind === "template") bucket.template.push(ch.key);
      else bucket.event.push(ch.key);
    }
    for (const comp of ch.references?.companies || []) {
      (byCompany[comp] || (byCompany[comp] = [])).push(ch.key);
    }
    for (const je of ch.references?.journals || []) {
      (byJournal[je] || (byJournal[je] = [])).push(ch.key);
    }
    for (const ev of ch.references?.events || []) {
      (byEvent[ev] || (byEvent[ev] = [])).push(ch.key);
    }
    for (const dec of ch.references?.decisions || []) {
      (byDecision[dec] || (byDecision[dec] = [])).push(ch.key);
    }
  }

  return { byCountry, byCompany, byJournal, byEvent, byDecision };
}

function buildCharacterLocales(characters, traits) {
  const zhMessages = {};
  const enMessages = {};

  for (const ch of characters) {
    zhMessages[`character:${ch.key}.name`] = formatCharacterName(ch, locZh, "zh-Hans");
    enMessages[`character:${ch.key}.name`] = formatCharacterName(ch, locEn, "en");
  }

  const modifierKeys = new Set();
  for (const tr of traits) {
    zhMessages[`character_trait:${tr.key}.name`] = cleanLocValue(locZh.get(tr.key) || tr.key.replaceAll("_", " "), locZh);
    const nameEnRaw = locEn.get(tr.key) || FALLBACK_TRAIT_LOCALIZATION_EN.get(tr.key) || "";
    enMessages[`character_trait:${tr.key}.name`] = cleanLocValue(nameEnRaw || tr.key.replaceAll("_", " "), locEn);
    const descZh = locZh.get(`${tr.key}_desc`) || "";
    const descEn = locEn.get(`${tr.key}_desc`) || FALLBACK_TRAIT_LOCALIZATION_EN.get(`${tr.key}_desc`) || "";
    if (descZh) zhMessages[`character_trait:${tr.key}.desc`] = cleanLocValue(descZh, locZh);
    if (descEn) enMessages[`character_trait:${tr.key}.desc`] = cleanLocValue(descEn, locEn);

    for (const list of Object.values(tr.modifiers || {})) {
      for (const m of list) modifierKeys.add(m.key);
    }
  }

  for (const modKey of modifierKeys) {
    const zh = lookupModifierLoc(modKey, locZh, "zh-Hans");
    const en = lookupModifierLoc(modKey, locEn, "en");
    if (zh) zhMessages[`modifier:${modKey}.name`] = zh;
    if (en) enMessages[`modifier:${modKey}.name`] = en;
  }

  return { zhMessages, enMessages };
}

function titleCaseCultureKey(raw) {
  return String(raw || "")
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function lookupModifierLoc(key, locMap, lang = "en") {
  for (const cand of [key, `modifier_${key}`]) {
    if (locMap.has(cand)) {
      const cleaned = resolveGameLocalizationText(locMap.get(cand), locMap);
      if (cleaned) return cleaned;
    }
  }
  const acceptMatch = String(key || "").match(/^country_([a-z0-9_]+)_cultural_acceptance_(?:add|mult)$/i);
  if (acceptMatch) {
    const cultureKey = acceptMatch[1].toLowerCase();
    const rawCultureName = locMap.has(cultureKey) ? resolveGameLocalizationText(locMap.get(cultureKey), locMap) : "";
    const cultureName = rawCultureName || titleCaseCultureKey(cultureKey);
    return lang === "zh-Hans" ? `${cultureName}文化接纳度` : `${cultureName} Cultural Acceptance`;
  }
  return "";
}

function isLastFirstCharacter(ch) {
  if (ch.culture_key && lastFirstCultures.has(ch.culture_key)) return true;
  if (!ch.culture_key) {
    for (const tag of ch.country_tags || []) {
      const primaries = countryPrimaryCultures.get(tag) || [];
      if (primaries.some((cu) => lastFirstCultures.has(cu))) return true;
    }
  }
  return false;
}

function collectLastFirstCultures(roots) {
  const out = new Set();
  for (const dirRoot of roots) {
    const dir = path.join(dirRoot, "common", "cultures");
    if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue;
    for (const file of listFiles(dir, ".txt")) {
      const ast = parseClausewitzBlock(readText(file));
      for (const assign of ast.assignments) {
        if (!isNode(assign.value)) continue;
        const { key } = parseDefinitionDirective(assign.key);
        if (scalarOf(assign.value, "name_format") === "last_first") out.add(key);
      }
    }
  }
  return out;
}

function formatCharacterName(ch, locMap, lang) {
  const swapSpec = SWAPPED_NAME_FIXES.get(ch.key);
  const shouldSwap = Boolean(swapSpec && ch.first_name_key === swapSpec.first && ch.last_name_key === swapSpec.last);
  const firstRaw = shouldSwap ? ch.last_name_key : ch.first_name_key;
  const lastRaw = shouldSwap ? ch.first_name_key : ch.last_name_key;
  const firstDynamic = isDynamicNameToken(firstRaw);
  const lastDynamic = isDynamicNameToken(lastRaw);
  const firstText = firstDynamic ? "" : resolveNamePart(firstRaw, locMap);
  const lastText = lastDynamic ? "" : resolveNamePart(lastRaw, locMap);
  const surnameFirst = isLastFirstCharacter(ch);
  let base = "";
  if (firstText && lastText) {
    if (surnameFirst) {
      base = lang === "zh-Hans" ? `${lastText}${firstText}` : `${lastText} ${firstText}`;
    } else if (lang === "zh-Hans") {
      base = (firstText.endsWith("·") || lastText.startsWith("·"))
        ? `${firstText}${lastText}`
        : `${firstText}·${lastText}`;
    } else {
      base = `${firstText} ${lastText}`;
    }
  } else {
    base = [firstText, lastText].filter(Boolean).join("").trim();
  }
  if (!base) {
    return ch.key.replaceAll("_", " ");
  }
  if (lastDynamic) {
    return lang === "zh-Hans" ? `${base}（文化姓氏）` : `${base} (Cultural Surname)`;
  }
  if (firstDynamic) {
    return lang === "zh-Hans" ? `${base}（随机名）` : `${base} (Random First Name)`;
  }
  return base;
}

function resolveNamePart(key, locMap) {
  if (!key) return "";
  if (locMap.has(key)) return cleanLocValue(locMap.get(key), locMap);
  return key.replaceAll("_", " ");
}

function isDynamicNameToken(token) {
  return ["culture", "random", "default", "primary_culture"].includes(String(token || "").toLowerCase());
}

function loadMergedLocalization(subdir) {
  const map = new Map();
  const layers = [gameDir, ...(modDir ? [modDir] : [])];
  for (const layer of layers) {
    const base = path.join(layer, "localization", subdir);
    if (!fs.statSync(base, { throwIfNoEntry: false })?.isDirectory()) continue;
    const allFiles = listFiles(base, ".yml");
    // replace 目录下的本地化文件后加载以覆盖同键
    const normalFiles = allFiles.filter((f) => !f.includes(`${path.sep}replace${path.sep}`));
    const replaceFiles = allFiles.filter((f) => f.includes(`${path.sep}replace${path.sep}`));
    for (const file of [...normalFiles, ...replaceFiles]) {
      const text = readText(file);
      for (const line of text.split(/\r?\n/)) {
        const m = line.match(/^\s*([^#\s:]+):(?:\d+)?\s*"((?:\\.|[^"\\])*)"/);
        if (m) map.set(m[1], m[2].replace(/\\"/g, '"'));
      }
    }
  }
  return map;
}

/** 读取原版与 Mod 的 common/modifier_type_definitions 极性、百分比及布尔定义 */
function loadModifierTypeDefinitions(roots) {
  const map = new Map();
  for (const dirRoot of roots) {
    const folder = path.join(dirRoot, "common", "modifier_type_definitions");
    if (!fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) continue;
    for (const file of listFiles(folder, ".txt")) {
      const text = readText(file);
      const ast = parseClausewitzBlock(text);
      for (const assign of ast.assignments || []) {
        if (!isNode(assign.value)) continue;
        const color = scalarOf(assign.value, "color") || "";
        const percent = scalarOf(assign.value, "percent") === "yes";
        const boolean = scalarOf(assign.value, "boolean") === "yes";
        map.set(assign.key, { color, percent, boolean });
      }
    }
  }
  return map;
}

function cleanLocValue(text, locMap, depth = 0) {
  let out = String(text ?? "");
  if (depth < 4) {
    out = out.replace(/\$([A-Za-z0-9_.\-']+)(?:\|[^$]*)?\$/g, (_, k) => (locMap.has(k) ? cleanLocValue(locMap.get(k), locMap, depth + 1) : ""));
    out = out.replace(/\[(concept_[A-Za-z0-9_]+)\]/g, (_, k) => (locMap.has(k) ? cleanLocValue(locMap.get(k), locMap, depth + 1) : ""));
    out = out.replace(/\[Concept\('[^']+',\s*'([^']+)'\)\]/g, (_, label) => label);
  }
  return out
    .replace(/@[a-zA-Z0-9_-]+!/g, "")
    .replace(/#!/g, "")
    .replace(/#[A-Za-z0-9_;]+(?:\s|$)/g, " ")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/* ───────────────────────── Clausewitz AST 解析器 ───────────────────────── */

function tokenizeClausewitz(source) {
  const tokens = [];
  let i = 0;
  const len = source.length;
  while (i < len) {
    const ch = source[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    if (ch === "#") {
      const nl = source.indexOf("\n", i);
      i = nl < 0 ? len : nl + 1;
      continue;
    }
    if (ch === "{" || ch === "}") {
      tokens.push({ type: "brace", value: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    if (ch === "?" && source[i + 1] === "=") {
      tokens.push({ type: "op", value: "?=", start: i, end: i + 2 });
      i += 2;
      continue;
    }
    if ((ch === ">" || ch === "<" || ch === "!") && source[i + 1] === "=") {
      tokens.push({ type: "op", value: `${ch}=`, start: i, end: i + 2 });
      i += 2;
      continue;
    }
    if (ch === "=" || ch === "<" || ch === ">") {
      tokens.push({ type: "op", value: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    if (ch === '"') {
      const start = i;
      i += 1;
      let val = "";
      while (i < len) {
        if (source[i] === "\\" && i + 1 < len) {
          val += source[i + 1];
          i += 2;
          continue;
        }
        if (source[i] === '"') {
          i += 1;
          break;
        }
        val += source[i];
        i += 1;
      }
      tokens.push({ type: "string", value: val, quoted: true, start, end: i });
      continue;
    }
    const start = i;
    while (i < len && !/[\s#{}="<>]/.test(source[i])) {
      if (source[i] === "?" && source[i + 1] === "=") break;
      i += 1;
    }
    if (i > start) {
      tokens.push({ type: "atom", value: source.slice(start, i), quoted: false, start, end: i });
    } else {
      i += 1;
    }
  }
  return tokens;
}

function parseClausewitzBlock(source) {
  const tokens = tokenizeClausewitz(source);
  let pos = 0;

  function parseContainer(openStart = 0, untilClose = false) {
    const assignments = [];
    const items = [];
    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok.type === "brace" && tok.value === "}") {
        if (untilClose) {
          const closeEnd = tok.end;
          pos += 1;
          return {
            assignments,
            items,
            raw: dedentRawBlock(source.slice(openStart, closeEnd)),
          };
        }
        pos += 1;
        continue;
      }
      if (tok.type === "brace" && tok.value === "{") {
        const subStart = tok.start;
        pos += 1;
        parseContainer(subStart, true);
        continue;
      }
      const next = tokens[pos + 1];
      if (next && next.type === "op") {
        const key = tok.value;
        const op = next.value;
        pos += 2;
        const valTok = tokens[pos];
        if (!valTok) break;
        if (valTok.type === "brace" && valTok.value === "{") {
          const subStart = valTok.start;
          pos += 1;
          const child = parseContainer(subStart, true);
          assignments.push({ key, op, value: child });
        } else if (valTok.type !== "brace") {
          pos += 1;
          assignments.push({ key, op, value: valTok.value });
        }
      } else {
        items.push(tok.value);
        pos += 1;
      }
    }
    return {
      assignments,
      items,
      raw: dedentRawBlock(source.slice(openStart)),
    };
  }

  return parseContainer(0, false);
}

function dedentRawBlock(raw) {
  // 去掉注释并按规范清理首尾空行和公共缩进
  const lines = String(raw || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => stripInlineComment(line).replace(/\s+$/, ""))
    .filter((line, idx, arr) => line.trim() !== "" || (idx > 0 && idx < arr.length - 1));
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (!lines.length) return "";
  const indents = lines.slice(1).filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length);
  const minIndent = indents.length ? Math.min(...indents) : 0;
  return lines.map((l, i) => (i === 0 ? l.trimStart() : l.slice(minIndent))).join("\n");
}

function stripInlineComment(line) {
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === "\\" && inQuotes) { i += 1; continue; }
    if (line[i] === '"') inQuotes = !inQuotes;
    else if (line[i] === "#" && !inQuotes) return line.slice(0, i);
  }
  return line;
}

function unwrapBraces(text) {
  const trimmed = String(text || "").trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) return trimmed.slice(1, -1);
  return trimmed;
}

/* ───────────────────────── 工具函数 ───────────────────────── */

function isNode(value) {
  return Boolean(value && typeof value === "object" && Array.isArray(value.assignments) && Array.isArray(value.items));
}

function scalarOf(node, key) {
  if (!isNode(node)) return "";
  for (let i = node.assignments.length - 1; i >= 0; i -= 1) {
    const a = node.assignments[i];
    if (a.key === key && typeof a.value === "string") return a.value;
  }
  return "";
}

function hasYes(node, key) {
  return scalarOf(node, key) === "yes";
}

function childNodeOf(node, key) {
  if (!isNode(node)) return null;
  for (let i = node.assignments.length - 1; i >= 0; i -= 1) {
    const a = node.assignments[i];
    if (a.key === key && isNode(a.value)) return a.value;
  }
  return null;
}

function rawBlockOf(node, key) {
  const child = childNodeOf(node, key);
  return child?.raw || "";
}

function itemsOf(node, key) {
  const child = childNodeOf(node, key);
  return child ? [...child.items] : [];
}

function extractCountryScopePrefix(token) {
  const m = String(token || "").match(/^c:([A-Za-z0-9]{3})$/);
  return m ? m[1].toUpperCase() : "";
}

function normalizeStaticEntityKey(raw) {
  const v = String(raw || "").trim();
  if (!v || /^scope:/i.test(v) || v === "random" || v === "random_accepted") return "";
  return v;
}

function normalizeCultureKey(raw) {
  const v = String(raw || "").trim();
  if (!v || v === "primary_culture" || /^scope:/i.test(v) || v === "random" || v === "random_accepted") return "";
  return v.startsWith("cu:") ? v.slice(3) : v;
}

function normalizeReligionKey(raw) {
  const v = String(raw || "").trim();
  if (!v || /^scope:/i.test(v) || v === "random" || v === "random_accepted") return "";
  return v.replace(/^rel(?:igion)?:/, "");
}

function stripPrefix(value, prefix) {
  const s = String(value || "");
  return s.startsWith(prefix) ? s.slice(prefix.length) : s;
}

function compareDates(a, b) {
  const pa = String(a).split(".").map((n) => Number(n) || 0);
  const pb = String(b).split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

function sanitizeSlug(value) {
  return String(value || "").replace(/[^A-Za-z0-9_.-]+/g, "_");
}

function unique(arr) {
  return [...new Set((arr || []).filter(Boolean))];
}

function listFiles(dir, suffix) {
  const res = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) res.push(...listFiles(full, suffix));
    else if (entry.isFile() && entry.name.endsWith(suffix)) res.push(full);
  }
  return res.sort();
}

function readText(file) {
  return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
}

function readOptionalJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(readText(file));
}

function writeJson(file, data) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function parseArgs(argv) {
  const parsed = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      parsed[key] = next;
      i += 1;
    } else {
      parsed[key] = true;
    }
  }
  return parsed;
}
