import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import crypto from "node:crypto";
const roots = ["site/versions/1.15.3", "site/versions/1.15.2", "site/versions/1.15.1", "site/versions/1.15.0", "site/vc", "Victorian Century Database", "site/explorable-real-world-resources", "site/tr-rr-compat"];
const digest = text => crypto.createHash("sha256").update(text).digest("hex");
for (const root of roots) {
  const context = { window: {} };
  const load = file => vm.runInNewContext(fs.readFileSync(path.join(root, file), "utf8"), context, { filename: file });
  load("data-index.js");
  const index = context.window.VIC3_DATA_INDEX;
  const data = {};
  for (const kind of ["goods", "technology", "building"]) {
    for (const file of index.chunks[kind]?.files || []) { load(file); Object.assign(data, context.window.VIC3_DATA_CHUNK); }
  }
  for (const locale of ["en", "zh-Hans"]) {
    const messages = {};
    for (const kind of ["goods", "technology", "building", "country"]) {
      for (const file of index.locales.chunks[locale]?.[kind]?.files || []) {
        assert.equal(digest(fs.readFileSync(path.join(root, file.path), "utf8")), file.sha256, `${root}/${file.path} digest`);
        load(file.path);
        for (const chunk of Object.values(context.window.VIC3_LOCALE_CHUNKS || {})) if (chunk.locale === locale) Object.assign(messages, chunk.messages);
      }
    }
    for (const entity of [...data.goods || [], ...data.prestigeGoods || [], ...data.technologies || [], ...data.buildings || []]) {
      assert(messages[entity.loc.name], `${root} ${locale} ${entity.key} name`);
      assert.doesNotMatch(messages[entity.loc.name], /\$[\w:.]+\$|12345这是特大号/);
      if (locale === "en") assert.doesNotMatch(messages[entity.loc.name], /[\u3400-\u9fff]/, `${root} ${entity.key} English name`);
    }
    for (const [key, value] of Object.entries(messages)) {
      assert.doesNotMatch(value, /12345这是特大号|\$[\w:.]+\$|\b\w+_desc$|#(?:lore|italic|bold|indent_newline)(?::\d+)?\b/, `${root} ${locale} ${key}`);
    }
  }
  const goodKeys = new Set((data.goods || []).map(good => good.key));
  for (const prestige of data.prestigeGoods || []) assert(goodKeys.has(prestige.base_good_key), `${root} ${prestige.key} base good`);
  for (const good of [...data.goods || [], ...data.prestigeGoods || []]) {
    assert(good.icon?.site_path, `${root} ${good.key} icon`);
    const candidates = [path.join("site", good.icon.site_path), path.join(root, good.icon.site_path)];
    assert(candidates.some(file => fs.existsSync(file)), `${root} ${good.key} icon exists`);
  }
  console.log(`${root}: bilingual names, static references, icons and locale digests ok`);
}
// Execute the extractor's actual pure function without running the extraction CLI.
const extractor = fs.readFileSync("scripts/extract_vic3_countries.mjs", "utf8");
const cleanSource = extractor.slice(extractor.indexOf("function cleanLocalizationText("), extractor.indexOf("function collectDynamicStateNameAssignments("));
const clean = new Function(`${cleanSource}; return cleanLocalizationText;`)();
const runtime = "[GetDefine('NTest','VALUE')|v] [GetStaticModifier('example').GetDesc] @money!";
assert.equal(clean(runtime, new Map()), runtime);
assert.equal(clean("$outer$", new Map([["outer", "$inner$"], ["inner", "Resolved"]])), "Resolved");
assert.equal(clean("$missing$", new Map()), "$missing$");
assert.equal(clean("#indent_newline:3 Text#!", new Map()), "Text");
const component = fs.readFileSync("site/app/components.js", "utf8");
const cleanerSource = component.slice(component.indexOf("function cleanGameLocalizationText("), component.indexOf("function gameLocalizationReferenceLabel("));
const context = { localeRuntime: { current: "en" }, gameLocalizationReferenceLabel: key => key.replace(/^concept_/, ""), humanizeGameLocalizationKey: key => key.replaceAll("_", " ") };
vm.createContext(context);
vm.runInContext(cleanerSource, context);
assert.match(context.cleanGameLocalizationText(runtime), /Game runtime value: NTest.VALUE/);
assert.match(context.cleanGameLocalizationText(runtime), /Modifier evaluated in game: example/);
assert.match(context.cleanGameLocalizationText(runtime), /money/);
assert.doesNotMatch(context.cleanGameLocalizationText(runtime), /GetDefine|GetStaticModifier|@money!/);
console.log("Runtime expressions retained in extraction and explained without invented values: ok");
