import {
  CULTURE_MAP_EMPTY_LAND_HEX,
  CULTURE_MAP_FILTER_MATCH_HEX,
  CULTURE_RELATION_COLORS,
  formatCultureRelationLabel,
  getCultureRelationForState,
  getReligionColorHex,
  getReligionDisplayName,
} from "../domain/culture-engine";
import {
  INCORPORATION_COLOR_BY_YEARS,
  INCORPORATION_COLOR_INCORPORATED,
  evaluateStateIncorporation,
  formatIncorporationShortLabel,
} from "../domain/incorporation-engine";
import {
  compareStateResourcesWithBaseline,
  getResourceAmount,
  getStateMapiBonus,
  getStateTraitRecords,
  isSeaStateRegion,
  isSeaStrategicRegion,
  summarizeStateResources,
} from "../domain/region-resource-engine";
import {
  formatTraitModifier,
  getStateTraitCategoryLabel,
  getTraitSubtypeLabel,
  hasActiveTraitSelection,
  TRAIT_MODIFIER_DIMENSION_BY_KEY,
  traitHasNegativeEffect,
  traitHasPositiveEffect,
  traitMatchesCriteria,
} from "../domain/state-trait-engine";
import { entityText, formatNumber, translate, type I18nRuntime, tLocale, pickBilingualText } from "../i18n";
import type {
  CountryRecord,
  CultureRecord,
  ReligionRecord,
  SiteId,
  StateRegionRecord,
  StateTraitRecord,
  StrategicRegionRecord,
  TechnologyRecord,
  VanillaRegionBaselineEntry,
} from "../types";
import {
  DEFAULT_EMPTY_LAND_HEX,
  DEFAULT_SEA_HEX,
  hexToRgbTuple,
  type MapOverlayLabel,
  type MapStateTraitIconCluster,
} from "./map-engine";

export type MapLayerMode =
  | "strategic"
  | "resource"
  | "mapi"
  | "terrain"
  | "trait"
  | "owner"
  | "incorporation"
  | "delta"
  | "culture"
  | "cultureFilter"
  | "religion";

export interface MapLegendItem {
  color: string;
  label: string;
}

export interface StateLayerMeta {
  color: string;
  active: boolean;
  value: number;
  label: string;
  summary: string;
  details: Array<{ label: string; value: string; tone?: "positive" | "negative" | "accent" | "muted" }>;
  /** Full trait records attached for rich structured tooltip cards (especially in trait layer) */
  structuredTraits?: StateTraitRecord[];
  matchedTraitKeys?: string[];
}

export interface MapLayerOutput {
  mode: MapLayerMode;
  rasterMode: "state" | "terrain" | "owner";
  title: string;
  stateColors: Map<string, string>;
  terrainColors?: Map<string, string>;
  ownerColors?: Map<string, string>;
  /** Split states with 2+ starting owners (used in hybrid vector+raster owner rendering) */
  splitStateKeys?: Set<string>;
  emphasizeSelectedBorder?: boolean;
  legend: MapLegendItem[];
  labels: MapOverlayLabel[];
  traitIconClusters?: MapStateTraitIconCluster[];
  specificTraitFilterActive?: boolean;
  traitMatchStats?: { matchedTraitCount: number; matchedStateCount: number };
  metaByState: Map<string, StateLayerMeta>;
}

export interface MapLayerBuildInput {
  mode: MapLayerMode;
  siteId: SiteId;
  stateRegions: StateRegionRecord[];
  strategicRegions: StrategicRegionRecord[];
  countries?: CountryRecord[];
  /** Optional display name override per country tag (e.g. 1836 dynamic starting names) */
  countryDisplayNameByTag?: ReadonlyMap<string, string>;
  /** Render decentralized powers in white (#f2efe7) on owner map layer */
  whiteDecentralized?: boolean;
  /** Color lower subjects (non-protectorate / usesOverlordColor) with their overlord's color */
  subjectOverlordColors?: boolean;
  /** Optional focused territory highlight for non-starting formable/releasable countries (e.g. HRE) */
  highlightTerritory?: {
    keys: ReadonlySet<string>;
    color: string;
    label: string;
    kind: "formation" | "release";
  } | null;
  culturesByKey?: Map<string, CultureRecord>;
  buildingsByKey?: Map<string, { key: string; loc?: Record<string, string | undefined> }>;
  technologiesByKey?: ReadonlyMap<string, TechnologyRecord>;
  vanillaBaseline?: Record<string, VanillaRegionBaselineEntry> | null;
  i18n: I18nRuntime;
  /** Resource key for resource/delta mode (e.g. "building_coal_mine", "arable_land") */
  resourceKey?: string;
  /** Legacy single trait key selector (e.g. "__any_trait" or "state_trait_...") */
  traitKey?: string;
  /** Multi-select specific trait keys (synced with filter panel) */
  traitKeys?: string[];
  /** Multi-select trait category keys (e.g. "river", "port", "resource") */
  traitCategoryKeys?: string[];
  /** Multi-select fine-grained trait subtype keys (e.g. "sub_canal", "sub_oil", "sub_major_river") */
  traitSubtypeKeys?: string[];
  /** Multi-select trait modifier dimension keys (e.g. "dim_penalty", "dim_mining") */
  traitModifierDimensions?: string[];
  /** Target country & primary cultures for incorporation layer */
  incorporationCountry?: CountryRecord | null;
  incorporationCultureKeys?: string[];
  /** Selected culture for 5-tier cultural affinity map layer */
  selectedCulture?: CultureRecord | null;
  /** Matching culture keys for cultureFilter homeland coverage layer */
  matchingCultureKeys?: ReadonlySet<string> | null;
  /** Religion catalog & optional highlighted religion key for 1836 state-religion map layer */
  religionsByKey?: ReadonlyMap<string, ReligionRecord>;
  selectedReligionKey?: string;
}

/**
 * Verified 1.x building icon filename map (`site/assets/buildings/`).
 */
export const BUILDING_ICON_FILE_BY_KEY: Record<string, string> = {
  building_coal_mine: "coal_mine.png",
  building_iron_mine: "iron_mine.png",
  building_copper_mine: "copper_mine.png",
  building_lead_mine: "lead_mine.png",
  building_sulfur_mine: "sulfur_mine.png",
  building_gold_mine: "gold_mine.png",
  building_gold_field: "gold_fields.png",
  building_logging_camp: "logging_camp.png",
  building_whaling_station: "whaling_station.png",
  building_rubber_plantation: "rubber_lodge.png",
  building_oil_rig: "oil_rig.png",
  building_fishing_wharf: "fishing_wharf.png",
  building_silk_plantation: "silk_plantation.png",
  building_coffee_plantation: "coffee_plantation.png",
  building_wheat_farm: "wheat_farm.png",
  building_millet_farm: "millet_farm.png",
  building_dye_plantation: "dye_plantation.png",
  building_cotton_plantation: "cotton_plantation.png",
  building_rice_farm: "rice_farm.png",
  building_tobacco_plantation: "tobacco_plantation.png",
  building_maize_farm: "maize_farm.png",
  building_livestock_ranch: "cattle_ranch.png",
  building_sugar_plantation: "sugar_plantation.png",
  building_tea_plantation: "tea_plantation.png",
  building_vineyard: "vineyards.png",
  building_banana_plantation: "banana_plantation.png",
  building_opium_plantation: "opium_plantation.png",
  building_rye_farm: "rye_farm.png",
  building_subsistence_farm: "building_subsistence_farm.webp",
  building_subsistence_fishing_village: "building_subsistence_fishing_village.webp",
  building_subsistence_orchard: "building_subsistence_orchard.webp",
  building_subsistence_pasture: "building_subsistence_pasture.webp",
  building_subsistence_rice_farm: "building_subsistence_rice_farm.webp",
};

/**
 * Tech & Res - Real Resources Compat exclusive resource building icons (`site/tr-rr-compat/assets/buildings/`).
 */
export const TR_RR_EXCLUSIVE_BUILDING_ICON_FILE_BY_KEY: Record<string, string> = {
  building_commonores_mine: "commonores_mine.png",
  building_bauxite_mine: "bauxite_mine.png",
  building_advancedores_mine: "advancedores_mine.png",
  building_uranium_mine: "uranium_mine.png",
  building_rare_earths_mine: "rare_earths_mine.png",
  building_natural_gas_rig: "natural_gas_rig.png",
  building_water_plant: "water_plant.png",
};

export function buildingIconUrlByKey(buildingKey: string, _siteId?: SiteId): string {
  const trFile = TR_RR_EXCLUSIVE_BUILDING_ICON_FILE_BY_KEY[buildingKey];
  if (trFile) {
    return `/tr-rr-compat/assets/buildings/${encodeURIComponent(trFile)}`;
  }
  const file = BUILDING_ICON_FILE_BY_KEY[buildingKey];
  return file ? `/assets/buildings/${encodeURIComponent(file)}` : "";
}

const TR_RR_EXCLUSIVE_STATE_TRAIT_ICONS = new Set(["hydroelectric_water"]);

/**
 * Resolves verified state trait icon path.
 * Vanilla and all shared traits reuse `/assets/state-traits/<base>.webp`;
 * only TR-RR mod-exclusive trait PNGs are served from `/tr-rr-compat/assets/state-traits/`.
 */
export function stateTraitIconUrl(trait: StateTraitRecord | string, siteId?: SiteId): string {
  const rawIcon = typeof trait === "string" ? "" : String(trait.icon || "");
  const key = typeof trait === "string" ? trait : String(trait.key || "");
  const base = rawIcon
    ? rawIcon.split(/[\\/]/).at(-1)!.replace(/\.(dds|png|webp)$/i, "")
    : key.replace(/^state_trait_/, "").replace(/\.(dds|png|webp)$/i, "");
  if (!base) return "";
  if (siteId === "tr-rr-compat" && TR_RR_EXCLUSIVE_STATE_TRAIT_ICONS.has(base)) {
    return `/tr-rr-compat/assets/state-traits/${encodeURIComponent(`${base}.webp`)}`;
  }
  return `/assets/state-traits/${encodeURIComponent(`${base}.webp`)}`;
}

/**
 * 10 land terrains with verified 1.x color palette + Milestone 2 combat-width extension metadata.
 */
export interface TerrainDefinition {
  key: string;
  labelKey: string;
  fallbackZh: string;
  fallbackEn: string;
  color: string;
  /** Reserved extension point for Milestone 2 military combat width tooltip */
  combatWidthMult?: number;
  /** Corresponding terrain_combat key in /military/army/tactics */
  tacticsTerrainKey?: string;
}

export const LAND_TERRAIN_DEFS: readonly TerrainDefinition[] = Object.freeze([
  { key: "plains", labelKey: "enum.terrain.plains", fallbackZh: "平原", fallbackEn: "Plains", color: "#d9c989", combatWidthMult: 1.0, tacticsTerrainKey: "plains" },
  { key: "forest", labelKey: "enum.terrain.forest", fallbackZh: "森林", fallbackEn: "Forest", color: "#4f8756", combatWidthMult: 0.8, tacticsTerrainKey: "forest" },
  { key: "hills", labelKey: "enum.terrain.hills", fallbackZh: "丘陵", fallbackEn: "Hills", color: "#a98262", combatWidthMult: 0.7, tacticsTerrainKey: "hills" },
  { key: "mountain", labelKey: "enum.terrain.mountain", fallbackZh: "山地", fallbackEn: "Mountains", color: "#887f78", combatWidthMult: 0.5, tacticsTerrainKey: "mountain" },
  { key: "jungle", labelKey: "enum.terrain.jungle", fallbackZh: "丛林", fallbackEn: "Jungle", color: "#23745f", combatWidthMult: 0.6, tacticsTerrainKey: "jungle" },
  { key: "wetland", labelKey: "enum.terrain.wetland", fallbackZh: "湿地", fallbackEn: "Wetland", color: "#78a69a", combatWidthMult: 0.6, tacticsTerrainKey: "wetland" },
  { key: "desert", labelKey: "enum.terrain.desert", fallbackZh: "沙漠", fallbackEn: "Desert", color: "#d69d56", combatWidthMult: 0.9, tacticsTerrainKey: "desert" },
  { key: "tundra", labelKey: "enum.terrain.tundra", fallbackZh: "冻原", fallbackEn: "Tundra", color: "#9eb1a6", combatWidthMult: 0.8, tacticsTerrainKey: "tundra" },
  { key: "savanna", labelKey: "enum.terrain.savanna", fallbackZh: "草原", fallbackEn: "Savanna", color: "#b4a95a", combatWidthMult: 1.0, tacticsTerrainKey: "savanna" },
  { key: "snow", labelKey: "enum.terrain.snow", fallbackZh: "雪原", fallbackEn: "Snow", color: "#dce5ea", combatWidthMult: 0.7, tacticsTerrainKey: "snow" },
]);

export const TERRAIN_DEF_BY_KEY = new Map<string, TerrainDefinition>(
  LAND_TERRAIN_DEFS.map((item) => [item.key, item]),
);

const RESOURCE_GRADIENTS: Record<string, { low: string; high: string }> = {
  arable_land: { low: "#d8e2bc", high: "#4f8f54" },
  building_coal_mine: { low: "#b9c5cc", high: "#4d5a63" },
  building_iron_mine: { low: "#c4dceb", high: "#3d7294" },
  building_copper_mine: { low: "#ebd1b5", high: "#b05f35" },
  building_lead_mine: { low: "#ccd2de", high: "#656d7f" },
  building_sulfur_mine: { low: "#f2e5a4", high: "#c7961e" },
  building_gold_mine: { low: "#f4e1a2", high: "#c99b32" },
  building_gold_field: { low: "#f4e1a2", high: "#c99b32" },
  building_logging_camp: { low: "#c6ddb6", high: "#4e8442" },
  building_fishing_wharf: { low: "#b3dce3", high: "#2f7e91" },
  building_whaling_station: { low: "#bad0de", high: "#36627d" },
  building_rubber_plantation: { low: "#cdd9a5", high: "#5c7a30" },
  building_oil_rig: { low: "#bfc3d4", high: "#454969" },
  building_commonores_mine: { low: "#cddbe0", high: "#4b6b7a" },
  building_bauxite_mine: { low: "#ecd3c5", high: "#b85c38" },
  building_advancedores_mine: { low: "#e8d6c3", high: "#9a6434" },
  building_uranium_mine: { low: "#cde8c8", high: "#3d8b40" },
  building_rare_earths_mine: { low: "#dad0ea", high: "#6d4c9f" },
  building_natural_gas_rig: { low: "#c6e4e8", high: "#2b7a8c" },
  building_water_plant: { low: "#c7e4f5", high: "#2c7fb8" },
};

const MAPI_STOPS = ["#b7ddc6", "#69b98b", "#389f87", "#258a91", "#247789", "#28677d", "#31586e"];

const RESOURCE_FIXED_BREAKS_VANILLA: Record<string, number[]> = {
  building_coal_mine: [10, 20, 50],
  building_iron_mine: [10, 20, 50],
  building_lead_mine: [10, 20, 50],
  building_sulfur_mine: [10, 20, 50],
  building_oil_rig: [10, 20, 50],
  building_logging_camp: [10, 20, 50],
  building_rubber_plantation: [10, 20],
};

function interpolateHex(hexA: string, hexB: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = hexToRgbTuple(hexA);
  const [r2, g2, b2] = hexToRgbTuple(hexB);
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function deterministicHex(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hue = (hash >>> 0) % 360;
  const sat = 36 + ((hash >>> 8) % 22);
  const light = 44 + ((hash >>> 16) % 16);
  // HSL -> RGB
  const c = (1 - Math.abs((2 * light) / 100 - 1)) * (sat / 100);
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light / 100 - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function computeBreaks(resourceKey: string, values: number[], isVanilla: boolean): number[] {
  if (isVanilla && RESOURCE_FIXED_BREAKS_VANILLA[resourceKey]) {
    return RESOURCE_FIXED_BREAKS_VANILLA[resourceKey];
  }
  const positive = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (positive.length === 0) return [];
  const max = positive[positive.length - 1];
  const breaks: number[] = [];
  for (const frac of [0.2, 0.4, 0.6, 0.8]) {
    const val = positive[Math.floor((positive.length - 1) * frac)];
    const mag = 10 ** Math.floor(Math.log10(Math.max(1, val)));
    const step = mag >= 10 ? mag / 2 : 1;
    const rounded = Math.ceil(val / step) * step;
    if (rounded < max && rounded > (breaks[breaks.length - 1] || 0)) {
      breaks.push(rounded);
    }
  }
  return breaks;
}

export function getResourceDisplayName(
  resourceKey: string,
  i18n: I18nRuntime,
  buildingsByKey?: ReadonlyMap<string, { key: string; loc?: Record<string, string | undefined> }>,
): string {
  if (resourceKey === "arable_land") {
    return translate(i18n, "board.region.arableLand", tLocale(i18n.locale, "board.region.arableLand", "Arable land"));
  }
  if (resourceKey === "__all_delta") {
    return tLocale(i18n.locale, "v2.ui.93c13822", "All Resources (Net Delta)");
  }
  const b = buildingsByKey?.get(resourceKey);
  if (b) {
    const text = entityText(i18n, b, "name");
    if (text && text !== resourceKey) return text;
  }
  const directLoc = i18n.dataMessages[`building:${resourceKey}.name`];
  if (directLoc) return directLoc;
  return resourceKey.replace(/^building_/, "").replace(/_/g, " ");
}

function mapiColorForBonus(bonus: number): string {
  const pos = Math.max(0, Math.min(MAPI_STOPS.length - 1, Math.abs(bonus) / 0.025 - 1));
  const lo = Math.floor(pos);
  const hi = Math.min(lo + 1, MAPI_STOPS.length - 1);
  if (lo === hi) return MAPI_STOPS[lo];
  return interpolateHex(MAPI_STOPS[lo], MAPI_STOPS[hi], pos - lo);
}

function formatMapiPercent(bonus: number, locale: I18nRuntime["locale"]): string {
  const pct = Math.round(bonus * 10000) / 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${formatNumber(pct, locale, 1)}%`;
}

export function collectSeaStateKeys(
  stateRegions: StateRegionRecord[],
  strategicRegions: StrategicRegionRecord[],
): Set<string> {
  const seaSrKeys = new Set<string>();
  for (const sr of strategicRegions) {
    if (isSeaStrategicRegion(sr)) seaSrKeys.add(sr.key);
  }
  const seaStates = new Set<string>();
  for (const state of stateRegions) {
    if (isSeaStateRegion(state, seaSrKeys)) {
      seaStates.add(state.key);
    }
  }
  return seaStates;
}

/**
 * Pure-function business map layer plugin dispatcher.
 * Converts domain datasets + active layer parameters into per-state colors, legends, labels, and tooltips.
 */
export function buildMapLayer(input: MapLayerBuildInput): MapLayerOutput {
  const { mode, siteId, stateRegions, strategicRegions, countries, buildingsByKey, vanillaBaseline, i18n } =
    input;
  const seaKeys = collectSeaStateKeys(stateRegions, strategicRegions);
  const srByKey = new Map<string, StrategicRegionRecord>(strategicRegions.map((sr) => [sr.key, sr]));

  const stateColors = new Map<string, string>();
  const metaByState = new Map<string, StateLayerMeta>();
  const labels: MapOverlayLabel[] = [];
  const legend: MapLegendItem[] = [];

  if (mode === "terrain") {
    const terrainColors = new Map<string, string>();
    terrainColors.set("ocean", DEFAULT_SEA_HEX);
    terrainColors.set("lakes", "#2c4a58");
    for (const def of LAND_TERRAIN_DEFS) {
      terrainColors.set(def.key, def.color);
      legend.push({
        color: def.color,
        label: translate(i18n, def.labelKey, pickBilingualText(i18n.locale, def.fallbackZh, def.fallbackEn)),
      });
    }
    for (const state of stateRegions) {
      const sea = seaKeys.has(state.key);
      stateColors.set(state.key, sea ? DEFAULT_SEA_HEX : "#7d887d");
      metaByState.set(state.key, {
        color: sea ? DEFAULT_SEA_HEX : "#7d887d",
        active: !sea,
        value: 0,
        label: "",
        summary: sea ? (tLocale(i18n.locale, "v2.ui.4cc13086", "Sea Region")) : tLocale(i18n.locale, "v2.ui.16bdfaad", "Land Terrain"),
        details: [],
      });
    }
    return {
      mode,
      rasterMode: "terrain",
      title: tLocale(i18n.locale, "v2.ui.be0b97a8", "Land Terrain"),
      stateColors,
      terrainColors,
      legend,
      labels,
      metaByState,
    };
  }

  if (mode === "mapi") {
    const bonusSteps = [0.025, 0.05, 0.075, 0.1, 0.125, 0.15];
    let maxBonus = 0;
    for (const state of stateRegions) {
      if (seaKeys.has(state.key)) {
        stateColors.set(state.key, DEFAULT_SEA_HEX);
        continue;
      }
      const bonus = getStateMapiBonus(state);
      maxBonus = Math.max(maxBonus, Math.abs(bonus));
      const color = bonus !== 0 ? mapiColorForBonus(bonus) : DEFAULT_EMPTY_LAND_HEX;
      stateColors.set(state.key, color);
      const label = bonus !== 0 ? formatMapiPercent(bonus, i18n.locale) : "";
      if (label) {
        labels.push({ stateKey: state.key, text: label, priority: Math.abs(bonus) * 1000 });
      }
      const mapiTraits = getStateTraitRecords(state).filter(
        (tr) => tr.has_mapi || (tr.modifiers || []).some((m) => m.key === "state_market_access_price_impact"),
      );
      metaByState.set(state.key, {
        color,
        active: bonus !== 0,
        value: bonus,
        label,
        summary: bonus !== 0 ? `MAPI ${label}` : tLocale(i18n.locale, "v2.ui.62ef5163", "No MAPI bonus"),
        details: mapiTraits.map((tr) => ({
          label: entityText(i18n, tr, "name", tr.key),
          value: label,
          tone: "accent",
        })),
      });
    }
    legend.push({ color: DEFAULT_EMPTY_LAND_HEX, label: tLocale(i18n.locale, "v2.ui.1214e3bf", "None") });
    for (const step of bonusSteps) {
      if (step <= Math.max(0.05, maxBonus) + 1e-6) {
        legend.push({ color: mapiColorForBonus(step), label: formatMapiPercent(step, i18n.locale) });
      }
    }
    return {
      mode,
      rasterMode: "state",
      title: tLocale(i18n.locale, "v2.ui.0a5d705a", "Market Access Price Impact (MAPI)"),
      stateColors,
      legend,
      labels,
      metaByState,
    };
  }

  if (mode === "resource") {
    const resourceKey =
      !input.resourceKey || input.resourceKey === "__all_delta"
        ? "arable_land"
        : input.resourceKey;
    const resName = getResourceDisplayName(resourceKey, i18n, buildingsByKey);
    const gradient = RESOURCE_GRADIENTS[resourceKey] || { low: "#c4d6e0", high: "#48748a" };
    const values: number[] = [];
    const perStateVal = new Map<string, number>();

    for (const state of stateRegions) {
      if (seaKeys.has(state.key)) continue;
      const val = getResourceAmount(state, resourceKey, "totalPotential");
      perStateVal.set(state.key, val);
      if (val > 0) values.push(val);
    }

    const breaks = computeBreaks(resourceKey, values, siteId === "vic3");
    const maxVal = values.length > 0 ? Math.max(...values) : 0;

    const bandColor = (val: number): string => {
      if (breaks.length === 0) {
        return interpolateHex(gradient.low, gradient.high, val / Math.max(1, maxVal));
      }
      const idx = breaks.findIndex((limit) => val <= limit);
      const band = idx < 0 ? breaks.length : idx;
      return interpolateHex(gradient.low, gradient.high, band / Math.max(1, breaks.length));
    };

    legend.push({ color: DEFAULT_EMPTY_LAND_HEX, label: "0" });
    if (breaks.length > 0) {
      breaks.forEach((limit, idx) => {
        const lower = idx === 0 ? 1 : breaks[idx - 1] + 1;
        legend.push({
          color: interpolateHex(gradient.low, gradient.high, idx / breaks.length),
          label: `${lower}–${limit}`,
        });
      });
      legend.push({
        color: gradient.high,
        label: `${breaks[breaks.length - 1] + 1}+`,
      });
    } else if (maxVal > 0) {
      legend.push({ color: gradient.low, label: "1" });
      legend.push({ color: gradient.high, label: `${maxVal}` });
    }

    for (const state of stateRegions) {
      if (seaKeys.has(state.key)) {
        stateColors.set(state.key, DEFAULT_SEA_HEX);
        continue;
      }
      const val = perStateVal.get(state.key) ?? 0;
      const color = val > 0 ? bandColor(val) : DEFAULT_EMPTY_LAND_HEX;
      stateColors.set(state.key, color);
      const label = val > 0 ? String(val) : "";
      if (val > 0) {
        labels.push({ stateKey: state.key, text: label, priority: val });
      }
      const summaryObj = summarizeStateResources(state);
      const breakdown = summaryObj.resources[resourceKey];
      const details: StateLayerMeta["details"] = [];
      if (breakdown) {
        if (breakdown.capped > 0) {
          details.push({ label: tLocale(i18n.locale, "v2.ui.f1beef72", "Capped"), value: String(breakdown.capped) });
        }
        if (breakdown.discovered > 0) {
          details.push({ label: tLocale(i18n.locale, "v2.ui.7d74c059", "Discovered"), value: String(breakdown.discovered), tone: "positive" });
        }
        if (breakdown.undiscovered > 0) {
          details.push({ label: tLocale(i18n.locale, "v2.ui.20b9f96a", "Undiscovered"), value: String(breakdown.undiscovered), tone: "accent" });
        }
      } else if (resourceKey === "arable_land" && val > 0) {
        details.push({ label: resName, value: String(val), tone: "accent" });
      }
      metaByState.set(state.key, {
        color,
        active: val > 0,
        value: val,
        label,
        summary: val > 0 ? `${resName}: ${val}` : tLocale(i18n.locale, "v2.ui.b4a863ec", "No {v0}", { v0: resName }),
        details,
      });
    }

    return {
      mode,
      rasterMode: "state",
      title: `${resName} — ${tLocale(i18n.locale, "v2.ui.c1be9e9a", "Resource Heatmap")}`,
      stateColors,
      legend,
      labels,
      metaByState,
    };
  }

  if (mode === "trait") {
    const combinedTraitKeys = new Set<string>(input.traitKeys || []);
    if (input.traitKey && input.traitKey !== "__any_trait") {
      combinedTraitKeys.add(input.traitKey);
    }
    const selection = {
      traitKeys: [...combinedTraitKeys],
      traitCategoryKeys: input.traitCategoryKeys || [],
      traitSubtypeKeys: input.traitSubtypeKeys || [],
      traitModifierDimensions: input.traitModifierDimensions || [],
    };
    const specificFilterActive = hasActiveTraitSelection(selection);
    const traitIconClusters: MapStateTraitIconCluster[] = [];
    const matchedUniqueTraits = new Set<string>();
    let matchedStateCount = 0;

    // Neutral warm parchment-slate canvas in overview mode so native trait PNG icons stand out crisply.
    // Targeted highlight colors when specific traits, categories, or modifier dimensions are selected.
    const TRAIT_OVERVIEW_BASE = "#686a62";
    const TRAIT_OVERVIEW_MAPI = "#7b745d";
    const TRAIT_OVERVIEW_EMPTY = "#3d423f";
    const TRAIT_MATCH_NORMAL = "#528260";
    const TRAIT_MATCH_MAPI = "#b58b3f";
    const TRAIT_MATCH_PENALTY = "#96544e";
    const TRAIT_UNMATCHED = "#373c39";

    const traitPriorityScore = (tr: StateTraitRecord, matched: boolean): number => {
      let score = matched ? 100 : 0;
      if (tr.has_mapi) score += 40;
      if ((tr.disabling_technologies || []).length > 0 || (tr.required_techs_for_colonization || []).length > 0) {
        score += 30;
      }
      if ((tr.technology_modifiers || []).length > 0) score += 15;
      score += Math.min(20, (tr.modifiers || []).length * 4);
      return score;
    };

    for (const state of stateRegions) {
      if (seaKeys.has(state.key)) {
        stateColors.set(state.key, DEFAULT_SEA_HEX);
        continue;
      }
      const allTraits = getStateTraitRecords(state);
      const matched = specificFilterActive
        ? allTraits.filter((tr) => traitMatchesCriteria(tr, selection, i18n))
        : allTraits;
      const hasMatch = matched.length > 0;
      if (hasMatch) {
        matchedStateCount += 1;
        for (const tr of matched) {
          if (tr.key) matchedUniqueTraits.add(tr.key);
        }
      }
      const hasMapi = matched.some((tr) => Boolean(tr.has_mapi));
      const isPurePenalty =
        hasMatch &&
        matched.every((tr) => traitHasNegativeEffect(tr) && !traitHasPositiveEffect(tr));

      let color: string;
      if (!specificFilterActive) {
        color = !hasMatch
          ? TRAIT_OVERVIEW_EMPTY
          : hasMapi
            ? TRAIT_OVERVIEW_MAPI
            : TRAIT_OVERVIEW_BASE;
      } else {
        color = !hasMatch
          ? TRAIT_UNMATCHED
          : hasMapi
            ? TRAIT_MATCH_MAPI
            : isPurePenalty
              ? TRAIT_MATCH_PENALTY
              : TRAIT_MATCH_NORMAL;
      }

      stateColors.set(state.key, color);

      if (allTraits.length > 0) {
        const matchedSet = new Set(matched.map((t) => t.key));
        const icons = allTraits
          .map((tr) => {
            const isMatched = matchedSet.has(tr.key);
            return {
              key: tr.key,
              url: stateTraitIconUrl(tr, siteId),
              matched: isMatched,
              priority: traitPriorityScore(tr, isMatched),
            };
          })
          .filter((item) => Boolean(item.url))
          .sort((a, b) => b.priority - a.priority);

        if (icons.length > 0 && (!specificFilterActive || hasMatch)) {
          traitIconClusters.push({
            stateKey: state.key,
            icons,
            priority: icons[0].priority + matched.length * 5,
          });
        }
      }

      // Build structured modifier details (never dummy "Trait" / "MAPI" placeholders)
      const displayTraits = hasMatch ? matched : allTraits;
      const formattedDetails: StateLayerMeta["details"] = [];
      for (const tr of displayTraits) {
        const trName = entityText(i18n, tr, "name", tr.key);
        for (const mod of tr.modifiers || []) {
          const fm = formatTraitModifier(mod, i18n);
          formattedDetails.push({
            label: `${trName} · ${fm.name}`,
            value: fm.valueText,
            tone: fm.isMapi ? "accent" : fm.tone === "neutral" ? "muted" : fm.tone,
          });
        }
      }

      metaByState.set(state.key, {
        color,
        active: hasMatch,
        value: matched.length,
        label: hasMatch ? String(matched.length) : "",
        summary:
          allTraits.length > 0
            ? (hasMatch ? matched : allTraits)
                .map((tr) => entityText(i18n, tr, "name", tr.key))
                .join(tLocale(i18n.locale, "ui.listSeparator", ", "))
            : tLocale(i18n.locale, "v2.ui.631bb542", "No state traits"),
        details: formattedDetails,
        structuredTraits: allTraits,
        matchedTraitKeys: matched.map((t) => t.key),
      });
    }

    if (!specificFilterActive) {
      legend.push(
        { color: TRAIT_OVERVIEW_MAPI, label: tLocale(i18n.locale, "v2.ui.4ff2bcf2", "With MAPI Trait (Icon Overlay)") },
        { color: TRAIT_OVERVIEW_BASE, label: tLocale(i18n.locale, "v2.ui.23699704", "With State Traits (Icon Overlay)") },
        { color: TRAIT_OVERVIEW_EMPTY, label: tLocale(i18n.locale, "v2.ui.7350bb8a", "No Traits") },
      );
    } else {
      legend.push(
        { color: TRAIT_MATCH_NORMAL, label: tLocale(i18n.locale, "v2.ui.7f5beeba", "Matched Trait") },
        { color: TRAIT_MATCH_MAPI, label: tLocale(i18n.locale, "v2.ui.b819759a", "Matched (MAPI)") },
        { color: TRAIT_MATCH_PENALTY, label: tLocale(i18n.locale, "v2.ui.9840fb3f", "Matched (Penalty)") },
        { color: TRAIT_UNMATCHED, label: tLocale(i18n.locale, "v2.ui.cb3ee308", "Unmatched") },
      );
    }

    const titleParts: string[] = [];
    if (selection.traitSubtypeKeys.length > 0) {
      titleParts.push(
        selection.traitSubtypeKeys
          .map((sub) => getTraitSubtypeLabel(sub, i18n))
          .join(tLocale(i18n.locale, "v2.ui.23651a81", " / ")),
      );
    }
    if (selection.traitCategoryKeys.length > 0) {
      titleParts.push(
        selection.traitCategoryKeys
          .map((cat) => getStateTraitCategoryLabel(cat, i18n))
          .join(tLocale(i18n.locale, "v2.ui.23651a81", " / ")),
      );
    }
    if (selection.traitModifierDimensions.length > 0) {
      titleParts.push(
        selection.traitModifierDimensions
          .map((dim) => {
            const def = TRAIT_MODIFIER_DIMENSION_BY_KEY.get(dim);
            return def ? (pickBilingualText(i18n.locale, def.zh, def.en)) : dim;
          })
          .join(tLocale(i18n.locale, "v2.ui.23651a81", " / ")),
      );
    }
    if (selection.traitKeys.length > 0) {
      const sampleTraitByKey = new Map<string, StateTraitRecord>();
      for (const st of stateRegions) {
        for (const tr of getStateTraitRecords(st)) {
          if (combinedTraitKeys.has(tr.key) && !sampleTraitByKey.has(tr.key)) {
            sampleTraitByKey.set(tr.key, tr);
          }
        }
      }
      titleParts.push(
        selection.traitKeys
          .slice(0, 2)
          .map((k) => {
            const tr = sampleTraitByKey.get(k);
            return tr ? entityText(i18n, tr, "name", k) : k;
          })
          .join(tLocale(i18n.locale, "ui.listSeparator", ", ")) +
          (selection.traitKeys.length > 2 ? ` +${selection.traitKeys.length - 2}` : ""),
      );
    }

    const baseTitle = tLocale(i18n.locale, "v2.ui.f1b7b5a5", "State Traits");
    return {
      mode,
      rasterMode: "state",
      title: titleParts.length > 0 ? `${baseTitle} — ${titleParts.join(" · ")}` : baseTitle,
      stateColors,
      legend,
      labels,
      traitIconClusters,
      specificTraitFilterActive: specificFilterActive,
      traitMatchStats: {
        matchedTraitCount: matchedUniqueTraits.size,
        matchedStateCount,
      },
      metaByState,
    };
  }

  if (mode === "owner") {
    const ownerColors = new Map<string, string>();
    const countryNameByTag = new Map<string, string>();
    const decentralizedTags = new Set<string>();
    const whiteDecentHex = "#f2efe7";
    const dimmedOtherHex = "#292f2e";

    const countryHexByTag = new Map<string, string>();
    for (const c of countries || []) {
      const tag = String(c.tag || "");
      if (!tag) continue;
      countryHexByTag.set(tag, c.colorHex || c.map_color?.hex || deterministicHex(tag));
    }

    for (const c of countries || []) {
      const tag = String(c.tag || "");
      if (!tag) continue;
      const ownHex = countryHexByTag.get(tag) || deterministicHex(tag);
      const overlordTag = String(c.startingOverlordTag || "");
      const useOverlordColor =
        Boolean(input.subjectOverlordColors) &&
        Boolean(overlordTag) &&
        Boolean(
          c.startingSubjectUsesOverlordColor ||
            (c.startingSubjectType &&
              !["subject_type_protectorate", "subject_type_tributary", "subject_type_personal_union"].includes(
                c.startingSubjectType,
              )),
        );
      const hex = useOverlordColor ? countryHexByTag.get(overlordTag) || ownHex : ownHex;
      const isDecent = c.countryType === "decentralized";
      if (isDecent) decentralizedTags.add(tag);
      ownerColors.set(
        tag,
        isDecent
          ? input.whiteDecentralized
            ? whiteDecentHex
            : interpolateHex(hex, "#e8e4da", 0.52)
          : hex,
      );
      countryNameByTag.set(
        tag,
        input.countryDisplayNameByTag?.get(tag) || entityText(i18n, c, "name", tag),
      );
    }

    // Focused pure-vector territory highlight mode for non-starting formable / releasable countries (e.g., HRE)
    if (input.highlightTerritory && input.highlightTerritory.keys.size > 0) {
      const ht = input.highlightTerritory;
      const [hr, hg, hb] = hexToRgbTuple(ht.color || "#d8b464");
      const lum = (0.299 * hr + 0.587 * hg + 0.114 * hb) / 255;
      // Ensure dark country colors remain vivid against dark muted base; bright colors like HRE #fafaf5 shine directly
      const highlightHex = lum < 0.24 ? interpolateHex(ht.color || "#d8b464", "#e8c878", 0.42) : ht.color || "#d8b464";
      const kindLabel =
        ht.kind === "formation"
          ? tLocale(i18n.locale, "v2.ui.94ce2b35", "Formation Territory")
          : tLocale(i18n.locale, "v2.ui.fcdc1654", "Release Territory");

      for (const state of stateRegions) {
        if (seaKeys.has(state.key)) {
          stateColors.set(state.key, DEFAULT_SEA_HEX);
          continue;
        }
        const inTarget = ht.keys.has(state.key);
        const color = inTarget ? highlightHex : dimmedOtherHex;
        stateColors.set(state.key, color);
        metaByState.set(state.key, {
          color,
          active: inTarget,
          value: inTarget ? 1 : 0,
          label: "",
          summary: inTarget
            ? `${ht.label} · ${kindLabel}`
            : tLocale(i18n.locale, "v2.ui.14dc82f7", "Outside {v0}", { v0: ht.label }),
          details: [],
        });
      }

      legend.push(
        { color: highlightHex, label: `${ht.label}（${kindLabel}）` },
        { color: dimmedOtherHex, label: tLocale(i18n.locale, "v2.ui.dcd0fba4", "Other Regions") },
      );

      return {
        mode,
        rasterMode: "state",
        title: `${ht.label} · ${kindLabel}`,
        stateColors,
        ownerColors,
        emphasizeSelectedBorder: true,
        legend,
        labels: [],
        metaByState,
      };
    }

    const strategicNameByKey = new Map<string, string>();
    for (const sr of strategicRegions) {
      strategicNameByKey.set(sr.key, entityText(i18n, sr, "name", sr.key));
    }
    const splitStateKeys = new Set<string>();
    const ownerStats = new Map<
      string,
      {
        tag: string;
        name: string;
        stateCount: number;
        totalPop: number;
        soleStateKeys: string[];
        allStateKeys: string[];
        bestSoleKey: string;
        bestSolePop: number;
        bestAnyKey: string;
        bestAnyPop: number;
      }
    >();

    for (const state of stateRegions) {
      if (seaKeys.has(state.key)) {
        stateColors.set(state.key, DEFAULT_SEA_HEX);
        continue;
      }
      const owners = state.starting_owners || [];
      for (const owner of owners) {
        if (owner.tag && !ownerColors.has(owner.tag)) {
          ownerColors.set(owner.tag, deterministicHex(owner.tag));
        }
      }
      const isSplitState = owners.length > 1;
      if (isSplitState) splitStateKeys.add(state.key);
      const primaryTag = owners[0]?.tag || "";
      const color = primaryTag ? ownerColors.get(primaryTag) || deterministicHex(primaryTag) : DEFAULT_EMPTY_LAND_HEX;
      stateColors.set(state.key, color);

      const popByTag = new Map<string, number>();
      for (const row of state.starting_population_by_owner || []) {
        if (row.tag) popByTag.set(row.tag, Number(row.population || 0));
      }
      const statePop = Number(state.starting_population || 0);
      for (const owner of owners) {
        if (!owner.tag) continue;
        const ownerPop = popByTag.get(owner.tag) ?? (isSplitState ? statePop / owners.length : statePop);
        const ownerDisplayName =
          input.countryDisplayNameByTag?.get(owner.tag) ||
          entityText(i18n, owner, "name", countryNameByTag.get(owner.tag) || owner.tag);
        let stat = ownerStats.get(owner.tag);
        if (!stat) {
          stat = {
            tag: owner.tag,
            name: ownerDisplayName,
            stateCount: 0,
            totalPop: 0,
            soleStateKeys: [],
            allStateKeys: [],
            bestSoleKey: "",
            bestSolePop: -1,
            bestAnyKey: state.key,
            bestAnyPop: -1,
          };
          ownerStats.set(owner.tag, stat);
        }
        stat.stateCount += 1;
        stat.totalPop += ownerPop;
        stat.allStateKeys.push(state.key);
        if (!isSplitState) {
          stat.soleStateKeys.push(state.key);
        }
        if (!isSplitState && ownerPop > stat.bestSolePop) {
          stat.bestSolePop = ownerPop;
          stat.bestSoleKey = state.key;
        }
        if (ownerPop > stat.bestAnyPop) {
          stat.bestAnyPop = ownerPop;
          stat.bestAnyKey = state.key;
        }
      }
      const srNames = (state.strategic_regions || [])
        .map((sr) => entityText(i18n, sr, "name", strategicNameByKey.get(sr.key) || sr.key))
        .filter(Boolean);
      const srName = srNames.join(tLocale(i18n.locale, "ui.listSeparator", ", "));

      const summary =
        owners.length === 0
          ? tLocale(i18n.locale, "v2.ui.2f35a3b3", "Uncolonized / Decentralized")
          : isSplitState
            ? tLocale(i18n.locale, "v2.ui.0193a353", "Split State · {v0} Starting Owners", { v0: owners.length })
            : `${input.countryDisplayNameByTag?.get(owners[0].tag) || entityText(i18n, owners[0], "name", countryNameByTag.get(owners[0].tag) || owners[0].tag)} (${owners[0].tag})`;

      const details: Array<{ label: string; value: string }> = isSplitState
        ? owners.map((o) => {
            const ownerName =
              input.countryDisplayNameByTag?.get(o.tag) ||
              entityText(i18n, o, "name", countryNameByTag.get(o.tag) || o.tag);
            const ownerPop = popByTag.get(o.tag);
            return {
              label: `${ownerName} (${o.tag})`,
              value: ownerPop != null && ownerPop > 0 ? formatNumber(ownerPop, i18n.locale, 0) : o.tag,
            };
          })
        : srName
          ? [{ label: tLocale(i18n.locale, "entity.strategicRegion", "Strategic Region"), value: srName }]
          : [];

      metaByState.set(state.key, {
        color,
        active: owners.length > 0,
        value: owners.length,
        label: primaryTag,
        summary,
        details,
      });
    }

    for (const [, stat] of ownerStats) {
      if (input.whiteDecentralized && decentralizedTags.has(stat.tag)) continue;
      const anchorKey = stat.bestSoleKey || stat.bestAnyKey;
      if (!anchorKey || !stat.name) continue;
      labels.push({
        stateKey: anchorKey,
        text: stat.name,
        priority: stat.stateCount * 20_000_000 + stat.totalPop,
        kind: "name",
        ownerTag: stat.tag,
        memberStateKeys: stat.soleStateKeys.length > 0 ? stat.soleStateKeys : stat.allStateKeys,
      });
    }

    legend.push(
      { color: "#789ab2", label: tLocale(i18n.locale, "v2.ui.53b12390", "Colored by Starting Country") },
      ...(input.whiteDecentralized
        ? [{ color: whiteDecentHex, label: tLocale(i18n.locale, "v2.ui.4b79a46a", "Decentralized Powers (White)") }]
        : []),
      { color: DEFAULT_EMPTY_LAND_HEX, label: tLocale(i18n.locale, "v2.ui.83efa23d", "Unowned") },
    );

    return {
      mode,
      rasterMode: "owner",
      title: tLocale(i18n.locale, "v2.ui.137b721e", "Starting Country Ownership"),
      stateColors,
      ownerColors,
      splitStateKeys,
      legend,
      labels,
      metaByState,
    };
  }

  if (mode === "incorporation") {
    const culturesByKey = input.culturesByKey || new Map<string, CultureRecord>();
    const targetCountry = input.incorporationCountry || null;
    const primaryCultureKeys = input.incorporationCultureKeys || targetCountry?.primaryCultures || [];
    const hasTarget = Boolean(targetCountry || primaryCultureKeys.length > 0);

    legend.push(
      ...(targetCountry
        ? [{ color: INCORPORATION_COLOR_INCORPORATED, label: tLocale(i18n.locale, "v2.ui.1085b6f7", "Incorporated") }]
        : []),
      { color: INCORPORATION_COLOR_BY_YEARS[2], label: tLocale(i18n.locale, "v2.ui.e747ed3b", "2y (Homeland)") },
      { color: INCORPORATION_COLOR_BY_YEARS[5], label: tLocale(i18n.locale, "v2.ui.b05f4edc", "5y (Heritage+Lang)") },
      { color: INCORPORATION_COLOR_BY_YEARS[10], label: tLocale(i18n.locale, "v2.ui.cd7d7c0c", "10y (Heritage/Lang)") },
      { color: INCORPORATION_COLOR_BY_YEARS[15], label: tLocale(i18n.locale, "v2.ui.2f0f3140", "15y (Group/Tradition)") },
      { color: INCORPORATION_COLOR_BY_YEARS[25], label: tLocale(i18n.locale, "v2.ui.d2546d2c", "25y (None)") },
    );

    for (const state of stateRegions) {
      if (seaKeys.has(state.key)) {
        stateColors.set(state.key, DEFAULT_SEA_HEX);
        continue;
      }
      if (!hasTarget) {
        stateColors.set(state.key, DEFAULT_EMPTY_LAND_HEX);
        metaByState.set(state.key, {
          color: DEFAULT_EMPTY_LAND_HEX,
          active: false,
          value: 25,
          label: "",
          summary: tLocale(i18n.locale, "v2.ui.1c3e33ed", "Select a country TAG or culture"),
          details: [],
        });
        continue;
      }

      const evalRes = evaluateStateIncorporation({
        state,
        country: targetCountry,
        primaryCultureKeys,
        culturesByKey,
      });
      const color = evalRes.incorporatedAtStart
        ? INCORPORATION_COLOR_INCORPORATED
        : INCORPORATION_COLOR_BY_YEARS[evalRes.years];
      stateColors.set(state.key, color);

      const shortLabel = formatIncorporationShortLabel(evalRes, i18n.locale);
      const matchedCulture = evalRes.matchedCultureKey
        ? culturesByKey.get(evalRes.matchedCultureKey)
        : undefined;
      const matchedName = matchedCulture
        ? entityText(i18n, matchedCulture, "name", matchedCulture.key)
        : evalRes.matchedCultureKey || "";

      const mapNumLabel = evalRes.incorporatedAtStart ? "" : `${evalRes.years}y`;
      if (mapNumLabel && evalRes.years <= 15) {
        labels.push({
          stateKey: state.key,
          text: tLocale(i18n.locale, "v2.ui.f462b6e3", "{v0}y", { v0: evalRes.years }),
          priority: 30 - evalRes.years,
        });
      }

      metaByState.set(state.key, {
        color,
        active: evalRes.incorporatedAtStart || evalRes.years < 25,
        value: evalRes.sortRank,
        label: mapNumLabel,
        summary: shortLabel,
        details: [
          ...(matchedName
            ? [
                {
                  label: tLocale(i18n.locale, "v2.ui.c936a899", "Matched Homeland"),
                  value: matchedName,
                  tone: "accent" as const,
                },
              ]
            : []),
          ...(evalRes.ownedAtStart
            ? [
                {
                  label: tLocale(i18n.locale, "v2.ui.af6f43ec", "Starting Control"),
                  value: evalRes.incorporatedAtStart
                    ? tLocale(i18n.locale, "v2.ui.baad75dc", "Incorporated")
                    : tLocale(i18n.locale, "v2.ui.4273a375", "Owned (Non-homeland)"),
                  tone: evalRes.incorporatedAtStart ? ("positive" as const) : ("muted" as const),
                },
              ]
            : []),
        ],
      });
    }

    const targetLabel = targetCountry
      ? `${input.countryDisplayNameByTag?.get(targetCountry.tag) || entityText(i18n, targetCountry, "name", targetCountry.tag)} (${targetCountry.tag})`
      : tLocale(i18n.locale, "v2.ui.e488eb8e", "{v0} Culture(s)", { v0: primaryCultureKeys.length });

    return {
      mode,
      rasterMode: "state",
      title: hasTarget
        ? `${tLocale(i18n.locale, "v2.ui.7a98e2e3", "Incorporation Time")} — ${targetLabel}`
        : tLocale(i18n.locale, "v2.ui.c237ff25", "Incorporation Time"),
      stateColors,
      legend,
      labels,
      metaByState,
    };
  }

  if (mode === "culture") {
    const culturesByKey = input.culturesByKey || new Map<string, CultureRecord>();
    const selectedCulture = input.selectedCulture || null;
    const selectedName = selectedCulture
      ? entityText(i18n, selectedCulture, "name", selectedCulture.key)
      : "";

    legend.push(
      { color: CULTURE_RELATION_COLORS[5], label: tLocale(i18n.locale, "v2.ui.1644f96f", "Homeland") },
      { color: CULTURE_RELATION_COLORS[4], label: tLocale(i18n.locale, "board.pop.qual.acc.langSame", "Same Language") },
      { color: CULTURE_RELATION_COLORS[3], label: tLocale(i18n.locale, "v2.ui.04ea7e95", "Same Language Group") },
      { color: CULTURE_RELATION_COLORS[2], label: tLocale(i18n.locale, "board.pop.qual.acc.herSame", "Same Heritage") },
      { color: CULTURE_RELATION_COLORS[1], label: tLocale(i18n.locale, "v2.ui.a36076f5", "Same Heritage Group") },
      { color: CULTURE_MAP_EMPTY_LAND_HEX, label: tLocale(i18n.locale, "v2.ui.ed1d36a9", "Unrelated") },
    );

    for (const state of stateRegions) {
      if (seaKeys.has(state.key)) {
        stateColors.set(state.key, DEFAULT_SEA_HEX);
        continue;
      }
      const relation = getCultureRelationForState(state, selectedCulture, culturesByKey);
      const color = relation.rank > 0 ? CULTURE_RELATION_COLORS[relation.rank] : CULTURE_MAP_EMPTY_LAND_HEX;
      stateColors.set(state.key, color);

      const homelandNames = (state.homeland_cultures || [])
        .map((ref) => {
          const ck = typeof ref === "string" ? ref : ref.key;
          const rec = culturesByKey.get(ck);
          return rec ? entityText(i18n, rec, "name", ck) : ck;
        })
        .filter(Boolean);

      const relLabel = formatCultureRelationLabel(relation, selectedCulture, culturesByKey, i18n);

      const showHomelandsDetail =
        homelandNames.length > 0 && !(relation.rank === 5 && homelandNames.length === 1);

      metaByState.set(state.key, {
        color,
        active: relation.rank > 0,
        value: relation.rank,
        label: "",
        summary: selectedCulture
          ? relLabel
          : tLocale(i18n.locale, "v2.ui.d57cd093", "Select a culture to inspect homelands & affinity"),
        details: showHomelandsDetail
          ? [
              {
                label: tLocale(i18n.locale, "tooltip.section.homelandCultures", "Homeland Cultures"),
                value: homelandNames.join(tLocale(i18n.locale, "ui.listSeparator", ", ")),
                tone: relation.rank === 5 ? ("accent" as const) : ("muted" as const),
              },
            ]
          : [],
      });
    }

    return {
      mode,
      rasterMode: "state",
      title: selectedName
        ? `${selectedName} — ${tLocale(i18n.locale, "v2.ui.1dedd860", "Homelands & Cultural Affinity")}`
        : tLocale(i18n.locale, "v2.ui.b588d10a", "Cultural Homelands & Affinity"),
      stateColors,
      emphasizeSelectedBorder: Boolean(selectedCulture),
      legend,
      labels,
      metaByState,
    };
  }

  if (mode === "cultureFilter") {
    const culturesByKey = input.culturesByKey || new Map<string, CultureRecord>();
    const matchingKeys = input.matchingCultureKeys || null;

    legend.push(
      { color: CULTURE_MAP_FILTER_MATCH_HEX, label: tLocale(i18n.locale, "v2.ui.b6cb9c9f", "Matching Culture Homeland") },
      { color: CULTURE_MAP_EMPTY_LAND_HEX, label: tLocale(i18n.locale, "v2.ui.914d1f52", "No Matching Homeland") },
    );

    for (const state of stateRegions) {
      if (seaKeys.has(state.key)) {
        stateColors.set(state.key, DEFAULT_SEA_HEX);
        continue;
      }
      const matchedNames: string[] = [];
      for (const ref of state.homeland_cultures || []) {
        const ck = typeof ref === "string" ? ref : ref.key;
        if (!ck) continue;
        if (matchingKeys && !matchingKeys.has(ck)) continue;
        const rec = culturesByKey.get(ck);
        matchedNames.push(rec ? entityText(i18n, rec, "name", ck) : ck);
      }
      const active = matchedNames.length > 0;
      const color = active ? CULTURE_MAP_FILTER_MATCH_HEX : CULTURE_MAP_EMPTY_LAND_HEX;
      stateColors.set(state.key, color);

      metaByState.set(state.key, {
        color,
        active,
        value: matchedNames.length,
        label: "",
        summary: active
          ? matchedNames.slice(0, 4).join(tLocale(i18n.locale, "ui.listSeparator", ", ")) +
            (matchedNames.length > 4 ? (tLocale(i18n.locale, "v2.ui.46d3072d", " +{v0}", { v0: matchedNames.length - 4, v1: matchedNames.length })) : "")
          : tLocale(i18n.locale, "v2.ui.8989f765", "No matching culture homeland"),
        details:
          active && matchedNames.length > 4
            ? [
                {
                  label: tLocale(i18n.locale, "v2.ui.0425c7b4", "Matched Homelands"),
                  value: matchedNames.join(tLocale(i18n.locale, "ui.listSeparator", ", ")),
                  tone: "accent",
                },
              ]
            : [],
      });
    }

    return {
      mode,
      rasterMode: "state",
      title: tLocale(i18n.locale, "v2.ui.9b8391d7", "Filtered Culture Homelands"),
      stateColors,
      legend,
      labels,
      metaByState,
    };
  }

  if (mode === "religion") {
    const religionsByKey = input.religionsByKey || new Map<string, ReligionRecord>();
    const focusRelKey = (input.selectedReligionKey || "").trim();
    const focusRel = focusRelKey ? religionsByKey.get(focusRelKey) || null : null;
    const dimmedLandHex = "#484c4a";

    const countryByTag = new Map<string, CountryRecord>();
    const ownerColors = new Map<string, string>();
    const religionStateCounts = new Map<string, number>();

    for (const c of countries || []) {
      if (!c.tag) continue;
      countryByTag.set(c.tag, c);
      const rKey = c.religion || "";
      if (focusRelKey) {
        ownerColors.set(
          c.tag,
          rKey === focusRelKey ? getReligionColorHex(focusRel || { key: focusRelKey }) : dimmedLandHex,
        );
      } else if (rKey) {
        const rec = religionsByKey.get(rKey);
        ownerColors.set(c.tag, getReligionColorHex(rec || { key: rKey }));
      } else {
        ownerColors.set(c.tag, dimmedLandHex);
      }
    }

    const splitStateKeys = new Set<string>();
    for (const state of stateRegions) {
      if (seaKeys.has(state.key)) {
        stateColors.set(state.key, DEFAULT_SEA_HEX);
        continue;
      }
      const owners = state.starting_owners || [];
      const isSplitState = owners.length > 1;
      if (isSplitState) splitStateKeys.add(state.key);

      let matchedFocus = false;
      const details: Array<{ label: string; value: string; tone?: "accent" | "muted" }> = [];
      let primaryColor = dimmedLandHex;

      for (const o of owners) {
        if (!o.tag) continue;
        const c = countryByTag.get(o.tag);
        const rKey = c?.religion || "";
        const rRec = rKey ? religionsByKey.get(rKey) : null;
        const rLabel = rRec
          ? getReligionDisplayName(rRec, i18n)
          : rKey || (tLocale(i18n.locale, "ui.unknown", "Unknown"));
        const cName =
          input.countryDisplayNameByTag?.get(o.tag) ||
          entityText(i18n, c || o, "name", o.tag);
        if (rKey) {
          religionStateCounts.set(rKey, (religionStateCounts.get(rKey) || 0) + 1);
        }
        if (focusRelKey && rKey === focusRelKey) {
          matchedFocus = true;
        }
        if (isSplitState) {
          details.push({
            label: `${cName} (${o.tag})`,
            value: rLabel,
            tone: focusRelKey && rKey === focusRelKey ? "accent" : "muted",
          });
        } else {
          details.push({
            label: tLocale(i18n.locale, "v2.ui.dc7647da", "1836 Owner"),
            value: `${cName} (${o.tag})`,
            tone: focusRelKey && rKey === focusRelKey ? "accent" : "muted",
          });
        }
      }

      if (focusRelKey) {
        primaryColor = matchedFocus
          ? getReligionColorHex(focusRel || { key: focusRelKey })
          : dimmedLandHex;
      } else if (owners[0]?.tag) {
        primaryColor = ownerColors.get(owners[0].tag) || dimmedLandHex;
      }

      stateColors.set(state.key, primaryColor);

      const primaryOwner = owners[0];
      const primaryCountry = primaryOwner?.tag ? countryByTag.get(primaryOwner.tag) : undefined;
      const primaryRelKey = primaryCountry?.religion || "";
      const primaryRelLabel = primaryRelKey
        ? getReligionDisplayName(religionsByKey.get(primaryRelKey) || { key: primaryRelKey }, i18n)
        : tLocale(i18n.locale, "v2.ui.d57c94a9", "No State Religion");

      metaByState.set(state.key, {
        color: primaryColor,
        active: focusRelKey ? matchedFocus : owners.length > 0,
        value: owners.length,
        label: "",
        summary:
          owners.length === 0
            ? tLocale(i18n.locale, "v2.ui.39a82afc", "Unowned")
            : isSplitState
              ? tLocale(i18n.locale, "v2.ui.0193a353", "Split State · {v0} Starting Owners", { v0: owners.length })
              : `${primaryRelLabel}`,
        details,
      });
    }

    if (focusRelKey) {
      const focusName = getReligionDisplayName(focusRel || { key: focusRelKey }, i18n);
      legend.push(
        {
          color: getReligionColorHex(focusRel || { key: focusRelKey }),
          label: tLocale(i18n.locale, "v2.ui.0f5b121d", "{v0} State Religion", { v0: focusName }),
        },
        { color: dimmedLandHex, label: tLocale(i18n.locale, "v2.ui.cd1073c3", "Other Religions") },
      );
    } else {
      const topReligions = [...religionStateCounts.entries()].sort((a, b) => b[1] - a[1]);
      for (const [rKey] of topReligions) {
        const rec = religionsByKey.get(rKey);
        legend.push({
          color: getReligionColorHex(rec || { key: rKey }),
          label: getReligionDisplayName(rec || { key: rKey }, i18n),
        });
      }
    }

    const focusName = focusRelKey
      ? getReligionDisplayName(focusRel || { key: focusRelKey }, i18n)
      : "";

    return {
      mode,
      rasterMode: "owner",
      title: focusRelKey
        ? `${focusName} — ${tLocale(i18n.locale, "v2.ui.9138e0c1", "1836 State Religion Distribution")}`
        : tLocale(i18n.locale, "v2.ui.39cd47c9", "1836 Global State Religions"),
      stateColors,
      ownerColors,
      splitStateKeys,
      emphasizeSelectedBorder: Boolean(focusRelKey),
      legend,
      labels,
      metaByState,
    };
  }

  if (mode === "delta") {
    const resourceKey =
      !input.resourceKey || input.resourceKey === "__all_delta" || input.resourceKey === "arable_land"
        ? "building_coal_mine"
        : input.resourceKey;
    const resName = getResourceDisplayName(resourceKey, i18n, buildingsByKey);
    const DELTA_COLORS = {
      added: "#2d9d78",
      increased: "#78b37c",
      unchanged: "#555a57",
      decreased: "#d6746a",
      removed: "#a63d3d",
    };

    legend.push(
      { color: DELTA_COLORS.added, label: tLocale(i18n.locale, "v2.ui.565135f2", "Added") },
      { color: DELTA_COLORS.increased, label: tLocale(i18n.locale, "v2.ui.7621474c", "Increased") },
      { color: DELTA_COLORS.unchanged, label: tLocale(i18n.locale, "v2.ui.adb4dc1b", "Unchanged") },
      { color: DELTA_COLORS.decreased, label: tLocale(i18n.locale, "v2.ui.8e9956fc", "Decreased") },
      { color: DELTA_COLORS.removed, label: tLocale(i18n.locale, "v2.ui.fc59b4a4", "Removed") },
    );

    for (const state of stateRegions) {
      if (seaKeys.has(state.key)) {
        stateColors.set(state.key, DEFAULT_SEA_HEX);
        continue;
      }
      const baseline = vanillaBaseline?.[state.key];
      const diff = compareStateResourcesWithBaseline(state, baseline);
      const match = diff.resources.find((r) => r.key === resourceKey);
      const current = match?.current ?? 0;
      const baseVal = match?.baseline ?? 0;
      const deltaVal = match?.delta ?? 0;
      const status = match?.status ?? "unchanged";

      const color = DELTA_COLORS[status];
      stateColors.set(state.key, color);
      const label = deltaVal > 0 ? `+${deltaVal}` : deltaVal < 0 ? String(deltaVal) : "";
      if (label) {
        labels.push({ stateKey: state.key, text: label, priority: Math.abs(deltaVal) });
      }

      metaByState.set(state.key, {
        color,
        active: deltaVal !== 0,
        value: deltaVal,
        label,
        summary:
          deltaVal !== 0
            ? `${resName}: ${current} (${tLocale(i18n.locale, "v2.ui.7cb99835", "Vanilla")} ${baseVal}, ${deltaVal > 0 ? `+${deltaVal}` : deltaVal})`
            : `${resName}: ${current} (${tLocale(i18n.locale, "v2.ui.9077f14b", "Unchanged")})`,
        details: [
          { label: tLocale(i18n.locale, "v2.ui.4bd2e028", "Mod Value"), value: String(current), tone: "accent" },
          { label: tLocale(i18n.locale, "board.pop.qual.mod.metaVanilla", "Vanilla Baseline"), value: String(baseVal), tone: "muted" },
          {
            label: tLocale(i18n.locale, "v2.ui.74f4ae87", "Delta"),
            value: deltaVal > 0 ? `+${deltaVal}` : String(deltaVal),
            tone: deltaVal > 0 ? "positive" : deltaVal < 0 ? "negative" : "muted",
          },
        ],
      });
    }

    return {
      mode,
      rasterMode: "state",
      title: `${resName} — ${tLocale(i18n.locale, "v2.ui.2df7d763", "Mod vs Vanilla Delta")}`,
      stateColors,
      legend,
      labels,
      metaByState,
    };
  }

  // Default: strategic region view
  for (const state of stateRegions) {
    if (seaKeys.has(state.key)) {
      stateColors.set(state.key, DEFAULT_SEA_HEX);
      continue;
    }
    const primarySrRef = (state.strategic_regions || []).find((ref) => !isSeaStrategicRegion(srByKey.get(ref.key)));
    const sr = primarySrRef ? srByKey.get(primarySrRef.key) : undefined;
    const srHex = sr?.map_color?.hex || (primarySrRef ? deterministicHex(primarySrRef.key) : DEFAULT_EMPTY_LAND_HEX);
    stateColors.set(state.key, srHex);
    const srName = sr ? entityText(i18n, sr, "name", sr.key) : primarySrRef ? entityText(i18n, primarySrRef, "name", primarySrRef.key) : "";
    metaByState.set(state.key, {
      color: srHex,
      active: Boolean(srName),
      value: Number(state.starting_population || 0),
      label: "",
      summary: srName || (tLocale(i18n.locale, "entity.strategicRegion", "Strategic Region")),
      details: [
        {
          label: tLocale(i18n.locale, "v2.ui.4c80c5fc", "Population"),
          value: formatNumber(Number(state.starting_population || 0), i18n.locale, 0),
        },
        {
          label: tLocale(i18n.locale, "v2.ui.d32f1ac5", "Arable Land"),
          value: formatNumber(Number(state.arable_land || 0), i18n.locale, 0),
        },
      ],
    });
  }

  legend.push(
    { color: "#7f9e7b", label: tLocale(i18n.locale, "v2.ui.a448e6c8", "Colored by Strategic Region") },
    { color: DEFAULT_SEA_HEX, label: tLocale(i18n.locale, "v2.ui.4cc13086", "Sea Region") },
  );

  return {
    mode: "strategic",
    rasterMode: "state",
    title: tLocale(i18n.locale, "v2.ui.00c966d1", "Strategic Regions"),
    stateColors,
    legend,
    labels,
    metaByState,
  };
}
