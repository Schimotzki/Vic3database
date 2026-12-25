import { isChineseLocale } from "@/core/locales-config";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { CharacterDetailView } from "@/components/character/CharacterDetailView";
import { CharacterTraitDetailView } from "@/components/character/CharacterTraitDetailView";
import { NamePoolSection } from "@/components/character/NamePoolSection";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import {
  CHARACTER_APPEARANCE_OPTIONS,
  CHARACTER_DEFAULT_PORTRAIT_URL,
  CHARACTER_ROLE_OPTIONS,
  CHARACTER_TRAIT_MODIFIER_SCOPES,
  CHARACTER_TRAIT_TIER_ROMAN,
  CHARACTER_TRAIT_TYPE_OPTIONS,
  DEFAULT_GALLERY_ROWS,
  DEFAULT_LIST_ROWS,
  GALLERY_ROW_OPTIONS,
  LIST_ROW_OPTIONS,
  buildCharacterSearchBlob,
  buildCharacterTraitChains,
  computeResponsiveGridPagination,
  filterAndSortCharacterTraits,
  filterAndSortCharacters,
  getCharacterDisplayName,
  getCharacterDlcInfo,
  getCharacterModChange,
  getCharacterOrderedCountryTags,
  getCharacterRoleLabel,
  getCharacterTimeWindowSummary,
  getCharacterTraitName,
  getCharacterTraitTypeLabel,
  parseCharacterRoute,
  resolveCharacterPortrait,
  resolveCharacterRoleIconUrl,
  resolveCharacterTraitIconUrl,
  type CharacterSortKey,
  type CharacterTraitSortKey,
  type CharacterViewMode,
} from "@/core/domain/character-engine";
import { getCountryDisplayName, interestGroupIconUrl } from "@/core/domain/country-engine";
import { resolveIdeologyIconUrl } from "@/core/domain/politics-engine";
import { mergeUnifiedEvents } from "@/core/domain/society-engine";
import { entityText, formatNumber, tLocale, pickBilingualText } from "@/core/i18n";
import { siteDisplayTitle } from "@/core/site-manifest";
import {
  isRaEasterEggCharacter,
  isRaEasterEggTrait,
  useSitePreferences,
} from "@/core/site-preferences";
import type { CharacterTraitRecord } from "@/core/types";
import "@/styles/character-board.css";

const GALLERY_ROWS_STORAGE_KEY = "vic3db.char.galleryRows";
const LIST_ROWS_STORAGE_KEY = "vic3db.char.listRows";

function readStoredRows(key: string, allowed: readonly number[], fallback: number): number {
  if (typeof window === "undefined") return fallback;
  try {
    const val = Number(window.localStorage.getItem(key));
    if (allowed.includes(val)) return val;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function toggleSetValue(prev: Set<string>, value: string): Set<string> {
  const next = new Set(prev);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

export function CharacterBoardPage() {
  const { route, manifest, locale, version, dataset, i18n, ensureChunks, navigate, switchVersion, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);

  const parsed = useMemo(() => parseCharacterRoute(route.routePath), [route.routePath]);
  const initialViewMode: CharacterViewMode =
    route.query.get("view") === "gallery" ? "gallery" : "list";

  const [loading, setLoading] = useState(true);
  const [namePoolLoading, setNamePoolLoading] = useState(false);

  // Characters filter states (initialized from URL query so filtered lists can be shared / refreshed)
  const [viewMode, setViewMode] = useState<CharacterViewMode>(initialViewMode);
  const [charSearch, setCharSearch] = useState(() => route.query.get("q") || "");
  const [charSort, setCharSort] = useState<CharacterSortKey>(() => {
    const raw = route.query.get("sort") || "";
    return raw === "name" || raw === "birth" || raw === "dna" ? raw : "default";
  });
  const [selectedAppearance, setSelectedAppearance] = useState<string>(() => route.query.get("app") || "all");
  const [selectedRole, setSelectedRole] = useState<string>(() => route.query.get("role") || "all");
  const [selectedCountry, setSelectedCountry] = useState<string>(() => route.query.get("country") || "all");
  const [selectedIg, setSelectedIg] = useState<string>("all");
  const [selectedIdeology, setSelectedIdeology] = useState<string>("all");
  const [selectedCulture, setSelectedCulture] = useState<string>("all");
  const [selectedReligion, setSelectedReligion] = useState<string>("all");
  const [selectedDlc, setSelectedDlc] = useState<string>("all");
  const [selectedModChange, setSelectedModChange] = useState<string>(() => route.query.get("mod") || "all");
  const [onlyPortrait, setOnlyPortrait] = useState(false);
  const [onlyValidDna, setOnlyValidDna] = useState(false);
  const [yearStart, setYearStart] = useState("");
  const [yearEnd, setYearEnd] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [page, setPage] = useState(() => {
    const p = Number(route.query.get("page") || "1");
    return Number.isFinite(p) && p >= 1 ? Math.trunc(p) : 1;
  });
  const [galleryRows, setGalleryRows] = useState<number>(() =>
    readStoredRows(GALLERY_ROWS_STORAGE_KEY, GALLERY_ROW_OPTIONS, DEFAULT_GALLERY_ROWS),
  );
  const [listRows, setListRows] = useState<number>(() =>
    readStoredRows(LIST_ROWS_STORAGE_KEY, LIST_ROW_OPTIONS, DEFAULT_LIST_ROWS),
  );
  const [shellWidth, setShellWidth] = useState<number>(() =>
    typeof window !== "undefined" ? Math.max(320, window.innerWidth - 56) : 1280,
  );
  const shellRef = useRef<HTMLDivElement | null>(null);
  const prevSiteRef = useRef(route.siteId);

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setShellWidth((prev) => (prev === w ? prev : w));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Traits filter states
  const [traitSearch, setTraitSearch] = useState("");
  const deferredCharSearch = useDeferredValue(charSearch);
  const deferredTraitSearch = useDeferredValue(traitSearch);
  const [traitSort, setTraitSort] = useState<CharacterTraitSortKey>("type");
  const [traitTypes, setTraitTypes] = useState<Set<string>>(() => new Set());
  const [traitScopes, setTraitScopes] = useState<Set<string>>(() => new Set());
  const [traitModChange, setTraitModChange] = useState<string>("all");

  useEffect(() => {
    setViewMode(route.query.get("view") === "gallery" ? "gallery" : "list");
  }, [route.query]);

  // Reset filters ONLY when switching between different sites (preserving initial URL query on mount)
  useEffect(() => {
    if (prevSiteRef.current === route.siteId) return;
    prevSiteRef.current = route.siteId;
    setCharSearch("");
    setSelectedAppearance("all");
    setSelectedRole("all");
    setSelectedCountry("all");
    setSelectedIg("all");
    setSelectedIdeology("all");
    setSelectedCulture("all");
    setSelectedReligion("all");
    setSelectedDlc("all");
    setSelectedModChange("all");
    setOnlyPortrait(false);
    setOnlyValidDna(false);
    setYearStart("");
    setYearEnd("");
    setPage(1);
    setTraitSearch("");
    setTraitTypes(new Set());
    setTraitScopes(new Set());
    setTraitModChange("all");
  }, [route.siteId]);

  const buildCurrentListQuery = useMemo(() => {
    return () => {
      const q = new URLSearchParams();
      if (viewMode === "gallery") q.set("view", "gallery");
      if (deferredCharSearch.trim()) q.set("q", deferredCharSearch.trim());
      if (selectedAppearance !== "all") q.set("app", selectedAppearance);
      if (selectedRole !== "all") q.set("role", selectedRole);
      if (selectedCountry !== "all") q.set("country", selectedCountry);
      if (selectedModChange !== "all") q.set("mod", selectedModChange);
      if (charSort !== "default") q.set("sort", charSort);
      if (page > 1) q.set("page", String(page));
      return q;
    };
  }, [viewMode, deferredCharSearch, selectedAppearance, selectedRole, selectedCountry, selectedModChange, charSort, page]);

  // Silently persist active character list filters into the browser URL for sharing & refresh resilience
  useEffect(() => {
    if (parsed.tab !== "characters" || parsed.selectedKey) return;
    const nextHref = buildHref("/character", { query: buildCurrentListQuery() });
    const curHref = `${window.location.pathname}${window.location.search}`;
    if (nextHref !== curHref) {
      window.history.replaceState(null, "", nextHref);
    }
  }, [parsed.tab, parsed.selectedKey, buildHref, buildCurrentListQuery]);

  // Load primary character chunks + supporting reference chunks
  useEffect(() => {
    let active = true;
    setLoading(true);
    ensureChunks(["character", "country", "ideology"])
      .finally(() => {
        if (active) setLoading(false);
      });
    // Background load cross-reference chunks for complete tooltips & bidirectional links
    void ensureChunks(["culture", "religion", "company", "region", "content", "event", "law"]);
    return () => {
      active = false;
    };
  }, [ensureChunks, route.siteId, route.versionParam, dataset?.index]);

  const supportsNamePools = Boolean(
    dataset?.index?.chunks?.["name-pool"] || (dataset?.namePools?.length || 0) > 0,
  );

  useEffect(() => {
    if (parsed.tab !== "name-pools" || !supportsNamePools) return;
    let active = true;
    setNamePoolLoading(true);
    ensureChunks(["name-pool", "culture"]).finally(() => {
      if (active) setNamePoolLoading(false);
    });
    return () => {
      active = false;
    };
  }, [parsed.tab, supportsNamePools, ensureChunks, route.siteId]);

  const { prefs } = useSitePreferences();
  const hideRaEasterEggs = manifest.id === "realism-ai" && prefs.hidePlayerEasterEggs;

  const { characters, characterTraits } = useMemo(() => {
    const rawChars = dataset?.characters || [];
    const rawTraits = dataset?.characterTraits || [];
    if (!hideRaEasterEggs) {
      return { characters: rawChars, characterTraits: rawTraits };
    }
    const hiddenTraits = new Set(rawTraits.filter(isRaEasterEggTrait).map((tr) => tr.key));
    return {
      characters: rawChars.filter((ch) => !isRaEasterEggCharacter(ch, hiddenTraits)),
      characterTraits: rawTraits.filter((tr) => !hiddenTraits.has(tr.key)),
    };
  }, [dataset?.characters, dataset?.characterTraits, hideRaEasterEggs]);
  const portraitsMap = dataset?.characterPortraits || {};

  const byCharacter = useMemo(
    () => new Map(characters.map((ch) => [ch.key, ch])),
    [characters],
  );
  const byTrait = useMemo(
    () => new Map(characterTraits.map((tr) => [tr.key, tr])),
    [characterTraits],
  );
  const byTag = useMemo(
    () => new Map((dataset?.countries || []).map((c) => [c.tag, c])),
    [dataset?.countries],
  );
  const byCulture = useMemo(
    () => new Map((dataset?.cultures || []).map((c) => [c.key, c])),
    [dataset?.cultures],
  );
  const byReligion = useMemo(
    () => new Map((dataset?.religions || []).map((r) => [r.key, r])),
    [dataset?.religions],
  );
  const byInterestGroup = useMemo(
    () => new Map((dataset?.interestGroups || []).map((ig) => [ig.key, ig])),
    [dataset?.interestGroups],
  );
  const byIdeology = useMemo(
    () => new Map((dataset?.ideologies || []).map((id) => [id.key, id])),
    [dataset?.ideologies],
  );
  const byCompany = useMemo(
    () => new Map((dataset?.companies || []).map((c) => [c.key, c])),
    [dataset?.companies],
  );
  const byStateRegion = useMemo(
    () => new Map((dataset?.stateRegions || []).map((s) => [s.key, s])),
    [dataset?.stateRegions],
  );
  const byGeoRegion = useMemo(
    () => new Map((dataset?.geographicRegions || []).map((g) => [g.key, g])),
    [dataset?.geographicRegions],
  );
  const byLaw = useMemo(
    () => new Map((dataset?.laws || []).map((l) => [l.key, l])),
    [dataset?.laws],
  );
  const byJournal = useMemo(
    () =>
      new Map(
        (dataset?.journalEntries || []).map((j) => [
          String(j.id || j.key || (j as { script_key?: string }).script_key || ""),
          j,
        ]),
      ),
    [dataset?.journalEntries],
  );
  const unifiedEvents = useMemo(
    () => mergeUnifiedEvents(dataset?.events || [], dataset?.contentEvents || []),
    [dataset?.events, dataset?.contentEvents],
  );
  const byEvent = useMemo(
    () => new Map(unifiedEvents.map((ev) => [ev.key, ev])),
    [unifiedEvents],
  );
  const byDecision = useMemo(
    () =>
      new Map(
        (dataset?.decisions || []).map((d) => [
          String(d.id || d.key || (d as { script_key?: string }).script_key || ""),
          d,
        ]),
      ),
    [dataset?.decisions],
  );

  const lookupCtx = useMemo(
    () => ({
      i18n,
      siteId: route.siteId,
      portraitsMap,
      byTag,
      byCulture,
      byReligion,
      byTrait,
      byCompany,
    }),
    [i18n, route.siteId, portraitsMap, byTag, byCulture, byReligion, byTrait, byCompany],
  );

  const countryNameCtx = useMemo(
    () => ({ i18n, byTag, byStateRegion, byGeographicRegion: byGeoRegion, byLaw }),
    [i18n, byTag, byStateRegion, byGeoRegion, byLaw],
  );

  // Precompute character search blobs so typing in 3,400+ RA characters stays instant
  const searchBlobs = useMemo(() => {
    const map = new Map<string, string>();
    for (const ch of characters) {
      map.set(ch.key, buildCharacterSearchBlob(ch, lookupCtx));
    }
    return map;
  }, [characters, lookupCtx]);

  // Facet options derived from actual site dataset
  const facets = useMemo(() => {
    const countryCounts = new Map<string, number>();
    const cultureCounts = new Map<string, number>();
    const religionCounts = new Map<string, number>();
    const ideologySet = new Set<string>();
    const dlcSet = new Set<string>();
    let portraitCount = 0;
    let validDnaCount = 0;
    let hasModChanges = false;

    for (const ch of characters) {
      if (ch.has_valid_dna) validDnaCount += 1;
      if (resolveCharacterPortrait(ch, portraitsMap, route.siteId)) portraitCount += 1;
      if (getCharacterModChange(ch, route.siteId)) hasModChanges = true;
      for (const tag of ch.country_tags || []) {
        countryCounts.set(tag, (countryCounts.get(tag) || 0) + 1);
      }
      const ck = String(ch.culture_key || "").replace(/^cu:/, "");
      if (ck && ck !== "primary_culture") cultureCounts.set(ck, (cultureCounts.get(ck) || 0) + 1);
      const rk = String(ch.religion_key || "").replace(/^rel(?:igion)?:/, "");
      if (rk) religionCounts.set(rk, (religionCounts.get(rk) || 0) + 1);
      if (ch.ideology_key) ideologySet.add(ch.ideology_key);
      for (const d of ch.dlc_keys?.length ? ch.dlc_keys : ["base"]) dlcSet.add(d);
    }

    const countries = [...countryCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag, count]) => ({
        tag,
        count,
        label: byTag.has(tag)
          ? getCountryDisplayName(byTag.get(tag)!, countryNameCtx).displayName ||
            entityText(i18n, byTag.get(tag)!, "name", tag)
          : tag,
      }));

    const cultures = [...cultureCounts.entries()]
      .filter(([k]) => byCulture.has(k))
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => ({
        key,
        count,
        label: entityText(i18n, byCulture.get(key)!, "name", key),
      }));

    const religions = [...religionCounts.entries()]
      .filter(([k]) => byReligion.has(k))
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => ({
        key,
        count,
        label: entityText(i18n, byReligion.get(key)!, "name", key),
      }));

    const ideologies = [...ideologySet]
      .filter((k) => byIdeology.has(k))
      .map((key) => ({
        key,
        label: entityText(i18n, byIdeology.get(key)!, "name", key),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, tLocale(locale, "v2.ui.30cd3cfc", "en")));

    const dlcs = [...dlcSet]
      .map((key) => ({ key, info: getCharacterDlcInfo(key, i18n) }))
      .sort((a, b) => a.key.localeCompare(b.key));

    return {
      countries,
      cultures,
      religions,
      ideologies,
      dlcs,
      portraitCount,
      validDnaCount,
      hasModChanges,
    };
  }, [characters, portraitsMap, route.siteId, byTag, byCulture, byReligion, byIdeology, countryNameCtx, i18n, locale]);

  const hasTraitModChanges = useMemo(
    () => characterTraits.some((tr) => Boolean(getCharacterModChange(tr, route.siteId))),
    [characterTraits, route.siteId],
  );

  const filteredCharacters = useMemo(() => {
    return filterAndSortCharacters(
      characters,
      {
        search: deferredCharSearch,
        viewMode,
        onlyPortrait,
        onlyValidDna,
        appearances: selectedAppearance === "all" ? new Set() : new Set([selectedAppearance]),
        roles: selectedRole === "all" ? new Set() : new Set([selectedRole]),
        countries: selectedCountry === "all" ? new Set() : new Set([selectedCountry]),
        cultures: selectedCulture === "all" ? new Set() : new Set([selectedCulture]),
        religions: selectedReligion === "all" ? new Set() : new Set([selectedReligion]),
        interestGroups: selectedIg === "all" ? new Set() : new Set([selectedIg]),
        ideologies: selectedIdeology === "all" ? new Set() : new Set([selectedIdeology]),
        dlcs: selectedDlc === "all" ? new Set() : new Set([selectedDlc]),
        modChangeKinds: selectedModChange === "all" ? new Set() : new Set([selectedModChange]),
        yearStart,
        yearEnd,
        sort: charSort,
      },
      lookupCtx,
      searchBlobs,
    );
  }, [
    characters,
    deferredCharSearch,
    viewMode,
    onlyPortrait,
    onlyValidDna,
    selectedAppearance,
    selectedRole,
    selectedCountry,
    selectedCulture,
    selectedReligion,
    selectedIg,
    selectedIdeology,
    selectedDlc,
    selectedModChange,
    yearStart,
    yearEnd,
    charSort,
    lookupCtx,
    searchBlobs,
  ]);

  const filteredTraits = useMemo(() => {
    return filterAndSortCharacterTraits(
      characterTraits,
      {
        search: deferredTraitSearch,
        types: traitTypes,
        scopes: traitScopes,
        modChangeKinds: traitModChange === "all" ? new Set() : new Set([traitModChange]),
        sort: traitSort,
      },
      byTrait,
      i18n,
      route.siteId,
    );
  }, [characterTraits, deferredTraitSearch, traitTypes, traitScopes, traitModChange, traitSort, byTrait, i18n, route.siteId]);

  const traitChainMap = useMemo(() => buildCharacterTraitChains(characterTraits), [characterTraits]);

  const selectedCharacter = parsed.tab === "characters" && parsed.selectedKey ? byCharacter.get(parsed.selectedKey) || null : null;
  const selectedTrait = parsed.tab === "traits" && parsed.selectedKey ? byTrait.get(parsed.selectedKey) || null : null;

  // Document title per AGENTS.md 3.4 sub-board title spec
  useEffect(() => {
    const siteTitle = siteDisplayTitle(manifest, locale);
    if (selectedCharacter) {
      document.title = `${getCharacterDisplayName(selectedCharacter, i18n)} - ${siteTitle}`;
    } else if (selectedTrait) {
      document.title = `${getCharacterTraitName(selectedTrait, byTrait, i18n)} - ${siteTitle}`;
    } else if (parsed.tab === "traits") {
      document.title = `${t("board.character.tab.traits", "Character Traits")} - ${siteTitle}`;
    } else if (parsed.tab === "name-pools") {
      document.title = `${t("board.character.tab.namePools", "Name Pools")} - ${siteTitle}`;
    } else {
      document.title = `${t("nav.character", "Characters")} - ${siteTitle}`;
    }
  }, [manifest, locale, selectedCharacter, selectedTrait, parsed.tab, i18n, byTrait, isEn, t]);

  const activeRowsPerPage = viewMode === "gallery" ? galleryRows : listRows;
  const rowOptions = viewMode === "gallery" ? GALLERY_ROW_OPTIONS : LIST_ROW_OPTIONS;
  const { cols: gridCols, pageSize } = useMemo(
    () => computeResponsiveGridPagination(viewMode, shellWidth, activeRowsPerPage),
    [viewMode, shellWidth, activeRowsPerPage],
  );
  const totalPages = Math.max(1, Math.ceil(filteredCharacters.length / pageSize));
  const safePage = Math.max(1, Math.min(totalPages, page));
  const pageSlice = useMemo(
    () => filteredCharacters.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredCharacters, safePage, pageSize],
  );

  const handleRowsPerPageChange = (nextRows: number) => {
    const firstItemIndex = (safePage - 1) * pageSize;
    const nextMetrics = computeResponsiveGridPagination(viewMode, shellWidth, nextRows);
    const nextPage = Math.max(1, Math.floor(firstItemIndex / nextMetrics.pageSize) + 1);
    if (viewMode === "gallery") {
      setGalleryRows(nextRows);
      try {
        window.localStorage.setItem(GALLERY_ROWS_STORAGE_KEY, String(nextRows));
      } catch {
        // ignore storage errors
      }
    } else {
      setListRows(nextRows);
      try {
        window.localStorage.setItem(LIST_ROWS_STORAGE_KEY, String(nextRows));
      } catch {
        // ignore storage errors
      }
    }
    setPage(nextPage);
  };

  const handleGoToPage = (targetPage: number, scrollToTop = false) => {
    const clamped = Math.max(1, Math.min(totalPages, targetPage));
    setPage(clamped);
    if (scrollToTop && shellRef.current) {
      const top = shellRef.current.getBoundingClientRect().top + window.scrollY - 68;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  };

  const hasActiveCharFilters = Boolean(
    charSearch.trim() ||
      selectedAppearance !== "all" ||
      selectedRole !== "all" ||
      selectedCountry !== "all" ||
      selectedIg !== "all" ||
      selectedIdeology !== "all" ||
      selectedCulture !== "all" ||
      selectedReligion !== "all" ||
      selectedDlc !== "all" ||
      selectedModChange !== "all" ||
      onlyPortrait ||
      onlyValidDna ||
      yearStart.trim() ||
      yearEnd.trim(),
  );

  const hasActiveTraitFilters = Boolean(
    traitSearch.trim() || traitTypes.size > 0 || traitScopes.size > 0 || traitModChange !== "all",
  );

  const resetCharFilters = () => {
    setCharSearch("");
    setSelectedAppearance("all");
    setSelectedRole("all");
    setSelectedCountry("all");
    setSelectedIg("all");
    setSelectedIdeology("all");
    setSelectedCulture("all");
    setSelectedReligion("all");
    setSelectedDlc("all");
    setSelectedModChange("all");
    setOnlyPortrait(false);
    setOnlyValidDna(false);
    setYearStart("");
    setYearEnd("");
    setPage(1);
  };

  const resetTraitFilters = () => {
    setTraitSearch("");
    setTraitTypes(new Set());
    setTraitScopes(new Set());
    setTraitModChange("all");
  };

  const handleSwitchViewMode = (mode: CharacterViewMode) => {
    setViewMode(mode);
    setPage(1);
    const nextQuery = new URLSearchParams();
    if (mode === "gallery") nextQuery.set("view", "gallery");
    navigate("/character", { query: nextQuery, replace: true });
  };

  const modSourceLabel = route.siteId === "realism-ai" ? "RA" : "VC";

  // Trait wall grouped by upgrade chains (and optionally partitioned into Personality / Skill / Condition)
  const buildWallBlocks = useMemo(() => {
    return (items: ReadonlyArray<CharacterTraitRecord>) => {
      const visibleSet = new Set(items.map((tr) => tr.key));
      const emitted = new Set<string>();
      const blocks: Array<{ kind: "family" | "single"; items: CharacterTraitRecord[] }> = [];

      for (const tr of items) {
        if (emitted.has(tr.key)) continue;
        const chain = traitChainMap.get(tr.key);
        const activeMembers = chain ? chain.filter((m) => visibleSet.has(m.key)) : [];
        if (activeMembers.length >= 2) {
          for (const m of activeMembers) emitted.add(m.key);
          blocks.push({ kind: "family", items: activeMembers });
        } else {
          emitted.add(tr.key);
          blocks.push({ kind: "single", items: [tr] });
        }
      }
      return blocks;
    };
  }, [traitChainMap]);

  const groupTraitsByType = traitSort === "type" && traitTypes.size !== 1;

  const traitWallSections = useMemo(() => {
    if (!groupTraitsByType) {
      return [
        {
          key: "all",
          title: "",
          count: filteredTraits.length,
          showTypeOnCard: traitTypes.size !== 1,
          blocks: buildWallBlocks(filteredTraits),
        },
      ];
    }
    const knownKeys = new Set(CHARACTER_TRAIT_TYPE_OPTIONS.map((o) => o.key));
    const sections: Array<{
      key: string;
      title: string;
      count: number;
      showTypeOnCard: boolean;
      blocks: Array<{ kind: "family" | "single"; items: CharacterTraitRecord[] }>;
    }> = [];

    for (const opt of CHARACTER_TRAIT_TYPE_OPTIONS) {
      const items = filteredTraits.filter((tr) => (tr.type || "personality") === opt.key);
      if (items.length === 0) continue;
      sections.push({
        key: opt.key,
        title: t(opt.labelKey, pickBilingualText(locale, opt.zh, opt.en)),
        count: items.length,
        showTypeOnCard: false,
        blocks: buildWallBlocks(items),
      });
    }

    const otherItems = filteredTraits.filter((tr) => !knownKeys.has(tr.type || "personality"));
    if (otherItems.length > 0) {
      sections.push({
        key: "other",
        title: pickBilingualText(locale, "其他特质", "Other Traits"),
        count: otherItems.length,
        showTypeOnCard: true,
        blocks: buildWallBlocks(otherItems),
      });
    }

    return sections;
  }, [groupTraitsByType, filteredTraits, traitTypes.size, buildWallBlocks, t, locale]);

  const pageNumbers = useMemo(() => {
    const nums: Array<number | "..."> = [];
    for (let p = 1; p <= totalPages; p += 1) {
      if (p === 1 || p === totalPages || Math.abs(p - safePage) <= 2) {
        nums.push(p);
      } else if (nums[nums.length - 1] !== "...") {
        nums.push("...");
      }
    }
    return nums;
  }, [totalPages, safePage]);

  const showPaginationBar =
    filteredCharacters.length > 0 &&
    (totalPages > 1 ||
      filteredCharacters.length >
        computeResponsiveGridPagination(viewMode, shellWidth, rowOptions[0]).pageSize);

  const renderPaginationBar = (position: "top" | "bottom") => {
    if (!showPaginationBar) return null;
    const isBottom = position === "bottom";
    return (
      <nav
        className={`v2-char-pagination ${isBottom ? "is-bottom" : ""}`}
        aria-label={t("board.character.pagination.label", "Pagination")}
      >
        <div className="v2-char-page-controls">
          {totalPages > 1 ? (
            <>
              <button
                type="button"
                className="v2-char-page-btn"
                disabled={safePage <= 1}
                onClick={() => handleGoToPage(safePage - 1, isBottom)}
              >
                {t("board.character.pagination.previous", "Prev")}
              </button>
              {pageNumbers.map((item, idx) =>
                item === "..." ? (
                  <span key={`el:${idx}`} className="v2-muted" style={{ padding: "0 4px" }}>…</span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    className={`v2-char-page-btn ${item === safePage ? "is-current" : ""}`}
                    aria-current={item === safePage ? "page" : undefined}
                    onClick={() => handleGoToPage(item, isBottom)}
                  >
                    {item}
                  </button>
                ),
              )}
              <button
                type="button"
                className="v2-char-page-btn"
                disabled={safePage >= totalPages}
                onClick={() => handleGoToPage(safePage + 1, isBottom)}
              >
                {t("board.character.pagination.next", "Next")}
              </button>
            </>
          ) : null}
        </div>
        <div className="v2-char-page-meta">
          <select
            className="v2-char-page-size-select"
            value={activeRowsPerPage}
            aria-label={pickBilingualText(locale, "每页显示行数", "Rows per page")}
            onChange={(e) => handleRowsPerPageChange(Number(e.target.value))}
          >
            {rowOptions.map((rows) => {
              const count = computeResponsiveGridPagination(viewMode, shellWidth, rows).pageSize;
              const label =
                gridCols === 1 && viewMode === "list"
                  ? pickBilingualText(locale, `每页 ${count} 项`, `${count} / page`)
                  : pickBilingualText(
                      locale,
                      `每页 ${rows} 行（${count} 项）`,
                      `${rows} rows (${count})`,
                    );
              return (
                <option key={rows} value={rows}>
                  {label}
                </option>
              );
            })}
          </select>
          <span className="v2-muted v2-num" style={{ fontSize: "13px" }}>
            {tLocale(locale, "v2.ui.ba7e1af0", "Page {v0} / {v1} ({v2}–{v3} of {v4})", {
              v0: safePage,
              v1: totalPages,
              v2: formatNumber((safePage - 1) * pageSize + 1, locale, 0),
              v3: formatNumber(Math.min(safePage * pageSize, filteredCharacters.length), locale, 0),
              v4: formatNumber(filteredCharacters.length, locale, 0),
            })}
          </span>
        </div>
      </nav>
    );
  };

  return (
    <div className="v2-char-shell" ref={shellRef}>
      {/* Top Sub-board Switcher & Filter Toolbar */}
      <section className="v2-card v2-char-toolbar">
        <div className="v2-char-toolbar-top">
          <nav className="v2-char-tab-strip" aria-label={t("board.character.tabsLabel", "Character Boards")}>
            <a
              href={buildHref("/character")}
              className={`v2-char-tab-link ${parsed.tab === "characters" ? "is-active" : ""}`}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                navigate("/character");
              }}
            >
              <span>{t("board.character.tab.characters", "Historical Characters")}</span>
              <span className="v2-char-tab-count">{formatNumber(characters.length, locale, 0)}</span>
            </a>

            <a
              href={buildHref("/character/traits")}
              className={`v2-char-tab-link ${parsed.tab === "traits" ? "is-active" : ""}`}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                navigate("/character/traits");
              }}
            >
              <span>{t("board.character.tab.traits", "Character Traits")}</span>
              <span className="v2-char-tab-count">{formatNumber(characterTraits.length, locale, 0)}</span>
            </a>

            {supportsNamePools ? (
              <a
                href={buildHref("/character/name-pools")}
                className={`v2-char-tab-link ${parsed.tab === "name-pools" ? "is-active" : ""}`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate("/character/name-pools");
                }}
              >
                <span>{t("board.character.tab.namePools", "Name Pools")}</span>
                <span className="v2-char-tab-count">
                  {formatNumber(
                    dataset?.namePools?.length ||
                      dataset?.index?.chunks?.["name-pool"]?.counts?.namePools ||
                      0,
                    locale,
                    0,
                  )}
                </span>
              </a>
            ) : null}
          </nav>

          <div className="v2-char-toolbar-right">
            {parsed.tab === "characters" && !selectedCharacter ? (
              <div className="v2-char-seg-group" role="group" aria-label={tLocale(locale, "v2.ui.44f49d73", "View Mode")}>
                <button
                  type="button"
                  className={`v2-char-seg-btn ${viewMode === "list" ? "is-active" : ""}`}
                  aria-pressed={viewMode === "list"}
                  onClick={() => handleSwitchViewMode("list")}
                >
                  <LucideIcon name="list" size={14} />
                  <span>{tLocale(locale, "v2.ui.57b9e6f1", "List")}</span>
                </button>
                <button
                  type="button"
                  className={`v2-char-seg-btn ${viewMode === "gallery" ? "is-active" : ""}`}
                  aria-pressed={viewMode === "gallery"}
                  onClick={() => handleSwitchViewMode("gallery")}
                >
                  <LucideIcon name="image" size={14} />
                  <span>
                    {tLocale(locale, "v2.ui.6145a6e6", "Portraits")} ({formatNumber(facets.portraitCount, locale, 0)})
                  </span>
                </button>
              </div>
            ) : null}

            <span className="v2-muted v2-num v2-char-toolbar-stats">
              {parsed.tab === "characters"
                ? tLocale(locale, "v2.ui.a29935f8", "{v0} / {v1} characters", { v0: formatNumber(filteredCharacters.length, locale, 0), v1: formatNumber(characters.length, locale, 0) })
                : parsed.tab === "traits"
                  ? tLocale(locale, "v2.ui.5ae00cf1", "{v0} traits", { v0: formatNumber(filteredTraits.length, locale, 0) })
                  : ""}
            </span>
          </div>
        </div>

        {/* Characters Filter Controls (Only shown in list/gallery mode) */}
        {parsed.tab === "characters" && !selectedCharacter ? (
          <>
            <div className="v2-char-toolbar-filters">
              <label className="v2-char-search-box">
                <LucideIcon name="search" size={15} />
                <input
                  type="search"
                  value={charSearch}
                  placeholder={t(
                    "board.character.searchPlaceholder",
                    "Name, country, trait, culture or key…",
                  )}
                  onChange={(e) => {
                    setCharSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </label>

              <select
                className="v2-char-select"
                value={selectedAppearance}
                aria-label={t("board.character.filter.appearance", "Appearance")}
                onChange={(e) => {
                  setSelectedAppearance(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">{tLocale(locale, "v2.ui.26cf1ada", "All Appearances")}</option>
                {CHARACTER_APPEARANCE_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {t(opt.labelKey, pickBilingualText(locale, opt.zh, opt.en))}
                  </option>
                ))}
              </select>

              <select
                className="v2-char-select"
                value={selectedRole}
                aria-label={t("board.character.filter.roles", "Role")}
                onChange={(e) => {
                  setSelectedRole(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">{tLocale(locale, "v2.ui.fb9f0611", "All Roles")}</option>
                {CHARACTER_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {t(opt.labelKey, pickBilingualText(locale, opt.zh, opt.en))}
                  </option>
                ))}
              </select>

              <select
                className="v2-char-select"
                value={selectedCountry}
                aria-label={t("board.character.filter.countries", "Country")}
                onChange={(e) => {
                  setSelectedCountry(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">
                  {tLocale(locale, "v2.ui.f46c2c07", "All Countries ({v0})", { v0: facets.countries.length })}
                </option>
                {facets.countries.map((c) => (
                  <option key={c.tag} value={c.tag}>
                    {c.label} [{c.tag}] ({c.count})
                  </option>
                ))}
              </select>

              {facets.hasModChanges ? (
                <select
                  className="v2-char-select"
                  value={selectedModChange}
                  aria-label={`${modSourceLabel} ${tLocale(locale, "v2.ui.fc09bed5", "Changes")}`}
                  onChange={(e) => {
                    setSelectedModChange(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">{tLocale(locale, "v2.ui.af1711e7", "All ({v0} + Vanilla)", { v0: modSourceLabel })}</option>
                  <option value="added">{tLocale(locale, "v2.ui.d41961c6", "{v0} Added", { v0: modSourceLabel })}</option>
                  <option value="adjusted">{tLocale(locale, "v2.ui.adf1c07d", "{v0} Adjusted", { v0: modSourceLabel })}</option>
                </select>
              ) : null}

              <select
                className="v2-char-select"
                value={charSort}
                aria-label={tLocale(locale, "v2.ui.22125ddc", "Sort by")}
                onChange={(e) => {
                  setCharSort(e.target.value as CharacterSortKey);
                  setPage(1);
                }}
              >
                <option value="default">{tLocale(locale, "v2.ui.1abfe4b6", "Sort: Appearance")}</option>
                <option value="dna">{tLocale(locale, "v2.ui.0851456e", "Sort: Portrait First")}</option>
                <option value="birth">{tLocale(locale, "v2.ui.94923f53", "Sort: Era / Birth")}</option>
                <option value="name">{tLocale(locale, "v2.ui.f7fce3b6", "Sort: Name")}</option>
              </select>

              <button
                type="button"
                className="v2-btn v2-char-toggle-btn"
                aria-expanded={showAdvanced}
                onClick={() => setShowAdvanced((v) => !v)}
              >
                <LucideIcon name="sliders-horizontal" size={14} />
                <span>{showAdvanced ? (tLocale(locale, "v2.ui.b2f948c4", "Less Filters")) : tLocale(locale, "v2.ui.830d3360", "More Filters")}</span>
              </button>

              {hasActiveCharFilters ? (
                <button type="button" className="v2-btn v2-char-reset-btn" onClick={resetCharFilters}>
                  <LucideIcon name="rotate-ccw" size={14} />
                  <span>{t("ui.clearFilters", "Reset")}</span>
                </button>
              ) : null}
            </div>

            {showAdvanced ? (
              <div className="v2-char-adv-filters">
                <div className="v2-char-toolbar-filters">
                  <select
                    className="v2-char-select"
                    value={selectedIg}
                    aria-label={t("board.character.field.interestGroup", "Interest Group")}
                    onChange={(e) => {
                      setSelectedIg(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="all">{tLocale(locale, "v2.ui.343fbdf8", "All Interest Groups")}</option>
                    {(dataset?.interestGroups || []).map((ig) => (
                      <option key={ig.key} value={ig.key}>
                        {entityText(i18n, ig, "name", ig.key)}
                      </option>
                    ))}
                  </select>

                  <select
                    className="v2-char-select"
                    value={selectedIdeology}
                    aria-label={t("board.character.field.ideology", "Ideology")}
                    onChange={(e) => {
                      setSelectedIdeology(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="all">{tLocale(locale, "v2.ui.76d34589", "All Ideologies")}</option>
                    {facets.ideologies.map((id) => (
                      <option key={id.key} value={id.key}>
                        {id.label}
                      </option>
                    ))}
                  </select>

                  <select
                    className="v2-char-select"
                    value={selectedCulture}
                    aria-label={t("board.character.field.culture", "Culture")}
                    onChange={(e) => {
                      setSelectedCulture(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="all">{tLocale(locale, "v2.ui.496e14f5", "All Cultures")}</option>
                    {facets.cultures.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label} ({c.count})
                      </option>
                    ))}
                  </select>

                  <select
                    className="v2-char-select"
                    value={selectedReligion}
                    aria-label={t("board.character.field.religion", "Religion")}
                    onChange={(e) => {
                      setSelectedReligion(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="all">{tLocale(locale, "v2.ui.67b8f5a2", "All Religions")}</option>
                    {facets.religions.map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.label} ({r.count})
                      </option>
                    ))}
                  </select>

                  <select
                    className="v2-char-select"
                    value={selectedDlc}
                    aria-label={t("board.company.dlc", "DLC")}
                    onChange={(e) => {
                      setSelectedDlc(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="all">{tLocale(locale, "v2.ui.205a1d38", "All DLCs")}</option>
                    {facets.dlcs.map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.info.name}
                      </option>
                    ))}
                  </select>

                  <div className="v2-char-year-group" title={tLocale(locale, "v2.ui.699d1ffc", "Usage / Active Year Range")}>
                    <input
                      className="v2-char-year-input"
                      type="number"
                      min={1700}
                      max={2000}
                      placeholder="1836"
                      value={yearStart}
                      aria-label={tLocale(locale, "board.character.filter.yearStart", "Start year")}
                      onChange={(e) => {
                        setYearStart(e.target.value);
                        setPage(1);
                      }}
                    />
                    <span className="v2-muted">—</span>
                    <input
                      className="v2-char-year-input"
                      type="number"
                      min={1700}
                      max={2000}
                      placeholder="1936"
                      value={yearEnd}
                      aria-label={tLocale(locale, "board.character.filter.yearEnd", "End year")}
                      onChange={(e) => {
                        setYearEnd(e.target.value);
                        setPage(1);
                      }}
                    />
                  </div>

                  <button
                    type="button"
                    className={`v2-char-chip-btn ${onlyPortrait ? "is-active" : ""}`}
                    aria-pressed={onlyPortrait}
                    onClick={() => {
                      setOnlyPortrait((v) => !v);
                      setPage(1);
                    }}
                  >
                    <span>
                      {tLocale(locale, "v2.ui.d37f7a55", "Has Portrait")} ({formatNumber(facets.portraitCount, locale, 0)})
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`v2-char-chip-btn ${onlyValidDna ? "is-active" : ""}`}
                    aria-pressed={onlyValidDna}
                    onClick={() => {
                      setOnlyValidDna((v) => !v);
                      setPage(1);
                    }}
                  >
                    <span>
                      {tLocale(locale, "v2.ui.054716f0", "Fixed DNA")} ({formatNumber(facets.validDnaCount, locale, 0)})
                    </span>
                  </button>
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {/* Traits Filter Controls */}
        {parsed.tab === "traits" ? (
          <div className="v2-char-toolbar-filters">
            <label className="v2-char-search-box">
              <LucideIcon name="search" size={15} />
              <input
                type="search"
                value={traitSearch}
                placeholder={t(
                  "board.characterTrait.searchPlaceholder",
                  "Trait name, modifier, or key…",
                )}
                onChange={(e) => setTraitSearch(e.target.value)}
              />
            </label>

            <div className="v2-char-seg-group" role="group" aria-label={tLocale(locale, "v2.ui.4aac4bb7", "Trait Type")}>
              {CHARACTER_TRAIT_TYPE_OPTIONS.map((opt) => {
                const active = traitTypes.has(opt.key);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    className={`v2-char-seg-btn ${active ? "is-active" : ""}`}
                    aria-pressed={active}
                    onClick={() => setTraitTypes((prev) => toggleSetValue(prev, opt.key))}
                  >
                    {t(opt.labelKey, pickBilingualText(locale, opt.zh, opt.en))}
                  </button>
                );
              })}
            </div>

            <div
              className="v2-char-scope-group"
              role="group"
              aria-label={t("board.characterTrait.scopeFilter", "Modifier Scope")}
            >
              <span className="v2-char-scope-label">
                {t("board.characterTrait.scopeFilter", "Modifier Scope")}
              </span>
              {CHARACTER_TRAIT_MODIFIER_SCOPES.map((sc) => {
                const active = traitScopes.has(sc.key);
                const label = t(sc.labelKey, pickBilingualText(locale, sc.zh, sc.en));
                return (
                  <button
                    key={sc.key}
                    type="button"
                    className={`v2-char-scope-btn ${active ? "is-active" : ""} ${
                      sc.icons.length > 1 ? "is-dual" : ""
                    }`}
                    aria-pressed={active}
                    aria-label={label}
                    title={label}
                    onClick={() => setTraitScopes((prev) => toggleSetValue(prev, sc.key))}
                  >
                    {sc.icons.map((src) => (
                      <img key={src} src={src} alt="" aria-hidden="true" />
                    ))}
                  </button>
                );
              })}
            </div>

            {hasTraitModChanges ? (
              <select
                className="v2-char-select"
                value={traitModChange}
                onChange={(e) => setTraitModChange(e.target.value)}
              >
                <option value="all">{tLocale(locale, "v2.ui.af1711e7", "All ({v0} + Vanilla)", { v0: modSourceLabel })}</option>
                <option value="added">{tLocale(locale, "v2.ui.d41961c6", "{v0} Added", { v0: modSourceLabel })}</option>
                <option value="adjusted">{tLocale(locale, "v2.ui.adf1c07d", "{v0} Adjusted", { v0: modSourceLabel })}</option>
              </select>
            ) : null}

            <select
              className="v2-char-select"
              value={traitSort}
              onChange={(e) => setTraitSort(e.target.value as CharacterTraitSortKey)}
            >
              <option value="type">{tLocale(locale, "v2.ui.8510f317", "Sort: Category & Tier")}</option>
              <option value="count">{tLocale(locale, "v2.ui.38f4c928", "Sort: Holder Count")}</option>
              <option value="name">{tLocale(locale, "v2.ui.c1692f7d", "Sort: Name")}</option>
            </select>

            {hasActiveTraitFilters ? (
              <button type="button" className="v2-btn v2-char-reset-btn" onClick={resetTraitFilters}>
                <LucideIcon name="rotate-ccw" size={14} />
                <span>{t("ui.clearFilters", "Reset")}</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Main Content Area */}
      {!loading && dataset?.index && !dataset.index.chunks?.character && characters.length === 0 ? (
        <section className="v2-card" style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "flex-start" }}>
          <h2 style={{ margin: 0, fontSize: "var(--text-lg)" }}>
            {tLocale(locale, "v2.ui.e7f3cc01", "Characters Board Requires Victoria 3 v1.15.3+")}
          </h2>
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.9d1f1e32", "The currently selected historical snapshot (v{v0}) does not bundle the full historical character, portrait, and trait datasets.", { v0: version })}
          </p>
          {manifest.data.supportsVersionSwitch ? (
            <button type="button" className="v2-btn is-primary" onClick={() => switchVersion("1.15.3")}>
              <span>{tLocale(locale, "v2.ui.146bbf44", "Switch to v1.15.3")}</span>
            </button>
          ) : null}
        </section>
      ) : loading && characters.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.c8ea8c38", "Loading historical characters and portraits…")}
          </p>
        </div>
      ) : parsed.tab === "name-pools" && supportsNamePools ? (
        <NamePoolSection
          namePools={dataset?.namePools || []}
          dictionary={dataset?.namePoolDictionary || null}
          selectedKey={parsed.selectedKey}
          loading={namePoolLoading}
          onSelectPool={(key) => navigate(`/character/name-pools/${encodeURIComponent(key)}`)}
          onBack={() => navigate("/character/name-pools")}
        />
      ) : parsed.tab === "traits" ? (
        selectedTrait ? (
          <CharacterTraitDetailView
            trait={selectedTrait}
            filteredTraits={filteredTraits}
            byTrait={byTrait}
            chainMap={traitChainMap}
            characters={characters}
            portraitsMap={portraitsMap}
            onSelectTrait={(key) => navigate(`/character/traits/${encodeURIComponent(key)}`)}
            onFilterCharactersByTrait={(traitKey) => {
              setCharSearch(traitKey);
              setPage(1);
              navigate("/character");
            }}
            onBack={() => navigate("/character/traits")}
          />
        ) : filteredTraits.length === 0 ? (
          <div className="v2-card">
            <p className="v2-muted" style={{ margin: 0 }}>{t("v2.noResults")}</p>
          </div>
        ) : (
          <div className="v2-trait-wall-sections">
            {traitWallSections.map((section) => {
              const renderTraitCard = (
                tr: CharacterTraitRecord,
                tierLabel = "",
              ) => {
                const trName = getCharacterTraitName(tr, byTrait, i18n);
                const trIcon = resolveCharacterTraitIconUrl(tr, route.siteId);
                const mc = getCharacterModChange(tr, route.siteId);
                const typeLabel = getCharacterTraitTypeLabel(tr.type, i18n);
                const countLabel = tr.character_count
                  ? section.showTypeOnCard
                    ? `${typeLabel} · ${formatNumber(tr.character_count, locale, 0)}`
                    : t("board.characterTrait.holderCount", "{count} characters", {
                        count: formatNumber(tr.character_count, locale, 0),
                      })
                  : section.showTypeOnCard
                    ? typeLabel
                    : "";
                const target = `/character/traits/${encodeURIComponent(tr.key)}`;
                return (
                  <a
                    key={tr.key}
                    href={buildHref(target)}
                    className="v2-trait-wall-card"
                    title={`${trName} · ${typeLabel}${
                      tr.character_count
                        ? ` · ${t("board.characterTrait.holderCount", "{count} characters", {
                            count: formatNumber(tr.character_count, locale, 0),
                          })}`
                        : ""
                    }`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate(target);
                    }}
                  >
                    {tierLabel ? (
                      <span className="v2-trait-wall-tier" aria-hidden="true">
                        {tierLabel}
                      </span>
                    ) : null}
                    {mc ? (
                      <span
                        className={`v2-char-mod-badge v2-trait-wall-badge ${
                          mc.kind === "added" ? "is-added" : "is-adjusted"
                        }`}
                      >
                        {mc.source}
                      </span>
                    ) : null}
                    <span className="v2-trait-wall-icon">
                      {trIcon ? <img src={trIcon} alt="" loading="lazy" /> : null}
                    </span>
                    <strong>{trName}</strong>
                    {countLabel ? <small>{countLabel}</small> : null}
                  </a>
                );
              };

              return (
                <section key={section.key} className="v2-trait-wall-section">
                  {section.title ? (
                    <header className="v2-trait-section-head">
                      <h2>{section.title}</h2>
                      <span className="v2-trait-section-count">
                        {formatNumber(section.count, locale, 0)}
                      </span>
                      <span className="v2-trait-section-rule" aria-hidden="true" />
                    </header>
                  ) : null}
                  <div className="v2-trait-wall-grid">
                    {section.blocks.map((block) => {
                      if (block.kind === "family") {
                        const spanClass =
                          block.items.length >= 4
                            ? "is-span-4"
                            : block.items.length === 3
                              ? "is-span-3"
                              : "";
                        return (
                          <div
                            key={`fam:${block.items[0].key}`}
                            className={`v2-trait-family-box ${spanClass}`}
                          >
                            {block.items.map((item, idx) =>
                              renderTraitCard(
                                item,
                                CHARACTER_TRAIT_TIER_ROMAN[idx] || String(idx + 1),
                              ),
                            )}
                          </div>
                        );
                      }
                      return renderTraitCard(block.items[0]);
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )
      ) : selectedCharacter ? (
        <CharacterDetailView
          character={selectedCharacter}
          portraitsMap={portraitsMap}
          byTag={byTag}
          byCulture={byCulture}
          byReligion={byReligion}
          byInterestGroup={byInterestGroup}
          byIdeology={byIdeology}
          byTrait={byTrait}
          byCompany={byCompany}
          byStateRegion={byStateRegion}
          byGeoRegion={byGeoRegion}
          byLaw={byLaw}
          byJournal={byJournal}
          byEvent={byEvent}
          byDecision={byDecision}
          onBack={() =>
            navigate("/character", {
              query: buildCurrentListQuery(),
            })
          }
        />
      ) : filteredCharacters.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>{t("v2.noResults")}</p>
        </div>
      ) : (
        <>
          {/* Pagination Top */}
          {renderPaginationBar("top")}

          {viewMode === "gallery" ? (
            <section
              className="v2-char-gallery-grid"
              style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}
            >
              {pageSlice.map((ch) => {
                const name = getCharacterDisplayName(ch, i18n);
                const portrait = resolveCharacterPortrait(ch, portraitsMap, route.siteId);
                const tags = getCharacterOrderedCountryTags(ch);
                const firstCountry = tags[0] ? byTag.get(tags[0]) : undefined;
                const countryLabel = firstCountry
                  ? getCountryDisplayName(firstCountry, countryNameCtx).displayName ||
                    entityText(i18n, firstCountry, "name", tags[0])
                  : tags[0] || "";
                const roleLabel = ch.primary_role ? getCharacterRoleLabel(ch.primary_role, i18n) : "";
                const timeText = getCharacterTimeWindowSummary(ch, locale);
                const target = `/character/${encodeURIComponent(ch.key)}`;
                return (
                  <a
                    key={ch.key}
                    href={buildHref(target)}
                    className="v2-char-gallery-card"
                    onClick={(e) => {
                      if ((e.target as HTMLElement | null)?.closest?.("[data-lightbox-trigger]")) return;
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate(target);
                    }}
                  >
                    <div className="v2-char-gallery-frame">
                      <img
                        src={portrait ? portrait.portrait : CHARACTER_DEFAULT_PORTRAIT_URL}
                        alt={name}
                        data-lightbox-caption={name}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          if (e.currentTarget.dataset.fb !== "1") {
                            e.currentTarget.dataset.fb = "1";
                            e.currentTarget.src = CHARACTER_DEFAULT_PORTRAIT_URL;
                          }
                        }}
                      />
                      {portrait ? (
                        <button
                          type="button"
                          className="v2-char-gallery-zoom-btn"
                          data-lightbox-trigger="true"
                          title={t("v2.lightbox.title", "Image Preview")}
                          aria-label={t("v2.lightbox.title", "Image Preview")}
                        >
                          <LucideIcon name="zoom-in" size={14} />
                        </button>
                      ) : null}
                    </div>
                    <div className="v2-char-gallery-caption">
                      <strong title={name}>{name}</strong>
                      <small>{[countryLabel, roleLabel, timeText].filter(Boolean).join(" · ") || ch.key}</small>
                    </div>
                  </a>
                );
              })}
            </section>
          ) : (
            <section
              className="v2-char-card-grid"
              style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}
            >
              {pageSlice.map((ch) => {
                const name = getCharacterDisplayName(ch, i18n);
                const portrait = resolveCharacterPortrait(ch, portraitsMap, route.siteId);
                const mc = getCharacterModChange(ch, route.siteId);
                const tags = getCharacterOrderedCountryTags(ch);
                const firstTag = tags[0];
                const firstCountry = firstTag ? byTag.get(firstTag) : undefined;
                const countryLabel = firstCountry
                  ? getCountryDisplayName(firstCountry, countryNameCtx).displayName ||
                    entityText(i18n, firstCountry, "name", firstTag)
                  : firstTag || "";
                const ig = ch.interest_group_key ? byInterestGroup.get(ch.interest_group_key) : undefined;
                const ideology = ch.ideology_key ? byIdeology.get(ch.ideology_key) : undefined;
                const timeText = getCharacterTimeWindowSummary(ch, locale);
                const target = `/character/${encodeURIComponent(ch.key)}`;

                return (
                  <a
                    key={ch.key}
                    href={buildHref(target)}
                    className="v2-char-card"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate(target);
                    }}
                  >
                    <div className="v2-char-avatar-box">
                      <img
                        className={portrait ? "is-portrait" : "is-fallback"}
                        src={portrait ? portrait.thumb : CHARACTER_DEFAULT_PORTRAIT_URL}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          if (e.currentTarget.dataset.fb !== "1") {
                            e.currentTarget.dataset.fb = "1";
                            e.currentTarget.className = "is-fallback";
                            e.currentTarget.src = CHARACTER_DEFAULT_PORTRAIT_URL;
                          }
                        }}
                      />
                    </div>

                    <div className="v2-char-card-body">
                      <div className="v2-char-card-head">
                        <strong className="v2-char-card-name" title={name}>{name}</strong>
                        <span className="v2-char-card-badges">
                          {(ch.dlc_keys || []).slice(0, 2).map((dk) => {
                            const dlc = getCharacterDlcInfo(dk, i18n);
                            return dlc.iconUrl ? (
                              <span key={dk} className="v2-char-dlc-dot" title={dlc.name}>
                                <img src={dlc.iconUrl} alt="" />
                              </span>
                            ) : null;
                          })}
                          {mc ? (
                            <span className={`v2-char-mod-badge ${mc.kind === "added" ? "is-added" : "is-adjusted"}`}>
                              {mc.source} {mc.kind === "added" ? (tLocale(locale, "v2.ui.c6017d21", "New")) : tLocale(locale, "v2.ui.d3cb1e61", "Mod")}
                            </span>
                          ) : null}
                        </span>
                      </div>

                      <div className="v2-char-card-meta">
                        {firstTag ? (
                          <span className="v2-char-country-chip" title={`${countryLabel} [${firstTag}]`}>
                            <code>{firstTag}</code>
                            <span>{countryLabel}</span>
                          </span>
                        ) : null}
                        {tags.length > 1 ? (
                          <span className="v2-muted v2-num" style={{ fontSize: "12px" }}>+{tags.length - 1}</span>
                        ) : null}
                        <span className="v2-char-icon-strip">
                          {(ch.roles || []).map((r) => (
                            <img
                              key={r}
                              className="v2-char-mini-icon"
                              src={resolveCharacterRoleIconUrl(r)}
                              alt=""
                              title={getCharacterRoleLabel(r, i18n)}
                              loading="lazy"
                            />
                          ))}
                          {ig && interestGroupIconUrl(ig.texture) ? (
                            <img
                              className="v2-char-mini-icon"
                              src={interestGroupIconUrl(ig.texture)}
                              alt=""
                              title={entityText(i18n, ig, "name", ig.key)}
                              loading="lazy"
                            />
                          ) : null}
                          {ideology && resolveIdeologyIconUrl(ideology.icon, route.siteId) ? (
                            <img
                              className="v2-char-mini-icon"
                              src={resolveIdeologyIconUrl(ideology.icon, route.siteId)}
                              alt=""
                              title={entityText(i18n, ideology, "name", ideology.key)}
                              loading="lazy"
                              onError={(e) => {
                                const img = e.currentTarget;
                                const step = img.dataset.fb || "";
                                if (!step) {
                                  img.dataset.fb = "1";
                                  const mainUrl = resolveIdeologyIconUrl(ideology.icon, "vic3");
                                  if (mainUrl && img.getAttribute("src") !== mainUrl) {
                                    img.src = mainUrl;
                                    return;
                                  }
                                }
                                if (img.dataset.fb !== "2") {
                                  img.dataset.fb = "2";
                                  if (img.getAttribute("src") !== "/assets/ideologies/no_ideology.png") {
                                    img.src = "/assets/ideologies/no_ideology.png";
                                    return;
                                  }
                                }
                                img.style.display = "none";
                              }}
                            />
                          ) : null}
                        </span>
                      </div>

                      {(ch.traits || []).length > 0 ? (
                        <div className="v2-char-traits-strip">
                          {(ch.traits || []).slice(0, 7).map((tKey) => {
                            const trait = byTrait.get(tKey);
                            const icon = resolveCharacterTraitIconUrl(trait, route.siteId);
                            if (!icon) return null;
                            return (
                              <img
                                key={tKey}
                                className="v2-char-trait-mini-icon"
                                src={icon}
                                alt=""
                                title={getCharacterTraitName(trait || tKey, byTrait, i18n)}
                                loading="lazy"
                              />
                            );
                          })}
                        </div>
                      ) : null}

                      {timeText ? <div className="v2-char-card-time">{timeText}</div> : null}
                    </div>
                  </a>
                );
              })}
            </section>
          )}

          {/* Pagination Bottom */}
          {renderPaginationBar("bottom")}
        </>
      )}
    </div>
  );
}
