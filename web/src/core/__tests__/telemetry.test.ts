import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __configureTelemetryForTest,
  __getTelemetryQueueForTest,
  __resetTelemetryForTest,
  flushTelemetry,
  isTelemetryActive,
  mapSiteIdToTelemetry,
  normalizeTelemetryRoutePath,
  normalizeTelemetrySearchQuery,
  trackMapLayer,
  trackPageView,
  trackSearch,
  trackSwitch,
  trackToolAction,
} from "../telemetry";

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalNavigator = globalThis.navigator;

function setMockEnv(opts: {
  hostname?: string;
  protocol?: string;
  doNotTrack?: string | null;
  referrer?: string;
  cookieSpy?: { get: ReturnType<typeof vi.fn>; set: ReturnType<typeof vi.fn> };
  localStorageSpy?: { getItem: ReturnType<typeof vi.fn>; setItem: ReturnType<typeof vi.fn> };
  sessionStorageSpy?: { getItem: ReturnType<typeof vi.fn>; setItem: ReturnType<typeof vi.fn> };
}) {
  const listeners = new Map<string, Array<() => void>>();
  const docObj: Record<string, unknown> = {
    visibilityState: "visible",
    referrer: opts.referrer ?? "",
    addEventListener: vi.fn((ev: string, cb: () => void) => {
      const list = listeners.get(ev) ?? [];
      list.push(cb);
      listeners.set(ev, list);
    }),
    removeEventListener: vi.fn((ev: string, cb: () => void) => {
      const list = listeners.get(ev) ?? [];
      listeners.set(ev, list.filter((fn) => fn !== cb));
    }),
  };
  if (opts.cookieSpy) {
    Object.defineProperty(docObj, "cookie", {
      get: opts.cookieSpy.get,
      set: opts.cookieSpy.set,
      configurable: true,
    });
  }

  const winObj: Record<string, unknown> = {
    location: {
      hostname: opts.hostname ?? "www.vic3database.org",
      protocol: opts.protocol ?? "https:",
    },
    addEventListener: vi.fn((ev: string, cb: () => void) => {
      const list = listeners.get(ev) ?? [];
      list.push(cb);
      listeners.set(ev, list);
    }),
    removeEventListener: vi.fn((ev: string, cb: () => void) => {
      const list = listeners.get(ev) ?? [];
      listeners.set(ev, list.filter((fn) => fn !== cb));
    }),
  };
  if (opts.localStorageSpy) {
    winObj.localStorage = opts.localStorageSpy;
  }
  if (opts.sessionStorageSpy) {
    winObj.sessionStorage = opts.sessionStorageSpy;
  }

  Object.defineProperty(globalThis, "window", { value: winObj, configurable: true, writable: true });
  Object.defineProperty(globalThis, "document", { value: docObj, configurable: true, writable: true });
  Object.defineProperty(globalThis, "navigator", {
    value: {
      doNotTrack: opts.doNotTrack ?? null,
    },
    configurable: true,
    writable: true,
  });

  return { listeners, docObj, winObj };
}

async function decodeBeaconPayload(arg: BodyInit): Promise<unknown[]> {
  if (typeof arg === "string") {
    return JSON.parse(arg) as unknown[];
  }
  if (typeof Blob !== "undefined" && arg instanceof Blob) {
    return JSON.parse(await arg.text()) as unknown[];
  }
  throw new Error("Unexpected beacon payload type");
}

describe("telemetry SDK (Milestone 5.2 Plan B)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    __resetTelemetryForTest();
  });

  afterEach(() => {
    __resetTelemetryForTest();
    vi.useRealTimers();
    Object.defineProperty(globalThis, "window", { value: originalWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, "document", { value: originalDocument, configurable: true, writable: true });
    Object.defineProperty(globalThis, "navigator", { value: originalNavigator, configurable: true, writable: true });
  });

  it("maps all 5 SiteId values to backend telemetry short codes", () => {
    expect(mapSiteIdToTelemetry("vic3")).toBe("vic3");
    expect(mapSiteIdToTelemetry("victorian-century")).toBe("vc");
    expect(mapSiteIdToTelemetry("realism-ai")).toBe("ra");
    expect(mapSiteIdToTelemetry("real-world-resources")).toBe("erwr");
    expect(mapSiteIdToTelemetry("tr-rr-compat")).toBe("trrr");
  });

  it("stays silent on localhost, 127.0.0.1, file:, and when DoNotTrack=1", () => {
    const beacon = vi.fn(() => true);
    __configureTelemetryForTest({ sendBeaconFn: beacon });

    setMockEnv({ hostname: "localhost", protocol: "http:" });
    expect(isTelemetryActive()).toBe(false);
    trackPageView({ siteId: "vic3", locale: "zh-Hans", routePath: "/country" });
    expect(__getTelemetryQueueForTest().length).toBe(0);

    setMockEnv({ hostname: "127.0.0.1", protocol: "http:" });
    expect(isTelemetryActive()).toBe(false);

    setMockEnv({ hostname: "", protocol: "file:" });
    expect(isTelemetryActive()).toBe(false);

    setMockEnv({ hostname: "www.vic3database.org", protocol: "https:", doNotTrack: "1" });
    expect(isTelemetryActive()).toBe(false);
    trackPageView({ siteId: "vic3", locale: "en", routePath: "/law" });
    expect(__getTelemetryQueueForTest().length).toBe(0);

    // Even if enabledOverride=true, DoNotTrack=1 must still be respected
    __configureTelemetryForTest({ enabledOverride: true });
    expect(isTelemetryActive()).toBe(false);
    expect(beacon).not.toHaveBeenCalled();
  });

  it("never reads or writes document.cookie, localStorage, or sessionStorage", async () => {
    const cookieGet = vi.fn(() => "");
    const cookieSet = vi.fn();
    const lsGet = vi.fn(() => null);
    const lsSet = vi.fn();
    const ssGet = vi.fn(() => null);
    const ssSet = vi.fn();
    setMockEnv({
      hostname: "www.vic3database.org",
      protocol: "https:",
      cookieSpy: { get: cookieGet, set: cookieSet },
      localStorageSpy: { getItem: lsGet, setItem: lsSet },
      sessionStorageSpy: { getItem: ssGet, setItem: ssSet },
    });

    const sent: BodyInit[] = [];
    __configureTelemetryForTest({
      sendBeaconFn: (_url, data) => {
        sent.push(data);
        return true;
      },
    });

    trackPageView({ siteId: "victorian-century", locale: "ja", routePath: "/building/output", version: "1.15.3" });
    trackSearch({ siteId: "victorian-century", locale: "ja", query: "  Steel   Mill ", src: "modal", count: 3 });
    trackToolAction({ siteId: "victorian-century", locale: "ja", tool: "output_calc", action: "open" });
    trackMapLayer({ siteId: "victorian-century", locale: "ja", mode: "resource", key: "building_coal_mine" });
    trackSwitch({ siteId: "victorian-century", locale: "ja", kind: "locale", from: "en", to: "ja" });
    flushTelemetry();

    expect(cookieGet).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
    expect(lsGet).not.toHaveBeenCalled();
    expect(lsSet).not.toHaveBeenCalled();
    expect(ssGet).not.toHaveBeenCalled();
    expect(ssSet).not.toHaveBeenCalled();
    expect(sent.length).toBe(1);
    const events = await decodeBeaconPayload(sent[0]);
    expect(events.length).toBe(5);
  });

  it("flushes immediately on visibilitychange(hidden) and pagehide lifecycle events", async () => {
    const { listeners, docObj } = setMockEnv({ hostname: "www.vic3database.org", protocol: "https:" });
    const sent: BodyInit[] = [];
    __configureTelemetryForTest({
      sendBeaconFn: (_url, data) => {
        sent.push(data);
        return true;
      },
    });

    trackPageView({ siteId: "vic3", locale: "en", routePath: "/goods" });
    expect(sent.length).toBe(0);
    docObj.visibilityState = "hidden";
    for (const cb of listeners.get("visibilitychange") ?? []) cb();
    expect(sent.length).toBe(1);
    expect((await decodeBeaconPayload(sent[0])).length).toBe(1);

    docObj.visibilityState = "visible";
    trackPageView({ siteId: "vic3", locale: "en", routePath: "/company" });
    expect(sent.length).toBe(1);
    for (const cb of listeners.get("pagehide") ?? []) cb();
    expect(sent.length).toBe(2);
    expect((await decodeBeaconPayload(sent[1])).length).toBe(1);
  });

  it("batches up to 10 events for immediate flush and flushes remainder after 5s", async () => {
    setMockEnv({ hostname: "www.vic3database.org", protocol: "https:" });
    const sent: Array<{ url: string; data: BodyInit }> = [];
    __configureTelemetryForTest({
      sendBeaconFn: (url, data) => {
        sent.push({ url, data });
        return true;
      },
    });

    for (let i = 0; i < 9; i++) {
      trackPageView({ siteId: "vic3", locale: "en", routePath: `/country/T${i}` });
    }
    expect(sent.length).toBe(0);
    expect(__getTelemetryQueueForTest().length).toBe(9);

    // 10th event triggers immediate batch flush
    trackPageView({ siteId: "vic3", locale: "en", routePath: "/country/T9" });
    expect(sent.length).toBe(1);
    expect(sent[0].url).toBe("/v/p");
    expect((await decodeBeaconPayload(sent[0].data)).length).toBe(10);
    expect(__getTelemetryQueueForTest().length).toBe(0);

    // Next single event waits for 5000ms timer
    trackPageView({ siteId: "realism-ai", locale: "zh-Hans", routePath: "/character" });
    expect(sent.length).toBe(1);
    vi.advanceTimersByTime(4999);
    expect(sent.length).toBe(1);
    vi.advanceTimersByTime(1);
    expect(sent.length).toBe(2);
    expect((await decodeBeaconPayload(sent[1].data)).length).toBe(1);
  });

  it("falls back to keepalive fetch when sendBeacon returns false and swallows errors", () => {
    setMockEnv({ hostname: "www.vic3database.org", protocol: "https:" });
    const fetchMock = vi.fn((_url: string, _init: RequestInit) => Promise.reject(new Error("offline")));
    __configureTelemetryForTest({
      sendBeaconFn: () => false,
      fetchFn: fetchMock,
    });

    expect(() => {
      trackPageView({ siteId: "tr-rr-compat", locale: "ko", routePath: "/region" });
      flushTelemetry();
    }).not.toThrow();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/v/p");
    expect(init.method).toBe("POST");
    expect(init.keepalive).toBe(true);
    expect(init.credentials).toBe("omit");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("text/plain;charset=UTF-8");
  });

  it("normalizes, deduplicates consecutive search queries, enforces min length >= 2, and marks zero-result searches", () => {
    setMockEnv({ hostname: "www.vic3database.org", protocol: "https:" });
    __configureTelemetryForTest({ sendBeaconFn: () => true });

    // Too short (< 2) ignored
    trackSearch({ siteId: "vic3", locale: "en", query: "a", src: "modal", count: 5 });
    expect(__getTelemetryQueueForTest().length).toBe(0);

    // Normalized lowercase & truncated <= 80 chars
    const longQuery = "   " + "Victoria ".repeat(15);
    expect(normalizeTelemetrySearchQuery(longQuery).length).toBeLessThanOrEqual(80);

    trackSearch({ siteId: "vic3", locale: "zh-Hans", query: "  无结果词条  ", src: "modal", count: 0 });
    // Consecutive identical term in same (site, locale, src) deduped
    trackSearch({ siteId: "vic3", locale: "zh-Hans", query: "无结果词条", src: "modal", count: 0 });
    // Same term in different src ("loc") is tracked separately
    trackSearch({ siteId: "vic3", locale: "zh-Hans", query: "无结果词条", src: "loc", count: 2 });
    // Different term resets consecutive dedup, then original term can be tracked again
    trackSearch({ siteId: "vic3", locale: "zh-Hans", query: "钢铁厂", src: "modal", count: 4 });
    trackSearch({ siteId: "vic3", locale: "zh-Hans", query: "无结果词条", src: "modal", count: 0 });

    const q = __getTelemetryQueueForTest();
    expect(q).toEqual([
      { e: "search", s: "vic3", l: "zh-Hans", q: "无结果词条", src: "modal", n: 0, z: 1 },
      { e: "search", s: "vic3", l: "zh-Hans", q: "无结果词条", src: "loc", n: 2, z: 0 },
      { e: "search", s: "vic3", l: "zh-Hans", q: "钢铁厂", src: "modal", n: 4, z: 0 },
      { e: "search", s: "vic3", l: "zh-Hans", q: "无结果词条", src: "modal", n: 0, z: 1 },
    ]);
  });

  it("throttles tool calc actions per tool (15s) while allowing immediate explicit solve and non-calc actions", () => {
    setMockEnv({ hostname: "www.vic3database.org", protocol: "https:" });
    let fakeNow = 100_000;
    __configureTelemetryForTest({
      now: () => fakeNow,
      sendBeaconFn: () => true,
    });

    trackToolAction({ siteId: "vic3", locale: "zh-Hans", tool: "output_calc", action: "open" });
    trackToolAction({ siteId: "vic3", locale: "zh-Hans", tool: "output_calc", action: "calc" });
    // Within 15s -> throttled
    fakeNow += 14_999;
    trackToolAction({ siteId: "vic3", locale: "zh-Hans", tool: "output_calc", action: "calc" });
    // Different tool is not throttled
    trackToolAction({ siteId: "vic3", locale: "zh-Hans", tool: "industry_planner", action: "calc" });
    // Explicit solve with throttleMs=0 passes immediately
    trackToolAction({ siteId: "vic3", locale: "zh-Hans", tool: "company_solver", action: "calc", throttleMs: 0 });
    trackToolAction({ siteId: "vic3", locale: "zh-Hans", tool: "company_solver", action: "calc", throttleMs: 0 });
    // Past 15s -> output_calc allowed again
    fakeNow += 1;
    trackToolAction({ siteId: "vic3", locale: "zh-Hans", tool: "output_calc", action: "calc" });
    // Non-calc actions never throttled
    trackToolAction({ siteId: "vic3", locale: "zh-Hans", tool: "output_calc", action: "share" });

    const q = __getTelemetryQueueForTest();
    expect(q.map((ev) => (ev.e === "tool" ? `${ev.t}:${ev.a}` : ev.e))).toEqual([
      "output_calc:open",
      "output_calc:calc",
      "industry_planner:calc",
      "company_solver:calc",
      "company_solver:calc",
      "output_calc:calc",
      "output_calc:share",
    ]);
  });

  it("normalizes route paths without query/hash and filters no-op switches", () => {
    expect(normalizeTelemetryRoutePath("/building/output/?b=steel#top")).toBe("/building/output");
    expect(normalizeTelemetryRoutePath("///")).toBe("/");

    setMockEnv({ hostname: "www.vic3database.org", protocol: "https:" });
    __configureTelemetryForTest({ sendBeaconFn: () => true });

    trackSwitch({ siteId: "vic3", locale: "en", kind: "locale", from: "en", to: "en" });
    trackSwitch({ siteId: "vic3", locale: "ja", kind: "locale", from: "en", to: "ja" });
    trackMapLayer({ siteId: "real-world-resources", locale: "en", mode: "delta", key: "building_oil_rig" });

    expect(__getTelemetryQueueForTest()).toEqual([
      { e: "switch", s: "vic3", l: "ja", k: "locale", from: "en", to: "ja" },
      { e: "map", s: "erwr", l: "en", m: "delta", k: "building_oil_rig" },
    ]);
  });
});
