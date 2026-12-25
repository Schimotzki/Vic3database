import { useEffect, useState } from "react";
import type { SaveCountrySnapshot, SaveSnapshot } from "./types";

const DB_NAME = "vic3db_save_advisor_v1";
const DB_VERSION = 1;
const STORE_NAME = "snapshots";
const META_INDEX_KEY = "meta_index";
const LEGACY_ACTIVE_KEY = "active";
const LEGACY_HISTORY_KEY = "history";
const SELECTED_COUNTRY_SESSION_KEY = "vic3db_save_selected_country_v1";
export const MAX_SAVE_HISTORY_SLOTS = 3;

export interface SaveHistorySlotMeta {
  id: string;
  importedAt: number;
  date: string;
  fileName: string;
  gameVersion: string;
  countryCount: number;
  stateCount: number;
}

interface StoredMetaIndex {
  storeKey: typeof META_INDEX_KEY;
  activeId: string | null;
  slots: SaveHistorySlotMeta[];
}

interface SaveAdvisorState {
  snapshot: SaveSnapshot | null;
  history: SaveHistorySlotMeta[];
  selectedCountryId: number | null;
  hydrated: boolean;
  dialogOpen: boolean;
  dialogTab: "import" | "report";
  pendingFile: File | null;
}

let state: SaveAdvisorState = {
  snapshot: null,
  history: [],
  selectedCountryId: null,
  hydrated: false,
  dialogOpen: false,
  dialogTab: "import",
  pendingFile: null,
};

const snapshotMemoryCache = new Map<string, SaveSnapshot>();
const listeners = new Set<() => void>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let hydrateStarted = false;

function slotStoreKey(id: string): string {
  return `slot:${id}`;
}

export function extractSaveSlotMeta(snapshot: SaveSnapshot): SaveHistorySlotMeta {
  return {
    id: snapshot.id,
    importedAt: snapshot.importedAt,
    date: snapshot.date,
    fileName: snapshot.source.fileName,
    gameVersion: snapshot.source.gameVersion,
    countryCount: Object.keys(snapshot.countries).length,
    stateCount: Object.keys(snapshot.states).length,
  };
}

function emit(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  }
}

function readStoredCountryId(snapshotId: string): number | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(SELECTED_COUNTRY_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { snapshotId?: string; countryId?: number };
    if (parsed.snapshotId === snapshotId && typeof parsed.countryId === "number") {
      return parsed.countryId;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeStoredCountryId(snapshotId: string | null, countryId: number | null): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (!snapshotId || countryId === null) {
      sessionStorage.removeItem(SELECTED_COUNTRY_SESSION_KEY);
    } else {
      sessionStorage.setItem(
        SELECTED_COUNTRY_SESSION_KEY,
        JSON.stringify({ snapshotId, countryId }),
      );
    }
  } catch {
    // Ignore storage errors
  }
}

function openSaveDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "storeKey" });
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

async function readSingleSlotFromDb(id: string): Promise<SaveSnapshot | null> {
  if (snapshotMemoryCache.has(id)) {
    return snapshotMemoryCache.get(id) ?? null;
  }
  const db = await openSaveDb();
  if (!db) return null;
  return new Promise<SaveSnapshot | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(slotStoreKey(id));
      req.onsuccess = () => {
        const rec = req.result as { snapshot?: SaveSnapshot } | undefined;
        const snap = rec?.snapshot?.schemaVersion === 2 ? rec.snapshot : null;
        if (snap) snapshotMemoryCache.set(id, snap);
        resolve(snap);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readInitialMetaAndActive(): Promise<{
  active: SaveSnapshot | null;
  slots: SaveHistorySlotMeta[];
}> {
  const db = await openSaveDb();
  if (!db) return { active: null, slots: [] };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const reqMeta = store.get(META_INDEX_KEY);
      const reqLegacyActive = store.get(LEGACY_ACTIVE_KEY);
      const reqLegacyHistory = store.get(LEGACY_HISTORY_KEY);

      let meta: StoredMetaIndex | null = null;
      let legacyActive: SaveSnapshot | null = null;
      let legacyHistory: SaveSnapshot[] = [];

      reqMeta.onsuccess = () => {
        meta = (reqMeta.result as StoredMetaIndex | undefined) ?? null;
      };
      reqLegacyActive.onsuccess = () => {
        const rec = reqLegacyActive.result as { snapshot?: SaveSnapshot } | undefined;
        if (rec?.snapshot?.schemaVersion === 2) legacyActive = rec.snapshot;
      };
      reqLegacyHistory.onsuccess = () => {
        const rec = reqLegacyHistory.result as { snapshots?: SaveSnapshot[] } | undefined;
        if (Array.isArray(rec?.snapshots)) {
          legacyHistory = rec.snapshots.filter((s) => s && s.schemaVersion === 2);
        }
      };

      tx.oncomplete = () => {
        if (meta) {
          const slots = Array.isArray(meta.slots) ? meta.slots.slice(0, MAX_SAVE_HISTORY_SLOTS) : [];
          if (meta.activeId) {
            void readSingleSlotFromDb(meta.activeId).then((active) => {
              resolve({ active, slots });
            });
          } else {
            resolve({ active: null, slots });
          }
          return;
        }

        // Seamless one-time migration from legacy bundled active/history records
        if (legacyActive || legacyHistory.length > 0) {
          const merged: SaveSnapshot[] = [];
          if (legacyActive) merged.push(legacyActive);
          for (const s of legacyHistory) {
            if (!merged.some((x) => x.id === s.id)) merged.push(s);
          }
          const trimmed = merged.slice(0, MAX_SAVE_HISTORY_SLOTS);
          const slots = trimmed.map(extractSaveSlotMeta);
          for (const s of trimmed) snapshotMemoryCache.set(s.id, s);
          const active = legacyActive ?? null;
          void writeMigrationToSplitDb(active?.id ?? null, slots, trimmed);
          resolve({ active, slots });
          return;
        }

        resolve({ active: null, slots: [] });
      };
      tx.onerror = () => resolve({ active: null, slots: [] });
    } catch {
      resolve({ active: null, slots: [] });
    }
  });
}

async function writeMigrationToSplitDb(
  activeId: string | null,
  slots: SaveHistorySlotMeta[],
  snapshots: SaveSnapshot[],
): Promise<void> {
  const db = await openSaveDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put({ storeKey: META_INDEX_KEY, activeId, slots } satisfies StoredMetaIndex);
      for (const s of snapshots) {
        store.put({ storeKey: slotStoreKey(s.id), snapshot: s });
      }
      store.delete(LEGACY_ACTIVE_KEY);
      store.delete(LEGACY_HISTORY_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function writeMetaIndexOnly(activeId: string | null, slots: SaveHistorySlotMeta[]): Promise<void> {
  const db = await openSaveDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({
        storeKey: META_INDEX_KEY,
        activeId,
        slots,
      } satisfies StoredMetaIndex);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function writeSlotAndMeta(
  snapshot: SaveSnapshot,
  slots: SaveHistorySlotMeta[],
  evictedIds: string[],
): Promise<void> {
  const db = await openSaveDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put({ storeKey: slotStoreKey(snapshot.id), snapshot });
      store.put({
        storeKey: META_INDEX_KEY,
        activeId: snapshot.id,
        slots,
      } satisfies StoredMetaIndex);
      for (const id of evictedIds) {
        store.delete(slotStoreKey(id));
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function deleteSlotAndUpdateMeta(
  removedId: string,
  nextActiveId: string | null,
  slots: SaveHistorySlotMeta[],
): Promise<void> {
  const db = await openSaveDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.delete(slotStoreKey(removedId));
      store.put({
        storeKey: META_INDEX_KEY,
        activeId: nextActiveId,
        slots,
      } satisfies StoredMetaIndex);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function hydrateSaveAdvisorOnce(): void {
  if (hydrateStarted) return;
  hydrateStarted = true;
  void readInitialMetaAndActive().then(({ active, slots }) => {
    if (state.snapshot) {
      state = { ...state, hydrated: true };
      emit();
      return;
    }
    if (active) {
      const storedCid = readStoredCountryId(active.id);
      const validCid =
        storedCid !== null && active.countries[storedCid]
          ? storedCid
          : active.defaultCountryId;
      state = {
        ...state,
        snapshot: active,
        history: slots,
        selectedCountryId: validCid,
        hydrated: true,
      };
    } else {
      state = { ...state, history: slots, hydrated: true };
    }
    emit();
  });
}

export async function setActiveSaveSnapshot(
  snapshot: SaveSnapshot,
  preferredCountryId?: number | null,
): Promise<void> {
  const cid =
    preferredCountryId !== undefined &&
    preferredCountryId !== null &&
    snapshot.countries[preferredCountryId]
      ? preferredCountryId
      : snapshot.defaultCountryId;

  const newMeta = extractSaveSlotMeta(snapshot);
  const kept: SaveHistorySlotMeta[] = [newMeta];
  const evictedIds: string[] = [];

  for (const prev of state.history) {
    const isDup =
      prev.id === snapshot.id ||
      (prev.fileName === snapshot.source.fileName && prev.date === snapshot.date);
    if (isDup) {
      if (prev.id !== snapshot.id) evictedIds.push(prev.id);
      continue;
    }
    if (kept.length < MAX_SAVE_HISTORY_SLOTS) {
      kept.push(prev);
    } else {
      evictedIds.push(prev.id);
    }
  }

  snapshotMemoryCache.set(snapshot.id, snapshot);
  for (const id of evictedIds) snapshotMemoryCache.delete(id);

  state = {
    ...state,
    snapshot,
    history: kept,
    selectedCountryId: cid,
    hydrated: true,
  };
  writeStoredCountryId(snapshot.id, cid);
  emit();
  await writeSlotAndMeta(snapshot, kept, evictedIds);
}

/**
 * Lazily loads a historical snapshot by ID (from memory cache or its individual IndexedDB slot).
 */
export async function loadSaveHistorySnapshot(snapshotId: string): Promise<SaveSnapshot | null> {
  if (state.snapshot?.id === snapshotId) return state.snapshot;
  return readSingleSlotFromDb(snapshotId);
}

export async function switchActiveSaveFromHistory(snapshotId: string): Promise<void> {
  if (!state.history.some((m) => m.id === snapshotId)) return;
  const target = await loadSaveHistorySnapshot(snapshotId);
  if (!target) return;

  const prevTag =
    state.snapshot && state.selectedCountryId !== null
      ? state.snapshot.countries[state.selectedCountryId]?.tag ?? null
      : null;
  let nextCid = target.defaultCountryId;
  if (prevTag) {
    const sameTag = Object.values(target.countries)
      .filter((c) => c.tag === prevTag && c.ownedStateIds.length > 0)
      .sort((a, b) => b.ownedStateIds.length - a.ownedStateIds.length);
    if (sameTag[0]) nextCid = sameTag[0].id;
  }

  state = {
    ...state,
    snapshot: target,
    selectedCountryId: nextCid,
    hydrated: true,
  };
  writeStoredCountryId(target.id, nextCid);
  emit();
  // O(1) <1KB index update — never re-serializes multi-MB snapshots when switching slots!
  await writeMetaIndexOnly(target.id, state.history);
}

export async function removeSaveFromHistory(snapshotId: string): Promise<void> {
  const nextHistory = state.history.filter((m) => m.id !== snapshotId);
  snapshotMemoryCache.delete(snapshotId);

  let nextActive = state.snapshot;
  let nextCid = state.selectedCountryId;
  if (nextActive?.id === snapshotId) {
    if (nextHistory[0]) {
      nextActive = await loadSaveHistorySnapshot(nextHistory[0].id);
      nextCid = nextActive ? nextActive.defaultCountryId : null;
    } else {
      nextActive = null;
      nextCid = null;
    }
  }

  state = {
    ...state,
    snapshot: nextActive,
    history: nextHistory,
    selectedCountryId: nextCid,
  };
  writeStoredCountryId(nextActive?.id ?? null, nextCid);
  emit();
  await deleteSlotAndUpdateMeta(snapshotId, nextActive?.id ?? null, nextHistory);
}

export function selectActiveSaveCountry(countryId: number): void {
  const snap = state.snapshot;
  if (!snap || !snap.countries[countryId]) return;
  state = {
    ...state,
    selectedCountryId: countryId,
  };
  writeStoredCountryId(snap.id, countryId);
  emit();
}

export async function clearActiveSaveSnapshot(): Promise<void> {
  const removedId = state.snapshot?.id ?? null;
  const nextHistory = removedId
    ? state.history.filter((m) => m.id !== removedId)
    : state.history;
  if (removedId) snapshotMemoryCache.delete(removedId);

  state = {
    ...state,
    snapshot: null,
    history: nextHistory,
    selectedCountryId: null,
    hydrated: true,
  };
  writeStoredCountryId(null, null);
  emit();
  if (removedId) {
    await deleteSlotAndUpdateMeta(removedId, null, nextHistory);
  } else {
    await writeMetaIndexOnly(null, nextHistory);
  }
}

export function openSaveImportDialog(tab: "import" | "report" = "import"): void {
  state = { ...state, dialogOpen: true, dialogTab: tab };
  emit();
}

export function queueSaveFileForImport(file: File): void {
  state = { ...state, dialogOpen: true, dialogTab: "import", pendingFile: file };
  emit();
}

export function consumePendingSaveFile(): File | null {
  const file = state.pendingFile;
  if (!file) return null;
  state = { ...state, pendingFile: null };
  emit();
  return file;
}

export function closeSaveImportDialog(): void {
  if (!state.dialogOpen && !state.pendingFile) return;
  state = { ...state, dialogOpen: false, pendingFile: null };
  emit();
}

export function getSaveAdvisorSnapshot(): SaveAdvisorState {
  return state;
}

export function resetSaveAdvisorForTests(): void {
  hydrateStarted = false;
  snapshotMemoryCache.clear();
  state = {
    snapshot: null,
    history: [],
    selectedCountryId: null,
    hydrated: false,
    dialogOpen: false,
    dialogTab: "import",
    pendingFile: null,
  };
  writeStoredCountryId(null, null);
  emit();
}

export interface UseSaveAdvisorResult {
  snapshot: SaveSnapshot | null;
  history: SaveHistorySlotMeta[];
  selectedCountryId: number | null;
  selectedCountry: SaveCountrySnapshot | null;
  hydrated: boolean;
  dialogOpen: boolean;
  dialogTab: "import" | "report";
  pendingFile: File | null;
  openDialog: (tab?: "import" | "report") => void;
  queueFile: (file: File) => void;
  consumePendingFile: () => File | null;
  closeDialog: () => void;
  setSnapshot: (snapshot: SaveSnapshot, preferredCountryId?: number | null) => Promise<void>;
  loadHistorySnapshot: (snapshotId: string) => Promise<SaveSnapshot | null>;
  switchFromHistory: (snapshotId: string) => Promise<void>;
  removeFromHistory: (snapshotId: string) => Promise<void>;
  selectCountry: (countryId: number) => void;
  clearSnapshot: () => Promise<void>;
}

export function useSaveAdvisor(): UseSaveAdvisorResult {
  const [snapState, setSnapState] = useState<SaveAdvisorState>(() => state);

  useEffect(() => {
    hydrateSaveAdvisorOnce();
    const onChange = () => setSnapState(state);
    listeners.add(onChange);
    if (snapState !== state) setSnapState(state);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  const selectedCountry =
    snapState.snapshot && snapState.selectedCountryId !== null
      ? snapState.snapshot.countries[snapState.selectedCountryId] ?? null
      : null;

  return {
    snapshot: snapState.snapshot,
    history: snapState.history,
    selectedCountryId: snapState.selectedCountryId,
    selectedCountry,
    hydrated: snapState.hydrated,
    dialogOpen: snapState.dialogOpen,
    dialogTab: snapState.dialogTab,
    pendingFile: snapState.pendingFile,
    openDialog: openSaveImportDialog,
    queueFile: queueSaveFileForImport,
    consumePendingFile: consumePendingSaveFile,
    closeDialog: closeSaveImportDialog,
    setSnapshot: setActiveSaveSnapshot,
    loadHistorySnapshot: loadSaveHistorySnapshot,
    switchFromHistory: switchActiveSaveFromHistory,
    removeFromHistory: removeSaveFromHistory,
    selectCountry: selectActiveSaveCountry,
    clearSnapshot: clearActiveSaveSnapshot,
  };
}
