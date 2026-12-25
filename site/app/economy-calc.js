(function (globalScope) {
  const DEFAULT_CONSTRUCTION_COSTS = Object.freeze({
    construction_cost_construction_sector: 25,
    construction_cost_very_low: 100,
    construction_cost_low: 200,
    construction_cost_medium: 400,
    construction_cost_high: 600,
    construction_cost_very_high: 800,
    construction_cost_monument: 2500,
    construction_cost_canal: 5000,
    construction_cost_sagrada_familia: 6000,
  });

  const ECONOMY_OF_SCALE_GROUPS = new Set([
    "bg_agriculture",
    "bg_staple_crops",
    "bg_ranching",
    "bg_cossack_host",
    "bg_plantations",
    "bg_extraction",
    "bg_mining",
    "bg_gold_fields",
    "bg_logging",
    "bg_rubber",
    "bg_oil_extraction",
    "bg_fishing",
    "bg_whaling",
    "bg_manufacturing",
    "bg_light_industry",
    "bg_heavy_industry",
    "bg_military_industry",
    "bg_ship_construction",
    "bg_urban_facilities",
    "bg_arts",
    "bg_service",
    "bg_power",
    "bg_government",
    "bg_bureaucracy",
    "bg_technology",
  ]);

  const NO_ECONOMY_OF_SCALE_GROUPS = new Set([
    "bg_subsistence_agriculture",
    "bg_subsistence_ranching",
    "bg_construction",
    "bg_public_infrastructure",
    "bg_private_infrastructure",
    "bg_infrastructure",
    "bg_canals",
    "bg_trade",
    "bg_military",
    "bg_army",
    "bg_navy",
    "bg_conscription",
    "bg_army_logistics_center",
    "bg_naval_logistics_center",
    "bg_naval_administration",
    "bg_naval_fortification",
    "bg_monuments",
    "bg_monuments_hidden",
    "bg_skyscraper",
    "bg_owner_buildings",
    "bg_financial_districts",
    "bg_manor_houses",
    "bg_company_headquarter",
    "bg_company_regional_headquarter",
  ]);

  const EXCLUDED_PRODUCER_GROUPS = new Set([
    "bg_monuments",
    "bg_monuments_hidden",
    "bg_skyscraper",
    "bg_canals",
    "bg_owner_buildings",
    "bg_financial_districts",
    "bg_manor_houses",
    "bg_company_headquarter",
    "bg_company_regional_headquarter",
    "bg_subsistence_agriculture",
    "bg_subsistence_ranching",
    "bg_cossack_host",
    "bg_gold_fields",
    "bg_service",
    "bg_trade",
  ]);

  const PURE_SUBSISTENCE_GROUPS = new Set([
    "bg_subsistence_agriculture",
    "bg_subsistence_ranching",
  ]);

  const SUBSISTENCE_BUILDING_GROUPS = new Set([
    "bg_subsistence_agriculture",
    "bg_subsistence_ranching",
    "bg_cossack_host",
  ]);

  const EXCLUDED_PLANNER_BUILDING_GROUPS = new Set([
    "bg_gold_fields",
    "bg_trade",
    "bg_monuments",
    "bg_monuments_hidden",
    "bg_skyscraper",
    "bg_owner_buildings",
    "bg_financial_districts",
    "bg_manor_houses",
    "bg_company_headquarter",
    "bg_company_regional_headquarter",
    "bg_conscription",
    "bg_army",
    "bg_navy",
    "bg_army_logistics_center",
    "bg_naval_logistics_center",
    "bg_naval_administration",
    "bg_naval_fortification",
    "bg_canals",
  ]);

  const NON_BALANCED_GOODS = new Set([
    "services",
  ]);

  const DEFAULT_RANKED_COUNTRY_COUNT = 291;

  const COUNTRY_RANK_PRESETS = Object.freeze({
    great_power: Object.freeze({ id: "great_power", defaultPrestigeRank: 1 }),
    major_power: Object.freeze({ id: "major_power", defaultPrestigeRank: 10 }),
    minor_power: Object.freeze({ id: "minor_power", defaultPrestigeRank: 25 }),
    insignificant_power: Object.freeze({ id: "insignificant_power", defaultPrestigeRank: 60 }),
    unrecognized_major_power: Object.freeze({ id: "unrecognized_major_power", defaultPrestigeRank: 15 }),
    unrecognized_regional_power: Object.freeze({ id: "unrecognized_regional_power", defaultPrestigeRank: 35 }),
    unrecognized_power: Object.freeze({ id: "unrecognized_power", defaultPrestigeRank: 75 }),
  });

  const MAX_POWER_BLOC_PRINCIPLES = 4;

  const POWER_BLOC_PRINCIPLES = Object.freeze({
    companies: Object.freeze({
      id: "companies",
      companyThroughputAddPct: 10,
      eosCapAdd: 0,
      stateConstructionMultAdd: 0,
      buildingMods: [],
      groupMods: [],
      unlocksPmTag: "",
    }),
    internal_trade: Object.freeze({
      id: "internal_trade",
      companyThroughputAddPct: 5,
      eosCapAdd: 0,
      stateConstructionMultAdd: 0,
      stateInfrastructureMultAdd: 0.1,
      buildingMods: [{ target: "building_port", valuePct: 10 }],
      groupMods: [],
      unlocksPmTag: "",
    }),
    transport: Object.freeze({
      id: "transport",
      companyThroughputAddPct: 0,
      eosCapAdd: 10,
      stateConstructionMultAdd: 0,
      buildingMods: [{ target: "building_port", valuePct: 20 }],
      groupMods: [],
      unlocksPmTag: "transport",
    }),
    food_standardization: Object.freeze({
      id: "food_standardization",
      companyThroughputAddPct: 0,
      eosCapAdd: 0,
      stateConstructionMultAdd: 0,
      buildingMods: [],
      groupMods: [{ target: "bg_agriculture", valuePct: 10 }],
      unlocksPmTag: "food_standardization",
    }),
    military_industry: Object.freeze({
      id: "military_industry",
      companyThroughputAddPct: 0,
      eosCapAdd: 0,
      stateConstructionMultAdd: 0,
      buildingMods: [
        { target: "building_automotive_industry", valuePct: 10 },
        { target: "building_arms_industry", valuePct: 10 },
        { target: "building_artillery_foundry", valuePct: 10 },
        { target: "building_shipyard", valuePct: 10 },
      ],
      groupMods: [],
      unlocksPmTag: "",
    }),
    construction: Object.freeze({
      id: "construction",
      companyThroughputAddPct: 0,
      eosCapAdd: 0,
      stateConstructionMultAdd: 0.1,
      constructionInfraUsageMult: -0.75,
      buildingMods: [],
      groupMods: [],
      unlocksPmTag: "",
    }),
  });

  const DEFAULT_INFRASTRUCTURE_USAGE_PER_LEVEL = Object.freeze({
    bg_light_industry: 1.5,
    bg_heavy_industry: 2.5,
    bg_military_industry: 2,
    bg_ship_construction: 2,
    bg_mining: 2,
    bg_oil_extraction: 2,
    bg_power: 2,
    bg_urban_facilities: 2,
    bg_construction: 2,
    bg_agriculture: 1,
    bg_ranching: 1,
    bg_plantations: 1,
    bg_logging: 1,
    bg_rubber: 1,
    bg_whaling: 1,
    bg_fishing: 1,
    bg_government: 1,
    bg_arts: 0.5,
    bg_trade: 0.5,
    bg_owner_buildings: 0.1,
    bg_cossack_host: 0,
    bg_subsistence_agriculture: 0,
    bg_subsistence_ranching: 0,
    bg_gold_fields: 0,
    bg_manor_houses: 0,
    bg_public_infrastructure: 0,
    bg_private_infrastructure: 0,
    bg_canals: 0,
  });

  const SPECIAL_BUILDING_GROUPS = new Set([
    ...SUBSISTENCE_BUILDING_GROUPS,
    "bg_service",
  ]);

  const STATIC_PARENT_GROUP_FALLBACK = Object.freeze({
    bg_light_industry: "bg_manufacturing",
    bg_heavy_industry: "bg_manufacturing",
    bg_military_industry: "bg_manufacturing",
    bg_ship_construction: "bg_light_industry",
    bg_staple_crops: "bg_agriculture",
    bg_subsistence_agriculture: "bg_agriculture",
    bg_subsistence_ranching: "bg_ranching",
    bg_cossack_host: "bg_ranching",
    bg_mining: "bg_extraction",
    bg_gold_fields: "bg_extraction",
    bg_logging: "bg_extraction",
    bg_rubber: "bg_extraction",
    bg_fishing: "bg_extraction",
    bg_whaling: "bg_extraction",
    bg_oil_extraction: "bg_extraction",
    bg_bureaucracy: "bg_government",
    bg_technology: "bg_government",
    bg_arts: "bg_urban_facilities",
    bg_owner_buildings: "bg_urban_facilities",
    bg_financial_districts: "bg_owner_buildings",
    bg_manor_houses: "bg_owner_buildings",
    bg_company_headquarter: "bg_owner_buildings",
    bg_company_regional_headquarter: "bg_owner_buildings",
    bg_public_infrastructure: "bg_infrastructure",
    bg_construction: "bg_public_infrastructure",
    bg_private_infrastructure: "bg_infrastructure",
    bg_canals: "bg_infrastructure",
    bg_trade: "bg_private_infrastructure",
    bg_army: "bg_military",
    bg_conscription: "bg_army",
    bg_army_logistics_center: "bg_army",
    bg_navy: "bg_military",
    bg_naval_logistics_center: "bg_navy",
    bg_naval_administration: "bg_navy",
    bg_naval_fortification: "bg_navy",
  });

  const THROUGHPUT_DECREES = Object.freeze({
    manufacturing: Object.freeze({
      id: "manufacturing",
      groups: ["bg_manufacturing"],
      standardPct: 20,
      upgradedPct: 25,
    }),
    agriculture: Object.freeze({
      id: "agriculture",
      groups: ["bg_agriculture", "bg_plantations", "bg_ranching"],
      standardPct: 20,
      upgradedPct: 25,
    }),
    resources: Object.freeze({
      id: "resources",
      groups: ["bg_mining", "bg_logging", "bg_fishing", "bg_whaling", "bg_oil_extraction", "bg_rubber"],
      standardPct: 20,
      upgradedPct: 25,
    }),
  });

  const HIGH_QUALIFICATION_POPS = new Set([
    "engineers",
    "machinists",
    "capitalists",
    "clerks",
    "bureaucrats",
    "academics",
    "officers",
    "aristocrats",
  ]);

  function clamp(value, min, max) {
    const num = Number(value);
    if (!Number.isFinite(num)) return min;
    return Math.min(max, Math.max(min, num));
  }

  function roundTo(value, digits = 4) {
    const factor = 10 ** digits;
    return Math.round((Number(value || 0) + Number.EPSILON) * factor) / factor;
  }

  function normalizeEmployeeBonusPct(raw) {
    const num = Number(raw);
    if (!Number.isFinite(num)) return 0;
    const rounded = roundTo(clamp(num, -95, 500), 1);
    return rounded === 0 ? 0 : rounded;
  }

  function resolveBuildingConstructionCost(building) {
    const direct = Number(building?.required_construction_value);
    if (Number.isFinite(direct) && direct >= 0) return direct;
    const raw = String(building?.required_construction || "").trim();
    if (!raw) return 0;
    if (Object.prototype.hasOwnProperty.call(DEFAULT_CONSTRUCTION_COSTS, raw)) {
      return DEFAULT_CONSTRUCTION_COSTS[raw];
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }

  function buildingGroupKeyOf(building) {
    return String(building?.building_group?.key || "").trim();
  }

  function isExcludedPlannerBuilding(building) {
    if (!building) return true;
    const boardKey = String(building?.board_group?.key || "");
    if (boardKey === "wonders" || boardKey === "ownership" || boardKey === "military") return true;
    return EXCLUDED_PLANNER_BUILDING_GROUPS.has(buildingGroupKeyOf(building));
  }

  function isSpecialPlannerBuilding(building) {
    if (!building) return false;
    return SPECIAL_BUILDING_GROUPS.has(buildingGroupKeyOf(building));
  }

  function computeCountryCompanyThroughputPct({
    prestigeRank = 1,
    activePrinciples = [],
    rankedCountryCount = DEFAULT_RANKED_COUNTRY_COUNT,
  } = {}) {
    const basePct = 10;
    const totalCountries = Math.max(20, Math.round(Number(rankedCountryCount) || DEFAULT_RANKED_COUNTRY_COUNT));
    const rank = Math.round(clamp(Number(prestigeRank) || 1, 1, totalCountries));
    const rankPct = rank <= 10
      ? roundTo(10 * (1 + (10 - rank) / 9), 1)
      : roundTo(10 * Math.max(0, (totalCountries - rank) / totalCountries), 1);
    let principlePct = 0;
    const seen = new Set();
    for (const pid of activePrinciples || []) {
      const p = POWER_BLOC_PRINCIPLES[pid];
      if (!p || seen.has(pid)) continue;
      seen.add(pid);
      principlePct += Number(p.companyThroughputAddPct || 0);
    }
    const totalPct = roundTo(basePct + rankPct + principlePct, 1);
    return { totalPct, basePct, rankPct, principlePct, rankedCountryCount: totalCountries };
  }

  function effectiveEconomyOfScaleCap(economyOfScaleCap = 0, throughputModifiers = null) {
    const baseCap = Math.max(0, Number(economyOfScaleCap) || 0);
    if (baseCap <= 0 || !throughputModifiers) return baseCap;
    let extra = 0;
    const seen = new Set();
    const principles = Array.isArray(throughputModifiers)
      ? throughputModifiers
      : (throughputModifiers.activePrinciples || []);
    for (const pid of principles) {
      const p = POWER_BLOC_PRINCIPLES[pid];
      if (!p || seen.has(pid)) continue;
      seen.add(pid);
      extra += Number(p.eosCapAdd || 0);
    }
    return baseCap + extra;
  }

  function buildingBelongsToGroup(building, targetGroupKey, buildingGroupByKey = null) {
    if (!building || !targetGroupKey) return false;
    let cur = buildingGroupKeyOf(building);
    const seen = new Set();
    while (cur && !seen.has(cur)) {
      if (cur === targetGroupKey) return true;
      seen.add(cur);
      const fromMap = buildingGroupByKey instanceof Map ? buildingGroupByKey.get(cur)?.parent_group_key : "";
      cur = fromMap || STATIC_PARENT_GROUP_FALLBACK[cur] || "";
    }
    return false;
  }

  function extractStateTraitThroughputModifiers(stateRegions = []) {
    const out = [];
    for (const sr of stateRegions || []) {
      if (!sr) continue;
      for (const tr of sr.traits || []) {
        for (const mod of tr?.modifiers || []) {
          const mk = String(mod?.key || "");
          const val = Number(mod?.value || 0);
          if (!mk || !Number.isFinite(val) || val === 0) continue;
          const groupMatch = mk.match(/^building_group_([a-z0-9_]+)_throughput_add$/);
          if (groupMatch) {
            out.push({
              stateKey: sr.key || "",
              traitKey: tr.key || "",
              trait: tr,
              kind: "group",
              target: groupMatch[1],
              valuePct: roundTo(val * 100, 2),
            });
            continue;
          }
          const buildingMatch = mk.match(/^building_([a-z0-9_]+)_throughput_add$/);
          if (buildingMatch) {
            out.push({
              stateKey: sr.key || "",
              traitKey: tr.key || "",
              trait: tr,
              kind: "building",
              target: `building_${buildingMatch[1]}`,
              valuePct: roundTo(val * 100, 2),
            });
          }
        }
      }
    }
    return out;
  }

  function extractStateTraitGoodOutputModifiers(stateRegions = []) {
    const out = [];
    for (const sr of stateRegions || []) {
      if (!sr) continue;
      for (const tr of sr.traits || []) {
        for (const mod of tr?.modifiers || []) {
          const mk = String(mod?.key || "");
          const val = Number(mod?.value || 0);
          if (!mk || !Number.isFinite(val) || val === 0) continue;
          const outMatch = mk.match(/^goods_output_([a-z0-9_]+)_mult$/);
          if (outMatch) {
            out.push({
              stateKey: sr.key || "",
              traitKey: tr.key || "",
              trait: tr,
              goodKey: outMatch[1],
              valueRatio: val,
              valuePct: roundTo(val * 100, 2),
            });
          }
        }
      }
    }
    return out;
  }

  function extractStateTraitEmployeeModifiers(stateRegions = []) {
    const out = [];
    for (const sr of stateRegions || []) {
      if (!sr) continue;
      for (const tr of sr.traits || []) {
        for (const mod of tr?.modifiers || []) {
          const mk = String(mod?.key || "");
          const val = Number(mod?.value || 0);
          if (!mk || !Number.isFinite(val) || val === 0) continue;
          const groupMatch = mk.match(/^building_group_(bg_[a-z0-9_]+)_employee_mult$/);
          if (groupMatch) {
            out.push({
              stateKey: sr.key || "",
              traitKey: tr.key || "",
              trait: tr,
              kind: "group",
              target: groupMatch[1],
              valueRatio: val,
              valuePct: roundTo(val * 100, 2),
            });
            continue;
          }
          const bldMatch = mk.match(/^(building_[a-z0-9_]+)_employee_mult$/);
          if (bldMatch) {
            out.push({
              stateKey: sr.key || "",
              traitKey: tr.key || "",
              trait: tr,
              kind: "building",
              target: bldMatch[1],
              valueRatio: val,
              valuePct: roundTo(val * 100, 2),
            });
          }
        }
      }
    }
    return out;
  }

  function extractStateTraitInfrastructureAdd(stateRegions = []) {
    let total = 0;
    for (const sr of stateRegions || []) {
      if (!sr) continue;
      for (const tr of sr.traits || []) {
        for (const mod of tr?.modifiers || []) {
          if (mod?.key === "state_infrastructure_add") {
            const v = Number(mod.value || 0);
            if (Number.isFinite(v)) total += v;
          }
        }
      }
    }
    return roundTo(total, 2);
  }

  function extractStateTraitInfrastructureMult(stateRegions = []) {
    const valid = (stateRegions || []).filter(Boolean);
    if (!valid.length) return 0;
    let total = 0;
    for (const sr of valid) {
      for (const tr of sr.traits || []) {
        for (const mod of tr?.modifiers || []) {
          if (mod?.key === "state_infrastructure_mult") {
            const v = Number(mod.value || 0);
            if (Number.isFinite(v)) total += v;
          }
        }
      }
    }
    return roundTo(valid.length > 1 ? total / valid.length : total, 4);
  }

  function extractStateTraitConstructionMult(stateRegions = []) {
    const valid = (stateRegions || []).filter(Boolean);
    if (!valid.length) return 0;
    let total = 0;
    for (const sr of valid) {
      for (const tr of sr.traits || []) {
        for (const mod of tr?.modifiers || []) {
          if (mod?.key === "state_construction_mult") {
            const v = Number(mod.value || 0);
            if (Number.isFinite(v)) total += v;
          }
        }
      }
    }
    return roundTo(valid.length > 1 ? total / valid.length : total, 4);
  }

  function extractStateTraitInfraAndConstructionModifiers(stateRegions = []) {
    const out = [];
    for (const sr of stateRegions || []) {
      if (!sr) continue;
      for (const tr of sr.traits || []) {
        for (const mod of tr?.modifiers || []) {
          const mk = String(mod?.key || "");
          if (mk !== "state_infrastructure_add" && mk !== "state_infrastructure_mult" && mk !== "state_construction_mult") continue;
          const val = Number(mod.value || 0);
          if (!Number.isFinite(val) || val === 0) continue;
          out.push({
            stateKey: sr.key || "",
            traitKey: tr.key || "",
            trait: tr,
            key: mk,
            value: val,
            valuePct: mk === "state_infrastructure_add" ? null : roundTo(val * 100, 2),
          });
        }
      }
    }
    return out;
  }

  function buildingUsesArableLand(building) {
    if (!building) return false;
    const bgKey = buildingGroupKeyOf(building);
    if (PURE_SUBSISTENCE_GROUPS.has(bgKey)) return false;
    const kind = building.resource_map_kind || "";
    return kind === "arable" || building?.board_group?.key === "agriculture" || bgKey === "bg_cossack_host";
  }

  function resolveBuildingInfrastructureUsagePerLevel(building, buildingGroupByKey = null, throughputModifiers = null) {
    if (!building) return 0;
    let cur = buildingGroupKeyOf(building);
    const seen = new Set();
    let baseUsage = null;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      if (Object.prototype.hasOwnProperty.call(DEFAULT_INFRASTRUCTURE_USAGE_PER_LEVEL, cur)) {
        baseUsage = DEFAULT_INFRASTRUCTURE_USAGE_PER_LEVEL[cur];
        break;
      }
      const fromMap = buildingGroupByKey instanceof Map ? buildingGroupByKey.get(cur)?.parent_group_key : "";
      cur = fromMap || STATIC_PARENT_GROUP_FALLBACK[cur] || "";
    }
    let usage = Number(baseUsage || 0);
    if (usage > 0 && buildingBelongsToGroup(building, "bg_construction", buildingGroupByKey)) {
      const principles = throughputModifiers?.activePrinciples || [];
      if (principles.includes("construction")) {
        usage *= Math.max(0, 1 + Number(POWER_BLOC_PRINCIPLES.construction?.constructionInfraUsageMult ?? -0.75));
      }
    }
    return roundTo(usage, 4);
  }

  function prepareThroughputModifiersCache(throughputModifiers = null) {
    if (!throughputModifiers) return null;
    if (throughputModifiers._prepared) return throughputModifiers;
    const activePrinciples = throughputModifiers.activePrinciples || [];
    const autoCompanyPct = computeCountryCompanyThroughputPct({
      prestigeRank: throughputModifiers.prestigeRank ?? 1,
      activePrinciples,
      rankedCountryCount: throughputModifiers.rankedCountryCount,
    }).totalPct;
    const companyByKey = throughputModifiers.companyByKey instanceof Map ? throughputModifiers.companyByKey : null;

    const preparedCompanies = [];
    for (const cfg of throughputModifiers.companyThroughputConfigs || []) {
      if (!cfg?.companyKey) continue;
      const useAuto = Boolean(cfg.useAutoBonus) || cfg.bonusPct === null || cfg.bonusPct === undefined;
      const bonus = useAuto ? autoCompanyPct : Number(cfg.bonusPct || 0);
      if (!Number.isFinite(bonus) || bonus === 0) continue;
      const company = companyByKey ? companyByKey.get(cfg.companyKey) : null;
      const covered = new Set();
      for (const ref of company?.building_types || []) {
        const bk = typeof ref === "string" ? ref : ref?.key;
        if (bk) covered.add(bk);
      }
      for (const extKey of cfg.selectedExtensions || []) {
        if (extKey) covered.add(extKey);
      }
      const ownershipRatio = clamp(Number(cfg.ownershipPct ?? 100), 0, 100) / 100;
      preparedCompanies.push({ covered, bonusPct: bonus, ownershipRatio });
    }

    const preparedProsperityMods = [];
    const preparedProsperityEmployeeMods = [];
    const preparedTechEmployeeMods = [];
    const preparedGoodOutputMults = new Map();
    const preparedGoodOutputSources = new Map();
    const markGoodOutputSource = (goodKey, source) => {
      if (!goodKey) return;
      if (!preparedGoodOutputSources.has(goodKey)) preparedGoodOutputSources.set(goodKey, new Set());
      preparedGoodOutputSources.get(goodKey).add(source);
    };
    const seenProsperity = new Set();
    for (const ck of throughputModifiers.companyProsperityKeys || []) {
      if (!ck || seenProsperity.has(ck)) continue;
      seenProsperity.add(ck);
      const company = companyByKey ? companyByKey.get(ck) : null;
      if (!company) continue;
      for (const mod of extractCompanyProsperityThroughputModifiers(company)) {
        if (mod.kind === "good_output") {
          const ratio = Number.isFinite(Number(mod.valueRatio)) ? Number(mod.valueRatio) : (Number(mod.valuePct || 0) / 100);
          preparedGoodOutputMults.set(mod.goodKey, (preparedGoodOutputMults.get(mod.goodKey) || 0) + ratio);
          markGoodOutputSource(mod.goodKey, "prosperity");
        } else if (mod.kind === "group_employee" || mod.kind === "building_employee") {
          preparedProsperityEmployeeMods.push(mod);
        } else {
          preparedProsperityMods.push(mod);
        }
      }
    }

    const technologyByKey = throughputModifiers.technologyByKey instanceof Map ? throughputModifiers.technologyByKey : null;
    const seenTechs = new Set();
    for (const tk of throughputModifiers.activeTechnologyKeys || []) {
      if (!tk || seenTechs.has(tk)) continue;
      seenTechs.add(tk);
      const tech = technologyByKey ? technologyByKey.get(tk) : null;
      if (!tech) continue;
      for (const mod of extractTechnologyEmployeeModifiers(tech)) {
        preparedTechEmployeeMods.push(mod);
      }
    }

    const preparedPrincipleBuildingMods = [];
    const preparedPrincipleGroupMods = [];
    const seenPrinciples = new Set();
    for (const pid of activePrinciples) {
      const p = POWER_BLOC_PRINCIPLES[pid];
      if (!p || seenPrinciples.has(pid)) continue;
      seenPrinciples.add(pid);
      for (const mod of p.buildingMods || []) preparedPrincipleBuildingMods.push(mod);
      for (const mod of p.groupMods || []) preparedPrincipleGroupMods.push(mod);
    }

    const applyTraits = Boolean(throughputModifiers.applyStateTraits) && Boolean(throughputModifiers.selectedStateRegions?.length);
    const preparedStateTraitMods = applyTraits
      ? extractStateTraitThroughputModifiers(throughputModifiers.selectedStateRegions)
      : [];
    const preparedStateTraitEmployeeMods = applyTraits
      ? extractStateTraitEmployeeModifiers(throughputModifiers.selectedStateRegions)
      : [];

    if (applyTraits) {
      for (const mod of extractStateTraitGoodOutputModifiers(throughputModifiers.selectedStateRegions)) {
        preparedGoodOutputMults.set(mod.goodKey, (preparedGoodOutputMults.get(mod.goodKey) || 0) + mod.valueRatio);
        markGoodOutputSource(mod.goodKey, "trait");
      }
    }

    const tier = Number(throughputModifiers.decreeTier) === 25 ? 25 : 20;
    const preparedDecrees = [];
    const seenDecrees = new Set();
    for (const decId of throughputModifiers.activeDecrees || []) {
      const dec = THROUGHPUT_DECREES[decId];
      if (!dec || seenDecrees.has(decId)) continue;
      seenDecrees.add(decId);
      preparedDecrees.push({
        groups: dec.groups,
        pct: tier === 25 ? dec.upgradedPct : dec.standardPct,
      });
    }

    return {
      ...throughputModifiers,
      _prepared: {
        preparedDecrees,
        preparedCompanies,
        preparedProsperityMods,
        preparedProsperityEmployeeMods,
        preparedTechEmployeeMods,
        preparedPrincipleBuildingMods,
        preparedPrincipleGroupMods,
        preparedStateTraitMods,
        preparedStateTraitEmployeeMods,
        preparedGoodOutputMults,
        preparedGoodOutputSources,
      },
    };
  }

  function extractCompanyProsperityThroughputModifiers(company) {
    const result = [];
    for (const mod of company?.prosperity_modifiers || []) {
      const key = String(mod?.key || "").trim();
      if (!key) continue;
      const rawVal = Number(mod?.value || 0);
      const valPct = roundTo(rawVal * 100, 2);
      if (!Number.isFinite(rawVal) || !Number.isFinite(valPct) || valPct === 0) continue;
      const groupMatch = key.match(/^building_group_(bg_[a-z0-9_]+)_throughput_add$/);
      if (groupMatch) {
        result.push({ kind: "group", target: groupMatch[1], valuePct: valPct, key });
        continue;
      }
      const bldMatch = key.match(/^(building_[a-z0-9_]+)_throughput_add$/);
      if (bldMatch) {
        result.push({ kind: "building", target: bldMatch[1], valuePct: valPct, key });
        continue;
      }
      const goodOutMatch = key.match(/^goods_output_([a-z0-9_]+)_mult$/);
      if (goodOutMatch) {
        result.push({
          kind: "good_output",
          target: goodOutMatch[1],
          goodKey: goodOutMatch[1],
          valueRatio: rawVal,
          valuePct: valPct,
          key,
        });
        continue;
      }
      const groupEmpMatch = key.match(/^building_group_(bg_[a-z0-9_]+)_employee_mult$/);
      if (groupEmpMatch) {
        result.push({
          kind: "group_employee",
          target: groupEmpMatch[1],
          valueRatio: rawVal,
          valuePct: valPct,
          key,
        });
        continue;
      }
      const bldEmpMatch = key.match(/^(building_[a-z0-9_]+)_employee_mult$/);
      if (bldEmpMatch) {
        result.push({
          kind: "building_employee",
          target: bldEmpMatch[1],
          valueRatio: rawVal,
          valuePct: valPct,
          key,
        });
      }
    }
    return result;
  }

  function extractTechnologyEmployeeModifiers(tech) {
    const result = [];
    for (const mod of tech?.modifiers || []) {
      const key = String(mod?.key || "").trim();
      if (!key) continue;
      const rawVal = Number(mod?.value || 0);
      const valPct = roundTo(rawVal * 100, 2);
      if (!Number.isFinite(rawVal) || !Number.isFinite(valPct) || valPct === 0) continue;
      const groupEmpMatch = key.match(/^building_group_(bg_[a-z0-9_]+)_employee_mult$/);
      if (groupEmpMatch) {
        result.push({
          kind: "group_employee",
          target: groupEmpMatch[1],
          valueRatio: rawVal,
          valuePct: valPct,
          key,
        });
        continue;
      }
      const bldEmpMatch = key.match(/^(building_[a-z0-9_]+)_employee_mult$/);
      if (bldEmpMatch) {
        result.push({
          kind: "building_employee",
          target: bldEmpMatch[1],
          valueRatio: rawVal,
          valuePct: valPct,
          key,
        });
      }
    }
    return result;
  }

  function computeExtraThroughputForBuilding({
    building,
    buildingGroupByKey = null,
    throughputModifiers = null,
  }) {
    if (!building || !throughputModifiers) {
      return { totalPct: 0, decreePct: 0, companyOwnPct: 0, companyProsperityPct: 0, principlePct: 0, stateTraitPct: 0 };
    }
    const cache = throughputModifiers._prepared || prepareThroughputModifiersCache(throughputModifiers)._prepared;

    let decreePct = 0;
    for (const dec of cache.preparedDecrees) {
      if (dec.groups.some((gk) => buildingBelongsToGroup(building, gk, buildingGroupByKey))) {
        decreePct += dec.pct;
      }
    }

    let companyOwnPct = 0;
    const matchingCompanies = cache.preparedCompanies
      .filter((pc) => pc.covered.has(building.key) && pc.ownershipRatio > 0)
      .sort((a, b) => b.bonusPct - a.bonusPct);
    let remainingShare = 1;
    for (const pc of matchingCompanies) {
      if (remainingShare <= 1e-9) break;
      const usedShare = Math.min(remainingShare, pc.ownershipRatio);
      companyOwnPct += pc.bonusPct * usedShare;
      remainingShare -= usedShare;
    }
    companyOwnPct = roundTo(companyOwnPct, 2);

    let companyProsperityPct = 0;
    for (const mod of cache.preparedProsperityMods) {
      if (mod.kind === "building" && mod.target === building.key) {
        companyProsperityPct += mod.valuePct;
      } else if (mod.kind === "group" && buildingBelongsToGroup(building, mod.target, buildingGroupByKey)) {
        companyProsperityPct += mod.valuePct;
      }
    }

    let principlePct = 0;
    for (const mod of cache.preparedPrincipleBuildingMods) {
      if (mod.target === building.key) principlePct += Number(mod.valuePct || 0);
    }
    for (const mod of cache.preparedPrincipleGroupMods) {
      if (buildingBelongsToGroup(building, mod.target, buildingGroupByKey)) principlePct += Number(mod.valuePct || 0);
    }

    let stateTraitPct = 0;
    for (const mod of cache.preparedStateTraitMods) {
      if (mod.kind === "building" && mod.target === building.key) {
        stateTraitPct += mod.valuePct;
      } else if (mod.kind === "group" && buildingBelongsToGroup(building, mod.target, buildingGroupByKey)) {
        stateTraitPct += mod.valuePct;
      }
    }

    const totalPct = roundTo(decreePct + companyOwnPct + companyProsperityPct + principlePct + stateTraitPct, 2);
    return {
      totalPct,
      decreePct: roundTo(decreePct, 2),
      companyOwnPct: roundTo(companyOwnPct, 2),
      companyProsperityPct: roundTo(companyProsperityPct, 2),
      principlePct: roundTo(principlePct, 2),
      stateTraitPct: roundTo(stateTraitPct, 2),
    };
  }

  function computeExtraEmployeeMultForBuilding({
    building,
    buildingGroupByKey = null,
    throughputModifiers = null,
  }) {
    if (!building || !throughputModifiers) {
      return {
        totalRatio: 0,
        companyProsperityRatio: 0,
        stateTraitRatio: 0,
        technologyRatio: 0,
        totalPct: 0,
        companyProsperityPct: 0,
        stateTraitPct: 0,
        technologyPct: 0,
      };
    }
    const cache = throughputModifiers._prepared || prepareThroughputModifiersCache(throughputModifiers)._prepared;

    let companyProsperityRatio = 0;
    for (const mod of cache.preparedProsperityEmployeeMods || []) {
      if (mod.kind === "building_employee" && mod.target === building.key) {
        companyProsperityRatio += Number(mod.valueRatio || 0);
      } else if (mod.kind === "group_employee" && buildingBelongsToGroup(building, mod.target, buildingGroupByKey)) {
        companyProsperityRatio += Number(mod.valueRatio || 0);
      }
    }

    let stateTraitRatio = 0;
    for (const mod of cache.preparedStateTraitEmployeeMods || []) {
      if (mod.kind === "building" && mod.target === building.key) {
        stateTraitRatio += Number(mod.valueRatio || 0);
      } else if (mod.kind === "group" && buildingBelongsToGroup(building, mod.target, buildingGroupByKey)) {
        stateTraitRatio += Number(mod.valueRatio || 0);
      }
    }

    let technologyRatio = 0;
    for (const mod of cache.preparedTechEmployeeMods || []) {
      if (mod.kind === "building_employee" && mod.target === building.key) {
        technologyRatio += Number(mod.valueRatio || 0);
      } else if (mod.kind === "group_employee" && buildingBelongsToGroup(building, mod.target, buildingGroupByKey)) {
        technologyRatio += Number(mod.valueRatio || 0);
      }
    }

    const totalRatio = roundTo(companyProsperityRatio + stateTraitRatio + technologyRatio, 4);
    return {
      totalRatio,
      companyProsperityRatio: roundTo(companyProsperityRatio, 4),
      stateTraitRatio: roundTo(stateTraitRatio, 4),
      technologyRatio: roundTo(technologyRatio, 4),
      totalPct: roundTo(totalRatio * 100, 2),
      companyProsperityPct: roundTo(companyProsperityRatio * 100, 2),
      stateTraitPct: roundTo(stateTraitRatio * 100, 2),
      technologyPct: roundTo(technologyRatio * 100, 2),
    };
  }

  function buildingSupportsEconomyOfScale(building, buildingGroupByKey = null) {
    if (!building) return false;
    const bg = building.building_group;
    const bgKey = buildingGroupKeyOf(building);
    if (NO_ECONOMY_OF_SCALE_GROUPS.has(bgKey) || bg?.is_subsistence === true) return false;
    if (bg && typeof bg.economy_of_scale === "boolean") {
      return bg.economy_of_scale;
    }
    if (buildingGroupByKey && buildingGroupByKey instanceof Map && bgKey) {
      let curKey = bgKey;
      const seen = new Set();
      while (curKey && !seen.has(curKey)) {
        seen.add(curKey);
        const groupObj = buildingGroupByKey.get(curKey);
        if (groupObj?.is_subsistence === true) return false;
        if (groupObj && typeof groupObj.economy_of_scale === "boolean") {
          return groupObj.economy_of_scale;
        }
        curKey = groupObj?.parent_group_key || "";
      }
    }
    if (ECONOMY_OF_SCALE_GROUPS.has(bgKey)) return true;
    const boardKey = String(building?.board_group?.key || "");
    return ["agriculture", "resources", "industry"].includes(boardKey);
  }

  function computeEconomyOfScaleBonus(level, capPercent = 0, supportsScale = true) {
    const numericLevel = Number(level) || 0;
    const cap = Math.max(0, Number(capPercent) || 0);
    if (!supportsScale || numericLevel <= 0 || cap <= 0) return 0;
    return Math.min(numericLevel, cap) / 100;
  }

  function parseTechEraNumber(eraRaw) {
    const str = String(eraRaw || "").trim();
    const match = str.match(/(\d+)/);
    return match ? Number(match[1]) : 1;
  }

  function methodMaxTechEra(method, technologyByKey = null) {
    const techs = method?.unlocking_technologies || [];
    if (!techs.length || !technologyByKey || !(technologyByKey instanceof Map)) return 1;
    let maxEra = 1;
    for (const ref of techs) {
      const key = typeof ref === "string" ? ref : ref?.key;
      if (!key) continue;
      const tech = technologyByKey.get(key);
      const eraNum = parseTechEraNumber(tech?.era);
      if (eraNum > maxEra) maxEra = eraNum;
    }
    return maxEra;
  }

  const LATERAL_ALTERNATIVE_PMS = new Set([
    "pm_herring_meal_farming",
    "pm_herring_meal_farming_building_rice_farm",
    "pm_cannery_fish",
    "pm_bronze_cannons",
    "pm_bronze_smoothbores",
  ]);

  const EVENT_LOCKED_TECHS = new Set([
    "united_fruit_banana_tech",
  ]);

  const EVENT_LOCKED_PMS = new Set([
    "united_fruit_banana",
  ]);

  function isEventLockedMethod(method, technologyByKey = null) {
    if (!method) return false;
    if (EVENT_LOCKED_PMS.has(String(method.key || ""))) return true;
    for (const ref of method.unlocking_technologies || []) {
      const key = typeof ref === "string" ? ref : ref?.key;
      if (!key) continue;
      if (EVENT_LOCKED_TECHS.has(key)) return true;
      if (technologyByKey instanceof Map) {
        const tech = technologyByKey.get(key);
        if (tech && (tech.can_research === false || !String(tech.era || "").match(/\d+/))) {
          return true;
        }
      }
    }
    return false;
  }

  function buildingMaxTechEra(building, technologyByKey = null) {
    const techs = building?.unlocking_technologies || [];
    if (!techs.length || !technologyByKey || !(technologyByKey instanceof Map)) return 1;
    let maxEra = 1;
    for (const ref of techs) {
      const key = typeof ref === "string" ? ref : ref?.key;
      if (!key) continue;
      if (EVENT_LOCKED_TECHS.has(key)) return 99;
      const tech = technologyByKey.get(key);
      if (!tech) continue;
      if (tech.can_research === false || !String(tech.era || "").match(/\d+/)) return 99;
      const eraNum = parseTechEraNumber(tech.era);
      if (eraNum > maxEra) maxEra = eraNum;
    }
    return maxEra;
  }

  function classifyProductionMethodGroup(groupKey, groupIndex, productionMethodGroupByKey, productionMethodByKey) {
    if (groupIndex === 0) return "base";
    if (/^pmg_(explosives|drying|canning|refinement_building_sugar_plantation|manufacture_tobacco)/.test(String(groupKey || ""))) return "base";
    const group = productionMethodGroupByKey?.get(groupKey);
    const keys = group?.production_method_keys || [];
    for (let i = 1; i < keys.length; i += 1) {
      const pm = productionMethodByKey?.get(keys[i]);
      if (!pm) continue;
      let empDelta = 0;
      for (const eff of pm.effects || []) {
        if (!eff.condition && eff.scaling === "level_scaled" && /^building_employment_.+_add$/.test(eff.key || "")) {
          empDelta += Number(eff.value || 0);
        }
      }
      if (empDelta < 0) return "automation";
    }
    return "secondary";
  }

  function isPrincipleLockedMethod(methodKey, activePrinciples = []) {
    const mk = String(methodKey || "");
    if (!mk.includes("principle")) return false;
    const set = new Set(activePrinciples || []);
    if (mk.includes("principle_transport_3")) return !set.has("transport");
    if (mk === "pm_vacuum_canning_principle_3") return !set.has("food_standardization");
    return true;
  }

  function pickHighestMethodForEra(methodKeys, techEraMax, productionMethodByKey, technologyByKey, activePrinciples = []) {
    if (!methodKeys.length) return "";
    const baseOpt = defaultBaseOptionForGroup(methodKeys);
    if (techEraMax === null || techEraMax === undefined || !productionMethodByKey) return baseOpt;
    const targetEra = Number(techEraMax);
    let chosen = baseOpt;
    for (const mk of methodKeys) {
      if (LATERAL_ALTERNATIVE_PMS.has(mk)) continue;
      if (isPrincipleLockedMethod(mk, activePrinciples)) continue;
      const method = productionMethodByKey.get(mk);
      if (!method) continue;
      if (isEventLockedMethod(method, technologyByKey)) continue;
      const reqEra = methodMaxTechEra(method, technologyByKey);
      if (reqEra <= targetEra) chosen = mk;
    }
    return chosen;
  }

  function defaultBaseOptionForGroup(keys) {
    if (!keys || !keys.length) return "";
    if (keys[0] && (keys[0].startsWith("slave_") || keys[0].startsWith("worker_exploitation"))) {
      const def = keys.find((k) => k === "default_labour" || k.startsWith("default_labour_"));
      if (def) return def;
    }
    return keys[0];
  }

  function defaultMethodsForBuilding(
    building,
    productionMethodGroupByKey,
    productionMethodByKey = null,
    techEraMax = null,
    technologyByKey = null,
    options = {},
  ) {
    const scope = options?.scope || "base_only";
    const activePrinciples = options?.activePrinciples || [];
    const groups = building?.production_method_group_keys || [];
    const result = [];
    for (let idx = 0; idx < groups.length; idx += 1) {
      const groupKey = groups[idx];
      const group = productionMethodGroupByKey?.get(groupKey);
      const keys = group?.production_method_keys || [];
      if (!keys.length) continue;
      const baseOpt = defaultBaseOptionForGroup(keys);
      if (techEraMax === null || techEraMax === undefined || !productionMethodByKey) {
        result.push(baseOpt);
        continue;
      }
      const kind = classifyProductionMethodGroup(groupKey, idx, productionMethodGroupByKey, productionMethodByKey);
      const shouldScale = scope === "all"
        || (scope === "base_only" && kind === "base")
        || (scope === "automation" && kind === "automation");
      result.push(shouldScale ? pickHighestMethodForEra(keys, techEraMax, productionMethodByKey, technologyByKey, activePrinciples) : baseOpt);
    }
    return result;
  }

  function applyTechEraPresetToEntry({
    building,
    currentMethodKeys,
    techEraMax = null,
    automationMode = "keep",
    activePrinciples = [],
    productionMethodGroupByKey,
    productionMethodByKey,
    technologyByKey = null,
  }) {
    const groups = building?.production_method_group_keys || [];
    const current = normalizeMethodKeysForBuilding(building, currentMethodKeys, productionMethodGroupByKey);
    const next = [];
    for (let idx = 0; idx < groups.length; idx += 1) {
      const groupKey = groups[idx];
      const keys = productionMethodGroupByKey?.get(groupKey)?.production_method_keys || [];
      if (!keys.length) continue;
      const kind = classifyProductionMethodGroup(groupKey, idx, productionMethodGroupByKey, productionMethodByKey);
      const cur = current[idx] || defaultBaseOptionForGroup(keys);
      if (kind === "base") {
        if (techEraMax !== null && techEraMax !== undefined && techEraMax !== "") {
          next.push(pickHighestMethodForEra(keys, Number(techEraMax), productionMethodByKey, technologyByKey, activePrinciples));
        } else {
          next.push(cur);
        }
      } else if (kind === "automation") {
        if (automationMode === "off") {
          next.push(defaultBaseOptionForGroup(keys));
        } else if (automationMode === "era") {
          const eraLimit = (techEraMax !== null && techEraMax !== undefined && techEraMax !== "") ? Number(techEraMax) : 5;
          next.push(pickHighestMethodForEra(keys, eraLimit, productionMethodByKey, technologyByKey, activePrinciples));
        } else {
          next.push(cur);
        }
      } else {
        // Keep user's secondary/luxury/byproduct choices untouched
        next.push(cur);
      }
    }
    return next;
  }

  function normalizeMethodKeysForBuilding(building, methodKeys, productionMethodGroupByKey) {
    const groups = building?.production_method_group_keys || [];
    const provided = Array.isArray(methodKeys) ? methodKeys.filter(Boolean) : [];
    const providedSet = new Set(provided);
    const resolved = [];
    for (const groupKey of groups) {
      const group = productionMethodGroupByKey?.get(groupKey);
      const options = group?.production_method_keys || [];
      if (!options.length) continue;
      const matched = options.find((mk) => providedSet.has(mk));
      resolved.push(matched || defaultBaseOptionForGroup(options));
    }
    return resolved;
  }

  function combineProductionMethods(methods) {
    const totals = new Map();
    const conditional = [];
    for (const method of methods || []) {
      if (!method) continue;
      for (const effect of method.effects || []) {
        if (effect.condition) {
          conditional.push(effect);
          continue;
        }
        const key = `${effect.scope || ""}|${effect.scaling || ""}|${effect.key || ""}`;
        const prior = totals.get(key) || { ...effect, value: 0, combined: true };
        prior.value += Number(effect.value || 0);
        totals.set(key, prior);
      }
    }
    const effects = [...totals.values()];
    const inputsPerLevel = new Map();
    const outputsPerLevel = new Map();
    const employmentPerLevel = new Map();
    const otherEffects = [];

    for (const effect of effects) {
      const key = String(effect.key || "");
      const value = Number(effect.value || 0);
      if (effect.scaling === "workforce_scaled") {
        const inMatch = key.match(/^goods_input_([a-z0-9_]+)_add$/);
        if (inMatch) {
          const goodKey = inMatch[1];
          inputsPerLevel.set(goodKey, (inputsPerLevel.get(goodKey) || 0) + value);
          continue;
        }
        const outMatch = key.match(/^goods_output_([a-z0-9_]+)_add$/);
        if (outMatch) {
          const goodKey = outMatch[1];
          outputsPerLevel.set(goodKey, (outputsPerLevel.get(goodKey) || 0) + value);
          continue;
        }
      }
      if (effect.scaling === "level_scaled") {
        const empMatch = key.match(/^building_employment_(.+)_add$/);
        if (empMatch) {
          const popKey = empMatch[1];
          employmentPerLevel.set(popKey, (employmentPerLevel.get(popKey) || 0) + value);
          continue;
        }
      }
      otherEffects.push(effect);
    }

    // Clamp negative per-level adjustments so automation PMs with slight output penalty
    // do not yield negative output quantities.
    for (const [goodKey, val] of [...outputsPerLevel.entries()]) {
      if (val <= 1e-9) outputsPerLevel.delete(goodKey);
    }
    for (const [goodKey, val] of [...inputsPerLevel.entries()]) {
      if (val <= 1e-9) inputsPerLevel.delete(goodKey);
    }
    for (const [popKey, val] of [...employmentPerLevel.entries()]) {
      if (val <= 1e-9) employmentPerLevel.delete(popKey);
    }

    return {
      totals,
      conditional,
      inputsPerLevel,
      outputsPerLevel,
      employmentPerLevel,
      otherEffects,
    };
  }

  function effectiveGoodPrice(good, priceOffsets = null) {
    const basePrice = Number(good?.price);
    if (!Number.isFinite(basePrice)) return 0;
    if (good?.fixed_price || !priceOffsets) return basePrice;
    const rawOffset = priceOffsets instanceof Map
      ? priceOffsets.get(good.key)
      : priceOffsets[good.key];
    const pct = clamp(Number(rawOffset || 0), -75, 75);
    return basePrice * (1 + pct / 100);
  }

  function computeBuildingMetrics({
    building,
    level,
    methodKeys,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    buildingGroupByKey = null,
    priceOffsets = null,
    globalThroughput = 0,
    globalOutputBonus = 0,
    globalEmployeeBonus = 0,
    localThroughput = 0,
    localOutputBonus = 0,
    localEmployeeBonus = 0,
    goodOutputBonuses = null,
    economyOfScaleCap = 0,
    avgWeeklyWage = 0,
    throughputModifiers = null,
  }) {
    const safeLevel = Math.max(0, Number(level) || 0);
    const resolvedMethodKeys = normalizeMethodKeysForBuilding(building, methodKeys, productionMethodGroupByKey);
    const methods = resolvedMethodKeys.map((mk) => productionMethodByKey?.get(mk)).filter(Boolean);
    const combined = combineProductionMethods(methods);

    const effTpMods = throughputModifiers ? prepareThroughputModifiersCache(throughputModifiers) : null;
    const goodOutputMultMap = effTpMods?._prepared?.preparedGoodOutputMults || null;
    const goodOutputSourceMap = effTpMods?._prepared?.preparedGoodOutputSources || null;
    const supportsScale = buildingSupportsEconomyOfScale(building, buildingGroupByKey);
    const effectiveEosCap = effectiveEconomyOfScaleCap(economyOfScaleCap, effTpMods);
    const scaleBonus = computeEconomyOfScaleBonus(safeLevel, effectiveEosCap, supportsScale);
    const extraTp = computeExtraThroughputForBuilding({ building, buildingGroupByKey, throughputModifiers: effTpMods });
    const decreeBonus = extraTp.decreePct / 100;
    const companyOwnBonus = extraTp.companyOwnPct / 100;
    const companyProsperityBonus = extraTp.companyProsperityPct / 100;
    const principleBonus = extraTp.principlePct / 100;
    const stateTraitBonus = (extraTp.stateTraitPct || 0) / 100;
    const globalRatio = (Number(globalThroughput) || 0) / 100;
    const localRatio = (Number(localThroughput) || 0) / 100;
    const totalThroughputBonus = globalRatio + localRatio + scaleBonus + decreeBonus + companyOwnBonus + companyProsperityBonus + principleBonus + stateTraitBonus;
    const throughputMultiplier = Math.max(0.05, 1 + totalThroughputBonus);
    const workforceScaleFactor = safeLevel * throughputMultiplier;

    const inputs = new Map();
    const outputs = new Map();
    const appliedGoodOutputMults = {};
    const appliedGoodOutputSources = {};
    const employment = new Map();
    let weeklyInputValue = 0;
    let weeklyOutputValue = 0;
    let totalEmployment = 0;

    for (const [goodKey, perLevel] of combined.inputsPerLevel.entries()) {
      const qty = perLevel * workforceScaleFactor;
      if (qty <= 0) continue;
      inputs.set(goodKey, qty);
      const price = effectiveGoodPrice(goodByKey?.get(goodKey), priceOffsets);
      weeklyInputValue += qty * price;
    }

    const globalOutRatio = clamp(Number(globalOutputBonus) || 0, -90, 500) / 100;
    const localOutRatio = clamp(Number(localOutputBonus) || 0, -90, 500) / 100;
    const appliedManualGoodOutputMults = {};
    for (const [goodKey, perLevel] of combined.outputsPerLevel.entries()) {
      const goodOutRatio = goodOutputMultMap?.get(goodKey) || 0;
      const rawManualGoodOut = goodOutputBonuses && Object.prototype.hasOwnProperty.call(goodOutputBonuses, goodKey)
        ? Number(goodOutputBonuses[goodKey])
        : 0;
      const manualGoodOutRatio = Number.isFinite(rawManualGoodOut) && rawManualGoodOut !== 0
        ? clamp(rawManualGoodOut, -90, 500) / 100
        : 0;
      const totalGoodOutRatio = goodOutRatio + manualGoodOutRatio;
      const outBonusRatio = totalGoodOutRatio + globalOutRatio + localOutRatio;
      const outMult = Math.max(0.05, 1 + outBonusRatio);
      if (manualGoodOutRatio !== 0) {
        appliedManualGoodOutputMults[goodKey] = roundTo(manualGoodOutRatio, 4);
      }
      if (totalGoodOutRatio !== 0) {
        appliedGoodOutputMults[goodKey] = roundTo(totalGoodOutRatio, 4);
        const srcSet = new Set(goodOutputSourceMap?.get(goodKey) || []);
        if (manualGoodOutRatio !== 0) srcSet.add("manual");
        if (srcSet.size) appliedGoodOutputSources[goodKey] = [...srcSet];
      }
      const qty = perLevel * workforceScaleFactor * outMult;
      if (qty <= 0) continue;
      outputs.set(goodKey, qty);
      const price = effectiveGoodPrice(goodByKey?.get(goodKey), priceOffsets);
      weeklyOutputValue += qty * price;
    }

    const extraEmp = computeExtraEmployeeMultForBuilding({ building, buildingGroupByKey, throughputModifiers: effTpMods });
    const stateTraitEmployeeBonus = extraEmp.stateTraitRatio || 0;
    const companyProsperityEmployeeBonus = extraEmp.companyProsperityRatio || 0;
    const technologyEmployeeBonus = extraEmp.technologyRatio || 0;
    const globalEmpRatio = roundTo(normalizeEmployeeBonusPct(globalEmployeeBonus) / 100, 4);
    const localEmpRatio = roundTo(normalizeEmployeeBonusPct(localEmployeeBonus) / 100, 4);
    const totalEmployeeBonus = roundTo(
      stateTraitEmployeeBonus + companyProsperityEmployeeBonus + technologyEmployeeBonus + globalEmpRatio + localEmpRatio,
      4,
    );
    const employmentMultiplier = roundTo(Math.max(0.05, 1 + totalEmployeeBonus), 4);

    for (const [popKey, perLevel] of combined.employmentPerLevel.entries()) {
      const count = perLevel * safeLevel * employmentMultiplier;
      if (count <= 0) continue;
      employment.set(popKey, count);
      totalEmployment += count;
    }

    const weeklyNetValue = weeklyOutputValue - weeklyInputValue;
    const hasGoodsOutput = outputs.size > 0 && weeklyOutputValue > 0;
    const annualGdp = Math.max(0, weeklyNetValue) * 52;
    const pureConsumptionWeeklyExpense = (!hasGoodsOutput && weeklyInputValue > 0) ? weeklyInputValue : 0;
    const productivity = totalEmployment > 0 ? (weeklyNetValue / totalEmployment) * 52 : null;
    const unitConstructionCost = resolveBuildingConstructionCost(building);
    const constructionPoints = safeLevel * unitConstructionCost;
    const infrastructureUsage = safeLevel * resolveBuildingInfrastructureUsagePerLevel(building, buildingGroupByKey, throughputModifiers);
    const gdpPer100Construction = constructionPoints > 0 ? (annualGdp / constructionPoints) * 100 : null;
    const wage = Math.max(0, Number(avgWeeklyWage) || 0);
    const estimatedWeeklyProfit = wage > 0 ? weeklyNetValue - totalEmployment * wage : null;

    const byproducts = {
      country_construction_add: 0,
      state_construction_mult: 0,
      state_infrastructure_add: 0,
      state_pollution_generation_add: 0,
      country_bureaucracy_add: 0,
      country_weekly_innovation_add: 0,
      country_minting_add: 0,
      country_prestige_add: 0,
    };

    for (const effect of combined.otherEffects) {
      const ek = effect.key;
      if (!Object.prototype.hasOwnProperty.call(byproducts, ek)) continue;
      const val = Number(effect.value || 0);
      if (effect.scaling === "workforce_scaled") {
        byproducts[ek] += val * workforceScaleFactor;
      } else if (effect.scaling === "level_scaled") {
        byproducts[ek] += val * safeLevel;
      } else {
        byproducts[ek] += val;
      }
    }

    return {
      buildingKey: building.key,
      level: safeLevel,
      methodKeys: resolvedMethodKeys,
      supportsScale,
      scaleBonus,
      decreeBonus,
      companyOwnBonus,
      companyProsperityBonus,
      principleBonus,
      stateTraitBonus,
      stateTraitEmployeeBonus,
      companyProsperityEmployeeBonus,
      technologyEmployeeBonus,
      globalEmployeeBonus: globalEmpRatio,
      localEmployeeBonus: localEmpRatio,
      totalEmployeeBonus,
      employmentMultiplier,
      globalOutputBonus: globalOutRatio,
      localOutputBonus: localOutRatio,
      goodOutputMults: appliedGoodOutputMults,
      manualGoodOutputMults: appliedManualGoodOutputMults,
      goodOutputSources: appliedGoodOutputSources,
      totalThroughputBonus,
      throughputMultiplier,
      inputs,
      outputs,
      employment,
      totalEmployment,
      weeklyInputValue,
      weeklyOutputValue,
      weeklyNetValue,
      hasGoodsOutput,
      pureConsumptionWeeklyExpense,
      annualGdp,
      productivity,
      unitConstructionCost,
      constructionPoints,
      gdpPer100Construction,
      estimatedWeeklyProfit,
      byproducts,
      infrastructureUsage,
      perLevelOutputs: combined.outputsPerLevel,
      perLevelInputs: combined.inputsPerLevel,
    };
  }

  function computePlanSummary({
    entries,
    buildingByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    buildingGroupByKey = null,
    priceOffsets = null,
    globalThroughput = 0,
    globalOutputBonus = 0,
    globalEmployeeBonus = 0,
    economyOfScaleCap = 0,
    avgWeeklyWage = 0,
    throughputModifiers = null,
  }) {
    const effTpMods = prepareThroughputModifiersCache(throughputModifiers);
    const rows = [];
    const totalInputs = new Map();
    const totalOutputs = new Map();
    const totalEmploymentByPop = new Map();

    let annualGdp = 0;
    let weeklyOutputValue = 0;
    let weeklyInputValue = 0;
    let pureConsumptionWeeklyExpense = 0;
    let totalEmployment = 0;
    let productiveEmployment = 0;
    let productiveWeeklyInputValue = 0;
    let productiveWeeklyNet = 0;
    let governmentEmployment = 0;
    let totalConstructionPoints = 0;
    let totalConstructionOutput = 0;
    let totalStateConstructionMult = 0;
    let totalInfrastructure = 0;
    let totalInfrastructureUsage = 0;
    let totalPollution = 0;
    let totalBureaucracy = 0;
    let totalInnovation = 0;
    let totalMinting = 0;
    let totalPrestige = 0;

    for (const entry of entries || []) {
      const building = buildingByKey?.get(entry?.buildingKey);
      if (!building) continue;
      const metrics = computeBuildingMetrics({
        building,
        level: entry.level,
        methodKeys: entry.methodKeys,
        productionMethodGroupByKey,
        productionMethodByKey,
        goodByKey,
        buildingGroupByKey,
        priceOffsets,
        globalThroughput,
        globalOutputBonus,
        globalEmployeeBonus,
        localThroughput: entry.localThroughput || 0,
        localOutputBonus: entry.localOutputBonus || 0,
        localEmployeeBonus: entry.localEmployeeBonus || 0,
        economyOfScaleCap,
        avgWeeklyWage,
        throughputModifiers: effTpMods,
      });
      rows.push({ entry, building, metrics });

      annualGdp += metrics.annualGdp;
      weeklyOutputValue += metrics.weeklyOutputValue;
      weeklyInputValue += metrics.weeklyInputValue;
      pureConsumptionWeeklyExpense += metrics.pureConsumptionWeeklyExpense;
      totalEmployment += metrics.totalEmployment;
      if (metrics.hasGoodsOutput) {
        productiveEmployment += metrics.totalEmployment;
        productiveWeeklyInputValue += metrics.weeklyInputValue;
        productiveWeeklyNet += metrics.weeklyNetValue;
      } else {
        governmentEmployment += metrics.totalEmployment;
      }
      totalConstructionPoints += metrics.constructionPoints;
      totalConstructionOutput += metrics.byproducts.country_construction_add;
      totalStateConstructionMult += metrics.byproducts.state_construction_mult;
      totalInfrastructure += metrics.byproducts.state_infrastructure_add;
      totalInfrastructureUsage += metrics.infrastructureUsage;
      totalPollution += metrics.byproducts.state_pollution_generation_add;
      totalBureaucracy += metrics.byproducts.country_bureaucracy_add;
      totalInnovation += metrics.byproducts.country_weekly_innovation_add;
      totalMinting += metrics.byproducts.country_minting_add;
      totalPrestige += metrics.byproducts.country_prestige_add;

      for (const [gk, qty] of metrics.inputs.entries()) {
        totalInputs.set(gk, (totalInputs.get(gk) || 0) + qty);
      }
      for (const [gk, qty] of metrics.outputs.entries()) {
        totalOutputs.set(gk, (totalOutputs.get(gk) || 0) + qty);
      }
      for (const [pk, count] of metrics.employment.entries()) {
        totalEmploymentByPop.set(pk, (totalEmploymentByPop.get(pk) || 0) + count);
      }
    }

    const allGoodKeys = new Set([...totalInputs.keys(), ...totalOutputs.keys()]);
    const goodsBalance = [...allGoodKeys].map((goodKey) => {
      const good = goodByKey?.get(goodKey) || null;
      const input = totalInputs.get(goodKey) || 0;
      const output = totalOutputs.get(goodKey) || 0;
      const net = output - input;
      const basePrice = Number(good?.price) || 0;
      const price = effectiveGoodPrice(good, priceOffsets);
      return {
        goodKey,
        good,
        input,
        output,
        net,
        basePrice,
        effectivePrice: price,
        netValue: net * price,
        isLocal: Boolean(good?.is_local),
        fixedPrice: Boolean(good?.fixed_price),
        category: good?.category || "other",
      };
    }).sort((a, b) => {
      const aDef = a.net < -1e-6 ? 0 : (Math.abs(a.net) <= 1e-6 ? 1 : 2);
      const bDef = b.net < -1e-6 ? 0 : (Math.abs(b.net) <= 1e-6 ? 1 : 2);
      if (aDef !== bDef) return aDef - bDef;
      if (aDef === 0) return a.net - b.net;
      return Math.abs(b.netValue) - Math.abs(a.netValue) || a.goodKey.localeCompare(b.goodKey);
    });

    let highQualificationCount = 0;
    const employmentByPop = [...totalEmploymentByPop.entries()].map(([popKey, count]) => {
      const isHighQualification = HIGH_QUALIFICATION_POPS.has(popKey);
      if (isHighQualification) highQualificationCount += count;
      return {
        popKey,
        count,
        share: totalEmployment > 0 ? count / totalEmployment : 0,
        isHighQualification,
      };
    }).sort((a, b) => b.count - a.count || a.popKey.localeCompare(b.popKey));

    let stateInfrastructureMult = 0;
    const seenPrincipleMults = new Set();
    for (const pid of effTpMods?.activePrinciples || []) {
      const p = POWER_BLOC_PRINCIPLES[pid];
      if (!p || seenPrincipleMults.has(pid)) continue;
      seenPrincipleMults.add(pid);
      totalStateConstructionMult += Number(p.stateConstructionMultAdd || 0);
      stateInfrastructureMult += Number(p.stateInfrastructureMultAdd || 0);
    }

    const selectedStates = effTpMods?.selectedStateRegions || [];
    const applyTraits = Boolean(effTpMods?.applyStateTraits);
    if (selectedStates.length && applyTraits) {
      totalStateConstructionMult += extractStateTraitConstructionMult(selectedStates);
      stateInfrastructureMult += extractStateTraitInfrastructureMult(selectedStates);
    }
    const stateBaseInfrastructure = selectedStates.length
      ? selectedStates.length * 3 + (applyTraits ? extractStateTraitInfrastructureAdd(selectedStates) : 0)
      : 0;
    const totalInfrastructureSupply = roundTo((totalInfrastructure + stateBaseInfrastructure) * Math.max(0.05, 1 + stateInfrastructureMult), 2);
    const roundedInfraUsage = roundTo(totalInfrastructureUsage, 2);
    const netInfrastructure = roundTo(totalInfrastructureSupply - roundedInfraUsage, 2);

    const wage = Math.max(0, Number(avgWeeklyWage) || 0);
    const weeklyNetValue = weeklyOutputValue - weeklyInputValue;
    const gdpPer100Construction = totalConstructionPoints > 0 ? (annualGdp / totalConstructionPoints) * 100 : null;
    const gdpPerCapita = totalEmployment > 0 ? annualGdp / totalEmployment : null;
    const averageProductivity = productiveEmployment > 0 ? (productiveWeeklyNet / productiveEmployment) * 52 : null;
    const overallProductivity = totalEmployment > 0 ? (weeklyNetValue / totalEmployment) * 52 : null;
    const hasProductiveBuildings = productiveEmployment > 0 || weeklyOutputValue > 0;
    const estimatedWeeklyProfit = wage > 0
      ? (hasProductiveBuildings ? (productiveWeeklyNet - productiveEmployment * wage) : null)
      : null;
    const governmentWeeklyWage = wage > 0 ? governmentEmployment * wage : 0;
    const governmentWeeklyTotalExpense = pureConsumptionWeeklyExpense + governmentWeeklyWage;
    const overallWeeklyBalance = wage > 0 ? (weeklyNetValue - totalEmployment * wage) : null;
    const effectiveWeeklyConstructionOutput = totalConstructionOutput * Math.max(0.1, 1 + totalStateConstructionMult);
    const estimatedConstructionWeeks = (effectiveWeeklyConstructionOutput > 0 && totalConstructionPoints > 0)
      ? totalConstructionPoints / effectiveWeeklyConstructionOutput
      : null;

    return {
      rows,
      goodsBalance,
      employmentByPop,
      totals: {
        annualGdp,
        weeklyOutputValue,
        weeklyInputValue,
        productiveWeeklyInputValue,
        productiveWeeklyNet,
        weeklyNetValue,
        pureConsumptionWeeklyExpense,
        totalEmployment,
        productiveEmployment,
        governmentEmployment,
        governmentWeeklyWage,
        governmentWeeklyTotalExpense,
        overallWeeklyBalance,
        highQualificationCount,
        highQualificationShare: totalEmployment > 0 ? highQualificationCount / totalEmployment : 0,
        totalConstructionPoints,
        gdpPer100Construction,
        gdpPerCapita,
        averageProductivity,
        overallProductivity,
        estimatedWeeklyProfit,
        totalConstructionOutput,
        estimatedConstructionWeeks,
        totalStateConstructionMult,
        totalInfrastructure,
        totalInfrastructureUsage: roundedInfraUsage,
        stateBaseInfrastructure,
        stateInfrastructureMult,
        totalInfrastructureSupply,
        netInfrastructure,
        totalPollution,
        totalBureaucracy,
        totalInnovation,
        totalMinting,
        totalPrestige,
      },
    };
  }

  function computeRailwayLevelsForInfraDeficit({
    deficitInfra,
    buildingByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    buildingGroupByKey = null,
    technologyByKey = null,
    techEraMax = null,
    automationMode = "keep",
    activePrinciples = [],
    stateInfrastructureMult = 0,
    entries = null,
  }) {
    const railway = buildingByKey?.get("building_railway");
    if (!railway) return null;
    const infraMultFactor = Math.max(0.05, 1 + Number(stateInfrastructureMult || 0));
    const usage = resolveBuildingInfrastructureUsagePerLevel(railway, buildingGroupByKey, { activePrinciples });
    const calcNetPerLevel = (mKeys) => {
      const combined = combineProductionMethods(mKeys.map((mk) => productionMethodByKey?.get(mk)).filter(Boolean));
      let infraPerLevel = 0;
      for (const ef of combined.otherEffects || []) {
        if (ef.key === "state_infrastructure_add") infraPerLevel += Number(ef.value || 0);
      }
      return infraPerLevel * infraMultFactor - usage;
    };

    // 若编队中已有未锁定铁路，按其实际生效 PM 的单级净基建计算所需补建等级（多行取单级净基建最高者）
    let bestExisting = null;
    if (Array.isArray(entries)) {
      for (const item of entries) {
        if (!item || item.locked || item.buildingKey !== "building_railway") continue;
        const normMethods = normalizeMethodKeysForBuilding(railway, item.methodKeys, productionMethodGroupByKey);
        const net = calcNetPerLevel(normMethods);
        if (net > 1e-6 && (!bestExisting || net > bestExisting.netPerLevel)) {
          bestExisting = { entryId: item.id || null, methodKeys: normMethods, netPerLevel: net };
        }
      }
    }

    if (bestExisting) {
      const levelsNeeded = deficitInfra > 1e-6 ? Math.ceil((deficitInfra - 1e-9) / bestExisting.netPerLevel) : 0;
      return {
        buildingKey: "building_railway",
        targetEntryId: bestExisting.entryId,
        methodKeys: bestExisting.methodKeys,
        perLevelInfra: roundTo(bestExisting.netPerLevel, 2),
        levelsNeeded,
      };
    }

    const baseMethods = defaultMethodsForBuilding(
      railway,
      productionMethodGroupByKey,
      productionMethodByKey,
      techEraMax,
      technologyByKey,
      { scope: "base_only", activePrinciples },
    );
    const methodKeys = applyTechEraPresetToEntry({
      building: railway,
      currentMethodKeys: baseMethods,
      techEraMax,
      automationMode,
      productionMethodGroupByKey,
      productionMethodByKey,
      technologyByKey,
      activePrinciples,
    });
    const netPerLevel = calcNetPerLevel(methodKeys);
    if (netPerLevel <= 1e-6) return null;
    const levelsNeeded = deficitInfra > 1e-6 ? Math.ceil((deficitInfra - 1e-9) / netPerLevel) : 0;
    return {
      buildingKey: "building_railway",
      targetEntryId: null,
      methodKeys,
      perLevelInfra: roundTo(netPerLevel, 2),
      levelsNeeded,
    };
  }

  function methodSignature(methodKeys) {
    return (methodKeys || []).filter(Boolean).join("+");
  }

  function scoreProducerCandidate({ building, goodKey, netPerLevel, share, isDefaultRoute, maxRequiredEra = 1 }) {
    const keyLower = building.key.toLowerCase();
    const goodLower = goodKey.toLowerCase();
    const nameMatchBonus = (
      keyLower.includes(`_${goodLower}_`)
      || keyLower.endsWith(`_${goodLower}`)
      || keyLower.includes(`_${goodLower.replace(/s$/, "")}`)
    ) ? 0.35 : 0;
    const bgKey = buildingGroupKeyOf(building);
    const categoryBonus = bgKey === "bg_mining" || bgKey === "bg_logging" || bgKey === "bg_oil_extraction" || bgKey === "bg_power"
      ? 0.25
      : (bgKey === "bg_heavy_industry" || bgKey === "bg_light_industry" ? 0.2 : (bgKey === "bg_staple_crops" ? 0.15 : (bgKey === "bg_plantations" ? 0.12 : 0)));
    const defaultBonus = isDefaultRoute ? 0.5 : 0;
    const volumeBonus = Math.log10(1 + Math.max(0, netPerLevel)) * 0.35;
    // Slightly prefer lower tech era variants for secondary routes (e.g. pot_stills over patent_stills when era not forced)
    const eraPenalty = isDefaultRoute ? 0 : (Math.max(1, maxRequiredEra) - 1) * 0.12;
    return share + nameMatchBonus + categoryBonus + defaultBonus + volumeBonus - eraPenalty;
  }

  function collectStateRegionAvailability(stateRegions = []) {
    const regions = (stateRegions || []).filter(Boolean);
    const arableAllowed = new Set();
    const resourceAllowed = new Set();
    for (const region of regions) {
      for (const item of region.arable_resources || []) {
        const key = typeof item === "string" ? item : item?.key;
        if (key) arableAllowed.add(key);
      }
      for (const item of region.capped_resources || []) {
        const key = typeof item === "string" ? item : item?.key;
        if (key && Number(item?.amount ?? 1) > 0) resourceAllowed.add(key);
      }
      for (const item of region.discoverable_resources || []) {
        const key = typeof item === "string" ? item : item?.key;
        const totalDeposit = (Number(item?.discovered_amount) || 0) + (Number(item?.undiscovered_amount) || 0) || (Number(item?.amount) || 0);
        if (key && totalDeposit > 0) resourceAllowed.add(key);
      }
    }
    return {
      hasStates: regions.length > 0,
      arableAllowed,
      resourceAllowed,
    };
  }

  function isBuildingAvailableInStates(building, stateAvailability) {
    if (!building || !stateAvailability?.hasStates) return true;
    const bgKey = buildingGroupKeyOf(building);
    const kind = building.resource_map_kind || "";
    const isArable = !SUBSISTENCE_BUILDING_GROUPS.has(bgKey) && (kind === "arable" || building?.board_group?.key === "agriculture");
    if (isArable) return stateAvailability.arableAllowed.has(building.key);
    const isResource = kind === "resource" || building?.board_group?.key === "resources";
    if (isResource) return stateAvailability.resourceAllowed.has(building.key);
    return true;
  }

  function buildGoodProducerCatalog({
    buildings,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    techEraMax = null,
    technologyByKey = null,
    automationMode = "keep",
    activePrinciples = [],
    stateRegionsSelected = null,
  }) {
    const stateAvailability = collectStateRegionAvailability(stateRegionsSelected);
    const catalog = new Map();
    const defaultRouteGoods = new Set();
    const availableDefaultGoods = new Set();
    const perBuildingDefaultData = [];

    // Pass 1: collect all goods produced by default (base_only, optionally with automation preset) building routes
    for (const building of buildings || []) {
      if (!building?.key || EXCLUDED_PRODUCER_GROUPS.has(buildingGroupKeyOf(building))) continue;
      if (building?.board_group?.key === "wonders" || building?.board_group?.key === "ownership") continue;
      const bldReqEra = buildingMaxTechEra(building, technologyByKey);
      if (techEraMax !== null && techEraMax !== undefined && bldReqEra > Number(techEraMax)) continue;
      const availableInStates = isBuildingAvailableInStates(building, stateAvailability);
      const baseOnly = defaultMethodsForBuilding(
        building,
        productionMethodGroupByKey,
        productionMethodByKey,
        techEraMax,
        technologyByKey,
        { scope: "base_only", activePrinciples },
      );
      const baseMethods = (automationMode === "off" || automationMode === "era")
        ? applyTechEraPresetToEntry({
            building,
            currentMethodKeys: baseOnly,
            techEraMax,
            automationMode,
            activePrinciples,
            productionMethodGroupByKey,
            productionMethodByKey,
            technologyByKey,
          })
        : baseOnly;
      const methods = baseMethods.map((mk) => productionMethodByKey?.get(mk)).filter(Boolean);
      const combined = combineProductionMethods(methods);
      let totalOutputValue = 0;
      for (const [gk, qty] of combined.outputsPerLevel.entries()) {
        totalOutputValue += qty * (Number(goodByKey?.get(gk)?.price) || 1);
      }
      perBuildingDefaultData.push({ building, baseMethods, combined, totalOutputValue, availableInStates, bldReqEra });

      for (const [gk, outQty] of combined.outputsPerLevel.entries()) {
        if (NON_BALANCED_GOODS.has(gk) || outQty <= 0) continue;
        const netPerLevel = outQty - (combined.inputsPerLevel.get(gk) || 0);
        if (netPerLevel <= 1e-6) continue;
        defaultRouteGoods.add(gk);
        if (availableInStates) availableDefaultGoods.add(gk);
        const price = Number(goodByKey?.get(gk)?.price) || 1;
        const share = totalOutputValue > 0 ? (outQty * price) / totalOutputValue : 0;
        const score = scoreProducerCandidate({
          building,
          goodKey: gk,
          netPerLevel,
          share,
          isDefaultRoute: true,
          maxRequiredEra: bldReqEra,
        });
        if (!catalog.has(gk)) catalog.set(gk, []);
        catalog.get(gk).push({
          routeId: `${building.key}@default`,
          buildingKey: building.key,
          building,
          defaultMethodKeys: baseMethods,
          switchedMethodKey: "",
          isDefaultRoute: true,
          availableInStates,
          netPerLevel,
          share,
          score,
        });
      }
    }

    // Pass 2: scan alternative PMs (secondary branches or non-default primary modes)
    // mainly for goods with no strong default producer (e.g. hardwood, liquor, steamers, luxury goods, radios, tanks),
    // or when bound state regions lack any default in-state producer for the good.
    for (const { building, baseMethods, combined: baseCombined, availableInStates, bldReqEra } of perBuildingDefaultData) {
      const groups = building.production_method_group_keys || [];
      for (let gIdx = 0; gIdx < groups.length; gIdx += 1) {
        const groupKey = groups[gIdx];
        const kind = classifyProductionMethodGroup(groupKey, gIdx, productionMethodGroupByKey, productionMethodByKey);
        if (kind === "automation") continue;
        const pms = productionMethodGroupByKey?.get(groupKey)?.production_method_keys || [];
        for (const mk of pms) {
          if (mk === baseMethods[gIdx]) continue;
          if (isPrincipleLockedMethod(mk, activePrinciples)) continue;
          const pmObj = productionMethodByKey?.get(mk);
          if (isEventLockedMethod(pmObj, technologyByKey)) continue;
          const reqEra = Math.max(bldReqEra || 1, methodMaxTechEra(pmObj, technologyByKey));
          if (techEraMax !== null && techEraMax !== undefined && reqEra > Number(techEraMax)) continue;

          const variant = baseMethods.slice();
          variant[gIdx] = mk;
          const methods = variant.map((m) => productionMethodByKey?.get(m)).filter(Boolean);
          const combined = combineProductionMethods(methods);
          let totalOutputValue = 0;
          for (const [gk, qty] of combined.outputsPerLevel.entries()) {
            totalOutputValue += qty * (Number(goodByKey?.get(gk)?.price) || 1);
          }

          for (const [gk, outQty] of combined.outputsPerLevel.entries()) {
            if (NON_BALANCED_GOODS.has(gk) || outQty <= 0) continue;
            const netPerLevel = outQty - (combined.inputsPerLevel.get(gk) || 0);
            if (netPerLevel <= 1e-6) continue;
            const baseNet = (baseCombined.outputsPerLevel.get(gk) || 0) - (baseCombined.inputsPerLevel.get(gk) || 0);
            // Skip if default route on this building already produces this good just fine
            if (baseNet > 1e-6) continue;
            // For goods that already have a dedicated default producer (e.g. tools, iron, coal, steel, wood),
            // do NOT inject high-era PM switches into default producer selection unless it's a genuinely new good,
            // the existing default producer is weak (< 5/level), an iconic synthetic substitute (synthetics plant -> silk),
            // or the bound states have no available default producer while this building is available in-state.
            const isSyntheticSilk = building.key === "building_synthetics_plant" && gk === "silk";
            const existingMaxDefaultNet = (catalog.get(gk) || [])
              .filter((c) => c.isDefaultRoute)
              .reduce((mx, c) => Math.max(mx, c.netPerLevel), 0);
            const needsLocalFallback = stateAvailability.hasStates && availableInStates && !availableDefaultGoods.has(gk);
            if (!isSyntheticSilk && !needsLocalFallback && defaultRouteGoods.has(gk) && existingMaxDefaultNet >= 5) continue;

            const price = Number(goodByKey?.get(gk)?.price) || 1;
            const share = totalOutputValue > 0 ? (outQty * price) / totalOutputValue : 0;
            const score = scoreProducerCandidate({
              building,
              goodKey: gk,
              netPerLevel,
              share,
              isDefaultRoute: false,
              maxRequiredEra: reqEra,
            });
            if (!catalog.has(gk)) catalog.set(gk, []);
            catalog.get(gk).push({
              routeId: `${building.key}@${mk}`,
              buildingKey: building.key,
              building,
              defaultMethodKeys: variant,
              switchedMethodKey: mk,
              isDefaultRoute: false,
              availableInStates,
              netPerLevel,
              share,
              score,
            });
          }
        }
      }
    }

    for (const [gk, list] of catalog.entries()) {
      list.sort((a, b) => (
        (stateAvailability.hasStates ? ((b.availableInStates ? 1 : 0) - (a.availableInStates ? 1 : 0)) : 0)
        || (b.score - a.score)
        || (b.netPerLevel - a.netPerLevel)
        || a.routeId.localeCompare(b.routeId)
      ));
      const seen = new Set();
      const deduped = [];
      for (const item of list) {
        const sig = `${item.buildingKey}|${methodSignature(item.defaultMethodKeys)}`;
        if (seen.has(sig)) continue;
        seen.add(sig);
        deduped.push(item);
      }
      catalog.set(gk, deduped);
    }
    return catalog;
  }

  function solveLinearSystem(matrix, rhs) {
    const n = rhs.length;
    if (n === 0) return [];
    const A = matrix.map((row, idx) => [...row, rhs[idx]]);
    for (let col = 0; col < n; col += 1) {
      let pivotRow = col;
      let maxVal = Math.abs(A[col][col]);
      for (let row = col + 1; row < n; row += 1) {
        const candidate = Math.abs(A[row][col]);
        if (candidate > maxVal) {
          maxVal = candidate;
          pivotRow = row;
        }
      }
      if (!Number.isFinite(maxVal) || maxVal < 1e-10) {
        return null;
      }
      if (pivotRow !== col) {
        const tmp = A[col];
        A[col] = A[pivotRow];
        A[pivotRow] = tmp;
      }
      const pivot = A[col][col];
      for (let j = col; j <= n; j += 1) {
        A[col][j] /= pivot;
      }
      for (let row = 0; row < n; row += 1) {
        if (row === col) continue;
        const factor = A[row][col];
        if (Math.abs(factor) < 1e-14) continue;
        for (let j = col; j <= n; j += 1) {
          A[row][j] -= factor * A[col][j];
        }
      }
    }
    const solution = A.map((row) => row[n]);
    if (solution.some((val) => !Number.isFinite(val))) return null;
    return solution;
  }

  function entryVarKey(buildingKey, methodKeys) {
    return `${buildingKey}|${methodSignature(methodKeys)}`;
  }

  function perLevelBaseGoodVector({
    building,
    methodKeys,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    buildingGroupByKey,
    throughputModifiers = null,
    globalOutputBonus = 0,
    localOutputBonus = 0,
  }) {
    const metrics = computeBuildingMetrics({
      building,
      level: 1,
      methodKeys,
      productionMethodGroupByKey,
      productionMethodByKey,
      goodByKey,
      buildingGroupByKey,
      globalThroughput: 0,
      globalOutputBonus: 0,
      localThroughput: 0,
      localOutputBonus: 0,
      economyOfScaleCap: 0,
    });
    const effTp = throughputModifiers ? prepareThroughputModifiersCache(throughputModifiers) : null;
    const goodOutputMults = effTp?._prepared?.preparedGoodOutputMults || null;
    const globalOutRatio = clamp(Number(globalOutputBonus) || 0, -90, 500) / 100;
    const localOutRatio = clamp(Number(localOutputBonus) || 0, -90, 500) / 100;
    const vec = new Map();
    for (const [gk, qty] of metrics.outputs.entries()) {
      const goodOutRatio = goodOutputMults ? (goodOutputMults.get(gk) || 0) : 0;
      const outMult = Math.max(0.05, 1 + goodOutRatio + globalOutRatio + localOutRatio);
      vec.set(gk, (vec.get(gk) || 0) + qty * outMult);
    }
    for (const [gk, qty] of metrics.inputs.entries()) {
      vec.set(gk, (vec.get(gk) || 0) - qty);
    }
    return vec;
  }

  function effectiveMultiplierAtLevel({
    building,
    level,
    buildingGroupByKey,
    globalThroughput = 0,
    localThroughput = 0,
    economyOfScaleCap = 0,
    throughputModifiers = null,
  }) {
    const supportsScale = buildingSupportsEconomyOfScale(building, buildingGroupByKey);
    const effectiveEosCap = effectiveEconomyOfScaleCap(economyOfScaleCap, throughputModifiers);
    const scaleBonus = computeEconomyOfScaleBonus(level, effectiveEosCap, supportsScale);
    const extraTp = computeExtraThroughputForBuilding({ building, buildingGroupByKey, throughputModifiers });
    return Math.max(
      0.05,
      1 + (Number(globalThroughput) || 0) / 100 + (Number(localThroughput) || 0) / 100 + extraTp.totalPct / 100 + scaleBonus,
    );
  }

  function findProducerCandidateForGood({
    goodKey,
    candidates,
    entries,
    producerOverrides,
    lockedEntryKeys,
    unlockedVarKeys,
    buildingByKey = null,
    productionMethodGroupByKey = null,
    productionMethodByKey = null,
    goodByKey = null,
    buildingGroupByKey = null,
    excludeVarKeys = null,
    throughputModifiers = null,
  }) {
    if (!candidates || !candidates.length) return { candidate: null, lockedBlocked: false };

    const isExcludedVar = (varKey) => Boolean(excludeVarKeys && excludeVarKeys.has(varKey));

    const isLockedOnly = (cand) => {
      const varKey = entryVarKey(cand.buildingKey, cand.defaultMethodKeys);
      if (unlockedVarKeys.has(varKey)) return false;
      const hasLockedSameVar = (entries || []).some(
        (item) => item.locked && entryVarKey(item.buildingKey, item.methodKeys) === varKey,
      );
      if (hasLockedSameVar) return true;
      // If all entries for this building are locked and no unlocked entry exists, and this is default route
      const anyUnlockedBuilding = (entries || []).some((item) => !item.locked && item.buildingKey === cand.buildingKey);
      const anyLockedBuilding = (entries || []).some((item) => item.locked && item.buildingKey === cand.buildingKey);
      return cand.isDefaultRoute && anyLockedBuilding && !anyUnlockedBuilding;
    };

    const existingNetForUnlockedEntry = (item) => {
      if (!item || item.locked || !buildingByKey || !productionMethodGroupByKey || !productionMethodByKey) return null;
      const building = buildingByKey.get(item.buildingKey);
      if (!building) return null;
      if (EXCLUDED_PRODUCER_GROUPS.has(buildingGroupKeyOf(building))) return null;
      if (building?.board_group?.key === "wonders" || building?.board_group?.key === "ownership") return null;
      const normMethods = normalizeMethodKeysForBuilding(building, item.methodKeys, productionMethodGroupByKey);
      const varKey = entryVarKey(item.buildingKey, normMethods);
      if (isExcludedVar(varKey)) return null;
      const baseVec = perLevelBaseGoodVector({
        building,
        methodKeys: normMethods,
        productionMethodGroupByKey,
        productionMethodByKey,
        goodByKey,
        buildingGroupByKey,
        throughputModifiers,
      });
      const netPerLevel = baseVec.get(goodKey) || 0;
      if (netPerLevel <= 1e-6) return null;
      return {
        building,
        normMethods,
        varKey,
        netPerLevel,
      };
    };

    const overrideVal = producerOverrides instanceof Map
      ? producerOverrides.get(goodKey)
      : producerOverrides?.[goodKey];
    if (overrideVal) {
      const hit = candidates.find((c) => c.routeId === overrideVal || c.buildingKey === overrideVal);
      if (hit) {
        // Pure buildingKey override: still reuse an unlocked existing entry of the same building if it produces this good
        if (!overrideVal.includes("@") && !overrideVal.endsWith("@default")) {
          const matchingExisting = (entries || [])
            .filter((item) => !item.locked && item.buildingKey === hit.buildingKey)
            .map(existingNetForUnlockedEntry)
            .filter(Boolean)
            .sort((a, b) => b.netPerLevel - a.netPerLevel)[0];
          if (matchingExisting) {
            return {
              candidate: {
                routeId: `${matchingExisting.building.key}@existing`,
                buildingKey: matchingExisting.building.key,
                building: matchingExisting.building,
                defaultMethodKeys: matchingExisting.normMethods,
                switchedMethodKey: "",
                isDefaultRoute: false,
                netPerLevel: matchingExisting.netPerLevel,
                isExistingEntry: true,
              },
              lockedBlocked: false,
            };
          }
        }
        const hitVarKey = entryVarKey(hit.buildingKey, hit.defaultMethodKeys);
        if (!isExcludedVar(hitVarKey)) {
          if (isLockedOnly(hit)) return { candidate: null, lockedBlocked: true };
          return { candidate: hit, lockedBlocked: false };
        }
      }
    }

    // Prefer an existing unlocked entry in the plan that already yields net > 0 for this good on its current (custom) PMs
    const candidateRankByBuilding = new Map();
    candidates.forEach((cand, idx) => {
      if (!candidateRankByBuilding.has(cand.buildingKey)) {
        candidateRankByBuilding.set(cand.buildingKey, idx);
      }
    });

    const unlockedProducingMatches = [];
    for (const item of entries || []) {
      if (item.locked || !candidateRankByBuilding.has(item.buildingKey)) continue;
      const itemSig = methodSignature(item.methodKeys);
      const exactCand = candidates.find((c) => c.buildingKey === item.buildingKey && methodSignature(c.defaultMethodKeys) === itemSig);
      if (exactCand && !isExcludedVar(entryVarKey(exactCand.buildingKey, exactCand.defaultMethodKeys))) {
        unlockedProducingMatches.push({
          rank: candidateRankByBuilding.get(item.buildingKey),
          netPerLevel: exactCand.netPerLevel,
          candidate: exactCand,
        });
        continue;
      }
      const existingInfo = existingNetForUnlockedEntry(item);
      if (!existingInfo) continue;
      unlockedProducingMatches.push({
        rank: candidateRankByBuilding.get(item.buildingKey),
        netPerLevel: existingInfo.netPerLevel,
        candidate: {
          routeId: `${item.buildingKey}@existing`,
          buildingKey: item.buildingKey,
          building: existingInfo.building,
          defaultMethodKeys: existingInfo.normMethods,
          switchedMethodKey: "",
          isDefaultRoute: false,
          netPerLevel: existingInfo.netPerLevel,
          isExistingEntry: true,
        },
      });
    }
    if (unlockedProducingMatches.length) {
      unlockedProducingMatches.sort((a, b) => a.rank - b.rank || b.netPerLevel - a.netPerLevel);
      return { candidate: unlockedProducingMatches[0].candidate, lockedBlocked: false };
    }

    // Fallback: pick first candidate in catalog order that is not locked and not excluded
    const firstUnlocked = candidates.find((c) => !isExcludedVar(entryVarKey(c.buildingKey, c.defaultMethodKeys)) && !isLockedOnly(c));
    if (firstUnlocked) return { candidate: firstUnlocked, lockedBlocked: false };
    const anyUnlocked = candidates.some((c) => !isLockedOnly(c));
    return { candidate: null, lockedBlocked: !anyUnlocked };
  }

  function computeSubsistencePerArableVector({
    stateRegionsSelected,
    buildingByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    buildingGroupByKey = null,
    globalThroughput = 0,
    throughputModifiers = null,
    subsistenceMethodsByBuilding = null,
  }) {
    const regions = (stateRegionsSelected || []).filter(Boolean);
    const perArableVec = new Map();
    if (!regions.length) return perArableVec;
    let totalLand = 0;
    const landBySubKey = new Map();
    for (const region of regions) {
      const land = Math.max(0, Number(region.arable_land) || 0);
      if (land <= 0) continue;
      totalLand += land;
      const subKey = region.subsistence_building || "building_subsistence_farm";
      landBySubKey.set(subKey, (landBySubKey.get(subKey) || 0) + land);
    }
    if (totalLand <= 0) return perArableVec;
    const effTpMods = throughputModifiers ? prepareThroughputModifiersCache(throughputModifiers) : null;
    for (const [subKey, regionLand] of landBySubKey.entries()) {
      const building = buildingByKey?.get(subKey);
      if (!building) continue;
      const weight = regionLand / totalLand;
      const customPms = subsistenceMethodsByBuilding?.[subKey];
      const methodKeys = Array.isArray(customPms) && customPms.length
        ? normalizeMethodKeysForBuilding(building, customPms, productionMethodGroupByKey)
        : defaultMethodsForBuilding(building, productionMethodGroupByKey, productionMethodByKey);
      const metrics = computeBuildingMetrics({
        building,
        level: 1,
        methodKeys,
        productionMethodGroupByKey,
        productionMethodByKey,
        goodByKey,
        buildingGroupByKey,
        globalThroughput,
        localThroughput: 0,
        economyOfScaleCap: 0,
        throughputModifiers: effTpMods,
      });
      for (const [gk, qty] of metrics.outputs.entries()) {
        perArableVec.set(gk, (perArableVec.get(gk) || 0) + qty * weight);
      }
      for (const [gk, qty] of metrics.inputs.entries()) {
        perArableVec.set(gk, (perArableVec.get(gk) || 0) - qty * weight);
      }
    }
    return perArableVec;
  }

  function solveLeontiefUpstream({
    entries,
    buildingByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    buildingGroupByKey = null,
    technologyByKey = null,
    techEraMax = null,
    automationMode = "keep",
    globalThroughput = 0,
    globalOutputBonus = 0,
    globalEmployeeBonus = 0,
    economyOfScaleCap = 0,
    avgWeeklyWage = 0,
    priceOffsets = null,
    producerOverrides = null,
    throughputModifiers = null,
    stateRegionsSelected = null,
    includeAutoSubsistence = false,
    subsistenceMethodsByBuilding = null,
    skippedGoods = null,
    maxIterations = 28,
  }) {
    const effTpMods = prepareThroughputModifiersCache(throughputModifiers);
    const activeStateRegions = stateRegionsSelected || effTpMods?.selectedStateRegions || null;
    const stateAvailability = collectStateRegionAvailability(activeStateRegions);
    const rawHasAutoSub = (entries || []).some((item) => Boolean(item?.isAutoSubsistence));
    const userEntries = (entries || []).filter((item) => !item?.isAutoSubsistence);
    const effIncludeSub = Boolean(includeAutoSubsistence || rawHasAutoSub) && Boolean(activeStateRegions?.length);

    const withAutoSubsistence = (planEntries) => {
      if (!effIncludeSub) return planEntries;
      const subInfo = computeAutoSubsistenceEntries({
        entries: planEntries,
        stateRegionsSelected: activeStateRegions,
        buildingByKey,
        productionMethodGroupByKey,
        productionMethodByKey,
        subsistenceMethodsByBuilding,
      });
      return subInfo.autoEntries.length ? [...planEntries, ...subInfo.autoEntries] : planEntries;
    };

    const subPerArableVec = effIncludeSub
      ? computeSubsistencePerArableVector({
          stateRegionsSelected: activeStateRegions,
          buildingByKey,
          productionMethodGroupByKey,
          productionMethodByKey,
          goodByKey,
          buildingGroupByKey,
          globalThroughput,
          throughputModifiers: effTpMods,
          subsistenceMethodsByBuilding,
        })
      : new Map();

    const catalog = buildGoodProducerCatalog({
      buildings: [...(buildingByKey?.values() || [])],
      productionMethodGroupByKey,
      productionMethodByKey,
      goodByKey,
      techEraMax,
      technologyByKey,
      automationMode,
      activePrinciples: effTpMods?.activePrinciples || [],
      stateRegionsSelected: activeStateRegions,
    });

    const baseSummary = computePlanSummary({
      entries: withAutoSubsistence(userEntries),
      buildingByKey,
      productionMethodGroupByKey,
      productionMethodByKey,
      goodByKey,
      buildingGroupByKey,
      priceOffsets,
      globalThroughput,
      globalOutputBonus,
      globalEmployeeBonus,
      economyOfScaleCap,
      avgWeeklyWage,
      throughputModifiers: effTpMods,
    });

    const lockedEntryKeys = new Set(
      userEntries.filter((item) => item?.locked).map((item) => item.buildingKey),
    );
    const unlockedVarKeys = new Set(
      userEntries.filter((item) => !item?.locked).map((item) => {
        const b = buildingByKey?.get(item.buildingKey);
        const norm = b ? normalizeMethodKeysForBuilding(b, item.methodKeys, productionMethodGroupByKey) : item.methodKeys;
        return entryVarKey(item.buildingKey, norm);
      }),
    );

    const activeVars = new Map(); // varKey -> { varKey, buildingKey, building, methodKeys, baseLevel, localThroughput, baseVec, primaryGood, reasonGoods, targetLevel }
    const unresolvedDeficits = [];
    const warnings = [];
    const skippedSet = skippedGoods instanceof Set ? new Set(skippedGoods) : new Set(skippedGoods || []);
    for (const gk of NON_BALANCED_GOODS) skippedSet.add(gk);

    const getFixedState = () => {
      const fixedUserEntries = userEntries.filter((item) => {
        if (item.locked) return true;
        const b = buildingByKey?.get(item.buildingKey);
        const norm = b ? normalizeMethodKeysForBuilding(b, item.methodKeys, productionMethodGroupByKey) : item.methodKeys;
        return !activeVars.has(entryVarKey(item.buildingKey, norm));
      });
      const fixedSubInfo = effIncludeSub
        ? computeAutoSubsistenceEntries({
            entries: fixedUserEntries,
            stateRegionsSelected: activeStateRegions,
            buildingByKey,
            productionMethodGroupByKey,
            productionMethodByKey,
            subsistenceMethodsByBuilding,
          })
        : null;
      const effectiveSubPool = fixedSubInfo
        ? fixedSubInfo.autoEntries.reduce((sum, e) => sum + Number(e.level || 0), 0)
        : 0;
      const sumWithSub = computePlanSummary({
        entries: (fixedSubInfo && fixedSubInfo.autoEntries.length) ? [...fixedUserEntries, ...fixedSubInfo.autoEntries] : fixedUserEntries,
        buildingByKey,
        productionMethodGroupByKey,
        productionMethodByKey,
        goodByKey,
        buildingGroupByKey,
        priceOffsets,
        globalThroughput,
        globalOutputBonus,
        globalEmployeeBonus,
        economyOfScaleCap,
        avgWeeklyWage,
        throughputModifiers: effTpMods,
      });
      const netWithSub = new Map();
      for (const row of sumWithSub.goodsBalance) netWithSub.set(row.goodKey, row.net);

      let netWithoutSub = netWithSub;
      if (fixedSubInfo && fixedSubInfo.autoEntries.length) {
        const sumNoSub = computePlanSummary({
          entries: fixedUserEntries,
          buildingByKey,
          productionMethodGroupByKey,
          productionMethodByKey,
          goodByKey,
          buildingGroupByKey,
          priceOffsets,
          globalThroughput,
          globalOutputBonus,
          globalEmployeeBonus,
          economyOfScaleCap,
          avgWeeklyWage,
          throughputModifiers: effTpMods,
        });
        netWithoutSub = new Map();
        for (const row of sumNoSub.goodsBalance) netWithoutSub.set(row.goodKey, row.net);
      }
      return { fixedUserEntries, effectiveSubPool, netWithSub, netWithoutSub };
    };

    const registerProducerVar = (goodKey, deficit, allowFallbackSecondary = false) => {
      if (skippedSet.has(goodKey)) return false;
      const allCandidates = catalog.get(goodKey) || [];
      const excludeVarKeys = allowFallbackSecondary ? new Set(activeVars.keys()) : null;
      const candidates = allowFallbackSecondary
        ? allCandidates.filter((c) => !activeVars.has(entryVarKey(c.buildingKey, c.defaultMethodKeys)))
        : allCandidates;

      const { candidate, lockedBlocked } = findProducerCandidateForGood({
        goodKey,
        candidates,
        entries: userEntries,
        producerOverrides,
        lockedEntryKeys,
        unlockedVarKeys,
        buildingByKey,
        productionMethodGroupByKey,
        productionMethodByKey,
        goodByKey,
        buildingGroupByKey,
        excludeVarKeys,
        throughputModifiers: effTpMods,
      });

      if (!candidate) {
        if (!allowFallbackSecondary && !unresolvedDeficits.some((d) => d.goodKey === goodKey)) {
          unresolvedDeficits.push({
            goodKey,
            deficit,
            reason: lockedBlocked ? "locked_producer" : "no_producer",
          });
        }
        return false;
      }

      const building = buildingByKey.get(candidate.buildingKey);
      const methodKeys = normalizeMethodKeysForBuilding(building, candidate.defaultMethodKeys, productionMethodGroupByKey);
      const varKey = entryVarKey(candidate.buildingKey, methodKeys);

      if (activeVars.has(varKey)) {
        activeVars.get(varKey).reasonGoods.add(goodKey);
        return allowFallbackSecondary ? false : true;
      }

      const matchingUnlocked = userEntries.filter((item) => {
        if (item.locked || item.buildingKey !== candidate.buildingKey) return false;
        const norm = normalizeMethodKeysForBuilding(building, item.methodKeys, productionMethodGroupByKey);
        return entryVarKey(item.buildingKey, norm) === varKey;
      });
      const baseLevel = matchingUnlocked.reduce((acc, item) => acc + Number(item.level || 0), 0);
      const localThroughput = matchingUnlocked[0]?.localThroughput || 0;
      const localOutputBonus = matchingUnlocked[0]?.localOutputBonus || 0;
      const localEmployeeBonus = normalizeEmployeeBonusPct(matchingUnlocked[0]?.localEmployeeBonus);
      const baseVec = perLevelBaseGoodVector({
        building,
        methodKeys,
        productionMethodGroupByKey,
        productionMethodByKey,
        goodByKey,
        buildingGroupByKey,
        throughputModifiers: effTpMods,
        globalOutputBonus,
        localOutputBonus,
      });
      if ((baseVec.get(goodKey) || 0) <= 1e-6) return false;

      activeVars.set(varKey, {
        varKey,
        buildingKey: candidate.buildingKey,
        building,
        methodKeys,
        baseLevel,
        localThroughput,
        localOutputBonus,
        localEmployeeBonus,
        baseVec,
        usesArable: buildingUsesArableLand(building),
        availableInStates: isBuildingAvailableInStates(building, stateAvailability),
        primaryGood: goodKey,
        reasonGoods: new Set([goodKey]),
        targetLevel: Math.max(baseLevel, 1),
      });
      return true;
    };

    for (const row of baseSummary.goodsBalance) {
      if (row.net < -1e-6) {
        registerProducerVar(row.goodKey, -row.net, false);
      }
    }

    if (activeVars.size === 0) {
      return {
        balanced: unresolvedDeficits.length === 0,
        alreadyBalanced: unresolvedDeficits.length === 0,
        additions: [],
        unresolvedDeficits,
        warnings,
        iterations: 0,
        previewBalancedTotals: baseSummary.totals,
      };
    }

    let iterations = 0;

    for (let iter = 0; iter < maxIterations; iter += 1) {
      iterations = iter + 1;
      const { fixedUserEntries, effectiveSubPool, netWithSub, netWithoutSub } = getFixedState();
      const specs = [...activeVars.values()];
      const m = specs.length;
      const matrix = Array.from({ length: m }, () => Array(m).fill(0));
      const rhs = Array(m).fill(0);

      // 计算当前迭代中占用可耕地的候选变量总等级，判断是否仍处于自给农池未耗尽区间
      let varsArableUsed = 0;
      for (const spec of specs) {
        if (spec.usesArable) varsArableUsed += Math.max(0, spec.targetLevel);
      }
      const deductSubsistence = effIncludeSub && effectiveSubPool > 1e-6 && varsArableUsed <= effectiveSubPool + 1e-6;
      const fixedNet = deductSubsistence ? netWithSub : netWithoutSub;

      for (let i = 0; i < m; i += 1) {
        const gKey = specs[i].primaryGood;
        rhs[i] = -(fixedNet.get(gKey) || 0);
      }

      for (let j = 0; j < m; j += 1) {
        const spec = specs[j];
        const mult = effectiveMultiplierAtLevel({
          building: spec.building,
          level: spec.targetLevel,
          buildingGroupByKey,
          globalThroughput,
          localThroughput: spec.localThroughput,
          economyOfScaleCap,
          throughputModifiers: effTpMods,
        });
        for (let i = 0; i < m; i += 1) {
          const gKey = specs[i].primaryGood;
          const displacement = (deductSubsistence && spec.usesArable) ? (subPerArableVec.get(gKey) || 0) : 0;
          matrix[i][j] = (spec.baseVec.get(gKey) || 0) * mult - displacement;
        }
      }

      const solved = solveLinearSystem(matrix, rhs);
      if (!solved) {
        warnings.push("leontief_singular");
        break;
      }

      if (solved.some((v) => v < -1e5 || v > 1e7)) {
        warnings.push("leontief_divergent");
        break;
      }

      let maxShift = 0;
      for (let j = 0; j < m; j += 1) {
        const spec = specs[j];
        const clamped = Math.max(spec.baseLevel, solved[j]);
        const nextLevel = iter === 0 ? clamped : (0.75 * clamped + 0.25 * spec.targetLevel);
        maxShift = Math.max(maxShift, Math.abs(nextLevel - spec.targetLevel));
        spec.targetLevel = nextLevel;
      }

      // Compute full projected net balance with actual EoS & dynamic subsistence displacement at updated targetLevels
      const projectedUserEntries = fixedUserEntries.slice();
      for (const spec of specs) {
        if (spec.targetLevel <= 0) continue;
        projectedUserEntries.push({
          id: `proj_${spec.varKey}`,
          buildingKey: spec.buildingKey,
          level: spec.targetLevel,
          methodKeys: spec.methodKeys,
          localThroughput: spec.localThroughput,
          localOutputBonus: spec.localOutputBonus || 0,
          localEmployeeBonus: spec.localEmployeeBonus || 0,
          locked: false,
        });
      }
      const projectedSummary = computePlanSummary({
        entries: withAutoSubsistence(projectedUserEntries),
        buildingByKey,
        productionMethodGroupByKey,
        productionMethodByKey,
        goodByKey,
        buildingGroupByKey,
        priceOffsets,
        globalThroughput,
        globalOutputBonus,
        globalEmployeeBonus,
        economyOfScaleCap,
        avgWeeklyWage,
        throughputModifiers: effTpMods,
      });

      let addedNew = false;
      for (const row of projectedSummary.goodsBalance) {
        if (row.net < -1e-4 && !skippedSet.has(row.goodKey)) {
          const alreadyPrimary = specs.some((s) => s.primaryGood === row.goodKey);
          if (!alreadyPrimary) {
            if (registerProducerVar(row.goodKey, -row.net, false)) addedNew = true;
          }
        }
      }

      if (!addedNew && maxShift < 1e-6) break;
    }

    const additions = [];
    for (const spec of activeVars.values()) {
      const exactDelta = Math.max(0, spec.targetLevel - spec.baseLevel);
      if (exactDelta <= 1e-6) continue;
      const roundedDelta = Math.ceil(exactDelta - 1e-9);
      additions.push({
        varKey: spec.varKey,
        buildingKey: spec.buildingKey,
        building: spec.building,
        methodKeys: spec.methodKeys,
        exactDelta: roundTo(exactDelta, 4),
        roundedDelta,
        currentLevel: roundTo(spec.baseLevel, 4),
        targetLevelExact: roundTo(spec.baseLevel + exactDelta, 4),
        targetLevelRounded: roundTo(spec.baseLevel + roundedDelta, 2),
        availableInStates: spec.availableInStates,
        reasonGoods: [...spec.reasonGoods],
      });
    }

    // Stage A: iteratively fix the single most pressing deficit so EoS cascades & subsistence displacement don't double-count
    for (let fixRound = 0; fixRound < 40 && additions.length > 0; fixRound += 1) {
      const testEntries = withAutoSubsistence(applyAdditionsToEntries(userEntries, additions, true));
      const testSummary = computePlanSummary({
        entries: testEntries,
        buildingByKey,
        productionMethodGroupByKey,
        productionMethodByKey,
        goodByKey,
        buildingGroupByKey,
        priceOffsets,
        globalThroughput,
        globalOutputBonus,
        globalEmployeeBonus,
        economyOfScaleCap,
        avgWeeklyWage,
        throughputModifiers: effTpMods,
      });
      const deficits = testSummary.goodsBalance.filter((r) => r.net < -1e-4 && !skippedSet.has(r.goodKey));
      if (!deficits.length) break;

      let bestChoice = null;
      for (const def of deficits) {
        let spec = [...activeVars.values()].find((s) => s.primaryGood === def.goodKey)
          || [...activeVars.values()].find((s) => (s.baseVec.get(def.goodKey) || 0) > 1e-6);
        if (!spec) {
          registerProducerVar(def.goodKey, -def.net, false);
          spec = [...activeVars.values()].find((s) => s.primaryGood === def.goodKey)
            || [...activeVars.values()].find((s) => (s.baseVec.get(def.goodKey) || 0) > 1e-6);
        }
        if (!spec) continue;
        let addItem = additions.find((a) => a.varKey === spec.varKey);
        const curLvl = spec.baseLevel + (addItem ? addItem.roundedDelta : 0);
        const mult = effectiveMultiplierAtLevel({
          building: spec.building,
          level: curLvl + 1,
          buildingGroupByKey,
          globalThroughput,
          localThroughput: spec.localThroughput,
          economyOfScaleCap,
          throughputModifiers: effTpMods,
        });
        const gainPerLvl = (spec.baseVec.get(def.goodKey) || 0) * mult;
        if (gainPerLvl <= 1e-6) continue;
        const ratio = (-def.net) / gainPerLvl;
        if (!bestChoice || ratio > bestChoice.ratio) {
          bestChoice = { spec, addItem, defGoodKey: def.goodKey, ratio };
        }
      }
      if (!bestChoice) break;
      if (!bestChoice.addItem) {
        const sp = bestChoice.spec;
        sp.reasonGoods.add(bestChoice.defGoodKey);
        bestChoice.addItem = {
          varKey: sp.varKey,
          buildingKey: sp.buildingKey,
          building: sp.building,
          methodKeys: sp.methodKeys,
          exactDelta: roundTo(Math.max(0, sp.targetLevel - sp.baseLevel), 4),
          roundedDelta: 0,
          currentLevel: roundTo(sp.baseLevel, 4),
          targetLevelExact: roundTo(Math.max(sp.baseLevel, sp.targetLevel), 4),
          targetLevelRounded: roundTo(sp.baseLevel, 2),
          availableInStates: sp.availableInStates,
          reasonGoods: [...sp.reasonGoods],
        };
        additions.push(bestChoice.addItem);
      } else {
        bestChoice.spec.reasonGoods.add(bestChoice.defGoodKey);
        bestChoice.addItem.reasonGoods = [...bestChoice.spec.reasonGoods];
      }
      const step = bestChoice.ratio > 2.5 ? Math.floor(bestChoice.ratio) : 1;
      bestChoice.addItem.roundedDelta += Math.max(1, step);
      bestChoice.addItem.targetLevelRounded = roundTo(bestChoice.spec.baseLevel + bestChoice.addItem.roundedDelta, 2);
    }

    // Stage B: Pareto trim any redundant rounded levels that don't re-introduce deficits (accounting for dynamic subsistence)
    for (let trimPass = 0; trimPass < 2 && additions.length > 0; trimPass += 1) {
      let trimmedAny = false;
      const ordered = additions
        .slice()
        .sort((a, b) => (b.roundedDelta - b.exactDelta) - (a.roundedDelta - a.exactDelta));
      for (const addItem of ordered) {
        while (addItem.roundedDelta > 0) {
          addItem.roundedDelta -= 1;
          const testEntries = withAutoSubsistence(applyAdditionsToEntries(userEntries, additions, true));
          const testSummary = computePlanSummary({
            entries: testEntries,
            buildingByKey,
            productionMethodGroupByKey,
            productionMethodByKey,
            goodByKey,
            buildingGroupByKey,
            priceOffsets,
            globalThroughput,
            globalOutputBonus,
            globalEmployeeBonus,
            economyOfScaleCap,
            avgWeeklyWage,
            throughputModifiers: effTpMods,
          });
          const hasDeficit = testSummary.goodsBalance.some((r) => r.net < -1e-4 && !skippedSet.has(r.goodKey));
          if (!hasDeficit) {
            addItem.targetLevelRounded = roundTo(addItem.currentLevel + addItem.roundedDelta, 2);
            trimmedAny = true;
          } else {
            addItem.roundedDelta += 1;
            break;
          }
        }
      }
      if (!trimmedAny) break;
    }

    const finalAdditions = additions.filter((a) => a.roundedDelta > 0);
    additions.length = 0;
    additions.push(...finalAdditions);
    additions.sort((a, b) => b.roundedDelta - a.roundedDelta || a.buildingKey.localeCompare(b.buildingKey));

    const roundedEntries = withAutoSubsistence(applyAdditionsToEntries(userEntries, additions, true));
    const previewSummary = computePlanSummary({
      entries: roundedEntries,
      buildingByKey,
      productionMethodGroupByKey,
      productionMethodByKey,
      goodByKey,
      buildingGroupByKey,
      priceOffsets,
      globalThroughput,
      globalOutputBonus,
      globalEmployeeBonus,
      economyOfScaleCap,
      avgWeeklyWage,
      throughputModifiers: effTpMods,
    });

    const remainingDeficits = previewSummary.goodsBalance
      .filter((row) => row.net < -1e-4 && !skippedSet.has(row.goodKey))
      .map((row) => ({ goodKey: row.goodKey, deficit: roundTo(-row.net, 2), reason: "residual" }));

    return {
      balanced: remainingDeficits.length === 0 && warnings.length === 0,
      alreadyBalanced: false,
      additions,
      unresolvedDeficits: unresolvedDeficits.length ? unresolvedDeficits : remainingDeficits,
      warnings,
      iterations,
      previewRoundedTotals: previewSummary.totals,
      previewRoundedDeficits: remainingDeficits,
    };
  }

  function applyAdditionsToEntries(entries, additions, useRounded = true) {
    const cloned = (entries || []).map((item) => ({
      ...item,
      methodKeys: Array.isArray(item.methodKeys) ? item.methodKeys.slice() : [],
    }));
    for (const add of additions || []) {
      const delta = useRounded ? add.roundedDelta : add.exactDelta;
      if (!delta || delta <= 0) continue;
      const targetSig = methodSignature(add.methodKeys);
      const existing = cloned.find((item) => !item.locked && item.buildingKey === add.buildingKey && methodSignature(item.methodKeys) === targetSig)
        || (!add.varKey ? cloned.find((item) => !item.locked && item.buildingKey === add.buildingKey) : null);
      if (existing) {
        existing.level = roundTo(Number(existing.level || 0) + delta, 4);
      } else {
        cloned.push({
          id: `planner_${add.buildingKey}_${cloned.length + 1}_${Math.random().toString(36).slice(2, 6)}`,
          buildingKey: add.buildingKey,
          level: roundTo(delta, 4),
          methodKeys: (add.methodKeys || []).slice(),
          localThroughput: 0,
          localOutputBonus: 0,
          localEmployeeBonus: 0,
          locked: false,
        });
      }
    }
    return cloned;
  }

  function computeSingleGoodTopUp({
    goodKey,
    deficitAmount,
    entries,
    buildingByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    buildingGroupByKey = null,
    technologyByKey = null,
    techEraMax = null,
    automationMode = "keep",
    globalThroughput = 0,
    globalOutputBonus = 0,
    economyOfScaleCap = 0,
    producerOverrides = null,
    throughputModifiers = null,
    stateRegionsSelected = null,
    includeAutoSubsistence = false,
    subsistenceMethodsByBuilding = null,
  }) {
    if (NON_BALANCED_GOODS.has(goodKey)) return null;
    const effTpMods = throughputModifiers ? prepareThroughputModifiersCache(throughputModifiers) : null;
    const activeStateRegions = stateRegionsSelected || effTpMods?.selectedStateRegions || null;
    const rawHasAutoSub = (entries || []).some((item) => Boolean(item?.isAutoSubsistence));
    const userEntries = (entries || []).filter((item) => !item?.isAutoSubsistence);
    const effIncludeSub = Boolean(includeAutoSubsistence || rawHasAutoSub) && Boolean(activeStateRegions?.length);
    const catalog = buildGoodProducerCatalog({
      buildings: [...(buildingByKey?.values() || [])],
      productionMethodGroupByKey,
      productionMethodByKey,
      goodByKey,
      techEraMax,
      technologyByKey,
      automationMode,
      activePrinciples: effTpMods?.activePrinciples || [],
      stateRegionsSelected: activeStateRegions,
    });
    const candidates = catalog.get(goodKey) || [];
    if (!candidates.length || deficitAmount <= 0) return null;
    const lockedEntryKeys = new Set(userEntries.filter((i) => i?.locked).map((i) => i.buildingKey));
    const unlockedVarKeys = new Set(userEntries.filter((i) => !i?.locked).map((i) => {
      const b = buildingByKey?.get(i.buildingKey);
      const norm = b ? normalizeMethodKeysForBuilding(b, i.methodKeys, productionMethodGroupByKey) : i.methodKeys;
      return entryVarKey(i.buildingKey, norm);
    }));
    const { candidate } = findProducerCandidateForGood({
      goodKey,
      candidates,
      entries: userEntries,
      producerOverrides,
      lockedEntryKeys,
      unlockedVarKeys,
      buildingByKey,
      productionMethodGroupByKey,
      productionMethodByKey,
      goodByKey,
      buildingGroupByKey,
      throughputModifiers: effTpMods,
    });
    if (!candidate) return null;
    const building = buildingByKey.get(candidate.buildingKey);
    const methodKeys = normalizeMethodKeysForBuilding(building, candidate.defaultMethodKeys, productionMethodGroupByKey);
    const varKey = entryVarKey(candidate.buildingKey, methodKeys);
    const matchingUnlocked = userEntries.filter((item) => {
      if (item.locked || item.buildingKey !== candidate.buildingKey) return false;
      const norm = normalizeMethodKeysForBuilding(building, item.methodKeys, productionMethodGroupByKey);
      return entryVarKey(item.buildingKey, norm) === varKey;
    });
    const baseLevel = matchingUnlocked.reduce((acc, item) => acc + Number(item.level || 0), 0);
    const localThroughput = matchingUnlocked[0]?.localThroughput || 0;
    const localOutputBonus = matchingUnlocked[0]?.localOutputBonus || 0;
    const baseVec = perLevelBaseGoodVector({
      building,
      methodKeys,
      productionMethodGroupByKey,
      productionMethodByKey,
      goodByKey,
      buildingGroupByKey,
      throughputModifiers: effTpMods,
      globalOutputBonus,
      localOutputBonus,
    });
    const baseGain = baseVec.get(goodKey) || 0;
    if (baseGain <= 1e-6) return null;

    const curMult = baseLevel > 0
      ? effectiveMultiplierAtLevel({
          building,
          level: baseLevel,
          buildingGroupByKey,
          globalThroughput,
          localThroughput,
          economyOfScaleCap,
          throughputModifiers: effTpMods,
        })
      : 0;
    const curOutput = baseLevel * baseGain * curMult;

    let subPool = 0;
    let subGain = 0;
    if (effIncludeSub && buildingUsesArableLand(building)) {
      const subInfo = computeAutoSubsistenceEntries({
        entries: userEntries,
        stateRegionsSelected: activeStateRegions,
        buildingByKey,
        productionMethodGroupByKey,
        productionMethodByKey,
        subsistenceMethodsByBuilding,
      });
      subPool = subInfo.autoEntries.reduce((sum, e) => sum + Number(e.level || 0), 0);
      const subVec = computeSubsistencePerArableVector({
        stateRegionsSelected: activeStateRegions,
        buildingByKey,
        productionMethodGroupByKey,
        productionMethodByKey,
        goodByKey,
        buildingGroupByKey,
        globalThroughput,
        throughputModifiers: effTpMods,
        subsistenceMethodsByBuilding,
      });
      subGain = Math.max(0, subVec.get(goodKey) || 0);
    }

    const netGainAtDelta = (delta) => {
      if (delta <= 0) return 0;
      const nextLvl = baseLevel + delta;
      const nextMult = effectiveMultiplierAtLevel({
        building,
        level: nextLvl,
        buildingGroupByKey,
        globalThroughput,
        localThroughput,
        economyOfScaleCap,
        throughputModifiers: effTpMods,
      });
      const bldDeltaOut = nextLvl * baseGain * nextMult - curOutput;
      const displacedSub = subPool > 0 ? Math.min(delta, subPool) * subGain : 0;
      return bldDeltaOut - displacedSub;
    };

    let lo = 0;
    let hi = Math.max(1, deficitAmount / baseGain + (subPool > 0 && subGain > 0 ? Math.min(subPool, deficitAmount / Math.max(0.1, baseGain - subGain)) : 0));
    while (netGainAtDelta(hi) < deficitAmount && hi < 1e6) {
      hi *= 2;
    }
    if (netGainAtDelta(hi) < deficitAmount) return null;

    for (let i = 0; i < 45; i += 1) {
      const mid = (lo + hi) * 0.5;
      if (netGainAtDelta(mid) >= deficitAmount) hi = mid;
      else lo = mid;
    }
    const exactDelta = hi;
    let roundedDelta = Math.max(1, Math.floor(exactDelta - 1e-9));
    while (roundedDelta < 1e6 && netGainAtDelta(roundedDelta) < deficitAmount - 1e-6) {
      roundedDelta += 1;
    }
    return {
      varKey,
      buildingKey: candidate.buildingKey,
      methodKeys,
      exactDelta: roundTo(exactDelta, 4),
      roundedDelta,
    };
  }

  function evaluateStateConstraints({
    entries,
    stateRegionsSelected,
    buildingByKey,
    totalEmployment = 0,
  }) {
    const regions = (stateRegionsSelected || []).filter(Boolean);
    if (!regions.length) return null;

    let population = 0;
    let arableLand = 0;
    const cappedLimits = new Map();
    const discoverableLimits = new Map();
    const arableAllowed = new Set();
    const traitsByKey = new Map();

    for (const region of regions) {
      population += Number(region.starting_population) || 0;
      arableLand += Number(region.arable_land) || 0;
      for (const item of region.capped_resources || []) {
        if (!item?.key) continue;
        cappedLimits.set(item.key, (cappedLimits.get(item.key) || 0) + (Number(item.amount) || 0));
      }
      for (const item of region.discoverable_resources || []) {
        if (!item?.key) continue;
        const totalDeposit = (Number(item.discovered_amount) || 0) + (Number(item.undiscovered_amount) || 0) || (Number(item.amount) || 0);
        discoverableLimits.set(item.key, (discoverableLimits.get(item.key) || 0) + totalDeposit);
      }
      for (const item of region.arable_resources || []) {
        if (item?.key) arableAllowed.add(item.key);
      }
      for (const trait of region.traits || []) {
        if (!trait?.key || traitsByKey.has(trait.key)) continue;
        traitsByKey.set(trait.key, trait);
      }
    }

    const levelByBuilding = new Map();
    for (const entry of entries || []) {
      const bKey = entry?.buildingKey;
      const lvl = Number(entry?.level || 0);
      if (!bKey || lvl <= 0) continue;
      levelByBuilding.set(bKey, (levelByBuilding.get(bKey) || 0) + lvl);
    }

    const checks = [];
    let arableUsed = 0;
    let arableUnsupported = [];

    for (const [bKey, usedLevel] of levelByBuilding.entries()) {
      const building = buildingByKey?.get(bKey);
      if (!building) continue;
      const kind = building.resource_map_kind || "";
      const bgKey = buildingGroupKeyOf(building);
      const isArable = buildingUsesArableLand(building);

      if (isArable) {
        arableUsed += usedLevel;
        if (bgKey !== "bg_cossack_host" && !arableAllowed.has(bKey)) {
          arableUnsupported.push(bKey);
        }
        continue;
      }

      const isCappedResource = kind === "resource"
        || cappedLimits.has(bKey)
        || discoverableLimits.has(bKey)
        || building?.board_group?.key === "resources";

      if (isCappedResource) {
        const cap = (cappedLimits.get(bKey) || 0) + (discoverableLimits.get(bKey) || 0);
        let status = "ok";
        if (cap <= 0) status = "unavailable";
        else if (usedLevel > cap) status = "over";
        else if (usedLevel >= cap * 0.8) status = "tight";
        checks.push({
          kind: "resource",
          buildingKey: bKey,
          used: usedLevel,
          limit: cap,
          status,
        });
      }
    }

    let arableStatus = "ok";
    if (arableUsed > arableLand) arableStatus = "over";
    else if (arableLand > 0 && arableUsed >= arableLand * 0.8) arableStatus = "tight";

    const estimatedWorkforceCap = Math.round(population * 0.25);
    let populationStatus = "ok";
    if (totalEmployment > population) populationStatus = "over";
    else if (totalEmployment > estimatedWorkforceCap) populationStatus = "tight";

    const availableResources = [];
    const allResKeys = new Set([...cappedLimits.keys(), ...discoverableLimits.keys()]);
    for (const bKey of allResKeys) {
      const cap = (cappedLimits.get(bKey) || 0) + (discoverableLimits.get(bKey) || 0);
      if (cap <= 0) continue;
      const used = levelByBuilding.get(bKey) || 0;
      let status = "ok";
      if (used > cap) status = "over";
      else if (used >= cap * 0.8) status = "tight";
      availableResources.push({
        buildingKey: bKey,
        used,
        limit: cap,
        remaining: Math.max(0, roundTo(cap - used, 2)),
        status,
        isDiscoverable: !cappedLimits.has(bKey) && discoverableLimits.has(bKey),
      });
    }
    availableResources.sort((a, b) => b.limit - a.limit || a.buildingKey.localeCompare(b.buildingKey));

    return {
      stateCount: regions.length,
      population,
      estimatedWorkforceCap,
      totalEmployment,
      populationStatus,
      arableLand,
      arableUsed,
      arableStatus,
      arableUnsupported,
      availableArableBuildings: [...arableAllowed].sort(),
      availableResources,
      resourceChecks: checks.sort((a, b) => {
        const order = { over: 0, unavailable: 1, tight: 2, ok: 3 };
        return (order[a.status] ?? 9) - (order[b.status] ?? 9) || b.used - a.used;
      }),
      traits: [...traitsByKey.values()],
      hasViolation: populationStatus === "over" || arableStatus === "over" || arableUnsupported.length > 0 || checks.some((c) => c.status === "over" || c.status === "unavailable"),
    };
  }

  function computeAutoSubsistenceEntries({
    entries,
    stateRegionsSelected,
    buildingByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    subsistenceMethodsByBuilding = null,
  }) {
    const regions = (stateRegionsSelected || []).filter(Boolean);
    if (!regions.length) {
      return { arableLand: 0, arableUsed: 0, arableFree: 0, autoEntries: [] };
    }

    let arableLand = 0;
    const rawArableBySubType = new Map();
    for (const region of regions) {
      const land = Math.max(0, Number(region.arable_land) || 0);
      arableLand += land;
      const subKey = region.subsistence_building || "building_subsistence_farm";
      rawArableBySubType.set(subKey, (rawArableBySubType.get(subKey) || 0) + land);
    }

    let arableUsed = 0;
    const manualSubByKey = new Map();
    for (const entry of entries || []) {
      const bKey = entry?.buildingKey;
      const lvl = Number(entry?.level || 0);
      if (!bKey || lvl <= 0) continue;
      const building = buildingByKey?.get(bKey);
      if (!building) continue;
      const bgKey = buildingGroupKeyOf(building);
      const kind = building.resource_map_kind || "";
      if (PURE_SUBSISTENCE_GROUPS.has(bgKey)) {
        manualSubByKey.set(bKey, (manualSubByKey.get(bKey) || 0) + lvl);
      } else if (buildingUsesArableLand(building)) {
        arableUsed += lvl;
      }
    }

    const arableFree = Math.max(0, roundTo(arableLand - arableUsed, 2));
    const autoEntries = [];
    if (arableFree > 1e-4 && arableLand > 0) {
      for (const [subKey, regionLand] of rawArableBySubType.entries()) {
        if (regionLand <= 0) continue;
        const building = buildingByKey?.get(subKey);
        if (!building) continue;
        const allocated = rawArableBySubType.size === 1
          ? arableFree
          : (arableFree * (regionLand / arableLand));
        const netLevel = roundTo(Math.max(0, allocated - (manualSubByKey.get(subKey) || 0)), 2);
        if (netLevel <= 1e-4) continue;
        const customPms = subsistenceMethodsByBuilding?.[subKey];
        const methodKeys = Array.isArray(customPms) && customPms.length
          ? normalizeMethodKeysForBuilding(building, customPms, productionMethodGroupByKey)
          : defaultMethodsForBuilding(building, productionMethodGroupByKey, productionMethodByKey);
        autoEntries.push({
          id: `auto_subsistence_${subKey}`,
          buildingKey: subKey,
          level: netLevel,
          methodKeys,
          localThroughput: 0,
          locked: true,
          isAutoSubsistence: true,
        });
      }
    }

    return {
      arableLand: roundTo(arableLand, 2),
      arableUsed: roundTo(arableUsed, 2),
      arableFree,
      autoEntries,
    };
  }

  function computeAutoSubsistenceSummary({
    entries,
    stateRegionsSelected,
    buildingByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    buildingGroupByKey = null,
    priceOffsets = null,
    globalThroughput = 0,
    globalOutputBonus = 0,
    globalEmployeeBonus = 0,
    economyOfScaleCap = 0,
    avgWeeklyWage = 0,
    throughputModifiers = null,
    subsistenceMethodsByBuilding = null,
  }) {
    const calcResult = computeAutoSubsistenceEntries({
      entries,
      stateRegionsSelected,
      buildingByKey,
      productionMethodGroupByKey,
      productionMethodByKey,
      subsistenceMethodsByBuilding,
    });
    const summary = calcResult.autoEntries.length
      ? computePlanSummary({
          entries: calcResult.autoEntries,
          buildingByKey,
          productionMethodGroupByKey,
          productionMethodByKey,
          goodByKey,
          buildingGroupByKey,
          priceOffsets,
          globalThroughput,
          globalOutputBonus,
          globalEmployeeBonus,
          economyOfScaleCap,
          avgWeeklyWage,
          throughputModifiers,
        })
      : null;
    return {
      arableLand: calcResult.arableLand,
      arableUsed: calcResult.arableUsed,
      arableFree: calcResult.arableFree,
      entries: calcResult.autoEntries,
      summary,
    };
  }

  function encodePlannerStateToQuery(plannerState, {
    buildingByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
  }) {
    const params = new URLSearchParams();
    const entryTokens = [];
    for (const entry of plannerState?.entries || []) {
      const building = buildingByKey?.get(entry.buildingKey);
      if (!building || !(Number(entry.level) > 0)) continue;
      const defaults = defaultMethodsForBuilding(building, productionMethodGroupByKey, productionMethodByKey);
      const normalized = normalizeMethodKeysForBuilding(building, entry.methodKeys, productionMethodGroupByKey);
      const customMethods = [];
      for (let i = 0; i < normalized.length; i += 1) {
        if (normalized[i] && normalized[i] !== defaults[i]) {
          customMethods.push(normalized[i]);
        }
      }
      const parts = [entry.buildingKey, String(roundTo(entry.level, 4))];
      const localTp = Number(entry.localThroughput || 0);
      const localOut = Number(entry.localOutputBonus || 0);
      const localEmp = normalizeEmployeeBonusPct(entry.localEmployeeBonus);
      const lockedFlag = entry.locked ? "1" : "0";
      if (customMethods.length || localTp !== 0 || entry.locked || localOut !== 0 || localEmp !== 0) {
        parts.push(customMethods.join("+"));
      }
      if (localTp !== 0 || entry.locked || localOut !== 0 || localEmp !== 0) {
        parts.push(String(localTp));
      }
      if (entry.locked || localOut !== 0 || localEmp !== 0) {
        parts.push(lockedFlag);
      }
      if (localOut !== 0 || localEmp !== 0) {
        parts.push(String(localOut));
      }
      if (localEmp !== 0) {
        parts.push(String(localEmp));
      }
      entryTokens.push(parts.join(":"));
    }
    if (entryTokens.length) params.set("b", entryTokens.join("|"));
    const gt = Number(plannerState?.globalThroughput || 0);
    if (gt !== 0) params.set("gt", String(gt));
    const go = Number(plannerState?.globalOutputBonus || 0);
    if (go !== 0) params.set("go", String(go));
    const ge = normalizeEmployeeBonusPct(plannerState?.globalEmployeeBonus);
    if (ge !== 0) params.set("ge", String(ge));
    const eos = Number(plannerState?.economyOfScaleCap ?? 20);
    if (eos !== 20) params.set("eos", String(eos));
    if (plannerState?.selectedStateKeys?.length) {
      params.set("st", plannerState.selectedStateKeys.join(","));
    }
    const priceTokens = Object.entries(plannerState?.priceOffsets || {})
      .filter(([, val]) => Number(val) !== 0)
      .map(([gk, val]) => `${gk}:${Math.round(clamp(val, -75, 75))}`);
    if (priceTokens.length) params.set("pr", priceTokens.join(","));
    const wg = Number(plannerState?.avgWeeklyWage || 0);
    if (wg > 0) params.set("wg", String(roundTo(wg, 2)));
    const overrideTokens = Object.entries(plannerState?.producerOverrides || {})
      .filter(([gk, bk]) => gk && bk)
      .map(([gk, bk]) => `${gk}:${bk}`);
    if (overrideTokens.length) params.set("sr", overrideTokens.join(","));
    if (plannerState?.importedCompanyKeys?.length) {
      params.set("fromCompany", plannerState.importedCompanyKeys.join(","));
    }
    if (plannerState?.importedCountryTag) {
      params.set("fromCountry", plannerState.importedCountryTag);
    }
    const fromExtTokens = Object.entries(plannerState?.importedCompanyExtensions || {})
      .map(([ck, val]) => {
        const list = Array.isArray(val) ? val : (val ? [val] : []);
        return ck && list.length ? `${ck}:${list.join("+")}` : "";
      })
      .filter(Boolean);
    if (fromExtTokens.length) {
      params.set("fromExt", fromExtTokens.join(","));
    }
    const eraStr = String(plannerState?.techEraPreset || "").trim();
    if (["1", "2", "3", "4", "5"].includes(eraStr)) {
      params.set("era", eraStr);
    }
    const autoMode = String(plannerState?.automationPreset || "keep");
    if (autoMode === "off" || autoMode === "era") {
      params.set("auto", autoMode);
    }
    const activeDecrees = [...new Set((plannerState?.activeDecrees || []).filter((id) => Boolean(THROUGHPUT_DECREES[id])))];
    if (activeDecrees.length) {
      params.set("dec", activeDecrees.join(","));
    }
    if (Number(plannerState?.decreeTier) === 25) {
      params.set("decTier", "25");
    }
    const ctTokens = (plannerState?.companyThroughputConfigs || [])
      .filter((cfg) => cfg?.companyKey)
      .map((cfg) => {
        const useAuto = Boolean(cfg.useAutoBonus) || cfg.bonusPct === null || cfg.bonusPct === undefined;
        const basePctToken = useAuto ? "auto" : String(Math.round(clamp(Number(cfg.bonusPct || 0), -90, 500)));
        const ownPct = Math.round(clamp(Number(cfg.ownershipPct ?? 100), 0, 100));
        const pctToken = ownPct !== 100 ? `${basePctToken}@${ownPct}` : basePctToken;
        const exts = (cfg.selectedExtensions || []).filter(Boolean);
        return exts.length ? `${cfg.companyKey}:${pctToken}:${exts.join("+")}` : `${cfg.companyKey}:${pctToken}`;
      });
    if (ctTokens.length) {
      params.set("ct", ctTokens.join(","));
    }
    const cpTokens = [...new Set((plannerState?.companyProsperityKeys || []).filter(Boolean))];
    if (cpTokens.length) {
      params.set("cp", cpTokens.join(","));
    }
    const pbTokens = [...new Set((plannerState?.activePrinciples || []).filter((id) => Boolean(POWER_BLOC_PRINCIPLES[id])))].slice(0, MAX_POWER_BLOC_PRINCIPLES);
    if (pbTokens.length) {
      params.set("pb", pbTokens.join(","));
    }
    const rankId = String(plannerState?.countryRank || "great_power");
    if (COUNTRY_RANK_PRESETS[rankId] && rankId !== "great_power") {
      params.set("cr", rankId);
    }
    const prk = Math.round(clamp(Number(plannerState?.prestigeRank || 1), 1, 500));
    if (prk !== 1) {
      params.set("prk", String(prk));
    }
    const stMode = String(plannerState?.applyStateTraitsMode || "auto");
    if (stMode === "on") params.set("stt", "1");
    else if (stMode === "off") params.set("stt", "0");
    if (plannerState?.includeAutoSubsistence) params.set("sub", "1");
    const techTokens = [...new Set((plannerState?.activeTechnologyKeys || []).map((k) => String(k || "").trim()).filter(Boolean))];
    if (techTokens.length) params.set("tech", techTokens.join(","));
    return params;
  }

  function decodePlannerQuery(query, {
    buildingByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    stateRegionByKey = null,
    goodByKey = null,
    technologyByKey = null,
  }) {
    if (!query) return null;
    const params = query instanceof URLSearchParams ? query : new URLSearchParams(String(query));
    const hasPlannerParams = [
      "b", "importBuildings", "gt", "go", "ge", "eos", "st", "stt", "sub", "pr", "wg", "sr",
      "fromCompany", "fromCountry", "fromExt", "era", "auto", "dec", "decTier", "ct", "cp", "pb", "cr", "prk", "tech",
    ].some((key) => params.has(key));
    if (!hasPlannerParams) return null;

    const entries = [];
    const rawB = params.get("b") || "";
    if (rawB) {
      let idx = 0;
      for (const token of rawB.split("|")) {
        if (!token) continue;
        const [bKey, lvlRaw, pmRaw = "", tpRaw = "0", lockedRaw = "0", outRaw = "0", empRaw = "0"] = token.split(":");
        const building = buildingByKey?.get(bKey);
        if (!building) continue;
        const level = Math.max(0.01, Number(lvlRaw) || 1);
        const defaults = defaultMethodsForBuilding(building, productionMethodGroupByKey, productionMethodByKey);
        const overrides = pmRaw ? pmRaw.split("+").filter(Boolean) : [];
        let methodKeys = defaults.slice();
        if (overrides.length) {
          const overrideSet = new Set(overrides);
          methodKeys = (building.production_method_group_keys || []).map((gk, gIdx) => {
            const opts = productionMethodGroupByKey?.get(gk)?.production_method_keys || [];
            return opts.find((mk) => overrideSet.has(mk)) || defaults[gIdx] || opts[0];
          }).filter(Boolean);
        }
        idx += 1;
        entries.push({
          id: `planner_${bKey}_${idx}`,
          buildingKey: bKey,
          level,
          methodKeys,
          localThroughput: Number(tpRaw) || 0,
          localOutputBonus: Number(outRaw) || 0,
          localEmployeeBonus: normalizeEmployeeBonusPct(empRaw),
          locked: lockedRaw === "1",
        });
      }
    } else if (params.get("importBuildings")) {
      let idx = 0;
      for (const rawKey of params.get("importBuildings").split(",").map((s) => s.trim()).filter(Boolean)) {
        const building = buildingByKey?.get(rawKey);
        if (!building) continue;
        idx += 1;
        entries.push({
          id: `planner_${rawKey}_${idx}`,
          buildingKey: rawKey,
          level: 1,
          methodKeys: defaultMethodsForBuilding(building, productionMethodGroupByKey, productionMethodByKey),
          localThroughput: 0,
          localOutputBonus: 0,
          localEmployeeBonus: 0,
          locked: false,
        });
      }
    }

    const selectedStateKeys = (params.get("st") || "")
      .split(",")
      .map((s) => s.trim())
      .filter((k) => k && (!stateRegionByKey || stateRegionByKey.has(k)));

    const priceOffsets = {};
    for (const part of (params.get("pr") || "").split(",")) {
      const idx = part.indexOf(":");
      if (idx <= 0) continue;
      const gk = part.slice(0, idx).trim();
      const pct = Number(part.slice(idx + 1));
      if (!gk || !Number.isFinite(pct) || (goodByKey && !goodByKey.has(gk))) continue;
      priceOffsets[gk] = Math.round(clamp(pct, -75, 75));
    }

    const producerOverrides = {};
    for (const part of (params.get("sr") || "").split(",")) {
      const idx = part.indexOf(":");
      if (idx <= 0) continue;
      const gk = part.slice(0, idx).trim();
      const routeVal = part.slice(idx + 1).trim();
      if (!gk || !routeVal) continue;
      if (goodByKey && !goodByKey.has(gk)) continue;
      const atIdx = routeVal.indexOf("@");
      const baseBuildingKey = (atIdx >= 0 ? routeVal.slice(0, atIdx) : routeVal).trim();
      const pmPart = atIdx >= 0 ? routeVal.slice(atIdx + 1).trim() : "";
      if (!baseBuildingKey || (buildingByKey && !buildingByKey.has(baseBuildingKey))) continue;
      if (pmPart && pmPart !== "default" && productionMethodByKey && !productionMethodByKey.has(pmPart)) continue;
      producerOverrides[gk] = routeVal;
    }

    const importedCompanyKeys = (params.get("fromCompany") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const importedCountryTag = String(params.get("fromCountry") || "").trim();
    const importedCompanyExtensions = {};
    for (const part of (params.get("fromExt") || "").split(",")) {
      const idx = part.indexOf(":");
      if (idx <= 0) continue;
      const ck = part.slice(0, idx).trim();
      const exts = part.slice(idx + 1).split("+").map((s) => s.trim()).filter((k) => k && (!buildingByKey || buildingByKey.has(k)));
      if (ck && exts.length) importedCompanyExtensions[ck] = exts;
    }
    const rawEra = String(params.get("era") || "").trim();
    const techEraPreset = ["1", "2", "3", "4", "5"].includes(rawEra) ? rawEra : "";
    const rawAuto = String(params.get("auto") || "keep").trim();
    const automationPreset = rawAuto === "off" || rawAuto === "era" ? rawAuto : "keep";
    const activeDecrees = [...new Set(
      (params.get("dec") || "").split(",").map((s) => s.trim()).filter((id) => Boolean(THROUGHPUT_DECREES[id])),
    )];
    const decreeTier = Number(params.get("decTier")) === 25 ? 25 : 20;
    const companyThroughputConfigs = [];
    const seenCt = new Set();
    for (const part of (params.get("ct") || "").split(",")) {
      if (!part.trim()) continue;
      const segs = part.split(":");
      const ck = (segs[0] || "").trim();
      if (!ck || seenCt.has(ck)) continue;
      seenCt.add(ck);
      const rawPctPart = (segs[1] || "").trim();
      const atIdx = rawPctPart.indexOf("@");
      const rawPct = atIdx >= 0 ? rawPctPart.slice(0, atIdx).trim() : rawPctPart;
      const ownershipPct = atIdx >= 0 ? Math.round(clamp(Number(rawPctPart.slice(atIdx + 1)) || 0, 0, 100)) : 100;
      const useAutoBonus = rawPct === "" || rawPct === "auto";
      const bonusPct = useAutoBonus ? null : clamp(Number(rawPct) || 0, -90, 500);
      const selectedExtensions = (segs[2] || "")
        .split("+")
        .map((s) => s.trim())
        .filter((k) => k && (!buildingByKey || buildingByKey.has(k)));
      companyThroughputConfigs.push({ companyKey: ck, useAutoBonus, bonusPct, ownershipPct, selectedExtensions });
    }
    const companyProsperityKeys = [...new Set(
      (params.get("cp") || "").split(",").map((s) => s.trim()).filter(Boolean),
    )];
    const activePrinciples = [...new Set(
      (params.get("pb") || "").split(",").map((s) => s.trim()).filter((id) => Boolean(POWER_BLOC_PRINCIPLES[id])),
    )].slice(0, MAX_POWER_BLOC_PRINCIPLES);
    const rawRank = String(params.get("cr") || "great_power").trim();
    const countryRank = COUNTRY_RANK_PRESETS[rawRank] ? rawRank : "great_power";
    const prestigeRank = params.has("prk")
      ? Math.round(clamp(Number(params.get("prk")) || 1, 1, 500))
      : COUNTRY_RANK_PRESETS[countryRank].defaultPrestigeRank;
    const rawStt = String(params.get("stt") || "").trim();
    const applyStateTraitsMode = rawStt === "1" ? "on" : (rawStt === "0" ? "off" : "auto");
    const activeTechnologyKeys = [...new Set(
      (params.get("tech") || "").split(",").map((s) => s.trim()).filter((tk) => Boolean(tk) && (!technologyByKey || technologyByKey.has(tk))),
    )];

    return {
      entries,
      globalThroughput: Number(params.get("gt") || 0) || 0,
      globalOutputBonus: Number(params.get("go") || 0) || 0,
      globalEmployeeBonus: normalizeEmployeeBonusPct(params.get("ge")),
      economyOfScaleCap: params.has("eos") ? (Number(params.get("eos")) || 0) : 20,
      selectedStateKeys,
      priceOffsets,
      avgWeeklyWage: Math.max(0, Number(params.get("wg") || 0) || 0),
      producerOverrides,
      importedCompanyKeys,
      importedCountryTag,
      importedCompanyExtensions,
      techEraPreset,
      automationPreset,
      activeDecrees,
      decreeTier,
      companyThroughputConfigs,
      companyProsperityKeys,
      activePrinciples,
      countryRank,
      prestigeRank,
      applyStateTraitsMode,
      includeAutoSubsistence: params.get("sub") === "1",
      activeTechnologyKeys,
    };
  }

  function computeScenarioDiff(baseMetrics, targetMetrics) {
    if (!baseMetrics || !targetMetrics) return null;
    const diffNum = (a, b) => (Number.isFinite(a) && Number.isFinite(b) ? roundTo(b - a, 4) : null);
    const baseGdpPerLevel = baseMetrics.level > 0 ? baseMetrics.annualGdp / baseMetrics.level : 0;
    const targetGdpPerLevel = targetMetrics.level > 0 ? targetMetrics.annualGdp / targetMetrics.level : 0;

    const allGoods = new Set([
      ...(baseMetrics.inputs ? baseMetrics.inputs.keys() : []),
      ...(baseMetrics.outputs ? baseMetrics.outputs.keys() : []),
      ...(targetMetrics.inputs ? targetMetrics.inputs.keys() : []),
      ...(targetMetrics.outputs ? targetMetrics.outputs.keys() : []),
    ]);
    const goodsDelta = [];
    for (const goodKey of allGoods) {
      const baseInput = baseMetrics.inputs?.get(goodKey) || 0;
      const baseOutput = baseMetrics.outputs?.get(goodKey) || 0;
      const targetInput = targetMetrics.inputs?.get(goodKey) || 0;
      const targetOutput = targetMetrics.outputs?.get(goodKey) || 0;
      const baseNet = baseOutput - baseInput;
      const targetNet = targetOutput - targetInput;
      goodsDelta.push({
        goodKey,
        baseInput: roundTo(baseInput, 2),
        targetInput: roundTo(targetInput, 2),
        deltaInput: roundTo(targetInput - baseInput, 2),
        baseOutput: roundTo(baseOutput, 2),
        targetOutput: roundTo(targetOutput, 2),
        deltaOutput: roundTo(targetOutput - baseOutput, 2),
        baseNet: roundTo(baseNet, 2),
        targetNet: roundTo(targetNet, 2),
        deltaNet: roundTo(targetNet - baseNet, 2),
      });
    }
    goodsDelta.sort((a, b) => Math.abs(b.deltaNet) - Math.abs(a.deltaNet) || a.goodKey.localeCompare(b.goodKey));

    const allPops = new Set([
      ...(baseMetrics.employment ? baseMetrics.employment.keys() : []),
      ...(targetMetrics.employment ? targetMetrics.employment.keys() : []),
    ]);
    const employmentDelta = [];
    for (const popKey of allPops) {
      const baseCount = baseMetrics.employment?.get(popKey) || 0;
      const targetCount = targetMetrics.employment?.get(popKey) || 0;
      employmentDelta.push({
        popKey,
        baseCount: roundTo(baseCount, 1),
        targetCount: roundTo(targetCount, 1),
        deltaCount: roundTo(targetCount - baseCount, 1),
      });
    }
    employmentDelta.sort((a, b) => Math.abs(b.deltaCount) - Math.abs(a.deltaCount) || a.popKey.localeCompare(b.popKey));

    return {
      productivity: diffNum(baseMetrics.productivity, targetMetrics.productivity),
      gdpPer100Construction: diffNum(baseMetrics.gdpPer100Construction, targetMetrics.gdpPer100Construction),
      annualGdp: diffNum(baseMetrics.annualGdp, targetMetrics.annualGdp),
      annualGdpPerLevel: diffNum(baseGdpPerLevel, targetGdpPerLevel),
      weeklyOutputValue: diffNum(baseMetrics.weeklyOutputValue, targetMetrics.weeklyOutputValue),
      weeklyInputValue: diffNum(baseMetrics.weeklyInputValue, targetMetrics.weeklyInputValue),
      weeklyNetValue: diffNum(baseMetrics.weeklyNetValue, targetMetrics.weeklyNetValue),
      estimatedWeeklyProfit: diffNum(baseMetrics.estimatedWeeklyProfit, targetMetrics.estimatedWeeklyProfit),
      totalEmployment: diffNum(baseMetrics.totalEmployment, targetMetrics.totalEmployment),
      constructionPoints: diffNum(baseMetrics.constructionPoints, targetMetrics.constructionPoints),
      infrastructureUsage: diffNum(baseMetrics.infrastructureUsage, targetMetrics.infrastructureUsage),
      totalThroughputBonus: diffNum(baseMetrics.totalThroughputBonus, targetMetrics.totalThroughputBonus),
      totalEmployeeBonus: diffNum(baseMetrics.totalEmployeeBonus, targetMetrics.totalEmployeeBonus),
      goodsDelta,
      employmentDelta,
    };
  }

  function computeGoodPriceThresholds({ baseArgs, targetArgs = null, goodKey }) {
    if (!baseArgs || !baseArgs.building || !goodKey) return null;
    const evalAt = (args, pct) => {
      const nextOffsets = { ...(args.priceOffsets || {}), [goodKey]: pct };
      return computeBuildingMetrics({ ...args, priceOffsets: nextOffsets });
    };
    const solveZero = (v0, v10) => {
      if (!Number.isFinite(v0) || !Number.isFinite(v10)) return null;
      const slope = (v10 - v0) / 10;
      if (Math.abs(slope) < 1e-7) return null;
      const root = -v0 / slope;
      if (!Number.isFinite(root)) return null;
      return {
        pct: roundTo(root, 1),
        inRange: root >= -75 && root <= 75,
        slopePerPct: roundTo(slope, 4),
      };
    };

    const b0 = evalAt(baseArgs, 0);
    const b10 = evalAt(baseArgs, 10);
    const useProfit = Number(baseArgs.avgWeeklyWage || 0) > 0;
    const baseNet0 = useProfit ? b0.estimatedWeeklyProfit : b0.weeklyNetValue;
    const baseNet10 = useProfit ? b10.estimatedWeeklyProfit : b10.weeklyNetValue;
    const baseBreakEven = solveZero(baseNet0, baseNet10);

    let crossoverProductivity = null;
    let crossoverGdpPer100Cp = null;
    let crossoverNetValue = null;
    if (targetArgs && targetArgs.building) {
      const t0 = evalAt(targetArgs, 0);
      const t10 = evalAt(targetArgs, 10);
      if (Number.isFinite(b0.productivity) && Number.isFinite(t0.productivity)) {
        crossoverProductivity = solveZero(t0.productivity - b0.productivity, t10.productivity - b10.productivity);
      }
      const bGdp0 = b0.constructionPoints > 0 ? (b0.weeklyNetValue * 52 / b0.constructionPoints) * 100 : null;
      const bGdp10 = b10.constructionPoints > 0 ? (b10.weeklyNetValue * 52 / b10.constructionPoints) * 100 : null;
      const tGdp0 = t0.constructionPoints > 0 ? (t0.weeklyNetValue * 52 / t0.constructionPoints) * 100 : null;
      const tGdp10 = t10.constructionPoints > 0 ? (t10.weeklyNetValue * 52 / t10.constructionPoints) * 100 : null;
      if (Number.isFinite(bGdp0) && Number.isFinite(tGdp0)) {
        crossoverGdpPer100Cp = solveZero(tGdp0 - bGdp0, tGdp10 - bGdp10);
      }
      const tNet0 = useProfit ? t0.estimatedWeeklyProfit : t0.weeklyNetValue;
      const tNet10 = useProfit ? t10.estimatedWeeklyProfit : t10.weeklyNetValue;
      crossoverNetValue = solveZero(tNet0 - baseNet0, tNet10 - baseNet10);
    }

    return {
      goodKey,
      useProfit,
      baseBreakEven,
      crossoverProductivity,
      crossoverGdpPer100Cp,
      crossoverNetValue,
    };
  }

  function computeDualGoodPriceGrid({
    baseArgs,
    targetArgs = null,
    rowGoodKey,
    colGoodKey,
    steps = [-50, -25, 0, 25, 50],
  }) {
    if (!baseArgs || !baseArgs.building || !rowGoodKey || !colGoodKey || rowGoodKey === colGoodKey) return null;
    const useProfit = Number(baseArgs.avgWeeklyWage || 0) > 0;
    const hasTarget = Boolean(targetArgs && targetArgs.building);
    const gridSteps = Array.isArray(steps) && steps.length ? steps : [-50, -25, 0, 25, 50];
    const evalArgs = (args, rPct, cPct) => {
      const nextOffsets = { ...(args.priceOffsets || {}), [rowGoodKey]: rPct, [colGoodKey]: cPct };
      return computeBuildingMetrics({ ...args, priceOffsets: nextOffsets });
    };
    const rows = gridSteps.map((rowPct) => {
      const cells = gridSteps.map((colPct) => {
        const b = evalArgs(baseArgs, rowPct, colPct);
        if (!hasTarget) {
          const useProd = Number.isFinite(b.productivity) && !useProfit;
          const val = useProfit ? b.estimatedWeeklyProfit : (Number.isFinite(b.productivity) ? b.productivity : b.weeklyNetValue);
          const eps = useProd ? 0.05 : 1;
          const winner = Number.isFinite(val) ? (val > eps ? "pos" : (val < -eps ? "neg" : "tie")) : "tie";
          return {
            rowPct,
            colPct,
            metric: useProfit ? "profit" : (useProd ? "productivity" : "net"),
            value: Number.isFinite(val) ? roundTo(val, 2) : null,
            delta: null,
            winner,
          };
        }
        const t = evalArgs(targetArgs, rowPct, colPct);
        const useProd = Number.isFinite(b.productivity) && Number.isFinite(t.productivity);
        const bv = useProd ? b.productivity : (useProfit ? b.estimatedWeeklyProfit : b.weeklyNetValue);
        const tv = useProd ? t.productivity : (useProfit ? t.estimatedWeeklyProfit : t.weeklyNetValue);
        const delta = Number.isFinite(bv) && Number.isFinite(tv) ? roundTo(tv - bv, 2) : null;
        const eps = useProd ? 0.05 : 1;
        let winner = "tie";
        if (Number.isFinite(delta)) {
          if (delta > eps) winner = "target";
          else if (delta < -eps) winner = "base";
        }
        return {
          rowPct,
          colPct,
          metric: useProd ? "productivity" : (useProfit ? "profit" : "net"),
          baseValue: Number.isFinite(bv) ? roundTo(bv, 2) : null,
          targetValue: Number.isFinite(tv) ? roundTo(tv, 2) : null,
          delta,
          winner,
        };
      });
      return { rowPct, cells };
    });
    return {
      rowGoodKey,
      colGoodKey,
      steps: gridSteps,
      hasTarget,
      useProfit,
      rows,
    };
  }

  function encodeOutputCalcStateToQuery(calcState, {
    buildingByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
  } = {}) {
    const params = new URLSearchParams();
    if (!calcState) return params;
    const scenarios = (calcState.scenarios || []).slice(0, 4);
    const encodedScenarios = scenarios
      .filter((s) => s && s.buildingKey)
      .map((s) => {
        const building = buildingByKey?.get(s.buildingKey);
        const defaults = building
          ? defaultMethodsForBuilding(building, productionMethodGroupByKey, productionMethodByKey)
          : [];
        const normalized = building
          ? normalizeMethodKeysForBuilding(building, s.methodKeys, productionMethodGroupByKey)
          : (s.methodKeys || []);
        const changedPms = normalized.filter((mk, i) => mk !== defaults[i]);
        const lvl = Math.max(1, Math.round(Number(s.level) || 1));
        const eos = Number.isFinite(Number(s.economyOfScaleCap)) ? Number(s.economyOfScaleCap) : 20;
        const ltp = Number(s.localThroughput || 0) || 0;
        const lout = Number(s.localOutputBonus || 0) || 0;
        const lemp = normalizeEmployeeBonusPct(s.localEmployeeBonus);
        const decs = (s.activeDecrees || []).join("+");
        const st = s.selectedStateKey || "";
        const ct = s.companyKey
          ? `${s.companyKey}:${s.companyUseAutoBonus === false ? (Number(s.companyBonusPct) || 0) : "auto"}@${Math.round(clamp(Number(s.companyOwnershipPct ?? 100), 0, 100))}`
          : "";
        const cp = (s.companyProsperityKeys || []).join("+");
        const techs = (s.activeTechnologyKeys || []).join("+");
        const gob = Object.entries(s.goodOutputBonuses || {})
          .filter(([gk, v]) => gk && Number.isFinite(Number(v)) && Number(v) !== 0)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([gk, v]) => `${gk}:${roundTo(clamp(Number(v), -90, 500), 1)}`)
          .join("+");
        const parts = [
          s.buildingKey,
          String(lvl),
          changedPms.join("+"),
          String(ltp),
          String(eos),
          decs,
          st,
          ct,
          cp,
          lout !== 0 ? String(lout) : "",
          gob,
          lemp !== 0 ? String(lemp) : "",
          techs,
        ];
        while (parts.length > 2 && parts[parts.length - 1] === "") parts.pop();
        return parts.join("~");
      });
    if (encodedScenarios.length) params.set("s", encodedScenarios.join("|"));

    const priceParts = Object.entries(calcState.priceOffsets || {})
      .filter(([, v]) => Number.isFinite(Number(v)) && Math.round(Number(v)) !== 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([gk, v]) => `${gk}:${Math.round(clamp(Number(v), -75, 75))}`);
    if (priceParts.length) params.set("pr", priceParts.join(","));

    if (Number(calcState.globalThroughput || 0) !== 0) {
      params.set("gt", String(roundTo(Number(calcState.globalThroughput), 1)));
    }
    if (Number(calcState.globalOutputBonus || 0) !== 0) {
      params.set("go", String(roundTo(Number(calcState.globalOutputBonus), 1)));
    }
    const gemp = normalizeEmployeeBonusPct(calcState.globalEmployeeBonus);
    if (gemp !== 0) {
      params.set("ge", String(gemp));
    }
    if (Number(calcState.avgWeeklyWage || 0) > 0) {
      params.set("wg", String(roundTo(Number(calcState.avgWeeklyWage), 2)));
    }
    if (Number(calcState.decreeTier) === 25) params.set("decTier", "25");
    if (calcState.countryRank && calcState.countryRank !== "great_power") params.set("cr", calcState.countryRank);
    const defaultRankPrk = COUNTRY_RANK_PRESETS[calcState.countryRank || "great_power"]?.defaultPrestigeRank ?? 1;
    if (Number.isFinite(Number(calcState.prestigeRank)) && Number(calcState.prestigeRank) !== defaultRankPrk) {
      params.set("prk", String(Math.round(clamp(Number(calcState.prestigeRank), 1, 500))));
    }
    if ((calcState.activePrinciples || []).length) {
      params.set("pb", calcState.activePrinciples.slice(0, MAX_POWER_BLOC_PRINCIPLES).join(","));
    }
    if (Number(calcState.baselineIndex || 0) > 0) {
      params.set("base", String(Math.min(3, Math.max(0, Math.round(Number(calcState.baselineIndex))))));
    }
    if (Number(calcState.activeIndex || 0) > 0) {
      params.set("focus", String(Math.min(3, Math.max(0, Math.round(Number(calcState.activeIndex))))));
    }
    return params;
  }

  function decodeOutputCalcQuery(query, {
    buildingByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    stateRegionByKey,
    technologyByKey,
  } = {}) {
    const params = query instanceof URLSearchParams ? query : new URLSearchParams(String(query || ""));
    const scenarios = [];
    const rawS = params.get("s") || "";
    if (rawS) {
      let seq = 0;
      for (const seg of rawS.split("|").slice(0, 4)) {
        const parts = seg.split("~");
        const bKey = (parts[0] || "").trim();
        if (!bKey || (buildingByKey && !buildingByKey.has(bKey))) continue;
        const building = buildingByKey?.get(bKey);
        const level = Math.max(1, Math.min(9999, Math.round(Number(parts[1]) || 1)));
        const defaults = building
          ? defaultMethodsForBuilding(building, productionMethodGroupByKey, productionMethodByKey)
          : [];
        const methodKeys = defaults.slice();
        const pmStr = (parts[2] || "").trim();
        if (pmStr && building) {
          const groupKeys = building.production_method_group_keys || [];
          for (const mk of pmStr.split("+").map((x) => x.trim()).filter(Boolean)) {
            const gIdx = groupKeys.findIndex((gk) => (productionMethodGroupByKey?.get(gk)?.production_method_keys || []).includes(mk));
            if (gIdx >= 0) methodKeys[gIdx] = mk;
          }
        }
        const localThroughput = Number(parts[3] || 0) || 0;
        const economyOfScaleCap = parts[4] !== undefined && parts[4] !== "" ? (Number(parts[4]) || 0) : 20;
        const activeDecrees = [...new Set(
          (parts[5] || "").split("+").map((x) => x.trim()).filter((id) => Boolean(THROUGHPUT_DECREES[id])),
        )];
        const rawSt = (parts[6] || "").trim();
        const selectedStateKey = rawSt && (!stateRegionByKey || stateRegionByKey.has(rawSt)) ? rawSt : "";
        let companyKey = "";
        let companyUseAutoBonus = true;
        let companyBonusPct = null;
        let companyOwnershipPct = 100;
        const rawCt = (parts[7] || "").trim();
        if (rawCt) {
          const ctSegs = rawCt.split(":");
          companyKey = (ctSegs[0] || "").trim();
          const pctPart = (ctSegs[1] || "").trim();
          const atIdx = pctPart.indexOf("@");
          const rawPct = atIdx >= 0 ? pctPart.slice(0, atIdx).trim() : pctPart;
          companyOwnershipPct = atIdx >= 0 ? Math.round(clamp(Number(pctPart.slice(atIdx + 1)) || 0, 0, 100)) : 100;
          companyUseAutoBonus = rawPct === "" || rawPct === "auto";
          companyBonusPct = companyUseAutoBonus ? null : clamp(Number(rawPct) || 0, -90, 500);
        }
        const companyProsperityKeys = [...new Set(
          (parts[8] || "").split("+").map((x) => x.trim()).filter(Boolean),
        )];
        const localOutputBonus = Number(parts[9] || 0) || 0;
        const goodOutputBonuses = {};
        for (const token of (parts[10] || "").split("+")) {
          const colonIdx = token.indexOf(":");
          if (colonIdx <= 0) continue;
          const gk = token.slice(0, colonIdx).trim();
          const pct = Number(token.slice(colonIdx + 1));
          if (!gk || !Number.isFinite(pct) || pct === 0 || (goodByKey && !goodByKey.has(gk))) continue;
          goodOutputBonuses[gk] = roundTo(clamp(pct, -90, 500), 1);
        }
        const localEmployeeBonus = parts[11] !== undefined && parts[11] !== ""
          ? normalizeEmployeeBonusPct(parts[11])
          : 0;
        const activeTechnologyKeys = [...new Set(
          (parts[12] || "").split("+").map((x) => x.trim()).filter((tk) => Boolean(tk) && (!technologyByKey || technologyByKey.has(tk))),
        )];
        seq += 1;
        scenarios.push({
          id: `out_${seq}`,
          buildingKey: bKey,
          level,
          methodKeys,
          localThroughput,
          localOutputBonus,
          localEmployeeBonus,
          goodOutputBonuses,
          economyOfScaleCap,
          activeDecrees,
          selectedStateKey,
          companyKey,
          companyUseAutoBonus,
          companyBonusPct,
          companyOwnershipPct,
          companyProsperityKeys,
          activeTechnologyKeys,
        });
      }
    } else if (params.get("b")) {
      const bKey = params.get("b").trim();
      if (bKey && (!buildingByKey || buildingByKey.has(bKey))) {
        const building = buildingByKey?.get(bKey);
        const defaults = building
          ? defaultMethodsForBuilding(building, productionMethodGroupByKey, productionMethodByKey)
          : [];
        const methodKeys = defaults.slice();
        const pmStr = (params.get("pm") || "").trim();
        if (pmStr && building) {
          const groupKeys = building.production_method_group_keys || [];
          for (const mk of pmStr.split(",").map((x) => x.trim()).filter(Boolean)) {
            const gIdx = groupKeys.findIndex((gk) => (productionMethodGroupByKey?.get(gk)?.production_method_keys || []).includes(mk));
            if (gIdx >= 0) methodKeys[gIdx] = mk;
          }
        }
        scenarios.push({
          id: "out_1",
          buildingKey: bKey,
          level: Math.max(1, Math.min(9999, Math.round(Number(params.get("lvl")) || 1))),
          methodKeys,
          localThroughput: 0,
          localOutputBonus: 0,
          localEmployeeBonus: 0,
          goodOutputBonuses: {},
          economyOfScaleCap: 20,
          activeDecrees: [],
          selectedStateKey: "",
          companyKey: "",
          companyUseAutoBonus: true,
          companyBonusPct: null,
          companyOwnershipPct: 100,
          companyProsperityKeys: [],
          activeTechnologyKeys: [],
        });
      }
    }

    const priceOffsets = {};
    for (const part of (params.get("pr") || "").split(",")) {
      const idx = part.indexOf(":");
      if (idx <= 0) continue;
      const gk = part.slice(0, idx).trim();
      const pct = Number(part.slice(idx + 1));
      if (!gk || !Number.isFinite(pct) || (goodByKey && !goodByKey.has(gk))) continue;
      priceOffsets[gk] = Math.round(clamp(pct, -75, 75));
    }

    const rawRank = String(params.get("cr") || "great_power").trim();
    const countryRank = COUNTRY_RANK_PRESETS[rawRank] ? rawRank : "great_power";
    const prestigeRank = params.has("prk")
      ? Math.round(clamp(Number(params.get("prk")) || 1, 1, 500))
      : COUNTRY_RANK_PRESETS[countryRank].defaultPrestigeRank;
    const activePrinciples = [...new Set(
      (params.get("pb") || "").split(",").map((x) => x.trim()).filter((id) => Boolean(POWER_BLOC_PRINCIPLES[id])),
    )].slice(0, MAX_POWER_BLOC_PRINCIPLES);

    return {
      scenarios,
      priceOffsets,
      globalThroughput: Number(params.get("gt") || 0) || 0,
      globalOutputBonus: Number(params.get("go") || 0) || 0,
      globalEmployeeBonus: normalizeEmployeeBonusPct(params.get("ge")),
      avgWeeklyWage: Math.max(0, Number(params.get("wg") || 0) || 0),
      decreeTier: Number(params.get("decTier")) === 25 ? 25 : 20,
      countryRank,
      prestigeRank,
      activePrinciples,
      baselineIndex: Math.max(0, Math.round(Number(params.get("base")) || 0)),
      activeIndex: Math.max(0, Math.round(Number(params.get("focus")) || 0)),
    };
  }

  const api = {
    DEFAULT_CONSTRUCTION_COSTS,
    DEFAULT_INFRASTRUCTURE_USAGE_PER_LEVEL,
    ECONOMY_OF_SCALE_GROUPS,
    NO_ECONOMY_OF_SCALE_GROUPS,
    EXCLUDED_PRODUCER_GROUPS,
    EXCLUDED_PLANNER_BUILDING_GROUPS,
    PURE_SUBSISTENCE_GROUPS,
    SUBSISTENCE_BUILDING_GROUPS,
    SPECIAL_BUILDING_GROUPS,
    NON_BALANCED_GOODS,
    COUNTRY_RANK_PRESETS,
    DEFAULT_RANKED_COUNTRY_COUNT,
    MAX_POWER_BLOC_PRINCIPLES,
    POWER_BLOC_PRINCIPLES,
    THROUGHPUT_DECREES,
    HIGH_QUALIFICATION_POPS,
    normalizeEmployeeBonusPct,
    resolveBuildingConstructionCost,
    isExcludedPlannerBuilding,
    isSpecialPlannerBuilding,
    buildingBelongsToGroup,
    collectStateRegionAvailability,
    isBuildingAvailableInStates,
    computeCountryCompanyThroughputPct,
    effectiveEconomyOfScaleCap,
    extractStateTraitThroughputModifiers,
    extractStateTraitGoodOutputModifiers,
    extractStateTraitEmployeeModifiers,
    extractStateTraitInfrastructureAdd,
    extractStateTraitInfrastructureMult,
    extractStateTraitConstructionMult,
    extractStateTraitInfraAndConstructionModifiers,
    buildingUsesArableLand,
    resolveBuildingInfrastructureUsagePerLevel,
    extractCompanyProsperityThroughputModifiers,
    extractTechnologyEmployeeModifiers,
    computeExtraThroughputForBuilding,
    computeExtraEmployeeMultForBuilding,
    buildingSupportsEconomyOfScale,
    computeEconomyOfScaleBonus,
    parseTechEraNumber,
    buildingMaxTechEra,
    isEventLockedMethod,
    isPrincipleLockedMethod,
    classifyProductionMethodGroup,
    defaultMethodsForBuilding,
    applyTechEraPresetToEntry,
    normalizeMethodKeysForBuilding,
    combineProductionMethods,
    effectiveGoodPrice,
    computeBuildingMetrics,
    computePlanSummary,
    buildGoodProducerCatalog,
    solveLinearSystem,
    solveLeontiefUpstream,
    applyAdditionsToEntries,
    computeSingleGoodTopUp,
    computeRailwayLevelsForInfraDeficit,
    evaluateStateConstraints,
    computeAutoSubsistenceEntries,
    computeAutoSubsistenceSummary,
    encodePlannerStateToQuery,
    decodePlannerQuery,
    computeScenarioDiff,
    computeGoodPriceThresholds,
    computeDualGoodPriceGrid,
    encodeOutputCalcStateToQuery,
    decodeOutputCalcQuery,
  };

  globalScope.ECONOMY_CALC = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
