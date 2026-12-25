import type { ScriptSectionInput } from "@/components/PdxScriptCard";
import { assetUrl, entityText, fileBaseName, localizedCompare, preferWebpAssetUrl, translate, type I18nRuntime, tLocale, pickBilingualText } from "../i18n";
import { getSiteManifest, normalizeModChange } from "../site-manifest";
import { buildingIconUrlByKey } from "../map/map-layers";
import { isSeaStateRegion } from "./region-resource-engine";
import { getModifierEffectTone, type ModifierEffectTone } from "./state-trait-engine";
import type {
  BuildingRecord,
  CompanyRecentUpdateEntry,
  CompanyRecord,
  GeographicRegionRecord,
  GoodRecord,
  LawRecord,
  Locale,
  ModifierEntry,
  NeedsBuyPackageRecord,
  NeedsCategoryRecord,
  NeedsDatasetSnapshot,
  PrestigeGoodRecord,
  ProductionMethodEffect,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  SiteId,
  StateRegionRecord,
  StrategicRegionRecord,
} from "../types";

export interface IconWithFallback {
  src: string;
  fallback?: string;
}

export function extractEconomyRefKey(
  ref: { key?: string; tag?: string } | string | null | undefined,
): string {
  if (!ref) return "";
  if (typeof ref === "string") return ref;
  return ref.key || ref.tag || "";
}

function siteAssetPrefix(siteId: SiteId): string {
  const manifest = getSiteManifest(siteId);
  if (manifest.slug && manifest.isStandalone) {
    return `/${manifest.slug}`;
  }
  return "";
}

function resolveSiteAssetPair(siteId: SiteId, relAssetPath: string): IconWithFallback {
  const cleanRel = relAssetPath.replace(/^\/+/, "");
  const webpRel = preferWebpAssetUrl(cleanRel);
  const rootUrl = `/${webpRel}`;
  const pngFallback = webpRel !== cleanRel ? `/${cleanRel}` : undefined;
  const prefix = siteAssetPrefix(siteId);
  if (prefix) {
    return {
      src: `${prefix}/${webpRel}`,
      fallback: rootUrl,
    };
  }
  return pngFallback ? { src: rootUrl, fallback: pngFallback } : { src: rootUrl };
}

export function buildingIconUrls(
  building: Pick<BuildingRecord, "key" | "icon"> | null | undefined,
  siteId: SiteId,
  fallbackKey?: string,
): IconWithFallback {
  const key = building?.key || fallbackKey || "";
  if (building?.icon && typeof building.icon === "object" && building.icon.site_path) {
    const pair = resolveSiteAssetPair(siteId, building.icon.site_path);
    const keyFallback = key ? buildingIconUrlByKey(key, siteId) : "";
    if (!pair.fallback && keyFallback) {
      pair.fallback = keyFallback;
    }
    return pair;
  }
  if (typeof building?.icon === "string" && building.icon.startsWith("assets/")) {
    return resolveSiteAssetPair(siteId, building.icon);
  }
  if (key) {
    const webpPath = `assets/buildings/${encodeURIComponent(key)}.webp`;
    const pair = resolveSiteAssetPair(siteId, webpPath);
    const keyFallback = buildingIconUrlByKey(key, siteId);
    if (!pair.fallback && keyFallback) {
      pair.fallback = keyFallback;
    }
    return pair;
  }
  return { src: "" };
}

export function productionMethodIconUrls(
  pm: Pick<ProductionMethodRecord, "key" | "icon"> | null | undefined,
  siteId: SiteId,
): IconWithFallback {
  if (!pm) return { src: "" };
  if (pm.icon && typeof pm.icon === "object" && pm.icon.site_path) {
    return resolveSiteAssetPair(siteId, pm.icon.site_path);
  }
  if (typeof pm.icon === "string" && pm.icon.startsWith("assets/")) {
    return resolveSiteAssetPair(siteId, pm.icon);
  }
  if (!pm.icon) return { src: "" };
  return resolveSiteAssetPair(siteId, `assets/production-methods/${encodeURIComponent(pm.key)}.webp`);
}

export function goodIconUrls(
  goodOrKey: Pick<GoodRecord, "key" | "icon"> | string | null | undefined,
  siteId: SiteId,
): IconWithFallback {
  if (!goodOrKey) return { src: "" };
  if (typeof goodOrKey === "string") {
    return resolveSiteAssetPair(siteId, `assets/goods/${encodeURIComponent(goodOrKey)}.webp`);
  }
  if (goodOrKey.icon && typeof goodOrKey.icon === "object" && goodOrKey.icon.site_path) {
    return resolveSiteAssetPair(siteId, goodOrKey.icon.site_path);
  }
  if (typeof goodOrKey.icon === "string" && goodOrKey.icon.startsWith("assets/")) {
    return resolveSiteAssetPair(siteId, goodOrKey.icon);
  }
  return resolveSiteAssetPair(siteId, `assets/goods/${encodeURIComponent(goodOrKey.key)}.webp`);
}

export const PRESTIGE_GOOD_ICON_OVERRIDES: ReadonlyMap<string, string> = new Map([
  ["prestige_good_fiskars_tools", "fiskars_tools.webp"],
  ["prestige_good_maslosoyuz_butter", "maslosoyuz_butter.webp"],
  ["prestige_good_sateen_clothes", "sateen_clothes.webp"],
  ["prestige_good_sikorsky_aeroplanes", "sikorsky_aeroplanes.webp"],
  ["prestige_good_brunn_type_engines", "brunn_type_engine_prestige.webp"],
  ["prestige_good_havana_sugar", "generic_sugar_prestige.webp"],
  ["prestige_good_kikkoman_soy_sauce", "kikkoman_soy_sauce.webp"],
]);

export function prestigeGoodIconUrls(
  item: Pick<PrestigeGoodRecord, "key" | "icon" | "base_good_key"> | string | null | undefined,
  siteId: SiteId,
  baseGoodKeyFallback?: string,
): IconWithFallback {
  if (!item) return { src: "" };
  const key = typeof item === "string" ? item : item.key;
  const baseKey = (typeof item === "object" ? item.base_good_key : undefined) || baseGoodKeyFallback || "";
  const baseGoodFallback = baseKey ? `/assets/goods/${encodeURIComponent(baseKey)}.webp` : undefined;

  if (typeof item === "object" && item.icon && typeof item.icon === "object" && item.icon.site_path) {
    const pair = resolveSiteAssetPair(siteId, item.icon.site_path);
    return { src: pair.src, fallback: pair.fallback || baseGoodFallback };
  }

  const override = PRESTIGE_GOOD_ICON_OVERRIDES.get(key);
  const stripped = key.replace(/^prestige_good_/, "");
  const fileName = override || `${stripped}_prestige.webp`;
  const pair = resolveSiteAssetPair(siteId, `assets/prestige-goods/${encodeURIComponent(fileName)}`);
  return { src: pair.src, fallback: pair.fallback || baseGoodFallback };
}

function normalizeCompanyAssetRelPath(rawPath: string): string {
  return rawPath.replace(/^\/+/, "").replace(/\.webp(\?.*)?$/i, ".png$1");
}

export function companyIconUrls(
  company: Pick<CompanyRecord, "key" | "icon"> | null | undefined,
  siteId: SiteId,
): IconWithFallback {
  if (!company?.icon) return { src: "" };
  const resolveCompanyPath = (relPath: string): IconWithFallback => {
    const cleanRel = normalizeCompanyAssetRelPath(relPath);
    if (/^(?:vc|ra)\/assets\/companies\//i.test(cleanRel)) {
      const vanillaRel = cleanRel.replace(/^(?:vc|ra)\//i, "");
      return { src: `/${cleanRel}`, fallback: `/${vanillaRel}` };
    }
    if (siteId === "victorian-century") {
      return { src: `/vc/${cleanRel}`, fallback: `/${cleanRel}` };
    }
    if (siteId === "realism-ai") {
      return { src: `/ra/${cleanRel}`, fallback: `/${cleanRel}` };
    }
    return { src: `/${cleanRel}` };
  };
  if (typeof company.icon === "object" && company.icon.site_path) {
    return resolveCompanyPath(company.icon.site_path);
  }
  const raw = typeof company.icon === "string" ? company.icon : company.icon.source || "";
  if (!raw) return { src: "" };
  if (/^\/?(?:vc\/|ra\/)?assets\//i.test(raw)) {
    return resolveCompanyPath(raw);
  }
  const sourceName = fileBaseName(raw);
  const pngName = sourceName.replace(/\.(dds|png|webp|tga)$/i, ".png");
  if (!pngName || !/\.png$/i.test(pngName)) return { src: "" };
  return resolveCompanyPath(`assets/companies/${encodeURIComponent(pngName)}`);
}

export function solIconUrl(tierKey: string): string {
  if (!tierKey) return "";
  return `/assets/sol/${encodeURIComponent(tierKey)}.webp`;
}

export function popIconUrl(popKey: string): string {
  if (!popKey) return "";
  return `/assets/pops/${encodeURIComponent(popKey)}.webp`;
}

export function dlcIconUrl(iconFile?: string | null): string {
  const cleaned = String(iconFile || "").trim();
  if (!cleaned) return "";
  if (cleaned.toLowerCase() === "base") {
    return "/assets/dlc/v3.webp";
  }
  const baseName = fileBaseName(cleaned);
  if (!baseName) return "";
  let fileName: string;
  if (/\.(png|dds|tga)$/i.test(baseName)) {
    fileName = baseName.replace(/\.(png|dds|tga)$/i, ".webp");
  } else if (/\.webp$/i.test(baseName)) {
    fileName = baseName;
  } else if (/\.[a-z0-9]+$/i.test(baseName)) {
    fileName = baseName;
  } else {
    fileName = `${baseName}.webp`;
  }
  return `/assets/dlc/${encodeURIComponent(fileName)}`;
}

// ============================================================================
// Building Domain Helpers
// ============================================================================

export const CONSTRUCTION_COST_BY_KEY: Readonly<Record<string, number>> = Object.freeze({
  construction_cost_very_low: 100,
  construction_cost_low: 200,
  construction_cost_medium: 400,
  construction_cost_high: 600,
  construction_cost_very_high: 800,
  construction_cost_monument: 2500,
  construction_cost_canal: 5000,
});

export function resolveBuildingConstructionCost(building: BuildingRecord | null | undefined): number | null {
  if (!building) return null;
  if (typeof building.required_construction_value === "number" && Number.isFinite(building.required_construction_value)) {
    return building.required_construction_value;
  }
  if (typeof building.required_construction === "number" && Number.isFinite(building.required_construction)) {
    return building.required_construction;
  }
  if (typeof building.required_construction === "string") {
    const trimmed = building.required_construction.trim();
    if (trimmed in CONSTRUCTION_COST_BY_KEY) {
      return CONSTRUCTION_COST_BY_KEY[trimmed];
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

export function resolveBuildingGroupFlags(
  building: BuildingRecord | null | undefined,
  buildingGroupByKey: ReadonlyMap<string, { key: string; parent_group_key?: string; economy_of_scale?: boolean; is_government_funded?: boolean }>,
): { economyOfScale: boolean; isGovernmentFunded: boolean } {
  const inlineBg = building?.building_group as
    | { key?: string; economy_of_scale?: boolean; is_government_funded?: boolean }
    | undefined;
  let economyOfScale = Boolean(inlineBg?.economy_of_scale);
  let isGovernmentFunded = Boolean(inlineBg?.is_government_funded);
  const visited = new Set<string>();
  let curKey = inlineBg?.key || "";
  while (curKey && !visited.has(curKey)) {
    visited.add(curKey);
    const grp = buildingGroupByKey.get(curKey);
    if (!grp) break;
    if (grp.economy_of_scale) economyOfScale = true;
    if (grp.is_government_funded) isGovernmentFunded = true;
    curKey = grp.parent_group_key || "";
  }
  return { economyOfScale, isGovernmentFunded };
}

export function getPmGroupMethodKeys(group: ProductionMethodGroupRecord | null | undefined): string[] {
  if (!group) return [];
  return group.production_method_keys || group.production_methods || group.method_keys || [];
}

export interface BuildingBoardGroup {
  key: string;
  order: number;
  label: string;
  buildings: BuildingRecord[];
}

export function groupBuildingsForBoard(
  buildings: BuildingRecord[],
  query: string,
  modChangeKinds: ReadonlySet<string>,
  siteId: SiteId,
  i18n: I18nRuntime,
): BuildingBoardGroup[] {
  const needle = query.trim().toLocaleLowerCase();
  const grouped = new Map<string, BuildingBoardGroup>();

  for (const building of buildings) {
    if (modChangeKinds.size > 0) {
      const mod = normalizeModChange(building, siteId);
      if (!mod || !modChangeKinds.has(mod.kind)) continue;
    }
    if (needle) {
      const name = entityText(i18n, building, "name", building.key);
      const groupName = building.building_group
        ? entityText(i18n, building.building_group, "name", building.building_group.key)
        : "";
      const boardGroupName = building.board_group
        ? entityText(i18n, building.board_group, "name", building.board_group.key)
        : "";
      const blob = [name, building.key, groupName, boardGroupName, ...(building.aliases || [])]
        .filter(Boolean)
        .join("\n")
        .toLocaleLowerCase();
      if (!blob.includes(needle)) continue;
    }

    const bg = building.board_group;
    const gKey = bg?.key || "other";
    if (!grouped.has(gKey)) {
      const label = bg
        ? entityText(i18n, bg, "name", translate(i18n, `board.economy.group.${gKey}`, gKey))
        : translate(i18n, "board.economy.group.other", tLocale(i18n.locale, "board.economy.group.other", "Other"));
      grouped.set(gKey, {
        key: gKey,
        order: Number(bg?.order ?? 999),
        label,
        buildings: [],
      });
    }
    grouped.get(gKey)!.buildings.push(building);
  }

  const result = [...grouped.values()].sort(
    (a, b) => a.order - b.order || localizedCompare(a.label, b.label, i18n.locale),
  );
  for (const grp of result) {
    grp.buildings.sort(
      (a, b) =>
        Number(a.board_group?.cluster_order ?? 999) - Number(b.board_group?.cluster_order ?? 999) ||
        Number(a.board_group?.item_order ?? 999) - Number(b.board_group?.item_order ?? 999) ||
        localizedCompare(
          entityText(i18n, a, "name", a.key),
          entityText(i18n, b, "name", b.key),
          i18n.locale,
        ),
    );
  }
  return result;
}

export interface SplitPmEffects {
  inputs: ProductionMethodEffect[];
  outputs: ProductionMethodEffect[];
  workforce: ProductionMethodEffect[];
  unscaled: ProductionMethodEffect[];
  workforceScaled: ProductionMethodEffect[];
  levelScaled: ProductionMethodEffect[];
}

export function splitPmEffects(pm: ProductionMethodRecord | null | undefined): SplitPmEffects {
  const effects = pm?.effects || [];
  const inputs: ProductionMethodEffect[] = [];
  const outputs: ProductionMethodEffect[] = [];
  const workforce: ProductionMethodEffect[] = [];
  const unscaled: ProductionMethodEffect[] = [];
  const workforceScaled: ProductionMethodEffect[] = [];
  const levelScaled: ProductionMethodEffect[] = [];

  for (const eff of effects) {
    if (eff.scaling === "workforce_scaled" && /^goods_input_[a-z0-9_]+_add$/.test(eff.key)) {
      inputs.push(eff);
    } else if (eff.scaling === "workforce_scaled" && /^goods_output_[a-z0-9_]+_add$/.test(eff.key)) {
      outputs.push(eff);
    } else if (eff.scaling === "level_scaled" && /^building_employment_.+_add$/.test(eff.key)) {
      workforce.push(eff);
    } else if (eff.scaling === "unscaled") {
      unscaled.push(eff);
    } else if (eff.scaling === "workforce_scaled") {
      workforceScaled.push(eff);
    } else if (eff.scaling === "level_scaled") {
      levelScaled.push(eff);
    } else {
      unscaled.push(eff);
    }
  }
  return { inputs, outputs, workforce, unscaled, workforceScaled, levelScaled };
}

export interface BuildingCombinationSummary {
  employees: Array<{ popKey: string; value: number; effect: ProductionMethodEffect }>;
  inputs: Array<{ goodKey: string; value: number; effect: ProductionMethodEffect }>;
  outputs: Array<{ goodKey: string; value: number; effect: ProductionMethodEffect }>;
  modifiers: ProductionMethodEffect[];
  totalWorkforce: number;
  annualProfitPerWorker: number | null;
  profitUnavailableReason: "none" | "no_workforce" | "missing_price";
}

export function computeBuildingCombinationSummary(
  selectedMethods: ProductionMethodRecord[],
  goodByKey: ReadonlyMap<string, GoodRecord>,
): BuildingCombinationSummary {
  const totals = new Map<string, ProductionMethodEffect>();
  const conditional: ProductionMethodEffect[] = [];

  for (const method of selectedMethods) {
    for (const effect of method.effects || []) {
      if (effect.condition) {
        conditional.push(effect);
        continue;
      }
      const sig = `${effect.scope || ""}|${effect.scaling || ""}|${effect.key}`;
      const existing = totals.get(sig);
      if (existing) {
        existing.value = Number(existing.value || 0) + Number(effect.value || 0);
      } else {
        totals.set(sig, { ...effect, value: Number(effect.value || 0), combined: true });
      }
    }
  }

  const employees: BuildingCombinationSummary["employees"] = [];
  const inputs: BuildingCombinationSummary["inputs"] = [];
  const outputs: BuildingCombinationSummary["outputs"] = [];
  const modifiers: ProductionMethodEffect[] = [];

  for (const effect of totals.values()) {
    const val = Number(effect.value || 0);
    if (effect.scaling === "level_scaled" && /^building_employment_(.+)_add$/.test(effect.key)) {
      if (val > 0) {
        const popKey = effect.key.match(/^building_employment_(.+)_add$/)?.[1] || "";
        employees.push({ popKey, value: val, effect });
      }
      continue;
    }
    if (effect.scaling === "workforce_scaled" && /^goods_input_([a-z0-9_]+)_add$/.test(effect.key)) {
      if (val > 0) {
        const goodKey = effect.key.match(/^goods_input_([a-z0-9_]+)_add$/)?.[1] || "";
        inputs.push({ goodKey, value: val, effect });
      }
      continue;
    }
    if (effect.scaling === "workforce_scaled" && /^goods_output_([a-z0-9_]+)_add$/.test(effect.key)) {
      if (val > 0) {
        const goodKey = effect.key.match(/^goods_output_([a-z0-9_]+)_add$/)?.[1] || "";
        outputs.push({ goodKey, value: val, effect });
      }
      continue;
    }
    if (Math.abs(val) > 1e-9) {
      modifiers.push(effect);
    }
  }
  modifiers.push(...conditional);

  const totalWorkforce = employees.reduce((acc, item) => acc + item.value, 0);
  if (totalWorkforce <= 0) {
    return {
      employees,
      inputs,
      outputs,
      modifiers,
      totalWorkforce: 0,
      annualProfitPerWorker: null,
      profitUnavailableReason: "no_workforce",
    };
  }

  let inputValue = 0;
  let outputValue = 0;
  let missingPrice = false;

  for (const inp of inputs) {
    const price = Number(goodByKey.get(inp.goodKey)?.price ?? goodByKey.get(inp.goodKey)?.cost);
    if (!Number.isFinite(price)) {
      missingPrice = true;
      break;
    }
    inputValue += inp.value * price;
  }
  if (!missingPrice) {
    for (const out of outputs) {
      const price = Number(goodByKey.get(out.goodKey)?.price ?? goodByKey.get(out.goodKey)?.cost);
      if (!Number.isFinite(price)) {
        missingPrice = true;
        break;
      }
      outputValue += out.value * price;
    }
  }

  if (missingPrice) {
    return {
      employees,
      inputs,
      outputs,
      modifiers,
      totalWorkforce,
      annualProfitPerWorker: null,
      profitUnavailableReason: "missing_price",
    };
  }

  return {
    employees,
    inputs,
    outputs,
    modifiers,
    totalWorkforce,
    annualProfitPerWorker: ((outputValue - inputValue) / totalWorkforce) * 52,
    profitUnavailableReason: "none",
  };
}

export function formatPmEffectValue(effect: ProductionMethodEffect, i18n: I18nRuntime): string {
  const locVal = entityText(i18n, effect, "value", "");
  if (!effect.combined && locVal) return locVal;
  const num = Number(effect.value || 0);
  if (locVal.includes("%") || /_mult$/i.test(effect.key)) {
    const pct = Math.round(num * 10000) / 100;
    return `${pct > 0 ? "+" : ""}${pct}%`;
  }
  const rounded = Math.round(num * 100) / 100;
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}

export function buildBuildingReverseRelations(
  buildingKey: string,
  companies: CompanyRecord[],
  laws: LawRecord[],
): {
  primaryCompanies: CompanyRecord[];
  extensionCompanies: CompanyRecord[];
  disallowingLaws: LawRecord[];
  removingLaws: LawRecord[];
} {
  const primaryCompanies: CompanyRecord[] = [];
  const extensionCompanies: CompanyRecord[] = [];
  const disallowingLaws: LawRecord[] = [];
  const removingLaws: LawRecord[] = [];

  for (const company of companies) {
    if ((company.building_types || []).some((ref) => extractEconomyRefKey(ref) === buildingKey)) {
      primaryCompanies.push(company);
    } else if (
      (company.extension_building_types || []).some((ref) => extractEconomyRefKey(ref) === buildingKey)
    ) {
      extensionCompanies.push(company);
    }
  }

  for (const law of laws) {
    if ((law.disallowed_buildings || []).some((ref) => extractEconomyRefKey(ref) === buildingKey)) {
      disallowingLaws.push(law);
    }
    if ((law.removed_buildings_on_activate || []).some((ref) => extractEconomyRefKey(ref) === buildingKey)) {
      removingLaws.push(law);
    }
  }

  return { primaryCompanies, extensionCompanies, disallowingLaws, removingLaws };
}

// ============================================================================
// Goods, Prestige Goods & Pop Needs Domain Helpers
// ============================================================================

export const GOOD_CATEGORY_ORDER = ["staple", "industrial", "luxury", "military", "other"] as const;

/**
 * Victoria 3 `common/defines/00_defines.txt`:
 * `DEFAULT_GOODS_TAX_COST = 100` — every good entering at least one pop_need can be taxed
 * at 100 Authority unless `consumption_tax_cost` overrides it explicitly.
 */
export const DEFAULT_CONSUMPTION_TAX_AUTHORITY_COST = 100;

export function resolveGoodConsumptionTaxCost(
  good: Pick<GoodRecord, "consumption_tax_cost" | "pop_needs"> | null | undefined,
): { taxable: boolean; cost: number | null; isDefault: boolean } {
  if (!good) return { taxable: false, cost: null, isDefault: false };
  if (typeof good.consumption_tax_cost === "number" && Number.isFinite(good.consumption_tax_cost)) {
    return { taxable: true, cost: good.consumption_tax_cost, isDefault: false };
  }
  if (Array.isArray(good.pop_needs) && good.pop_needs.length > 0) {
    return { taxable: true, cost: DEFAULT_CONSUMPTION_TAX_AUTHORITY_COST, isDefault: true };
  }
  return { taxable: false, cost: null, isDefault: false };
}

export function getGoodCategoryLabel(category: string | undefined, i18n: I18nRuntime): string {
  const key = category || "other";
  const fallbackMap: Record<string, { zh: string; en: string }> = {
    staple: { zh: "生活必需品", en: "Staple Goods" },
    industrial: { zh: "工业品", en: "Industrial Goods" },
    luxury: { zh: "奢侈品", en: "Luxury Goods" },
    military: { zh: "军需品", en: "Military Goods" },
    other: { zh: "其他", en: "Other" },
  };
  const fb = fallbackMap[key];
  return translate(
    i18n,
    `enum.goodCategory.${key}`,
    fb ? (pickBilingualText(i18n.locale, fb.zh, fb.en)) : key,
  );
}

export function formatWealthLevelRanges(levels: number[] | undefined, locale: Locale): string {
  const values = [...new Set((levels || []).map(Number).filter(Number.isFinite))].sort((a, b) => a - b);
  if (!values.length) return tLocale(locale, "religion.none", "None");
  const ranges: string[] = [];
  let start = values[0];
  let end = start;
  for (const v of values.slice(1)) {
    if (v === end + 1) {
      end = v;
      continue;
    }
    ranges.push(start === end ? `${start}` : `${start}–${end}`);
    start = v;
    end = v;
  }
  ranges.push(start === end ? `${start}` : `${start}–${end}`);
  return ranges.join(tLocale(locale, "ui.listSeparator", ", "));
}

export const POP_NEED_WEALTH_RANGE: Readonly<Record<string, string>> = Object.freeze({
  popneed_simple_clothing: "1–14",
  popneed_basic_food: "1–29",
  popneed_crude_items: "1–9",
  popneed_heating: "1–99",
  popneed_intoxicants: "1–99",
  popneed_services: "10–99",
  popneed_standard_clothing: "10–39",
  popneed_household_items: "10–44",
  popneed_free_movement: "10–99",
  popneed_stimulants: "6–99",
  popneed_luxury_drinks: "15–99",
  popneed_luxury_items: "15–99",
  popneed_communication: "20–99",
  popneed_luxury_food: "20–99",
  popneed_leisure: "20–99",
});

export interface PrestigeGoodProfile {
  military?: boolean;
  building?: boolean;
  tradeAdvantage?: boolean;
  deprecated?: boolean;
  needs: Array<[string, number]>;
}

export const PRESTIGE_GOOD_PROFILES: Readonly<Record<string, PrestigeGoodProfile>> = Object.freeze({
  small_arms: { military: true, building: true, needs: [["popneed_leisure", 20]] },
  artillery: { military: true, building: true, needs: [] },
  aeroplanes: { military: true, needs: [["popneed_leisure", 20]] },
  automobiles: { building: true, needs: [["popneed_free_movement", 10], ["popneed_leisure", 20]] },
  radios: { building: true, needs: [["popneed_luxury_items", 15], ["popneed_leisure", 20]] },
  engines: { building: true, needs: [] },
  tools: { building: true, needs: [] },
  iron: { building: true, needs: [] },
  steel: { building: true, needs: [] },
  hardwood: { building: true, needs: [] },
  oil: { building: true, needs: [["popneed_heating", 1]] },
  fertilizer: { building: true, needs: [] },
  fabric: { building: true, needs: [["popneed_simple_clothing", 1], ["popneed_heating", 1]] },
  grain: { building: true, needs: [["popneed_basic_food", 1]] },
  groceries: { needs: [["popneed_basic_food", 1], ["popneed_luxury_food", 20]] },
  meat: { building: true, needs: [["popneed_basic_food", 1], ["popneed_luxury_food", 20]] },
  sugar: { building: true, needs: [["popneed_stimulants", 6], ["popneed_luxury_food", 20]] },
  liquor: { needs: [["popneed_intoxicants", 1]] },
  wine: { needs: [["popneed_intoxicants", 1], ["popneed_luxury_drinks", 15]] },
  tobacco: { needs: [["popneed_intoxicants", 1], ["popneed_stimulants", 6]] },
  opium: { needs: [["popneed_intoxicants", 1], ["popneed_leisure", 20]] },
  glass: { building: true, needs: [["popneed_household_items", 10]] },
  paper: { building: true, needs: [["popneed_household_items", 10]] },
  silk: { building: true, needs: [["popneed_luxury_items", 15]] },
  telephones: { building: true, needs: [["popneed_communication", 20]] },
  steamers: { building: true, needs: [["popneed_leisure", 20]] },
  merchant_marine: { building: true, tradeAdvantage: true, needs: [] },
  fish: { building: true, needs: [["popneed_basic_food", 1]] },
  dye: { building: true, needs: [] },
  explosives: { building: true, needs: [] },
  sulfur: { building: true, needs: [] },
  clothes: { needs: [["popneed_simple_clothing", 1], ["popneed_standard_clothing", 10]] },
  luxury_clothes: { needs: [["popneed_luxury_items", 15]] },
  furniture: { needs: [["popneed_crude_items", 5], ["popneed_household_items", 10]] },
  luxury_furniture: { needs: [["popneed_luxury_items", 15]] },
  porcelain: { needs: [["popneed_luxury_items", 15]] },
  fine_art: { needs: [["popneed_leisure", 20]] },
  fruit: { needs: [["popneed_basic_food", 1], ["popneed_luxury_food", 20]] },
  coffee: { needs: [["popneed_stimulants", 6], ["popneed_luxury_drinks", 15]] },
  tea: { needs: [["popneed_stimulants", 6], ["popneed_luxury_drinks", 15]] },
  coal: { building: true, needs: [["popneed_heating", 1]] },
  ammunition: { military: true, building: true, needs: [] },
  wood: { building: true, needs: [["popneed_crude_items", 5], ["popneed_heating", 1]] },
  ironclads: { deprecated: true, needs: [] },
});

export function getPrestigeGoodProfile(item: PrestigeGoodRecord | null | undefined): PrestigeGoodProfile | null {
  const baseKey = item?.base_good_key || "";
  return baseKey ? PRESTIGE_GOOD_PROFILES[baseKey] || null : null;
}

export function isPrestigeGoodHidden(item: PrestigeGoodRecord | null | undefined): boolean {
  if (!item) return true;
  if (item.base_good_key === "ironclads" || item.key === "prestige_good_armstrong_ships") return true;
  return Boolean(getPrestigeGoodProfile(item)?.deprecated);
}

export function isPrestigeGoodGeneric(item: PrestigeGoodRecord | null | undefined): boolean {
  return String(item?.key || "").startsWith("prestige_good_generic_");
}

export const NEEDS_DISPLAY_ORDER = [
  "popneed_intoxicants",
  "popneed_heating",
  "popneed_basic_food",
  "popneed_simple_clothing",
  "popneed_crude_items",
  "popneed_stimulants",
  "popneed_standard_clothing",
  "popneed_household_items",
  "popneed_services",
  "popneed_free_movement",
  "popneed_luxury_drinks",
  "popneed_luxury_items",
  "popneed_communication",
  "popneed_luxury_food",
  "popneed_leisure",
] as const;

export const NEEDS_SOL_TIERS = [
  { key: "destitute", start: 1, end: 4, zh: "赤贫", en: "Destitute" },
  { key: "struggling", start: 5, end: 9, zh: "挣扎", en: "Struggling" },
  { key: "impoverished", start: 10, end: 14, zh: "贫困", en: "Impoverished" },
  { key: "middling", start: 15, end: 19, zh: "温饱", en: "Middling" },
  { key: "secure", start: 20, end: 24, zh: "安稳", en: "Secure" },
  { key: "prosperous", start: 25, end: 29, zh: "宽裕", en: "Prosperous" },
  { key: "affluent", start: 30, end: 39, zh: "殷实", en: "Affluent" },
  { key: "wealthy", start: 40, end: 49, zh: "富有", en: "Wealthy" },
  { key: "lavish", start: 50, end: 59, zh: "奢侈", en: "Lavish" },
  { key: "opulent", start: 60, end: 99, zh: "奢华", en: "Opulent" },
] as const;

export interface NormalizedNeedCategory extends NeedsCategoryRecord {
  range: [number, number];
}

export function normalizeNeedsSnapshot(snapshot: NeedsDatasetSnapshot | null | undefined): {
  needs: NormalizedNeedCategory[];
  packages: NeedsBuyPackageRecord[];
} | null {
  if (!snapshot) return null;
  const rawNeeds = snapshot.needs || [];
  const packages = [...(snapshot.packages || [])].sort((a, b) => a.level - b.level);
  const byKey = new Map(rawNeeds.map((n) => [n.key, n]));
  const ordered: NeedsCategoryRecord[] = [];
  for (const key of NEEDS_DISPLAY_ORDER) {
    const hit = byKey.get(key);
    if (hit) ordered.push(hit);
  }
  for (const need of rawNeeds) {
    if (!ordered.includes(need)) ordered.push(need);
  }
  return {
    needs: ordered.map((need) => {
      const levels = packages
        .filter((row) => Number.isFinite(row.values?.[need.key]))
        .map((row) => row.level);
      const range: [number, number] = levels.length
        ? [Math.min(...levels), Math.max(...levels)]
        : [1, 99];
      return { ...need, range };
    }),
    packages,
  };
}

export function getSolTierForWealth(level: number) {
  return (
    NEEDS_SOL_TIERS.find((t) => t.start <= level && level <= t.end) ||
    NEEDS_SOL_TIERS[NEEDS_SOL_TIERS.length - 1]
  );
}

// ============================================================================
// Company Domain Helpers (Filters, Location Rules, Script Cards, Recent Diffs)
// ============================================================================

export const COMPANY_DLC_OPTIONS = [
  { key: "base", zh: "本体", en: "Base Game", icon: "v3.webp" },
  { key: "dlc008", zh: "Colossus of the South", en: "Colossus of the South", icon: "dlc008.webp" },
  { key: "dlc010", zh: "Sphere of Influence", en: "Sphere of Influence", icon: "dlc010.webp" },
  { key: "dlc011", zh: "Pivot of Empire", en: "Pivot of Empire", icon: "dlc011.webp" },
  { key: "dlc013", zh: "Charters of Commerce", en: "Charters of Commerce", icon: "dlc013.webp" },
  { key: "dlc014", zh: "National Awakening", en: "National Awakening", icon: "dlc014.webp" },
  { key: "dlc016", zh: "Iberian Twilight", en: "Iberian Twilight", icon: "dlc016.webp" },
  { key: "dlc018", zh: "The Great Wave", en: "The Great Wave", icon: "dlc018.webp" },
  { key: "dlc019", zh: "State and Revolution", en: "State and Revolution", icon: "dlc019.webp" },
] as const;

export const COMPANY_DLC_BY_KEY = new Map<string, (typeof COMPANY_DLC_OPTIONS)[number]>(
  COMPANY_DLC_OPTIONS.map((item) => [item.key, item]),
);

export const COMPANY_CATEGORY_OPTIONS = [
  { key: "capitalist_owned", zh: "资本家控股", en: "Capitalist-Owned" },
  { key: "aristocrat_owned", zh: "贵族部分控股", en: "Aristocrat-Owned" },
  { key: "bureaucrat_owned", zh: "官僚部分控股", en: "Bureaucrat-Owned" },
  { key: "shopkeeper_owned", zh: "店主部分控股", en: "Shopkeeper-Owned" },
  { key: "academic_owned", zh: "学者部分控股", en: "Academic-Owned" },
] as const;

export const COMPANY_KIND_OPTIONS = [
  { key: "flavored", zh: "风味公司", en: "Flavored" },
  { key: "basic", zh: "基础公司", en: "Basic" },
  { key: "easter_egg", zh: "彩蛋公司", en: "Easter Egg" },
] as const;

export const COMPANY_PRESTIGE_OPTIONS = [
  { key: "any", zh: "有名贵商品", en: "Has Prestige Goods" },
  { key: "special_only", zh: "仅专属名贵商品", en: "Unique Prestige Only" },
  { key: "generic_only", zh: "仅通用名贵商品", en: "Generic Prestige Only" },
  { key: "none", zh: "无名贵商品", en: "No Prestige Goods" },
] as const;

export const COMPANY_BUILDING_FILTER_EXCLUDED_KEYS: ReadonlySet<string> = new Set([
  "building_gold_field",
  "subsistence_buildings",
]);

export interface CompanyBuildingFilterGroupTemplate {
  key: string;
  labelKey?: string;
  labelZh: string;
  labelEn: string;
  buildingKeys: readonly string[];
}

export interface CompanyBuildingFilterGroup {
  key: string;
  labelKey?: string;
  labelZh: string;
  labelEn: string;
  buildingKeys: string[];
}

export const COMPANY_BUILDING_FILTER_GROUP_TEMPLATES: readonly CompanyBuildingFilterGroupTemplate[] =
  Object.freeze([
    {
      key: "mines",
      labelKey: "board.company.solverGroup.mines",
      labelZh: "矿业",
      labelEn: "Mines",
      buildingKeys: [
        "building_coal_mine",
        "building_iron_mine",
        "building_copper_mine",
        "building_lead_mine",
        "building_sulfur_mine",
        "building_gold_mine",
      ],
    },
    {
      key: "resources",
      labelKey: "board.company.solverGroup.resources",
      labelZh: "其他资源",
      labelEn: "Other resources",
      buildingKeys: [
        "building_fishing_wharf",
        "building_whaling_station",
        "building_logging_camp",
        "building_rubber_plantation",
        "building_oil_rig",
      ],
    },
    {
      key: "agriculture",
      labelKey: "board.company.solverGroup.agriculture",
      labelZh: "农业",
      labelEn: "Agriculture",
      buildingKeys: [
        "building_wheat_farm",
        "building_rye_farm",
        "building_rice_farm",
        "building_maize_farm",
        "building_millet_farm",
        "building_livestock_ranch",
        "building_vineyard",
        "building_coffee_plantation",
        "building_tea_plantation",
        "building_tobacco_plantation",
        "building_opium_plantation",
        "building_banana_plantation",
        "building_sugar_plantation",
        "building_silk_plantation",
        "building_cotton_plantation",
        "building_dye_plantation",
      ],
    },
    {
      key: "light_industry",
      labelKey: "board.company.solverGroup.lightIndustry",
      labelZh: "轻工业",
      labelEn: "Light industry",
      buildingKeys: [
        "building_glassworks",
        "building_textile_mill",
        "building_tooling_workshop",
        "building_furniture_manufactory",
        "building_food_industry",
        "building_shipyard",
        "building_paper_mill",
      ],
    },
    {
      key: "heavy_industry",
      labelZh: "重工业",
      labelEn: "Heavy industry",
      buildingKeys: [
        "building_electrics_industry",
        "building_motor_industry",
        "building_chemical_plant",
        "building_synthetics_plant",
        "building_steel_mill",
        "building_automotive_industry",
        "building_explosives_factory",
      ],
    },
    {
      key: "military_industry",
      labelZh: "军工业",
      labelEn: "Military industry",
      buildingKeys: [
        "building_munition_plant",
        "building_artillery_foundry",
        "building_arms_industry",
      ],
    },
    {
      key: "infrastructure",
      labelKey: "board.company.solverGroup.infrastructure",
      labelZh: "基建及其他",
      labelEn: "Infrastructure and other",
      buildingKeys: [
        "building_power_plant",
        "building_port",
        "building_trade_center",
        "building_railway",
        "building_art_academy",
      ],
    },
  ]);

const COMPANY_BUILDING_FILTER_DEFAULT_POS = new Map<
  string,
  { groupKey: string; order: number }
>(
  COMPANY_BUILDING_FILTER_GROUP_TEMPLATES.flatMap((group) =>
    group.buildingKeys.map((buildingKey, order) => [
      buildingKey,
      { groupKey: group.key, order },
    ]),
  ),
);

function classifyCompanyBuildingFilterGroup(
  buildingKey: string,
  buildingRecord?: BuildingRecord | null,
): string {
  const mapped = COMPANY_BUILDING_FILTER_DEFAULT_POS.get(buildingKey);
  if (mapped) return mapped.groupKey;
  const boardGroupKey = String(buildingRecord?.board_group?.key || "").toLowerCase();
  const categoryKey = String(buildingRecord?.building_group?.category_key || "").toLowerCase();
  const bgKey = String(buildingRecord?.building_group?.key || "").toLowerCase();
  const key = String(buildingKey || "").toLowerCase();
  if (/mine/.test(boardGroupKey) || /mining/.test(bgKey) || /_mine$/.test(key)) {
    return "mines";
  }
  if (
    /resource|extract|logging|fishing|whal|oil|rubber/.test(boardGroupKey) ||
    /resource|extract|logging|fishing|whal|oil|rubber/.test(bgKey) ||
    /_oil_rig$|_logging_camp$|_wharf$|_whaling_station$|_rubber_plantation$/.test(key)
  ) {
    return "resources";
  }
  if (
    /agri|farm|ranch|plantation|agro/.test(boardGroupKey) ||
    /agri|agro|plantation|ranch/.test(bgKey) ||
    /_farm$|_ranch$|_plantation$|_vineyard$/.test(key)
  ) {
    return "agriculture";
  }
  if (
    /military|defense|munition/.test(boardGroupKey) ||
    /military/.test(categoryKey) ||
    /munition|artillery|arms/.test(key)
  ) {
    return "military_industry";
  }
  if (
    /light/.test(boardGroupKey) ||
    /textile|glass|tooling|furniture|food|shipyard|paper/.test(key)
  ) {
    return "light_industry";
  }
  if (
    /heavy/.test(boardGroupKey) ||
    /steel|motor|chemical|synthetic|electric|automotive|explosive/.test(key)
  ) {
    return "heavy_industry";
  }
  return "infrastructure";
}

export function buildCompanyBuildingFilterGroups(
  companies: readonly CompanyRecord[],
  buildingByKey?: ReadonlyMap<string, BuildingRecord> | null,
): CompanyBuildingFilterGroup[] {
  const referencedKeys = new Set<string>();
  for (const company of companies || []) {
    for (const ref of company.building_types || []) {
      const key = extractEconomyRefKey(ref);
      if (key && !COMPANY_BUILDING_FILTER_EXCLUDED_KEYS.has(key)) referencedKeys.add(key);
    }
    for (const ref of company.extension_building_types || []) {
      const key = extractEconomyRefKey(ref);
      if (key && !COMPANY_BUILDING_FILTER_EXCLUDED_KEYS.has(key)) referencedKeys.add(key);
    }
  }
  if (referencedKeys.size === 0) {
    return COMPANY_BUILDING_FILTER_GROUP_TEMPLATES.map((template) => ({
      key: template.key,
      labelKey: template.labelKey,
      labelZh: template.labelZh,
      labelEn: template.labelEn,
      buildingKeys: template.buildingKeys.filter(
        (key) => !COMPANY_BUILDING_FILTER_EXCLUDED_KEYS.has(key),
      ),
    })).filter((group) => group.buildingKeys.length > 0);
  }

  const grouped = new Map<string, string[]>(
    COMPANY_BUILDING_FILTER_GROUP_TEMPLATES.map((template) => [template.key, []]),
  );
  for (const key of referencedKeys) {
    const rec = buildingByKey?.get(key) || null;
    const groupKey = classifyCompanyBuildingFilterGroup(key, rec);
    if (!grouped.has(groupKey)) grouped.set(groupKey, []);
    grouped.get(groupKey)!.push(key);
  }

  return COMPANY_BUILDING_FILTER_GROUP_TEMPLATES.map((template) => {
    const keys = (grouped.get(template.key) || []).slice().sort((left, right) => {
      const leftPos = COMPANY_BUILDING_FILTER_DEFAULT_POS.get(left)?.order ?? Number.MAX_SAFE_INTEGER;
      const rightPos = COMPANY_BUILDING_FILTER_DEFAULT_POS.get(right)?.order ?? Number.MAX_SAFE_INTEGER;
      if (leftPos !== rightPos) return leftPos - rightPos;
      const leftOrder = Number(buildingByKey?.get(left)?.board_group?.item_order ?? Number.MAX_SAFE_INTEGER);
      const rightOrder = Number(buildingByKey?.get(right)?.board_group?.item_order ?? Number.MAX_SAFE_INTEGER);
      if (leftOrder !== rightOrder) return leftOrder - rightOrder;
      return left.localeCompare(right);
    });
    return {
      key: template.key,
      labelKey: template.labelKey,
      labelZh: template.labelZh,
      labelEn: template.labelEn,
      buildingKeys: keys,
    };
  }).filter((group) => group.buildingKeys.length > 0);
}

export function companyMatchesBuildingFilter(
  company: CompanyRecord,
  selectedBuildingKeys: ReadonlySet<string>,
  includeIndustryCharter = false,
): boolean {
  if (selectedBuildingKeys.size === 0) return true;
  for (const ref of company.building_types || []) {
    const key = extractEconomyRefKey(ref);
    if (key && selectedBuildingKeys.has(key)) return true;
  }
  if (includeIndustryCharter) {
    for (const ref of company.extension_building_types || []) {
      const key = extractEconomyRefKey(ref);
      if (key && selectedBuildingKeys.has(key)) return true;
    }
  }
  return false;
}

export interface CompanyLocationRule {
  map?: boolean;
  replaceDerivedLocations?: boolean;
  stateKeys?: string[];
  excludeStateKeys?: string[];
  homelandCultureKeys?: string[];
  stateTraitKeys?: string[];
}

export const COMPANY_LOCATION_RULES: Readonly<Record<string, CompanyLocationRule>> = Object.freeze({
  company_construction_power_bloc: { map: false },
  company_bunge_born: {
    excludeStateKeys: ["STATE_ARAUCANIA", "STATE_PATAGONIA", "STATE_SOUTH_ATLANTIC_ISLANDS"],
  },
  company_argentinian_wine: {
    excludeStateKeys: [
      "STATE_ARAUCANIA",
      "STATE_PATAGONIA",
      "STATE_SOUTH_ATLANTIC_ISLANDS",
      "STATE_CHACO",
      "STATE_CORRIENTES",
      "STATE_ALTO_PARAGUAY",
      "STATE_BAJO_PARAGUAY",
    ],
  },
  company_el_aguila: {
    replaceDerivedLocations: true,
    stateKeys: ["STATE_RIO_GRANDE", "STATE_VERACRUZ", "STATE_WESTERN_CUBA", "STATE_WEST_INDIES"],
  },
  company_imperial_tobacco: {
    replaceDerivedLocations: true,
    stateKeys: [
      "STATE_AZERBAIJAN",
      "STATE_URMIA",
      "STATE_TABRIZ",
      "STATE_MAZANDARAN",
      "STATE_PERSIAN_KURDISTAN",
      "STATE_IRAKAJEMI",
      "STATE_SEMNAN",
      "STATE_KHORASAN",
      "STATE_LURISTAN",
      "STATE_ISFAHAN",
      "STATE_KERMAN",
      "STATE_KHUZESTAN",
      "STATE_FARS",
      "STATE_LARISTAN",
      "STATE_SISTAN",
    ],
  },
  company_john_holt: {
    excludeStateKeys: [
      "STATE_MAURITANIA",
      "STATE_INNER_MAURITANIA",
      "STATE_TIMBUKTU",
      "STATE_NIGER",
      "STATE_WESTERN_MALI",
      "STATE_EASTERN_MALI",
      "STATE_OUTER_HAUSALAND",
      "STATE_EAST_HAUSALAND",
      "STATE_BORNU",
    ],
  },
  company_perskhlopok: {
    excludeStateKeys: [
      "STATE_ARMENIA",
      "STATE_ELIZAVETPOL",
      "STATE_SEMNAN",
      "STATE_BALUCHISTAN",
      "STATE_NORTHERN_BALUCHISTAN",
      "STATE_QUETTA",
      "STATE_PASHTUNISTAN",
    ],
  },
  company_persshelk: {
    excludeStateKeys: [
      "STATE_ELIZAVETPOL",
      "STATE_SEMNAN",
      "STATE_SISTAN",
      "STATE_BALUCHISTAN",
      "STATE_NORTHERN_BALUCHISTAN",
      "STATE_KANDAHAR",
      "STATE_KABUL",
      "STATE_BALKH",
      "STATE_QUETTA",
      "STATE_PASHTUNISTAN",
    ],
  },
  company_standard_oil: {
    replaceDerivedLocations: true,
    stateKeys: ["STATE_FLORIDA", "STATE_ALABAMA", "STATE_MISSISSIPPI", "STATE_OHIO", "STATE_PENNSYLVANIA"],
  },
  company_ralli_brothers: { replaceDerivedLocations: true },
  company_steel_brothers: {
    replaceDerivedLocations: true,
    stateTraitKeys: ["state_trait_burmese_teak"],
  },
  company_cfr: { homelandCultureKeys: ["romanian"] },
  company_ottoman_tobacco_regie: { homelandCultureKeys: ["turkish"] },
  company_sunhwaguk: { homelandCultureKeys: ["korean"] },
  company_uniao_fabril: { homelandCultureKeys: ["portuguese"] },
  company_united_tobacco_factories: { homelandCultureKeys: ["bulgarian"] },
});

export const COMPANY_INITIAL_HEADQUARTERS: Readonly<Record<string, string[]>> = Object.freeze({
  company_dmc: ["STATE_ALSACE_LORRAINE"],
  company_hbc: ["STATE_HOME_COUNTIES"],
  company_east_india_company: ["STATE_HOME_COUNTIES"],
  company_krupp: ["STATE_WESTPHALIA"],
  company_russian_american_company: ["STATE_INGRIA"],
  company_william_cramp: ["STATE_PENNSYLVANIA"],
});

export const COMPANY_LOCATION_GEOGRAPHIC_REGION_STRATEGIC_REGIONS: Readonly<Record<string, string[]>> = Object.freeze({
  geographic_region_nile_basin: ["region_nile_basin"],
  geographic_region_indonesia: ["region_indonesia"],
});

export function getCompanyKindKey(company: CompanyRecord): "flavored" | "basic" | "easter_egg" {
  if (company.is_easter_egg_company || company.company_kind === "easter_egg") return "easter_egg";
  if (company.company_kind === "basic" || company.key.startsWith("company_basic_")) return "basic";
  return "flavored";
}

export function getCompanyOwnershipCategoryKey(company: CompanyRecord): string {
  return company.category || "capitalist_owned";
}

export function getCompanyDlcKey(company: Pick<CompanyRecord, "dlc_key" | "dlc" | "dlc_feature">): string {
  const raw = String(company.dlc_key || company.dlc || "").trim().toLowerCase();
  if (raw && raw !== "base" && raw !== "none") return raw;
  const feat = String(company.dlc_feature || "").trim().toLowerCase();
  if (feat.includes("dlc008") || feat.includes("rp1")) return "dlc008";
  if (feat.includes("dlc010") || feat.includes("ep1")) return "dlc010";
  if (feat.includes("dlc011") || feat.includes("ip2")) return "dlc011";
  if (feat.includes("dlc013") || feat.includes("mp1")) return "dlc013";
  if (feat.includes("dlc014") || feat.includes("ip3")) return "dlc014";
  if (feat.includes("dlc016") || feat.includes("ip4")) return "dlc016";
  if (feat.includes("dlc018")) return "dlc018";
  if (feat.includes("dlc019")) return "dlc019";
  return "base";
}

export function getCompanyPrestigeKindKey(company: CompanyRecord): "none" | "generic_only" | "special_only" | "mixed" {
  if (company.prestige_goods_kind) {
    const k = company.prestige_goods_kind;
    if (k === "none" || k === "generic_only" || k === "special_only" || k === "mixed") return k;
  }
  const goods = company.possible_prestige_goods || [];
  if (goods.length === 0) return "none";
  let hasGeneric = false;
  let hasSpecial = false;
  for (const ref of goods) {
    const key = extractEconomyRefKey(ref);
    if (key.startsWith("prestige_good_generic_")) hasGeneric = true;
    else hasSpecial = true;
  }
  if (hasGeneric && hasSpecial) return "mixed";
  if (hasGeneric) return "generic_only";
  return "special_only";
}

export function getCompanyProsperityModifiers(company: CompanyRecord): ModifierEntry[] {
  return company.prosperity_modifiers || company.prosperity_modifier || [];
}

const COMPANY_CULTURE_COUNTRY_RESTRICTION_RE =
  /\b(?:country_has_primary_culture|any_primary_culture|was_formed_from|cultural_acceptance_base)\b|\bc:[A-Z0-9_]+\s*\?=\s*(?:this|root)\b|\b(?:this|root)\s*\?=\s*c:[A-Z0-9_]+\b/i;

export function companyHasCultureOrCountryRestriction(company: CompanyRecord): boolean {
  const hasRaw =
    company.potential_raw != null || company.attainable_raw != null || company.possible_raw != null;
  if (!hasRaw) {
    return (
      (company.referenced_cultures?.length || 0) > 0 ||
      (company.referenced_countries?.length || 0) > 0
    );
  }
  const scripts = [company.potential_raw, company.attainable_raw, company.possible_raw]
    .filter(Boolean)
    .join("\n");
  return COMPANY_CULTURE_COUNTRY_RESTRICTION_RE.test(scripts);
}

export function companyRequiresIncorporation(company: CompanyRecord): boolean {
  const scripts = [company.potential_raw, company.attainable_raw, company.possible_raw]
    .filter(Boolean)
    .join("\n");
  return /\bis_incorporated\s*=\s*yes\b/.test(scripts);
}

export function companyIsMultiStrategicRegion(
  company: CompanyRecord,
  stateByKey: ReadonlyMap<string, StateRegionRecord>,
): boolean {
  const keys = new Set<string>();
  for (const ref of company.referenced_strategic_regions || []) {
    if (ref?.key && !ref.key.startsWith("region_sea")) keys.add(ref.key);
  }
  for (const ref of company.referenced_state_regions || []) {
    const sr = stateByKey.get(ref.key);
    if (!sr || isSeaStateRegion(sr)) continue;
    for (const strat of sr.strategic_regions || []) {
      if (strat?.key) keys.add(strat.key);
    }
  }
  return keys.size >= 2;
}

export function getCompanyRecentUpdates(company: CompanyRecord): CompanyRecentUpdateEntry[] {
  if (Array.isArray(company.recent_updates) && company.recent_updates.length > 0) {
    return company.recent_updates;
  }
  if (company.recent_update_kind) {
    return [
      {
        kind: company.recent_update_kind,
        fields: company.recent_update_fields,
        before: company.recent_update_before,
      },
    ];
  }
  return [];
}

export function companyDetailLocationMapEnabled(company: CompanyRecord): boolean {
  if (!company || getCompanyKindKey(company) === "easter_egg") return false;
  if (company.key.startsWith("company_basic_")) return false;
  const rule = COMPANY_LOCATION_RULES[company.key];
  return rule?.map !== false;
}

export interface CompanyLocationResolution {
  enabled: boolean;
  hqKeys: Set<string>;
  eligibleKeys: Set<string>;
  allKeys: string[];
}

export function resolveCompanyLocationStates(
  company: CompanyRecord,
  ctx: {
    stateRegions: StateRegionRecord[];
    stateByKey: ReadonlyMap<string, StateRegionRecord>;
    strategicByKey: ReadonlyMap<string, StrategicRegionRecord>;
    geographicByKey: ReadonlyMap<string, GeographicRegionRecord>;
  },
): CompanyLocationResolution {
  if (!companyDetailLocationMapEnabled(company)) {
    return { enabled: false, hqKeys: new Set(), eligibleKeys: new Set(), allKeys: [] };
  }
  const rule = COMPANY_LOCATION_RULES[company.key] || {};
  const excluded = new Set(rule.excludeStateKeys || []);

  const hqKeys = new Set<string>();
  for (const ref of company.preferred_headquarters || []) {
    if (ref?.key) hqKeys.add(ref.key);
  }
  for (const key of COMPANY_INITIAL_HEADQUARTERS[company.key] || []) {
    hqKeys.add(key);
  }

  const derived = new Set<string>();
  if (!rule.replaceDerivedLocations) {
    for (const ref of company.referenced_state_regions || []) {
      if (ref?.key) derived.add(ref.key);
    }
    for (const ref of company.referenced_strategic_regions || []) {
      const sr = ctx.strategicByKey.get(ref.key);
      for (const st of sr?.states || []) {
        if (st?.key) derived.add(st.key);
      }
    }
    for (const ref of company.referenced_geographic_regions || []) {
      const gr = ctx.geographicByKey.get(ref.key);
      for (const st of gr?.state_regions || []) {
        if (st?.key) derived.add(st.key);
      }
      for (const srRef of gr?.strategic_regions || []) {
        const sr = ctx.strategicByKey.get(srRef.key);
        for (const st of sr?.states || []) {
          if (st?.key) derived.add(st.key);
        }
      }
      for (const srKey of COMPANY_LOCATION_GEOGRAPHIC_REGION_STRATEGIC_REGIONS[ref.key] || []) {
        const sr = ctx.strategicByKey.get(srKey);
        for (const st of sr?.states || []) {
          if (st?.key) derived.add(st.key);
        }
      }
    }
    const raw = [company.potential_raw, company.attainable_raw, company.possible_raw]
      .filter(Boolean)
      .join("\n");
    if (raw) {
      const homelandCultures = new Set(
        [...raw.matchAll(/\bis_homeland\s*=\s*cu:([a-z0-9_]+)\b/g)].map((m) => m[1]),
      );
      if (homelandCultures.size > 0) {
        for (const st of ctx.stateRegions) {
          if ((st.homeland_cultures || []).some((c) => homelandCultures.has(extractEconomyRefKey(c)))) {
            derived.add(st.key);
          }
        }
      }
      const traits = new Set(
        [...raw.matchAll(/\bhas_state_trait\s*=\s*(state_trait_[a-z0-9_]+)\b/g)].map((m) => m[1]),
      );
      if (traits.size > 0) {
        for (const st of ctx.stateRegions) {
          if ((st.traits || []).some((tr) => traits.has(extractEconomyRefKey(tr)))) {
            derived.add(st.key);
          }
        }
      }
    }
  }

  if (rule.homelandCultureKeys?.length) {
    const cSet = new Set(rule.homelandCultureKeys);
    for (const st of ctx.stateRegions) {
      if ((st.homeland_cultures || []).some((c) => cSet.has(extractEconomyRefKey(c)))) {
        derived.add(st.key);
      }
    }
  }
  if (rule.stateTraitKeys?.length) {
    const tSet = new Set(rule.stateTraitKeys);
    for (const st of ctx.stateRegions) {
      if ((st.traits || []).some((tr) => tSet.has(extractEconomyRefKey(tr)))) {
        derived.add(st.key);
      }
    }
  }
  for (const key of rule.stateKeys || []) {
    derived.add(key);
  }

  const validHq = new Set<string>();
  const validEligible = new Set<string>();
  const allSet = new Set<string>();

  const isLandState = (key: string) => {
    const st = ctx.stateByKey.get(key);
    return Boolean(st && !isSeaStateRegion(st) && !excluded.has(key));
  };

  for (const key of hqKeys) {
    if (isLandState(key)) {
      validHq.add(key);
      allSet.add(key);
    }
  }
  for (const key of derived) {
    if (isLandState(key)) {
      if (!validHq.has(key)) validEligible.add(key);
      allSet.add(key);
    }
  }

  return {
    enabled: allSet.size > 0,
    hqKeys: validHq,
    eligibleKeys: validEligible,
    allKeys: [...allSet],
  };
}

/**
 * Frozen DESIGN_LANGUAGE.md Section 5 company condition section order:
 * potential -> attainable -> possible (+ optional prestige_goods_trigger).
 */
export function buildCompanyScriptSections(
  company: CompanyRecord | null | undefined,
  locale: Locale,
): ScriptSectionInput[] {
  if (!company) return [];
  const sections: ScriptSectionInput[] = [];
  const push = (key: string, zh: string, en: string, raw: string | undefined) => {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return;
    sections.push({
      key,
      title: pickBilingualText(locale, zh, en),
      raw: trimmed,
      scope: "country",
      mode: "trigger",
    });
  };
  push("potential", "潜在条件", "Potential", company.potential_raw);
  push("attainable", "可获得条件", "Attainable", company.attainable_raw);
  push("possible", "成立条件", "Possible", company.possible_raw);
  push("prestige_goods_trigger", "名贵商品解锁条件", "Prestige Good Unlock", company.prestige_goods_trigger_raw);
  return sections;
}

const ECONOMY_INVERSE_MODIFIER_RE =
  /(?:radicals|radicalism|mortality|turmoil|cost_mult|cost_add|infamy|expenses|pollution|devastation|starvation|tax_waste|decay|unrest|illiteracy)/i;

export function resolveEconomyModifierTone(entry: ModifierEntry): ModifierEffectTone {
  const num = Number(entry.value);
  if (!Number.isFinite(num) || num === 0) return "neutral";
  const base = getModifierEffectTone(entry);
  if (base !== "neutral") return base;
  if (ECONOMY_INVERSE_MODIFIER_RE.test(String(entry.key || ""))) {
    return num > 0 ? "negative" : "positive";
  }
  return num > 0 ? "positive" : "negative";
}

export function formatEconomyModifierValue(entry: ModifierEntry, i18n: I18nRuntime): string {
  const locVal = entityText(i18n, entry, "value", "");
  if (locVal) return locVal;
  if (typeof entry.value_raw === "string" && entry.value_raw.trim()) {
    const rawNum = Number(entry.value_raw);
    if (Number.isFinite(rawNum) && /_mult$|_impact$/i.test(entry.key)) {
      const pct = Math.round(rawNum * 10000) / 100;
      return `${pct > 0 ? "+" : ""}${pct}%`;
    }
    return entry.value_raw.trim();
  }
  const num = Number(entry.value);
  if (!Number.isFinite(num)) return "";
  if (/_mult$|_impact$|_throughput_add$|_efficiency_add$/i.test(entry.key)) {
    const pct = Math.round(num * 10000) / 100;
    return `${pct > 0 ? "+" : ""}${pct}%`;
  }
  const rounded = Math.round(num * 100) / 100;
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}

export function resolveAssetUrlSafe(path?: string | null): string {
  return assetUrl(path);
}

export type GoodsSubRoute =
  | { panel: "list"; key: string }
  | { panel: "prestige"; key: string }
  | { panel: "needs"; key: "" }
  | { panel: "wealth"; key: "" };

export function parseGoodsSubRoute(routePath: string): GoodsSubRoute {
  if (
    routePath === "/goods/needs/wealth" ||
    routePath === "/goods/wealth" ||
    routePath === "/pop/needs/wealth"
  ) {
    return { panel: "wealth", key: "" };
  }
  if (
    routePath === "/goods/needs" ||
    routePath === "/goods/needs/substitutes" ||
    routePath === "/pop/needs" ||
    routePath === "/pop/needs/substitutes"
  ) {
    return { panel: "needs", key: "" };
  }
  if (routePath === "/goods/prestige") return { panel: "prestige", key: "" };
  const pgMatch = /^\/goods\/prestige\/([^/?#]+)$/.exec(routePath);
  if (pgMatch) return { panel: "prestige", key: decodeURIComponent(pgMatch[1]) };
  const gMatch = /^\/goods\/([^/?#]+)$/.exec(routePath);
  if (gMatch) {
    const key = decodeURIComponent(gMatch[1]);
    if (key.startsWith("prestige_good_")) return { panel: "prestige", key };
    return { panel: "list", key };
  }
  return { panel: "list", key: "" };
}

export function extractLawKeyFromCondition(cond: {
  key?: unknown;
  law_key?: unknown;
  raw?: unknown;
}): string {
  if (typeof cond.key === "string" && cond.key.trim()) return cond.key.trim();
  if (typeof cond.law_key === "string" && cond.law_key.trim()) return cond.law_key.trim();
  const matched = String(cond.raw || "").match(/\blaw_(?!type\b)[a-z0-9_]+\b/);
  return matched ? matched[0] : "";
}
