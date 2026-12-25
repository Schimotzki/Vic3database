// 检查 scripts/lib/erwr-slim.mjs：在一份合成的最小 ERWR 数据上验证瘦身规则、指纹重写与幂等性。
// 不依赖真实站点或浏览器；真实数据的页面一致性由 docs/worklog/2026-11-28-rrr-slimming.md 里的浏览器对比负责。
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { COUNTRY_FIELDS, localeFingerprintMismatches, slimResourceDataset } from "./lib/erwr-slim.mjs";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "erwr-slim-"));
const sha = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const chunk = (key, body) => `window.VIC3_DATA_CHUNK = ${JSON.stringify(body)};\n`;
const locale = (id, lang, messages) => `window.VIC3_LOCALE_CHUNKS = window.VIC3_LOCALE_CHUNKS || {};\nwindow.VIC3_LOCALE_CHUNKS[${JSON.stringify(id)}] = ${JSON.stringify({ locale: lang, messages })};\n`;

try {
  const country = { tag: "FRA", id: "country:FRA", loc: { name: "country:FRA.name" }, colorHex: "#fff", capital: "STATE_ILE_DE_FRANCE", countryType: "recognized", tier: "empire", existsAtStart: "是", startingStates: [], primaryCultures: [], religion: "catholic", isDualHeritage: false, interestGroups: new Array(50).fill({ big: "x".repeat(100) }), startingLaws: [{ a: 1 }], definitionFile: "x" };
  fs.writeFileSync(path.join(root, "data-countries-1.js"), chunk("country", { countries: [country] }));
  fs.writeFileSync(path.join(root, "data-cultures.js"), chunk("culture", { cultures: [{ key: "french", same_trait_group_cultures: ["a"], same_heritage_group_cultures: ["b"], same_language_group_cultures: ["c"], same_language_cultures: ["d"], homeland_state_regions: ["S"] }], cultureTraits: [{ key: "t" }] }));
  fs.writeFileSync(path.join(root, "data-companies.js"), chunk("company", { companies: [{ key: "krupp", possible_raw: "{...}", source_file: "f", preferred_headquarters: "STATE_RUHR" }] }));
  fs.writeFileSync(path.join(root, "data-technologies.js"), chunk("technology", { technologies: [{ key: "railways", source_file: "f", modifiers: [1] }] }));
  const msgs = { "country:FRA.name": "法国", "country:FRA.adjective": "法国的", "country_interest_group:FRA:ig_devout.name": "x", "interest_group_trait:t.name": "y", "state_region:STATE_X.name": "z", "culture_trait:t.name": "w", "dynamic_country_name:FRA:1.name": "keep" };
  const index = { chunks: { country: { files: ["data-countries-1.js"] }, culture: { files: ["data-cultures.js"] }, company: { files: ["data-companies.js"] }, technology: { files: ["data-technologies.js"] } }, locales: { supported: ["zh-Hans"], chunks: { "zh-Hans": { country: { files: [{ id: "zh-Hans:country:locale-countries-1", path: "locale-countries-1.zh-Hans.js", sha256: "stale", missing: 0 }], missing: 0 } } } } };
  fs.writeFileSync(path.join(root, "locale-countries-1.zh-Hans.js"), locale("zh-Hans:country:locale-countries-1", "zh-Hans", msgs));
  fs.writeFileSync(path.join(root, "data-index.js"), `window.VIC3_DATA_INDEX = ${JSON.stringify(index)};\n`);
  assert.deepEqual(localeFingerprintMismatches(root), ["locale-countries-1.zh-Hans.js"], "the fixture must start with a stale fingerprint");

  const read = (file) => { const t = fs.readFileSync(path.join(root, file), "utf8"); return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); };
  slimResourceDataset(root);

  const slimCountry = read("data-countries-1.js").countries[0];
  assert.deepEqual(Object.keys(slimCountry), COUNTRY_FIELDS.filter((key) => key in country).sort((a, b) => Object.keys(country).indexOf(a) - Object.keys(country).indexOf(b)), "country keeps only the whitelist, in original key order");
  assert.equal(slimCountry.tag, "FRA");
  assert.ok(!("interestGroups" in slimCountry) && !("startingLaws" in slimCountry) && !("definitionFile" in slimCountry));
  const culture = read("data-cultures.js");
  assert.deepEqual(Object.keys(culture.cultures[0]), ["key", "homeland_state_regions"], "culture drops only the four same_* fields");
  assert.deepEqual(culture.cultureTraits, [{ key: "t" }], "sibling arrays in a chunk are untouched");
  assert.deepEqual(Object.keys(read("data-companies.js").companies[0]), ["key", "preferred_headquarters"]);
  assert.deepEqual(Object.keys(read("data-technologies.js").technologies[0]), ["key", "modifiers"]);

  const slimMessages = (() => { const t = fs.readFileSync(path.join(root, "locale-countries-1.zh-Hans.js"), "utf8"); return JSON.parse(t.slice(t.indexOf('= {"locale"') + 2, t.lastIndexOf("}") + 1)).messages; })();
  assert.deepEqual(Object.keys(slimMessages).sort(), ["country:FRA.adjective", "country:FRA.name", "dynamic_country_name:FRA:1.name"], "only country-name messages survive");
  assert.deepEqual(localeFingerprintMismatches(root), [], "the index fingerprint matches the rewritten locale file");

  const afterFirst = ["data-countries-1.js", "data-cultures.js", "data-companies.js", "data-technologies.js", "locale-countries-1.zh-Hans.js", "data-index.js"].map((file) => sha(path.join(root, file)));
  slimResourceDataset(root);
  const afterSecond = ["data-countries-1.js", "data-cultures.js", "data-companies.js", "data-technologies.js", "locale-countries-1.zh-Hans.js", "data-index.js"].map((file) => sha(path.join(root, file)));
  assert.deepEqual(afterSecond, afterFirst, "slimming an already slimmed dataset changes nothing");
  console.log(JSON.stringify({ erwr_slim: "ok" }, null, 2));
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
