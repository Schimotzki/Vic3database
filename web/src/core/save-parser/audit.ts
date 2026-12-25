import {
  createEmptyUnknownEntities,
  type SaveKnownEntitySets,
  type SaveSnapshot,
  type SaveUnknownEntities,
} from "./types";

/**
 * Authoritative vanilla Victoria 3 1.15.3 non-productive / monument / canal / HQ building keys
 * extracted directly from game/common/buildings/{08_monuments,10_canals,14_companies,15_special}.txt.
 * Kept separate from unknown Mod definitions so vanilla saves do not show false Mod warnings.
 */
export const VANILLA_NON_PRODUCTIVE_BUILDINGS: ReadonlySet<string> = new Set([
  // 08_monuments.txt
  "building_eiffel_tower",
  "building_angkor_wat",
  "building_big_ben",
  "building_forbidden_city",
  "building_hagia_sophia",
  "building_mosque_of_djenne",
  "building_saint_basils_cathedral",
  "building_statue_of_liberty",
  "building_taj_mahal",
  "building_vatican_city",
  "building_white_house",
  "building_machu_picchu",
  "building_argebam",
  "building_chichen_itza",
  "building_easter_island_heads",
  "building_eye_of_sahara",
  "building_giza_necropolis",
  "building_khaju_bridge",
  "building_petra",
  "building_capitol_hill",
  "building_central_park",
  "building_martandsuntemple",
  "building_observatorygreenwich",
  "building_temple_of_poseidon",
  "building_wat_arun",
  "building_cristo_redentor",
  "building_power_bloc_statue",
  "building_halloween_castledracula",
  "building_victoria_terminus",
  "building_kaiserforum_1",
  "building_kaiserforum_2",
  "building_kaiserforum_3",
  "building_kaiserforum_4",
  "building_sagrada_familia_cathedral_1",
  "building_sagrada_familia_cathedral_2",
  "building_sagrada_familia_cathedral_3",
  "building_pena_convent",
  "building_pena_palace",
  "building_gran_teatro_de_la_habana",
  "building_estacion_de_madrid_atocha",
  "building_manila_cathedral_original",
  "building_manila_cathedral_monument",
  "building_manila_cathedral_ruins",
  "building_winter_palace",
  "building_saint_isaacs_cathedral",
  "building_grand_kremlin_palace",
  "building_cathedral_of_christ_the_savior",
  "building_kizhi_pogost",
  // 10_canals.txt
  "building_suez_canal",
  "building_panama_canal",
  "building_kiel_canal",
  // 14_companies.txt & 15_special.txt
  "building_company_headquarter",
  "building_company_regional_headquarter",
  "building_cossack_host",
]);

export function isNonProductiveBuildingKey(key: string): boolean {
  if (!key) return false;
  if (VANILLA_NON_PRODUCTIVE_BUILDINGS.has(key)) return true;
  // Dynamic vanilla company HQ instances (`building_company_<key>`) — exclude clear Mod namespaces like `_vc_` / `_rwc_`
  if (key.startsWith("building_company_") && !/^building_company_(?:vc|rwc|erwr|ra)_/i.test(key)) {
    return true;
  }
  return false;
}

/**
 * Pure lightweight helper (zero parser/fflate deps) that audits a SaveSnapshot against
 * the active database's known entity key sets without mutating valid entities.
 */
export function auditSnapshotUnknownEntities(
  snapshot: SaveSnapshot,
  known: SaveKnownEntitySets,
): SaveUnknownEntities {
  const unknown = createEmptyUnknownEntities();
  const add = (bucket: Set<string>, key: string, knownSet?: ReadonlySet<string>) => {
    if (!knownSet || knownSet.size === 0) return;
    if (!knownSet.has(key)) bucket.add(key);
  };

  const bSet = new Set<string>();
  const nonProdSet = new Set<string>();
  const pmSet = new Set<string>();
  const cSet = new Set<string>();
  const tSet = new Set<string>();
  const lSet = new Set<string>();
  const rSet = new Set<string>();
  const gSet = new Set<string>();

  for (const b of Object.values(snapshot.buildings)) {
    if (known.buildings && known.buildings.size > 0 && !known.buildings.has(b.key)) {
      if (isNonProductiveBuildingKey(b.key)) nonProdSet.add(b.key);
      else bSet.add(b.key);
    }
    if (b.productionMethods) {
      for (const pm of b.productionMethods) add(pmSet, pm, known.productionMethods);
    }
  }
  for (const comp of snapshot.companies) {
    add(cSet, comp.key, known.companies);
  }
  for (const country of Object.values(snapshot.countries)) {
    for (const law of country.laws) add(lSet, law, known.laws);
    if (country.technologies) {
      for (const tech of country.technologies) add(tSet, tech, known.technologies);
    }
  }
  for (const st of Object.values(snapshot.states)) {
    add(rSet, st.regionKey, known.regions);
  }
  for (const m of Object.values(snapshot.markets)) {
    if (m.goods) {
      for (const gk of Object.keys(m.goods)) add(gSet, gk, known.goods);
    }
  }

  unknown.buildings = Array.from(bSet).sort();
  unknown.nonProductiveBuildings = Array.from(nonProdSet).sort();
  unknown.productionMethods = Array.from(pmSet).sort();
  unknown.companies = Array.from(cSet).sort();
  unknown.technologies = Array.from(tSet).sort();
  unknown.laws = Array.from(lSet).sort();
  unknown.regions = Array.from(rSet).sort();
  unknown.goods = Array.from(gSet).sort();
  return unknown;
}
