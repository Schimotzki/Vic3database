const COMPANY_SOLVER_PAGE_SIZE = 20;
const COMPANY_SOLVER_PRESET_MAX = 7;
const COMPANY_SOLVER_MAX_COMPANIES = 30;
const COMPANY_SOLVER_DEFAULT_MAX_RESULTS = 5000;
let companySolverWorker = null;
let companySolverShareFeedbackTimer = 0;
let companySolverPreserveSlotFocus = false;

function solverDisclosureIconHtml() {
  return '<span class="cs-disclosure-icon" aria-hidden="true"><img class="lucide-icon" src="assets/lucide/icons/chevron-down.svg" alt=""></span>';
}

function solverT(key, fallback, args) {
  const template = translateMessage(key, fallback);
  return String(template).replace(/\{(\w+)\}/g, (_, name) => renderTextSpec((args || {})[name]));
}

function companySolverAvailable() {
  return companies.length > 0;
}

function solverBuildingGroups() {
  if (typeof buildCompanyToolBuildingGroups === "function") {
    return buildCompanyToolBuildingGroups(companies, typeof buildingRecordByKey !== "undefined" ? buildingRecordByKey : null);
  }
  return companySolverBuildingGroups;
}

function solverCompanyKindKey(company) {
  if (typeof companyKindKey === "function") return companyKindKey(company);
  if (company?.company_kind) return company.company_kind;
  if (company?.key === "company_paradox") return "easter_egg";
  return company?.flavored_company ? "historical" : "generic";
}

function solverCompanyDlcKey(company) {
  if (typeof companyDlcKey === "function") return companyDlcKey(company);
  return company?.dlc_key || "base";
}

function solverEntityPillHtml({
  tone = "c3",
  iconHtml = "",
  label = "",
  href = "",
  attrs = "",
  title = "",
  removable = false,
  className = "",
  conceptKind = "",
  conceptKey = "",
} = {}) {
  const classes = ["cs-pill", `cs-pill--${tone}`, className].filter(Boolean).join(" ");
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : (label ? ` title="${escapeHtml(label)}"` : "");
  const conceptAttrs = conceptKind && conceptKey
    ? ` data-concept-kind="${escapeHtml(conceptKind)}" data-concept-key="${escapeHtml(conceptKey)}"`
    : "";
  const extraAttrs = attrs ? ` ${attrs}` : "";
  const removeTag = removable ? '<span class="cs-pill-remove" aria-hidden="true">×</span>' : "";
  const inner = `${iconHtml}<span class="cs-pill-label">${escapeHtml(label)}</span>${removeTag}`;
  if (href) {
    return `<a class="${classes}" href="${escapeHtml(href)}"${conceptAttrs}${titleAttr}${extraAttrs}>${inner}</a>`;
  }
  if (attrs && /\bdata-/.test(attrs) && !/\bdata-concept-/.test(attrs)) {
    return `<button type="button" class="${classes} is-interactive"${conceptAttrs}${titleAttr}${extraAttrs}>${inner}</button>`;
  }
  return `<span class="${classes}"${conceptAttrs}${titleAttr}${extraAttrs}>${inner}</span>`;
}

function solverSerializeQueryParams() {
  const solver = state.companySolver;
  const params = new URLSearchParams();
  if (solver.selectedBuildings.size) params.set("b", [...solver.selectedBuildings].join(","));
  if (!solver.autoCompanyCount && Number.isInteger(solver.companyCount)) params.set("n", String(solver.companyCount));
  if (solver.selectedPrestigeGoods.size) params.set("p", [...solver.selectedPrestigeGoods].join(","));
  if (solver.unrestrictedOnly) params.set("u", "1");
  if (solver.excludeConstructionCompany) params.set("ec", "1");
  if (solver.excludeGenericCompanies) params.set("eg", "1");
  if (solver.excludeEasterEggCompanies) params.set("ee", "1");
  if (solver.selectedCountryTag) params.set("ctry", solver.selectedCountryTag);
  if (solver.sortBy && solver.sortBy !== "default") params.set("sort", solver.sortBy);
  if (solver.requiredCompanies.size) params.set("req", [...solver.requiredCompanies].join(","));
  if (solver.excludedCompanies.size) params.set("exc", [...solver.excludedCompanies].join(","));
  if (solver.selectedKinds.size) params.set("kind", [...solver.selectedKinds].join(","));
  if (solver.selectedDlcs.size) params.set("dlc", [...solver.selectedDlcs].join(","));
  if (solver.selectedVcChanges?.size) params.set("vc", [...solver.selectedVcChanges].join(","));
  return params;
}

function companySolverRoutePath() {
  const params = solverSerializeQueryParams();
  const qs = params.toString();
  return qs ? `/company/solver?${qs}` : "/company/solver";
}

function syncCompanySolverRoute() {
  if (state.view === "company" && state.detailKind === "companySolver" && typeof replaceHash === "function") {
    replaceHash(companySolverRoutePath());
  }
}

function parseQueryListParam(query, key) {
  const raw = query?.get ? query.get(key) : "";
  if (!raw) return [];
  return raw.split(",").map((item) => item.trim()).filter(Boolean);
}

const COMPANY_SOLVER_SORT_OPTIONS = ["default", "prestige", "unrestricted", "no_extension", "incorporation"];

function applyCompanySolverQuery(query) {
  if (!query) return false;
  const keys = ["b", "n", "p", "u", "ec", "eg", "ee", "ctry", "sort", "req", "exc", "kind", "dlc", "vc"];
  const hasAny = keys.some((key) => query.has(key));
  if (!hasAny) return false;

  const solver = state.companySolver;
  const validBuildingKeys = new Set(solverBuildingGroups().flatMap((group) => group.items.map((item) => item.buildingKey)));
  solver.selectedBuildings = new Set(parseQueryListParam(query, "b").filter((key) => validBuildingKeys.has(key) || buildingRecordByKey.has(key)));
  const availablePrestigeKeys = new Set(solverAvailablePrestigeGoods().map((item) => item.key));
  solver.selectedPrestigeGoods = new Set(parseQueryListParam(query, "p").filter((key) => availablePrestigeKeys.has(key)));
  solver.unrestrictedOnly = query.get("u") === "1";
  solver.excludeConstructionCompany = query.get("ec") === "1";
  solver.excludeGenericCompanies = query.get("eg") === "1";
  solver.excludeEasterEggCompanies = query.get("ee") === "1";
  const rawCtry = String(query.get("ctry") || "").trim().toUpperCase();
  solver.selectedCountryTag = rawCtry && typeof byTag !== "undefined" && byTag.has(rawCtry) ? rawCtry : "";
  if (solver.selectedCountryTag) solver.unrestrictedOnly = false;
  const rawSort = String(query.get("sort") || "default").trim();
  solver.sortBy = COMPANY_SOLVER_SORT_OPTIONS.includes(rawSort) ? rawSort : "default";
  solver.requiredCompanies = new Set(parseQueryListParam(query, "req").filter((key) => byCompany.has(key)));
  solver.excludedCompanies = new Set(parseQueryListParam(query, "exc").filter((key) => byCompany.has(key) && !solver.requiredCompanies.has(key)));
  const validKinds = new Set((typeof companyKindOptions !== "undefined" ? companyKindOptions : []).map((item) => item.key));
  solver.selectedKinds = new Set(parseQueryListParam(query, "kind").filter((key) => !validKinds.size || validKinds.has(key)));
  if (solver.excludeGenericCompanies) solver.selectedKinds.delete("generic");
  if (solver.excludeEasterEggCompanies) solver.selectedKinds.delete("easter_egg");
  const validDlcs = new Set((typeof companyDlcOptions !== "undefined" ? companyDlcOptions : []).map((item) => item.key));
  solver.selectedDlcs = new Set(parseQueryListParam(query, "dlc").filter((key) => !validDlcs.size || validDlcs.has(key)));
  solver.selectedVcChanges = new Set(parseQueryListParam(query, "vc").filter((key) => key === "added" || key === "adjusted"));

  const rawN = Number(query.get("n"));
  if (Number.isInteger(rawN) && rawN >= 1 && rawN <= COMPANY_SOLVER_MAX_COMPANIES) {
    solver.companyCount = rawN;
    solver.autoCompanyCount = false;
  } else {
    solver.companyCount = Math.max(1, solver.requiredCompanies.size || 1);
    solver.autoCompanyCount = true;
  }
  if (solver.selectedKinds.size || solver.selectedDlcs.size || solver.selectedVcChanges?.size) {
    solver.advancedFilterOpen = true;
  }
  if (solver.requiredCompanies.size || solver.excludedCompanies.size) {
    solver.constraintsOpen = true;
  }
  companySolverInvalidate();
  return solver.selectedBuildings.size > 0;
}

function resetCompanySolverAll() {
  const solver = state.companySolver;
  solver.selectedBuildings.clear();
  solver.selectedPrestigeGoods.clear();
  solver.requiredCompanies.clear();
  solver.excludedCompanies.clear();
  solver.selectedKinds.clear();
  solver.selectedDlcs.clear();
  solver.selectedVcChanges?.clear();
  solver.unrestrictedOnly = false;
  solver.excludeConstructionCompany = false;
  solver.excludeGenericCompanies = false;
  solver.excludeEasterEggCompanies = false;
  solver.selectedCountryTag = "";
  solver.countrySearch = "";
  solver.sortBy = "default";
  solver.companyConstraintSearch = "";
  solver.companyCount = 1;
  solver.autoCompanyCount = true;
  solver.buildingPickerOpen = true;
  companySolverCancel();
  solver.requestId += 1;
  companySolverResetResults("idle");
  syncCompanySolverRoute();
  render();
}

async function setCompanySolverView() {
  if (!companyToolsFeatureAvailable()) return;
  changeBoard("company", "companySolver");
  state.selectedCompany = "";
  replaceHash(companySolverRoutePath());
  await ensureDataChunksForRoute();
  render();
}

function companySolverResetResults(status) {
  state.companySolver.status = status || "idle";
  state.companySolver.page = 1;
  state.companySolver.pageCount = 0;
  state.companySolver.total = 0;
  state.companySolver.truncated = false;
  state.companySolver.solutions = [];
  state.companySolver.allSolutions = [];
  state.companySolver.companyUsage = [];
  state.companySolver.progress = { visited: 0, solutions: 0, found: 0 };
  state.companySolver.selectedSolution = null;
  state.companySolver.error = "";
}

function companySolverCancel() {
  if (!companySolverWorker) return;
  companySolverWorker.terminate();
  companySolverWorker = null;
}

function companySolverInvalidate() {
  companySolverCancel();
  state.companySolver.requestId += 1;
  companySolverResetResults(state.companySolver.selectedBuildings.size ? "dirty" : "idle");
}

function ensureCompanySolverWorker() {
  if (companySolverWorker) return companySolverWorker;
  let worker;
  try {
    worker = new Worker("app/company-solver-worker.js?v=site-1.14.010");
  } catch (error) {
    return null;
  }
  companySolverWorker = worker;
  worker.addEventListener("message", (event) => {
    if (worker !== companySolverWorker) return;
    const message = event.data || {};
    if (message.requestId !== state.companySolver.requestId) return;
    if (message.type === "progress") {
      state.companySolver.status = "running";
      state.companySolver.progress = message;
      renderCompanySolverBoard();
    } else if (message.type === "complete") {
      if (!message.total && state.companySolver.autoCompanyCount && state.companySolver.companyCount < Math.min(COMPANY_SOLVER_MAX_COMPANIES, solverCompaniesForRequest().length)) {
        state.companySolver.companyCount += 1;
        runCompanySolverRequest(state.companySolver.requestId);
        return;
      }
      state.companySolver.status = "complete";
      state.companySolver.total = message.total;
      state.companySolver.truncated = Boolean(message.truncated);
      state.companySolver.maxResults = Number.isFinite(message.maxResults) ? message.maxResults : COMPANY_SOLVER_DEFAULT_MAX_RESULTS;
      state.companySolver.pageCount = message.pageCount;
      state.companySolver.companyUsage = message.companyUsage || [];
      if (message.total > 0) state.companySolver.buildingPickerOpen = false;
      renderCompanySolverBoard();
    } else if (message.type === "page") {
      state.companySolver.page = message.page;
      state.companySolver.solutions = message.solutions || [];
      if (message.page === 1 && !state.companySolver.selectedSolution && state.companySolver.solutions.length > 0) {
        const first = state.companySolver.solutions[0];
        first.ordinal = 1;
        state.companySolver.selectedSolution = first;
      }
      renderCompanySolverBoard();
      if (state.companySolver.selectedSolution) renderCompanySolverDetail();
    } else if (message.type === "error") {
      const failedRequestId = state.companySolver.requestId;
      companySolverWorker = null;
      worker.terminate();
      if (state.companySolver.status === "running") {
        runCompanySolverFallback(failedRequestId);
        return;
      }
      state.companySolver.status = "error";
      state.companySolver.error = message.message || t("board.company.solverError", "求解失败");
      renderCompanySolverBoard();
    }
  });
  worker.addEventListener("error", (event) => {
    if (worker !== companySolverWorker) return;
    const failedRequestId = state.companySolver.requestId;
    companySolverWorker = null;
    worker.terminate();
    if (state.companySolver.status === "running") {
      runCompanySolverFallback(failedRequestId);
      return;
    }
    state.companySolver.status = "error";
    state.companySolver.error = (event.message ? "Worker: " + event.message + "；" : "") + t("board.company.solverError", "求解失败");
    renderCompanySolverBoard();
  });
  return worker;
}

function runCompanySolver() {
  if (!companySolverAvailable() || !state.companySolver.selectedBuildings.size) return;
  companySolverCancel();
  state.companySolver.requestId += 1;
  const requestId = state.companySolver.requestId;
  state.companySolver.usageOpen = false;
  companySolverResetResults("running");
  const minCount = Math.max(1, state.companySolver.requiredCompanies.size || 1);
  if (state.companySolver.autoCompanyCount) {
    state.companySolver.companyCount = minCount;
  } else {
    state.companySolver.companyCount = Math.max(1, Number(state.companySolver.companyCount) || 1);
  }
  syncCompanySolverRoute();
  runCompanySolverRequest(requestId);
}

function solverCompanyIncorporationInfo(company) {
  if (typeof companyIncorporationYearsForCountry !== "function") {
    return { requiresIncorporation: false, years: 0 };
  }
  const tag = state.companySolver.selectedCountryTag;
  const country = tag && typeof byTag !== "undefined" ? byTag.get(tag) || null : null;
  return companyIncorporationYearsForCountry(company, country);
}

function buildSolverCompanyPayload(company) {
  const prestigeKeys = [...new Set((company.possible_prestige_goods || []).map((item) => item?.key || item).filter(Boolean))];
  const specialPrestigeKeys = prestigeKeys.filter((key) => !key.startsWith("prestige_good_generic_"));
  const inc = solverCompanyIncorporationInfo(company);
  return {
    ...company,
    name: entityText(company, "name", company.key),
    _hasRestriction: solverCompanyHasCultureCountryRestriction(company),
    _prestigeKeys: prestigeKeys,
    _specialPrestigeKeys: specialPrestigeKeys,
    _requiresStateIncorporation: Boolean(inc.requiresIncorporation),
    _incorporationYears: typeof inc.years === "number" ? inc.years : null,
  };
}

function buildSolverCompanyMetaMap() {
  const map = new Map();
  for (const company of companies || []) {
    if (!company?.key) continue;
    const prestigeKeys = [...new Set((company.possible_prestige_goods || []).map((item) => item?.key || item).filter(Boolean))];
    const specialPrestigeKeys = prestigeKeys.filter((key) => !key.startsWith("prestige_good_generic_"));
    const inc = solverCompanyIncorporationInfo(company);
    map.set(company.key, {
      _hasRestriction: solverCompanyHasCultureCountryRestriction(company),
      _prestigeKeys: prestigeKeys,
      _specialPrestigeKeys: specialPrestigeKeys,
      _requiresStateIncorporation: Boolean(inc.requiresIncorporation),
      _incorporationYears: typeof inc.years === "number" ? inc.years : null,
    });
  }
  return map;
}

function runCompanySolverRequest(requestId) {
  const maxResults = Number.isFinite(state.companySolver.maxResults) && state.companySolver.maxResults > 0
    ? state.companySolver.maxResults
    : COMPANY_SOLVER_DEFAULT_MAX_RESULTS;
  const requiredCompanyKeys = [...state.companySolver.requiredCompanies];
  const excludedCompanyKeys = [...state.companySolver.excludedCompanies];
  const requiredPrestigeGroups = solverPrestigeGoodGroups();
  const requestCompanies = solverCompaniesForRequest().map(buildSolverCompanyPayload);

  const worker = ensureCompanySolverWorker();
  if (!worker) {
    render();
    runCompanySolverFallback(requestId);
    return;
  }
  worker.postMessage({
    type: "run",
    requestId,
    targetKeys: [...state.companySolver.selectedBuildings],
    companies: requestCompanies,
    companyCount: state.companySolver.companyCount,
    maxResults,
    sortBy: state.companySolver.sortBy || "default",
    requiredCompanyKeys,
    excludedCompanyKeys,
    requiredPrestigeGroups,
  });
  render();
}

async function runCompanySolverFallback(requestId) {
  if (!window.COMPANY_SOLVER_CORE?.solveCompanyCombinationsAsync) {
    state.companySolver.status = "error";
    state.companySolver.error = solverT("board.company.solverError", "求解失败");
    renderCompanySolverBoard();
    return;
  }
  try {
    const maxResults = Number.isFinite(state.companySolver.maxResults) && state.companySolver.maxResults > 0
      ? state.companySolver.maxResults
      : COMPANY_SOLVER_DEFAULT_MAX_RESULTS;
    const requiredCompanyKeys = [...state.companySolver.requiredCompanies];
    const excludedCompanyKeys = [...state.companySolver.excludedCompanies];
    const requiredPrestigeGroups = solverPrestigeGoodGroups();
    const requestCompanies = solverCompaniesForRequest().map(buildSolverCompanyPayload);
    const model = window.COMPANY_SOLVER_CORE.createCompanySolverModel(
      requestCompanies,
      [...state.companySolver.selectedBuildings],
      { requiredCompanyKeys, excludedCompanyKeys, requiredPrestigeGroups },
    );
    const result = await window.COMPANY_SOLVER_CORE.solveCompanyCombinationsAsync(model, {
      maxResults,
      companyCount: state.companySolver.companyCount,
      requiredCompanyKeys,
      requiredPrestigeGroups,
      onProgress: (progress) => {
        if (requestId !== state.companySolver.requestId) return;
        state.companySolver.status = "running";
        state.companySolver.progress = progress;
        if (progress.visited % 8192 === 0) renderCompanySolverBoard();
      },
    });
    if (requestId !== state.companySolver.requestId) return;
    if (!result.total && state.companySolver.autoCompanyCount && state.companySolver.companyCount < Math.min(COMPANY_SOLVER_MAX_COMPANIES, solverCompaniesForRequest().length)) {
      state.companySolver.companyCount += 1;
      runCompanySolverRequest(requestId);
      return;
    }
    const sortBy = state.companySolver.sortBy || "default";
    const sortedSolutions = window.COMPANY_SOLVER_CORE.sortCompanySolutions
      ? window.COMPANY_SOLVER_CORE.sortCompanySolutions(result.solutions, sortBy, buildSolverCompanyMetaMap())
      : result.solutions;
    state.companySolver.status = "complete";
    state.companySolver.total = result.total;
    state.companySolver.truncated = Boolean(result.truncated);
    state.companySolver.maxResults = Number.isFinite(result.maxResults) ? result.maxResults : maxResults;
    state.companySolver.pageCount = Math.max(1, Math.ceil(result.total / COMPANY_SOLVER_PAGE_SIZE));
    state.companySolver.allSolutions = sortedSolutions;
    state.companySolver.companyUsage = result.companyUsage || [];
    state.companySolver.solutions = sortedSolutions.slice(0, COMPANY_SOLVER_PAGE_SIZE);
    if (result.total > 0) {
      state.companySolver.buildingPickerOpen = false;
      if (state.companySolver.solutions.length > 0) {
        const first = state.companySolver.solutions[0];
        first.ordinal = 1;
        state.companySolver.selectedSolution = first;
      }
    }
    renderCompanySolverBoard();
    if (state.companySolver.selectedSolution) renderCompanySolverDetail();
  } catch (error) {
    state.companySolver.status = "error";
    state.companySolver.error = error instanceof Error ? error.message : String(error);
    renderCompanySolverBoard();
  }
}

function changeCompanySolverSort(sortBy) {
  const nextSort = COMPANY_SOLVER_SORT_OPTIONS.includes(sortBy) ? sortBy : "default";
  state.companySolver.sortBy = nextSort;
  syncCompanySolverRoute();
  if (state.companySolver.status !== "complete" || !state.companySolver.total) {
    renderCompanySolverBoard();
    return;
  }
  state.companySolver.page = 1;
  state.companySolver.selectedSolution = null;
  if (companySolverWorker) {
    companySolverWorker.postMessage({ type: "sort", requestId: state.companySolver.requestId, sortBy: nextSort });
    return;
  }
  if (window.COMPANY_SOLVER_CORE?.sortCompanySolutions) {
    const sorted = window.COMPANY_SOLVER_CORE.sortCompanySolutions(
      state.companySolver.allSolutions,
      nextSort,
      buildSolverCompanyMetaMap(),
    );
    state.companySolver.allSolutions = sorted;
    state.companySolver.solutions = sorted.slice(0, COMPANY_SOLVER_PAGE_SIZE);
    if (state.companySolver.solutions.length > 0) {
      const first = state.companySolver.solutions[0];
      first.ordinal = 1;
      state.companySolver.selectedSolution = first;
    }
  }
  renderCompanySolverBoard();
  renderCompanySolverDetail();
}

function requestCompanySolverPage(page) {
  if (state.companySolver.status !== "complete") return;
  const targetPage = Math.max(1, Math.min(state.companySolver.pageCount || 1, Number(page) || 1));
  if (!companySolverWorker) {
    state.companySolver.page = targetPage;
    const start = (targetPage - 1) * COMPANY_SOLVER_PAGE_SIZE;
    state.companySolver.solutions = state.companySolver.allSolutions.slice(start, start + COMPANY_SOLVER_PAGE_SIZE);
    renderCompanySolverBoard();
    return;
  }
  companySolverWorker.postMessage({ type: "page", requestId: state.companySolver.requestId, page: targetPage });
}

function renderCompanySolverPagination(solver) {
  if (solver.status !== "complete" || !solver.total) return "";
  return `<div class="company-solver-pagination"><button type="button" class="cs-page-btn" data-company-solver-page="prev" ${solver.page <= 1 ? "disabled" : ""} aria-label="${escapeHtml(solverT("board.company.previousPage", "上一页"))}">‹</button><span>${escapeHtml(solverT("board.company.solverPage", "第 {page} / {pages} 页", { page: solver.page, pages: solver.pageCount }))}</span><button type="button" class="cs-page-btn" data-company-solver-page="next" ${solver.page >= solver.pageCount ? "disabled" : ""} aria-label="${escapeHtml(solverT("board.company.nextPage", "下一页"))}">›</button></div>`;
}

function renderCompanySolverUsage(solver) {
  if (solver.status !== "complete" || !solver.total || !solver.companyUsage?.length) return "";
  const rows = solver.companyUsage.map(({ companyKey, count }) => {
    const company = byCompany.get(companyKey);
    if (!company) return "";
    const percent = Math.round((count / solver.total) * 10000) / 100;
    const isRequired = state.companySolver.requiredCompanies.has(companyKey);
    const isExcluded = state.companySolver.excludedCompanies.has(companyKey);
    return `<div class="company-solver-usage-item">
      <div class="cs-usage-bar" style="--cs-usage-pct: ${Math.min(100, Math.max(0, percent))}%" aria-hidden="true"></div>
      <span class="company-solver-usage-company">${solverCompanyIcon(company)}<span>${escapeHtml(solverCompanyLabel(company))}</span></span>
      <span class="company-solver-usage-actions">
        <span class="company-solver-usage-count">${escapeHtml(localizedNumber(count))}/${escapeHtml(localizedNumber(solver.total))} · ${escapeHtml(localizedNumber(percent))}%</span>
        <button type="button" class="company-solver-constraint-mini${isRequired ? " is-active" : ""}" data-company-solver-require-company="${escapeHtml(companyKey)}" aria-pressed="${String(isRequired)}" title="${escapeHtml(solverT("board.company.solverRequire", "设为必选"))}">+</button>
        <button type="button" class="company-solver-constraint-mini is-exclude${isExcluded ? " is-active" : ""}" data-company-solver-exclude-company="${escapeHtml(companyKey)}" aria-pressed="${String(isExcluded)}" title="${escapeHtml(solverT("board.company.solverExclude", "排除此公司"))}">−</button>
      </span>
    </div>`;
  }).join("");
  return rows
    ? `<details class="company-solver-usage" data-company-solver-usage${solver.usageOpen ? " open" : ""}><summary><span>${escapeHtml(solverT("board.company.solverUsageTitle", "公司使用率"))}</span><span class="cs-badge">${escapeHtml(localizedNumber(solver.companyUsage.length))}</span>${solverDisclosureIconHtml()}</summary><div class="company-solver-usage-list">${rows}</div></details>`
    : "";
}

function renderCompanySolverPrestigeFilters() {
  const selected = state.companySolver.selectedPrestigeGoods;
  const availableKeys = new Set(solverAvailablePrestigeGoods().map((item) => item.key));
  const referencedKeys = new Set(companies.flatMap((company) => (company.possible_prestige_goods || []).map((item) => item.key || item)).filter(Boolean));
  const categoryOrder = ["staple", "industrial", "luxury", "military", "pop", "local", "other"];
  const goodOrder = new Map(goods.map((good, index) => [good.key, index]));
  const byCategory = new Map();
  for (const item of prestigeGoods) {
    if (!referencedKeys.has(item.key)) continue;
    const baseGood = goodByKey.get(item.base_good_key);
    const category = baseGood?.category || "other";
    if (!byCategory.has(category)) byCategory.set(category, new Map());
    const byBaseGood = byCategory.get(category);
    if (!byBaseGood.has(item.base_good_key)) byBaseGood.set(item.base_good_key, []);
    byBaseGood.get(item.base_good_key).push(item);
  }
  const orderedCategories = [...byCategory.entries()].sort(([left], [right]) => {
    const leftIndex = categoryOrder.indexOf(left);
    const rightIndex = categoryOrder.indexOf(right);
    return (leftIndex < 0 ? categoryOrder.length : leftIndex) - (rightIndex < 0 ? categoryOrder.length : rightIndex) || left.localeCompare(right);
  });
  const categories = orderedCategories.map(([category, byBaseGood]) => {
    const groups = [...byBaseGood.entries()].sort(([left], [right]) => {
      return (goodOrder.get(left) ?? Number.MAX_SAFE_INTEGER) - (goodOrder.get(right) ?? Number.MAX_SAFE_INTEGER) || left.localeCompare(right);
    }).map(([baseKey, items]) => '<div class="company-solver-prestige-group" data-company-solver-prestige-group="' + escapeHtml(baseKey) + '"><div class="company-solver-prestige-options">' + items.slice().sort((left, right) => entityText(left, "name", left.key).localeCompare(entityText(right, "name", right.key)) || left.key.localeCompare(right.key)).map((item) => {
      const enabled = availableKeys.has(item.key);
      const label = entityText(item, "name", item.key);
      return '<label class="company-solver-prestige-option' + (enabled ? "" : " is-disabled") + '" title="' + escapeHtml(label) + '"><input type="checkbox" data-company-solver-prestige="' + escapeHtml(item.key) + '" aria-label="' + escapeHtml(label) + '"' + (selected.has(item.key) ? " checked" : "") + (enabled ? "" : " disabled") + '>' + goodsIconHtml(item, "company-solver-prestige-filter-icon") + '</label>';
    }).join("") + '</div></div>').join("");
    const categoryLabel = translateMessage("enum.goodCategory." + category, category);
    return '<section class="company-solver-prestige-category" data-company-solver-prestige-category="' + escapeHtml(category) + '"><h3>' + escapeHtml(categoryLabel) + '</h3><div class="company-solver-prestige-category-groups">' + groups + '</div></section>';
  }).join("");
  const badge = selected.size ? `<span class="cs-badge is-accent">${escapeHtml(localizedNumber(selected.size))}</span>` : "";
  return `<details class="cs-side-section company-solver-prestige-filter" data-company-solver-prestige-filter${state.companySolver.prestigeFilterOpen ? " open" : ""}><summary><span>${escapeHtml(solverT("board.company.solverPrestigeFilter", "名贵商品"))}</span>${badge}${solverDisclosureIconHtml()}</summary><div class="company-solver-prestige-groups">${categories}</div></details>`;
}

function solverCompanyConstraintSearchText(company) {
  const label = solverCompanyLabel(company);
  const pinyin = window.pinyinPro?.pinyin
    ? window.pinyinPro.pinyin(label, { toneType: "none", type: "array" }).join("")
    : "";
  return [label, company.key, pinyin].join(" ").toLocaleLowerCase();
}

function renderCompanySolverConstraintCandidatesHtml() {
  const query = String(state.companySolver.companyConstraintSearch || "").trim().toLocaleLowerCase();
  if (!query) return "";
  const matches = companies
    .filter((company) => solverCompanyConstraintSearchText(company).includes(query))
    .slice(0, 12);
  if (!matches.length) {
    return '<p class="empty company-solver-constraint-empty">' + escapeHtml(solverT("board.company.empty", "没有匹配结果。")) + "</p>";
  }
  return matches.map((company) => {
    const isReq = state.companySolver.requiredCompanies.has(company.key);
    const isExc = state.companySolver.excludedCompanies.has(company.key);
    const label = solverCompanyLabel(company);
    return '<div class="company-solver-constraint-candidate"><span class="company-solver-constraint-candidate-name">' + solverCompanyIcon(company) + "<span>" + escapeHtml(label) + '</span></span><span class="company-solver-constraint-candidate-actions"><button type="button" class="company-solver-constraint-btn' + (isReq ? " is-active" : "") + '" data-company-solver-require-company="' + escapeHtml(company.key) + '" aria-pressed="' + String(isReq) + '">' + escapeHtml(solverT("board.company.solverRequireAdd", "+ 必选")) + '</button><button type="button" class="company-solver-constraint-btn is-exclude' + (isExc ? " is-active" : "") + '" data-company-solver-exclude-company="' + escapeHtml(company.key) + '" aria-pressed="' + String(isExc) + '">' + escapeHtml(solverT("board.company.solverExcludeAdd", "− 排除")) + "</button></span></div>";
  }).join("");
}

function solverSlotModeText(solver) {
  return solver.autoCompanyCount
    ? solverT("board.company.solverSlotAutoLabel", "自动最少")
    : solverT("board.company.solverSlotExactLabel", "精确 {count} 家", { count: solver.companyCount });
}

function syncCompanySolverSlotControlState() {
  const host = els.companySolverFilterPanel;
  if (!host) return;
  const solver = state.companySolver;
  const isCustomSlot = !solver.autoCompanyCount && solver.companyCount > COMPANY_SOLVER_PRESET_MAX;
  const modeTag = host.querySelector(".cs-mode-tag");
  if (modeTag) modeTag.textContent = solverSlotModeText(solver);
  host.querySelectorAll("[data-company-solver-slot]").forEach((btn) => {
    const val = btn.dataset.companySolverSlot;
    const pressed = val === "auto"
      ? solver.autoCompanyCount
      : (!solver.autoCompanyCount && solver.companyCount === Number(val));
    btn.setAttribute("aria-pressed", String(pressed));
  });
  const customRow = host.querySelector(".cs-slot-custom-row");
  if (customRow) customRow.classList.toggle("is-active", isCustomSlot);
}

function solverCountrySearchText(country) {
  const label = entityText(country, "name", country?.tag || "");
  const pinyin = window.pinyinPro?.pinyin
    ? window.pinyinPro.pinyin(label, { toneType: "none", type: "array" }).join("")
    : "";
  return [label, country?.tag, pinyin].join(" ").toLocaleLowerCase();
}

function renderCompanySolverCountryCandidatesHtml() {
  const query = String(state.companySolver.countrySearch || "").trim().toLocaleLowerCase();
  if (!query || typeof countries === "undefined" || !countries.length) return "";
  const matches = countries
    .filter((country) => country?.tag && solverCountrySearchText(country).includes(query))
    .sort((left, right) => {
      const ls = left.existsAtStart === "是" || left.existsAtStart === true ? 0 : 1;
      const rs = right.existsAtStart === "是" || right.existsAtStart === true ? 0 : 1;
      if (ls !== rs) return ls - rs;
      return entityText(left, "name", left.tag).localeCompare(entityText(right, "name", right.tag));
    })
    .slice(0, 8);
  if (!matches.length) {
    return '<p class="empty cs-empty-inline">' + escapeHtml(solverT("board.company.empty", "没有匹配结果。")) + "</p>";
  }
  return matches.map((country) => {
    const name = entityText(country, "name", country.tag);
    return `<button type="button" class="cs-country-candidate-btn" data-company-solver-select-country="${escapeHtml(country.tag)}"><span class="cs-tag-mono">${escapeHtml(country.tag)}</span><span>${escapeHtml(name)}</span></button>`;
  }).join("");
}

function renderCompanySolverSidebar() {
  const host = els.companySolverFilterPanel;
  if (!host) return;
  if (!companySolverAvailable()) {
    host.innerHTML = "";
    return;
  }
  const activeEl = typeof document !== "undefined" ? document.activeElement : null;
  if (companySolverPreserveSlotFocus && activeEl && activeEl.matches?.("[data-company-solver-slot-custom]") && host.contains(activeEl)) {
    syncCompanySolverSlotControlState();
    return;
  }
  const solver = state.companySolver;
  const selectedCountry = solver.selectedCountryTag && typeof byTag !== "undefined" ? byTag.get(solver.selectedCountryTag) : null;
  const selectedCountryPillHtml = selectedCountry
    ? solverEntityPillHtml({
        tone: "c1",
        iconHtml: `<span class="cs-tag-mono">${escapeHtml(selectedCountry.tag)}</span>`,
        label: entityText(selectedCountry, "name", selectedCountry.tag),
        attrs: `data-company-solver-clear-country="${escapeHtml(selectedCountry.tag)}"`,
        removable: true,
      })
    : "";
  const slotModeText = solverSlotModeText(solver);
  const isCustomSlot = !solver.autoCompanyCount && solver.companyCount > COMPANY_SOLVER_PRESET_MAX;

  const slotButtons = [
    `<button type="button" class="v3-segmented-btn" data-company-solver-slot="auto" aria-pressed="${String(solver.autoCompanyCount)}">${escapeHtml(solverT("board.company.solverSlotAuto", "自动"))}</button>`,
    ...Array.from({ length: COMPANY_SOLVER_PRESET_MAX }, (_, index) => index + 1).map((count) => {
      const active = !solver.autoCompanyCount && solver.companyCount === count;
      return `<button type="button" class="v3-segmented-btn" data-company-solver-slot="${count}" aria-pressed="${String(active)}">${count}</button>`;
    }),
  ].join("");

  const presentDlcKeys = new Set(companies.map(solverCompanyDlcKey));
  const kindOptions = (typeof companyKindOptions !== "undefined" ? companyKindOptions : []).map((opt) => {
    const active = solver.selectedKinds.has(opt.key);
    const label = translateMessage(`enum.companyKind.${opt.key}`, opt.label);
    return `<button type="button" class="cs-filter-pill${active ? " is-selected" : ""}" data-company-solver-kind="${escapeHtml(opt.key)}" aria-pressed="${String(active)}">${escapeHtml(label)}</button>`;
  }).join("");

  const dlcOptions = (typeof companyDlcOptions !== "undefined" ? companyDlcOptions : [])
    .filter((opt) => presentDlcKeys.has(opt.key) || solver.selectedDlcs.has(opt.key))
    .map((opt) => {
      const active = solver.selectedDlcs.has(opt.key);
      const localized = translateMessage(`enum.companyDlc.${opt.key}`, opt.label);
      const rawTitle = opt.title || opt.label || opt.key;
      const fullTitle = rawTitle && rawTitle !== localized ? `${localized} / ${rawTitle}` : localized;
      const icon = typeof dlcIconHtml === "function"
        ? dlcIconHtml(opt)
        : (opt.icon ? `<img class="dlc-icon" src="assets/dlc/${escapeHtml(encodeURIComponent(opt.icon))}" alt="" aria-hidden="true">` : "");
      return `<button type="button" class="filter-token filter-token-with-icon dlc-filter-token${active ? " is-selected" : ""}" data-company-solver-dlc="${escapeHtml(opt.key)}" aria-pressed="${String(active)}" aria-label="${escapeHtml(fullTitle)}" title="${escapeHtml(fullTitle)}">${icon}</button>`;
    }).join("");

  const renderConstraintPills = (keys, mode) => {
    if (!keys.size) return `<span class="empty cs-empty-inline">${escapeHtml(solverT("ui.none", "无"))}</span>`;
    return [...keys].map((key) => {
      const company = byCompany.get(key) || { key };
      const attr = mode === "require"
        ? `data-company-solver-require-company="${escapeHtml(key)}"`
        : `data-company-solver-exclude-company="${escapeHtml(key)}"`;
      return solverEntityPillHtml({
        tone: mode === "require" ? "c3" : "neg",
        iconHtml: companyIconHtml(company),
        label: solverCompanyLabel(company),
        attrs: attr,
        removable: true,
        className: "cs-pill--compact",
      });
    }).join("");
  };

  const hasVcChanges = companies.some((company) => company?.vc_change_kind === "added" || company?.vc_change_kind === "adjusted");
  const vcChangeOptions = hasVcChanges
    ? [
        { key: "added", label: translateMessage("filter.vcAdded", "VC新增") },
        { key: "adjusted", label: translateMessage("filter.vcAdjusted", "VC调整") },
      ].map((opt) => {
        const active = Boolean(solver.selectedVcChanges?.has(opt.key));
        return `<button type="button" class="cs-filter-pill${active ? " is-selected" : ""}" data-company-solver-vc-change="${escapeHtml(opt.key)}" aria-pressed="${String(active)}">${escapeHtml(opt.label)}</button>`;
      }).join("")
    : "";

  const filterBadgeCount = solver.selectedKinds.size + solver.selectedDlcs.size + (solver.selectedVcChanges?.size || 0);
  const constraintBadgeCount = solver.requiredCompanies.size + solver.excludedCompanies.size;

  host.innerHTML = `
    <div class="cs-sidebar">
      <section class="cs-side-card">
        <div class="cs-side-head">
          <h3>${escapeHtml(solverT("board.company.solverCompanyCount", "公司数"))}</h3>
          <span class="cs-mode-tag">${escapeHtml(slotModeText)}</span>
        </div>
        <div class="v3-segmented-track cs-slot-track" role="group" aria-label="${escapeHtml(solverT("board.company.solverCompanyCount", "公司数"))}">
          ${slotButtons}
        </div>
        <div class="cs-slot-custom-row${isCustomSlot ? " is-active" : ""}">
          <label class="cs-slot-custom-label" for="companySolverCustomSlotInput">${escapeHtml(solverT("board.company.solverSlotCustomLabel", "自定义 (Mod)"))}</label>
          <input id="companySolverCustomSlotInput" class="cs-slot-custom-input" type="number" min="1" max="${COMPANY_SOLVER_MAX_COMPANIES}" step="1" inputmode="numeric" data-company-solver-slot-custom value="${isCustomSlot ? escapeHtml(String(solver.companyCount)) : ""}" placeholder="${escapeHtml(solverT("board.company.solverSlotCustomPlaceholder", "8+"))}" aria-label="${escapeHtml(solverT("board.company.solverSlotCustomAria", "自定义公司数量（用于 Mod 扩展槽位）"))}">
        </div>
      </section>

      <section class="cs-side-card">
        <div class="cs-side-head">
          <h3>${escapeHtml(solverT("board.company.solverCountryPerspective", "游玩国家视角"))}</h3>
        </div>
        ${selectedCountryPillHtml
          ? `<div class="cs-country-selected">${selectedCountryPillHtml}<p class="cs-country-hint">${escapeHtml(solverT("board.company.solverCountryHint", "仅保留无限制及该国可成立的公司"))}</p></div>`
          : `<div class="cs-country-search-box">
              <input class="company-solver-constraint-search cs-country-search" type="search" data-company-solver-country-search value="${escapeHtml(solver.countrySearch || "")}" placeholder="${escapeHtml(solverT("board.company.solverCountryPlaceholder", "搜索国家名或 TAG（如 PRU、CHI）…"))}" aria-label="${escapeHtml(solverT("board.company.solverCountryPerspective", "游玩国家视角"))}">
              <div class="cs-country-candidates" data-company-solver-country-candidates>${renderCompanySolverCountryCandidatesHtml()}</div>
            </div>`
        }
      </section>

      <section class="cs-side-card">
        <div class="cs-side-head">
          <h3>${escapeHtml(solverT("board.company.solverQuickRules", "规则限制"))}</h3>
        </div>
        <div class="cs-toggle-stack">
          <button type="button" class="cs-switch-pill${solver.unrestrictedOnly ? " is-active" : ""}" data-company-solver-unrestricted-only aria-pressed="${String(solver.unrestrictedOnly)}">
            <span class="cs-switch-indicator" aria-hidden="true"></span>
            <span>${escapeHtml(solverT("board.company.solverUnrestrictedOnly", "不限制文化或国家"))}</span>
          </button>
          <button type="button" class="cs-switch-pill${solver.excludeConstructionCompany ? " is-active" : ""}" data-company-solver-exclude-construction aria-pressed="${String(solver.excludeConstructionCompany)}">
            <span class="cs-switch-indicator" aria-hidden="true"></span>
            <span>${escapeHtml(solverT("board.company.solverExcludeConstruction", "不使用统一建设联合体"))}</span>
          </button>
          <button type="button" class="cs-switch-pill${solver.excludeGenericCompanies ? " is-active" : ""}" data-company-solver-exclude-generic aria-pressed="${String(solver.excludeGenericCompanies)}">
            <span class="cs-switch-indicator" aria-hidden="true"></span>
            <span>${escapeHtml(solverT("board.company.solverExcludeGeneric", "不使用通用公司"))}</span>
          </button>
          <button type="button" class="cs-switch-pill${solver.excludeEasterEggCompanies ? " is-active" : ""}" data-company-solver-exclude-easter-egg aria-pressed="${String(solver.excludeEasterEggCompanies)}">
            <span class="cs-switch-indicator" aria-hidden="true"></span>
            <span>${escapeHtml(solverT("board.company.solverExcludeEasterEgg", "不使用彩蛋公司"))}</span>
          </button>
        </div>
      </section>

      ${renderCompanySolverPrestigeFilters()}

      <details class="cs-side-section company-solver-advanced-filter" data-company-solver-advanced-filter${solver.advancedFilterOpen ? " open" : ""}>
        <summary>
          <span>${escapeHtml(solverT("board.company.solverTypeDlcFilter", "类型与资料片"))}</span>
          ${filterBadgeCount ? `<span class="cs-badge is-accent">${escapeHtml(localizedNumber(filterBadgeCount))}</span>` : ""}
          ${solverDisclosureIconHtml()}
        </summary>
        <div class="cs-side-section-body">
          ${vcChangeOptions ? `<div class="company-solver-advanced-row"><strong>${escapeHtml(translateMessage("filter.dataTags", "资料标签"))}</strong><div class="company-solver-filter-pills">${vcChangeOptions}</div></div>` : ""}
          <div class="company-solver-advanced-row">
            <strong>${escapeHtml(solverT("board.company.type", "类型"))}</strong>
            <div class="company-solver-filter-pills">${kindOptions}</div>
          </div>
          ${dlcOptions ? `<div class="company-solver-advanced-row"><strong>${escapeHtml(solverT("board.company.dlc", "资料片"))}</strong><div class="option-list dlc-filter-list cs-dlc-filter-list">${dlcOptions}</div></div>` : ""}
        </div>
      </details>

      <details class="cs-side-section company-solver-constraints-filter" data-company-solver-constraints-filter${solver.constraintsOpen ? " open" : ""}>
        <summary>
          <span>${escapeHtml(solverT("board.company.solverPinExcludeTitle", "必选与排除公司"))}</span>
          ${constraintBadgeCount ? `<span class="cs-badge is-accent">${escapeHtml(localizedNumber(constraintBadgeCount))}</span>` : ""}
          ${solverDisclosureIconHtml()}
        </summary>
        <div class="cs-side-section-body">
          <div class="company-solver-constraint-search-box">
            <input class="company-solver-constraint-search" type="search" data-company-solver-constraint-search value="${escapeHtml(solver.companyConstraintSearch || "")}" placeholder="${escapeHtml(solverT("board.company.solverCompanySearchPlaceholder", "搜索公司名称或 ID，加入必选/排除…"))}">
            <div class="company-solver-constraint-candidates" data-company-solver-constraint-candidates>${renderCompanySolverConstraintCandidatesHtml()}</div>
          </div>
          <div class="company-solver-advanced-row">
            <strong>${escapeHtml(solverT("board.company.solverRequiredCompanies", "必选公司"))}</strong>
            <div class="company-solver-constraint-tags" data-company-solver-required-tags>${renderConstraintPills(solver.requiredCompanies, "require")}</div>
          </div>
          <div class="company-solver-advanced-row">
            <strong>${escapeHtml(solverT("board.company.solverExcludedCompanies", "排除公司"))}</strong>
            <div class="company-solver-constraint-tags" data-company-solver-excluded-tags>${renderConstraintPills(solver.excludedCompanies, "exclude")}</div>
          </div>
        </div>
      </details>
    </div>`;

  const prestigeFilter = host.querySelector("[data-company-solver-prestige-filter]");
  if (prestigeFilter) prestigeFilter.addEventListener("toggle", () => {
    state.companySolver.prestigeFilterOpen = prestigeFilter.open;
  });
  const advancedFilter = host.querySelector("[data-company-solver-advanced-filter]");
  if (advancedFilter) advancedFilter.addEventListener("toggle", () => {
    state.companySolver.advancedFilterOpen = advancedFilter.open;
  });
  const constraintsFilter = host.querySelector("[data-company-solver-constraints-filter]");
  if (constraintsFilter) constraintsFilter.addEventListener("toggle", () => {
    state.companySolver.constraintsOpen = constraintsFilter.open;
  });
}

function solverBuildingRecord(key) {
  return buildingRecordByKey.get(key) || { key: key, loc: { name: "building:" + key + ".name" } };
}

function solverBuildingLabel(key) {
  return entityText(solverBuildingRecord(key), "name", key);
}

function solverCompanyLabel(company) {
  return entityText(company, "name", company?.key || solverT("entity.company", "公司"));
}

function solverCompanyHasCultureCountryRestriction(company) {
  if (typeof companyHasCultureOrCountryRestriction === "function") {
    return companyHasCultureOrCountryRestriction(company);
  }
  return (company?.referenced_cultures || []).length > 0 || (company?.referenced_countries || []).length > 0;
}

function solverCompaniesForRequest() {
  const solver = state.companySolver;
  const selectedCountry = solver.selectedCountryTag && typeof byTag !== "undefined" ? byTag.get(solver.selectedCountryTag) : null;
  return companies.filter((company) => {
    if (solver.unrestrictedOnly && solverCompanyHasCultureCountryRestriction(company)) return false;
    if (selectedCountry && typeof companyMatchesCountryPerspective === "function" && !companyMatchesCountryPerspective(company, selectedCountry)) return false;
    if (solver.excludeConstructionCompany && company.key === "company_construction_power_bloc") return false;
    const kindKey = solverCompanyKindKey(company);
    if (solver.excludeGenericCompanies && kindKey === "generic") return false;
    if (solver.excludeEasterEggCompanies && kindKey === "easter_egg") return false;
    if (solver.excludedCompanies.has(company.key)) return false;
    if (solver.selectedKinds.size > 0 && !solver.selectedKinds.has(kindKey)) return false;
    if (solver.selectedDlcs.size > 0 && !solver.selectedDlcs.has(solverCompanyDlcKey(company))) return false;
    if ((solver.selectedVcChanges?.size || 0) > 0 && !solver.selectedVcChanges.has(company.vc_change_kind || "")) return false;
    return true;
  });
}

function solverPrestigeGoodGroups() {
  const availableKeys = new Set(solverAvailablePrestigeGoods().map((item) => item.key));
  const groups = new Map();
  for (const item of prestigeGoods) {
    if (!state.companySolver.selectedPrestigeGoods.has(item.key) || !availableKeys.has(item.key)) continue;
    if (!groups.has(item.base_good_key)) groups.set(item.base_good_key, []);
    groups.get(item.base_good_key).push(item.key);
  }
  return [...groups.values()];
}

function solverAvailablePrestigeGoods() {
  const selected = state.companySolver.selectedBuildings;
  const availableBaseGoods = new Set(goods.filter((good) => (good.producing_buildings || []).some((building) => selected.has(building.key))).map((good) => good.key));
  return prestigeGoods.filter((item) => availableBaseGoods.has(item.base_good_key));
}

function solverCompanyIcon(company) {
  return '<span class="company-solver-icon" title="' + escapeHtml(solverCompanyLabel(company)) + '">' + companyIconHtml(company) + "</span>";
}

function solverBuildingIcon(key, className) {
  const name = className || "company-solver-building-icon";
  return '<span class="' + name + '" title="' + escapeHtml(solverBuildingLabel(key)) + '">' + (buildingIconHtml(key) || escapeHtml(solverBuildingLabel(key))) + "</span>";
}

function solverPrestigeGoods(companiesForSolution) {
  const seen = new Set();
  return companiesForSolution.flatMap((company) => company.possible_prestige_goods || []).filter((item) => {
    if (!item?.key || seen.has(item.key)) return false;
    seen.add(item.key);
    return true;
  });
}

function solverPrestigeGoodUrl(item) {
  if (!item?.key) return "";
  if (typeof prestigeGoodByKey !== "undefined" && prestigeGoodByKey.has(item.key)) {
    return typeof buildAppUrl === "function"
      ? buildAppUrl(`/goods/prestige/${encodeURIComponent(item.key)}`)
      : `#/goods/prestige/${encodeURIComponent(item.key)}`;
  }
  const baseKey = typeof prestigeGoodByKey !== "undefined" ? prestigeGoodByKey.get(item.key)?.base_good_key : "";
  if (!baseKey) return "";
  return typeof buildAppUrl === "function"
    ? buildAppUrl(`/goods/${encodeURIComponent(baseKey)}`)
    : `#/goods/${encodeURIComponent(baseKey)}`;
}

function solverPrestigeGoodsPillsHtml(companiesForSolution, linked, emptyFallback = true) {
  const items = solverPrestigeGoods(companiesForSolution);
  if (!items.length) {
    return emptyFallback ? `<span class="company-solver-empty">${escapeHtml(solverT("ui.none", "无"))}</span>` : "";
  }
  return items.map((item) => {
    const label = entityText(item, "name", item.key);
    const goodHref = linked ? solverPrestigeGoodUrl(item) : "";
    const hasConcept = typeof prestigeGoodByKey !== "undefined" && prestigeGoodByKey.has(item.key);
    return solverEntityPillHtml({
      tone: "c3",
      iconHtml: goodsIconHtml(item, "cs-pill-icon"),
      label,
      href: goodHref,
      conceptKind: hasConcept ? "prestigeGood" : "",
      conceptKey: hasConcept ? item.key : "",
      className: "company-solver-prestige-item",
    });
  }).join("");
}

function solverRestrictions(companiesForSolution) {
  const culturesMap = new Map();
  const countriesMap = new Map();
  for (const company of companiesForSolution) {
    const refs = typeof companyRestrictionRefs === "function"
      ? companyRestrictionRefs(company)
      : { cultures: company.referenced_cultures || [], countries: company.referenced_countries || [] };
    for (const item of refs.cultures || []) {
      if (item?.key) culturesMap.set(item.key, item);
    }
    for (const item of refs.countries || []) {
      const key = item?.tag || item?.key;
      if (key) countriesMap.set(key, item);
    }
  }
  return { cultures: [...culturesMap.values()], countries: [...countriesMap.values()] };
}

function solverCompanyExtensionGroups(company) {
  const declaredGroups = Array.isArray(company.choice_groups)
    ? company.choice_groups
    : Array.isArray(company.choiceGroups)
      ? company.choiceGroups
      : [{ options: company.extension_building_types || [] }];
  return declaredGroups.map((group) => (group.options || []).map((item) => typeof item === "string" ? item : item?.key || item?.id?.replace(/^building:/, "")).filter(Boolean)).filter((keys) => keys.length);
}

function solverRestrictionPillsHtml(companiesForSolution, linked) {
  const restrictions = solverRestrictions(companiesForSolution);
  const specialPrereqs = [];
  const seenPrereqs = new Set();
  if (typeof companySpecialPrerequisiteBadges === "function") {
    for (const company of companiesForSolution || []) {
      for (const key of companySpecialPrerequisiteBadges(company)) {
        if (seenPrereqs.has(key)) continue;
        seenPrereqs.add(key);
        specialPrereqs.push(key);
      }
    }
  }
  if (!restrictions.cultures.length && !restrictions.countries.length && !specialPrereqs.length) return "";
  const toUrl = (routePath) => (typeof buildAppUrl === "function" ? buildAppUrl(routePath) : `#${routePath}`);
  const countryPills = restrictions.countries.map((item) => {
    const key = item.tag || item.key;
    const label = entityText(item, "name", key);
    const isRealCountry = typeof byTag !== "undefined" && byTag.has(key);
    return solverEntityPillHtml({
      tone: "c1",
      iconHtml: `<span class="cs-tag-mono">${escapeHtml(key)}</span>`,
      label,
      href: linked && isRealCountry ? toUrl(`/country/${encodeURIComponent(key)}`) : "",
      conceptKind: isRealCountry ? "country" : "",
      conceptKey: isRealCountry ? key : "",
      className: "cs-pill--compact",
    });
  });
  const culturePills = restrictions.cultures.map((item) => {
    const label = entityText(item) || item.key;
    const isRealCulture = !item.isTrait && typeof byCulture !== "undefined" && byCulture.has(item.key);
    const iconPath = isRealCulture ? "assets/concept-icons/state_homelands.png" : "assets/concept-icons/culture_icon.png";
    return solverEntityPillHtml({
      tone: "c10",
      iconHtml: `<img class="cs-pill-icon" src="${iconPath}" alt="" aria-hidden="true">`,
      label,
      href: linked && isRealCulture ? toUrl(`/culture/${encodeURIComponent(item.key)}`) : "",
      conceptKind: isRealCulture ? "culture" : "",
      conceptKey: isRealCulture ? item.key : "",
      className: "cs-pill--compact",
    });
  });
  const specialPrereqFallbacks = {
    power_bloc: "需权力集团",
    meiji_restoration: "需明治维新",
    recognized: "需受认可",
    no_sick_man: "需消欧洲病夫",
    no_laissez_faire: "禁自由放任",
  };
  const specialPrereqPills = specialPrereqs.map((key) => solverEntityPillHtml({
    tone: "c4",
    label: solverT(`board.company.prereq.${key}`, specialPrereqFallbacks[key] || key),
    className: "cs-pill--compact",
  }));
  return countryPills.concat(culturePills, specialPrereqPills).join("");
}

function solverSolutionBuildingGroups(solution) {
  const targets = new Set(state.companySolver.selectedBuildings);
  const solutionCompanies = solution.companyKeys.map((key) => byCompany.get(key)).filter(Boolean);
  const fixed = new Set(solutionCompanies.flatMap((company) => (company.building_types || []).map((item) => item.key)));
  const extra = [...fixed].filter((key) => !targets.has(key));
  const optionalGroups = solutionCompanies.flatMap((company, index) => {
    const selected = new Set(solution.selectedExtensionKeys[index] || []);
    return solverCompanyExtensionGroups(company).map((keys) => keys.filter((key) => !selected.has(key) && !targets.has(key))).filter((keys) => keys.length);
  });
  return { targets: [...targets], extra, optionalGroups };
}

function solverBuildingLine(keys, optional, linked) {
  const toUrl = (routePath) => (typeof buildAppUrl === "function" ? buildAppUrl(routePath) : `#${routePath}`);
  const content = keys.map((key) => {
    const icon = solverBuildingIcon(key);
    return linked
      ? '<a class="company-solver-building-link" href="' + escapeHtml(toUrl(`/building/${encodeURIComponent(key)}`)) + '">' + icon + "</a>"
      : icon;
  }).join("");
  if (!content) return "";
  return optional ? '<span class="company-solver-optional-group">' + content + "</span>" : content;
}

function solverSolutionToComposerExtensions(solution) {
  const extensions = {};
  (solution?.companyKeys || []).forEach((companyKey, index) => {
    const picked = (solution?.selectedExtensionKeys?.[index] || []).filter(Boolean);
    if (picked.length === 1) extensions[companyKey] = picked[0];
    else if (picked.length > 1) extensions[companyKey] = picked;
  });
  return extensions;
}

function solverFindSolutionByOrdinal(ordinal) {
  const index = ordinal - 1 - ((state.companySolver.page - 1) * COMPANY_SOLVER_PAGE_SIZE);
  return state.companySolver.solutions[index] || null;
}

function isSolverSolutionActive(solution) {
  const current = state.companySolver.selectedSolution;
  if (!current || !solution) return false;
  return (current.companyKeys || []).join("|") === (solution.companyKeys || []).join("|");
}

function renderCompanySolverCard(solution, ordinal) {
  const groups = solverSolutionBuildingGroups(solution);
  const solutionCompanies = solution.companyKeys.map((key) => byCompany.get(key)).filter(Boolean);
  const restrictionPills = solverRestrictionPillsHtml(solutionCompanies, false);
  const prestigePills = solverPrestigeGoodsPillsHtml(solutionCompanies, false, false);
  const active = isSolverSolutionActive(solution);

  let incorporationMetaPill = "";
  if (state.companySolver.sortBy === "incorporation") {
    const incDetails = solutionCompanies.map((company) => ({
      label: solverCompanyLabel(company),
      info: solverCompanyIncorporationInfo(company),
    }));
    const requiredItems = incDetails.filter((item) => item.info.requiresIncorporation);
    if (!requiredItems.length) {
      incorporationMetaPill = `<span class="cs-card-meta-pill is-inc-none">${escapeHtml(solverT("board.company.solverCardNoIncorporation", "无需整合"))}</span>`;
    } else if (!state.companySolver.selectedCountryTag) {
      incorporationMetaPill = `<span class="cs-card-meta-pill is-inc-mid">${escapeHtml(solverT("board.company.solverCardNeedsIncorporation", "需整合"))}</span>`;
    } else {
      const maxYears = Math.max(...requiredItems.map((item) => Number(item.info.years) || 0));
      const toneClass = maxYears <= 5 ? "is-inc-fast" : (maxYears <= 15 ? "is-inc-mid" : "is-inc-slow");
      const breakdown = requiredItems
        .map((item) => (
          item.info.startingOwned
            ? solverT("board.company.solverCardIncorporationCoreItem", "{name}：开局已整合", { name: item.label })
            : solverT("board.company.solverCardIncorporationYearsItem", "{name}：{years}年", { name: item.label, years: localizedNumber(item.info.years) })
        ))
        .join(translateMessage("ui.listSeparator", "、"));
      const note = solverT(
        "board.company.solverCardIncorporationNote",
        "按默认主流文化基础整合年数估算（已扣除开局固有本土州，未计入整合速度修正）",
      );
      const pillLabel = maxYears === 0
        ? solverT("board.company.solverCardCoreOwned", "开局已整合")
        : solverT("board.company.solverCardIncorporationYears", "整合 ≤{years}年", { years: localizedNumber(maxYears) });
      incorporationMetaPill = `<span class="cs-card-meta-pill ${toneClass}" title="${escapeHtml(`${breakdown}｜${note}`)}">${escapeHtml(pillLabel)}</span>`;
    }
  }

  const isEn = typeof localeRuntime !== "undefined" && localeRuntime.current === "en";
  const cardCompaniesLabel = isEn
    ? `${localizedNumber(solutionCompanies.length)} ${solutionCompanies.length === 1 ? "company" : "companies"}`
    : solverT("board.company.solverCardCompaniesCount", "{count} 家公司", { count: localizedNumber(solutionCompanies.length) });
  const companyMetaChips = `
    <span class="cs-card-meta-pill">${escapeHtml(cardCompaniesLabel)}</span>
    ${groups.extra.length ? `<span class="cs-card-meta-pill is-extra">+${escapeHtml(localizedNumber(groups.extra.length))} ${escapeHtml(solverT("board.company.solverExtraBuildingsShort", "额外"))}</span>` : ""}
    ${incorporationMetaPill}
  `;

  const companiesMarkup = solutionCompanies.map((company) => {
    const label = solverCompanyLabel(company);
    return `<span class="cs-card-company-chip">
      <button type="button" class="cs-card-company-link" data-company-solver-goto-company="${escapeHtml(company.key)}" data-concept-kind="company" data-concept-key="${escapeHtml(company.key)}" title="${escapeHtml(solverT("board.company.solverViewCompanyDetail", "查看 {name} 详情", { name: label }))}">
        ${solverCompanyIcon(company)}
        <span class="cs-card-company-name">${escapeHtml(label)}</span>
      </button>
      <button type="button" class="cs-card-company-exclude" data-company-solver-exclude-company="${escapeHtml(company.key)}" title="${escapeHtml(solverT("board.company.solverExcludeCompanyNamed", "排除 {name}", { name: label }))}" aria-label="${escapeHtml(solverT("board.company.solverExcludeCompanyNamed", "排除 {name}", { name: label }))}">×</button>
    </span>`;
  }).join("");

  return `<article class="company-solver-card${active ? " is-active" : ""}" data-company-solver-card="${ordinal}">
    <header class="company-solver-card-head">
      <div class="cs-card-title-group">
        <span class="cs-plan-badge">#${escapeHtml(localizedNumber(ordinal))}</span>
        <strong>${escapeHtml(solverT("board.company.solverPlan", "方案 {number}", { number: ordinal }))}</strong>
        <div class="cs-card-meta">${companyMetaChips}</div>
      </div>
      <span class="company-solver-card-actions">
        <button type="button" class="company-solver-composer-btn" data-company-solver-open-composer="${ordinal}" title="${escapeHtml(solverT("board.company.solverOpenInComposer", "在建筑组合器中打开"))}">
          <img class="lucide-icon" src="assets/lucide/icons/combine.svg" alt="" aria-hidden="true">
          <span>${escapeHtml(solverT("board.company.solverImportComposerShort", "组合器"))}</span>
        </button>
        <button type="button" class="row-detail-button company-solver-open" data-company-solver-open="${ordinal}" aria-label="${escapeHtml(solverT("board.company.solverOpen", "查看组合详情"))}">
          <img class="lucide-icon" src="assets/lucide/icons/arrow-right.svg" alt="" aria-hidden="true">
        </button>
      </span>
    </header>
    <div class="company-solver-card-companies">
      <div class="cs-card-company-list">${companiesMarkup}</div>
      ${prestigePills ? `<div class="company-solver-card-prestige">${prestigePills}</div>` : ""}
    </div>
    <div class="company-solver-card-buildings">
      <span class="company-solver-selected-buildings">${solverBuildingLine(groups.targets, false, false)}</span>
      ${groups.extra.length ? `<span class="company-solver-extra-buildings" title="${escapeHtml(solverT("board.company.solverExtraBuildingsShort", "额外覆盖建筑"))}">${solverBuildingLine(groups.extra, false, false)}</span>` : ""}
      ${groups.optionalGroups.length ? `<span class="company-solver-optional-buildings">${groups.optionalGroups.map((keys) => solverBuildingLine(keys, true, false)).join("")}</span>` : ""}
    </div>
    ${restrictionPills ? `<div class="company-solver-card-restrictions"><span class="cs-restriction-label">${escapeHtml(t("board.company.solverRestrictions", "硬性限制"))}</span><div class="cs-pill-flow">${restrictionPills}</div></div>` : ""}
  </article>`;
}

function renderCompanySolverBoard() {
  if (els.companySolverEntry) els.companySolverEntry.hidden = true;
  if (els.companyComposerEntry) els.companyComposerEntry.hidden = true;
  renderCompanySolverSidebar();
  if (els.companySolverDetailPane) {
    els.companySolverDetailPane.hidden = false;
    if (!els.companySolverDetailPane.innerHTML.trim()) renderCompanySolverDetail();
  }
  if (!companySolverAvailable()) {
    els.resultCount.textContent = "";
    els.activeHint.textContent = t("board.company.solverUnavailable", "当前数据集暂无可用的公司数据。");
    els.countryList.className = "company-solver-results";
    els.countryList.innerHTML = '<p class="empty">' + escapeHtml(t("board.company.solverUnavailable", "当前数据集暂无可用的公司数据。")) + "</p>";
    return;
  }

  const solver = state.companySolver;
  const selected = solver.selectedBuildings;
  const dynamicGroups = solverBuildingGroups();
  const totalBuildingCount = dynamicGroups.reduce((sum, group) => sum + group.items.length, 0);

  const selectedPillsHtml = selected.size
    ? [...selected].map((key) => solverEntityPillHtml({
        tone: "c3",
        iconHtml: buildingIconHtml(key) || "",
        label: solverBuildingLabel(key),
        attrs: `data-company-solver-building="${escapeHtml(key)}"`,
        removable: true,
      })).join("")
    : `<span class="cs-selected-placeholder">${escapeHtml(solverT("board.company.solverSelectPrompt", "请从下方勾选希望被公司覆盖的建筑"))}</span>`;

  const groupsHtml = dynamicGroups.map((group) => {
    const groupTitle = solverT(group.labelKey, group.key);
    const groupSelectedCount = group.items.filter(({ buildingKey }) => selected.has(buildingKey)).length;
    const gridHtml = group.items.map(({ buildingKey }) => {
      const pressed = selected.has(buildingKey);
      const label = solverBuildingLabel(buildingKey);
      return `<button type="button" class="company-solver-building${pressed ? " is-selected" : ""}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" data-company-solver-building="${escapeHtml(buildingKey)}" aria-pressed="${String(pressed)}">${solverBuildingIcon(buildingKey)}</button>`;
    }).join("");
    return `<section class="company-solver-building-group cs-building-group" data-company-solver-group="${escapeHtml(group.key)}">
      <header class="cs-building-group-head">
        <h4>${escapeHtml(groupTitle)}</h4>
        <span class="cs-building-group-count">${groupSelectedCount ? `<strong>${localizedNumber(groupSelectedCount)}</strong> / ` : ""}${localizedNumber(group.items.length)}</span>
      </header>
      <div class="company-solver-building-grid">${gridHtml}</div>
    </section>`;
  }).join("");

  const resultText = solver.status === "complete"
    ? solverT("board.company.solverResultCount", "共 {count} 个方案", { count: localizedNumber(solver.total) })
    : solver.status === "running"
      ? solverT("board.company.solverComputing", "正在计算…（已检查 {visited} 个状态，找到 {found} 个方案）", { visited: localizedNumber(solver.progress?.visited || 0), found: localizedNumber(solver.progress?.solutions ?? solver.progress?.found ?? 0) })
      : solver.status === "error"
        ? (solver.error || solverT("board.company.solverError", "求解失败"))
        : solver.status === "dirty"
          ? solverT("board.company.solverDirtyPrompt", "条件已变更，点击「执行」重新计算")
          : solverT("board.company.solverSelectPrompt", "选择建筑后执行");

  const truncatedNotice = solver.status === "complete" && solver.truncated
    ? `<p class="company-solver-truncated-notice" data-company-solver-truncated-notice>${escapeHtml(solverT("board.company.solverTruncatedNotice", "已达到 {max} 个方案上限，仅展示前 {max} 个结果；可增加必选公司或筛选条件收窄范围。", { max: localizedNumber(solver.maxResults || COMPANY_SOLVER_DEFAULT_MAX_RESULTS) }))}</p>`
    : "";
  const sortNoCountryHint = solver.status === "complete" && solver.total > 0 && solver.sortBy === "incorporation" && !solver.selectedCountryTag
    ? `<p class="cs-sort-hint" data-company-solver-incorporation-hint>${escapeHtml(solverT("board.company.solverSortIncorporationNoCountryHint", "未选择游玩国家视角，当前仅将无需整合特定州的方案排在前面；选择游玩国家后将按其默认主流文化计算整合年数。"))}</p>`
    : "";
  const pagination = renderCompanySolverPagination(solver);
  const usage = renderCompanySolverUsage(solver);
  const runLabel = selected.size
    ? `${solverT("board.company.solverRun", "执行")} (${localizedNumber(selected.size)})`
    : solverT("board.company.solverRun", "执行");

  els.resultCount.textContent = resultText;
  els.activeHint.textContent = "";
  els.countryList.className = "company-solver-results";

  const cardsHtml = solver.solutions.map((solution, index) => renderCompanySolverCard(solution, (solver.page - 1) * COMPANY_SOLVER_PAGE_SIZE + index + 1)).join("");
  const emptyResultsHtml = solver.status === "complete" && !solver.solutions.length
    ? `<div class="cs-empty-state"><p>${escapeHtml(solverT("board.company.solverNoResult", "没有可覆盖全部建筑的组合。"))}</p></div>`
    : "";

  els.countryList.innerHTML = `<section class="company-solver-shell">
    <header class="cs-header-card">
      <div class="cs-header-bar">
        <div class="cs-selected-bar" data-company-solver-selected-bar>
          <span class="cs-selected-bar-label">${escapeHtml(solverT("board.company.solverSelectedTargetsLabel", "已选目标"))}</span>
          <div class="cs-pill-flow">${selectedPillsHtml}</div>
        </div>
        <div class="company-solver-actions">
          <button type="button" class="cs-btn cs-btn--ghost cs-mobile-filters-jump" data-company-solver-jump-filters>${escapeHtml(solverT("board.company.solverJumpFilters", "条件筛选"))}</button>
          ${selected.size ? `<button type="button" class="cs-btn cs-btn--ghost cs-clear-targets-btn" data-company-solver-clear-buildings>${escapeHtml(solverT("board.company.solverClearTargets", "清空目标"))}</button>` : ""}
          <button type="button" class="cs-btn cs-btn--ghost company-solver-share" data-company-solver-share>${escapeHtml(solverT("board.company.shareLink", "复制分享链接"))}</button>
          <button type="button" class="cs-btn cs-btn--primary company-solver-run${solver.status === "dirty" ? " is-dirty" : ""}" data-company-solver-run ${selected.size ? "" : "disabled"}>${escapeHtml(runLabel)}</button>
        </div>
      </div>
    </header>

    <section class="cs-picker-card${solver.buildingPickerOpen ? "" : " is-collapsed"}">
      <header class="cs-picker-head">
        <div class="cs-picker-title">
          <h3>${escapeHtml(solverT("board.company.solverPickBuildingsTitle", "选择目标建筑"))}</h3>
          <span class="cs-picker-counter">${escapeHtml(localizedNumber(selected.size))} / ${escapeHtml(localizedNumber(totalBuildingCount))}</span>
        </div>
        <button type="button" class="cs-btn cs-btn--subtle" data-company-solver-toggle-picker aria-expanded="${String(solver.buildingPickerOpen)}">
          <span>${escapeHtml(solver.buildingPickerOpen ? solverT("board.company.solverCollapsePicker", "收起建筑") : solverT("board.company.solverExpandPicker", "展开建筑"))}</span>
          <img class="lucide-icon cs-picker-chevron" src="assets/lucide/icons/chevron-down.svg" alt="" aria-hidden="true">
        </button>
      </header>
      ${solver.buildingPickerOpen ? `<div class="company-solver-building-groups">${groupsHtml}</div>` : ""}
    </section>

    <section class="cs-results-section">
      <div class="company-solver-results-head">
        <span class="cs-results-status is-${escapeHtml(solver.status)}">${escapeHtml(resultText)}</span>
        ${solver.status === "complete" && solver.total > 0 ? `<label class="cs-sort-control"><span>${escapeHtml(solverT("board.company.solverSortLabel", "排序"))}</span><select class="cs-sort-select" data-company-solver-sort aria-label="${escapeHtml(solverT("board.company.solverSortLabel", "排序"))}">
          <option value="default"${solver.sortBy === "default" ? " selected" : ""}>${escapeHtml(solverT("board.company.solverSortDefault", "默认（额外建筑）"))}</option>
          <option value="prestige"${solver.sortBy === "prestige" ? " selected" : ""}>${escapeHtml(solverT("board.company.solverSortPrestige", "名贵商品优先"))}</option>
          <option value="unrestricted"${solver.sortBy === "unrestricted" ? " selected" : ""}>${escapeHtml(solverT("board.company.solverSortUnrestricted", "无硬性限制优先"))}</option>
          <option value="no_extension"${solver.sortBy === "no_extension" ? " selected" : ""}>${escapeHtml(solverT("board.company.solverSortNoExtension", "无需扩展优先"))}</option>
          <option value="incorporation"${solver.sortBy === "incorporation" ? " selected" : ""}>${escapeHtml(solverT("board.company.solverSortIncorporation", "整合更快优先"))}</option>
        </select></label>` : ""}
        ${pagination}
      </div>
      ${sortNoCountryHint}
      ${truncatedNotice}
      ${usage}
      <div class="company-solver-layout">
        <div class="company-solver-card-list">
          ${cardsHtml}
          ${emptyResultsHtml}
          ${pagination ? `<div class="company-solver-pagination-bottom">${pagination}</div>` : ""}
        </div>
      </div>
    </section>
  </section>`;

  const usageDetails = els.countryList.querySelector("[data-company-solver-usage]");
  if (usageDetails) usageDetails.addEventListener("toggle", () => {
    state.companySolver.usageOpen = usageDetails.open;
  });
}

function renderCompanySolverDetail() {
  const solution = state.companySolver.selectedSolution;
  if (!solution) {
    const empty = `<section class="company-solver-detail-empty">
      <div class="cs-empty-icon-ring" aria-hidden="true"><img class="lucide-icon" src="assets/lucide/icons/workflow.svg" alt=""></div>
      <h2>${escapeHtml(solverT("board.company.solverDetailTitle", "组合详情"))}</h2>
      <p>${escapeHtml(solverT("board.company.solverDetailPrompt", "点击方案卡片右上角箭头查看公司详情。"))}</p>
      <ol class="cs-empty-steps">
        <li>${escapeHtml(solverT("board.company.solverGuideStep1", "在中间栏选择希望覆盖的目标建筑"))}</li>
        <li>${escapeHtml(solverT("board.company.solverGuideStep2", "在左侧栏调整公司槽位、名贵商品或必选/排除限制"))}</li>
        <li>${escapeHtml(solverT("board.company.solverGuideStep3", "点击「执行」后打开任意方案查看条件解读并一键导入组合器"))}</li>
      </ol>
    </section>`;
    els.detail.innerHTML = empty;
    if (els.companySolverDetailPane) els.companySolverDetailPane.innerHTML = empty;
    return;
  }

  const solutionCompanies = solution.companyKeys.map((key) => byCompany.get(key)).filter(Boolean);
  const isEn = typeof localeRuntime !== "undefined" && localeRuntime.current === "en";
  const toUrl = (routePath) => (typeof buildAppUrl === "function" ? buildAppUrl(routePath) : `#${routePath}`);

  const detailBuildingPills = (keys, soft = false) => {
    if (!keys.length) return `<span class="company-solver-empty">${escapeHtml(solverT("ui.none", "无"))}</span>`;
    return keys.map((key) => solverEntityPillHtml({
      tone: "c3",
      iconHtml: buildingIconHtml(key) || "",
      label: solverBuildingLabel(key),
      href: toUrl(`/building/${encodeURIComponent(key)}`),
      conceptKind: "building",
      conceptKey: key,
      className: soft ? "is-soft" : "",
    })).join("");
  };

  const companyDetails = solutionCompanies.map((company, companyIndex) => {
    const fixedKeys = (company.building_types || []).map((item) => item.key).filter(Boolean);
    const extensionKeys = (company.extension_building_types || []).map((item) => item.key).filter(Boolean);
    const selected = solution.selectedExtensionKeys[companyIndex] || [];
    const alternatives = extensionKeys.filter((key) => !selected.includes(key));
    const conditionsHtml = typeof renderCompanyConditionInterpreterHtml === "function"
      ? renderCompanyConditionInterpreterHtml(company)
      : (rawDetails(solverT("board.company.potentialCondition", "潜在条件"), company.potential_raw) + rawDetails(solverT("board.company.attainableCondition", "可见条件"), company.attainable_raw) + rawDetails(solverT("board.company.possibleCondition", "成立条件"), company.possible_raw));
    const restrictionsHtml = solverRestrictionPillsHtml([company], true);
    const kindLabel = typeof companyKindText === "function" ? companyKindText(company) : "";
    const dlcKey = solverCompanyDlcKey(company);
    const dlcOpt = (typeof companyDlcOptions !== "undefined" ? companyDlcOptions : []).find((item) => item.key === dlcKey);
    const dlcLocalized = dlcOpt ? translateMessage(`enum.companyDlc.${dlcOpt.key}`, dlcOpt.label) : (typeof companyDlcLabel === "function" ? companyDlcLabel(company) : "");
    const dlcRawTitle = dlcOpt?.title || dlcOpt?.label || dlcKey;
    const dlcFullTitle = dlcRawTitle && dlcRawTitle !== dlcLocalized ? `${dlcLocalized} / ${dlcRawTitle}` : dlcLocalized;
    const dlcIcon = dlcOpt && typeof dlcIconHtml === "function"
      ? dlcIconHtml(dlcOpt)
      : (dlcOpt?.icon ? `<img class="dlc-icon" src="assets/dlc/${escapeHtml(encodeURIComponent(dlcOpt.icon))}" alt="" aria-hidden="true">` : "");
    const vcChangeBadgeHtml = typeof victorianCenturyBadge === "function" ? victorianCenturyBadge(company) : "";
    const dlcBadgeHtml = dlcIcon
      ? `<span class="cs-detail-dlc-badge" title="${escapeHtml(dlcFullTitle)}" aria-label="${escapeHtml(dlcFullTitle)}">${dlcIcon}</span>`
      : (dlcLocalized ? `<span class="cs-attr-tag">${escapeHtml(dlcLocalized)}</span>` : "");

    return `<article class="company-solver-company-detail">
      <header class="company-solver-company-detail-head">
        <a class="company-solver-company-detail-logo" href="${escapeHtml(toUrl(`/company/${encodeURIComponent(company.key)}`))}" aria-label="${escapeHtml(solverCompanyLabel(company))}">
          ${solverCompanyIcon(company)}
        </a>
        <div class="cs-detail-company-main">
          <a class="company-solver-company-detail-title" href="${escapeHtml(toUrl(`/company/${encodeURIComponent(company.key)}`))}">
            <strong>${escapeHtml(solverCompanyLabel(company))}</strong>
          </a>
          <div class="cs-detail-company-meta-row">
            <small class="cs-detail-company-key">${escapeHtml(company.key)}</small>
            <div class="cs-detail-company-tags">
              ${kindLabel ? `<span class="cs-attr-tag">${escapeHtml(kindLabel)}</span>` : ""}
              ${dlcBadgeHtml}
              ${vcChangeBadgeHtml}
            </div>
          </div>
        </div>
      </header>
      <dl class="field-grid cs-detail-grid">
        <dt>${escapeHtml(solverT("board.company.solverFixedBuildings", "固定建筑"))}</dt>
        <dd><div class="cs-pill-flow">${detailBuildingPills(fixedKeys)}</div></dd>
        ${selected.length ? `<dt>${escapeHtml(solverT("board.company.solverSelectedExtension", "当前扩展"))}</dt><dd><div class="cs-pill-flow">${detailBuildingPills(selected)}</div></dd>` : ""}
        ${alternatives.length ? `<dt>${escapeHtml(solverT("board.company.solverAlternativeExtensions", "可替代扩展"))}</dt><dd><div class="cs-pill-flow">${detailBuildingPills(alternatives, true)}</div></dd>` : ""}
        <dt>${escapeHtml(solverT("board.company.prestigeGoods", "名贵商品"))}</dt>
        <dd><div class="cs-pill-flow">${solverPrestigeGoodsPillsHtml([company], true, true)}</div></dd>
        <dt>${escapeHtml(solverT("board.company.prosperityEffect", "繁荣效果"))}</dt>
        <dd>${modifierPills(company.prosperity_modifiers)}</dd>
        ${restrictionsHtml ? `<dt>${escapeHtml(solverT("board.company.solverRestrictions", "硬性限制"))}</dt><dd><div class="cs-pill-flow">${restrictionsHtml}</div></dd>` : ""}
      </dl>
      <details class="cs-detail-conditions-fold" data-company-solver-conditions-fold${companyIndex === 0 ? " open" : ""}>
        <summary class="cs-detail-conditions-summary">
          <span>${escapeHtml(translateMessage("board.company.interpretedConditions", isEn ? "Conditions & Triggers" : "条件解读"))}</span>
          ${solverDisclosureIconHtml()}
        </summary>
        <div class="cs-detail-conditions">${conditionsHtml}</div>
      </details>
    </article>`;
  }).join("");

  const detailOrdinal = solution.ordinal || 1;
  const openComposerBtn = `<button type="button" class="cs-btn cs-btn--primary company-solver-composer-btn is-primary" data-company-solver-open-composer="${detailOrdinal}" data-company-solver-open-composer-selected><img class="lucide-icon" src="assets/lucide/icons/combine.svg" alt="" aria-hidden="true"><span>${escapeHtml(solverT("board.company.solverOpenInComposer", "在建筑组合器中打开"))}</span></button>`;
  const toggleAllConditionsBtn = solutionCompanies.length > 1
    ? `<button type="button" class="cs-btn cs-btn--subtle cs-detail-toggle-conditions-btn" data-company-solver-toggle-all-conditions="expand">${escapeHtml(solverT("board.company.solverExpandAllConditions", "展开全部条件"))}</button>`
    : "";
  const detailSummaryText = isEn
    ? `${localizedNumber(solutionCompanies.length)} ${solutionCompanies.length === 1 ? "company" : "companies"}; ${localizedNumber(state.companySolver.selectedBuildings.size)} selected ${state.companySolver.selectedBuildings.size === 1 ? "building" : "buildings"}`
    : solverT("board.company.solverDetailSummary", "公司 {companies} 家；覆盖建筑 {buildings} 项", { companies: solutionCompanies.length, buildings: state.companySolver.selectedBuildings.size });
  const detailHtml = `<section class="company-solver-detail">
    <header class="cs-detail-sticky-head">
      <div class="cs-detail-head-copy">
        <h2>${escapeHtml(solverT("board.company.solverPlan", "方案 {number}", { number: detailOrdinal }))}</h2>
        <p>${escapeHtml(detailSummaryText)}</p>
      </div>
      <div class="cs-detail-head-actions">
        ${toggleAllConditionsBtn}
        ${openComposerBtn}
      </div>
    </header>
    <div class="cs-detail-company-stack">${companyDetails}</div>
  </section>`;

  els.detail.innerHTML = detailHtml;
  if (els.companySolverDetailPane) els.companySolverDetailPane.innerHTML = detailHtml;
}

function toggleCompanySolverConstraint(mode, companyKey) {
  if (!companyKey || !byCompany.has(companyKey)) return;
  const solver = state.companySolver;
  if (mode === "require") {
    if (solver.requiredCompanies.has(companyKey)) {
      solver.requiredCompanies.delete(companyKey);
    } else {
      solver.requiredCompanies.add(companyKey);
      solver.excludedCompanies.delete(companyKey);
    }
  } else if (mode === "exclude") {
    if (solver.excludedCompanies.has(companyKey)) {
      solver.excludedCompanies.delete(companyKey);
    } else {
      solver.excludedCompanies.add(companyKey);
      solver.requiredCompanies.delete(companyKey);
    }
  }
  if (solver.autoCompanyCount) {
    solver.companyCount = Math.max(1, solver.requiredCompanies.size || 1);
  }
  companySolverInvalidate();
  syncCompanySolverRoute();
  render();
}

async function copyShareUrlToClipboard(button, routePath) {
  const url = typeof buildAppUrl === "function"
    ? new URL(buildAppUrl(routePath), window.location.href).href
    : window.location.href;
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied) {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = url;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      copied = document.execCommand("copy");
      document.body.removeChild(textarea);
    } catch {
      copied = false;
    }
  }
  if (button && copied) {
    const original = button.dataset.originalLabel || button.textContent;
    button.dataset.originalLabel = original;
    button.textContent = solverT("board.company.shareCopied", "已复制链接");
    clearTimeout(companySolverShareFeedbackTimer);
    companySolverShareFeedbackTimer = setTimeout(() => {
      if (button.isConnected) button.textContent = original;
    }, 1800);
  }
}

function bindCompanySolverInteractions() {
  if (window.__companySolverInteractionsBound) return;
  window.__companySolverInteractionsBound = true;
  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-company-solver-entry]")) {
      setCompanySolverView();
      return;
    }
    const building = event.target.closest("[data-company-solver-building]");
    if (building) {
      if (state.detailKind !== "companySolver") return;
      const key = building.dataset.companySolverBuilding;
      if (state.companySolver.selectedBuildings.has(key)) state.companySolver.selectedBuildings.delete(key);
      else state.companySolver.selectedBuildings.add(key);
      const availablePrestigeKeys = new Set(solverAvailablePrestigeGoods().map((item) => item.key));
      for (const prestigeKey of state.companySolver.selectedPrestigeGoods) {
        if (!availablePrestigeKeys.has(prestigeKey)) state.companySolver.selectedPrestigeGoods.delete(prestigeKey);
      }
      companySolverInvalidate();
      if (!state.companySolver.selectedBuildings.size) {
        state.companySolver.buildingPickerOpen = true;
      }
      state.companySolver.companyCount = Math.max(1, state.companySolver.requiredCompanies.size || 1);
      state.companySolver.autoCompanyCount = true;
      syncCompanySolverRoute();
      render();
      return;
    }
    if (event.target.closest("[data-company-solver-clear-buildings]")) {
      if (state.detailKind !== "companySolver") return;
      state.companySolver.selectedBuildings.clear();
      state.companySolver.selectedPrestigeGoods.clear();
      state.companySolver.buildingPickerOpen = true;
      companySolverInvalidate();
      syncCompanySolverRoute();
      render();
      return;
    }
    if (event.target.closest("[data-company-solver-toggle-picker]")) {
      if (state.detailKind !== "companySolver") return;
      state.companySolver.buildingPickerOpen = !state.companySolver.buildingPickerOpen;
      renderCompanySolverBoard();
      return;
    }
    const slotBtn = event.target.closest("[data-company-solver-slot]");
    if (slotBtn) {
      if (state.detailKind !== "companySolver") return;
      const val = slotBtn.dataset.companySolverSlot;
      if (val === "auto") {
        state.companySolver.autoCompanyCount = true;
        state.companySolver.companyCount = Math.max(1, state.companySolver.requiredCompanies.size || 1);
      } else {
        state.companySolver.autoCompanyCount = false;
        state.companySolver.companyCount = Math.max(1, Math.min(COMPANY_SOLVER_MAX_COMPANIES, Number(val) || 1));
      }
      companySolverInvalidate();
      syncCompanySolverRoute();
      render();
      return;
    }
    const selectCountryBtn = event.target.closest("[data-company-solver-select-country]");
    if (selectCountryBtn) {
      if (state.detailKind !== "companySolver") return;
      const tag = selectCountryBtn.dataset.companySolverSelectCountry || "";
      if (tag && typeof byTag !== "undefined" && byTag.has(tag)) {
        state.companySolver.selectedCountryTag = tag;
        state.companySolver.countrySearch = "";
        state.companySolver.unrestrictedOnly = false;
        companySolverInvalidate();
        syncCompanySolverRoute();
        render();
      }
      return;
    }
    if (event.target.closest("[data-company-solver-clear-country]")) {
      if (state.detailKind !== "companySolver") return;
      state.companySolver.selectedCountryTag = "";
      state.companySolver.countrySearch = "";
      companySolverInvalidate();
      syncCompanySolverRoute();
      render();
      return;
    }
    const gotoCompanyBtn = event.target.closest("[data-company-solver-goto-company]");
    if (gotoCompanyBtn) {
      const companyKey = gotoCompanyBtn.dataset.companySolverGotoCompany;
      if (companyKey) {
        if (typeof navigateToHash === "function") navigateToHash(`/company/${encodeURIComponent(companyKey)}`);
        else window.location.hash = `#/company/${encodeURIComponent(companyKey)}`;
      }
      return;
    }
    if (event.target.closest("[data-company-solver-unrestricted-only]")) {
      if (state.detailKind !== "companySolver") return;
      state.companySolver.unrestrictedOnly = !state.companySolver.unrestrictedOnly;
      if (state.companySolver.unrestrictedOnly) state.companySolver.selectedCountryTag = "";
      companySolverInvalidate();
      syncCompanySolverRoute();
      render();
      return;
    }
    if (event.target.closest("[data-company-solver-exclude-construction]")) {
      if (state.detailKind !== "companySolver") return;
      state.companySolver.excludeConstructionCompany = !state.companySolver.excludeConstructionCompany;
      companySolverInvalidate();
      syncCompanySolverRoute();
      render();
      return;
    }
    if (event.target.closest("[data-company-solver-exclude-generic]")) {
      if (state.detailKind !== "companySolver") return;
      state.companySolver.excludeGenericCompanies = !state.companySolver.excludeGenericCompanies;
      if (state.companySolver.excludeGenericCompanies) state.companySolver.selectedKinds.delete("generic");
      companySolverInvalidate();
      syncCompanySolverRoute();
      render();
      return;
    }
    if (event.target.closest("[data-company-solver-exclude-easter-egg]")) {
      if (state.detailKind !== "companySolver") return;
      state.companySolver.excludeEasterEggCompanies = !state.companySolver.excludeEasterEggCompanies;
      if (state.companySolver.excludeEasterEggCompanies) state.companySolver.selectedKinds.delete("easter_egg");
      companySolverInvalidate();
      syncCompanySolverRoute();
      render();
      return;
    }
    const requireBtn = event.target.closest("[data-company-solver-require-company]");
    if (requireBtn) {
      if (state.detailKind !== "companySolver") return;
      toggleCompanySolverConstraint("require", requireBtn.dataset.companySolverRequireCompany);
      return;
    }
    const excludeBtn = event.target.closest("[data-company-solver-exclude-company]");
    if (excludeBtn) {
      if (state.detailKind !== "companySolver") return;
      toggleCompanySolverConstraint("exclude", excludeBtn.dataset.companySolverExcludeCompany);
      return;
    }
    const kindBtn = event.target.closest("[data-company-solver-kind]");
    if (kindBtn) {
      if (state.detailKind !== "companySolver") return;
      const key = kindBtn.dataset.companySolverKind;
      if (state.companySolver.selectedKinds.has(key)) {
        state.companySolver.selectedKinds.delete(key);
      } else {
        state.companySolver.selectedKinds.add(key);
        if (key === "generic") state.companySolver.excludeGenericCompanies = false;
        if (key === "easter_egg") state.companySolver.excludeEasterEggCompanies = false;
      }
      companySolverInvalidate();
      syncCompanySolverRoute();
      render();
      return;
    }
    const dlcBtn = event.target.closest("[data-company-solver-dlc]");
    if (dlcBtn) {
      if (state.detailKind !== "companySolver") return;
      const key = dlcBtn.dataset.companySolverDlc;
      if (state.companySolver.selectedDlcs.has(key)) state.companySolver.selectedDlcs.delete(key);
      else state.companySolver.selectedDlcs.add(key);
      companySolverInvalidate();
      syncCompanySolverRoute();
      render();
      return;
    }
    const vcBtn = event.target.closest("[data-company-solver-vc-change]");
    if (vcBtn) {
      if (state.detailKind !== "companySolver") return;
      const key = vcBtn.dataset.companySolverVcChange;
      if (!state.companySolver.selectedVcChanges) state.companySolver.selectedVcChanges = new Set();
      if (state.companySolver.selectedVcChanges.has(key)) state.companySolver.selectedVcChanges.delete(key);
      else state.companySolver.selectedVcChanges.add(key);
      companySolverInvalidate();
      syncCompanySolverRoute();
      render();
      return;
    }
    if (event.target.closest("[data-company-solver-jump-filters]")) {
      document.querySelector(".filters")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const shareBtn = event.target.closest("[data-company-solver-share]");
    if (shareBtn) {
      if (state.detailKind !== "companySolver") return;
      void copyShareUrlToClipboard(shareBtn, companySolverRoutePath());
      return;
    }
    const openComposerBtn = event.target.closest("[data-company-solver-open-composer]");
    if (openComposerBtn) {
      if (state.detailKind !== "companySolver") return;
      const solution = openComposerBtn.hasAttribute("data-company-solver-open-composer-selected")
        ? state.companySolver.selectedSolution
        : solverFindSolutionByOrdinal(Number(openComposerBtn.dataset.companySolverOpenComposer));
      if (solution && typeof openCompanyComposerWithSelection === "function") {
        void openCompanyComposerWithSelection(
          solution.companyKeys,
          solverSolutionToComposerExtensions(solution),
          state.companySolver.selectedCountryTag || "",
        );
      }
      return;
    }
    const toggleAllCondBtn = event.target.closest("[data-company-solver-toggle-all-conditions]");
    if (toggleAllCondBtn) {
      const container = toggleAllCondBtn.closest(".company-solver-detail");
      const folds = container ? [...container.querySelectorAll("[data-company-solver-conditions-fold]")] : [];
      const shouldExpand = toggleAllCondBtn.dataset.companySolverToggleAllConditions === "expand";
      folds.forEach((fold, idx) => {
        fold.open = shouldExpand || idx === 0;
      });
      toggleAllCondBtn.dataset.companySolverToggleAllConditions = shouldExpand ? "collapse" : "expand";
      toggleAllCondBtn.textContent = shouldExpand
        ? solverT("board.company.solverCollapseExtraConditions", "收起其余条件")
        : solverT("board.company.solverExpandAllConditions", "展开全部条件");
      return;
    }
    if (event.target.closest("[data-company-solver-run]")) {
      runCompanySolver();
      return;
    }
    const page = event.target.closest("[data-company-solver-page]");
    if (page) {
      requestCompanySolverPage(state.companySolver.page + (page.dataset.companySolverPage === "next" ? 1 : -1));
      return;
    }
    const selectSolution = (ordinal) => {
      const solution = solverFindSolutionByOrdinal(ordinal);
      if (!solution) return;
      solution.ordinal = ordinal;
      state.companySolver.selectedSolution = solution;
      els.countryList?.querySelectorAll(".company-solver-card.is-active").forEach((node) => node.classList.remove("is-active"));
      const activeCard = els.countryList?.querySelector(`.company-solver-card[data-company-solver-card="${ordinal}"]`);
      activeCard?.classList.add("is-active");
      renderCompanySolverDetail();
    };
    const open = event.target.closest("[data-company-solver-open]");
    if (open) {
      selectSolution(Number(open.dataset.companySolverOpen));
      return;
    }
    const cardHit = event.target.closest(".company-solver-card[data-company-solver-card]");
    if (cardHit && !event.target.closest("button, a, input, select")) {
      selectSolution(Number(cardHit.dataset.companySolverCard));
    }
  });
  document.addEventListener("input", (event) => {
    const customSlotInput = event.target.closest("[data-company-solver-slot-custom]");
    if (customSlotInput && state.detailKind === "companySolver") {
      const rawText = String(customSlotInput.value || "").trim();
      if (!rawText) return;
      const parsed = Number.parseInt(rawText, 10);
      if (!Number.isFinite(parsed) || parsed < 1) return;
      const clamped = Math.min(COMPANY_SOLVER_MAX_COMPANIES, parsed);
      state.companySolver.autoCompanyCount = false;
      state.companySolver.companyCount = clamped;
      companySolverInvalidate();
      syncCompanySolverRoute();
      companySolverPreserveSlotFocus = true;
      try {
        renderCompanySolverBoard();
      } finally {
        companySolverPreserveSlotFocus = false;
      }
      return;
    }
    const countrySearchInput = event.target.closest("[data-company-solver-country-search]");
    if (countrySearchInput && state.detailKind === "companySolver") {
      state.companySolver.countrySearch = countrySearchInput.value || "";
      const list = els.companySolverFilterPanel?.querySelector("[data-company-solver-country-candidates]");
      if (list) list.innerHTML = renderCompanySolverCountryCandidatesHtml();
      return;
    }
    const searchInput = event.target.closest("[data-company-solver-constraint-search]");
    if (!searchInput || state.detailKind !== "companySolver") return;
    state.companySolver.companyConstraintSearch = searchInput.value || "";
    const list = els.companySolverFilterPanel?.querySelector("[data-company-solver-constraint-candidates]");
    if (list) list.innerHTML = renderCompanySolverConstraintCandidatesHtml();
  });
  document.addEventListener("change", (event) => {
    const sortSelect = event.target.closest("[data-company-solver-sort]");
    if (sortSelect && state.detailKind === "companySolver") {
      changeCompanySolverSort(sortSelect.value);
      return;
    }
    const customSlotInput = event.target.closest("[data-company-solver-slot-custom]");
    if (customSlotInput && state.detailKind === "companySolver") {
      const rawText = String(customSlotInput.value || "").trim();
      if (!rawText) {
        state.companySolver.autoCompanyCount = true;
        state.companySolver.companyCount = Math.max(1, state.companySolver.requiredCompanies.size || 1);
      } else {
        const parsed = Number.parseInt(rawText, 10);
        const clamped = Math.max(1, Math.min(COMPANY_SOLVER_MAX_COMPANIES, Number.isFinite(parsed) ? parsed : 1));
        state.companySolver.autoCompanyCount = false;
        state.companySolver.companyCount = clamped;
      }
      companySolverInvalidate();
      syncCompanySolverRoute();
      render();
      return;
    }
    const prestigeToggle = event.target.closest("[data-company-solver-prestige]");
    if (prestigeToggle) {
      const key = prestigeToggle.dataset.companySolverPrestige;
      if (prestigeToggle.checked) {
        state.companySolver.selectedPrestigeGoods.add(key);
      } else {
        state.companySolver.selectedPrestigeGoods.delete(key);
      }
      companySolverInvalidate();
      syncCompanySolverRoute();
      render();
    }
  });
}

bindCompanySolverInteractions();
