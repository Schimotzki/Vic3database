function matchesCountryFilters(country) {
  if (!matchesVictorianCenturyChange(country)) return false;
  if (state.omitDecentralizedTags && country.countryType === "decentralized") return false;
  if (state.flags.size > 0) {
    for (const key of state.flags) {
      if (key === "isCivilWar") {
        if (!countryCivilWarMatch(country)) return false;
      } else if (country[key] !== "是") return false;
    }
  }
  if (state.tiers.size > 0 && !state.tiers.has(country.tier)) return false;
  if (state.types.size > 0 && !state.types.has(country.countryType)) return false;
  if (!matchesRefSet(state.strategicRegions, country.locationStrategicRegions)) return false;
  if (!matchesRefSet(state.heritageGroups, country.primaryCultureHeritageGroups)) return false;
  if (!matchesRefSet(state.heritages, country.primaryCultureHeritages)) return false;
  if (!matchesRefSet(state.languageGroups, country.primaryCultureLanguageGroups)) return false;
  if (!matchesRefSet(state.languages, country.primaryCultureLanguages)) return false;
  if (state.tradition && !(country.primaryCultureTraditions || []).some((trait) => trait.key === state.tradition)) return false;
  return matchesSearchBlob(countrySearchBlob(country));
}

function countryCivilWarMatch(country) {
  if (country.isCivilWar || country.is_civil_war || country.civil_war) return true;
  return /civil_war/i.test([country.tag, country.name, entityText(country), country.key].filter(Boolean).join(" "));
}

function isIndigenousCulture(culture) {
  return [culture?.heritage_group?.key, culture?.heritage?.group_key]
    .filter(Boolean)
    .some((key) => key === "heritage_group_indigenous_american" || key === "heritage_group_indigenous_oceanic");
}

function matchesCultureFilters(culture) {
  if (!matchesVictorianCenturyChange(culture)) return false;
  if (state.omitIndigenousLanguagesCultures && isIndigenousCulture(culture)) return false;
  if (!matchesCultureSelection(culture)) return false;
  return matchesSearchBlob(cultureSearchBlob(culture));
}

function matchesStateRegionFilters(stateRegion) {
  if (!matchesVictorianCenturyChange(stateRegion)) return false;
  if (!matchesRefSet(state.strategicRegions, stateRegion.strategic_regions)) return false;
  if (state.view === "region" && state.selectedGeographicRegion) {
    const region = byGeographicRegion.get(state.selectedGeographicRegion);
    if (region) {
      const stateKeys = new Set(geographicRegionStateRegions(region).map((item) => item.key));
      if (!stateKeys.has(stateRegion.key)) return false;
    }
  }
  if (!matchesResourceFilters(stateRegion)) return false;
  if (!matchesStateTraitFilters(stateRegion)) return false;
  return matchesSearchBlob(stateRegionSearchBlob(stateRegion));
}

function matchesStrategicRegionFilters(region) {
  if (!matchesVictorianCenturyChange(region)) return false;
  if (state.strategicRegions.size > 0 && !state.strategicRegions.has(region.key)) return false;
  if (state.resourceFilters.size > 0 && !strategicRegionHasMatchingResource(region)) return false;
  return matchesSearchBlob(strategicRegionSearchBlob(region));
}

function matchesGeographicRegionFilters(region) {
  if (!matchesVictorianCenturyChange(region)) return false;
  if (region.is_current_strategic_region) return false;
  if (state.strategicRegions.size > 0 && !geographicRegionStrategicRegionKeys(region).some((key) => state.strategicRegions.has(key))) return false;
  if (state.resourceFilters.size > 0 && !geographicRegionStateRegions(region).some(matchesResourceFilters)) return false;
  return matchesSearchBlob(geographicRegionSearchBlob(region));
}

function companyOwnershipCategoryKey(company) {
  return company?.category || "capitalist_owned";
}

const COMPANY_CULTURE_COUNTRY_RESTRICTION_RE = /\b(?:country_has_primary_culture|any_primary_culture|was_formed_from|cultural_acceptance_base)\b|\bc:[A-Z0-9_]+\s*\?=\s*(?:this|root)\b|\b(?:this|root)\s*\?=\s*c:[A-Z0-9_]+\b/i;

function companyHasRawScripts(company) {
  return company?.potential_raw != null || company?.attainable_raw != null || company?.possible_raw != null;
}

function companyCultureTraitRef(traitKey) {
  if (!traitKey) return null;
  for (const culture of typeof cultures !== "undefined" ? cultures : []) {
    if (culture?.heritage?.key === traitKey) return { ...culture.heritage, isTrait: true };
    if (culture?.language?.key === traitKey) return { ...culture.language, isTrait: true };
    for (const tradition of culture?.traditions || []) {
      if (tradition?.key === traitKey) return { ...tradition, isTrait: true };
    }
  }
  return { key: traitKey, isTrait: true, loc: { name: `culture_trait:${traitKey}.name` } };
}

function companyHasCultureOrCountryRestriction(company) {
  if (!company) return false;
  if (!companyHasRawScripts(company)) {
    return (company.referenced_cultures?.length || 0) > 0 || (company.referenced_countries?.length || 0) > 0;
  }
  const scripts = [company.potential_raw, company.attainable_raw, company.possible_raw].filter(Boolean).join("\n");
  return COMPANY_CULTURE_COUNTRY_RESTRICTION_RE.test(scripts);
}

function companyRestrictionRefs(company) {
  if (!company || !companyHasCultureOrCountryRestriction(company)) {
    return { cultures: [], countries: [] };
  }
  if (!companyHasRawScripts(company)) {
    return {
      cultures: (company.referenced_cultures || []).slice(),
      countries: (company.referenced_countries || []).slice(),
    };
  }
  const scripts = [company.potential_raw, company.attainable_raw, company.possible_raw].filter(Boolean).join("\n");
  const refCultureMap = new Map((company.referenced_cultures || []).filter((item) => item?.key).map((item) => [item.key, item]));
  const refCountryMap = new Map((company.referenced_countries || []).filter((item) => item?.tag || item?.key).map((item) => [item.tag || item.key, item]));
  const cultureKeys = new Set();
  const countryTags = new Set();
  const traitKeys = new Set();

  for (const match of scripts.matchAll(/\bcountry_has_primary_culture\s*=\s*cu:([a-z0-9_]+)/gi)) {
    cultureKeys.add(match[1]);
  }
  for (const match of scripts.matchAll(/\bcultural_acceptance_base\s*=\s*\{[^}]*\btarget\s*=\s*cu:([a-z0-9_]+)/gi)) {
    cultureKeys.add(match[1]);
  }
  for (const match of scripts.matchAll(/\bany_primary_culture\s*=\s*\{([\s\S]*?)\}/gi)) {
    const block = match[1] || "";
    for (const traitMatch of block.matchAll(/\bhas_discrimination_trait\s*=\s*([a-z0-9_]+)/gi)) {
      traitKeys.add(traitMatch[1]);
    }
    for (const cuMatch of block.matchAll(/\bcu:([a-z0-9_]+)/gi)) {
      cultureKeys.add(cuMatch[1]);
    }
  }
  for (const match of scripts.matchAll(/\bc:([A-Z0-9_]+)\s*\?=\s*(?:this|root)\b|\b(?:this|root)\s*\?=\s*c:([A-Z0-9_]+)\b|\bwas_formed_from\s*=\s*([A-Z0-9_]+)\b/gi)) {
    const tag = (match[1] || match[2] || match[3] || "").toUpperCase();
    if (tag) countryTags.add(tag);
  }

  const resolvedCultures = [...cultureKeys].map((key) => (
    refCultureMap.get(key)
    || (typeof byCulture !== "undefined" ? byCulture.get(key) : null)
    || { key, loc: { name: `culture:${key}.name` } }
  ));
  for (const traitKey of traitKeys) {
    const traitRef = companyCultureTraitRef(traitKey);
    if (traitRef) resolvedCultures.push(traitRef);
  }
  if (!resolvedCultures.length && /\bany_primary_culture\b/i.test(scripts)) {
    resolvedCultures.push(...(company.referenced_cultures || []));
  }

  const resolvedCountries = [...countryTags].map((tag) => (
    refCountryMap.get(tag)
    || (typeof byTag !== "undefined" ? byTag.get(tag) : null)
    || { tag, key: tag }
  ));

  return { cultures: resolvedCultures, countries: resolvedCountries };
}

function companyMatchesCountryPerspective(company, country) {
  if (!country) return true;
  if (!companyHasCultureOrCountryRestriction(company)) return true;
  const refs = companyRestrictionRefs(company);
  const hasCountries = refs.countries.length > 0;
  const hasCultures = refs.cultures.length > 0;
  if (!hasCountries && !hasCultures) return true;

  const allowedTags = new Set([country.tag, ...(country.canFormTags || [])].filter(Boolean));
  const allowedCulturesAndTraits = new Set();
  const addCultureKey = (key) => {
    if (!key) return;
    allowedCulturesAndTraits.add(key);
    if (typeof byCulture !== "undefined" && byCulture.has(key)) {
      const c = byCulture.get(key);
      if (c?.heritage?.key) allowedCulturesAndTraits.add(c.heritage.key);
      if (c?.heritage?.group_key) allowedCulturesAndTraits.add(c.heritage.group_key);
      if (c?.language?.key) allowedCulturesAndTraits.add(c.language.key);
      if (c?.language?.group_key) allowedCulturesAndTraits.add(c.language.group_key);
      for (const tr of c?.traits || []) {
        if (tr?.key) allowedCulturesAndTraits.add(tr.key);
        if (tr?.group_key) allowedCulturesAndTraits.add(tr.group_key);
      }
    }
  };
  for (const key of country.primaryCultures || []) addCultureKey(key);
  for (const list of [
    country.primaryCultureTraits,
    country.primaryCultureHeritages,
    country.primaryCultureLanguages,
    country.primaryCultureTraditions,
  ]) {
    for (const tr of list || []) {
      if (typeof tr === "string") {
        allowedCulturesAndTraits.add(tr);
      } else {
        if (tr?.key) allowedCulturesAndTraits.add(tr.key);
        if (tr?.group_key) allowedCulturesAndTraits.add(tr.group_key);
      }
    }
  }

  const countryHit = hasCountries && refs.countries.some((item) => allowedTags.has(item.tag || item.key));
  const cultureHit = hasCultures && refs.cultures.some((item) => allowedCulturesAndTraits.has(item.key));
  if (hasCountries && hasCultures) return countryHit || cultureHit;
  return hasCountries ? countryHit : cultureHit;
}

function companyRequiresIncorporation(company) {
  const scripts = [company?.potential_raw, company?.attainable_raw, company?.possible_raw].filter(Boolean).join("\n");
  return /\bis_incorporated\s*=\s*yes\b/.test(scripts);
}

function resolveIncorporationYearsFallback(stateRegion, country) {
  if (!stateRegion || !country) return 25;
  if (typeof countryIncorporationForStateRegion === "function") {
    const result = countryIncorporationForStateRegion(stateRegion, country);
    if (Number.isFinite(result?.years)) return result.years;
  }
  const resolveCulture = (ref) => {
    const key = ref?.key || ref;
    if (!key) return typeof ref === "object" ? ref : null;
    if (typeof byCulture !== "undefined" && byCulture.has(key)) return byCulture.get(key);
    return typeof ref === "object" ? ref : { key };
  };
  const homelandCultures = (stateRegion.homeland_cultures || []).map(resolveCulture).filter(Boolean);
  const primaryCultures = (country.primaryCultures || []).map(resolveCulture).filter(Boolean);
  if (!homelandCultures.length || !primaryCultures.length) return 25;
  let best = 25;
  for (const homeland of homelandCultures) {
    let years = 25;
    for (const primary of primaryCultures) {
      if (homeland.key && homeland.key === primary.key) { years = 2; break; }
    }
    if (years > 5) {
      for (const primary of primaryCultures) {
        if (homeland.heritage?.key && homeland.heritage.key === primary.heritage?.key
          && homeland.language?.key && homeland.language.key === primary.language?.key) {
          years = 5;
          break;
        }
      }
    }
    if (years > 10) {
      for (const primary of primaryCultures) {
        const sameHeritage = Boolean(homeland.heritage?.key && homeland.heritage.key === primary.heritage?.key);
        const sameLanguage = Boolean(homeland.language?.key && homeland.language.key === primary.language?.key);
        if (sameHeritage || sameLanguage) { years = 10; break; }
      }
    }
    if (years > 15) {
      const homelandTraditions = new Set(
        (homeland.traditions || [])
          .map((item) => item?.key || (typeof item === "string" ? item : ""))
          .filter(Boolean),
      );
      for (const primary of primaryCultures) {
        const sameHeritageGroup = Boolean(homeland.heritage?.group_key && homeland.heritage.group_key === primary.heritage?.group_key);
        const sameLanguageGroup = Boolean(homeland.language?.group_key && homeland.language.group_key === primary.language?.group_key);
        const sameTradition = homelandTraditions.size > 0 && (primary.traditions || []).some((item) => {
          const key = item?.key || (typeof item === "string" ? item : "");
          return Boolean(key && homelandTraditions.has(key));
        });
        if (sameHeritageGroup || sameLanguageGroup || sameTradition) { years = 15; break; }
      }
    }
    if (years < best) best = years;
  }
  return best;
}

function parseCompanyTriggerBlocks(raw) {
  const roots = [];
  const stack = [{ key: "ROOT", children: roots, bodyStart: 0, body: "" }];
  const tokenPattern = /([a-zA-Z0-9_:]+)\s*\??=\s*\{|\}/g;
  let match;
  while ((match = tokenPattern.exec(raw)) !== null) {
    if (match[0] === "}") {
      if (stack.length > 1) {
        const node = stack.pop();
        node.body = raw.slice(node.bodyStart, match.index);
      }
      continue;
    }
    const node = {
      key: match[1],
      children: [],
      bodyStart: match.index + match[0].length,
      body: "",
    };
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  }
  return roots;
}

function extractIncorporationStateKeysFromBody(body) {
  const keys = new Set();
  const addStateKey = (stateKey) => {
    if (!stateKey) return;
    if (typeof seaStateRegionKeys !== "undefined" && seaStateRegionKeys.has(stateKey)) return;
    keys.add(stateKey);
  };
  for (const m of body.matchAll(/\b(?:state_region\s*=\s*s:|region\s*=\s*)(STATE_[A-Z0-9_]+)\b/g)) {
    addStateKey(m[1]);
  }
  if (typeof byStrategicRegion !== "undefined") {
    for (const m of body.matchAll(/\bregion\s*=\s*sr:(region_[a-z0-9_]+)\b/g)) {
      const sr = byStrategicRegion.get(m[1]);
      for (const ref of sr?.states || []) addStateKey(ref?.key);
    }
  }
  for (const m of body.matchAll(/\bis_in_geographic_region\s*=\s*(geographic_region_[a-z0-9_]+)\b/g)) {
    const geoKey = m[1];
    if (typeof byGeographicRegion !== "undefined") {
      const gr = byGeographicRegion.get(geoKey);
      for (const ref of gr?.state_regions || []) addStateKey(ref?.key);
    }
    if (typeof COMPANY_LOCATION_GEOGRAPHIC_REGION_STRATEGIC_REGIONS !== "undefined" && typeof byStrategicRegion !== "undefined") {
      for (const srKey of COMPANY_LOCATION_GEOGRAPHIC_REGION_STRATEGIC_REGIONS[geoKey] || []) {
        const sr = byStrategicRegion.get(srKey);
        for (const ref of sr?.states || []) addStateKey(ref?.key);
      }
    }
  }
  if (typeof stateRegions !== "undefined") {
    const homelandCultures = new Set([...body.matchAll(/\bis_homeland\s*=\s*cu:([a-z0-9_]+)\b/g)].map((m) => m[1]));
    if (homelandCultures.size) {
      for (const sr of stateRegions) {
        if ((sr?.homeland_cultures || []).some((c) => homelandCultures.has(c?.key || c))) addStateKey(sr.key);
      }
    }
    const traits = new Set([...body.matchAll(/\bhas_state_trait\s*=\s*(state_trait_[a-z0-9_]+)\b/g)].map((m) => m[1]));
    if (traits.size) {
      for (const sr of stateRegions) {
        if ((sr?.traits || []).some((tr) => traits.has(tr?.key || tr))) addStateKey(sr.key);
      }
    }
  }
  return [...keys];
}

function companyIncorporationRequirementGroups(company) {
  if (!companyRequiresIncorporation(company)) return [];
  const raw = [company?.potential_raw, company?.attainable_raw, company?.possible_raw].filter(Boolean).join("\n");
  const incPattern = /\bis_incorporated\s*=\s*yes\b/;
  const groups = [];
  const seenSignatures = new Set();
  const pushGroup = (stateKeys, count = 1) => {
    const uniqueKeys = [...new Set(stateKeys)].filter(Boolean).sort();
    if (!uniqueKeys.length) return;
    const normalizedCount = Math.max(1, Number(count) || 1);
    const sig = `${normalizedCount}:${uniqueKeys.join(",")}`;
    if (seenSignatures.has(sig)) return;
    seenSignatures.add(sig);
    groups.push({ stateKeys: uniqueKeys, count: normalizedCount });
  };

  const collectFromNodes = (nodes) => {
    for (const node of nodes || []) {
      if (!incPattern.test(node.body)) continue;
      if (node.key === "OR") {
        // OR 块中只要有任意分支不需要整合，即无需强制整合
        const branches = node.children || [];
        if (branches.length > 0 && branches.every((branch) => incPattern.test(branch.body))) {
          const branchGroups = [];
          for (const branch of branches) {
            const sub = [];
            const prevLen = groups.length;
            collectFromNodes([branch]);
            while (groups.length > prevLen) sub.push(groups.pop());
            branchGroups.push(...sub);
          }
          const unionKeys = branchGroups.flatMap((g) => g.stateKeys);
          pushGroup(unionKeys, 1);
        }
        continue;
      }
      if (/^s:(STATE_[A-Z0-9_]+)$/.test(node.key)) {
        const stateKey = node.key.slice(2);
        if (typeof seaStateRegionKeys === "undefined" || !seaStateRegionKeys.has(stateKey)) {
          pushGroup([stateKey], 1);
        }
        continue;
      }
      if (node.key === "any_scope_state" || node.key === "any_state" || node.key === "has_building_levels_in_state_region") {
        const stateKeys = extractIncorporationStateKeysFromBody(node.body);
        if (stateKeys.length) {
          const countMatch = node.body.match(/\bcount\s*>=\s*(\d+)/);
          pushGroup(stateKeys, countMatch ? Number(countMatch[1]) : 1);
        }
        continue;
      }
      if (node.children.length) {
        collectFromNodes(node.children);
      }
    }
  };

  collectFromNodes(parseCompanyTriggerBlocks(raw));
  return groups;
}

function countryStartingCoreStateKeys(country) {
  const keys = new Set();
  if (!country) return keys;
  const primarySet = new Set((country.primaryCultures || []).map((item) => item?.key || item).filter(Boolean));
  if (!primarySet.size || typeof byStateRegion === "undefined") return keys;
  for (const stateKey of country.startingStates || []) {
    if (!stateKey) continue;
    const sr = byStateRegion.get(stateKey);
    const homelands = (sr?.homeland_cultures || []).map((c) => c?.key || c).filter(Boolean);
    if (homelands.some((cultureKey) => primarySet.has(cultureKey))) {
      keys.add(stateKey);
    }
  }
  return keys;
}

function companyIncorporationYearsForCountry(company, country) {
  const groups = companyIncorporationRequirementGroups(company);
  if (!groups.length) return { requiresIncorporation: false, years: 0, startingOwned: false };
  if (!country) return { requiresIncorporation: true, years: null, startingOwned: false };
  const startingCoreStates = countryStartingCoreStateKeys(country);
  let maxYears = 0;
  for (const group of groups) {
    const candidateYears = [];
    if (typeof byStateRegion !== "undefined") {
      for (const stateKey of group.stateKeys) {
        const sr = byStateRegion.get(stateKey);
        if (!sr) continue;
        if (startingCoreStates.has(stateKey)) {
          candidateYears.push(0);
        } else {
          candidateYears.push(resolveIncorporationYearsFallback(sr, country));
        }
      }
    }
    if (!candidateYears.length) {
      maxYears = Math.max(maxYears, 25);
      continue;
    }
    candidateYears.sort((a, b) => a - b);
    const neededIndex = Math.min(group.count, candidateYears.length) - 1;
    maxYears = Math.max(maxYears, candidateYears[neededIndex]);
  }
  return { requiresIncorporation: true, years: maxYears, startingOwned: maxYears === 0 };
}

const COMPANY_SPECIAL_PREREQUISITE_PATTERNS = [
  ["power_bloc", /\bis_in_power_bloc\s*=\s*yes\b/],
  ["meiji_restoration", /\bhas_variable\s*=\s*japan_restoration_complete\b/],
  ["recognized", /\b(?:NOT|NOR)\s*=\s*\{[^}]*\bis_country_type\s*=\s*unrecognized\b/],
  ["no_sick_man", /\b(?:NOT|NOR)\s*=\s*\{[^}]*\bhas_modifier\s*=\s*sick_man_of_europe\b/],
  ["no_laissez_faire", /\b(?:NOT|NOR)\s*=\s*\{[^}]*\bhas_law_or_variant\s*=\s*law_type:law_laissez_faire\b/],
];

function companySpecialPrerequisiteBadges(company) {
  if (!company) return [];
  const raw = [company.potential_raw, company.attainable_raw, company.possible_raw].filter(Boolean).join("\n");
  if (!raw) return [];
  const badges = [];
  for (const [key, pattern] of COMPANY_SPECIAL_PREREQUISITE_PATTERNS) {
    if (pattern.test(raw)) badges.push(key);
  }
  return badges;
}

function companyApplicableLandStrategicRegionKeys(company) {
  const keys = new Set();
  for (const ref of company?.referenced_strategic_regions || []) {
    if (ref.key && !seaStateRegionKeys.has(ref.key)) keys.add(ref.key);
  }
  for (const ref of company?.referenced_state_regions || []) {
    const sr = byStateRegion.get(ref.key);
    for (const stratRef of sr?.strategic_regions || []) {
      if (stratRef.key && !seaStateRegionKeys.has(stratRef.key)) keys.add(stratRef.key);
    }
  }
  return keys;
}

function companyIsMultiStrategicRegion(company) {
  if (!company) return false;
  const keys = companyApplicableLandStrategicRegionKeys(company);
  return keys.size >= 2;
}

function matchesCompanyCategoryFilters(company) {
  if (!state.companyCategories || state.companyCategories.size === 0) return true;
  return state.companyCategories.has(companyOwnershipCategoryKey(company));
}

function matchesCompanyConditionFilters(company) {
  if (state.companyRestrictionFilter === "restricted" && !companyHasCultureOrCountryRestriction(company)) return false;
  if (state.companyRestrictionFilter === "unrestricted" && companyHasCultureOrCountryRestriction(company)) return false;
  if (state.companyUnincorporatedOnly && companyRequiresIncorporation(company)) return false;
  if (state.companyCrossStrategicRegion && !companyIsMultiStrategicRegion(company)) return false;
  return true;
}

function matchesCompanyRecentUpdateFilter(company) {
  if (state.companyRecentUpdateVersions.size === 0) return true;
  const updates = companyRecentUpdates(company);
  return updates.some((entry) => state.companyRecentUpdateVersions.has(entry.version));
}

function matchesCompanyFilters(company) {
  if (!matchesVictorianCenturyChange(company)) return false;
  if (!matchesCompanyRecentUpdateFilter(company)) return false;
  if (!matchesRefSet(state.strategicRegions, company.referenced_strategic_regions)) return false;
  if (!matchesCompanyGeographicRegionFilter(company)) return false;
  if (!matchesCompanyResourceFilters(company)) return false;
  if (!matchesCompanyKindFilters(company)) return false;
  if (!matchesCompanyCategoryFilters(company)) return false;
  if (!matchesCompanyConditionFilters(company)) return false;
  if (!matchesCompanyPrestigeFilters(company)) return false;
  if (!matchesCompanyDlcFilters(company)) return false;
  return matchesSearchBlob(companySearchBlob(company));
}

function matchesCompanyComposerFilters(company) {
  if (state.companyComposer?.selectedCountryTag && typeof byTag !== "undefined") {
    const selectedCountry = byTag.get(state.companyComposer.selectedCountryTag);
    if (selectedCountry && !companyMatchesCountryPerspective(company, selectedCountry)) return false;
  }
  if (!matchesVictorianCenturyChange(company)) return false;
  if (!matchesCompanyRecentUpdateFilter(company)) return false;
  if (!matchesCompanyResourceFilters(company)) return false;
  if (!matchesCompanyKindFilters(company)) return false;
  if (!matchesCompanyCategoryFilters(company)) return false;
  if (!matchesCompanyConditionFilters(company)) return false;
  if (!matchesCompanyPrestigeFilters(company)) return false;
  if (!matchesCompanyDlcFilters(company)) return false;
  return matchesSearchBlob(companySearchBlob(company));
}

function matchesCompanyGeographicRegionFilter(company) {
  if (state.view !== "company" || !state.selectedGeographicRegion) return true;
  const region = byGeographicRegion.get(state.selectedGeographicRegion);
  if (!region) return true;
  const companyGeographicKeys = new Set((company.referenced_geographic_regions || []).map((item) => item.key).filter(Boolean));
  if (companyGeographicKeys.has(region.key)) return true;
  const stateKeys = new Set(geographicRegionStateRegions(region).map((item) => item.key));
  const companyStateKeys = new Set((company.referenced_state_regions || []).map((item) => item.key).filter(Boolean));
  if ([...companyStateKeys].some((key) => stateKeys.has(key))) return true;
  const strategicKeys = new Set(geographicRegionStrategicRegionKeys(region));
  const companyStrategicKeys = new Set((company.referenced_strategic_regions || []).map((item) => item.key).filter(Boolean));
  return [...companyStrategicKeys].some((key) => strategicKeys.has(key));
}

function matchesIdeologyFilters(ideology) {
  if (!matchesVictorianCenturyChange(ideology)) return false;
  if (!matchesCommonLawAndIdeologyFilter(ideology, "ideology")) return false;
  if (state.ideologyTypes.size > 0 && !state.ideologyTypes.has(ideologyTypeKey(ideology))) return false;
  if (!matchesRefSet(state.ideologyGroups, ideologyInterestGroupRefs(ideology))) return false;
  if (!matchesRefSet(state.ideologyOccurrences, ideologyOccurrenceRefs(ideology))) return false;
  if (!matchesRefSet(state.ideologyLawGroups, ideologyLawGroupRefs(ideology))) return false;
  return matchesSearchBlob(ideologySearchBlob(ideology));
}

function matchesLawFilters(law) {
  if (!matchesVictorianCenturyChange(law)) return false;
  if (!matchesCommonLawAndIdeologyFilter(law, "law")) return false;
  if (state.lawGroups.size > 0 && !state.lawGroups.has(law.group_key)) return false;
  return matchesSearchBlob(lawSearchBlob(law));
}

const lawAmendmentFeatureOptions = [
  "starting",
  "sponsorModifier",
  "taxModifier",
  "scriptEffect",
];

let cachedAmendmentStartingCountryMap = null;
let cachedAmendmentStartingCountrySource = null;
let cachedAmendmentStartingCountryCount = -1;

function resetLawAmendmentStartingCountryCache() {
  cachedAmendmentStartingCountryMap = null;
  cachedAmendmentStartingCountrySource = null;
  cachedAmendmentStartingCountryCount = -1;
}

function lawAmendmentStartingCountries(amendmentKey) {
  if (!amendmentKey) return [];
  if (
    !cachedAmendmentStartingCountryMap
    || cachedAmendmentStartingCountrySource !== countries
    || cachedAmendmentStartingCountryCount !== countries.length
  ) {
    const map = new Map();
    for (const country of countries || []) {
      for (const law of country?.startingLaws || []) {
        for (const am of law?.starting_amendments || []) {
          const key = am?.key || "";
          if (!key) continue;
          if (!map.has(key)) map.set(key, []);
          map.get(key).push({ country, lawKey: law.key });
        }
      }
    }
    for (const entries of map.values()) {
      entries.sort((left, right) => localizedCompare(entityText(left.country), entityText(right.country))
        || String(left.country?.tag || "").localeCompare(String(right.country?.tag || "")));
    }
    cachedAmendmentStartingCountryMap = map;
    cachedAmendmentStartingCountrySource = countries;
    cachedAmendmentStartingCountryCount = countries.length;
  }
  return cachedAmendmentStartingCountryMap.get(amendmentKey) || [];
}

function lawAmendmentFeatureLabel(feature) {
  const fallbacks = {
    starting: "1836 开局启用",
    sponsorModifier: "含发起方集团修正",
    taxModifier: "含分级税率修正",
    scriptEffect: "含生效/废除效果",
  };
  return t(`board.law.amendments.feature.${feature}`, fallbacks[feature] || feature);
}

function lawAmendmentRelatedLawKeys(amendment) {
  const keys = new Set();
  if (amendment?.parent_law) keys.add(amendment.parent_law);
  for (const key of amendment?.allowed_laws || []) {
    if (key) keys.add(key);
  }
  return [...keys];
}

function lawAmendmentRelatedGroupKeys(amendment) {
  const groupKeys = new Set();
  for (const lawKey of lawAmendmentRelatedLawKeys(amendment)) {
    const law = lawByKey.get(lawKey);
    if (law?.group_key) groupKeys.add(law.group_key);
  }
  return groupKeys;
}

function lawAmendmentHasFeature(amendment, feature) {
  if (feature === "starting") return lawAmendmentStartingCountries(amendment?.key).length > 0;
  if (feature === "sponsorModifier") return Boolean((amendment?.sponsor_modifiers || []).length);
  if (feature === "taxModifier") {
    return Boolean(amendment?.tax_modifiers && Object.values(amendment.tax_modifiers).some((list) => Array.isArray(list) && list.length > 0));
  }
  if (feature === "scriptEffect") return Boolean(amendment?.on_activate_raw || amendment?.on_deactivate_raw);
  return false;
}

function lawAmendmentSearchBlob(amendment) {
  const relatedLaws = lawAmendmentRelatedLawKeys(amendment).map((key) => lawByKey.get(key) || { key });
  const relatedGroups = [...lawAmendmentRelatedGroupKeys(amendment)].map((key) => lawGroupByKey.get(key) || { key });
  const taxMods = amendment?.tax_modifiers ? Object.values(amendment.tax_modifiers).flat() : [];
  const allMods = [...(amendment?.modifiers || []), ...(amendment?.sponsor_modifiers || []), ...taxMods];
  const starting = lawAmendmentStartingCountries(amendment?.key);
  return [
    ...searchNames(amendment?.id || `law_amendment:${amendment?.key}`),
    amendment?.key,
    entityText(amendment),
    entityText(amendment, "description", ""),
    fileBaseName(amendment?.source_file),
    ...relatedLaws.flatMap((law) => [law.key, entityText(law)]),
    ...relatedGroups.flatMap((group) => [group.key, entityText(group)]),
    ...allMods.flatMap((modifier) => [modifier.key, entityText(modifier), entityText(modifier, "description", "")]),
    ...starting.flatMap(({ country }) => [country?.tag, entityText(country)]),
    ...conditionSearchParts(amendment?.possible),
    ...conditionSearchParts(amendment?.would_sponsor),
    ...conditionSearchParts(amendment?.can_repeal),
    ...conditionSearchParts(amendment?.ai_will_revoke),
    amendment?.on_activate_raw,
    amendment?.on_deactivate_raw,
  ].filter(Boolean).join(" ").toLowerCase();
}

function matchesLawAmendmentFilters(amendment) {
  if (!matchesVictorianCenturyChange(amendment)) return false;
  for (const feature of state.lawAmendmentFeatures) {
    if (!lawAmendmentHasFeature(amendment, feature)) return false;
  }
  if (state.lawGroups.size > 0) {
    const groups = lawAmendmentRelatedGroupKeys(amendment);
    if (![...state.lawGroups].some((groupKey) => groups.has(groupKey))) return false;
  }
  return matchesSearchBlob(lawAmendmentSearchBlob(amendment));
}

function sortLawAmendments(a, b) {
  const orderA = Number(a?.sort_order ?? Number.MAX_SAFE_INTEGER);
  const orderB = Number(b?.sort_order ?? Number.MAX_SAFE_INTEGER);
  if (orderA !== orderB) return orderA - orderB;
  return localizedCompare(entityText(a), entityText(b)) || String(a?.key || "").localeCompare(String(b?.key || ""));
}

function matchesSearchBlob(blob) {
  const value = String(blob || "");
  if (state.search && !value.includes(state.search)) return false;
  return true;
}

function matchesVictorianCenturyChange(item) {
  return state.victorianCenturyChangeKinds.size === 0 || state.victorianCenturyChangeKinds.has(item?.vc_change_kind);
}

function matchesCompanyKindFilters(company) {
  if (state.companyKinds.size === 0) return true;
  return state.companyKinds.has(companyKindKey(company));
}

function matchesCompanyPrestigeFilters(company) {
  if (state.companyPrestigeGoods.size === 0) return true;
  for (const key of state.companyPrestigeGoods) {
    if (key === "any" && (company.possible_prestige_goods || []).length > 0) return true;
    if (key === "none" && (company.possible_prestige_goods || []).length === 0) return true;
    if (key === prestigeGoodsKindKey(company)) return true;
  }
  return false;
}

function matchesCompanyDlcFilters(company) {
  if (state.companyDlcs.size === 0) return true;
  return state.companyDlcs.has(companyDlcKey(company));
}

function matchesHomelandCultureFilters(cultureRefs) {
  if (!hasCultureSelection()) return true;
  return (cultureRefs || []).some((cultureRef) => {
    const culture = byCulture.get(cultureRef.key);
    return Boolean(culture) && matchesCultureSelection(culture);
  });
}

function hasCultureSelection() {
  return state.strategicRegions.size > 0
    || state.heritageGroups.size > 0
    || state.heritages.size > 0
    || state.languageGroups.size > 0
    || state.languages.size > 0
    || Boolean(state.tradition);
}

function matchingHomelandCulturesForFilters(stateRegion) {
  if (!hasCultureSelection()) return [];
  return (stateRegion.homeland_cultures || [])
    .map((cultureRef) => byCulture.get(cultureRef.key))
    .filter(Boolean)
    .filter(matchesCultureSelection)
    .sort(sortCultures);
}

function matchesCultureSelection(culture) {
  if (!matchesRefSet(state.strategicRegions, culture.homeland_strategic_regions)) return false;
  if (!matchesRefSet(state.heritageGroups, compactRefs([culture.heritage_group]))) return false;
  if (!matchesRefSet(state.heritages, compactRefs([culture.heritage]))) return false;
  if (!matchesRefSet(state.languageGroups, compactRefs([culture.language_group]))) return false;
  if (!matchesRefSet(state.languages, compactRefs([culture.language]))) return false;
  if (state.tradition && !(culture.traditions || []).some((trait) => trait.key === state.tradition)) return false;
  return true;
}

function stateTraitFilterKeys(trait) {
  const categories = new Set((trait?.categories || []).map((category) => category?.key).filter(Boolean));
  const keys = new Set();
  if (categories.has("river") || categories.has("port")) keys.add("waterways");
  if (categories.has("agriculture") || categories.has("terrain_climate")) keys.add("land");
  if (categories.has("resource")) keys.add("resources");
  if ((trait?.required_techs_for_colonization || []).length || (trait?.disabling_technologies || []).length) {
    keys.add("colonial_environment");
  }
  if (trait?.has_mapi) keys.add("mapi");
  return keys;
}

function stateTraitMatchesSelectedFilters(trait) {
  if (state.stateTraitFilters.has("all")) return true;
  const keys = stateTraitFilterKeys(trait);
  return [...state.stateTraitFilters].some((key) => keys.has(key));
}

function matchingStateTraits(stateRegion) {
  if (state.stateTraitFilters.size === 0) return [];
  return (stateRegion?.traits || []).filter(stateTraitMatchesSelectedFilters);
}

function matchesStateTraitFilters(stateRegion) {
  if (state.stateTraitFilters.size === 0) return true;
  return matchingStateTraits(stateRegion).length > 0;
}

function matchesResourceFilters(stateRegion) {
  if (state.resourceFilters.size === 0) return true;
  for (const key of state.resourceFilters) {
    const filter = resourceFilterByKey.get(key);
    if (filter?.mapOnly) return true;
    if (filter && stateRegionMatchesResourceFilter(stateRegion, filter)) return true;
  }
  return false;
}

function matchesCompanyResourceFilters(company) {
  if (state.resourceFilters.size === 0) return true;
  for (const key of state.resourceFilters) {
    const filter = resourceFilterByKey.get(key);
    if (filter && companyMatchesResourceFilter(company, filter)) return true;
  }
  return false;
}

function companyMatchesResourceFilter(company, filter) {
  const mainBuildingKeys = new Set((company.building_types || []).map((item) => item.key));
  const extensionBuildingKeys = new Set((company.extension_building_types || []).map((item) => item.key));
  return resourceFilterBuildingKeys(filter).some((key) => (
    mainBuildingKeys.has(key) || (state.includeIndustryCharter && extensionBuildingKeys.has(key))
  ));
}

function resourceFilterBuildingKeys(filter) {
  return [...(filter.resources || []), ...(filter.arableResources || []), ...(filter.companyBuildings || [])];
}

function strategicRegionHasMatchingResource(region) {
  return (region.states || []).some((stateRef) => {
    const stateRegion = byStateRegion.get(stateRef.key);
    return stateRegion && matchesResourceFilters(stateRegion);
  });
}

function stateRegionMatchesResourceFilter(stateRegion, filter) {
  if (filter.arableResources) {
    const resourceKeys = new Set(filter.arableResources || []);
    return (stateRegion.arable_resources || []).some((item) => resourceKeys.has(item.key));
  }
  const resourceKeys = new Set(filter.resources || []);
  return stateRegionResourceKeys(stateRegion).some((key) => resourceKeys.has(key));
}

function stateRegionResourceKeys(stateRegion) {
  return [
    ...(stateRegion.capped_resources || []),
    ...(stateRegion.discoverable_resources || []),
  ].map((item) => item.key).filter(Boolean);
}

function sortCountries(a, b) {
  if (state.sort === "name") return localizedCompare(entityText(a), entityText(b)) || a.tag.localeCompare(b.tag);
  if (state.sort === "tier") return Number(b.tierPrestige || 0) - Number(a.tierPrestige || 0) || a.tag.localeCompare(b.tag);
  if (state.sort === "states") return b.startingStateCount - a.startingStateCount || a.tag.localeCompare(b.tag);
  return a.tag.localeCompare(b.tag);
}

function sortCultures(a, b) {
  if (state.sort === "name") return localizedCompare(entityText(a), entityText(b)) || a.key.localeCompare(b.key);
  if (state.sort === "homelands") return (b.homeland_state_regions || []).length - (a.homeland_state_regions || []).length || a.key.localeCompare(b.key);
  return a.key.localeCompare(b.key);
}

function sortStateRegions(a, b) {
  if (state.view === "region" && state.resourceFilters.size > 0) {
    return selectedResourceValue(b) - selectedResourceValue(a)
      || firstStrategicRegionOrder(a) - firstStrategicRegionOrder(b)
      || Number(a.numeric_id || Number.MAX_SAFE_INTEGER) - Number(b.numeric_id || Number.MAX_SAFE_INTEGER)
      || a.key.localeCompare(b.key);
  }
  if (state.sort === "name") return localizedCompare(entityText(a), entityText(b)) || a.key.localeCompare(b.key);
  if (state.sort === "region") {
    return firstStrategicRegionOrder(a) - firstStrategicRegionOrder(b)
      || Number(a.numeric_id || Number.MAX_SAFE_INTEGER) - Number(b.numeric_id || Number.MAX_SAFE_INTEGER)
      || a.key.localeCompare(b.key);
  }
  if (state.sort === "resources") return stateRegionResourceCount(b) - stateRegionResourceCount(a) || a.key.localeCompare(b.key);
  return Number(a.numeric_id || Number.MAX_SAFE_INTEGER) - Number(b.numeric_id || Number.MAX_SAFE_INTEGER) || a.key.localeCompare(b.key);
}

function sortGeographicRegions(a, b) {
  if (state.sort === "name") return localizedCompare(geographicRegionDisplayName(a), geographicRegionDisplayName(b)) || a.key.localeCompare(b.key);
  if (state.sort === "region") {
    return firstGeographicStrategicRegionOrder(a) - firstGeographicStrategicRegionOrder(b)
      || localizedCompare(geographicRegionDisplayName(a), geographicRegionDisplayName(b))
      || a.key.localeCompare(b.key);
  }
  if (state.sort === "resources") return geographicRegionStateRegions(b).length - geographicRegionStateRegions(a).length || a.key.localeCompare(b.key);
  return a.key.localeCompare(b.key);
}

function firstGeographicStrategicRegionOrder(region) {
  const values = geographicRegionStrategicRegionKeys(region).map((key) => orderValue(strategicRegionOrderByKey, key));
  return Math.min(...values, Number.MAX_SAFE_INTEGER);
}

function selectedResourceValue(stateRegion) {
  let total = 0;
  for (const key of state.resourceFilters) {
    const filter = resourceFilterByKey.get(key);
    const resourceKey = (filter?.resources || filter?.arableResources || [])[0] || key;
    total += Number(stateRegionResourceValue(stateRegion, resourceKey).value || 0);
  }
  return total;
}

function sortCompanies(a, b) {
  if (state.sort === "name") return localizedCompare(entityText(a), entityText(b)) || a.key.localeCompare(b.key);
  if (state.sort === "kind") return Number(b.flavored_company) - Number(a.flavored_company) || a.key.localeCompare(b.key);
  if (state.sort === "buildings") {
    return ((b.building_types || []).length + (b.extension_building_types || []).length)
      - ((a.building_types || []).length + (a.extension_building_types || []).length)
      || a.key.localeCompare(b.key);
  }
  return a.key.localeCompare(b.key);
}

function sortIdeologies(a, b) {
  if (state.sort === "name") return localizedCompare(entityText(a), entityText(b)) || a.key.localeCompare(b.key);
  if (state.sort === "type") {
    return orderValue(ideologyTypeOrder, ideologyTypeKey(a)) - orderValue(ideologyTypeOrder, ideologyTypeKey(b))
      || localizedCompare(entityText(a), entityText(b))
      || a.key.localeCompare(b.key);
  }
  if (state.sort === "laws") return lawStanceCount(b) - lawStanceCount(a) || a.key.localeCompare(b.key);
  return a.key.localeCompare(b.key);
}

function renderLawDetail(law) {
  if (!law) {
    els.detail.innerHTML = `<p class="empty">${t("board.law.empty", "没有匹配结果。")}</p>`;
    return;
  }
  const group = lawGroupByKey.get(law.group_key);
  const stances = lawIdeologyStances(law);
  els.detail.innerHTML = `
    <div class="detail-title law-detail-title">
      ${detailBackButton("law")}
      <div class="detail-title-main law-detail-title-main">
        ${lawIconHtml(law, "law-icon law-detail-icon")}
        <div class="law-detail-heading-copy">
          <h2>${escapeHtml(lawDisplayName(law))}</h2>
          <div class="detail-title-meta">
            <span class="tag">${escapeHtml(law.key)}</span>
            ${victorianCenturyBadge(law)}
          </div>
        </div>
      </div>
    </div>
    <h3>${t("board.law.base", "基础")}</h3>
    <dl class="field-grid">
      ${field(t("board.law.group", "法律组"), conceptPill({ label: entityText(group || law, group ? "name" : "groupName", law.group_key), className: "tag-law", title: law.group_key, kind: "lawGroup", key: law.group_key }))}
      ${field(t("board.law.progressiveness", "进步度"), lawProgressivenessLabel(law.progressiveness))}
      ${field(t("board.law.requiredTechnologies", "前置科技"), refItemsPills(law.unlocking_technologies, "technology", "tag-technology"))}
      ${field(t("board.law.mutuallyExclusiveLaws", "互斥法律"), lawPills(law.disallowing_laws || []))}
      ${(law.disallowed_buildings || []).length ? field(t("board.law.disallowedBuildings", "禁止建造建筑"), `<span class="link-list">${law.disallowed_buildings.map((item) => buildingPill(item)).join("")}</span>`) : ""}
      ${(law.removed_buildings_on_activate || []).length ? field(t("board.law.removedBuildingsOnActivate", "通过时拆除建筑"), `<span class="link-list">${law.removed_buildings_on_activate.map((item) => buildingPill(item)).join("")}</span>`) : ""}
      ${field(t("board.law.sourceFile", "来源文件"), escapeHtml(fileBaseName(law.source_file)))}
    </dl>
    <h3>${t("board.law.effects", "效果")}</h3>
    ${lawEffectListHtml(law)}
    ${lawAmendmentDetailsHtml(law.amendments)}
    <h3>${t("board.law.ideologyStances", "意识形态态度")}</h3>
    ${lawIdeologyStanceHtml(stances)}
    <h3>${t("board.law.conditions", "条件")}</h3>
    ${typeof renderLawConditionInterpreterHtml === "function"
      ? (renderLawConditionInterpreterHtml(law, group) || `<p class="empty compact">${escapeHtml(localeRuntime.current === "zh-Hans" ? "无额外条件限制。" : "No additional restrictions.")}</p>`)
      : `${conditionDetails(t("board.law.visibleCondition", "可见条件"), law.is_visible)}
    ${conditionDetails(t("board.law.enactCondition", "颁布条件"), law.can_enact)}
    ${conditionDetails(t("board.law.groupEnableCondition", "法律组启用条件"), group?.enable)}
    ${conditionDetails(t("board.law.groupChangeCondition", "法律组变更条件"), group?.change_allowed_trigger)}`}
  `;
}

function lawAmendmentTaxTableHtml(taxModifiers) {
  if (!taxModifiers) return "";
  const levels = [
    ["very_low", t("board.law.amendments.taxLevel.very_low", "极低税率")],
    ["low", t("board.law.amendments.taxLevel.low", "低税率")],
    ["medium", t("board.law.amendments.taxLevel.medium", "中等税率")],
    ["high", t("board.law.amendments.taxLevel.high", "高税率")],
    ["very_high", t("board.law.amendments.taxLevel.very_high", "极高税率")],
  ];
  const rows = levels.map(([key, label]) => {
    const list = taxModifiers[key] || [];
    if (!list.length) return "";
    const values = list.map((modifier) => {
      const modLabel = modifierNameLabel(modifier);
      const modValue = modifierValueLabel(modifier);
      return `<span class="law-amendment-tax-entry"><span>${escapeHtml(modLabel)}</span>${modValue ? ` <strong class="law-effect-value ${lawEffectClassName(modifier)}">${escapeHtml(modValue)}</strong>` : ""}</span>`;
    }).join("、");
    return `<tr><th scope="row">${escapeHtml(label)}</th><td>${values}</td></tr>`;
  }).filter(Boolean).join("");
  if (!rows) return "";
  return `<h4 class="law-amendment-effect-subtitle">${escapeHtml(t("board.law.amendments.taxEffects", "分级税率效果"))}</h4>
    <table class="law-amendment-tax-table"><tbody>${rows}</tbody></table>`;
}

function lawAmendmentStartingCountriesHtml(entries) {
  if (!(entries || []).length) return escapeHtml(t("ui.none", "无"));
  return `<div class="law-amendment-starting-list">${entries.map(({ country, lawKey }) => {
    const law = lawKey ? lawByKey.get(lawKey) : null;
    const countryHtml = conceptPill({
      kind: "country",
      key: country.tag,
      label: entityText(country),
      href: conceptHref("country", country.tag),
    });
    const lawText = law ? `<span class="law-amendment-starting-law">（${escapeHtml(entityText(law))}）</span>` : "";
    return `<span class="law-amendment-starting-item">${countryHtml}${lawText}</span>`;
  }).join("")}</div>`;
}

function lawAmendmentEffectsSectionHtml(amendment) {
  const modifiers = amendment?.modifiers || [];
  const sponsorModifiers = amendment?.sponsor_modifiers || [];
  const taxHtml = lawAmendmentTaxTableHtml(amendment?.tax_modifiers);
  if (!modifiers.length && !sponsorModifiers.length && !taxHtml) {
    return `<p class="empty compact">${escapeHtml(t("board.law.noEffects", "暂无可直接展示的效果。"))}</p>`;
  }
  return `
    ${modifiers.length ? lawEffectListHtml({ modifiers }) : ""}
    ${sponsorModifiers.length ? `<h4 class="law-amendment-effect-subtitle">${escapeHtml(t("board.law.amendments.sponsorEffects", "发起方利益集团效果"))}</h4>${lawEffectListHtml({ modifiers: sponsorModifiers })}` : ""}
    ${taxHtml}
  `;
}

function lawAmendmentFallbackConditionsHtml(amendment) {
  return `
    ${conditionDetails(t("board.law.amendments.condition.possible", "可用条件"), amendment.possible)}
    ${conditionDetails(t("board.law.amendments.condition.wouldSponsor", "利益集团发起条件"), amendment.would_sponsor)}
    ${conditionDetails(t("board.law.amendments.condition.canRepeal", "废除条件"), amendment.can_repeal)}
    ${conditionDetails(t("board.law.amendments.condition.aiWillRevoke", "AI 废除意愿"), amendment.ai_will_revoke)}
    ${rawDetails(t("board.law.amendments.condition.aiRevokeWeight", "AI 废除权重修正"), amendment.ai_revoke_weight_modifier_raw)}
    ${rawDetails(t("board.law.amendments.onActivate", "生效时效果"), amendment.on_activate_raw)}
    ${rawDetails(t("board.law.amendments.onDeactivate", "失效时效果"), amendment.on_deactivate_raw)}
  `;
}

function renderLawAmendmentDetail(amendment) {
  if (!amendment) {
    els.detail.innerHTML = `<p class="empty">${escapeHtml(t("board.law.amendments.empty", "没有匹配的修正案。"))}</p>`;
    return;
  }
  const description = cleanDescriptionText(entityText(amendment, "description", ""));
  const parentLaw = amendment.parent_law ? (lawByKey.get(amendment.parent_law) || { key: amendment.parent_law }) : null;
  const allowedLaws = amendment.allowed_laws || [];
  const startingEntries = lawAmendmentStartingCountries(amendment.key);
  const activismText = Number.isFinite(Number(amendment.activism_multiplier))
    ? `×${localizedNumber(Number(amendment.activism_multiplier))}`
    : "";
  const conditionsHtml = typeof renderLawAmendmentConditionInterpreterHtml === "function"
    ? renderLawAmendmentConditionInterpreterHtml(amendment)
    : lawAmendmentFallbackConditionsHtml(amendment);
  const lifecycleHtml = typeof renderLawAmendmentEffectsInterpreterHtml === "function"
    ? renderLawAmendmentEffectsInterpreterHtml(amendment)
    : `${rawDetails(t("board.law.amendments.onActivate", "生效时效果"), amendment.on_activate_raw)}${rawDetails(t("board.law.amendments.onDeactivate", "失效时效果"), amendment.on_deactivate_raw)}`;

  els.detail.innerHTML = `
    <div class="detail-title law-detail-title">
      ${detailBackButton("lawAmendment")}
      <div class="detail-title-main law-detail-title-main">
        <div class="law-detail-heading-copy">
          <h2>${escapeHtml(entityText(amendment) || amendment.key)}</h2>
          <div class="detail-title-meta">
            <span class="tag">${escapeHtml(amendment.key)}</span>
            ${victorianCenturyBadge(amendment)}
          </div>
        </div>
      </div>
    </div>
    ${description ? `<p class="law-amendment-desc">${escapeHtml(description)}</p>` : ""}
    <h3>${escapeHtml(t("board.law.base", "基础"))}</h3>
    <dl class="field-grid">
      ${field(t("board.law.parentLaw", "上位法"), parentLaw ? lawPill(parentLaw) : escapeHtml(t("ui.none", "无")))}
      ${field(t("board.law.allowedLaws", "适用法律"), allowedLaws.length ? lawPills(allowedLaws) : escapeHtml(t("board.law.amendments.allLawsGeneric", "所有法律（通用）")))}
      ${activismText ? field(t("board.law.amendments.activismMultiplier", "激进度乘数"), escapeHtml(activismText)) : ""}
      ${startingEntries.length ? field(t("board.law.amendments.startingCountries", "1836 开局启用国家"), lawAmendmentStartingCountriesHtml(startingEntries)) : ""}
      ${field(t("board.law.sourceFile", "来源文件"), escapeHtml(fileBaseName(amendment.source_file)))}
    </dl>
    <h3>${escapeHtml(t("board.law.effects", "效果"))}</h3>
    ${lawAmendmentEffectsSectionHtml(amendment)}
    <h3>${escapeHtml(t("board.law.amendments.conditionsAndRules", "条件与规则"))}</h3>
    ${conditionsHtml || `<p class="empty compact">${escapeHtml(t("ui.none", "无"))}</p>`}
    ${lifecycleHtml ? `<h3>${escapeHtml(t("board.law.amendments.lifecycleEffects", "生效与废除效果"))}</h3>${lifecycleHtml}` : ""}
  `;
}

function lawIdeologyStances(law) {
  const lawKey = lawStanceSourceKey(law);
  const grouped = new Map();
  for (const ideology of ideologies) {
    const stance = (ideology.law_stances || []).find((item) => item.law_key === lawKey);
    if (!stance) continue;
    if (!grouped.has(stance.stance)) grouped.set(stance.stance, []);
    grouped.get(stance.stance).push(ideology);
  }
  for (const items of grouped.values()) items.sort(sortIdeologyRefsByType);
  return grouped;
}

function lawStanceSourceKey(law) {
  const visited = new Set();
  let current = law;
  while (current?.parent && !visited.has(current.key)) {
    visited.add(current.key);
    current = lawByKey.get(current.parent);
  }
  return current?.key || law?.key || "";
}

function lawIdeologyStanceHtml(grouped) {
  const blocks = lawStanceDisplayOrder.map((stance) => {
    const items = grouped.get(stance) || [];
    if (!items.length) return "";
    return `
      <section class="law-ideology-stance ${lawStanceClassName(stance)}">
        <h4>${escapeHtml(lawStanceSentencePrefix(stance))}</h4>
        ${ideologyPillGroups(items, `tag-ideology ${lawStanceClassName(stance)}`)}
      </section>
    `;
  }).filter(Boolean).join("");
  return blocks ? `<div class="law-ideology-stance-list">${blocks}</div>` : `<p class="empty compact">${t("board.law.noIdeologyStances", "没有意识形态态度数据。")}</p>`;
}

function sortLaws(a, b) {
  return Number(a.sort_order ?? Number.MAX_SAFE_INTEGER) - Number(b.sort_order ?? Number.MAX_SAFE_INTEGER)
    || a.key.localeCompare(b.key);
}

function sortCountriesByTag(a, b) {
  return a.tag.localeCompare(b.tag);
}

function renderSortOptions() {
  const options = state.view === "character"
    ? (state.characterTab === "traits"
      ? [["key", t("sort.key")], ["name", t("sort.name")], ["count", t("sort.count")]]
      : state.characterTab === "name-pools"
        ? [["key", t("sort.key")], ["name", t("sort.name")], ["count", t("sort.namePoolCount", "按条目数")], ["pools", t("sort.namePoolCoverage", "按池类数")]]
        : [["key", t("sort.key")], ["name", t("sort.name")], ["birth", t("sort.birth")], ["dna", t("sort.dna", "有固定 DNA 优先")]])
    : state.view === "name-pool"
      ? [["key", t("sort.key")], ["name", t("sort.name")], ["count", t("sort.count")]]
      : state.view === "culture"
    ? [
      ["key", t("sort.key")],
      ["name", t("sort.name")],
      ["homelands", t("sort.homelands")],
    ]
    : state.view === "region"
      ? [
        ["key", t("sort.id")],
        ["name", t("sort.name")],
        ["region", t("sort.region")],
        ["resources", t("sort.resources")],
      ]
      : state.view === "company"
        ? [
          ["key", t("sort.key")],
          ["name", t("sort.name")],
          ["kind", t("sort.kind")],
          ["buildings", t("sort.buildings")],
        ]
        : state.view === "ideology"
          ? [
            ["key", t("sort.id")],
            ["name", t("sort.name")],
            ["type", t("sort.type")],
          ]
          : state.view === "law"
            ? [["key", t("sort.gameOrder")]]
    : [
      ["key", t("sort.tag")],
      ["name", t("sort.name")],
      ["tier", t("sort.tier")],
      ["states", t("sort.states")],
    ];
  if (!options.some(([key]) => key === state.sort)) state.sort = options[0][0];
  els.sortSelect.innerHTML = options.map(([key, label]) => (
    `<option value="${key}"${state.sort === key ? " selected" : ""}>${escapeHtml(label)}</option>`
  )).join("");
}

function collectCultureRefs(getter, sorter = sortRefByName, sourceCultures = cultures) {
  const map = new Map();
  for (const culture of sourceCultures) {
    const value = getter(culture);
    const items = Array.isArray(value) ? value : [value];
    for (const item of items) {
      if (!item?.key || map.has(item.key)) continue;
      map.set(item.key, item);
    }
  }
  return [...map.values()].sort(sorter);
}

function renderDependentFilterOptions() {
  const filterCultures = state.omitIndigenousLanguagesCultures
    ? cultures.filter((culture) => !isIndigenousCulture(culture))
    : cultures;
  const heritageGroups = collectCultureRefs((culture) => culture.heritage_group, sortHeritageGroupRef, filterCultures);
  const languageGroups = collectCultureRefs((culture) => culture.language_group, sortLanguageGroupRef, filterCultures);
  const heritages = collectCultureRefs((culture) => culture.heritage, sortRefByName, filterCultures)
    .filter((trait) => !state.heritageGroups.size || state.heritageGroups.has(trait.group_key));
  const languages = collectCultureRefs((culture) => culture.language, sortRefByName, filterCultures)
    .filter((trait) => !state.languageGroups.size || state.languageGroups.has(trait.group_key));

  syncSetWithOptions(state.heritages, heritages);
  syncSetWithOptions(state.languages, languages);

  renderGroupedFilterOptions({
    container: els.heritageGroupFilters,
    groups: heritageGroups,
    traits: heritages,
    selectedGroups: state.heritageGroups,
    selectedTraits: state.heritages,
    groupKind: "heritage-group",
    traitKind: "heritage",
  });
  renderGroupedFilterOptions({
    container: els.languageGroupFilters,
    groups: languageGroups,
    traits: languages,
    selectedGroups: state.languageGroups,
    selectedTraits: state.languages,
    groupKind: "language-group",
    traitKind: "language",
  });
  if (els.heritageFilters) els.heritageFilters.innerHTML = "";
  if (els.languageFilters) els.languageFilters.innerHTML = "";
}

function renderGroupedFilterOptions({ container, groups, traits, selectedGroups, selectedTraits, groupKind, traitKind }) {
  const traitsByGroup = new Map();
  for (const trait of traits || []) {
    if (!trait?.group_key) continue;
    if (!traitsByGroup.has(trait.group_key)) traitsByGroup.set(trait.group_key, []);
    traitsByGroup.get(trait.group_key).push(trait);
  }
  container.innerHTML = (groups || []).map((group) => {
    const groupTraits = traitsByGroup.get(group.key) || [];
    const singleTraitClass = groupKind === "language-group" && groupTraits.length === 1 ? " filter-single-trait" : "";
    return `
      <div class="filter-row filter-group-block${singleTraitClass}">
        <div class="filter-row-label">${optionToken(groupKind, group.key, entityText(group), selectedGroups.has(group.key), "filter-token-group")}</div>
        <span class="filter-row-items">
          ${groupTraits.map((trait) => (
            optionToken(traitKind, trait.key, entityText(trait), selectedTraits.has(trait.key))
          )).join("")}
        </span>
      </div>
    `;
  }).join("");
}

function renderStrategicRegionFilterOptions() {
  const regionKeys = state.view === "culture"
    ? new Set(cultures.flatMap((culture) => (culture.homeland_strategic_regions || []).map((region) => region.key)))
    : state.view === "region"
      ? new Set(landStrategicRegions.map((region) => region.key))
      : state.view === "company"
        ? new Set(companies.flatMap((company) => (company.referenced_strategic_regions || []).map((region) => region.key)))
        : new Set(countries.flatMap((country) => (country.locationStrategicRegions || []).map((region) => region.key)));
  const options = strategicRegions
    .filter((region) => regionKeys.has(region.key) && !isSeaStrategicRegion(region))
    .sort(sortStrategicRegionRef);
  syncSetWithOptions(state.strategicRegions, options);
  renderStrategicRegionGroups(options);
}

function renderResourceFilterOptions() {
  const groups = visibleResourceFilterGroups();
  syncSetWithOptions(state.resourceFilters, groups.flatMap((group) => group.filters || []));
  els.resourceFilters.innerHTML = groups.map((group) => `
    <div class="filter-row resource-filter-row">
      <span class="filter-row-items resource-filter-items">
        ${group.filters.map((filter) => (
          resourceOptionToken(filter)
        )).join("")}
      </span>
    </div>
  `).join("");
}

function renderStateTraitFilterOptions() {
  if (!els.stateTraitFilters) return;
  syncSetWithOptions(state.stateTraitFilters, stateTraitFilterOptions);
  els.stateTraitFilters.innerHTML = stateTraitFilterOptions
    .filter((option) => option.key !== "mapi")
    .map((option) => (
      optionToken("state-trait-filter", option.key, t(option.labelKey), state.stateTraitFilters.has(option.key))
    )).join("");
}

function companyCategoryOptionLabel(option) {
  const translated = t(`enum.companyCategory.${option.key}`);
  if (translated && translated !== `enum.companyCategory.${option.key}`) return translated;
  return localeRuntime.current === "en" ? (option.labelEn || option.label) : option.label;
}

function visibleRecentUpdateVersionOptions() {
  const configured = Array.isArray(data.meta?.recent_update_versions) ? data.meta.recent_update_versions : [];
  if (configured.length) return configured.filter((item) => Number(item?.count || 0) > 0);
  const counts = new Map();
  for (const company of companies || []) {
    for (const entry of companyRecentUpdates(company)) {
      if (!entry.version) continue;
      counts.set(entry.version, (counts.get(entry.version) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([version, count]) => ({ version, count }))
    .filter((item) => item.count > 0);
}

function renderCompanyFilterOptions() {
  syncSetWithOptions(state.companyKinds, companyKindOptions);
  syncSetWithOptions(state.companyCategories, companyCategoryOptions);
  syncSetWithOptions(state.companyPrestigeGoods, companyPrestigeOptions);
  syncSetWithOptions(state.companyDlcs, companyDlcOptions);
  if (els.companyRecentUpdateFilterSection && els.companyRecentUpdateFilters) {
    const versionOptions = visibleRecentUpdateVersionOptions();
    syncSetWithOptions(state.companyRecentUpdateVersions, versionOptions.map((item) => ({ key: item.version })));
    const hasAnyVersions = versionOptions.length > 0 && versionOptions.some((item) => Number(item.count || 0) > 0);
    if (!hasAnyVersions) {
      state.companyRecentUpdateVersions.clear();
      els.companyRecentUpdateFilterSection.hidden = true;
      els.companyRecentUpdateFilters.innerHTML = "";
    } else {
      els.companyRecentUpdateFilterSection.hidden = false;
      els.companyRecentUpdateFilters.innerHTML = versionOptions.map((item) => {
        const label = String(item.version || "").trim();
        const title = t("board.company.filterRecentVersionTitle", {
          version: label,
          count: localizedNumber(item.count || 0),
        });
        const pressed = state.companyRecentUpdateVersions.has(label);
        return `<button class="filter-token" type="button" data-filter-token data-company-recent-version="${escapeHtml(label)}" aria-pressed="${pressed}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">${escapeHtml(label)}</button>`;
      }).join("");
    }
  }
  els.industryCharterFilters.innerHTML = optionToken(
    "industry-charter",
    industryCharterOption.key,
    t("board.company.includeIndustryCharter", industryCharterOption.label),
    state.includeIndustryCharter,
  );
  els.companyKindFilters.innerHTML = companyKindOptions.map((option) => (
    optionToken("company-kind", option.key, t(`enum.companyKind.${option.key}`), state.companyKinds.has(option.key))
  )).join("");
  if (els.companyCategoryFilters) {
    els.companyCategoryFilters.innerHTML = companyCategoryOptions.map((option) => {
      const label = companyCategoryOptionLabel(option);
      const pressed = state.companyCategories.has(option.key);
      if (option.popIcon) {
        return `<button class="filter-token-with-icon company-category-icon-token" type="button" data-filter-token data-company-category="${escapeHtml(option.key)}" aria-pressed="${pressed}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"><img src="assets/pops/${escapeHtml(option.popIcon)}" alt="" aria-hidden="true" width="24" height="24"></button>`;
      }
      return optionToken("company-category", option.key, label, pressed);
    }).join("");
  }
  if (els.companyConditionFilters) {
    const isEn = localeRuntime.current === "en";
    const restrictedLabel = translateMessage("board.company.filterRestricted", isEn ? "Culture or country restricted" : "有文化或国家限制");
    const unrestrictedLabel = translateMessage("board.company.filterUnrestricted", isEn ? "No culture/country restriction" : "无文化或国家限制");
    const unincorpLabel = translateMessage("board.company.filterUnincorporated", isEn ? "No incorporation required" : "无需整合");
    els.companyConditionFilters.innerHTML = [
      optionToken("company-restriction", "restricted", restrictedLabel, state.companyRestrictionFilter === "restricted"),
      optionToken("company-restriction", "unrestricted", unrestrictedLabel, state.companyRestrictionFilter === "unrestricted"),
      optionToken("company-unincorporated", "yes", unincorpLabel, Boolean(state.companyUnincorporatedOnly)),
    ].join("");
  }
  els.companyPrestigeFilters.innerHTML = companyPrestigeOptions.map((option) => (
    optionToken("company-prestige", option.key, t(`enum.prestigeGoodsKind.${option.key}`), state.companyPrestigeGoods.has(option.key))
  )).join("");
  els.companyDlcFilters.innerHTML = companyDlcOptions.map((option) => (
    companyDlcOptionToken(option, state.companyDlcs.has(option.key))
  )).join("");
}

function renderIdeologyFilterOptions() {
  syncSetWithOptions(state.ideologyTypes, ideologyTypeOptions);
  const groups = collectIdeologyInterestGroupOptions();
  const occurrences = ideologyOccurrenceOptions;
  const lawGroups = collectIdeologyLawGroupOptions();
  syncSetWithOptions(state.ideologyGroups, groups);
  syncSetWithOptions(state.ideologyOccurrences, occurrences);
  syncSetWithOptions(state.ideologyLawGroups, lawGroups);
  els.ideologyTypeFilters.innerHTML = ideologyTypeOptions.map((option) => (
    ideologyChoiceToken("ideology-type", option.key, ideologyTypeLabel(option.key), state.ideologyTypes.has(option.key))
  )).join("");
  els.ideologyGroupFilters.innerHTML = groups.map((group) => (
    ideologyGroupIconToken(group, state.ideologyGroups.has(group.key))
  )).join("");
  els.ideologyOccurrenceFilters.innerHTML = occurrences.map((option) => (
    ideologyChoiceToken("ideology-occurrence", option.key, ideologyOccurrenceLabel(option.key), state.ideologyOccurrences.has(option.key))
  )).join("");
  els.ideologyLawGroupFilters.innerHTML = renderIdeologyLawGroupFilterSections(lawGroups);
}

function renderLawFilterOptions() {
  const groups = lawGroups.slice().sort(sortLawGroup);
  syncSetWithOptions(state.lawGroups, groups);
  els.lawGroupFilters.innerHTML = renderLawGroupFilterSections(groups);
  renderLawAmendmentFilterOptions();
}

function renderLawAmendmentFilterOptions() {
  if (els.lawAmendmentFeatureFilters) {
    const options = lawAmendmentFeatureOptions.map((key) => ({ key }));
    syncSetWithOptions(state.lawAmendmentFeatures, options);
    els.lawAmendmentFeatureFilters.innerHTML = options
      .map(({ key }) => ideologyChoiceToken("law-amendment-feature", key, lawAmendmentFeatureLabel(key), state.lawAmendmentFeatures.has(key)))
      .join("");
    if (els.lawAmendmentFeatureFilters.dataset.bound !== "true") {
      els.lawAmendmentFeatureFilters.dataset.bound = "true";
      els.lawAmendmentFeatureFilters.addEventListener("click", (event) => {
        const button = event.target.closest("[data-law-amendment-feature]");
        if (!button) return;
        const value = button.dataset.lawAmendmentFeature;
        if (!value) return;
        toggleSet(state.lawAmendmentFeatures, value, !state.lawAmendmentFeatures.has(value));
        render();
      });
    }
  }
}

function renderMobileLawControls() {
  if (!els.mobileLawFilterPanel) return;
  const visible = state.view === "law" && !isDetailPageRoute()
    && window.matchMedia("(max-aspect-ratio: 3 / 2)").matches;
  els.mobileLawFilterPanel.hidden = !visible;
  if (!visible) return;
  const isAmendments = state.lawTab === "amendments";
  const groups = lawGroups.slice().sort(sortLawGroup);
  const hasFilter = isAmendments
    ? (state.lawAmendmentFeatures.size > 0 || state.lawGroups.size > 0 || state.search)
    : (state.lawGroups.size > 0 || state.commonLawIdeologyOnly || state.search);
  const groupsHtml = renderLawGroupFilterSections(groups);
  const checkboxId = "mobileLawCommonFilter";
  const amendmentFiltersHtml = isAmendments
    ? `
      <div class="mobile-law-amendment-filters">
        <div class="filter-subtitle">${escapeHtml(t("board.law.amendments.filterFeatures", "机制特性"))}</div>
        <div class="ideology-choice-list" data-mobile-law-amendment-features>
          ${lawAmendmentFeatureOptions.map((key) => ideologyChoiceToken("law-amendment-feature", key, lawAmendmentFeatureLabel(key), state.lawAmendmentFeatures.has(key))).join("")}
        </div>
      </div>
    `
    : `
      <label class="mobile-law-check filter-check">
        <input id="${checkboxId}" data-mobile-law-common-filter type="checkbox"${state.commonLawIdeologyOnly ? " checked" : ""}>
        <span data-i18n="filter.commonLawIdeology">${escapeHtml(t("filter.commonLawIdeology", "仅查看通用法律和意识形态"))}</span>
      </label>
    `;
  els.mobileLawFilterPanel.innerHTML = `
    <details class="mobile-law-filter-details"${hasFilter ? " open" : ""}>
      <summary class="mobile-law-filter-summary">
        <span data-i18n="ui.filters">${escapeHtml(t("ui.filters", "筛选"))}</span>
        ${hasFilter ? `<button type="button" class="mobile-law-filter-reset" data-mobile-law-reset aria-label="${escapeHtml(t("ui.clearFilters", "清除筛选"))}">×</button>` : ""}
      </summary>
      <div class="mobile-law-filter-body">
        <label class="mobile-law-search-label">
          <span data-i18n="ui.searchLabel">${escapeHtml(t("ui.searchLabel", "搜索"))}</span>
          <input class="mobile-law-search-input" data-mobile-law-search type="search" autocomplete="off"
            placeholder="${escapeHtml(isAmendments ? t("board.law.amendments.searchPlaceholder", "搜索修正案、法律或效果") : t("board.law.searchPlaceholder", "搜索法律"))}"
            value="${escapeHtml(state.search)}">
        </label>
        ${amendmentFiltersHtml}
        <div class="mobile-law-groups ideology-law-filter-list" data-mobile-law-groups>${groupsHtml}</div>
      </div>
    </details>
  `;
  const searchInput = els.mobileLawFilterPanel.querySelector("[data-mobile-law-search]");
  if (searchInput) {
    const applySearch = (value) => {
      const query = value.trim().toLowerCase();
      if (state.search === query) return;
      state.search = query;
      if (els.searchInput) els.searchInput.value = state.search;
      render();
    };
    bindSearchInput(searchInput, () => applySearch(searchInput.value));
    bindSearchSubmitOnEnter(searchInput, applySearch);
  }
  const checkbox = els.mobileLawFilterPanel.querySelector("[data-mobile-law-common-filter]");
  if (checkbox) {
    checkbox.addEventListener("change", () => {
      state.commonLawIdeologyOnly = checkbox.checked;
      if (els.commonLawIdeologyFilter) els.commonLawIdeologyFilter.checked = checkbox.checked;
      render();
    });
  }
  const resetBtn = els.mobileLawFilterPanel.querySelector("[data-mobile-law-reset]");
  if (resetBtn) {
    resetBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      state.lawGroups.clear();
      state.lawAmendmentFeatures.clear();
      state.commonLawIdeologyOnly = false;
      state.search = "";
      if (els.searchInput) els.searchInput.value = "";
      if (els.commonLawIdeologyFilter) els.commonLawIdeologyFilter.checked = false;
      render();
    });
  }
  const featureContainer = els.mobileLawFilterPanel.querySelector("[data-mobile-law-amendment-features]");
  if (featureContainer) {
    featureContainer.addEventListener("click", (event) => {
      const button = event.target.closest("[data-law-amendment-feature]");
      if (!button) return;
      const value = button.dataset.lawAmendmentFeature;
      if (!value) return;
      toggleSet(state.lawAmendmentFeatures, value, !state.lawAmendmentFeatures.has(value));
      render();
    });
  }
  const groupsContainer = els.mobileLawFilterPanel.querySelector("[data-mobile-law-groups]");
  if (groupsContainer) {
    groupsContainer.addEventListener("click", (event) => {
      const button = event.target.closest("[data-law-group]");
      if (!button) return;
      const value = button.dataset.lawGroup;
      if (!value) return;
      const pressed = button.getAttribute("aria-pressed") === "true";
      state.lawGroups.clear();
      if (!pressed) state.lawGroups.add(value);
      render();
    });
  }
}

function renderLawGroupFilterSections(groups) {
  const byCategory = new Map();
  for (const group of groups) {
    const category = group.category || "uncategorized";
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category).push(group);
  }
  return [...byCategory.entries()]
    .sort(([a], [b]) => lawGroupCategoryOrder(a) - lawGroupCategoryOrder(b) || localizedCompare(lawGroupCategoryLabel(a), lawGroupCategoryLabel(b)))
    .map(([category, categoryGroups]) => `
      <section class="ideology-law-filter-group">
        <h3>${escapeHtml(lawGroupCategoryLabel(category))}</h3>
        <div class="ideology-law-filter-items">
          ${categoryGroups.map((group) => ideologyChoiceToken("law-group", group.key, entityText(group), state.lawGroups.has(group.key))).join("")}
        </div>
      </section>
    `).join("");
}

function sortLawGroup(a, b) {
  return orderValue(ideologyLawGroupOrderMap, a.key) - orderValue(ideologyLawGroupOrderMap, b.key)
    || localizedCompare(entityText(a), entityText(b))
    || a.key.localeCompare(b.key);
}

function collectIdeologyInterestGroupOptions() {
  return (interestGroups || []).filter((group) => group?.key).slice(0, 8);
}

function collectIdeologyLawGroupOptions() {
  const map = new Map();
  for (const ideology of ideologies || []) {
    for (const stance of ideology.law_stances || []) {
      if (!stance.law_group_key || map.has(stance.law_group_key)) continue;
      map.set(stance.law_group_key, {
        key: stance.law_group_key,
        id: `law_group:${stance.law_group_key}`,
        loc: { name: stance.loc?.lawGroupName },
      });
    }
  }
  return [...map.values()].sort(sortIdeologyLawGroup);
}

function renderIdeologyLawGroupFilterSections(lawGroups) {
  const byCategory = new Map([
    ...ideologyLawFilterGroups.map((group) => [group.key, []]),
    [ideologyLawUnknownFilterGroup.key, []],
  ]);
  for (const lawGroup of lawGroups || []) {
    const groupKey = ideologyLawFilterGroupByLawKey.get(lawGroup.key) || ideologyLawUnknownFilterGroup.key;
    byCategory.get(groupKey).push(lawGroup);
  }
  const visibleGroups = [
    ...ideologyLawFilterGroups,
    ...((byCategory.get(ideologyLawUnknownFilterGroup.key) || []).length ? [ideologyLawUnknownFilterGroup] : []),
  ];
  return visibleGroups.map((group) => {
    const items = byCategory.get(group.key) || [];
    if (!items.length) return "";
    return `
      <section class="ideology-law-filter-group">
        <h3>${escapeHtml(ideologyLawFilterGroupLabel(group.key))}</h3>
        <div class="ideology-law-filter-items">
          ${items.map((option) => (
            ideologyChoiceToken("ideology-law-group", option.key, entityText(option), state.ideologyLawGroups.has(option.key))
          )).join("")}
        </div>
      </section>
    `;
  }).join("");
}

function sortIdeologyLawGroup(a, b) {
  const aName = entityText(a);
  const bName = entityText(b);
  return orderValue(ideologyLawGroupOrderMap, a.key) - orderValue(ideologyLawGroupOrderMap, b.key)
    || localizedCompare(aName, bName)
    || a.key.localeCompare(b.key);
}

function ideologyChoiceToken(kind, value, label, checked = false) {
  return `<button class="ideology-choice" type="button" data-filter-token data-${kind}="${escapeHtml(value)}" aria-pressed="${checked ? "true" : "false"}">${escapeHtml(label)}</button>`;
}

function ideologyGroupIconToken(group, checked = false) {
  const label = entityText(group);
  return `
    <button class="ideology-group-icon-button" type="button" data-filter-token data-ideology-group="${escapeHtml(group.key)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" aria-pressed="${checked ? "true" : "false"}">
      ${interestGroupIconHtml(group)}
    </button>
  `;
}

function filterSupportsCopperMine() {
  const version = String(loadedDataVersion || data.meta?.victoria3_version || "");
  return (typeof buildingRecordByKey !== "undefined" && buildingRecordByKey.has("building_copper_mine"))
    || ["1.15.0", "1.15.1", "1.15.2", "1.15.3"].includes(version)
    || /^1\.(1[5-9]|[2-9]\d)\./.test(version);
}

function visibleResourceFilterGroups() {
  const availableGroups = resourceFilterGroups.map((group) => ({ ...group, filters: group.filters.filter((filter) => filter.key !== "building_copper_mine" || filterSupportsCopperMine()) }));
  if (state.view === "company") {
    const excludedKeys = new Set(["building_gold_field", "subsistence_buildings"]);
    return availableGroups
      .map((group) => ({ ...group, filters: (group.filters || []).filter((filter) => !excludedKeys.has(filter.key)) }))
      .filter((group) => group.filters.length);
  }
  const groups = availableGroups.filter((group) => !group.companyOnly);
  const merged = [];
  const agricultureFilters = [];
  let subsistenceGroup = null;
  for (const group of groups) {
    if (group.key.startsWith("agriculture")) {
      agricultureFilters.push(...(group.filters || []));
    } else if (group.key === "subsistence") {
      subsistenceGroup = group;
    } else {
      merged.push(group);
    }
  }
  if (agricultureFilters.length) {
    merged.push({ key: "agriculture", filters: agricultureFilters });
  }
  if (subsistenceGroup) merged.push(subsistenceGroup);
  return merged;
}

function renderStrategicRegionGroups(options) {
  const regionsByGroup = new Map(strategicRegionContinentGroups.map((group) => [group.key, []]));
  const otherRegions = [];
  for (const region of options || []) {
    const groupKey = strategicRegionContinentByKey.get(region.key);
    if (groupKey && regionsByGroup.has(groupKey)) regionsByGroup.get(groupKey).push(region);
    else otherRegions.push(region);
  }
  const rows = strategicRegionContinentGroups
    .map((group) => renderStrategicRegionGroupRow(t(`continent.${group.key}`), regionsByGroup.get(group.key)))
    .filter(Boolean);
  if (otherRegions.length) {
    rows.push(renderStrategicRegionGroupRow(t("filter.other"), otherRegions.sort(sortStrategicRegionRef)));
  }
  const crossLabel = localeRuntime.current === "en" ? "Cross-Strategic Region" : "跨战略区域";
  const crossToken = state.view === "company"
    ? `<div class="filter-row company-cross-strategic-row"><button class="filter-token" type="button" data-filter-token data-company-cross-strategic-region aria-pressed="${String(Boolean(state.companyCrossStrategicRegion))}" title="${escapeHtml(t("board.company.crossStrategicRegionTooltip", "跨越两个或以上战略区域"))}">${escapeHtml(crossLabel)}</button></div>`
    : "";
  els.strategicRegionFilters.innerHTML = crossToken + rows.join("");
}

function renderGeographicRegionFilterOptions() {
  if (!els.geographicRegionFilters) return;
  if (isDataChunkPending("region")) {
    els.geographicRegionFilters.innerHTML = `<p class="empty small-empty">${escapeHtml(t("ui.loadingDataset", { dataset: t("board.region.geographicRegion") }))}</p>`;
    return;
  }
  const regions = groupedGeographicRegions
    .filter((region) => matchesSearchBlob(geographicRegionSearchBlob(region)))
    .sort(sortGeographicRegions);
  const rows = geographicRegionGroupRows(regions).map((group) => renderGeographicRegionFilterGroupRow(group.label, group.regions));
  els.geographicRegionFilters.innerHTML = rows.join("") || `<p class="empty small-empty">没有匹配地理区域。</p>`;
}

function geographicRegionGroupRows(regions) {
  const byGroup = new Map(geographicRegionGroupOrder.map((key) => [key, []]));
  for (const region of regions || []) {
    const groupKey = region.geographic_region_group || "pending";
    if (!byGroup.has(groupKey)) byGroup.set(groupKey, []);
    byGroup.get(groupKey).push(region);
  }
  return [...byGroup.entries()]
    .map(([key, groupRegions]) => ({
      key,
      label: t(`enum.geographicRegionGroup.${key}`),
      regions: groupRegions.sort(sortGeographicRegions),
    }))
    .filter((group) => group.regions.length);
}

function renderGeographicRegionFilterGroupRow(label, regions) {
  if (!(regions || []).length) return "";
  return `
    <div class="filter-row geographic-filter-row">
      <span class="filter-row-label">${escapeHtml(label)}</span>
      <span class="filter-row-items">
        ${regions.map((region) => (
          `<button class="filter-token geographic-filter-token" type="button" data-geographic-region-filter="${escapeHtml(region.key)}" aria-pressed="${String(region.key === state.selectedGeographicRegion)}">
            <span class="filter-token-main">${escapeHtml(geographicRegionDisplayName(region))}</span>
            <span class="filter-token-count">${escapeHtml(String(geographicRegionStateRegions(region).length))}</span>
          </button>`
        )).join("")}
      </span>
    </div>
  `;
}

function renderStrategicRegionGroupRow(label, regions) {
  if (!(regions || []).length) return "";
  return `
    <div class="filter-row filter-group-block">
      <span class="filter-row-label">${escapeHtml(label)}</span>
      <span class="filter-row-items">
        ${regions.map((region) => (
          optionToken("strategic-region", region.key, strategicRegionName(region), state.strategicRegions.has(region.key))
        )).join("")}
      </span>
    </div>
  `;
}
