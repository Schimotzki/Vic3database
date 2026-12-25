import type { EntityColorGroup } from "@/components/EntityPill";
import { ensureDataChunks, ensureLocaleChunks } from "@/core/data-loader";
import { getSiteManifest, siteShortLabel } from "@/core/site-manifest";
import type { LoadedDataset, Locale, SiteId, VersionConfig } from "@/core/types";

export type DiffEntityType =
  | "building"
  | "goods"
  | "prestigeGood"
  | "productionMethod"
  | "law"
  | "lawAmendment"
  | "company"
  | "ideology"
  | "technology"
  | "stateRegion"
  | "country"
  | "journal"
  | "decision"
  | "event"
  | "character";

export type DiffChangeKind = "added" | "removed" | "modified";

export interface DiffSourceSpec {
  /** Canonical identifier: `<siteId>:<version>` e.g. `vic3:1.15.3`, `victorian-century:1.15.3` */
  id: string;
  siteId: SiteId;
  version: string;
  isMod: boolean;
}

export interface DiffPreset {
  id: string;
  sourceA: string;
  sourceB: string;
  labelKey: string;
  fallbackLabel: string;
  defaultEntity?: DiffEntityType;
}

export interface DiffEntityTypeMeta {
  type: DiffEntityType;
  chunkName: string;
  /** Optional fallback chunk when primary chunk doesn't exist on a legacy/mod snapshot (e.g. VC has `content` instead of `event`) */
  fallbackChunkName?: string;
  colorGroup: EntityColorGroup;
  labelKey: string;
  fallbackLabel: string;
  routePrefix: string;
}

export const DIFF_ENTITY_TYPES: readonly DiffEntityTypeMeta[] = Object.freeze([
  { type: "building", chunkName: "building", colorGroup: 3, labelKey: "nav.building", fallbackLabel: "Buildings", routePrefix: "/building" },
  { type: "goods", chunkName: "goods", colorGroup: 3, labelKey: "nav.goods", fallbackLabel: "Goods", routePrefix: "/goods" },
  { type: "prestigeGood", chunkName: "goods", colorGroup: 3, labelKey: "v2.diff.entity.prestigeGoods", fallbackLabel: "Prestige Goods", routePrefix: "/goods/prestige" },
  { type: "productionMethod", chunkName: "building", colorGroup: 3, labelKey: "v2.productionMethods", fallbackLabel: "Production Methods", routePrefix: "/building" },
  { type: "law", chunkName: "law", colorGroup: 4, labelKey: "nav.law", fallbackLabel: "Laws", routePrefix: "/law" },
  { type: "lawAmendment", chunkName: "law", colorGroup: 4, labelKey: "board.law.tab.amendments", fallbackLabel: "Law Amendments", routePrefix: "/law/amendments" },
  { type: "company", chunkName: "company", colorGroup: 3, labelKey: "nav.company", fallbackLabel: "Companies", routePrefix: "/company" },
  { type: "ideology", chunkName: "ideology", colorGroup: 9, labelKey: "nav.ideology", fallbackLabel: "Ideologies", routePrefix: "/ideology" },
  { type: "technology", chunkName: "technology", colorGroup: 7, labelKey: "nav.technology", fallbackLabel: "Technologies", routePrefix: "/technology" },
  { type: "stateRegion", chunkName: "region", colorGroup: 2, labelKey: "nav.region", fallbackLabel: "State Regions", routePrefix: "/state-region" },
  { type: "country", chunkName: "country", colorGroup: 1, labelKey: "nav.country", fallbackLabel: "Countries", routePrefix: "/country" },
  { type: "journal", chunkName: "content", colorGroup: 11, labelKey: "nav.journal", fallbackLabel: "Journals", routePrefix: "/journal" },
  { type: "decision", chunkName: "content", colorGroup: 11, labelKey: "nav.decision", fallbackLabel: "Decisions", routePrefix: "/decision" },
  { type: "event", chunkName: "event", fallbackChunkName: "content", colorGroup: 11, labelKey: "nav.event", fallbackLabel: "Events", routePrefix: "/event" },
  { type: "character", chunkName: "character", colorGroup: 9, labelKey: "nav.character", fallbackLabel: "Characters", routePrefix: "/character" },
]);

export const DIFF_ENTITY_META_MAP = new Map<DiffEntityType, DiffEntityTypeMeta>(
  DIFF_ENTITY_TYPES.map((m) => [m.type, m]),
);

export const DIFF_PRESETS: readonly DiffPreset[] = Object.freeze([
  {
    id: "v152-v153",
    sourceA: "vic3:1.15.2",
    sourceB: "vic3:1.15.3",
    labelKey: "v2.diff.preset.v152v153",
    fallbackLabel: "1.15.2 → 1.15.3",
    defaultEntity: "law",
  },
  {
    id: "v150-v153",
    sourceA: "vic3:1.15.0",
    sourceB: "vic3:1.15.3",
    labelKey: "v2.diff.preset.v150v153",
    fallbackLabel: "1.15.0 → 1.15.3",
    defaultEntity: "company",
  },
  {
    id: "vanilla-vc",
    sourceA: "vic3:1.15.3",
    sourceB: "victorian-century:1.15.3",
    labelKey: "v2.diff.preset.vanillaVc",
    fallbackLabel: "Vanilla 1.15.3 → VC",
    defaultEntity: "lawAmendment",
  },
  {
    id: "vanilla-erwr",
    sourceA: "vic3:1.15.3",
    sourceB: "real-world-resources:1.15.3",
    labelKey: "v2.diff.preset.vanillaErwr",
    fallbackLabel: "Vanilla 1.15.3 → ERWR",
    defaultEntity: "stateRegion",
  },
  {
    id: "vanilla-trrr",
    sourceA: "vic3:1.15.3",
    sourceB: "tr-rr-compat:1.15.3",
    labelKey: "v2.diff.preset.vanillaTrrr",
    fallbackLabel: "Vanilla 1.15.3 → TR-RR",
    defaultEntity: "stateRegion",
  },
  {
    id: "vanilla-ra",
    sourceA: "vic3:1.15.3",
    sourceB: "realism-ai:1.15.3",
    labelKey: "v2.diff.preset.vanillaRa",
    fallbackLabel: "Vanilla 1.15.3 → RA",
    defaultEntity: "character",
  },
]);

export interface ModifierDiffRow {
  key: string;
  label: string;
  before: number | string | boolean | null;
  after: number | string | boolean | null;
  beforeFormatted: string;
  afterFormatted: string;
  delta: number | null;
  deltaFormatted: string;
  isPercent: boolean;
  sentiment: "positive" | "negative" | "neutral";
  changeKind: DiffChangeKind;
}

export interface ListDiffResult {
  added: Array<{ key: string; label: string }>;
  removed: Array<{ key: string; label: string }>;
}

export interface ScriptDiffLine {
  kind: "same" | "added" | "removed";
  text: string;
  lineA: number | null;
  lineB: number | null;
}

export interface SplitDiffRow {
  leftLine: number | null;
  leftText: string;
  leftKind: "same" | "removed" | "empty";
  rightLine: number | null;
  rightText: string;
  rightKind: "same" | "added" | "empty";
}

export interface StanceDiffRow {
  lawKey: string;
  lawLabel: string;
  before: string;
  after: string;
  changeKind: DiffChangeKind;
}

export interface OptionDiffRow {
  optionKey: string;
  label: string;
  changeKind: DiffChangeKind;
  scriptBefore: string;
  scriptAfter: string;
}

export interface IgDiffRow {
  igKey: string;
  igLabel: string;
  changeKind: DiffChangeKind;
  ideologiesAdded: Array<{ key: string; label: string }>;
  ideologiesRemoved: Array<{ key: string; label: string }>;
  traitsAdded: Array<{ key: string; label: string }>;
  traitsRemoved: Array<{ key: string; label: string }>;
  govBefore: string;
  govAfter: string;
}

export interface FieldDiffEntry {
  field: string;
  kind:
    | "scalar"
    | "number"
    | "modifiers"
    | "stances"
    | "options"
    | "interestGroups"
    | "list"
    | "script"
    | "resourceMap"
    | "object";
  beforeText: string;
  afterText: string;
  numericDelta?: number | null;
  sentiment?: "positive" | "negative" | "neutral";
  modifierRows?: ModifierDiffRow[];
  stanceRows?: StanceDiffRow[];
  optionRows?: OptionDiffRow[];
  igRows?: IgDiffRow[];
  listDiff?: ListDiffResult;
  scriptBefore?: string;
  scriptAfter?: string;
}

export interface DiffEntityItem {
  key: string;
  entityType: DiffEntityType;
  changeKind: DiffChangeKind;
  nameA: string;
  nameB: string;
  displayName: string;
  hasScriptDiff: boolean;
  hasNumericDiff: boolean;
  fieldDiffs: FieldDiffEntry[];
  summaryTags: string[];
  routeA: string | null;
  routeB: string | null;
  rawA: Record<string, unknown> | null;
  rawB: Record<string, unknown> | null;
}

export interface DiffSummaryCounts {
  totalA: number;
  totalB: number;
  added: number;
  removed: number;
  modified: number;
  unchanged: number;
}

export interface DiffComparisonResult {
  sourceA: DiffSourceSpec;
  sourceB: DiffSourceSpec;
  entityType: DiffEntityType;
  counts: DiffSummaryCounts;
  items: DiffEntityItem[];
  skippedSchemaFields: string[];
  /** Set when one snapshot lacks this entity category entirely (e.g. 1.15.2 lacks lawAmendments/characters) */
  missingSnapshotSide: "A" | "B" | "both" | null;
  messagesA: Record<string, string>;
  messagesB: Record<string, string>;
}

export interface DiffQueryState {
  sourceA: string;
  sourceB: string;
  entityType: DiffEntityType;
  changeFilter: "all" | DiffChangeKind;
  search: string;
  selectedKey: string;
}

/**
 * Non-intrinsic metadata, local file paths, & cross-entity bubble-up fields excluded from diff
 * (strictly aligned with AGENTS.md Mod-Change Attribution Rule & site-manifest.ts).
 */
const IGNORED_DIFF_FIELDS = new Set<string>([
  "id",
  "key",
  "tag",
  "script_key",
  "loc",
  "locales",
  "icon",
  "icon_path",
  "event_image",
  "portrait",
  "dna",
  "with_valid_dna",
  "source_file",
  "source_files",
  "source_line",
  "patch_directives",
  "sort_order",
  "group_order",
  "order",
  "board_group",
  "vc_change",
  "vc_change_kind",
  "vc_change_fields",
  "mod_change",
  "recent_update",
  "recent_updates",
  "recent_update_kind",
  "recent_update_fields",
  "recent_update_before",
  // Cross-entity derived bubble-up fields
  "amendments",
  "country_coverage_total",
  "country_coverage_count",
  "unlock_sources",
  "is_universal",
  "same_trait_group_cultures",
  "same_heritage_cultures",
  "same_language_cultures",
  "related_countries",
  "production_method_values",
  "combination_count",
  "referenced_companies",
  "referenced_buildings",
  "referenced_countries",
  "referenced_strategic_regions",
  "starting_countries",
  "company_keys",
  "companies",
  "prestige_good_keys",
  "obsessed_cultures",
  "starting_obsessed_cultures",
  "taboo_cultures",
  "taboo_religions",
  "producing_buildings",
  "consuming_buildings",
  "pop_needs",
  "references",
  "referenced_laws",
  "referenced_production_methods",
  "state_traits",
  "country_tags",
  // Duplicate derived country culture summaries (already covered by primary_cultures)
  "primaryCultureTraditions",
  "primaryCultureTraits",
  "dynamicNameVariants",
  "starting_province_owners",
  // Internal crawler / exporter graph metadata & debug flags
  "country_scope_evidence",
  "group_locales",
  "content_class",
  "content_kind",
  "is_debug",
  "is_test",
  "referenced_state_regions",
  "raw",
]);

/**
 * Fields whose embedded object values represent entity references (e.g. `building_group`, `traits`)
 * and should be compared strictly by their canonical `.key` rather than full embedded schema copies
 * (prevents false positives when VC/1.15.3 adds extra properties or local `source_file` paths).
 */
const KEY_ONLY_REF_FIELDS = new Set<string>([
  "building_group",
  "traits",
  "arable_resources",
  "unlocking_technologies",
  "unlocking_laws",
  "disallowing_laws",
  "disallowed_buildings",
  "removed_buildings_on_activate",
  "required_technologies",
  "building_types",
  "extension_building_types",
  "production_method_groups",
  "institution",
  "parent_laws",
  "allowed_laws",
  "homeland_cultures",
  "primary_cultures",
  "strategic_region",
  "category",
  "group",
  "preferred_headquarters",
  "possible_prestige_goods",
  "canFormTags",
  "formationRequiredCultures",
  "formationStateRegions",
  "formationStates",
  "startingLaws",
]);

const MODIFIER_ARRAY_FIELDS = new Set<string>([
  "modifiers",
  "effects",
  "institution_modifiers",
  "sponsor_modifiers",
  "prosperity_modifier",
  "prosperity_modifiers",
  "country_modifiers",
  "state_modifiers",
  "building_modifiers",
  "scaled_modifiers",
  "unscaled_modifiers",
  "timed_modifiers",
  "tax_modifier_very_low",
  "tax_modifier_low",
  "tax_modifier_medium",
  "tax_modifier_high",
  "tax_modifier_very_high",
]);

const RESOURCE_MAP_FIELDS = new Set<string>([
  "capped_resources",
  "discoverable_resources",
]);

const SCRIPT_FIELD_RE =
  /(?:_raw$|^(?:possible|potential|attainable|can_enact|can_repeal|is_visible|on_enact|on_activate|on_deactivate|would_sponsor|ai_will_revoke|ai_will_do|trigger|immediate|after|cancellation_trigger|on_researched|on_complete|on_fail|on_timeout|is_shown_when_inactive|complete|fail|timeout|invalid|effect|shown|when_taken|usage_blocks|script\..+)$)/i;

/** Human-readable field labels (zh / en) for common Vic3 entity properties */
export const DIFF_FIELD_LABELS: Readonly<Record<string, { zh: string; en: string }>> = {
  modifiers: { zh: "修正效果", en: "Modifiers" },
  effects: { zh: "产出与投入效果", en: "Effects" },
  institution_modifiers: { zh: "机构每级修正", en: "Institution Modifiers (Per Level)" },
  sponsor_modifiers: { zh: "发起方修正", en: "Sponsor Modifiers" },
  prosperity_modifier: { zh: "繁荣度加成", en: "Prosperity Modifier" },
  prosperity_modifiers: { zh: "繁荣度加成", en: "Prosperity Modifiers" },
  possible_prestige_goods: { zh: "可选名贵商品", en: "Possible Prestige Goods" },
  preferred_headquarters: { zh: "偏好总部地区", en: "Preferred Headquarters" },
  ai_weight_raw: { zh: "AI 权重脚本", en: "AI Weight Script" },
  canFormTags: { zh: "可成立国家", en: "Formable Countries" },
  capital: { zh: "首都地区", en: "Capital State" },
  formationRequiredCultures: { zh: "成立所需文化", en: "Required Cultures" },
  formationStateRegions: { zh: "成立目标地区", en: "Formation State Regions" },
  formationStates: { zh: "成立所需州数", en: "Formation States" },
  interestGroups: { zh: "利益集团配置", en: "Interest Groups" },
  culture: { zh: "文化", en: "Culture" },
  religion: { zh: "宗教", en: "Religion" },
  interest_group: { zh: "所属利益集团", en: "Interest Group" },
  ideology: { zh: "意识形态", en: "Ideology" },
  role: { zh: "身份角色", en: "Role" },
  is_ruler: { zh: "是否为统治者", en: "Is Ruler" },
  is_heir: { zh: "是否为继承人", en: "Is Heir" },
  is_agitator: { zh: "是否为鼓动者", en: "Is Agitator" },
  is_general: { zh: "是否为陆军将领", en: "Is General" },
  is_admiral: { zh: "是否为海军将领", en: "Is Admiral" },
  ig_leader: { zh: "是否为利益集团领袖", en: "IG Leader" },
  birth_date: { zh: "出生日期", en: "Birth Date" },
  dna_key: { zh: "肖像 DNA", en: "Portrait DNA" },
  building_modifiers: { zh: "建筑修正", en: "Building Modifiers" },
  scaled_modifiers: { zh: "按规模缩放修正", en: "Scaled Modifiers" },
  unscaled_modifiers: { zh: "固定修正", en: "Unscaled Modifiers" },
  capped_resources: { zh: "可开采资源上限", en: "Capped Resources" },
  discoverable_resources: { zh: "待勘探资源", en: "Discoverable Resources" },
  arable_land: { zh: "可耕地数量", en: "Arable Land" },
  arable_resources: { zh: "可建农业建筑", en: "Arable Buildings" },
  subsistence_building: { zh: "自给农田类型", en: "Subsistence Building" },
  traits: { zh: "地区特质", en: "State Traits" },
  homeland_cultures: { zh: "本土文化", en: "Homeland Cultures" },
  building_group: { zh: "建筑组", en: "Building Group" },
  production_method_groups: { zh: "生产方式组", en: "Production Method Groups" },
  required_construction: { zh: "建造成本", en: "Construction Cost" },
  required_construction_value: { zh: "建造点数", en: "Construction Value" },
  cost: { zh: "基础价格", en: "Base Price" },
  progressiveness: { zh: "进步度", en: "Progressiveness" },
  enactment_effects: { zh: "颁布效果", en: "Enactment Effects" },
  unlocking_technologies: { zh: "解锁科技", en: "Unlocking Technologies" },
  unlocking_laws: { zh: "前置法律", en: "Unlocking Laws" },
  disallowing_laws: { zh: "互斥法律", en: "Disallowing Laws" },
  disallowed_buildings: { zh: "禁用建筑", en: "Disallowed Buildings" },
  removed_buildings_on_activate: { zh: "启用时移除建筑", en: "Removed Buildings on Activate" },
  building_types: { zh: "核心建筑", en: "Core Buildings" },
  extension_building_types: { zh: "扩展建筑", en: "Extension Buildings" },
  possible_raw: { zh: "成立条件脚本", en: "Possible Script" },
  potential_raw: { zh: "潜在条件脚本", en: "Potential Script" },
  attainable_raw: { zh: "可获得条件脚本", en: "Attainable Script" },
  prestige_goods_trigger_raw: { zh: "名贵商品解锁脚本", en: "Prestige Goods Trigger" },
  ai_will_do_raw: { zh: "AI 权重脚本", en: "AI Weight Script" },
  can_enact: { zh: "可颁布条件", en: "Can Enact Trigger" },
  is_visible: { zh: "可见性条件", en: "Visibility Trigger" },
  on_activate: { zh: "启用效果脚本", en: "On Activate Script" },
  on_deactivate: { zh: "停用效果脚本", en: "On Deactivate Script" },
  on_enact: { zh: "颁布效果脚本", en: "On Enact Script" },
  on_researched: { zh: "研发完成效果", en: "On Researched Effect" },
  "script.trigger": { zh: "触发条件脚本", en: "Trigger Script" },
  "script.immediate": { zh: "立即效果脚本", en: "Immediate Effect Script" },
  "script.after": { zh: "后续效果脚本", en: "After Effect Script" },
  "script.cancellation_trigger": { zh: "取消条件脚本", en: "Cancellation Trigger" },
  "script.possible": { zh: "可能条件脚本", en: "Possible Script" },
  "script.happened": { zh: "达成条件脚本", en: "Happened Script" },
  "script.cooldown": { zh: "冷却时间脚本", en: "Cooldown Script" },
  options: { zh: "事件选项", en: "Event Options" },
  era: { zh: "时代", en: "Era" },
  category: { zh: "分类", en: "Category" },
  group_key: { zh: "所属分组", en: "Group" },
  law_stances: { zh: "法律立场", en: "Law Stances" },
  startingLaws: { zh: "开局法律", en: "Starting Laws" },
  tax_modifier_very_low: { zh: "极低税率修正", en: "Very Low Tax Modifiers" },
  tax_modifier_low: { zh: "低税率修正", en: "Low Tax Modifiers" },
  tax_modifier_medium: { zh: "中等税率修正", en: "Medium Tax Modifiers" },
  tax_modifier_high: { zh: "高税率修正", en: "High Tax Modifiers" },
  tax_modifier_very_high: { zh: "极高税率修正", en: "Very High Tax Modifiers" },
};

export function getDiffFieldLabel(
  field: string,
  isZh: boolean,
  entityType?: DiffEntityType,
): string {
  if (field === "traits" && entityType === "character") {
    return isZh ? "人物特质" : "Character Traits";
  }
  const hit = DIFF_FIELD_LABELS[field];
  if (hit) return isZh ? hit.zh : hit.en;
  return field;
}

// Strictly match percentage-based modifier suffixes; NEVER include goods_input_*_add / goods_output_*_add flat unit counts!
const PERCENT_MODIFIER_RE =
  /(?:_mult$|_percent$|_rate$|_ratio$|_fraction$|_throughput_add$|_efficiency_add$|_efficiency_mult$|_tax_rate_add$|_interest_rate_add$|_birth_rate_|_mortality_|_literacy_rate_|_qualifications_.*_mult$)/i;

export function isPercentModifierKey(key: string): boolean {
  if (/^goods_(?:input|output)_.*_add$/i.test(key)) return false;
  if (/^building_employment_.*_add$/i.test(key)) return false;
  return PERCENT_MODIFIER_RE.test(key);
}

export function formatModifierScalar(
  key: string,
  val: number | string | boolean | null,
  withSign = false,
): string {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") return val ? "yes" : "no";
  const num = typeof val === "number" ? val : typeof val === "string" && !Number.isNaN(Number(val)) ? Number(val) : null;
  if (num === null) return String(val);
  if (isPercentModifierKey(key)) {
    const pct = Number((num * 100).toFixed(2));
    const sign = withSign && pct > 0 ? "+" : "";
    return `${sign}${pct}%`;
  }
  const clean = Number(num.toFixed(4));
  const sign = withSign && clean > 0 ? "+" : "";
  return `${sign}${clean}`;
}

export function resolveHumanTokenLabel(
  token: string,
  messagesB: Record<string, string>,
  messagesA: Record<string, string>,
): string {
  const lookup = (k: string) => messagesB[k] || messagesA[k] || "";
  const hit =
    lookup(token) ||
    lookup(`building:${token}.name`) ||
    lookup(`state_trait:${token}.name`) ||
    lookup(`state_region:${token}.name`) ||
    lookup(`stateRegion:${token}.name`) ||
    lookup(`law:${token}.name`) ||
    lookup(`technology:${token}.name`) ||
    lookup(`good:${token}.name`) ||
    lookup(`goods:${token}.name`) ||
    lookup(`prestige_good:${token}.name`) ||
    lookup(`prestigeGood:${token}.name`) ||
    lookup(`company:${token}.name`) ||
    lookup(`building_group:${token}.name`) ||
    lookup(`culture:${token}.name`) ||
    lookup(`religion:${token}.name`) ||
    lookup(`ideology:${token}.name`) ||
    lookup(`interest_group:${token}.name`) ||
    lookup(`interestGroup:${token}.name`) ||
    lookup(`character_trait:${token}.name`) ||
    lookup(`characterTrait:${token}.name`) ||
    lookup(`country:${token}.name`) ||
    lookup(`modifier_${token}`);
  if (!hit) return token;
  return hit.replace(/@[A-Za-z0-9_]+!/g, "").replace(/#(?:[A-Za-z0-9_;:]+)\s*/g, "").replace(/#!/g, "").trim() || token;
}

export function buildAvailableDiffSources(versionConfig: VersionConfig | null): DiffSourceSpec[] {
  const sources: DiffSourceSpec[] = [];
  const versions = versionConfig?.versions?.length
    ? versionConfig.versions.map((v) => v.version)
    : ["1.15.3", "1.15.2", "1.15.1", "1.15.0"];

  for (const ver of versions) {
    sources.push({
      id: `vic3:${ver}`,
      siteId: "vic3",
      version: ver,
      isMod: false,
    });
  }

  const modSites: SiteId[] = [
    "victorian-century",
    "real-world-resources",
    "tr-rr-compat",
    "realism-ai",
  ];
  for (const siteId of modSites) {
    const manifest = getSiteManifest(siteId);
    sources.push({
      id: `${siteId}:${manifest.victoria3Version}`,
      siteId,
      version: manifest.victoria3Version,
      isMod: true,
    });
  }
  return sources;
}

export function parseDiffSourceId(rawId: string): DiffSourceSpec {
  const clean = String(rawId || "").trim();
  const [sitePart, verPart] = clean.split(":");
  const validSites: SiteId[] = [
    "vic3",
    "victorian-century",
    "real-world-resources",
    "realism-ai",
    "tr-rr-compat",
  ];
  const siteId: SiteId = validSites.includes(sitePart as SiteId) ? (sitePart as SiteId) : "vic3";
  const manifest = getSiteManifest(siteId);
  const version = verPart || manifest.victoria3Version || "1.15.3";
  return {
    id: `${siteId}:${version}`,
    siteId,
    version,
    isMod: siteId !== "vic3",
  };
}

export function formatDiffSourceLabel(source: DiffSourceSpec, locale: Locale): string {
  const manifest = getSiteManifest(source.siteId);
  if (!source.isMod) {
    return `Victoria 3 v${source.version}`;
  }
  return `${siteShortLabel(manifest, locale)} (v${source.version})`;
}

export function parseDiffQuery(
  query: URLSearchParams,
  fallbackSiteId: SiteId = "vic3",
): DiffQueryState {
  const defaultA = fallbackSiteId === "vic3" ? "vic3:1.15.2" : "vic3:1.15.3";
  const defaultB =
    fallbackSiteId === "vic3"
      ? "vic3:1.15.3"
      : `${fallbackSiteId}:${getSiteManifest(fallbackSiteId).victoria3Version}`;

  const rawType = query.get("type") as DiffEntityType | null;
  const defaultType: DiffEntityType =
    fallbackSiteId === "real-world-resources" || fallbackSiteId === "tr-rr-compat"
      ? "stateRegion"
      : fallbackSiteId === "realism-ai"
        ? "character"
        : fallbackSiteId === "victorian-century"
          ? "lawAmendment"
          : "law";
  const entityType: DiffEntityType =
    rawType && DIFF_ENTITY_META_MAP.has(rawType) ? rawType : defaultType;

  const rawKind = query.get("kind");
  const changeFilter: "all" | DiffChangeKind =
    rawKind === "added" || rawKind === "removed" || rawKind === "modified" ? rawKind : "all";

  return {
    sourceA: query.get("a") || defaultA,
    sourceB: query.get("b") || defaultB,
    entityType,
    changeFilter,
    search: query.get("q") || "",
    selectedKey: query.get("item") || "",
  };
}

export function serializeDiffQuery(state: DiffQueryState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.sourceA) params.set("a", state.sourceA);
  if (state.sourceB) params.set("b", state.sourceB);
  if (state.entityType) params.set("type", state.entityType);
  if (state.changeFilter && state.changeFilter !== "all") params.set("kind", state.changeFilter);
  if (state.search.trim()) params.set("q", state.search.trim());
  if (state.selectedKey) params.set("item", state.selectedKey);
  return params;
}

/**
 * Extracts normalized entity array from a LoadedDataset, gracefully adapting
 * legacy snapshot schemas (`contentEvents` vs `events`, `historicalCharacters` vs `characters`).
 */
export function extractDatasetEntities(
  dataset: LoadedDataset,
  entityType: DiffEntityType,
): Record<string, unknown>[] {
  const raw = dataset as unknown as Record<string, unknown>;
  switch (entityType) {
    case "building":
      return (dataset.buildings || []) as unknown as Record<string, unknown>[];
    case "goods":
      return (dataset.goods || []) as unknown as Record<string, unknown>[];
    case "prestigeGood":
      return (dataset.prestigeGoods || []) as unknown as Record<string, unknown>[];
    case "productionMethod":
      return (dataset.productionMethods || []) as unknown as Record<string, unknown>[];
    case "law":
      return (dataset.laws || []) as unknown as Record<string, unknown>[];
    case "lawAmendment":
      return (dataset.lawAmendments || []) as unknown as Record<string, unknown>[];
    case "company":
      return (dataset.companies || []) as unknown as Record<string, unknown>[];
    case "ideology":
      return (dataset.ideologies || []) as unknown as Record<string, unknown>[];
    case "technology":
      return (dataset.technologies || []) as unknown as Record<string, unknown>[];
    case "stateRegion":
      return (dataset.stateRegions || []) as unknown as Record<string, unknown>[];
    case "country":
      return (dataset.countries || []) as unknown as Record<string, unknown>[];
    case "journal":
      return (dataset.journalEntries || []) as unknown as Record<string, unknown>[];
    case "decision":
      return (dataset.decisions || []) as unknown as Record<string, unknown>[];
    case "event": {
      const evs = dataset.events || [];
      const list = (evs.length > 0 ? evs : dataset.contentEvents || []) as unknown as Record<string, unknown>[];
      // Exclude internal developer debug/test events (e.g. debug.1) from user-facing patch diffs
      return list.filter((ev) => {
        if (ev.is_debug === true || ev.is_test === true || ev.content_class === "debug") return false;
        const k = String(ev.key || ev.id || "").toLowerCase();
        return !k.startsWith("debug.");
      });
    }
    case "character": {
      const chars = dataset.characters || [];
      if (chars.length > 0) return chars as unknown as Record<string, unknown>[];
      const legacy = raw.historicalCharacters;
      return Array.isArray(legacy) ? (legacy as Record<string, unknown>[]) : [];
    }
    default:
      return [];
  }
}

export function getEntityRecordKey(
  record: Record<string, unknown>,
  entityType: DiffEntityType,
): string {
  if (entityType === "country") {
    return String(record.tag || record.key || record.id || "").trim();
  }
  return String(record.key || record.script_key || record.id || record.tag || "").trim();
}

export function resolveEntityRecordName(
  record: Record<string, unknown> | null,
  messages: Record<string, string>,
  locale: Locale,
  fallbackKey: string,
): string {
  if (!record) return fallbackKey;
  const loc = record.loc as Record<string, string | undefined> | undefined;
  if (loc) {
    const locKey = loc.name || loc.title;
    if (locKey && messages[locKey]) return messages[locKey];
  }
  const inline = record.locales as Record<string, Record<string, string> | undefined> | undefined;
  if (inline) {
    if (locale === "zh-Hans") {
      const hit = inline.zhHans?.name || inline.zhHans?.title || inline.en?.name || inline.en?.title;
      if (hit) return hit;
    } else if (locale === "zh-Hant") {
      const hit =
        inline.zhHant?.name ||
        inline.zhHant?.title ||
        inline.zhHans?.name ||
        inline.zhHans?.title ||
        inline.en?.name ||
        inline.en?.title;
      if (hit) return hit;
    } else {
      const hit = inline[locale]?.name || inline[locale]?.title || inline.en?.name || inline.en?.title;
      if (hit) return hit;
    }
  }
  if (typeof record.name === "string" && record.name) return record.name;
  return fallbackKey;
}

export function resolveEntityDetailRoute(
  entityType: DiffEntityType,
  key: string,
): string | null {
  if (!key) return null;
  const meta = DIFF_ENTITY_META_MAP.get(entityType);
  if (!meta) return null;
  if (entityType === "productionMethod") {
    return "/building";
  }
  return `${meta.routePrefix}/${encodeURIComponent(key)}`;
}

function isEmptyVal(val: unknown): boolean {
  if (val === undefined || val === null || val === "") return true;
  if (Array.isArray(val)) return val.length === 0;
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    const keys = Object.keys(obj).filter(
      (k) => k !== "loc" && k !== "locales" && obj[k] !== undefined && obj[k] !== null,
    );
    return keys.length === 0;
  }
  return false;
}

function normalizeScriptText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .trim();
}

function extractScriptString(val: unknown): string {
  if (typeof val === "string") return normalizeScriptText(val);
  if (val && typeof val === "object" && !Array.isArray(val)) {
    const raw = (val as Record<string, unknown>).raw;
    if (typeof raw === "string") return normalizeScriptText(raw);
  }
  return "";
}

/**
 * Normalizes a record before diffing by expanding nested `script: { trigger, immediate, ... }`
 * objects into flat `script.<subkey>` fields so events/achievements diff cleanly line-by-line
 * instead of dumping truncated serialized JSON.
 */
function flattenRecordForDiff(record: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...record };
  if (out.script && typeof out.script === "object" && !Array.isArray(out.script)) {
    const scriptObj = out.script as Record<string, unknown>;
    for (const [subKey, subVal] of Object.entries(scriptObj)) {
      if (typeof subVal === "string" && subVal.trim()) {
        out[`script.${subKey}`] = subVal;
      }
    }
    delete out.script;
  }
  return out;
}

function extractKeyOnlyValue(val: unknown): string | string[] | null {
  if (val === undefined || val === null || val === "") return null;
  if (typeof val === "string") return val.trim() || null;
  if (Array.isArray(val)) {
    const keys = val
      .map((item) => {
        if (typeof item === "string") return item.trim();
        if (item && typeof item === "object") {
          const obj = item as Record<string, unknown>;
          return String(obj.key || obj.tag || obj.id || "").trim();
        }
        return "";
      })
      .filter(Boolean);
    return keys.length > 0 ? [...new Set(keys)].sort() : null;
  }
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    const k = String(obj.key || obj.tag || "").trim();
    return k || null;
  }
  return null;
}

function isModifierEntryArray(field: string, val: unknown): boolean {
  if (!Array.isArray(val)) return false;
  if (val.length === 0) return MODIFIER_ARRAY_FIELDS.has(field);
  const first = val[0];
  return Boolean(
    first &&
      typeof first === "object" &&
      !Array.isArray(first) &&
      typeof (first as Record<string, unknown>).key === "string" &&
      ("value" in (first as Record<string, unknown>) || "value_raw" in (first as Record<string, unknown>)),
  );
}

function normalizeModifierMap(
  val: unknown,
): Map<string, { key: string; num: number | null; raw: number | string | boolean; polarity: string; locKey?: string }> {
  const out = new Map<
    string,
    { key: string; num: number | null; raw: number | string | boolean; polarity: string; locKey?: string }
  >();
  if (!Array.isArray(val)) return out;
  for (const item of val) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const key = String(obj.key || "").trim();
    if (!key) continue;
    const v = obj.value ?? obj.value_raw ?? "";
    const num =
      typeof v === "number"
        ? v
        : typeof v === "string" && v !== "" && !Number.isNaN(Number(v))
          ? Number(v)
          : null;
    const polarity = String(obj.polarity || "neutral");
    const locObj = obj.loc as Record<string, string | undefined> | undefined;
    out.set(key, {
      key,
      num,
      raw: typeof v === "boolean" || typeof v === "number" || typeof v === "string" ? v : JSON.stringify(v),
      polarity,
      locKey: locObj?.name,
    });
  }
  return out;
}

function normalizeRefToken(item: unknown): string | null {
  if (typeof item === "string") return item.trim() || null;
  if (typeof item === "number" || typeof item === "boolean") return String(item);
  if (item && typeof item === "object" && !Array.isArray(item)) {
    const obj = item as Record<string, unknown>;
    const keys = Object.keys(obj).filter(
      (k) =>
        k !== "loc" &&
        k !== "locales" &&
        k !== "icon" &&
        k !== "id" &&
        k !== "source_file" &&
        k !== "vc_change_kind",
    );
    if (typeof obj.key === "string" && keys.length <= 2) {
      return obj.key;
    }
    if (typeof obj.tag === "string" && keys.length <= 2) {
      return obj.tag;
    }
  }
  return null;
}

/**
 * Recursively strips unstable localization/icon/file-path metadata keys and canonicalizes `{ key, loc }`
 * wrappers into plain keys so cross-version exporter format changes do not cause false positives.
 */
export function canonicalizeValue(val: unknown): unknown {
  if (val === undefined || val === null || val === "") return null;
  if (typeof val === "number") return Number.isFinite(val) ? Number(val.toFixed(6)) : null;
  if (typeof val === "string") return val.replace(/\r\n/g, "\n").trim();
  if (typeof val === "boolean") return val;

  if (Array.isArray(val)) {
    if (val.length === 0) return null;
    const refTokens = val.map(normalizeRefToken);
    if (refTokens.every((t) => t !== null)) {
      return [...new Set(refTokens as string[])].sort();
    }
    const items = val.map(canonicalizeValue).filter((x) => x !== null);
    return items.length > 0 ? items : null;
  }

  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if (typeof obj.raw === "string") {
      const cleaned = normalizeScriptText(obj.raw);
      return cleaned || null;
    }
    const refToken = normalizeRefToken(obj);
    if (refToken !== null) return refToken;

    const stripMeta = new Set([
      "loc",
      "locales",
      "icon",
      "id",
      "source_file",
      "source_files",
      "source_line",
      "vc_change",
      "vc_change_kind",
      "vc_change_fields",
      "mod_change",
      "order",
      "sort_order",
    ]);
    const sortedKeys = Object.keys(obj)
      .filter((k) => !stripMeta.has(k))
      .sort();
    const out: Record<string, unknown> = {};
    let count = 0;
    for (const k of sortedKeys) {
      const cv = canonicalizeValue(obj[k]);
      if (cv !== null) {
        out[k] = cv;
        count += 1;
      }
    }
    return count > 0 ? out : null;
  }

  return String(val);
}

function normalizeResourceMap(val: unknown): Map<string, number> {
  const out = new Map<string, number>();
  if (!val || typeof val !== "object") return out;
  if (Array.isArray(val)) {
    for (const item of val) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const k = String(obj.building || obj.key || obj.type || "").trim();
      const amount =
        typeof obj.amount === "number"
          ? obj.amount
          : typeof obj.undiscovered_amount === "number" || typeof obj.discovered_amount === "number"
            ? Number(obj.discovered_amount || 0) + Number(obj.undiscovered_amount || 0)
            : typeof obj.total === "number"
              ? obj.total
              : typeof obj.max === "number"
                ? obj.max
                : 0;
      if (k && amount > 0) {
        out.set(k, (out.get(k) || 0) + amount);
      }
    }
    return out;
  }
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (typeof v === "number") {
      if (v > 0) out.set(k, v);
    } else if (v && typeof v === "object") {
      const obj = v as Record<string, unknown>;
      const amount =
        typeof obj.amount === "number"
          ? obj.amount
          : Number(obj.discovered_amount || 0) + Number(obj.undiscovered_amount || 0);
      if (amount > 0) out.set(k, amount);
    }
  }
  return out;
}

function computeSentiment(delta: number | null, polarity: string): "positive" | "negative" | "neutral" {
  if (delta === null || delta === 0) return "neutral";
  if (polarity === "bad") return delta > 0 ? "negative" : "positive";
  if (polarity === "good") return delta > 0 ? "positive" : "negative";
  return delta > 0 ? "positive" : "negative";
}

function summarizeVal(val: unknown): string {
  if (val === null || val === undefined) return "—";
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  if (typeof val === "string") return val.length > 160 ? `${val.slice(0, 157)}…` : val;
  if (Array.isArray(val)) {
    const preview = val.slice(0, 6).map((x) => (typeof x === "string" ? x : JSON.stringify(x)));
    return preview.join(", ") + (val.length > 6 ? ` (+${val.length - 6})` : "");
  }
  const s = JSON.stringify(val);
  return s.length > 180 ? `${s.slice(0, 177)}…` : s;
}

/**
 * Line-level LCS diff for raw Paradox scripts (capped gracefully for very large blocks).
 */
export function computeLineDiff(beforeText: string, afterText: string): ScriptDiffLine[] {
  const linesA = beforeText ? beforeText.replace(/\r\n/g, "\n").split("\n") : [];
  const linesB = afterText ? afterText.replace(/\r\n/g, "\n").split("\n") : [];

  if (linesA.length === 0 && linesB.length === 0) return [];
  if (linesA.length === 0) {
    return linesB.map((text, idx) => ({ kind: "added", text, lineA: null, lineB: idx + 1 }));
  }
  if (linesB.length === 0) {
    return linesA.map((text, idx) => ({ kind: "removed", text, lineA: idx + 1, lineB: null }));
  }

  let prefix = 0;
  while (prefix < linesA.length && prefix < linesB.length && linesA[prefix] === linesB[prefix]) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < linesA.length - prefix &&
    suffix < linesB.length - prefix &&
    linesA[linesA.length - 1 - suffix] === linesB[linesB.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const midA = linesA.slice(prefix, linesA.length - suffix);
  const midB = linesB.slice(prefix, linesB.length - suffix);

  const out: ScriptDiffLine[] = [];
  for (let i = 0; i < prefix; i += 1) {
    out.push({ kind: "same", text: linesA[i], lineA: i + 1, lineB: i + 1 });
  }

  if (midA.length * midB.length > 160_000) {
    midA.forEach((text, idx) =>
      out.push({ kind: "removed", text, lineA: prefix + idx + 1, lineB: null }),
    );
    midB.forEach((text, idx) =>
      out.push({ kind: "added", text, lineA: null, lineB: prefix + idx + 1 }),
    );
  } else {
    const m = midA.length;
    const n = midB.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i -= 1) {
      for (let j = n - 1; j >= 0; j -= 1) {
        if (midA[i] === midB[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
        else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        out.push({ kind: "same", text: midA[i], lineA: prefix + i + 1, lineB: prefix + j + 1 });
        i += 1;
        j += 1;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        out.push({ kind: "removed", text: midA[i], lineA: prefix + i + 1, lineB: null });
        i += 1;
      } else {
        out.push({ kind: "added", text: midB[j], lineA: null, lineB: prefix + j + 1 });
        j += 1;
      }
    }
    while (i < m) {
      out.push({ kind: "removed", text: midA[i], lineA: prefix + i + 1, lineB: null });
      i += 1;
    }
    while (j < n) {
      out.push({ kind: "added", text: midB[j], lineA: null, lineB: prefix + j + 1 });
      j += 1;
    }
  }

  for (let s = 0; s < suffix; s += 1) {
    const idxA = linesA.length - suffix + s;
    const idxB = linesB.length - suffix + s;
    out.push({ kind: "same", text: linesA[idxA], lineA: idxA + 1, lineB: idxB + 1 });
  }

  return out;
}

/**
 * Aligns line-level LCS diff into paired side-by-side rows with per-line add/remove highlighting.
 * Optionally focuses on changed hunks with ±`contextRadius` surrounding lines.
 */
export function buildSplitScriptRows(
  beforeText: string,
  afterText: string,
  onlyChanged = false,
  contextRadius = 3,
): Array<SplitDiffRow | { kind: "separator"; skipped: number }> {
  const rawLines = computeLineDiff(beforeText, afterText);
  const lines = onlyChanged ? filterDiffLinesWithContext(rawLines, contextRadius) : rawLines;
  const rows: Array<SplitDiffRow | { kind: "separator"; skipped: number }> = [];
  let i = 0;
  while (i < lines.length) {
    const cur = lines[i];
    if (cur.kind === "separator") {
      rows.push(cur);
      i += 1;
      continue;
    }
    if (cur.kind === "same") {
      rows.push({
        leftLine: cur.lineA,
        leftText: cur.text,
        leftKind: "same",
        rightLine: cur.lineB,
        rightText: cur.text,
        rightKind: "same",
      });
      i += 1;
      continue;
    }
    const removedChunk: ScriptDiffLine[] = [];
    const addedChunk: ScriptDiffLine[] = [];
    while (i < lines.length && lines[i].kind !== "same" && lines[i].kind !== "separator") {
      const item = lines[i] as ScriptDiffLine;
      if (item.kind === "removed") removedChunk.push(item);
      else addedChunk.push(item);
      i += 1;
    }
    const maxLen = Math.max(removedChunk.length, addedChunk.length);
    for (let k = 0; k < maxLen; k += 1) {
      const rem = removedChunk[k];
      const add = addedChunk[k];
      rows.push({
        leftLine: rem?.lineA ?? null,
        leftText: rem?.text ?? "",
        leftKind: rem ? "removed" : "empty",
        rightLine: add?.lineB ?? null,
        rightText: add?.text ?? "",
        rightKind: add ? "added" : "empty",
      });
    }
  }
  return rows;
}

/**
 * Filters a line-level diff down to changed hunks plus `radius` surrounding context lines,
 * inserting `separator` markers where unchanged stretches are collapsed.
 */
export function filterDiffLinesWithContext(
  lines: ScriptDiffLine[],
  radius = 3,
): Array<ScriptDiffLine | { kind: "separator"; skipped: number }> {
  const changedIndices: number[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].kind !== "same") changedIndices.push(i);
  }
  if (changedIndices.length === 0) return lines;

  const keep = new Array<boolean>(lines.length).fill(false);
  for (const idx of changedIndices) {
    const start = Math.max(0, idx - radius);
    const end = Math.min(lines.length - 1, idx + radius);
    for (let j = start; j <= end; j += 1) keep[j] = true;
  }

  const out: Array<ScriptDiffLine | { kind: "separator"; skipped: number }> = [];
  let i = 0;
  while (i < lines.length) {
    if (keep[i]) {
      out.push(lines[i]);
      i += 1;
    } else {
      let skipped = 0;
      while (i < lines.length && !keep[i]) {
        skipped += 1;
        i += 1;
      }
      out.push({ kind: "separator", skipped });
    }
  }
  return out;
}

/**
 * Formats a standard unified diff (`--- a / +++ b`) suitable for copying into bug reports or changelogs.
 */
export function formatUnifiedDiffText(
  beforeText: string,
  afterText: string,
  labelA: string,
  labelB: string,
): string {
  const lines = computeLineDiff(beforeText, afterText);
  const header = [`--- ${labelA}`, `+++ ${labelB}`];
  const body = lines.map((l) => `${l.kind === "added" ? "+" : l.kind === "removed" ? "-" : " "}${l.text}`);
  return [...header, ...body].join("\n");
}

function isStanceArray(field: string, val: unknown): boolean {
  if (field !== "law_stances" || !Array.isArray(val)) return false;
  if (val.length === 0) return true;
  const first = val[0];
  return Boolean(first && typeof first === "object" && "law_key" in (first as Record<string, unknown>));
}

function normalizeStanceMap(val: unknown): Map<string, { lawKey: string; stance: string; locKey?: string }> {
  const out = new Map<string, { lawKey: string; stance: string; locKey?: string }>();
  if (!Array.isArray(val)) return out;
  for (const item of val) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const lawKey = String(obj.law_key || "").trim();
    const stance = String(obj.stance || "").trim();
    if (!lawKey || !stance) continue;
    const locObj = obj.loc as Record<string, string | undefined> | undefined;
    out.set(lawKey, { lawKey, stance, locKey: locObj?.lawName });
  }
  return out;
}

function normalizeEventOptionsMap(
  val: unknown,
): Map<string, { optionKey: string; nameKey: string; script: string; locKey?: string }> {
  const out = new Map<string, { optionKey: string; nameKey: string; script: string; locKey?: string }>();
  if (!Array.isArray(val)) return out;
  val.forEach((item, idx) => {
    if (!item || typeof item !== "object") return;
    const obj = item as Record<string, unknown>;
    const nameKey = String(obj.name_key || obj.name || `option_${idx + 1}`).trim();
    const script =
      typeof obj.script === "string"
        ? normalizeScriptText(obj.script)
        : typeof obj.raw === "string"
          ? normalizeScriptText(obj.raw)
          : typeof obj.effect_raw === "string"
            ? normalizeScriptText(obj.effect_raw)
            : "";
    const locObj = obj.loc as Record<string, string | undefined> | undefined;
    out.set(nameKey, { optionKey: nameKey, nameKey, script, locKey: locObj?.name });
  });
  return out;
}

function normalizeCountryIgMap(
  val: unknown,
): Map<string, { igKey: string; ideologies: string[]; traits: string[]; inGov: string }> {
  const out = new Map<string, { igKey: string; ideologies: string[]; traits: string[]; inGov: string }>();
  if (!val) return out;
  const list = Array.isArray(val)
    ? val
    : typeof val === "object"
      ? Object.entries(val as Record<string, unknown>).map(([k, v]) =>
          v && typeof v === "object" ? { key: k, ...(v as Record<string, unknown>) } : { key: k },
        )
      : [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const igKey = String(obj.key || obj.interest_group || obj.id || "").trim();
    if (!igKey) continue;
    const rawIdeos = extractKeyOnlyValue(obj.active_ideologies ?? obj.ideologies);
    const rawTraits = extractKeyOnlyValue(obj.active_traits ?? obj.traits);
    const ideologies = Array.isArray(rawIdeos) ? rawIdeos : rawIdeos ? [rawIdeos] : [];
    const traits = Array.isArray(rawTraits) ? rawTraits : rawTraits ? [rawTraits] : [];
    const inGov =
      obj.in_government === true ? "yes" : obj.in_government === false ? "no" : "";
    out.set(igKey, { igKey, ideologies, traits, inGov });
  }
  return out;
}

/**
 * Compares two entity records field-by-field with schema-evolution suppression,
 * key-only entity reference normalization, percent-aware modifier formatting, stance/option/IG diffs, and script diffs.
 */
export function diffEntityRecords(
  rawRecA: Record<string, unknown>,
  rawRecB: Record<string, unknown>,
  options: {
    skipFields: ReadonlySet<string>;
    messagesA: Record<string, string>;
    messagesB: Record<string, string>;
  },
): FieldDiffEntry[] {
  const { skipFields, messagesA, messagesB } = options;
  const recA = flattenRecordForDiff(rawRecA);
  const recB = flattenRecordForDiff(rawRecB);
  const fieldNames = new Set<string>([...Object.keys(recA), ...Object.keys(recB)]);
  const diffs: FieldDiffEntry[] = [];

  for (const field of [...fieldNames].sort()) {
    if (IGNORED_DIFF_FIELDS.has(field) || skipFields.has(field)) continue;
    const valA = recA[field];
    const valB = recB[field];
    if (isEmptyVal(valA) && isEmptyVal(valB)) continue;

    // -3. Event options structured diff (replaces escaped JSON wall)
    if (field === "options" && (Array.isArray(valA) || Array.isArray(valB))) {
      const mapA = normalizeEventOptionsMap(valA);
      const mapB = normalizeEventOptionsMap(valB);
      const allKeys = new Set<string>([...mapA.keys(), ...mapB.keys()]);
      const rows: OptionDiffRow[] = [];
      for (const ok of [...allKeys].sort()) {
        const oa = mapA.get(ok);
        const ob = mapB.get(ok);
        if (oa && ob && oa.script === ob.script) continue;
        const label =
          (ob?.locKey && messagesB[ob.locKey]) ||
          (oa?.locKey && messagesA[oa.locKey]) ||
          messagesB[ok] ||
          messagesA[ok] ||
          ok;
        rows.push({
          optionKey: ok,
          label,
          changeKind: !oa ? "added" : !ob ? "removed" : "modified",
          scriptBefore: oa?.script || "",
          scriptAfter: ob?.script || "",
        });
      }
      if (rows.length > 0) {
        diffs.push({
          field,
          kind: "options",
          beforeText: `${mapA.size}`,
          afterText: `${mapB.size}`,
          optionRows: rows,
        });
      }
      continue;
    }

    // -2. Country interestGroups structured diff (eliminates 536 false-positive country JSON diffs)
    if (field === "interestGroups") {
      const mapA = normalizeCountryIgMap(valA);
      const mapB = normalizeCountryIgMap(valB);
      const allKeys = new Set<string>([...mapA.keys(), ...mapB.keys()]);
      const rows: IgDiffRow[] = [];
      for (const igk of [...allKeys].sort()) {
        const ia = mapA.get(igk);
        const ib = mapB.get(igk);
        const setIA = new Set(ia?.ideologies || []);
        const setIB = new Set(ib?.ideologies || []);
        const setTA = new Set(ia?.traits || []);
        const setTB = new Set(ib?.traits || []);
        const ideologiesAdded = [...setIB]
          .filter((x) => !setIA.has(x))
          .map((k) => ({ key: k, label: resolveHumanTokenLabel(k, messagesB, messagesA) }));
        const ideologiesRemoved = [...setIA]
          .filter((x) => !setIB.has(x))
          .map((k) => ({ key: k, label: resolveHumanTokenLabel(k, messagesB, messagesA) }));
        const traitsAdded = [...setTB]
          .filter((x) => !setTA.has(x))
          .map((k) => ({ key: k, label: resolveHumanTokenLabel(k, messagesB, messagesA) }));
        const traitsRemoved = [...setTA]
          .filter((x) => !setTB.has(x))
          .map((k) => ({ key: k, label: resolveHumanTokenLabel(k, messagesB, messagesA) }));
        const govChanged = (ia?.inGov || "") !== (ib?.inGov || "");
        if (
          ideologiesAdded.length === 0 &&
          ideologiesRemoved.length === 0 &&
          traitsAdded.length === 0 &&
          traitsRemoved.length === 0 &&
          !govChanged
        ) {
          continue;
        }
        rows.push({
          igKey: igk,
          igLabel: resolveHumanTokenLabel(igk, messagesB, messagesA),
          changeKind: !ia ? "added" : !ib ? "removed" : "modified",
          ideologiesAdded,
          ideologiesRemoved,
          traitsAdded,
          traitsRemoved,
          govBefore: ia?.inGov || "",
          govAfter: ib?.inGov || "",
        });
      }
      if (rows.length > 0) {
        diffs.push({
          field,
          kind: "interestGroups",
          beforeText: `${mapA.size}`,
          afterText: `${mapB.size}`,
          igRows: rows,
        });
      }
      continue;
    }

    // -1. Ideology law_stances structured 5-level stance diff
    if (isStanceArray(field, valA) || isStanceArray(field, valB)) {
      const mapA = normalizeStanceMap(valA);
      const mapB = normalizeStanceMap(valB);
      const allLaws = new Set<string>([...mapA.keys(), ...mapB.keys()]);
      const rows: StanceDiffRow[] = [];
      for (const lk of [...allLaws].sort()) {
        const sa = mapA.get(lk);
        const sb = mapB.get(lk);
        if (sa && sb && sa.stance === sb.stance) continue;
        const lawLabel =
          (sb?.locKey && messagesB[sb.locKey]) ||
          (sa?.locKey && messagesA[sa.locKey]) ||
          resolveHumanTokenLabel(lk, messagesB, messagesA);
        rows.push({
          lawKey: lk,
          lawLabel,
          before: sa?.stance || "",
          after: sb?.stance || "",
          changeKind: !sa ? "added" : !sb ? "removed" : "modified",
        });
      }
      if (rows.length > 0) {
        diffs.push({
          field,
          kind: "stances",
          beforeText: `${mapA.size}`,
          afterText: `${mapB.size}`,
          stanceRows: rows,
        });
      }
      continue;
    }

    // 0. Key-only entity reference fields (eliminates embedded schema & file-path noise)
    if (KEY_ONLY_REF_FIELDS.has(field)) {
      const refA = extractKeyOnlyValue(valA);
      const refB = extractKeyOnlyValue(valB);
      if (JSON.stringify(refA) === JSON.stringify(refB)) continue;
      if (Array.isArray(refA) || Array.isArray(refB)) {
        const setA = new Set<string>(Array.isArray(refA) ? refA : refA ? [refA] : []);
        const setB = new Set<string>(Array.isArray(refB) ? refB : refB ? [refB] : []);
        const added = [...setB]
          .filter((x) => !setA.has(x))
          .sort()
          .map((k) => ({ key: k, label: resolveHumanTokenLabel(k, messagesB, messagesA) }));
        const removed = [...setA]
          .filter((x) => !setB.has(x))
          .sort()
          .map((k) => ({ key: k, label: resolveHumanTokenLabel(k, messagesB, messagesA) }));
        if (added.length > 0 || removed.length > 0) {
          diffs.push({
            field,
            kind: "list",
            beforeText: `${setA.size}`,
            afterText: `${setB.size}`,
            listDiff: { added, removed },
          });
        }
      } else {
        diffs.push({
          field,
          kind: "scalar",
          beforeText: refA ? resolveHumanTokenLabel(refA, messagesA, messagesB) : "—",
          afterText: refB ? resolveHumanTokenLabel(refB, messagesB, messagesA) : "—",
        });
      }
      continue;
    }

    // 1. Modifier arrays (percent-aware)
    if (isModifierEntryArray(field, valA) || isModifierEntryArray(field, valB)) {
      const mapA = normalizeModifierMap(valA);
      const mapB = normalizeModifierMap(valB);
      const allModKeys = new Set<string>([...mapA.keys(), ...mapB.keys()]);
      const rows: ModifierDiffRow[] = [];
      for (const mk of [...allModKeys].sort()) {
        const ma = mapA.get(mk);
        const mb = mapB.get(mk);
        const rawLabel =
          (mb?.locKey && messagesB[mb.locKey]) ||
          (ma?.locKey && messagesA[ma.locKey]) ||
          messagesB[`modifier_${mk}`] ||
          messagesB[mk] ||
          messagesA[mk] ||
          mk;
        const label =
          rawLabel.replace(/@[A-Za-z0-9_]+!/g, "").replace(/#(?:[A-Za-z0-9_;:]+)\s*/g, "").replace(/#!/g, "").trim() ||
          mk;
        const isPct = isPercentModifierKey(mk);
        if (!ma && mb) {
          rows.push({
            key: mk,
            label,
            before: null,
            after: mb.raw,
            beforeFormatted: "—",
            afterFormatted: formatModifierScalar(mk, mb.raw, true),
            delta: mb.num,
            deltaFormatted: mb.num !== null ? formatModifierScalar(mk, mb.num, true) : "+ Added",
            isPercent: isPct,
            sentiment: computeSentiment(mb.num ?? 1, mb.polarity),
            changeKind: "added",
          });
        } else if (ma && !mb) {
          const negDelta = ma.num !== null ? -ma.num : null;
          rows.push({
            key: mk,
            label,
            before: ma.raw,
            after: null,
            beforeFormatted: formatModifierScalar(mk, ma.raw, true),
            afterFormatted: "—",
            delta: negDelta,
            deltaFormatted: negDelta !== null ? formatModifierScalar(mk, negDelta, true) : "- Removed",
            isPercent: isPct,
            sentiment: computeSentiment(negDelta ?? -1, ma.polarity),
            changeKind: "removed",
          });
        } else if (ma && mb && String(ma.raw) !== String(mb.raw)) {
          const delta = ma.num !== null && mb.num !== null ? Number((mb.num - ma.num).toFixed(6)) : null;
          rows.push({
            key: mk,
            label,
            before: ma.raw,
            after: mb.raw,
            beforeFormatted: formatModifierScalar(mk, ma.raw, true),
            afterFormatted: formatModifierScalar(mk, mb.raw, true),
            delta,
            deltaFormatted: delta !== null ? formatModifierScalar(mk, delta, true) : "—",
            isPercent: isPct,
            sentiment: computeSentiment(delta, mb.polarity || ma.polarity),
            changeKind: "modified",
          });
        }
      }
      if (rows.length > 0) {
        diffs.push({
          field,
          kind: "modifiers",
          beforeText: `${mapA.size}`,
          afterText: `${mapB.size}`,
          modifierRows: rows,
        });
      }
      continue;
    }

    // 2. Resource maps (stateRegion capped/discoverable resources)
    if (RESOURCE_MAP_FIELDS.has(field)) {
      const mapA = normalizeResourceMap(valA);
      const mapB = normalizeResourceMap(valB);
      const allKeys = new Set<string>([...mapA.keys(), ...mapB.keys()]);
      const rows: ModifierDiffRow[] = [];
      for (const rk of [...allKeys].sort()) {
        const aNum = mapA.get(rk) ?? 0;
        const bNum = mapB.get(rk) ?? 0;
        if (aNum === bNum) continue;
        const delta = Number((bNum - aNum).toFixed(4));
        const label = resolveHumanTokenLabel(rk, messagesB, messagesA);
        rows.push({
          key: rk,
          label,
          before: aNum || null,
          after: bNum || null,
          beforeFormatted: aNum ? String(aNum) : "—",
          afterFormatted: bNum ? String(bNum) : "—",
          delta,
          deltaFormatted: `${delta > 0 ? "+" : ""}${delta}`,
          isPercent: false,
          sentiment: delta > 0 ? "positive" : "negative",
          changeKind: aNum === 0 ? "added" : bNum === 0 ? "removed" : "modified",
        });
      }
      if (rows.length > 0) {
        diffs.push({
          field,
          kind: "resourceMap",
          beforeText: `${mapA.size}`,
          afterText: `${mapB.size}`,
          modifierRows: rows,
        });
      }
      continue;
    }

    // 3. Raw PDX script blocks
    const rawA = SCRIPT_FIELD_RE.test(field) ? extractScriptString(valA) : "";
    const rawB = SCRIPT_FIELD_RE.test(field) ? extractScriptString(valB) : "";
    if (SCRIPT_FIELD_RE.test(field) && (rawA || rawB)) {
      if (rawA !== rawB) {
        diffs.push({
          field,
          kind: "script",
          beforeText: rawA ? `${rawA.split("\n").length}` : "—",
          afterText: rawB ? `${rawB.split("\n").length}` : "—",
          scriptBefore: rawA,
          scriptAfter: rawB,
        });
      }
      continue;
    }

    // 4. Canonicalized comparison
    const canA = canonicalizeValue(valA);
    const canB = canonicalizeValue(valB);
    if (JSON.stringify(canA) === JSON.stringify(canB)) continue;

    if ((typeof canA === "number" || canA === null) && (typeof canB === "number" || canB === null)) {
      const numA = typeof canA === "number" ? canA : 0;
      const numB = typeof canB === "number" ? canB : 0;
      const delta = Number((numB - numA).toFixed(6));
      diffs.push({
        field,
        kind: "number",
        beforeText: canA === null ? "—" : String(canA),
        afterText: canB === null ? "—" : String(canB),
        numericDelta: delta,
        sentiment: delta > 0 ? "positive" : delta < 0 ? "negative" : "neutral",
      });
      continue;
    }

    if (
      (Array.isArray(canA) || canA === null) &&
      (Array.isArray(canB) || canB === null) &&
      (!canA || canA.every((x) => typeof x === "string")) &&
      (!canB || canB.every((x) => typeof x === "string"))
    ) {
      const setA = new Set<string>((canA as string[] | null) || []);
      const setB = new Set<string>((canB as string[] | null) || []);
      const added = [...setB]
        .filter((x) => !setA.has(x))
        .sort()
        .map((k) => ({ key: k, label: resolveHumanTokenLabel(k, messagesB, messagesA) }));
      const removed = [...setA]
        .filter((x) => !setB.has(x))
        .sort()
        .map((k) => ({ key: k, label: resolveHumanTokenLabel(k, messagesB, messagesA) }));
      if (added.length > 0 || removed.length > 0) {
        diffs.push({
          field,
          kind: "list",
          beforeText: `${setA.size}`,
          afterText: `${setB.size}`,
          listDiff: { added, removed },
        });
      }
      continue;
    }

    diffs.push({
      field,
      kind: typeof canA === "object" || typeof canB === "object" ? "object" : "scalar",
      beforeText: summarizeVal(canA),
      afterText: summarizeVal(canB),
    });
  }

  return diffs;
}

/**
 * Builds structured human-readable field cards for Added or Removed entities
 * (replaces ugly raw JSON dumps with clean modifiers, numbers, lists, and scripts).
 */
export function buildSingleEntityFieldSummary(
  record: Record<string, unknown>,
  side: "added" | "removed",
  messages: Record<string, string>,
): FieldDiffEntry[] {
  const emptyRecord: Record<string, unknown> = {};
  return diffEntityRecords(
    side === "added" ? emptyRecord : record,
    side === "added" ? record : emptyRecord,
    {
      skipFields: new Set<string>(),
      messagesA: messages,
      messagesB: messages,
    },
  );
}

/**
 * Pure comparison function comparing two already-loaded entity lists.
 * Detects missing snapshot categories (0 items on one side) and automatically suppresses
 * exporter-only schema columns present in 0% of one snapshot and >=90% of the other.
 */
export function compareEntityLists(params: {
  sourceA: DiffSourceSpec;
  sourceB: DiffSourceSpec;
  entityType: DiffEntityType;
  listA: Record<string, unknown>[];
  listB: Record<string, unknown>[];
  messagesA: Record<string, string>;
  messagesB: Record<string, string>;
  locale: Locale;
}): DiffComparisonResult {
  const { sourceA, sourceB, entityType, listA, listB, messagesA, messagesB, locale } = params;
  const mapA = new Map<string, Record<string, unknown>>();
  const mapB = new Map<string, Record<string, unknown>>();

  for (const r of listA) {
    const k = getEntityRecordKey(r, entityType);
    if (k) mapA.set(k, r);
  }
  for (const r of listB) {
    const k = getEntityRecordKey(r, entityType);
    if (k) mapB.set(k, r);
  }

  // Detect missing category snapshots (e.g. 1.15.2 does not export lawAmendments or characters)
  if (mapA.size === 0 && mapB.size === 0) {
    return {
      sourceA,
      sourceB,
      entityType,
      counts: { totalA: 0, totalB: 0, added: 0, removed: 0, modified: 0, unchanged: 0 },
      items: [],
      skippedSchemaFields: [],
      missingSnapshotSide: "both",
      messagesA,
      messagesB,
    };
  }
  if (mapA.size === 0 && mapB.size >= 10) {
    return {
      sourceA,
      sourceB,
      entityType,
      counts: { totalA: 0, totalB: mapB.size, added: 0, removed: 0, modified: 0, unchanged: 0 },
      items: [],
      skippedSchemaFields: [],
      missingSnapshotSide: "A",
      messagesA,
      messagesB,
    };
  }
  if (mapB.size === 0 && mapA.size >= 10) {
    return {
      sourceA,
      sourceB,
      entityType,
      counts: { totalA: mapA.size, totalB: 0, added: 0, removed: 0, modified: 0, unchanged: 0 },
      items: [],
      skippedSchemaFields: [],
      missingSnapshotSide: "B",
      messagesA,
      messagesB,
    };
  }

  // Detect exporter schema-addition columns across shared keys
  // Any field with 0 occurrences on one side and >=15 (or >=12% of shared) occurrences on the other
  // is an exporter-version schema expansion (e.g. `script.after`, `script.cooldown`, `dlc`, `required_construction_value`)
  const sharedKeys: string[] = [];
  for (const k of mapB.keys()) {
    if (mapA.has(k)) sharedKeys.push(k);
  }
  const skippedSchemaFields = new Set<string>();
  if (sharedKeys.length >= 10) {
    const presenceA = new Map<string, number>();
    const presenceB = new Map<string, number>();
    for (const k of sharedKeys) {
      const a = flattenRecordForDiff(mapA.get(k)!);
      const b = flattenRecordForDiff(mapB.get(k)!);
      for (const fk of Object.keys(a)) {
        if (!IGNORED_DIFF_FIELDS.has(fk) && a[fk] !== undefined) {
          presenceA.set(fk, (presenceA.get(fk) || 0) + 1);
        }
      }
      for (const fk of Object.keys(b)) {
        if (!IGNORED_DIFF_FIELDS.has(fk) && b[fk] !== undefined) {
          presenceB.set(fk, (presenceB.get(fk) || 0) + 1);
        }
      }
    }
    const allFields = new Set<string>([...presenceA.keys(), ...presenceB.keys()]);
    const threshold =
      sharedKeys.length >= 20
        ? 15
        : Math.ceil(sharedKeys.length * 0.75);
    for (const fk of allFields) {
      const cA = presenceA.get(fk) || 0;
      const cB = presenceB.get(fk) || 0;
      if ((cA === 0 && cB >= threshold) || (cB === 0 && cA >= threshold)) {
        skippedSchemaFields.add(fk);
      }
    }
  }

  const items: DiffEntityItem[] = [];
  let added = 0;
  let removed = 0;
  let modified = 0;
  let unchanged = 0;

  const allKeys = [...new Set<string>([...mapA.keys(), ...mapB.keys()])].sort();

  for (const key of allKeys) {
    const recA = mapA.get(key) ?? null;
    const recB = mapB.get(key) ?? null;
    const nameA = resolveEntityRecordName(recA, messagesA, locale, key);
    const nameB = resolveEntityRecordName(recB, messagesB, locale, key);

    if (!recA && recB) {
      added += 1;
      items.push({
        key,
        entityType,
        changeKind: "added",
        nameA: "",
        nameB,
        displayName: nameB,
        hasScriptDiff: false,
        hasNumericDiff: false,
        fieldDiffs: [],
        summaryTags: [],
        routeA: null,
        routeB: resolveEntityDetailRoute(entityType, key),
        rawA: null,
        rawB: recB,
      });
      continue;
    }

    if (recA && !recB) {
      removed += 1;
      items.push({
        key,
        entityType,
        changeKind: "removed",
        nameA,
        nameB: "",
        displayName: nameA,
        hasScriptDiff: false,
        hasNumericDiff: false,
        fieldDiffs: [],
        summaryTags: [],
        routeA: resolveEntityDetailRoute(entityType, key),
        routeB: null,
        rawA: recA,
        rawB: null,
      });
      continue;
    }

    if (recA && recB) {
      const fieldDiffs = diffEntityRecords(recA, recB, {
        skipFields: skippedSchemaFields,
        messagesA,
        messagesB,
      });
      if (fieldDiffs.length === 0) {
        unchanged += 1;
        continue;
      }
      modified += 1;
      const hasScriptDiff = fieldDiffs.some((d) => d.kind === "script");
      const hasNumericDiff = fieldDiffs.some(
        (d) => d.kind === "number" || d.kind === "modifiers" || d.kind === "resourceMap",
      );
      items.push({
        key,
        entityType,
        changeKind: "modified",
        nameA,
        nameB,
        displayName: nameB || nameA,
        hasScriptDiff,
        hasNumericDiff,
        fieldDiffs,
        summaryTags: fieldDiffs.slice(0, 4).map((d) => d.field),
        routeA: resolveEntityDetailRoute(entityType, key),
        routeB: resolveEntityDetailRoute(entityType, key),
        rawA: recA,
        rawB: recB,
      });
    }
  }

  const kindOrder: Record<DiffChangeKind, number> = { added: 0, modified: 1, removed: 2 };
  items.sort((x, y) => {
    const ko = kindOrder[x.changeKind] - kindOrder[y.changeKind];
    if (ko !== 0) return ko;
    return x.key.localeCompare(y.key);
  });

  return {
    sourceA,
    sourceB,
    entityType,
    counts: {
      totalA: mapA.size,
      totalB: mapB.size,
      added,
      removed,
      modified,
      unchanged,
    },
    items,
    skippedSchemaFields: [...skippedSchemaFields].sort(),
    missingSnapshotSide: null,
    messagesA,
    messagesB,
  };
}

/**
 * Loads required chunks concurrently for both sources A and B (plus building names for
 * stateRegion resource labels) and executes diff.
 */
export async function loadAndCompareDiffSources(params: {
  sourceA: DiffSourceSpec;
  sourceB: DiffSourceSpec;
  entityType: DiffEntityType;
  locale: Locale;
  countOnly?: boolean;
}): Promise<DiffComparisonResult> {
  const { sourceA, sourceB, entityType, locale, countOnly = false } = params;
  const meta = DIFF_ENTITY_META_MAP.get(entityType)!;
  const chunksToLoad = new Set<string>([meta.chunkName]);
  if (meta.fallbackChunkName) chunksToLoad.add(meta.fallbackChunkName);
  // Ensure building names are always loaded for stateRegion capped/discoverable resource labels
  if (entityType === "stateRegion" && !countOnly) chunksToLoad.add("building");

  const chunkList = [...chunksToLoad];
  // Lightweight auxiliary locale-only chunks so referenced states, laws, cultures, religions, IGs render localized names
  const extraLocaleChunksByEntity: Partial<Record<DiffEntityType, string[]>> = {
    company: ["region", "building", "goods", "technology"],
    country: ["region", "law", "culture", "religion", "ideology"],
    character: ["culture", "religion", "ideology"],
    law: ["building", "technology"],
    lawAmendment: ["law", "building", "technology"],
    ideology: ["law"],
  };
  const extraLocs = countOnly ? [] : (extraLocaleChunksByEntity[entityType] || []);

  const [resA, resB, extraMsgA, extraMsgB] = await Promise.all([
    ensureDataChunks(sourceA.siteId, sourceA.version, chunkList, locale),
    ensureDataChunks(sourceB.siteId, sourceB.version, chunkList, locale),
    extraLocs.length > 0
      ? ensureLocaleChunks(sourceA.siteId, sourceA.version, extraLocs, locale)
      : Promise.resolve({} as Record<string, string>),
    extraLocs.length > 0
      ? ensureLocaleChunks(sourceB.siteId, sourceB.version, extraLocs, locale)
      : Promise.resolve({} as Record<string, string>),
  ]);

  return compareEntityLists({
    sourceA,
    sourceB,
    entityType,
    listA: extractDatasetEntities(resA.dataset, entityType),
    listB: extractDatasetEntities(resB.dataset, entityType),
    messagesA: { ...extraMsgA, ...resA.messages },
    messagesB: { ...extraMsgB, ...resB.messages },
    locale,
  });
}

export function filterDiffItems(
  items: DiffEntityItem[],
  options: {
    changeFilter: "all" | DiffChangeKind;
    search: string;
    onlyScript?: boolean;
  },
): DiffEntityItem[] {
  const q = options.search.trim().toLowerCase();
  return items.filter((item) => {
    if (options.changeFilter !== "all" && item.changeKind !== options.changeFilter) return false;
    if (options.onlyScript && !item.hasScriptDiff) return false;
    if (!q) return true;
    if (item.key.toLowerCase().includes(q)) return true;
    if (item.displayName.toLowerCase().includes(q)) return true;
    if (item.nameA.toLowerCase().includes(q) || item.nameB.toLowerCase().includes(q)) return true;
    return item.fieldDiffs.some(
      (f) =>
        f.field.toLowerCase().includes(q) ||
        f.modifierRows?.some(
          (m) => m.key.toLowerCase().includes(q) || m.label.toLowerCase().includes(q),
        ),
    );
  });
}
