importScripts("./company-solver-core.js?v=site-1.14.010");

const {
  DEFAULT_MAX_SOLVER_RESULTS,
  createCompanySolverModel,
  solveCompanyCombinations,
  sortCompanySolutions,
} = self.COMPANY_SOLVER_CORE;

const PAGE_SIZE = 20;
let activeRequestId = 0;
let activeSolutions = [];
let activeCompanyMeta = Object.create(null);

self.onmessage = (event) => {
  const message = event.data || {};
  if (message.type === "cancel") {
    activeRequestId = Math.max(activeRequestId, Number(message.requestId) || 0);
    activeSolutions = [];
    activeCompanyMeta = Object.create(null);
    return;
  }
  if (message.type === "sort") {
    if (Number(message.requestId) !== activeRequestId) return;
    activeSolutions = sortCompanySolutions(activeSolutions, message.sortBy || "default", activeCompanyMeta);
    self.postMessage({ type: "page", requestId: activeRequestId, page: 1, solutions: activeSolutions.slice(0, PAGE_SIZE) });
    return;
  }
  if (message.type === "page") {
    if (Number(message.requestId) !== activeRequestId) return;
    const page = Math.max(1, Number(message.page) || 1);
    const start = (page - 1) * PAGE_SIZE;
    self.postMessage({ type: "page", requestId: activeRequestId, page, solutions: activeSolutions.slice(start, start + PAGE_SIZE) });
    return;
  }
  if (message.type !== "run") return;
  const requestId = Number(message.requestId) || 0;
  activeRequestId = requestId;
  activeSolutions = [];
  activeCompanyMeta = Object.create(null);
  for (const company of message.companies || []) {
    if (!company?.key) continue;
    activeCompanyMeta[company.key] = {
      _hasRestriction: Boolean(company._hasRestriction),
      _prestigeKeys: company._prestigeKeys || [],
      _specialPrestigeKeys: company._specialPrestigeKeys || [],
      _requiresStateIncorporation: Boolean(company._requiresStateIncorporation),
      _incorporationYears: typeof company._incorporationYears === "number" ? company._incorporationYears : null,
    };
  }
  try {
    const model = createCompanySolverModel(message.companies || [], message.targetKeys || [], {
      requiredCompanyKeys: message.requiredCompanyKeys || [],
      excludedCompanyKeys: message.excludedCompanyKeys || [],
      requiredPrestigeGroups: message.requiredPrestigeGroups || [],
    });
    const maxResults = message.maxResults === Infinity
      ? Infinity
      : (Number.isFinite(message.maxResults) && message.maxResults > 0 ? message.maxResults : DEFAULT_MAX_SOLVER_RESULTS);
    const result = solveCompanyCombinations(model, {
      maxResults,
      companyCount: Number.isInteger(message.companyCount) ? message.companyCount : null,
      requiredCompanyKeys: message.requiredCompanyKeys || [],
      requiredPrestigeGroups: message.requiredPrestigeGroups || [],
      onProgress: (progress) => {
        if (requestId !== activeRequestId) return;
        self.postMessage({ type: "progress", requestId, visited: progress.visited, solutions: progress.solutions, found: progress.solutions });
      },
    });
    if (requestId !== activeRequestId) return;
    activeSolutions = sortCompanySolutions(result.solutions, message.sortBy || "default", activeCompanyMeta);
    self.postMessage({
      type: "complete",
      requestId,
      companyCount: message.companyCount || null,
      total: result.total,
      truncated: Boolean(result.truncated),
      maxResults: result.maxResults,
      companyUsage: result.companyUsage || [],
      pageCount: Math.max(1, Math.ceil(result.total / PAGE_SIZE)),
      visited: result.visited,
    });
    self.postMessage({ type: "page", requestId, page: 1, solutions: activeSolutions.slice(0, PAGE_SIZE) });
  } catch (error) {
    if (requestId !== activeRequestId) return;
    self.postMessage({ type: "error", requestId, message: error instanceof Error ? error.message : String(error) });
  }
};
