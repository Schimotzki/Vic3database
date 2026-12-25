import { isChineseLocale } from "@/core/locales-config";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { SaveTechSimulatorPresetBar } from "@/components/save/SaveToolBars";
import { useApp } from "@/core/app-context";
import { trackToolAction } from "@/core/telemetry";
import {
  getCountryDisplayName,
  isCountryFlagTrue,
  sortCountries,
} from "@/core/domain/country-engine";
import {
  TECHNOLOGY_CATEGORIES,
  TECHNOLOGY_CATEGORY_META,
  getCountryOwnedTechSet,
  getTechnologyCategoryLabel,
  getTechnologyEraLabel,
  isTechnologyCategory,
  isTechnologyUnresearchable,
  resolveTechnologyEras,
  resolveTechnologyIconUrl,
  type TechnologyCategory,
} from "@/core/domain/technology-engine";
import {
  DEFAULT_RESEARCH_SIMULATOR_CONFIG,
  FREE_SPEECH_LAW_MODIFIERS,
  SIMULATOR_MODIFIER_PRESETS,
  TRADE_POLICY_LAW_MODIFIERS,
  UNIVERSITY_PM_INNOVATION,
  collectRequiredPathKeys,
  extractCountryStartingLawConfig,
  getEraNumber,
  simulateTechnologyResearchPlan,
  sortTechsTopologicallyForQueue,
  suggestOptimalSpreadQueue,
  toggleUnlockedTechWithDeps,
  type FreeSpeechLawKey,
  type PowerBlocResearchTier,
  type ResearchSimulatorConfig,
  type SpreadSimulationMode,
  type TradePolicyLawKey,
  type UniversityPmKey,
} from "@/core/domain/technology-simulator";
import { entityText, formatNumber, tLocale, pickBilingualText } from "@/core/i18n";
import { siteDisplayTitle } from "@/core/site-manifest";
import type { CountryRecord, Locale, TechnologyRecord } from "@/core/types";
import "@/styles/tech-simulator.css";

type PickerInteractionMode = "unlock" | "target" | "queue";

const LITERACY_PRESETS = [20, 40, 60, 80, 100] as const;
const SCHOOL_LEVELS = [0, 1, 2, 3, 4, 5] as const;
const FEATURED_COUNTRY_TAGS = [
  "GBR",
  "FRA",
  "PRU",
  "RUS",
  "AUS",
  "USA",
  "CHI",
  "JAP",
  "TUR",
  "SPA",
  "SAR",
  "BRZ",
] as const;

function fmtSignedPct(val: number): string {
  const pct = Math.round(val * 1000) / 10;
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

function fmtDurationBrief(weeks: number, locale: Locale, _isEn?: boolean): string {
  if (weeks >= 5200) {
    return tLocale(locale, "v2.ui.e4afa60e", ">5,200w (>100y)");
  }
  const yrs = Math.round((weeks / 52) * 10) / 10;
  return tLocale(locale, "v2.ui.87ededa4", "{v0}w ({v1}y)", { v0: formatNumber(weeks, locale, 0), v1: yrs });
}

export function TechSimulatorPage() {
  const {
    route,
    manifest,
    locale,
    dataset,
    i18n,
    ensureChunks,
    navigate,
    buildHref,
  } = useApp();
  const isEn = !isChineseLocale(locale);

  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<TechnologyCategory>("production");
  const [targetKey, setTargetKey] = useState<string>("");
  const [selectedCountryTag, setSelectedCountryTag] = useState<string>("");
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [unlockedKeys, setUnlockedKeys] = useState<Set<string>>(() => new Set());
  const countryPickerRef = useRef<HTMLDivElement | null>(null);
  const [pickerMode, setPickerMode] = useState<PickerInteractionMode>("unlock");
  const [config, setConfig] = useState<ResearchSimulatorConfig>(
    DEFAULT_RESEARCH_SIMULATOR_CONFIG,
  );
  // String drafts for numeric inputs so clearing or typing "-" never snaps back to 0 mid-edit
  const [uniDraft, setUniDraft] = useState<string>(
    String(DEFAULT_RESEARCH_SIMULATOR_CONFIG.universityLevels),
  );
  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({
    customInnovationAdd: "0",
    customInnovationMult: "0",
    customInnovationCapAdd: "0",
    customTechSpreadAdd: "0",
    customTechSpreadMult: "0",
    customResearchSpeedMult: "0",
    customAheadPenaltyMult: "0",
  });
  const [pickerCollapsed, setPickerCollapsed] = useState(false);
  const initializedFromQueryRef = useRef(false);
  const telemetryCtxRef = useRef({ siteId: manifest.id, locale });
  telemetryCtxRef.current = { siteId: manifest.id, locale };
  const openedSiteRef = useRef<string | null>(null);
  const calcInitRef = useRef(false);

  useEffect(() => {
    if (openedSiteRef.current === manifest.id) return;
    openedSiteRef.current = manifest.id;
    calcInitRef.current = false;
    trackToolAction({
      siteId: manifest.id,
      locale: telemetryCtxRef.current.locale,
      tool: "tech_sim",
      action: "open",
    });
  }, [manifest.id]);

  useEffect(() => {
    if (loading || !initializedFromQueryRef.current || !targetKey) return;
    if (!calcInitRef.current) {
      calcInitRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      const ctx = telemetryCtxRef.current;
      trackToolAction({ siteId: ctx.siteId, locale: ctx.locale, tool: "tech_sim", action: "calc" });
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [loading, config, unlockedKeys, targetKey, activeCategory, selectedCountryTag]);

  // Load technology, country, region, law chunks
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    ensureChunks(["technology", "country", "region", "law"])
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, route.siteId, route.versionParam]);

  const technologies = dataset?.technologies ?? [];
  const eras = useMemo(
    () => resolveTechnologyEras(dataset?.technologyEras),
    [dataset?.technologyEras],
  );
  const countries = dataset?.countries ?? [];
  const stateRegions = dataset?.stateRegions ?? [];
  const laws = dataset?.laws ?? [];

  const techByKey = useMemo(
    () => new Map(technologies.map((t) => [t.key, t])),
    [technologies],
  );
  const countryByTag = useMemo(
    () => new Map(countries.map((c) => [c.tag, c])),
    [countries],
  );
  const stateRegionByKey = useMemo(
    () => new Map(stateRegions.map((s) => [s.key, s])),
    [stateRegions],
  );
  const geoRegionByKey = useMemo(
    () => new Map((dataset?.geographicRegions ?? []).map((g) => [g.key, g])),
    [dataset?.geographicRegions],
  );
  const lawByKey = useMemo(
    () => new Map(laws.map((l) => [l.key, l])),
    [laws],
  );

  const countryNameCtx = useMemo(
    () => ({
      i18n,
      byTag: countryByTag,
      byStateRegion: stateRegionByKey,
      byGeographicRegion: geoRegionByKey,
      byLaw: lawByKey,
    }),
    [i18n, countryByTag, stateRegionByKey, geoRegionByKey, lawByKey],
  );

  const countrySortCtx = useMemo(
    () => ({ i18n, byStateRegion: stateRegionByKey }),
    [i18n, stateRegionByKey],
  );

  const startingCountriesSorted = useMemo(() => {
    const existing = countries.filter((c) => isCountryFlagTrue(c.existsAtStart));
    return sortCountries(existing, "rank", "asc", countrySortCtx);
  }, [countries, countrySortCtx]);

  const pickerCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) {
      const featured = FEATURED_COUNTRY_TAGS.map((tag) => countryByTag.get(tag)).filter(
        (c): c is CountryRecord => Boolean(c && isCountryFlagTrue(c.existsAtStart)),
      );
      const featuredSet = new Set(featured.map((c) => c.tag));
      const rest = startingCountriesSorted.filter((c) => !featuredSet.has(c.tag)).slice(0, 40);
      return [...featured, ...rest];
    }
    return startingCountriesSorted
      .filter((c) => {
        const name = getCountryDisplayName(c, countryNameCtx).displayName.toLowerCase();
        return c.tag.toLowerCase().includes(q) || name.includes(q);
      })
      .slice(0, 50);
  }, [countrySearch, countryByTag, startingCountriesSorted, countryNameCtx]);

  // Close searchable country popover on outside click or Escape
  useEffect(() => {
    if (!countryPickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (countryPickerRef.current && !countryPickerRef.current.contains(e.target as Node)) {
        setCountryPickerOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCountryPickerOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [countryPickerOpen]);

  // Document title sync
  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    document.title = `${tLocale(locale, "v2.ui.644a9feb", "Tech Research Simulator")} - ${siteName}`;
  }, [manifest, locale, isEn, i18n]);

  // Initialize from URL query (?target=compression_ignition&country=CHI) once data is ready
  useEffect(() => {
    if (technologies.length === 0 || initializedFromQueryRef.current) return;
    initializedFromQueryRef.current = true;

    const qTarget = (route.query.get("target") || "").trim();
    const qCountry = (route.query.get("country") || "").trim().toUpperCase();
    const qCat = (route.query.get("cat") || "").trim();

    let resolvedCategory: TechnologyCategory = "production";
    let resolvedTarget = "";
    const targetRec = qTarget ? techByKey.get(qTarget) : null;
    if (targetRec && !isTechnologyUnresearchable(targetRec)) {
      resolvedTarget = targetRec.key;
      if (isTechnologyCategory(targetRec.category)) {
        resolvedCategory = targetRec.category;
      }
    } else if (isTechnologyCategory(qCat)) {
      resolvedCategory = qCat;
    }

    if (!resolvedTarget) {
      // Pick a sensible mid-era default tech (e.g. railways / ironclad_tech / feminism)
      const fallbackByCat: Record<TechnologyCategory, string> = {
        production: "railways",
        military: "ironclad_tech",
        society: "feminism",
      };
      const preferred = techByKey.get(fallbackByCat[resolvedCategory]);
      resolvedTarget =
        preferred?.key ||
        technologies.find(
          (t) => t.category === resolvedCategory && !isTechnologyUnresearchable(t),
        )?.key ||
        "";
    }

    setActiveCategory(resolvedCategory);
    setTargetKey(resolvedTarget);

    if (qCountry && countryByTag.has(qCountry)) {
      const country = countryByTag.get(qCountry)!;
      setSelectedCountryTag(country.tag);
      setUnlockedKeys(getCountryOwnedTechSet(country, technologies));
      const lawInit = extractCountryStartingLawConfig(country);
      setConfig((prev) => ({
        ...prev,
        freeSpeechLaw: lawInit.freeSpeechLaw,
        tradePolicyLaw: lawInit.tradePolicyLaw,
        activePresetIds: [
          ...prev.activePresetIds.filter(
            (id) => id !== "law_traditionalism" && id !== "law_no_schools",
          ),
          ...lawInit.lawPresetIds,
        ],
      }));
    }
  }, [technologies, techByKey, countryByTag, route.query]);

  // Reset initialization flag on site switch
  useEffect(() => {
    initializedFromQueryRef.current = false;
  }, [route.siteId]);

  // Keep URL query (?target=...&country=...) synchronized for refresh & sharing
  useEffect(() => {
    if (!initializedFromQueryRef.current || !targetKey) return;
    const nextQuery: Record<string, string> = { target: targetKey };
    if (selectedCountryTag) nextQuery.country = selectedCountryTag;
    const curTarget = route.query.get("target") || "";
    const curCountry = (route.query.get("country") || "").toUpperCase();
    if (curTarget === targetKey && curCountry === selectedCountryTag) return;
    navigate("/technology/simulator", { query: nextQuery, replace: true });
  }, [targetKey, selectedCountryTag, route.query, navigate]);

  const categoryTechs = useMemo(
    () =>
      technologies.filter(
        (t) => t.category === activeCategory && !isTechnologyUnresearchable(t),
      ),
    [technologies, activeCategory],
  );

  // Ensure targetKey always belongs to activeCategory
  const effectiveTargetTech: TechnologyRecord | null = useMemo(() => {
    const current = targetKey ? techByKey.get(targetKey) : null;
    if (current && current.category === activeCategory && !isTechnologyUnresearchable(current)) {
      return current;
    }
    const era3 = categoryTechs.find((t) => getEraNumber(t.era) === 3);
    return era3 || categoryTechs[categoryTechs.length - 1] || categoryTechs[0] || null;
  }, [targetKey, techByKey, activeCategory, categoryTechs]);

  const effectiveTargetKey = effectiveTargetTech?.key || "";

  const requiredPathKeys = useMemo(
    () =>
      effectiveTargetKey
        ? collectRequiredPathKeys(effectiveTargetKey, techByKey)
        : new Set<string>(),
    [effectiveTargetKey, techByKey],
  );

  // Group category technologies by era (Era I..V)
  const techsByEra = useMemo(() => {
    return eras.map((era) => ({
      era,
      eraNum: getEraNumber(era.key),
      items: categoryTechs
        .filter((t) => t.era === era.key)
        .sort((a, b) =>
          entityText(i18n, a, "name", a.key).localeCompare(
            entityText(i18n, b, "name", b.key),
            tLocale(locale, "v2.ui.30cd3cfc", "en"),
          ),
        ),
    }));
  }, [eras, categoryTechs, i18n, locale]);

  // Filter specifiedSpreadQueue to active category & not already unlocked
  const activeSpecifiedQueue = useMemo(
    () =>
      config.specifiedSpreadQueue.filter((k) => {
        const rec = techByKey.get(k);
        return Boolean(
          rec &&
            rec.category === activeCategory &&
            !isTechnologyUnresearchable(rec) &&
            !unlockedKeys.has(k),
        );
      }),
    [config.specifiedSpreadQueue, techByKey, activeCategory, unlockedKeys],
  );

  const effectiveConfig = useMemo<ResearchSimulatorConfig>(
    () => ({
      ...config,
      specifiedSpreadQueue: activeSpecifiedQueue,
    }),
    [config, activeSpecifiedQueue],
  );

  // Live Simulation Output + Lightweight 3-Mode Comparison Strip
  const simulation = useMemo(() => {
    if (!effectiveTargetKey || technologies.length === 0) return null;
    return simulateTechnologyResearchPlan(
      effectiveTargetKey,
      technologies,
      techByKey,
      eras,
      effectiveConfig,
      unlockedKeys,
    );
  }, [effectiveTargetKey, technologies, techByKey, eras, effectiveConfig, unlockedKeys]);

  const modeComparison = useMemo(() => {
    if (!effectiveTargetKey || technologies.length === 0 || !simulation || simulation.alreadyOwned) {
      return null;
    }
    const noSpreadWeeks =
      effectiveConfig.spreadMode === "none"
        ? simulation.totalWeeks
        : (simulateTechnologyResearchPlan(
            effectiveTargetKey,
            technologies,
            techByKey,
            eras,
            { ...effectiveConfig, spreadMode: "none" },
            unlockedKeys,
          )?.totalWeeks ?? simulation.totalWeeks);
    const randomP50Weeks =
      effectiveConfig.spreadMode === "random"
        ? simulation.p50Weeks
        : (simulateTechnologyResearchPlan(
            effectiveTargetKey,
            technologies,
            techByKey,
            eras,
            { ...effectiveConfig, spreadMode: "random" },
            unlockedKeys,
          )?.p50Weeks ?? noSpreadWeeks);
    const specifiedWeeks =
      effectiveConfig.spreadMode === "specified"
        ? simulation.totalWeeks
        : activeSpecifiedQueue.length > 0
          ? (simulateTechnologyResearchPlan(
              effectiveTargetKey,
              technologies,
              techByKey,
              eras,
              { ...effectiveConfig, spreadMode: "specified" },
              unlockedKeys,
            )?.totalWeeks ?? null)
          : null;
    return { noSpreadWeeks, randomP50Weeks, specifiedWeeks };
  }, [
    effectiveTargetKey,
    technologies,
    techByKey,
    eras,
    effectiveConfig,
    unlockedKeys,
    simulation,
    activeSpecifiedQueue.length,
  ]);

  // Handlers
  const applyCountryBaseline = (tag: string) => {
    setSelectedCountryTag(tag);
    setCountryPickerOpen(false);
    setCountrySearch("");
    if (!tag) {
      setUnlockedKeys(new Set());
      setConfig((prev) => ({
        ...prev,
        freeSpeechLaw: "free_speech",
        tradePolicyLaw: "default",
        activePresetIds: prev.activePresetIds.filter(
          (id) => id !== "law_traditionalism" && id !== "law_no_schools",
        ),
      }));
      return;
    }
    const c = countryByTag.get(tag);
    if (c) {
      setUnlockedKeys(getCountryOwnedTechSet(c, technologies));
      const lawInit = extractCountryStartingLawConfig(c);
      setConfig((prev) => ({
        ...prev,
        freeSpeechLaw: lawInit.freeSpeechLaw,
        tradePolicyLaw: lawInit.tradePolicyLaw,
        activePresetIds: [
          ...prev.activePresetIds.filter(
            (id) => id !== "law_traditionalism" && id !== "law_no_schools",
          ),
          ...lawInit.lawPresetIds,
        ],
      }));
    }
  };

  const unlockTargetPrerequisitesOnly = () => {
    if (!effectiveTargetKey) return;
    setUnlockedKeys((prev) => {
      const next = new Set(prev);
      for (const k of requiredPathKeys) {
        if (k !== effectiveTargetKey) next.add(k);
      }
      next.delete(effectiveTargetKey);
      return next;
    });
  };

  const toggleEraAll = (eraNum: number) => {
    const inEra = categoryTechs.filter((t) => getEraNumber(t.era) === eraNum);
    if (pickerMode === "queue") {
      // In "Pick Spread Queue" mode, batch-add or remove all locked techs of this era to/from the spread queue
      // without ever mutating the player's unlocked technologies!
      const lockableInEra = inEra.filter((t) => !unlockedKeys.has(t.key));
      if (lockableInEra.length === 0) return;
      const queuedSet = new Set(activeSpecifiedQueue);
      const allQueued = lockableInEra.every((t) => queuedSet.has(t.key));
      setConfig((prev) => {
        if (allQueued) {
          const removeSet = new Set(lockableInEra.map((t) => t.key));
          return {
            ...prev,
            specifiedSpreadQueue: prev.specifiedSpreadQueue.filter((k) => !removeSet.has(k)),
          };
        }
        const existing = new Set(prev.specifiedSpreadQueue);
        const sortedNew = sortTechsTopologicallyForQueue(lockableInEra, unlockedKeys).filter(
          (k) => !existing.has(k),
        );
        return {
          ...prev,
          specifiedSpreadQueue: [...prev.specifiedSpreadQueue, ...sortedNew],
        };
      });
      return;
    }
    const allUnlocked = inEra.length > 0 && inEra.every((t) => unlockedKeys.has(t.key));
    setUnlockedKeys((prev) => {
      let next = new Set(prev);
      for (const t of inEra) {
        if (allUnlocked && next.has(t.key)) {
          next = toggleUnlockedTechWithDeps(next, t.key, technologies, techByKey);
        } else if (!allUnlocked && !next.has(t.key)) {
          next = toggleUnlockedTechWithDeps(next, t.key, technologies, techByKey);
        }
      }
      return next;
    });
  };

  const queueThroughEra = (maxEraNum: number) => {
    const eligible = categoryTechs.filter(
      (t) => !unlockedKeys.has(t.key) && getEraNumber(t.era) <= maxEraNum,
    );
    const ordered = sortTechsTopologicallyForQueue(eligible, unlockedKeys);
    setConfig((prev) => ({
      ...prev,
      spreadMode: "specified",
      specifiedSpreadQueue: ordered,
    }));
  };

  const unlockThroughEra = (maxEraNum: number) => {
    setUnlockedKeys((prev) => {
      const next = new Set(prev);
      for (const t of categoryTechs) {
        if (getEraNumber(t.era) <= maxEraNum) next.add(t.key);
        else next.delete(t.key);
      }
      return next;
    });
  };

  const clearCategoryUnlocked = () => {
    setUnlockedKeys((prev) => {
      const next = new Set(prev);
      for (const t of categoryTechs) next.delete(t.key);
      return next;
    });
  };

  const resetAllParameters = () => {
    setConfig(DEFAULT_RESEARCH_SIMULATOR_CONFIG);
    setUniDraft(String(DEFAULT_RESEARCH_SIMULATOR_CONFIG.universityLevels));
    setCustomDrafts({
      customInnovationAdd: "0",
      customInnovationMult: "0",
      customInnovationCapAdd: "0",
      customTechSpreadAdd: "0",
      customTechSpreadMult: "0",
      customResearchSpeedMult: "0",
      customAheadPenaltyMult: "0",
    });
  };

  const updateCustomNumericField = (
    field:
      | "customInnovationAdd"
      | "customInnovationMult"
      | "customInnovationCapAdd"
      | "customTechSpreadAdd"
      | "customTechSpreadMult"
      | "customResearchSpeedMult"
      | "customAheadPenaltyMult",
    rawVal: string,
    isPercent: boolean,
  ) => {
    setCustomDrafts((prev) => ({ ...prev, [field]: rawVal }));
    const trimmed = rawVal.trim();
    if (trimmed === "" || trimmed === "-" || trimmed === "+") {
      setConfig((prev) => ({ ...prev, [field]: 0 }));
      return;
    }
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      setConfig((prev) => ({ ...prev, [field]: isPercent ? num / 100 : num }));
    }
  };

  const addOrToggleQueue = (techKey: string) => {
    setConfig((prev) => {
      const exists = prev.specifiedSpreadQueue.includes(techKey);
      return {
        ...prev,
        specifiedSpreadQueue: exists
          ? prev.specifiedSpreadQueue.filter((k) => k !== techKey)
          : [...prev.specifiedSpreadQueue, techKey],
      };
    });
  };

  const moveQueueItem = (techKey: string, delta: -1 | 1) => {
    setConfig((prev) => {
      const list = [...activeSpecifiedQueue];
      const idx = list.indexOf(techKey);
      const nextIdx = idx + delta;
      if (idx < 0 || nextIdx < 0 || nextIdx >= list.length) return prev;
      [list[idx], list[nextIdx]] = [list[nextIdx], list[idx]];
      return { ...prev, specifiedSpreadQueue: list };
    });
  };

  const fillRecommendedSpreadQueue = () => {
    if (!effectiveTargetKey) return;
    const suggested = suggestOptimalSpreadQueue(
      effectiveTargetKey,
      categoryTechs,
      techByKey,
      unlockedKeys,
    );
    setConfig((prev) => ({
      ...prev,
      spreadMode: "specified",
      specifiedSpreadQueue: suggested,
    }));
  };

  const handleTechCardClick = (tech: TechnologyRecord) => {
    if (pickerMode === "unlock") {
      setUnlockedKeys((prev) =>
        toggleUnlockedTechWithDeps(prev, tech.key, technologies, techByKey),
      );
      return;
    }
    if (pickerMode === "target") {
      setTargetKey(tech.key);
      return;
    }
    // pickerMode === "queue"
    if (unlockedKeys.has(tech.key)) return;
    addOrToggleQueue(tech.key);
  };

  const togglePreset = (presetId: string) => {
    setConfig((prev) => {
      const exists = prev.activePresetIds.includes(presetId);
      return {
        ...prev,
        activePresetIds: exists
          ? prev.activePresetIds.filter((id) => id !== presetId)
          : [...prev.activePresetIds, presetId],
      };
    });
  };

  const handleRerollRandom = () => {
    trackToolAction({ siteId: manifest.id, locale, tool: "tech_sim", action: "calc", throttleMs: 0 });
    setConfig((prev) => ({ ...prev, randomSeed: prev.randomSeed + 1 }));
  };

  const switchSpreadMode = (mode: SpreadSimulationMode) => {
    setConfig((prev) => ({ ...prev, spreadMode: mode }));
    if (mode === "specified" && activeSpecifiedQueue.length === 0) {
      setPickerMode("queue");
    } else if (mode !== "specified" && pickerMode === "queue") {
      setPickerMode("unlock");
    }
  };

  const unlockedInCategoryCount = categoryTechs.filter((t) => unlockedKeys.has(t.key)).length;
  const spreadFinishWeekByKey = useMemo(() => {
    const map = new Map<string, number>();
    if (!simulation) return map;
    for (const step of simulation.steps) {
      if (step.completedBy === "spread") {
        map.set(step.techKey, step.finishWeek);
      }
    }
    return map;
  }, [simulation]);
  const selectedCountry: CountryRecord | null = selectedCountryTag
    ? countryByTag.get(selectedCountryTag) ?? null
    : null;
  const selectedCountryLabel = selectedCountry
    ? `${selectedCountry.tag} ${getCountryDisplayName(selectedCountry, countryNameCtx).displayName}`
    : "";

  const backToTreePath = effectiveTargetKey
    ? `/technology/${encodeURIComponent(effectiveTargetKey)}`
    : `/technology/tree/${activeCategory}`;
  const backToTreeQuery: Record<string, string> = { view: "tree" };
  if (selectedCountryTag) backToTreeQuery.country = selectedCountryTag;

  const presetGroups: Array<{
    key: "law" | "ig" | "company" | "event";
    zh: string;
    en: string;
  }> = [
    { key: "law", zh: "经济 / 教育法", en: "Economy & Education Laws" },
    { key: "ig", zh: "利益集团特质", en: "Interest Group Traits" },
    { key: "company", zh: "公司繁荣度", en: "Company Prosperity" },
    { key: "event", zh: "日志 / 事件 / 决议", en: "Journal Entries & Events" },
  ];

  const onSpaLink = (
    e: React.MouseEvent<HTMLAnchorElement>,
    path: string,
    query?: Record<string, string>,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(path, query ? { query } : undefined);
  };

  return (
    <div className="v2-tsim-shell">
      {/* Unified 36px Workbench Toolbar */}
      <section className="v2-card v2-tsim-toolbar">
        <div className="v2-tsim-toolbar-row">
          {/* 3 Official Categories */}
          <div className="v2-tsim-cat-tabs" role="tablist">
            {TECHNOLOGY_CATEGORIES.map((cat) => {
              const meta = TECHNOLOGY_CATEGORY_META[cat];
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`v2-btn v2-btn-sm ${active ? "is-active" : ""}`}
                  onClick={() => setActiveCategory(cat)}
                >
                  <img className="v2-tsim-cat-icon" src={meta.icon} alt="" aria-hidden="true" />
                  <span>{pickBilingualText(locale, meta.zh, meta.en)}</span>
                </button>
              );
            })}
          </div>

          {/* 1836 Country Searchable Popover Importer */}
          <div ref={countryPickerRef} className="v2-tsim-country-picker">
            <span className="v2-tsim-country-label">
              {tLocale(locale, "v2.ui.4e76700e", "1836 Country:")}
            </span>
            <button
              type="button"
              className={`v2-btn v2-btn-sm v2-tsim-country-trigger ${selectedCountry ? "is-active" : ""}`}
              aria-expanded={countryPickerOpen}
              onClick={() => setCountryPickerOpen((v) => !v)}
            >
              <LucideIcon name="flag" size={14} />
              <span>
                {selectedCountry
                  ? selectedCountryLabel
                  : tLocale(locale, "v2.ui.cb0e92d4", "Select or search country…")}
              </span>
              <LucideIcon name="chevron-down" size={13} />
            </button>
            {selectedCountry ? (
              <button
                type="button"
                className="v2-btn v2-btn-sm v2-tsim-country-clear"
                aria-label={tLocale(locale, "v2.ui.0fd14151", "Clear country baseline")}
                title={tLocale(locale, "v2.ui.0fd14151", "Clear country baseline")}
                onClick={() => applyCountryBaseline("")}
              >
                <LucideIcon name="x" size={13} />
              </button>
            ) : null}

            {countryPickerOpen ? (
              <div className="v2-tsim-country-popover" role="listbox">
                <div className="v2-tsim-country-search-box">
                  <LucideIcon name="search" size={14} />
                  <input
                    type="search"
                    value={countrySearch}
                    placeholder={
                      tLocale(locale, "v2.ui.6bf5b9b9", "Search country name or TAG (e.g. GBR, CHI)…")
                    }
                    onChange={(e) => setCountrySearch(e.target.value)}
                    autoFocus
                  />
                </div>
                <div className="v2-tsim-country-options">
                  {selectedCountry ? (
                    <button
                      type="button"
                      className="v2-tsim-country-opt is-clear"
                      onClick={() => applyCountryBaseline("")}
                    >
                      {tLocale(locale, "v2.ui.d6daa0c7", "Custom / Blank Baseline")}
                    </button>
                  ) : null}
                  {pickerCountries.length === 0 ? (
                    <div className="v2-tsim-country-empty">
                      {tLocale(locale, "v2.ui.177d4e3c", "No matching countries.")}
                    </div>
                  ) : (
                    pickerCountries.map((c) => {
                      const name = getCountryDisplayName(c, countryNameCtx).displayName;
                      const active = c.tag === selectedCountryTag;
                      return (
                        <button
                          key={c.tag}
                          type="button"
                          role="option"
                          aria-selected={active}
                          className={`v2-tsim-country-opt ${active ? "is-active" : ""}`}
                          onClick={() => applyCountryBaseline(c.tag)}
                        >
                          <code className="v2-tsim-country-tag">{c.tag}</code>
                          <span className="v2-tsim-country-name">{name}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : null}
          </div>

          <div className="v2-tsim-toolbar-actions">
            <button
              type="button"
              className="v2-btn v2-btn-sm"
              onClick={resetAllParameters}
            >
              <LucideIcon name="rotate-ccw" size={14} />
              <span>{tLocale(locale, "v2.ui.a4a1e34f", "Reset Params")}</span>
            </button>
            <a
              className="v2-btn v2-btn-sm"
              href={buildHref(backToTreePath, { query: backToTreeQuery })}
              onClick={(e) => onSpaLink(e, backToTreePath, backToTreeQuery)}
            >
              <LucideIcon name="git-branch" size={14} />
              <span>{tLocale(locale, "v2.ui.09134f66", "Open in Tech Tree")}</span>
            </a>
          </div>
        </div>
      </section>

      <SaveTechSimulatorPresetBar
        countryByTag={countryByTag}
        techByKey={techByKey}
        currentCountryTag={selectedCountryTag}
        currentUnlockedKeys={unlockedKeys}
        onApplyTechSave={({ countryTag, unlockedKeys: nextUnlocked }) => {
          setSelectedCountryTag(countryTag);
          setUnlockedKeys(nextUnlocked);
        }}
      />

      {loading && technologies.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.3e0b0e15", "Loading technology database…")}
          </p>
        </div>
      ) : (
        <>
          {/* STEP 1: Interactive 5-Era Technology State & Target Picker */}
          <section className="v2-card v2-tsim-picker-card">
            <div className="v2-tsim-picker-head">
              <div className="v2-tsim-picker-title-group">
                <h1>
                  {tLocale(locale, "v2.ui.41646dc4", "Technology Research Simulator")}
                </h1>
                <div className="v2-tsim-mode-pills" role="radiogroup" aria-label={tLocale(locale, "v2.ui.e861edd6", "Click action")}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={pickerMode === "unlock"}
                    className={`v2-tsim-mode-pill ${pickerMode === "unlock" ? "is-active" : ""}`}
                    onClick={() => setPickerMode("unlock")}
                  >
                    {tLocale(locale, "v2.ui.0620cd47", "1. Toggle Unlocked")}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={pickerMode === "target"}
                    className={`v2-tsim-mode-pill ${pickerMode === "target" ? "is-active" : ""}`}
                    onClick={() => setPickerMode("target")}
                  >
                    {tLocale(locale, "v2.ui.7550d61f", "2. Set Target Tech")}
                  </button>
                  {config.spreadMode === "specified" ? (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={pickerMode === "queue"}
                      className={`v2-tsim-mode-pill ${pickerMode === "queue" ? "is-active" : ""}`}
                      onClick={() => setPickerMode("queue")}
                    >
                      {tLocale(locale, "v2.ui.174eaf81", "3. Pick Spread Queue")}
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="v2-tsim-quick-eras">
                {pickerMode === "queue" ? (
                  <>
                    <span className="v2-muted tnum" style={{ fontSize: "12px" }}>
                      {tLocale(locale, "v2.ui.8babb524", "Queued for Spread: {v0}", { v0: activeSpecifiedQueue.length })}
                    </span>
                    {[1, 2, 3, 4].map((eNum) => (
                      <button
                        key={eNum}
                        type="button"
                        className="v2-tsim-preset-btn tnum"
                        onClick={() => queueThroughEra(eNum)}
                      >
                        {tLocale(locale, "v2.ui.91e0687d", "Queue E1–E{v0}", { v0: eNum })}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="v2-tsim-preset-btn"
                      onClick={() =>
                        setConfig((prev) => ({ ...prev, specifiedSpreadQueue: [] }))
                      }
                    >
                      {tLocale(locale, "v2.ui.dc630e1a", "Clear Queue")}
                    </button>
                  </>
                ) : pickerMode === "unlock" ? (
                  <>
                    <span className="v2-muted tnum" style={{ fontSize: "12px" }}>
                      {tLocale(locale, "v2.ui.5bd449bc", "Unlocked: {v0}/{v1}", { v0: unlockedInCategoryCount, v1: categoryTechs.length })}
                    </span>
                    {[1, 2, 3, 4].map((eNum) => (
                      <button
                        key={eNum}
                        type="button"
                        className="v2-tsim-preset-btn tnum"
                        onClick={() => unlockThroughEra(eNum)}
                      >
                        {tLocale(locale, "v2.ui.69b9a130", "Unlock E1–E{v0}", { v0: eNum })}
                      </button>
                    ))}
                    {effectiveTargetKey ? (
                      <button
                        type="button"
                        className="v2-tsim-preset-btn"
                        title={
                          tLocale(locale, "v2.ui.33d7dd95", "Unlock all prerequisites of the target tech while keeping the target itself locked")
                        }
                        onClick={unlockTargetPrerequisitesOnly}
                      >
                        {tLocale(locale, "v2.ui.e0316443", "Unlock Target Prereqs")}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="v2-tsim-preset-btn"
                      onClick={clearCategoryUnlocked}
                    >
                      {tLocale(locale, "v2.ui.e733702b", "Clear Category")}
                    </button>
                  </>
                ) : (
                  <span className="v2-muted tnum" style={{ fontSize: "12px" }}>
                    {tLocale(locale, "v2.ui.f77855c4", "Unlocked: {v0}/{v1} · Click any card to set target", { v0: unlockedInCategoryCount, v1: categoryTechs.length })}
                  </span>
                )}
                <button
                  type="button"
                  className="v2-tsim-preset-btn"
                  aria-expanded={!pickerCollapsed}
                  onClick={() => setPickerCollapsed((v) => !v)}
                >
                  <LucideIcon name={pickerCollapsed ? "chevron-down" : "chevron-up"} size={13} />
                  <span>
                    {pickerCollapsed
                      ? pickBilingualText(locale, "展开选科网格", "Show Tech Grid")
                      : pickBilingualText(locale, "收起选科网格", "Hide Tech Grid")}
                  </span>
                </button>
                <button
                  type="button"
                  className="v2-tsim-preset-btn"
                  onClick={() => {
                    document
                      .getElementById("v2-tsim-workbench")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                >
                  <LucideIcon name="arrow-down" size={13} />
                  <span>{pickBilingualText(locale, "跳至排期汇总", "Jump to Results")}</span>
                </button>
              </div>
            </div>

            {!pickerCollapsed ? (
            <div className="v2-tsim-era-grid">
              {techsByEra.map(({ era, eraNum, items }) => {
                const doneInEra = items.filter((t) => unlockedKeys.has(t.key)).length;
                const lockableInEra = items.filter((t) => !unlockedKeys.has(t.key));
                const queuedInEra = lockableInEra.filter((t) =>
                  activeSpecifiedQueue.includes(t.key),
                ).length;
                const allQueuedInEra =
                  lockableInEra.length > 0 && queuedInEra === lockableInEra.length;
                return (
                  <div key={era.key} className="v2-tsim-era-col">
                    <div className="v2-tsim-era-col-head">
                      <strong className="tnum">
                        {getTechnologyEraLabel(era.key, eras, i18n)} ({doneInEra}/{items.length})
                      </strong>
                      {pickerMode === "queue" ? (
                        lockableInEra.length > 0 ? (
                          <button
                            type="button"
                            className={`v2-tsim-era-toggle-btn ${allQueuedInEra ? "is-queue-active" : ""}`}
                            onClick={() => toggleEraAll(eraNum)}
                          >
                            {allQueuedInEra
                              ? tLocale(locale, "v2.ui.75b3636e", "Dequeue Era")
                              : tLocale(locale, "v2.ui.2ddc6300", "Queue Era")}
                          </button>
                        ) : null
                      ) : pickerMode === "unlock" ? (
                        <button
                          type="button"
                          className="v2-tsim-era-toggle-btn"
                          onClick={() => toggleEraAll(eraNum)}
                        >
                          {doneInEra === items.length
                            ? tLocale(locale, "v2.ui.c8f1fb01", "Uncheck")
                            : tLocale(locale, "v2.ui.2c20e635", "All")}
                        </button>
                      ) : null}
                    </div>
                    <div className="v2-tsim-era-list">
                      {items.map((tech) => {
                        const unlocked = unlockedKeys.has(tech.key);
                        const isTarget = tech.key === effectiveTargetKey;
                        const isPathPrereq = !isTarget && requiredPathKeys.has(tech.key);
                        const queueIdx =
                          config.spreadMode === "specified"
                            ? activeSpecifiedQueue.indexOf(tech.key)
                            : -1;
                        const label = entityText(i18n, tech, "name", tech.key);
                        return (
                          <button
                            key={tech.key}
                            type="button"
                            className={`v2-tsim-tech-chip ${unlocked ? "is-unlocked" : ""} ${
                              isTarget ? "is-target" : ""
                            } ${isPathPrereq ? "is-path-prereq" : ""}`}
                            title={
                              pickerMode === "unlock"
                                ? tLocale(locale, "v2.ui.409b5ba4", "{v0} — Click to toggle unlocked (auto-syncs prerequisites)", { v0: label })
                                : pickerMode === "target"
                                  ? tLocale(locale, "v2.ui.f241273f", "Set {v0} as target technology", { v0: label })
                                  : tLocale(locale, "v2.ui.a603f02f", "Add/remove {v0} in specified spread queue", { v0: label })
                            }
                            onClick={() => handleTechCardClick(tech)}
                          >
                            <img
                              src={resolveTechnologyIconUrl(tech.icon, tech.key, route.siteId)}
                              alt=""
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.style.visibility = "hidden";
                              }}
                            />
                            <span className="v2-tsim-tech-chip-name">{label}</span>
                            {isTarget ? (
                              <span className="v2-tsim-chip-tag is-target">
                                {tLocale(locale, "v2.ui.96ca9adf", "Target")}
                              </span>
                            ) : queueIdx >= 0 ? (
                              <span className="v2-tsim-chip-tag is-queue tnum">
                                #{queueIdx + 1}
                              </span>
                            ) : unlocked ? (
                              <span className="v2-tsim-chip-tag is-done" aria-hidden="true">
                                ✓
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            ) : null}

            {!pickerCollapsed ? (
            <div className="v2-tsim-picker-legend">
              <div className="v2-tsim-legend-items">
                <span className="v2-tsim-legend-item">
                  <span className="v2-tsim-swatch is-unlocked" />
                  <span>{tLocale(locale, "v2.ui.9742d8b5", "Already Unlocked")}</span>
                </span>
                <span className="v2-tsim-legend-item">
                  <span className="v2-tsim-swatch is-target" />
                  <span>{tLocale(locale, "v2.ui.8b859b6e", "Target Technology")}</span>
                </span>
                <span className="v2-tsim-legend-item">
                  <span className="v2-tsim-swatch is-prereq" />
                  <span>{tLocale(locale, "v2.ui.dc729ebf", "Required Prerequisite")}</span>
                </span>
              </div>
              <span>
                {pickerMode === "unlock"
                  ? tLocale(locale, "v2.ui.d4880d1e", "Tip: Clicking a locked tech auto-unlocks its prerequisites; unchecking auto-unchecks dependents.")
                  : pickerMode === "target"
                    ? tLocale(locale, "v2.ui.ee876141", "Tip: Click any technology above to set it as your research target.")
                    : tLocale(locale, "v2.ui.19eee2d0", "Tip: Click locked technologies in the order you expect them to arrive via tech spread.")}
              </span>
            </div>
            ) : null}
          </section>

          {/* STEP 2 & 3: Left Parameters & Spread Mode + Right Live Calculation */}
          <div id="v2-tsim-workbench" className="v2-tsim-workbench">
            {/* LEFT: Parameters & Modifiers */}
            <div className="v2-tsim-controls-col">
              {/* Spread Scenario Selector */}
              <section className="v2-card v2-tsim-group">
                <div className="v2-tsim-group-head">
                  <h2>{tLocale(locale, "v2.ui.02829c25", "Technology Spread Scenario")}</h2>
                </div>

                <div className="v2-tsim-seg" role="radiogroup">
                  {(
                    [
                      {
                        id: "none",
                        zh: "吃不到扩散",
                        en: "No Spread",
                        hintZh: "无他国可提供扩散",
                        hintEn: "No external spread",
                      },
                      {
                        id: "random",
                        zh: "随机科技扩散",
                        en: "Random Spread",
                        hintZh: "先 E1→E2→E3… 可重掷",
                        hintEn: "E1→E2→E3… rerollable",
                      },
                      {
                        id: "specified",
                        zh: "指定科技扩散",
                        en: "Specified Queue",
                        hintZh: "自选接下来吃到的扩散",
                        hintEn: "Custom ordered queue",
                      },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={config.spreadMode === item.id}
                      className={`v2-tsim-seg-btn ${config.spreadMode === item.id ? "is-active" : ""}`}
                      onClick={() => switchSpreadMode(item.id)}
                    >
                      <strong>{pickBilingualText(locale, item.zh, item.en)}</strong>
                      <small>{pickBilingualText(locale, item.hintZh, item.hintEn)}</small>
                    </button>
                  ))}
                </div>

                {config.spreadMode === "random" ? (
                  <label className="v2-tsim-field-inline">
                    <span>{tLocale(locale, "v2.ui.0de978e7", "Other nations unlocked up to:")}</span>
                    <select
                      className="v2-select"
                      value={config.spreadMaxEra}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          spreadMaxEra: Number(e.target.value),
                        }))
                      }
                    >
                      {[1, 2, 3, 4, 5].map((eNum) => (
                        <option key={eNum} value={eNum}>
                          {getTechnologyEraLabel(`era_${eNum}`, eras, i18n)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}

                {config.spreadMode === "specified" ? (
                  <div className="v2-tsim-queue-box">
                    <div className="v2-tsim-queue-head">
                      <span style={{ fontSize: "12px", fontWeight: 600 }}>
                        {tLocale(locale, "v2.ui.3062526b", "Specified Spread Queue ({v0})", { v0: activeSpecifiedQueue.length })}
                      </span>
                      <div style={{ display: "inline-flex", gap: 4 }}>
                        <button
                          type="button"
                          className="v2-tsim-preset-btn"
                          onClick={() => {
                            setPickerMode("queue");
                            setPickerCollapsed(false);
                          }}
                        >
                          {tLocale(locale, "v2.ui.5a3929f9", "Pick on Grid")}
                        </button>
                        <button
                          type="button"
                          className="v2-tsim-preset-btn"
                          onClick={fillRecommendedSpreadQueue}
                        >
                          {tLocale(locale, "v2.ui.14760d3c", "Auto-Fill E1→E5")}
                        </button>
                        {activeSpecifiedQueue.length > 0 ? (
                          <button
                            type="button"
                            className="v2-tsim-preset-btn"
                            onClick={() =>
                              setConfig((prev) => ({ ...prev, specifiedSpreadQueue: [] }))
                            }
                          >
                            {tLocale(locale, "board.prestige.clearSearch", "Clear")}
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {activeSpecifiedQueue.length === 0 ? (
                      <p className="v2-tsim-subhint">
                        {tLocale(locale, "v2.ui.2dc97206", "Queue is empty. Switch the top picker to \"3. Pick Spread Queue\" and click technologies in order, or click \"Auto-Fill E1→E5\".")}
                      </p>
                    ) : (
                      <div className="v2-tsim-queue-list">
                        {activeSpecifiedQueue.map((k, idx) => {
                          const rec = techByKey.get(k);
                          const name = rec ? entityText(i18n, rec, "name", k) : k;
                          const prereqsPending = Boolean(
                            rec &&
                              (rec.prerequisites || []).some(
                                (pre) => !unlockedKeys.has(pre) && !activeSpecifiedQueue.slice(0, idx).includes(pre),
                              ),
                          );
                          return (
                            <div key={k} className="v2-tsim-queue-item">
                              <span className="v2-muted tnum">#{idx + 1}</span>
                              <img
                                src={resolveTechnologyIconUrl(rec?.icon, k, route.siteId)}
                                alt=""
                                onError={(e) => {
                                  e.currentTarget.style.visibility = "hidden";
                                }}
                              />
                              <span className="v2-tsim-queue-item-name">
                                {name}{" "}
                                <small className="v2-muted tnum">
                                  E{getEraNumber(rec?.era)}
                                </small>
                              </span>
                              {spreadFinishWeekByKey.has(k) ? (
                                <span className="v2-tsim-queue-done-tag tnum">
                                  {tLocale(locale, "v2.ui.7a65d2d8", "W{v0}", { v0: spreadFinishWeekByKey.get(k) })}
                                </span>
                              ) : prereqsPending ? (
                                <span
                                  className="v2-tsim-queue-wait-tag"
                                  title={
                                    tLocale(locale, "v2.ui.6fec0566", "Waiting for prerequisite(s) to unlock first")
                                  }
                                >
                                  {tLocale(locale, "v2.ui.6cfd179a", "Prereq")}
                                </span>
                              ) : (
                                <span className="v2-tsim-queue-idle-tag">
                                  {tLocale(locale, "v2.ui.eda394cc", "After goal")}
                                </span>
                              )}
                              <span className="v2-tsim-queue-actions">
                                <button
                                  type="button"
                                  className="v2-tsim-icon-btn"
                                  disabled={idx === 0}
                                  aria-label={tLocale(locale, "v2.ui.2b6b3bdc", "Move up")}
                                  onClick={() => moveQueueItem(k, -1)}
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  className="v2-tsim-icon-btn"
                                  disabled={idx === activeSpecifiedQueue.length - 1}
                                  aria-label={tLocale(locale, "v2.ui.acc0e627", "Move down")}
                                  onClick={() => moveQueueItem(k, 1)}
                                >
                                  ↓
                                </button>
                                <button
                                  type="button"
                                  className="v2-tsim-icon-btn"
                                  aria-label={tLocale(locale, "ui.remove", "Remove")}
                                  onClick={() => addOrToggleQueue(k)}
                                >
                                  ×
                                </button>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null}
              </section>

              {/* Literacy & Universities */}
              <section className="v2-card v2-tsim-group">
                <div className="v2-tsim-group-head">
                  <h2>{tLocale(locale, "v2.ui.06ab736e", "Literacy & Universities")}</h2>
                </div>

                <div className="v2-tsim-slider-block">
                  <div className="v2-tsim-slider-head">
                    <span>{tLocale(locale, "v2.ui.0d6308f3", "Literacy Rate")}</span>
                    <strong className="tnum">{config.literacyPct}%</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={config.literacyPct}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        literacyPct: Number(e.target.value),
                      }))
                    }
                  />
                  <div className="v2-tsim-preset-bar">
                    {LITERACY_PRESETS.map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        className={`v2-tsim-preset-btn tnum ${config.literacyPct === pct ? "is-active" : ""}`}
                        onClick={() => setConfig((prev) => ({ ...prev, literacyPct: pct }))}
                      >
                        {pct}%
                      </button>
                    ))}
                    <span className="v2-muted tnum" style={{ fontSize: "12.5px", marginLeft: "auto" }}>
                      {tLocale(locale, "v2.ui.55fa7acf", "Cap +{v0} · Spread +{v1}", { v0: Math.round(1.5 * config.literacyPct), v1: Math.round(0.75 * config.literacyPct) })}
                    </span>
                  </div>
                </div>

                <div className="v2-tsim-grid-2">
                  <label className="v2-tsim-field">
                    <span>{tLocale(locale, "v2.ui.dd2f173a", "University Levels")}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="v2-input tnum"
                      value={uniDraft}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^\d]/g, "");
                        setUniDraft(raw);
                        const num = raw === "" ? 0 : Math.min(2000, Number(raw));
                        setConfig((prev) => ({
                          ...prev,
                          universityLevels: Number.isFinite(num) ? num : 0,
                        }));
                      }}
                      onBlur={() => {
                        if (uniDraft === "") setUniDraft("0");
                      }}
                    />
                  </label>

                  <label className="v2-tsim-field">
                    <span>{tLocale(locale, "v2.ui.64a55354", "University PM")}</span>
                    <select
                      className="v2-select"
                      value={config.universityPm}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          universityPm: e.target.value as UniversityPmKey,
                        }))
                      }
                    >
                      {(Object.keys(UNIVERSITY_PM_INNOVATION) as UniversityPmKey[]).map((pmKey) => (
                        <option key={pmKey} value={pmKey}>
                          {pickBilingualText(locale, UNIVERSITY_PM_INNOVATION[pmKey].labelZh, UNIVERSITY_PM_INNOVATION[pmKey].labelEn)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </section>

              {/* Power Bloc Advanced Research I / II / III */}
              <section className="v2-card v2-tsim-group is-highlight">
                <div className="v2-tsim-group-head">
                  <h2>
                    {tLocale(locale, "v2.ui.d6d94ecd", "Power Bloc: Advanced Research × Schools")}
                  </h2>
                </div>

                <div className="v2-tsim-tier-row">
                  {([0, 1, 2, 3] as PowerBlocResearchTier[]).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      className={`v2-btn v2-btn-sm ${config.powerBlocResearchTier === tier ? "is-active" : ""}`}
                      onClick={() =>
                        setConfig((prev) => ({ ...prev, powerBlocResearchTier: tier }))
                      }
                    >
                      {tier === 0
                        ? tLocale(locale, "religion.none", "None")
                        : tLocale(locale, "v2.ui.5b6d60c2", "Tier {v0}", { v0: tier, v1: tier === 1 ? "I" : tier === 2 ? "II" : "III" })}
                    </button>
                  ))}
                </div>

                <div className="v2-tsim-school-row">
                  <span className="v2-muted" style={{ fontSize: "12px" }}>
                    {tLocale(locale, "v2.ui.016a1c6c", "Education Institution:")}
                  </span>
                  <div className="v2-tsim-preset-bar">
                    {SCHOOL_LEVELS.map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        className={`v2-tsim-preset-btn tnum ${config.schoolInstitutionLevel === lvl ? "is-active" : ""}`}
                        onClick={() =>
                          setConfig((prev) => ({ ...prev, schoolInstitutionLevel: lvl }))
                        }
                      >
                        Lv.{lvl}
                      </button>
                    ))}
                  </div>
                </div>

                {simulation && config.powerBlocResearchTier > 0 ? (
                  <div className="v2-tsim-pb-effects tnum">
                    <span className="v2-tsim-effect-pill is-pos">
                      {tLocale(locale, "v2.ui.660b891c", "Tech Spread")}{" "}
                      {fmtSignedPct(simulation.rates.powerBlocSpreadMult)}
                    </span>
                    {config.powerBlocResearchTier >= 2 ? (
                      <span className="v2-tsim-effect-pill is-pos">
                        {tLocale(locale, "v2.ui.7f046e93", "Ahead Penalty")}{" "}
                        {fmtSignedPct(simulation.rates.powerBlocAheadPenaltyMult)}
                      </span>
                    ) : null}
                    {config.powerBlocResearchTier >= 3 ? (
                      <span className="v2-tsim-effect-pill is-accent">
                        {tLocale(locale, "v2.ui.b0092826", "Innovation Cap")} +
                        {simulation.rates.powerBlocCapAdd}
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <p className="v2-tsim-subhint">
                    {tLocale(locale, "v2.ui.58ba86ad", "Tier III grants per Education Institution level: +5% Tech Spread, -5% Ahead-of-Time Penalty, +5 Innovation Cap.")}
                  </p>
                )}
              </section>

              {/* Laws, Companies, IG Traits, Events & Custom Modifiers */}
              <section className="v2-card v2-tsim-group">
                <div className="v2-tsim-group-head">
                  <h2>
                    {tLocale(locale, "v2.ui.1842fff5", "Laws, Companies, IG Traits & Events")}
                  </h2>
                </div>

                <div className="v2-tsim-grid-2">
                  <label className="v2-tsim-field">
                    <span>{tLocale(locale, "v2.ui.5f5675ab", "Free Speech Law")}</span>
                    <select
                      className="v2-select"
                      value={config.freeSpeechLaw}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          freeSpeechLaw: e.target.value as FreeSpeechLawKey,
                        }))
                      }
                    >
                      {(Object.keys(FREE_SPEECH_LAW_MODIFIERS) as FreeSpeechLawKey[]).map((k) => (
                        <option key={k} value={k}>
                          {pickBilingualText(locale, FREE_SPEECH_LAW_MODIFIERS[k].labelZh, FREE_SPEECH_LAW_MODIFIERS[k].labelEn)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="v2-tsim-field">
                    <span>{tLocale(locale, "v2.ui.8f45076f", "Trade Policy Law")}</span>
                    <select
                      className="v2-select"
                      value={config.tradePolicyLaw}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          tradePolicyLaw: e.target.value as TradePolicyLawKey,
                        }))
                      }
                    >
                      {(Object.keys(TRADE_POLICY_LAW_MODIFIERS) as TradePolicyLawKey[]).map((k) => (
                        <option key={k} value={k}>
                          {pickBilingualText(locale, TRADE_POLICY_LAW_MODIFIERS[k].labelZh, TRADE_POLICY_LAW_MODIFIERS[k].labelEn)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="v2-tsim-preset-groups">
                  {presetGroups.map((grp) => {
                    const items = SIMULATOR_MODIFIER_PRESETS.filter((p) => p.group === grp.key);
                    return (
                      <div key={grp.key} className="v2-tsim-preset-cat">
                        <span className="v2-tsim-preset-cat-label">
                          {pickBilingualText(locale, grp.zh, grp.en)}
                        </span>
                        <div className="v2-tsim-chip-wrap">
                          {items.map((preset) => {
                            const active = config.activePresetIds.includes(preset.id);
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                aria-pressed={active}
                                title={pickBilingualText(locale, preset.summaryZh, preset.summaryEn)}
                                className={`v2-tsim-preset-chip ${active ? "is-active" : ""}`}
                                onClick={() => togglePreset(preset.id)}
                              >
                                {pickBilingualText(locale, preset.labelZh, preset.labelEn)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <details className="v2-tsim-custom-details">
                  <summary>
                    {tLocale(locale, "v2.ui.2e0142b7", "Custom Modifier Overrides (Mods / Decisions / Fine-Tuning)")}
                  </summary>
                  <div className="v2-tsim-custom-grid">
                    <label className="v2-tsim-field">
                      <span>{tLocale(locale, "v2.ui.180163ed", "Weekly Innov. +")}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        className="v2-input tnum"
                        value={customDrafts.customInnovationAdd}
                        onChange={(e) =>
                          updateCustomNumericField("customInnovationAdd", e.target.value, false)
                        }
                      />
                    </label>
                    <label className="v2-tsim-field">
                      <span>{tLocale(locale, "v2.ui.4c6ae42c", "Weekly Innov. %")}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        className="v2-input tnum"
                        value={customDrafts.customInnovationMult}
                        onChange={(e) =>
                          updateCustomNumericField("customInnovationMult", e.target.value, true)
                        }
                      />
                    </label>
                    <label className="v2-tsim-field">
                      <span>{tLocale(locale, "v2.ui.d22db656", "Innovation Cap +")}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        className="v2-input tnum"
                        value={customDrafts.customInnovationCapAdd}
                        onChange={(e) =>
                          updateCustomNumericField("customInnovationCapAdd", e.target.value, false)
                        }
                      />
                    </label>
                    <label className="v2-tsim-field">
                      <span>{tLocale(locale, "v2.ui.f90c6d14", "Tech Spread +")}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        className="v2-input tnum"
                        value={customDrafts.customTechSpreadAdd}
                        onChange={(e) =>
                          updateCustomNumericField("customTechSpreadAdd", e.target.value, false)
                        }
                      />
                    </label>
                    <label className="v2-tsim-field">
                      <span>{tLocale(locale, "v2.ui.8fb09244", "Tech Spread %")}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        className="v2-input tnum"
                        value={customDrafts.customTechSpreadMult}
                        onChange={(e) =>
                          updateCustomNumericField("customTechSpreadMult", e.target.value, true)
                        }
                      />
                    </label>
                    <label className="v2-tsim-field">
                      <span>{tLocale(locale, "v2.ui.19f141b4", "Research Speed %")}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        className="v2-input tnum"
                        value={customDrafts.customResearchSpeedMult}
                        onChange={(e) =>
                          updateCustomNumericField("customResearchSpeedMult", e.target.value, true)
                        }
                      />
                    </label>
                    <label className="v2-tsim-field">
                      <span>{tLocale(locale, "v2.ui.8bc31d02", "Ahead Penalty %")}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        className="v2-input tnum"
                        value={customDrafts.customAheadPenaltyMult}
                        onChange={(e) =>
                          updateCustomNumericField("customAheadPenaltyMult", e.target.value, true)
                        }
                      />
                    </label>
                  </div>
                </details>
              </section>
            </div>

            {/* RIGHT: Live Results, Reroll & Dynamic E1->E5 Timeline */}
            <div className="v2-tsim-results-col">
              {effectiveTargetTech && simulation ? (
                <>
                  {/* Target Banner + Random Reroll Button */}
                  <section className="v2-card v2-tsim-result-banner">
                    <div className="v2-tsim-result-target">
                      <img
                        src={resolveTechnologyIconUrl(
                          effectiveTargetTech.icon,
                          effectiveTargetTech.key,
                          route.siteId,
                        )}
                        alt=""
                        onError={(e) => {
                          e.currentTarget.style.visibility = "hidden";
                        }}
                      />
                      <div>
                        <h2>
                          {tLocale(locale, "v2.ui.d90581fb", "Target:")}{" "}
                          {entityText(i18n, effectiveTargetTech, "name", effectiveTargetTech.key)}
                        </h2>
                        <p className="v2-muted">
                          {getTechnologyCategoryLabel(activeCategory, locale)} ·{" "}
                          {getTechnologyEraLabel(effectiveTargetTech.era, eras, i18n)}
                          {selectedCountryLabel ? ` · ${selectedCountryLabel}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="v2-tsim-result-actions">
                      <select
                        className="v2-select v2-tsim-target-select"
                        aria-label={tLocale(locale, "v2.ui.580d893e", "Quick select target technology")}
                        value={effectiveTargetKey}
                        onChange={(e) => setTargetKey(e.target.value)}
                      >
                        {techsByEra.map(({ era, items }) => (
                          <optgroup
                            key={era.key}
                            label={getTechnologyEraLabel(era.key, eras, i18n)}
                          >
                            {items.map((tech) => (
                              <option key={tech.key} value={tech.key}>
                                {entityText(i18n, tech, "name", tech.key)}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>

                      {config.spreadMode === "random" ? (
                        <button
                          type="button"
                          className="v2-btn v2-btn-sm v2-tsim-reroll-btn"
                          onClick={handleRerollRandom}
                        >
                          <LucideIcon name="rotate-ccw" size={14} />
                          <span>
                            {tLocale(locale, "v2.ui.b5b2aae1", "Calculate Again (Roll #{v0})", { v0: config.randomSeed })}
                          </span>
                        </button>
                      ) : null}
                    </div>
                  </section>

                  {/* 3-Mode Instant Comparison Strip */}
                  {modeComparison ? (
                    <section className="v2-card v2-tsim-compare-strip" aria-label={tLocale(locale, "v2.ui.3194bcde", "Scenario comparison")}>
                      <button
                        type="button"
                        className={`v2-tsim-compare-cell ${config.spreadMode === "none" ? "is-active" : ""}`}
                        onClick={() => switchSpreadMode("none")}
                      >
                        <span>{tLocale(locale, "v2.ui.94e6e6ee", "No Spread")}</span>
                        <strong className="tnum">
                          {fmtDurationBrief(modeComparison.noSpreadWeeks, locale, isEn)}
                        </strong>
                      </button>
                      <button
                        type="button"
                        className={`v2-tsim-compare-cell ${config.spreadMode === "random" ? "is-active" : ""}`}
                        onClick={() => switchSpreadMode("random")}
                      >
                        <span>{tLocale(locale, "v2.ui.de335b3b", "Random Spread (P50)")}</span>
                        <strong className="tnum">
                          {fmtDurationBrief(modeComparison.randomP50Weeks, locale, isEn)}
                          {modeComparison.noSpreadWeeks > modeComparison.randomP50Weeks &&
                          modeComparison.noSpreadWeeks < 5200 ? (
                            <small className="is-saved">
                              {" "}
                              -{modeComparison.noSpreadWeeks - modeComparison.randomP50Weeks}
                              {tLocale(locale, "v2.ui.a50f0cf1", "w")}
                            </small>
                          ) : null}
                        </strong>
                      </button>
                      <button
                        type="button"
                        className={`v2-tsim-compare-cell ${config.spreadMode === "specified" ? "is-active" : ""}`}
                        onClick={() => switchSpreadMode("specified")}
                      >
                        <span>
                          {tLocale(locale, "v2.ui.f3286ce2", "Specified Queue ({v0})", { v0: activeSpecifiedQueue.length })}
                        </span>
                        <strong className="tnum">
                          {modeComparison.specifiedWeeks !== null ? (
                            <>
                              {fmtDurationBrief(modeComparison.specifiedWeeks, locale, isEn)}
                              {modeComparison.noSpreadWeeks > modeComparison.specifiedWeeks &&
                              modeComparison.noSpreadWeeks < 5200 ? (
                                <small className="is-saved">
                                  {" "}
                                  -{modeComparison.noSpreadWeeks - modeComparison.specifiedWeeks}
                                  {tLocale(locale, "v2.ui.a50f0cf1", "w")}
                                </small>
                              ) : null}
                            </>
                          ) : (
                            <small className="v2-muted">
                              {tLocale(locale, "v2.ui.27ce805e", "Click to build queue")}
                            </small>
                          )}
                        </strong>
                      </button>
                    </section>
                  ) : null}

                  {/* 4 KPI Cards */}
                  <div className="v2-tsim-kpis">
                    <div className="v2-card v2-tsim-kpi is-primary">
                      <span className="v2-muted">
                        {config.spreadMode === "random"
                          ? tLocale(locale, "v2.ui.9de47a85", "This Random Run (#{v0})", { v0: config.randomSeed })
                          : config.spreadMode === "specified"
                            ? tLocale(locale, "v2.ui.52048152", "Specified Spread Total Time")
                            : tLocale(locale, "v2.ui.0efb7395", "No-Spread Total Time")}
                      </span>
                      <strong className="tnum">
                        {simulation.alreadyOwned
                          ? tLocale(locale, "v2.ui.27f174a0", "Already Unlocked (0 wks)")
                          : simulation.totalWeeks >= 5200
                            ? tLocale(locale, "v2.ui.c57d2440", "> 5,200 wks (>100 yrs)")
                            : tLocale(locale, "v2.ui.0614d659", "{v0} wks ({v1} yrs)", { v0: formatNumber(simulation.totalWeeks, locale, 0), v1: simulation.totalYears })}
                      </strong>
                      {config.spreadMode === "random" && !simulation.alreadyOwned ? (
                        <small className="tnum">
                          {tLocale(locale, "v2.ui.c1617a2c", "40-run reference — Fast P20: {v0}w · Median P50: {v1}w · Slow P80: {v2}w", { v0: simulation.p20Weeks, v1: simulation.p50Weeks, v2: simulation.p80Weeks })}
                        </small>
                      ) : (
                        <small className="tnum">
                          {simulation.spreadCompletedOnPathCount > 0 ||
                          simulation.spreadClearedPriorEraCount > 0
                            ? tLocale(locale, "v2.ui.bb5618d2", "Spread completed {v0} path + {v1} prior-era techs", { v0: simulation.spreadCompletedOnPathCount, v1: simulation.spreadClearedPriorEraCount })
                            : tLocale(locale, "v2.ui.557ff0c4", "100% active research progression")}
                        </small>
                      )}
                    </div>

                    <div className="v2-card v2-tsim-kpi">
                      <span className="v2-muted">
                        {tLocale(locale, "v2.ui.b414e08d", "Active Progress / Innovation Cap")}
                      </span>
                      <strong className="tnum">
                        {formatNumber(simulation.rates.effectiveActiveProgressPerWeek, locale, 1)}
                        <small>
                          {" "}
                          / {formatNumber(simulation.rates.innovationCap, locale, 0)}{" "}
                          {tLocale(locale, "v2.ui.57fb8629", "cap")}
                        </small>
                      </strong>
                      <small className="tnum">
                        {simulation.rates.excessInnovation > 0
                          ? tLocale(locale, "v2.ui.1688ebad", "Gross {v0} → Excess +{v1} (+{v2} spread)", { v0: formatNumber(simulation.rates.grossWeeklyInnovation, locale, 1), v1: formatNumber(simulation.rates.excessInnovation, locale, 1), v2: formatNumber(simulation.rates.excessSpreadBonus, locale, 1) })
                          : (() => {
                              const gap = Math.max(
                                0,
                                simulation.rates.innovationCap -
                                  simulation.rates.grossWeeklyInnovation,
                              );
                              const perUni =
                                (UNIVERSITY_PM_INNOVATION[config.universityPm]?.addPerLevel ?? 1) *
                                Math.max(0.1, 1 + simulation.rates.totalInnovationMult);
                              const neededUnis = gap > 0.1 ? Math.ceil(gap / perUni) : 0;
                              return tLocale(locale, "v2.ui.b5c4e584", "Gross {v0} · Speed {v1}{v2}", { v0: formatNumber(simulation.rates.grossWeeklyInnovation, locale, 1), v1: fmtSignedPct(simulation.rates.totalResearchSpeedMult), v2: neededUnis > 0 ? ` · +${neededUnis} univ. to hit cap` : " · At cap", v3: neededUnis > 0 ? ` · 再建约 ${neededUnis} 级大学顶满上限` : " · 已顶满上限" });
                            })()}
                      </small>
                    </div>

                    <div className="v2-card v2-tsim-kpi">
                      <span className="v2-muted">
                        {tLocale(locale, "v2.ui.1ce49dcc", "Weekly Tech Spread (Per Category)")}
                      </span>
                      <strong className="tnum">
                        {config.spreadMode === "none"
                          ? tLocale(locale, "v2.ui.1b89728c", "0 (No Spread)")
                          : `${formatNumber(simulation.rates.effectiveWeeklySpread, locale, 1)} / ${tLocale(locale, "v2.ui.a82b1349", "wk")}`}
                      </strong>
                      <small className="tnum">
                        {config.spreadMode === "none"
                          ? tLocale(locale, "v2.ui.47b6429d", "No external spread · Theoretical rate if enabled: {v0}/wk", { v0: formatNumber(simulation.rates.effectiveWeeklySpread, locale, 1) })
                          : tLocale(locale, "v2.ui.17baec08", "Spread Mult {v0}{v1}", { v0: fmtSignedPct(simulation.rates.totalSpreadMult), v1: simulation.pureSpreadTargetWeeks !== null && !simulation.alreadyOwned
                                  ? ` · Pure spread target: ~${simulation.pureSpreadTargetWeeks}w`
                                  : "", v2: simulation.pureSpreadTargetWeeks !== null && !simulation.alreadyOwned
                                  ? ` · 纯扩散目标参考约 ${simulation.pureSpreadTargetWeeks} 周`
                                  : "" })}
                      </small>
                    </div>

                    <div className="v2-card v2-tsim-kpi is-penalty">
                      <span className="v2-muted">
                        {tLocale(locale, "v2.ui.aa76e2e4", "Total Ahead-of-Time Penalty")}
                      </span>
                      <strong className="tnum">
                        {simulation.totalAheadPenaltyCost > 0
                          ? `+${formatNumber(simulation.totalAheadPenaltyCost, locale, 0)}`
                          : "0"}
                        {simulation.totalEffectiveCost > 0 && simulation.totalAheadPenaltyCost > 0 ? (
                          <small>
                            {" "}
                            (
                            {Math.round(
                              (simulation.totalAheadPenaltyCost / simulation.totalEffectiveCost) *
                                100,
                            )}
                            %)
                          </small>
                        ) : null}
                      </strong>
                      <small className="tnum">
                        {tLocale(locale, "v2.ui.58d34e70", "Base {v0} → Effective {v1} (Factor {v2}%)", { v0: formatNumber(simulation.totalBaseCost, locale, 0), v1: formatNumber(simulation.totalEffectiveCost, locale, 0), v2: Math.round(simulation.rates.effectiveAheadPenaltyFactor * 100) })}
                      </small>
                    </div>
                  </div>

                  {/* Step-by-step Dynamic Timeline */}
                  <section className="v2-card v2-tsim-table-card">
                    <div className="v2-tsim-table-head">
                      <h3>
                        {tLocale(locale, "v2.ui.4fa8827c", "Dynamic Research Timeline ({v0} steps)", { v0: simulation.steps.length })}
                      </h3>
                      <span className="v2-muted" style={{ fontSize: "12px" }}>
                        {tLocale(locale, "v2.ui.eab7e786", "Strict E1 → E2 → E3 → E4 → E5 spread priority; ahead-of-time penalty drops as earlier techs complete")}
                      </span>
                    </div>

                    {simulation.alreadyOwned ? (
                      <p className="v2-muted" style={{ margin: "6px 0 0" }}>
                        {tLocale(locale, "v2.ui.122f4278", "Target technology is already checked as unlocked above.")}
                      </p>
                    ) : (
                      <div className="v2-tsim-table-scroll">
                        <table className="v2-tsim-table">
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>{tLocale(locale, "entity.technology", "Technology")}</th>
                              <th>{tLocale(locale, "v2.ui.d2f94784", "Source")}</th>
                              <th className="is-num">{tLocale(locale, "v2.ui.e9c4be53", "Base")}</th>
                              <th className="is-num">{tLocale(locale, "v2.ui.38355910", "Ahead Penalty")}</th>
                              <th className="is-num">{tLocale(locale, "v2.ui.88c818f4", "Effective")}</th>
                              <th className="is-num">{tLocale(locale, "v2.ui.e3ff0460", "Duration")}</th>
                              <th className="is-num">{tLocale(locale, "v2.ui.e7c405f4", "Finish")}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {simulation.steps.map((step, idx) => {
                              const rec = techByKey.get(step.techKey);
                              const name = rec
                                ? entityText(i18n, rec, "name", step.techKey)
                                : step.techKey;
                              const icon = resolveTechnologyIconUrl(
                                rec?.icon,
                                step.techKey,
                                route.siteId,
                              );
                              const finishYr = Math.round((step.finishWeek / 52) * 10) / 10;
                              return (
                                <tr
                                  key={`${step.techKey}-${idx}`}
                                  className={`${step.techKey === effectiveTargetKey ? "is-target" : ""} ${
                                    !step.isOnTargetPath ? "is-auxiliary" : ""
                                  }`}
                                >
                                  <td className="tnum v2-muted">{idx + 1}</td>
                                  <td>
                                    <div className="v2-tsim-tech-cell">
                                      <img
                                        src={icon}
                                        alt=""
                                        onError={(e) => {
                                          e.currentTarget.style.visibility = "hidden";
                                        }}
                                      />
                                      <span>{name}</span>
                                      <small className="v2-muted tnum">E{step.eraNumber}</small>
                                    </div>
                                  </td>
                                  <td>
                                    <span
                                      className={`v2-tsim-src-badge ${
                                        step.completedBy === "active"
                                          ? "is-active"
                                          : step.isOnTargetPath
                                            ? "is-spread-path"
                                            : "is-spread-clear"
                                      }`}
                                    >
                                      {step.completedBy === "active"
                                        ? tLocale(locale, "v2.ui.b91bf916", "Active")
                                        : step.isOnTargetPath
                                          ? tLocale(locale, "v2.ui.ea9c11bd", "Spread")
                                          : tLocale(locale, "v2.ui.a36c6486", "Spread (Clear)")}
                                    </span>
                                  </td>
                                  <td className="is-num tnum">
                                    {formatNumber(step.baseCost, locale, 0)}
                                  </td>
                                  <td
                                    className={`is-num tnum ${step.penaltyCost > 0 ? "is-penalty-val" : "v2-muted"}`}
                                    title={
                                      step.unresearchedPriorCount > 0
                                        ? tLocale(locale, "v2.ui.80b7c704", "{v0} unresearched prior-era techs (ΣΔera = {v1})", { v0: step.unresearchedPriorCount, v1: step.weightedEraGapSum })
                                        : undefined
                                    }
                                  >
                                    {step.penaltyCost > 0
                                      ? `+${formatNumber(step.penaltyCost, locale, 0)}`
                                      : "0"}
                                    {step.unresearchedPriorCount > 0 ? (
                                      <small className="v2-tsim-gap-note">
                                        ({tLocale(locale, "v2.ui.255ca0b5", "-{v0}", { v0: step.unresearchedPriorCount })})
                                      </small>
                                    ) : null}
                                  </td>
                                  <td className="is-num tnum">
                                    <strong>{formatNumber(step.effectiveCost, locale, 0)}</strong>
                                  </td>
                                  <td className="is-num tnum v2-muted">
                                    {tLocale(locale, "v2.ui.400785ac", "{v0}w", { v0: step.weeksSpent })}
                                  </td>
                                  <td className="is-num tnum">
                                    {tLocale(locale, "v2.ui.5c167ba4", "W{v0} ({v1}y)", { v0: step.finishWeek, v1: finishYr })}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <p className="v2-tsim-formula-note">
                      {tLocale(locale, "v2.ui.fb15999b", "Verified 1.15.3 formulas: Cap = 50 + 150×Literacy + Bonuses; Excess Innovation converts to Tech Spread at 20%; Ahead-of-Time Penalty = Base × 0.25 × Σ(Era_target − Era_missing) × (1 + PenaltyMult); Spread always finishes earlier eras before later eras.")}
                    </p>
                  </section>
                </>
              ) : null}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
