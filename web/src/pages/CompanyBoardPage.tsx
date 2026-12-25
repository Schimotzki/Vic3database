import { isChineseLocale } from "@/core/locales-config";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { CompanyBuildingFilterPanel } from "@/components/economy/CompanyBuildingFilterPanel";
import { CompanyLocationMiniMap } from "@/components/economy/CompanyLocationMiniMap";
import { EconomyImg } from "@/components/economy/EconomyImg";
import { useApp } from "@/core/app-context";
import {
  COMPANY_CATEGORY_OPTIONS,
  COMPANY_DLC_BY_KEY,
  COMPANY_DLC_OPTIONS,
  COMPANY_KIND_OPTIONS,
  COMPANY_PRESTIGE_OPTIONS,
  buildCompanyBuildingFilterGroups,
  buildCompanyScriptSections,
  buildingIconUrls,
  companyHasCultureOrCountryRestriction,
  companyIconUrls,
  companyIsMultiStrategicRegion,
  companyMatchesBuildingFilter,
  companyRequiresIncorporation,
  dlcIconUrl,
  extractEconomyRefKey,
  formatEconomyModifierValue,
  getCompanyDlcKey,
  getCompanyKindKey,
  getCompanyOwnershipCategoryKey,
  getCompanyPrestigeKindKey,
  getCompanyProsperityModifiers,
  getCompanyRecentUpdates,
  prestigeGoodIconUrls,
  resolveCompanyLocationStates,
  resolveEconomyModifierTone,
} from "@/core/domain/economy-boards-engine";
import { entityIconUrl, entityText, formatNumber, localizedCompare, tLocale, pickBilingualText } from "@/core/i18n";
import { isRouteSupportedBySite, normalizeModChange, siteDisplayTitle } from "@/core/site-manifest";
import type {
  BuildingRecord,
  CompanyRecentUpdateEntry,
  CompanyRecord,
  CountryRecord,
  CultureRecord,
  GeographicRegionRecord,
  ModifierEntry,
  PrestigeGoodRecord,
  StateRegionRecord,
  StrategicRegionRecord,
  TechnologyRecord,
} from "@/core/types";
import "@/styles/economy-boards.css";

type CompanyViewMode = "detailed" | "compact" | "wall";

function parseCompanyRoute(routePath: string): string {
  const match = /^\/company\/([^/?#]+)$/.exec(routePath);
  if (!match) return "";
  const seg = decodeURIComponent(match[1]);
  if (seg === "solver" || seg === "composer") return "";
  return seg;
}

export function CompanyBoardPage() {
  const { route, manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const selectedKey = parseCompanyRoute(route.routePath);

  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<CompanyViewMode>("detailed");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedKinds, setSelectedKinds] = useState<Set<string>>(() => new Set());
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(() => new Set());
  const [selectedPrestige, setSelectedPrestige] = useState<string>("all");
  const [restrictionFilter, setRestrictionFilter] = useState<"all" | "restricted" | "unrestricted">("all");
  const [unincorporatedOnly, setUnincorporatedOnly] = useState(false);
  const [crossStrategicOnly, setCrossStrategicOnly] = useState(false);
  const [selectedDlcs, setSelectedDlcs] = useState<Set<string>>(() => new Set());
  const [selectedStrategic, setSelectedStrategic] = useState("");
  const [selectedBuildings, setSelectedBuildings] = useState<Set<string>>(() => {
    const raw = route.query.get("building") || route.query.get("b") || "";
    const keys = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return new Set(keys);
  });
  const [includeIndustryCharter, setIncludeIndustryCharter] = useState<boolean>(
    () => route.query.get("charter") === "1" || route.query.get("charter") === "true",
  );
  const [buildingFilterOpen, setBuildingFilterOpen] = useState<boolean>(() =>
    Boolean((route.query.get("building") || route.query.get("b") || "").trim()),
  );
  const [selectedRecentVer, setSelectedRecentVer] = useState("");
  const [modKinds, setModKinds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    ensureChunks([
      "company",
      "building",
      "goods",
      "region",
      "country",
      "culture",
      "technology",
      "law",
      "character",
    ]).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks]);

  const companies = dataset?.companies ?? [];
  const characters = dataset?.characters ?? [];
  const characterRefs = dataset?.characterRefs ?? null;
  const characterByKey = useMemo(
    () => new Map(characters.map((ch) => [ch.key, ch])),
    [characters],
  );
  const canNavCharacter = isRouteSupportedBySite(manifest, "/character");
  const buildings = dataset?.buildings ?? [];
  const prestigeGoods = dataset?.prestigeGoods ?? [];
  const stateRegions = dataset?.stateRegions ?? [];
  const strategicRegions = dataset?.strategicRegions ?? [];
  const geographicRegions = dataset?.geographicRegions ?? [];
  const countries = dataset?.countries ?? [];
  const cultures = dataset?.cultures ?? [];
  const technologies = dataset?.technologies ?? [];

  const companyByKey = useMemo(
    () => new Map<string, CompanyRecord>(companies.map((c) => [c.key, c])),
    [companies],
  );
  const buildingByKey = useMemo(
    () => new Map<string, BuildingRecord>(buildings.map((b) => [b.key, b])),
    [buildings],
  );
  const prestigeByKey = useMemo(
    () => new Map<string, PrestigeGoodRecord>(prestigeGoods.map((p) => [p.key, p])),
    [prestigeGoods],
  );
  const stateByKey = useMemo(
    () => new Map<string, StateRegionRecord>(stateRegions.map((s) => [s.key, s])),
    [stateRegions],
  );
  const strategicByKey = useMemo(
    () => new Map<string, StrategicRegionRecord>(strategicRegions.map((s) => [s.key, s])),
    [strategicRegions],
  );
  const geographicByKey = useMemo(
    () => new Map<string, GeographicRegionRecord>(geographicRegions.map((g) => [g.key, g])),
    [geographicRegions],
  );
  const countryByTag = useMemo(
    () => new Map<string, CountryRecord>(countries.map((c) => [c.tag, c])),
    [countries],
  );
  const cultureByKey = useMemo(
    () => new Map<string, CultureRecord>(cultures.map((c) => [c.key, c])),
    [cultures],
  );
  const techByKey = useMemo(
    () => new Map<string, TechnologyRecord>(technologies.map((tech) => [tech.key, tech])),
    [technologies],
  );

  const activeCompany = selectedKey ? companyByKey.get(selectedKey) || null : null;

  const companyBuildingGroups = useMemo(
    () => buildCompanyBuildingFilterGroups(companies, buildingByKey),
    [companies, buildingByKey],
  );

  const validBuildingFilterKeys = useMemo(
    () => new Set(companyBuildingGroups.flatMap((group) => group.buildingKeys)),
    [companyBuildingGroups],
  );

  const selectedBuildingOrderedKeys = useMemo(() => {
    if (selectedBuildings.size === 0) return [];
    const ordered: string[] = [];
    const seen = new Set<string>();
    for (const group of companyBuildingGroups) {
      for (const key of group.buildingKeys) {
        if (selectedBuildings.has(key) && !seen.has(key)) {
          ordered.push(key);
          seen.add(key);
        }
      }
    }
    for (const key of selectedBuildings) {
      if (!seen.has(key)) ordered.push(key);
    }
    return ordered;
  }, [companyBuildingGroups, selectedBuildings]);

  // Sync building filter bidirectionally with URL ?building=... & ?charter=1 (list view only)
  const routeBuildingParam = route.query.get("building") || route.query.get("b") || "";
  const routeCharterParam = route.query.get("charter") || "";
  const lastConsumedQueryRef = useRef<string>(`${route.siteId}|${selectedKey ? "detail" : "list"}|${routeBuildingParam}|${routeCharterParam}`);
  const hasHydratedUrlRef = useRef(false);

  useEffect(() => {
    if (selectedKey) return;
    const sig = `${route.siteId}|list|${routeBuildingParam}|${routeCharterParam}`;
    if (hasHydratedUrlRef.current && lastConsumedQueryRef.current === sig) return;
    hasHydratedUrlRef.current = true;
    lastConsumedQueryRef.current = sig;

    const keys = routeBuildingParam
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    setSelectedBuildings(new Set(keys));
    setIncludeIndustryCharter(routeCharterParam === "1" || routeCharterParam === "true");
    if (keys.length > 0) {
      setBuildingFilterOpen(true);
    }
  }, [selectedKey, route.siteId, routeBuildingParam, routeCharterParam]);

  // Reflect user edits of building/charter filters back to URL on list view without pushing history
  useEffect(() => {
    if (selectedKey || !hasHydratedUrlRef.current) return;
    const nextParams = new URLSearchParams(window.location.search);
    nextParams.delete("b");
    const orderedKeys = selectedBuildingOrderedKeys;
    if (orderedKeys.length > 0) {
      nextParams.set("building", orderedKeys.join(","));
    } else {
      nextParams.delete("building");
    }
    if (includeIndustryCharter) {
      nextParams.set("charter", "1");
    } else {
      nextParams.delete("charter");
    }
    const nextBuildingParam = nextParams.get("building") || "";
    const nextCharterParam = nextParams.get("charter") || "";
    lastConsumedQueryRef.current = `${route.siteId}|list|${nextBuildingParam}|${nextCharterParam}`;
    const nextHref = buildHref("/company", { query: nextParams });
    if (window.location.pathname + window.location.search !== nextHref) {
      try {
        window.history.replaceState(null, "", nextHref);
      } catch {
        // Ignore History API throttling
      }
    }
  }, [selectedKey, route.siteId, selectedBuildingOrderedKeys, includeIndustryCharter, buildHref]);

  // Prune stale selected building keys if dataset/site changes and no longer includes them
  useEffect(() => {
    if (companies.length === 0 || validBuildingFilterKeys.size === 0) return;
    setSelectedBuildings((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const key of prev) {
        if (validBuildingFilterKeys.has(key)) next.add(key);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [companies.length, validBuildingFilterKeys]);

  const hasModChanges = useMemo(
    () => companies.some((c) => Boolean(normalizeModChange(c, route.siteId))),
    [companies, route.siteId],
  );

  const availableRecentVersions = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of companies) {
      for (const u of getCompanyRecentUpdates(c)) {
        if (u.version) map.set(u.version, (map.get(u.version) || 0) + 1);
      }
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [companies]);

  const availableDlcs = useMemo(() => {
    const present = new Set(companies.map((c) => getCompanyDlcKey(c)));
    return COMPANY_DLC_OPTIONS.filter((opt) => present.has(opt.key));
  }, [companies]);

  const strategicOptions = useMemo(() => {
    const used = new Set<string>();
    for (const c of companies) {
      for (const r of c.referenced_strategic_regions || []) {
        if (r?.key) used.add(r.key);
      }
    }
    return [...used]
      .map((key) => ({
        key,
        label: strategicByKey.get(key)
          ? entityText(i18n, strategicByKey.get(key), "name", key)
          : key,
      }))
      .sort((a, b) => localizedCompare(a.label, b.label, locale));
  }, [companies, strategicByKey, i18n, locale]);

  const filteredCompanies = useMemo(() => {
    if (selectedKey) return [];
    const needle = searchQuery.trim().toLocaleLowerCase();
    return companies
      .filter((company) => {
        if (modKinds.size > 0) {
          const mod = normalizeModChange(company, route.siteId);
          if (!mod || !modKinds.has(mod.kind)) return false;
        }
        if (selectedKinds.size > 0 && !selectedKinds.has(getCompanyKindKey(company))) return false;
        if (selectedCategories.size > 0 && !selectedCategories.has(getCompanyOwnershipCategoryKey(company))) {
          return false;
        }
        if (selectedPrestige !== "all") {
          const pk = getCompanyPrestigeKindKey(company);
          if (selectedPrestige === "any" && pk === "none") return false;
          if (selectedPrestige === "none" && pk !== "none") return false;
          if (selectedPrestige === "generic_only" && pk !== "generic_only") return false;
          if (selectedPrestige === "special_only" && pk !== "special_only" && pk !== "mixed") return false;
        }
        if (restrictionFilter === "restricted" && !companyHasCultureOrCountryRestriction(company)) return false;
        if (restrictionFilter === "unrestricted" && companyHasCultureOrCountryRestriction(company)) return false;
        if (unincorporatedOnly && companyRequiresIncorporation(company)) return false;
        if (crossStrategicOnly && !companyIsMultiStrategicRegion(company, stateByKey)) return false;
        if (selectedDlcs.size > 0 && !selectedDlcs.has(getCompanyDlcKey(company))) return false;
        if (selectedStrategic) {
          const hit = (company.referenced_strategic_regions || []).some((r) => r.key === selectedStrategic);
          if (!hit) return false;
        }
        if (selectedBuildings.size > 0) {
          if (!companyMatchesBuildingFilter(company, selectedBuildings, includeIndustryCharter)) {
            return false;
          }
        }
        if (selectedRecentVer) {
          const updates = getCompanyRecentUpdates(company);
          if (!updates.some((u) => u.version === selectedRecentVer)) return false;
        }
        if (needle) {
          const name = entityText(i18n, company, "name", company.key);
          const bNames = [
            ...(company.building_types || []),
            ...(company.extension_building_types || []),
          ].map((r) => {
            const bk = extractEconomyRefKey(r);
            const rec = buildingByKey.get(bk);
            return rec ? entityText(i18n, rec, "name", bk) : bk;
          });
          const pgNames = (company.possible_prestige_goods || []).map((r) => {
            const pk = extractEconomyRefKey(r);
            const rec = prestigeByKey.get(pk);
            return rec ? entityText(i18n, rec, "name", pk) : pk;
          });
          const blob = [name, company.key, ...bNames, ...pgNames].join("\n").toLocaleLowerCase();
          if (!blob.includes(needle)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        localizedCompare(entityText(i18n, a, "name", a.key), entityText(i18n, b, "name", b.key), locale),
      );
  }, [
    selectedKey,
    companies,
    modKinds,
    route.siteId,
    selectedKinds,
    selectedCategories,
    selectedPrestige,
    restrictionFilter,
    unincorporatedOnly,
    crossStrategicOnly,
    selectedDlcs,
    selectedStrategic,
    selectedBuildings,
    includeIndustryCharter,
    selectedRecentVer,
    searchQuery,
    stateByKey,
    buildingByKey,
    prestigeByKey,
    i18n,
    locale,
  ]);

  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const boardLabel = t("nav.company", "Companies");
    if (activeCompany) {
      const name = entityText(i18n, activeCompany, "name", activeCompany.key);
      document.title = `${name} - ${boardLabel} - ${siteName}`;
    } else {
      document.title = `${boardLabel} - ${siteName}`;
    }
  }, [manifest, locale, activeCompany, i18n, t, isEn]);

  const handleLinkClick = (e: React.MouseEvent, targetPath: string, query?: Record<string, string>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(targetPath, query ? { query } : undefined);
  };

  const toggleSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, val: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(val)) next.delete(val);
      else next.add(val);
      return next;
    });
  };

  const kindLabel = (kind: string) => {
    const opt = COMPANY_KIND_OPTIONS.find((o) => o.key === kind);
    return opt ? (pickBilingualText(locale, opt.zh, opt.en)) : kind;
  };

  const categoryLabel = (cat: string) => {
    const opt = COMPANY_CATEGORY_OPTIONS.find((o) => o.key === cat);
    return t(`enum.companyCategory.${cat}`, opt ? (pickBilingualText(locale, opt.zh, opt.en)) : cat);
  };

  const dlcLabel = (dlcKey: string) => {
    const opt = COMPANY_DLC_BY_KEY.get(dlcKey);
    if (!opt) return dlcKey;
    return pickBilingualText(locale, opt.zh, opt.en);
  };

  const renderBuildingPills = (refs?: Array<{ key: string; loc?: Record<string, string | undefined> } | string>) => {
    const list = (refs || []).map((r) => extractEconomyRefKey(r)).filter(Boolean);
    if (list.length === 0) return null;
    return (
      <div className="v2-pill-flow">
        {list.map((bKey) => {
          const b = buildingByKey.get(bKey);
          const label = b ? entityText(i18n, b, "name", bKey) : bKey;
          const bIcon = buildingIconUrls(b, route.siteId, bKey);
          return (
            <EntityPill
              key={bKey}
              label={label}
              colorGroup={3}
              iconSrc={bIcon.src}
              iconFallbackSrc={bIcon.fallback}
              href={buildHref(`/building/${encodeURIComponent(bKey)}`)}
              onClick={(e) => handleLinkClick(e, `/building/${encodeURIComponent(bKey)}`)}
            />
          );
        })}
      </div>
    );
  };

  const renderPrestigePills = (refs?: Array<{ key: string; loc?: Record<string, string | undefined> } | string>) => {
    const list = (refs || []).map((r) => extractEconomyRefKey(r)).filter(Boolean);
    if (list.length === 0) return null;
    return (
      <div className="v2-pill-flow">
        {list.map((pKey) => {
          const pg = prestigeByKey.get(pKey);
          const label = pg ? entityText(i18n, pg, "name", pKey) : pKey;
          const pgIcon = prestigeGoodIconUrls(pg || pKey, route.siteId, pg?.base_good_key);
          return (
            <EntityPill
              key={pKey}
              label={label}
              colorGroup={3}
              iconSrc={pgIcon.src}
              iconFallbackSrc={pgIcon.fallback}
              href={buildHref(`/goods/prestige/${encodeURIComponent(pKey)}`)}
              onClick={(e) => handleLinkClick(e, `/goods/prestige/${encodeURIComponent(pKey)}`)}
            />
          );
        })}
      </div>
    );
  };

  const renderProsperityList = (mods: ModifierEntry[]) => {
    if (mods.length === 0) {
      return <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>{t("ui.none", "None")}</span>;
    }
    return (
      <ul className="v2-econ-mod-list">
        {mods.map((m, idx) => {
          const label = entityText(i18n, m, "name", m.key);
          const val = formatEconomyModifierValue(m, i18n);
          const tone = resolveEconomyModifierTone(m);
          return (
            <li key={`${m.key}:${idx}`} className="v2-econ-mod-item">
              <span className="v2-econ-mod-name" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span>{label}</span>
                <button
                  type="button"
                  className="v2-icon-btn"
                  style={{ width: 20, height: 20 }}
                  title={t("v2.modifiers.traceSource", "Trace all sources of this modifier")}
                  aria-label={t("v2.modifiers.traceSource", "Trace all sources of this modifier")}
                  onClick={() => navigate(`/modifiers/${encodeURIComponent(m.key)}`)}
                >
                  <LucideIcon name="search" size={11} />
                </button>
              </span>
              <span className={`v2-econ-mod-val is-${tone}`}>{val}</span>
            </li>
          );
        })}
      </ul>
    );
  };

  // ==========================================================================
  // Detail View (/company/:key)
  // ==========================================================================
  if (selectedKey) {
    if (loading && !activeCompany) {
      return (
        <div className="v2-econ-shell">
          <div className="v2-card">
            <p className="v2-muted" style={{ margin: 0 }}>
              {tLocale(locale, "v2.ui.a55bea15", "Loading company data…")}
            </p>
          </div>
        </div>
      );
    }

    if (!activeCompany) {
      return (
        <div className="v2-econ-shell">
          <div className="v2-card">
            <p className="v2-muted" style={{ margin: "0 0 12px" }}>
              {tLocale(locale, "v2.ui.9d2bc9c9", "Company not found: {v0}", { v0: selectedKey })}
            </p>
            <a
              className="v2-econ-action-link is-secondary"
              href={buildHref("/company")}
              onClick={(e) => handleLinkClick(e, "/company")}
            >
              <LucideIcon name="arrow-left" size={15} />
              <span>{tLocale(locale, "v2.ui.2b058883", "Back to Companies")}</span>
            </a>
          </div>
        </div>
      );
    }

    const coName = entityText(i18n, activeCompany, "name", activeCompany.key);
    const kindKey = getCompanyKindKey(activeCompany);
    const catKey = getCompanyOwnershipCategoryKey(activeCompany);
    const dlcKey = getCompanyDlcKey(activeCompany);
    const dlcOpt = COMPANY_DLC_BY_KEY.get(dlcKey);
    const coMod = normalizeModChange(activeCompany, route.siteId);
    const needsIncorp = companyRequiresIncorporation(activeCompany);
    const prosperityMods = getCompanyProsperityModifiers(activeCompany);
    const recentUpdates = getCompanyRecentUpdates(activeCompany);
    const scriptSections = buildCompanyScriptSections(activeCompany, locale);

    const locationRes = resolveCompanyLocationStates(activeCompany, {
      stateRegions,
      stateByKey,
      strategicByKey,
      geographicByKey,
    });
    const showMiniMap = Boolean(manifest.modules.showMap && locationRes.enabled);

    const reqTechKeys = new Set((activeCompany.required_technologies || []).map(extractEconomyRefKey));
    const extraAiTechs = (activeCompany.ai_will_do_technologies || [])
      .map(extractEconomyRefKey)
      .filter((tk) => tk && !reqTechKeys.has(tk));

    const renderTechPills = (keys: string[]) => (
      <div className="v2-pill-flow">
        {keys.map((tk) => {
          const tech = techByKey.get(tk);
          const label = tech ? entityText(i18n, tech, "name", tk) : tk;
          return (
            <EntityPill
              key={tk}
              label={label}
              colorGroup={7}
              iconSrc={entityIconUrl(tech?.icon, "technologies", tk)}
              href={buildHref(`/technology/${encodeURIComponent(tk)}`)}
              onClick={(e) => handleLinkClick(e, `/technology/${encodeURIComponent(tk)}`)}
            />
          );
        })}
      </div>
    );

    const renderStatePills = (refs?: Array<{ key: string; loc?: Record<string, string | undefined> }>) => {
      const list = (refs || []).filter((r) => r?.key);
      if (list.length === 0) return null;
      return (
        <div className="v2-pill-flow">
          {list.map((ref) => {
            const st = stateByKey.get(ref.key);
            const label = st ? entityText(i18n, st, "name", ref.key) : entityText(i18n, ref, "name", ref.key);
            return (
              <EntityPill
                key={ref.key}
                label={label}
                colorGroup={2}
                iconSrc="/assets/concept-icons/state.png"
                href={buildHref(`/state-region/${encodeURIComponent(ref.key)}`)}
                onClick={(e) => handleLinkClick(e, `/state-region/${encodeURIComponent(ref.key)}`)}
              />
            );
          })}
        </div>
      );
    };

    const renderRecentDiffEntry = (entry: CompanyRecentUpdateEntry, idx: number) => {
      const from = entry.from || "";
      const ver = entry.version || "";
      const before = entry.before || {};
      const fields = entry.fields || [];
      return (
        <article key={`${ver}:${idx}`} className="v2-company-diff-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <strong>
              {from && ver ? `${from} → ${ver}` : ver || (tLocale(locale, "v2.ui.3a680532", "Recent Update"))}
            </strong>
            <span className="v2-tag is-accent">
              {entry.kind === "added" ? (tLocale(locale, "board.company.diffAdded", "Added")) : (tLocale(locale, "v2.ui.064b1dc6", "Adjusted"))}
            </span>
          </div>
          {entry.kind === "added" ? (
            <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
              {tLocale(locale, "v2.ui.49bc4eb7", "Added in version {v0}.", { v0: ver || "latest", v1: ver || "近期" })}
            </p>
          ) : (
            <>
              {fields.length > 0 ? (
                <div className="v2-company-diff-line">
                  <span className="v2-muted">{tLocale(locale, "v2.ui.a9a29727", "Changed fields:")}</span>
                  {fields.map((f) => (
                    <span key={f} className="v2-econ-meta-pill">
                      {f}
                    </span>
                  ))}
                </div>
              ) : null}
              {Array.isArray(before.building_types) ? (
                <div className="v2-company-diff-line">
                  <span className="v2-company-diff-tag is-removed">
                    {tLocale(locale, "v2.ui.4656ac31", "Prev Primary")}
                  </span>
                  {renderBuildingPills(before.building_types as Array<{ key: string } | string>)}
                </div>
              ) : null}
              {Array.isArray(before.extension_building_types) ? (
                <div className="v2-company-diff-line">
                  <span className="v2-company-diff-tag is-removed">
                    {tLocale(locale, "v2.ui.42d8e0d2", "Prev Extension")}
                  </span>
                  {renderBuildingPills(before.extension_building_types as Array<{ key: string } | string>)}
                </div>
              ) : null}
            </>
          )}
        </article>
      );
    };

    return (
      <div className="v2-econ-shell">
        <div className="v2-econ-topbar">
          <a
            className="v2-econ-action-link is-secondary"
            href={buildHref("/company")}
            onClick={(e) => handleLinkClick(e, "/company")}
          >
            <LucideIcon name="arrow-left" size={15} />
            <span>{tLocale(locale, "v2.ui.bff60ab0", "All Companies")}</span>
          </a>
          <nav className="v2-econ-crumbs" aria-label={tLocale(locale, "v2.ui.84875c27", "Breadcrumb")}>
            <a href={buildHref("/company")} onClick={(e) => handleLinkClick(e, "/company")}>
              {t("nav.company", "Companies")}
            </a>
            <span aria-hidden="true">/</span>
            <span>{coName}</span>
          </nav>
        </div>

        {/* Layer 1: Hero Summary (Strict 26px metadata pills) */}
        <section className="v2-econ-hero">
          <div className="v2-econ-hero-main">
            <EconomyImg
              className="v2-econ-hero-icon"
              icon={companyIconUrls(activeCompany, route.siteId)}
            />
            <div className="v2-econ-hero-titles">
              <div className="v2-econ-hero-title-line">
                <h1>{coName}</h1>
                <span className="v2-econ-hero-key">{activeCompany.key}</span>
              </div>
              <div className="v2-econ-meta-row">
                <span className={`v2-econ-meta-pill ${kindKey === "easter_egg" ? "is-special" : ""}`}>
                  {kindLabel(kindKey)}
                </span>
                <span className="v2-econ-meta-pill">{categoryLabel(catKey)}</span>
                <span className="v2-econ-meta-pill">
                  {dlcOpt?.icon ? <EconomyImg icon={dlcIconUrl(dlcOpt.icon)} /> : null}
                  <span>{dlcLabel(dlcKey)}</span>
                </span>
                {!needsIncorp ? (
                  <span className="v2-econ-meta-pill is-positive">
                    {t("board.company.filterUnincorporated", "No incorporation required")}
                  </span>
                ) : null}
                {coMod ? (
                  <span className="v2-tag is-vc">
                    {coMod.source} {coMod.kind === "added" ? (tLocale(locale, "v2.ui.7bbf0212", "New")) : (tLocale(locale, "v2.ui.064b1dc6", "Adjusted"))}
                  </span>
                ) : null}
                {recentUpdates.length > 0 ? (
                  <span className="v2-econ-meta-pill is-accent">
                    {recentUpdates[0].version
                      ? `${recentUpdates[0].version} ${tLocale(locale, "v2.ui.d827206f", "Updated")}`
                      : tLocale(locale, "v2.ui.42747920", "Recently Updated")}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          <div className="v2-econ-hero-actions">
            {isRouteSupportedBySite(manifest, "/company/composer") ? (() => {
              const compQuery = { c: activeCompany.key };
              return (
                <a
                  className="v2-econ-action-link"
                  href={buildHref("/company/composer", { query: compQuery })}
                  onClick={(e) => handleLinkClick(e, "/company/composer", compQuery)}
                >
                  <LucideIcon name="combine" size={15} />
                  <span>{tLocale(locale, "v2.ui.eabc3464", "Open in Composer")}</span>
                </a>
              );
            })() : null}
            {isRouteSupportedBySite(manifest, "/company/solver") ? (() => {
              const fixedKeys = (activeCompany.building_types || [])
                .map((item) => (typeof item === "string" ? item : item?.key || ""))
                .filter(Boolean);
              const solverQuery: Record<string, string> = { req: activeCompany.key };
              if (fixedKeys.length > 0) solverQuery.b = fixedKeys.join(",");
              return (
                <a
                  className="v2-econ-action-link is-secondary"
                  href={buildHref("/company/solver", { query: solverQuery })}
                  onClick={(e) => handleLinkClick(e, "/company/solver", solverQuery)}
                >
                  <LucideIcon name="workflow" size={15} />
                  <span>{tLocale(locale, "v2.ui.7bf12d06", "Pin in Company Solver")}</span>
                </a>
              );
            })() : null}
          </div>
        </section>

        {/* Layer 1/2: Operations (Primary / Extension Buildings, Prestige Goods, Prosperity Bonus) */}
        <section className="v2-econ-section">
          <div className="v2-econ-section-head">
            <h2>
              <LucideIcon name="briefcase" size={18} />
              <span>{t("board.company.operation", "Operations & Prosperity")}</span>
            </h2>
          </div>

          <div className="v2-company-kv-list">
            <div className="v2-company-kv-row">
              <span className="v2-company-kv-label">
                {t("board.company.primaryBuildings", "Primary Buildings")}
              </span>
              {renderBuildingPills(activeCompany.building_types) || (
                <span className="v2-muted">{t("ui.none", "None")}</span>
              )}
            </div>

            {activeCompany.extension_building_types?.length ? (
              <div className="v2-company-kv-row">
                <span className="v2-company-kv-label">
                  {t("board.company.expansionBuildings", "Extension Buildings")}
                </span>
                {renderBuildingPills(activeCompany.extension_building_types)}
              </div>
            ) : null}

            {activeCompany.possible_prestige_goods?.length ? (
              <div className="v2-company-kv-row">
                <span className="v2-company-kv-label">
                  {t("board.company.prestigeGoods", "Prestige Goods")}
                </span>
                {renderPrestigePills(activeCompany.possible_prestige_goods)}
              </div>
            ) : null}

            {!showMiniMap ? (
              <div className="v2-company-kv-row">
                <span className="v2-company-kv-label">
                  {t("board.company.prosperityEffect", "Prosperity Bonus")}
                </span>
                {renderProsperityList(prosperityMods)}
              </div>
            ) : null}
          </div>
        </section>

        {/* Layer 2: Base Attributes & Geographic Scope + Pure Vector Mini-Map */}
        <div className={`v2-company-detail-grid ${showMiniMap ? "" : "is-single"}`}>
          <section className="v2-econ-section">
            <div className="v2-econ-section-head">
              <h2>
                <LucideIcon name="globe" size={18} />
                <span>{t("board.company.base", "Attributes & Geographic Scope")}</span>
              </h2>
            </div>

            <div className="v2-company-kv-list">
              {showMiniMap ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {t("board.company.prosperityEffect", "Prosperity Bonus")}
                  </span>
                  {renderProsperityList(prosperityMods)}
                </div>
              ) : null}
              {activeCompany.referenced_countries?.length ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {t("board.company.relatedCountries", "Countries")}
                  </span>
                  <div className="v2-pill-flow">
                    {activeCompany.referenced_countries.map((ref) => {
                      const tag = ref.tag || ref.key || "";
                      if (!tag) return null;
                      const country = countryByTag.get(tag);
                      const label = country
                        ? entityText(i18n, country, "name", tag)
                        : entityText(i18n, ref, "name", tag);
                      return (
                        <EntityPill
                          key={tag}
                          tagPrefix={tag}
                          label={label}
                          colorGroup={1}
                          href={buildHref(`/country/${encodeURIComponent(tag)}`)}
                          onClick={(e) => handleLinkClick(e, `/country/${encodeURIComponent(tag)}`)}
                        />
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {activeCompany.referenced_cultures?.length ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {t("board.company.relatedCultures", "Cultures")}
                  </span>
                  <div className="v2-pill-flow">
                    {activeCompany.referenced_cultures.map((ref) => {
                      const c = cultureByKey.get(ref.key);
                      const label = c ? entityText(i18n, c, "name", ref.key) : entityText(i18n, ref, "name", ref.key);
                      return (
                        <EntityPill
                          key={ref.key}
                          label={label}
                          colorGroup={10}
                          iconSrc="/assets/concept-icons/state_homelands.png"
                          href={buildHref(`/culture/${encodeURIComponent(ref.key)}`)}
                          onClick={(e) => handleLinkClick(e, `/culture/${encodeURIComponent(ref.key)}`)}
                        />
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {reqTechKeys.size > 0 ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {t("board.company.requiredTechnologies", "Required Tech")}
                  </span>
                  {renderTechPills([...reqTechKeys])}
                </div>
              ) : null}

              {extraAiTechs.length > 0 ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {t("board.company.aiWillDoTechnologies", "AI Target Tech")}
                  </span>
                  {renderTechPills(extraAiTechs)}
                </div>
              ) : null}

              {activeCompany.preferred_headquarters?.length ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {t("board.company.headquarters", "Preferred HQ")}
                  </span>
                  {renderStatePills(activeCompany.preferred_headquarters)}
                </div>
              ) : null}

              {activeCompany.referenced_strategic_regions?.length ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {t("board.company.strategicRegions", "Strategic Regions")}
                  </span>
                  <div className="v2-pill-flow">
                    {activeCompany.referenced_strategic_regions.map((ref) => {
                      const sr = strategicByKey.get(ref.key);
                      const label = sr
                        ? entityText(i18n, sr, "name", ref.key)
                        : entityText(i18n, ref, "name", ref.key);
                      return (
                        <EntityPill
                          key={ref.key}
                          label={label}
                          colorGroup={2}
                          iconSrc="/assets/concept-icons/active_interest.png"
                          href={buildHref("/region", { query: { sr: ref.key } })}
                          onClick={(e) => handleLinkClick(e, "/region", { sr: ref.key })}
                        />
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {activeCompany.referenced_geographic_regions?.length ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {t("board.company.geographicRegions", "Geographic Regions")}
                  </span>
                  <div className="v2-pill-flow">
                    {activeCompany.referenced_geographic_regions.map((ref) => {
                      const gr = geographicByKey.get(ref.key);
                      const label = gr
                        ? entityText(i18n, gr, "name", ref.key)
                        : entityText(i18n, ref, "name", ref.key);
                      return (
                        <EntityPill
                          key={ref.key}
                          label={label}
                          colorGroup={2}
                          iconSrc="/assets/concept-icons/maplist_btn.png"
                          href={buildHref("/region")}
                          onClick={(e) => handleLinkClick(e, "/region")}
                        />
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {activeCompany.referenced_state_regions?.length ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {t("board.company.stateRegions", "State Regions")}
                  </span>
                  {renderStatePills(activeCompany.referenced_state_regions)}
                </div>
              ) : null}
            </div>
          </section>

          {showMiniMap ? (
            <section className="v2-econ-section">
              <CompanyLocationMiniMap
                hqKeys={locationRes.hqKeys}
                eligibleKeys={locationRes.eligibleKeys}
                allKeys={locationRes.allKeys}
                stateByKey={stateByKey}
                companyName={coName}
              />
            </section>
          ) : null}
        </div>

        {/* Layer 2: Historical Executives / Related Characters */}
        {(() => {
          const execKeys = characterRefs?.byCompany?.[activeCompany.key] || [];
          const execs = execKeys
            .map((k) => characterByKey.get(k))
            .filter((ch): ch is NonNullable<typeof ch> => Boolean(ch));
          if (execs.length === 0) return null;
          return (
            <section className="v2-econ-section">
              <div className="v2-econ-section-head">
                <h2>
                  <LucideIcon name="users" size={18} />
                  <span>
                    {t("board.company.historicalExecutives", "Historical Executives")} (
                    {execs.length})
                  </span>
                </h2>
              </div>
              <div className="v2-pill-flow">
                {execs.map((ch) => {
                  const chName = entityText(i18n, ch, "name", ch.key);
                  const target = `/character/${encodeURIComponent(ch.key)}`;
                  return (
                    <EntityPill
                      key={ch.key}
                      colorGroup={9}
                      iconSrc="/assets/concept-icons/character.png"
                      label={chName}
                      interactive={canNavCharacter}
                      href={canNavCharacter ? buildHref(target) : undefined}
                      onClick={canNavCharacter ? () => navigate(target) : undefined}
                      tooltipTitle={chName}
                      tooltipContent={<code className="v2-mono">{ch.key}</code>}
                    />
                  );
                })}
              </div>
            </section>
          );
        })()}

        {/* Layer 2/3: Conditions Interpreter (frameless wrapper so PdxScriptCard is a single card layer) */}
        {scriptSections.length > 0 ? (
          <section className="v2-econ-block">
            <div className="v2-econ-section-head">
              <h2>
                <LucideIcon name="file-code-2" size={18} />
                <span>{t("board.company.interpretedConditions", "Conditions & Triggers")}</span>
              </h2>
            </div>
            <div className="v2-script-inline-body">
              <PdxScriptCard
                sections={scriptSections}
                scope="country"
                selfEntityKey={activeCompany.key}
                inline={true}
              />
            </div>
          </section>
        ) : null}

        {/* Layer 3: Recent Update Diff */}
        {recentUpdates.length > 0 ? (
          <details className="v2-econ-footnote">
            <summary>
              {t("board.company.recentUpdateDiffHeading", "Recent Update Diff")} (
              {recentUpdates.length})
            </summary>
            <div className="v2-company-diff-stack" style={{ marginTop: 10 }}>
              {recentUpdates.map(renderRecentDiffEntry)}
            </div>
          </details>
        ) : null}

        {/* Layer 3: Source Verification */}
        <details className="v2-econ-footnote">
          <summary>
            {t("board.economy.sourceData", "Source Definition Metadata")}
          </summary>
          <dl className="v2-econ-facts" style={{ marginTop: 10 }}>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.internalKey", "Internal Key")}</dt>
              <dd>{activeCompany.key}</dd>
            </div>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.sourceFile", "Source File")}</dt>
              <dd>{activeCompany.source_file || t("ui.none", "None")}</dd>
            </div>
          </dl>
        </details>
      </div>
    );
  }

  // ==========================================================================
  // Overview Board (/company)
  // ==========================================================================
  const activeFilterCount =
    selectedKinds.size +
    selectedCategories.size +
    (selectedPrestige !== "all" ? 1 : 0) +
    (restrictionFilter !== "all" ? 1 : 0) +
    (unincorporatedOnly ? 1 : 0) +
    (crossStrategicOnly ? 1 : 0) +
    selectedDlcs.size +
    (selectedStrategic ? 1 : 0) +
    (selectedRecentVer ? 1 : 0) +
    modKinds.size;

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedKinds(new Set());
    setSelectedCategories(new Set());
    setSelectedPrestige("all");
    setRestrictionFilter("all");
    setUnincorporatedOnly(false);
    setCrossStrategicOnly(false);
    setSelectedDlcs(new Set());
    setSelectedStrategic("");
    setSelectedBuildings(new Set());
    setIncludeIndustryCharter(false);
    setSelectedRecentVer("");
    setModKinds(new Set());
  };

  return (
    <div className="v2-econ-shell">
      <header className="v2-econ-head">
        <div>
          <h1>{t("nav.company", "Companies")}</h1>
          <p>
            {tLocale(locale, "v2.ui.0870a6a9", "Filter companies by buildings, prestige goods, ownership category, DLC, and founding rules; inspect vector location maps and full script triggers.")}
          </p>
        </div>
        <div className="v2-econ-hero-actions">
          {isRouteSupportedBySite(manifest, "/company/solver") ? (
            <a
              className="v2-econ-action-link is-secondary"
              href={buildHref("/company/solver")}
              onClick={(e) => handleLinkClick(e, "/company/solver")}
            >
              <LucideIcon name="workflow" size={15} />
              <span>{t("board.company.solverEntry", "Company Solver")}</span>
            </a>
          ) : null}
          {isRouteSupportedBySite(manifest, "/company/composer") ? (
            <a
              className="v2-econ-action-link is-secondary"
              href={buildHref("/company/composer")}
              onClick={(e) => handleLinkClick(e, "/company/composer")}
            >
              <LucideIcon name="combine" size={15} />
              <span>{t("board.company.composer.entry", "Company Composer")}</span>
            </a>
          ) : null}
        </div>
      </header>

      <div className="v2-econ-toolbar">
        <div className="v2-econ-search-wrap">
          <span className="v2-econ-search-icon">
            <LucideIcon name="search" size={15} />
          </span>
          <input
            type="search"
            className="v2-econ-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tLocale(locale, "v2.ui.d9f0c9d9", "Search company, building, or prestige good…")}
            aria-label={tLocale(locale, "v2.ui.f16d77d3", "Search companies")}
          />
          {searchQuery ? (
            <button type="button" className="v2-econ-search-clear" onClick={() => setSearchQuery("")}>
              <LucideIcon name="x" size={14} />
            </button>
          ) : null}
        </div>

        <div className="v2-econ-seg" role="group" aria-label={t("board.company.viewMode", "View Mode")}>
          {(
            [
              ["detailed", t("board.company.modeDetailed", "Detailed")],
              ["compact", t("board.company.modeCompact", "Compact")],
              ["wall", t("board.company.modeWall", "Wall")],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              className={`v2-econ-seg-btn ${viewMode === m ? "is-active" : ""}`}
              aria-pressed={viewMode === m}
              onClick={() => setViewMode(m)}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          data-company-building-filter-toggle
          className={`v2-econ-chip ${buildingFilterOpen || selectedBuildings.size > 0 || includeIndustryCharter ? "is-active" : ""}`}
          style={{ height: 36, padding: "0 12px" }}
          aria-expanded={buildingFilterOpen}
          onClick={() => setBuildingFilterOpen((v) => !v)}
        >
          <LucideIcon name="building-2" size={14} />
          <span>{tLocale(locale, "v2.ui.e7812af6", "Filter by building")}</span>
          {selectedBuildings.size > 0 ? (
            <span className="v2-econ-seg-count tnum">({selectedBuildings.size})</span>
          ) : null}
        </button>

        <button
          type="button"
          data-company-filter-toggle
          className={`v2-econ-chip ${filtersOpen || activeFilterCount > 0 ? "is-active" : ""}`}
          style={{ height: 36, padding: "0 12px" }}
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((v) => !v)}
        >
          <LucideIcon name="sliders-horizontal" size={14} />
          <span>
            {filtersOpen
              ? t("board.company.collapseFilters", "Hide Filters")
              : t("board.company.expandFilters", "Filters")}
          </span>
          {activeFilterCount > 0 ? <span className="v2-econ-seg-count">({activeFilterCount})</span> : null}
        </button>

        {activeFilterCount > 0 || selectedBuildings.size > 0 || includeIndustryCharter || searchQuery ? (
          <button
            type="button"
            className="v2-econ-chip"
            style={{ height: 36 }}
            onClick={resetFilters}
          >
            {tLocale(locale, "board.stateStatistics.reset", "Reset")}
          </button>
        ) : null}

        <strong className="v2-econ-count">
          {tLocale(locale, "v2.ui.932f43f4", "{v0} / {v1}", { v0: formatNumber(filteredCompanies.length, locale, 0), v1: formatNumber(companies.length, locale, 0) })}
        </strong>
      </div>

      {/* Grouped Building Icon Filter Panel */}
      {buildingFilterOpen ? (
        <CompanyBuildingFilterPanel
          groups={companyBuildingGroups}
          selectedBuildings={selectedBuildings}
          includeIndustryCharter={includeIndustryCharter}
          buildingByKey={buildingByKey}
          siteId={route.siteId}
          i18n={i18n}
          locale={locale}
          t={t}
          onToggleBuilding={(bKey) => toggleSet(setSelectedBuildings, bKey)}
          onToggleIndustryCharter={() => setIncludeIndustryCharter((v) => !v)}
          onClearBuildings={() => setSelectedBuildings(new Set())}
        />
      ) : selectedBuildingOrderedKeys.length > 0 ? (
        <div
          className="v2-co-bld-selected-strip"
          style={{ borderTop: 0, paddingTop: 0 }}
          aria-label={pickBilingualText(locale, "已选建筑", "Selected buildings")}
        >
          {selectedBuildingOrderedKeys.map((bKey) => {
            const rec = buildingByKey.get(bKey);
            const label = rec ? entityText(i18n, rec, "name", bKey) : bKey;
            const removeLabel = pickBilingualText(locale, `取消筛选：${label}`, `Remove filter: ${label}`);
            return (
              <button
                key={bKey}
                type="button"
                className="v2-co-bld-selected-pill"
                title={removeLabel}
                aria-label={removeLabel}
                onClick={() => toggleSet(setSelectedBuildings, bKey)}
              >
                <EconomyImg icon={buildingIconUrls(rec, route.siteId, bKey)} />
                <span>{label}</span>
                <LucideIcon name="x" size={12} />
              </button>
            );
          })}
          {includeIndustryCharter ? (
            <span className="v2-econ-meta-pill is-accent">
              {t(
                "board.company.includeIndustryCharter",
                pickBilingualText(locale, "包含产业特许", "Include industry charters"),
              )}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Collapsible Multi-Dimensional Filter Panel */}
      {filtersOpen ? (
        <div className="v2-econ-filter-bar" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px" }}>
            <div className="v2-econ-filter-group">
              <span className="v2-econ-filter-label">{t("board.company.type", "Type")}</span>
              {COMPANY_KIND_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className="v2-econ-chip"
                  aria-pressed={selectedKinds.has(opt.key)}
                  onClick={() => toggleSet(setSelectedKinds, opt.key)}
                >
                  {pickBilingualText(locale, opt.zh, opt.en)}
                </button>
              ))}
            </div>

            <div className="v2-econ-filter-group">
              <span className="v2-econ-filter-label">{t("board.company.category", "Ownership")}</span>
              {COMPANY_CATEGORY_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className="v2-econ-chip"
                  aria-pressed={selectedCategories.has(opt.key)}
                  onClick={() => toggleSet(setSelectedCategories, opt.key)}
                >
                  {categoryLabel(opt.key)}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px" }}>
            <div className="v2-econ-filter-group">
              <span className="v2-econ-filter-label">{t("board.company.prestigeGoods", "Prestige")}</span>
              <button
                type="button"
                className="v2-econ-chip"
                aria-pressed={selectedPrestige === "all"}
                onClick={() => setSelectedPrestige("all")}
              >
                {tLocale(locale, "ui.all", "All")}
              </button>
              {COMPANY_PRESTIGE_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className="v2-econ-chip"
                  aria-pressed={selectedPrestige === opt.key}
                  onClick={() => setSelectedPrestige(selectedPrestige === opt.key ? "all" : opt.key)}
                >
                  {pickBilingualText(locale, opt.zh, opt.en)}
                </button>
              ))}
            </div>

            <div className="v2-econ-filter-group">
              <span className="v2-econ-filter-label">{t("board.company.conditionsFilter", "Restrictions")}</span>
              <button
                type="button"
                className="v2-econ-chip"
                aria-pressed={restrictionFilter === "restricted"}
                onClick={() =>
                  setRestrictionFilter((prev) => (prev === "restricted" ? "all" : "restricted"))
                }
              >
                {t("board.company.filterRestricted", "Culture/Country Restricted")}
              </button>
              <button
                type="button"
                className="v2-econ-chip"
                aria-pressed={restrictionFilter === "unrestricted"}
                onClick={() =>
                  setRestrictionFilter((prev) => (prev === "unrestricted" ? "all" : "unrestricted"))
                }
              >
                {t("board.company.filterUnrestricted", "Unrestricted")}
              </button>
              <button
                type="button"
                className="v2-econ-chip"
                aria-pressed={unincorporatedOnly}
                onClick={() => setUnincorporatedOnly((v) => !v)}
              >
                {t("board.company.filterUnincorporated", "No Incorporation")}
              </button>
              <button
                type="button"
                className="v2-econ-chip"
                aria-pressed={crossStrategicOnly}
                onClick={() => setCrossStrategicOnly((v) => !v)}
              >
                {tLocale(locale, "v2.ui.b8acd992", "Multi-Region")}
              </button>
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 14px", alignItems: "center" }}>
            <select
              className="v2-econ-select"
              value={selectedStrategic}
              onChange={(e) => setSelectedStrategic(e.target.value)}
              aria-label={tLocale(locale, "v2.ui.0be25ab6", "Filter by strategic region")}
            >
              <option value="">{tLocale(locale, "v2.ui.8fb6c900", "All Strategic Regions")}</option>
              {strategicOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>

            {availableRecentVersions.length > 0 ? (
              <select
                className="v2-econ-select"
                value={selectedRecentVer}
                onChange={(e) => setSelectedRecentVer(e.target.value)}
                aria-label={tLocale(locale, "v2.ui.a6bb4bf6", "Recent update version")}
              >
                <option value="">{tLocale(locale, "v2.ui.392dc9ec", "All Versions")}</option>
                {availableRecentVersions.map(([ver, cnt]) => (
                  <option key={ver} value={ver}>
                    {ver} ({cnt})
                  </option>
                ))}
              </select>
            ) : null}

            {hasModChanges ? (
              <div className="v2-econ-filter-group">
                <button
                  type="button"
                  className="v2-econ-chip"
                  aria-pressed={modKinds.has("added")}
                  onClick={() => toggleSet(setModKinds, "added")}
                >
                  {t("filter.vcAdded", "Mod Added")}
                </button>
                <button
                  type="button"
                  className="v2-econ-chip"
                  aria-pressed={modKinds.has("adjusted")}
                  onClick={() => toggleSet(setModKinds, "adjusted")}
                >
                  {t("filter.vcAdjusted", "Mod Adjusted")}
                </button>
              </div>
            ) : null}
          </div>

          {availableDlcs.length > 1 ? (
            <div className="v2-econ-filter-group">
              <span className="v2-econ-filter-label">{t("board.company.dlc", "DLC")}</span>
              {availableDlcs.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className="v2-econ-chip"
                  aria-pressed={selectedDlcs.has(opt.key)}
                  onClick={() => toggleSet(setSelectedDlcs, opt.key)}
                >
                  <EconomyImg icon={dlcIconUrl(opt.icon)} />
                  <span>{pickBilingualText(locale, opt.zh, opt.en)}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Result Views */}
      {loading && companies.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.370628e8", "Loading companies…")}
          </p>
        </div>
      ) : filteredCompanies.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {t("board.company.empty", "No matching companies.")}
          </p>
        </div>
      ) : viewMode === "wall" ? (
        <div className="v2-econ-wall-grid">
          {filteredCompanies.map((company) => {
            const name = entityText(i18n, company, "name", company.key);
            const mod = normalizeModChange(company, route.siteId);
            return (
              <a
                key={company.key}
                className="v2-econ-wall-card"
                href={buildHref(`/company/${encodeURIComponent(company.key)}`)}
                onClick={(e) => handleLinkClick(e, `/company/${encodeURIComponent(company.key)}`)}
              >
                <EconomyImg icon={companyIconUrls(company, route.siteId)} />
                <span className="v2-econ-wall-name">{name}</span>
                {mod ? <span className="v2-econ-wall-badge v2-tag is-accent">{mod.source}</span> : null}
              </a>
            );
          })}
        </div>
      ) : viewMode === "compact" ? (
        <div className="v2-company-grid-compact">
          {filteredCompanies.map((company) => {
            const name = entityText(i18n, company, "name", company.key);
            const mod = normalizeModChange(company, route.siteId);
            const pgs = (company.possible_prestige_goods || []).map(extractEconomyRefKey).filter(Boolean);
            return (
              <a
                key={company.key}
                className="v2-company-compact-row"
                href={buildHref(`/company/${encodeURIComponent(company.key)}`)}
                onClick={(e) => handleLinkClick(e, `/company/${encodeURIComponent(company.key)}`)}
              >
                <span className="v2-company-compact-left">
                  <EconomyImg icon={companyIconUrls(company, route.siteId)} />
                  <span className="v2-company-compact-name">{name}</span>
                  {mod ? <span className="v2-tag is-accent">{mod.source}</span> : null}
                </span>
                {pgs.length > 0 ? (
                  <span className="v2-company-compact-pg">
                    {pgs.slice(0, 3).map((pk) => {
                      const pg = prestigeByKey.get(pk);
                      return (
                        <EconomyImg
                          key={pk}
                          icon={prestigeGoodIconUrls(pg || pk, route.siteId, pg?.base_good_key)}
                        />
                      );
                    })}
                  </span>
                ) : null}
              </a>
            );
          })}
        </div>
      ) : (
        <div className="v2-company-grid-detailed">
          {filteredCompanies.map((company) => {
            const name = entityText(i18n, company, "name", company.key);
            const mod = normalizeModChange(company, route.siteId);
            const dlcKey = getCompanyDlcKey(company);
            const dlcOpt = COMPANY_DLC_BY_KEY.get(dlcKey);
            const kindKey = getCompanyKindKey(company);
            const prosperity = getCompanyProsperityModifiers(company);
            const href = buildHref(`/company/${encodeURIComponent(company.key)}`);
            return (
              <article key={company.key} className="v2-company-card">
                <div className="v2-company-card-head">
                  <a
                    className="v2-company-card-link"
                    href={href}
                    onClick={(e) => handleLinkClick(e, `/company/${encodeURIComponent(company.key)}`)}
                  >
                    <EconomyImg
                      className="v2-company-card-logo"
                      icon={companyIconUrls(company, route.siteId)}
                    />
                    <span className="v2-company-card-title">{name}</span>
                  </a>
                  {mod ? (
                    <span className="v2-tag is-accent">
                      {mod.source} {mod.kind === "added" ? (tLocale(locale, "v2.ui.7bbf0212", "New")) : (tLocale(locale, "v2.ui.064b1dc6", "Adjusted"))}
                    </span>
                  ) : null}
                  {dlcKey !== "base" && dlcOpt?.icon ? (
                    <EconomyImg
                      style={{ height: 18, width: "auto" }}
                      icon={dlcIconUrl(dlcOpt.icon)}
                      title={dlcLabel(dlcKey)}
                    />
                  ) : null}
                </div>

                {((company.building_types?.length || 0) > 0 ||
                  (company.extension_building_types?.length || 0) > 0) ? (
                  <div className="v2-pill-flow">
                    {(company.building_types || [])
                      .map((r) => extractEconomyRefKey(r))
                      .filter(Boolean)
                      .map((bKey) => {
                        const b = buildingByKey.get(bKey);
                        const label = b ? entityText(i18n, b, "name", bKey) : bKey;
                        return (
                          <EntityPill
                            key={`p:${bKey}`}
                            label={label}
                            colorGroup={3}
                            iconSrc={buildingIconUrls(b, route.siteId, bKey).src}
                            href={buildHref(`/building/${encodeURIComponent(bKey)}`)}
                            onClick={(e) => handleLinkClick(e, `/building/${encodeURIComponent(bKey)}`)}
                          />
                        );
                      })}
                    {(company.building_types?.length || 0) > 0 &&
                    (company.extension_building_types?.length || 0) > 0 ? (
                      <span
                        className="v2-company-bld-sep"
                        aria-hidden="true"
                        title={tLocale(locale, "v2.ui.8c54481b", "Extension Buildings")}
                      />
                    ) : null}
                    {(company.extension_building_types || [])
                      .map((r) => extractEconomyRefKey(r))
                      .filter(Boolean)
                      .map((bKey) => {
                        const b = buildingByKey.get(bKey);
                        const label = b ? entityText(i18n, b, "name", bKey) : bKey;
                        return (
                          <EntityPill
                            key={`e:${bKey}`}
                            label={label}
                            colorGroup={3}
                            className="v2-pill-ext"
                            iconSrc={buildingIconUrls(b, route.siteId, bKey).src}
                            href={buildHref(`/building/${encodeURIComponent(bKey)}`)}
                            onClick={(e) => handleLinkClick(e, `/building/${encodeURIComponent(bKey)}`)}
                          />
                        );
                      })}
                  </div>
                ) : null}

                {company.possible_prestige_goods?.length ? (
                  renderPrestigePills(company.possible_prestige_goods)
                ) : null}

                {prosperity.length > 0 ? (
                  <ul className="v2-econ-mod-list">
                    {prosperity.slice(0, 3).map((m, idx) => {
                      const label = entityText(i18n, m, "name", m.key);
                      const val = formatEconomyModifierValue(m, i18n);
                      const tone = resolveEconomyModifierTone(m);
                      return (
                        <li key={`${m.key}:${idx}`} className="v2-econ-mod-item">
                          <span className="v2-econ-mod-name">{label}</span>
                          <span className={`v2-econ-mod-val is-${tone}`}>{val}</span>
                        </li>
                      );
                    })}
                    {prosperity.length > 3 ? (
                      <li className="v2-econ-mod-item">
                        <span className="v2-muted" style={{ fontSize: 12.5 }}>
                          {tLocale(locale, "v2.ui.0c56442b", "+{v0} more modifiers", { v0: prosperity.length - 3 })}
                        </span>
                      </li>
                    ) : null}
                  </ul>
                ) : null}

                <div className="v2-econ-meta-row" style={{ marginTop: "auto" }}>
                  <span className={`v2-econ-meta-pill ${kindKey === "easter_egg" ? "is-special" : ""}`}>
                    {kindLabel(kindKey)}
                  </span>
                  <span className="v2-econ-meta-pill">
                    {categoryLabel(getCompanyOwnershipCategoryKey(company))}
                  </span>
                  {!companyRequiresIncorporation(company) ? (
                    <span className="v2-econ-meta-pill is-positive">
                      {t("board.company.filterUnincorporated", "No Incorporation")}
                    </span>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
