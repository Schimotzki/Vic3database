import { isChineseLocale } from "@/core/locales-config";
import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { TechnologyTooltipBody } from "@/components/TechnologyTooltipBody";
import { WideDialog } from "@/components/WideDialog";
import { useApp } from "@/core/app-context";
import { getCountryDisplayName } from "@/core/domain/country-engine";
import {
  LAW_CATEGORY_ORDER,
  LAW_STANCE_META,
  buildAmendmentDisambiguatorMap,
  buildAmendmentScriptGroups,
  buildAmendmentStartingCountriesMap,
  buildAmendmentTree,
  buildIdeologyDisambiguatorMap,
  buildLawIdeologyStances,
  buildLawScriptSections,
  buildLawStartingCountriesMap,
  buildLawTree,
  buildLawVariantChildrenMap,
  extractLawRefKey,
  getAmendmentRelatedLawKeys,
  getAmendmentTaxModifierRows,
  getLawCategoryLabel,
  lawAmendmentHasFeature,
  resolveLawModifierTone,
  sortLawGroupsByGameOrder,
  type LawAmendmentFeatureKey,
} from "@/core/domain/law-engine";
import {
  cleanGameDescriptionText,
  formatGameSourcePath,
  resolveIdeologyIconUrl,
  resolveLawIconUrl,
} from "@/core/domain/politics-engine";
import {
  resolveTechnologyEras,
  resolveTechnologyIconUrl,
} from "@/core/domain/technology-engine";
import { entityIconUrl,
  entityText,
  formatNumber, tLocale, pickBilingualText } from "@/core/i18n";
import { isRouteSupportedBySite, normalizeModChange, siteDisplayTitle } from "@/core/site-manifest";
import type {
  LawAmendmentRecord,
  LawRecord,
  ModifierEntry,
} from "@/core/types";
import "@/styles/politics.css";

const STARTING_COUNTRY_PREVIEW = 18;

const AMENDMENT_FEATURES: ReadonlyArray<{
  key: LawAmendmentFeatureKey;
  zh: string;
  en: string;
}> = [
  { key: "starting", zh: "1836 开局", en: "1836 Starting" },
  { key: "sponsorModifier", zh: "发起方集团修正", en: "Sponsor Modifiers" },
  { key: "taxModifier", zh: "分级税率", en: "Tax Modifiers" },
  { key: "scriptEffect", zh: "脚本效果", en: "Script Effects" },
];

function toneToColor(tone: "positive" | "negative" | "neutral"): string {
  if (tone === "positive") return "var(--vic-positive)";
  if (tone === "negative") return "var(--vic-negative)";
  return "var(--vic-num-base)";
}

export function LawBoardPage() {
  const { route, manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const listPaneRef = useRef<HTMLElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [rawSearch, setRawSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [isComposing, setIsComposing] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedGroup, setSelectedGroup] = useState("all");
  const [variantsOnly, setVariantsOnly] = useState(false);
  const [selectedFeature, setSelectedFeature] = useState<"" | LawAmendmentFeatureKey>("");
  const [modChangeFilter, setModChangeFilter] = useState<"all" | "any" | "added" | "adjusted">("all");
  const [expandStartingCountries, setExpandStartingCountries] = useState(false);
  const [showIdeologySuffix, setShowIdeologySuffix] = useState(false);
  const [amendmentsModalOpen, setAmendmentsModalOpen] = useState(false);
  const [stancesModalOpen, setStancesModalOpen] = useState(false);

  const isAmendments =
    route.routePath === "/law/amendments" || route.routePath.startsWith("/law/amendments/");

  const selectedKeyFromRoute = useMemo(() => {
    if (isAmendments) {
      const m = /^\/law\/amendments\/([^/]+)/.exec(route.routePath);
      return m ? decodeURIComponent(m[1]) : "";
    }
    const m = /^\/law\/([^/]+)/.exec(route.routePath);
    return m && m[1] !== "amendments" ? decodeURIComponent(m[1]) : "";
  }, [route.routePath, isAmendments]);

  const hasDetailRoute = Boolean(selectedKeyFromRoute);

  const onSpaLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, targetPath: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(targetPath);
  };

  // Reset tab-specific filters & country expansion on tab/entity change
  useEffect(() => {
    setSelectedCategory("all");
    setSelectedGroup("all");
    setVariantsOnly(false);
    setSelectedFeature("");
    setModChangeFilter("all");
    setRawSearch("");
    setSearchQuery("");
  }, [isAmendments, route.siteId]);

  useEffect(() => {
    setExpandStartingCountries(false);
  }, [selectedKeyFromRoute, isAmendments]);

  // Load required chunks concurrently
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const chunks = ["law", "ideology", "technology", "country", "region"];
    if (dataset?.index?.chunks?.building) chunks.push("building");
    ensureChunks(chunks)
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, route.siteId, route.versionParam, dataset?.index]);

  // 120ms debounced search with IME protection
  useEffect(() => {
    if (isComposing) return;
    if (!rawSearch.trim()) {
      setSearchQuery("");
      return;
    }
    const timer = window.setTimeout(() => {
      setSearchQuery(rawSearch.trim().toLowerCase());
    }, 120);
    return () => window.clearTimeout(timer);
  }, [rawSearch, isComposing]);

  // Scroll left list to top when filters change
  useEffect(() => {
    if (listPaneRef.current) {
      listPaneRef.current.scrollTop = 0;
    }
  }, [selectedCategory, selectedGroup, variantsOnly, selectedFeature, modChangeFilter, searchQuery, isAmendments]);

  const laws = dataset?.laws ?? [];
  const lawGroups = dataset?.lawGroups ?? [];
  const lawAmendments = dataset?.lawAmendments ?? [];
  const ideologies = dataset?.ideologies ?? [];
  const technologies = dataset?.technologies ?? [];
  const countries = dataset?.countries ?? [];
  const buildings = dataset?.buildings ?? [];

  const lawByKey = useMemo(() => new Map(laws.map((l) => [l.key, l])), [laws]);
  const lawGroupByKey = useMemo(() => new Map(lawGroups.map((g) => [g.key, g])), [lawGroups]);
  const techByKey = useMemo(() => new Map(technologies.map((tech) => [tech.key, tech])), [technologies]);
  const buildingByKey = useMemo(() => new Map(buildings.map((b) => [b.key, b])), [buildings]);
  const amendmentByKey = useMemo(() => new Map(lawAmendments.map((a) => [a.key, a])), [lawAmendments]);
  const countryByTag = useMemo(() => new Map(countries.map((c) => [c.tag, c])), [countries]);
  const stateRegionByKey = useMemo(
    () => new Map((dataset?.stateRegions ?? []).map((s) => [s.key, s])),
    [dataset?.stateRegions],
  );
  const geoRegionByKey = useMemo(
    () => new Map((dataset?.geographicRegions ?? []).map((g) => [g.key, g])),
    [dataset?.geographicRegions],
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

  const variantChildrenMap = useMemo(() => buildLawVariantChildrenMap(laws), [laws]);
  const countrySortCtx = useMemo(
    () => ({ i18n, byStateRegion: stateRegionByKey }),
    [i18n, stateRegionByKey],
  );
  const lawStartingMap = useMemo(
    () => buildLawStartingCountriesMap(countries, countrySortCtx),
    [countries, countrySortCtx],
  );
  const amendmentStartingMap = useMemo(
    () => buildAmendmentStartingCountriesMap(countries, countrySortCtx),
    [countries, countrySortCtx],
  );
  const ideologyDisambiguators = useMemo(
    () => buildIdeologyDisambiguatorMap(ideologies, i18n),
    [ideologies, i18n],
  );

  const sortedLawGroups = useMemo(
    () => [...lawGroups].sort(sortLawGroupsByGameOrder),
    [lawGroups],
  );

  const hasAnyModChanges = useMemo(() => {
    const list = isAmendments ? lawAmendments : laws;
    return list.some((item) => Boolean(normalizeModChange(item, manifest.id)));
  }, [isAmendments, lawAmendments, laws, manifest.id]);

  // Filtered Laws
  const filteredLaws = useMemo(() => {
    return laws.filter((law) => {
      const grp = lawGroupByKey.get(law.group_key);
      if (selectedCategory !== "all" && grp?.category !== selectedCategory) return false;
      if (selectedGroup !== "all" && law.group_key !== selectedGroup) return false;
      if (variantsOnly && !law.parent) return false;
      if (modChangeFilter !== "all") {
        const mc = normalizeModChange(law, manifest.id);
        if (!mc) return false;
        if (modChangeFilter !== "any" && mc.kind !== modChangeFilter) return false;
      }
      if (searchQuery) {
        const name = entityText(i18n, law, "name", law.key).toLowerCase();
        const desc = cleanGameDescriptionText(entityText(i18n, law, "desc", ""), i18n).toLowerCase();
        const groupName = grp ? entityText(i18n, grp, "name", grp.key).toLowerCase() : "";
        if (
          !name.includes(searchQuery) &&
          !law.key.toLowerCase().includes(searchQuery) &&
          !groupName.includes(searchQuery) &&
          !desc.includes(searchQuery)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [laws, lawGroupByKey, selectedCategory, selectedGroup, variantsOnly, modChangeFilter, manifest.id, searchQuery, i18n]);

  const lawTree = useMemo(
    () => buildLawTree(filteredLaws, lawGroupByKey),
    [filteredLaws, lawGroupByKey],
  );

  const orderedFilteredLawKeys = useMemo(
    () => lawTree.flatMap((cat) => cat.groups.flatMap((g) => g.laws.map((l) => l.key))),
    [lawTree],
  );

  // Filtered Amendments
  const filteredAmendments = useMemo(() => {
    return lawAmendments.filter((amd) => {
      const relatedLawKeys = getAmendmentRelatedLawKeys(amd);
      const isGeneric = relatedLawKeys.length === 0;
      const relatedGroups = new Set<string>();
      const relatedCategories = new Set<string>();
      if (isGeneric) {
        relatedCategories.add("generic");
      } else {
        for (const lk of relatedLawKeys) {
          const l = lawByKey.get(lk);
          if (l?.group_key) {
            relatedGroups.add(l.group_key);
            const g = lawGroupByKey.get(l.group_key);
            if (g?.category) relatedCategories.add(g.category);
          }
        }
      }
      if (selectedCategory !== "all" && !relatedCategories.has(selectedCategory)) return false;
      if (selectedGroup !== "all" && !relatedGroups.has(selectedGroup)) return false;
      if (selectedFeature && !lawAmendmentHasFeature(amd, selectedFeature, amendmentStartingMap)) {
        return false;
      }
      if (modChangeFilter !== "all") {
        const mc = normalizeModChange(amd, manifest.id);
        if (!mc) return false;
        if (modChangeFilter !== "any" && mc.kind !== modChangeFilter) return false;
      }
      if (searchQuery) {
        const name = entityText(i18n, amd, "name", amd.key).toLowerCase();
        const desc = cleanGameDescriptionText(
          entityText(i18n, amd, "description", entityText(i18n, amd, "desc", "")),
          i18n,
        ).toLowerCase();
        const relatedLawNames = relatedLawKeys
          .map((lk) => {
            const l = lawByKey.get(lk);
            return l ? `${entityText(i18n, l, "name", lk)} ${lk}` : lk;
          })
          .join(" ")
          .toLowerCase();
        const startingNames = (amendmentStartingMap.get(amd.key) || [])
          .map((s) => `${getCountryDisplayName(s.country, countryNameCtx).displayName} ${s.country.tag}`)
          .join(" ")
          .toLowerCase();
        if (
          !name.includes(searchQuery) &&
          !amd.key.toLowerCase().includes(searchQuery) &&
          !desc.includes(searchQuery) &&
          !relatedLawNames.includes(searchQuery) &&
          !startingNames.includes(searchQuery)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    lawAmendments,
    lawByKey,
    lawGroupByKey,
    selectedCategory,
    selectedGroup,
    selectedFeature,
    amendmentStartingMap,
    modChangeFilter,
    manifest.id,
    searchQuery,
    i18n,
  ]);

  const amendmentTree = useMemo(
    () => buildAmendmentTree(filteredAmendments, lawByKey, lawGroupByKey, i18n),
    [filteredAmendments, lawByKey, lawGroupByKey, i18n],
  );

  const orderedFilteredAmendmentKeys = useMemo(
    () => amendmentTree.flatMap((cat) => cat.groups.flatMap((g) => g.amendments.map((a) => a.key))),
    [amendmentTree],
  );

  // Active selection
  const activeLaw: LawRecord | null = useMemo(() => {
    if (isAmendments) return null;
    if (selectedKeyFromRoute && lawByKey.has(selectedKeyFromRoute)) {
      return lawByKey.get(selectedKeyFromRoute) ?? null;
    }
    const firstKey = orderedFilteredLawKeys[0];
    return (firstKey ? lawByKey.get(firstKey) : null) ?? laws[0] ?? null;
  }, [isAmendments, selectedKeyFromRoute, lawByKey, orderedFilteredLawKeys, laws]);

  const activeAmendment: LawAmendmentRecord | null = useMemo(() => {
    if (!isAmendments) return null;
    if (selectedKeyFromRoute && amendmentByKey.has(selectedKeyFromRoute)) {
      return amendmentByKey.get(selectedKeyFromRoute) ?? null;
    }
    const firstKey = orderedFilteredAmendmentKeys[0];
    return (firstKey ? amendmentByKey.get(firstKey) : null) ?? lawAmendments[0] ?? null;
  }, [isAmendments, selectedKeyFromRoute, amendmentByKey, orderedFilteredAmendmentKeys, lawAmendments]);

  // Document title (prefixes active law/amendment localized name when on a detail route)
  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const boardTitle = isAmendments
      ? tLocale(locale, "v2.ui.cbaeb3c4", "Law Amendments")
      : tLocale(locale, "party.laws", "Laws");
    const detailRecord = hasDetailRoute
      ? isAmendments
        ? activeAmendment
        : activeLaw
      : null;
    const detailName = detailRecord
      ? entityText(i18n, detailRecord, "name", detailRecord.key)
      : "";
    document.title = detailName
      ? `${detailName} - ${boardTitle} - ${siteName}`
      : `${boardTitle} - ${siteName}`;
  }, [isAmendments, hasDetailRoute, activeLaw, activeAmendment, manifest, locale, isEn, i18n]);

  // Filter mismatch check (when active item is hidden by current filters)
  const isFilterMismatch = useMemo(() => {
    if (!hasDetailRoute) return false;
    if (isAmendments) {
      return Boolean(activeAmendment && !orderedFilteredAmendmentKeys.includes(activeAmendment.key));
    }
    return Boolean(activeLaw && !orderedFilteredLawKeys.includes(activeLaw.key));
  }, [
    hasDetailRoute,
    isAmendments,
    activeAmendment,
    orderedFilteredAmendmentKeys,
    activeLaw,
    orderedFilteredLawKeys,
  ]);

  // Keyboard ↑/↓ navigation
  useEffect(() => {
    const keys = isAmendments ? orderedFilteredAmendmentKeys : orderedFilteredLawKeys;
    const currentKey = isAmendments ? activeAmendment?.key : activeLaw?.key;
    if (keys.length === 0) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      const idx = currentKey ? keys.indexOf(currentKey) : -1;
      const nextIdx =
        e.key === "ArrowDown"
          ? idx < 0
            ? 0
            : Math.min(keys.length - 1, idx + 1)
          : idx <= 0
            ? 0
            : idx - 1;
      const nextKey = keys[nextIdx];
      if (!nextKey || nextKey === currentKey) return;
      navigate(
        isAmendments
          ? `/law/amendments/${encodeURIComponent(nextKey)}`
          : `/law/${encodeURIComponent(nextKey)}`,
      );
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isAmendments, orderedFilteredAmendmentKeys, orderedFilteredLawKeys, activeAmendment?.key, activeLaw?.key, navigate]);

  // Scroll active tree row into center of left pane (without shifting page scroll)
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const pane = listPaneRef.current;
      if (!pane) return;
      const activeEl = pane.querySelector(".v2-law-tree-row.is-active") as HTMLElement | null;
      if (!activeEl) return;
      const paneRect = pane.getBoundingClientRect();
      const elRect = activeEl.getBoundingClientRect();
      const isVisible = elRect.top >= paneRect.top + 40 && elRect.bottom <= paneRect.bottom - 12;
      if (!isVisible) {
        const delta = elRect.top - paneRect.top - pane.clientHeight * 0.42;
        pane.scrollTop = Math.max(0, pane.scrollTop + delta);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeLaw?.key, activeAmendment?.key, isAmendments, loading, lawTree.length, amendmentTree.length]);

  const activeFilterCount =
    (selectedCategory !== "all" ? 1 : 0) +
    (selectedGroup !== "all" ? 1 : 0) +
    (variantsOnly ? 1 : 0) +
    (selectedFeature ? 1 : 0) +
    (modChangeFilter !== "all" ? 1 : 0);

  const resetAllFilters = () => {
    setRawSearch("");
    setSearchQuery("");
    setSelectedCategory("all");
    setSelectedGroup("all");
    setVariantsOnly(false);
    setSelectedFeature("");
    setModChangeFilter("all");
  };

  // Derived data for active Law
  const activeLawGroup = activeLaw ? lawGroupByKey.get(activeLaw.group_key) ?? null : null;
  const activeLawStances = useMemo(
    () => buildLawIdeologyStances(activeLaw, ideologies, lawByKey, i18n),
    [activeLaw, ideologies, lawByKey, i18n],
  );
  const activeLawScriptSections = useMemo(
    () => buildLawScriptSections(activeLaw, activeLawGroup, locale),
    [activeLaw, activeLawGroup, locale],
  );
  const activeLawAmendments = useMemo<LawAmendmentRecord[]>(() => {
    if (!activeLaw) return [];
    const seen = new Set<string>();
    const out: LawAmendmentRecord[] = [];
    for (const ref of activeLaw.amendments || []) {
      const k = extractLawRefKey(ref);
      const resolved = amendmentByKey.get(k) || (typeof ref === "object" && ref && "key" in ref ? (ref as LawAmendmentRecord) : null);
      if (resolved && !seen.has(resolved.key)) {
        seen.add(resolved.key);
        out.push(resolved);
      }
    }
    // Also include any amendments referencing this law via parent_law / allowed_laws
    for (const amd of lawAmendments) {
      if (seen.has(amd.key)) continue;
      if (amd.parent_law === activeLaw.key || (amd.allowed_laws || []).some((r) => extractLawRefKey(r) === activeLaw.key)) {
        seen.add(amd.key);
        out.push(amd);
      }
    }
    return out;
  }, [activeLaw, amendmentByKey, lawAmendments]);

  const activeLawStartingCountries = activeLaw ? lawStartingMap.get(activeLaw.key) || [] : [];
  const activeLawVariants = activeLaw ? variantChildrenMap.get(activeLaw.key) || [] : [];
  const activeLawParent = activeLaw?.parent ? lawByKey.get(activeLaw.parent) ?? null : null;

  // Derived data for active Amendment
  const activeAmendmentScriptGroups = useMemo(
    () => buildAmendmentScriptGroups(activeAmendment, locale),
    [activeAmendment, locale],
  );
  const activeAmendmentTaxRows = useMemo(
    () => getAmendmentTaxModifierRows(activeAmendment),
    [activeAmendment],
  );
  const activeAmendmentStarting = activeAmendment
    ? amendmentStartingMap.get(activeAmendment.key) || []
    : [];

  const canNavCountry = isRouteSupportedBySite(manifest, "/country");
  const canNavIdeology = isRouteSupportedBySite(manifest, "/ideology");
  const canNavTech = isRouteSupportedBySite(manifest, "/technology");
  const technologyEras = useMemo(
    () => resolveTechnologyEras(dataset?.technologyEras),
    [dataset?.technologyEras],
  );

  const amendmentDisambiguators = useMemo(
    () =>
      buildAmendmentDisambiguatorMap(lawAmendments, i18n, {
        lawByKey,
        startingMap: amendmentStartingMap,
        getCountryName: (country) => getCountryDisplayName(country, countryNameCtx).displayName,
      }),
    [lawAmendments, i18n, lawByKey, amendmentStartingMap, countryNameCtx],
  );

  const cleanModifierName = (mod: ModifierEntry): string =>
    cleanGameDescriptionText(
      entityText(i18n, mod, "name", mod.key).replace(/@[A-Za-z0-9_]+!/g, ""),
      i18n,
    );

  const formatModifierDisplayValue = (mod: ModifierEntry): string => {
    const raw = cleanGameDescriptionText(
      entityText(i18n, mod, "value", String(mod.value_raw ?? mod.value ?? "")).replace(/@[A-Za-z0-9_]+!/g, ""),
      i18n,
    ).trim();
    if (raw.toLowerCase() === "yes") return tLocale(locale, "ui.yes", "Yes");
    if (raw.toLowerCase() === "no") return tLocale(locale, "ui.no", "No");
    return raw;
  };

  const renderModifierGrid = (list: ModifierEntry[]) => (
    <div className="v2-law-mod-grid">
      {list.map((mod, idx) => {
        const tone = resolveLawModifierTone(mod);
        const valText = formatModifierDisplayValue(mod);
        return (
          <div key={`${mod.key}-${idx}`} className="v2-law-mod-row">
            <span className="v2-law-mod-name" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span>{cleanModifierName(mod)}</span>
              <button
                type="button"
                className="v2-icon-btn"
                style={{ width: 20, height: 20 }}
                title={t("v2.modifiers.traceSource", "Trace all sources of this modifier")}
                aria-label={t("v2.modifiers.traceSource", "Trace all sources of this modifier")}
                onClick={() => navigate(`/modifiers/${encodeURIComponent(mod.key)}`)}
              >
                <LucideIcon name="search" size={11} />
              </button>
            </span>
            <strong className="v2-law-mod-val v2-num" style={{ color: toneToColor(tone) }}>
              {valText}
            </strong>
          </div>
        );
      })}
    </div>
  );

  const renderInstitutionLabel = (inst: LawRecord["institution"]): string => {
    if (!inst) return "";
    if (typeof inst === "string") {
      return i18n.dataMessages[`institution:${inst}.name`] || i18n.dataMessages[inst] || inst;
    }
    return entityText(i18n, inst, "name", inst.key);
  };

  const renderEnactmentEffectText = (eff: { template?: string }): string => {
    const tpl = eff.template || "";
    if (!tpl) return "";
    const fallbackMap: Record<string, { zh: string; en: string }> = {
      "enum.lawEnactmentEffect.liberateSlaves": {
        zh: "颁布时解放奴隶",
        en: "Liberates enslaved people when enacted",
      },
      "enum.lawEnactmentEffect.liberateSlavesInIncorporatedStates": {
        zh: "颁布时解放已整合州的奴隶",
        en: "Liberates enslaved people in incorporated states when enacted",
      },
    };
    const fb = fallbackMap[tpl];
    return t(tpl, fb ? (pickBilingualText(locale, fb.zh, fb.en)) : tpl);
  };

  const categoryChoices = isAmendments
    ? [...LAW_CATEGORY_ORDER, "generic"]
    : [...LAW_CATEGORY_ORDER];

  const availableGroupOptions = useMemo(
    () =>
      sortedLawGroups.filter(
        (g) => selectedCategory === "all" || selectedCategory === "generic" || g.category === selectedCategory,
      ),
    [sortedLawGroups, selectedCategory],
  );

  return (
    <div className={`v2-law-shell v2-ideo-shell ${hasDetailRoute ? "has-detail-route" : ""}`}>
      {/* Unified Politics Workbench Toolbar */}
      <section className="v2-card v2-pol-toolbar">
        <div className="v2-pol-toolbar-row v2-law-toolbar-row">
          <div className="v2-law-mode-switch" role="tablist">
            <a
              role="tab"
              aria-selected={!isAmendments}
              className={`v2-btn v2-btn-sm ${!isAmendments ? "is-active" : ""}`}
              href={buildHref("/law")}
              onClick={(e) => onSpaLinkClick(e, "/law")}
            >
              <span>{t("v2.lawsTab", "Laws")}</span>
              <span className="v2-num" style={{ opacity: 0.78, fontSize: "12px" }}>
                {laws.length}
              </span>
            </a>
            <a
              role="tab"
              aria-selected={isAmendments}
              className={`v2-btn v2-btn-sm ${isAmendments ? "is-active" : ""}`}
              href={buildHref("/law/amendments")}
              onClick={(e) => onSpaLinkClick(e, "/law/amendments")}
            >
              <span>{t("v2.amendmentsTab", "Amendments")}</span>
              <span className="v2-num" style={{ opacity: 0.78, fontSize: "12px" }}>
                {lawAmendments.length}
              </span>
            </a>
          </div>

          <div className="v2-pol-search-wrap">
            <LucideIcon name="search" size={15} />
            <input
              className="v2-input"
              type="search"
              value={rawSearch}
              placeholder={
                isAmendments
                  ? tLocale(locale, "v2.ui.0946bf20", "Search amendments, laws…")
                  : tLocale(locale, "v2.ui.c12345e5", "Search laws, groups…")
              }
              onChange={(e) => setRawSearch(e.target.value)}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={(e) => {
                setIsComposing(false);
                setSearchQuery(e.currentTarget.value.trim().toLowerCase());
              }}
            />
          </div>

          <div className="v2-pol-segmented" role="group" aria-label={tLocale(locale, "v2.ui.06f52fdb", "Category filter")}>
            <button
              type="button"
              className={`v2-btn v2-btn-sm ${selectedCategory === "all" ? "is-active" : ""}`}
              onClick={() => {
                setSelectedCategory("all");
                setSelectedGroup("all");
              }}
            >
              {tLocale(locale, "ui.all", "All")}
            </button>
            {categoryChoices.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`v2-btn v2-btn-sm ${selectedCategory === cat ? "is-active" : ""}`}
                onClick={() => {
                  setSelectedCategory(cat);
                  setSelectedGroup("all");
                }}
              >
                {getLawCategoryLabel(cat, locale)}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`v2-btn v2-btn-sm ${showFilters || activeFilterCount > 0 ? "is-active" : ""}`}
            onClick={() => setShowFilters((v) => !v)}
          >
            <LucideIcon name="sliders-horizontal" size={14} />
            <span>{tLocale(locale, "ui.filters", "Filters")}</span>
            {activeFilterCount > 0 ? (
              <span className="v2-pol-filter-badge v2-num">{activeFilterCount}</span>
            ) : null}
          </button>

          <span className="v2-muted v2-num" style={{ marginLeft: "auto", fontSize: "var(--text-xs)" }}>
            {isAmendments
              ? tLocale(locale, "v2.ui.a6a39191", "{v0} / {v1} amendments", { v0: filteredAmendments.length, v1: lawAmendments.length })
              : tLocale(locale, "v2.ui.4176c427", "{v0} / {v1} laws", { v0: filteredLaws.length, v1: laws.length })}
          </span>
        </div>

        {showFilters ? (
          <div className="v2-pol-filter-drawer">
            <label className="v2-pol-filter-field">
              <span>{tLocale(locale, "v2.ui.2640349a", "Law Group")}</span>
              <select
                className="v2-select"
                value={selectedGroup}
                disabled={selectedCategory === "generic"}
                onChange={(e) => setSelectedGroup(e.target.value)}
              >
                <option value="all">{t("v2.allGroups", "All Law Groups")}</option>
                {availableGroupOptions.map((g) => (
                  <option key={g.key} value={g.key}>
                    {entityText(i18n, g, "name", g.key)}
                  </option>
                ))}
              </select>
            </label>

            {!isAmendments ? (
              <label className="v2-pol-filter-field">
                <span>{tLocale(locale, "v2.ui.1db673c5", "Law Form")}</span>
                <select
                  className="v2-select"
                  value={variantsOnly ? "variants" : "all"}
                  onChange={(e) => setVariantsOnly(e.target.value === "variants")}
                >
                  <option value="all">{tLocale(locale, "v2.ui.33792fd5", "All (Base & Variants)")}</option>
                  <option value="variants">{tLocale(locale, "v2.ui.eae1b0e4", "Variants Only")}</option>
                </select>
              </label>
            ) : (
              <label className="v2-pol-filter-field">
                <span>{tLocale(locale, "v2.ui.11a3154a", "Amendment Feature")}</span>
                <select
                  className="v2-select"
                  value={selectedFeature}
                  onChange={(e) => setSelectedFeature(e.target.value as "" | LawAmendmentFeatureKey)}
                >
                  <option value="">{tLocale(locale, "v2.ui.36f649fd", "All Features")}</option>
                  {AMENDMENT_FEATURES.map((f) => (
                    <option key={f.key} value={f.key}>
                      {pickBilingualText(locale, f.zh, f.en)}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {hasAnyModChanges ? (
              <label className="v2-pol-filter-field">
                <span>{tLocale(locale, "v2.ui.671989d9", "Mod Changes")}</span>
                <select
                  className="v2-select"
                  value={modChangeFilter}
                  onChange={(e) =>
                    setModChangeFilter(e.target.value as "all" | "any" | "added" | "adjusted")
                  }
                >
                  <option value="all">{tLocale(locale, "v2.ui.b3500cb8", "All Entries")}</option>
                  <option value="any">{tLocale(locale, "v2.ui.b516351d", "Changed in Mod")}</option>
                  <option value="added">{tLocale(locale, "v2.ui.6ea6da02", "Added in Mod")}</option>
                  <option value="adjusted">{tLocale(locale, "v2.ui.15fe9c8c", "Adjusted in Mod")}</option>
                </select>
              </label>
            ) : null}

            {activeFilterCount > 0 || searchQuery ? (
              <div className="v2-pol-filter-field" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="v2-btn v2-btn-sm" onClick={resetAllFilters}>
                  <LucideIcon name="rotate-ccw" size={14} />
                  <span>{tLocale(locale, "board.prestige.resetFilters", "Reset Filters")}</span>
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {loading && laws.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.6d13d4c8", "Loading law & amendment dataset…")}
          </p>
        </div>
      ) : (
        <div className="v2-ideo-layout">
          {/* Sticky Left Master Tree */}
          <aside
            ref={listPaneRef}
            className="v2-card v2-ideo-list-pane v2-law-list-pane"
            aria-label={isAmendments ? (tLocale(locale, "v2.ui.7f4a601a", "Amendments")) : tLocale(locale, "v2.ui.8ea5c7e9", "Laws")}
          >
            {!isAmendments ? (
              lawTree.length === 0 ? (
                <p className="v2-muted" style={{ padding: 12, margin: 0, fontSize: "var(--text-sm)" }}>
                  {t("v2.noResults", "No matching results.")}
                </p>
              ) : (
                lawTree.map((cat) => (
                  <details key={cat.category} className="v2-law-cat-details" open>
                    <summary className="v2-ideo-list-group-title v2-law-cat-summary">
                      <span>{getLawCategoryLabel(cat.category, locale)}</span>
                      <span className="v2-num">{cat.totalLaws}</span>
                    </summary>
                    <div className="v2-law-cat-body">
                      {cat.groups.map(({ group, laws: grpLaws }) => (
                        <div key={group.key} className="v2-law-tree-group">
                          <div className="v2-law-tree-group-title">
                            {entityText(i18n, group, "name", group.key)}
                          </div>
                          {grpLaws.map((law) => {
                            const selected = activeLaw?.key === law.key;
                            const modChange = normalizeModChange(law, manifest.id);
                            const targetPath = `/law/${encodeURIComponent(law.key)}`;
                            return (
                              <a
                                key={law.key}
                                href={buildHref(targetPath)}
                                onClick={(e) => onSpaLinkClick(e, targetPath)}
                                className={`v2-law-tree-row ${selected ? "is-active" : ""} ${law.parent ? "is-variant" : ""}`}
                                aria-current={selected ? "page" : undefined}
                              >
                                <img
                                  className="v2-law-tree-icon"
                                  src={resolveLawIconUrl(law.icon, route.siteId)}
                                  alt=""
                                  loading="lazy"
                                  onError={(e) => {
                                    e.currentTarget.style.visibility = "hidden";
                                  }}
                                />
                                <span className="v2-law-tree-name">
                                  {entityText(i18n, law, "name", law.key)}
                                </span>
                                {modChange ? (
                                  <span className="v2-law-tree-badges">
                                    <span className="v2-tag is-accent">{modChange.source}</span>
                                  </span>
                                ) : null}
                              </a>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </details>
                ))
              )
            ) : amendmentTree.length === 0 ? (
              <p className="v2-muted" style={{ padding: 12, margin: 0, fontSize: "var(--text-sm)" }}>
                {t("v2.noResults", "No matching results.")}
              </p>
            ) : (
              amendmentTree.map((cat) => (
                <details key={cat.category} className="v2-law-cat-details" open>
                  <summary className="v2-ideo-list-group-title v2-law-cat-summary">
                    <span>{getLawCategoryLabel(cat.category, locale)}</span>
                    <span className="v2-num">{cat.totalAmendments}</span>
                  </summary>
                  <div className="v2-law-cat-body">
                    {cat.groups.map((grp) => (
                      <div key={grp.groupKey} className="v2-law-tree-group">
                        {!grp.isGeneric && grp.group ? (
                          <div className="v2-law-tree-group-title">
                            {entityText(i18n, grp.group, "name", grp.group.key)}
                          </div>
                        ) : null}
                        {grp.amendments.map((amd) => {
                          const selected = activeAmendment?.key === amd.key;
                          const modChange = normalizeModChange(amd, manifest.id);
                          const hasStarting = (amendmentStartingMap.get(amd.key)?.length || 0) > 0;
                          const targetPath = `/law/amendments/${encodeURIComponent(amd.key)}`;
                          const amdName = entityText(i18n, amd, "name", amd.key);
                          const dupSuffix = amendmentDisambiguators.get(amd.key) || "";
                          return (
                            <a
                              key={amd.key}
                              href={buildHref(targetPath)}
                              title={amd.key}
                              onClick={(e) => onSpaLinkClick(e, targetPath)}
                              className={`v2-law-tree-row ${selected ? "is-active" : ""}`}
                              aria-current={selected ? "page" : undefined}
                            >
                              <span className="v2-law-tree-name">
                                {amdName}
                                {dupSuffix ? (
                                  <span className="v2-law-tree-dup-hint"> ({dupSuffix})</span>
                                ) : null}
                              </span>
                              <span className="v2-law-tree-badges">
                                {hasStarting ? (
                                  <span className="v2-law-mini-badge is-starting">
                                    {tLocale(locale, "v2.ui.ad07e3f3", "1836")}
                                  </span>
                                ) : null}
                                {modChange ? (
                                  <span className="v2-tag is-accent">{modChange.source}</span>
                                ) : null}
                              </span>
                            </a>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </details>
              ))
            )}
          </aside>

          {/* Right Detail Pane */}
          <section className="v2-card v2-ideo-detail-pane v2-law-detail-pane">
            {/* Mobile back button */}
            <div className="v2-ideo-mobile-back">
              <a
                className="v2-btn v2-btn-sm"
                href={buildHref(isAmendments ? "/law/amendments" : "/law")}
                onClick={(e) => onSpaLinkClick(e, isAmendments ? "/law/amendments" : "/law")}
              >
                <LucideIcon name="arrow-left" size={14} />
                <span>
                  {isAmendments
                    ? tLocale(locale, "v2.ui.cdf8f257", "Back to Amendments")
                    : tLocale(locale, "v2.ui.fa24f53a", "Back to Laws")}
                </span>
              </a>
            </div>

            {/* Filter mismatch banner */}
            {isFilterMismatch ? (
              <div className="v2-ideo-filter-mismatch" role="status">
                <span>
                  {tLocale(locale, "v2.ui.f05f49a3", "The currently opened item is hidden by active filters.")}
                </span>
                <div className="v2-ideo-filter-mismatch-actions">
                  {(isAmendments ? orderedFilteredAmendmentKeys : orderedFilteredLawKeys)[0] ? (
                    <button
                      type="button"
                      className="v2-btn v2-btn-sm"
                      onClick={() => {
                        const first = (
                          isAmendments ? orderedFilteredAmendmentKeys : orderedFilteredLawKeys
                        )[0];
                        if (!first) return;
                        navigate(
                          isAmendments
                            ? `/law/amendments/${encodeURIComponent(first)}`
                            : `/law/${encodeURIComponent(first)}`,
                        );
                      }}
                    >
                      {tLocale(locale, "v2.ui.f58f57e8", "Open first match")}
                    </button>
                  ) : null}
                  <button type="button" className="v2-btn v2-btn-sm" onClick={resetAllFilters}>
                    {tLocale(locale, "v2.ui.e4cbca4c", "Reset filters")}
                  </button>
                </div>
              </div>
            ) : null}

            {/* ==============================================================
                LAW DETAIL VIEW
               ============================================================== */}
            {!isAmendments && activeLaw ? (
              <>
                <header className="v2-law-hero">
                  <img
                    className="v2-ideo-detail-icon"
                    src={resolveLawIconUrl(activeLaw.icon, route.siteId)}
                    alt=""
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                  <div className="v2-ideo-detail-title">
                    <h1>{entityText(i18n, activeLaw, "name", activeLaw.key)}</h1>
                    <div className="v2-ideo-detail-meta">
                      <code>{activeLaw.key}</code>
                      {activeLawGroup ? (
                        <EntityPill
                          label={entityText(i18n, activeLawGroup, "name", activeLawGroup.key)}
                          colorGroup={4}
                          interactive={false}
                        />
                      ) : null}
                      {activeLaw.progressiveness !== undefined ? (
                        <span className="v2-tag v2-num">
                          {tLocale(locale, "board.law.progressiveness", "Progressiveness")}{" "}
                          {activeLaw.progressiveness > 0
                            ? `+${activeLaw.progressiveness}`
                            : activeLaw.progressiveness}
                        </span>
                      ) : null}
                      {activeLaw.parent ? (
                        <span className="v2-tag">
                          {tLocale(locale, "v2.ui.f580ab13", "Law Variant")}
                        </span>
                      ) : null}
                      {normalizeModChange(activeLaw, manifest.id) ? (
                        <span className="v2-tag is-accent">
                          {normalizeModChange(activeLaw, manifest.id)?.source}
                        </span>
                      ) : null}
                      {activeLaw.source_file ? (
                        <span className="v2-law-source-path">
                          {formatGameSourcePath(activeLaw.source_file)}
                        </span>
                      ) : null}
                    </div>
                    {entityText(i18n, activeLaw, "desc", "") ? (
                      <p className="v2-law-desc">
                        {cleanGameDescriptionText(entityText(i18n, activeLaw, "desc", ""), i18n)}
                      </p>
                    ) : null}
                  </div>
                </header>

                {/* Effects Section: Modifiers + Institution + Enactment + Disallowed/Removed Buildings */}
                <section className="v2-law-section">
                  <div className="v2-law-section-head">
                    <h2>{tLocale(locale, "board.region.effect", "Effects")}</h2>
                  </div>

                  {activeLaw.modifiers && activeLaw.modifiers.length > 0 ? (
                    renderModifierGrid(activeLaw.modifiers)
                  ) : null}

                  {activeLaw.institution || (activeLaw.institution_modifiers?.length ?? 0) > 0 ? (
                    <div className="v2-law-subblock">
                      <div className="v2-law-subhead">
                        <LucideIcon name="landmark" size={14} />
                        <span>
                          {tLocale(locale, "v2.ui.95b10541", "Institution (Per Level)")}
                          {activeLaw.institution ? ` · ${renderInstitutionLabel(activeLaw.institution)}` : ""}
                        </span>
                      </div>
                      {activeLaw.institution_modifiers && activeLaw.institution_modifiers.length > 0 ? (
                        renderModifierGrid(activeLaw.institution_modifiers)
                      ) : (
                        <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-xs)" }}>
                          {tLocale(locale, "v2.ui.c28b0c68", "Enables this institution without per-level modifiers.")}
                        </p>
                      )}
                    </div>
                  ) : null}

                  {activeLaw.enactment_effects && activeLaw.enactment_effects.length > 0 ? (
                    <div className="v2-law-subblock">
                      <div className="v2-law-subhead">
                        <LucideIcon name="sparkles" size={14} />
                        <span>{tLocale(locale, "v2.ui.aff967fb", "Enactment Effects")}</span>
                      </div>
                      <ul className="v2-law-bullet-list">
                        {activeLaw.enactment_effects.map((eff, idx) => (
                          <li key={idx}>{renderEnactmentEffectText(eff)}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {activeLaw.disallowed_buildings && activeLaw.disallowed_buildings.length > 0 ? (
                    <div className="v2-law-subblock">
                      <div className="v2-law-subhead">
                        <span>{tLocale(locale, "v2.ui.2ccdb83c", "Disallowed Buildings")}</span>
                      </div>
                      <div className="v2-pill-flow">
                        {activeLaw.disallowed_buildings.map((ref) => {
                          const key = extractLawRefKey(ref);
                          const bld = buildingByKey.get(key);
                          const name = bld ? entityText(i18n, bld, "name", key) : key;
                          const bPath = `/building/${encodeURIComponent(key)}`;
                          const canNavB = isRouteSupportedBySite(manifest, bPath);
                          return (
                            <EntityPill
                              key={key}
                              label={name}
                              colorGroup={3}
                              iconSrc={entityIconUrl(bld?.icon, "buildings", key)}
                              href={canNavB ? buildHref(bPath) : undefined}
                              interactive={canNavB}
                              onClick={
                                canNavB
                                  ? (e) => {
                                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                      e.preventDefault();
                                      navigate(bPath);
                                    }
                                  : undefined
                              }
                            />
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {activeLaw.removed_buildings_on_activate &&
                  activeLaw.removed_buildings_on_activate.length > 0 ? (
                    <div className="v2-law-subblock">
                      <div className="v2-law-subhead">
                        <span>{tLocale(locale, "v2.ui.c9554d3f", "Buildings Removed on Enact")}</span>
                      </div>
                      <div className="v2-pill-flow">
                        {activeLaw.removed_buildings_on_activate.map((ref) => {
                          const key = extractLawRefKey(ref);
                          const bld = buildingByKey.get(key);
                          const name = bld ? entityText(i18n, bld, "name", key) : key;
                          const bPath = `/building/${encodeURIComponent(key)}`;
                          const canNavB = isRouteSupportedBySite(manifest, bPath);
                          return (
                            <EntityPill
                              key={key}
                              label={name}
                              colorGroup={3}
                              iconSrc={entityIconUrl(bld?.icon, "buildings", key)}
                              href={canNavB ? buildHref(bPath) : undefined}
                              interactive={canNavB}
                              onClick={
                                canNavB
                                  ? (e) => {
                                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                      e.preventDefault();
                                      navigate(bPath);
                                    }
                                  : undefined
                              }
                            />
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {!(activeLaw.modifiers?.length) &&
                  !activeLaw.institution &&
                  !(activeLaw.institution_modifiers?.length) &&
                  !(activeLaw.enactment_effects?.length) &&
                  !(activeLaw.disallowed_buildings?.length) &&
                  !(activeLaw.removed_buildings_on_activate?.length) ? (
                    <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                      {tLocale(locale, "v2.ui.15ebff18", "No direct numerical modifiers.")}
                    </p>
                  ) : null}
                </section>

                {/* Relations: Tech, Disallowing Laws, Parent/Variants, Amendments, 1836 Starting Countries */}
                {(activeLaw.unlocking_technologies?.length ||
                  activeLaw.disallowing_laws?.length ||
                  activeLawParent ||
                  activeLawVariants.length > 0 ||
                  activeLawAmendments.length > 0 ||
                  activeLawStartingCountries.length > 0) ? (
                  <section className="v2-law-section">
                    <div className="v2-law-section-head">
                      <h2>{tLocale(locale, "v2.ui.01bfecc4", "Relations & Mechanics")}</h2>
                    </div>

                    <div className="v2-law-relations-grid">
                      {activeLaw.unlocking_technologies && activeLaw.unlocking_technologies.length > 0 ? (
                        <div className="v2-law-rel-row">
                          <span className="v2-law-rel-label">
                            {tLocale(locale, "v2.ui.8953a496", "Required Tech")}
                          </span>
                          <div className="v2-pill-flow">
                            {activeLaw.unlocking_technologies.map((ref) => {
                              const key = extractLawRefKey(ref);
                              const tech = techByKey.get(key);
                              const name = tech ? entityText(i18n, tech, "name", key) : key;
                              const path = `/technology/${encodeURIComponent(key)}`;
                              return (
                                <EntityPill
                                  key={key}
                                  label={name}
                                  colorGroup={7}
                                  iconSrc={resolveTechnologyIconUrl(tech?.icon, key, route.siteId)}
                                  interactive={canNavTech}
                                  href={canNavTech ? buildHref(path) : undefined}
                                  onClick={canNavTech ? () => navigate(path) : undefined}
                                  tooltipTitle={name}
                                  tooltipContent={
                                    <TechnologyTooltipBody
                                      tech={tech}
                                      fallbackKey={key}
                                      eras={technologyEras}
                                      techByKey={techByKey}
                                      i18n={i18n}
                                      siteId={manifest.id}
                                    />
                                  }
                                />
                              );
                            })}
                          </div>
                        </div>
                      ) : null}

                      {activeLaw.disallowing_laws && activeLaw.disallowing_laws.length > 0 ? (
                        <div className="v2-law-rel-row">
                          <span className="v2-law-rel-label">
                            {tLocale(locale, "v2.ui.262a4fe5", "Mutually Exclusive")}
                          </span>
                          <div className="v2-pill-flow">
                            {activeLaw.disallowing_laws.map((ref) => {
                              const key = extractLawRefKey(ref);
                              const other = lawByKey.get(key);
                              const name = other ? entityText(i18n, other, "name", key) : key;
                              const path = `/law/${encodeURIComponent(key)}`;
                              return (
                                <EntityPill
                                  key={key}
                                  label={name}
                                  colorGroup={4}
                                  iconSrc={resolveLawIconUrl(other?.icon, route.siteId)}
                                  href={buildHref(path)}
                                  onClick={() => navigate(path)}
                                />
                              );
                            })}
                          </div>
                        </div>
                      ) : null}

                      {activeLawParent ? (
                        <div className="v2-law-rel-row">
                          <span className="v2-law-rel-label">
                            {tLocale(locale, "v2.ui.6cde24c2", "Base Law")}
                          </span>
                          <div className="v2-pill-flow">
                            <EntityPill
                              label={entityText(i18n, activeLawParent, "name", activeLawParent.key)}
                              colorGroup={4}
                              iconSrc={resolveLawIconUrl(activeLawParent.icon, route.siteId)}
                              href={buildHref(`/law/${encodeURIComponent(activeLawParent.key)}`)}
                              onClick={() => navigate(`/law/${encodeURIComponent(activeLawParent.key)}`)}
                            />
                          </div>
                        </div>
                      ) : null}

                      {activeLawVariants.length > 0 ? (
                        <div className="v2-law-rel-row">
                          <span className="v2-law-rel-label">
                            {tLocale(locale, "v2.ui.386281b8", "Law Variants")}
                          </span>
                          <div className="v2-pill-flow">
                            {activeLawVariants.map((v) => {
                              const path = `/law/${encodeURIComponent(v.key)}`;
                              return (
                                <EntityPill
                                  key={v.key}
                                  label={entityText(i18n, v, "name", v.key)}
                                  colorGroup={4}
                                  iconSrc={resolveLawIconUrl(v.icon, route.siteId)}
                                  href={buildHref(path)}
                                  onClick={() => navigate(path)}
                                />
                              );
                            })}
                          </div>
                        </div>
                      ) : null}

                      {activeLawAmendments.length > 0 ? (
                        <div className="v2-law-rel-row">
                          <span className="v2-law-rel-label" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <span>{tLocale(locale, "v2.ui.6b45bfbd", "Amendments")}</span>
                            <button
                              type="button"
                              className="v2-script-expand-btn"
                              title={t("v2.dialog.expandOverview", "Open wide overview")}
                              aria-label={t("v2.dialog.expandOverview", "Open wide overview")}
                              onClick={() => setAmendmentsModalOpen(true)}
                            >
                              <LucideIcon name="maximize-2" size={12} />
                            </button>
                          </span>
                          <div className="v2-law-amendment-cards">
                            {activeLawAmendments.map((amd) => {
                              const path = `/law/amendments/${encodeURIComponent(amd.key)}`;
                              const startCount = amendmentStartingMap.get(amd.key)?.length || 0;
                              return (
                                <a
                                  key={amd.key}
                                  href={buildHref(path)}
                                  title={amd.key}
                                  onClick={(e) => onSpaLinkClick(e, path)}
                                  className="v2-law-amendment-chip"
                                >
                                  <span className="v2-law-amendment-chip-name">
                                    {entityText(i18n, amd, "name", amd.key)}
                                    {amendmentDisambiguators.get(amd.key) ? (
                                      <span className="v2-law-tree-dup-hint">
                                        {" "}
                                        ({amendmentDisambiguators.get(amd.key)})
                                      </span>
                                    ) : null}
                                  </span>
                                  <span className="v2-law-amendment-chip-meta">
                                    {startCount > 0 ? (
                                      <span className="v2-law-mini-badge is-starting">
                                        {tLocale(locale, "v2.ui.25248be3", "{v0} in 1836", { v0: startCount })}
                                      </span>
                                    ) : null}
                                    <LucideIcon name="arrow-right" size={13} />
                                  </span>
                                </a>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}

                      {activeLawStartingCountries.length > 0 ? (
                        <div className="v2-law-rel-row">
                          <span className="v2-law-rel-label">
                            {tLocale(locale, "v2.ui.08986af9", "1836 Countries")}
                            <small className="v2-num"> ({activeLawStartingCountries.length})</small>
                          </span>
                          <div className="v2-law-starting-wrap">
                            <div className="v2-pill-flow">
                              {(expandStartingCountries
                                ? activeLawStartingCountries
                                : activeLawStartingCountries.slice(0, STARTING_COUNTRY_PREVIEW)
                              ).map((country) => {
                                const path = `/country/${encodeURIComponent(country.tag)}`;
                                return (
                                  <EntityPill
                                    key={country.tag}
                                    label={getCountryDisplayName(country, countryNameCtx).displayName}
                                    tagPrefix={country.tag}
                                    colorGroup={1}
                                    interactive={canNavCountry}
                                    href={canNavCountry ? buildHref(path) : undefined}
                                    onClick={canNavCountry ? () => navigate(path) : undefined}
                                  />
                                );
                              })}
                            </div>
                            {activeLawStartingCountries.length > STARTING_COUNTRY_PREVIEW ? (
                              <button
                                type="button"
                                className="v2-btn v2-btn-sm"
                                style={{ marginTop: 8 }}
                                onClick={() => setExpandStartingCountries((v) => !v)}
                              >
                                {expandStartingCountries
                                  ? tLocale(locale, "v2.ui.ea701b3f", "Collapse")
                                  : tLocale(locale, "v2.ui.632445de", "Show all {v0} countries", { v0: activeLawStartingCountries.length })}
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </section>
                ) : null}

                {/* Ideology Stances (5 Official Levels, IG vs Character separated, variant inheritance) */}
                <section className="v2-law-section">
                  <div className="v2-law-section-head">
                    <div className="v2-law-section-head-left">
                      <h2>{tLocale(locale, "v2.ui.91e6232f", "Ideology Stances")}</h2>
                      {activeLawStances.inheritedFromParent && activeLawParent ? (
                        <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                          {tLocale(locale, "v2.ui.fafc3f56", "Inherited from {v0}", { v0: entityText(i18n, activeLawParent, "name", activeLawParent.key) })}
                        </span>
                      ) : null}
                    </div>
                    {activeLawStances.buckets.length > 0 ? (
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className={`v2-btn v2-btn-sm v2-law-suffix-toggle ${showIdeologySuffix ? "is-active" : ""}`}
                          aria-pressed={showIdeologySuffix}
                          onClick={() => setShowIdeologySuffix((v) => !v)}
                        >
                          <LucideIcon name="code-2" size={13} />
                          <span>{tLocale(locale, "v2.ui.d1f6540a", "Show key suffix")}</span>
                        </button>
                        <button
                          type="button"
                          className="v2-wide-expand-btn"
                          title={t("v2.dialog.expandOverview", "Open wide overview")}
                          onClick={() => setStancesModalOpen(true)}
                        >
                          <LucideIcon name="maximize-2" size={13} />
                          <span>{t("v2.dialog.expandView", "Wide View")}</span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                  {activeLawStances.buckets.length === 0 ? (
                    <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                      {tLocale(locale, "v2.ui.922dacc3", "No ideology stance data.")}
                    </p>
                  ) : (
                    <div className="v2-law-stance-list">
                      {activeLawStances.buckets.map((bucket) => {
                        const meta = LAW_STANCE_META[bucket.stance];
                        return (
                          <div key={bucket.stance} className={`v2-law-stance-card ${meta.cls}`}>
                            <div className="v2-law-stance-head">
                              <strong className={`v2-stance-title ${meta.cls}`}>
                                {pickBilingualText(locale, meta.zh, meta.en)}
                              </strong>
                              <span className="v2-tag v2-num">{bucket.total}</span>
                            </div>
                            {bucket.interestGroup.length > 0 ? (
                              <div className="v2-law-stance-subrow">
                                <span className="v2-law-stance-sublabel">
                                  {tLocale(locale, "entity.interestGroup", "Interest Group")}
                                </span>
                                <div className="v2-pill-flow">
                                  {bucket.interestGroup.map((ideo) => {
                                    const path = `/ideology/${encodeURIComponent(ideo.key)}`;
                                    const baseLabel = entityText(i18n, ideo, "name", ideo.key);
                                    const disambig = showIdeologySuffix ? ideologyDisambiguators.get(ideo.key) : undefined;
                                    const label = disambig ? `${baseLabel} · ${disambig}` : baseLabel;
                                    return (
                                      <EntityPill
                                        key={ideo.key}
                                        label={label}
                                        colorGroup={9}
                                        iconSrc={resolveIdeologyIconUrl(ideo.icon, route.siteId)}
                                        interactive={canNavIdeology}
                                        href={canNavIdeology ? buildHref(path) : undefined}
                                        onClick={canNavIdeology ? () => navigate(path) : undefined}
                                      />
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}
                            {bucket.character.length > 0 ? (
                              <div className="v2-law-stance-subrow">
                                <span className="v2-law-stance-sublabel">
                                  {tLocale(locale, "v2.ui.211a7f7a", "Character")}
                                </span>
                                <div className="v2-pill-flow">
                                  {bucket.character.map((ideo) => {
                                    const path = `/ideology/${encodeURIComponent(ideo.key)}`;
                                    const baseLabel = entityText(i18n, ideo, "name", ideo.key);
                                    const disambig = showIdeologySuffix ? ideologyDisambiguators.get(ideo.key) : undefined;
                                    const label = disambig ? `${baseLabel} · ${disambig}` : baseLabel;
                                    return (
                                      <EntityPill
                                        key={ideo.key}
                                        label={label}
                                        colorGroup={9}
                                        iconSrc={resolveIdeologyIconUrl(ideo.icon, route.siteId)}
                                        interactive={canNavIdeology}
                                        href={canNavIdeology ? buildHref(path) : undefined}
                                        onClick={canNavIdeology ? () => navigate(path) : undefined}
                                      />
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <WideDialog
                    open={amendmentsModalOpen}
                    onClose={() => setAmendmentsModalOpen(false)}
                    title={`${entityText(i18n, activeLaw, "name", activeLaw.key)} · ${tLocale(locale, "v2.ui.6b45bfbd", "Amendments")}`}
                    subtitle={activeLaw.key}
                    icon="file-text"
                    badges={[`${activeLawAmendments.length}`]}
                    maxWidth={1120}
                  >
                    <div className="v2-wide-amendment-grid">
                      {activeLawAmendments.map((amd) => {
                        const path = `/law/amendments/${encodeURIComponent(amd.key)}`;
                        const startCount = amendmentStartingMap.get(amd.key)?.length || 0;
                        const amdDesc = entityText(i18n, amd, "description", "");
                        return (
                          <article key={`wide-amd:${amd.key}`} className="v2-wide-amendment-card">
                            <div className="v2-wide-amendment-card-head">
                              <a
                                href={buildHref(path)}
                                title={amd.key}
                                style={{ fontWeight: 700, color: "var(--vic-text-primary)", textDecoration: "none" }}
                                onClick={(e) => {
                                  setAmendmentsModalOpen(false);
                                  onSpaLinkClick(e, path);
                                }}
                              >
                                {entityText(i18n, amd, "name", amd.key)}
                                {amendmentDisambiguators.get(amd.key) ? ` (${amendmentDisambiguators.get(amd.key)})` : ""}
                              </a>
                              {startCount > 0 ? (
                                <span className="v2-law-mini-badge is-starting">
                                  {tLocale(locale, "v2.ui.25248be3", "{v0} in 1836", { v0: startCount })}
                                </span>
                              ) : null}
                            </div>
                            <code className="v2-mono v2-muted" style={{ fontSize: "12px" }}>{amd.key}</code>
                            {amdDesc ? (
                              <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-xs)", lineHeight: 1.5 }}>
                                {amdDesc}
                              </p>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>
                  </WideDialog>
                  <WideDialog
                    open={stancesModalOpen}
                    onClose={() => setStancesModalOpen(false)}
                    title={`${entityText(i18n, activeLaw, "name", activeLaw.key)} · ${tLocale(locale, "v2.ui.91e6232f", "Ideology Stances")}`}
                    subtitle={activeLaw.key}
                    icon="scale"
                    maxWidth={1380}
                    headerActions={
                      <button
                        type="button"
                        className={`v2-btn v2-btn-sm v2-law-suffix-toggle ${showIdeologySuffix ? "is-active" : ""}`}
                        aria-pressed={showIdeologySuffix}
                        onClick={() => setShowIdeologySuffix((v) => !v)}
                      >
                        <LucideIcon name="code-2" size={13} />
                        <span>{tLocale(locale, "v2.ui.d1f6540a", "Show key suffix")}</span>
                      </button>
                    }
                  >
                    <div className="v2-wide-stance-board">
                      {activeLawStances.buckets.map((bucket) => {
                        const meta = LAW_STANCE_META[bucket.stance];
                        return (
                          <div key={`wide-st:${bucket.stance}`} className="v2-wide-stance-col">
                            <div className="v2-wide-stance-col-head">
                              <strong className={`v2-stance-title ${meta.cls}`}>
                                {pickBilingualText(locale, meta.zh, meta.en)}
                              </strong>
                              <span className="v2-tag v2-num">{bucket.total}</span>
                            </div>
                            {bucket.interestGroup.length > 0 ? (
                              <div className="v2-law-stance-subrow">
                                <span className="v2-law-stance-sublabel">
                                  {tLocale(locale, "entity.interestGroup", "Interest Group")}
                                </span>
                                <div className="v2-pill-flow">
                                  {bucket.interestGroup.map((ideo) => {
                                    const path = `/ideology/${encodeURIComponent(ideo.key)}`;
                                    const baseLabel = entityText(i18n, ideo, "name", ideo.key);
                                    const disambig = showIdeologySuffix ? ideologyDisambiguators.get(ideo.key) : undefined;
                                    return (
                                      <EntityPill
                                        key={ideo.key}
                                        label={disambig ? `${baseLabel} · ${disambig}` : baseLabel}
                                        colorGroup={9}
                                        iconSrc={resolveIdeologyIconUrl(ideo.icon, route.siteId)}
                                        interactive={canNavIdeology}
                                        href={canNavIdeology ? buildHref(path) : undefined}
                                        onClick={
                                          canNavIdeology
                                            ? () => {
                                                setStancesModalOpen(false);
                                                navigate(path);
                                              }
                                            : undefined
                                        }
                                      />
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}
                            {bucket.character.length > 0 ? (
                              <div className="v2-law-stance-subrow">
                                <span className="v2-law-stance-sublabel">
                                  {tLocale(locale, "v2.ui.211a7f7a", "Character")}
                                </span>
                                <div className="v2-pill-flow">
                                  {bucket.character.map((ideo) => {
                                    const path = `/ideology/${encodeURIComponent(ideo.key)}`;
                                    const baseLabel = entityText(i18n, ideo, "name", ideo.key);
                                    const disambig = showIdeologySuffix ? ideologyDisambiguators.get(ideo.key) : undefined;
                                    return (
                                      <EntityPill
                                        key={ideo.key}
                                        label={disambig ? `${baseLabel} · ${disambig}` : baseLabel}
                                        colorGroup={9}
                                        iconSrc={resolveIdeologyIconUrl(ideo.icon, route.siteId)}
                                        interactive={canNavIdeology}
                                        href={canNavIdeology ? buildHref(path) : undefined}
                                        onClick={
                                          canNavIdeology
                                            ? () => {
                                                setStancesModalOpen(false);
                                                navigate(path);
                                              }
                                            : undefined
                                        }
                                      />
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </WideDialog>
                </section>

                {/* Conditions & Script Interpreter */}
                {activeLawScriptSections.length > 0 ? (
                  <section className="v2-law-section">
                    <div className="v2-law-section-head">
                      <h2>{tLocale(locale, "v2.ui.79af3db6", "Conditions & Scripts")}</h2>
                    </div>
                    <PdxScriptCard
                      sections={activeLawScriptSections}
                      scope="country"
                      selfEntityKey={activeLaw.key}
                      inline
                    />
                  </section>
                ) : null}
              </>
            ) : isAmendments && activeAmendment ? (
              /* ==============================================================
                 AMENDMENT DETAIL VIEW
                 ============================================================== */
              <>
                <header className="v2-law-hero v2-amd-hero">
                  <div className="v2-ideo-detail-title">
                    <h1>{entityText(i18n, activeAmendment, "name", activeAmendment.key)}</h1>
                    <div className="v2-ideo-detail-meta">
                      <code>{activeAmendment.key}</code>
                      {Number.isFinite(Number(activeAmendment.activism_multiplier)) ? (
                        <span className="v2-tag v2-num">
                          {tLocale(locale, "v2.ui.cfb7d2c0", "Activism Mult")} ×
                          {formatNumber(Number(activeAmendment.activism_multiplier), locale, 2)}
                        </span>
                      ) : null}
                      {activeAmendment.parent_law ? (
                        (() => {
                          const parent = lawByKey.get(activeAmendment.parent_law);
                          const path = `/law/${encodeURIComponent(activeAmendment.parent_law)}`;
                          return (
                            <span className="v2-amd-parent-wrap">
                              <span className="v2-muted" style={{ fontSize: "12px" }}>
                                {tLocale(locale, "tooltip.section.parentLaw", "Parent Law")}
                              </span>
                              <EntityPill
                                label={
                                  parent
                                    ? entityText(i18n, parent, "name", parent.key)
                                    : activeAmendment.parent_law
                                }
                                colorGroup={4}
                                iconSrc={resolveLawIconUrl(parent?.icon, route.siteId)}
                                href={buildHref(path)}
                                onClick={() => navigate(path)}
                              />
                            </span>
                          );
                        })()
                      ) : null}
                      {normalizeModChange(activeAmendment, manifest.id) ? (
                        <span className="v2-tag is-accent">
                          {normalizeModChange(activeAmendment, manifest.id)?.source}
                        </span>
                      ) : null}
                      {activeAmendment.source_file ? (
                        <span className="v2-law-source-path">
                          {formatGameSourcePath(activeAmendment.source_file)}
                        </span>
                      ) : null}
                    </div>
                    {(() => {
                      const rawDesc =
                        entityText(i18n, activeAmendment, "description", "") ||
                        entityText(i18n, activeAmendment, "desc", "");
                      const cleaned = cleanGameDescriptionText(rawDesc, i18n);
                      return cleaned ? <p className="v2-law-desc">{cleaned}</p> : null;
                    })()}
                  </div>
                </header>

                {/* Allowed Laws & 1836 Starting Countries */}
                <section className="v2-law-section">
                  <div className="v2-law-section-head">
                    <h2>{tLocale(locale, "v2.ui.fc89917d", "Scope & 1836 Starting")}</h2>
                  </div>
                  <div className="v2-law-relations-grid">
                    <div className="v2-law-rel-row">
                      <span className="v2-law-rel-label">
                        {tLocale(locale, "v2.ui.de604f7c", "Allowed Laws")}
                      </span>
                      {activeAmendment.allowed_laws && activeAmendment.allowed_laws.length > 0 ? (
                        <div className="v2-pill-flow">
                          {activeAmendment.allowed_laws.map((ref) => {
                            const key = extractLawRefKey(ref);
                            const law = lawByKey.get(key);
                            const path = `/law/${encodeURIComponent(key)}`;
                            return (
                              <EntityPill
                                key={key}
                                label={law ? entityText(i18n, law, "name", key) : key}
                                colorGroup={4}
                                iconSrc={resolveLawIconUrl(law?.icon, route.siteId)}
                                href={buildHref(path)}
                                onClick={() => navigate(path)}
                              />
                            );
                          })}
                        </div>
                      ) : (
                        <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>
                          {tLocale(locale, "v2.ui.ebe1168a", "All Laws (Generic)")}
                        </span>
                      )}
                    </div>

                    {activeAmendmentStarting.length > 0 ? (
                      <div className="v2-law-rel-row">
                        <span className="v2-law-rel-label">
                          {tLocale(locale, "v2.ui.de8a489c", "1836 Starting")}
                          <small className="v2-num"> ({activeAmendmentStarting.length})</small>
                        </span>
                        <div className="v2-pill-flow">
                          {activeAmendmentStarting.map(({ country, lawKey }) => {
                            const path = `/country/${encodeURIComponent(country.tag)}`;
                            const law = lawByKey.get(lawKey);
                            const lawLabel = law ? entityText(i18n, law, "name", lawKey) : "";
                            return (
                              <span key={`${country.tag}-${lawKey}`} className="v2-amd-starting-item">
                                <EntityPill
                                  label={getCountryDisplayName(country, countryNameCtx).displayName}
                                  tagPrefix={country.tag}
                                  colorGroup={1}
                                  interactive={canNavCountry}
                                  href={canNavCountry ? buildHref(path) : undefined}
                                  onClick={canNavCountry ? () => navigate(path) : undefined}
                                />
                                {lawLabel ? (
                                  <span className="v2-muted" style={{ fontSize: "12px" }}>
                                    {tLocale(locale, "v2.ui.40b1927c", "({v0})", { v0: lawLabel })}
                                  </span>
                                ) : null}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </section>

                {/* Amendment Effects: Base Modifiers + Sponsor Modifiers + 5-Level Tax Table */}
                <section className="v2-law-section">
                  <div className="v2-law-section-head">
                    <h2>{tLocale(locale, "board.region.effect", "Effects")}</h2>
                  </div>

                  {activeAmendment.modifiers && activeAmendment.modifiers.length > 0 ? (
                    renderModifierGrid(activeAmendment.modifiers)
                  ) : null}

                  {activeAmendment.sponsor_modifiers && activeAmendment.sponsor_modifiers.length > 0 ? (
                    <div className="v2-law-subblock">
                      <div className="v2-law-subhead">
                        <LucideIcon name="users" size={14} />
                        <span>{tLocale(locale, "v2.ui.fef82cd5", "Sponsor Interest Group Modifiers")}</span>
                      </div>
                      {renderModifierGrid(activeAmendment.sponsor_modifiers)}
                    </div>
                  ) : null}

                  {activeAmendmentTaxRows.length > 0 ? (
                    <div className="v2-law-subblock">
                      <div className="v2-law-subhead">
                        <LucideIcon name="coins" size={14} />
                        <span>{tLocale(locale, "v2.ui.13c89acd", "Tax Level Modifiers")}</span>
                      </div>
                      <div className="v2-amd-tax-table-wrap">
                        <table className="v2-amd-tax-table">
                          <tbody>
                            {activeAmendmentTaxRows.map((row) => (
                              <tr key={row.level}>
                                <th scope="row">{pickBilingualText(locale, row.zh, row.en)}</th>
                                <td>
                                  <div className="v2-amd-tax-entries">
                                    {row.modifiers.map((mod, idx) => {
                                      const tone = resolveLawModifierTone(mod);
                                      const valText = formatModifierDisplayValue(mod);
                                      return (
                                        <span key={`${mod.key}-${idx}`} className="v2-amd-tax-entry">
                                          <span>{cleanModifierName(mod)}</span>
                                          {valText ? (
                                            <strong className="v2-num" style={{ color: toneToColor(tone) }}>
                                              {valText}
                                            </strong>
                                          ) : null}
                                        </span>
                                      );
                                    })}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : null}

                  {!(activeAmendment.modifiers?.length) &&
                  !(activeAmendment.sponsor_modifiers?.length) &&
                  activeAmendmentTaxRows.length === 0 ? (
                    <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                      {tLocale(locale, "v2.ui.15ebff18", "No direct numerical modifiers.")}
                    </p>
                  ) : null}
                </section>

                {/* Amendment Conditions & Lifecycle Scripts */}
                {activeAmendmentScriptGroups.length > 0 ? (
                  <section className="v2-law-section">
                    <div className="v2-law-section-head">
                      <h2>{tLocale(locale, "v2.ui.4322ae8c", "Conditions & Lifecycle Scripts")}</h2>
                    </div>
                    <PdxScriptCard
                      sections={[]}
                      groups={activeAmendmentScriptGroups}
                      scope="country"
                      selfEntityKey={activeAmendment.key}
                      inline
                    />
                  </section>
                ) : null}
              </>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
