#!/usr/bin/env node
// Rehydrate runtime-bearing descriptions from a same-version isolated extraction.
// Deliberately keeps all structural data, names, historical snapshots and unrelated messages.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { sha256Text } from "./lib/localization-schema.mjs";

const args = Object.fromEntries(Array.from({ length: (process.argv.length - 2) / 2 }, (_, i) => [process.argv[2 + i * 2], process.argv[3 + i * 2]]));
assert(args["--source-database"] && args["--database"] && args["--sites"], "--source-database <isolated-db> --database <existing-db> --sites <comma-separated-sites>");
const source = path.resolve(args["--source-database"]);
const target = path.resolve(args["--database"]);
assert.notEqual(source, target, "source must be an isolated extraction");
const json = (file) => JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const srcIndex = json(path.join(source, "index.json"));
const dbIndexPath = path.join(target, "index.json");
const dbIndex = json(dbIndexPath);
for (const key of ["victoria3_version", "dataset_name", "mod_path"]) {
  assert.equal(srcIndex[key] || "", dbIndex[key] || "", `source/target ${key} mismatch`);
}
const pending = new Map();
function stage(file, content) {
  const original = fs.readFileSync(file, "utf8");
  const eol = original.includes("\r\n") ? "\r\n" : "\n";
  const text = content.replace(/\r?\n/g, eol);
  if (text !== original) pending.set(file, text);
  return text;
}
function script(file, globalName) {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(file, "utf8"), context, { filename: file });
  return context.window[globalName];
}
const patches = {};
for (const locale of ["en", "zh-Hans"]) {
  const sourceMessages = json(path.join(source, srcIndex.locales.files[locale].file));
  const descriptor = dbIndex.locales.files[locale];
  const targetPath = path.join(target, descriptor.file);
  const messages = json(targetPath);
  const changed = {};
  for (const [id, value] of Object.entries(sourceMessages)) {
    if (!/^(?:technology|building|good|prestigeGood):.*\.description$/.test(id)) continue;
    if (!/\[Get(?:Define|StaticModifier)\(|@[A-Za-z0-9_]+!/.test(value)) continue;
    if (!Object.hasOwn(messages, id)) continue;
    messages[id] = changed[id] = value;
  }
  patches[locale] = changed;
  if (Object.keys(changed).length) {
    const text = stage(targetPath, `${JSON.stringify(messages, null, 2)}\n`);
    descriptor.sha256 = sha256Text(text);
  }
  console.log(`${dbIndex.dataset_name} ${locale}: ${Object.keys(changed).length} runtime descriptions`);
}
stage(dbIndexPath, `${JSON.stringify(dbIndex, null, 2)}\n`);
for (const site of args["--sites"].split(",").map((p) => path.resolve(p.trim()))) {
  const indexPath = path.join(site, "data-index.js");
  const index = script(indexPath, "VIC3_DATA_INDEX");
  assert.equal(index.meta.victoria3_version, dbIndex.victoria3_version, `site version mismatch: ${site}`);
  const updated = new Set();
  for (const locale of ["en", "zh-Hans"]) {
    for (const chunk of Object.values(index.locales.chunks[locale])) {
      let chunkChanged = false;
      for (const descriptor of chunk.files || []) {
        const file = path.join(site, descriptor.path.split("?")[0]);
        const bundles = script(file, "VIC3_LOCALE_CHUNKS");
        assert(bundles, `missing locale bundle: ${file}`);
        let changed = false;
        for (const bundle of Object.values(bundles)) {
          if (bundle.locale !== locale) continue;
          for (const [id, value] of Object.entries(patches[locale])) {
            if (!Object.hasOwn(bundle.messages, id)) continue;
            bundle.messages[id] = value;
            changed = true;
          }
        }
        if (!changed) continue;
        const content = `window.VIC3_LOCALE_CHUNKS = window.VIC3_LOCALE_CHUNKS || {};\n${Object.entries(bundles).map(([key, value]) => `window.VIC3_LOCALE_CHUNKS[${JSON.stringify(key)}] = ${JSON.stringify(value)};`).join("\n")}\n`;
        descriptor.sha256 = sha256Text(stage(file, content));
        updated.add(file);
        chunkChanged = true;
      }
      if (chunkChanged) delete chunk.fingerprint;
    }
  }
  if (updated.size) stage(indexPath, `window.VIC3_DATA_INDEX = ${JSON.stringify(index)};\n`);
  console.log(`${site}: ${updated.size} locale shards; structural chunks unchanged`);
}
// Validate every input before touching a target; never deletes output directories.
for (const [file, text] of pending) fs.writeFileSync(file, text, "utf8");
console.log(`Wrote ${pending.size} generated files.`);
