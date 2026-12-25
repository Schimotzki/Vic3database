import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { eventGroupNames } from "./event_group_names.mjs";
import { decisionGroupName } from "./decision_group_names.mjs";
import { buildContentByCountry } from "./content_country_scope.mjs";
import { updateContentSearchIndex } from "./content_search_index.mjs";
import {
  extractModifierNames,
  parseGameLocalization,
  parseModifierDefinitions,
  resolveGameLocalizationText,
} from "./event_effects.mjs";

const root = process.cwd();
const database = path.resolve(readArg("--database", path.join(root, "database", "victorian_century")));
const site = path.resolve(readArg("--site", path.join(root, "Victorian Century Database")));
const indexFile = path.join(database, "content-index.json");
if (!fs.existsSync(indexFile)) throw new Error(`Missing merged VC content index: ${indexFile}`);
const index = JSON.parse(fs.readFileSync(indexFile, "utf8"));
const rows = (name) => JSON.parse(fs.readFileSync(path.join(database, `${name}.json`), "utf8"));
const value = {
  // Same rule as the vanilla build: leave out the base game's test/debug entries.
  journalEntries: rows("journal_entries").filter((row) => row.content_class === "game"),
  journalEntryGroups: rows("journal_entry_groups"),
  contentEvents: rows("events"),
  decisions: rows("decisions"),
};
const countriesFile = path.join(database, "countries.json");
const countries = JSON.parse(fs.readFileSync(countriesFile, "utf8").replace(/^\uFEFF/, ""));
const validCountryTags = countries.map((country) => country.tag || country.id).filter(Boolean);
value.contentByCountry = buildContentByCountry({
  journals: value.journalEntries,
  events: value.contentEvents,
  decisions: value.decisions,
}, validCountryTags);
for (const row of value.contentEvents) row.group_locales = eventGroupNames[row.namespace] || { zhHans: row.namespace || "", en: row.namespace || "" };
for (const row of value.decisions) row.group_locales = { zhHans: decisionGroupName(row.source_file, "zh-Hans"), en: decisionGroupName(row.source_file, "en") };

const sourceRoots = [
  index.game_path || index.sources?.vanilla?.root || "",
  index.mod_path || index.sources?.vc?.root || "",
].filter((p) => p && fs.existsSync(p));
if (sourceRoots.length) {
  const modifierDefinitions = loadMergedModifierDefinitions(sourceRoots);
  const modifierResolvers = loadMergedModifierLabelResolvers(sourceRoots);
  for (const ev of value.contentEvents) {
    for (const option of ev.options || []) {
      const names = extractModifierNames(option.raw || option.script || "");
      if (!names.length) continue;
      option.modifiers = names.map((name) => ({
        name,
        effects: (modifierDefinitions.get(name) || []).map((effect) => {
          const zhLabel = modifierResolvers["zh-Hans"](effect.key);
          const enLabel = modifierResolvers.en(effect.key) || zhLabel;
          return {
            ...effect,
            ...(zhLabel || enLabel
              ? {
                locales: {
                  ...(zhLabel ? { zhHans: zhLabel } : {}),
                  ...(enLabel ? { en: enLabel } : {}),
                },
              }
              : {}),
          };
        }),
      }));
    }
  }
}

const dataFile = path.join(site, "data-content.js");
fs.writeFileSync(dataFile, `window.VIC3_DATA_CHUNK = ${JSON.stringify(value)};\n`, "utf8");

const dataIndexFile = path.join(site, "data-index.js");
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(dataIndexFile, "utf8"), sandbox, { filename: dataIndexFile });
const dataIndex = sandbox.window.VIC3_DATA_INDEX;
dataIndex.meta.dataset_name = "Victorian Century";
dataIndex.meta.content_dataset = index.dataset;
dataIndex.chunks.content = {
  files: ["data-content.js"],
  keys: Object.keys(value),
  counts: {
    journalEntries: value.journalEntries.length,
    journalEntryGroups: value.journalEntryGroups.length,
    contentEvents: value.contentEvents.length,
    decisions: value.decisions.length,
    countriesWithContent: Object.keys(value.contentByCountry).length,
  },
};
dataIndex.locales = dataIndex.locales || { supported: ["zh-Hans", "en"], chunks: {} };
dataIndex.locales.content = { source: "data-content.js", sha256: sha256(fs.readFileSync(dataFile)) };
writeTextAtomically(dataIndexFile, `window.VIC3_DATA_INDEX = ${JSON.stringify(dataIndex)};\n`);
const searchCounts = updateContentSearchIndex({ site, content: value });
console.log(JSON.stringify({ victorian_century_content_site_data: "ok", dataFile: path.relative(root, dataFile), counts: dataIndex.chunks.content.counts, search_counts: searchCounts }, null, 2));

function readArg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] || fallback : fallback;
}
function sha256(content) { return crypto.createHash("sha256").update(content).digest("hex"); }
function writeTextAtomically(file, content) { const temporary = `${file}.${process.pid}.${Date.now()}.tmp`; fs.writeFileSync(temporary, content, "utf8"); try { fs.renameSync(temporary, file); } catch { fs.copyFileSync(temporary, file); fs.rmSync(temporary, { force: true }); } }
function walkFiles(folder) {
  if (!folder || !fs.existsSync(folder)) return [];
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(folder, entry.name);
    return entry.isDirectory() ? walkFiles(file) : [file];
  });
}
function loadMergedModifierDefinitions(roots) {
  const merged = new Map();
  for (const base of roots) {
    const folder = path.join(base, "common", "static_modifiers");
    for (const file of walkFiles(folder).filter((f) => f.endsWith(".txt"))) {
      for (const [k, v] of parseModifierDefinitions(fs.readFileSync(file, "utf8"))) {
        merged.set(k, v);
      }
    }
  }
  return merged;
}
function loadMergedModifierLabelResolvers(roots) {
  const localeFolders = { "zh-Hans": "simp_chinese", en: "english" };
  const out = {};
  for (const [locale, folder] of Object.entries(localeFolders)) {
    const allMessages = new Map();
    const modifierRaw = new Map();
    for (let i = 0; i < roots.length; i += 1) {
      const locDir = path.join(roots[i], "localization", folder);
      for (const file of walkFiles(locDir).filter((f) => f.endsWith(".yml"))) {
        const parsed = parseGameLocalization(fs.readFileSync(file, "utf8"));
        const isModRoot = i > 0;
        const isVanillaModifierFile = path.basename(file) === `modifiers_l_${folder}.yml`;
        for (const [k, v] of parsed) {
          allMessages.set(k, v);
          if (isVanillaModifierFile || isModRoot) modifierRaw.set(k, v);
        }
      }
    }
    const cache = new Map();
    out[locale] = (key) => {
      if (cache.has(key)) return cache.get(key);
      const raw = modifierRaw.get(key) || "";
      const resolved = raw ? resolveGameLocalizationText(raw, allMessages) : "";
      cache.set(key, resolved);
      return resolved;
    };
  }
  return out;
}
