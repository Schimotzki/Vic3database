import type { Locale, SearchIndex, SiteId } from "./types";

export interface CustomLocPackMeta {
  id: string;
  siteId: SiteId;
  locale: Locale;
  sourceName: string;
  detectedHeaderLang: string;
  fileCount: number;
  entryCount: number;
  sizeBytes: number;
  updatedAt: number;
}

export interface CustomLocPackRecord extends CustomLocPackMeta {
  entries: Record<string, string>;
}

const DB_NAME = "vic3db_custom_loc_v1";
const DB_VERSION = 1;
const STORE_NAME = "packs";
const BANNER_DISMISS_KEY = "vic3db_mod_loc_banner_dismissed_v1";

/** Mod subsites natively carry Simplified/Traditional Chinese + English; other 9 languages inherit vanilla + optional user pack */
export const MOD_NATIVE_LOCALES: ReadonlySet<Locale> = new Set<Locale>(["zh-Hans", "zh-Hant", "en"]);

const packCache = new Map<string, CustomLocPackRecord | null>();
const listeners = new Set<() => void>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let versionCounter = 0;

export function makeCustomLocPackId(siteId: SiteId, locale: Locale): string {
  return `${siteId}::${locale}`;
}

export function getCustomLocVersion(): number {
  return versionCounter;
}

export function subscribeCustomLocChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emitCustomLocChange(): void {
  versionCounter += 1;
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  }
}

function openCustomLocDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "id" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

export async function getCustomLocPack(
  siteId: SiteId,
  locale: Locale,
): Promise<CustomLocPackRecord | null> {
  const id = makeCustomLocPackId(siteId, locale);
  if (packCache.has(id)) {
    return packCache.get(id) ?? null;
  }
  const db = await openCustomLocDb();
  if (!db) {
    packCache.set(id, null);
    return null;
  }
  return new Promise<CustomLocPackRecord | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        const record = (req.result as CustomLocPackRecord | undefined) ?? null;
        packCache.set(id, record);
        resolve(record);
      };
      req.onerror = () => {
        packCache.set(id, null);
        resolve(null);
      };
    } catch {
      packCache.set(id, null);
      resolve(null);
    }
  });
}

export async function listCustomLocPacks(siteId?: SiteId): Promise<CustomLocPackMeta[]> {
  const db = await openCustomLocDb();
  if (!db) {
    const out: CustomLocPackMeta[] = [];
    for (const rec of packCache.values()) {
      if (!rec) continue;
      if (siteId && rec.siteId !== siteId) continue;
      const { entries: _entries, ...meta } = rec;
      out.push(meta);
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  return new Promise<CustomLocPackMeta[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const all = (req.result as CustomLocPackRecord[] | undefined) || [];
        const metas: CustomLocPackMeta[] = [];
        for (const rec of all) {
          packCache.set(rec.id, rec);
          if (siteId && rec.siteId !== siteId) continue;
          const { entries: _entries, ...meta } = rec;
          metas.push(meta);
        }
        resolve(metas.sort((a, b) => b.updatedAt - a.updatedAt));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveCustomLocPack(record: CustomLocPackRecord): Promise<void> {
  packCache.set(record.id, record);
  const db = await openCustomLocDb();
  if (db) {
    await new Promise<void>((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("IndexedDB write failed"));
      } catch (err) {
        reject(err);
      }
    });
  }
  emitCustomLocChange();
}

export async function deleteCustomLocPack(siteId: SiteId, locale: Locale): Promise<void> {
  const id = makeCustomLocPackId(siteId, locale);
  packCache.set(id, null);
  const db = await openCustomLocDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  emitCustomLocChange();
}

export async function clearAllCustomLocPacks(): Promise<void> {
  packCache.clear();
  const db = await openCustomLocDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  emitCustomLocChange();
}

/**
 * Mirrors `scripts/build_i18n_12_locales.mjs`'s semantic-key to Paradox raw `.yml` key mapping
 * so user-imported Workshop `.yml` packs cleanly override any entity name, description,
 * adjective, event title/flavor/option, journal entry, modifier, or achievement.
 */
export function deriveRawKeyCandidates(semanticKey: string): string[] {
  const candidates: string[] = [];
  if (!semanticKey.includes(":")) {
    candidates.push(semanticKey);
    return candidates;
  }

  const colonIdx = semanticKey.indexOf(":");
  const prefix = semanticKey.slice(0, colonIdx);
  const rest = semanticKey.slice(colonIdx + 1);
  const lastDot = rest.lastIndexOf(".");
  const stem = lastDot > 0 ? rest.slice(0, lastDot) : rest;
  const field = lastDot > 0 ? rest.slice(lastDot + 1) : "";

  const innerKey = stem.includes(":") ? stem.slice(stem.lastIndexOf(":") + 1) : stem;

  if (field === "name" || field === "displayName" || field === "label" || field === "") {
    if (prefix === "achievement") {
      candidates.push(`ACHIEVEMENT_${innerKey}`, innerKey);
    } else if (prefix === "modifier") {
      candidates.push(`modifier_${innerKey}`, innerKey);
    } else if (prefix === "party") {
      const bare = innerKey.replace(/_party$/, "");
      candidates.push(innerKey, `party_${bare}`, `party_${bare}s`);
    } else if (prefix === "event-group") {
      candidates.push(innerKey, `je_group_${innerKey}`);
    } else if (prefix === "geographic_region") {
      candidates.push(innerKey, `geographic_region_${innerKey}`);
    } else if (prefix === "strategic_region") {
      candidates.push(innerKey, `region_${innerKey}`);
    } else {
      candidates.push(innerKey);
    }
  } else if (field === "description" || field === "desc") {
    if (prefix === "achievement") {
      candidates.push(`ACHIEVEMENT_DESC_${innerKey}`, `${innerKey}_desc`);
    } else if (prefix === "modifier") {
      candidates.push(`modifier_${innerKey}_desc`, `${innerKey}_desc`);
    } else if (prefix === "event") {
      candidates.push(`${innerKey}.d`, `${innerKey}_desc`);
    } else {
      candidates.push(`${innerKey}_desc`, `${innerKey}_description`);
    }
  } else if (field === "adjective") {
    candidates.push(`${innerKey}_ADJ`, `${innerKey}_adj`);
  } else if (field === "title") {
    if (prefix === "event") {
      candidates.push(`${innerKey}.t`, `${innerKey}.title`, innerKey);
    } else {
      candidates.push(innerKey);
    }
  } else if (field === "flavor") {
    if (prefix === "event") {
      candidates.push(`${innerKey}.f`, `${innerKey}_flavor`);
    }
  } else if (field === "reason") {
    candidates.push(`${innerKey}_reason`);
  } else if (field === "tooltip") {
    candidates.push(`${innerKey}_tooltip`, `${innerKey}_tt`);
  } else if (field === "groupName") {
    candidates.push(innerKey);
  } else if (rest.includes(".option.")) {
    const optKey = rest.slice(rest.indexOf(".option.") + ".option.".length);
    candidates.push(optKey);
  }

  return candidates;
}

/**
 * Overlays user-imported Paradox raw `.yml` key/value pairs onto an active semantic message map.
 */
export function applyCustomLocOverlay(
  baseMessages: Record<string, string>,
  rawEntries: Readonly<Record<string, string>>,
): Record<string, string> {
  if (!rawEntries || Object.keys(rawEntries).length === 0) return baseMessages;
  const out: Record<string, string> = { ...baseMessages };

  for (const semKey of Object.keys(baseMessages)) {
    if (rawEntries[semKey] !== undefined) {
      out[semKey] = rawEntries[semKey];
      continue;
    }
    const candidates = deriveRawKeyCandidates(semKey);
    for (const rawKey of candidates) {
      const hit = rawEntries[rawKey];
      if (hit !== undefined && hit.length > 0) {
        out[semKey] = hit;
        break;
      }
    }
  }

  // Also expose raw keys directly so Paradox script interpreter & direct key lookups resolve them
  for (const [rawKey, val] of Object.entries(rawEntries)) {
    if (val) out[rawKey] = val;
  }

  return out;
}

/**
 * Overlays user-imported localized display names onto an active search index in memory
 * so Ctrl+K global search matches the user's imported Mod language immediately.
 */
export function applyCustomLocToSearchIndex(
  index: SearchIndex,
  locale: Locale,
  rawEntries: Readonly<Record<string, string>>,
): SearchIndex {
  if (!index || !Array.isArray(index.entries) || !rawEntries || Object.keys(rawEntries).length === 0) {
    return index;
  }
  const nextEntries = index.entries.map((entry) => {
    const candidates = [
      ...deriveRawKeyCandidates(`${entry.kind}:${entry.key}.name`),
      ...deriveRawKeyCandidates(`${entry.kind}:${entry.key}.title`),
      entry.key,
    ];
    let hit = "";
    for (const c of candidates) {
      if (rawEntries[c]) {
        hit = rawEntries[c];
        break;
      }
    }
    if (!hit) return entry;
    return {
      ...entry,
      names: {
        ...entry.names,
        [locale]: hit,
      },
    };
  });
  return {
    ...index,
    entries: nextEntries,
  };
}

export function isModLocBannerDismissed(siteId: SiteId, locale: Locale): boolean {
  try {
    const raw = window.localStorage.getItem(BANNER_DISMISS_KEY);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, boolean>;
    return Boolean(map[`${siteId}:${locale}`]);
  } catch {
    return false;
  }
}

export function dismissModLocBanner(siteId: SiteId, locale: Locale): void {
  try {
    const raw = window.localStorage.getItem(BANNER_DISMISS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    map[`${siteId}:${locale}`] = true;
    window.localStorage.setItem(BANNER_DISMISS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearCustomLocCacheForTests(): void {
  packCache.clear();
  versionCounter = 0;
}
