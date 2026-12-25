/**
 * Rebuilds `data-military.js` and `locale-military.{zh-Hans,en}.js` (plus updated
 * `data-index.js` chunk descriptors) for both vanilla 1.15.3 and Victorian Century
 * strictly inside THIS worktree's `site/` directory, without touching the main repo.
 *
 * Also asserts that VC `INJECT:ship_type_supply_ship` produces positive additive values
 * (hardwood = 25, fabric = 25, grain = 0.25) and that `militaryExtended` is populated.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, "..");
const GAME_PATH = process.env.VIC3_GAME_PATH || "D:\\SteamLibrary\\steamapps\\common\\Victoria 3";
const MOD_PATH = process.env.VICTORIAN_CENTURY_MOD_ROOT || "D:\\SteamLibrary\\steamapps\\workshop\\content\\529340\\3219394272";
const TMP_ROOT = path.join(ROOT, "output", "_tmp_military_phase2");

function resolveMainSiteDir() {
  const localSite = path.join(ROOT, "site");
  const gitMarker = path.join(ROOT, ".git");
  try {
    if (fs.existsSync(gitMarker) && fs.statSync(gitMarker).isFile()) {
      const m = /gitdir:\s*(.+)/i.exec(fs.readFileSync(gitMarker, "utf8"));
      if (m) {
        const gitDir = path.resolve(ROOT, m[1].trim());
        const commonPath = path.join(gitDir, "commondir");
        const commonDir = fs.existsSync(commonPath)
          ? path.resolve(gitDir, fs.readFileSync(commonPath, "utf8").trim())
          : path.resolve(gitDir, "..", "..");
        const mainSite = path.resolve(commonDir, "..", "site");
        if (fs.existsSync(mainSite)) return mainSite;
      }
    }
  } catch {
    // Fallback
  }
  return localSite;
}

const READ_SITE_DIR = resolveMainSiteDir();
const WRITE_SITE_DIR = path.join(ROOT, "site");

function sha256Text(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function readWindowGlobal(filePath, key) {
  const ctx = { window: {} };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), ctx, { filename: filePath });
  return ctx.window[key] ?? ctx[key];
}

function mergeMilitaryChunkIntoTarget(wikiDir, targetRelDir) {
  const targetDir = path.join(WRITE_SITE_DIR, targetRelDir);
  const sourceIndexPath = fs.existsSync(path.join(targetDir, "data-index.js"))
    ? path.join(targetDir, "data-index.js")
    : path.join(READ_SITE_DIR, targetRelDir, "data-index.js");

  fs.mkdirSync(targetDir, { recursive: true });
  for (const fname of ["data-military.js", "locale-military.zh-Hans.js", "locale-military.en.js"]) {
    fs.copyFileSync(path.join(wikiDir, fname), path.join(targetDir, fname));
  }

  const wikiIndex = readWindowGlobal(path.join(wikiDir, "data-index.js"), "VIC3_DATA_INDEX");
  const targetIndex = readWindowGlobal(sourceIndexPath, "VIC3_DATA_INDEX");
  targetIndex.chunks = targetIndex.chunks || {};
  targetIndex.chunks.military = wikiIndex.chunks.military;
  targetIndex.locales = targetIndex.locales || { chunks: {} };
  targetIndex.locales.chunks = targetIndex.locales.chunks || {};
  for (const locale of ["zh-Hans", "en"]) {
    targetIndex.locales.chunks[locale] = targetIndex.locales.chunks[locale] || {};
    targetIndex.locales.chunks[locale].military = wikiIndex.locales.chunks[locale].military;
  }

  const indexText = `window.VIC3_DATA_INDEX = ${JSON.stringify(targetIndex)};\n`;
  fs.writeFileSync(path.join(targetDir, "data-index.js"), indexText, "utf8");
  return {
    targetDir,
    sha256: sha256Text(indexText),
    chunk: readWindowGlobal(path.join(targetDir, "data-military.js"), "VIC3_DATA_CHUNK"),
  };
}

function verifyMilitaryChunk(label, chunk, { isVc }) {
  assert(Array.isArray(chunk.combatUnitTypes) && chunk.combatUnitTypes.length > 0, `${label}: missing combatUnitTypes`);
  assert(Array.isArray(chunk.shipTypes) && chunk.shipTypes.length > 0, `${label}: missing shipTypes`);
  assert(Array.isArray(chunk.mobilizationOptions) && chunk.mobilizationOptions.length > 0, `${label}: missing mobilizationOptions`);

  const ext = chunk.militaryExtended;
  assert(ext && typeof ext === "object", `${label}: missing militaryExtended`);
  assert(ext.defines?.NMilitary?.MILITARY_FORMATION_ORGANIZATION_SPECIAL_UNITS_ADD === -50, `${label}: NMilitary defines mismatch`);
  assert(ext.defines?.NSeasons?.COLD_SUPPLY_SHIP_COST_MODERATE_FACTOR === 0.33, `${label}: NSeasons moderate cold mismatch`);
  assert(ext.defines?.NSeasons?.COLD_SUPPLY_SHIP_COST_SEVERE_FACTOR === 0.66, `${label}: NSeasons severe cold mismatch`);
  assert(ext.commander_orders.length >= 10, `${label}: expected >=10 commander_orders`);
  assert(ext.naval_missions.length >= 6, `${label}: expected >=6 naval_missions`);
  assert(ext.battle_conditions.length >= 14, `${label}: expected >=14 battle_conditions`);
  assert(ext.naval_battle_conditions.length >= 7, `${label}: expected >=7 naval_battle_conditions`);
  assert(ext.terrain_combat.length >= 10, `${label}: expected >=10 terrain_combat`);
  assert(ext.unit_experience_levels.length === 5, `${label}: expected 5 unit_experience_levels`);
  assert(ext.ship_veterancy_levels.length === 5, `${label}: expected 5 ship_veterancy_levels`);
  assert(ext.commander_ranks.length >= 5, `${label}: expected >=5 commander_ranks`);
  assert(ext.naval_fortification_pms.length >= 3, `${label}: expected >=3 naval_fortification_pms`);

  const supplyShip = chunk.shipTypes.find((s) => s.key === "ship_type_supply_ship");
  assert(supplyShip, `${label}: missing ship_type_supply_ship`);
  const hardwood = supplyShip.construction_goods.find((g) => g.good_key === "hardwood")?.value;
  const fabric = supplyShip.construction_goods.find((g) => g.good_key === "fabric")?.value;
  const grain = supplyShip.materiel_goods.find((g) => g.good_key === "grain")?.value;

  if (isVc) {
    assert.equal(hardwood, 25, `VC ship_type_supply_ship hardwood should be 25 (130 - 105), got ${hardwood}`);
    assert.equal(fabric, 25, `VC ship_type_supply_ship fabric should be 25 (130 - 105), got ${fabric}`);
    assert.equal(grain, 0.25, `VC ship_type_supply_ship grain should be 0.25 (1 - 0.75), got ${grain}`);
    for (const ship of chunk.shipTypes) {
      for (const g of [...(ship.construction_goods || []), ...(ship.materiel_goods || [])]) {
        assert(Number(g.value) > 0, `VC ${ship.key} has non-positive goods entry ${g.key}=${g.value}`);
      }
    }

    // Assert VC land combat unit INJECT additive values (prevent overwrite regressions)
    const unitByKey = new Map(chunk.combatUnitTypes.map((u) => [u.key, u]));
    const readMod = (list, key) => Number((list || []).find((m) => m.key === key)?.value);
    const trench = unitByKey.get("combat_unit_type_trench_infantry");
    const squad = unitByKey.get("combat_unit_type_squad_infantry");
    const mech = unitByKey.get("combat_unit_type_mechanized_infantry");
    const lightTank = unitByKey.get("combat_unit_type_light_tanks");
    const heavyTank = unitByKey.get("combat_unit_type_heavy_tank");
    const shrapnel = unitByKey.get("combat_unit_type_shrapnel_artillery");
    assert.equal(readMod(trench?.battle_modifiers, "unit_defense_add"), 45, "VC trench_infantry defense should be 45 (40 + 5)");
    assert.equal(readMod(trench?.upkeep_modifiers, "goods_input_small_arms_add"), 5, "VC trench_infantry small_arms should be 5 (3 + 2)");
    assert.equal(readMod(trench?.upkeep_modifiers, "goods_input_ammunition_add"), 3, "VC trench_infantry ammunition should be 3 (2 + 1)");
    assert.equal(readMod(squad?.battle_modifiers, "unit_defense_add"), 55, "VC squad_infantry defense should be 55 (50 + 5)");
    assert.equal(readMod(mech?.battle_modifiers, "unit_defense_add"), 65, "VC mechanized_infantry defense should be 65 (60 + 5)");
    assert.equal(readMod(lightTank?.battle_modifiers, "unit_offense_add"), 50, "VC light_tanks offense should be 50 (45 + 5)");
    assert.equal(readMod(lightTank?.battle_modifiers, "unit_defense_add"), 40, "VC light_tanks defense should be 40 (45 - 5)");
    assert.equal(readMod(lightTank?.upkeep_modifiers, "goods_input_oil_add"), 3, "VC light_tanks oil should be 3 (2 + 1)");
    assert.equal(readMod(heavyTank?.upkeep_modifiers, "goods_input_tanks_add"), 6, "VC heavy_tank tanks should be 6 (3 + 3)");
    assert.equal(readMod(heavyTank?.upkeep_modifiers, "goods_input_artillery_add"), 5, "VC heavy_tank artillery should be 5 (4 + 1)");
    assert.equal(readMod(heavyTank?.upkeep_modifiers, "goods_input_oil_add"), 4, "VC heavy_tank oil should be 4 (3 + 1)");
    assert.equal(readMod(shrapnel?.upkeep_modifiers, "goods_input_artillery_add"), 4, "VC shrapnel_artillery artillery should be 4 (3 + 1)");
    for (const unit of chunk.combatUnitTypes) {
      assert(readMod(unit.battle_modifiers, "unit_offense_add") > 0, `VC ${unit.key} offense must be positive`);
      assert(readMod(unit.battle_modifiers, "unit_defense_add") > 0, `VC ${unit.key} defense must be positive`);
      for (const g of unit.upkeep_modifiers || []) {
        assert(Number(g.value) > 0, `VC ${unit.key} has non-positive upkeep ${g.key}=${g.value}`);
      }
    }

    // Assert VC mobilization option INJECT additive values
    const mobByKey = new Map(chunk.mobilizationOptions.map((m) => [m.key, m]));
    assert.equal(
      Number(readMod(mobByKey.get("mobilization_option_first_aid")?.unit_modifiers, "unit_recovery_rate_add").toFixed(4)),
      0.15,
      "VC first_aid recovery_rate should be 0.15 (0.1 + 0.05)",
    );
    assert.equal(
      Number(readMod(mobByKey.get("mobilization_option_field_hospitals")?.unit_modifiers, "unit_recovery_rate_add").toFixed(4)),
      0.3,
      "VC field_hospitals recovery_rate should be 0.3 (0.2 + 0.1)",
    );

    // Assert VC ship modification INJECT additive values
    const modByKey = new Map((chunk.shipModifications || []).map((m) => [m.key, m]));
    assert.equal(
      Number(readMod(modByKey.get("ship_mod_troop_ship_range_light")?.modifiers, "ship_carrying_capacity_add").toFixed(4)),
      0,
      "VC ship_mod_troop_ship_range_light carrying_capacity should be 0 (0.1 - 0.1)",
    );
    assert.equal(
      Number(readMod(modByKey.get("ship_mod_troop_ship_range_medium")?.modifiers, "ship_carrying_capacity_add").toFixed(4)),
      2.5,
      "VC ship_mod_troop_ship_range_medium carrying_capacity should be 2.5 (0.25 + 2.25)",
    );
    assert.equal(
      Number(readMod(modByKey.get("ship_mod_troop_ship_range_high")?.modifiers, "ship_carrying_capacity_add").toFixed(4)),
      5,
      "VC ship_mod_troop_ship_range_high carrying_capacity should be 5 (0.5 + 4.5)",
    );
  } else {
    assert.equal(hardwood, 130, `Vanilla ship_type_supply_ship hardwood should be 130, got ${hardwood}`);
    assert.equal(fabric, 130, `Vanilla ship_type_supply_ship fabric should be 130, got ${fabric}`);
    assert.equal(grain, 1, `Vanilla ship_type_supply_ship grain should be 1, got ${grain}`);
  }

  return {
    shipTypes: chunk.shipTypes.length,
    supplyShipGoods: { hardwood, fabric, grain },
    extendedCounts: {
      commander_orders: ext.commander_orders.length,
      naval_missions: ext.naval_missions.length,
      battle_conditions: ext.battle_conditions.length,
      naval_battle_conditions: ext.naval_battle_conditions.length,
      terrain_combat: ext.terrain_combat.length,
      unit_experience_levels: ext.unit_experience_levels.length,
      ship_veterancy_levels: ext.ship_veterancy_levels.length,
      commander_ranks: ext.commander_ranks.length,
      naval_fortification_pms: ext.naval_fortification_pms.length,
    },
  };
}

function main() {
  if (!fs.existsSync(GAME_PATH)) {
    throw new Error(`Missing Victoria 3 game directory: ${GAME_PATH}`);
  }
  fs.rmSync(TMP_ROOT, { recursive: true, force: true });

  const vanillaDb = path.join(TMP_ROOT, "db-vanilla");
  const vanillaOut = path.join(TMP_ROOT, "out-vanilla");
  const vanillaWiki = path.join(TMP_ROOT, "wiki-vanilla");
  fs.mkdirSync(vanillaDb, { recursive: true });
  fs.mkdirSync(vanillaOut, { recursive: true });
  fs.mkdirSync(vanillaWiki, { recursive: true });

  console.log("[1/4] Extracting Vanilla 1.15.3...");
  execFileSync(process.execPath, [
    path.join(ROOT, "scripts", "extract_vic3_countries.mjs"),
    "--game-path", GAME_PATH,
    "--version", "1.15.3",
    "--out", vanillaOut,
    "--database", vanillaDb,
  ], { cwd: ROOT, stdio: "inherit" });

  console.log("[2/4] Building Vanilla 1.15.3 wiki chunks...");
  execFileSync(process.execPath, [
    path.join(ROOT, "scripts", "build_wiki.mjs"),
    "--database", vanillaDb,
    "--out", vanillaWiki,
  ], { cwd: ROOT, stdio: "inherit" });

  const vanillaRes = mergeMilitaryChunkIntoTarget(vanillaWiki, path.join("versions", "1.15.3"));
  const vanillaSummary = verifyMilitaryChunk("vanilla-1.15.3", vanillaRes.chunk, { isVc: false });

  let vcSummary = null;
  if (fs.existsSync(MOD_PATH)) {
    const vcDb = path.join(TMP_ROOT, "db-vc");
    const vcOut = path.join(TMP_ROOT, "out-vc");
    const vcWiki = path.join(TMP_ROOT, "wiki-vc");
    fs.mkdirSync(vcDb, { recursive: true });
    fs.mkdirSync(vcOut, { recursive: true });
    fs.mkdirSync(vcWiki, { recursive: true });

    console.log("[3/4] Extracting Victorian Century (1.15.3 + VC)...");
    execFileSync(process.execPath, [
      path.join(ROOT, "scripts", "extract_vic3_countries.mjs"),
      "--game-path", GAME_PATH,
      "--version", "1.15.3",
      "--out", vcOut,
      "--database", vcDb,
      "--mod-path", MOD_PATH,
      "--dataset-name", "Victorian Century",
    ], { cwd: ROOT, stdio: "inherit" });

    console.log("[4/4] Building Victorian Century wiki chunks...");
    execFileSync(process.execPath, [
      path.join(ROOT, "scripts", "build_wiki.mjs"),
      "--database", vcDb,
      "--out", vcWiki,
      "--baseline-database", vanillaDb,
    ], { cwd: ROOT, stdio: "inherit" });

    const vcRes = mergeMilitaryChunkIntoTarget(vcWiki, "vc");
    vcSummary = verifyMilitaryChunk("vc-1.15.3", vcRes.chunk, { isVc: true });

    // Sync updated VC military chunk files to standalone mirror directory when present
    const vcStandaloneDir = path.join(ROOT, "Victorian Century Database");
    if (fs.existsSync(vcStandaloneDir)) {
      for (const fname of ["data-military.js", "locale-military.zh-Hans.js", "locale-military.en.js", "data-index.js"]) {
        const src = path.join(vcRes.targetDir, fname);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(vcStandaloneDir, fname));
        }
      }
    }
  }

  fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  console.log(JSON.stringify({
    build_military_phase2_data: "ok",
    vanilla: vanillaSummary,
    vc: vcSummary,
  }, null, 2));
}

main();
