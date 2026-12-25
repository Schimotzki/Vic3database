import { useEffect, useState } from "react";

interface PinyinProGlobal {
  pinyin?: (
    text: string,
    options?: { toneType?: "none" | "symbol" | "num"; type?: "string" | "array"; pattern?: "pinyin" | "first" },
  ) => string | string[];
}

let loadPromise: Promise<boolean> | null = null;
const MAX_PINYIN_CACHE_ENTRIES = 6000;
const pinyinCache = new Map<string, string>();
const PINYIN_SCRIPT_SRC = "/assets/pinyin-pro.min.js?v=3.26.0";

function getPinyinPro(): PinyinProGlobal | null {
  return ((globalThis as Record<string, unknown>).pinyinPro as PinyinProGlobal | undefined) || null;
}

export function isPinyinLoaded(): boolean {
  return Boolean(getPinyinPro()?.pinyin);
}

/**
 * Lazily loads `/assets/pinyin-pro.min.js` once in the browser so Chinese pinyin
 * full-spelling & initial-letter search works with zero initial bundle overhead.
 */
export function ensurePinyinLoaded(): Promise<boolean> {
  if (isPinyinLoaded()) return Promise.resolve(true);
  if (typeof document === "undefined") return Promise.resolve(false);
  if (!loadPromise) {
    loadPromise = new Promise<boolean>((resolve) => {
      const script = document.createElement("script");
      script.src = PINYIN_SCRIPT_SRC;
      script.async = true;
      script.onload = () => {
        const loaded = isPinyinLoaded();
        if (!loaded) {
          loadPromise = null;
          script.remove();
        }
        resolve(loaded);
      };
      script.onerror = () => {
        loadPromise = null;
        script.remove();
        resolve(false);
      };
      document.head.appendChild(script);
    });
  }
  return loadPromise;
}

export function usePinyinReady(): boolean {
  const [ready, setReady] = useState<boolean>(() => isPinyinLoaded());
  useEffect(() => {
    if (ready) return;
    let cancelled = false;
    void ensurePinyinLoaded().then((ok) => {
      if (!cancelled && ok) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [ready]);
  return ready;
}

export function pinyinSearchTokens(text: string): string {
  const raw = String(text || "").trim();
  if (!raw || !/[\u4e00-\u9fff]/.test(raw)) return "";
  const cached = pinyinCache.get(raw);
  if (cached !== undefined) return cached;
  const api = getPinyinPro();
  if (!api?.pinyin) return "";
  try {
    const arr = api.pinyin(raw, { toneType: "none", type: "array" });
    if (!Array.isArray(arr) || arr.length === 0) {
      if (pinyinCache.size >= MAX_PINYIN_CACHE_ENTRIES) pinyinCache.clear();
      pinyinCache.set(raw, "");
      return "";
    }
    const full = arr.join("").toLowerCase();
    const initials = arr.map((seg) => (seg ? seg[0] : "")).join("").toLowerCase();
    const tokens = `${full} ${initials}`;
    if (pinyinCache.size >= MAX_PINYIN_CACHE_ENTRIES) pinyinCache.clear();
    pinyinCache.set(raw, tokens);
    return tokens;
  } catch {
    return "";
  }
}

export function matchesSearchWithPinyin(
  query: string,
  primaryLabel: string,
  ...extraTerms: Array<string | undefined | null>
): boolean {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  if (primaryLabel.toLowerCase().includes(q)) return true;
  for (const term of extraTerms) {
    if (term && term.toLowerCase().includes(q)) return true;
  }
  const py = pinyinSearchTokens(primaryLabel);
  if (py && py.includes(q)) return true;
  for (const term of extraTerms) {
    if (!term) continue;
    const termPy = pinyinSearchTokens(term);
    if (termPy && termPy.includes(q)) return true;
  }
  return false;
}
