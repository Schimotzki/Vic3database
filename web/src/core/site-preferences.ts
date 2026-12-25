import { useCallback, useEffect, useState } from "react";
import type { CharacterRecord, CharacterTraitRecord } from "./types";

export type SiteFontStyle = "serif" | "sans";
export type SiteFontScale = "compact" | "normal" | "large";

export interface SitePreferences {
  whiteDecentralized: boolean;
  subjectOverlordColors: boolean;
  omitIndigenous: boolean;
  omitDecentralizedTags: boolean;
  hidePlayerEasterEggs: boolean;
  fontStyle: SiteFontStyle;
  fontScale: SiteFontScale;
}

export const SITE_PREF_STORAGE_KEYS: Readonly<Record<keyof SitePreferences, string>> = Object.freeze({
  whiteDecentralized: "vicdata-white-decentralized",
  subjectOverlordColors: "vicdata-subject-overlord-colors",
  omitIndigenous: "vicdata-omit-indigenous-cultures",
  omitDecentralizedTags: "vicdata-omit-decentralized-tags",
  hidePlayerEasterEggs: "vicdata-ra-hide-player-easter-eggs",
  fontStyle: "vicdata-font-style",
  fontScale: "vicdata-font-scale",
});

const LEGACY_PREF_ALIASES: Partial<Record<keyof SitePreferences, string>> = {
  omitIndigenous: "vicdata-omit-indigenous",
};

export const DEFAULT_SITE_PREFERENCES: Readonly<SitePreferences> = Object.freeze({
  whiteDecentralized: false,
  subjectOverlordColors: false,
  omitIndigenous: false,
  omitDecentralizedTags: false,
  hidePlayerEasterEggs: true,
  fontStyle: "serif",
  fontScale: "normal",
});

const PREFS_EVENT_NAME = "vicdata:site-prefs-change";
const ACHIEVED_STORAGE_KEY = "vicdata-achieved-keys";
const ACHIEVED_EVENT_NAME = "vicdata:achieved-change";

function readBoolStorage(key: string, fallback: boolean): boolean {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === "true" || raw === "1";
  } catch {
    return fallback;
  }
}

function writeStringStorage(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or restricted context errors
  }
}

function readStringStorage<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw && (allowed as readonly string[]).includes(raw)) return raw as T;
    return fallback;
  } catch {
    return fallback;
  }
}

export function applySitePreferencesToDom(prefs: Pick<SitePreferences, "fontStyle" | "fontScale">): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (prefs.fontStyle === "sans") root.setAttribute("data-font-style", "sans");
  else root.removeAttribute("data-font-style");

  if (prefs.fontScale === "compact" || prefs.fontScale === "large") {
    root.setAttribute("data-font-scale", prefs.fontScale);
  } else {
    root.removeAttribute("data-font-scale");
  }
}

export function readSitePreferences(): SitePreferences {
  const omitAlias = LEGACY_PREF_ALIASES.omitIndigenous || "";
  return {
    whiteDecentralized: readBoolStorage(
      SITE_PREF_STORAGE_KEYS.whiteDecentralized,
      DEFAULT_SITE_PREFERENCES.whiteDecentralized,
    ),
    subjectOverlordColors: readBoolStorage(
      SITE_PREF_STORAGE_KEYS.subjectOverlordColors,
      DEFAULT_SITE_PREFERENCES.subjectOverlordColors,
    ),
    omitIndigenous: readBoolStorage(
      SITE_PREF_STORAGE_KEYS.omitIndigenous,
      readBoolStorage(omitAlias, DEFAULT_SITE_PREFERENCES.omitIndigenous),
    ),
    omitDecentralizedTags: readBoolStorage(
      SITE_PREF_STORAGE_KEYS.omitDecentralizedTags,
      DEFAULT_SITE_PREFERENCES.omitDecentralizedTags,
    ),
    hidePlayerEasterEggs: readBoolStorage(
      SITE_PREF_STORAGE_KEYS.hidePlayerEasterEggs,
      DEFAULT_SITE_PREFERENCES.hidePlayerEasterEggs,
    ),
    fontStyle: readStringStorage<SiteFontStyle>(
      SITE_PREF_STORAGE_KEYS.fontStyle,
      ["serif", "sans"],
      DEFAULT_SITE_PREFERENCES.fontStyle,
    ),
    fontScale: readStringStorage<SiteFontScale>(
      SITE_PREF_STORAGE_KEYS.fontScale,
      ["compact", "normal", "large"],
      DEFAULT_SITE_PREFERENCES.fontScale,
    ),
  };
}

export function setSitePreference<K extends keyof SitePreferences>(
  field: K,
  value: SitePreferences[K],
): SitePreferences {
  const serialized = typeof value === "boolean" ? (value ? "true" : "false") : String(value);
  writeStringStorage(SITE_PREF_STORAGE_KEYS[field], serialized);
  const alias = LEGACY_PREF_ALIASES[field];
  if (alias) writeStringStorage(alias, serialized);
  const next = readSitePreferences();
  applySitePreferencesToDom(next);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(PREFS_EVENT_NAME, { detail: next }));
  }
  return next;
}

export function resetSitePreferences(): SitePreferences {
  (Object.keys(SITE_PREF_STORAGE_KEYS) as Array<keyof SitePreferences>).forEach((field) => {
    const defVal = DEFAULT_SITE_PREFERENCES[field];
    const serialized = typeof defVal === "boolean" ? (defVal ? "true" : "false") : String(defVal);
    writeStringStorage(SITE_PREF_STORAGE_KEYS[field], serialized);
    const alias = LEGACY_PREF_ALIASES[field];
    if (alias) writeStringStorage(alias, serialized);
  });
  const next = { ...DEFAULT_SITE_PREFERENCES };
  applySitePreferencesToDom(next);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(PREFS_EVENT_NAME, { detail: next }));
  }
  return next;
}

export interface LocalCacheStats {
  entryCount: number;
  totalBytes: number;
}

export function inspectLocalStorageCache(): LocalCacheStats {
  if (typeof window === "undefined") return { entryCount: 0, totalBytes: 0 };
  try {
    let entryCount = 0;
    let totalBytes = 0;
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (!/^(?:vicdata|vic3|v2)[-_]/i.test(k)) continue;
      const val = window.localStorage.getItem(k) || "";
      entryCount += 1;
      totalBytes += (k.length + val.length) * 2;
    }
    return { entryCount, totalBytes };
  } catch {
    return { entryCount: 0, totalBytes: 0 };
  }
}

export function clearSiteLocalCache(options?: { keepAchievements?: boolean }): number {
  if (typeof window === "undefined") return 0;
  const keepAchievements = options?.keepAchievements !== false;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (!/^(?:vicdata|vic3|v2)[-_]/i.test(k)) continue;
      if (keepAchievements && k === ACHIEVED_STORAGE_KEY) continue;
      keysToRemove.push(k);
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
    const next = readSitePreferences();
    applySitePreferencesToDom(next);
    window.dispatchEvent(new CustomEvent(PREFS_EVENT_NAME, { detail: next }));
    if (!keepAchievements) {
      window.dispatchEvent(new CustomEvent(ACHIEVED_EVENT_NAME));
    }
    return keysToRemove.length;
  } catch {
    return 0;
  }
}

export function useSitePreferences(): {
  prefs: SitePreferences;
  setPref: <K extends keyof SitePreferences>(field: K, value: SitePreferences[K]) => void;
  resetPrefs: () => void;
} {
  const [prefs, setPrefs] = useState<SitePreferences>(() => readSitePreferences());

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sync = () => setPrefs(readSitePreferences());
    window.addEventListener(PREFS_EVENT_NAME, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PREFS_EVENT_NAME, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setPref = useCallback(
    <K extends keyof SitePreferences>(field: K, value: SitePreferences[K]) => {
      setPrefs(setSitePreference(field, value));
    },
    [],
  );

  const resetPrefs = useCallback(() => {
    setPrefs(resetSitePreferences());
  }, []);

  return { prefs, setPref, resetPrefs };
}

/* ==========================================================================
   RA Player Easter-Egg Filter Rules (aligned with 1.x site/app/site-manifest.js)
   ========================================================================== */

const RA_EASTER_TRAIT_FILE_RE = /(?:^|\/)(?:dsk_winner_traits|ra_sponsor_traits)\.txt$/i;
const RA_EASTER_CHAR_FILE_RE = /(?:^|\/)dsk_leaders_asia\.txt$/i;

export function isRaEasterEggTrait(trait: CharacterTraitRecord | null | undefined): boolean {
  if (!trait) return false;
  if ((trait as { is_player_easter_egg?: boolean }).is_player_easter_egg === true) return true;
  return RA_EASTER_TRAIT_FILE_RE.test(String(trait.source_file || ""));
}

export function isRaEasterEggCharacter(
  character: CharacterRecord | null | undefined,
  hiddenTraitKeys?: ReadonlySet<string>,
): boolean {
  if (!character) return false;
  if ((character as { is_player_easter_egg?: boolean }).is_player_easter_egg === true) return true;
  const files = (character as { source_files?: string[] }).source_files || [];
  if (files.some((f) => RA_EASTER_CHAR_FILE_RE.test(String(f || "")))) {
    return true;
  }
  if (hiddenTraitKeys && hiddenTraitKeys.size > 0 && Array.isArray(character.traits)) {
    if (character.traits.some((t) => hiddenTraitKeys.has(String(t)))) {
      return true;
    }
  }
  return false;
}

/* ==========================================================================
   Local Achievement Checklist Persistence (localStorage)
   ========================================================================== */

export function readAchievedKeys(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(ACHIEVED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String).filter(Boolean)) : new Set();
  } catch {
    return new Set();
  }
}

export function writeAchievedKeys(keys: ReadonlySet<string>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACHIEVED_STORAGE_KEY, JSON.stringify([...keys]));
    window.dispatchEvent(new CustomEvent(ACHIEVED_EVENT_NAME));
  } catch {
    // Ignore storage access errors
  }
}

export interface AchievedProgressExport {
  version: 1;
  exportedAt: string;
  count: number;
  keys: string[];
}

export function serializeAchievedProgress(keys: ReadonlySet<string>): string {
  const sorted = [...keys].map(String).filter(Boolean).sort();
  const payload: AchievedProgressExport = {
    version: 1,
    exportedAt: new Date().toISOString(),
    count: sorted.length,
    keys: sorted,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseAchievedProgressJson(
  rawText: string,
  validKeys?: ReadonlySet<string>,
): { keys: string[]; ignored: number; error?: string } {
  try {
    const parsed = JSON.parse(rawText);
    let rawList: unknown[] | null = null;
    if (Array.isArray(parsed)) {
      rawList = parsed;
    } else if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.keys)) rawList = obj.keys;
      else if (Array.isArray(obj.achieved)) rawList = obj.achieved;
    }
    if (!rawList) {
      return { keys: [], ignored: 0, error: "invalid_format" };
    }
    const dedup = new Set<string>();
    let ignored = 0;
    for (const item of rawList) {
      const k = typeof item === "string" ? item.trim() : "";
      if (!k) {
        ignored += 1;
        continue;
      }
      if (validKeys && validKeys.size > 0 && !validKeys.has(k)) {
        ignored += 1;
        continue;
      }
      dedup.add(k);
    }
    return { keys: [...dedup], ignored };
  } catch {
    return { keys: [], ignored: 0, error: "invalid_json" };
  }
}

export function useAchievedAchievements(): {
  achievedKeys: Set<string>;
  toggleAchieved: (key: string) => void;
  importAchieved: (keys: Iterable<string>, mode?: "merge" | "replace") => number;
  clearAchieved: () => void;
} {
  const [achievedKeys, setAchievedKeys] = useState<Set<string>>(() => readAchievedKeys());

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sync = () => setAchievedKeys(readAchievedKeys());
    window.addEventListener(ACHIEVED_EVENT_NAME, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ACHIEVED_EVENT_NAME, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const toggleAchieved = useCallback((key: string) => {
    setAchievedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      writeAchievedKeys(next);
      return next;
    });
  }, []);

  const importAchieved = useCallback(
    (keys: Iterable<string>, mode: "merge" | "replace" = "merge"): number => {
      const incoming = [...keys].map(String).filter(Boolean);
      setAchievedKeys((prev) => {
        const next = mode === "replace" ? new Set<string>() : new Set(prev);
        for (const k of incoming) next.add(k);
        writeAchievedKeys(next);
        return next;
      });
      return incoming.length;
    },
    [],
  );

  const clearAchieved = useCallback(() => {
    const empty = new Set<string>();
    writeAchievedKeys(empty);
    setAchievedKeys(empty);
  }, []);

  return { achievedKeys, toggleAchieved, importAchieved, clearAchieved };
}
