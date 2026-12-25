import {
  applyCustomLocOverlay,
  applyCustomLocToSearchIndex,
  getCustomLocPack,
} from "./custom-loc-store";
import { registerActiveUiMessages } from "./i18n";
import { getLocaleMergeOrder } from "./locales-config";
import { getSiteManifest } from "./site-manifest";
import type {
  AnnouncementItem,
  CharacterPortraitEntry,
  CharacterRefs,
  ContentByCountryBucket,
  CountryFlagEntry,
  DataIndex,
  LoadedDataset,
  Locale,
  MapDataPayload,
  MilitaryExtendedData,
  NamePoolDictionary,
  NeedsDataPayload,
  NewsItem,
  PopsDataPayload,
  SearchIndex,
  SiteId,
  VanillaRegionBaselineEntry,
  VectorMapTopology,
  VersionConfig,
} from "./types";

interface SandboxedWindow {
  VIC3_VERSION_CONFIG?: VersionConfig;
  VIC3_DATA_INDEX?: DataIndex;
  VIC3_DATA_CHUNK?: Record<string, unknown>;
  VIC3_SEARCH_INDEX?: SearchIndex;
  VIC3_MAP_DATA?: MapDataPayload;
  VIC3_VANILLA_REGIONS?: Record<string, VanillaRegionBaselineEntry>;
  VIC3_COUNTRY_FLAGS?: Record<string, CountryFlagEntry>;
  VIC3_VERSION_COUNTRY_FLAGS?: Record<string, CountryFlagEntry>;
  VIC3_LOCALE_CHUNKS?: Record<string, { locale?: string; messages?: Record<string, string> }>;
  VICDATA_UI_LOCALES?: Record<string, { locale?: string; messages?: Record<string, string> }>;
  VICDATA_ANNOUNCEMENTS?: AnnouncementItem[];
  VIC3_NEWS_DATA?: NewsItem[];
  [key: string]: unknown;
}

const scriptSandboxCache = new Map<string, Promise<SandboxedWindow>>();
const versionConfigCache = new Map<string, Promise<VersionConfig | null>>();
const dataIndexCache = new Map<string, Promise<DataIndex | null>>();
const mapDataCache = new Map<string, Promise<MapDataPayload | null>>();
const vectorMapCache = new Map<string, Promise<VectorMapTopology | null>>();
const vanillaBaselineCache = new Map<string, Promise<Record<string, VanillaRegionBaselineEntry> | null>>();
const countryFlagsCache = new Map<string, Promise<Record<string, CountryFlagEntry>>>();
const datasetCache = new Map<string, LoadedDataset>();
const datasetInitCache = new Map<string, Promise<LoadedDataset>>();
const inFlightChunkLoads = new Map<string, Promise<void>>();
const localeMessagesCache = new Map<string, Record<string, string>>();
const inFlightLocaleLoads = new Map<string, Promise<Record<string, string>>>();

function joinUrlPath(base: string, rel: string): string {
  const cleanRel = rel.replace(/^\/+/, "");
  const cleanBase = base.replace(/^\/+|\/+$/g, "");
  if (!cleanBase || cleanBase === ".") return `/${cleanRel}`;
  return `/${cleanBase}/${cleanRel}`;
}

/**
 * Evaluates a legacy `window.VIC3_* = ...` script inside an isolated object sandbox.
 * Eliminates the 1.x global single-slot `window.VIC3_DATA_CHUNK` race condition
 * while maintaining 100% compatibility with 1.15.0–1.15.3 snapshots and all subsites.
 */
async function fetchLegacyScriptSandbox(url: string): Promise<SandboxedWindow> {
  const cached = scriptSandboxCache.get(url);
  if (cached) return cached;

  const promise = (async () => {
    const res = await fetch(url, { cache: "default" });
    if (!res.ok) {
      throw new Error(`Failed to fetch legacy script ${url}: HTTP ${res.status}`);
    }
    const source = await res.text();
    const sandbox: SandboxedWindow = {};
    // Bind both window and globalThis references used by legacy chunk files
    const evaluator = new Function("window", "self", source);
    evaluator(sandbox, sandbox);
    return sandbox;
  })();

  scriptSandboxCache.set(url, promise);
  promise.catch(() => {
    scriptSandboxCache.delete(url);
  });
  return promise;
}

export const SITE_RELEASE_TOKEN = "site-2.0.005";

function appendVersionQuery(url: string, token: string = SITE_RELEASE_TOKEN): string {
  if (!url) return url;
  if (url.includes("?")) return url;
  return `${url}?v=${encodeURIComponent(token)}`;
}

export async function loadVersionConfig(): Promise<VersionConfig> {
  const key = "root";
  let pending = versionConfigCache.get(key);
  if (!pending) {
    pending = fetchLegacyScriptSandbox(`/versions.js?v=${SITE_RELEASE_TOKEN}`)
      .then((box) => {
        const cfg = box.VIC3_VERSION_CONFIG ?? null;
        if (!cfg) versionConfigCache.delete(key);
        return cfg;
      })
      .catch(() => {
        versionConfigCache.delete(key);
        return null;
      });
    versionConfigCache.set(key, pending);
  }
  const config = await pending;
  if (config) return config;
  return {
    site_title: "Vic3database",
    default_version: "1.15.3",
    versions: [
      {
        version: "1.15.3",
        label: "1.15.3",
        data_index: "versions/1.15.3/data-index.js",
      },
    ],
  };
}

export function resolveDataRoot(siteId: SiteId, version: string): string {
  const manifest = getSiteManifest(siteId);
  if (manifest.data.supportsVersionSwitch) {
    return `versions/${version}`;
  }
  return manifest.data.dataRoot;
}

export async function loadDataIndex(siteId: SiteId, version: string): Promise<DataIndex | null> {
  const cacheKey = `${siteId}:${version}`;
  let pending = dataIndexCache.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      const manifest = getSiteManifest(siteId);
      let rawUrl: string;
      if (manifest.data.supportsVersionSwitch) {
        const verCfg = await loadVersionConfig();
        const verEntry = verCfg.versions?.find((v) => v.version === version);
        rawUrl = verEntry?.data_index
          ? joinUrlPath(".", verEntry.data_index)
          : joinUrlPath(`versions/${version}`, "data-index.js");
      } else {
        const root = resolveDataRoot(siteId, version);
        rawUrl = joinUrlPath(root, "data-index.js");
      }
      const url = appendVersionQuery(rawUrl, SITE_RELEASE_TOKEN);
      try {
        const box = await fetchLegacyScriptSandbox(url);
        const idx = box.VIC3_DATA_INDEX ?? null;
        if (!idx) dataIndexCache.delete(cacheKey);
        return idx;
      } catch {
        dataIndexCache.delete(cacheKey);
        return null;
      }
    })();
    dataIndexCache.set(cacheKey, pending);
  }
  return pending;
}

function createEmptyDataset(siteId: SiteId, version: string, index: DataIndex | null): LoadedDataset {
  return {
    siteId,
    version,
    index,
    searchIndex: null,
    loadedChunks: new Set<string>(),
    laws: [],
    lawGroups: [],
    lawAmendments: [],
    ideologies: [],
    interestGroups: [],
    interestGroupTraits: [],
    buildings: [],
    buildingGroups: [],
    productionMethodGroups: [],
    productionMethods: [],
    goods: [],
    prestigeGoods: [],
    needsData: null,
    stateRegions: [],
    strategicRegions: [],
    geographicRegions: [],
    companies: [],
    companyCharterTypes: [],
    technologies: [],
    technologyEras: [],
    countries: [],
    cultures: [],
    cultureTraits: [],
    cultureTraitGroups: [],
    religions: [],
    parties: [],
    journalEntries: [],
    journalEntryGroups: [],
    events: [],
    contentEvents: [],
    eventGroups: [],
    decisions: [],
    contentByCountry: {},
    characters: [],
    characterTraits: [],
    characterRefs: null,
    characterPortraits: {},
    namePools: [],
    namePoolDictionary: null,
    combatUnitGroups: [],
    combatUnitTypes: [],
    shipGroups: [],
    shipTypes: [],
    shipModificationSlots: [],
    shipModifications: [],
    mobilizationOptionGroups: [],
    mobilizationOptions: [],
    militaryExtended: null,
    achievements: [],
    popsData: null,
  };
}

export async function getOrInitDataset(siteId: SiteId, version: string): Promise<LoadedDataset> {
  const cacheKey = `${siteId}:${version}`;
  const existing = datasetCache.get(cacheKey);
  if (existing) return existing;
  let pending = datasetInitCache.get(cacheKey);
  if (!pending) {
    pending = loadDataIndex(siteId, version).then((index) => {
      const raced = datasetCache.get(cacheKey);
      if (raced) return raced;
      const created = createEmptyDataset(siteId, version, index);
      if (index) {
        datasetCache.set(cacheKey, created);
      }
      return created;
    });
    datasetInitCache.set(cacheKey, pending);
    pending.finally(() => datasetInitCache.delete(cacheKey));
  }
  return pending;
}

function mergeChunkPayload(dataset: LoadedDataset, payload: Record<string, unknown>): void {
  const arrayFields = [
    "laws",
    "lawGroups",
    "lawAmendments",
    "ideologies",
    "interestGroups",
    "interestGroupTraits",
    "buildings",
    "buildingGroups",
    "productionMethodGroups",
    "productionMethods",
    "goods",
    "prestigeGoods",
    "stateRegions",
    "strategicRegions",
    "geographicRegions",
    "companies",
    "companyCharterTypes",
    "technologies",
    "technologyEras",
    "countries",
    "cultures",
    "cultureTraits",
    "cultureTraitGroups",
    "religions",
    "parties",
    "journalEntries",
    "journalEntryGroups",
    "events",
    "contentEvents",
    "eventGroups",
    "decisions",
    "characters",
    "characterTraits",
    "namePools",
    "combatUnitGroups",
    "combatUnitTypes",
    "shipGroups",
    "shipTypes",
    "shipModificationSlots",
    "shipModifications",
    "mobilizationOptionGroups",
    "mobilizationOptions",
    "achievements",
  ] as const;

  for (const field of arrayFields) {
    const value = payload[field];
    if (Array.isArray(value)) {
      const target = dataset[field] as unknown[];
      // Multi-file chunks (like data-countries-1..4) append; single-file chunks overwrite cleanly.
      if (target.length === 0) {
        (dataset[field] as unknown[]) = value;
      } else {
        (dataset[field] as unknown[]) = target.concat(value);
      }
    }
  }

  // Legacy snapshot compatibility: some older exports use `historicalCharacters` instead of `characters`
  if (Array.isArray(payload.historicalCharacters) && dataset.characters.length === 0) {
    dataset.characters = payload.historicalCharacters as LoadedDataset["characters"];
  }

  if (payload.contentByCountry && typeof payload.contentByCountry === "object") {
    dataset.contentByCountry = {
      ...dataset.contentByCountry,
      ...(payload.contentByCountry as Record<string, ContentByCountryBucket>),
    };
  }

  if (payload.needsData && typeof payload.needsData === "object") {
    dataset.needsData = payload.needsData as NeedsDataPayload;
  }

  if (payload.characterRefs && typeof payload.characterRefs === "object") {
    dataset.characterRefs = payload.characterRefs as CharacterRefs;
  }

  if (payload.characterPortraits && typeof payload.characterPortraits === "object") {
    dataset.characterPortraits = {
      ...dataset.characterPortraits,
      ...(payload.characterPortraits as Record<string, CharacterPortraitEntry | string>),
    };
  }

  if (payload.namePoolDictionary && typeof payload.namePoolDictionary === "object") {
    dataset.namePoolDictionary = payload.namePoolDictionary as NamePoolDictionary;
  }

  if (payload.popsData && typeof payload.popsData === "object") {
    dataset.popsData = payload.popsData as PopsDataPayload;
  }

  if (payload.militaryExtended && typeof payload.militaryExtended === "object") {
    dataset.militaryExtended = payload.militaryExtended as MilitaryExtendedData;
  }
}

/**
 * Concurrently loads all requested data chunks AND their corresponding locale chunks
 * for the exact (siteId, version, locale) tuple.
 */
export async function ensureDataChunks(
  siteId: SiteId,
  version: string,
  chunkNames: string[],
  locale: Locale,
): Promise<{ dataset: LoadedDataset; messages: Record<string, string> }> {
  const dataset = await getOrInitDataset(siteId, version);
  const index = dataset.index;
  const dataRoot = resolveDataRoot(siteId, version);

  const dataTasks = chunkNames.map(async (chunkName) => {
    if (dataset.loadedChunks.has(chunkName)) return;
    const spec = index?.chunks?.[chunkName];
    if (!spec || !Array.isArray(spec.files) || spec.files.length === 0) return;

    const flightKey = `data:${siteId}:${version}:${chunkName}`;
    let pending = inFlightChunkLoads.get(flightKey);
    if (!pending) {
      pending = (async () => {
        // Fetch all files in this chunk concurrently, then merge in deterministic order
        const chunkToken = index?.meta?.generated_at || SITE_RELEASE_TOKEN;
        const boxes = await Promise.all(
          spec.files.map((file) =>
            fetchLegacyScriptSandbox(appendVersionQuery(joinUrlPath(dataRoot, file), chunkToken)),
          ),
        );
        for (const box of boxes) {
          if (box.VIC3_DATA_CHUNK && typeof box.VIC3_DATA_CHUNK === "object") {
            mergeChunkPayload(dataset, box.VIC3_DATA_CHUNK);
          }
        }
        dataset.loadedChunks.add(chunkName);
      })();
      inFlightChunkLoads.set(flightKey, pending);
      pending.finally(() => inFlightChunkLoads.delete(flightKey));
    }
    await pending;
  });

  const localeTask = ensureLocaleChunks(siteId, version, chunkNames, locale);

  const [, messages] = await Promise.all([Promise.all(dataTasks), localeTask]);
  return { dataset, messages };
}

async function ensureSingleLocaleChunks(
  siteId: SiteId,
  version: string,
  chunkNames: string[],
  locale: Locale,
): Promise<Record<string, string>> {
  const dataset = await getOrInitDataset(siteId, version);
  const index = dataset.index;
  const dataRoot = resolveDataRoot(siteId, version);
  const bucketKey = `${siteId}:${version}:raw:${locale}`;

  let bucket = localeMessagesCache.get(bucketKey);
  if (!bucket) {
    bucket = {};
    localeMessagesCache.set(bucketKey, bucket);
  }

  const localeMap = index?.locales?.chunks?.[locale] || {};
  const tasks: Array<Promise<void>> = [];

  for (const chunkName of chunkNames) {
    const files = localeMap[chunkName]?.files || [];
    for (const fileSpec of files) {
      const flightKey = `loc:${bucketKey}:${fileSpec.path}`;
      if (localeMessagesCache.get(`${flightKey}:done`)) continue;

      let pending = inFlightLocaleLoads.get(flightKey);
      if (!pending) {
        pending = (async () => {
          try {
            const locToken = fileSpec.sha256 ? fileSpec.sha256.slice(0, 12) : SITE_RELEASE_TOKEN;
            const box = await fetchLegacyScriptSandbox(
              appendVersionQuery(joinUrlPath(dataRoot, fileSpec.path), locToken),
            );
            const chunks = box.VIC3_LOCALE_CHUNKS || {};
            const merged: Record<string, string> = {};
            for (const entry of Object.values(chunks)) {
              if (entry?.messages) {
                Object.assign(merged, entry.messages);
              }
            }
            Object.assign(bucket!, merged);
            localeMessagesCache.set(`${flightKey}:done`, { ok: "1" });
            return merged;
          } catch {
            return {};
          }
        })();
        inFlightLocaleLoads.set(flightKey, pending);
        pending.finally(() => inFlightLocaleLoads.delete(flightKey));
      }
      tasks.push(pending.then(() => undefined));
    }
  }

  await Promise.all(tasks);
  return { ...bucket };
}

/**
 * Version-scoped locale chunk loader with fallback-chain layering.
 * Only fetches the active locale plus its fallback chain (e.g. `ja` -> `en` + `ja`;
 * `zh-Hant` -> `en` + `zh-Hans` + `zh-Hant`; `en` -> `en`), never unconditionally
 * pre-fetching `zh-Hans` for non-Chinese users.
 */
export async function ensureLocaleChunks(
  siteId: SiteId,
  version: string,
  chunkNames: string[],
  locale: Locale,
): Promise<Record<string, string>> {
  const mergeOrder = getLocaleMergeOrder(locale);
  const [layers, customPack] = await Promise.all([
    Promise.all(
      mergeOrder.map((candidate) => ensureSingleLocaleChunks(siteId, version, chunkNames, candidate)),
    ),
    getCustomLocPack(siteId, locale),
  ]);
  const merged: Record<string, string> = {};
  for (const layer of layers) {
    Object.assign(merged, layer);
  }
  if (customPack && Object.keys(customPack.entries).length > 0) {
    return applyCustomLocOverlay(merged, customPack.entries);
  }
  return merged;
}

async function loadSingleUiLocaleMessages(siteId: SiteId, locale: Locale): Promise<Record<string, string>> {
  const manifest = getSiteManifest(siteId);
  const cacheKey = `ui-raw:${siteId}:${locale}`;
  const cached = localeMessagesCache.get(cacheKey);
  if (cached) return cached;

  let baseOk = false;
  const basePromise = fetchLegacyScriptSandbox(
    appendVersionQuery(`/locales/ui.${locale}.js`, SITE_RELEASE_TOKEN),
  )
    .then((box) => {
      baseOk = true;
      return box.VICDATA_UI_LOCALES?.[locale]?.messages ?? {};
    })
    .catch(() => ({} as Record<string, string>));

  const allowedSubsiteLocales = manifest.data.uiLocales;
  const shouldLoadSubsiteUi =
    manifest.data.localeRoot !== "locales" &&
    (!allowedSubsiteLocales || allowedSubsiteLocales.includes(locale));

  const subsitePromise = shouldLoadSubsiteUi
    ? fetchLegacyScriptSandbox(
        appendVersionQuery(joinUrlPath(manifest.data.localeRoot, `ui.${locale}.js`), SITE_RELEASE_TOKEN),
      )
        .then((box) => box.VICDATA_UI_LOCALES?.[locale]?.messages ?? {})
        .catch(() => ({} as Record<string, string>))
    : Promise.resolve({} as Record<string, string>);

  const [baseMsgs, subsiteMsgs] = await Promise.all([basePromise, subsitePromise]);
  const merged = { ...baseMsgs, ...subsiteMsgs };
  if (baseOk || Object.keys(merged).length > 0) {
    localeMessagesCache.set(cacheKey, merged);
  }
  return merged;
}

export async function loadUiLocaleMessages(siteId: SiteId, locale: Locale): Promise<Record<string, string>> {
  const cacheKey = `ui:${siteId}:${locale}`;
  const cached = localeMessagesCache.get(cacheKey);
  if (cached) return cached;

  const mergeOrder = getLocaleMergeOrder(locale);
  const layers = await Promise.all(
    mergeOrder.map(async (candidate) => {
      const msgs = await loadSingleUiLocaleMessages(siteId, candidate);
      registerActiveUiMessages(candidate, msgs);
      return msgs;
    }),
  );
  const merged: Record<string, string> = {};
  for (const layer of layers) {
    Object.assign(merged, layer);
  }
  registerActiveUiMessages(locale, merged);
  if (Object.keys(merged).length > 0) {
    localeMessagesCache.set(cacheKey, merged);
  }
  return merged;
}

const searchIndexByLocaleCache = new Map<string, SearchIndex>();

export async function loadSearchIndex(
  siteId: SiteId,
  version: string,
  locale: Locale = "zh-Hans",
): Promise<SearchIndex | null> {
  const cacheKey = `${siteId}:${version}:${locale}`;
  let baseIndex = searchIndexByLocaleCache.get(cacheKey) ?? null;

  if (!baseIndex) {
    const dataset = await getOrInitDataset(siteId, version);
    const dataRoot = resolveDataRoot(siteId, version);
    const byLocaleEntry = dataset.index?.search_index?.by_locale?.[locale];
    const byLocalePath = byLocaleEntry?.path;
    const fallbackPath = dataset.index?.search_index?.path || "search-index.js";
    const fallbackSha = dataset.index?.search_index?.sha256;

    // Prefer per-locale split search index when available; fall back cleanly to legacy combined index
    const candidates = byLocalePath
      ? [
          { path: byLocalePath, token: byLocaleEntry?.sha256?.slice(0, 12) || SITE_RELEASE_TOKEN },
          { path: fallbackPath, token: fallbackSha?.slice(0, 12) || SITE_RELEASE_TOKEN },
        ]
      : [{ path: fallbackPath, token: fallbackSha?.slice(0, 12) || SITE_RELEASE_TOKEN }];

    for (const cand of candidates) {
      try {
        const box = await fetchLegacyScriptSandbox(
          appendVersionQuery(joinUrlPath(dataRoot, cand.path), cand.token),
        );
        if (box.VIC3_SEARCH_INDEX) {
          baseIndex = box.VIC3_SEARCH_INDEX;
          searchIndexByLocaleCache.set(cacheKey, baseIndex);
          break;
        }
      } catch {
        // Try next candidate
      }
    }
  }

  if (!baseIndex) return null;
  const dataset = await getOrInitDataset(siteId, version);
  const customPack = await getCustomLocPack(siteId, locale);
  const resolved =
    customPack && Object.keys(customPack.entries).length > 0
      ? applyCustomLocToSearchIndex(baseIndex, locale, customPack.entries)
      : baseIndex;
  dataset.searchIndex = resolved;
  return resolved;
}

export async function loadAnnouncements(siteId?: SiteId): Promise<AnnouncementItem[]> {
  if (siteId === "victorian-century") {
    try {
      const vcBox = await fetchLegacyScriptSandbox(`/vc/announcement-data.js?v=${SITE_RELEASE_TOKEN}`);
      if (Array.isArray(vcBox.VICDATA_ANNOUNCEMENTS) && vcBox.VICDATA_ANNOUNCEMENTS.length > 0) {
        return vcBox.VICDATA_ANNOUNCEMENTS;
      }
    } catch {
      // Fallback to root announcements
    }
  }
  try {
    const box = await fetchLegacyScriptSandbox(`/announcement-data.js?v=${SITE_RELEASE_TOKEN}`);
    return Array.isArray(box.VICDATA_ANNOUNCEMENTS) ? box.VICDATA_ANNOUNCEMENTS : [];
  } catch {
    return [];
  }
}

export async function loadNews(siteId?: SiteId): Promise<NewsItem[]> {
  if (siteId === "victorian-century") {
    try {
      const vcBox = await fetchLegacyScriptSandbox(`/vc/news-data.js?v=${SITE_RELEASE_TOKEN}`);
      if (Array.isArray(vcBox.VIC3_NEWS_DATA) && vcBox.VIC3_NEWS_DATA.length > 0) {
        return vcBox.VIC3_NEWS_DATA;
      }
    } catch {
      // Fallback to root news
    }
  }
  try {
    const box = await fetchLegacyScriptSandbox(`/news-data.js?v=${SITE_RELEASE_TOKEN}`);
    return Array.isArray(box.VIC3_NEWS_DATA) ? box.VIC3_NEWS_DATA : [];
  } catch {
    return [];
  }
}

export async function loadMapData(siteId: SiteId, version: string): Promise<MapDataPayload | null> {
  const cacheKey = `${siteId}:${version}`;
  let pending = mapDataCache.get(cacheKey);
  if (!pending) {
    const dataRoot = resolveDataRoot(siteId, version);
    const url = appendVersionQuery(joinUrlPath(dataRoot, "map-data.js"), SITE_RELEASE_TOKEN);
    pending = fetchLegacyScriptSandbox(url)
      .then((box) => box.VIC3_MAP_DATA ?? null)
      .catch(async () => {
        // Fallback to vanilla version map-data if a subsite omits its own copy
        if (siteId !== "vic3") {
          const fallbackUrl = appendVersionQuery(
            joinUrlPath(`versions/${version}`, "map-data.js"),
            SITE_RELEASE_TOKEN,
          );
          return fetchLegacyScriptSandbox(fallbackUrl)
            .then((box) => box.VIC3_MAP_DATA ?? null)
            .catch(() => null);
        }
        return null;
      })
      .then((payload) => {
        if (!payload) mapDataCache.delete(cacheKey);
        return payload;
      });
    mapDataCache.set(cacheKey, pending);
  }
  return pending;
}

export async function loadVectorMapTopology(
  siteId: SiteId,
  _version: string,
): Promise<VectorMapTopology | null> {
  const fileName = siteId === "victorian-century" ? "vc.json" : "vic3-1.15.3.json";
  let pending = vectorMapCache.get(fileName);
  if (!pending) {
    pending = fetch(appendVersionQuery(`/map-vector/${fileName}`, SITE_RELEASE_TOKEN), { cache: "default" })
      .then((res) => (res.ok ? (res.json() as Promise<VectorMapTopology>) : null))
      .catch(() => null)
      .then((topo) => {
        if (!topo) vectorMapCache.delete(fileName);
        return topo;
      });
    vectorMapCache.set(fileName, pending);
  }
  return pending;
}

export async function loadVanillaRegionsBaseline(
  siteId: SiteId,
): Promise<Record<string, VanillaRegionBaselineEntry> | null> {
  const manifest = getSiteManifest(siteId);
  if (!manifest.data.hasVanillaBaseline) return null;
  let pending = vanillaBaselineCache.get(siteId);
  if (!pending) {
    const url = appendVersionQuery(
      joinUrlPath(manifest.data.dataRoot, "data-regions-vanilla.js"),
      SITE_RELEASE_TOKEN,
    );
    pending = fetchLegacyScriptSandbox(url)
      .then((box) => box.VIC3_VANILLA_REGIONS ?? null)
      .catch(() => null)
      .then((baseline) => {
        if (!baseline) vanillaBaselineCache.delete(siteId);
        return baseline;
      });
    vanillaBaselineCache.set(siteId, pending);
  }
  return pending;
}

function normalizeFlagMap(
  raw: Record<string, CountryFlagEntry> | undefined,
  assetPrefix: string,
): Record<string, CountryFlagEntry> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, CountryFlagEntry> = {};
  for (const [tag, entry] of Object.entries(raw)) {
    if (!entry || !Array.isArray(entry.variants)) continue;
    out[tag] = {
      ...entry,
      variants: entry.variants.map((v) => {
        const img = String(v.image || "");
        const resolved = !img
          ? ""
          : /^(?:https?:|data:|\/)/i.test(img)
            ? img
            : assetPrefix
              ? `/${assetPrefix}/${img.replace(/^\.?\//, "")}`
              : `/${img.replace(/^\.?\//, "")}`;
        return { ...v, image: resolved };
      }),
    };
  }
  return out;
}

export async function loadCountryFlags(
  siteId: SiteId,
  version: string,
  versionConfig?: VersionConfig | null,
): Promise<Record<string, CountryFlagEntry>> {
  const cacheKey = `${siteId}:${version}`;
  let pending = countryFlagsCache.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      const manifest = getSiteManifest(siteId);
      const basePromise = fetchLegacyScriptSandbox(
        appendVersionQuery("/assets/flags/country-flags.js", SITE_RELEASE_TOKEN),
      )
        .then((box) => normalizeFlagMap(box.VIC3_COUNTRY_FLAGS, ""))
        .catch(() => ({} as Record<string, CountryFlagEntry>));

      if (siteId === "victorian-century") {
        const vcPromise = fetchLegacyScriptSandbox(
          appendVersionQuery("/vc/assets/flags/country-flags.js", SITE_RELEASE_TOKEN),
        )
          .then((box) => normalizeFlagMap(box.VIC3_COUNTRY_FLAGS, "vc"))
          .catch(() => ({} as Record<string, CountryFlagEntry>));
        const [baseFlags, vcFlags] = await Promise.all([basePromise, vcPromise]);
        const merged = { ...baseFlags, ...vcFlags };
        if (Object.keys(merged).length === 0) countryFlagsCache.delete(cacheKey);
        return merged;
      }

      if (manifest.data.supportsVersionSwitch) {
        const verEntry = versionConfig?.versions?.find((v) => v.version === version);
        const relFlagPath = verEntry?.country_flags || `versions/${version}/country-flags.js`;
        const verPromise = fetchLegacyScriptSandbox(
          appendVersionQuery(joinUrlPath(".", relFlagPath), SITE_RELEASE_TOKEN),
        )
          .then((box) => normalizeFlagMap(box.VIC3_VERSION_COUNTRY_FLAGS || box.VIC3_COUNTRY_FLAGS, ""))
          .catch(() => ({} as Record<string, CountryFlagEntry>));
        const [baseFlags, verFlags] = await Promise.all([basePromise, verPromise]);
        const merged = { ...baseFlags, ...verFlags };
        if (Object.keys(merged).length === 0) countryFlagsCache.delete(cacheKey);
        return merged;
      }

      const resolvedBase = await basePromise;
      if (Object.keys(resolvedBase).length === 0) countryFlagsCache.delete(cacheKey);
      return resolvedBase;
    })();
    countryFlagsCache.set(cacheKey, pending);
  }
  return pending;
}

export function clearLoaderCachesForTests(): void {
  scriptSandboxCache.clear();
  versionConfigCache.clear();
  dataIndexCache.clear();
  mapDataCache.clear();
  vectorMapCache.clear();
  vanillaBaselineCache.clear();
  countryFlagsCache.clear();
  datasetCache.clear();
  datasetInitCache.clear();
  inFlightChunkLoads.clear();
  localeMessagesCache.clear();
  inFlightLocaleLoads.clear();
  searchIndexByLocaleCache.clear();
}
