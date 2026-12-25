import { getCustomLocPack } from "./custom-loc-store";
import { fileBaseName, lawIconUrl } from "./i18n";
import { getLocaleFallbackChain, isChineseLocale, localeToSegment } from "./locales-config";
import { getSiteManifest, isRouteSupportedBySite } from "./site-manifest";
import type { LoadedDataset, Locale, SiteId } from "./types";

export interface PdxInterpreterRuntime {
  renderParadoxConditionCardHtml: (options: {
    sections: Array<{
      key: string;
      title: string;
      raw: string;
      scope?: string;
      unwrap?: string;
      mode?: string;
    }>;
    scope?: string;
    extraClass?: string;
    toolbarTitle?: string;
    selfEntityKey?: string;
  }) => string;
  renderParadoxWeightBlockHtml?: (options: {
    title: string;
    raw: string;
    company?: unknown;
    scope?: string;
    key?: string;
    unwrap?: string;
  }) => string;
  interpretParadoxScriptHtml: (
    raw: string,
    company?: unknown,
    scope?: string,
    mode?: string,
  ) => string;
  renderJournalInterpreterHtml?: (journal: unknown) => string;
  renderEventInterpreterHtml?: (event: unknown) => string;
  renderEventOptionInterpreterHtml?: (event: unknown, option: unknown) => string;
  renderDecisionInterpreterHtml?: (decision: unknown) => string;
  renderAchievementInterpreterHtml?: (achievement: unknown) => string;
  renderAchievementRichTextHtml?: (achievement: unknown, plainText: string) => string;
  renderPopQualificationsInterpreterHtml?: (popType: unknown) => string;
}

/** Phase B extension hook: external sentence-template dictionary per locale (`pdx-templates.<lang>.json`). */
export type PdxTemplateDictionary = Record<string, string>;

interface PdxLocMetaPayload {
  dynamicTooltips?: Record<string, number | boolean>;
  scriptedTriggers?: Record<string, number>;
  scriptedEffects?: Record<string, number>;
  varSources?: Record<string, Array<[string, string]>>;
  locEntities?: Record<string, Array<[string, string]>>;
  validCharacters?: Record<string, number>;
}

let coreScriptsPromise: Promise<PdxInterpreterRuntime> | null = null;
let pdxMetaPromise: Promise<PdxLocMetaPayload> | null = null;
const pdxLocaleCache = new Map<Locale, Record<string, string>>();
const pdxLocaleFlight = new Map<Locale, Promise<Record<string, string>>>();
const pdxTemplateCache = new Map<Locale, PdxTemplateDictionary | null>();

async function fetchJsonSafe<T>(url: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(url, { cache: "default" });
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

async function ensurePdxMetaLoaded(): Promise<PdxLocMetaPayload> {
  if (!pdxMetaPromise) {
    pdxMetaPromise = fetchJsonSafe<PdxLocMetaPayload>("/app/pdx-loc/pdx-loc.meta.json", {});
  }
  return pdxMetaPromise;
}

async function fetchSinglePdxLocale(locale: Locale): Promise<Record<string, string>> {
  const cached = pdxLocaleCache.get(locale);
  if (cached) return cached;
  let pending = pdxLocaleFlight.get(locale);
  if (!pending) {
    pending = fetchJsonSafe<Record<string, string>>(
      `/app/pdx-loc/pdx-loc.${encodeURIComponent(locale)}.json`,
      {},
    ).then((dict) => {
      pdxLocaleCache.set(locale, dict);
      return dict;
    });
    pdxLocaleFlight.set(locale, pending);
    pending.finally(() => pdxLocaleFlight.delete(locale));
  }
  return pending;
}

/**
 * Phase B reserved API: lazily loads optional sentence template overrides (`pdx-templates.<lang>.json`)
 * when a locale adopts localized outer logic phrasing beyond Phase A's entity/modifier/tooltip localization.
 */
export async function loadPdxTemplates(locale: Locale): Promise<PdxTemplateDictionary | null> {
  if (pdxTemplateCache.has(locale)) return pdxTemplateCache.get(locale) ?? null;
  const dict = await fetchJsonSafe<PdxTemplateDictionary | null>(
    `/app/pdx-loc/pdx-templates.${encodeURIComponent(locale)}.json`,
    null,
  );
  pdxTemplateCache.set(locale, dict);
  return dict;
}

/**
 * Lazily loads only the active locale's `pdx-loc.<lang>.json` plus its fallback chain
 * (replacing the legacy 2.46 MB monolithic `paradox-script-localization.js`), and binds
 * it into `window.PDX_SCRIPT_LOC` for Phase A 12-locale rendering.
 */
export async function ensurePdxLocaleLoaded(locale: Locale, siteId?: SiteId): Promise<void> {
  const chain = getLocaleFallbackChain(locale);
  const [meta, customPack, ...dicts] = await Promise.all([
    ensurePdxMetaLoaded(),
    siteId ? getCustomLocPack(siteId, locale) : Promise.resolve(null),
    ...chain.map((loc) => fetchSinglePdxLocale(loc)),
  ]);

  const merged: Record<string, string> = {};
  for (let i = dicts.length - 1; i >= 0; i -= 1) {
    Object.assign(merged, dicts[i]);
  }
  if (customPack && Object.keys(customPack.entries).length > 0) {
    Object.assign(merged, customPack.entries);
  }
  const enIdx = chain.indexOf("en");
  const enDict = enIdx >= 0 ? dicts[enIdx] : pdxLocaleCache.get("en") || {};

  const g = globalThis as Record<string, unknown>;
  const existing = (g.PDX_SCRIPT_LOC as Record<string, unknown> | undefined) || {};
  const isZh = isChineseLocale(locale);

  // Phase A: Chinese locales bind to `.zh` (keeping Chinese sentence frames);
  // English & the other 9 official languages bind their merged `locale -> en` dictionary to `.en`
  // so every entity, modifier, and official tooltip renders in the active language while outer frames stay English.
  g.PDX_SCRIPT_LOC = {
    ...existing,
    ...meta,
    zh: isZh ? merged : (existing.zh as Record<string, string> | undefined) || {},
    en: isZh ? enDict : merged,
    byLocale: {
      ...((existing.byLocale as Record<string, Record<string, string>> | undefined) || {}),
      [locale]: merged,
    },
  };
}

function injectScriptOnce(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-v2-pdx="${src}"]`);
    if (existing) {
      if (existing.getAttribute("data-loaded") === "true") {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error(`Failed to load ${src}`)), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = src;
    script.async = false;
    script.setAttribute("data-v2-pdx", src);
    script.addEventListener("load", () => {
      script.setAttribute("data-loaded", "true");
      resolve();
    });
    script.addEventListener("error", () => reject(new Error(`Failed to load ${src}`)));
    document.head.appendChild(script);
  });
}

function loadStylesheetOnce(href: string): void {
  if (document.querySelector(`link[data-v2-pdx-css="${href}"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.setAttribute("data-v2-pdx-css", href);
  document.head.appendChild(link);
}

/**
 * Syncs minimal read-only bridges required by the 1.x Paradox script interpreter
 * (locale, search index, entity lookup maps) so it resolves entity pills & labels cleanly.
 */
export function syncPdxInterpreterBridge(
  dataset: LoadedDataset | null,
  locale: Locale,
  dataMessages: Record<string, string>,
  siteId?: SiteId,
  uiMessages?: Record<string, string>,
): void {
  const g = globalThis as Record<string, unknown>;
  const resolvedSiteId: SiteId = siteId || dataset?.siteId || "vic3";
  const mergedDataMessages: Record<string, string> = { ...dataMessages };
  // Official Victoria 3 pair-only custom_tooltip fallbacks (no inner effect children to expand)
  const officialPairTooltips: Record<string, { zh: string; en: string }> = {
    dynamite_mountain_construction_tt: {
      zh: "降低你的地区的山地地区特质的地区建造力效率惩罚",
      en: "Reduces the State Construction Efficiency penalty of mountain state traits in your states",
    },
  };
  // Block custom_tooltips whose inner effect blocks contain concrete ideology/entity changes
  // that are richer (or more accurate, e.g. feminism's 3rd ideology_universalist) than the summary text.
  // Marking them in dynamicTooltips makes pdxTranslateCustomTooltip expand all inner blocks faithfully.
  const expandInnerTooltipKeys = [
    "liberal_and_egalitarian_amended_tt",
    "carlist_amended_tt",
    "miguelist_amended_tt",
  ];
  const pdxLocTable = g.PDX_SCRIPT_LOC as
    | {
        zh?: Record<string, string>;
        en?: Record<string, string>;
        dynamicTooltips?: Record<string, boolean>;
      }
    | undefined;
  for (const [k, v] of Object.entries(officialPairTooltips)) {
    if (!mergedDataMessages[k]) {
      mergedDataMessages[k] = locale === "en" ? v.en : v.zh;
    }
    if (pdxLocTable?.zh && !pdxLocTable.zh[k]) pdxLocTable.zh[k] = v.zh;
    if (pdxLocTable?.en && !pdxLocTable.en[k]) pdxLocTable.en[k] = v.en;
  }
  if (pdxLocTable) {
    if (!pdxLocTable.dynamicTooltips) pdxLocTable.dynamicTooltips = {};
    for (const k of expandInnerTooltipKeys) {
      pdxLocTable.dynamicTooltips[k] = true;
    }
  }
  if (dataset?.interestGroups) {
    for (const ig of dataset.interestGroups) {
      for (const fv of ig.potential_flavors || []) {
        if (fv?.key && !mergedDataMessages[fv.key]) {
          const locName = fv.loc?.name ? dataMessages[fv.loc.name] : "";
          if (locName) mergedDataMessages[fv.key] = locName;
        }
      }
    }
  }
  const mergedUiMessages: Record<string, string> = { ...(uiMessages || {}) };
  // Phase A bridge: interpreter checks `localeRuntime.current === "zh-Hans"` to select Chinese vs English outer frames
  g.__v2Locale = locale;
  g.localeRuntime = {
    current: isChineseLocale(locale) ? "zh-Hans" : locale,
    actualLocale: locale,
    dataMessages: mergedDataMessages,
    uiMessages: mergedUiMessages,
  };
  g.t = (key: string, fallback?: string, args?: Record<string, string | number>) => {
    const raw = mergedUiMessages[key] ?? mergedDataMessages[key] ?? fallback ?? key;
    if (!args) return raw;
    return String(raw).replace(/\{(\w+)\}/g, (_, k: string) =>
      args[k] !== undefined ? String(args[k]) : `{${k}}`,
    );
  };
  const resolveInlineLocaleField = (
    row: { id?: string; script_key?: string; key?: string; locales?: Record<string, Record<string, string> | undefined> } | null | undefined,
    prefix: "decision" | "journal" | "event",
    field: string,
    fallback: string,
  ) => {
    const id = row?.id || row?.script_key || row?.key || "";
    if (id) {
      const splitVal = mergedDataMessages[`${prefix}:${id}.${field}`];
      if (splitVal) return splitVal;
    }
    if (locale === "zh-Hans") {
      return row?.locales?.zhHans?.[field] || row?.locales?.en?.[field] || fallback;
    }
    if (locale === "zh-Hant") {
      return row?.locales?.zhHant?.[field] || row?.locales?.zhHans?.[field] || row?.locales?.en?.[field] || fallback;
    }
    return row?.locales?.en?.[field] || fallback;
  };
  g.decisionText = (
    row: { id?: string; script_key?: string; locales?: Record<string, Record<string, string> | undefined> } | null | undefined,
    field = "name",
    fallback = "",
  ) => resolveInlineLocaleField(row, "decision", field, fallback);
  g.journalText = (
    row: { id?: string; script_key?: string; locales?: Record<string, Record<string, string> | undefined> } | null | undefined,
    field = "name",
    fallback = "",
  ) => resolveInlineLocaleField(row, "journal", field, fallback);
  g.eventText = (
    row: {
      id?: string;
      key?: string;
      script_key?: string;
      loc?: Record<string, string | undefined>;
      locales?: Record<string, Record<string, string> | undefined>;
    } | null | undefined,
    field = "title",
    fallback = "",
  ) => {
    const mapped = row?.loc?.[field];
    if (mapped && mergedDataMessages[mapped]) return mergedDataMessages[mapped];
    return resolveInlineLocaleField(row, "event", field, fallback);
  };
  g.__v2SiteId = resolvedSiteId;
  if (dataset?.searchIndex) {
    g.VIC3_SEARCH_INDEX = dataset.searchIndex;
  }
  if (dataset) {
    const lawMap = new Map(dataset.laws.map((item) => [item.key, item]));
    const lawGroupMap = new Map(dataset.lawGroups.map((item) => [item.key, item]));
    const techMap = new Map(dataset.technologies.map((item) => [item.key, item]));
    const igMap = new Map(dataset.interestGroups.map((item) => [item.key, item]));
    const ideoMap = new Map(dataset.ideologies.map((item) => [item.key, item]));
    const igTraitMap = new Map(dataset.interestGroupTraits.map((item) => [item.key, item]));
    const partyMap = new Map(dataset.parties.map((item) => [item.key, item]));
    const cultureMap = new Map(dataset.cultures.map((item) => [item.key, item]));
    const religionMap = new Map(dataset.religions.map((item) => [item.key, item]));
    const buildingMap = new Map(dataset.buildings.map((item) => [item.key, item]));
    const buildingGroupMap = new Map(dataset.buildingGroups.map((item) => [item.key, item]));
    const pmGroupMap = new Map(dataset.productionMethodGroups.map((item) => [item.key, item]));
    const pmMap = new Map(dataset.productionMethods.map((item) => [item.key, item]));
    const goodMap = new Map(dataset.goods.map((item) => [item.key, item]));
    const prestigeGoodMap = new Map(dataset.prestigeGoods.map((item) => [item.key, item]));
    const stateRegionMap = new Map(dataset.stateRegions.map((item) => [item.key, item]));
    const strategicRegionMap = new Map(dataset.strategicRegions.map((item) => [item.key, item]));
    const geographicRegionMap = new Map(dataset.geographicRegions.map((item) => [item.key, item]));
    const companyMap = new Map(dataset.companies.map((item) => [item.key, item]));
    const countryMap = new Map(dataset.countries.map((item) => [item.tag, item]));
    const characterMap = new Map(dataset.characters.map((item) => [item.key, item]));
    const characterTraitMap = new Map(dataset.characterTraits.map((item) => [item.key, item]));
    const combatUnitMap = new Map(dataset.combatUnitTypes.map((item) => [item.key, item]));
    const combatUnitGroupMap = new Map(dataset.combatUnitGroups.map((item) => [item.key, item]));
    const shipTypeMap = new Map(dataset.shipTypes.map((item) => [item.key, item]));
    const shipGroupMap = new Map(dataset.shipGroups.map((item) => [item.key, item]));
    const shipModMap = new Map(dataset.shipModifications.map((item) => [item.key, item]));
    const mobOptionMap = new Map(dataset.mobilizationOptions.map((item) => [item.key, item]));
    const mobGroupMap = new Map(dataset.mobilizationOptionGroups.map((item) => [item.key, item]));
    const eventMap = new Map(
      [...dataset.events, ...dataset.contentEvents]
        .filter((ev) => ev && (ev.key || ev.id))
        .map((ev) => [String(ev.key || ev.id), ev]),
    );

    g.byLaw = lawMap;
    g.lawByKey = lawMap;
    g.byLawGroup = lawGroupMap;
    g.lawGroupByKey = lawGroupMap;
    g.byTechnology = techMap;
    g.technologyByKey = techMap;
    g.byInterestGroup = igMap;
    g.byIdeology = ideoMap;
    g.ideologyByKey = ideoMap;
    g.interestGroupTraitByKey = igTraitMap;
    g.byParty = partyMap;
    g.parties = dataset.parties;
    g.cultureByKey = cultureMap;
    g.byCulture = cultureMap;
    g.religionByKey = religionMap;
    g.buildingRecordByKey = buildingMap;
    g.buildingByKey = buildingMap;
    g.buildingGroupByKey = buildingGroupMap;
    g.productionMethodGroupByKey = pmGroupMap;
    g.productionMethodByKey = pmMap;
    g.goodByKey = goodMap;
    g.goodsByKey = goodMap;
    g.prestigeGoodByKey = prestigeGoodMap;
    g.byStateRegion = stateRegionMap;
    g.byStrategicRegion = strategicRegionMap;
    g.byGeographicRegion = geographicRegionMap;
    g.byCompany = companyMap;
    g.byTag = countryMap;
    g.byCharacter = characterMap;
    g.characterByKey = characterMap;
    g.characterTraits = dataset.characterTraits;
    g.characterTraitByKey = characterTraitMap;
    g.combatUnitByKey = combatUnitMap;
    g.combatUnitGroupByKey = combatUnitGroupMap;
    g.shipTypeByKey = shipTypeMap;
    g.shipGroupByKey = shipGroupMap;
    g.shipModificationByKey = shipModMap;
    g.mobilizationOptionByKey = mobOptionMap;
    g.mobilizationOptionGroupByKey = mobGroupMap;
    g.eventByKey = eventMap;
    g.journalEntries = dataset.journalEntries;
    g.buildings = dataset.buildings;
    g.goods = dataset.goods;
    g.prestigeGoods = dataset.prestigeGoods;
    g.companies = dataset.companies;
    g.stateRegions = dataset.stateRegions;
    g.strategicRegions = dataset.strategicRegions;
    g.geographicRegions = dataset.geographicRegions;
    g.journalEntryGroups = dataset.journalEntryGroups;
    g.decisions = dataset.decisions;
    g.achievements = dataset.achievements;
    g.achievementByKey = new Map(dataset.achievements.map((a) => [a.key, a]));
    if (dataset.popsData) {
      g.popsData = dataset.popsData;
      g.popTypeByKey = new Map((dataset.popsData.popTypes || []).map((p) => [p.key, p]));
    }
  }
  if (typeof g.entityText !== "function") {
    g.entityText = (
      entity: { key?: string; loc?: Record<string, string> } | null,
      field = "name",
      fallback = "",
    ) => {
      const locKey = entity?.loc?.[field];
      const runtime = g.localeRuntime as { dataMessages?: Record<string, string> } | undefined;
      if (locKey && runtime?.dataMessages?.[locKey]) {
        return runtime.dataMessages[locKey];
      }
      return fallback || entity?.key || "";
    };
  }
  g.buildAppUrl = (routePath: string) => {
    const activeLocale = (g.__v2Locale as Locale | undefined) || "zh-Hans";
    const locSeg = localeToSegment(activeLocale);
    const activeSite = (g.__v2SiteId as SiteId | undefined) || "vic3";
    const manifest = getSiteManifest(activeSite);
    const clean = routePath.startsWith("/") ? routePath : `/${routePath}`;
    return manifest.slug ? `/${locSeg}/${manifest.slug}${clean}` : `/${locSeg}${clean}`;
  };

  // Site route / entity linkability guards so RA or region-only sites never emit unreachable links inside scripts
  const activeManifest = getSiteManifest(resolvedSiteId);
  g.siteViewAvailable = (view: string) => {
    const clean = String(view || "").replace(/^\/+/, "");
    return isRouteSupportedBySite(activeManifest, clean ? `/${clean}` : "/");
  };
  g.siteEntityLinkable = (kind: string) => {
    const routeByKind: Record<string, string> = {
      country: "/country",
      stateRegion: "/state-region",
      strategicRegion: "/strategic-region",
      building: "/building",
      good: "/goods",
      goods: "/goods",
      company: "/company",
      law: "/law",
      lawAmendment: "/law/amendments",
      interestGroup: "/interest-group",
      ideology: "/ideology",
      party: "/party",
      technology: "/technology",
      culture: "/culture",
      religion: "/religion",
      journal: "/journal",
      event: "/event",
      decision: "/decision",
      character: "/character",
      characterTrait: "/character/traits",
      combatUnit: "/military/army/units",
      shipType: "/military/navy/ships",
      mobilizationOption: "/military/army/mobilization",
    };
    const targetRoute = routeByKind[kind];
    return targetRoute ? isRouteSupportedBySite(activeManifest, targetRoute) : true;
  };

  // Native entity icon helpers consumed by paradox-script-interpreter.js for 11-color pills
  const escAttr = (val: string) =>
    String(val || "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  g.lawIconHtml = (law: { icon?: string } | null, className = "pdx-ico-img") => {
    const url = lawIconUrl(law?.icon, resolvedSiteId);
    return url
      ? `<img class="${escAttr(className)}" src="${escAttr(url)}" alt="" aria-hidden="true" onerror="this.remove()">`
      : "";
  };

  g.technologyIconHtml = (tech: { icon?: { site_path?: string; source?: string } | string } | null, className = "pdx-ico-img") => {
    const rawIcon =
      typeof tech?.icon === "string"
        ? tech.icon
        : tech?.icon?.site_path || tech?.icon?.source || "";
    const base = fileBaseName(rawIcon).replace(/\.(dds|png|tga|webp)$/i, "");
    if (!base) return "";
    const encodedWebp = encodeURIComponent(`${base}.webp`);
    const prefix =
      resolvedSiteId === "victorian-century"
        ? "/vc"
        : resolvedSiteId === "realism-ai"
          ? "/ra"
          : "";
    const fallbackAttr = prefix
      ? `if(!this.dataset.fb1){this.dataset.fb1='1';this.src='/assets/technologies/${encodedWebp}';}else{this.remove();}`
      : "this.remove()";
    return `<img class="${escAttr(className)}" src="${prefix}/assets/technologies/${encodedWebp}" alt="" aria-hidden="true" onerror="${fallbackAttr}">`;
  };

  g.interestGroupIconHtml = (ig: { texture?: string } | null, className = "pdx-ico-img") => {
    const raw = fileBaseName(ig?.texture);
    if (!raw) return "";
    const webp = raw.replace(/\.(dds|png|tga|webp)$/i, ".webp");
    return `<img class="${escAttr(className)}" src="/assets/interest-groups/${encodeURIComponent(webp)}" alt="" aria-hidden="true" onerror="this.remove()">`;
  };

  g.ideologyIconHtml = (ideo: { icon?: string } | null, className = "pdx-ico-img") => {
    const raw = fileBaseName(ideo?.icon);
    const file = raw ? raw.replace(/\.(dds|png|tga|webp)$/i, ".png") : "no_ideology.png";
    const encodedFile = encodeURIComponent(file);
    const prefix =
      resolvedSiteId === "victorian-century"
        ? "/vc/assets/ideologies/"
        : resolvedSiteId === "realism-ai"
          ? "/ra/assets/ideologies/"
          : "/assets/ideologies/";
    return `<img class="${escAttr(className)}" src="${prefix}${encodedFile}" alt="" aria-hidden="true" onerror="if(!this.dataset.fb1){this.dataset.fb1='1';this.src='/assets/ideologies/${encodedFile}';}else if(!this.dataset.fb2){this.dataset.fb2='1';this.src='/assets/ideologies/no_ideology.png';}else{this.remove();}">`;
  };

  g.companyIconPath = (icon: { site_path?: string; source?: string } | string | null) => {
    if (!icon) return "";
    const prefix =
      resolvedSiteId === "victorian-century"
        ? "vc/"
        : resolvedSiteId === "realism-ai"
          ? "ra/"
          : "";
    if (typeof icon === "object" && icon.site_path) {
      const clean = icon.site_path
        .replace(/^\/+/, "")
        .replace(/^((?:vc\/|ra\/)?assets\/companies\/.+)\.webp$/i, "$1.png");
      if (/^(?:vc|ra)\//i.test(clean)) return clean;
      return clean.startsWith("assets/") ? `${prefix}${clean}` : clean;
    }
    const raw = typeof icon === "string" ? icon : icon.source || "";
    const base = fileBaseName(raw).replace(/\.(dds|png|tga|webp)$/i, "");
    return base ? `${prefix}assets/companies/${encodeURIComponent(base)}.png` : "";
  };
}

/**
 * Lazy-loads the Paradox script interpreter engine + ONLY the active locale's split
 * `pdx-loc.<lang>.json` (never the legacy 2.46 MB monolithic localization bundle).
 */
export async function loadPdxInterpreter(
  locale: Locale = "zh-Hans",
  siteId?: SiteId,
): Promise<PdxInterpreterRuntime> {
  const locPromise = ensurePdxLocaleLoaded(locale, siteId);

  if (!coreScriptsPromise) {
    coreScriptsPromise = (async () => {
      await Promise.all([
        injectScriptOnce("/app/paradox-script-modifier-icons.js"),
        locPromise,
      ]);
      await injectScriptOnce("/app/paradox-script-interpreter.js");

      const g = globalThis as Record<string, unknown>;
      const renderParadoxConditionCardHtml = g.renderParadoxConditionCardHtml as
        | PdxInterpreterRuntime["renderParadoxConditionCardHtml"]
        | undefined;
      const renderParadoxWeightBlockHtml = g.renderParadoxWeightBlockHtml as
        | PdxInterpreterRuntime["renderParadoxWeightBlockHtml"]
        | undefined;
      const interpretParadoxScriptHtml = g.interpretParadoxScriptHtml as
        | PdxInterpreterRuntime["interpretParadoxScriptHtml"]
        | undefined;

      const renderJournalInterpreterHtml = g.renderJournalInterpreterHtml as
        | PdxInterpreterRuntime["renderJournalInterpreterHtml"]
        | undefined;
      const renderEventInterpreterHtml = g.renderEventInterpreterHtml as
        | PdxInterpreterRuntime["renderEventInterpreterHtml"]
        | undefined;
      const renderEventOptionInterpreterHtml = g.renderEventOptionInterpreterHtml as
        | PdxInterpreterRuntime["renderEventOptionInterpreterHtml"]
        | undefined;
      const renderDecisionInterpreterHtml = g.renderDecisionInterpreterHtml as
        | PdxInterpreterRuntime["renderDecisionInterpreterHtml"]
        | undefined;
      const renderAchievementInterpreterHtml = g.renderAchievementInterpreterHtml as
        | PdxInterpreterRuntime["renderAchievementInterpreterHtml"]
        | undefined;
      const renderAchievementRichTextHtml = g.renderAchievementRichTextHtml as
        | PdxInterpreterRuntime["renderAchievementRichTextHtml"]
        | undefined;
      const renderPopQualificationsInterpreterHtml = g.renderPopQualificationsInterpreterHtml as
        | PdxInterpreterRuntime["renderPopQualificationsInterpreterHtml"]
        | undefined;

      if (!renderParadoxConditionCardHtml || !interpretParadoxScriptHtml) {
        throw new Error("Paradox script interpreter functions were not registered on globalThis.");
      }

      return {
        renderParadoxConditionCardHtml,
        renderParadoxWeightBlockHtml,
        interpretParadoxScriptHtml,
        renderJournalInterpreterHtml,
        renderEventInterpreterHtml,
        renderEventOptionInterpreterHtml,
        renderDecisionInterpreterHtml,
        renderAchievementInterpreterHtml,
        renderAchievementRichTextHtml,
        renderPopQualificationsInterpreterHtml,
      };
    })();
    coreScriptsPromise.catch(() => {
      coreScriptsPromise = null;
    });
  }

  const [runtime] = await Promise.all([coreScriptsPromise, locPromise]);
  return runtime;
}

export { loadStylesheetOnce };
