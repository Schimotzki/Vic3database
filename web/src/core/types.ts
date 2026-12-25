import type { Locale } from "./locales-config";

export type { Locale };

export type SiteId =
  | "vic3"
  | "victorian-century"
  | "real-world-resources"
  | "realism-ai"
  | "tr-rr-compat";

export type DataSiteTheme = "vanilla" | "vc" | "erwr" | "ra" | "trrr";

export type ModChangeKind = "added" | "adjusted" | "removed" | "modified";

export interface ModChangeInfo {
  source: string;
  kind: ModChangeKind;
  fields?: string[];
  baseline?: Record<string, unknown>;
}

export interface SiteResourcesMeta {
  workshopUrl: string;
  bundleZhUrl: string;
  bundleEnUrl: string;
  bundleSizeLabel: string;
  bundleTitleZh: string;
  bundleTitleEn: string;
  bundleDescZh: string;
  bundleDescEn: string;
  workshopTitleZh: string;
  workshopTitleEn: string;
  workshopDescZh: string;
  workshopDescEn: string;
  versionBadge?: string;
}

export interface SiteManifest {
  id: SiteId;
  theme: DataSiteTheme;
  slug: string;
  slugAliases: string[];
  basePath: string;
  isStandalone: boolean;
  victoria3Version: string;
  title: Record<Locale, string>;
  shortLabel: Record<Locale, string>;
  description: Record<Locale, string>;
  icon: string;
  data: {
    dataIndex: string;
    dataRoot: string;
    localeRoot: string;
    uiLocales?: Locale[];
    supportsVersionSwitch: boolean;
    hasVanillaBaseline?: boolean;
  };
  modules: {
    views: "*" | string[];
    routes: "*" | string[];
    showNews: boolean;
    showMap: boolean;
  };
  search: {
    kinds: "*" | string[];
  };
  resourcesMeta?: SiteResourcesMeta;
}

export interface VersionEntry {
  version: string;
  label: string;
  data_index: string;
  map_data?: string;
  province_map?: string;
  country_flags?: string;
}

export interface VersionConfig {
  site_title: string;
  default_version: string;
  versions: VersionEntry[];
}

export interface DataIndexChunkSpec {
  files: string[];
  keys: string[];
  counts?: Record<string, number>;
}

export interface LocaleChunkFileSpec {
  id: string;
  path: string;
  sha256?: string;
  missing?: number;
}

export interface DataIndex {
  meta: {
    dataset_name?: string;
    site_title?: string;
    victoria3_version?: string;
    generated_at?: string;
    compat_version?: string;
    workshop_url?: string;
    recent_update_from?: string;
    recent_update_versions?: Array<{ version: string; from: string; count: number }>;
  };
  chunks: Record<string, DataIndexChunkSpec>;
  locales?: {
    supported: Locale[];
    chunks: Record<string, Record<string, { files: LocaleChunkFileSpec[]; missing?: number }>>;
  };
  search_index?: {
    path: string;
    sha256?: string;
    by_locale?: Partial<Record<Locale, { path: string; sha256?: string }>>;
  };
}

export interface SearchIndexEntry {
  kind: string;
  id: string;
  key: string;
  icon?: string;
  navigationKey?: string;
  interestGroupKey?: string;
  countryTags?: string[];
  names: Partial<Record<Locale, string>>;
  aliases?: Partial<Record<Locale, string[]>>;
}

export interface SearchIndex {
  locales: Locale[];
  entries: SearchIndexEntry[];
}

export interface AnnouncementItem {
  date: string;
  title: string;
  body: string;
  title_zh_hant?: string;
  body_zh_hant?: string;
  title_en?: string;
  body_en?: string;
}

export interface NewsLink {
  lang?: string;
  source: string;
  url: string;
}

export interface NewsItem {
  id: string;
  category: string;
  date: string;
  title: string | { zh?: string; en?: string };
  body?: string | { zh?: string; en?: string };
  links?: NewsLink[];
}

export interface AchievementDetailEntry {
  key: string;
  loc?: LocMap;
}

export interface AchievementRelatedCountryRef {
  tag: string;
  loc?: LocMap;
}

export interface AchievementRecord {
  id: string;
  key: string;
  group_key: string;
  group_order?: number;
  icon?: {
    achieved?: string;
    not_achieved?: string;
  };
  details?: AchievementDetailEntry[];
  related_countries?: AchievementRelatedCountryRef[];
  script?: {
    possible?: string | null;
    happened?: string | null;
  };
  source_file?: string;
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  vc_change_fields?: string[];
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface PopFavoredTypeEntry {
  key: string;
  multiplier: number;
}

export interface PopRuleSummaryLocale {
  threshold?: string;
  formula?: string;
  penalties?: string;
  decay?: string;
}

export interface PopTypeRecord {
  key: string;
  strata: "upper" | "middle" | "lower" | string;
  icon?: string;
  can_always_hire?: boolean;
  military?: boolean;
  is_slave?: boolean;
  subsistence_income?: boolean;
  unemployment?: boolean;
  ignores_employment_proportionality?: boolean;
  start_quality_of_life?: number | null;
  wage_weight?: number | null;
  literacy_target?: number | null;
  education_access?: number | null;
  dependent_wage?: number | null;
  has_qualifications?: boolean;
  qualifications_growth_desc_key?: string;
  qualifications_raw?: string;
  favored_types?: PopFavoredTypeEntry[];
  rule_summary?: {
    zh?: PopRuleSummaryLocale;
    en?: PopRuleSummaryLocale;
  };
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  vc_change_fields?: string[];
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface PopModifierEffectEntry {
  key: string;
  value?: number | string | boolean;
  context?: string;
  is_bool?: boolean;
  is_tooltip?: boolean;
}

export interface PopModifierDefEntry {
  key?: string;
  boolean?: boolean;
  percent?: boolean;
  polarity?: "good" | "bad" | "neutral" | string;
  loc?: LocMap;
}

export interface PopModifierSourceRef {
  kind: string;
  key: string;
  route?: string;
  loc?: LocMap;
}

export interface PopQualificationModifierRecord {
  id: string;
  key: string;
  category: string;
  icon?: string;
  law_group?: string;
  interest_group?: string;
  buildings?: string[];
  route?: string;
  modifiers?: PopModifierEffectEntry[];
  sources?: PopModifierSourceRef[];
  vc_change?: string | Record<string, unknown>;
  vc_change_kind?: string;
  vc_change_fields?: string[];
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface PopAcceptanceStatusRecord {
  id?: string;
  key: string;
  threshold: number;
  loc?: LocMap;
}

export interface PopSocialClassRecord {
  key: string;
  strata?: string;
  allowed_professions?: string[];
  loc?: LocMap;
}

export interface PopSocialHierarchyRecord {
  key: string;
  classes?: PopSocialClassRecord[];
  loc?: LocMap;
}

export interface PopsDataPayload {
  defines?: {
    QUALIFICATIONS_UPDATE_FACTOR?: number;
    QUALIFICATIONS_NUM_MONTHS_AT_START?: number;
    JOB_SATISFACTION_PER_PERCENT_HIGHER_SOL_QUALIFICATION?: number;
    [key: string]: number | undefined;
  };
  acceptanceStatuses?: PopAcceptanceStatusRecord[];
  socialHierarchies?: Record<string, PopSocialHierarchyRecord>;
  popTypes?: PopTypeRecord[];
  modifierDefs?: Record<string, PopModifierDefEntry>;
  modifiers?: PopQualificationModifierRecord[];
}

export interface LocMap {
  [field: string]: string | undefined;
}

export interface TriggerBlock {
  raw?: string;
  laws?: Array<{ id?: string; key: string; loc?: LocMap }>;
  technologies?: Array<{ id?: string; key: string; loc?: LocMap }>;
  interest_groups?: Array<{ id?: string; key: string; loc?: LocMap }>;
  journal_entries?: Array<{ id?: string; key: string; loc?: LocMap }>;
  traits?: Array<{ id?: string; key: string; loc?: LocMap }>;
  variables?: string[];
  loc?: LocMap;
}

export interface ModifierEntry {
  key: string;
  value?: number | string | boolean;
  value_raw?: string;
  polarity?: "good" | "bad" | "neutral";
  category?: { key: string; loc?: LocMap };
  loc?: LocMap;
}

export interface LawGroupRecord {
  id: string;
  key: string;
  category: string;
  sort_order?: number;
  base_enactment_days?: number;
  enactment_approval_mult?: number;
  ideological_opinion_impact?: number;
  affected_by_regime_change?: boolean;
  change_allowed_trigger?: TriggerBlock | null;
  enable?: TriggerBlock | null;
  source_file?: string;
  loc?: LocMap;
}

export interface LawRecord {
  id: string;
  key: string;
  group_key: string;
  parent?: string;
  sort_order?: number;
  icon?: string;
  institution?: { key: string; loc?: LocMap } | string | null;
  institution_modifiers?: ModifierEntry[];
  modifiers?: ModifierEntry[];
  unlocking_technologies?: Array<{ key: string; loc?: LocMap } | string>;
  unlocking_laws?: Array<{ key: string; loc?: LocMap } | string>;
  disallowing_laws?: Array<{ key: string; loc?: LocMap } | string>;
  disallowed_buildings?: Array<{ key: string; loc?: LocMap } | string>;
  removed_buildings_on_activate?: Array<{ key: string; loc?: LocMap } | string>;
  amendments?: Array<LawAmendmentRecord | { key: string; loc?: LocMap } | string>;
  can_enact?: TriggerBlock | null;
  is_visible?: TriggerBlock | null;
  on_enact?: TriggerBlock | null;
  on_activate?: TriggerBlock | null;
  on_deactivate?: TriggerBlock | null;
  enactment_effects?: Array<{ template?: string; [k: string]: unknown }>;
  progressiveness?: number;
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  recent_update?: Record<string, unknown>;
  source_file?: string;
  loc?: LocMap;
}

export interface LawAmendmentTaxModifiers {
  very_low?: ModifierEntry[];
  low?: ModifierEntry[];
  medium?: ModifierEntry[];
  high?: ModifierEntry[];
  very_high?: ModifierEntry[];
  [level: string]: ModifierEntry[] | undefined;
}

export interface LawAmendmentRecord {
  id: string;
  key: string;
  icon?: string;
  parent_law?: string;
  allowed_laws?: Array<{ key: string; loc?: LocMap } | string>;
  parent_laws?: Array<{ key: string; loc?: LocMap } | string>;
  sort_order?: number;
  modifiers?: ModifierEntry[];
  sponsor_modifiers?: ModifierEntry[];
  tax_modifiers?: LawAmendmentTaxModifiers | null;
  tax_modifier_very_low?: ModifierEntry[];
  tax_modifier_low?: ModifierEntry[];
  tax_modifier_medium?: ModifierEntry[];
  tax_modifier_high?: ModifierEntry[];
  tax_modifier_very_high?: ModifierEntry[];
  activism_multiplier?: number;
  possible?: TriggerBlock | null;
  can_enact?: TriggerBlock | null;
  can_repeal?: TriggerBlock | null;
  would_sponsor?: TriggerBlock | null;
  ai_will_revoke?: TriggerBlock | null;
  ai_revoke_weight_modifier_raw?: string;
  on_activate?: TriggerBlock | null;
  on_deactivate?: TriggerBlock | null;
  on_activate_raw?: string;
  on_deactivate_raw?: string;
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  source_file?: string;
  loc?: LocMap;
}

export interface IdeologyLawStanceEntry {
  law_key: string;
  law_group_key?: string;
  stance: string;
  loc?: LocMap;
}

export interface IdeologyUnlockSourceEntry {
  kind: string;
  source_key: string;
  source_file?: string;
  action?: string;
  condition_raw?: string;
  technologies?: Array<{ id?: string; key: string; loc?: LocMap } | string>;
  journal_entries?: Array<{ id?: string; key: string; loc?: LocMap } | string>;
  loc?: LocMap;
}

export interface IdeologyWeightEntry {
  kind?: string;
  value?: number | string;
  desc?: string;
  condition_raw?: string;
  interest_groups?: Array<{ key: string; loc?: LocMap }>;
  laws?: Array<{ key: string; loc?: LocMap }>;
  technologies?: Array<{ key: string; loc?: LocMap }>;
  journal_entries?: Array<{ key: string; loc?: LocMap }>;
  traits?: Array<{ key: string; loc?: LocMap }>;
  loc?: LocMap;
}

export interface IdeologyWeightBlock {
  raw?: string;
  base?: number | string;
  entries?: IdeologyWeightEntry[];
}

export interface IdeologyRecord {
  id?: string;
  key: string;
  icon?: string;
  character_ideology?: boolean;
  is_universal?: boolean;
  country_coverage_count?: number;
  country_coverage_total?: number;
  lawgroup_stances?: Record<string, Record<string, string>>;
  law_stances?: IdeologyLawStanceEntry[];
  stances?: IdeologyLawStanceEntry[];
  unlock_technologies?: Array<{ id?: string; key: string; loc?: LocMap } | string>;
  unlock_journal_entries?: Array<{ id?: string; key: string; loc?: LocMap } | string>;
  unlock_sources?: IdeologyUnlockSourceEntry[];
  flavor_definition_status?: string;
  character_requirements?: {
    country?: TriggerBlock | null;
    interest_group_leader?: TriggerBlock | null;
    non_interest_group_leader?: TriggerBlock | null;
  } | null;
  interest_group_leader_weight?: IdeologyWeightBlock | null;
  non_interest_group_leader_weight?: IdeologyWeightBlock | null;
  source_file?: string;
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface InterestGroupTraitRecord {
  id?: string;
  key: string;
  icon?: string;
  min_approval?: string;
  max_approval?: string;
  modifiers?: ModifierEntry[];
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface InterestGroupPopAttractionEntry {
  label_key: string;
  value_raw?: string | number;
  multiplier_raw?: string | number;
  condition_raw?: string;
  is_otherwise?: boolean;
  pop_types?: Array<{ key: string; negated?: boolean; loc?: LocMap }>;
  employment_building_groups?: Array<{ key: string; negated?: boolean; loc?: LocMap }>;
  loc?: LocMap;
}

export interface InterestGroupVariantRule {
  key?: string;
  source_file?: string;
  source_line?: number;
  condition_raw?: string;
  trigger_raw?: string;
  effects_raw?: string;
  names?: Array<{ key?: string; loc?: LocMap } | string>;
  traits?: Array<{ key?: string; loc?: LocMap } | string>;
  added_ideologies?: Array<{ key?: string; icon?: string; loc?: LocMap } | string>;
  removed_ideologies?: Array<{ key?: string; icon?: string; loc?: LocMap } | string>;
  description?: string;
  loc?: LocMap;
  [key: string]: unknown;
}

export interface InterestGroupConditionVariant {
  key: string;
  country_tags?: string[];
  countryTags?: string[];
  traits?: Array<InterestGroupTraitRecord | { trait?: InterestGroupTraitRecord }>;
  ideologies?: Array<{ key: string; icon?: string; loc?: LocMap } | string>;
  added_ideologies?: Array<{ key: string; icon?: string; loc?: LocMap } | string>;
  removed_ideologies?: Array<{ key: string; icon?: string; loc?: LocMap } | string>;
  rules?: InterestGroupVariantRule[];
  trigger_event_ids?: string[];
  trigger_content_kind?: string;
  trigger_content_id?: string;
  trigger_content_title?: string;
  trigger_event_title?: string;
  trigger_interest_group_key?: string;
  trigger_interest_group_flavor_key?: string;
  trigger_content_sources?: Array<{
    content_kind?: string;
    content_id?: string;
    content_title?: string;
    content_title_zh?: string;
    content_title_en?: string;
    role?: string;
  }>;
  loc?: LocMap;
  [key: string]: unknown;
}

export interface InterestGroupRecord {
  id?: string;
  key: string;
  icon?: string;
  texture?: string;
  color?: { hex?: string; rgb?: number[] };
  ideologies?: Array<{ key: string; icon?: string; loc?: LocMap } | string>;
  character_ideologies?: Array<{ key: string; icon?: string; loc?: LocMap } | string>;
  base_traits?: InterestGroupTraitRecord[];
  pop_attraction?: InterestGroupPopAttractionEntry[];
  potential_flavors?: InterestGroupConditionVariant[];
  condition_variants?: InterestGroupConditionVariant[];
  flavor_variants?: InterestGroupConditionVariant[];
  flavor_rule_count?: number;
  source_file?: string;
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
  [key: string]: unknown;
}

export interface GoodPopNeedRef {
  key: string;
  is_default?: boolean;
  weight?: number | null;
  min_supply_share?: number | null;
  max_supply_share?: number | null;
  wealth_levels?: number[];
  obsession_demand_min?: number | null;
  obsession_demand_mult?: number | null;
  prestige_goods_demand_increase?: number | null;
  loc?: LocMap;
}

export interface GoodEntityRef {
  key: string;
  id?: string;
  tag?: string;
  loc?: LocMap;
}

export interface GoodRecord {
  key: string;
  category?: string;
  price?: number;
  cost?: number;
  tradeable?: boolean;
  fixed_price?: boolean;
  is_local?: boolean;
  prestige_factor?: number;
  traded_quantity?: number;
  convoy_cost_multiplier?: number;
  obsession_chance?: number;
  consumption_tax_cost?: number | null;
  pop_consumption_can_add_infrastructure?: boolean;
  producing_buildings?: GoodEntityRef[];
  consuming_buildings?: GoodEntityRef[];
  pop_needs?: GoodPopNeedRef[];
  obsessed_cultures?: GoodEntityRef[];
  starting_obsessed_cultures?: GoodEntityRef[];
  taboo_cultures?: GoodEntityRef[];
  taboo_religions?: GoodEntityRef[];
  prestige_good_keys?: string[];
  icon?: { site_path?: string; source?: string } | string;
  source_file?: string;
  source_files?: string[];
  vc_change_kind?: string;
  vc_change_fields?: string[];
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface PrestigeGoodRecord {
  key: string;
  base_good_key?: string;
  companies?: GoodEntityRef[];
  icon?: { site_path?: string; source?: string } | string;
  source_file?: string;
  source_files?: string[];
  vc_change_kind?: string;
  vc_change_fields?: string[];
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
  [key: string]: unknown;
}

export interface ProductionMethodEffect {
  key: string;
  value?: number;
  scaling?: string;
  scope?: string;
  condition?: { raw?: string; loc?: LocMap } | null;
  combined?: boolean;
  loc?: LocMap;
}

export interface ProductionMethodAvailabilityCondition {
  kind?: string;
  raw?: string;
  loc?: LocMap;
  [key: string]: unknown;
}

export interface ProductionMethodRecord {
  key: string;
  group_key?: string;
  icon?: { site_path?: string; source?: string } | string;
  effects?: ProductionMethodEffect[];
  unlocking_technologies?: Array<{ key: string; loc?: LocMap } | string>;
  availability_conditions?: ProductionMethodAvailabilityCondition[];
  source_file?: string;
  vc_change_kind?: string;
  vc_change_fields?: string[];
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface ProductionMethodGroupRecord {
  key: string;
  icon?: { site_path?: string; source?: string } | string;
  production_method_keys?: string[];
  production_methods?: string[];
  method_keys?: string[];
  is_hidden_when_unavailable?: boolean;
  source_file?: string;
  vc_change_kind?: string;
  vc_change_fields?: string[];
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface BuildingGroupRecord {
  key: string;
  category_key?: string;
  parent_group_key?: string;
  economy_of_scale?: boolean;
  is_government_funded?: boolean;
  order?: number;
  source_file?: string;
  loc?: LocMap;
  [key: string]: unknown;
}

export interface BuildingRecord {
  key: string;
  aliases?: string[];
  icon?: { site_path?: string; source?: string } | string;
  city_type?: string;
  combination_count?: number;
  building_group?: { key: string; category_key?: string; order?: number; loc?: LocMap };
  board_group?: {
    key: string;
    cluster_key?: string;
    order?: number;
    cluster_order?: number;
    item_order?: number;
    loc?: LocMap;
  };
  required_construction?: number | string;
  required_construction_value?: number | null;
  resource_map_available?: boolean;
  resource_map_kind?: string;
  production_method_group_keys?: string[];
  unlocking_technologies?: Array<{ key: string; loc?: LocMap } | string>;
  source_file?: string;
  source_files?: string[];
  vc_change_kind?: string;
  vc_change_fields?: string[];
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface NeedsEntryRecord {
  goods_key: string;
  weight?: number | null;
  min_supply_share?: number | null;
  max_supply_share?: number | null;
}

export interface NeedsCategoryRecord {
  key: string;
  default_good_key?: string;
  entries?: NeedsEntryRecord[];
  loc?: LocMap;
}

export interface NeedsBuyPackageRecord {
  level: number;
  political_strength?: number | null;
  values?: Record<string, number>;
}

export interface NeedsDatasetSnapshot {
  needs?: NeedsCategoryRecord[];
  packages?: NeedsBuyPackageRecord[];
}

export interface NeedsDataPayload {
  current?: NeedsDatasetSnapshot | null;
  baseline?: NeedsDatasetSnapshot | null;
}

export interface StateRegionCappedResourceEntry {
  key: string;
  amount: number;
  loc?: LocMap;
}

export interface StateRegionDiscoverableResourceEntry {
  key?: string;
  type?: string;
  resource_type?: string;
  amount?: number | null;
  discovered_amount?: number | null;
  undiscovered_amount?: number | null;
  depleted_amount?: number | null;
  depleted_type?: string;
  loc?: LocMap;
}

export interface StateRegionArableResourceEntry {
  id?: string;
  key: string;
  loc?: LocMap;
}

export interface StateTraitCategoryRef {
  key: string;
  loc?: LocMap;
}

export interface StateTraitRecord {
  id?: string;
  key: string;
  icon?: string;
  has_mapi?: boolean;
  categories?: StateTraitCategoryRef[];
  modifiers?: ModifierEntry[];
  technology_modifiers?: Array<{
    id?: string;
    technologies?: Array<{ key: string; loc?: LocMap } | string>;
    technology?: { key: string; loc?: LocMap } | string;
    modifiers?: ModifierEntry[];
  }>;
  required_techs_for_colonization?: Array<{ key: string; loc?: LocMap } | string>;
  disabling_technologies?: Array<{ key: string; loc?: LocMap } | string>;
  source_file?: string;
  loc?: LocMap;
}

export interface StateDynamicNameVariant {
  id?: string;
  name_key: string;
  order?: number;
  state_key?: string;
  source_file?: string;
  trigger_raw?: string;
  loc?: LocMap;
}

export interface StateStartingOwnerRef {
  id?: string;
  tag: string;
  loc?: LocMap;
}

export interface StateStartingPopulationByOwner {
  tag: string;
  population: number;
}

export interface StrategicRegionRef {
  id?: string;
  key: string;
  loc?: LocMap;
}

export interface StateRegionRecord {
  key: string;
  id?: string;
  numeric_id?: number;
  is_sea?: boolean;
  arable_land?: number | null;
  arable_resources?: Array<StateRegionArableResourceEntry | string>;
  capped_resources?: StateRegionCappedResourceEntry[] | Record<string, number>;
  discoverable_resources?: StateRegionDiscoverableResourceEntry[];
  traits?: Array<StateTraitRecord | string>;
  strategic_region_key?: string;
  strategic_regions?: StrategicRegionRef[];
  starting_owners?: StateStartingOwnerRef[];
  starting_population?: number | null;
  starting_population_by_owner?: StateStartingPopulationByOwner[];
  subsistence_building?: string;
  homeland_cultures?: Array<{ id?: string; key: string; loc?: LocMap } | string>;
  dynamic_name_variants?: StateDynamicNameVariant[];
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  source_file?: string;
  loc?: LocMap;
}

export interface StrategicRegionRecord {
  id?: string;
  key: string;
  capital_province?: string;
  map_color?: { hex?: string; rgb?: number[] | null };
  states?: Array<{ id?: string; key: string; loc?: LocMap }>;
  starting_owners?: StateStartingOwnerRef[];
  starting_population?: number | null;
  homeland_cultures?: Array<{ id?: string; key: string; loc?: LocMap }>;
  source_file?: string;
  loc?: LocMap;
}

export interface GeographicRegionRecord {
  id?: string;
  key: string;
  geographic_region_group?: string;
  state_regions?: Array<{ id?: string; key: string; loc?: LocMap }>;
  strategic_regions?: Array<{ id?: string; key: string; loc?: LocMap }>;
  starting_population?: number | null;
  source_file?: string;
  loc?: LocMap;
}

export interface MapPoleEntryRaw {
  c?: number;
  clearance?: number;
  p?: Array<[number, number] | { x: number; y: number }>;
  candidates?: Array<[number, number] | { x: number; y: number }>;
}

export interface MapDataPayload {
  width: number;
  height: number;
  stateKeys: string[];
  ownerKeys?: string[];
  terrainKeys?: string[];
  runs: number[];
  ownerRuns?: number[];
  terrainRuns?: number[];
  statePoles?: Record<string, MapPoleEntryRaw>;
}

export interface VectorMapTopology {
  version: number;
  width: number;
  height: number;
  scale: number;
  /** 1 = internal state border, 2 = coastline */
  arcMeta: number[];
  /** Delta-encoded flattened coordinates `[x0, y0, dx1, dy1, ...]` scaled by `scale` */
  arcs: number[][];
  /** stateKey -> rings -> signed arc indices (`>= 0` forward, `< 0` reversed via bitwise NOT `~idx`) */
  states: Record<string, number[][]>;
  /** Optional v2 split-state shared arcs for infinite-resolution owner borders inside split states */
  splitArcs?: number[][];
  splitArcMeta?: number[];
  splitOwners?: Record<string, Array<{ owner: string; rings: number[][] }>>;
}

export interface VanillaRegionBaselineEntry {
  arable_land?: number | null;
  arable?: number | null;
  capped?: Record<string, number>;
  discoverable?: Record<
    string,
    | number
    | {
        amount?: number | null;
        discovered_amount?: number | null;
        undiscovered_amount?: number | null;
      }
  >;
  traits?: Record<string, unknown>;
}

export interface CompanyRecentUpdateEntry {
  version?: string;
  from?: string;
  kind?: string;
  fields?: string[];
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

export interface CompanyRecord {
  id?: string;
  key: string;
  icon?: { site_path?: string; source?: string } | string;
  background?: string;
  category?: string;
  company_kind?: string;
  flavored_company?: boolean;
  is_easter_egg_company?: boolean;
  uses_dynamic_naming?: boolean;
  dlc_key?: string;
  dlc_icon?: string;
  dlc?: string;
  dlc_feature?: string;
  building_types?: Array<{ key: string; loc?: LocMap } | string>;
  extension_building_types?: Array<{ key: string; loc?: LocMap } | string>;
  possible_prestige_goods?: Array<{ key: string; loc?: LocMap } | string>;
  has_prestige_goods?: boolean;
  has_generic_prestige_goods?: boolean;
  has_special_prestige_goods?: boolean;
  prestige_goods_kind?: string;
  prosperity_modifiers?: ModifierEntry[];
  prosperity_modifier?: ModifierEntry[];
  required_technologies?: Array<{ key: string; loc?: LocMap } | string>;
  ai_will_do_technologies?: Array<{ key: string; loc?: LocMap } | string>;
  preferred_headquarters?: Array<{ key: string; loc?: LocMap }>;
  referenced_countries?: Array<{ tag?: string; key?: string; loc?: LocMap }>;
  referenced_cultures?: Array<{ key: string; loc?: LocMap }>;
  referenced_strategic_regions?: Array<{ key: string; loc?: LocMap }>;
  referenced_geographic_regions?: Array<{ key: string; loc?: LocMap }>;
  referenced_state_regions?: Array<{ key: string; loc?: LocMap }>;
  referenced_buildings?: Array<{ key: string; loc?: LocMap }>;
  potential_raw?: string;
  attainable_raw?: string;
  possible_raw?: string;
  prestige_goods_trigger_raw?: string;
  ai_will_do_raw?: string;
  ai_weight_raw?: string;
  ai_construction_targets_raw?: string;
  recent_updates?: CompanyRecentUpdateEntry[];
  recent_update_kind?: string;
  recent_update_fields?: string[];
  recent_update_before?: Record<string, unknown>;
  vc_change_kind?: string;
  vc_change_fields?: string[];
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  source_file?: string;
  loc?: LocMap;
}

export interface TechnologyEraRecord {
  key: string;
  cost?: number;
  loc?: LocMap;
}

export interface TechnologyReferenceItem {
  key: string;
  icon?: { site_path?: string; source?: string } | string;
  icon_path?: string;
  display_label?: string;
  loc?: LocMap;
}

export interface TechnologyReferences {
  buildings?: TechnologyReferenceItem[];
  production_methods?: TechnologyReferenceItem[];
  laws?: TechnologyReferenceItem[];
  companies?: TechnologyReferenceItem[];
  combat_units?: TechnologyReferenceItem[];
  ship_types?: TechnologyReferenceItem[];
  mobilization_options?: TechnologyReferenceItem[];
  diplomatic_actions?: TechnologyReferenceItem[];
  treaty_articles?: TechnologyReferenceItem[];
  parties?: TechnologyReferenceItem[];
}

export interface TechnologyResearchResult {
  kind: "ideology" | "journal" | "event" | "political-movement" | string;
  key?: string;
  from?: { key: string; loc?: LocMap };
  to?: { key: string; loc?: LocMap };
  loc?: LocMap;
}

export interface TechnologyModifierEntry extends ModifierEntry {
  vc_change_kind?: string;
  mod_change?: ModChangeInfo;
}

export interface TechnologyRecord {
  id?: string;
  key: string;
  era?: string;
  era_cost?: number;
  category?: "production" | "military" | "society" | string;
  sort_order?: number;
  icon?: { site_path?: string; source?: string } | string;
  prerequisites?: string[];
  unlocks?: Array<string | { key: string; loc?: LocMap }>;
  modifiers?: TechnologyModifierEntry[];
  references?: TechnologyReferences;
  on_researched?: string | { raw?: string } | null;
  ai_weight?: string | { raw?: string } | null;
  research_results?: TechnologyResearchResult[];
  can_research?: boolean;
  source_file?: string;
  vc_change_kind?: string;
  vc_change_fields?: string[];
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface ReligionDevoutFlavorRecord {
  key: string;
  country_tags?: string[];
  is_used_by_country?: boolean;
  traits?: string[];
  source_file?: string;
  name_zh?: string;
  loc?: LocMap;
}

export interface ReligionRecord {
  id?: string;
  key: string;
  texture?: string;
  icon?: string;
  icon_source?: string;
  color?: { hex?: string; rgb?: number[]; model?: string; raw?: string };
  heritage?: { key: string; loc?: LocMap } | string;
  heritage_key?: string;
  heritage_group_key?: string;
  starting_population?: number | null;
  country_count?: number;
  country_tags?: string[];
  taboos?: string[];
  devout_flavors?: ReligionDevoutFlavorRecord[];
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  source_file?: string;
  name_zh?: string;
  loc?: LocMap;
}

export interface PartyNameVariantRecord {
  id?: string;
  key: string;
  name_zh?: string;
  country_tags?: string[];
  source_file?: string;
  source_line?: number;
  trigger?: TriggerBlock | null;
  trigger_raw?: string;
  loc?: LocMap;
}

export interface PartyJoinWeightRecord {
  raw?: string;
  base?: number | string;
  entries?: IdeologyWeightEntry[];
}

export interface PartyRecord {
  id?: string;
  key: string;
  name?: string;
  name_zh?: string;
  category?: string;
  color?: { hex?: string; rgb?: number[] };
  icon?: { site_path?: string; source?: string } | string;
  unlocking_technologies?: Array<{ id?: string; key: string; loc?: LocMap } | string>;
  valid_for_country?: TriggerBlock | null;
  available_for_interest_group?: TriggerBlock | null;
  join_weight?: PartyJoinWeightRecord | null;
  name_variants?: PartyNameVariantRecord[];
  source_file?: string;
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface JournalEntryRecord {
  id?: string;
  key?: string;
  group?: string;
  group_key?: string;
  icon?: string;
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
  [key: string]: unknown;
}

export interface EventRecord {
  id?: string;
  key?: string;
  group?: string;
  group_key?: string;
  namespace?: string;
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  locales?: {
    zhHans?: { title?: string };
    en?: { title?: string };
  };
  loc?: LocMap;
  [key: string]: unknown;
}

export interface DecisionRecord {
  id?: string;
  key?: string;
  group?: string;
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
  [key: string]: unknown;
}

export interface ContentByCountryBucket {
  journals?: string[];
  events?: string[];
  decisions?: string[];
}

export interface CharacterPortraitEntry {
  dna_key?: string;
  thumb?: string;
  portrait?: string;
}

export interface CharacterUsageBlock {
  kind: string;
  earliest_date?: string;
  latest_date?: string;
  country_trigger_raw?: string;
  interest_group_trigger_raw?: string;
  company_trigger_raw?: string;
  raw?: string;
}

export interface CharacterStartingOverride {
  country_tag: string;
  overrides?: Record<string, unknown>;
}

export interface CharacterReferences {
  countries?: string[];
  companies?: string[];
  journals?: string[];
  events?: string[];
  decisions?: string[];
}

export interface CharacterRecord {
  id?: string;
  key: string;
  dna_key?: string;
  has_valid_dna?: boolean;
  dna_source_file?: string;
  source_kind?: string;
  historical?: boolean;
  female?: boolean;
  age?: number | string;
  primary_appearance?: string;
  appearances?: string[];
  primary_role?: string;
  roles?: string[];
  birth_date?: string;
  earliest_usage_date?: string;
  latest_usage_date?: string;
  country_tags?: string[];
  starting_country_tags?: string[];
  home_region_key?: string;
  strategic_region_keys?: string[];
  culture_key?: string;
  culture_is_primary?: boolean;
  religion_key?: string;
  interest_group_key?: string;
  ideology_key?: string;
  traits?: string[];
  dlc_keys?: string[];
  company_keys?: string[];
  commander_rank?: string;
  holding_type?: string;
  usage_blocks?: CharacterUsageBlock[];
  inline_trigger_raw?: string;
  on_created_raw?: string;
  starting_overrides?: CharacterStartingOverride[];
  starting_history_files?: string[];
  source_files?: string[];
  references?: CharacterReferences;
  legacy_display_name?: { zh?: string; en?: string };
  portrait?: string;
  portrait_path?: string;
  image?: string;
  ideology?: string;
  culture?: string;
  religion?: string;
  interest_group?: string;
  vc_change_kind?: string;
  vc_change_fields?: string[];
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
  [key: string]: unknown;
}

export interface CharacterTraitModifierEntry {
  key: string;
  value?: number;
  value_raw?: string;
  polarity?: "good" | "bad" | "neutral" | string;
  percent?: boolean;
  loc?: LocMap;
}

export interface CharacterTraitRecord {
  id?: string;
  key: string;
  type?: "personality" | "skill" | "condition" | string;
  icon?: string;
  character_count?: number;
  value?: number | null;
  modifiers?: Record<string, CharacterTraitModifierEntry[]>;
  replace_keys?: string[];
  replaced_by_keys?: string[];
  possible_raw?: string;
  weight_raw?: string;
  source_file?: string;
  vc_change_kind?: string;
  vc_change_fields?: string[];
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
  [key: string]: unknown;
}

export interface CharacterRefs {
  byCountry?: Record<string, { starting?: string[]; template?: string[]; event?: string[] }>;
  byCompany?: Record<string, string[]>;
  byJournal?: Record<string, string[]>;
  byEvent?: Record<string, string[]>;
  byDecision?: Record<string, string[]>;
}

export interface NamePoolDictEntry {
  zh?: string;
  en?: string;
  native?: string;
  native_source?: string;
}

export interface NamePoolDictionary {
  zh?: Record<string, string>;
  en?: Record<string, string>;
  nativeOverrides?: Record<string, Record<string, string>>;
  byKey?: Record<string, NamePoolDictEntry>;
  [key: string]: unknown;
}

export interface NamePoolBucket {
  count?: number;
  duplicate_count?: number;
  keys?: string[];
}

export interface NamePoolRecord {
  id?: string;
  key: string;
  name_zh?: string;
  name_en?: string;
  color_hex?: string;
  color?: { hex?: string; rgb?: number[] };
  name_format?: string;
  native_source?: string;
  native_sources?: string[];
  name_pools?: Record<string, string[] | NamePoolBucket>;
  pools?: Record<string, string[] | NamePoolBucket>;
  counts?: Record<string, number>;
  name_entry_count?: number;
  unique_name_count?: number;
  total_entries?: number;
  unique_entries?: number;
  vc_change_kind?: string;
  vc_change_fields?: string[];
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
  [key: string]: unknown;
}

export interface MilitaryIconRef {
  site_path?: string;
  source?: string;
}

export interface MilitaryTechRef {
  key: string;
  id?: string;
  loc?: LocMap;
}

export interface MilitaryModifierEntry {
  key: string;
  value?: number;
  value_raw?: string;
  color?: "good" | "bad" | "neutral" | string;
  decimals?: number;
  is_boolean?: boolean;
  is_percent?: boolean;
  good_key?: string;
  good_scale?: string;
  stat_kind?: string;
  target_ship_key?: string;
  loc?: LocMap;
}

export interface CombatUnitImageEntry {
  site_path?: string;
  source?: string;
  graphics?: string[];
  is_fallback?: boolean;
}

export interface CombatUnitGroupRecord {
  key: string;
  order?: number;
  color?: string;
  default_group?: boolean;
  source_file?: string;
  display_name?: string;
  vc_change_kind?: string;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface CombatUnitTypeRecord {
  key: string;
  group: string;
  tier_order?: number;
  max_manpower?: number;
  supply_capacity?: number;
  conscript_peasant_levies?: boolean;
  icon?: MilitaryIconRef;
  combat_unit_images?: CombatUnitImageEntry[];
  unlocking_technologies?: Array<MilitaryTechRef | string>;
  battle_modifiers?: MilitaryModifierEntry[];
  formation_modifiers?: MilitaryModifierEntry[];
  upkeep_modifiers?: MilitaryModifierEntry[];
  source_file?: string;
  display_name?: string;
  name_en?: string;
  name_zh?: string;
  vc_change_kind?: string;
  vc_change_fields?: string[];
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface ShipGroupRecord {
  key: string;
  category?: string;
  order?: number;
  color?: string;
  icon?: MilitaryIconRef;
  source_file?: string;
  display_name?: string;
  vc_change_kind?: string;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface ShipTypeRecord {
  key: string;
  ship_group: string;
  ai_ship_category?: string;
  order?: number;
  can_be_flagship?: boolean;
  utility_slot_count?: number;
  vulnerability_exploitation?: number | null;
  modification_construction_cost?: number | null;
  icon?: MilitaryIconRef;
  unlocking_technologies?: Array<MilitaryTechRef | string>;
  stats?: Record<string, number>;
  modifiers?: MilitaryModifierEntry[];
  against_ship_type_modifiers?: MilitaryModifierEntry[];
  distance_to_port_modifiers?: MilitaryModifierEntry[];
  construction_goods?: MilitaryModifierEntry[];
  materiel_goods?: MilitaryModifierEntry[];
  modifications?: Record<string, string[]>;
  is_obsolete_raw?: string;
  is_very_obsolete_raw?: string;
  source_file?: string;
  display_name?: string;
  name_en?: string;
  name_zh?: string;
  vc_change_kind?: string;
  vc_change_fields?: string[];
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface ShipModificationSlotRecord {
  key: string;
  order?: number;
  utility?: boolean;
  icon?: MilitaryIconRef;
  source_file?: string;
  display_name?: string;
  loc?: LocMap;
}

export interface ShipModificationRecord {
  key: string;
  slot?: string;
  is_utility?: boolean;
  icon?: MilitaryIconRef;
  unlocking_technologies?: Array<MilitaryTechRef | string>;
  modifiers?: MilitaryModifierEntry[];
  construction_goods?: MilitaryModifierEntry[];
  materiel_goods?: MilitaryModifierEntry[];
  source_file?: string;
  display_name?: string;
  name_en?: string;
  name_zh?: string;
  vc_change_kind?: string;
  vc_change_fields?: string[];
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface MobilizationOptionGroupRecord {
  key: string;
  order?: number;
  weight?: number;
  source_file?: string;
  display_name?: string;
  vc_change_kind?: string;
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface MobilizationOptionRecord {
  key: string;
  group: string;
  order?: number;
  kind?: string;
  can_be_turned_off?: boolean;
  can_be_turned_off_raw?: string;
  possible_raw?: string;
  on_activate_while_mobilized_raw?: string;
  on_deactivate_raw?: string;
  on_deactivate_while_mobilized_raw?: string;
  icon?: MilitaryIconRef;
  unlocking_technologies?: Array<MilitaryTechRef | string>;
  unlocking_principles?: string[];
  unit_modifiers?: MilitaryModifierEntry[];
  upkeep_modifiers?: MilitaryModifierEntry[];
  upkeep_modifiers_unscaled?: MilitaryModifierEntry[];
  source_file?: string;
  display_name?: string;
  name_en?: string;
  name_zh?: string;
  vc_change_kind?: string;
  vc_change_fields?: string[];
  mod_change?: ModChangeInfo;
  loc?: LocMap;
}

export interface MilitaryDefinesPayload {
  NMilitary?: Record<string, number>;
  NBattle?: Record<string, number>;
  NSeasons?: Record<string, number>;
  NWar?: Record<string, number>;
  static_modifiers?: Record<string, MilitaryModifierEntry[]>;
}

export interface CommanderOrderRecord {
  key: string;
  order?: number;
  military_type?: string;
  behavior?: string;
  is_basic?: boolean;
  experience?: number;
  modifiers?: MilitaryModifierEntry[];
  required_traits?: string[];
  required_unit_fractions?: Array<{ unit_key: string; min_fraction: number }>;
  possible_raw?: string;
  name_zh?: string;
  name_en?: string;
  loc?: LocMap;
  source_file?: string;
}

export interface NavalMissionRecord {
  key: string;
  order?: number;
  flags?: string[];
  experience?: number;
  ai_will_cancel_for_transportation?: boolean;
  intercept_targets?: string[];
  piracy_targets?: string[];
  command_modifiers?: MilitaryModifierEntry[];
  requires_dlc?: string;
  potential_raw?: string;
  name_zh?: string;
  name_en?: string;
  loc?: LocMap;
  source_file?: string;
}

export interface BattleConditionRecord {
  key: string;
  order?: number;
  side?: "attacker" | "defender" | "both" | string;
  is_instant_switch?: boolean;
  is_guerilla?: boolean;
  excludes?: string[];
  base_weight?: number;
  terrain_bonuses?: Array<{ terrain: string; add: number }>;
  label_bonuses?: Array<{ label: string; add: number }>;
  trait_label_bonuses?: Array<{ trait: string; label: string; add: number }>;
  condition_synergies?: Array<{ condition: string; add: number }>;
  modifier_mult_keys?: string[];
  modifiers?: MilitaryModifierEntry[];
  possible_raw?: string;
  instant_switch_raw?: string;
  weight_raw?: string;
  name_zh?: string;
  name_en?: string;
  loc?: LocMap;
  source_file?: string;
}

export interface NavalBattleConditionRecord {
  key: string;
  order?: number;
  base_weight?: number;
  harvest_bonuses?: Array<{ harvest_condition: string; multiply?: number; add?: number }>;
  max_hull_damage?: number;
  max_crew_damage?: number;
  period?: number;
  intensity_min?: number;
  intensity_max?: number;
  modifiers?: MilitaryModifierEntry[];
  weight_raw?: string;
  name_zh?: string;
  name_en?: string;
  loc?: LocMap;
  source_file?: string;
}

export interface TerrainCombatRecord {
  key: string;
  order?: number;
  combat_width: number | null;
  risk?: number;
  labels?: string[];
  is_water?: boolean;
  name_zh?: string;
  name_en?: string;
  loc?: LocMap;
  source_file?: string;
}

export interface UnitExperienceLevelRecord {
  key: string;
  level: number;
  needed_experience: number;
  unit_modifiers?: MilitaryModifierEntry[];
  name_zh?: string;
  name_en?: string;
  loc?: LocMap;
  source_file?: string;
}

export interface ShipVeterancyLevelRecord {
  key: string;
  level: number;
  experience_threshold: number;
  modifiers?: MilitaryModifierEntry[];
  name_zh?: string;
  name_en?: string;
  loc?: LocMap;
  source_file?: string;
}

export interface CommanderRankRecord {
  key: string;
  rank_value: number;
  character_modifiers?: MilitaryModifierEntry[];
  general_modifiers?: MilitaryModifierEntry[];
  admiral_modifiers?: MilitaryModifierEntry[];
  country_modifiers?: MilitaryModifierEntry[];
  title_general_zh?: string;
  title_general_en?: string;
  title_admiral_zh?: string;
  title_admiral_en?: string;
  loc?: LocMap;
  source_file?: string;
}

export interface NavalFortificationPmRecord {
  key: string;
  order?: number;
  unlocking_technologies?: Array<MilitaryTechRef | string>;
  state_modifiers?: MilitaryModifierEntry[];
  building_goods?: MilitaryModifierEntry[];
  building_employment?: MilitaryModifierEntry[];
  name_zh?: string;
  name_en?: string;
  loc?: LocMap;
  source_file?: string;
}

export interface MilitaryExtendedData {
  defines?: MilitaryDefinesPayload;
  commander_orders?: CommanderOrderRecord[];
  naval_missions?: NavalMissionRecord[];
  battle_conditions?: BattleConditionRecord[];
  naval_battle_conditions?: NavalBattleConditionRecord[];
  terrain_combat?: TerrainCombatRecord[];
  unit_experience_levels?: UnitExperienceLevelRecord[];
  ship_veterancy_levels?: ShipVeterancyLevelRecord[];
  commander_ranks?: CommanderRankRecord[];
  naval_fortification_pms?: NavalFortificationPmRecord[];
}

export interface CountryFlagVariant {
  key: string;
  exportKey?: string;
  image: string;
  priority?: number;
  subjectCanton?: string;
  allowOverlordCanton?: boolean | string;
  triggerSummary?: string;
  triggerRaw?: string;
  sourceLine?: number;
}

export interface CountryFlagEntry {
  tag: string;
  name?: string;
  source?: string;
  assetDir?: string;
  variants: CountryFlagVariant[];
}

export interface CountryStartingLawAmendmentRef {
  id?: string;
  key: string;
  loc?: LocMap;
}

export interface CountryStartingLawRecord {
  id?: string;
  key: string;
  group?: string;
  group_key?: string;
  group_name_zh?: string;
  category?: string;
  group_sort_order?: number;
  icon?: string;
  source?: string;
  source_detail?: string;
  starting_amendments?: CountryStartingLawAmendmentRef[];
  loc?: LocMap;
}

export interface CountryStartingTechRef {
  id?: string;
  key: string;
  era?: string;
  category?: string;
  icon?: string;
  loc?: LocMap;
}

export interface CountryStartingDiplomacyRecord {
  type: string;
  targetTag?: string;
  target_tag?: string;
  target?: { id?: string; tag?: string; loc?: LocMap };
  targetName?: string;
  subjectRole?: string;
  subject_role?: string;
  subjectType?: string;
  subject_type?: string;
  pactType?: string;
  pact_type?: string;
  value?: number;
  months?: number;
  source_file?: string;
  source_line?: number;
}

export interface CountryDynamicNameVariant {
  id?: string;
  name_key: string;
  adjective_key?: string;
  country_tag?: string;
  order?: number;
  priority?: number | string;
  is_revolutionary?: boolean | string;
  trigger_raw?: string;
  source_file?: string;
  loc?: LocMap;
}

export interface CountryDynamicMapColorRule {
  id?: string;
  key: string;
  color_key?: string;
  color_hex?: string;
  color_rgb?: string | number[];
  color_raw?: string;
  possible_raw?: string;
  source_file?: string;
  loc?: LocMap;
}

export interface CountryInterestGroupEntry {
  id?: string;
  key: string;
  texture?: string;
  display_name?: { key?: string; is_flavored?: boolean; loc?: LocMap };
  active_traits?: InterestGroupTraitRecord[];
  active_ideologies?: Array<{ key: string; id?: string; icon?: string; loc?: LocMap }>;
  added_ideologies?: Array<{ key: string; id?: string; icon?: string; loc?: LocMap }>;
  removed_ideologies?: Array<{ key: string; id?: string; icon?: string; loc?: LocMap }>;
  applied_rules?: InterestGroupVariantRule[];
  vc_change_kind?: string;
  loc?: LocMap;
}

export interface CountryPrimaryCulturePath {
  culture?: string;
  added_culture?: string;
  removed_culture?: string;
  content_type?: string;
  content_id?: string;
  effect_kind?: string;
  source_file?: string;
  source_line?: number;
  eligible_when?: {
    homeland_culture?: string;
    culture_present?: string;
    country_or_was_formed_from_any?: string[];
    was_formed_from_any?: string[];
    primary_cultures_any?: string[];
    requires_variable?: string;
    minimum_culture_acceptance?: string;
    one_of?: string[];
    has_journal_entry?: string;
  };
}

export interface CountryPrimaryCultureOptionGroup {
  options?: Array<{
    added_primary_cultures?: string[];
    was_formed_from_any?: string[];
  }>;
}

export interface CultureTraitRef {
  id?: string;
  key: string;
  group_key?: string;
  type?: string;
  loc?: LocMap;
}

export interface CultureTraitRecord {
  id?: string;
  key: string;
  type?: string;
  group_key?: string;
  source_file?: string;
  loc?: LocMap;
}

export interface CultureTraitGroupRecord {
  id?: string;
  key: string;
  type?: string;
  source_file?: string;
  loc?: LocMap;
}

export interface CultureStartingObsessionSource {
  id?: string;
  key?: string;
  country_tags?: string[];
  journal_file?: string;
  script_file?: string;
  script_key?: string;
  loc?: LocMap;
}

export interface CultureStartingObsessionRef {
  id?: string;
  key: string;
  sources?: CultureStartingObsessionSource[];
  loc?: LocMap;
}

export interface CultureRelatedCountryRef {
  id?: string;
  tag: string;
  loc?: LocMap;
}

export interface CultureEntityRef {
  id?: string;
  key: string;
  loc?: LocMap;
}

export interface CultureSameTraditionEntry {
  tradition_key?: string;
  tradition?: CultureTraitRef;
  cultures?: Array<CultureEntityRef | string>;
}

export interface CultureRecord {
  id?: string;
  key: string;
  color?: { hex?: string; rgb?: number[]; source?: string };
  religion?: { id?: string; key: string; loc?: LocMap } | string | null;
  starting_population?: number | null;
  heritage?: CultureTraitRef | null;
  heritage_group?: CultureTraitRef | null;
  language?: CultureTraitRef | null;
  language_group?: CultureTraitRef | null;
  traditions?: Array<CultureTraitRef | string>;
  traits?: Array<CultureTraitRef | string>;
  trait_groups?: Array<CultureTraitRef | string>;
  homeland_state_regions?: Array<{ id?: string; key: string; loc?: LocMap } | string>;
  homeland_strategic_regions?: StrategicRegionRef[];
  obsessions?: Array<{ id?: string; key: string; loc?: LocMap } | string>;
  static_obsessions?: Array<{ id?: string; key: string; loc?: LocMap } | string>;
  starting_obsessions?: CultureStartingObsessionRef[];
  taboos?: Array<{ id?: string; key: string; loc?: LocMap } | string>;
  related_countries?: CultureRelatedCountryRef[];
  same_heritage_group_cultures?: Array<CultureEntityRef | string>;
  same_heritage_cultures?: Array<CultureEntityRef | string>;
  same_language_group_cultures?: Array<CultureEntityRef | string>;
  same_language_cultures?: Array<CultureEntityRef | string>;
  same_tradition_cultures?: Record<string, Array<CultureEntityRef | string>> | CultureSameTraditionEntry[];
  same_trait_group_cultures?: Array<CultureEntityRef | string>;
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  mod_change?: ModChangeInfo;
  source?: string;
  loc?: LocMap;
}

export interface CountryRecord {
  id?: string;
  key?: string;
  tag: string;
  existsAtStart?: boolean | string;
  isReleasable?: boolean | string;
  isFormable?: boolean | string;
  isMajorFormable?: boolean | string;
  isMinorFormable?: boolean | string;
  isSpecial?: boolean | string;
  isDualHeritage?: boolean | string;
  isCivilWar?: boolean | string;
  is_civil_war?: boolean;
  civil_war?: boolean;
  countryType?: string;
  countryTypeLoc?: string;
  tier?: string;
  tierLoc?: string;
  tierPrestige?: number | string;
  religion?: string;
  religionSource?: string;
  colorHex?: string;
  colorRgb?: number[];
  map_color?: { hex?: string; rgb?: number[] };
  capital?: string | { key?: string };
  startingStateCount?: number;
  startingStates?: string[];
  incorporatedStates?: string[];
  startingPopulation?: number | null;
  startingOverlordTag?: string;
  startingSubjectType?: string;
  startingSubjectUsesOverlordColor?: boolean;
  startingTechnologyTier?: number | null;
  startingTechnologyTemplate?: string;
  startingTechnologyEras?: string[];
  startingTechnologyTemplateTechnologies?: CountryStartingTechRef[];
  startingTechnologies?: CountryStartingTechRef[];
  startingLaws?: CountryStartingLawRecord[];
  startingAmendments?: Array<{ key?: string } | string>;
  startingDiplomacy?: CountryStartingDiplomacyRecord[];
  primaryCultures?: string[];
  primary_cultures?: Array<string | { key?: string }>;
  primaryCultureHeritages?: CultureTraitRef[];
  primaryCultureHeritageGroups?: CultureTraitRef[];
  primaryCultureLanguages?: CultureTraitRef[];
  primaryCultureLanguageGroups?: CultureTraitRef[];
  primaryCultureTraditions?: CultureTraitRef[];
  primaryCultureTraits?: CultureTraitRef[];
  primaryCultureTraitGroups?: CultureTraitRef[];
  primaryCultureHomelandStateRegions?: Array<{ id?: string; key: string; loc?: LocMap }>;
  primaryCultureHomelandStrategicRegions?: StrategicRegionRef[];
  primaryCultureExpansionPaths?: CountryPrimaryCulturePath[];
  primaryCultureConditionalPaths?: CountryPrimaryCulturePath[];
  primaryCultureReplacementPaths?: CountryPrimaryCulturePath[];
  primaryCultureOptionGroups?: CountryPrimaryCultureOptionGroup[];
  locationStateRegions?: Array<{ id?: string; key: string; loc?: LocMap }>;
  locationStrategicRegions?: StrategicRegionRef[];
  location_strategic_regions?: StrategicRegionRef[];
  specialMechanic?: string;
  canFormTags?: string[];
  formationRequiredCultures?: string[];
  formationStrategicRegions?: StrategicRegionRef[];
  formationStateRegions?: Array<{ id?: string; key: string; loc?: LocMap }>;
  formationStates?: string[];
  formationRegion?: string;
  releaseStates?: string[];
  dynamicNameVariants?: CountryDynamicNameVariant[];
  dynamicMapColorRules?: CountryDynamicMapColorRule[];
  interestGroups?: CountryInterestGroupEntry[];
  vc_change_kind?: string;
  vc_change?: Record<string, unknown>;
  vc_change_fields?: string[];
  mod_change?: ModChangeInfo;
  loc?: LocMap;
  [key: string]: unknown;
}

export interface LoadedDataset {
  siteId: SiteId;
  version: string;
  index: DataIndex | null;
  searchIndex: SearchIndex | null;
  loadedChunks: Set<string>;
  laws: LawRecord[];
  lawGroups: LawGroupRecord[];
  lawAmendments: LawAmendmentRecord[];
  ideologies: IdeologyRecord[];
  interestGroups: InterestGroupRecord[];
  interestGroupTraits: InterestGroupTraitRecord[];
  buildings: BuildingRecord[];
  buildingGroups: BuildingGroupRecord[];
  productionMethodGroups: ProductionMethodGroupRecord[];
  productionMethods: ProductionMethodRecord[];
  goods: GoodRecord[];
  prestigeGoods: PrestigeGoodRecord[];
  needsData: NeedsDataPayload | null;
  stateRegions: StateRegionRecord[];
  strategicRegions: StrategicRegionRecord[];
  geographicRegions: GeographicRegionRecord[];
  companies: CompanyRecord[];
  companyCharterTypes: Array<Record<string, unknown>>;
  technologies: TechnologyRecord[];
  technologyEras: TechnologyEraRecord[];
  countries: CountryRecord[];
  cultures: CultureRecord[];
  cultureTraits: CultureTraitRecord[];
  cultureTraitGroups: CultureTraitGroupRecord[];
  religions: ReligionRecord[];
  parties: PartyRecord[];
  journalEntries: JournalEntryRecord[];
  journalEntryGroups: Array<Record<string, unknown>>;
  events: EventRecord[];
  contentEvents: EventRecord[];
  eventGroups: Array<Record<string, unknown>>;
  decisions: DecisionRecord[];
  contentByCountry: Record<string, ContentByCountryBucket>;
  characters: CharacterRecord[];
  characterTraits: CharacterTraitRecord[];
  characterRefs: CharacterRefs | null;
  characterPortraits: Record<string, CharacterPortraitEntry | string>;
  namePools: NamePoolRecord[];
  namePoolDictionary: NamePoolDictionary | null;
  combatUnitGroups: CombatUnitGroupRecord[];
  combatUnitTypes: CombatUnitTypeRecord[];
  shipGroups: ShipGroupRecord[];
  shipTypes: ShipTypeRecord[];
  shipModificationSlots: ShipModificationSlotRecord[];
  shipModifications: ShipModificationRecord[];
  mobilizationOptionGroups: MobilizationOptionGroupRecord[];
  mobilizationOptions: MobilizationOptionRecord[];
  militaryExtended: MilitaryExtendedData | null;
  achievements: AchievementRecord[];
  popsData: PopsDataPayload | null;
}
