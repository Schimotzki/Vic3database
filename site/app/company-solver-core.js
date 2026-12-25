(function (globalScope) {
  const DEFAULT_MAX_SOLVER_RESULTS = 5000;

  function refKey(value) {
    if (typeof value === "string") return value;
    return value?.key || value?.id?.replace(/^building:/, "") || "";
  }

  function combinations(values, limit) {
    if (limit >= values.length) return [values.slice()];
    const output = [];
    const visit = (start, picked) => {
      if (picked.length === limit) {
        output.push(picked.slice());
        return;
      }
      for (let index = start; index < values.length; index += 1) {
        picked.push(values[index]);
        visit(index + 1, picked);
        picked.pop();
      }
    };
    visit(0, []);
    return output;
  }

  function normalizeGroup(company) {
    if (Array.isArray(company.choice_groups)) return company.choice_groups;
    if (Array.isArray(company.choiceGroups)) return company.choiceGroups;
    const options = company.extension_building_types || company.extensionBuildingTypes || [];
    return options.length ? [{ min: 0, max: 1, options }] : [];
  }

  function normalizeCompany(company) {
    const fixed = (company.building_types || company.buildingTypes || []).map(refKey).filter(Boolean);
    const groups = normalizeGroup(company).map((group) => ({
      min: Number.isFinite(group.min) ? group.min : 0,
      max: Number.isFinite(group.max) ? group.max : 1,
      options: (group.options || []).map(refKey).filter(Boolean),
    })).filter((group) => group.options.length);
    const extensionKeys = [...new Set(groups.flatMap((group) => group.options))];
    const optionStates = [[]];
    for (const group of groups) {
      const next = [];
      const max = Math.max(0, Math.min(group.max, group.options.length));
      const min = Math.max(0, Math.min(group.min, max));
      const choices = [];
      for (let count = min; count <= max; count += 1) {
        if (count === 0) choices.push([]);
        else choices.push(...combinations(group.options, count));
      }
      for (const existing of optionStates) {
        for (const choice of choices) next.push(existing.concat(choice));
      }
      optionStates.splice(0, optionStates.length, ...next);
    }
    return {
      ...company,
      key: company.key || company.id || "",
      name: company.name || company.loc?.name || company.key || company.id || "",
      fixedKeys: [...new Set(fixed)],
      extensionKeys,
      optionStates: optionStates.map((keys) => [...new Set(keys)]),
    };
  }

  function stableCompanyName(company) {
    return String(company.name || company.key).toLocaleLowerCase();
  }

  function solutionKey(solution) {
    return solution.companyKeys.join("|");
  }

  function solutionUsedExtensionCount(solution) {
    return (solution?.selectedExtensionKeys || [])
      .reduce((sum, keys) => sum + (Array.isArray(keys) ? keys.length : 0), 0);
  }

  function solutionExtensionSignature(solution) {
    return (solution?.selectedExtensionKeys || [])
      .map((keys) => (Array.isArray(keys) ? keys.join(",") : ""))
      .join("|");
  }

  function isBetterDuplicateSolution(candidate, existing) {
    const candExt = solutionUsedExtensionCount(candidate);
    const prevExt = solutionUsedExtensionCount(existing);
    if (candExt !== prevExt) return candExt < prevExt;
    return solutionExtensionSignature(candidate) < solutionExtensionSignature(existing);
  }

  function compareSolutions(left, right) {
    if (left.companyKeys.length !== right.companyKeys.length) return left.companyKeys.length - right.companyKeys.length;
    if (right.extraCoverageKeys.length !== left.extraCoverageKeys.length) return right.extraCoverageKeys.length - left.extraCoverageKeys.length;
    return left.companyNames.join("\u0000").localeCompare(right.companyNames.join("\u0000"), undefined, { sensitivity: "base" });
  }

  function summarizeCompanyUsage(solutions) {
    const counts = new Map();
    for (const solution of solutions || []) {
      for (const companyKey of new Set(solution.companyKeys || [])) counts.set(companyKey, (counts.get(companyKey) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([companyKey, count]) => ({ companyKey, count }))
      .sort((left, right) => right.count - left.count || left.companyKey.localeCompare(right.companyKey));
  }

  function popcount(value) {
    let count = 0;
    for (let bits = value; bits; bits >>= 1n) count += Number(bits & 1n);
    return count;
  }

  function createCompanySolverModel(companies, targetKeys, options = {}) {
    const normalizedTargets = [...new Set((targetKeys || []).map(refKey).filter(Boolean))];
    if (normalizedTargets.length > 62) throw new Error("Company solver supports at most 62 target buildings");
    const targetIndex = new Map(normalizedTargets.map((key, index) => [key, index]));
    const targetMask = normalizedTargets.reduce((mask, _key, index) => mask | (1n << BigInt(index)), 0n);

    const excludedSet = new Set((options.excludedCompanyKeys || []).filter(Boolean));
    const requiredKeys = [...new Set((options.requiredCompanyKeys || []).filter(Boolean))];
    const requiredSet = new Set(requiredKeys);
    const requiredPrestigeKeys = new Set((options.requiredPrestigeGroups || []).flat().filter(Boolean));

    const normalizedRows = (companies || [])
      .map(normalizeCompany)
      .filter((company) => company.key && !excludedSet.has(company.key))
      .map((company) => {
        const isRequired = requiredSet.has(company.key);
        const hasRequiredPrestige = (company.possible_prestige_goods || [])
          .some((item) => requiredPrestigeKeys.has(item?.key || item));
        const allowZeroCoverage = isRequired || hasRequiredPrestige;
        const stateByTargetMask = new Map();

        for (const rawSelectedKeys of company.optionStates) {
          const selectedKeys = rawSelectedKeys.filter((key) => targetIndex.has(key));
          const coverageKeys = [...new Set(company.fixedKeys.concat(selectedKeys))];
          const coverageMask = coverageKeys.reduce((mask, key) => {
            const index = targetIndex.get(key);
            return index === undefined ? mask : mask | (1n << BigInt(index));
          }, 0n);
          const fixedExtraKeys = company.fixedKeys.filter((key) => !targetIndex.has(key));
          const stateObj = {
            selected: selectedKeys.map((key) => ({ key })),
            selectedKeys,
            coverageKeys,
            coverageMask,
            fixedExtraKeys,
          };
          const previous = stateByTargetMask.get(coverageMask.toString());
          if (
            !previous
            || stateObj.selectedKeys.length < previous.selectedKeys.length
            || (stateObj.selectedKeys.length === previous.selectedKeys.length && stateObj.selectedKeys.join("|") < previous.selectedKeys.join("|"))
          ) {
            stateByTargetMask.set(coverageMask.toString(), stateObj);
          }
        }

        const companyStates = [...stateByTargetMask.values()]
          .filter((stateObj) => allowZeroCoverage || stateObj.coverageMask !== 0n);
        return { company, states: companyStates };
      })
      .filter((row) => row.states.length);

    const normalizedCompanies = normalizedRows.map((row) => row.company);
    const companyIndexByKey = new Map(normalizedCompanies.map((company, index) => [company.key, index]));
    const states = normalizedRows.map((row) => row.states);
    const candidatesByTarget = normalizedTargets.map((_key, targetIndexValue) => {
      const bit = 1n << BigInt(targetIndexValue);
      const candidates = [];
      states.forEach((companyStates, companyIndex) => {
        companyStates.forEach((stateObj, stateIndex) => {
          if (stateObj.coverageMask & bit) candidates.push({ companyIndex, stateIndex });
        });
      });
      return candidates;
    });

    const requiredCompanyIndices = [];
    const missingRequiredCompanyKeys = [];
    for (const key of requiredKeys) {
      if (excludedSet.has(key) || !companyIndexByKey.has(key)) {
        missingRequiredCompanyKeys.push(key);
      } else {
        requiredCompanyIndices.push(companyIndexByKey.get(key));
      }
    }

    return {
      companies: normalizedCompanies,
      states,
      targetKeys: normalizedTargets,
      targetIndex,
      targetMask,
      candidatesByTarget,
      requiredCompanyKeys: requiredKeys,
      requiredCompanyIndices,
      missingRequiredCompanyKeys,
    };
  }

  function resolveMaxResults(rawMaxResults) {
    if (rawMaxResults === Infinity) return Infinity;
    if (Number.isFinite(rawMaxResults) && rawMaxResults > 0) return Math.floor(rawMaxResults);
    return DEFAULT_MAX_SOLVER_RESULTS;
  }

  function createSolverContext(model, options = {}) {
    const maxResults = resolveMaxResults(options.maxResults);
    const companyCount = Number.isInteger(options.companyCount) && options.companyCount > 0 ? options.companyCount : null;
    const requiredPrestigeGroups = (options.requiredPrestigeGroups || [])
      .map((group) => new Set(group || []))
      .filter((group) => group.size);
    const onProgress = typeof options.onProgress === "function" ? options.onProgress : () => {};

    const companyIndexByKey = new Map(model.companies.map((company, index) => [company.key, index]));
    const requiredIndices = new Set(model.requiredCompanyIndices || []);
    const missingRequiredKeys = [...(model.missingRequiredCompanyKeys || [])];
    for (const key of options.requiredCompanyKeys || []) {
      if (!key) continue;
      if (companyIndexByKey.has(key)) requiredIndices.add(companyIndexByKey.get(key));
      else if (!missingRequiredKeys.includes(key)) missingRequiredKeys.push(key);
    }

    const requiredCompanyIndexList = [...requiredIndices].sort((a, b) => a - b);
    const impossible = missingRequiredKeys.length > 0
      || (companyCount !== null && requiredCompanyIndexList.length > companyCount);

    const companyPrestigeKeys = model.companies.map((company) => (
      new Set((company.possible_prestige_goods || []).map((item) => item?.key || item).filter(Boolean))
    ));
    const results = new Map();
    const selected = new Map();
    const state = { visited: 0, truncated: false };

    const selectedPrestigeKeys = (excludedCompanyIndex = -1) => {
      const keys = new Set();
      for (const companyIndex of selected.keys()) {
        if (companyIndex === excludedCompanyIndex) continue;
        for (const key of companyPrestigeKeys[companyIndex]) keys.add(key);
      }
      return keys;
    };

    const prestigeGroupsSatisfied = (keys) => (
      requiredPrestigeGroups.every((group) => [...group].some((key) => keys.has(key)))
    );

    const unsatisfiedPrestigeGroups = () => {
      const keys = selectedPrestigeKeys();
      return requiredPrestigeGroups.filter((group) => ![...group].some((key) => keys.has(key)));
    };

    const buildSolution = (coveredMask) => {
      const selectedRows = [...selected.entries()].map(([companyIndex, stateIndex]) => ({
        companyIndex,
        company: model.companies[companyIndex],
        solverState: model.states[companyIndex][stateIndex],
      })).sort((left, right) => (
        stableCompanyName(left.company).localeCompare(stableCompanyName(right.company), undefined, { sensitivity: "base" })
        || left.company.key.localeCompare(right.company.key)
      ));
      if (companyCount !== null && selectedRows.length !== companyCount) return null;
      if ((model.targetMask ^ coveredMask) !== 0n) return null;
      for (const idx of requiredCompanyIndexList) {
        if (!selected.has(idx)) return null;
      }
      for (const row of selectedRows) {
        if (requiredIndices.has(row.companyIndex)) continue;
        let without = 0n;
        for (const other of selectedRows) {
          if (other !== row) without |= other.solverState.coverageMask;
        }
        if ((without & model.targetMask) === model.targetMask && prestigeGroupsSatisfied(selectedPrestigeKeys(row.companyIndex))) {
          return null;
        }
      }
      if (!prestigeGroupsSatisfied(selectedPrestigeKeys())) return null;
      const extraCoverageKeys = [...new Set(selectedRows.flatMap((row) => row.solverState.fixedExtraKeys))].sort();
      return {
        companyKeys: selectedRows.map((row) => row.company.key),
        companyNames: selectedRows.map((row) => row.company.name || row.company.key),
        selectedExtensions: selectedRows.map((row) => row.solverState.selected[0] || null),
        selectedExtensionKeys: selectedRows.map((row) => row.solverState.selectedKeys),
        extraCoverageKeys,
        coveredMask,
      };
    };

    const sortCandidates = (candidates, coveredMask) => {
      return candidates.slice().sort((left, right) => {
        const leftState = model.states[left.companyIndex][left.stateIndex];
        const rightState = model.states[right.companyIndex][right.stateIndex];
        const leftGain = popcount(leftState.coverageMask & model.targetMask & ~coveredMask);
        const rightGain = popcount(rightState.coverageMask & model.targetMask & ~coveredMask);
        return rightGain - leftGain
          || leftState.selectedKeys.length - rightState.selectedKeys.length
          || stableCompanyName(model.companies[left.companyIndex]).localeCompare(
            stableCompanyName(model.companies[right.companyIndex]),
            undefined,
            { sensitivity: "base" },
          );
      });
    };

    const nextStep = (coveredMask) => {
      for (const reqIdx of requiredCompanyIndexList) {
        if (selected.has(reqIdx)) continue;
        const candidates = model.states[reqIdx].map((_, stateIndex) => ({ companyIndex: reqIdx, stateIndex }));
        return candidates.length ? { kind: "branch", candidates: sortCandidates(candidates, coveredMask) } : { kind: "dead" };
      }

      const missingPrestigeGroups = unsatisfiedPrestigeGroups();
      if (coveredMask === model.targetMask && !missingPrestigeGroups.length) {
        return { kind: "leaf" };
      }
      if (companyCount !== null && selected.size >= companyCount) {
        return { kind: "dead" };
      }

      let availableCoverage = coveredMask;
      for (let companyIndex = 0; companyIndex < model.states.length; companyIndex += 1) {
        if (selected.has(companyIndex)) continue;
        for (const stateObj of model.states[companyIndex]) availableCoverage |= stateObj.coverageMask;
      }
      if ((availableCoverage & model.targetMask) !== model.targetMask) {
        return { kind: "dead" };
      }

      if (missingPrestigeGroups.length) {
        let bestPrestigeCandidates = null;
        for (const group of missingPrestigeGroups) {
          const candidates = [];
          for (let companyIndex = 0; companyIndex < model.companies.length; companyIndex += 1) {
            if (selected.has(companyIndex) || ![...group].some((key) => companyPrestigeKeys[companyIndex].has(key))) continue;
            model.states[companyIndex].forEach((_, stateIndex) => {
              candidates.push({ companyIndex, stateIndex });
            });
          }
          if (!candidates.length) return { kind: "dead" };
          if (!bestPrestigeCandidates || candidates.length < bestPrestigeCandidates.length) {
            bestPrestigeCandidates = candidates;
          }
        }
        return { kind: "branch", candidates: sortCandidates(bestPrestigeCandidates, coveredMask) };
      }

      let bestCandidates = null;
      for (let index = 0; index < model.targetKeys.length; index += 1) {
        const bit = 1n << BigInt(index);
        if (coveredMask & bit) continue;
        const candidates = model.candidatesByTarget[index].filter((candidate) => !selected.has(candidate.companyIndex));
        if (!candidates.length) return { kind: "dead" };
        if (!bestCandidates || candidates.length < bestCandidates.length) {
          bestCandidates = candidates;
        }
      }
      if (!bestCandidates) return { kind: "dead" };
      return { kind: "branch", candidates: sortCandidates(bestCandidates, coveredMask) };
    };

    const recordLeaf = (coveredMask) => {
      const solution = buildSolution(coveredMask);
      if (!solution) return;
      const key = solutionKey(solution);
      const existing = results.get(key);
      if (existing) {
        if (isBetterDuplicateSolution(solution, existing)) {
          results.set(key, solution);
        }
        return;
      }
      if (results.size >= maxResults) {
        state.truncated = true;
        return;
      }
      results.set(key, solution);
    };

    const finalize = () => {
      const solutions = [...results.values()].sort(compareSolutions);
      onProgress({ visited: state.visited, solutions: solutions.length, complete: true, truncated: state.truncated });
      return {
        total: solutions.length,
        solutions,
        visited: state.visited,
        truncated: state.truncated,
        maxResults,
        companyUsage: summarizeCompanyUsage(solutions),
      };
    };

    return {
      impossible,
      maxResults,
      onProgress,
      selected,
      state,
      getResultCount: () => results.size,
      nextStep,
      recordLeaf,
      finalize,
    };
  }

  function solveCompanyCombinations(model, options = {}) {
    const ctx = createSolverContext(model, options);
    if (ctx.impossible) return ctx.finalize();

    const visit = (coveredMask) => {
      if (ctx.state.truncated) return;
      ctx.state.visited += 1;
      if (ctx.state.visited % 1024 === 0) {
        ctx.onProgress({ visited: ctx.state.visited, solutions: ctx.getResultCount() });
      }
      const step = ctx.nextStep(coveredMask);
      if (step.kind === "leaf") {
        ctx.recordLeaf(coveredMask);
        return;
      }
      if (step.kind !== "branch") return;
      for (const candidate of step.candidates) {
        if (ctx.state.truncated) return;
        ctx.selected.set(candidate.companyIndex, candidate.stateIndex);
        visit(coveredMask | model.states[candidate.companyIndex][candidate.stateIndex].coverageMask);
        ctx.selected.delete(candidate.companyIndex);
      }
    };

    visit(0n);
    return ctx.finalize();
  }

  function pauseTurn() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  async function solveCompanyCombinationsAsync(model, options = {}) {
    const ctx = createSolverContext(model, options);
    if (ctx.impossible) return ctx.finalize();

    const visit = async (coveredMask) => {
      if (ctx.state.truncated) return;
      ctx.state.visited += 1;
      if (ctx.state.visited % 1024 === 0) {
        ctx.onProgress({ visited: ctx.state.visited, solutions: ctx.getResultCount() });
        await pauseTurn();
      }
      const step = ctx.nextStep(coveredMask);
      if (step.kind === "leaf") {
        ctx.recordLeaf(coveredMask);
        return;
      }
      if (step.kind !== "branch") return;
      for (const candidate of step.candidates) {
        if (ctx.state.truncated) return;
        ctx.selected.set(candidate.companyIndex, candidate.stateIndex);
        await visit(coveredMask | model.states[candidate.companyIndex][candidate.stateIndex].coverageMask);
        ctx.selected.delete(candidate.companyIndex);
      }
    };

    await visit(0n);
    return ctx.finalize();
  }

  const UNKNOWN_INCORPORATION_YEARS = 999;

  function sortCompanySolutions(solutions, sortBy = "default", companyMetaByKey = null) {
    const list = Array.isArray(solutions) ? solutions.slice() : [];
    if (!sortBy || sortBy === "default") {
      return list.sort(compareSolutions);
    }
    const readMeta = (companyKey) => {
      if (!companyMetaByKey) return null;
      return typeof companyMetaByKey.get === "function"
        ? companyMetaByKey.get(companyKey)
        : companyMetaByKey[companyKey];
    };
    const metricCache = new Map();
    const metricsOf = (solution) => {
      const cacheKey = solutionKey(solution);
      if (metricCache.has(cacheKey)) return metricCache.get(cacheKey);
      const prestigeSet = new Set();
      const specialPrestigeSet = new Set();
      let restrictedCount = 0;
      let maxIncorporationYears = 0;
      let totalIncorporationYears = 0;
      let incorporationCompanyCount = 0;
      for (const companyKey of solution.companyKeys || []) {
        const meta = readMeta(companyKey);
        if (!meta) continue;
        if (meta._hasRestriction) restrictedCount += 1;
        for (const pKey of meta._prestigeKeys || []) prestigeSet.add(pKey);
        for (const sKey of meta._specialPrestigeKeys || []) specialPrestigeSet.add(sKey);
        if (typeof meta._incorporationYears === "number") {
          maxIncorporationYears = Math.max(maxIncorporationYears, meta._incorporationYears);
          totalIncorporationYears += meta._incorporationYears;
          if (meta._incorporationYears > 0 || meta._requiresStateIncorporation) {
            incorporationCompanyCount += 1;
          }
        } else if (meta._requiresStateIncorporation) {
          maxIncorporationYears = Math.max(maxIncorporationYears, UNKNOWN_INCORPORATION_YEARS);
          totalIncorporationYears += UNKNOWN_INCORPORATION_YEARS;
          incorporationCompanyCount += 1;
        }
      }
      const usedExtensionCount = solutionUsedExtensionCount(solution);
      const result = {
        prestigeCount: prestigeSet.size,
        specialPrestigeCount: specialPrestigeSet.size,
        restrictedCount,
        usedExtensionCount,
        maxIncorporationYears,
        totalIncorporationYears,
        incorporationCompanyCount,
      };
      metricCache.set(cacheKey, result);
      return result;
    };

    return list.sort((left, right) => {
      if (left.companyKeys.length !== right.companyKeys.length) {
        return left.companyKeys.length - right.companyKeys.length;
      }
      const lm = metricsOf(left);
      const rm = metricsOf(right);
      if (sortBy === "prestige") {
        if (rm.specialPrestigeCount !== lm.specialPrestigeCount) {
          return rm.specialPrestigeCount - lm.specialPrestigeCount;
        }
        if (rm.prestigeCount !== lm.prestigeCount) {
          return rm.prestigeCount - lm.prestigeCount;
        }
      } else if (sortBy === "unrestricted") {
        if (lm.restrictedCount !== rm.restrictedCount) {
          return lm.restrictedCount - rm.restrictedCount;
        }
      } else if (sortBy === "no_extension") {
        if (lm.usedExtensionCount !== rm.usedExtensionCount) {
          return lm.usedExtensionCount - rm.usedExtensionCount;
        }
      } else if (sortBy === "incorporation") {
        if (lm.maxIncorporationYears !== rm.maxIncorporationYears) {
          return lm.maxIncorporationYears - rm.maxIncorporationYears;
        }
        if (lm.totalIncorporationYears !== rm.totalIncorporationYears) {
          return lm.totalIncorporationYears - rm.totalIncorporationYears;
        }
        if (lm.incorporationCompanyCount !== rm.incorporationCompanyCount) {
          return lm.incorporationCompanyCount - rm.incorporationCompanyCount;
        }
      }
      return compareSolutions(left, right);
    });
  }

  const api = {
    DEFAULT_MAX_SOLVER_RESULTS,
    createCompanySolverModel,
    solveCompanyCombinations,
    solveCompanyCombinationsAsync,
    sortCompanySolutions,
    summarizeCompanyUsage,
  };

  if (globalScope) globalScope.COMPANY_SOLVER_CORE = api;
  if (typeof module === "object" && module && typeof module.exports === "object") {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
