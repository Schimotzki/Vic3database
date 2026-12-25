import { entityText, type I18nRuntime, tLocale } from "../i18n";
import { normalizeModChange } from "../site-manifest";
import type { AchievementRecord, Locale, ModChangeInfo, SiteId } from "../types";

export const ACHIEVEMENT_GROUP_ORDER = [
  "easy_group",
  "medium_group",
  "hard_group",
  "very_hard_group",
] as const;

export type AchievementGroupKey = (typeof ACHIEVEMENT_GROUP_ORDER)[number];

export interface AchievementDlcMeta {
  id: string;
  labelZh: string;
  labelEn: string;
  iconUrl: string;
  isBase: boolean;
}

/**
 * Official DLC mapping strictly aligned with `site/locales/ui.zh-Hans.js` (`enum.companyDlc.*`)
 * and Victoria 3 official localization (English DLC titles preserved verbatim, never fabricated).
 */
export const ACHIEVEMENT_DLC_CATALOG: readonly AchievementDlcMeta[] = Object.freeze([
  { id: "base", labelZh: "本体", labelEn: "Base Game", iconUrl: "", isBase: true },
  { id: "dlc004", labelZh: "Voice of the People", labelEn: "Voice of the People", iconUrl: "/assets/dlc/dlc004.webp", isBase: false },
  { id: "dlc008", labelZh: "Colossus of the South", labelEn: "Colossus of the South", iconUrl: "/assets/dlc/dlc008.webp", isBase: false },
  { id: "dlc010", labelZh: "Sphere of Influence", labelEn: "Sphere of Influence", iconUrl: "/assets/dlc/dlc010.webp", isBase: false },
  { id: "dlc011", labelZh: "Pivot of Empire", labelEn: "Pivot of Empire", iconUrl: "/assets/dlc/dlc011.webp", isBase: false },
  { id: "dlc013", labelZh: "Charters of Commerce", labelEn: "Charters of Commerce", iconUrl: "/assets/dlc/dlc013.webp", isBase: false },
  { id: "dlc014", labelZh: "National Awakening", labelEn: "National Awakening", iconUrl: "/assets/dlc/dlc014.webp", isBase: false },
  { id: "dlc016", labelZh: "Iberian Twilight", labelEn: "Iberian Twilight", iconUrl: "/assets/dlc/dlc016.webp", isBase: false },
  { id: "dlc018", labelZh: "The Great Wave", labelEn: "The Great Wave", iconUrl: "/assets/dlc/dlc018.webp", isBase: false },
  { id: "dlc019", labelZh: "State and Revolution", labelEn: "State and Revolution", iconUrl: "/assets/dlc/dlc019.webp", isBase: false },
]);

const DLC_META_BY_ID = new Map(ACHIEVEMENT_DLC_CATALOG.map((d) => [d.id, d]));

const SOURCE_FILE_TO_DLC_ID: Record<string, string> = {
  "base_achievements.txt": "base",
  "ip1_voice_of_the_people_achievements.txt": "dlc004",
  "rp1_colossus_of_the_south_achievements.txt": "dlc008",
  "ep1_sphere_of_influence_achievements.txt": "dlc010",
  "ip2_pivot_of_empire_achievements.txt": "dlc011",
  "mp1_charters_of_commerce_achievements.txt": "dlc013",
  "ip3_national_awakening_achievements.txt": "dlc014",
  "ip4_iberian_twilight_achievements.txt": "dlc016",
  "ep2_the_great_wave_achievements.txt": "dlc018",
  "ip5_state_and_revolution_achievements.txt": "dlc019",
};

const DLC_FEATURE_TO_DLC_ID: Record<string, string> = {
  voice_of_the_people_content: "dlc004",
  rp1_content: "dlc008",
  ep1_content: "dlc010",
  ep1_cosmetics: "dlc010",
  ip2_content: "dlc011",
  mp1_content: "dlc013",
  mp1_prestige_goods: "dlc013",
  ip3_content: "dlc014",
  ip4_content: "dlc016",
  ep2_content: "dlc018",
  ip5_content: "dlc019",
};

export function extractAchievementDlcFeatures(achievement: AchievementRecord): string[] {
  const combined = `${achievement.script?.possible || ""}\n${achievement.script?.happened || ""}`;
  const out = new Set<string>();
  for (const m of combined.matchAll(/has_dlc_feature\s*=\s*([a-z0-9_]+)/gi)) {
    if (m[1]) out.add(m[1].toLowerCase());
  }
  return [...out];
}

export function resolveAchievementDlc(achievement: AchievementRecord): {
  meta: AchievementDlcMeta;
  requiresDlcFeature: boolean;
  dlcFeatures: string[];
} {
  const dlcFeatures = extractAchievementDlcFeatures(achievement);
  const fileBase = String(achievement.source_file || "")
    .split(/[\\/]/)
    .pop()
    ?.toLowerCase() || "";
  let dlcId = SOURCE_FILE_TO_DLC_ID[fileBase] || "";
  if (!dlcId && dlcFeatures.length > 0) {
    dlcId = DLC_FEATURE_TO_DLC_ID[dlcFeatures[0]] || "";
  }
  const meta = DLC_META_BY_ID.get(dlcId) || ACHIEVEMENT_DLC_CATALOG[0];
  return {
    meta,
    requiresDlcFeature: dlcFeatures.length > 0,
    dlcFeatures,
  };
}

export function getAchievementGroupLabel(groupKey: string, locale: Locale): string {
  switch (groupKey) {
    case "easy_group":
      return tLocale(locale, "v2.ui.16131b1c", "Easy");
    case "medium_group":
      return tLocale(locale, "v2.ui.96ff6cce", "Medium");
    case "hard_group":
      return tLocale(locale, "v2.ui.469b7313", "Hard");
    case "very_hard_group":
      return tLocale(locale, "v2.ui.3390e580", "Very Hard");
    default:
      return groupKey;
  }
}

export function getAchievementIconUrl(achievement: AchievementRecord): string {
  return `/assets/achievements/${encodeURIComponent(achievement.key)}.webp`;
}

export function getAchievementModChange(
  achievement: AchievementRecord,
  siteId: SiteId,
): ModChangeInfo | null {
  return normalizeModChange(achievement, siteId);
}

/**
 * Strips Paradox inline formatting markers (e.g. `#bold ...#!`, `[Concept(...)]`) into clean plain text
 * while keeping semantic readability intact.
 */
export function cleanAchievementLocText(raw: string, locale: Locale): string {
  return String(raw || "")
    .replace(/\[THIS\.GetCountry\.GetName(?:NoFormatting)?\]/gi, tLocale(locale, "v2.ui.33b10f31", "Target country"))
    .replace(
      /\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetAdjective(?:NoFormatting)?\]/gi,
      tLocale(locale, "v2.ui.382abf72", "this country's"),
    )
    .replace(
      /\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetName(?:NoFormatting)?\]/gi,
      tLocale(locale, "v2.ui.507e055b", "this country"),
    )
    .replace(/\[Concept\(\s*'[^']*'\s*,\s*'([^']*)'\s*\)(?:\|[^\]]*)?\]/gi, "$1")
    .replace(/\[(?:Get\w+\([^)]*\)\.\w+|\w+\([^)]*\))\]/g, "")
    .replace(/@[a-z0-9_]+!/gi, "")
    .replace(/#[a-z0-9_;]+/gi, "")
    .replace(/#!/g, "")
    .replace(/\\n/g, "\n")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function parseAchievementRoute(routePath: string): { selectedKey: string } {
  const clean = routePath.replace(/\/+$/, "");
  const segs = clean.split("/").filter(Boolean);
  if (segs[0] === "achievement" && segs[1]) {
    return { selectedKey: decodeURIComponent(segs[1]) };
  }
  return { selectedKey: "" };
}

export interface AchievementFilterOptions {
  query?: string;
  groupKey?: string;
  dlcId?: string;
  onlyRequiresDlc?: boolean;
  onlyHasCountries?: boolean;
}

export function filterAchievements(
  achievements: readonly AchievementRecord[],
  options: AchievementFilterOptions,
  i18n: I18nRuntime,
  countryNameByTag?: ReadonlyMap<string, string>,
): AchievementRecord[] {
  const q = (options.query || "").trim().toLowerCase();
  const groupKey = options.groupKey || "all";
  const dlcId = options.dlcId || "all";

  return achievements.filter((ach) => {
    if (groupKey !== "all" && ach.group_key !== groupKey) return false;
    const dlcInfo = resolveAchievementDlc(ach);
    if (dlcId !== "all" && dlcInfo.meta.id !== dlcId) return false;
    if (options.onlyRequiresDlc && !dlcInfo.requiresDlcFeature) return false;
    if (options.onlyHasCountries && !(ach.related_countries && ach.related_countries.length > 0)) {
      return false;
    }

    if (q) {
      const name = entityText(i18n, ach, "name", ach.key);
      const desc = entityText(i18n, ach, "description", "");
      const detailsText = (ach.details || [])
        .map((d) => entityText(i18n, d, "text", d.key))
        .join(" ");
      const countriesText = (ach.related_countries || [])
        .map((c) => `${c.tag} ${countryNameByTag?.get(c.tag.toUpperCase()) || entityText(i18n, c, "name", "")}`)
        .join(" ");
      const hay = `${ach.key} ${name} ${desc} ${detailsText} ${countriesText} ${dlcInfo.meta.labelEn} ${dlcInfo.meta.labelZh}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

export function groupAchievementsByDifficulty(
  achievements: readonly AchievementRecord[],
): Array<{ groupKey: string; items: AchievementRecord[] }> {
  const buckets = new Map<string, AchievementRecord[]>();
  for (const key of ACHIEVEMENT_GROUP_ORDER) {
    buckets.set(key, []);
  }
  for (const ach of achievements) {
    const k = ach.group_key || "easy_group";
    const list = buckets.get(k) || [];
    list.push(ach);
    buckets.set(k, list);
  }
  const result: Array<{ groupKey: string; items: AchievementRecord[] }> = [];
  for (const [groupKey, items] of buckets.entries()) {
    if (items.length === 0) continue;
    items.sort((a, b) => (a.group_order ?? 999) - (b.group_order ?? 999) || a.key.localeCompare(b.key));
    result.push({ groupKey, items });
  }
  return result;
}
