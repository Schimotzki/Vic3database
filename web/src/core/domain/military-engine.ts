import { assetUrl, entityText, formatNumber, type I18nRuntime, tLocale } from "@/core/i18n";
import { normalizeModChange } from "@/core/site-manifest";
import type {
  CombatUnitGroupRecord,
  CombatUnitTypeRecord,
  Locale,
  MilitaryModifierEntry,
  MilitaryTechRef,
  MobilizationOptionGroupRecord,
  MobilizationOptionRecord,
  ModChangeInfo,
  ShipGroupRecord,
  ShipModificationRecord,
  ShipTypeRecord,
  SiteId,
  TechnologyRecord,
} from "@/core/types";

export type MilitaryBranch = "army" | "navy" | "general";
export type MilitaryTopic =
  | "units"
  | "mobilization"
  | "ships"
  | "modifications"
  | "composer"
  | "tactics"
  | "overview";

export interface ParsedMilitaryRoute {
  branch: MilitaryBranch;
  topic: MilitaryTopic;
  selectedKey: string;
}

export const MILITARY_CULTURE_GRAPHICS_OPTIONS: ReadonlyArray<{
  key: string;
  labelKey: string;
  zh: string;
  en: string;
}> = [
  { key: "default", labelKey: "board.military.cultureGraphics.default", zh: "欧洲（默认）", en: "European (Default)" },
  { key: "east_asian", labelKey: "board.military.cultureGraphics.east_asian", zh: "东亚", en: "East Asian" },
  { key: "south_asian", labelKey: "board.military.cultureGraphics.south_asian", zh: "南亚", en: "South Asian" },
  { key: "african", labelKey: "board.military.cultureGraphics.african", zh: "非洲", en: "African" },
  { key: "arabic", labelKey: "board.military.cultureGraphics.arabic", zh: "阿拉伯", en: "Arabic" },
  { key: "decentralised_americas", labelKey: "board.military.cultureGraphics.decentralised_americas", zh: "美洲原住民", en: "Indigenous Americas" },
  { key: "polynesian", labelKey: "board.military.cultureGraphics.polynesian", zh: "波利尼西亚", en: "Polynesian" },
];

export const MILITARY_SHIP_CORE_SLOTS = [
  "ship_mod_slot_armor",
  "ship_mod_slot_guns",
  "ship_mod_slot_propulsion",
  "ship_mod_slot_range",
] as const;

export const MILITARY_SHIP_CORE_STAT_ORDER = [
  "ship_hit_points_max_add",
  "ship_armor_add",
  "ship_hull_damage_add",
  "ship_crew_damage_add",
  "ship_critical_hit_chance_add",
  "ship_critical_hit_multiplier_add",
  "ship_accuracy_add",
  "ship_movement_speed_add",
  "ship_vulnerability_add",
  "ship_screening_add",
  "ship_crew_max_add",
  "ship_supply_capacity_add",
] as const;

export const MILITARY_SHIP_SECONDARY_STAT_ORDER = [
  "ship_visibility_add",
  "ship_detection_add",
  "ship_readiness_gain_add",
  "ship_power_projection_add",
  "ship_blockade_strength_add",
  "ship_carrying_capacity_add",
  "ship_marine_capacity_add",
  "ship_max_distance_to_port_add",
  "ship_construction_progress_max_add",
] as const;

export const MILITARY_STAT_ICON_MAP: Readonly<Record<string, string>> = {
  unit_offense_add: "/assets/military-stats/offense.webp",
  unit_defense_add: "/assets/military-stats/defense.webp",
  max_manpower: "/assets/military-stats/manpower.webp",
  supply_capacity: "/assets/military-stats/overseas_supply.webp",
  unit_morale_loss_add: "/assets/military-stats/morale.webp",
  unit_morale_loss_mult: "/assets/military-stats/morale.webp",
  unit_morale_damage_mult: "/assets/military-stats/morale.webp",
  unit_morale_recovery_mult: "/assets/military-stats/morale.webp",
  ship_hit_points_max_add: "/assets/military-stats/hull_healthpoints_navy.webp",
  ship_crew_max_add: "/assets/military-stats/total_crew_navy.webp",
  ship_armor_add: "/assets/military-stats/armor_navy.webp",
  ship_movement_speed_add: "/assets/military-stats/speed_navy.webp",
  ship_supply_capacity_add: "/assets/military-stats/supplies_navy.webp",
  ship_carrying_capacity_add: "/assets/military-stats/carry_capacity_navy.webp",
  ship_marine_capacity_add: "/assets/military-stats/marine_capacity.webp",
  ship_hull_damage_add: "/assets/military-stats/hull_damage_navy.webp",
  ship_hull_damage_mult: "/assets/military-stats/hull_damage_navy.webp",
  ship_crew_damage_add: "/assets/military-stats/crew_damage_navy.webp",
  ship_crew_damage_mult: "/assets/military-stats/crew_damage_navy.webp",
  ship_critical_hit_chance_add: "/assets/military-stats/critical_chance_navy.webp",
  ship_critical_hit_chance_mult: "/assets/military-stats/critical_chance_navy.webp",
  ship_critical_hit_multiplier_add: "/assets/military-stats/critical_damage_navy.webp",
  ship_accuracy_add: "/assets/military-stats/accuracy.webp",
  ship_accuracy_mult: "/assets/military-stats/accuracy.webp",
  ship_readiness_gain_add: "/assets/military-stats/readiness_gain.webp",
  ship_readiness_gain_mult: "/assets/military-stats/readiness_gain.webp",
  ship_vulnerability_add: "/assets/military-stats/vulnerability.webp",
  ship_vulnerability_mult: "/assets/military-stats/vulnerability.webp",
  ship_screening_add: "/assets/military-stats/screening.webp",
  ship_screening_mult: "/assets/military-stats/screening.webp",
  ship_detection_add: "/assets/military-stats/detection_navy.webp",
  ship_detection_mult: "/assets/military-stats/detection_navy.webp",
  ship_visibility_add: "/assets/military-stats/visibility.webp",
  ship_visibility_mult: "/assets/military-stats/visibility.webp",
  ship_blockade_strength_add: "/assets/military-stats/blockade_strength_navy.webp",
  ship_blockade_strength_mult: "/assets/military-stats/blockade_strength_navy.webp",
  ship_supply_efficiency_add: "/assets/military-stats/supplies_navy.webp",
  ship_power_projection_add: "/assets/military-stats/project_power.webp",
  ship_power_projection_mult: "/assets/military-stats/project_power.webp",
  ship_construction_progress_max_add: "/assets/military-stats/ship_construction.webp",
  ship_suffered_hull_damage_mult: "/assets/military-stats/hull_damage_navy.webp",
  ship_suffered_crew_damage_mult: "/assets/military-stats/crew_damage_navy.webp",
  ship_suffered_crit_chance_mult: "/assets/military-stats/critical_chance_navy.webp",
  ship_suffered_accuracy_mult: "/assets/military-stats/accuracy.webp",
  ship_battle_condition_accuracy_penalty_mult: "/assets/military-stats/accuracy.webp",
  ship_naval_invasion_efficiency_mult: "/assets/military-stats/marine_capacity.webp",
  flagship: "/assets/military-stats/flagship.webp",
};

const NEGATIVE_IS_GOOD_KEYS = new Set<string>([
  "ship_battle_condition_accuracy_penalty_mult",
  "ship_suffered_hull_damage_mult",
  "ship_suffered_crew_damage_mult",
  "ship_suffered_crit_chance_mult",
  "ship_suffered_accuracy_mult",
  "ship_vulnerability_add",
  "ship_vulnerability_mult",
  "ship_visibility_add",
  "ship_visibility_mult",
  "unit_morale_loss_add",
  "unit_morale_loss_mult",
]);

export function parseMilitaryRoute(routePath: string): ParsedMilitaryRoute {
  const clean = routePath.replace(/\/+$/, "") || "/military/army/units";
  const segs = clean.split("/").filter(Boolean);
  // segs[0] === "military"
  const branchRaw = segs[1] || "army";
  if (branchRaw === "general") {
    return { branch: "general", topic: "overview", selectedKey: "" };
  }
  if (branchRaw === "navy") {
    const topicRaw = segs[2] || "ships";
    if (topicRaw === "modifications") {
      return {
        branch: "navy",
        topic: "modifications",
        selectedKey: segs[3] ? decodeURIComponent(segs[3]) : "",
      };
    }
    if (topicRaw === "composer") {
      return { branch: "navy", topic: "composer", selectedKey: "" };
    }
    if (topicRaw === "tactics") {
      return { branch: "navy", topic: "tactics", selectedKey: "" };
    }
    return {
      branch: "navy",
      topic: "ships",
      selectedKey: segs[3] ? decodeURIComponent(segs[3]) : "",
    };
  }
  const topicRaw = segs[2] || "units";
  if (topicRaw === "mobilization") {
    return {
      branch: "army",
      topic: "mobilization",
      selectedKey: segs[3] ? decodeURIComponent(segs[3]) : "",
    };
  }
  if (topicRaw === "composer") {
    return { branch: "army", topic: "composer", selectedKey: "" };
  }
  if (topicRaw === "tactics") {
    return { branch: "army", topic: "tactics", selectedKey: "" };
  }
  return {
    branch: "army",
    topic: "units",
    selectedKey: segs[3] ? decodeURIComponent(segs[3]) : "",
  };
}

export function getMilitaryStatIconUrl(key: string): string {
  if (MILITARY_STAT_ICON_MAP[key]) return MILITARY_STAT_ICON_MAP[key];
  if (key.endsWith("_accuracy_mult")) return "/assets/military-stats/accuracy.webp";
  return "";
}

export function getCombatUnitImageUrl(
  unit: CombatUnitTypeRecord | null | undefined,
  cultureGraphics = "default",
): string {
  if (!unit) return "";
  const images = unit.combat_unit_images || [];
  if (cultureGraphics !== "default") {
    const matched = images.find(
      (item) => Array.isArray(item.graphics) && item.graphics.includes(cultureGraphics),
    );
    if (matched?.site_path) return assetUrl(matched.site_path);
  }
  const fallback = images.find((item) => item.is_fallback);
  if (fallback?.site_path) return assetUrl(fallback.site_path);
  if (unit.icon?.site_path) return assetUrl(unit.icon.site_path);
  return `/assets/combat-units/${encodeURIComponent(unit.key)}.webp`;
}

export function getShipImageUrl(ship: ShipTypeRecord | null | undefined): string {
  if (!ship) return "";
  if (ship.icon?.site_path) return assetUrl(ship.icon.site_path);
  return `/assets/ship-types/${encodeURIComponent(ship.key)}.webp`;
}

export function getMobilizationIconUrl(opt: MobilizationOptionRecord | null | undefined): string {
  if (!opt) return "";
  if (opt.icon?.site_path) return assetUrl(opt.icon.site_path);
  return `/assets/mobilization-options/${encodeURIComponent(opt.key)}.webp`;
}

export function getMilitaryDisplayName(
  item: { key: string; display_name?: string; loc?: Record<string, string | undefined> } | null | undefined,
  i18n: I18nRuntime,
): string {
  if (!item) return "";
  if (item.display_name) return item.display_name;
  return entityText(i18n, item, "name", entityText(i18n, item, "nameFallback", item.key));
}

export function getMilitaryDescription(
  item: { key: string; loc?: Record<string, string | undefined> } | null | undefined,
  i18n: I18nRuntime,
): string {
  if (!item) return "";
  return entityText(i18n, item, "description", "");
}

export function getMilitaryModChange(
  record:
    | CombatUnitGroupRecord
    | CombatUnitTypeRecord
    | ShipGroupRecord
    | ShipTypeRecord
    | ShipModificationRecord
    | MobilizationOptionGroupRecord
    | MobilizationOptionRecord
    | null
    | undefined,
  siteId: SiteId,
): ModChangeInfo | null {
  if (!record || siteId === "vic3") return null;
  return normalizeModChange(record, siteId);
}

export function formatMilitaryModifierValue(
  mod: MilitaryModifierEntry,
  locale: Locale,
  overrideValue: number | null = null,
): string {
  if (mod.is_boolean && overrideValue === null) {
    return mod.value_raw === "yes" ? (tLocale(locale, "ui.yes", "Yes")) : tLocale(locale, "ui.no", "No");
  }
  const num = Number(overrideValue !== null ? overrideValue : mod.value);
  if (!Number.isFinite(num)) return String(mod.value_raw || "");
  if (mod.is_percent) {
    const pct = num * 100;
    const dec = Number.isInteger(mod.decimals) ? mod.decimals! : 2;
    const rounded = Number(pct.toFixed(dec));
    const sign = rounded > 0 ? "+" : "";
    return `${sign}${formatNumber(rounded, locale, dec)}%`;
  }
  const dec = Number.isInteger(mod.decimals) ? Math.max(mod.decimals!, 3) : 3;
  const rounded = Number(num.toFixed(dec));
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${formatNumber(rounded, locale, dec)}`;
}

export function formatMilitaryAbsoluteValue(
  mod: MilitaryModifierEntry,
  locale: Locale,
  overrideValue: number | null = null,
): string {
  const num = Number(overrideValue !== null ? overrideValue : mod.value);
  if (!Number.isFinite(num)) return String(mod.value_raw || "—");
  if (mod.is_percent) {
    const pct = num * 100;
    const dec = Number.isInteger(mod.decimals) ? mod.decimals! : 2;
    return `${formatNumber(Number(pct.toFixed(dec)), locale, dec)}%`;
  }
  const dec = Number.isInteger(mod.decimals) ? Math.max(mod.decimals!, 3) : 3;
  return formatNumber(Number(num.toFixed(dec)), locale, dec);
}

export function getMilitaryPolarityClass(
  mod: MilitaryModifierEntry,
  overrideValue: number | null = null,
): "is-good" | "is-bad" | "is-neutral" {
  const num = Number(overrideValue !== null ? overrideValue : mod.value);
  if (!Number.isFinite(num) || Math.abs(num) < 1e-9) return "is-neutral";
  const color = NEGATIVE_IS_GOOD_KEYS.has(mod.key) ? "bad" : mod.color || "neutral";
  if (color === "bad") return num > 0 ? "is-bad" : "is-good";
  if (color === "good") return num > 0 ? "is-good" : "is-bad";
  return "is-neutral";
}

export function getMilitaryTechLabel(
  ref: MilitaryTechRef | string,
  byTech: ReadonlyMap<string, TechnologyRecord>,
  i18n: I18nRuntime,
): { key: string; label: string } {
  const key = typeof ref === "string" ? ref : ref.key;
  const tech = byTech.get(key);
  if (tech) return { key, label: entityText(i18n, tech, "name", key) };
  if (typeof ref !== "string") {
    return { key, label: entityText(i18n, ref, "name", key) };
  }
  return { key, label: key };
}

export function matchesMilitarySearch(
  item: {
    key: string;
    display_name?: string;
    name_en?: string;
    name_zh?: string;
    unlocking_technologies?: Array<MilitaryTechRef | string>;
    loc?: Record<string, string | undefined>;
  },
  query: string,
  byTech: ReadonlyMap<string, TechnologyRecord>,
  i18n: I18nRuntime,
  extraTokens: string[] = [],
): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  const techParts = (item.unlocking_technologies || []).flatMap((ref) => {
    const resolved = getMilitaryTechLabel(ref, byTech, i18n);
    return [resolved.key, resolved.label];
  });
  const blob = [
    getMilitaryDisplayName(item, i18n),
    getMilitaryDescription(item, i18n),
    item.key,
    item.name_en,
    item.name_zh,
    ...techParts,
    ...extraTokens,
  ]
    .filter(Boolean)
    .join("\n")
    .toLocaleLowerCase();
  return blob.includes(needle);
}

/* ───────────────────────── Mobilization Penalties ───────────────────────── */

export interface MobilizationPenaltyEffect {
  stat: "organization" | "morale";
  pct: number;
}

export interface MobilizationPenaltyEntry {
  timing: "activate_mobilized" | "deactivate" | "deactivate_mobilized";
  effects: MobilizationPenaltyEffect[];
}

export function parseMobilizationPenaltyBlock(raw?: string | null): MobilizationPenaltyEffect[] {
  const text = String(raw || "");
  if (!text) return [];
  const effects: MobilizationPenaltyEffect[] = [];
  const patterns: Array<{ stat: "organization" | "morale"; re: RegExp }> = [
    { stat: "organization", re: /add_organization\s*=\s*\{[\s\S]*?multiply\s*=\s*(-?[\d.]+)/g },
    { stat: "morale", re: /add_morale\s*=\s*\{[\s\S]*?multiply\s*=\s*(-?[\d.]+)/g },
  ];
  for (const { stat, re } of patterns) {
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
      const mult = Number(match[1]);
      if (Number.isFinite(mult) && Math.abs(mult) > 1e-9) {
        effects.push({ stat, pct: Math.round(mult * 100) });
      }
    }
  }
  return effects;
}

export function parseMobilizationPenalties(
  opt: MobilizationOptionRecord | null | undefined,
): MobilizationPenaltyEntry[] {
  if (!opt) return [];
  const rawEntries: Array<{ timing: MobilizationPenaltyEntry["timing"]; raw?: string }> = [
    { timing: "activate_mobilized", raw: opt.on_activate_while_mobilized_raw },
    { timing: "deactivate", raw: opt.on_deactivate_raw },
    { timing: "deactivate_mobilized", raw: opt.on_deactivate_while_mobilized_raw },
  ];
  return rawEntries
    .map(({ timing, raw }) => ({ timing, effects: parseMobilizationPenaltyBlock(raw) }))
    .filter((entry) => entry.effects.length > 0);
}

export function summarizeMobilizationPenalty(
  opt: MobilizationOptionRecord | null | undefined,
  locale: Locale,
): { text: string; locked: boolean } | null {
  if (!opt) return null;
  if (opt.can_be_turned_off === false) {
    return { text: tLocale(locale, "v2.ui.621fee57", "Cannot be turned off"), locked: true };
  }
  const entries = parseMobilizationPenalties(opt);
  if (entries.length === 0) return null;

  const fmtEff = (eff: MobilizationPenaltyEffect) => {
    const statLabel = eff.stat === "organization"
      ? tLocale(locale, "board.military.penalty.organization", "Organization")
      : tLocale(locale, "board.military.penalty.morale", "Morale");
    return `${statLabel} ${eff.pct > 0 ? "+" : ""}${formatNumber(eff.pct, locale, 0)}%`;
  };
  const act = entries.find((e) => e.timing === "activate_mobilized");
  const deact = entries.find((e) => e.timing === "deactivate");
  const deactMob = entries.find((e) => e.timing === "deactivate_mobilized");
  const sig = (e?: MobilizationPenaltyEntry) =>
    (e?.effects || []).map((x) => `${x.stat}:${x.pct}`).join(",");

  if (act && deact && !deactMob && sig(act) === sig(deact)) {
    const effText = act.effects.map(fmtEff).join(" / ");
    return {
      text: tLocale(locale, "v2.ui.2da1d1d5", "On toggle: {v0}", { v0: effText }),
      locked: false,
    };
  }

  const shortLabel = (timing: MobilizationPenaltyEntry["timing"]) => {
    if (timing === "activate_mobilized") return tLocale(locale, "board.military.penalty.activateMobShort", "On");
    if (timing === "deactivate") return tLocale(locale, "board.military.penalty.deactivateShort", "Off");
    return tLocale(locale, "board.military.penalty.deactivateMobShort", "War Off");
  };

  return {
    text: entries.map((e) => `${shortLabel(e.timing)} ${e.effects.map(fmtEff).join(" / ")}`).join(" · "),
    locked: false,
  };
}

/* ───────────────────────── Ship Designer & Delta Engine ───────────────────────── */

export interface ShipConfigState {
  slots: Record<string, string>;
  utilities: string[];
}

export interface ComputedShipModifier extends MilitaryModifierEntry {
  base_value: number;
  final_value: number;
  delta: number;
}

export interface ComputedShipGood extends MilitaryModifierEntry {
  value: number;
  delta: number;
}

export interface ComputedShipStats {
  selectedMods: ShipModificationRecord[];
  effectiveModifiers: ComputedShipModifier[];
  extraModifiers: MilitaryModifierEntry[];
  effectiveAgainst: ComputedShipModifier[];
  constructionGoods: ComputedShipGood[];
}

export function getShipDefaultSlots(ship: ShipTypeRecord | null | undefined): Record<string, string> {
  const slots: Record<string, string> = {};
  if (!ship) return slots;
  for (const slotKey of MILITARY_SHIP_CORE_SLOTS) {
    const modKeys = ship.modifications?.[slotKey];
    if (!Array.isArray(modKeys) || modKeys.length === 0) continue;
    const mediumKey = modKeys.find((k) => k.endsWith("_medium"));
    slots[slotKey] = mediumKey || modKeys[Math.floor((modKeys.length - 1) / 2)];
  }
  return slots;
}

export function createDefaultShipConfig(ship: ShipTypeRecord | null | undefined): ShipConfigState {
  return {
    slots: getShipDefaultSlots(ship),
    utilities: [],
  };
}

export function isShipConfigDefault(
  ship: ShipTypeRecord | null | undefined,
  config: ShipConfigState | null | undefined,
): boolean {
  if (!ship || !config) return true;
  if ((config.utilities || []).length > 0) return false;
  const defaults = getShipDefaultSlots(ship);
  for (const slotKey of MILITARY_SHIP_CORE_SLOTS) {
    if ((config.slots?.[slotKey] || "") !== (defaults[slotKey] || "")) return false;
  }
  return true;
}

function evaluateShipStatsRaw(
  ship: ShipTypeRecord,
  config: ShipConfigState,
  byShipMod: ReadonlyMap<string, ShipModificationRecord>,
) {
  const selectedMods = [...Object.values(config.slots || {}), ...(config.utilities || [])]
    .map((key) => byShipMod.get(key))
    .filter((m): m is ShipModificationRecord => Boolean(m));

  const modAdds = new Map<string, number>();
  const modMults = new Map<string, number>();
  const modObjects = new Map<string, MilitaryModifierEntry>();
  const extraAgainst = new Map<string, number>();

  for (const mod of selectedMods) {
    for (const m of mod.modifiers || []) {
      modObjects.set(m.key, m);
      if (m.key.startsWith("ship_battle_against_ship_type_")) {
        extraAgainst.set(m.key, (extraAgainst.get(m.key) || 0) + Number(m.value || 0));
      } else if (m.key.endsWith("_mult")) {
        modMults.set(m.key, (modMults.get(m.key) || 0) + Number(m.value || 0));
      } else {
        modAdds.set(m.key, (modAdds.get(m.key) || 0) + Number(m.value || 0));
      }
    }
  }

  const baseStatKeys = new Set((ship.modifiers || []).map((m) => m.key));
  const consumedMultKeys = new Set<string>();

  const effectiveModifiers = (ship.modifiers || []).map((baseMod) => {
    const baseVal = Number(baseMod.value || 0);
    const addVal = modAdds.get(baseMod.key) || 0;
    const multKey = baseMod.key.endsWith("_add") ? baseMod.key.replace(/_add$/, "_mult") : "";
    const multVal = multKey ? modMults.get(multKey) || 0 : 0;
    if (multKey && modMults.has(multKey)) consumedMultKeys.add(multKey);
    const finalVal = (baseVal + addVal) * (1 + multVal);
    return {
      ...baseMod,
      base_value: baseVal,
      final_value: finalVal,
    };
  });

  const extraModifiers: MilitaryModifierEntry[] = [];
  for (const [key, val] of [...modAdds.entries(), ...modMults.entries()]) {
    if (baseStatKeys.has(key) || consumedMultKeys.has(key)) continue;
    const sample = modObjects.get(key);
    if (!sample) continue;
    extraModifiers.push({
      ...sample,
      value: val,
    });
  }

  const effectiveAgainst = (ship.against_ship_type_modifiers || []).map((baseMod) => {
    const addVal = extraAgainst.get(baseMod.key) || 0;
    const baseVal = Number(baseMod.value || 0);
    return {
      ...baseMod,
      base_value: baseVal,
      final_value: baseVal + addVal,
    };
  });

  const goodsMap = new Map<string, MilitaryModifierEntry & { value: number }>();
  for (const g of ship.construction_goods || []) {
    const gk = g.good_key || g.key;
    goodsMap.set(gk, { ...g, value: Number(g.value || 0) });
  }
  for (const mod of selectedMods) {
    for (const g of mod.construction_goods || []) {
      const gk = g.good_key || g.key;
      const prev = goodsMap.get(gk);
      if (prev) {
        prev.value += Number(g.value || 0);
      } else {
        goodsMap.set(gk, { ...g, value: Number(g.value || 0) });
      }
    }
  }

  return {
    selectedMods,
    effectiveModifiers,
    extraModifiers,
    effectiveAgainst,
    goodsMap,
  };
}

export function computeShipEffectiveStats(
  ship: ShipTypeRecord,
  config: ShipConfigState,
  byShipMod: ReadonlyMap<string, ShipModificationRecord>,
): ComputedShipStats {
  const current = evaluateShipStatsRaw(ship, config, byShipMod);
  const baseline = evaluateShipStatsRaw(
    ship,
    { slots: getShipDefaultSlots(ship), utilities: [] },
    byShipMod,
  );

  const baselineModVal = new Map(baseline.effectiveModifiers.map((m) => [m.key, m.final_value]));
  const baselineAgainstVal = new Map(baseline.effectiveAgainst.map((m) => [m.key, m.final_value]));

  const effectiveModifiers: ComputedShipModifier[] = current.effectiveModifiers.map((m) => {
    const baseLine = baselineModVal.has(m.key) ? baselineModVal.get(m.key)! : m.base_value;
    return {
      ...m,
      delta: m.final_value - baseLine,
    };
  });

  const effectiveAgainst: ComputedShipModifier[] = current.effectiveAgainst.map((m) => {
    const baseLine = baselineAgainstVal.has(m.key) ? baselineAgainstVal.get(m.key)! : m.base_value;
    return {
      ...m,
      delta: m.final_value - baseLine,
    };
  });

  const constructionGoods: ComputedShipGood[] = [];
  for (const [gk, g] of current.goodsMap.entries()) {
    const baseQty = baseline.goodsMap.get(gk)?.value || 0;
    constructionGoods.push({
      ...g,
      delta: g.value - baseQty,
    });
  }

  return {
    selectedMods: current.selectedMods,
    effectiveModifiers,
    extraModifiers: current.extraModifiers,
    effectiveAgainst,
    constructionGoods,
  };
}

const SLOT_SHORT_BY_KEY: Record<string, string> = {
  ship_mod_slot_armor: "armor",
  ship_mod_slot_guns: "guns",
  ship_mod_slot_propulsion: "prop",
  ship_mod_slot_range: "range",
};

const SLOT_KEY_BY_SHORT: Record<string, string> = {
  armor: "ship_mod_slot_armor",
  guns: "ship_mod_slot_guns",
  prop: "ship_mod_slot_propulsion",
  range: "ship_mod_slot_range",
};

export function serializeShipConfigToQuery(
  ship: ShipTypeRecord,
  config: ShipConfigState,
): URLSearchParams {
  const params = new URLSearchParams();
  if (isShipConfigDefault(ship, config)) return params;

  const isBareHull =
    Object.keys(config.slots || {}).length === 0 && (config.utilities || []).length === 0;
  if (isBareHull) {
    params.set("bare", "1");
    return params;
  }

  const slotPairs: string[] = [];
  for (const slotKey of MILITARY_SHIP_CORE_SLOTS) {
    const short = SLOT_SHORT_BY_KEY[slotKey];
    const modKey = config.slots?.[slotKey] || "";
    slotPairs.push(`${short}:${modKey}`);
  }
  params.set("slots", slotPairs.join(","));
  if (config.utilities.length > 0) {
    params.set("util", config.utilities.join(","));
  }
  return params;
}

export function parseShipConfigFromQuery(
  ship: ShipTypeRecord,
  query: URLSearchParams,
): ShipConfigState | null {
  if (query.get("bare") === "1") {
    return { slots: {}, utilities: [] };
  }
  const slotsRaw = query.get("slots");
  const utilRaw = query.get("util");
  if (!slotsRaw && !utilRaw) return null;

  const slots: Record<string, string> = slotsRaw ? {} : getShipDefaultSlots(ship);
  if (slotsRaw) {
    for (const part of slotsRaw.split(",")) {
      const idx = part.indexOf(":");
      if (idx <= 0) continue;
      const short = part.slice(0, idx).trim();
      const modKey = part.slice(idx + 1).trim();
      const slotKey = SLOT_KEY_BY_SHORT[short];
      if (!slotKey || !modKey) continue;
      const allowed = ship.modifications?.[slotKey] || [];
      if (allowed.includes(modKey)) {
        slots[slotKey] = modKey;
      }
    }
  }

  const utilityLimit = Math.max(0, Number(ship.utility_slot_count || 0));
  const allowedUtils = new Set(
    ["ship_mod_slot_utility_1", "ship_mod_slot_utility_2", "ship_mod_slot_utility_3"].flatMap(
      (k) => ship.modifications?.[k] || [],
    ),
  );
  const utilities: string[] = [];
  if (utilRaw && utilityLimit > 0) {
    for (const mk of utilRaw.split(",")) {
      const trimmed = mk.trim();
      if (trimmed && allowedUtils.has(trimmed) && !utilities.includes(trimmed)) {
        utilities.push(trimmed);
        if (utilities.length >= utilityLimit) break;
      }
    }
  }

  return { slots, utilities };
}
