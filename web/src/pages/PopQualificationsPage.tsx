import { isChineseLocale } from "@/core/locales-config";
import { useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { SavePopQualPresetBar } from "@/components/save/SaveToolBars";
import { useApp } from "@/core/app-context";
import { trackToolAction } from "@/core/telemetry";
import {
  applyPopCalcQuery,
  createDefaultPopCalcState,
  derivePopCalcPatchFromCountry,
  evaluatePopAcceptance,
  evaluatePopQualification,
  formatPopFactorValue,
  formatPopModifierEffectValue,
  getAcceptanceBonusSources,
  getAcceptanceChurchLaws,
  getAcceptanceCitizenshipLaws,
  getPopDisplayName,
  getPopFactorLabel,
  getPopIconUrl,
  getPopModCategoryLabel,
  getPopModifierEffectTone,
  getPopModifierModChange,
  getPopModifiersForProfession,
  getPopRuleSummary,
  getPopStrataLabel,
  parsePopRoute,
  POP_CALC_PRESETS,
  POP_MODIFIER_CATEGORY_ORDER,
  POP_SOCIAL_HIERARCHY_LAWS,
  resolvePopModifierCalcPatch,
  serializePopCalcQuery,
  type PopBoardTab,
  type PopCalcState,
  type PopHeritageMatch,
  type PopReligionMatch,
  type PopTraditionMatch,
} from "@/core/domain/pop-qualifications-engine";
import { entityText, formatNumber, localizedCompare, tLocale, pickBilingualText } from "@/core/i18n";
import { isRouteSupportedBySite, siteDisplayTitle } from "@/core/site-manifest";
import type { PopQualificationModifierRecord, PopTypeRecord } from "@/core/types";
import "@/styles/pop-qualifications.css";

export function PopQualificationsPage() {
  const {
    route,
    manifest,
    locale,
    dataset,
    i18n,
    ensureChunks,
    navigate,
    buildHref,
    t,
  } = useApp();
  const isEn = !isChineseLocale(locale);
  const parsed = useMemo(() => parsePopRoute(route.routePath), [route.routePath]);

  const [loading, setLoading] = useState(true);
  const [profSearch, setProfSearch] = useState("");
  const [strataFilter, setStrataFilter] = useState<"all" | "upper" | "middle" | "lower">("all");
  const [qualModeFilter, setQualModeFilter] = useState<"all" | "qualified" | "always">("all");
  const [profViewMode, setProfViewMode] = useState<"detail" | "table">("detail");
  const [showAllGlobalMods, setShowAllGlobalMods] = useState(false);
  const shareTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (parsed.tab === "professions" && parsed.selectedKey) {
      setProfViewMode("detail");
    }
  }, [parsed.tab, parsed.selectedKey]);

  const [modSearch, setModSearch] = useState("");
  const [modCategory, setModCategory] = useState<string>("all");
  const [onlyModChanged, setOnlyModChanged] = useState(false);

  const hydratedQuery = useMemo(() => applyPopCalcQuery(route.query), [route.query]);
  const [calcState, setCalcState] = useState<PopCalcState>(() => hydratedQuery.calcState);
  const [targetGoal, setTargetGoal] = useState<number>(() => hydratedQuery.targetGoal);
  const [calcSort, setCalcSort] = useState<"monthly" | "strata">(() => hydratedQuery.sortMode);
  const [focusPop, setFocusPop] = useState<string>(() => hydratedQuery.focusPop);
  const [loadedCountryTag, setLoadedCountryTag] = useState<string>(() => hydratedQuery.countryTag);
  const [copiedShare, setCopiedShare] = useState(false);
  const calcResultsRef = useRef<HTMLDivElement | null>(null);
  const telemetryCtxRef = useRef({ siteId: manifest.id, locale });
  telemetryCtxRef.current = { siteId: manifest.id, locale };
  const openedSiteRef = useRef<string | null>(null);
  const calcInitRef = useRef(false);

  useEffect(() => {
    if (parsed.tab !== "calculator") {
      calcInitRef.current = false;
      return;
    }
    if (openedSiteRef.current === manifest.id) return;
    openedSiteRef.current = manifest.id;
    calcInitRef.current = false;
    trackToolAction({
      siteId: manifest.id,
      locale: telemetryCtxRef.current.locale,
      tool: "pop_qual",
      action: "open",
    });
  }, [parsed.tab, manifest.id]);

  useEffect(() => {
    if (parsed.tab !== "calculator") {
      calcInitRef.current = false;
      return;
    }
    if (!calcInitRef.current) {
      calcInitRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      const ctx = telemetryCtxRef.current;
      trackToolAction({ siteId: ctx.siteId, locale: ctx.locale, tool: "pop_qual", action: "calc" });
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [parsed.tab, calcState, targetGoal, focusPop, loadedCountryTag]);
  const [pinnedBaseline, setPinnedBaseline] = useState<{
    label: string;
    map: Map<string, { monthly: number; etaMonths: number | null }>;
  } | null>(null);

  // Sync URL query params into calculator when navigating with shared params
  useEffect(() => {
    if (parsed.tab !== "calculator" || Array.from(route.query.keys()).length === 0) return;
    setCalcState(hydratedQuery.calcState);
    setTargetGoal(hydratedQuery.targetGoal);
    setCalcSort(hydratedQuery.sortMode);
    setFocusPop(hydratedQuery.focusPop);
    setLoadedCountryTag(hydratedQuery.countryTag);
  }, [parsed.tab, route.query, hydratedQuery]);

  // Silently sync active calculator parameters to URL query so refresh or copy keeps exact setup
  useEffect(() => {
    if (parsed.tab !== "calculator" || typeof window === "undefined") return;
    const serialized = serializePopCalcQuery(
      calcState,
      targetGoal,
      calcSort,
      focusPop,
      loadedCountryTag,
    );
    const params = new URLSearchParams();
    Object.entries(serialized).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    const curUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== curUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [parsed.tab, calcState, targetGoal, calcSort, focusPop, loadedCountryTag]);

  // Load pops + law (+ country for 1836 one-click loader, + culture/religion when entity acceptance mode is active)
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const chunks = ["pops", "law"];
    if (parsed.tab === "calculator" && isRouteSupportedBySite(manifest, "/country")) {
      chunks.push("country");
    }
    if (parsed.tab === "calculator" && isRouteSupportedBySite(manifest, "/region")) {
      chunks.push("region");
    }
    if (calcState.acceptanceMode === "entities") {
      chunks.push("culture", "religion");
    }
    ensureChunks(chunks)
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, calcState.acceptanceMode, parsed.tab, manifest]);

  const popsData = dataset?.popsData || null;
  const popTypes = popsData?.popTypes || [];
  const allModifiers = popsData?.modifiers || [];

  // Clean up mod-exclusive active modifier IDs when switching between sites (e.g. VC -> vanilla)
  useEffect(() => {
    if (allModifiers.length === 0) return;
    const validIds = new Set(allModifiers.map((m) => m.id));
    setCalcState((prev) => {
      const nextIds = prev.activeModifierIds.filter((id) => validIds.has(id));
      return nextIds.length === prev.activeModifierIds.length
        ? prev
        : { ...prev, activeModifierIds: nextIds };
    });
  }, [allModifiers]);
  const modifierDefs = popsData?.modifierDefs || {};
  const laws = dataset?.laws || [];
  const lawAmendments = dataset?.lawAmendments || [];
  const cultures = dataset?.cultures || [];
  const religions = dataset?.religions || [];
  const countries = dataset?.countries || [];
  const stateRegions = dataset?.stateRegions || [];

  const countryByTag = useMemo(
    () => new Map(countries.map((c) => [c.tag.toUpperCase(), c])),
    [countries],
  );
  const stateByKey = useMemo(
    () => new Map(stateRegions.map((s) => [s.key, s])),
    [stateRegions],
  );
  const lawByKey = useMemo(() => new Map(laws.map((l) => [l.key, l])), [laws]);

  const startingCountries = useMemo(() => {
    return countries
      .filter((c) => c.existsAtStart === true || c.existsAtStart === "是")
      .map((c) => ({
        country: c,
        tag: c.tag.toUpperCase(),
        name: entityText(i18n, c, "name", c.tag),
        pop: Number(c.startingPopulation) || 0,
      }))
      .sort((a, b) => b.pop - a.pop || localizedCompare(a.name, b.name, locale));
  }, [countries, i18n, locale]);

  const applyCountryPreset = (tag: string) => {
    const upper = tag.toUpperCase();
    setLoadedCountryTag(upper);
    if (!upper) return;
    const hit = startingCountries.find((c) => c.tag === upper)?.country;
    if (!hit) return;
    const patch = derivePopCalcPatchFromCountry(hit, laws);
    setCalcState((prev) => ({
      ...prev,
      ...patch,
    }));
  };

  const updateFactor = popsData?.defines?.QUALIFICATIONS_UPDATE_FACTOR ?? 0.0003;
  const startMonths = popsData?.defines?.QUALIFICATIONS_NUM_MONTHS_AT_START ?? 60;

  // Populate default entity culture/religion keys when switching to entity acceptance mode
  useEffect(() => {
    if (calcState.acceptanceMode !== "entities") return;
    if (cultures.length === 0 && religions.length === 0) return;
    setCalcState((prev) => {
      let changed = false;
      const next = { ...prev };
      if (!next.primaryCultureKey && cultures.length > 0) {
        next.primaryCultureKey =
          cultures.find((c) => ["north_german", "han", "english", "french"].includes(c.key))?.key ||
          cultures[0].key;
        changed = true;
      }
      if (!next.popCultureKey && cultures.length > 0) {
        next.popCultureKey =
          cultures.find((c) => c.key !== next.primaryCultureKey && ["polish", "manchu", "irish"].includes(c.key))?.key ||
          cultures[Math.min(1, cultures.length - 1)].key;
        changed = true;
      }
      if (!next.stateReligionKey && religions.length > 0) {
        next.stateReligionKey =
          religions.find((r) => ["protestant", "catholic", "sunni", "mahayana"].includes(r.key))?.key ||
          religions[0].key;
        changed = true;
      }
      if (!next.popReligionKey && religions.length > 0) {
        next.popReligionKey =
          religions.find((r) => r.key !== next.stateReligionKey)?.key || religions[0].key;
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [calcState.acceptanceMode, cultures, religions]);

  const popByKey = useMemo(() => new Map(popTypes.map((p) => [p.key, p])), [popTypes]);

  const filteredPops = useMemo(() => {
    const q = profSearch.trim().toLowerCase();
    return popTypes.filter((p) => {
      if (strataFilter !== "all" && p.strata !== strataFilter) return false;
      if (qualModeFilter === "qualified" && !p.has_qualifications) return false;
      if (qualModeFilter === "always" && !p.can_always_hire) return false;
      if (q) {
        const hay = `${p.key} ${getPopDisplayName(p.key, p, i18n)} ${entityText(i18n, p, "desc", "")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [popTypes, strataFilter, qualModeFilter, profSearch, i18n]);

  const activePop: PopTypeRecord | null = useMemo(() => {
    if (parsed.tab === "professions" && parsed.selectedKey && popByKey.has(parsed.selectedKey)) {
      return popByKey.get(parsed.selectedKey) || null;
    }
    return filteredPops[0] || popTypes[0] || null;
  }, [parsed.tab, parsed.selectedKey, popByKey, filteredPops, popTypes]);

  const filteredModifiers = useMemo(() => {
    const q = modSearch.trim().toLowerCase();
    return allModifiers.filter((m) => {
      if (modCategory !== "all" && m.category !== modCategory) return false;
      if (onlyModChanged && !getPopModifierModChange(m, manifest.id)) return false;
      if (q) {
        const hay = `${m.id} ${m.key} ${entityText(i18n, m, "name", m.key)} ${(m.modifiers || []).map((x) => x.key).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allModifiers, modCategory, onlyModChanged, modSearch, manifest.id, i18n]);

  const activeMod: PopQualificationModifierRecord | null = useMemo(() => {
    if (parsed.tab === "modifiers" && parsed.selectedKey) {
      const hit = allModifiers.find((m) => m.id === parsed.selectedKey || m.key === parsed.selectedKey);
      if (hit) return hit;
    }
    return filteredModifiers[0] || allModifiers[0] || null;
  }, [parsed.tab, parsed.selectedKey, allModifiers, filteredModifiers]);

  const citLaws = useMemo(() => getAcceptanceCitizenshipLaws(laws, i18n, manifest.id), [laws, i18n, manifest.id]);
  const churchLaws = useMemo(() => getAcceptanceChurchLaws(laws, i18n, manifest.id), [laws, i18n, manifest.id]);
  const bonusSources = useMemo(
    () => getAcceptanceBonusSources(laws, lawAmendments, i18n, manifest.id),
    [laws, lawAmendments, i18n, manifest.id],
  );
  const citLawKeys = useMemo(() => new Set(citLaws.map((l) => l.key)), [citLaws]);

  const acceptanceEval = useMemo(
    () =>
      evaluatePopAcceptance(calcState, {
        laws,
        lawAmendments,
        cultures,
        religions,
        popsData,
        i18n,
        siteId: manifest.id,
      }),
    [calcState, laws, lawAmendments, cultures, religions, popsData, i18n, manifest.id],
  );

  const calcResults = useMemo(() => {
    const qualifiedKeys =
      popTypes.length > 0
        ? popTypes.filter((p) => p.has_qualifications).map((p) => p.key)
        : [
            "aristocrats",
            "capitalists",
            "academics",
            "bureaucrats",
            "clergymen",
            "engineers",
            "farmers",
            "officers",
            "shopkeepers",
            "clerks",
            "machinists",
          ];
    const items = qualifiedKeys.map((key) => ({
      pop: popByKey.get(key) || null,
      result: evaluatePopQualification(key, calcState, acceptanceEval, {
        popsData,
        citizenshipLawKeys: citLawKeys,
      }),
    }));
    if (calcSort === "monthly") {
      items.sort((a, b) => (b.result.monthlyChange ?? -Infinity) - (a.result.monthlyChange ?? -Infinity));
    }
    return items;
  }, [popTypes, popByKey, calcState, acceptanceEval, popsData, citLawKeys, calcSort]);

  // Document title per AGENTS.md 3.4 sub-board title rule
  useEffect(() => {
    const siteTitle = siteDisplayTitle(manifest, locale);
    if (parsed.tab === "calculator") {
      document.title = `${t("nav.qualCalculator", "Qualification Calculator")} - ${siteTitle}`;
    } else if (parsed.tab === "modifiers") {
      document.title = `${t("nav.qualModifiers", "Qualification Modifiers")} - ${siteTitle}`;
    } else if (parsed.selectedKey && activePop) {
      document.title = `${getPopDisplayName(activePop.key, activePop, i18n)} - ${tLocale(locale, "v2.ui.40913089", "Pop Professions")} - ${siteTitle}`;
    } else {
      document.title = `${tLocale(locale, "v2.ui.71ad6c2c", "Pop Professions & Qualifications")} - ${siteTitle}`;
    }
  }, [manifest, locale, parsed.tab, parsed.selectedKey, activePop, i18n, isEn, t]);

  const switchTab = (tab: PopBoardTab) => {
    if (tab === "professions") navigate("/pops");
    else navigate(`/pops/${tab}`);
  };

  const applyModifierToCalc = (item: PopQualificationModifierRecord) => {
    const patch = resolvePopModifierCalcPatch(item, citLawKeys);
    if (!patch) return;
    setCalcState((prev) => {
      const next: PopCalcState = { ...prev };
      if (patch.kind === "socialHierarchy" && patch.socialHierarchyLaw) {
        next.socialHierarchyLaw = patch.socialHierarchyLaw;
      } else if (patch.kind === "citizenship" && patch.citizenshipLaw) {
        next.citizenshipLaw = patch.citizenshipLaw;
      } else if (patch.kind === "activeModifier" && patch.activeModifierId) {
        if (!next.activeModifierIds.includes(patch.activeModifierId)) {
          next.activeModifierIds = [...next.activeModifierIds, patch.activeModifierId];
        }
      }
      if (patch.flagPatch) {
        Object.assign(next, patch.flagPatch);
      }
      return next;
    });
    navigate("/pops/calculator");
  };

  const handleCopyCalcShare = () => {
    const query = serializePopCalcQuery(
      calcState,
      targetGoal,
      calcSort,
      focusPop,
      loadedCountryTag,
    );
    const url = `${window.location.origin}${buildHref("/pops/calculator", { query })}`;
    const markShared = () => {
      const ctx = telemetryCtxRef.current;
      trackToolAction({ siteId: ctx.siteId, locale: ctx.locale, tool: "pop_qual", action: "share" });
      setCopiedShare(true);
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = window.setTimeout(() => {
        setCopiedShare(false);
        shareTimerRef.current = null;
      }, 2000);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(markShared).catch(() => {});
    } else {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      ta.remove();
      if (ok) markShared();
    }
  };

  const handlePinBaseline = () => {
    const map = new Map<string, { monthly: number; etaMonths: number | null }>();
    for (const { result } of calcResults) {
      const monthly = result.monthlyChange ?? 0;
      const etaMonths = monthly > 0 ? Math.ceil(targetGoal / monthly) : null;
      map.set(result.key, { monthly, etaMonths });
    }
    const srcName = getPopDisplayName(calcState.sourcePop, popByKey.get(calcState.sourcePop), i18n);
    const ctryTag = loadedCountryTag ? `${loadedCountryTag} · ` : "";
    const label = tLocale(locale, "v2.ui.01a1b689", "{v0}{v1} · Lit {v2}% · SoL {v3}", { v0: ctryTag, v1: srcName, v2: calcState.literacy, v3: calcState.wealth });
    setPinnedBaseline({ label, map });
  };

  const tryPopInCalc = (popKey: string) => {
    setFocusPop(popKey);
    navigate("/pops/calculator");
  };

  const activePopModifiers = useMemo(
    () => (activePop ? getPopModifiersForProfession(activePop.key, allModifiers) : { direct: [], global: [] }),
    [activePop, allModifiers],
  );

  const hasAnyModChanges = useMemo(
    () => allModifiers.some((m) => Boolean(getPopModifierModChange(m, manifest.id))),
    [allModifiers, manifest.id],
  );

  return (
    <section className="v2-pop-shell" aria-label={tLocale(locale, "v2.ui.71ad6c2c", "Pop Professions & Qualifications")}>
      {/* Header + Sub-tabs */}
      <header className="v2-pop-header">
        <div className="v2-pop-title-group">
          <h1 className="v2-pop-title">
            {tLocale(locale, "v2.ui.71ad6c2c", "Pop Professions & Qualifications")}
          </h1>
          <span className="v2-tag tnum" style={{ height: "var(--chip-height)" }}>
            {tLocale(locale, "v2.ui.975a7773", "{v0} professions", { v0: popTypes.length })}
          </span>
        </div>

        <div className="v2-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={parsed.tab === "professions"}
            className={`v2-tab-btn ${parsed.tab === "professions" ? "is-active" : ""}`}
            onClick={() => switchTab("professions")}
          >
            <LucideIcon name="users" size={14} />
            <span>{tLocale(locale, "v2.ui.a6696058", "Professions")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={parsed.tab === "calculator"}
            className={`v2-tab-btn ${parsed.tab === "calculator" ? "is-active" : ""}`}
            onClick={() => switchTab("calculator")}
          >
            <LucideIcon name="calculator" size={14} />
            <span>{tLocale(locale, "v2.ui.946e95a8", "Qualification Calculator")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={parsed.tab === "modifiers"}
            className={`v2-tab-btn ${parsed.tab === "modifiers" ? "is-active" : ""}`}
            onClick={() => switchTab("modifiers")}
          >
            <LucideIcon name="sliders-horizontal" size={14} />
            <span>
              {tLocale(locale, "v2.ui.5fd8294f", "Modifiers ({v0})", { v0: allModifiers.length })}
            </span>
          </button>
        </div>
      </header>

      <div className="v2-pop-define-bar">
        <span className="tnum">
          {tLocale(locale, "v2.ui.7bb66a60", "Monthly Change = Workforce × {v0} × Potential × (1 + Modifiers%) · Starting Seed = {v1} months", { v0: updateFactor, v1: startMonths })}
        </span>
        <span>
          {tLocale(locale, "v2.ui.e9dd8f0f", "When Potential ≤ 0, qualifications decay without positive modifier bonuses; capped at workforce.")}
        </span>
      </div>

      {loading && popTypes.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.970094c7", "Loading pop professions & qualification data…")}
          </p>
        </div>
      ) : parsed.tab === "professions" ? (
        /* ==================== TAB 1: PROFESSIONS DIRECTORY ==================== */
        <div className="v2-pop-prof-section">
          <div className="v2-pop-prof-toolbar">
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, flex: "1 1 320px" }}>
              <input
                type="search"
                className="v2-pop-input"
                style={{ maxWidth: 260 }}
                value={profSearch}
                onChange={(e) => setProfSearch(e.target.value)}
                placeholder={tLocale(locale, "v2.ui.c17459e5", "Search profession name or key…")}
                aria-label={tLocale(locale, "v2.ui.7f423cd6", "Search professions")}
              />
              <div className="v2-pop-filter-row">
                {(["all", "upper", "middle", "lower"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`v2-pop-chip ${strataFilter === st ? "is-active" : ""}`}
                    aria-pressed={strataFilter === st}
                    onClick={() => setStrataFilter(st)}
                  >
                    {st === "all" ? (tLocale(locale, "v2.ui.fa02af7d", "All Strata")) : getPopStrataLabel(st, locale)}
                  </button>
                ))}
              </div>
              <div className="v2-pop-filter-row">
                <button
                  type="button"
                  className={`v2-pop-chip ${qualModeFilter === "all" ? "is-active" : ""}`}
                  aria-pressed={qualModeFilter === "all"}
                  onClick={() => setQualModeFilter("all")}
                >
                  {tLocale(locale, "v2.ui.53311ee2", "All Types")}
                </button>
                <button
                  type="button"
                  className={`v2-pop-chip ${qualModeFilter === "qualified" ? "is-active" : ""}`}
                  aria-pressed={qualModeFilter === "qualified"}
                  onClick={() => setQualModeFilter("qualified")}
                >
                  {tLocale(locale, "v2.ui.5c2bac8d", "Needs Qualifications (11)")}
                </button>
                <button
                  type="button"
                  className={`v2-pop-chip ${qualModeFilter === "always" ? "is-active" : ""}`}
                  aria-pressed={qualModeFilter === "always"}
                  onClick={() => setQualModeFilter("always")}
                >
                  {tLocale(locale, "v2.ui.cd739377", "Always Hire (4)")}
                </button>
              </div>
            </div>

            <div className="v2-tabs" style={{ padding: 2 }} role="group" aria-label={tLocale(locale, "v2.ui.78a23471", "Profession view")}>
              <button
                type="button"
                className={`v2-tab-btn ${profViewMode === "detail" ? "is-active" : ""}`}
                style={{ height: 26, fontSize: "var(--text-xs)", padding: "0 9px" }}
                aria-pressed={profViewMode === "detail"}
                onClick={() => setProfViewMode("detail")}
              >
                <LucideIcon name="list" size={13} />
                <span>{tLocale(locale, "v2.ui.2e98634e", "Detail View")}</span>
              </button>
              <button
                type="button"
                className={`v2-tab-btn ${profViewMode === "table" ? "is-active" : ""}`}
                style={{ height: 26, fontSize: "var(--text-xs)", padding: "0 9px" }}
                aria-pressed={profViewMode === "table"}
                onClick={() => setProfViewMode("table")}
              >
                <LucideIcon name="layout-grid" size={13} />
                <span>{tLocale(locale, "v2.ui.8f730b62", "Overview Table")}</span>
              </button>
            </div>
          </div>

          {profViewMode === "table" ? (
            <div className="v2-pop-overview-wrap">
              <table className="v2-pop-overview-table">
                <thead>
                  <tr>
                    <th>{tLocale(locale, "board.pop.qual.col.profession", "Profession / Strata")}</th>
                    <th>{tLocale(locale, "board.pop.qual.col.threshold", "Threshold")}</th>
                    <th>{tLocale(locale, "v2.ui.6f757cc6", "Base Formula")}</th>
                    <th>{tLocale(locale, "v2.ui.c146e29e", "Favored Sources")}</th>
                    <th>{tLocale(locale, "v2.ui.e98ad79d", "Penalties & Laws")}</th>
                    <th style={{ textAlign: "right" }}>{tLocale(locale, "v2.ui.d4eb333d", "Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPops.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="v2-muted" style={{ textAlign: "center", padding: 20 }}>
                        {tLocale(locale, "board.pop.qual.empty", "No matching professions.")}
                      </td>
                    </tr>
                  ) : (
                    filteredPops.map((pop) => {
                      const rule = getPopRuleSummary(pop.key, pop, locale);
                      return (
                        <tr key={pop.key}>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <img className="v2-pop-icon-sm" src={getPopIconUrl(pop.key, pop)} alt="" loading="lazy" />
                              <div>
                                <div style={{ fontWeight: 700 }}>{getPopDisplayName(pop.key, pop, i18n)}</div>
                                <div className="v2-muted" style={{ fontSize: 12 }}>
                                  {getPopStrataLabel(pop.strata, locale)}
                                  {pop.can_always_hire ? ` · ${tLocale(locale, "v2.ui.955447bd", "Always Hire")}` : ""}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>{rule.threshold}</td>
                          <td>
                            <code className="v2-pop-formula-code">{rule.formula}</code>
                          </td>
                          <td>
                            {pop.favored_types && pop.favored_types.length > 0 ? (
                              <div className="v2-pill-flow">
                                {pop.favored_types.map((fav) => (
                                  <EntityPill
                                    key={fav.key}
                                    colorGroup={10}
                                    iconSrc={getPopIconUrl(fav.key, popByKey.get(fav.key))}
                                    label={`${getPopDisplayName(fav.key, popByKey.get(fav.key), i18n)} ×${fav.multiplier}`}
                                    interactive
                                    href={buildHref(`/pops/professions/${encodeURIComponent(fav.key)}`)}
                                    onClick={() => {
                                      setProfViewMode("detail");
                                      navigate(`/pops/professions/${encodeURIComponent(fav.key)}`);
                                    }}
                                  />
                                ))}
                              </div>
                            ) : (
                              <span className="v2-muted">—</span>
                            )}
                          </td>
                          <td>
                            <div>{rule.penalties}</div>
                            {rule.decay && rule.decay !== "—" ? (
                              <div className="v2-muted" style={{ fontSize: 12, marginTop: 2 }}>
                                {rule.decay}
                              </div>
                            ) : null}
                          </td>
                          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                            <div style={{ display: "inline-flex", gap: 6 }}>
                              <button
                                type="button"
                                className="v2-btn"
                                style={{ height: 28, fontSize: "var(--text-xs)" }}
                                onClick={() => {
                                  setProfViewMode("detail");
                                  navigate(`/pops/professions/${encodeURIComponent(pop.key)}`);
                                }}
                              >
                                {tLocale(locale, "v2.ui.03d5d53a", "Details")}
                              </button>
                              {pop.has_qualifications ? (
                                <button
                                  type="button"
                                  className="v2-btn is-primary"
                                  style={{ height: 28, fontSize: "var(--text-xs)" }}
                                  onClick={() => tryPopInCalc(pop.key)}
                                >
                                  {tLocale(locale, "v2.ui.46da1856", "Calc")}
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
        <div className="v2-pop-master-detail">
          <aside className="v2-pop-list-pane">
            <div className="v2-pop-list-scroll" role="listbox">
              {filteredPops.map((pop) => {
                const selected = activePop?.key === pop.key;
                const rule = getPopRuleSummary(pop.key, pop, locale);
                return (
                  <button
                    key={pop.key}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`v2-pop-list-item ${selected ? "is-selected" : ""}`}
                    onClick={() => navigate(`/pops/professions/${encodeURIComponent(pop.key)}`)}
                  >
                    <img className="v2-pop-icon-sm" src={getPopIconUrl(pop.key, pop)} alt="" loading="lazy" />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: "var(--text-sm)" }}>
                        {getPopDisplayName(pop.key, pop, i18n)}
                      </div>
                      <div
                        className="v2-muted"
                        style={{
                          fontSize: 12,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {rule.threshold}
                      </div>
                    </div>
                    <span className="v2-tag" style={{ height: 22, fontSize: 12 }}>
                      {getPopStrataLabel(pop.strata, locale)}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          <div className="v2-pop-detail-pane">
            {activePop ? (
              <>
                <header className="v2-pop-hero">
                  <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
                    <img className="v2-pop-icon-lg" src={getPopIconUrl(activePop.key, activePop)} alt="" />
                    <div style={{ minWidth: 0 }}>
                      <h2 style={{ fontSize: "var(--text-title)", lineHeight: 1.25 }}>
                        {getPopDisplayName(activePop.key, activePop, i18n)}
                      </h2>
                      <code className="v2-muted" style={{ fontSize: 12 }}>
                        {activePop.key}
                      </code>
                      <div className="v2-pop-hero-meta" style={{ marginTop: 6 }}>
                        <span className="v2-tag">{getPopStrataLabel(activePop.strata, locale)}</span>
                        <span className={`v2-tag ${activePop.has_qualifications ? "is-accent" : "is-positive"}`}>
                          {activePop.has_qualifications
                            ? tLocale(locale, "v2.ui.753c66fa", "Requires Qualifications")
                            : tLocale(locale, "v2.ui.7546f293", "Always Hireable")}
                        </span>
                        {activePop.military ? (
                          <span className="v2-tag">{tLocale(locale, "v2.ui.dccebad9", "Military")}</span>
                        ) : null}
                        {activePop.is_slave ? (
                          <span className="v2-tag is-negative">{tLocale(locale, "v2.ui.daa2b172", "Enslaved")}</span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    {activePop.has_qualifications ? (
                      <button
                        type="button"
                        className="v2-btn is-primary"
                        onClick={() => tryPopInCalc(activePop.key)}
                      >
                        <LucideIcon name="calculator" size={15} />
                        <span>{tLocale(locale, "board.pop.qual.tryInCalc", "Simulate in Calculator")}</span>
                      </button>
                    ) : null}
                    {isRouteSupportedBySite(manifest, "/goods") ? (
                      <>
                        <a
                          href={buildHref("/goods/needs/substitutes")}
                          className="v2-btn"
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                            e.preventDefault();
                            navigate("/goods/needs/substitutes");
                          }}
                        >
                          <LucideIcon name="shopping-basket" size={14} />
                          <span>{tLocale(locale, "v2.ui.ac9972af", "Pop Needs")}</span>
                        </a>
                        <a
                          href={buildHref("/goods/needs/wealth")}
                          className="v2-btn"
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                            e.preventDefault();
                            navigate("/goods/needs/wealth");
                          }}
                        >
                          <LucideIcon name="table" size={14} />
                          <span>{tLocale(locale, "nav.wealthNeedsTable", "Wealth Needs Table")}</span>
                        </a>
                      </>
                    ) : null}
                  </div>
                </header>

                {/* Base Profession Attributes */}
                <section className="v2-detail-layer">
                  <div className="v2-detail-layer-label">
                    {tLocale(locale, "v2.ui.55963a47", "Profession Base Attributes")}
                  </div>
                  <div className="v2-pop-attr-grid">
                    <div className="v2-pop-attr-cell">
                      <span className="v2-pop-attr-label">
                        {tLocale(locale, "v2.ui.e9055211", "Starting SoL")}
                      </span>
                      <span className="v2-pop-attr-val">
                        {activePop.start_quality_of_life ?? "—"}
                      </span>
                    </div>
                    <div className="v2-pop-attr-cell">
                      <span className="v2-pop-attr-label">
                        {tLocale(locale, "v2.ui.8a59a29a", "Wage Weight")}
                      </span>
                      <span className="v2-pop-attr-val">
                        {activePop.wage_weight != null ? `×${activePop.wage_weight}` : "—"}
                      </span>
                    </div>
                    <div className="v2-pop-attr-cell">
                      <span className="v2-pop-attr-label">
                        {tLocale(locale, "v2.ui.2f736ab6", "Target Literacy")}
                      </span>
                      <span className="v2-pop-attr-val">
                        {activePop.literacy_target != null
                          ? `${Math.round(activePop.literacy_target * 100)}%`
                          : "—"}
                      </span>
                    </div>
                    <div className="v2-pop-attr-cell">
                      <span className="v2-pop-attr-label">
                        {tLocale(locale, "v2.ui.14ced92b", "Education Access")}
                      </span>
                      <span className="v2-pop-attr-val">
                        {activePop.education_access != null
                          ? `${Math.round(activePop.education_access * 100)}%`
                          : "—"}
                      </span>
                    </div>
                    <div className="v2-pop-attr-cell">
                      <span className="v2-pop-attr-label">
                        {tLocale(locale, "v2.ui.2531e36b", "Dependent Wage")}
                      </span>
                      <span className="v2-pop-attr-val">
                        {activePop.dependent_wage != null ? activePop.dependent_wage : "—"}
                      </span>
                    </div>
                  </div>
                </section>

                {/* Qualification Rules Summary */}
                {(() => {
                  const rule = getPopRuleSummary(activePop.key, activePop, locale);
                  return (
                    <section className="v2-detail-layer">
                      <div className="v2-detail-layer-label">
                        {tLocale(locale, "v2.ui.ab795b9f", "Qualification Rules & Favored Sources")}
                      </div>
                      <dl className="v2-pop-rule-dl">
                        <div className="v2-pop-rule-item">
                          <dt>{tLocale(locale, "v2.ui.dddbc9d3", "Entry Threshold")}</dt>
                          <dd>{rule.threshold}</dd>
                        </div>
                        <div className="v2-pop-rule-item">
                          <dt>{tLocale(locale, "v2.ui.6f757cc6", "Base Formula")}</dt>
                          <dd>
                            <code style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)" }}>
                              {rule.formula}
                            </code>
                          </dd>
                        </div>
                        <div className="v2-pop-rule-item">
                          <dt>{tLocale(locale, "v2.ui.64dda52d", "Favored Source Professions")}</dt>
                          <dd>
                            {activePop.favored_types && activePop.favored_types.length > 0 ? (
                              <div className="v2-pill-flow">
                                {activePop.favored_types.map((fav) => (
                                  <EntityPill
                                    key={fav.key}
                                    colorGroup={10}
                                    iconSrc={getPopIconUrl(fav.key, popByKey.get(fav.key))}
                                    label={`${getPopDisplayName(fav.key, popByKey.get(fav.key), i18n)} ×${fav.multiplier}`}
                                    interactive
                                    href={buildHref(`/pops/professions/${encodeURIComponent(fav.key)}`)}
                                    onClick={() => navigate(`/pops/professions/${encodeURIComponent(fav.key)}`)}
                                  />
                                ))}
                              </div>
                            ) : (
                              <span className="v2-muted">—</span>
                            )}
                          </dd>
                        </div>
                        <div className="v2-pop-rule-item">
                          <dt>{tLocale(locale, "v2.ui.12f720b2", "Penalties & Decay")}</dt>
                          <dd>
                            <div>{rule.penalties}</div>
                            {rule.decay !== "—" ? (
                              <div className="v2-muted" style={{ fontSize: "var(--text-xs)", marginTop: 2 }}>
                                {rule.decay}
                              </div>
                            ) : null}
                          </dd>
                        </div>
                      </dl>
                    </section>
                  );
                })()}

                {/* Layer 3: PDX Script Interpretation */}
                {activePop.has_qualifications && activePop.qualifications_raw ? (
                  <PdxScriptCard
                    key={`pop-script:${activePop.key}:${locale}`}
                    scope="pop"
                    selfEntityKey={activePop.key}
                    summaryLabel={tLocale(locale, "v2.ui.d13d14d0", "Qualification Script Breakdown")}
                    renderKey={`pop:${activePop.key}:${locale}`}
                    customRenderer={(runtime) => {
                      if (typeof runtime.renderPopQualificationsInterpreterHtml === "function") {
                        return runtime.renderPopQualificationsInterpreterHtml(activePop) || "";
                      }
                      return runtime.renderParadoxConditionCardHtml({
                        sections: [
                          {
                            key: "qualifications",
                            title: tLocale(locale, "v2.ui.3a173e64", "Qualifications"),
                            raw: activePop.qualifications_raw || "",
                            scope: "pop",
                            unwrap: "qualifications",
                            mode: "weight",
                          },
                        ],
                        scope: "pop",
                        selfEntityKey: activePop.key,
                      });
                    }}
                    sections={[
                      {
                        key: "qualifications",
                        title: tLocale(locale, "v2.ui.3a173e64", "Qualifications"),
                        raw: activePop.qualifications_raw,
                        scope: "pop",
                        unwrap: "qualifications",
                        mode: "weight",
                      },
                    ]}
                  />
                ) : null}

                {/* Related Modifiers */}
                <section className="v2-detail-layer">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                    <div className="v2-detail-layer-label" style={{ margin: 0 }}>
                      {tLocale(locale, "v2.ui.b2aa15a0", "Related Qualification Modifiers")}
                    </div>
                    <button
                      type="button"
                      className="v2-btn"
                      style={{ height: 28, fontSize: "var(--text-xs)" }}
                      onClick={() => switchTab("modifiers")}
                    >
                      {tLocale(locale, "v2.ui.f55d5ac0", "All Modifiers ({v0})", { v0: allModifiers.length })}
                    </button>
                  </div>

                  {activePopModifiers.direct.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
                      <strong style={{ fontSize: "var(--text-xs)", color: "var(--vic-num-accent)" }}>
                        {tLocale(locale, "v2.ui.e1c97838", "Profession-Specific Modifiers")} ({activePopModifiers.direct.length})
                      </strong>
                      {activePopModifiers.direct.map((item) => {
                        const patch = resolvePopModifierCalcPatch(item, citLawKeys);
                        const modCh = getPopModifierModChange(item, manifest.id);
                        return (
                          <div key={item.id} className="v2-pop-mod-row">
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                <strong>{entityText(i18n, item, "name", item.key)}</strong>
                                <span className="v2-tag" style={{ height: 20, fontSize: 12 }}>
                                  {getPopModCategoryLabel(item.category, locale)}
                                </span>
                                {modCh ? (
                                  <span className="v2-tag is-accent" style={{ height: 20, fontSize: 12 }}>
                                    {modCh.source} {modCh.kind === "added" ? (tLocale(locale, "board.company.diffAdded", "Added")) : tLocale(locale, "v2.ui.064b1dc6", "Adjusted")}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                              {patch ? (
                                <button
                                  type="button"
                                  className="v2-btn"
                                  style={{ height: 28, fontSize: "var(--text-xs)" }}
                                  onClick={() => applyModifierToCalc(item)}
                                >
                                  {tLocale(locale, "v2.ui.6c8c69db", "Apply")}
                                </button>
                              ) : null}
                              <button
                                type="button"
                                className="v2-btn"
                                style={{ height: 28, fontSize: "var(--text-xs)" }}
                                onClick={() => navigate(`/pops/modifiers/${encodeURIComponent(item.id)}`)}
                              >
                                {tLocale(locale, "v2.ui.b8e3f0a7", "Inspect")}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <strong style={{ fontSize: "var(--text-xs)", color: "var(--vic-text-muted)" }}>
                        {tLocale(locale, "v2.ui.9acac816", "Global Qualification Modifiers")} ({activePopModifiers.global.length})
                      </strong>
                      {activePopModifiers.global.length > 6 ? (
                        <button
                          type="button"
                          className="v2-pop-chip"
                          onClick={() => setShowAllGlobalMods((v) => !v)}
                        >
                          {showAllGlobalMods
                            ? tLocale(locale, "board.stateStatistics.collapseSelected", "Collapse")
                            : tLocale(locale, "v2.ui.28d8f450", "Show all ({v0})", { v0: activePopModifiers.global.length })}
                        </button>
                      ) : null}
                    </div>
                    {(showAllGlobalMods
                      ? activePopModifiers.global
                      : activePopModifiers.global.slice(0, 6)
                    ).map((item) => {
                      const patch = resolvePopModifierCalcPatch(item, citLawKeys);
                      return (
                        <div key={item.id} className="v2-pop-mod-row">
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
                            <strong>{entityText(i18n, item, "name", item.key)}</strong>
                            <span className="v2-tag" style={{ height: 20, fontSize: 12 }}>
                              {getPopModCategoryLabel(item.category, locale)}
                            </span>
                          </div>
                          <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                            {patch ? (
                              <button
                                type="button"
                                className="v2-btn"
                                style={{ height: 28, fontSize: "var(--text-xs)" }}
                                onClick={() => applyModifierToCalc(item)}
                              >
                                {tLocale(locale, "v2.ui.6c8c69db", "Apply")}
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            ) : null}
          </div>
        </div>
          )}
        </div>
      ) : parsed.tab === "calculator" ? (
        /* ==================== TAB 2: INTERACTIVE CALCULATOR ==================== */
        <>
          <SavePopQualPresetBar
            countryByTag={countryByTag}
            stateByKey={stateByKey}
            lawByKey={lawByKey}
            currentCalcState={calcState}
            currentCountryTag={loadedCountryTag}
            onApplyPopQualSave={(patch, countryTag) => {
              setCalcState((prev) => ({ ...prev, ...patch }));
              setLoadedCountryTag(countryTag);
            }}
          />
          <div className="v2-pop-calc-grid">
          {/* Left Input Workbench */}
          <div className="v2-pop-calc-inputs">
            {/* Presets & Core Parameters */}
            <section className="v2-pop-calc-card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ fontSize: "var(--text-base)" }}>
                  {tLocale(locale, "v2.ui.598659f5", "Source Pop Parameters")}
                </strong>
                <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <button
                    type="button"
                    className="v2-btn v2-pop-jump-results-btn"
                    style={{ height: 28, fontSize: "var(--text-xs)" }}
                    onClick={() =>
                      calcResultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
                    }
                  >
                    <LucideIcon name="arrow-down-right" size={13} />
                    <span>{tLocale(locale, "v2.ui.93b77d9f", "Jump to Results")}</span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn"
                    style={{ height: 28, fontSize: "var(--text-xs)" }}
                    onClick={() => {
                      setCalcState(createDefaultPopCalcState());
                      setTargetGoal(1000);
                      setFocusPop("");
                      setLoadedCountryTag("");
                    }}
                  >
                    <LucideIcon name="rotate-ccw" size={13} />
                    <span>{tLocale(locale, "board.stateStatistics.reset", "Reset")}</span>
                  </button>
                </div>
              </div>

              {startingCountries.length > 0 ? (
                <label className="v2-pop-field">
                  <span className="v2-pop-field-head">
                    <span>
                      {tLocale(locale, "v2.ui.d421969d", "Load 1836 Starting Country Laws & Culture")}
                    </span>
                    {loadedCountryTag ? (
                      <span className="v2-tag is-accent" style={{ height: 20, fontSize: 12 }}>
                        {loadedCountryTag}
                      </span>
                    ) : null}
                  </span>
                  <select
                    className="v2-pop-select"
                    value={loadedCountryTag}
                    onChange={(e) => applyCountryPreset(e.target.value)}
                    aria-label={tLocale(locale, "v2.ui.3fbc58de", "Load 1836 country preset")}
                  >
                    <option value="">
                      {tLocale(locale, "v2.ui.a9cc2ed3", "— Pick 1836 country to fill laws —")}
                    </option>
                    {startingCountries.slice(0, 120).map((c) => (
                      <option key={c.tag} value={c.tag}>
                        {c.name} ({c.tag})
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              <div className="v2-pop-filter-row">
                {POP_CALC_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="v2-pop-chip"
                    onClick={() =>
                      setCalcState((prev) => ({
                        ...prev,
                        ...preset.patch,
                      }))
                    }
                  >
                    {pickBilingualText(locale, preset.labelZh, preset.labelEn)}
                  </button>
                ))}
              </div>

              <div className="v2-pop-two-col">
                <label className="v2-pop-field">
                  <span className="v2-pop-field-head">
                    <span>{tLocale(locale, "v2.ui.ef1d3d56", "Source Profession")}</span>
                  </span>
                  <select
                    className="v2-pop-select"
                    value={calcState.sourcePop}
                    onChange={(e) => {
                      const nextSrc = e.target.value;
                      setCalcState((prev) => ({
                        ...prev,
                        sourcePop: nextSrc,
                        isSerfdomPeasant: nextSrc === "peasants" ? prev.isSerfdomPeasant : false,
                        deployedWar: nextSrc === "soldiers" ? prev.deployedWar : false,
                      }));
                    }}
                  >
                    {(popTypes.length > 0
                      ? popTypes
                      : Object.keys(POP_CALC_PRESETS).map(() => null)
                    )
                      .filter((p): p is PopTypeRecord => Boolean(p))
                      .map((p) => (
                        <option key={p.key} value={p.key}>
                          {getPopDisplayName(p.key, p, i18n)} ({getPopStrataLabel(p.strata, locale)})
                        </option>
                      ))}
                  </select>
                </label>

                <label className="v2-pop-field">
                  <span className="v2-pop-field-head">
                    <span>{tLocale(locale, "v2.ui.1803a22d", "Workforce Size")}</span>
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={10000000}
                    step={500}
                    className="v2-pop-input tnum"
                    value={calcState.workforce}
                    onChange={(e) =>
                      setCalcState((prev) => ({
                        ...prev,
                        workforce: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                  />
                </label>
              </div>

              {/* Literacy Slider */}
              <div className="v2-pop-field">
                <div className="v2-pop-field-head">
                  <span>{tLocale(locale, "v2.ui.b72f3b62", "Literacy (%)")}</span>
                  <strong>{calcState.literacy}%</strong>
                </div>
                <div className="v2-pop-range-row">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={calcState.literacy}
                    onChange={(e) =>
                      setCalcState((prev) => ({ ...prev, literacy: Number(e.target.value) }))
                    }
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className="v2-pop-input tnum"
                    style={{ height: 32, padding: "0 8px" }}
                    value={calcState.literacy}
                    onChange={(e) =>
                      setCalcState((prev) => ({
                        ...prev,
                        literacy: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                      }))
                    }
                  />
                </div>
              </div>

              {/* Wealth / Standard of Living Slider */}
              <div className="v2-pop-field">
                <div className="v2-pop-field-head">
                  <span>{tLocale(locale, "v2.ui.3bb32158", "Wealth / Standard of Living")}</span>
                  <strong>{calcState.wealth}</strong>
                </div>
                <div className="v2-pop-range-row">
                  <input
                    type="range"
                    min={1}
                    max={60}
                    step={1}
                    value={Math.min(60, calcState.wealth)}
                    onChange={(e) =>
                      setCalcState((prev) => ({ ...prev, wealth: Number(e.target.value) }))
                    }
                  />
                  <input
                    type="number"
                    min={1}
                    max={99}
                    className="v2-pop-input tnum"
                    style={{ height: 32, padding: "0 8px" }}
                    value={calcState.wealth}
                    onChange={(e) =>
                      setCalcState((prev) => ({
                        ...prev,
                        wealth: Math.max(1, Math.min(99, Number(e.target.value) || 1)),
                      }))
                    }
                  />
                </div>
              </div>

              {/* Target Qualification Goal */}
              <label className="v2-pop-field">
                <span className="v2-pop-field-head">
                  <span>{tLocale(locale, "v2.ui.2da09fa5", "Target Qualification Count (for ETA)")}</span>
                  <strong>{formatNumber(targetGoal, locale, 0)}</strong>
                </span>
                <input
                  type="number"
                  min={10}
                  max={1000000}
                  step={100}
                  className="v2-pop-input tnum"
                  value={targetGoal}
                  onChange={(e) => setTargetGoal(Math.max(10, Number(e.target.value) || 1000))}
                />
              </label>
            </section>

            {/* Cultural & Religious Acceptance Card */}
            <section className="v2-pop-calc-card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <strong style={{ fontSize: "var(--text-base)" }}>
                  {tLocale(locale, "v2.ui.025ae83a", "Cultural & Religious Acceptance")}
                </strong>
                <div className="v2-tabs" style={{ padding: 2 }}>
                  <button
                    type="button"
                    className={`v2-tab-btn ${calcState.acceptanceMode === "relations" ? "is-active" : ""}`}
                    style={{ height: 26, fontSize: "var(--text-xs)", padding: "0 8px" }}
                    onClick={() => setCalcState((prev) => ({ ...prev, acceptanceMode: "relations" }))}
                  >
                    {tLocale(locale, "v2.ui.bbb1e7f1", "By Relation")}
                  </button>
                  <button
                    type="button"
                    className={`v2-tab-btn ${calcState.acceptanceMode === "entities" ? "is-active" : ""}`}
                    style={{ height: 26, fontSize: "var(--text-xs)", padding: "0 8px" }}
                    onClick={() => setCalcState((prev) => ({ ...prev, acceptanceMode: "entities" }))}
                  >
                    {tLocale(locale, "v2.ui.77b79248", "By Entities")}
                  </button>
                </div>
              </div>

              <div className="v2-pop-acc-score-bar">
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span className="v2-muted" style={{ fontSize: 12 }}>
                    {tLocale(locale, "v2.ui.d0424497", "Combined Acceptance")}
                  </span>
                  <strong className="tnum" style={{ fontSize: "var(--text-lg)", color: "var(--vic-num-accent)" }}>
                    {acceptanceEval.combinedAcceptance} / 100
                  </strong>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  <span
                    className={`v2-tag ${
                      acceptanceEval.combinedAcceptance >= 60
                        ? "is-positive"
                        : acceptanceEval.combinedAcceptance < 40
                          ? "is-negative"
                          : "is-accent"
                    }`}
                  >
                    {acceptanceEval.status.label}
                  </span>
                  <span className="v2-tag tnum">
                    {tLocale(locale, "v2.ui.9a8fc5d1", "Cultural")} {acceptanceEval.culturalScore}
                  </span>
                  <span className="v2-tag tnum">
                    {tLocale(locale, "v2.ui.828df4c4", "Religious")}{" "}
                    {acceptanceEval.religiousRaw >= 0
                      ? `+${acceptanceEval.religiousRaw}`
                      : acceptanceEval.religiousRaw}
                  </span>
                </div>
              </div>

              <div className="v2-pop-two-col">
                <label className="v2-pop-field">
                  <span className="v2-pop-field-head">
                    <span>{tLocale(locale, "v2.ui.58946649", "Citizenship")}</span>
                  </span>
                  <select
                    className="v2-pop-select"
                    value={calcState.citizenshipLaw}
                    onChange={(e) => setCalcState((prev) => ({ ...prev, citizenshipLaw: e.target.value }))}
                  >
                    {citLaws.map((l) => (
                      <option key={l.key} value={l.key}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="v2-pop-field">
                  <span className="v2-pop-field-head">
                    <span>{tLocale(locale, "v2.ui.1a0c307a", "Church and State")}</span>
                  </span>
                  <select
                    className="v2-pop-select"
                    value={calcState.churchLaw}
                    onChange={(e) => {
                      const nextCh = e.target.value;
                      setCalcState((prev) => ({
                        ...prev,
                        churchLaw: nextCh,
                        totalSeparation: nextCh === "law_total_separation",
                      }));
                    }}
                  >
                    {churchLaws.map((l) => (
                      <option key={l.key} value={l.key}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {calcState.acceptanceMode === "relations" ? (
                <>
                  <div className="v2-pop-filter-row">
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--text-sm)", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={calcState.isPrimaryCulture}
                        onChange={(e) =>
                          setCalcState((prev) => ({ ...prev, isPrimaryCulture: e.target.checked }))
                        }
                      />
                      <span>{tLocale(locale, "board.pop.qual.acc.primaryYes", "Primary Culture")}</span>
                    </label>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--text-sm)", cursor: "pointer", marginLeft: 12 }}>
                      <input
                        type="checkbox"
                        checked={calcState.isHomeland}
                        onChange={(e) =>
                          setCalcState((prev) => ({ ...prev, isHomeland: e.target.checked }))
                        }
                      />
                      <span>{tLocale(locale, "v2.ui.5dbf4acc", "In Cultural Homeland")}</span>
                    </label>
                  </div>

                  {!calcState.isPrimaryCulture ? (
                    <div className="v2-pop-two-col">
                      <label className="v2-pop-field">
                        <span className="v2-pop-field-head">
                          <span>{tLocale(locale, "v2.ui.368e60b6", "Heritage Match")}</span>
                        </span>
                        <select
                          className="v2-pop-select"
                          value={calcState.heritageMatch}
                          onChange={(e) =>
                            setCalcState((prev) => ({
                              ...prev,
                              heritageMatch: e.target.value as PopHeritageMatch,
                            }))
                          }
                        >
                          <option value="same">{tLocale(locale, "v2.ui.89408ede", "Shared Heritage")}</option>
                          <option value="group">{tLocale(locale, "v2.ui.6d3ab3c2", "Shared Heritage Group")}</option>
                          <option value="none">{tLocale(locale, "v2.ui.9fde4d09", "No Shared Heritage")}</option>
                        </select>
                      </label>

                      <label className="v2-pop-field">
                        <span className="v2-pop-field-head">
                          <span>{tLocale(locale, "v2.ui.51e87752", "Language Match")}</span>
                        </span>
                        <select
                          className="v2-pop-select"
                          value={calcState.languageMatch}
                          onChange={(e) =>
                            setCalcState((prev) => ({
                              ...prev,
                              languageMatch: e.target.value as PopHeritageMatch,
                            }))
                          }
                        >
                          <option value="same">{tLocale(locale, "v2.ui.bceaad5f", "Shared Language")}</option>
                          <option value="group">{tLocale(locale, "v2.ui.43b941ec", "Shared Language Group")}</option>
                          <option value="none">{tLocale(locale, "v2.ui.aaf74622", "No Shared Language")}</option>
                        </select>
                      </label>

                      <label className="v2-pop-field">
                        <span className="v2-pop-field-head">
                          <span>{tLocale(locale, "v2.ui.4d05208c", "Tradition Match")}</span>
                        </span>
                        <select
                          className="v2-pop-select"
                          value={calcState.traditionMatch}
                          onChange={(e) =>
                            setCalcState((prev) => ({
                              ...prev,
                              traditionMatch: e.target.value as PopTraditionMatch,
                            }))
                          }
                        >
                          <option value="none">{tLocale(locale, "v2.ui.7deb86ce", "No Shared Tradition")}</option>
                          <option value="shared">{tLocale(locale, "board.pop.qual.acc.tradShared", "Shared Tradition")}</option>
                        </select>
                      </label>
                    </div>
                  ) : null}

                  <label className="v2-pop-field">
                    <span className="v2-pop-field-head">
                      <span>{tLocale(locale, "v2.ui.51ae1a3d", "Religion Relation")}</span>
                    </span>
                    <select
                      className="v2-pop-select"
                      value={calcState.religionMatch}
                      onChange={(e) =>
                        setCalcState((prev) => ({
                          ...prev,
                          religionMatch: e.target.value as PopReligionMatch,
                        }))
                      }
                    >
                      <option value="state">{tLocale(locale, "tooltip.section.religion", "State Religion")}</option>
                      <option value="trait">{tLocale(locale, "v2.ui.75897f07", "Shared Religious Trait")}</option>
                      <option value="group">{tLocale(locale, "v2.ui.40636b82", "Shared Religious Group")}</option>
                      <option value="none">{tLocale(locale, "v2.ui.863c83f7", "Different Religion")}</option>
                    </select>
                  </label>
                </>
              ) : (
                <div className="v2-pop-two-col">
                  <label className="v2-pop-field">
                    <span className="v2-pop-field-head">
                      <span>{tLocale(locale, "v2.ui.b70a0819", "Primary Culture")}</span>
                    </span>
                    <select
                      className="v2-pop-select"
                      value={calcState.primaryCultureKey}
                      onChange={(e) =>
                        setCalcState((prev) => ({ ...prev, primaryCultureKey: e.target.value }))
                      }
                    >
                      {cultures.map((c) => (
                        <option key={c.key} value={c.key}>
                          {entityText(i18n, c, "name", c.key)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="v2-pop-field">
                    <span className="v2-pop-field-head">
                      <span>{tLocale(locale, "v2.ui.cdab9302", "Pop Culture")}</span>
                    </span>
                    <select
                      className="v2-pop-select"
                      value={calcState.popCultureKey}
                      onChange={(e) =>
                        setCalcState((prev) => ({ ...prev, popCultureKey: e.target.value }))
                      }
                    >
                      {cultures.map((c) => (
                        <option key={c.key} value={c.key}>
                          {entityText(i18n, c, "name", c.key)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="v2-pop-field">
                    <span className="v2-pop-field-head">
                      <span>{tLocale(locale, "tooltip.section.religion", "State Religion")}</span>
                    </span>
                    <select
                      className="v2-pop-select"
                      value={calcState.stateReligionKey}
                      onChange={(e) =>
                        setCalcState((prev) => ({ ...prev, stateReligionKey: e.target.value }))
                      }
                    >
                      {religions.map((r) => (
                        <option key={r.key} value={r.key}>
                          {entityText(i18n, r, "name", r.key)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="v2-pop-field">
                    <span className="v2-pop-field-head">
                      <span>{tLocale(locale, "v2.ui.b63de349", "Pop Religion")}</span>
                    </span>
                    <select
                      className="v2-pop-select"
                      value={calcState.popReligionKey}
                      onChange={(e) =>
                        setCalcState((prev) => ({ ...prev, popReligionKey: e.target.value }))
                      }
                    >
                      {religions.map((r) => (
                        <option key={r.key} value={r.key}>
                          {entityText(i18n, r, "name", r.key)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {bonusSources.length > 0 ? (
                <details>
                  <summary style={{ cursor: "pointer", fontSize: "var(--text-xs)", color: "var(--vic-text-muted)" }}>
                    {tLocale(locale, "v2.ui.530e9656", "Extra Acceptance Laws & Amendments ({v0} active)", { v0: calcState.acceptanceBonusIds.length })}
                  </summary>
                  <div className="v2-pop-filter-row" style={{ marginTop: 8 }}>
                    {bonusSources.map((src) => {
                      const active = calcState.acceptanceBonusIds.includes(src.id);
                      return (
                        <button
                          key={src.id}
                          type="button"
                          className={`v2-pop-chip ${active ? "is-active" : ""}`}
                          aria-pressed={active}
                          onClick={() =>
                            setCalcState((prev) => ({
                              ...prev,
                              acceptanceBonusIds: active
                                ? prev.acceptanceBonusIds.filter((id) => id !== src.id)
                                : [...prev.acceptanceBonusIds, src.id],
                            }))
                          }
                        >
                          {src.name}
                        </button>
                      );
                    })}
                  </div>
                </details>
              ) : null}
            </section>

            {/* Advanced Laws & State Modifiers (Progressive Disclosure) */}
            <details className="v2-pop-calc-card" open>
              <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: "var(--text-base)" }}>
                {tLocale(locale, "v2.ui.ed1453c8", "Laws, Special Rules & State Modifiers")}
              </summary>

              <div className="v2-pop-field" style={{ marginTop: 8 }}>
                <div className="v2-pop-field-head">
                  <span>{tLocale(locale, "v2.ui.02e42180", "State / Country Qualifications Multiplier (%)")}</span>
                  <strong>
                    {calcState.stateMultPct >= 0 ? `+${calcState.stateMultPct}%` : `${calcState.stateMultPct}%`}
                  </strong>
                </div>
                <div className="v2-pop-range-row">
                  <input
                    type="range"
                    min={-50}
                    max={200}
                    step={5}
                    value={calcState.stateMultPct}
                    onChange={(e) =>
                      setCalcState((prev) => ({ ...prev, stateMultPct: Number(e.target.value) }))
                    }
                  />
                  <input
                    type="number"
                    min={-90}
                    max={300}
                    className="v2-pop-input tnum"
                    style={{ height: 32, padding: "0 8px" }}
                    value={calcState.stateMultPct}
                    onChange={(e) =>
                      setCalcState((prev) => ({
                        ...prev,
                        stateMultPct: Math.max(-90, Math.min(300, Number(e.target.value) || 0)),
                      }))
                    }
                  />
                </div>
              </div>

              <label className="v2-pop-field">
                <span className="v2-pop-field-head">
                  <span>{tLocale(locale, "v2.ui.abc8c183", "Social Hierarchy Law")}</span>
                </span>
                <select
                  className="v2-pop-select"
                  value={calcState.socialHierarchyLaw}
                  onChange={(e) =>
                    setCalcState((prev) => ({ ...prev, socialHierarchyLaw: e.target.value }))
                  }
                >
                  <option value="">{tLocale(locale, "v2.ui.3325850d", "None / Standard")}</option>
                  {POP_SOCIAL_HIERARCHY_LAWS.map((h) => {
                    const lawRec = laws.find((l) => l.key === h.key);
                    return (
                      <option key={h.key} value={h.key}>
                        {lawRec ? entityText(i18n, lawRec, "name", h.key) : h.key}
                      </option>
                    );
                  })}
                </select>
              </label>

              <div className="v2-pop-filter-row">
                {calcState.sourcePop === "peasants" ? (
                  <button
                    type="button"
                    className={`v2-pop-chip ${calcState.isSerfdomPeasant ? "is-active" : ""}`}
                    aria-pressed={calcState.isSerfdomPeasant}
                    onClick={() =>
                      setCalcState((prev) => ({ ...prev, isSerfdomPeasant: !prev.isSerfdomPeasant }))
                    }
                  >
                    {tLocale(locale, "v2.ui.21b0ae60", "Serfdom Peasant")}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`v2-pop-chip ${calcState.peasantLevies ? "is-active" : ""}`}
                  aria-pressed={calcState.peasantLevies}
                  onClick={() =>
                    setCalcState((prev) => ({ ...prev, peasantLevies: !prev.peasantLevies }))
                  }
                >
                  {tLocale(locale, "board.pop.qual.cond.peasantLevies", "Peasant Levies")}
                </button>
                <button
                  type="button"
                  className={`v2-pop-chip ${calcState.warriorCaste ? "is-active" : ""}`}
                  aria-pressed={calcState.warriorCaste}
                  onClick={() =>
                    setCalcState((prev) => ({ ...prev, warriorCaste: !prev.warriorCaste }))
                  }
                >
                  {tLocale(locale, "board.pop.qual.cond.warriorCaste", "Warrior Caste")}
                </button>
                <button
                  type="button"
                  className={`v2-pop-chip ${calcState.isAtheist ? "is-active" : ""}`}
                  aria-pressed={calcState.isAtheist}
                  onClick={() =>
                    setCalcState((prev) => ({ ...prev, isAtheist: !prev.isAtheist }))
                  }
                >
                  {tLocale(locale, "board.pop.qual.cond.atheist", "Atheist Pop")}
                </button>
                {calcState.sourcePop === "soldiers" ? (
                  <button
                    type="button"
                    className={`v2-pop-chip ${calcState.deployedWar ? "is-active" : ""}`}
                    aria-pressed={calcState.deployedWar}
                    onClick={() =>
                      setCalcState((prev) => ({ ...prev, deployedWar: !prev.deployedWar }))
                    }
                  >
                    {tLocale(locale, "v2.ui.fbd0f192", "Deployed in War")}
                  </button>
                ) : null}
              </div>

              {calcState.activeModifierIds.length > 0 ? (
                <div className="v2-pop-filter-row">
                  {calcState.activeModifierIds.map((id) => {
                    const modItem = allModifiers.find((m) => m.id === id);
                    return (
                      <button
                        key={id}
                        type="button"
                        className="v2-pop-chip is-active"
                        onClick={() =>
                          setCalcState((prev) => ({
                            ...prev,
                            activeModifierIds: prev.activeModifierIds.filter((x) => x !== id),
                          }))
                        }
                      >
                        <span>{modItem ? entityText(i18n, modItem, "name", modItem.key) : id}</span>
                        <span>×</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </details>
          </div>

          {/* Right Real-Time Results Pane */}
          <div ref={calcResultsRef} className="v2-pop-calc-results">
            <div
              className="v2-pop-calc-card"
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "10px 14px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <strong>
                  {tLocale(locale, "v2.ui.621df92b", "Target Professions Qualification Output")}
                </strong>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div className="v2-tabs" style={{ padding: 2 }}>
                  <button
                    type="button"
                    className={`v2-tab-btn ${calcSort === "monthly" ? "is-active" : ""}`}
                    style={{ height: 26, fontSize: "var(--text-xs)", padding: "0 8px" }}
                    onClick={() => setCalcSort("monthly")}
                  >
                    {tLocale(locale, "v2.ui.1d35a403", "By Growth")}
                  </button>
                  <button
                    type="button"
                    className={`v2-tab-btn ${calcSort === "strata" ? "is-active" : ""}`}
                    style={{ height: 26, fontSize: "var(--text-xs)", padding: "0 8px" }}
                    onClick={() => setCalcSort("strata")}
                  >
                    {tLocale(locale, "v2.ui.71977d37", "By Strata")}
                  </button>
                </div>
                <button
                  type="button"
                  className={`v2-btn ${pinnedBaseline ? "is-primary" : ""}`}
                  style={{ height: 30, fontSize: "var(--text-xs)" }}
                  onClick={handlePinBaseline}
                  title={
                    tLocale(locale, "v2.ui.c7d8cb88", "Pin current results as comparison baseline, then adjust parameters to inspect delta")
                  }
                >
                  <LucideIcon name="git-compare" size={13} />
                  <span>
                    {pinnedBaseline
                      ? tLocale(locale, "v2.ui.a1f95c51", "Update Baseline")
                      : tLocale(locale, "v2.ui.dd903393", "Pin Baseline")}
                  </span>
                </button>
                <button
                  type="button"
                  className="v2-btn"
                  style={{ height: 30, fontSize: "var(--text-xs)" }}
                  onClick={handleCopyCalcShare}
                >
                  <LucideIcon name="link" size={13} />
                  <span>{copiedShare ? (tLocale(locale, "ui.copied", "Copied")) : tLocale(locale, "v2.ui.e5357e27", "Share")}</span>
                </button>
              </div>
            </div>

            {pinnedBaseline ? (
              <div className="v2-pop-baseline-bar">
                <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                  <LucideIcon name="git-compare" size={14} />
                  <span style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.355ae365", "Comparing against baseline:")}{" "}
                    <strong>{pinnedBaseline.label}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  className="v2-pop-chip"
                  onClick={() => setPinnedBaseline(null)}
                >
                  {tLocale(locale, "v2.ui.9345822f", "Clear")}
                </button>
              </div>
            ) : null}

            <div className="v2-pop-result-grid">
              {calcResults.map(({ pop, result }) => {
                const monthly = result.monthlyChange ?? 0;
                const tone = monthly > 0 ? "is-pos" : monthly < 0 ? "is-neg" : "is-zero";
                const etaMonths = monthly > 0 ? Math.ceil(targetGoal / monthly) : null;
                const baseEntry = pinnedBaseline?.map.get(result.key) || null;
                const monthlyDelta = baseEntry ? monthly - baseEntry.monthly : null;
                const roundedDelta = monthlyDelta !== null ? Math.round(monthlyDelta * 10) / 10 : null;
                const deltaStr =
                  roundedDelta !== null && Math.abs(roundedDelta) >= 0.1
                    ? Math.abs(roundedDelta) >= 100
                      ? `${roundedDelta > 0 ? "+" : ""}${formatNumber(Math.round(roundedDelta), locale, 0)}`
                      : `${roundedDelta > 0 ? "+" : ""}${roundedDelta.toFixed(1).replace(/\.0$/, "")}`
                    : "";
                const roundedMonthly = Math.round(monthly * 10) / 10;
                const monthlyStr =
                  Math.abs(roundedMonthly) >= 100
                    ? `${roundedMonthly > 0 ? "+" : ""}${formatNumber(Math.round(roundedMonthly), locale, 0)}`
                    : `${roundedMonthly > 0 ? "+" : ""}${roundedMonthly.toFixed(1).replace(/\.0$/, "")}`;
                return (
                  <article
                    key={result.key}
                    className={`v2-pop-result-card ${focusPop === result.key ? "is-focused" : ""}`}
                  >
                    <div className="v2-pop-result-head">
                      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                        <img
                          className="v2-pop-icon-sm"
                          src={getPopIconUrl(result.key, pop)}
                          alt=""
                          loading="lazy"
                        />
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ fontSize: "var(--text-base)" }}>
                            {getPopDisplayName(result.key, pop, i18n)}
                          </strong>
                          <div className="v2-muted" style={{ fontSize: 12 }}>
                            {pop ? getPopStrataLabel(pop.strata, locale) : ""}
                            {result.potential != null
                              ? ` · ${tLocale(locale, "v2.ui.1f70882a", "Potential")} ${result.potential.toFixed(2).replace(/\.?0+$/, "")}`
                              : ""}
                          </div>
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div className={`v2-pop-result-monthly ${tone}`}>
                          {monthlyStr}
                          <small style={{ fontSize: 12, fontWeight: 400, marginLeft: 2 }}>
                            /{tLocale(locale, "v2.ui.6680dbde", "mo")}
                          </small>
                        </div>
                        {deltaStr ? (
                          <div
                            className={`v2-pop-delta-badge tnum ${
                              (roundedDelta || 0) > 0 ? "is-pos" : "is-neg"
                            }`}
                          >
                            Δ {deltaStr}/{tLocale(locale, "v2.ui.6680dbde", "mo")}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        fontSize: 12,
                      }}
                      className="v2-muted tnum"
                    >
                      <span>
                        {etaMonths != null
                          ? tLocale(locale, "v2.ui.fb0b62a3", "Reach {v0}: ~{v1} mo", { v0: formatNumber(targetGoal, locale, 0), v1: formatNumber(etaMonths, locale, 0) })
                          : result.status === "decay"
                            ? tLocale(locale, "v2.ui.ac53c162", "Decaying (below threshold)")
                            : tLocale(locale, "v2.ui.c8d7b76f", "Blocked / Zero growth")}
                      </span>
                      {result.seededAmount != null && result.seededAmount > 0 ? (
                        <span>
                          {tLocale(locale, "v2.ui.cb63addf", "Seed")} {formatNumber(Math.round(result.seededAmount), locale, 0)}
                        </span>
                      ) : null}
                    </div>

                    {result.factors.length > 0 ? (
                      <div className="v2-pop-factor-list">
                        {result.factors.map((f, idx) => (
                          <span
                            key={`${f.labelKey}-${idx}`}
                            className={`v2-pop-factor-tag ${f.tone === "pos" ? "is-pos" : f.tone === "neg" ? "is-neg" : ""}`}
                          >
                            <span>{getPopFactorLabel(f, i18n)}</span>
                            <strong>{formatPopFactorValue(f)}</strong>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </div>
        </div>
        </>
      ) : (
        /* ==================== TAB 3: QUALIFICATION MODIFIERS ==================== */
        <div className="v2-pop-master-detail">
          <aside className="v2-pop-list-pane">
            <input
              type="search"
              className="v2-pop-input"
              value={modSearch}
              onChange={(e) => setModSearch(e.target.value)}
              placeholder={tLocale(locale, "v2.ui.a507a60a", "Search modifier source or key…")}
            />
            <div className="v2-pop-filter-row">
              <button
                type="button"
                className={`v2-pop-chip ${modCategory === "all" ? "is-active" : ""}`}
                onClick={() => setModCategory("all")}
              >
                {tLocale(locale, "ui.all", "All")}
              </button>
              {POP_MODIFIER_CATEGORY_ORDER.filter((cat) =>
                allModifiers.some((m) => m.category === cat),
              ).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`v2-pop-chip ${modCategory === cat ? "is-active" : ""}`}
                  onClick={() => setModCategory(cat)}
                >
                  {getPopModCategoryLabel(cat, locale)}
                </button>
              ))}
              {hasAnyModChanges ? (
                <button
                  type="button"
                  className={`v2-pop-chip ${onlyModChanged ? "is-active" : ""}`}
                  onClick={() => setOnlyModChanged((v) => !v)}
                >
                  {tLocale(locale, "v2.ui.78309ed6", "Mod Changes")}
                </button>
              ) : null}
            </div>

            <div className="v2-pop-list-scroll" role="listbox">
              {filteredModifiers.map((m) => {
                const selected = activeMod?.id === m.id;
                const modCh = getPopModifierModChange(m, manifest.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`v2-pop-list-item ${selected ? "is-selected" : ""}`}
                    onClick={() => navigate(`/pops/modifiers/${encodeURIComponent(m.id)}`)}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: "var(--text-sm)" }}>
                        {entityText(i18n, m, "name", m.key)}
                      </div>
                      <div className="v2-muted" style={{ fontSize: 12 }}>
                        {getPopModCategoryLabel(m.category, locale)} · {(m.modifiers || []).length}{" "}
                        {tLocale(locale, "v2.ui.6698d38e", "effects")}
                      </div>
                    </div>
                    {modCh ? (
                      <span className="v2-tag is-accent" style={{ height: 22, fontSize: 12 }}>
                        {modCh.source}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </aside>

          <div className="v2-pop-detail-pane">
            {activeMod ? (
              <section className="v2-detail-layer">
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 14 }}>
                  <div>
                    <h2 style={{ fontSize: "var(--text-title)" }}>
                      {entityText(i18n, activeMod, "name", activeMod.key)}
                    </h2>
                    <div className="v2-pop-hero-meta" style={{ marginTop: 6 }}>
                      <span className="v2-tag">{getPopModCategoryLabel(activeMod.category, locale)}</span>
                      <code className="v2-muted" style={{ fontSize: 12 }}>{activeMod.key}</code>
                    </div>
                  </div>
                  {resolvePopModifierCalcPatch(activeMod, citLawKeys) ? (
                    <button
                      type="button"
                      className="v2-btn is-primary"
                      onClick={() => applyModifierToCalc(activeMod)}
                    >
                      <LucideIcon name="calculator" size={14} />
                      <span>{tLocale(locale, "board.pop.qual.mod.applyToCalc", "Apply to Calculator")}</span>
                    </button>
                  ) : null}
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {(activeMod.modifiers || []).map((eff, idx) => {
                    const def = modifierDefs[eff.key];
                    const name = def ? entityText(i18n, def, "name", eff.key) : eff.key;
                    const val = formatPopModifierEffectValue(eff, def, locale);
                    const tone = getPopModifierEffectTone(eff, def);
                    return (
                      <div key={`${eff.key}-${idx}`} className="v2-modifier-row">
                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          <strong>{name}</strong>
                          <code className="v2-muted" style={{ fontSize: 12 }}>{eff.key}</code>
                        </div>
                        {val ? (
                          <strong
                            className="tnum"
                            style={{
                              color:
                                tone === "pos"
                                  ? "var(--vic-positive)"
                                  : tone === "neg"
                                    ? "var(--vic-negative)"
                                    : "var(--vic-num-base)",
                            }}
                          >
                            {val}
                          </strong>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
