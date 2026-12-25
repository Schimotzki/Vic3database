import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = process.cwd();

function readGlobal(file, key) {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, file), "utf8"), ctx, { filename: file });
  return ctx.window[key];
}

function assertClose(actual, expected, msg, eps = 1e-6) {
  assert(Math.abs(actual - expected) <= eps, `${msg}: expected ${expected}, got ${actual}`);
}

function checkDataAndLocales(siteDir, { mode, minModifiers }) {
  const idx = readGlobal(`${siteDir}/data-index.js`, "VIC3_DATA_INDEX");
  assert(idx?.chunks?.pops, `${mode} data-index must register chunks.pops`);
  assert.deepEqual(Array.from(idx.chunks.pops.keys || []), ["popsData"], `${mode} pops chunk keys`);

  const chunk = readGlobal(`${siteDir}/data-pops.js`, "VIC3_DATA_CHUNK");
  const popsData = chunk?.popsData;
  assert(popsData, `${mode} data-pops must define popsData`);
  assert.equal(popsData.defines?.QUALIFICATIONS_UPDATE_FACTOR, 0.0003, `${mode} update factor`);
  assert.equal(popsData.defines?.QUALIFICATIONS_NUM_MONTHS_AT_START, 60, `${mode} start months`);
  assert.equal(popsData.acceptanceStatuses?.length, 5, `${mode} 5 acceptance statuses`);
  assert(popsData.socialHierarchies?.british_indian_caste_system?.classes?.length === 5, `${mode} socialHierarchies must contain caste classes`);
  assert(popsData.socialHierarchies?.edo_system?.classes?.length === 6, `${mode} socialHierarchies must contain edo classes`);
  assert.equal(popsData.popTypes?.length, 15, `${mode} must contain all 15 pop types`);
  for (const pop of popsData.popTypes) {
    assert(pop.rule_summary?.zh?.threshold && pop.rule_summary?.en?.threshold, `${mode} ${pop.key} must include auto-extracted rule_summary`);
  }
  const staticMods = popsData.modifiers.filter((m) => m.category === "static_modifier");
  if (mode === "vanilla") {
    assert.equal(staticMods.length, 9, "vanilla must contain all 9 static qualification modifiers");
    for (const sm of staticMods) {
      assert(sm.icon && fs.existsSync(path.join(root, "site", sm.icon)), `vanilla static_modifier ${sm.key} must have existing icon: ${sm.icon}`);
      assert(sm.route && sm.sources?.length >= 1, `vanilla static_modifier ${sm.key} must link to trigger sources`);
    }
  }
  assert.equal(popsData.popTypes.filter((p) => p.has_qualifications).length, 11, `${mode} must contain 11 gated pop types`);
  assert.equal(popsData.popTypes.filter((p) => p.can_always_hire).length, 4, `${mode} must contain 4 always-hire pop types`);
  assert(popsData.modifiers?.length >= minModifiers, `${mode} modifiers count (${popsData.modifiers?.length}) < ${minModifiers}`);

  for (const pop of popsData.popTypes) {
    assert(fs.existsSync(path.join(root, "site", pop.icon)), `${mode} missing pop icon: ${pop.icon}`);
    if (pop.has_qualifications) assert(pop.qualifications_raw.length > 20, `${mode} ${pop.key} missing qualifications_raw`);
  }
  for (const mod of popsData.modifiers) {
    if (mod.icon) assert(fs.existsSync(path.join(root, "site", mod.icon)), `${mode} missing mod icon: ${mod.icon}`);
  }
  if (mode === "vc") {
    assert(popsData.modifiers.some((m) => m.vc_change === "added"), "VC pops modifiers must mark VC added entries");
  }

  for (const locale of ["zh-Hans", "en"]) {
    const locMeta = idx?.locales?.chunks?.[locale]?.pops;
    assert(locMeta?.files?.length === 1, `${mode} ${locale} pops locale entry`);
    const locChunks = readGlobal(`${siteDir}/${locMeta.files[0].path}`, "VIC3_LOCALE_CHUNKS");
    const msgs = locChunks?.[`${locale}:pops:locale-pops`]?.messages;
    assert(msgs, `${mode} ${locale} locale messages missing`);
    for (const pop of popsData.popTypes) {
      assert(msgs[pop.loc.name] && msgs[pop.loc.name] !== pop.key, `${mode} ${locale} pop name missing for ${pop.key}`);
    }
    for (const mod of popsData.modifiers) {
      assert(msgs[mod.loc.name], `${mode} ${locale} modifier source name missing for ${mod.key}`);
    }
  }
  return popsData;
}

function checkCalculatorEngine() {
  const ctx = {
    window: {},
    console,
    URLSearchParams,
    state: { popQualCalc: {}, popQualCalcTargetCount: 1000, popQualCalcSort: "monthly", popQualCalcFocusPop: "" },
    localeRuntime: { current: "zh-Hans", dataMessages: {}, messages: {} },
    siteViewAvailable: () => true,
    t: (k, fb) => (typeof fb === "string" ? fb : k),
    popTypeByKey: new Map(),
    popsData: null,
    lawByKey: new Map(),
    amendmentByKey: new Map(),
    cultureTraitGroupByKey: new Map(),
    laws: [],
    lawAmendments: [],
    cultures: [],
    religions: [],
    entityText: (rec, field, fb) => rec?.key || fb || "",
  };
  ctx.globalThis = ctx;
  // Pure engine module must run standalone without DOM or UI bindings
  vm.runInNewContext(fs.readFileSync(path.join(root, "site/app/pops-calc.js"), "utf8"), ctx);
  const evalFn = ctx.evaluatePopQualifications;
  const evalAccFn = ctx.evaluatePopAcceptance;
  assert.equal(typeof evalFn, "function", "evaluatePopQualifications must be defined");
  assert.equal(typeof evalAccFn, "function", "evaluatePopAcceptance must be defined");

  // 1. Always-hire professions
  for (const k of ["laborers", "peasants", "slaves", "soldiers"]) {
    const res = evalFn(k, { workforce: 10000, literacy: 50, wealth: 20 });
    assert.equal(res.canAlwaysHire, true);
    assert.equal(res.monthlyChange, null);
  }

  // 2. Academics: lit=50%, wealth=10, clerks favored x5 -> ((0.5-0.2)*20 + 10/10) * 5 = (6 + 1) * 5 = 35 -> * 0.0003 * 10000 = 105
  const acadClerks = evalFn("academics", { sourcePop: "clerks", workforce: 10000, literacy: 50, wealth: 10, culturalAcceptance: 80 });
  assertClose(acadClerks.potential, 35, "academics from clerks potential");
  assertClose(acadClerks.monthlyChange, 105, "academics from clerks monthly");

  // 3. Academics insufficient literacy decay (-1 -> -3/mo) & serfdom (0)
  const acadDecay = evalFn("academics", { sourcePop: "laborers", workforce: 10000, literacy: 20, wealth: 10 });
  assertClose(acadDecay.potential, -1, "academics decay at 20% literacy");
  assertClose(acadDecay.monthlyChange, -3, "academics decay monthly");
  const acadSerf = evalFn("academics", { sourcePop: "peasants", workforce: 10000, literacy: 50, wealth: 10, isSerfdomPeasant: true });
  assert.equal(acadSerf.potential, 0, "academics under serfdom");

  // 4. Aristocrats piecewise wealth formula: wealth=25, lit=50%, farmers x5 -> ((11/20 + 1) * 0.75) * 5 = 1.55 * 0.75 * 5 = 5.8125
  const aristo = evalFn("aristocrats", { sourcePop: "farmers", workforce: 10000, literacy: 50, wealth: 25, culturalAcceptance: 80 });
  assertClose(aristo.potential, 5.8125, "aristocrats piecewise wealth + farmers favored");

  // 5. Bureaucrats acceptance tiers: popAcceptance=80 -> x2; culturalAcceptance=40 & religiousScore=20 -> popAcceptance=60 -> x1.5 & cultural disc x0.1
  const bureauFull = evalFn("bureaucrats", { sourcePop: "clerks", workforce: 10000, literacy: 50, culturalAcceptance: 80, religiousAcceptance: "high" });
  assertClose(bureauFull.potential, 60, "bureaucrats (0.3*20)*2*5 = 60");
  const bureauDisc = evalFn("bureaucrats", { sourcePop: "laborers", workforce: 10000, literacy: 50, culturalAcceptance: 40, religiousAcceptance: "high" });
  assertClose(bureauDisc.potential, 6 * 1.5 * 0.1, "bureaucrats popAcceptance=60 x1.5 & cultural disc x0.1");

  // 6. Clergymen penalties stacked: lit=50% -> 6; rel=low(10) -> x0.2; totalSep -> x0.5; serf -> x0.1; atheist -> x0.1
  const clergy = evalFn("clergymen", {
    sourcePop: "peasants",
    workforce: 10000,
    literacy: 50,
    religiousAcceptance: "low",
    totalSeparation: true,
    isSerfdomPeasant: true,
    isAtheist: true,
  });
  assertClose(clergy.potential, 6 * 0.2 * 0.5 * 0.1 * 0.1, "clergymen stacked penalties");

  // 7. Officers: soldiers allowed even at low cultural acceptance, deployedWar x5; warriorCaste blocks lower strata
  const offSoldier = evalFn("officers", { sourcePop: "soldiers", workforce: 10000, literacy: 30, culturalAcceptance: 20, deployedWar: true });
  assertClose(offSoldier.potential, 5, "officers from deployed soldiers at lit=30%");
  const offWarriorBlocked = evalFn("officers", { sourcePop: "soldiers", workforce: 10000, literacy: 50, culturalAcceptance: 80, warriorCaste: true });
  assert.equal(offWarriorBlocked.potential, 0, "warrior caste blocks non-upper strata");

  // 8. State multiplier +25% applies to positive growth, not decay
  const engBoost = evalFn("engineers", { sourcePop: "machinists", workforce: 10000, literacy: 40, wealth: 20, stateMultPct: 25 });
  assertClose(engBoost.monthlyChange, 10000 * 0.0003 * ((0.2 * 10 + 1) * 5) * 1.25, "engineers +25% state mult");
  const engDecay = evalFn("engineers", { sourcePop: "machinists", workforce: 10000, literacy: 10, wealth: 20, stateMultPct: 25 });
  assertClose(engDecay.monthlyChange, 10000 * 0.0003 * (-2), "engineers decay ignores positive +25% mult");

  // 9. Acceptance calculation rules: Subjecthood + Homeland + Colonial Affairs + Homestead + Religious Restrictions
  const subj = evalAccFn({
    acceptanceMode: "relations",
    citizenshipLaw: "law_subjecthood",
    churchLaw: "law_state_religion",
    acceptanceBonusIds: ["law_no_colonial_affairs"],
    isPrimaryCulture: false,
    heritageMatch: "same",
    languageMatch: "same",
    traditionMatch: "shared",
    isHomeland: true,
    religionMatch: "state",
  });
  // Cultural: same heritage(20) + same lang(20) + shared trad(25) + homeland(30 + 10) = 105 -> clamped 100
  // Combined: 105 + state religion(25) = 130 -> clamped 100
  assert.equal(subj.culturalRaw, 105, "subjecthood cultural raw");
  assert.equal(subj.culturalScore, 100, "subjecthood cultural clamped");
  assert.equal(subj.religiousRaw, 25, "state religion bonus");
  assert.equal(subj.combinedAcceptance, 100, "subjecthood combined clamped");

  const natNoMatch = evalAccFn({
    acceptanceMode: "relations",
    citizenshipLaw: "law_national_supremacy",
    churchLaw: "law_state_religion",
    acceptanceBonusIds: ["amendment_homestead_acts", "amendment_migration_religious_restrictions"],
    isPrimaryCulture: false,
    heritageMatch: "none",
    languageMatch: "none",
    traditionMatch: "none",
    isHomeland: false,
    religionMatch: "none",
  });
  // Cultural: (-10 -5 homestead) + (-5) = -20 -> culturalScore 0; Religious: -25 -5 = -30; combined = 0
  assert.equal(natNoMatch.culturalRaw, -20, "national supremacy no match raw with homestead");
  assert.equal(natNoMatch.culturalScore, 0, "national supremacy cultural score clamped to 0");
  assert.equal(natNoMatch.religiousRaw, -30, "state religion + migration restrictions");
  assert.equal(natNoMatch.combinedAcceptance, 0, "combined clamped to 0");

  // 10. Entity comparison mode + VC laws/amendments loaded directly from chunk data
  const vcLawsChunk = readGlobal("site/vc/data-laws.js", "VIC3_DATA_CHUNK");
  const vcCulturesChunk = readGlobal("site/versions/1.15.3/data-cultures.js", "VIC3_DATA_CHUNK");
  const vcReligionsChunk = readGlobal("site/versions/1.15.3/data-religions.js", "VIC3_DATA_CHUNK");
  const panEval = evalAccFn(
    {
      acceptanceMode: "entities",
      citizenshipLaw: "law_pan_islamism",
      churchLaw: "law_freedom_of_conscience",
      acceptanceBonusIds: ["amendment_american_first_amendment"],
      primaryCultureKeys: ["north_german"],
      popCultureKey: "polish",
      stateReligionKey: "protestant",
      popReligionKey: "catholic",
      isHomeland: false,
    },
    {
      laws: vcLawsChunk.laws || [],
      lawAmendments: vcLawsChunk.lawAmendments || [],
      cultures: vcCulturesChunk.cultures || [],
      religions: vcReligionsChunk.religions || [],
    },
  );
  // north_german vs polish: shared heritage_group_european (10 in pan_islamism), no shared lang (-10), no trad (0) => culturalRaw = 0
  // protestant vs catholic: shared religious trait Christian (+15 freedom_of_conscience +10 first_amendment = 25; +50 pan_islamism shared religious trait = 75)
  assert.equal(panEval.entityMatch?.heritageMatch, "group", "north_german and polish share European heritage group");
  assert.equal(panEval.entityMatch?.religionMatch, "trait", "protestant and catholic share religious trait");
  assert.equal(panEval.culturalRaw, 0, "pan_islamism European cultural raw");
  assert.equal(panEval.religiousRaw, 75, "pan_islamism + freedom + first amendment shared religious score");
  assert.equal(panEval.combinedAcceptance, 75, "pan_islamism combined acceptance");
  // Multi-primary culture picks best-matching primary culture
  const multiPrimary = evalAccFn(
    {
      acceptanceMode: "entities",
      citizenshipLaw: "law_national_supremacy",
      churchLaw: "law_freedom_of_conscience",
      primaryCultureKeys: ["north_german", "han"],
      popCultureKey: "manchu",
      stateReligionKey: "mahayana",
      popReligionKey: "mahayana",
      isHomeland: false,
    },
    {
      cultures: vcCulturesChunk.cultures || [],
      religions: vcReligionsChunk.religions || [],
    },
  );
  assert.equal(multiPrimary.entityMatch?.bestPrimaryCultureKey, "han", "multi-primary cultures must pick best-matching primary culture (han for manchu)");

  // 11. Citizenship acceptance status qualification multiplier + social hierarchy + stacked modifiers
  const vanillaPopsChunk = readGlobal("site/versions/1.15.3/data-pops.js", "VIC3_DATA_CHUNK").popsData;
  const violentAcad = evalFn(
    "academics",
    {
      sourcePop: "clerks",
      workforce: 10000,
      literacy: 50,
      wealth: 10,
      acceptanceMode: "relations",
      citizenshipLaw: "law_ethnostate",
      churchLaw: "law_total_separation",
      isPrimaryCulture: false,
      heritageMatch: "none",
      languageMatch: "none",
      religionMatch: "none",
    },
    vanillaPopsChunk.defines,
    vanillaPopsChunk,
  );
  // Ethnostate(-10)+TotalSep(+15)=5 Violent Hostility -> cultural<60 (x0.1) AND law_ethnostate violent_hostility_mult = -50%
  // potential = (6+1)*5*0.1 = 3.5; modFactor = 0.5 -> monthly = 10000*0.0003*3.5*0.5 = 5.25
  assertClose(violentAcad.monthlyChange, 5.25, "ethnostate violent hostility applies -50% qualification growth mult");

  // Hindu Caste enforced blocks cross-caste promotions (-100% -> 0), Tides of Change adds +1
  const casteCrossBlocked = evalFn(
    "aristocrats", // kshatriyas
    {
      sourcePop: "farmers", // vaishyas
      workforce: 10000,
      literacy: 50,
      wealth: 25,
      socialHierarchyLaw: "law_hindu_caste_enforced",
    },
    vanillaPopsChunk.defines,
    vanillaPopsChunk,
  );
  assert.equal(casteCrossBlocked.monthlyChange, 0, "enforced caste law blocks cross-caste aristocrats promotion");

  const stackedEng = evalFn(
    "engineers",
    {
      sourcePop: "machinists",
      workforce: 10000,
      literacy: 40,
      wealth: 20,
      activeModifierIds: ["decree:decree_promote_social_mobility", "production_method:pm_philosophy_department"],
    },
    vanillaPopsChunk.defines,
    vanillaPopsChunk,
  );
  // (0.2*10 + 1)*5 = 15; stacked +25% + +15% = +40% -> 10000*0.0003*15*1.4 = 63
  assertClose(stackedEng.monthlyChange, 63, "stacked decree (+25%) + philosophy department (+15%) applies +40%");

  // 12. Source-pop guardrails + VC acceptance-status amendment stacking + URL roundtrip
  const nonPeasantSerf = evalFn("academics", {
    sourcePop: "clerks",
    workforce: 10000,
    literacy: 50,
    wealth: 10,
    culturalAcceptance: 80,
    isSerfdomPeasant: true,
  });
  assertClose(nonPeasantSerf.monthlyChange, 105, "isSerfdomPeasant must not block non-peasant source clerks");

  const vcPopsChunk = readGlobal("site/vc/data-pops.js", "VIC3_DATA_CHUNK").popsData;
  const tifayifuEval = evalFn(
    "academics",
    {
      sourcePop: "clerks",
      workforce: 10000,
      literacy: 50,
      wealth: 10,
      acceptanceMode: "relations",
      citizenshipLaw: "law_national_supremacy",
      churchLaw: "law_freedom_of_conscience",
      isPrimaryCulture: false,
      heritageMatch: "same",
      languageMatch: "group",
      religionMatch: "state",
      isHomeland: false,
      activeModifierIds: ["amendment:amendment_tifayifu_act"],
    },
    vcPopsChunk.defines,
    vcPopsChunk,
  );
  // Cultural = 20(heritage) + 15(group lang) = 35 (<60 -> x0.1); Religious = +25 (state) => combined = 60 (second_rate_citizen)
  // tifayifu gives +50% to second_rate_citizen -> 10000*0.0003*3.5*1.5 = 15.75
  assertClose(tifayifuEval.monthlyChange, 15.75, "VC amendment_tifayifu_act adds +50% for second-rate citizens");

  const sampleCalc = {
    ...ctx.popDefaultCalcState(),
    sourcePop: "clerks",
    literacy: 65,
    acceptanceMode: "entities",
    citizenshipLaw: "law_cultural_exclusion",
    primaryCultureKeys: ["han", "manchu"],
    primaryCultureKey: "han",
    popCultureKey: "korean",
    stateReligionKey: "mahayana",
    popReligionKey: "confucian",
    activeModifierIds: ["decree:decree_promote_social_mobility"],
    socialHierarchyLaw: "law_hindu_caste_codified",
  };
  const serialized = ctx.serializePopCalcToRoute(sampleCalc, 2500, "strata", "academics");
  assert(serialized.includes("/qualifications/calculator?"), "serializePopCalcToRoute emits query params for non-default state");
  const parsedParams = new URLSearchParams(serialized.split("?")[1] || "");
  ctx.applyPopCalcFromQuery(parsedParams);
  assert.equal(ctx.state.popQualCalc.sourcePop, "clerks");
  assert.equal(ctx.state.popQualCalc.literacy, 65);
  assert.equal(ctx.state.popQualCalc.acceptanceMode, "entities");
  assert.deepStrictEqual([...ctx.state.popQualCalc.primaryCultureKeys], ["han", "manchu"]);
  assert.equal(ctx.state.popQualCalc.socialHierarchyLaw, "law_hindu_caste_codified");
  assert.equal(ctx.state.popQualCalcTargetCount, 2500);
  assert.equal(ctx.state.popQualCalcSort, "strata");
  assert.equal(ctx.state.popQualCalcFocusPop, "academics");

  // 13. Social hierarchy classAdd must not corrupt decay states, and negative classAdd clamps active growth at 0
  const classAddTestPops = {
    ...vanillaPopsChunk,
    modifiers: [
      {
        id: "test:kshatriyas_pos",
        key: "test_kshatriyas_pos",
        category: "static_modifier",
        modifiers: [{ key: "country_kshatriyas_qualification_growth_add", value: 1 }],
      },
      {
        id: "test:kshatriyas_neg",
        key: "test_kshatriyas_neg",
        category: "static_modifier",
        modifiers: [{ key: "country_kshatriyas_qualification_growth_add", value: -1 }],
      },
      {
        id: "test:kshatriyas_huge_neg",
        key: "test_kshatriyas_huge_neg",
        category: "static_modifier",
        modifiers: [{ key: "country_kshatriyas_qualification_growth_add", value: -100 }],
      },
    ],
  };
  const engDecayPosClassAdd = evalFn(
    "engineers",
    { sourcePop: "laborers", workforce: 10000, literacy: 10, wealth: 20, activeModifierIds: ["test:kshatriyas_pos"] },
    vanillaPopsChunk.defines,
    classAddTestPops,
  );
  assert.equal(engDecayPosClassAdd.status, "decay", "decay status preserved when classAdd is positive");
  assert.equal(engDecayPosClassAdd.potential, -2, "positive classAdd must not override decay potential");
  assert.equal(engDecayPosClassAdd.factors.some((f) => f.labelKey === "class_qual_add"), false, "decay must not record class_qual_add");

  const engDecayNegClassAdd = evalFn(
    "engineers",
    { sourcePop: "laborers", workforce: 10000, literacy: 10, wealth: 20, activeModifierIds: ["test:kshatriyas_neg"] },
    vanillaPopsChunk.defines,
    classAddTestPops,
  );
  assert.equal(engDecayNegClassAdd.status, "decay", "decay status preserved when classAdd is negative");
  assert.equal(engDecayNegClassAdd.potential, -2, "negative classAdd must not soften decay potential");

  const engActivePosClassAdd = evalFn(
    "engineers",
    { sourcePop: "laborers", workforce: 10000, literacy: 40, wealth: 20, activeModifierIds: ["test:kshatriyas_pos"] },
    vanillaPopsChunk.defines,
    classAddTestPops,
  );
  assert.equal(engActivePosClassAdd.status, "active");
  assertClose(engActivePosClassAdd.potential, 4, "active engineers (3 + classAdd 1 = 4)");
  assert.equal(engActivePosClassAdd.factors.some((f) => f.labelKey === "class_qual_add"), true, "active growth records class_qual_add");

  const engActiveHugeNegClassAdd = evalFn(
    "engineers",
    { sourcePop: "laborers", workforce: 10000, literacy: 40, wealth: 20, activeModifierIds: ["test:kshatriyas_huge_neg"] },
    vanillaPopsChunk.defines,
    classAddTestPops,
  );
  assert.equal(engActiveHugeNegClassAdd.potential, 0, "negative classAdd clamps active potential at 0 without turning negative");
  assert.equal(engActiveHugeNegClassAdd.monthlyChange, 0, "clamped potential produces 0 monthly change");

  // 14. Officers keep vanilla strict > 60 cultural acceptance boundary
  const officerAt60 = evalFn("officers", { sourcePop: "laborers", workforce: 10000, literacy: 50, culturalAcceptance: 60 });
  assert.equal(officerAt60.status, "blocked_threshold", "officers at acceptance=60 are blocked (> 60 in vanilla officers.txt)");
  assert.equal(officerAt60.potential, 0);
  const officerAt61 = evalFn("officers", { sourcePop: "laborers", workforce: 10000, literacy: 50, culturalAcceptance: 61 });
  assert.equal(officerAt61.status, "active", "officers at acceptance=61 are active");
  assertClose(officerAt61.potential, 3, "officers at acceptance=61, lit=50% have potential 3");
}

function checkInterpreterOnAllPopTypes(popsData) {
  for (const lang of ["zh-Hans", "en"]) {
    const ctx = {
      window: {},
      console,
      localeRuntime: { current: lang },
      t: (k, fb) => (typeof fb === "string" ? fb : k),
      formatContentScript: (s) => s,
      popTypeByKey: new Map(popsData.popTypes.map((p) => [p.key, p])),
      siteViewAvailable: () => true,
      popBoardAvailable: () => true,
      entityText: (e) => e?.key || "",
    };
    ctx.globalThis = ctx;
    vm.runInNewContext(fs.readFileSync(path.join(root, "site/app/paradox-script-localization.js"), "utf8"), ctx);
    ctx.PDX_SCRIPT_LOC = ctx.window.PDX_SCRIPT_LOC;
    vm.runInNewContext(fs.readFileSync(path.join(root, "site/app/paradox-script-interpreter.js"), "utf8"), ctx);

    for (const pop of popsData.popTypes.filter((p) => p.has_qualifications)) {
      const html = ctx.renderPopQualificationsInterpreterHtml(pop);
      assert(html.includes("pdx-card") && html.includes("pdx-weight"), `${lang} ${pop.key} must render W2 weight interpreter card`);
      const codes = [...html.matchAll(/<code[^>]*>(.*?)<\/code>/g)].map((m) => m[1]);
      const macros = [...html.matchAll(/\[[A-Za-z0-9_.'():|]+\]/g)].map((m) => m[0]);
      assert.deepEqual(codes, [], `${lang} ${pop.key} must have 0 raw <code> fallbacks`);
      assert.deepEqual(macros, [], `${lang} ${pop.key} must have 0 leftover [Macro] tags`);
    }
  }
}

function checkFrontendFallbackContract() {
  const popsCalcJs = fs.readFileSync(path.join(root, "site/app/pops-calc.js"), "utf8");
  const popsJs = fs.readFileSync(path.join(root, "site/app/pops.js"), "utf8");
  const popsCss = fs.readFileSync(path.join(root, "site/styles/pops.css"), "utf8");
  assert(popsJs.includes("resolvePopFallbackVersion"), "site/app/pops.js must define resolvePopFallbackVersion");
  assert(!popsJs.includes("versions/1.15.3/data-pops.js") && !popsCalcJs.includes("versions/1.15.3/data-pops.js"), "pops modules must not hardcode versions/1.15.3/data-pops.js");
  assert(popsJs.includes("popCopyTextWithFallback") && popsJs.includes("updatedShareLink"), "site/app/pops.js must provide non-HTTPS clipboard fallback and URL-updated label");
  for (const route of ["/qualifications/professions", "/qualifications/calculator", "/qualifications/modifiers"]) {
    assert(popsCalcJs.includes(route), `site/app/pops-calc.js must register route ${route}`);
  }
  assert(popsCss.includes("--vic-bg-card") && !popsCss.includes("#f4d89d"), "site/styles/pops.css must follow --vic-* palette");
}

const vanillaPops = checkDataAndLocales("site/versions/1.15.3", { mode: "vanilla", minModifiers: 25 });
const vcPops = checkDataAndLocales("site/vc", { mode: "vc", minModifiers: 40 });
checkDataAndLocales("Victorian Century Database", { mode: "vc-standalone", minModifiers: 40 });
checkCalculatorEngine();
checkInterpreterOnAllPopTypes(vanillaPops);
checkInterpreterOnAllPopTypes(vcPops);
checkFrontendFallbackContract();

console.log(JSON.stringify({
  pop_qualifications_contract: "ok",
  vanillaPopTypes: vanillaPops.popTypes.length,
  vanillaModifiers: vanillaPops.modifiers.length,
  vcModifiers: vcPops.modifiers.length,
  vcChanges: vcPops.modifiers.filter((m) => m.vc_change).length,
}, null, 2));
