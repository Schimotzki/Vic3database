import { SUPPORTED_LOCALES, resolveLocalizedRecord } from "./locales-config";
import type { Locale, ModChangeInfo, ModChangeKind, SiteId, SiteManifest } from "./types";

function buildLocalizedMap(
  zhHans: string,
  zhHant: string,
  en: string,
  overrides?: Partial<Record<Locale, string>>,
): Record<Locale, string> {
  const out = {} as Record<Locale, string>;
  for (const code of SUPPORTED_LOCALES) {
    if (overrides && overrides[code]) {
      out[code] = overrides[code]!;
    } else if (code === "zh-Hans") {
      out[code] = zhHans;
    } else if (code === "zh-Hant") {
      out[code] = zhHant;
    } else {
      out[code] = en;
    }
  }
  return out;
}

export const SITE_MANIFESTS: readonly SiteManifest[] = Object.freeze([
  {
    id: "vic3",
    theme: "vanilla",
    slug: "",
    slugAliases: [],
    basePath: "/",
    isStandalone: false,
    victoria3Version: "1.15.3",
    title: buildLocalizedMap("Vic3database", "Vic3database", "Vic3database"),
    shortLabel: buildLocalizedMap("原版 1.15.3", "原版 1.15.3", "Victoria 3 1.15.3", {
      ja: "バニラ 1.15.3",
      ko: "바닐라 1.15.3",
      ru: "Ванилла 1.15.3",
      de: "Basisspiel 1.15.3",
      fr: "Jeu de base 1.15.3",
      es: "Juego base 1.15.3",
      pl: "Podstawka 1.15.3",
      "pt-BR": "Jogo Base 1.15.3",
      tr: "Ana Oyun 1.15.3",
    }),
    description: buildLocalizedMap(
      "Victoria 3 原版全量游戏资料库、交互地图与战术规划工作台。",
      "Victoria 3 原版全量遊戲資料庫、互動地圖與戰術規劃工作台。",
      "Complete Victoria 3 base game database, interactive map, and tactical planner workbench.",
    ),
    icon: "/assets/brand/vicdata-icon-compact.svg",
    data: {
      dataIndex: "data-index.js",
      dataRoot: ".",
      localeRoot: "locales",
      supportsVersionSwitch: true,
    },
    modules: {
      views: "*",
      routes: "*",
      showNews: true,
      showMap: true,
    },
    search: {
      kinds: "*",
    },
  },
  {
    id: "victorian-century",
    theme: "vc",
    slug: "vc",
    slugAliases: [],
    basePath: "/vc/",
    isStandalone: true,
    victoria3Version: "1.15.3",
    title: buildLocalizedMap("维多利亚世纪模组资料站", "維多利亞世紀模組資料站", "Victorian Century Database"),
    shortLabel: buildLocalizedMap("维多利亚世纪", "維多利亞世紀", "Victorian Century", {
      ja: "Victorian Century",
      ko: "Victorian Century",
      ru: "Victorian Century",
      de: "Victorian Century",
      fr: "Victorian Century",
      es: "Victorian Century",
      pl: "Victorian Century",
      "pt-BR": "Victorian Century",
      tr: "Victorian Century",
    }),
    description: buildLocalizedMap(
      "《维多利亚世纪》大型架空历史与经济拓展模组完整资料站与工具链。",
      "《維多利亞世紀》大型架空歷史與經濟拓展模組完整資料站與工具鏈。",
      "Full database and calculation workbench for the Victorian Century overhaul mod.",
    ),
    icon: "/vc/assets/brand/vicdata-icon-compact.svg",
    data: {
      dataIndex: "vc/data-index.js",
      dataRoot: "vc",
      localeRoot: "vc/locales",
      uiLocales: [],
      supportsVersionSwitch: false,
    },
    modules: {
      views: "*",
      routes: "*",
      showNews: true,
      showMap: true,
    },
    search: {
      kinds: "*",
    },
  },
  {
    id: "real-world-resources",
    theme: "erwr",
    slug: "explorable-real-world-resources",
    slugAliases: ["real-resources"],
    basePath: "/explorable-real-world-resources/",
    isStandalone: true,
    victoria3Version: "1.15.3",
    title: buildLocalizedMap("真实资源储量&耕地模组资料站", "真實資源儲量&耕地模組資料站", "Explorable Real-World Resources"),
    shortLabel: buildLocalizedMap("真实资源储量&耕地", "真實資源儲量&耕地", "Explorable Real-World Resources", {
      ja: "実在資源埋蔵量＆耕地",
      ko: "실제 자원 매장량 & 경작지",
      ru: "Реальные запасы ресурсов",
      de: "Reale Ressourcen & Ackerland",
      fr: "Ressources réelles & terres arables",
      es: "Recursos reales y tierras cultivables",
      pl: "Realne zasoby i grunty orne",
      "pt-BR": "Recursos Reais e Terras Aráveis",
      tr: "Gerçek Kaynaklar ve Ekilebilir Arazi",
    }),
    description: buildLocalizedMap(
      "依据现实储量清单与历史产量重制的全球可勘探资源与耕地分布查询站。",
      "依據現實儲量清單與歷史產量重製的全球可勘探資源與耕地分佈查詢站。",
      "Global explorable mineral reserves and arable land reference rebuilt from real-world data.",
    ),
    icon: "/explorable-real-world-resources/assets/brand/vicdata-icon-compact.svg",
    data: {
      dataIndex: "explorable-real-world-resources/data-index.js",
      dataRoot: "explorable-real-world-resources",
      localeRoot: "explorable-real-world-resources/locales",
      uiLocales: ["zh-Hans", "en"],
      supportsVersionSwitch: false,
      hasVanillaBaseline: true,
    },
    modules: {
      views: ["home", "region", "diff", "loc", "settings", "about"],
      routes: ["", "home", "region", "state-region", "strategic-region", "geographic-region", "diff", "loc", "settings", "about", "search"],
      showNews: false,
      showMap: true,
    },
    search: {
      kinds: ["region", "stateRegion", "strategicRegion", "geographicRegion", "stateTrait"],
    },
    resourcesMeta: {
      workshopUrl: "https://steamcommunity.com/workshop/filedetails/?id=3459869359",
      bundleZhUrl: "/explorable-real-world-resources/downloads/erwr-maps-zh.zip",
      bundleEnUrl: "/explorable-real-world-resources/downloads/erwr-maps-en.zip",
      bundleSizeLabel: "41.9 MB",
      bundleTitleZh: "下载 8K 全球资源分布图包",
      bundleTitleEn: "Download 8K Global Resource Maps",
      bundleDescZh: "打包获取 12 张无损 8K（8192×3616）全球矿产、伐木、橡胶与耕地分布图（ZIP · 41.9 MB）。",
      bundleDescEn: "Download the complete pack of twelve lossless 8K (8192×3616) global mineral, logging, rubber, and arable land maps (ZIP · 41.9 MB).",
      workshopTitleZh: "Steam 创意工坊模组页",
      workshopTitleEn: "Steam Workshop Page",
      workshopDescZh: "前往 Steam 创意工坊查看《真实资源储量&耕地》模组订阅、更新日志与兼容性说明。",
      workshopDescEn: "Open the Steam Workshop page for Explorable Real-World Resources subscription, changelogs, and compatibility notes.",
    },
  },
  {
    id: "realism-ai",
    theme: "ra",
    slug: "ra",
    slugAliases: [],
    basePath: "/ra/",
    isStandalone: true,
    victoria3Version: "1.15.3",
    title: buildLocalizedMap("RA历史时间线 人物资料站", "RA歷史時間線 人物資料站", "Realism AI History Line — Characters"),
    shortLabel: buildLocalizedMap("RA历史时间线 人物站", "RA歷史時間線 人物站", "Realism AI History Line", {
      ja: "RA歴史タイムライン 人物館",
      ko: "RA 역사 타임라인 인물",
      ru: "Realism AI History Line",
      de: "Realism AI History Line",
      fr: "Realism AI History Line",
      es: "Realism AI History Line",
      pl: "Realism AI History Line",
      "pt-BR": "Realism AI History Line",
      tr: "Realism AI History Line",
    }),
    description: buildLocalizedMap(
      "收录原版与 RA 合并的 3,400+ 史实角色、高清静态肖像与人物特质。",
      "收錄原版與 RA 合併的 3,400+ 史實角色、高清靜態肖像與人物特質。",
      "Merged vanilla + Realism AI History Line historical characters, portraits, and traits.",
    ),
    icon: "/ra/assets/brand/vicdata-icon-compact.svg",
    data: {
      dataIndex: "ra/data-index.js",
      dataRoot: "ra",
      localeRoot: "ra/locales",
      uiLocales: [],
      supportsVersionSwitch: false,
    },
    modules: {
      views: ["home", "character", "diff", "loc", "settings", "about"],
      routes: ["", "home", "character", "diff", "loc", "settings", "about", "search"],
      showNews: false,
      showMap: false,
    },
    search: {
      kinds: ["character", "characterTrait"],
    },
  },
  {
    id: "tr-rr-compat",
    theme: "trrr",
    slug: "tr-rr-compat",
    slugAliases: [],
    basePath: "/tr-rr-compat/",
    isStandalone: true,
    victoria3Version: "1.15.3",
    title: buildLocalizedMap("Tech&Res - 真实资源兼容包", "Tech&Res - 真實資源相容包", "Tech & Res - Real Resources Compat"),
    shortLabel: buildLocalizedMap("Tech&Res 真实资源兼容包", "Tech&Res 真實資源相容包", "Tech & Res Compat", {
      ja: "Tech & Res 資源互換パック",
      ko: "Tech & Res 실제 자원 호환 패치",
      ru: "Tech & Res Compat",
      de: "Tech & Res Compat",
      fr: "Tech & Res Compat",
      es: "Tech & Res Compat",
      pl: "Tech & Res Compat",
      "pt-BR": "Tech & Res Compat",
      tr: "Tech & Res Compat",
    }),
    description: buildLocalizedMap(
      "Tech & Res 与真实资源储量模组的兼容资源分布与原版对比资料站。",
      "Tech & Res 與真實資源儲量模組的相容資源分佈與原版對比資料站。",
      "Compatibility resource distribution and vanilla diff reference for Tech & Res + ERWR.",
    ),
    icon: "/tr-rr-compat/assets/brand/vicdata-icon-compact.svg",
    data: {
      dataIndex: "tr-rr-compat/data-index.js",
      dataRoot: "tr-rr-compat",
      localeRoot: "tr-rr-compat/locales",
      uiLocales: ["zh-Hans", "en"],
      supportsVersionSwitch: false,
      hasVanillaBaseline: true,
    },
    modules: {
      views: ["home", "region", "diff", "loc", "settings", "about"],
      routes: ["", "home", "region", "state-region", "strategic-region", "geographic-region", "diff", "loc", "settings", "about", "search"],
      showNews: false,
      showMap: true,
    },
    search: {
      kinds: ["region", "stateRegion", "strategicRegion", "geographicRegion", "stateTrait"],
    },
    resourcesMeta: {
      workshopUrl: "https://steamcommunity.com/sharedfiles/filedetails/?id=3850637387",
      bundleZhUrl: "/tr-rr-compat/downloads/tr-rr-compat-bundle-zh.zip",
      bundleEnUrl: "/tr-rr-compat/downloads/tr-rr-compat-bundle-en.zip",
      bundleSizeLabel: "222.2 MB",
      bundleTitleZh: "下载完整数据与 8K 分布图复合包",
      bundleTitleEn: "Download Combined Excel & 8K Map Bundle",
      bundleDescZh: "打包获取真实资源（10 Excel + 12 张 8K 图）与 Tech&Res 兼容包（7 Excel + 7 张 8K 图）完整合集（ZIP · 222.2 MB）。",
      bundleDescEn: "Includes Real-World Resources (10 Excels + 12 8K maps) and Tech & Res Compat (7 Excels + 7 8K maps) in one archive (ZIP · 222.2 MB).",
      workshopTitleZh: "Steam 创意工坊兼容包页",
      workshopTitleEn: "Steam Workshop Page",
      workshopDescZh: "前往 Steam 创意工坊查看兼容补丁（Compat v2.4.0）订阅、加载顺序说明与更新日志。",
      workshopDescEn: "Open Steam Workshop for Tech & Res × ERWR Compat (v2.4.0) subscription, load order, and changelog.",
      versionBadge: "Compat v2.4.0",
    },
  },
]);

const MANIFEST_BY_ID = new Map<SiteId, SiteManifest>(
  SITE_MANIFESTS.map((item) => [item.id, item]),
);

const MANIFEST_BY_SLUG = new Map<string, SiteManifest>();
for (const manifest of SITE_MANIFESTS) {
  if (manifest.slug) {
    MANIFEST_BY_SLUG.set(manifest.slug.toLowerCase(), manifest);
  }
  for (const alias of manifest.slugAliases) {
    MANIFEST_BY_SLUG.set(alias.toLowerCase(), manifest);
  }
}

export function getSiteManifest(siteId: SiteId): SiteManifest {
  return MANIFEST_BY_ID.get(siteId) ?? SITE_MANIFESTS[0];
}

export function resolveSiteBySlug(slug: string): SiteManifest | null {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return SITE_MANIFESTS[0];
  return MANIFEST_BY_SLUG.get(normalized) ?? null;
}

export function isRouteSupportedBySite(manifest: SiteManifest, routePath: string): boolean {
  if (manifest.modules.routes === "*") return true;
  const clean = routePath.replace(/^\/+/, "").split("?")[0];
  const firstSegment = clean.split("/")[0] || "";
  return manifest.modules.routes.includes(firstSegment);
}

export function siteDisplayTitle(manifest: SiteManifest, locale: Locale): string {
  return resolveLocalizedRecord(manifest.title, locale, manifest.title.en);
}

export function siteShortLabel(manifest: SiteManifest, locale: Locale): string {
  return resolveLocalizedRecord(manifest.shortLabel, locale, manifest.shortLabel.en);
}

export function siteDescription(manifest: SiteManifest, locale: Locale): string {
  return resolveLocalizedRecord(manifest.description, locale, manifest.description.en);
}

export interface SiteFaviconAssets {
  favicon16: string;
  favicon32: string;
  appleTouchIcon: string;
}

export function getSiteFaviconAssets(manifest: Pick<SiteManifest, "basePath">): SiteFaviconAssets {
  const rawBase = manifest.basePath || "/";
  const normalizedBase = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;
  return {
    favicon16: `${normalizedBase}assets/brand/favicon-16.png`,
    favicon32: `${normalizedBase}assets/brand/favicon-32.png`,
    appleTouchIcon: `${normalizedBase}assets/brand/apple-touch-icon.png`,
  };
}

interface FaviconLinkSpec {
  rel: "icon" | "apple-touch-icon";
  sizes: string;
  href: string;
  type?: string;
}

/**
 * Synchronizes browser tab favicon & Apple touch icon `<link>` tags in `<head>`
 * with the active site manifest. When a link's `href` changes (e.g. during SPA
 * site switching), the `<link>` node is replaced so Chromium/Firefox immediately
 * refresh the tab icon instead of clinging to a stale cached node.
 */
export function syncDocumentFavicons(
  manifest: Pick<SiteManifest, "basePath">,
  doc: Document | undefined = typeof document !== "undefined" ? document : undefined,
): void {
  if (!doc?.head) return;
  const assets = getSiteFaviconAssets(manifest);
  const specs: FaviconLinkSpec[] = [
    { rel: "icon", type: "image/png", sizes: "16x16", href: assets.favicon16 },
    { rel: "icon", type: "image/png", sizes: "32x32", href: assets.favicon32 },
    { rel: "apple-touch-icon", sizes: "180x180", href: assets.appleTouchIcon },
  ];

  // Remove any legacy/shortcut icon links without explicit managed sizes so browsers
  // do not prefer a stale vanilla icon over the active subsite icon.
  const existingLinks = Array.from(doc.head.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]'));
  const matchedBySpec = new Map<string, HTMLLinkElement[]>();
  for (const el of existingLinks) {
    const rel = (el.getAttribute("rel") || "").trim().toLowerCase();
    const sizes = (el.getAttribute("sizes") || "").trim().toLowerCase();
    const matched = specs.find((s) => s.rel === rel && s.sizes === sizes);
    if (!matched) {
      el.remove();
      continue;
    }
    const key = `${matched.rel}:${matched.sizes}`;
    const bucket = matchedBySpec.get(key) ?? [];
    bucket.push(el as HTMLLinkElement);
    matchedBySpec.set(key, bucket);
  }

  for (const spec of specs) {
    const matches = matchedBySpec.get(`${spec.rel}:${spec.sizes}`) ?? [];
    const current = matches[0];
    // Deduplicate extra copies if any
    for (let i = 1; i < matches.length; i += 1) {
      matches[i].remove();
    }
    const currentHref = current?.getAttribute("href") || "";
    const currentPathname = currentHref.split(/[?#]/, 1)[0];
    if (current && currentPathname === spec.href) {
      continue;
    }
    const nextLink = doc.createElement("link");
    nextLink.setAttribute("rel", spec.rel);
    if (spec.type) nextLink.setAttribute("type", spec.type);
    nextLink.setAttribute("sizes", spec.sizes);
    nextLink.setAttribute("href", spec.href);
    if (current && current.parentNode) {
      current.parentNode.replaceChild(nextLink, current);
    } else {
      doc.head.appendChild(nextLink);
    }
  }
}

export const CANONICAL_SITE_ORIGIN = "https://www.vic3database.org";

function upsertMetaTag(
  doc: Document,
  attrName: "name" | "property",
  attrValue: string,
  content: string,
): void {
  let el = doc.head.querySelector(`meta[${attrName}="${attrValue}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = doc.createElement("meta");
    el.setAttribute(attrName, attrValue);
    doc.head.appendChild(el);
  }
  if (el.getAttribute("content") !== content) {
    el.setAttribute("content", content);
  }
}

/**
 * Synchronizes `<meta name="description">`, `<link rel="canonical">`, and
 * OpenGraph / Twitter card metadata in `<head>` during client-side navigation.
 */
export function syncDocumentSeoMeta(
  manifest: SiteManifest,
  locale: Locale,
  canonicalPath: string,
  doc: Document | undefined = typeof document !== "undefined" ? document : undefined,
): void {
  if (!doc?.head) return;
  const desc = siteDescription(manifest, locale);
  const title = doc.title || siteDisplayTitle(manifest, locale);
  const cleanPath = canonicalPath.startsWith("/") ? canonicalPath : `/${canonicalPath}`;
  const canonicalUrl = `${CANONICAL_SITE_ORIGIN}${cleanPath}`;
  const assets = getSiteFaviconAssets(manifest);
  const imageUrl = `${CANONICAL_SITE_ORIGIN}${assets.appleTouchIcon}`;

  upsertMetaTag(doc, "name", "description", desc);
  upsertMetaTag(doc, "property", "og:type", "website");
  upsertMetaTag(doc, "property", "og:site_name", siteDisplayTitle(manifest, locale));
  upsertMetaTag(doc, "property", "og:title", title);
  upsertMetaTag(doc, "property", "og:description", desc);
  upsertMetaTag(doc, "property", "og:url", canonicalUrl);
  upsertMetaTag(doc, "property", "og:image", imageUrl);
  upsertMetaTag(doc, "name", "twitter:card", "summary");
  upsertMetaTag(doc, "name", "twitter:title", title);
  upsertMetaTag(doc, "name", "twitter:description", desc);

  let canonicalLink = doc.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!canonicalLink) {
    canonicalLink = doc.createElement("link");
    canonicalLink.setAttribute("rel", "canonical");
    doc.head.appendChild(canonicalLink);
  }
  if (canonicalLink.getAttribute("href") !== canonicalUrl) {
    canonicalLink.setAttribute("href", canonicalUrl);
  }
}

/**
 * Derived or cross-entity reference fields whose changes do NOT mean the entity
 * itself was edited by a mod (e.g. a mod adding an amendment bubbles into
 * `law.amendments`, or adding a country bubbles into `ideology.country_coverage_total`,
 * or adding a culture bubbles into `culture.same_trait_group_cultures`).
 * Per AGENTS.md Mod-Change Attribution Rule, records whose `adjusted`/`modified`
 * diff consists exclusively of these non-intrinsic fields MUST NOT show a mod badge.
 */
const NON_INTRINSIC_MOD_CHANGE_FIELDS = new Set<string>([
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
]);

/**
 * Unifies legacy `vc_change_kind` / `vc_change` / `vc_change_fields` fields (including RA reuse)
 * into the mod-agnostic 2.x `mod_change` contract, filtering out cross-entity bubble-up noise.
 */
export function normalizeModChange(
  record: {
    mod_change?: ModChangeInfo;
    vc_change_kind?: string;
    vc_change_fields?: string[];
    vc_change?: Record<string, unknown>;
  } | null | undefined,
  siteId: SiteId,
): ModChangeInfo | null {
  if (!record) return null;
  if (record.mod_change) return record.mod_change;
  const rawKind = record.vc_change_kind || (typeof record.vc_change?.kind === "string" ? record.vc_change.kind : "");
  if (!rawKind) return null;

  const lower = rawKind.toLowerCase();
  let kind: ModChangeKind = "adjusted";
  if (lower.includes("add") || lower === "new") kind = "added";
  else if (lower.includes("remove") || lower.includes("delete")) kind = "removed";
  else if (lower.includes("modif")) kind = "modified";

  const rawFields = Array.isArray(record.vc_change_fields)
    ? record.vc_change_fields.map(String)
    : Array.isArray(record.vc_change?.fields)
      ? record.vc_change.fields.map(String)
      : undefined;

  let intrinsicFields = rawFields;
  if ((kind === "adjusted" || kind === "modified") && rawFields && rawFields.length > 0) {
    intrinsicFields = rawFields.filter((f) => !NON_INTRINSIC_MOD_CHANGE_FIELDS.has(f));
    if (intrinsicFields.length === 0) {
      return null;
    }
  }

  const source =
    siteId === "realism-ai"
      ? "RA"
      : siteId === "real-world-resources"
        ? "ERWR"
        : siteId === "tr-rr-compat"
          ? "TR-RR"
          : "VC";

  return { source, kind, fields: intrinsicFields };
}
