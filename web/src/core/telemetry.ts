import type { MapLayerMode } from "./map/map-layers";
import type { Locale, SiteId } from "./types";

export type TelemetrySiteId = "vic3" | "vc" | "ra" | "erwr" | "trrr";

export type SearchTelemetrySource = "modal" | "page" | "loc";

export type ToolTelemetryId =
  | "output_calc"
  | "industry_planner"
  | "company_solver"
  | "company_composer"
  | "tech_sim"
  | "pop_qual"
  | "patch_diff"
  | "army_composer"
  | "navy_composer"
  | "save_import";

export type ToolTelemetryAction =
  | "open"
  | "calc"
  | "save_loaded"
  | "share"
  | "export_xlsx"
  | "export_md";

export type SwitchTelemetryKind = "locale" | "site" | "version";

export type TelemetryEventPayload =
  | {
      e: "pv";
      s: TelemetrySiteId;
      l: Locale;
      p: string;
      v?: string;
      ref?: string;
    }
  | {
      e: "search";
      s: TelemetrySiteId;
      l: Locale;
      q: string;
      src: SearchTelemetrySource;
      n: number;
      z: 0 | 1;
    }
  | {
      e: "tool";
      s: TelemetrySiteId;
      l: Locale;
      t: ToolTelemetryId;
      a: ToolTelemetryAction;
    }
  | {
      e: "map";
      s: TelemetrySiteId;
      l: Locale;
      m: MapLayerMode;
      k?: string;
    }
  | {
      e: "switch";
      s: TelemetrySiteId;
      l: Locale;
      k: SwitchTelemetryKind;
      from: string;
      to: string;
    };

const SITE_ID_TO_TELEMETRY: Record<SiteId, TelemetrySiteId> = {
  vic3: "vic3",
  "victorian-century": "vc",
  "realism-ai": "ra",
  "real-world-resources": "erwr",
  "tr-rr-compat": "trrr",
};

const ENDPOINT = "/v/p";
const FLUSH_INTERVAL_MS = 5000;
const BATCH_FLUSH_THRESHOLD = 10;
const MAX_SERVER_BATCH = 25;
const MAX_QUEUE_LENGTH = 100;
const DEFAULT_TOOL_CALC_THROTTLE_MS = 15_000;

interface TelemetryRuntimeConfig {
  endpoint: string;
  allowLocalhost: boolean;
  enabledOverride: boolean | null;
  now: () => number;
  sendBeaconFn?: (url: string, data: BodyInit) => boolean;
  fetchFn?: (url: string, init: RequestInit) => Promise<unknown>;
}

const runtimeConfig: TelemetryRuntimeConfig = {
  endpoint: ENDPOINT,
  allowLocalhost: false,
  enabledOverride: null,
  now: () => Date.now(),
};

let eventQueue: TelemetryEventPayload[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let lifecycleBound = false;

const onVisibilityChange = (): void => {
  if (typeof document !== "undefined" && document.visibilityState === "hidden") {
    flushTelemetry();
  }
};

const onPageHide = (): void => {
  flushTelemetry();
};

// Session-only in-memory dedup & throttle caches (zero cookies, zero storage)
const lastSearchByBucket = new Map<string, string>();
const lastToolCalcAt = new Map<string, number>();

export function mapSiteIdToTelemetry(siteId: SiteId): TelemetrySiteId {
  return SITE_ID_TO_TELEMETRY[siteId] ?? "vic3";
}

export function normalizeTelemetryRoutePath(routePath: string): string {
  const raw = String(routePath || "/").split("?")[0].split("#")[0].trim();
  if (!raw) return "/";
  const prefixed = raw.startsWith("/") ? raw : `/${raw}`;
  const cleaned = prefixed.replace(/[^A-Za-z0-9/_\-.:]/g, "").replace(/\/{2,}/g, "/");
  const trimmed = cleaned.length > 1 && cleaned.endsWith("/") ? cleaned.slice(0, -1) : cleaned;
  return (trimmed || "/").slice(0, 128);
}

export function normalizeTelemetrySearchQuery(query: string): string {
  return String(query || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .slice(0, 80);
}

function isDoNotTrackEnabled(): boolean {
  try {
    if (typeof navigator !== "undefined") {
      if (navigator.doNotTrack === "1") return true;
      const msDnt = (navigator as unknown as { msDoNotTrack?: string }).msDoNotTrack;
      if (msDnt === "1") return true;
    }
    if (typeof window !== "undefined") {
      const winDnt = (window as unknown as { doNotTrack?: string }).doNotTrack;
      if (winDnt === "1") return true;
    }
  } catch {
    return false;
  }
  return false;
}

function isLocalOrFileEnvironment(): boolean {
  try {
    if (typeof window === "undefined" || !window.location) return true;
    const protocol = String(window.location.protocol || "").toLowerCase();
    if (protocol === "file:") return true;
    const host = String(window.location.hostname || "").toLowerCase();
    if (!host || host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

export function isTelemetryActive(): boolean {
  if (runtimeConfig.enabledOverride === false) return false;
  if (isDoNotTrackEnabled()) return false;
  if (runtimeConfig.enabledOverride === true) return true;
  if (!runtimeConfig.allowLocalhost && isLocalOrFileEnvironment()) return false;
  return true;
}

function extractExternalReferrerHost(): string | undefined {
  try {
    if (typeof document === "undefined" || !document.referrer) return undefined;
    const refUrl = new URL(document.referrer);
    const curHost = typeof window !== "undefined" ? window.location.hostname.toLowerCase() : "";
    const refHost = refUrl.hostname.toLowerCase();
    if (!refHost || refHost === curHost) return undefined;
    return refHost.slice(0, 64);
  } catch {
    return undefined;
  }
}

function sendChunk(chunk: TelemetryEventPayload[]): void {
  if (chunk.length === 0) return;
  const body = JSON.stringify(chunk);

  try {
    const beaconImpl =
      runtimeConfig.sendBeaconFn ??
      (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function"
        ? (u: string, d: BodyInit) => navigator.sendBeacon(u, d)
        : undefined);

    if (beaconImpl) {
      const blob =
        typeof Blob !== "undefined"
          ? new Blob([body], { type: "text/plain;charset=UTF-8" })
          : body;
      const queued = beaconImpl(runtimeConfig.endpoint, blob);
      if (queued) return;
    }
  } catch {
    // Fall through to keepalive fetch
  }

  try {
    const fetchImpl =
      runtimeConfig.fetchFn ??
      (typeof fetch === "function" ? (u: string, init: RequestInit) => fetch(u, init) : undefined);
    if (!fetchImpl) return;
    void Promise.resolve(
      fetchImpl(runtimeConfig.endpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body,
        keepalive: true,
        credentials: "omit",
      }),
    ).catch(() => {
      // Strictly silent
    });
  } catch {
    // Strictly silent
  }
}

function clearFlushTimer(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}

function scheduleFlush(): void {
  if (flushTimer !== null) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushTelemetry();
  }, FLUSH_INTERVAL_MS);
}

function ensureLifecycleListeners(): void {
  if (lifecycleBound) return;
  if (typeof window === "undefined" || typeof document === "undefined") return;
  lifecycleBound = true;
  try {
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
  } catch {
    // Ignore in restricted environments
  }
}

export function flushTelemetry(): void {
  clearFlushTimer();
  if (eventQueue.length === 0) return;
  const pending = eventQueue;
  eventQueue = [];
  for (let i = 0; i < pending.length; i += MAX_SERVER_BATCH) {
    sendChunk(pending.slice(i, i + MAX_SERVER_BATCH));
  }
}

function enqueueEvent(payload: TelemetryEventPayload): void {
  if (!isTelemetryActive()) return;
  ensureLifecycleListeners();
  if (eventQueue.length >= MAX_QUEUE_LENGTH) {
    eventQueue.shift();
  }
  eventQueue.push(payload);
  if (eventQueue.length >= BATCH_FLUSH_THRESHOLD) {
    flushTelemetry();
  } else {
    scheduleFlush();
  }
}

// ---------------------------------------------------------------------------
// 5 Public Type-Safe Tracking Methods
// ---------------------------------------------------------------------------

export function trackPageView(input: {
  siteId: SiteId;
  locale: Locale;
  routePath: string;
  version?: string;
}): void {
  try {
    if (!isTelemetryActive()) return;
    const event: TelemetryEventPayload = {
      e: "pv",
      s: mapSiteIdToTelemetry(input.siteId),
      l: input.locale,
      p: normalizeTelemetryRoutePath(input.routePath),
    };
    if (input.version) {
      event.v = String(input.version).trim().slice(0, 24);
    }
    const refHost = extractExternalReferrerHost();
    if (refHost) {
      event.ref = refHost;
    }
    enqueueEvent(event);
  } catch {
    // Strictly silent
  }
}

export function trackSearch(input: {
  siteId: SiteId;
  locale: Locale;
  query: string;
  src: SearchTelemetrySource;
  count: number;
  zero?: boolean;
}): void {
  try {
    if (!isTelemetryActive()) return;
    const normalized = normalizeTelemetrySearchQuery(input.query);
    if (normalized.length < 2) return;

    const site = mapSiteIdToTelemetry(input.siteId);
    const bucket = `${site}|${input.locale}|${input.src}`;
    if (lastSearchByBucket.get(bucket) === normalized) {
      return;
    }
    lastSearchByBucket.set(bucket, normalized);

    const safeCount = Math.max(0, Math.floor(Number(input.count) || 0));
    const isZero: 0 | 1 = input.zero === true || safeCount === 0 ? 1 : 0;

    enqueueEvent({
      e: "search",
      s: site,
      l: input.locale,
      q: normalized,
      src: input.src,
      n: safeCount,
      z: isZero,
    });
  } catch {
    // Strictly silent
  }
}

export function trackToolAction(input: {
  siteId: SiteId;
  locale: Locale;
  tool: ToolTelemetryId;
  action: ToolTelemetryAction;
  throttleMs?: number;
}): void {
  try {
    if (!isTelemetryActive()) return;
    const site = mapSiteIdToTelemetry(input.siteId);

    if (input.action === "calc") {
      const throttle =
        typeof input.throttleMs === "number" ? Math.max(0, input.throttleMs) : DEFAULT_TOOL_CALC_THROTTLE_MS;
      if (throttle > 0) {
        const key = `${site}|${input.tool}`;
        const now = runtimeConfig.now();
        const prev = lastToolCalcAt.get(key) ?? -Infinity;
        if (now - prev < throttle) {
          return;
        }
        lastToolCalcAt.set(key, now);
      }
    }

    enqueueEvent({
      e: "tool",
      s: site,
      l: input.locale,
      t: input.tool,
      a: input.action,
    });
  } catch {
    // Strictly silent
  }
}

export function trackMapLayer(input: {
  siteId: SiteId;
  locale: Locale;
  mode: MapLayerMode;
  key?: string;
}): void {
  try {
    if (!isTelemetryActive()) return;
    const cleanedKey = input.key
      ? String(input.key).trim().replace(/[^A-Za-z0-9_.\-:/]/g, "").slice(0, 64)
      : "";
    const event: TelemetryEventPayload = {
      e: "map",
      s: mapSiteIdToTelemetry(input.siteId),
      l: input.locale,
      m: input.mode,
    };
    if (cleanedKey) {
      event.k = cleanedKey;
    }
    enqueueEvent(event);
  } catch {
    // Strictly silent
  }
}

export function trackSwitch(input: {
  siteId: SiteId;
  locale: Locale;
  kind: SwitchTelemetryKind;
  from: string;
  to: string;
}): void {
  try {
    if (!isTelemetryActive()) return;
    const fromVal = String(input.from || "").trim().slice(0, 32);
    const toVal = String(input.to || "").trim().slice(0, 32);
    if (!toVal || fromVal === toVal) return;

    enqueueEvent({
      e: "switch",
      s: mapSiteIdToTelemetry(input.siteId),
      l: input.locale,
      k: input.kind,
      from: fromVal,
      to: toVal,
    });
  } catch {
    // Strictly silent
  }
}

// ---------------------------------------------------------------------------
// Test Helpers (never used by production business pages)
// ---------------------------------------------------------------------------

export function __configureTelemetryForTest(
  overrides: Partial<TelemetryRuntimeConfig>,
): void {
  Object.assign(runtimeConfig, overrides);
}

export function __getTelemetryQueueForTest(): readonly TelemetryEventPayload[] {
  return eventQueue.slice();
}

export function __resetTelemetryForTest(): void {
  clearFlushTimer();
  if (lifecycleBound) {
    try {
      if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
      if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
        window.removeEventListener("pagehide", onPageHide);
      }
    } catch {
      // Ignore in mock teardown
    }
    lifecycleBound = false;
  }
  eventQueue = [];
  lastSearchByBucket.clear();
  lastToolCalcAt.clear();
  runtimeConfig.endpoint = ENDPOINT;
  runtimeConfig.allowLocalhost = false;
  runtimeConfig.enabledOverride = null;
  runtimeConfig.now = () => Date.now();
  runtimeConfig.sendBeaconFn = undefined;
  runtimeConfig.fetchFn = undefined;
}
