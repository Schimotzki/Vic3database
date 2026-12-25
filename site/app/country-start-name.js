/* ==========================================================================
   Starting-date country display name (dynamic_country_name variants).
   Shared by the map tools (state statistics, ...). Needs globals: byTag,
   byStateRegion, byGeographicRegion, geographicRegionStateRegions, entityText.
   Evaluates each variant's trigger against the 1836 start data and keeps the
   highest-priority (ties: lowest order) variant that is definitely true.
   Atoms that cannot be decided from the exported data evaluate to "unknown"
   and are treated as not satisfied; they are listed in
   window.__startNameDiagnostics for review.
   ========================================================================== */
const countryStartNameCache = new Map();
const COUNTRY_START_DATE_NUM = 18360101;
const COUNTRY_START_NAME_ENSIGN_TAGS = {
  american: ["USA"], british: ["GBR", "ENG"], finnish: ["FIN"], french: ["FRA"], german: ["GER"],
  prussian: ["PRU"], spanish: ["SPA"], mexican: ["MEX"], swedish: ["SWE"], russian: ["RUS"],
};
const COUNTRY_START_NAME_LAW_PARENTS = Object.freeze({
  law_askeri_tax: "law_per_capita_based_taxation",
  law_bakufu: "law_autocracy",
  law_caesaropapism: "law_state_religion",
  law_canton_system: "law_isolationism",
  law_chiefs_distribute_aid: "law_no_social_security",
  law_classical_learning: "law_private_schools",
  law_colonial_administration: "law_monarchy",
  law_crownland_diets: "law_hereditary_bureaucrats",
  law_expanded_latifundias: "law_tenant_farmers",
  law_gram_swaraj: "law_agrarianism",
  law_homesteading: "law_peasant_proprietorship",
  law_imperial_examination: "law_appointed_bureaucrats",
  law_imperial_preference: "law_protectionism",
  law_latifundias: "law_tenant_farmers",
  law_madrasa: "law_religious_schools",
  law_manorialism: "law_serfdom",
  law_millet_system: "law_state_religion",
  law_neo_absolutism: "law_autocracy",
  law_official_nationality: "law_subjecthood",
  law_okhrana: "law_secret_police",
  law_organic_regulation: "law_oligarchy",
  law_pan_islamism: "law_ethnostate",
  law_people_of_the_book: "law_state_religion",
  law_sakoku: "law_isolationism",
  law_scotland_yard: "law_dedicated_police",
  law_shinsengumi: "law_secret_police",
  law_sublime_porte_absolutism: "law_autocracy",
  law_terakoya: "law_private_schools",
  law_third_section: "law_secret_police",
  law_warrior_caste: "law_peasant_levies",
  law_women_in_the_fields: "law_no_womens_rights",
});

function resetCountryStartNameCache() {
  countryStartNameCache.clear();
  if (typeof window !== "undefined" && window.__startNameDiagnostics) {
    window.__startNameDiagnostics = {};
  }
}

function countryStartNamePdxParse(source) {
  const tokens = String(source || "").replace(/#[^\n]*/g, " ").match(/\?=|<=|>=|[{}=<>]|"[^"]*"|[^\s{}=<>?"]+/g) || [];
  let pos = 0;
  const parseBlock = () => {
    const entries = [];
    while (pos < tokens.length && tokens[pos] !== "}") {
      const key = tokens[pos++];
      if (key === "{") { entries.push({ key: "AND", op: "=", value: parseBlock() }); continue; }
      const op = tokens[pos];
      if (!["=", "?=", "<", ">", "<=", ">="].includes(op)) { entries.push({ key, op: "", value: "" }); continue; }
      pos += 1;
      if (tokens[pos] === "{") { pos += 1; entries.push({ key, op, value: parseBlock() }); } else { entries.push({ key, op, value: tokens[pos++] || "" }); }
    }
    pos += 1;
    return entries;
  };
  if (tokens[0] === "{") pos = 1;
  return parseBlock();
}

function countryStartNameTriAnd(values) {
  let unknown = false;
  for (const value of values) { if (value === false) return false; if (value === null) unknown = true; }
  return unknown ? null : true;
}

function countryStartNameTriOr(values) {
  let unknown = false;
  for (const value of values) { if (value === true) return true; if (value === null) unknown = true; }
  return unknown ? null : false;
}

function countryStartNameTriNot(value) { return value === null ? null : !value; }

function countryStartNameStartCountry(tag) {
  const country = byTag.get(tag);
  if (!country) return null;
  const exists = country.existsAtStart === true || country.existsAtStart === "是";
  return exists ? country : null;
}

function countryStartNameOverlordChain(country) {
  const chain = [];
  const seen = new Set();
  let current = country;
  while (current?.startingOverlordTag && !seen.has(current.startingOverlordTag)) {
    seen.add(current.startingOverlordTag);
    const next = countryStartNameStartCountry(current.startingOverlordTag);
    if (!next) break;
    chain.push(next);
    current = next;
  }
  return chain;
}

function countryStartNameLaws(country) {
  return new Set((country?.startingLaws || []).map((law) => law.key));
}

function countryStartNameHasLawOrVariant(laws, targetLawKey) {
  if (!targetLawKey) return false;
  if (laws.has(targetLawKey)) return true;
  for (const lawKey of laws) {
    let current = lawKey;
    const seen = new Set();
    while (current && !seen.has(current)) {
      seen.add(current);
      const parent = (typeof lawByKey !== "undefined" && lawByKey?.get?.(current)?.parent)
        || COUNTRY_START_NAME_LAW_PARENTS[current]
        || "";
      if (!parent) break;
      if (parent === targetLawKey) return true;
      current = parent;
    }
  }
  return false;
}

function countryStartNameCompareGameDate(op, rawDate) {
  const match = /^(\d{1,4})\.(\d{1,2})\.(\d{1,2})$/.exec(String(rawDate || "").trim());
  if (!match) return null;
  const target = Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3]);
  if (!Number.isFinite(target)) return null;
  if (op === "<") return COUNTRY_START_DATE_NUM < target;
  if (op === "<=") return COUNTRY_START_DATE_NUM <= target;
  if (op === ">") return COUNTRY_START_DATE_NUM > target;
  if (op === ">=") return COUNTRY_START_DATE_NUM >= target;
  if (op === "=" || op === "?=") return COUNTRY_START_DATE_NUM === target;
  return null;
}

function countryStartNameYes(value) { return String(value) === "yes"; }

function countryStartNameEvalBlock(entries, scope, unknowns) {
  return countryStartNameTriAnd(entries.map((entry) => countryStartNameEvalEntry(entry, scope, unknowns)));
}

function countryStartNameEvalEntry(entry, scope, unknowns) {
  const { key, op, value } = entry;
  const country = scope.country || null;
  const laws = country ? countryStartNameLaws(country) : new Set();
  const lawName = (text) => String(text || "").replace(/^law_type:/, "");
  const unknown = () => { unknowns.add(key); return null; };
  const wantYes = (result) => (countryStartNameYes(value) ? result : countryStartNameTriNot(result));
  if (Array.isArray(value)) {
    if (key === "AND") return countryStartNameEvalBlock(value, scope, unknowns);
    if (key === "OR") return countryStartNameTriOr(value.map((item) => countryStartNameEvalEntry(item, scope, unknowns)));
    if (key === "NOT") return countryStartNameTriNot(countryStartNameEvalBlock(value, scope, unknowns));
    if (key === "NOR") return countryStartNameTriNot(countryStartNameTriOr(value.map((item) => countryStartNameEvalEntry(item, scope, unknowns))));
    if (key === "scope:actor") return scope.actor ? countryStartNameEvalBlock(value, { ...scope, country: scope.actor, state: null }, unknowns) : false;
    if (/^c:[A-Z0-9]+$/.test(key)) {
      const target = countryStartNameStartCountry(key.slice(2));
      return target ? countryStartNameEvalBlock(value, { ...scope, country: target, state: null }, unknowns) : false;
    }
    if (key === "capital") {
      const capital = country ? byStateRegion.get(country.capital) : null;
      return capital ? countryStartNameEvalBlock(value, { ...scope, state: capital }, unknowns) : false;
    }
    if (key === "any_overlord_or_above") {
      return countryStartNameTriOr((country ? countryStartNameOverlordChain(country) : []).map((overlord) => countryStartNameEvalBlock(value, { ...scope, country: overlord, state: null }, unknowns)));
    }
    if (key === "any_primary_culture") {
      const cultureKeys = (country?.primaryCultures || []).map((item) => item?.key || item);
      return countryStartNameTriOr(cultureKeys.map((cultureKey) => countryStartNameTriAnd(value.map((item) => {
        if (/^cu:/.test(item.key) && item.value === "this") return item.key.slice(3) === cultureKey;
        return unknown();
      }))));
    }
    if (key === "any_scope_state") {
      if (value.some((item) => item.key === "count")) return unknown();
      const rows = (country?.startingStates || []).map((stateKey) => byStateRegion.get(stateKey)).filter(Boolean);
      return countryStartNameTriOr(rows.map((row) => countryStartNameEvalBlock(value, { ...scope, state: row }, unknowns)));
    }
    if (key === "has_diplomatic_pact") {
      const who = value.find((item) => item.key === "who")?.value;
      const type = value.find((item) => item.key === "type")?.value;
      if (who !== "scope:actor" || !scope.actor) return unknown();
      return scope.actor.startingOverlordTag === country?.tag && scope.actor.startingSubjectType === type;
    }
    return unknown();
  }
  switch (key) {
    case "exists":
      if (value === "scope:actor") return Boolean(scope.actor);
      if (value === "capital") return Boolean(country?.capital);
      if (/^c:[A-Z0-9]+$/.test(value)) return Boolean(countryStartNameStartCountry(value.slice(2)));
      return unknown();
    case "has_law": return laws.has(lawName(value));
    case "has_law_or_variant": return countryStartNameHasLawOrVariant(laws, lawName(value));
    case "country_has_monarchy_law": return wantYes(laws.has("law_monarchy") || laws.has("law_social_monarchy"));
    case "country_has_primary_culture": return (country?.primaryCultures || []).some((item) => (item?.key || item) === String(value).replace(/^cu:/, ""));
    case "is_subject": return wantYes(Boolean(country?.startingOverlordTag));
    case "is_subject_of": {
      const tag = String(value).replace(/^c:/, "");
      return Boolean(country && countryStartNameOverlordChain(country).some((item) => item.tag === tag));
    }
    case "is_direct_subject_of": return country?.startingOverlordTag === String(value).replace(/^c:/, "");
    case "is_subject_type": return country?.startingSubjectType === String(value).replace(/^subject_type_/, "");
    case "has_government_type":
      return value === "gov_chartered_company" ? country?.startingSubjectType === "chartered_company" : unknown();
    case "is_country_type": return country ? String(country.countryType || "") === value : unknown();
    case "owns_entire_state_region": {
      const row = byStateRegion.get(value);
      if (!country || !row) return false;
      const owners = row.starting_owners || [];
      return (country.startingStates || []).includes(value) && owners.every((owner) => (owner.tag || owner) === country.tag);
    }
    case "state_region": return scope.state ? `s:${scope.state.key}` === value : unknown();
    case "has_variable": case "has_journal_entry": case "is_diplomatic_play_enemy_of": case "is_insurrectionary": return false;
    case "has_game_rule": return value === "no_subject_flags" ? false : unknown();
    case "game_date": {
      const cmp = countryStartNameCompareGameDate(op, value);
      return cmp === null ? unknown() : cmp;
    }
    case "is_in_geographic_region": {
      const region = typeof byGeographicRegion !== "undefined" ? byGeographicRegion.get(value) : null;
      const holder = scope.state || (country ? byStateRegion.get(country.capital) : null);
      if (!region || !holder || typeof geographicRegionStateRegions !== "function") return unknown();
      return geographicRegionStateRegions(region).some((row) => row?.key === holder.key);
    }
    case "country_is_taikunate": {
      if (!country) return unknown();
      const hasTaikunate = Array.isArray(country.startingAmendments)
        && country.startingAmendments.some((item) => (item?.key || item) === "amendment_taikunate");
      return wantYes(hasTaikunate);
    }
    case "country_has_state_religion": return country?.religion ? String(country.religion) === String(value).replace(/^rel:/, "") : unknown();
    default:
  }
  if (/^c:[A-Z0-9]+$/.test(key) && value === "this") return country?.tag === key.slice(2);
  const direct = /^coa_(monarchy|republic|communist|theocracy|autocracy|oligarchy)_trigger$/.exec(key);
  if (direct) {
    const lawsHere = laws;
    const monarchyHere = lawsHere.has("law_chiefdom") || lawsHere.has("law_monarchy") || lawsHere.has("law_social_monarchy");
    const republicHere = ["law_corporate_state", "law_presidential_republic", "law_parliamentary_republic", "law_council_republic"].some((law) => lawsHere.has(law));
    const map = { monarchy: monarchyHere, republic: republicHere, communist: lawsHere.has("law_council_republic"), theocracy: lawsHere.has("law_theocracy"), autocracy: lawsHere.has("law_autocracy"), oligarchy: republicHere && lawsHere.has("law_oligarchy") };
    return country ? wantYes(map[direct[1]]) : unknown();
  }
  const actorIndependent = () => Boolean(scope.actor) && !scope.actor.startingOverlordTag;
  const coa = /^coa_def_(\w+?)_(?:flag_)?trigger$/.exec(key);
  if (coa) {
    const name = coa[1];
    const actor = scope.actor;
    const lawsOf = actor ? countryStartNameLaws(actor) : new Set();
    const monarchy = lawsOf.has("law_chiefdom") || lawsOf.has("law_monarchy") || lawsOf.has("law_social_monarchy");
    const republic = ["law_corporate_state", "law_presidential_republic", "law_parliamentary_republic", "law_council_republic"].some((law) => lawsOf.has(law));
    let result = null;
    if (name === "independent") result = actorIndependent();
    else if (name === "subject") result = Boolean(actor?.startingOverlordTag);
    else if (name === "monarchy") result = Boolean(actor) && monarchy;
    else if (name === "absolute_monarchy") result = Boolean(actor) && monarchy && lawsOf.has("law_autocracy");
    else if (name === "republic") result = Boolean(actor) && republic;
    else if (name === "communist") result = Boolean(actor) && lawsOf.has("law_council_republic");
    else if (name === "theocracy") result = Boolean(actor) && lawsOf.has("law_theocracy");
    else if (name === "dictatorship") result = Boolean(actor) && republic && (lawsOf.has("law_autocracy") || lawsOf.has("law_single_party_state"));
    else if (name === "oligarchy") result = Boolean(actor) && republic && lawsOf.has("law_oligarchy");
    else if (name === "multicultural") result = Boolean(actor) && lawsOf.has("law_multicultural");
    else if (name === "autocracy") result = Boolean(actor) && lawsOf.has("law_autocracy");
    else if (/_ensign$/.test(name) && COUNTRY_START_NAME_ENSIGN_TAGS[name.replace(/_ensign$/, "")]) {
      const tags = COUNTRY_START_NAME_ENSIGN_TAGS[name.replace(/_ensign$/, "")];
      result = Boolean(actor) && countryStartNameOverlordChain(actor).some((item) => tags.includes(item.tag));
    }
    if (result === null) { unknowns.add(key); return null; }
    return wantYes(result);
  }
  return unknown();
}

function countryStartNameVariant(country) {
  if (!country?.tag) return null;
  if (!(country.existsAtStart === true || country.existsAtStart === "是")) return null;
  if (countryStartNameCache.has(country.tag)) return countryStartNameCache.get(country.tag);
  const diagnostics = (window.__startNameDiagnostics = window.__startNameDiagnostics || {});
  let chosen = null;
  try {
    const candidates = [];
    const unknownAtoms = new Set();
    for (const variant of country.dynamicNameVariants || []) {
      let entries;
      try { entries = countryStartNamePdxParse(variant.trigger_raw); } catch { continue; }
      const atoms = new Set();
      const result = countryStartNameEvalBlock(entries, { actor: country, country: null, state: null }, atoms);
      for (const atom of atoms) unknownAtoms.add(atom);
      candidates.push({ variant, result, priority: Number(variant.priority) || 0, order: Number(variant.order) || 0 });
    }
    const winners = candidates.filter((item) => item.result === true)
      .sort((left, right) => right.priority - left.priority || left.order - right.order);
    chosen = winners[0]?.variant || null;
    if (unknownAtoms.size) diagnostics[country.tag] = { chosen: chosen?.name_key || "", unknownAtoms: [...unknownAtoms] };
  } catch (error) {
    diagnostics[country.tag] = { error: String(error?.message || error) };
  }
  countryStartNameCache.set(country.tag, chosen);
  return chosen;
}

function countryStartName(country, fallbackKey = "") {
  const variant = countryStartNameVariant(country);
  const variantName = variant ? entityText(variant, "name", "") : "";
  if (variantName && variantName !== variant.name_key) return variantName;
  return entityText(country, "name", fallbackKey || country?.tag || "") || country?.tag || "";
}