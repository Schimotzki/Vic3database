import { isChineseLocale } from "@/core/locales-config";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { CompanyBuildingFilterPanel } from "@/components/economy/CompanyBuildingFilterPanel";
import { EconomyImg } from "@/components/economy/EconomyImg";
import { SaveComposerPresetBar } from "@/components/save/SaveToolBars";
import { useApp } from "@/core/app-context";
import { copyTextToClipboard } from "@/core/clipboard";
import { trackToolAction } from "@/core/telemetry";
import { downloadMultiSheetXlsxWorkbook } from "@/core/export/xlsx-exporter";
import { matchesSearchWithPinyin, usePinyinReady } from "@/core/pinyin";
import {
  buildCompanyBuildingFilterGroups,
  buildingIconUrls,
  companyIconUrls,
  dlcIconUrl,
  getCompanyDlcKey,
  getPrestigeGoodProfile,
  prestigeGoodIconUrls,
  resolveEconomyModifierTone,
} from "@/core/domain/economy-boards-engine";
import {
  COMPANY_CATEGORY_OPTIONS,
  COMPANY_DLC_OPTIONS,
  COMPANY_KIND_OPTIONS,
  COMPANY_PRESTIGE_OPTIONS,
  buildCompanyToolBuildingGroups,
  buildComposerSummaryMarkdown,
  buildComposerSummaryXlsxSheets,
  companyMatchesComposerFilters,
  composeCompanyBuildings,
  decodeComposerQueryToState,
  encodeComposerStateToQuery,
  encodeSolverStateToQuery,
  evaluateCompanyIncorporationForCountry,
  extractCompanyRestrictionRefs,
  formatComposedProsperityModifierValue,
  normalizeCompanyChoiceGroups,
  createDefaultSolverFilterState,
  type CompanyRuleContext,
} from "@/core/domain/company-tools-engine";
import { entityText, formatNumber, localizedCompare, tLocale, pickBilingualText } from "@/core/i18n";
import { normalizeModChange, siteDisplayTitle } from "@/core/site-manifest";
import "@/styles/company-tools.css";

export function CompanyComposerPage() {
  const { route, manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const siteId = manifest.id;

  const [loading, setLoading] = useState(true);
  const [selectedCompanyKeys, setSelectedCompanyKeys] = useState<string[]>([]);
  const [selectedExtensions, setSelectedExtensions] = useState<Record<string, string[]>>({});
  const [selectedCountryTag, setSelectedCountryTag] = useState("");
  const [countrySearch, setCountrySearch] = useState("");

  // Left wall filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedKinds, setSelectedKinds] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedPrestigeFilter, setSelectedPrestigeFilter] = useState("all");
  const [selectedDlcs, setSelectedDlcs] = useState<string[]>([]);
  const [selectedModChanges, setSelectedModChanges] = useState<string[]>([]);
  const [restrictionFilter, setRestrictionFilter] = useState<"all" | "restricted" | "unrestricted">("all");
  const [unincorporatedOnly, setUnincorporatedOnly] = useState(false);
  const [selectedBuildingFilters, setSelectedBuildingFilters] = useState<string[]>([]);
  const [includeIndustryCharter, setIncludeIndustryCharter] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<"idle" | "md" | "xlsx">("idle");
  const pinyinReady = usePinyinReady();

  const lastConsumedRouteKeyRef = useRef("");
  const lastSiteSigRef = useRef("");
  const syncUrlTimerRef = useRef<number | null>(null);
  const summaryColRef = useRef<HTMLDivElement | null>(null);
  const telemetryCtxRef = useRef({ siteId, locale });
  telemetryCtxRef.current = { siteId, locale };
  const openedSiteRef = useRef<string | null>(null);
  const calcHydratedRef = useRef(false);
  const suppressNextCalcRef = useRef(false);

  useEffect(() => {
    if (openedSiteRef.current === siteId) return;
    openedSiteRef.current = siteId;
    calcHydratedRef.current = false;
    trackToolAction({
      siteId,
      locale: telemetryCtxRef.current.locale,
      tool: "company_composer",
      action: "open",
    });
  }, [siteId]);

  useEffect(() => {
    if (loading || !lastConsumedRouteKeyRef.current) return;
    if (suppressNextCalcRef.current) {
      suppressNextCalcRef.current = false;
      calcHydratedRef.current = true;
      return;
    }
    if (!calcHydratedRef.current) {
      calcHydratedRef.current = true;
      return;
    }
    if (selectedCompanyKeys.length === 0) return;
    const timer = window.setTimeout(() => {
      const ctx = telemetryCtxRef.current;
      trackToolAction({ siteId: ctx.siteId, locale: ctx.locale, tool: "company_composer", action: "calc" });
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [loading, selectedCompanyKeys, selectedExtensions, selectedCountryTag]);

  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const title = isEn ? "Company Composer" : t("board.company.composer.entry", "公司建筑组合器");
    document.title = `${title} - ${siteName}`;
  }, [manifest, locale, isEn, t]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    ensureChunks(["company", "building", "goods", "country", "culture", "region"]).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks]);

  const companies = dataset?.companies ?? [];
  const buildings = dataset?.buildings ?? [];
  const prestigeGoods = dataset?.prestigeGoods ?? [];
  const countries = dataset?.countries ?? [];
  const cultures = dataset?.cultures ?? [];
  const stateRegions = dataset?.stateRegions ?? [];
  const strategicRegions = dataset?.strategicRegions ?? [];
  const geographicRegions = dataset?.geographicRegions ?? [];

  const companyByKey = useMemo(() => new Map(companies.map((c) => [c.key, c])), [companies]);
  const buildingByKey = useMemo(() => new Map(buildings.map((b) => [b.key, b])), [buildings]);
  const prestigeByKey = useMemo(() => new Map(prestigeGoods.map((p) => [p.key, p])), [prestigeGoods]);
  const countryByTag = useMemo(() => new Map(countries.map((c) => [c.tag, c])), [countries]);
  const cultureByKey = useMemo(() => new Map(cultures.map((c) => [c.key, c])), [cultures]);
  const stateByKey = useMemo(() => new Map(stateRegions.map((s) => [s.key, s])), [stateRegions]);
  const strategicByKey = useMemo(
    () => new Map(strategicRegions.map((sr) => [sr.key, sr])),
    [strategicRegions],
  );
  const geographicByKey = useMemo(
    () => new Map(geographicRegions.map((gr) => [gr.key, gr])),
    [geographicRegions],
  );

  const ruleCtx = useMemo<CompanyRuleContext>(
    () => ({
      countryByTag,
      cultureByKey,
      stateByKey,
      stateRegions,
      strategicByKey,
      geographicByKey,
    }),
    [countryByTag, cultureByKey, stateByKey, stateRegions, strategicByKey, geographicByKey],
  );

  // Hydrate from URL query once chunks are ready; also responds to site switch or browser back/forward
  const routeQueryStr = route.query.toString();
  useEffect(() => {
    if (loading || companies.length === 0) return;
    const siteSig = `${manifest.id}:${dataset?.version || ""}`;
    const routeKey = `${siteSig}:${routeQueryStr}`;
    if (lastConsumedRouteKeyRef.current === routeKey) return;
    const siteChanged = lastSiteSigRef.current !== "" && lastSiteSigRef.current !== siteSig;
    lastSiteSigRef.current = siteSig;
    lastConsumedRouteKeyRef.current = routeKey;

    const decoded = decodeComposerQueryToState(route.query, {
      companyByKey,
      countryByTag,
    });
    if (decoded) {
      suppressNextCalcRef.current = true;
      setSelectedCompanyKeys(decoded.selectedCompanyKeys);
      setSelectedExtensions(decoded.selectedExtensions);
      setSelectedCountryTag(decoded.selectedCountryTag);
    } else if (siteChanged) {
      suppressNextCalcRef.current = true;
      setSelectedCompanyKeys([]);
      setSelectedExtensions({});
      setSelectedCountryTag("");
      setSelectedBuildingFilters([]);
      setIncludeIndustryCharter(false);
    }
  }, [loading, companies.length, manifest.id, dataset?.version, route.query, routeQueryStr, companyByKey, countryByTag]);

  // Sync URL query (debounced 120ms + History API guard)
  useEffect(() => {
    if (loading || companies.length === 0) return;
    if (syncUrlTimerRef.current) window.clearTimeout(syncUrlTimerRef.current);
    syncUrlTimerRef.current = window.setTimeout(() => {
      const params = encodeComposerStateToQuery({
        selectedCompanyKeys,
        selectedExtensions,
        selectedCountryTag,
      });
      const nextUrl = buildHref("/company/composer", { query: params });
      if (window.location.pathname + window.location.search !== nextUrl) {
        try {
          window.history.replaceState(null, "", nextUrl);
        } catch {
          // Ignore History API throttling
        }
      }
    }, 120);
    return () => {
      if (syncUrlTimerRef.current) window.clearTimeout(syncUrlTimerRef.current);
    };
  }, [loading, companies.length, selectedCompanyKeys, selectedExtensions, selectedCountryTag, buildHref]);

  const buildingGroups = useMemo(
    () =>
      buildCompanyToolBuildingGroups(companies, buildingByKey).map((g) => ({
        key: g.key,
        buildingKeys: g.items.map((item) => item.buildingKey),
      })),
    [companies, buildingByKey],
  );

  const buildingFilterGroups = useMemo(
    () => buildCompanyBuildingFilterGroups(companies, buildingByKey),
    [companies, buildingByKey],
  );

  const selectedBuildingFilterSet = useMemo(
    () => new Set(selectedBuildingFilters),
    [selectedBuildingFilters],
  );

  // Prune stale selected building filters on site/dataset switches
  useEffect(() => {
    if (companies.length === 0) return;
    const validKeys = new Set(buildingFilterGroups.flatMap((g) => g.buildingKeys));
    if (validKeys.size === 0) return;
    setSelectedBuildingFilters((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.filter((k) => validKeys.has(k));
      return next.length === prev.length ? prev : next;
    });
  }, [companies.length, buildingFilterGroups]);

  const summary = useMemo(
    () =>
      composeCompanyBuildings({
        companies,
        selectedCompanyKeys,
        selectedExtensions,
        buildingGroups,
        extractRestrictions: (comp) => extractCompanyRestrictionRefs(comp, ruleCtx),
      }),
    [companies, selectedCompanyKeys, selectedExtensions, buildingGroups, ruleCtx],
  );

  const fixedBuildingKeys = useMemo(() => {
    const ordered: string[] = [];
    const seen = new Set<string>();
    for (const k of summary.buildingGroups
      .flatMap((g) => g.buildingKeys)
      .concat(summary.unclassifiedBuildingKeys)) {
      if (!k || seen.has(k)) continue;
      seen.add(k);
      ordered.push(k);
    }
    return ordered;
  }, [summary]);

  const selectedCountry = selectedCountryTag ? countryByTag.get(selectedCountryTag) || null : null;

  const hasModChanges = useMemo(
    () => companies.some((c) => Boolean(normalizeModChange(c, siteId))),
    [companies, siteId],
  );
  const presentDlcKeys = useMemo(
    () => new Set(companies.map((c) => getCompanyDlcKey(c))),
    [companies],
  );

  const filteredCompanies = useMemo(() => {
    const kindSet = new Set(selectedKinds);
    const catSet = new Set(selectedCategories);
    const dlcSet = new Set(selectedDlcs);
    const modSet = new Set(selectedModChanges);

    return companies
      .filter((comp) => {
        const name = entityText(i18n, comp, "name", comp.key);
        if (searchQuery.trim() && !matchesSearchWithPinyin(searchQuery, name, comp.key)) {
          return false;
        }
        return companyMatchesComposerFilters({
          company: comp,
          searchQuery: "",
          companyName: name,
          selectedCountry,
          selectedKinds: kindSet,
          selectedCategories: catSet,
          selectedPrestigeFilter,
          selectedDlcs: dlcSet,
          selectedModChanges: modSet,
          restrictionFilter,
          unincorporatedOnly,
          selectedBuildings: selectedBuildingFilterSet,
          includeIndustryCharter,
          siteId,
          ruleCtx,
        });
      })
      .sort((a, b) =>
        localizedCompare(
          entityText(i18n, a, "name", a.key),
          entityText(i18n, b, "name", b.key),
          locale,
        ),
      );
  }, [
    companies,
    searchQuery,
    selectedCountry,
    selectedKinds,
    selectedCategories,
    selectedPrestigeFilter,
    selectedDlcs,
    selectedModChanges,
    restrictionFilter,
    unincorporatedOnly,
    selectedBuildingFilterSet,
    includeIndustryCharter,
    siteId,
    ruleCtx,
    i18n,
    locale,
    pinyinReady,
  ]);

  const countryCandidates = useMemo(() => {
    const q = countrySearch.trim();
    if (!q) return [];
    return countries
      .filter((c) => {
        if (!c.tag) return false;
        const name = entityText(i18n, c, "name", c.tag);
        return matchesSearchWithPinyin(q, name, c.tag);
      })
      .sort((a, b) => {
        const as = a.existsAtStart === "是" || a.existsAtStart === true ? 0 : 1;
        const bs = b.existsAtStart === "是" || b.existsAtStart === true ? 0 : 1;
        if (as !== bs) return as - bs;
        return localizedCompare(
          entityText(i18n, a, "name", a.tag),
          entityText(i18n, b, "name", b.tag),
          locale,
        );
      })
      .slice(0, 8);
  }, [countrySearch, countries, i18n, locale, pinyinReady]);

  const toggleCompany = useCallback((companyKey: string) => {
    setSelectedCompanyKeys((prev) => {
      if (prev.includes(companyKey)) {
        setSelectedExtensions((extPrev) => {
          if (!(companyKey in extPrev)) return extPrev;
          const next = { ...extPrev };
          delete next[companyKey];
          return next;
        });
        return prev.filter((k) => k !== companyKey);
      }
      return [...prev, companyKey];
    });
  }, []);

  const toggleExtension = useCallback(
    (companyKey: string, buildingKey: string) => {
      const comp = companyByKey.get(companyKey);
      if (!comp) return;
      const groups = normalizeCompanyChoiceGroups(comp);
      const targetGroup = groups.find((g) => g.options.includes(buildingKey));
      if (!targetGroup) return;

      setSelectedExtensions((prev) => {
        const current = (prev[companyKey] || []).slice();
        const idx = current.indexOf(buildingKey);
        if (idx >= 0) {
          current.splice(idx, 1);
        } else {
          const groupMax = Math.max(1, targetGroup.max || 1);
          const inGroup = current.filter((k) => targetGroup.options.includes(k));
          if (inGroup.length >= groupMax) {
            const oldestIdx = current.indexOf(inGroup[0]);
            if (oldestIdx >= 0) current.splice(oldestIdx, 1);
          }
          current.push(buildingKey);
        }
        const next = { ...prev };
        if (current.length === 0) delete next[companyKey];
        else next[companyKey] = current;
        return next;
      });
    },
    [companyByKey],
  );

  const handleOpenInSolver = useCallback(() => {
    if (fixedBuildingKeys.length === 0) return;
    const solverState = {
      ...createDefaultSolverFilterState(),
      selectedBuildings: fixedBuildingKeys,
      selectedCountryTag,
      companyCount: Math.max(1, summary.selectedCompanies.length || 1),
      autoCompanyCount: true,
    };
    navigate("/company/solver", { query: encodeSolverStateToQuery(solverState) });
  }, [fixedBuildingKeys, selectedCountryTag, summary.selectedCompanies.length, navigate]);

  const handleOpenInPlanner = useCallback(() => {
    if (fixedBuildingKeys.length === 0) return;
    const params = new URLSearchParams();
    params.set("importBuildings", fixedBuildingKeys.join(","));
    const cKeys = summary.selectedCompanies.map((c) => c.key).filter(Boolean);
    if (cKeys.length) params.set("fromCompany", cKeys.join(","));
    const extTokens: string[] = [];
    for (const ck of cKeys) {
      const list = (summary.selectedExtensionKeysByCompany[ck] || []).filter(Boolean);
      if (list.length) extTokens.push(`${ck}:${list.join("+")}`);
    }
    if (extTokens.length) params.set("fromExt", extTokens.join(","));
    if (selectedCountryTag) params.set("fromCountry", selectedCountryTag);
    navigate("/building/planner", { query: params });
  }, [fixedBuildingKeys, summary, selectedCountryTag, navigate]);

  const handleCopyShareUrl = useCallback(async () => {
    const params = encodeComposerStateToQuery({
      selectedCompanyKeys,
      selectedExtensions,
      selectedCountryTag,
    });
    const rel = buildHref("/company/composer", { query: params });
    const full = new URL(rel, window.location.origin).href;
    const ok = await copyTextToClipboard(full);
    if (!ok) return;
    trackToolAction({ siteId, locale, tool: "company_composer", action: "share" });
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 1800);
  }, [selectedCompanyKeys, selectedExtensions, selectedCountryTag, buildHref, siteId, locale]);

  const handleExportComposerXlsx = useCallback(() => {
    if (summary.selectedCompanies.length === 0) return;
    const sheets = buildComposerSummaryXlsxSheets({
      summary,
      buildingByKey,
      prestigeByKey,
      i18n,
      locale,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadMultiSheetXlsxWorkbook(sheets, `vic3-company-composer-${stamp}.xlsx`);
    trackToolAction({ siteId, locale, tool: "company_composer", action: "export_xlsx" });
    setExportFeedback("xlsx");
    window.setTimeout(() => setExportFeedback("idle"), 1800);
  }, [summary, buildingByKey, prestigeByKey, i18n, locale, siteId]);

  const handleCopyComposerMarkdown = useCallback(async () => {
    if (summary.selectedCompanies.length === 0) return;
    const md = buildComposerSummaryMarkdown({
      summary,
      buildingByKey,
      prestigeByKey,
      i18n,
      locale,
    });
    const ok = await copyTextToClipboard(md);
    if (!ok) return;
    trackToolAction({ siteId, locale, tool: "company_composer", action: "export_md" });
    setExportFeedback("md");
    window.setTimeout(() => setExportFeedback("idle"), 1800);
  }, [summary, buildingByKey, prestigeByKey, i18n, locale, siteId]);

  if (loading) {
    return (
      <div className="v2-card">
        <p className="v2-muted" style={{ margin: 0 }}>
          {tLocale(locale, "v2.ui.5b77d5e8", "Loading Company Composer datasets…")}
        </p>
      </div>
    );
  }

  const selectedSet = new Set(selectedCompanyKeys);
  const availableCompanies = filteredCompanies.filter((c) => !selectedSet.has(c.key));
  const prosperityCount = summary.prosperityGroups.reduce(
    (sum, g) => sum + g.modifiers.length,
    0,
  );

  // Country incorporation summary
  const incorporationRows =
    selectedCountry && summary.selectedCompanies.length > 0
      ? summary.selectedCompanies.map((comp) => ({
          company: comp,
          label: entityText(i18n, comp, "name", comp.key),
          info: evaluateCompanyIncorporationForCountry(comp, selectedCountry, ruleCtx),
        }))
      : [];
  const requiredIncRows = incorporationRows.filter((r) => r.info.requiresIncorporation);
  const maxIncYears = requiredIncRows.length
    ? Math.max(...requiredIncRows.map((r) => Number(r.info.years) || 0))
    : 0;

  return (
    <div className="v2-ct-workbench">
      {/* Header */}
      <header className="v2-ct-header">
        <div>
          <div className="v2-ct-title-row">
            <h1>{isEn ? "Company Composer" : t("board.company.composer.entry", "公司建筑组合器")}</h1>
            <span className="v2-tag is-accent tnum">
              {tLocale(locale, "v2.ui.8a0b0af9", "{v0} selected", { v0: summary.selectedCompanies.length })}
            </span>
          </div>
          <p className="v2-ct-subtitle">
            {tLocale(locale, "v2.ui.44d76849", "Pick companies to compare overlapping buildings, optional extensions, prestige goods, aggregated prosperity bonuses, and incorporation time.")}
          </p>
        </div>
        <div className="v2-ct-header-actions">
          <button
            type="button"
            className="v2-btn v2-ct-jump-btn"
            onClick={() => summaryColRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            <LucideIcon name="arrow-down-right" size={15} />
            <span>{tLocale(locale, "v2.ui.9224080f", "View Summary")}</span>
          </button>
          <button
            type="button"
            className="v2-btn"
            onClick={() => navigate("/company/solver")}
          >
            <LucideIcon name="workflow" size={15} />
            <span>{tLocale(locale, "v2.ui.6e538ea1", "Company Solver")}</span>
          </button>
          <button
            type="button"
            className="v2-btn"
            disabled={summary.selectedCompanies.length === 0}
            onClick={handleExportComposerXlsx}
          >
            <LucideIcon name="download" size={15} />
            <span>
              {exportFeedback === "xlsx"
                ? tLocale(locale, "v2.ui.42dd68e0", "Exported .xlsx")
                : tLocale(locale, "v2.ui.7f3f1045", "Export Excel")}
            </span>
          </button>
          <button
            type="button"
            className="v2-btn"
            disabled={summary.selectedCompanies.length === 0}
            onClick={handleCopyComposerMarkdown}
          >
            <LucideIcon name="file-text" size={15} />
            <span>
              {exportFeedback === "md"
                ? tLocale(locale, "v2.ui.315eeff3", "Copied Summary")
                : tLocale(locale, "board.economy.planner.copySummaryBtn", "Copy Summary")}
            </span>
          </button>
          <button type="button" className="v2-btn" onClick={handleCopyShareUrl}>
            <LucideIcon name="share-2" size={15} />
            <span>{shareCopied ? t("v2.copied") : t("v2.copyShareLink")}</span>
          </button>
        </div>
      </header>

      <SaveComposerPresetBar
        countryByTag={countryByTag}
        stateByKey={stateByKey}
        companyByKey={companyByKey}
        currentCountryTag={selectedCountryTag}
        currentCompanyKeys={selectedCompanyKeys}
        onApplyComposerSave={({ countryTag, companyKeys }) => {
          setSelectedCountryTag(countryTag);
          setSelectedCompanyKeys(companyKeys);
          setSelectedExtensions({});
        }}
      />

      {/* Main 2-Column Workbench */}
      <div className="v2-cc-grid">
        {/* LEFT COLUMN: Filter Bar + Selected Wall + Available Wall */}
        <div className="v2-ct-main">
          {/* Filters */}
          <section className="v2-ct-panel">
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <input
                type="search"
                className="v2-input"
                style={{ flex: "1 1 220px", minWidth: 0 }}
                value={searchQuery}
                placeholder={tLocale(locale, "v2.ui.5a0bb66b", "Search company name or key…")}
                onChange={(e) => setSearchQuery(e.target.value)}
              />

              {/* Country Perspective inline box */}
              {selectedCountry ? (
                <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <EntityPill
                    label={entityText(i18n, selectedCountry, "name", selectedCountry.tag)}
                    tagPrefix={selectedCountry.tag}
                    colorGroup={1}
                    href={buildHref(`/country/${encodeURIComponent(selectedCountry.tag)}`)}
                    onClick={() => navigate(`/country/${encodeURIComponent(selectedCountry.tag)}`)}
                  />
                  <button
                    type="button"
                    className="v2-icon-btn"
                    aria-label={tLocale(locale, "v2.ui.7950564d", "Clear country")}
                    onClick={() => setSelectedCountryTag("")}
                  >
                    <LucideIcon name="x" size={14} />
                  </button>
                </div>
              ) : (
                <input
                  type="search"
                  className="v2-input"
                  style={{ flex: "1 1 200px", minWidth: 0 }}
                  value={countrySearch}
                  placeholder={tLocale(locale, "v2.ui.96489750", "Country (e.g. PRU, CHI)")}
                  onChange={(e) => setCountrySearch(e.target.value)}
                />
              )}
            </div>

            {countryCandidates.length > 0 ? (
              <div className="v2-ct-pill-flow">
                {countryCandidates.map((c) => (
                  <button
                    key={c.tag}
                    type="button"
                    className="v2-ct-pill-btn"
                    onClick={() => {
                      setSelectedCountryTag(c.tag);
                      setCountrySearch("");
                    }}
                  >
                    <span className="v2-ct-tag-mono">{c.tag}</span>
                    <span>{entityText(i18n, c, "name", c.tag)}</span>
                  </button>
                ))}
              </div>
            ) : null}

            {selectedCountry ? (
              <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-xs)" }}>
                {tLocale(locale, "v2.ui.2942417c", "Filtered to companies attainable by this country; estimated incorporation years appear in the summary.")}
              </p>
            ) : null}

            {/* Building Icon Filter Fold */}
            <details className="v2-ct-fold">
              <summary>
                <span>{tLocale(locale, "v2.ui.e7812af6", "Filter by building")}</span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  {includeIndustryCharter ? (
                    <span className="v2-tag">
                      {t(
                        "board.company.includeIndustryCharter",
                        pickBilingualText(locale, "包含产业特许", "Include industry charters"),
                      )}
                    </span>
                  ) : null}
                  {selectedBuildingFilters.length > 0 ? (
                    <span className="v2-tag is-accent tnum">{selectedBuildingFilters.length}</span>
                  ) : null}
                </span>
              </summary>
              <div className="v2-ct-fold-body">
                <CompanyBuildingFilterPanel
                  groups={buildingFilterGroups}
                  selectedBuildings={selectedBuildingFilterSet}
                  includeIndustryCharter={includeIndustryCharter}
                  buildingByKey={buildingByKey}
                  siteId={siteId}
                  i18n={i18n}
                  locale={locale}
                  t={t}
                  compact
                  onToggleBuilding={(bKey) =>
                    setSelectedBuildingFilters((prev) =>
                      prev.includes(bKey) ? prev.filter((k) => k !== bKey) : [...prev, bKey],
                    )
                  }
                  onToggleIndustryCharter={() => setIncludeIndustryCharter((v) => !v)}
                  onClearBuildings={() => setSelectedBuildingFilters([])}
                />
              </div>
            </details>

            {/* Compact Filter Fold */}
            {(() => {
              const activeFilterCount =
                selectedKinds.length +
                selectedCategories.length +
                selectedDlcs.length +
                selectedModChanges.length +
                (selectedPrestigeFilter !== "all" ? 1 : 0) +
                (restrictionFilter !== "all" ? 1 : 0) +
                (unincorporatedOnly ? 1 : 0);
              const hasAnyFilter =
                activeFilterCount > 0 ||
                selectedBuildingFilters.length > 0 ||
                includeIndustryCharter ||
                Boolean(searchQuery.trim());
              return (
                <>
                  <details className="v2-ct-fold">
                    <summary>
                      <span>{tLocale(locale, "v2.ui.03b72f33", "Filters (Kind, Ownership, Prestige, DLC)")}</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        {activeFilterCount > 0 ? (
                          <span className="v2-tag is-accent tnum">{activeFilterCount}</span>
                        ) : null}
                      </span>
                    </summary>
                    <div className="v2-ct-fold-body">
                      {hasAnyFilter ? (
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
                            {tLocale(locale, "v2.ui.228199e0", "Showing {v0} / {v1} companies", { v0: filteredCompanies.length, v1: companies.length })}
                          </span>
                          <button
                            type="button"
                            className="v2-ct-pill-btn"
                            onClick={() => {
                              setSearchQuery("");
                              setSelectedKinds([]);
                              setSelectedCategories([]);
                              setSelectedPrestigeFilter("all");
                              setSelectedDlcs([]);
                              setSelectedModChanges([]);
                              setRestrictionFilter("all");
                              setUnincorporatedOnly(false);
                              setSelectedBuildingFilters([]);
                              setIncludeIndustryCharter(false);
                            }}
                          >
                            <LucideIcon name="rotate-ccw" size={12} />
                            <span>{tLocale(locale, "board.prestige.resetFilters", "Reset Filters")}</span>
                          </button>
                        </div>
                      ) : null}
                {hasModChanges ? (
                  <div className="v2-ct-pill-flow">
                    <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                      {tLocale(locale, "v2.ui.92e6facf", "Mod:")}
                    </span>
                    {[
                      { key: "added", zh: "VC新增", en: "VC Added" },
                      { key: "adjusted", zh: "VC调整", en: "VC Adjusted" },
                    ].map((opt) => {
                      const active = selectedModChanges.includes(opt.key);
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          className={`v2-ct-pill-btn ${active ? "is-active" : ""}`}
                          onClick={() =>
                            setSelectedModChanges((prev) =>
                              active ? prev.filter((k) => k !== opt.key) : [...prev, opt.key],
                            )
                          }
                        >
                          {pickBilingualText(locale, opt.zh, opt.en)}
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                <div className="v2-ct-pill-flow">
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.3d70dde6", "Kind:")}
                  </span>
                  {COMPANY_KIND_OPTIONS.map((opt) => {
                    const active = selectedKinds.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        className={`v2-ct-pill-btn ${active ? "is-active" : ""}`}
                        onClick={() =>
                          setSelectedKinds((prev) =>
                            active ? prev.filter((k) => k !== opt.key) : [...prev, opt.key],
                          )
                        }
                      >
                        {pickBilingualText(locale, opt.zh, opt.en)}
                      </button>
                    );
                  })}
                </div>

                <div className="v2-ct-pill-flow">
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.d0affa61", "Ownership:")}
                  </span>
                  {COMPANY_CATEGORY_OPTIONS.map((opt) => {
                    const active = selectedCategories.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        className={`v2-ct-pill-btn ${active ? "is-active" : ""}`}
                        onClick={() =>
                          setSelectedCategories((prev) =>
                            active ? prev.filter((k) => k !== opt.key) : [...prev, opt.key],
                          )
                        }
                      >
                        {pickBilingualText(locale, opt.zh, opt.en)}
                      </button>
                    );
                  })}
                </div>

                <div className="v2-ct-pill-flow">
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.a9a7fd49", "Prestige:")}
                  </span>
                  <button
                    type="button"
                    className={`v2-ct-pill-btn ${selectedPrestigeFilter === "all" ? "is-active" : ""}`}
                    onClick={() => setSelectedPrestigeFilter("all")}
                  >
                    {tLocale(locale, "ui.all", "All")}
                  </button>
                  {COMPANY_PRESTIGE_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      className={`v2-ct-pill-btn ${selectedPrestigeFilter === opt.key ? "is-active" : ""}`}
                      onClick={() => setSelectedPrestigeFilter(opt.key)}
                    >
                      {pickBilingualText(locale, opt.zh, opt.en)}
                    </button>
                  ))}
                </div>

                <div className="v2-ct-pill-flow">
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.9456be35", "Conditions:")}
                  </span>
                  {(
                    [
                      ["all", tLocale(locale, "ui.all", "All")],
                      ["unrestricted", tLocale(locale, "v2.ui.f94ae192", "Unrestricted")],
                      ["restricted", tLocale(locale, "v2.ui.506ad549", "Restricted")],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      className={`v2-ct-pill-btn ${restrictionFilter === val ? "is-active" : ""}`}
                      onClick={() => setRestrictionFilter(val)}
                    >
                      {lbl}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`v2-ct-pill-btn ${unincorporatedOnly ? "is-active" : ""}`}
                    onClick={() => setUnincorporatedOnly((v) => !v)}
                  >
                    {tLocale(locale, "v2.ui.50f32f44", "No Incorporation Needed")}
                  </button>
                </div>

                <div className="v2-ct-dlc-row">
                  {COMPANY_DLC_OPTIONS.filter(
                    (opt) => presentDlcKeys.has(opt.key) || selectedDlcs.includes(opt.key),
                  ).map((opt) => {
                    const active = selectedDlcs.includes(opt.key);
                    const label = pickBilingualText(locale, opt.zh, opt.en);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        className={`v2-ct-dlc-btn ${active ? "is-active" : ""}`}
                        title={label}
                        aria-label={label}
                        onClick={() =>
                          setSelectedDlcs((prev) =>
                            active ? prev.filter((k) => k !== opt.key) : [...prev, opt.key],
                          )
                        }
                      >
                        <EconomyImg icon={dlcIconUrl(opt.icon)} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </details>
                </>
              );
            })()}
          </section>

          {/* Selected Companies Wall */}
          {summary.selectedCompanies.length > 0 ? (
            <section className="v2-ct-panel">
              <div className="v2-ct-panel-head">
                <h2>
                  {tLocale(locale, "v2.ui.f65b4846", "Selected Companies")}{" "}
                  <span className="v2-tag is-accent tnum">{summary.selectedCompanies.length}</span>
                </h2>
                <button
                  type="button"
                  className="v2-ct-pill-btn"
                  onClick={() => {
                    setSelectedCompanyKeys([]);
                    setSelectedExtensions({});
                  }}
                >
                  {tLocale(locale, "v2.ui.8cdd4fca", "Clear Selected")}
                </button>
              </div>
              <div className="v2-cc-wall">
                {summary.selectedCompanies.map((comp) => {
                  const label = entityText(i18n, comp, "name", comp.key);
                  return (
                    <button
                      key={comp.key}
                      type="button"
                      className="v2-cc-card is-selected"
                      aria-pressed="true"
                      title={label}
                      onClick={() => toggleCompany(comp.key)}
                    >
                      <EconomyImg icon={companyIconUrls(comp, siteId)} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* Available Companies Wall */}
          <section className="v2-ct-panel">
            <div className="v2-ct-panel-head">
              <h2>
                {tLocale(locale, "nav.company", "Companies")}{" "}
                <span className="v2-tag tnum">{filteredCompanies.length}</span>
              </h2>
            </div>
            {availableCompanies.length === 0 ? (
              <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                {tLocale(locale, "v2.ui.6d4008c2", "No matching companies.")}
              </p>
            ) : (
              <div className="v2-cc-wall">
                {availableCompanies.map((comp) => {
                  const label = entityText(i18n, comp, "name", comp.key);
                  return (
                    <button
                      key={comp.key}
                      type="button"
                      className="v2-cc-card"
                      aria-pressed="false"
                      title={label}
                      onClick={() => toggleCompany(comp.key)}
                    >
                      <EconomyImg icon={companyIconUrls(comp, siteId)} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT STICKY COLUMN: Composed Summary */}
        <aside className="v2-ct-sticky-col" ref={summaryColRef}>
          <div className="v2-ct-panel">
            {summary.selectedCompanies.length === 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <h2>{tLocale(locale, "v2.ui.4d606377", "Composed Buildings")}</h2>
                <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                  {tLocale(locale, "v2.ui.72930375", "Select companies on the left to inspect combined buildings, extensions, prestige goods, and stacked prosperity effects.")}
                </p>
              </div>
            ) : (
              <>
                <div className="v2-ct-panel-head">
                  <div>
                    <h2>{tLocale(locale, "v2.ui.c05bcc61", "Composed Summary")}</h2>
                    <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
                      {tLocale(locale, "v2.ui.7e9828b1", "{v0} companies · {v1} buildings", { v0: summary.selectedCompanies.length, v1: fixedBuildingKeys.length })}
                    </span>
                  </div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <button
                    type="button"
                    className="v2-btn is-primary is-sm"
                    onClick={handleOpenInSolver}
                  >
                    <LucideIcon name="workflow" size={14} />
                    <span>{tLocale(locale, "v2.ui.92243435", "Solve with These Buildings")}</span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={handleOpenInPlanner}
                  >
                    <LucideIcon name="factory" size={14} />
                    <span>{tLocale(locale, "v2.ui.23a0eaf6", "Open in Industry Planner")}</span>
                  </button>
                </div>

                {/* Fixed + Selected Extension Buildings with Overlap Badge */}
                <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div className="v2-ct-panel-head">
                    <h3>{tLocale(locale, "v2.ui.98ef5573", "Covered Buildings")}</h3>
                    <span className="v2-tag is-accent tnum">{fixedBuildingKeys.length}</span>
                  </div>
                  <div className="v2-cc-fixed-grid">
                    {fixedBuildingKeys.map((bk) => {
                      const b = buildingByKey.get(bk);
                      const bName = entityText(i18n, b || { key: bk }, "name", bk);
                      const sources = summary.buildingSources[bk] || [];
                      const sourceNames = sources
                        .map((ck) => entityText(i18n, companyByKey.get(ck) || { key: ck }, "name", ck))
                        .join(tLocale(locale, "ui.listSeparator", ", "));
                      const title =
                        sources.length > 1
                          ? `${bName} (${tLocale(locale, "v2.ui.68da74a1", "Covered by")}: ${sourceNames})`
                          : bName;
                      const bRoute = `/building/${encodeURIComponent(bk)}`;
                      return (
                        <a
                          key={bk}
                          className="v2-cc-building-link"
                          href={buildHref(bRoute)}
                          title={title}
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                            e.preventDefault();
                            navigate(bRoute);
                          }}
                        >
                          <EconomyImg icon={buildingIconUrls(b || { key: bk }, siteId)} />
                          {sources.length > 1 ? (
                            <span className="v2-cc-overlap">×{sources.length}</span>
                          ) : null}
                        </a>
                      );
                    })}
                  </div>
                </section>

                {/* Optional Extensions */}
                {summary.choiceGroupRows.length > 0 ? (
                  <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div className="v2-ct-panel-head">
                      <h3>{tLocale(locale, "v2.ui.fd13dbd2", "Optional Extensions")}</h3>
                      <span className="v2-tag tnum">{summary.choiceGroupRows.length}</span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {summary.choiceGroupRows.map((row) => {
                        const comp = companyByKey.get(row.companyKey);
                        const selectedExtSet = new Set(row.selectedExtensionKeys);
                        return (
                          <div key={row.companyKey} className="v2-cc-ext-row">
                            <span>{entityText(i18n, comp || { key: row.companyKey }, "name", row.companyKey)}</span>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                              {row.groups.map((grp, gIdx) => (
                                <div
                                  key={`${row.companyKey}:${gIdx}`}
                                  style={{ display: "inline-flex", gap: 4 }}
                                >
                                  {grp.options.map((bk) => {
                                    const b = buildingByKey.get(bk);
                                    const label = entityText(i18n, b || { key: bk }, "name", bk);
                                    const pressed = selectedExtSet.has(bk);
                                    return (
                                      <button
                                        key={bk}
                                        type="button"
                                        className={`v2-cc-ext-btn ${pressed ? "is-selected" : ""}`}
                                        aria-pressed={pressed}
                                        title={label}
                                        aria-label={label}
                                        onClick={() => toggleExtension(row.companyKey, bk)}
                                      >
                                        <EconomyImg icon={buildingIconUrls(b || { key: bk }, siteId)} />
                                      </button>
                                    );
                                  })}
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ) : null}

                {/* Estimated Incorporation Time (when country perspective selected) */}
                {selectedCountry && incorporationRows.length > 0 ? (
                  <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div className="v2-ct-panel-head">
                      <h3>
                        {tLocale(locale, "v2.ui.cdab4a97", "Est. Incorporation ({v0})", { v0: entityText(i18n, selectedCountry, "name", selectedCountry.tag) })}
                      </h3>
                      <span
                        className={`v2-ct-inc-pill ${
                          !requiredIncRows.length || maxIncYears <= 5
                            ? "is-fast"
                            : maxIncYears <= 15
                              ? "is-mid"
                              : "is-slow"
                        }`}
                      >
                        {!requiredIncRows.length
                          ? tLocale(locale, "v2.ui.584f4c83", "No Incorporation")
                          : maxIncYears === 0
                            ? tLocale(locale, "v2.ui.89af9fbf", "Incorporated at Start")
                            : tLocale(locale, "v2.ui.9e75a2ce", "≤{v0}y", { v0: formatNumber(maxIncYears, locale, 0) })}
                      </span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      {incorporationRows.map((row) => {
                        const badgeText = !row.info.requiresIncorporation
                          ? tLocale(locale, "v2.ui.45f1bb1f", "No Incorp.")
                          : row.info.startingOwned
                            ? tLocale(locale, "v2.ui.baad75dc", "Incorporated")
                            : tLocale(locale, "v2.ui.9e75a2ce", "≤{v0}y", { v0: row.info.years });
                        const tone =
                          !row.info.requiresIncorporation ||
                          row.info.startingOwned ||
                          (row.info.years ?? 25) <= 5
                            ? "is-fast"
                            : (row.info.years ?? 25) <= 15
                              ? "is-mid"
                              : "is-slow";
                        return (
                          <div
                            key={row.company.key}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              fontSize: "var(--text-xs)",
                            }}
                          >
                            <span>{row.label}</span>
                            <span className={`v2-ct-inc-pill ${tone}`}>{badgeText}</span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ) : null}

                {/* Prestige Goods */}
                {summary.prestigeGoods.length > 0 ? (
                  <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div className="v2-ct-panel-head">
                      <h3>{tLocale(locale, "nav.prestigeGoods", "Prestige Goods")}</h3>
                      <span className="v2-tag tnum">{summary.prestigeGoods.length}</span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {summary.prestigeGoods.map((item) => {
                        const pgRec = prestigeByKey.get(item.key);
                        const label = entityText(i18n, pgRec || item, "name", item.key);
                        const icon = prestigeGoodIconUrls(pgRec || item, siteId);
                        const pgRoute = pgRec ? `/goods/prestige/${encodeURIComponent(item.key)}` : "";
                        const profile = getPrestigeGoodProfile(pgRec);
                        return (
                          <div key={item.key} className="v2-cc-good-row">
                            <EntityPill
                              label={label}
                              colorGroup={3}
                              iconSrc={icon.src}
                              iconFallbackSrc={icon.fallback}
                              href={pgRoute ? buildHref(pgRoute) : undefined}
                              onClick={pgRoute ? () => navigate(pgRoute) : undefined}
                              interactive={Boolean(pgRoute)}
                            />
                            {profile?.military ? (
                              <span className="v2-tag" title={tLocale(locale, "v2.ui.10e78a8d", "Prestige good provides military bonus")}>
                                {tLocale(locale, "v2.ui.4bc45eef", "Military Bonus")}
                              </span>
                            ) : null}
                            {profile?.building ? (
                              <span className="v2-tag" title={tLocale(locale, "v2.ui.a8f73384", "Prestige good provides building throughput bonus")}>
                                {tLocale(locale, "v2.ui.fb2090dc", "Building Bonus")}
                              </span>
                            ) : null}
                            {profile?.tradeAdvantage ? (
                              <span className="v2-tag" title={tLocale(locale, "v2.ui.094165a8", "Prestige good provides trade advantage")}>
                                {tLocale(locale, "tooltip.prestigeEffect.tradeAdvantage", "Trade Advantage")}
                              </span>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ) : null}

                {/* Culture & Country Restrictions */}
                {summary.countries.length > 0 || summary.cultures.length > 0 ? (
                  <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <h3>{tLocale(locale, "v2.ui.fd8afcf8", "Culture or Country Restrictions")}</h3>
                    <dl className="v2-ct-field-grid">
                      {summary.countries.length > 0 ? (
                        <>
                          <dt>{tLocale(locale, "board.economy.scope.country", "Country")}</dt>
                          <dd>
                            <div className="v2-ct-pill-flow">
                              {summary.countries.map((item) => {
                                const tag = item.tag || item.key;
                                const cRec = countryByTag.get(tag);
                                const routeP = cRec ? `/country/${encodeURIComponent(tag)}` : "";
                                return (
                                  <EntityPill
                                    key={tag}
                                    label={entityText(i18n, cRec || item, "name", tag)}
                                    tagPrefix={tag}
                                    colorGroup={1}
                                    href={routeP ? buildHref(routeP) : undefined}
                                    onClick={routeP ? () => navigate(routeP) : undefined}
                                    interactive={Boolean(routeP)}
                                  />
                                );
                              })}
                            </div>
                          </dd>
                        </>
                      ) : null}
                      {summary.cultures.length > 0 ? (
                        <>
                          <dt>{tLocale(locale, "entity.culture", "Culture")}</dt>
                          <dd>
                            <div className="v2-ct-pill-flow">
                              {summary.cultures.map((item) => {
                                const isReal = !item.isTrait && cultureByKey.has(item.key);
                                const routeP = isReal ? `/culture/${encodeURIComponent(item.key)}` : "";
                                return (
                                  <EntityPill
                                    key={item.key}
                                    label={entityText(i18n, cultureByKey.get(item.key) || item, "name", item.key)}
                                    colorGroup={10}
                                    iconSrc={
                                      isReal
                                        ? "/assets/concept-icons/state_homelands.png"
                                        : "/assets/concept-icons/culture_icon.png"
                                    }
                                    href={routeP ? buildHref(routeP) : undefined}
                                    onClick={routeP ? () => navigate(routeP) : undefined}
                                    interactive={Boolean(routeP)}
                                  />
                                );
                              })}
                            </div>
                          </dd>
                        </>
                      ) : null}
                    </dl>
                  </section>
                ) : null}

                {/* Stacked Prosperity Modifiers */}
                <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div className="v2-ct-panel-head">
                    <h3>{tLocale(locale, "v2.ui.111f407e", "Stacked Prosperity Effects")}</h3>
                    {prosperityCount > 0 ? (
                      <span className="v2-tag tnum">{prosperityCount}</span>
                    ) : null}
                  </div>
                  {summary.prosperityGroups.length === 0 ? (
                    <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                      {tLocale(locale, "religion.none", "None")}
                    </span>
                  ) : (
                    summary.prosperityGroups.map((group) => (
                      <div key={group.key} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                        <strong style={{ fontSize: "var(--text-xs)", color: "var(--vic-text-muted)" }}>
                          {entityText(i18n, group.category, "name", group.key)}
                        </strong>
                        <div className="v2-ct-pill-flow">
                          {group.modifiers.map((mod, mIdx) => {
                            const tone = resolveEconomyModifierTone(mod);
                            const label = entityText(i18n, mod, "name", mod.key);
                            const val = formatComposedProsperityModifierValue(mod, i18n);
                            const stackCount = mod._stackedCount || 1;
                            const sources = (mod.sourceCompanyKeys ||
                              (mod.sourceCompanyKey ? [mod.sourceCompanyKey] : [])
                            )
                              .map((ck) =>
                                entityText(i18n, companyByKey.get(ck) || { key: ck }, "name", ck),
                              )
                              .join(tLocale(locale, "ui.listSeparator", ", "));
                            return (
                              <span
                                key={`${mod.key}:${mIdx}`}
                                className="v2-tag tnum"
                                title={sources ? `${mod.key} · ${sources}` : mod.key}
                                style={{
                                  color:
                                    tone === "positive"
                                      ? "var(--vic-positive)"
                                      : tone === "negative"
                                        ? "var(--vic-negative)"
                                        : undefined,
                                }}
                              >
                                {label} {val}
                                {stackCount > 1 ? ` (×${stackCount})` : ""}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </section>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
