import type { ScriptSectionInput } from "@/components/PdxScriptCard";
import { entityText, fileBaseName, localizedCompare, type I18nRuntime, tLocale, pickBilingualText } from "../i18n";
import { normalizeModChange } from "../site-manifest";
import type {
  CountryRecord,
  Locale,
  ModifierEntry,
  SiteId,
  StateRegionRecord,
  StateTraitRecord,
  TechnologyEraRecord,
  TechnologyModifierEntry,
  TechnologyRecord,
  TechnologyReferenceItem,
} from "../types";
import { isCountryFlagTrue, sortCountries, technologyIconUrl } from "./country-engine";
import { resolveLawModifierTone } from "./law-engine";
import { cleanGameDescriptionText, resolveLawIconUrl } from "./politics-engine";
import {
  formatTraitModifier,
  getModifierEffectTone,
  type FormattedTraitModifier,
  type ModifierEffectTone,
} from "./state-trait-engine";

// ============================================================================
// Constants & Official Victoria 3 Taxonomy
// ============================================================================

export type TechnologyCategory = "production" | "military" | "society";
export type TechnologyViewMode = "list" | "tree";
export type TechnologyTreeOrientation = "horizontal" | "vertical";
export type TechnologyCountryResearchStatus = "researched" | "available" | "locked";

export const TECHNOLOGY_CATEGORIES: readonly TechnologyCategory[] = Object.freeze([
  "production",
  "military",
  "society",
]);

export const TECHNOLOGY_CATEGORY_META: Record<
  TechnologyCategory,
  { zh: string; en: string; descZh: string; descEn: string; icon: string }
> = {
  production: {
    zh: "生产",
    en: "Production",
    descZh: "建筑、生产方式与资源开发相关科技。",
    descEn: "Technologies for buildings, production methods, and resource development.",
    icon: "/assets/home/manufacturies.png",
  },
  military: {
    zh: "军事",
    en: "Military",
    descZh: "陆军、海军与战争方式相关科技。",
    descEn: "Technologies for armies, navies, and warfare.",
    icon: "/assets/home/line_infantry.png",
  },
  society: {
    zh: "社会",
    en: "Society",
    descZh: "政治、社会制度与国家治理相关科技。",
    descEn: "Technologies for politics, social institutions, and state governance.",
    icon: "/assets/home/academia.png",
  },
};

export const DEFAULT_TECHNOLOGY_ERAS: readonly TechnologyEraRecord[] = Object.freeze([
  { key: "era_1", cost: 7500 },
  { key: "era_2", cost: 10000 },
  { key: "era_3", cost: 12500 },
  { key: "era_4", cost: 15000 },
  { key: "era_5", cost: 17500 },
]);

const ERA_LABELS_FALLBACK: Record<string, { zh: string; en: string }> = {
  era_1: { zh: "时代 I", en: "Era I" },
  era_2: { zh: "时代 II", en: "Era II" },
  era_3: { zh: "时代 III", en: "Era III" },
  era_4: { zh: "时代 IV", en: "Era IV" },
  era_5: { zh: "时代 V", en: "Era V" },
};

/**
 * Technologies with `can_research = no` in Victoria 3 1.15.3 & Victorian Century
 * (the exporter omits `can_research` in some snapshots, so we preserve the canonical set).
 */
export const UNRESEARCHABLE_TECH_KEYS = new Set<string>([
  "sericulture",
  "united_fruit_banana_tech",
]);

export const UNRESEARCHABLE_FALLBACK_TAGS: Record<string, readonly string[]> = {
  sericulture: ["CHI", "JAP", "KOR", "DAI", "SIA", "CAM", "TIB", "WAL"],
};

// Hand-placed Victoria 3 technology tree grid coordinates (used by Vertical / Vanilla orientation + canonical list order)
export const TECHNOLOGY_GRID_POSITIONS: Record<
  TechnologyCategory,
  Record<string, { column: number; row: number }>
> = {
  production: {
    united_fruit_banana_tech: { column: 8, row: 1 },
    sericulture: { column: 10, row: 1 },
    enclosure: { column: 14, row: 1 },
    manufacturies: { column: 21, row: 1 },
    shaft_mining: { column: 17, row: 2 },
    distillation: { column: 22, row: 2 },
    cotton_gin: { column: 24, row: 2 },
    prospecting: { column: 14, row: 3 },
    steelworking: { column: 16, row: 3 },
    lathe: { column: 24, row: 3 },
    intensive_agriculture: { column: 10, row: 4 },
    bessemer_process: { column: 16, row: 4 },
    atmospheric_engine: { column: 18, row: 4 },
    mechanical_tools: { column: 20, row: 4 },
    fractional_distillation: { column: 22, row: 4 },
    crystal_glass: { column: 24, row: 4 },
    canneries: { column: 26, row: 4 },
    nitroglycerin: { column: 10, row: 5 },
    watertube_boiler: { column: 17, row: 5 },
    railways: { column: 19, row: 5 },
    baking_powder: { column: 21, row: 5 },
    mechanized_workshops: { column: 23, row: 5 },
    chemical_bleaching: { column: 25, row: 5 },
    improved_fertilizer: { column: 4, row: 6 },
    steam_donkey: { column: 6, row: 6 },
    dynamite: { column: 8, row: 6 },
    open_hearth_process: { column: 10, row: 6 },
    reinforced_concrete: { column: 13, row: 6 },
    rotary_valve_engine: { column: 15, row: 6 },
    steel_railway_cars: { column: 17, row: 6 },
    shift_work: { column: 19, row: 6 },
    vacuum_canning: { column: 21, row: 6 },
    rubber_mastication: { column: 23, row: 6 },
    threshing_machine: { column: 5, row: 7 },
    pumpjacks: { column: 7, row: 7 },
    electrical_generation: { column: 17, row: 7 },
    aniline: { column: 23, row: 7 },
    vulcanization: { column: 25, row: 7 },
    nitrogen_fixation: { column: 1, row: 8 },
    mechanized_farming: { column: 3, row: 8 },
    electric_arc_process: { column: 5, row: 8 },
    plastics: { column: 7, row: 8 },
    pneumatic_tools: { column: 9, row: 8 },
    steam_turbine: { column: 11, row: 8 },
    electrical_capacitors: { column: 13, row: 8 },
    combustion_engine: { column: 15, row: 8 },
    telephone: { column: 17, row: 8 },
    conveyors: { column: 20, row: 8 },
    art_silk: { column: 23, row: 8 },
    automatic_bottle_blowers: { column: 25, row: 8 },
    electric_railway: { column: 16, row: 9 },
    radio: { column: 18, row: 9 },
    pasteurization: { column: 20, row: 9 },
    arc_welding: { column: 7, row: 10 },
    oil_turbine: { column: 11, row: 10 },
    compression_ignition: { column: 15, row: 10 },
    flash_freezing: { column: 20, row: 10 },
    dough_rollers: { column: 22, row: 10 },
  },
  military: {
    navigation: { column: 20, row: 1 },
    admiralty: { column: 19, row: 2 },
    drydocks: { column: 21, row: 2 },
    paddle_steamer: { column: 20, row: 3 },
    power_of_the_purse: { column: 17, row: 5 },
    screw_frigate: { column: 20, row: 5 },
    hydraulic_cranes: { column: 22, row: 5 },
    self_propelled_torpedoes: { column: 16, row: 7 },
    ironclad_tech: { column: 19, row: 7 },
    gantry_cranes: { column: 22, row: 7 },
    monitor_tech: { column: 15, row: 8 },
    jeune_ecole: { column: 17, row: 8 },
    floating_harbor: { column: 23, row: 8 },
    submarine: { column: 16, row: 9 },
    landing_craft: { column: 18, row: 9 },
    sea_lane_strategies: { column: 20, row: 9 },
    pre_dreadnought_tech: { column: 22, row: 9 },
    concrete_dockyards: { column: 24, row: 9 },
    dreadnought_tech: { column: 19, row: 10 },
    destroyer: { column: 15, row: 11 },
    carrier_tech: { column: 17, row: 11 },
    battleship_tech: { column: 19, row: 11 },
    battlefleet_tactics: { column: 20, row: 12 },
    standing_army: { column: 7, row: 1 },
    mandatory_service: { column: 5, row: 2 },
    military_drill: { column: 7, row: 2 },
    gunsmithing: { column: 9, row: 2 },
    line_infantry: { column: 6, row: 3 },
    artillery: { column: 8, row: 3 },
    army_reserves: { column: 5, row: 4 },
    napoleonic_warfare: { column: 7, row: 4 },
    general_staff: { column: 4, row: 5 },
    logistics: { column: 6, row: 5 },
    field_works: { column: 8, row: 5 },
    shell_gun: { column: 10, row: 5 },
    percussion_cap: { column: 12, row: 5 },
    triage: { column: 6, row: 6 },
    rifling: { column: 12, row: 6 },
    enlistment_offices: { column: 3, row: 7 },
    modern_nursing: { column: 6, row: 7 },
    electric_telegraph: { column: 9, row: 7 },
    breech_loading_artillery: { column: 11, row: 7 },
    repeaters: { column: 13, row: 7 },
    military_statistics: { column: 5, row: 8 },
    handcranked_machine_gun: { column: 11, row: 8 },
    war_propaganda: { column: 2, row: 9 },
    trench_works: { column: 5, row: 9 },
    wargaming: { column: 7, row: 9 },
    military_aviation: { column: 11, row: 9 },
    bolt_action_rifles: { column: 13, row: 9 },
    defense_in_depth: { column: 7, row: 10 },
    automatic_machine_guns: { column: 11, row: 10 },
    nco_training: { column: 2, row: 11 },
    stormtroopers: { column: 4, row: 11 },
    flamethrowers: { column: 7, row: 11 },
    concrete_fortifications: { column: 9, row: 11 },
    chemical_warfare: { column: 11, row: 11 },
    mobile_armor: { column: 6, row: 12 },
  },
  society: {
    urbanization: { column: 7, row: 1 },
    rationalism: { column: 22, row: 1 },
    urban_planning: { column: 6, row: 2 },
    tech_bureaucracy: { column: 8, row: 2 },
    democracy: { column: 21, row: 2 },
    academia: { column: 23, row: 2 },
    law_enforcement: { column: 7, row: 3 },
    international_trade: { column: 9, row: 3 },
    centralization: { column: 11, row: 3 },
    international_relations: { column: 13, row: 3 },
    mass_communication: { column: 22, row: 3 },
    medical_degrees: { column: 24, row: 3 },
    romanticism: { column: 26, row: 3 },
    empiricism: { column: 28, row: 3 },
    stock_exchange: { column: 8, row: 4 },
    currency_standards: { column: 10, row: 4 },
    colonization: { column: 15, row: 4 },
    banking: { column: 10, row: 5 },
    modern_sewerage: { column: 3, row: 6 },
    corporate_charters: { column: 5, row: 6 },
    postal_savings: { column: 8, row: 6 },
    central_banking: { column: 11, row: 6 },
    central_archives: { column: 13, row: 6 },
    nationalism: { column: 16, row: 6 },
    egalitarianism: { column: 18, row: 6 },
    pharmaceuticals: { column: 23, row: 6 },
    realism: { column: 25, row: 6 },
    dialectics: { column: 27, row: 6 },
    psychiatry: { column: 29, row: 6 },
    joint_stock_companies: { column: 8, row: 7 },
    organized_sports: { column: 15, row: 7 },
    quinine: { column: 20, row: 7 },
    labor_movement: { column: 22, row: 7 },
    steel_frame_buildings: { column: 3, row: 8 },
    mutual_funds: { column: 9, row: 8 },
    identification_documents: { column: 11, row: 8 },
    "pan-nationalism": { column: 13, row: 8 },
    human_rights: { column: 15, row: 8 },
    civilizing_mission: { column: 17, row: 8 },
    anarchism: { column: 19, row: 8 },
    corporatism: { column: 21, row: 8 },
    camera: { column: 23, row: 8 },
    socialism: { column: 25, row: 8 },
    philosophical_pragmatism: { column: 29, row: 8 },
    investment_banks: { column: 8, row: 9 },
    feminism: { column: 15, row: 9 },
    elevator: { column: 1, row: 10 },
    zeppelins: { column: 3, row: 10 },
    corporate_management: { column: 6, row: 10 },
    international_exchange_standards: { column: 9, row: 10 },
    central_planning: { column: 11, row: 10 },
    multilateral_alliances: { column: 13, row: 10 },
    malaria_prevention: { column: 17, row: 10 },
    political_agitation: { column: 21, row: 10 },
    film: { column: 23, row: 10 },
    psychoanalysis: { column: 29, row: 10 },
    paved_roads: { column: 1, row: 11 },
    macroeconomics: { column: 7, row: 11 },
    modern_financial_instruments: { column: 9, row: 11 },
    mass_surveillance: { column: 11, row: 11 },
    antibiotics: { column: 17, row: 11 },
    mass_propaganda: { column: 22, row: 11 },
    behaviorism: { column: 26, row: 11 },
    analytical_philosophy: { column: 29, row: 11 },
  },
};

// Unified Horizontal Compact Card Geometry (Left Tech Icon + Right Large Title)
export const TECH_NODE_WIDTH = 226;
export const TECH_NODE_HEIGHT = 68;

// Horizontal (Left-to-Right by Era) Layout Constants
const H_SUBCOL_GAP = 64;
const H_ERA_PAD_X = 24;
const H_ERA_GAP = 22;
const H_ROW_STEP = 86;
const H_HEADER_HEIGHT = 54;
const H_TOP_PAD = 18;
const H_BOTTOM_PAD = 32;
const H_LEFT_PAD = 18;
const H_RIGHT_PAD = 24;

// Vertical (Top-to-Bottom Classic Vanilla) Layout Constants
const V_GRID_CELL_WIDTH = 120;
const V_GRID_CELL_HEIGHT = 116;
const V_GRID_LEFT = 148;
const V_GRID_TOP = 36;
const ERA_BASE_ROWS = [0, 2, 4, 6, 8];

// ============================================================================
// Localization, Icon & Modifier Helpers
// ============================================================================

export function isTechnologyCategory(value: string | undefined | null): value is TechnologyCategory {
  return value === "production" || value === "military" || value === "society";
}

export function resolveTechnologyEras(
  datasetEras?: readonly TechnologyEraRecord[] | null,
): TechnologyEraRecord[] {
  if (Array.isArray(datasetEras) && datasetEras.length > 0) {
    return [...datasetEras];
  }
  return [...DEFAULT_TECHNOLOGY_ERAS];
}

export function getTechnologyCategoryLabel(category: string | undefined, locale: Locale): string {
  if (isTechnologyCategory(category)) {
    return pickBilingualText(locale, TECHNOLOGY_CATEGORY_META[category].zh, TECHNOLOGY_CATEGORY_META[category].en);
  }
  return category || "";
}

export function getTechnologyEraLabel(
  eraKey: string | undefined,
  eras: readonly TechnologyEraRecord[],
  i18n: I18nRuntime,
): string {
  if (!eraKey) return "";
  const rec = eras.find((e) => e.key === eraKey);
  if (rec?.loc?.label) {
    const resolved = entityText(i18n, rec, "label", "");
    if (resolved && resolved !== rec.loc.label && resolved !== eraKey) return resolved;
  }
  const uiKey = `enum.technologyEra.${eraKey}`;
  if (i18n.uiMessages[uiKey]) return i18n.uiMessages[uiKey];
  const fb = ERA_LABELS_FALLBACK[eraKey];
  if (fb) return pickBilingualText(i18n.locale, fb.zh, fb.en);
  return eraKey;
}

export function getTechnologyEraIndex(
  eraKey: string | undefined,
  eras: readonly TechnologyEraRecord[],
): number {
  if (!eraKey) return 99;
  const idx = eras.findIndex((e) => e.key === eraKey);
  if (idx >= 0) return idx;
  const m = /(\d+)$/.exec(eraKey);
  return m ? Math.max(0, Number(m[1]) - 1) : 99;
}

export function getTechnologyEraCost(
  tech: TechnologyRecord | null | undefined,
  eras: readonly TechnologyEraRecord[],
): number | null {
  if (!tech) return null;
  if (typeof tech.era_cost === "number" && Number.isFinite(tech.era_cost)) {
    return tech.era_cost;
  }
  const rec = eras.find((e) => e.key === tech.era);
  if (typeof rec?.cost === "number" && Number.isFinite(rec.cost)) {
    return rec.cost;
  }
  return null;
}

export function isTechnologyUnresearchable(tech: TechnologyRecord | null | undefined): boolean {
  if (!tech) return false;
  return tech.can_research === false || UNRESEARCHABLE_TECH_KEYS.has(tech.key);
}

/**
 * Resolves a technology icon URL accurately even when the DDS filename differs from the key
 * (e.g. `logistics` -> `logistics_tech.webp`, `prospecting` -> `prospecting_tech.webp`).
 */
export function resolveTechnologyIconUrl(
  icon?: { site_path?: string; source?: string } | string | null,
  fallbackKey?: string,
  siteId: SiteId = "vic3",
): string {
  const sitePrefix =
    siteId === "victorian-century" ? "/vc" : siteId === "realism-ai" ? "/ra" : "";
  const fromIcon = technologyIconUrl(icon);
  if (fromIcon) {
    if (sitePrefix && fromIcon.startsWith("/assets/technologies/")) {
      return `${sitePrefix}${fromIcon}`;
    }
    return fromIcon;
  }
  if (fallbackKey) {
    return `${sitePrefix}/assets/technologies/${encodeURIComponent(fallbackKey)}.webp`;
  }
  return "";
}

/**
 * Strips Paradox inline icon macros (`@inf!`, `@bur!`, `@aut!`, etc.) before running
 * `cleanGameDescriptionText` so labels like `@inf!影响力` never duplicate into `影响力 影响力`.
 */
export function cleanTechnologyText(
  raw: string | null | undefined,
  i18n: I18nRuntime,
): string {
  const strippedIcons = String(raw || "").replace(/@[A-Za-z0-9_]+!/g, "");
  return cleanGameDescriptionText(strippedIcons, i18n);
}

export function formatTechnologyModifierName(
  mod: ModifierEntry,
  i18n: I18nRuntime,
): string {
  return cleanTechnologyText(entityText(i18n, mod, "name", mod.key), i18n);
}

export function formatTechnologyModifierValue(
  mod: ModifierEntry,
  i18n: I18nRuntime,
): string {
  const raw = cleanTechnologyText(
    entityText(i18n, mod, "value", String(mod.value_raw ?? mod.value ?? "")),
    i18n,
  ).trim();
  if (raw.toLowerCase() === "yes") return tLocale(i18n.locale, "ui.yes", "Yes");
  if (raw.toLowerCase() === "no") return tLocale(i18n.locale, "ui.no", "No");
  return raw;
}

export function formatTechnologyModifierSummary(
  mod: ModifierEntry,
  i18n: I18nRuntime,
): string {
  const summary = cleanTechnologyText(entityText(i18n, mod, "summary", ""), i18n);
  if (summary && summary !== mod.key) return summary;
  const name = formatTechnologyModifierName(mod, i18n);
  const val = formatTechnologyModifierValue(mod, i18n);
  return val ? `${name} ${val}` : name;
}

const TECH_BOOLEAN_POSITIVE_RE = /_bool$/i;
const TECH_INVERSE_RE =
  /(?:_cost_mult$|_cost_add$|_morale_loss_|_expected_sol_|_pollution_|_mortality_|_infamy_generation_|_radicals_|_decay_rate|_turmoil_|_supply_consumption_|_provinces_lost_|_loan_interest_rate_|_war_exhaustion_casualties_)/i;
const TECH_NEUTRAL_RE =
  /(?:_political_strength_|_pol_str_|_voting_power_|_attraction_mult$|_conscription_rate_add$|_subsistence_|^tax_|_tax_rate_)/i;

export function resolveTechnologyModifierTone(mod: TechnologyModifierEntry): ModifierEffectTone {
  const key = String(mod.key || "");
  if (TECH_BOOLEAN_POSITIVE_RE.test(key)) {
    const rawVal = String(mod.value_raw ?? mod.value ?? "").toLowerCase();
    return rawVal === "yes" || rawVal === "true" ? "positive" : "neutral";
  }
  const num = Number(mod.value);
  if (!Number.isFinite(num) || num === 0) return "neutral";
  const baseTone = getModifierEffectTone(mod);
  if (baseTone !== "neutral") return baseTone;
  if (TECH_NEUTRAL_RE.test(key)) return "neutral";
  if (TECH_INVERSE_RE.test(key)) return num > 0 ? "negative" : "positive";
  return resolveLawModifierTone(mod);
}

// ============================================================================
// Reference Icon, Label & Unlock Micro-Badge Helpers
// ============================================================================

export type TechnologyReferenceKind =
  | "production-method"
  | "building"
  | "law"
  | "company"
  | "combat-unit"
  | "ship-type"
  | "mobilization-option"
  | "ship-modification"
  | "diplomatic-action"
  | "treaty-article"
  | "party";

export function resolveTechnologyReferenceLabel(
  item: TechnologyReferenceItem,
  kind: TechnologyReferenceKind,
  i18n: I18nRuntime,
): string {
  if (!item?.key) return "";
  if (item.display_label) return item.display_label;
  if (
    kind === "combat-unit" ||
    kind === "ship-type" ||
    kind === "mobilization-option" ||
    kind === "ship-modification"
  ) {
    const militaryKey = `item:0:${item.key}.name`;
    const fromMilitary = i18n.dataMessages[militaryKey];
    if (fromMilitary) return cleanTechnologyText(fromMilitary, i18n);
  }
  const direct = entityText(i18n, item, "name", "");
  if (direct && direct !== item.key) return cleanTechnologyText(direct, i18n);
  const byItem = i18n.dataMessages[`item:0:${item.key}.name`];
  if (byItem) return cleanTechnologyText(byItem, i18n);
  const byPlain = i18n.dataMessages[item.key];
  if (byPlain) return cleanTechnologyText(byPlain, i18n);
  return item.key;
}

export function dedupeTechnologyReferences(
  items: readonly TechnologyReferenceItem[] | undefined,
  kind: TechnologyReferenceKind,
  i18n: I18nRuntime,
): TechnologyReferenceItem[] {
  if (!items || items.length === 0) return [];
  const seen = new Set<string>();
  const out: TechnologyReferenceItem[] = [];
  for (const item of items) {
    if (!item?.key) continue;
    const dedupeKey =
      kind === "production-method"
        ? resolveTechnologyReferenceLabel(item, kind, i18n) || item.key
        : item.key;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push(item);
  }
  return out;
}

export function resolveTechnologyReferenceIconUrl(
  item: TechnologyReferenceItem,
  kind: TechnologyReferenceKind,
  siteId: SiteId = "vic3",
): string {
  const companyPrefix =
    siteId === "victorian-century" ? "/vc" : siteId === "realism-ai" ? "/ra" : "";
  const resolveRelAssetPath = (rawPath: string): string => {
    const clean = rawPath.replace(/^\.?\//, "");
    if (/^assets\/laws\//.test(clean)) {
      return resolveLawIconUrl(clean, siteId);
    }
    if (
      siteId === "victorian-century" &&
      /^assets\/(?:production-methods|buildings|companies|technologies|diplomatic-actions|treaty-articles)\//.test(clean)
    ) {
      return `/vc/${clean}`;
    }
    if (siteId === "realism-ai" && /^assets\/(?:companies|technologies)\//.test(clean)) {
      return `/ra/${clean}`;
    }
    return `/${clean}`;
  };
  if (item.icon_path) {
    return resolveRelAssetPath(item.icon_path);
  }
  const raw =
    typeof item.icon === "string"
      ? item.icon
      : item.icon?.site_path || item.icon?.source || "";
  if (raw.startsWith("assets/") || raw.startsWith("/assets/")) {
    return resolveRelAssetPath(raw);
  }
  const base = fileBaseName(raw);
  if (kind === "law") {
    return resolveLawIconUrl(base || `${item.key}.webp`, siteId);
  }
  if (kind === "company") {
    if (!base) return "";
    const png = base.replace(/\.(dds|png|tga|webp)$/i, ".png");
    return `${companyPrefix}/assets/companies/${encodeURIComponent(png)}`;
  }
  if (kind === "party") {
    const webp = (base || `${item.key}.webp`).replace(/\.(dds|png|tga|webp)$/i, ".webp");
    return `/assets/political-parties/${encodeURIComponent(webp)}`;
  }
  if (kind === "combat-unit") {
    const webp = (base || `${item.key}.webp`).replace(/\.(dds|png|tga|webp)$/i, ".webp");
    return `/assets/combat-units/${encodeURIComponent(webp)}`;
  }
  if (kind === "ship-modification") {
    if (!base) return "";
    const webp = base.replace(/\.(dds|png|tga|webp)$/i, ".webp");
    return `/assets/ship-modifications/${encodeURIComponent(webp)}`;
  }
  if (kind === "mobilization-option") {
    if (!base) return "";
    const webp = base.replace(/\.(dds|png|tga|webp)$/i, ".webp");
    return `/assets/mobilization-options/${encodeURIComponent(webp)}`;
  }
  return "";
}

export function normalizePartyKeyFromTechRef(rawKey: string): string {
  if (!rawKey) return "";
  return /_party$/.test(rawKey) ? rawKey : `${rawKey}_party`;
}

export function extractTechUnlockKey(
  item: string | { key: string; loc?: Record<string, string | undefined> },
): string {
  return typeof item === "string" ? item : item?.key || "";
}

export interface TechNodeMicroBadge {
  kind: "pm" | "building" | "law" | "unit" | "modifier" | "outcome" | "company" | "diplomacy";
  icon: string;
  count: number;
  labelZh: string;
  labelEn: string;
}

/**
 * Computes compact, scannable unlock micro-badges (max 4, Lucide SVG icons, zero emoji)
 * for display on row 2 of horizontal technology tree cards.
 */
export function summarizeTechNodeMicroBadges(
  tech: TechnologyRecord,
  i18n: I18nRuntime,
): TechNodeMicroBadge[] {
  const refs = tech.references || {};
  const pmCount = dedupeTechnologyReferences(refs.production_methods, "production-method", i18n).length;
  const bldCount = refs.buildings?.length ?? 0;
  const lawPartyCount = (refs.laws?.length ?? 0) + (refs.parties?.length ?? 0);
  const unitCount =
    (refs.combat_units?.length ?? 0) +
    (refs.ship_types?.length ?? 0) +
    (refs.mobilization_options?.length ?? 0);
  const companyCount = refs.companies?.length ?? 0;
  const diploCount = (refs.diplomatic_actions?.length ?? 0) + (refs.treaty_articles?.length ?? 0);
  const modCount = tech.modifiers?.length ?? 0;
  const outcomeCount = tech.research_results?.length ?? 0;

  const badges: TechNodeMicroBadge[] = [];
  if (pmCount > 0) {
    badges.push({ kind: "pm", icon: "cog", count: pmCount, labelZh: "生产方式", labelEn: "PM" });
  }
  if (bldCount > 0) {
    badges.push({ kind: "building", icon: "building-2", count: bldCount, labelZh: "建筑", labelEn: "Bld" });
  }
  if (lawPartyCount > 0) {
    badges.push({ kind: "law", icon: "scale", count: lawPartyCount, labelZh: "法律/政党", labelEn: "Law" });
  }
  if (unitCount > 0) {
    badges.push({ kind: "unit", icon: "shield", count: unitCount, labelZh: "兵种/舰型", labelEn: "Mil" });
  }
  if (modCount > 0) {
    badges.push({ kind: "modifier", icon: "trending-up", count: modCount, labelZh: "修正", labelEn: "Mod" });
  }
  if (outcomeCount > 0) {
    badges.push({ kind: "outcome", icon: "sparkles", count: outcomeCount, labelZh: "演进", labelEn: "Evt" });
  }
  if (diploCount > 0) {
    badges.push({ kind: "diplomacy", icon: "handshake", count: diploCount, labelZh: "外交/条约", labelEn: "Dip" });
  }
  if (companyCount > 0) {
    badges.push({ kind: "company", icon: "briefcase", count: companyCount, labelZh: "公司", labelEn: "Co" });
  }

  return badges.slice(0, 4);
}

// ============================================================================
// Route Parsing (Supports 2.x Clean URLs + 1.x /technology/list|tree/:cat)
// ============================================================================

export interface ParsedTechnologyRoute {
  mode: TechnologyViewMode;
  orientation: TechnologyTreeOrientation | null;
  category: TechnologyCategory | null;
  selectedKey: string;
  countryTag: string;
}

export function parseTechnologyRoute(
  routePath: string,
  query: URLSearchParams,
): ParsedTechnologyRoute {
  const clean = routePath.replace(/\/+$/, "") || "/technology";
  const queryMode = query.get("view") || query.get("from");
  const modeFromQuery: TechnologyViewMode | null =
    queryMode === "tree" ? "tree" : queryMode === "list" ? "list" : null;

  const rawLayout = (query.get("layout") || "").toLowerCase();
  const orientation: TechnologyTreeOrientation | null =
    rawLayout === "vertical" ? "vertical" : rawLayout === "horizontal" ? "horizontal" : null;

  const rawCountry = (query.get("country") || "").trim().toUpperCase();
  const countryTag = /^[A-Z0-9_]{2,8}$/.test(rawCountry) ? rawCountry : "";

  // Legacy & direct mode routes: /technology/list/production or /technology/tree/military
  const modeCatMatch = /^\/technology\/(list|tree)(?:\/([^/]+))?$/i.exec(clean);
  if (modeCatMatch) {
    const mode = modeCatMatch[1].toLowerCase() === "tree" ? "tree" : "list";
    const rawCat = modeCatMatch[2] ? decodeURIComponent(modeCatMatch[2]) : "";
    return {
      mode,
      orientation,
      category: isTechnologyCategory(rawCat) ? rawCat : null,
      selectedKey: "",
      countryTag,
    };
  }

  // Detail route: /technology/:key
  const detailMatch = /^\/technology\/([^/]+)$/.exec(clean);
  if (detailMatch) {
    const seg = decodeURIComponent(detailMatch[1]);
    if (isTechnologyCategory(seg)) {
      return {
        mode: modeFromQuery ?? "list",
        orientation,
        category: seg,
        selectedKey: "",
        countryTag,
      };
    }
    return {
      mode: modeFromQuery ?? "list",
      orientation,
      category: null,
      selectedKey: seg,
      countryTag,
    };
  }

  // Base route: /technology
  const catParam = query.get("cat") || query.get("category") || "";
  return {
    mode: modeFromQuery ?? "list",
    orientation,
    category: isTechnologyCategory(catParam) ? catParam : null,
    selectedKey: "",
    countryTag,
  };
}

export interface TechnologyResearchDurationEstimate {
  weeks: number;
  years: number;
}

/**
 * Estimates base research duration from remaining base innovation cost and weekly innovation output.
 * Does not include ahead-of-time era penalties or passive tech spread discounts.
 */
export function estimateTechnologyResearchDuration(
  innovationCost: number,
  weeklyInnovation: number,
): TechnologyResearchDurationEstimate | null {
  if (!Number.isFinite(innovationCost) || !Number.isFinite(weeklyInnovation)) return null;
  if (weeklyInnovation <= 0) return null;
  if (innovationCost <= 0) return { weeks: 0, years: 0 };
  const weeks = Math.ceil(innovationCost / weeklyInnovation);
  const years = Math.round((weeks / 52) * 10) / 10;
  return { weeks, years };
}

// ============================================================================
// Orthogonal Rounded SVG Path Routing (SmoothStep + Shared Trunk + Obstacle Avoidance)
// ============================================================================

export interface TechnologyGraphNode {
  technology: TechnologyRecord;
  column: number;
  row: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TechnologyGraphEdge {
  id: string;
  from: TechnologyGraphNode;
  to: TechnologyGraphNode;
  path: string;
}

export interface TechnologyEraLane {
  era: TechnologyEraRecord;
  orientation: TechnologyTreeOrientation;
  /** For horizontal layout: left & width; for vertical layout: top & height */
  left: number;
  top: number;
  width: number;
  height: number;
  nodeCount: number;
}

export interface TechnologyGraphLayout {
  category: TechnologyCategory;
  orientation: TechnologyTreeOrientation;
  nodes: Map<string, TechnologyGraphNode>;
  orderedNodes: TechnologyGraphNode[];
  edges: TechnologyGraphEdge[];
  eraLanes: TechnologyEraLane[];
  width: number;
  height: number;
  columns: number;
  rows: number;
}

/**
 * Converts a sequence of orthogonal polyline waypoints into an SVG path with
 * crisp `radius`px rounded corners (clamped automatically for short segments).
 */
function buildRoundedOrthogonalPath(
  points: ReadonlyArray<{ x: number; y: number }>,
  radius = 12,
): string {
  // Collapse consecutive identical or collinear points
  const pts: Array<{ x: number; y: number }> = [];
  for (const p of points) {
    const rx = Math.round(p.x * 10) / 10;
    const ry = Math.round(p.y * 10) / 10;
    const prev = pts[pts.length - 1];
    if (prev && Math.abs(prev.x - rx) < 0.5 && Math.abs(prev.y - ry) < 0.5) continue;
    pts.push({ x: rx, y: ry });
    if (pts.length >= 3) {
      const a = pts[pts.length - 3];
      const b = pts[pts.length - 2];
      const c = pts[pts.length - 1];
      const sameX = Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5;
      const sameY = Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5;
      if (sameX || sameY) {
        pts.splice(pts.length - 2, 1);
      }
    }
  }
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${pts[0].x} ${pts[0].y}`;
  if (pts.length === 2) return `M${pts[0].x} ${pts[0].y} L${pts[1].x} ${pts[1].y}`;

  const cmds: string[] = [`M${pts[0].x} ${pts[0].y}`];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const d1x = curr.x - prev.x;
    const d1y = curr.y - prev.y;
    const d2x = next.x - curr.x;
    const d2y = next.y - curr.y;
    const len1 = Math.hypot(d1x, d1y);
    const len2 = Math.hypot(d2x, d2y);
    const r = Math.min(radius, len1 / 2, len2 / 2);
    if (r < 0.5) {
      cmds.push(`L${curr.x} ${curr.y}`);
      continue;
    }
    const p1x = curr.x - (d1x / len1) * r;
    const p1y = curr.y - (d1y / len1) * r;
    const p2x = curr.x + (d2x / len2) * r;
    const p2y = curr.y + (d2y / len2) * r;
    cmds.push(`L${p1x.toFixed(1)} ${p1y.toFixed(1)} Q${curr.x} ${curr.y} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`);
  }
  const last = pts[pts.length - 1];
  cmds.push(`L${last.x} ${last.y}`);
  return cmds.join(" ");
}

function horizontalSegmentHitsAnyNode(
  x1: number,
  x2: number,
  y: number,
  allNodes: readonly TechnologyGraphNode[],
  ignoreA: string,
  ignoreB: string,
  pad = 3,
): boolean {
  const minX = Math.min(x1, x2) + 1;
  const maxX = Math.max(x1, x2) - 1;
  if (maxX <= minX) return false;
  for (const n of allNodes) {
    if (n.technology.key === ignoreA || n.technology.key === ignoreB) continue;
    if (y >= n.y - pad && y <= n.y + n.height + pad && n.x - pad < maxX && n.x + n.width + pad > minX) {
      return true;
    }
  }
  return false;
}

function verticalSegmentHitsAnyNode(
  y1: number,
  y2: number,
  x: number,
  allNodes: readonly TechnologyGraphNode[],
  ignoreA: string,
  ignoreB: string,
  pad = 3,
): boolean {
  const minY = Math.min(y1, y2) + 1;
  const maxY = Math.max(y1, y2) - 1;
  if (maxY <= minY) return false;
  for (const n of allNodes) {
    if (n.technology.key === ignoreA || n.technology.key === ignoreB) continue;
    if (x >= n.x - pad && x <= n.x + n.width + pad && n.y - pad < maxY && n.y + n.height + pad > minY) {
      return true;
    }
  }
  return false;
}

function polylineHitsAnyNode(
  pts: readonly Array<{ x: number; y: number }>[number][],
  allNodes: readonly TechnologyGraphNode[],
  ignoreA: string,
  ignoreB: string,
  pad = 3,
): boolean {
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    if (Math.abs(a.y - b.y) < 0.5) {
      if (horizontalSegmentHitsAnyNode(a.x, b.x, a.y, allNodes, ignoreA, ignoreB, pad)) {
        return true;
      }
    } else if (Math.abs(a.x - b.x) < 0.5) {
      if (verticalSegmentHitsAnyNode(a.y, b.y, a.x, allNodes, ignoreA, ignoreB, pad)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Computes an orthogonal SmoothStep path between two technology nodes.
 * - Sibling edges from the same prerequisite share a short initial trunk before branching.
 * - Multi-column/multi-row spanning edges detect intervening cards and route cleanly
 *   through the nearest obstacle-free inter-row / inter-column corridor.
 * - Same-row vertical-mode edges (e.g. Pan-Nationalism -> Corporatism) route cleanly via
 *   direct side-to-side (if unobstructed) or upper/lower inter-row corridor without ever
 *   piercing through source, intermediate, or target cards.
 */
export function computeTechnologyEdgePath(
  from: Pick<TechnologyGraphNode, "x" | "y" | "width" | "height" | "technology">,
  to: Pick<TechnologyGraphNode, "x" | "y" | "width" | "height" | "technology">,
  options?: {
    orientation?: TechnologyTreeOrientation;
    allNodes?: readonly TechnologyGraphNode[];
    laneOffset?: number;
    targetPortOffset?: number;
  },
): string {
  const orientation = options?.orientation ?? "horizontal";
  const allNodes = options?.allNodes ?? [];
  const laneOffset = Math.max(-14, Math.min(14, options?.laneOffset ?? 0));
  const targetPortOffset = options?.targetPortOffset ?? 0;

  const fw = from.width || TECH_NODE_WIDTH;
  const fh = from.height || TECH_NODE_HEIGHT;
  const tw = to.width || TECH_NODE_WIDTH;
  const th = to.height || TECH_NODE_HEIGHT;
  const fromKey = from.technology?.key || "";
  const toKey = to.technology?.key || "";

  if (orientation === "horizontal") {
    const startX = from.x + fw;
    const startY = from.y + fh / 2;
    const endX = to.x;
    const endY = to.y + th / 2 + targetPortOffset;
    const spanX = endX - startX;

    // Straight or simple 2-bend step when moving forward across columns
    if (spanX >= 20) {
      const trunkX = startX + Math.min(24, spanX * 0.35);
      const midX = Math.max(trunkX, Math.min(endX - 16, startX + spanX * 0.5 + laneOffset));

      const simplePts =
        Math.abs(startY - endY) < 1
          ? [
              { x: startX, y: startY },
              { x: endX, y: endY },
            ]
          : [
              { x: startX, y: startY },
              { x: midX, y: startY },
              { x: midX, y: endY },
              { x: endX, y: endY },
            ];

      if (!polylineHitsAnyNode(simplePts, allNodes, fromKey, toKey)) {
        return buildRoundedOrthogonalPath(simplePts);
      }

      // Obstacle detected on long cross-column span: route through nearest clear inter-row corridor
      const baseCorridorY = (startY + endY) / 2;
      const halfRow = H_ROW_STEP / 2;
      const candidates: number[] = [];
      for (let step = 0; step <= 10; step += 1) {
        const delta = step * halfRow;
        candidates.push(startY - fh / 2 - 9 - delta);
        candidates.push(startY + fh / 2 + 9 + delta);
        candidates.push(endY - th / 2 - 9 - delta);
        candidates.push(endY + th / 2 + 9 + delta);
      }
      candidates.sort((a, b) => Math.abs(a - baseCorridorY) - Math.abs(b - baseCorridorY));
      const maxExitStep = Math.min(26, Math.max(14, H_SUBCOL_GAP / 2 - 6));
      const exitX = startX + Math.max(12, Math.min(maxExitStep, 18 + laneOffset * 0.4));
      const entryX = endX - Math.max(12, Math.min(maxExitStep, 18 - laneOffset * 0.4));

      for (const cy of candidates) {
        if (cy <= H_HEADER_HEIGHT + 4) continue;
        const pts = [
          { x: startX, y: startY },
          { x: exitX, y: startY },
          { x: exitX, y: cy },
          { x: entryX, y: cy },
          { x: entryX, y: endY },
          { x: endX, y: endY },
        ];
        if (!polylineHitsAnyNode(pts, allNodes, fromKey, toKey, 2)) {
          return buildRoundedOrthogonalPath(pts);
        }
      }

      const fallbackY = candidates.find((cy) => cy > H_HEADER_HEIGHT + 4) ?? Math.min(from.y, to.y) - 10;
      return buildRoundedOrthogonalPath([
        { x: startX, y: startY },
        { x: exitX, y: startY },
        { x: exitX, y: fallbackY },
        { x: entryX, y: fallbackY },
        { x: entryX, y: endY },
        { x: endX, y: endY },
      ]);
    }

    // Fallback wraparound when target is not strictly to the right (rare mod anomaly)
    const detourY = Math.min(from.y, to.y) - 14;
    return buildRoundedOrthogonalPath([
      { x: startX, y: startY },
      { x: startX + 16, y: startY },
      { x: startX + 16, y: detourY },
      { x: endX - 16, y: detourY },
      { x: endX - 16, y: endY },
      { x: endX, y: endY },
    ]);
  }

  // ========================================================================
  // Vertical orientation (Classic top-to-bottom orthogonal SmoothStep)
  // ========================================================================

  // Case 1: Same-row peers (vertical intervals overlap, e.g. Pan-Nationalism -> Corporatism)
  const verticallyOverlapping = from.y < to.y + th && to.y < from.y + fh;
  if (verticallyOverlapping) {
    const goingRight = to.x >= from.x;
    const sideStartX = goingRight ? from.x + fw : from.x;
    const sideEndX = goingRight ? to.x : to.x + tw;
    const sideMidY = (from.y + fh / 2 + (to.y + th / 2)) / 2;

    // Adjacent peers with clear horizontal gap -> clean direct side-to-side connector
    if (
      (goingRight ? sideEndX - sideStartX : sideStartX - sideEndX) >= 8 &&
      !horizontalSegmentHitsAnyNode(sideStartX, sideEndX, sideMidY, allNodes, fromKey, toKey, 2)
    ) {
      return buildRoundedOrthogonalPath([
        { x: sideStartX, y: sideMidY },
        { x: sideEndX, y: sideMidY },
      ]);
    }

    // Non-adjacent same-row peers (intervening cards between them):
    // Route cleanly through the upper inter-row corridor into target's top edge (matching top-in flow),
    // leaving from source's top edge offset toward target so it never overlaps incoming edges or pierces cards.
    const topStartX = from.x + (goingRight ? fw * 0.72 : fw * 0.28);
    const topEndX = to.x + tw / 2 + targetPortOffset;
    const upperBaseY = Math.min(from.y, to.y);
    const upperCandidates = [
      upperBaseY - 16 - Math.abs(laneOffset) * 0.5,
      upperBaseY - 24,
      upperBaseY - 12,
      upperBaseY - 32,
    ];
    for (const cy of upperCandidates) {
      if (cy < 8) continue;
      const pts = [
        { x: topStartX, y: from.y },
        { x: topStartX, y: cy },
        { x: topEndX, y: cy },
        { x: topEndX, y: to.y },
      ];
      if (!polylineHitsAnyNode(pts, allNodes, fromKey, toKey, 2)) {
        return buildRoundedOrthogonalPath(pts);
      }
    }

    // Fallback: route via lower inter-row corridor from source bottom to target bottom (never pierces target)
    const botStartX = from.x + (goingRight ? fw * 0.72 : fw * 0.28);
    const botEndX = to.x + (goingRight ? tw * 0.28 : tw * 0.72);
    const lowerY = Math.max(from.y + fh, to.y + th) + 16 + Math.abs(laneOffset) * 0.5;
    return buildRoundedOrthogonalPath([
      { x: botStartX, y: from.y + fh },
      { x: botStartX, y: lowerY },
      { x: botEndX, y: lowerY },
      { x: botEndX, y: to.y + th },
    ]);
  }

  // Case 2: Standard downward (or rare upward) vertical connection across distinct rows
  const downward = to.y >= from.y + fh;
  const startX = from.x + fw / 2;
  const startY = downward ? from.y + fh : from.y;
  const endX = to.x + tw / 2 + targetPortOffset;
  const endY = downward ? to.y : to.y + th;
  const spanY = endY - startY;

  // Straight vertical connector when aligned and clear
  if (Math.abs(startX - endX) < 1) {
    const straightPts = [
      { x: startX, y: startY },
      { x: endX, y: endY },
    ];
    if (!polylineHitsAnyNode(straightPts, allNodes, fromKey, toKey, 2)) {
      return buildRoundedOrthogonalPath(straightPts);
    }
  }

  // Candidate 4-point SmoothStep corridors between source row and target row
  const dir = downward ? 1 : -1;
  const minSafeMidY = downward ? startY + 12 : endY + 12;
  const maxSafeMidY = downward ? endY - 12 : startY - 12;
  const clampMid = (val: number) => Math.max(minSafeMidY, Math.min(maxSafeMidY, val));

  const midYCandidates: number[] = [];
  if (Math.abs(spanY) >= 24) {
    const halfWay = clampMid(startY + spanY * 0.5 + laneOffset);
    const nearStart = clampMid(startY + dir * 22 + laneOffset * 0.7);
    const nearEnd = clampMid(endY - dir * 22 + laneOffset * 0.7);
    midYCandidates.push(halfWay, nearStart, nearEnd);

    // Also probe inter-row bands between startY and endY for multi-row spans
    const steps = Math.max(1, Math.round(Math.abs(spanY) / V_GRID_CELL_HEIGHT));
    for (let s = 1; s < steps; s += 1) {
      const bandY = clampMid(startY + dir * (s * V_GRID_CELL_HEIGHT - 24) + laneOffset * 0.5);
      midYCandidates.push(bandY);
    }
  }

  for (const midY of midYCandidates) {
    const pts = [
      { x: startX, y: startY },
      { x: startX, y: midY },
      { x: endX, y: midY },
      { x: endX, y: endY },
    ];
    if (!polylineHitsAnyNode(pts, allNodes, fromKey, toKey, 2)) {
      return buildRoundedOrthogonalPath(pts);
    }
  }

  // Case 3: Multi-row vertical detour around intervening cards (6-point orthogonal bypass)
  // Prefer wide, breathable inter-column corridors (22px / 14px clearance) before tight 7px gaps
  const exitY = clampMid(startY + dir * 20 + laneOffset * 0.5);
  const entryY = clampMid(endY - dir * 20 + laneOffset * 0.5);
  const idealX = (startX + endX) / 2;

  const loY = Math.min(exitY, entryY);
  const hiY = Math.max(exitY, entryY);
  const interveningNodes = allNodes.filter(
    (n) =>
      n.technology.key !== fromKey &&
      n.technology.key !== toKey &&
      n.y + n.height >= loY - 8 &&
      n.y <= hiY + 8,
  );

  const tryBypassTier = (clearances: number[], pad: number): string | null => {
    const xSet = new Set<number>([startX, endX, idealX]);
    for (const n of interveningNodes) {
      for (const c of clearances) {
        xSet.add(n.x - c);
        xSet.add(n.x + n.width + c);
      }
    }
    const xCandidates = [...xSet].sort((a, b) => Math.abs(a - idealX) - Math.abs(b - idealX));
    for (const bypassX of xCandidates) {
      const pts = [
        { x: startX, y: startY },
        { x: startX, y: exitY },
        { x: bypassX, y: exitY },
        { x: bypassX, y: entryY },
        { x: endX, y: entryY },
        { x: endX, y: endY },
      ];
      if (!polylineHitsAnyNode(pts, allNodes, fromKey, toKey, pad)) {
        return buildRoundedOrthogonalPath(pts);
      }
    }
    return null;
  };

  const spaciousBypass =
    tryBypassTier([26, 20], 12) ??
    tryBypassTier([16, 12], 6) ??
    tryBypassTier([7], 2);
  if (spaciousBypass) return spaciousBypass;

  // Last-resort fallback corridor strictly inside inter-row gap
  return buildRoundedOrthogonalPath([
    { x: startX, y: startY },
    { x: startX, y: exitY },
    { x: endX, y: exitY },
    { x: endX, y: endY },
  ]);
}

// ============================================================================
// Horizontal (Left-to-Right Era-Layered) & Vertical (Classic) Layout Engines
// ============================================================================

function computeOrderedEdgesWithLanes(
  nodes: ReadonlyMap<string, TechnologyGraphNode>,
  orderedNodes: readonly TechnologyGraphNode[],
  orientation: TechnologyTreeOrientation,
): TechnologyGraphEdge[] {
  const rawPairs: Array<{ from: TechnologyGraphNode; to: TechnologyGraphNode }> = [];
  for (const toNode of orderedNodes) {
    for (const prereqKey of toNode.technology.prerequisites || []) {
      const fromNode = nodes.get(prereqKey);
      if (!fromNode) continue;
      rawPairs.push({ from: fromNode, to: toNode });
    }
  }

  // Group outgoing edges by source node to fan out cleanly from a shared trunk
  const outBySource = new Map<string, Array<{ from: TechnologyGraphNode; to: TechnologyGraphNode }>>();
  const inByTarget = new Map<string, Array<{ from: TechnologyGraphNode; to: TechnologyGraphNode }>>();
  for (const pair of rawPairs) {
    const outList = outBySource.get(pair.from.technology.key) || [];
    outList.push(pair);
    outBySource.set(pair.from.technology.key, outList);

    const inList = inByTarget.get(pair.to.technology.key) || [];
    inList.push(pair);
    inByTarget.set(pair.to.technology.key, inList);
  }

  // Sort fan-in ports vertically/horizontally to prevent crossings right at card entry
  const targetPortOffsets = new Map<string, number>();
  for (const [toKey, list] of inByTarget.entries()) {
    const sorted = [...list].sort((a, b) =>
      orientation === "horizontal" ? a.from.y - b.from.y : a.from.x - b.from.x,
    );
    const count = sorted.length;
    sorted.forEach((pair, idx) => {
      const spread = orientation === "horizontal" ? 12 : 20;
      const offset = count <= 1 ? 0 : (idx - (count - 1) / 2) * spread;
      targetPortOffsets.set(`${pair.from.technology.key}->${toKey}`, offset);
    });
  }

  // Assign distinct parallel track offsets per source inside each shared inter-row/inter-column channel,
  // sorted by physical position so sibling lines from different sources stay cleanly separated
  const channelGroups = new Map<string, Array<{ key: string; coord: number }>>();
  for (const pair of rawPairs) {
    const chKey =
      orientation === "horizontal"
        ? `col:${pair.from.column}->${pair.to.column}`
        : `row:${pair.from.row}->${pair.to.row}`;
    const list = channelGroups.get(chKey) || [];
    const srcKey = pair.from.technology.key;
    if (!list.some((item) => item.key === srcKey)) {
      list.push({
        key: srcKey,
        coord: orientation === "horizontal" ? pair.from.y : pair.from.x,
      });
    }
    channelGroups.set(chKey, list);
  }
  for (const list of channelGroups.values()) {
    list.sort((a, b) => a.coord - b.coord);
  }

  const edges: TechnologyGraphEdge[] = [];
  for (const pair of rawPairs) {
    const id = `${pair.from.technology.key}->${pair.to.technology.key}`;
    const chKey =
      orientation === "horizontal"
        ? `col:${pair.from.column}->${pair.to.column}`
        : `row:${pair.from.row}->${pair.to.row}`;
    const sourcesInCh = channelGroups.get(chKey) || [];
    const srcIdx = sourcesInCh.findIndex((item) => item.key === pair.from.technology.key);
    const trackStep = orientation === "horizontal" ? 6 : 7;
    const laneOffset =
      sourcesInCh.length <= 1 ? 0 : (srcIdx - (sourcesInCh.length - 1) / 2) * trackStep;
    const targetPortOffset = targetPortOffsets.get(id) ?? 0;

    edges.push({
      id,
      from: pair.from,
      to: pair.to,
      path: computeTechnologyEdgePath(pair.from, pair.to, {
        orientation,
        allNodes: orderedNodes,
        laneOffset,
        targetPortOffset,
      }),
    });
  }

  return edges;
}

/**
 * Builds the default Left-to-Right Era-Layered DAG layout:
 * - Each era forms a distinct vertical swimlane column band (supports 5..N eras for large mods).
 * - Within an era, technologies are split into 1..K topological sub-columns by in-era prerequisite
 *   depth, guaranteeing 100% left-to-right flow with zero same-era vertical backtracking.
 * - Multi-pass barycenter heuristic aligns related chains horizontally and separates natural
 *   sub-trees (e.g. Army vs Navy in Military) cleanly with minimal edge crossings.
 */
function buildHorizontalTechnologyGraphLayout(
  technologies: readonly TechnologyRecord[],
  category: TechnologyCategory,
  eras: readonly TechnologyEraRecord[],
  i18n: I18nRuntime,
): TechnologyGraphLayout {
  const categoryTechs = technologies.filter((t) => t.category === category);
  const byKey = new Map(categoryTechs.map((t) => [t.key, t]));
  const vanillaPos = TECHNOLOGY_GRID_POSITIONS[category] || {};

  // Collect all eras present in dataset + any extra mod eras
  const resolvedEras = [...resolveTechnologyEras(eras)];
  const eraKeySet = new Set(resolvedEras.map((e) => e.key));
  for (const tech of categoryTechs) {
    if (tech.era && !eraKeySet.has(tech.era)) {
      eraKeySet.add(tech.era);
      resolvedEras.push({ key: tech.era });
    }
  }
  resolvedEras.sort(
    (a, b) => getTechnologyEraIndex(a.key, resolvedEras) - getTechnologyEraIndex(b.key, resolvedEras),
  );

  // Build undirected connected components to cluster independent subtrees (e.g. Army vs Navy)
  const undirectedAdj = new Map<string, string[]>();
  for (const t of categoryTechs) {
    if (!undirectedAdj.has(t.key)) undirectedAdj.set(t.key, []);
    for (const p of t.prerequisites || []) {
      if (!byKey.has(p)) continue;
      undirectedAdj.get(t.key)!.push(p);
      if (!undirectedAdj.has(p)) undirectedAdj.set(p, []);
      undirectedAdj.get(p)!.push(t.key);
    }
  }
  const compIdByKey = new Map<string, number>();
  const compAvgCol = new Map<number, number>();
  let nextComp = 0;
  for (const t of categoryTechs) {
    if (compIdByKey.has(t.key)) continue;
    const cid = nextComp++;
    const stack = [t.key];
    const members: string[] = [];
    compIdByKey.set(t.key, cid);
    while (stack.length) {
      const cur = stack.pop()!;
      members.push(cur);
      for (const nb of undirectedAdj.get(cur) || []) {
        if (!compIdByKey.has(nb)) {
          compIdByKey.set(nb, cid);
          stack.push(nb);
        }
      }
    }
    const cols = members
      .map((k) => vanillaPos[k]?.column)
      .filter((c): c is number => typeof c === "number");
    const avg = cols.length > 0 ? cols.reduce((a, b) => a + b, 0) / cols.length : 999 + cid;
    compAvgCol.set(cid, avg);
  }

  // Group by era and compute in-era topological sub-column depth (cycle-safe)
  const eraBuckets: Array<{
    era: TechnologyEraRecord;
    subCols: TechnologyRecord[][];
  }> = [];

  for (const era of resolvedEras) {
    const eraTechs = categoryTechs.filter((t) => t.era === era.key);
    if (eraTechs.length === 0) continue;
    const inEraSet = new Set(eraTechs.map((t) => t.key));
    const depthMemo = new Map<string, number>();
    const visiting = new Set<string>();

    const getDepth = (key: string): number => {
      if (depthMemo.has(key)) return depthMemo.get(key)!;
      if (visiting.has(key)) return 0;
      visiting.add(key);
      const t = byKey.get(key);
      let d = 0;
      for (const p of t?.prerequisites || []) {
        if (inEraSet.has(p)) {
          d = Math.max(d, getDepth(p) + 1);
        }
      }
      visiting.delete(key);
      depthMemo.set(key, d);
      return d;
    };

    const maxDepth = Math.max(0, ...eraTechs.map((t) => getDepth(t.key)));
    const subCols: TechnologyRecord[][] = Array.from({ length: maxDepth + 1 }, () => []);
    for (const t of eraTechs) {
      subCols[getDepth(t.key)].push(t);
    }
    // Initial stable order within each sub-column using component cluster + vanilla column seed
    for (const col of subCols) {
      col.sort((a, b) => {
        const ca = compAvgCol.get(compIdByKey.get(a.key) ?? 0) ?? 999;
        const cb = compAvgCol.get(compIdByKey.get(b.key) ?? 0) ?? 999;
        if (Math.abs(ca - cb) > 0.01) return ca - cb;
        const va = vanillaPos[a.key]?.column ?? Number.MAX_SAFE_INTEGER;
        const vb = vanillaPos[b.key]?.column ?? Number.MAX_SAFE_INTEGER;
        if (va !== vb) return va - vb;
        return localizedCompare(
          entityText(i18n, a, "name", a.key),
          entityText(i18n, b, "name", b.key),
          i18n.locale,
        );
      });
    }
    eraBuckets.push({ era, subCols });
  }

  // Flatten all sub-columns across eras for multi-pass barycenter crossing reduction
  const allSubCols: TechnologyRecord[][] = [];
  for (const bucket of eraBuckets) {
    for (const col of bucket.subCols) {
      allSubCols.push(col);
    }
  }

  // Build parent/child lookup within category
  const parentsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  for (const t of categoryTechs) {
    const ps = (t.prerequisites || []).filter((p) => byKey.has(p));
    parentsOf.set(t.key, ps);
    for (const p of ps) {
      const list = childrenOf.get(p) || [];
      list.push(t.key);
      childrenOf.set(p, list);
    }
  }

  // Assign initial vertical Y slots (in slot units) and run 4 sweeps of barycenter ordering
  const ySlot = new Map<string, number>();
  const maxColLen = Math.max(1, ...allSubCols.map((c) => c.length));

  const assignColumnSlots = (colIdx: number, preferMap?: Map<string, number>) => {
    const col = allSubCols[colIdx];
    if (!col || col.length === 0) return;

    if (preferMap) {
      col.sort((a, b) => {
        const pa = preferMap.get(a.key) ?? ySlot.get(a.key) ?? 0;
        const pb = preferMap.get(b.key) ?? ySlot.get(b.key) ?? 0;
        if (Math.abs(pa - pb) > 0.001) return pa - pb;
        const va = vanillaPos[a.key]?.column ?? 999;
        const vb = vanillaPos[b.key]?.column ?? 999;
        return va - vb || a.key.localeCompare(b.key);
      });
    }

    // Place each item as close as possible to its preferred slot without overlapping neighbors
    if (!preferMap) {
      // Spread initial column evenly centered inside maxColLen
      const start = (maxColLen - col.length) / 2;
      col.forEach((t, idx) => ySlot.set(t.key, start + idx));
      return;
    }

    // Greedy forward + backward packing around preferred barycenter slots
    const slots = col.map((t, idx) => preferMap.get(t.key) ?? idx);
    for (let i = 1; i < slots.length; i += 1) {
      if (slots[i] < slots[i - 1] + 1) {
        slots[i] = slots[i - 1] + 1;
      }
    }
    // Pull top items down gently if an isolated root drifted far above the next neighbor
    for (let i = slots.length - 2; i >= 0; i -= 1) {
      const gap = slots[i + 1] - slots[i];
      if (gap > 2.2) {
        slots[i] = slots[i + 1] - 1.4;
      }
    }
    const minSlot = slots[0];
    if (minSlot < 0) {
      for (let i = 0; i < slots.length; i += 1) slots[i] -= minSlot;
    }
    col.forEach((t, idx) => ySlot.set(t.key, slots[idx]));
  };

  allSubCols.forEach((_, idx) => assignColumnSlots(idx));

  for (let pass = 0; pass < 4; pass += 1) {
    // Left-to-right pass (align with parents)
    for (let c = 1; c < allSubCols.length; c += 1) {
      const prefer = new Map<string, number>();
      for (const t of allSubCols[c]) {
        const ps = (parentsOf.get(t.key) || []).filter((p) => ySlot.has(p));
        if (ps.length > 0) {
          prefer.set(t.key, ps.reduce((s, p) => s + ySlot.get(p)!, 0) / ps.length);
        } else {
          prefer.set(t.key, ySlot.get(t.key) ?? 0);
        }
      }
      assignColumnSlots(c, prefer);
    }
    // Right-to-left pass (align with children)
    for (let c = allSubCols.length - 2; c >= 0; c -= 1) {
      const prefer = new Map<string, number>();
      for (const t of allSubCols[c]) {
        const cs = (childrenOf.get(t.key) || []).filter((ch) => ySlot.has(ch));
        if (cs.length > 0) {
          prefer.set(t.key, cs.reduce((s, ch) => s + ySlot.get(ch)!, 0) / cs.length);
        } else {
          prefer.set(t.key, ySlot.get(t.key) ?? 0);
        }
      }
      assignColumnSlots(c, prefer);
    }
  }

  // Tuck completely isolated technologies (no parents AND no children, e.g. sericulture)
  // cleanly near the top of the main connected body so they never leave a huge vertical void.
  const connectedSlots = categoryTechs
    .filter((t) => (parentsOf.get(t.key)?.length || 0) > 0 || (childrenOf.get(t.key)?.length || 0) > 0)
    .map((t) => ySlot.get(t.key))
    .filter((v): v is number => typeof v === "number");
  const connectedMin = connectedSlots.length > 0 ? Math.min(...connectedSlots) : 0;

  for (const col of allSubCols) {
    const isolated = col.filter(
      (t) => (parentsOf.get(t.key)?.length || 0) === 0 && (childrenOf.get(t.key)?.length || 0) === 0,
    );
    if (isolated.length === 0) continue;
    const nonIsolated = col.filter(
      (t) => (parentsOf.get(t.key)?.length || 0) > 0 || (childrenOf.get(t.key)?.length || 0) > 0,
    );
    const anchorMin =
      nonIsolated.length > 0
        ? Math.min(...nonIsolated.map((t) => ySlot.get(t.key) ?? connectedMin))
        : connectedMin;
    isolated.forEach((t, idx) => {
      ySlot.set(t.key, Math.max(connectedMin, anchorMin - (isolated.length - idx)));
    });
    // Re-pack column after tucking isolated nodes to guarantee strict >= 1 slot separation
    col.sort((a, b) => (ySlot.get(a.key) ?? 0) - (ySlot.get(b.key) ?? 0));
    for (let i = 1; i < col.length; i += 1) {
      const prev = ySlot.get(col[i - 1].key) ?? 0;
      const cur = ySlot.get(col[i].key) ?? 0;
      if (cur < prev + 1) {
        ySlot.set(col[i].key, prev + 1);
      }
    }
  }

  // Normalize global min ySlot to 0
  const allSlotVals = [...ySlot.values()];
  const globalMinSlot = allSlotVals.length > 0 ? Math.min(...allSlotVals) : 0;
  const globalMaxSlot = allSlotVals.length > 0 ? Math.max(...allSlotVals) : 0;
  const totalContentHeight =
    H_HEADER_HEIGHT + H_TOP_PAD + (globalMaxSlot - globalMinSlot) * H_ROW_STEP + TECH_NODE_HEIGHT + H_BOTTOM_PAD;

  // Materialize node coordinates and era vertical swimlane bands
  const nodes = new Map<string, TechnologyGraphNode>();
  const eraLanes: TechnologyEraLane[] = [];
  let cursorX = H_LEFT_PAD;
  let globalSubColIndex = 0;

  for (const bucket of eraBuckets) {
    const laneLeft = cursorX;
    let colCursorX = laneLeft + H_ERA_PAD_X;
    let eraNodeCount = 0;

    bucket.subCols.forEach((col, subIdx) => {
      const colX = colCursorX;
      col.forEach((tech) => {
        const slot = (ySlot.get(tech.key) ?? 0) - globalMinSlot;
        const y = H_HEADER_HEIGHT + H_TOP_PAD + Math.round(slot * H_ROW_STEP);
        nodes.set(tech.key, {
          technology: tech,
          column: globalSubColIndex + 1,
          row: Math.round(slot) + 1,
          x: colX,
          y,
          width: TECH_NODE_WIDTH,
          height: TECH_NODE_HEIGHT,
        });
        eraNodeCount += 1;
      });
      globalSubColIndex += 1;
      colCursorX += TECH_NODE_WIDTH + (subIdx < bucket.subCols.length - 1 ? H_SUBCOL_GAP : 0);
    });

    const laneWidth = colCursorX - laneLeft + H_ERA_PAD_X;
    eraLanes.push({
      era: bucket.era,
      orientation: "horizontal",
      left: laneLeft,
      top: 0,
      width: laneWidth,
      height: totalContentHeight,
      nodeCount: eraNodeCount,
    });
    cursorX = laneLeft + laneWidth + H_ERA_GAP;
  }

  const orderedNodes = [...nodes.values()].sort(
    (a, b) => a.x - b.x || a.y - b.y || a.technology.key.localeCompare(b.technology.key),
  );

  const width = Math.max(960, cursorX - H_ERA_GAP + H_RIGHT_PAD);
  const height = Math.max(520, totalContentHeight);
  const edges = computeOrderedEdgesWithLanes(nodes, orderedNodes, "horizontal");

  return {
    category,
    orientation: "horizontal",
    nodes,
    orderedNodes,
    edges,
    eraLanes,
    width,
    height,
    columns: Math.max(1, globalSubColIndex),
    rows: Math.max(1, Math.ceil(globalMaxSlot - globalMinSlot + 1)),
  };
}

/**
 * Builds the optional Vertical (Top-to-Bottom Vanilla) layout using hand-placed coordinates
 * + automatic collision-free placement for modded technologies, with orthogonal edge routing.
 */
function buildVerticalTechnologyGraphLayout(
  technologies: readonly TechnologyRecord[],
  category: TechnologyCategory,
  eras: readonly TechnologyEraRecord[],
  i18n: I18nRuntime,
): TechnologyGraphLayout {
  const positions = TECHNOLOGY_GRID_POSITIONS[category] || {};
  const categoryTechs = technologies.filter((t) => t.category === category);

  const usedFixedPositions = Object.entries(positions).filter(([k]) =>
    categoryTechs.some((t) => t.key === k),
  );
  let maxColumn = Math.max(
    1,
    ...usedFixedPositions.map(([, p]) => p.column),
    ...Object.values(positions).map((p) => p.column),
  );
  let maxRow = Math.max(
    1,
    ...usedFixedPositions.map(([, p]) => p.row),
    ...Object.values(positions).map((p) => p.row),
  );

  const occupied = new Set<string>(
    usedFixedPositions.map(([, p]) => `${p.column}:${p.row}`),
  );

  const nextAvailablePosition = (eraIndex: number): { column: number; row: number } => {
    const startRow = (ERA_BASE_ROWS[eraIndex] ?? eraIndex * 2) + 1;
    for (let row = startRow; ; row += 1) {
      for (let column = 1; column <= maxColumn + 2; column += 2) {
        const key = `${column}:${row}`;
        if (occupied.has(key)) continue;
        occupied.add(key);
        maxColumn = Math.max(maxColumn, column);
        maxRow = Math.max(maxRow, row);
        return { column, row };
      }
    }
  };

  const nodes = new Map<string, TechnologyGraphNode>();
  const resolvedEras = resolveTechnologyEras(eras);

  resolvedEras.forEach((era, eraIndex) => {
    const eraTechs = categoryTechs
      .filter((t) => t.era === era.key)
      .sort((a, b) =>
        localizedCompare(
          entityText(i18n, a, "name", a.key),
          entityText(i18n, b, "name", b.key),
          i18n.locale,
        ),
      );
    for (const tech of eraTechs) {
      const pos = positions[tech.key] || nextAvailablePosition(eraIndex);
      nodes.set(tech.key, {
        technology: tech,
        column: pos.column,
        row: pos.row,
        x: V_GRID_LEFT + (pos.column - 1) * V_GRID_CELL_WIDTH,
        y: V_GRID_TOP + (pos.row - 1) * V_GRID_CELL_HEIGHT,
        width: TECH_NODE_WIDTH,
        height: TECH_NODE_HEIGHT,
      });
    }
  });

  for (const tech of categoryTechs) {
    if (nodes.has(tech.key)) continue;
    const pos = positions[tech.key] || nextAvailablePosition(resolvedEras.length);
    nodes.set(tech.key, {
      technology: tech,
      column: pos.column,
      row: pos.row,
      x: V_GRID_LEFT + (pos.column - 1) * V_GRID_CELL_WIDTH,
      y: V_GRID_TOP + (pos.row - 1) * V_GRID_CELL_HEIGHT,
      width: TECH_NODE_WIDTH,
      height: TECH_NODE_HEIGHT,
    });
  }

  const allNodes = [...nodes.values()];
  if (allNodes.length > 0) {
    const minX = Math.min(...allNodes.map((n) => n.x));
    const minY = Math.min(...allNodes.map((n) => n.y));
    const shiftX = minX < 140 ? 140 - minX : 0;
    const shiftY = minY < 28 ? 28 - minY : 0;
    if (shiftX !== 0 || shiftY !== 0) {
      for (const n of allNodes) {
        n.x += shiftX;
        n.y += shiftY;
      }
    }
  }

  const orderedNodes = [...allNodes].sort(
    (a, b) => a.y - b.y || a.x - b.x || a.technology.key.localeCompare(b.technology.key),
  );

  const width =
    allNodes.length > 0
      ? Math.max(...allNodes.map((n) => n.x + TECH_NODE_WIDTH)) + 48
      : 1200;
  const height =
    allNodes.length > 0
      ? Math.max(...allNodes.map((n) => n.y + TECH_NODE_HEIGHT)) + 48
      : 800;

  const edges = computeOrderedEdgesWithLanes(nodes, orderedNodes, "vertical");

  const eraLanes: TechnologyEraLane[] = [];
  for (const era of resolvedEras) {
    const eraNodes = allNodes.filter((n) => n.technology.era === era.key);
    if (eraNodes.length === 0) continue;
    const top = Math.max(0, Math.min(...eraNodes.map((n) => n.y)) - 16);
    const bottom = Math.max(...eraNodes.map((n) => n.y)) + TECH_NODE_HEIGHT + 16;
    eraLanes.push({
      era,
      orientation: "vertical",
      left: 0,
      top,
      width,
      height: bottom - top,
      nodeCount: eraNodes.length,
    });
  }

  return {
    category,
    orientation: "vertical",
    nodes,
    orderedNodes,
    edges,
    eraLanes,
    width,
    height,
    columns: maxColumn,
    rows: maxRow,
  };
}

export function buildTechnologyGraphLayout(
  technologies: readonly TechnologyRecord[],
  category: TechnologyCategory,
  eras: readonly TechnologyEraRecord[],
  i18n: I18nRuntime,
  orientation: TechnologyTreeOrientation = "horizontal",
): TechnologyGraphLayout {
  if (orientation === "vertical") {
    return buildVerticalTechnologyGraphLayout(technologies, category, eras, i18n);
  }
  return buildHorizontalTechnologyGraphLayout(technologies, category, eras, i18n);
}

export function sortTechnologiesByTreeOrder(
  technologies: readonly TechnologyRecord[],
  layout: TechnologyGraphLayout,
): TechnologyRecord[] {
  return [...technologies].sort((a, b) => {
    const na = layout.nodes.get(a.key);
    const nb = layout.nodes.get(b.key);
    if (na && nb) {
      if (layout.orientation === "horizontal") {
        return na.x - nb.x || na.y - nb.y || a.key.localeCompare(b.key);
      }
      return na.y - nb.y || na.x - nb.x || a.key.localeCompare(b.key);
    }
    return (
      Number(a.sort_order ?? Number.MAX_SAFE_INTEGER) -
        Number(b.sort_order ?? Number.MAX_SAFE_INTEGER) || a.key.localeCompare(b.key)
    );
  });
}

// ============================================================================
// Recursive Ancestor/Descendant Lineage & Path Innovation Calculator
// ============================================================================

export interface TechLineageGraph {
  focusKey: string;
  directPrereqKeys: Set<string>;
  indirectPrereqKeys: Set<string>;
  allAncestorKeys: Set<string>;
  directUnlockKeys: Set<string>;
  indirectUnlockKeys: Set<string>;
  allDescendantKeys: Set<string>;
  directPrereqEdgeIds: Set<string>;
  indirectPrereqEdgeIds: Set<string>;
  directUnlockEdgeIds: Set<string>;
  indirectUnlockEdgeIds: Set<string>;
}

/**
 * Traverses the full upstream (recursive prerequisites) and downstream (recursive unlocks)
 * DAG for a focused technology, distinguishing direct dependencies from indirect chain links.
 */
export function collectTechLineageGraph(
  focusKey: string,
  techByKey: ReadonlyMap<string, TechnologyRecord>,
): TechLineageGraph {
  const directPrereqKeys = new Set<string>();
  const indirectPrereqKeys = new Set<string>();
  const allAncestorKeys = new Set<string>();
  const directUnlockKeys = new Set<string>();
  const indirectUnlockKeys = new Set<string>();
  const allDescendantKeys = new Set<string>();
  const directPrereqEdgeIds = new Set<string>();
  const indirectPrereqEdgeIds = new Set<string>();
  const directUnlockEdgeIds = new Set<string>();
  const indirectUnlockEdgeIds = new Set<string>();

  const root = techByKey.get(focusKey);
  if (!root) {
    return {
      focusKey,
      directPrereqKeys,
      indirectPrereqKeys,
      allAncestorKeys,
      directUnlockKeys,
      indirectUnlockKeys,
      allDescendantKeys,
      directPrereqEdgeIds,
      indirectPrereqEdgeIds,
      directUnlockEdgeIds,
      indirectUnlockEdgeIds,
    };
  }

  // Build reverse children index from prerequisites so unlocks are always complete even if unlocks[] is omitted
  const childrenMap = new Map<string, string[]>();
  for (const t of techByKey.values()) {
    for (const p of t.prerequisites || []) {
      const list = childrenMap.get(p) || [];
      list.push(t.key);
      childrenMap.set(p, list);
    }
    for (const u of t.unlocks || []) {
      const uk = extractTechUnlockKey(u);
      if (!uk) continue;
      const list = childrenMap.get(t.key) || [];
      if (!list.includes(uk)) list.push(uk);
      childrenMap.set(t.key, list);
    }
  }

  // Upstream BFS (ancestors)
  const upQueue: Array<{ key: string; depth: number }> = [];
  for (const p of root.prerequisites || []) {
    if (!p || p === focusKey) continue;
    directPrereqKeys.add(p);
    allAncestorKeys.add(p);
    directPrereqEdgeIds.add(`${p}->${focusKey}`);
    upQueue.push({ key: p, depth: 1 });
  }
  while (upQueue.length > 0) {
    const cur = upQueue.shift()!;
    const rec = techByKey.get(cur.key);
    if (!rec) continue;
    for (const p of rec.prerequisites || []) {
      if (!p || p === focusKey) continue;
      indirectPrereqEdgeIds.add(`${p}->${cur.key}`);
      if (!allAncestorKeys.has(p)) {
        allAncestorKeys.add(p);
        if (!directPrereqKeys.has(p)) indirectPrereqKeys.add(p);
        upQueue.push({ key: p, depth: cur.depth + 1 });
      }
    }
  }

  // Downstream BFS (descendants)
  const downQueue: Array<{ key: string; depth: number }> = [];
  for (const child of childrenMap.get(focusKey) || []) {
    if (!child || child === focusKey) continue;
    directUnlockKeys.add(child);
    allDescendantKeys.add(child);
    directUnlockEdgeIds.add(`${focusKey}->${child}`);
    downQueue.push({ key: child, depth: 1 });
  }
  while (downQueue.length > 0) {
    const cur = downQueue.shift()!;
    for (const child of childrenMap.get(cur.key) || []) {
      if (!child || child === focusKey) continue;
      indirectUnlockEdgeIds.add(`${cur.key}->${child}`);
      if (!allDescendantKeys.has(child)) {
        allDescendantKeys.add(child);
        if (!directUnlockKeys.has(child)) indirectUnlockKeys.add(child);
        downQueue.push({ key: child, depth: cur.depth + 1 });
      }
    }
  }

  return {
    focusKey,
    directPrereqKeys,
    indirectPrereqKeys,
    allAncestorKeys,
    directUnlockKeys,
    indirectUnlockKeys,
    allDescendantKeys,
    directPrereqEdgeIds,
    indirectPrereqEdgeIds,
    directUnlockEdgeIds,
    indirectUnlockEdgeIds,
  };
}

export function collectDirectTechRelations(
  selectedKey: string,
  techByKey: ReadonlyMap<string, TechnologyRecord>,
): { prereqKeys: Set<string>; unlockKeys: Set<string> } {
  const g = collectTechLineageGraph(selectedKey, techByKey);
  return { prereqKeys: g.directPrereqKeys, unlockKeys: g.directUnlockKeys };
}

export interface TechPathInnovationSummary {
  targetKey: string;
  totalTechCount: number;
  prerequisiteCount: number;
  totalInnovationCost: number;
  byEra: Array<{ eraKey: string; count: number; cost: number }>;
  /** Populated when a starting country filter is active */
  countryOwnedCount: number;
  remainingTechCount: number;
  remainingInnovationCost: number;
}

/**
 * Calculates cumulative base innovation cost for researching `targetKey` plus all
 * unique recursive prerequisites, optionally subtracting technologies already owned
 * by a selected 1836 starting country.
 */
export function computeTechPathInnovationSummary(
  targetKey: string,
  techByKey: ReadonlyMap<string, TechnologyRecord>,
  eras: readonly TechnologyEraRecord[],
  countryOwnedKeys?: ReadonlySet<string> | null,
): TechPathInnovationSummary | null {
  const target = techByKey.get(targetKey);
  if (!target) return null;

  const lineage = collectTechLineageGraph(targetKey, techByKey);
  const uniqueKeys = [targetKey, ...lineage.allAncestorKeys];

  let totalInnovationCost = 0;
  let countryOwnedCount = 0;
  let remainingInnovationCost = 0;
  const eraAgg = new Map<string, { count: number; cost: number }>();

  for (const k of uniqueKeys) {
    const rec = techByKey.get(k);
    if (!rec) continue;
    const cost = getTechnologyEraCost(rec, eras) ?? 0;
    totalInnovationCost += cost;

    const eraKey = rec.era || "era_1";
    const bucket = eraAgg.get(eraKey) || { count: 0, cost: 0 };
    bucket.count += 1;
    bucket.cost += cost;
    eraAgg.set(eraKey, bucket);

    if (countryOwnedKeys?.has(k)) {
      countryOwnedCount += 1;
    } else {
      remainingInnovationCost += cost;
    }
  }

  const byEra = [...eraAgg.entries()]
    .map(([eraKey, val]) => ({ eraKey, ...val }))
    .sort((a, b) => getTechnologyEraIndex(a.eraKey, eras) - getTechnologyEraIndex(b.eraKey, eras));

  return {
    targetKey,
    totalTechCount: uniqueKeys.length,
    prerequisiteCount: lineage.allAncestorKeys.size,
    totalInnovationCost,
    byEra,
    countryOwnedCount,
    remainingTechCount: Math.max(0, uniqueKeys.length - countryOwnedCount),
    remainingInnovationCost,
  };
}

// ============================================================================
// 1836 Starting Countries Aggregation & Country Status Overlay
// ============================================================================

export function getCountryOwnedTechSet(
  country: CountryRecord | null | undefined,
  technologies: readonly TechnologyRecord[],
): Set<string> {
  const owned = new Set<string>();
  if (!country) return owned;

  const eraSet = new Set(country.startingTechnologyEras || []);
  for (const tech of technologies) {
    if (tech.era && eraSet.has(tech.era) && !isTechnologyUnresearchable(tech)) {
      owned.add(tech.key);
    }
  }
  for (const ref of country.startingTechnologyTemplateTechnologies || []) {
    if (ref?.key) owned.add(ref.key);
  }
  for (const ref of country.startingTechnologies || []) {
    if (ref?.key) owned.add(ref.key);
  }
  return owned;
}

export function getTechCountryResearchStatus(
  tech: TechnologyRecord,
  ownedSet: ReadonlySet<string>,
): TechnologyCountryResearchStatus {
  if (ownedSet.has(tech.key)) return "researched";
  if (isTechnologyUnresearchable(tech)) return "locked";
  const prereqs = tech.prerequisites || [];
  if (prereqs.every((p) => ownedSet.has(p))) return "available";
  return "locked";
}

export function buildTechnologyStartingCountriesMap(
  technologies: readonly TechnologyRecord[],
  countries: readonly CountryRecord[],
  ctx?: { i18n: I18nRuntime; byStateRegion: ReadonlyMap<string, StateRegionRecord> },
): Map<string, CountryRecord[]> {
  const map = new Map<string, CountryRecord[]>();
  const startingCountries = countries.filter((c) => isCountryFlagTrue(c.existsAtStart));
  const sorted = ctx
    ? sortCountries(startingCountries, "rank", "asc", ctx)
    : [...startingCountries].sort((a, b) => a.tag.localeCompare(b.tag));

  const techsByEra = new Map<string, string[]>();
  for (const tech of technologies) {
    if (!tech.era || isTechnologyUnresearchable(tech)) continue;
    const list = techsByEra.get(tech.era) || [];
    list.push(tech.key);
    techsByEra.set(tech.era, list);
  }

  for (const country of sorted) {
    const owned = new Set<string>();
    for (const eraKey of country.startingTechnologyEras || []) {
      for (const tk of techsByEra.get(eraKey) || []) {
        owned.add(tk);
      }
    }
    for (const ref of country.startingTechnologyTemplateTechnologies || []) {
      if (ref?.key) owned.add(ref.key);
    }
    for (const ref of country.startingTechnologies || []) {
      if (ref?.key) owned.add(ref.key);
    }
    for (const techKey of owned) {
      const list = map.get(techKey) || [];
      list.push(country);
      map.set(techKey, list);
    }
  }

  return map;
}

// ============================================================================
// State Trait Impacts Reverse Index (Modifiers / Disables / Colonization)
// ============================================================================

export type TechStateTraitImpactKind = "modifier" | "disable" | "colonize";

export interface TechStateTraitImpactEntry {
  kind: TechStateTraitImpactKind;
  trait: StateTraitRecord;
  traitName: string;
  modifiers: FormattedTraitModifier[];
}

export function buildTechnologyStateTraitImpactsMap(
  stateRegions: readonly StateRegionRecord[],
  i18n: I18nRuntime,
): Map<string, TechStateTraitImpactEntry[]> {
  const uniqueTraits = new Map<string, StateTraitRecord>();
  for (const sr of stateRegions) {
    for (const rawTrait of sr.traits || []) {
      if (rawTrait && typeof rawTrait === "object" && rawTrait.key && !uniqueTraits.has(rawTrait.key)) {
        uniqueTraits.set(rawTrait.key, rawTrait);
      }
    }
  }

  const map = new Map<string, TechStateTraitImpactEntry[]>();
  const pushImpact = (techKey: string, entry: TechStateTraitImpactEntry) => {
    if (!techKey) return;
    const list = map.get(techKey) || [];
    const dup = list.some((e) => e.kind === entry.kind && e.trait.key === entry.trait.key);
    if (!dup) {
      list.push(entry);
      map.set(techKey, list);
    }
  };

  for (const trait of uniqueTraits.values()) {
    const traitName = entityText(i18n, trait, "name", trait.key);

    for (const tm of trait.technology_modifiers || []) {
      const rawTechs = Array.isArray(tm.technologies)
        ? tm.technologies
        : tm.technology
          ? [tm.technology]
          : [];
      const mods = (tm.modifiers || []).map((m) => formatTraitModifier(m, i18n));
      for (const ref of rawTechs) {
        const techKey = typeof ref === "string" ? ref.trim() : String(ref?.key || "").trim();
        pushImpact(techKey, { kind: "modifier", trait, traitName, modifiers: mods });
      }
    }

    for (const ref of trait.disabling_technologies || []) {
      const techKey = typeof ref === "string" ? ref.trim() : String(ref?.key || "").trim();
      pushImpact(techKey, { kind: "disable", trait, traitName, modifiers: [] });
    }

    for (const ref of trait.required_techs_for_colonization || []) {
      const techKey = typeof ref === "string" ? ref.trim() : String(ref?.key || "").trim();
      pushImpact(techKey, { kind: "colonize", trait, traitName, modifiers: [] });
    }
  }

  const kindOrder: Record<TechStateTraitImpactKind, number> = {
    disable: 0,
    colonize: 1,
    modifier: 2,
  };
  for (const list of map.values()) {
    list.sort(
      (a, b) =>
        kindOrder[a.kind] - kindOrder[b.kind] ||
        localizedCompare(a.traitName, b.traitName, i18n.locale),
    );
  }

  return map;
}

export interface TechStateTraitImpactGroup {
  groupKey: string;
  kind: TechStateTraitImpactKind;
  modifiers: FormattedTraitModifier[];
  traits: Array<{ trait: StateTraitRecord; traitName: string }>;
}

/**
 * Groups state-trait impacts that share the same impact kind and identical modifier signature
 * (e.g. Dynamite's 15 mountain traits all receiving +5% State Construction Efficiency),
 * turning repetitive single-row walls into compact high-density cards.
 */
export function groupTechnologyStateTraitImpacts(
  entries: readonly TechStateTraitImpactEntry[],
): TechStateTraitImpactGroup[] {
  const groups = new Map<string, TechStateTraitImpactGroup>();
  for (const entry of entries) {
    const modSig = entry.modifiers.map((m) => `${m.key}:${m.valueText}`).join("|");
    const groupKey = `${entry.kind}::${modSig}`;
    let grp = groups.get(groupKey);
    if (!grp) {
      grp = {
        groupKey,
        kind: entry.kind,
        modifiers: entry.modifiers,
        traits: [],
      };
      groups.set(groupKey, grp);
    }
    grp.traits.push({ trait: entry.trait, traitName: entry.traitName });
  }
  return [...groups.values()];
}

// ============================================================================
// Script Sections Builder (PdxScriptCard Integration)
// ============================================================================

export function buildTechnologyScriptSections(
  tech: TechnologyRecord | null | undefined,
  locale: Locale,
): ScriptSectionInput[] {
  if (!tech) return [];
  const sections: ScriptSectionInput[] = [];

  const onResearchedRaw =
    typeof tech.on_researched === "string"
      ? tech.on_researched.trim()
      : String(tech.on_researched?.raw || "").trim();
  if (onResearchedRaw) {
    sections.push({
      key: "on_researched",
      title: tLocale(locale, "v2.ui.f21df857", "On Research Completed"),
      raw: onResearchedRaw,
      scope: "country",
      mode: "effect",
    });
  }

  const aiWeightRaw =
    typeof tech.ai_weight === "string"
      ? tech.ai_weight.trim()
      : String(tech.ai_weight?.raw || "").trim();
  if (aiWeightRaw) {
    sections.push({
      key: "ai_weight",
      title: tLocale(locale, "v2.ui.a1d91027", "AI Research Weight"),
      raw: aiWeightRaw,
      scope: "country",
      mode: "weight",
    });
  }

  return sections;
}

// ============================================================================
// Filtering & Search
// ============================================================================

export interface TechnologyFilterOptions {
  category: TechnologyCategory;
  era?: string;
  modChange?: "all" | "any" | "added" | "adjusted";
  searchQuery?: string;
  siteId: SiteId;
  i18n: I18nRuntime;
}

export function buildTechnologySearchHaystack(
  tech: TechnologyRecord,
  i18n: I18nRuntime,
): string {
  const parts: string[] = [
    tech.key,
    tech.key.replace(/_/g, " "),
    entityText(i18n, tech, "name", tech.key),
    cleanTechnologyText(entityText(i18n, tech, "description", ""), i18n),
  ];

  for (const mod of tech.modifiers || []) {
    parts.push(mod.key);
    parts.push(formatTechnologyModifierName(mod, i18n));
    parts.push(formatTechnologyModifierSummary(mod, i18n));
  }

  const refs = tech.references;
  if (refs) {
    const groups = [
      refs.buildings,
      refs.production_methods,
      refs.laws,
      refs.companies,
      refs.combat_units,
      refs.ship_types,
      refs.mobilization_options,
      refs.diplomatic_actions,
      refs.treaty_articles,
      refs.parties,
    ];
    for (const grp of groups) {
      for (const item of grp || []) {
        parts.push(item.key);
        parts.push(entityText(i18n, item, "name", ""));
      }
    }
  }

  return parts.filter(Boolean).join(" ").toLowerCase();
}

export function filterTechnologies(
  technologies: readonly TechnologyRecord[],
  options: TechnologyFilterOptions,
): TechnologyRecord[] {
  const needle = String(options.searchQuery || "").trim().toLowerCase();
  return technologies.filter((tech) => {
    if (tech.category !== options.category) return false;
    if (options.era && options.era !== "all" && tech.era !== options.era) return false;
    if (options.modChange && options.modChange !== "all") {
      const mc = normalizeModChange(tech, options.siteId);
      if (!mc) return false;
      if (options.modChange !== "any" && mc.kind !== options.modChange) return false;
    }
    if (needle) {
      const hay = buildTechnologySearchHaystack(tech, options.i18n);
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
}
