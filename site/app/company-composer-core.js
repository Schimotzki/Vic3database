(() => {
  function refKey(item) {
    if (typeof item === "string") return item;
    return item?.key || item?.id?.replace(/^building:/, "") || "";
  }

  function normalizeCompanyChoiceGroups(company) {
    const rawGroups = Array.isArray(company?.choice_groups)
      ? company.choice_groups
      : Array.isArray(company?.choiceGroups)
        ? company.choiceGroups
        : null;
    if (rawGroups) {
      return rawGroups.map((group) => ({
        min: Number.isFinite(group?.min) ? group.min : 0,
        max: Number.isFinite(group?.max) ? group.max : 1,
        options: [...new Set((group?.options || []).map(refKey).filter(Boolean))],
      })).filter((group) => group.options.length > 0);
    }
    const fallbackOptions = [...new Set((company?.extension_building_types || company?.extensionBuildingTypes || []).map(refKey).filter(Boolean))];
    return fallbackOptions.length ? [{ min: 0, max: 1, options: fallbackOptions }] : [];
  }

  function composeCompanyBuildings({
    companies = [],
    selectedCompanyKeys = [],
    selectedExtensions = {},
    buildingGroups = [],
    extractRestrictions = null,
  } = {}) {
    const companyByKey = new Map((companies || []).filter((company) => company?.key).map((company) => [company.key, company]));
    const selectedCompanies = uniqueExistingCompanies(selectedCompanyKeys, companyByKey);
    const normalizedExtensions = normalizeSelectedExtensions(selectedCompanies, selectedExtensions);
    const buildingSummary = summarizeBuildings(selectedCompanies, normalizedExtensions, buildingGroups);
    const restrictions = summarizeRestrictions(selectedCompanies, extractRestrictions);
    const prestigeGoodSources = collectPrestigeGoodSources(selectedCompanies);
    return {
      selectedCompanies,
      buildingGroups: buildingSummary.groups,
      unclassifiedBuildingKeys: buildingSummary.unclassifiedBuildingKeys,
      buildingSources: buildingSummary.buildingSources,
      extensionRows: extensionRows(selectedCompanies, normalizedExtensions),
      choiceGroupRows: choiceGroupRows(selectedCompanies, normalizedExtensions),
      selectedExtensionKeysByCompany: normalizedExtensions,
      prestigeGoods: uniqueReferencedItems(selectedCompanies, "possible_prestige_goods"),
      prestigeGoodSources,
      cultures: restrictions.cultures,
      countries: restrictions.countries,
      prosperityGroups: aggregateProsperityModifiers(selectedCompanies),
    };
  }

  function uniqueExistingCompanies(selectedCompanyKeys, companyByKey) {
    const seen = new Set();
    const result = [];
    for (const key of selectedCompanyKeys || []) {
      if (!key || seen.has(key) || !companyByKey.has(key)) continue;
      seen.add(key);
      result.push(companyByKey.get(key));
    }
    return result;
  }

  function normalizeSelectedExtensions(companies, selectedExtensions) {
    const result = {};
    for (const company of companies) {
      const rawValue = selectedExtensions?.[company.key];
      const candidateKeys = Array.isArray(rawValue) ? rawValue : (rawValue ? [rawValue] : []);
      const groups = normalizeCompanyChoiceGroups(company);
      if (!groups.length || !candidateKeys.length) continue;

      const remainingAllowance = groups.map((group) => ({
        max: Math.max(0, Math.min(group.max, group.options.length)),
        optionSet: new Set(group.options),
        picked: 0,
      }));
      const accepted = [];
      const seen = new Set();
      for (const key of candidateKeys) {
        if (!key || seen.has(key)) continue;
        const targetGroup = remainingAllowance.find((group) => group.optionSet.has(key) && group.picked < group.max);
        if (!targetGroup) continue;
        seen.add(key);
        targetGroup.picked += 1;
        accepted.push(key);
      }
      if (accepted.length) result[company.key] = accepted;
    }
    return result;
  }

  function summarizeBuildings(companies, selectedExtensions, buildingGroups) {
    const selectedKeys = new Set();
    const buildingSources = {};
    for (const company of companies) {
      const companyBuildingKeys = new Set((company.building_types || []).map((item) => item?.key).filter(Boolean));
      for (const extKey of selectedExtensions[company.key] || []) {
        if (extKey) companyBuildingKeys.add(extKey);
      }
      for (const key of companyBuildingKeys) {
        selectedKeys.add(key);
        if (!buildingSources[key]) buildingSources[key] = [];
        buildingSources[key].push(company.key);
      }
    }
    const classifiedKeys = new Set();
    const groups = [];
    for (const group of buildingGroups || []) {
      const buildingKeys = (group.buildingKeys || []).filter((key) => selectedKeys.has(key));
      for (const key of buildingKeys) classifiedKeys.add(key);
      if (buildingKeys.length) groups.push({ key: group.key, buildingKeys });
    }
    return {
      groups,
      unclassifiedBuildingKeys: [...selectedKeys].filter((key) => !classifiedKeys.has(key)),
      buildingSources,
    };
  }

  function extensionRows(companies, selectedExtensions) {
    return companies.flatMap((company) => {
      const optionKeys = [...new Set(normalizeCompanyChoiceGroups(company).flatMap((group) => group.options))];
      const selectedList = selectedExtensions[company.key] || [];
      return optionKeys.length ? [{
        companyKey: company.key,
        optionKeys,
        selectedExtensionKey: selectedList[0] || "",
      }] : [];
    });
  }

  function choiceGroupRows(companies, selectedExtensions) {
    return companies.flatMap((company) => {
      const groups = normalizeCompanyChoiceGroups(company);
      if (!groups.length) return [];
      const selectedList = selectedExtensions[company.key] || [];
      return [{
        companyKey: company.key,
        groups,
        selectedExtensionKeys: selectedList,
      }];
    });
  }

  function uniqueReferencedItems(companies, field) {
    const seen = new Set();
    const result = [];
    for (const company of companies) {
      for (const item of company[field] || []) {
        if (!item?.key || seen.has(item.key)) continue;
        seen.add(item.key);
        result.push(item);
      }
    }
    return result;
  }

  function collectPrestigeGoodSources(companies) {
    const sources = {};
    for (const company of companies) {
      for (const item of company?.possible_prestige_goods || []) {
        if (!item?.key) continue;
        if (!sources[item.key]) sources[item.key] = [];
        if (!sources[item.key].includes(company.key)) sources[item.key].push(company.key);
      }
    }
    return sources;
  }

  function summarizeRestrictions(companies, extractRestrictions) {
    if (typeof extractRestrictions !== "function") {
      return {
        cultures: uniqueReferencedItems(companies, "referenced_cultures"),
        countries: uniqueReferencedItems(companies, "referenced_countries"),
      };
    }
    const cultureMap = new Map();
    const countryMap = new Map();
    for (const company of companies) {
      const refs = extractRestrictions(company) || {};
      for (const item of refs.cultures || []) {
        if (item?.key && !cultureMap.has(item.key)) cultureMap.set(item.key, item);
      }
      for (const item of refs.countries || []) {
        const key = item?.tag || item?.key;
        if (key && !countryMap.has(key)) countryMap.set(key, item);
      }
    }
    return {
      cultures: [...cultureMap.values()],
      countries: [...countryMap.values()],
    };
  }

  function aggregateProsperityModifiers(companies) {
    const groups = new Map();
    for (const company of companies) {
      for (const modifier of company.prosperity_modifiers || []) {
        if (!modifier?.key) continue;
        const categoryKey = modifier.category?.key || "other";
        if (!groups.has(categoryKey)) groups.set(categoryKey, { key: categoryKey, category: modifier.category || { key: categoryKey }, numeric: new Map(), nonNumeric: [] });
        const group = groups.get(categoryKey);
        const numericValue = typeof modifier.value === "number" && Number.isFinite(modifier.value) ? modifier.value : null;
        if (numericValue === null) {
          group.nonNumeric.push({ ...modifier, sourceCompanyKey: company.key });
          continue;
        }
        if (!group.numeric.has(modifier.key)) {
          group.numeric.set(modifier.key, { ...modifier, value: 0, sourceCompanyKeys: [] });
        }
        const aggregate = group.numeric.get(modifier.key);
        aggregate.value = roundModifierValue(aggregate.value + numericValue);
        aggregate.value_raw = String(aggregate.value);
        if (!aggregate.sourceCompanyKeys.includes(company.key)) {
          aggregate.sourceCompanyKeys.push(company.key);
        }
      }
    }
    return [...groups.values()].map((group) => ({
      key: group.key,
      category: group.category,
      modifiers: [...group.numeric.values(), ...group.nonNumeric],
    }));
  }

  function roundModifierValue(value) {
    return Math.round((value + Number.EPSILON) * 1e12) / 1e12;
  }

  window.COMPANY_COMPOSER_CORE = {
    composeCompanyBuildings,
    normalizeCompanyChoiceGroups,
  };
})();
