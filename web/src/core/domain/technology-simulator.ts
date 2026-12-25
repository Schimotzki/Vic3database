import type { CountryRecord, TechnologyEraRecord, TechnologyRecord } from "@/core/types";
import {
  getTechnologyEraCost,
  isTechnologyUnresearchable,
  type TechnologyCategory,
} from "./technology-engine";

// ============================================================================
// Victoria 3 (1.15.3) Exact Vanilla Constants (Verified from game/common/)
// ============================================================================

/** base_values.country_weekly_innovation_add (00_code_static_modifiers.txt) */
export const VIC3_BASE_WEEKLY_INNOVATION = 50;
/** base_values.country_weekly_innovation_max_add (00_code_static_modifiers.txt) */
export const VIC3_BASE_INNOVATION_CAP = 50;
/** country_literacy_rate.country_weekly_innovation_max_add at 100% literacy */
export const VIC3_LITERACY_INNOVATION_CAP = 150;
/** base_values.country_tech_spread_add (00_code_static_modifiers.txt) */
export const VIC3_BASE_TECH_SPREAD = 25;
/** country_literacy_rate.country_tech_spread_add at 100% literacy */
export const VIC3_LITERACY_TECH_SPREAD = 75;
/** excess_innovation.country_tech_spread_add per excess innovation point */
export const VIC3_EXCESS_INNOVATION_SPREAD_RATIO = 0.2;
/** NTechnology.TECH_AHEAD_OF_TIME_PENALTY_FACTOR (00_defines.txt) */
export const VIC3_AHEAD_OF_TIME_PENALTY_FACTOR = 0.25;
/** NTechnology.TECH_SPREAD_RANDOM_RANGE (±50% weekly spread variance, mean = 1.0x) */
export const VIC3_TECH_SPREAD_RANDOM_RANGE = 0.5;

export type UniversityPmKey = "scholastic" | "philosophy" | "analytical";

export const UNIVERSITY_PM_INNOVATION: Record<
  UniversityPmKey,
  { addPerLevel: number; labelZh: string; labelEn: string }
> = {
  scholastic: { addPerLevel: 1.0, labelZh: "经院教育 (+1.0/级)", labelEn: "Scholastic (+1.0/lvl)" },
  philosophy: { addPerLevel: 1.5, labelZh: "哲学系 (+1.5/级)", labelEn: "Philosophy Dept. (+1.5/lvl)" },
  analytical: { addPerLevel: 2.0, labelZh: "分析哲学 (+2.0/级)", labelEn: "Analytical Phil. (+2.0/lvl)" },
};

export type PowerBlocResearchTier = 0 | 1 | 2 | 3;

/**
 * Three exact player-facing spread scenarios:
 * - "none": No other country can spread technologies to us.
 * - "random": Other countries spread technologies randomly (strictly lowest era first: E1 -> E2 -> E3 -> E4 -> E5), with reroll support.
 * - "specified": Player explicitly specifies the ordered queue of technologies expected to arrive via tech spread.
 */
export type SpreadSimulationMode = "none" | "random" | "specified";

export type FreeSpeechLawKey =
  | "free_speech"
  | "protected_speech"
  | "censorship"
  | "outlawed_dissent";

export type TradePolicyLawKey =
  | "default"
  | "canton_system"
  | "isolationism"
  | "sakoku";

export const FREE_SPEECH_LAW_MODIFIERS: Record<
  FreeSpeechLawKey,
  { spreadMult: number; labelZh: string; labelEn: string }
> = {
  free_speech: { spreadMult: 0, labelZh: "集会自由 (0%)", labelEn: "Right of Assembly (0%)" },
  protected_speech: { spreadMult: 0.25, labelZh: "受保护言论 (+25% 扩散)", labelEn: "Protected Speech (+25% Spread)" },
  censorship: { spreadMult: -0.1, labelZh: "审查制度 (-10% 扩散)", labelEn: "Censorship (-10% Spread)" },
  outlawed_dissent: { spreadMult: -0.15, labelZh: "合法化压迫 (-15% 扩散)", labelEn: "Outlawed Dissent (-15% Spread)" },
};

/** Verified from game/common/laws/01_trade_policy.txt */
export const TRADE_POLICY_LAW_MODIFIERS: Record<
  TradePolicyLawKey,
  { spreadMult: number; labelZh: string; labelEn: string }
> = {
  default: { spreadMult: 0, labelZh: "自由贸易/保护主义/重商 (0%)", labelEn: "Free Trade / Protectionism / Mercantilism (0%)" },
  canton_system: { spreadMult: -0.1, labelZh: "广州十三行 / 一口通商 (-10% 扩散)", labelEn: "Canton System (-10% Spread)" },
  isolationism: { spreadMult: -0.15, labelZh: "孤立主义 (-15% 扩散)", labelEn: "Isolationism (-15% Spread)" },
  sakoku: { spreadMult: -0.2, labelZh: "锁国 (-20% 扩散)", labelEn: "Sakoku / Closed Country (-20% Spread)" },
};

/**
 * Extracts real 1836 starting laws from a CountryRecord that affect technology research or spread.
 */
export function extractCountryStartingLawConfig(country: CountryRecord | null): {
  freeSpeechLaw: FreeSpeechLawKey;
  tradePolicyLaw: TradePolicyLawKey;
  lawPresetIds: string[];
} {
  const lawKeys = new Set((country?.startingLaws || []).map((l) => l.key));
  let freeSpeechLaw: FreeSpeechLawKey = "free_speech";
  if (lawKeys.has("law_protected_speech")) freeSpeechLaw = "protected_speech";
  else if (lawKeys.has("law_censorship")) freeSpeechLaw = "censorship";
  else if (lawKeys.has("law_outlawed_dissent")) freeSpeechLaw = "outlawed_dissent";

  let tradePolicyLaw: TradePolicyLawKey = "default";
  if (lawKeys.has("law_sakoku")) tradePolicyLaw = "sakoku";
  else if (lawKeys.has("law_isolationism")) tradePolicyLaw = "isolationism";
  else if (lawKeys.has("law_canton_system")) tradePolicyLaw = "canton_system";

  const lawPresetIds: string[] = [];
  if (lawKeys.has("law_traditionalism")) lawPresetIds.push("law_traditionalism");
  if (lawKeys.has("law_no_schools")) lawPresetIds.push("law_no_schools");

  return { freeSpeechLaw, tradePolicyLaw, lawPresetIds };
}

export interface SimulatorModifierPreset {
  id: string;
  group: "law" | "ig" | "company" | "event";
  labelZh: string;
  labelEn: string;
  summaryZh: string;
  summaryEn: string;
  innovationAdd?: number;
  innovationMult?: number;
  innovationCapAdd?: number;
  techSpreadAdd?: number;
  techSpreadMult?: number;
  categorySpreadMult?: Partial<Record<TechnologyCategory, number>>;
  researchSpeedMult?: number;
  categoryResearchSpeedMult?: Partial<Record<TechnologyCategory, number>>;
  aheadPenaltyMult?: number;
}

/** Curated vanilla 1.15.3 modifier presets verified from game/common/ */
export const SIMULATOR_MODIFIER_PRESETS: readonly SimulatorModifierPreset[] = [
  // Economic / Education Laws
  {
    id: "law_traditionalism",
    group: "law",
    labelZh: "传统主义",
    labelEn: "Traditionalism",
    summaryZh: "生产研究速度 -25%，生产扩散 -25%",
    summaryEn: "Prod. Speed -25%, Prod. Spread -25%",
    categoryResearchSpeedMult: { production: -0.25 },
    categorySpreadMult: { production: -0.25 },
  },
  {
    id: "law_no_schools",
    group: "law",
    labelZh: "无学校",
    labelEn: "No Schools",
    summaryZh: "全类别研究速度 -10%",
    summaryEn: "Research Speed -10%",
    researchSpeedMult: -0.1,
  },
  // Interest Group Traits
  {
    id: "ig_industrialists",
    group: "ig",
    labelZh: "实业家满意",
    labelEn: "Industrialists Happy",
    summaryZh: "生产研究速度 +10%",
    summaryEn: "Production Research Speed +10%",
    categoryResearchSpeedMult: { production: 0.1 },
  },
  {
    id: "ig_armed_forces",
    group: "ig",
    labelZh: "武装力量满意",
    labelEn: "Armed Forces Happy",
    summaryZh: "军事研究速度 +10%",
    summaryEn: "Military Research Speed +10%",
    categoryResearchSpeedMult: { military: 0.1 },
  },
  {
    id: "ig_intelligentsia",
    group: "ig",
    labelZh: "知识分子·先锋派",
    labelEn: "Intelligentsia: Avant-Garde",
    summaryZh: "社会研究速度 +10%",
    summaryEn: "Society Research Speed +10%",
    categoryResearchSpeedMult: { society: 0.1 },
  },
  {
    id: "ig_devout_unhappy",
    group: "ig",
    labelZh: "虔信派不满",
    labelEn: "Devout Unhappy",
    summaryZh: "科技扩散 -10%",
    summaryEn: "Tech Spread -10%",
    techSpreadMult: -0.1,
  },
  {
    id: "ig_rural_unhappy",
    group: "ig",
    labelZh: "乡村民众不满",
    labelEn: "Rural Folk Unhappy",
    summaryZh: "科技扩散 -10%",
    summaryEn: "Tech Spread -10%",
    techSpreadMult: -0.1,
  },
  // Companies (Prosperity Modifiers)
  {
    id: "company_philips",
    group: "company",
    labelZh: "飞利浦公司繁荣",
    labelEn: "Philips Prosperity",
    summaryZh: "最大创新力投入 +15，每周创新力 +5%",
    summaryEn: "Innovation Cap +15, Weekly Innovation +5%",
    innovationCapAdd: 15,
    innovationMult: 0.05,
  },
  {
    id: "company_russo_baltic",
    group: "company",
    labelZh: "俄波机车厂繁荣",
    labelEn: "Russo-Baltic Prosperity",
    summaryZh: "最大创新力投入 +15，军事扩散 +5%",
    summaryEn: "Innovation Cap +15, Military Spread +5%",
    innovationCapAdd: 15,
    categorySpreadMult: { military: 0.05 },
  },
  {
    id: "company_innovation_10",
    group: "company",
    labelZh: "科研/重工公司 (+10% 创新)",
    labelEn: "R&D Company (+10% Innov.)",
    summaryZh: "每周创新力 +10%（如西门子/克虏伯等）",
    summaryEn: "Weekly Innovation +10% (Siemens/Krupp etc.)",
    innovationMult: 0.1,
  },
  {
    id: "company_spread_10",
    group: "company",
    labelZh: "商贸/技术公司 (+10% 扩散)",
    labelEn: "Tech Spread Company (+10%)",
    summaryZh: "科技扩散 +10%",
    summaryEn: "Tech Spread +10%",
    techSpreadMult: 0.1,
  },
  // Journal Entries / Events / Decisions
  {
    id: "event_social_revolution",
    group: "event",
    labelZh: "社会革命日志修正",
    labelEn: "Social Revolution JE",
    summaryZh: "最大创新力投入 +25",
    summaryEn: "Innovation Cap +25",
    innovationCapAdd: 25,
  },
  {
    id: "event_cuba_modernise",
    group: "event",
    labelZh: "古巴现代化完成",
    labelEn: "Cuban Modernization",
    summaryZh: "最大创新力投入 +30，生产速度/扩散 +15%",
    summaryEn: "Innovation Cap +30, Prod. Speed & Spread +15%",
    innovationCapAdd: 30,
    categoryResearchSpeedMult: { production: 0.15 },
    categorySpreadMult: { production: 0.15 },
  },
  {
    id: "event_research_boost",
    group: "event",
    labelZh: "事件/决议科研激励",
    labelEn: "Event / Decision Research Boost",
    summaryZh: "研究速度 +10%，科技扩散 +10%",
    summaryEn: "Research Speed +10%, Tech Spread +10%",
    researchSpeedMult: 0.1,
    techSpreadMult: 0.1,
  },
];

export interface ResearchSimulatorConfig {
  /** Literacy percentage 0..100 */
  literacyPct: number;
  /** Total university levels */
  universityLevels: number;
  /** University PM tier */
  universityPm: UniversityPmKey;
  /** Power Bloc "Advanced Research" principle tier (0 = none, 1..3) */
  powerBlocResearchTier: PowerBlocResearchTier;
  /** Education institution level (0..5), scales Power Bloc Advanced Research modifiers */
  schoolInstitutionLevel: number;
  /** Technology spread scenario */
  spreadMode: SpreadSimulationMode;
  /** Maximum era index (1..5) available in global random spread pool */
  spreadMaxEra: number;
  /** Seed for random spread mode; increment / change to re-roll a fresh random timeline */
  randomSeed: number;
  /** Ordered tech keys manually designated by the player for "specified" spread mode */
  specifiedSpreadQueue: string[];
  /** Free speech law */
  freeSpeechLaw: FreeSpeechLawKey;
  /** Trade policy law */
  tradePolicyLaw: TradePolicyLawKey;
  /** Active preset IDs from SIMULATOR_MODIFIER_PRESETS */
  activePresetIds: string[];
  /** Custom fine-tuning modifiers (percentages represented as decimals, e.g. 0.10 = +10%) */
  customInnovationAdd: number;
  customInnovationMult: number;
  customInnovationCapAdd: number;
  customTechSpreadAdd: number;
  customTechSpreadMult: number;
  customResearchSpeedMult: number;
  customAheadPenaltyMult: number;
}

export const DEFAULT_RESEARCH_SIMULATOR_CONFIG: ResearchSimulatorConfig = {
  literacyPct: 35,
  universityLevels: 15,
  universityPm: "scholastic",
  powerBlocResearchTier: 0,
  schoolInstitutionLevel: 3,
  spreadMode: "random",
  spreadMaxEra: 5,
  randomSeed: 1,
  specifiedSpreadQueue: [],
  freeSpeechLaw: "free_speech",
  tradePolicyLaw: "default",
  activePresetIds: [],
  customInnovationAdd: 0,
  customInnovationMult: 0,
  customInnovationCapAdd: 0,
  customTechSpreadAdd: 0,
  customTechSpreadMult: 0,
  customResearchSpeedMult: 0,
  customAheadPenaltyMult: 0,
};

export interface ResearchRateBreakdown {
  baseInnovation: number;
  universityInnovation: number;
  grossWeeklyInnovation: number;
  innovationCap: number;
  effectiveActiveInnovation: number;
  excessInnovation: number;
  excessSpreadBonus: number;
  effectiveActiveProgressPerWeek: number;
  effectiveWeeklySpread: number;
  totalInnovationMult: number;
  totalSpreadMult: number;
  totalResearchSpeedMult: number;
  totalAheadPenaltyMult: number;
  effectiveAheadPenaltyFactor: number;
  powerBlocSpreadMult: number;
  powerBlocAheadPenaltyMult: number;
  powerBlocCapAdd: number;
}

export interface TechAheadPenaltyBreakdown {
  unresearchedPriorCount: number;
  weightedEraGapSum: number;
  baseCost: number;
  penaltyCost: number;
  effectiveCost: number;
}

export interface SimulatedTechStep {
  techKey: string;
  eraNumber: number;
  baseCost: number;
  penaltyCost: number;
  effectiveCost: number;
  unresearchedPriorCount: number;
  weightedEraGapSum: number;
  completedBy: "active" | "spread";
  weeksSpent: number;
  finishWeek: number;
  isOnTargetPath: boolean;
}

export interface ResearchSimulationResult {
  targetKey: string;
  category: TechnologyCategory;
  rates: ResearchRateBreakdown;
  alreadyOwned: boolean;
  /** Completion time for the displayed run (or the exact run in none/specified/current random seed) */
  totalWeeks: number;
  totalYears: number;
  /** Reference 40-run Monte Carlo percentiles for random spread mode */
  p20Weeks: number;
  p50Weeks: number;
  p80Weeks: number;
  totalBaseCost: number;
  totalAheadPenaltyCost: number;
  totalEffectiveCost: number;
  /** Pure spread comparison: weeks if target itself were researched solely by spread (at initial penalty) */
  pureSpreadTargetWeeks: number | null;
  steps: SimulatedTechStep[];
  spreadCompletedOnPathCount: number;
  spreadClearedPriorEraCount: number;
  /** Number of items from specifiedSpreadQueue that were actually consumed before target finished */
  specifiedQueueConsumedCount: number;
}

// ============================================================================
// Pure Calculation & Unlocked-Set Dependency Helpers
// ============================================================================

export function getEraNumber(eraKey: string | undefined): number {
  if (!eraKey) return 1;
  const m = /era_(\d+)/i.exec(eraKey);
  return m ? Math.max(1, Number(m[1])) : 1;
}

/**
 * Toggles a technology inside the player's "currently unlocked" set while maintaining
 * DAG consistency:
 * - Turning ON a tech automatically unlocks all of its recursive prerequisites.
 * - Turning OFF a tech automatically unchecks all recursive descendants that depend on it.
 */
export function toggleUnlockedTechWithDeps(
  currentUnlocked: ReadonlySet<string>,
  techKey: string,
  allTechnologies: readonly TechnologyRecord[],
  techByKey: ReadonlyMap<string, TechnologyRecord>,
): Set<string> {
  const next = new Set(currentUnlocked);
  if (!next.has(techKey)) {
    const stack = [techKey];
    while (stack.length > 0) {
      const k = stack.pop()!;
      if (next.has(k)) continue;
      const rec = techByKey.get(k);
      if (!rec) continue;
      next.add(k);
      for (const pre of rec.prerequisites || []) {
        if (!next.has(pre)) stack.push(pre);
      }
    }
  } else {
    const toRemove = new Set<string>([techKey]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const t of allTechnologies) {
        if (!next.has(t.key) || toRemove.has(t.key)) continue;
        if ((t.prerequisites || []).some((pre) => toRemove.has(pre))) {
          toRemove.add(t.key);
          changed = true;
        }
      }
    }
    for (const k of toRemove) next.delete(k);
  }
  return next;
}

/**
 * Sorts a batch of locked technologies into a valid era-first topological order
 * (earlier eras first; within the same era, prerequisites always precede dependents)
 * so batch-adding an era to the specified spread queue never puts a child tech before its parent.
 */
export function sortTechsTopologicallyForQueue(
  candidates: readonly TechnologyRecord[],
  unlockedKeys: ReadonlySet<string>,
): string[] {
  const remaining = new Map(candidates.map((t) => [t.key, t]));
  const simUnlocked = new Set<string>(unlockedKeys);
  const ordered: string[] = [];

  while (remaining.size > 0) {
    const ready = [...remaining.values()]
      .filter((t) => (t.prerequisites || []).every((pre) => simUnlocked.has(pre) || !remaining.has(pre)))
      .sort((a, b) => {
        const ea = getEraNumber(a.era);
        const eb = getEraNumber(b.era);
        if (ea !== eb) return ea - eb;
        return a.key.localeCompare(b.key);
      });
    const pick = ready[0] ?? [...remaining.values()].sort(
      (a, b) => getEraNumber(a.era) - getEraNumber(b.era) || a.key.localeCompare(b.key),
    )[0];
    if (!pick) break;
    ordered.push(pick.key);
    simUnlocked.add(pick.key);
    remaining.delete(pick.key);
  }
  return ordered;
}

/**
 * Suggests an optimal era-ordered (E1 -> E2 -> E3 -> E4 -> E5) spread queue for the player
 * to pre-fill in "specified" mode, prioritizing path prerequisites and prior-era penalty clearers.
 */
export function suggestOptimalSpreadQueue(
  targetKey: string,
  categoryTechs: readonly TechnologyRecord[],
  techByKey: ReadonlyMap<string, TechnologyRecord>,
  unlockedKeys: ReadonlySet<string>,
): string[] {
  const target = techByKey.get(targetKey);
  if (!target) return [];
  const targetEra = getEraNumber(target.era);
  const pathKeys = collectRequiredPathKeys(targetKey, techByKey);

  // Topologically order all unresearched researchable techs with era < targetEra (plus path prereqs)
  const remaining = categoryTechs.filter(
    (t) =>
      !unlockedKeys.has(t.key) &&
      !isTechnologyUnresearchable(t) &&
      t.key !== targetKey &&
      (getEraNumber(t.era) < targetEra || pathKeys.has(t.key)),
  );

  const simUnlocked = new Set(unlockedKeys);
  const ordered: string[] = [];
  const remainingSet = new Set(remaining.map((t) => t.key));

  while (remainingSet.size > 0) {
    const ready = remaining
      .filter((t) => remainingSet.has(t.key) && isUnlockableNow(t, simUnlocked))
      .sort((a, b) => {
        const ea = getEraNumber(a.era);
        const eb = getEraNumber(b.era);
        if (ea !== eb) return ea - eb;
        const pa = pathKeys.has(a.key) ? 0 : 1;
        const pb = pathKeys.has(b.key) ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return a.key.localeCompare(b.key);
      });
    if (ready.length === 0) break;
    const pick = ready[0];
    ordered.push(pick.key);
    simUnlocked.add(pick.key);
    remainingSet.delete(pick.key);
  }
  return ordered;
}

/**
 * Computes exact weekly innovation, innovation cap, excess-to-spread conversion,
 * Power Bloc "Advanced Research" 1/2/3 effects, and effective ahead-of-time penalty factor.
 */
export function computeResearchRates(
  config: ResearchSimulatorConfig,
  category: TechnologyCategory,
): ResearchRateBreakdown {
  const literacyRatio = Math.max(0, Math.min(100, config.literacyPct)) / 100;
  const schoolLvl = Math.max(0, Math.min(5, Math.round(config.schoolInstitutionLevel)));
  const uniLevels = Math.max(0, config.universityLevels);
  const uniPerLevel = UNIVERSITY_PM_INNOVATION[config.universityPm]?.addPerLevel ?? 1.0;

  // Power Bloc: Advanced Research I / II / III (00_power_bloc_principles.txt)
  const powerBlocSpreadMult = config.powerBlocResearchTier >= 1 ? 0.05 * schoolLvl : 0;
  const powerBlocAheadPenaltyMult = config.powerBlocResearchTier >= 2 ? -0.05 * schoolLvl : 0;
  const powerBlocCapAdd = config.powerBlocResearchTier >= 3 ? 5 * schoolLvl : 0;

  // Aggregate laws + active presets + custom modifiers
  let innovationAdd = config.customInnovationAdd;
  let innovationMult = config.customInnovationMult;
  let innovationCapAdd = powerBlocCapAdd + config.customInnovationCapAdd;
  let techSpreadAdd = config.customTechSpreadAdd;
  let techSpreadMult =
    powerBlocSpreadMult +
    (FREE_SPEECH_LAW_MODIFIERS[config.freeSpeechLaw]?.spreadMult ?? 0) +
    (TRADE_POLICY_LAW_MODIFIERS[config.tradePolicyLaw]?.spreadMult ?? 0) +
    config.customTechSpreadMult;
  let researchSpeedMult = config.customResearchSpeedMult;
  let aheadPenaltyMult = powerBlocAheadPenaltyMult + config.customAheadPenaltyMult;

  const activeSet = new Set(config.activePresetIds);
  for (const preset of SIMULATOR_MODIFIER_PRESETS) {
    if (!activeSet.has(preset.id)) continue;
    if (preset.innovationAdd) innovationAdd += preset.innovationAdd;
    if (preset.innovationMult) innovationMult += preset.innovationMult;
    if (preset.innovationCapAdd) innovationCapAdd += preset.innovationCapAdd;
    if (preset.techSpreadAdd) techSpreadAdd += preset.techSpreadAdd;
    if (preset.techSpreadMult) techSpreadMult += preset.techSpreadMult;
    if (preset.categorySpreadMult?.[category]) {
      techSpreadMult += preset.categorySpreadMult[category]!;
    }
    if (preset.researchSpeedMult) researchSpeedMult += preset.researchSpeedMult;
    if (preset.categoryResearchSpeedMult?.[category]) {
      researchSpeedMult += preset.categoryResearchSpeedMult[category]!;
    }
    if (preset.aheadPenaltyMult) aheadPenaltyMult += preset.aheadPenaltyMult;
  }

  const baseInnovation = VIC3_BASE_WEEKLY_INNOVATION;
  const universityInnovation = uniLevels * uniPerLevel;
  const grossWeeklyInnovation = Math.max(
    0,
    (baseInnovation + universityInnovation + innovationAdd) * Math.max(0.1, 1 + innovationMult),
  );

  const innovationCap = Math.max(
    1,
    VIC3_BASE_INNOVATION_CAP + VIC3_LITERACY_INNOVATION_CAP * literacyRatio + innovationCapAdd,
  );

  const effectiveActiveInnovation = Math.min(grossWeeklyInnovation, innovationCap);
  const excessInnovation = Math.max(0, grossWeeklyInnovation - innovationCap);
  const excessSpreadBonus = excessInnovation * VIC3_EXCESS_INNOVATION_SPREAD_RATIO;

  const effectiveActiveProgressPerWeek = Math.max(
    0.1,
    effectiveActiveInnovation * Math.max(0.1, 1 + researchSpeedMult),
  );

  const rawSpreadBase =
    VIC3_BASE_TECH_SPREAD +
    VIC3_LITERACY_TECH_SPREAD * literacyRatio +
    excessSpreadBonus +
    techSpreadAdd;
  const effectiveWeeklySpread = Math.max(0, rawSpreadBase * Math.max(0.05, 1 + techSpreadMult));

  const effectiveAheadPenaltyFactor = Math.max(0, 1 + aheadPenaltyMult);

  return {
    baseInnovation,
    universityInnovation,
    grossWeeklyInnovation,
    innovationCap,
    effectiveActiveInnovation,
    excessInnovation,
    excessSpreadBonus,
    effectiveActiveProgressPerWeek,
    effectiveWeeklySpread,
    totalInnovationMult: innovationMult,
    totalSpreadMult: techSpreadMult,
    totalResearchSpeedMult: researchSpeedMult,
    totalAheadPenaltyMult: aheadPenaltyMult,
    effectiveAheadPenaltyFactor,
    powerBlocSpreadMult,
    powerBlocAheadPenaltyMult,
    powerBlocCapAdd,
  };
}

/**
 * Computes exact Victoria 3 Ahead-of-Time Penalty for researching `tech` given the
 * set of currently researched technology keys in the country.
 */
export function computeTechAheadOfTimePenalty(
  tech: TechnologyRecord,
  categoryTechs: readonly TechnologyRecord[],
  researchedKeys: ReadonlySet<string>,
  eras: readonly TechnologyEraRecord[],
  effectiveAheadPenaltyFactor: number,
): TechAheadPenaltyBreakdown {
  const baseCost = getTechnologyEraCost(tech, eras) ?? 7500;
  const targetEra = getEraNumber(tech.era);
  let unresearchedPriorCount = 0;
  let weightedEraGapSum = 0;

  for (const other of categoryTechs) {
    if (other.key === tech.key) continue;
    if (isTechnologyUnresearchable(other)) continue;
    if (researchedKeys.has(other.key)) continue;
    const otherEra = getEraNumber(other.era);
    if (otherEra < targetEra) {
      unresearchedPriorCount += 1;
      weightedEraGapSum += targetEra - otherEra;
    }
  }

  const penaltyCost = Math.round(
    baseCost *
      VIC3_AHEAD_OF_TIME_PENALTY_FACTOR *
      weightedEraGapSum *
      Math.max(0, effectiveAheadPenaltyFactor),
  );
  return {
    unresearchedPriorCount,
    weightedEraGapSum,
    baseCost,
    penaltyCost,
    effectiveCost: baseCost + penaltyCost,
  };
}

export function collectRequiredPathKeys(
  targetKey: string,
  techByKey: ReadonlyMap<string, TechnologyRecord>,
): Set<string> {
  const needed = new Set<string>();
  const stack = [targetKey];
  while (stack.length > 0) {
    const k = stack.pop()!;
    if (needed.has(k)) continue;
    const rec = techByKey.get(k);
    if (!rec) continue;
    needed.add(k);
    for (const pre of rec.prerequisites || []) {
      if (!needed.has(pre)) stack.push(pre);
    }
  }
  return needed;
}

function isUnlockableNow(
  tech: TechnologyRecord,
  researched: ReadonlySet<string>,
): boolean {
  if (researched.has(tech.key)) return false;
  if (isTechnologyUnresearchable(tech)) return false;
  for (const pre of tech.prerequisites || []) {
    if (!researched.has(pre)) return false;
  }
  return true;
}

/** Deterministic fast PRNG (Mulberry32) */
function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SingleRunOutput {
  totalWeeks: number;
  steps: SimulatedTechStep[];
  totalBaseCost: number;
  totalAheadPenaltyCost: number;
  totalEffectiveCost: number;
  spreadCompletedOnPathCount: number;
  spreadClearedPriorEraCount: number;
  specifiedQueueConsumedCount: number;
}

/**
 * Runs one discrete-week simulation until `targetKey` is researched.
 * Strictly obeys Victoria 3 engine rules:
 * - Active research and tech spread cannot progress the same tech simultaneously.
 * - Random spread strictly exhausts the lowest available era first (E1 -> E2 -> E3 -> E4 -> E5).
 * - Specified spread strictly follows the player's chosen ordered queue (skipping items whose prerequisites are not yet met until unlocked).
 * - Ahead-of-time penalty is dynamically recalculated every week as prior-era techs finish.
 */
function runSingleSimulation(
  targetTech: TechnologyRecord,
  categoryTechs: readonly TechnologyRecord[],
  techByKey: ReadonlyMap<string, TechnologyRecord>,
  eras: readonly TechnologyEraRecord[],
  initialResearched: ReadonlySet<string>,
  requiredPathKeys: ReadonlySet<string>,
  rates: ResearchRateBreakdown,
  mode: SpreadSimulationMode,
  spreadMaxEra: number,
  specifiedQueue: readonly string[],
  rng?: () => number,
): SingleRunOutput {
  const researched = new Set<string>(initialResearched);
  const progress = new Map<string, number>();
  const startedWeek = new Map<string, number>();
  const steps: SimulatedTechStep[] = [];
  const specifiedSet = new Set(specifiedQueue);

  const targetEra = getEraNumber(targetTech.era);
  let activeKey: string | null = null;
  let spreadKey: string | null = null;
  let activeCarryOver = 0;
  let specifiedQueueConsumedCount = 0;
  let week = 0;
  const MAX_WEEKS = 5200; // 100-year safety cap

  const pickActiveCandidate = (excludeKey: string | null): string | null => {
    const candidates = categoryTechs
      .filter((t) => requiredPathKeys.has(t.key) && t.key !== excludeKey && isUnlockableNow(t, researched))
      .sort((a, b) => {
        const ea = getEraNumber(a.era);
        const eb = getEraNumber(b.era);
        if (ea !== eb) return ea - eb;
        const pa = progress.get(a.key) || 0;
        const pb = progress.get(b.key) || 0;
        if (pa !== pb) return pb - pa;
        return a.key.localeCompare(b.key);
      });
    return candidates[0]?.key ?? null;
  };

  /**
   * Strict Era-First Random Spread (Vanilla Vic3 rule):
   * Never spreads an E2+ technology while any E1 technology in this category is eligible for spread!
   */
  const pickRandomSpreadCandidate = (excludeKey: string | null): string | null => {
    if (rates.effectiveWeeklySpread <= 0 || !rng) return null;
    const allEligible = categoryTechs.filter(
      (t) =>
        t.key !== excludeKey &&
        getEraNumber(t.era) <= spreadMaxEra &&
        isUnlockableNow(t, researched),
    );
    if (allEligible.length === 0) return null;

    let minEra = Infinity;
    for (const t of allEligible) {
      const e = getEraNumber(t.era);
      if (e < minEra) minEra = e;
    }
    const lowestEraPool = allEligible.filter((t) => getEraNumber(t.era) === minEra);
    const idx = Math.floor(rng() * lowestEraPool.length);
    return lowestEraPool[idx]?.key ?? null;
  };

  /**
   * Player-Specified Spread Queue:
   * Picks the first unlockable tech in the user's specified queue (respecting prerequisites and active exclusion).
   */
  const pickSpecifiedSpreadCandidate = (excludeKey: string | null): string | null => {
    if (rates.effectiveWeeklySpread <= 0 || specifiedQueue.length === 0) return null;
    for (const key of specifiedQueue) {
      if (key === excludeKey || researched.has(key)) continue;
      const rec = techByKey.get(key);
      if (!rec) continue;
      if (isUnlockableNow(rec, researched)) {
        return key;
      }
    }
    return null;
  };

  const completeTech = (key: string, completedBy: "active" | "spread", currentWeek: number) => {
    const rec = techByKey.get(key);
    if (!rec) return;
    const penaltyInfo = computeTechAheadOfTimePenalty(
      rec,
      categoryTechs,
      researched,
      eras,
      rates.effectiveAheadPenaltyFactor,
    );
    researched.add(key);
    progress.delete(key);
    const startW = startedWeek.get(key) ?? currentWeek - 1;
    startedWeek.delete(key);
    if (completedBy === "spread" && specifiedSet.has(key)) {
      specifiedQueueConsumedCount += 1;
    }
    steps.push({
      techKey: key,
      eraNumber: getEraNumber(rec.era),
      baseCost: penaltyInfo.baseCost,
      penaltyCost: penaltyInfo.penaltyCost,
      effectiveCost: penaltyInfo.effectiveCost,
      unresearchedPriorCount: penaltyInfo.unresearchedPriorCount,
      weightedEraGapSum: penaltyInfo.weightedEraGapSum,
      completedBy,
      weeksSpent: Math.max(1, currentWeek - startW),
      finishWeek: currentWeek,
      isOnTargetPath: requiredPathKeys.has(key),
    });
  };

  while (!researched.has(targetTech.key) && week < MAX_WEEKS) {
    week += 1;

    // 1. In "specified" mode, let the user's explicit spread queue reserve its slot first if it's currently unlockable,
    //    so if the user explicitly designated a path prerequisite to come via spread, active research works on another tech.
    if (mode === "specified" && rates.effectiveWeeklySpread > 0) {
      if (spreadKey && (researched.has(spreadKey) || spreadKey === activeKey)) {
        spreadKey = null;
      }
      if (!spreadKey) {
        spreadKey = pickSpecifiedSpreadCandidate(activeKey);
        if (spreadKey && !startedWeek.has(spreadKey)) startedWeek.set(spreadKey, week - 1);
      }
    }

    // 2. Pick active research target on required path.
    //    In "specified" mode, strictly honor the player's explicit spread queue — never steal a tech
    //    the player specifically queued for spread (even if it is the target itself).
    if (!activeKey || researched.has(activeKey)) {
      activeKey = pickActiveCandidate(spreadKey);
      if (!activeKey && spreadKey && requiredPathKeys.has(spreadKey) && mode !== "specified") {
        if (rates.effectiveActiveProgressPerWeek >= rates.effectiveWeeklySpread) {
          activeKey = spreadKey;
          spreadKey = null;
        }
      }
      if (activeKey && !startedWeek.has(activeKey)) startedWeek.set(activeKey, week - 1);
    }

    // 3. Pick random spread target (strictly E1 -> E2 -> E3 -> E4 -> E5, excluding activeKey)
    if (mode === "random" && rates.effectiveWeeklySpread > 0) {
      if (spreadKey === activeKey || (spreadKey && researched.has(spreadKey))) {
        spreadKey = null;
      }
      if (!spreadKey) {
        spreadKey = pickRandomSpreadCandidate(activeKey);
        if (spreadKey && !startedWeek.has(spreadKey)) startedWeek.set(spreadKey, week - 1);
      }
    } else if (mode === "none") {
      spreadKey = null;
    }

    // Safety guard if neither active nor spread can be scheduled this week
    if (!activeKey && !spreadKey) break;

    // 4. Advance active research (with Vic3 vanilla overflow carry-over capped at 1 week's output)
    if (activeKey) {
      const rec = techByKey.get(activeKey);
      if (rec) {
        const costNow = computeTechAheadOfTimePenalty(
          rec,
          categoryTechs,
          researched,
          eras,
          rates.effectiveAheadPenaltyFactor,
        ).effectiveCost;
        const added = rates.effectiveActiveProgressPerWeek + activeCarryOver;
        activeCarryOver = 0;
        const nextProg = (progress.get(activeKey) || 0) + added;
        if (nextProg >= costNow) {
          const doneKey = activeKey;
          activeCarryOver = Math.min(
            rates.effectiveActiveProgressPerWeek,
            Math.max(0, nextProg - costNow),
          );
          activeKey = null;
          completeTech(doneKey, "active", week);
          if (researched.has(targetTech.key)) break;
        } else {
          progress.set(activeKey, nextProg);
        }
      }
    }

    // 5. Advance tech spread (random mode applies vanilla ±50% weekly variance)
    if (spreadKey && !researched.has(spreadKey)) {
      const rec = techByKey.get(spreadKey);
      if (rec) {
        const costNow = computeTechAheadOfTimePenalty(
          rec,
          categoryTechs,
          researched,
          eras,
          rates.effectiveAheadPenaltyFactor,
        ).effectiveCost;
        const variance =
          mode === "random" && rng
            ? 1 - VIC3_TECH_SPREAD_RANDOM_RANGE + rng() * (2 * VIC3_TECH_SPREAD_RANDOM_RANGE)
            : 1;
        const nextProg = (progress.get(spreadKey) || 0) + rates.effectiveWeeklySpread * variance;
        if (nextProg >= costNow) {
          const doneKey = spreadKey;
          spreadKey = null;
          completeTech(doneKey, "spread", week);
          if (researched.has(targetTech.key)) break;
        } else {
          progress.set(spreadKey, nextProg);
        }
      }
    }
  }

  let totalBaseCost = 0;
  let totalAheadPenaltyCost = 0;
  let spreadCompletedOnPathCount = 0;
  let spreadClearedPriorEraCount = 0;
  for (const s of steps) {
    if (s.isOnTargetPath) {
      totalBaseCost += s.baseCost;
      totalAheadPenaltyCost += s.penaltyCost;
      if (s.completedBy === "spread") spreadCompletedOnPathCount += 1;
    } else if (s.completedBy === "spread" && s.eraNumber < targetEra) {
      spreadClearedPriorEraCount += 1;
    }
  }

  return {
    totalWeeks: week,
    steps,
    totalBaseCost,
    totalAheadPenaltyCost,
    totalEffectiveCost: totalBaseCost + totalAheadPenaltyCost,
    spreadCompletedOnPathCount,
    spreadClearedPriorEraCount,
    specifiedQueueConsumedCount,
  };
}

/**
 * Main entry point for the standalone Technology Research Simulator.
 * Accepts any custom set of already-unlocked technologies (`unlockedTechKeys`).
 */
export function simulateTechnologyResearchPlan(
  targetKey: string,
  allTechnologies: readonly TechnologyRecord[],
  techByKey: ReadonlyMap<string, TechnologyRecord>,
  eras: readonly TechnologyEraRecord[],
  config: ResearchSimulatorConfig,
  unlockedTechKeys?: ReadonlySet<string> | null,
): ResearchSimulationResult | null {
  const targetTech = techByKey.get(targetKey);
  if (!targetTech || isTechnologyUnresearchable(targetTech)) return null;
  const category = (targetTech.category || "production") as TechnologyCategory;
  const categoryTechs = allTechnologies.filter((t) => t.category === category);
  const rates = computeResearchRates(config, category);

  const initialResearched = new Set<string>(unlockedTechKeys || []);

  if (initialResearched.has(targetKey)) {
    return {
      targetKey,
      category,
      rates,
      alreadyOwned: true,
      totalWeeks: 0,
      totalYears: 0,
      p20Weeks: 0,
      p50Weeks: 0,
      p80Weeks: 0,
      totalBaseCost: 0,
      totalAheadPenaltyCost: 0,
      totalEffectiveCost: 0,
      pureSpreadTargetWeeks: 0,
      steps: [],
      spreadCompletedOnPathCount: 0,
      spreadClearedPriorEraCount: 0,
      specifiedQueueConsumedCount: 0,
    };
  }

  const requiredPathKeys = collectRequiredPathKeys(targetKey, techByKey);

  const targetInitialCost = computeTechAheadOfTimePenalty(
    targetTech,
    categoryTechs,
    initialResearched,
    eras,
    rates.effectiveAheadPenaltyFactor,
  ).effectiveCost;
  const pureSpreadTargetWeeks =
    rates.effectiveWeeklySpread > 0
      ? Math.ceil(targetInitialCost / rates.effectiveWeeklySpread)
      : null;

  if (config.spreadMode !== "random") {
    const run = runSingleSimulation(
      targetTech,
      categoryTechs,
      techByKey,
      eras,
      initialResearched,
      requiredPathKeys,
      rates,
      config.spreadMode,
      config.spreadMaxEra,
      config.specifiedSpreadQueue,
    );
    return {
      targetKey,
      category,
      rates,
      alreadyOwned: false,
      totalWeeks: run.totalWeeks,
      totalYears: Math.round((run.totalWeeks / 52) * 10) / 10,
      p20Weeks: run.totalWeeks,
      p50Weeks: run.totalWeeks,
      p80Weeks: run.totalWeeks,
      totalBaseCost: run.totalBaseCost,
      totalAheadPenaltyCost: run.totalAheadPenaltyCost,
      totalEffectiveCost: run.totalEffectiveCost,
      pureSpreadTargetWeeks,
      steps: run.steps,
      spreadCompletedOnPathCount: run.spreadCompletedOnPathCount,
      spreadClearedPriorEraCount: run.spreadClearedPriorEraCount,
      specifiedQueueConsumedCount: run.specifiedQueueConsumedCount,
    };
  }

  // Random Spread Mode:
  // 1) Displayed run uses config.randomSeed (so clicking "Calculate Again / Reroll" immediately produces a fresh random timeline!)
  let keyHash = 2166136261;
  for (let i = 0; i < targetKey.length; i += 1) {
    keyHash ^= targetKey.charCodeAt(i);
    keyHash = Math.imul(keyHash, 16777619);
  }
  const activeRunRng = createSeededRng((keyHash + Math.max(1, config.randomSeed) * 2654435761) >>> 0);
  const currentRun = runSingleSimulation(
    targetTech,
    categoryTechs,
    techByKey,
    eras,
    initialResearched,
    requiredPathKeys,
    rates,
    "random",
    config.spreadMaxEra,
    [],
    activeRunRng,
  );

  // 2) Background 40-run reference distribution for P20 / P50 / P80 comparison
  const RUNS = 40;
  const distWeeks: number[] = [];
  for (let r = 0; r < RUNS; r += 1) {
    const rng = createSeededRng((keyHash + (r + 1) * 7919) >>> 0);
    distWeeks.push(
      runSingleSimulation(
        targetTech,
        categoryTechs,
        techByKey,
        eras,
        initialResearched,
        requiredPathKeys,
        rates,
        "random",
        config.spreadMaxEra,
        [],
        rng,
      ).totalWeeks,
    );
  }
  distWeeks.sort((a, b) => a - b);

  return {
    targetKey,
    category,
    rates,
    alreadyOwned: false,
    totalWeeks: currentRun.totalWeeks,
    totalYears: Math.round((currentRun.totalWeeks / 52) * 10) / 10,
    p20Weeks: distWeeks[Math.floor(RUNS * 0.2)],
    p50Weeks: distWeeks[Math.floor(RUNS * 0.5)],
    p80Weeks: distWeeks[Math.floor(RUNS * 0.8)],
    totalBaseCost: currentRun.totalBaseCost,
    totalAheadPenaltyCost: currentRun.totalAheadPenaltyCost,
    totalEffectiveCost: currentRun.totalEffectiveCost,
    pureSpreadTargetWeeks,
    steps: currentRun.steps,
    spreadCompletedOnPathCount: currentRun.spreadCompletedOnPathCount,
    spreadClearedPriorEraCount: currentRun.spreadClearedPriorEraCount,
    specifiedQueueConsumedCount: 0,
  };
}
