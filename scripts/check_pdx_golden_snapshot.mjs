// Golden snapshot recorder & zero-byte-diff verifier for site/app/paradox-script-interpreter.js
// Covers all 5 live site boards wired to the interpreter (zh-Hans + en):
//   1. Companies (1.15.1 + 1.15.2 + 1.15.3 + VC)
//   2. Parties (game/VC common/parties/*.txt + site data-parties.js)
//   3. Law Amendments (Trigger conditions + AI weight + on_activate/on_deactivate Effects)
//   4. Historical Characters & Character Traits (usage/inline/on_created + trait conditions & weights)
//   5. Military (mobilization options possible_raw + shipTypes is_obsolete_raw / is_very_obsolete_raw)
//
// Usage:
//   node scripts/check_pdx_golden_snapshot.mjs --record [--snapshot <file>]
//   node scripts/check_pdx_golden_snapshot.mjs --verify [--snapshot <file>]
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mainRepoRoot = fs.existsSync(path.resolve(root, "../../site/versions/1.15.3"))
  ? path.resolve(root, "../..")
  : root;
const gameRoot = process.env.VIC3_GAME_ROOT || "D:/SteamLibrary/steamapps/common/Victoria 3/game";
const vcRoot = process.env.VICTORIAN_CENTURY_MOD_ROOT || "D:/SteamLibrary/steamapps/workshop/content/529340/3219394272";

const DEFAULT_SNAPSHOT_PATH = process.env.PDX_GOLDEN_SNAPSHOT_PATH || "output/pdx-v3-golden-snapshot.json";

function parseArgs(argv) {
  let mode = "verify";
  let snapshotPath = DEFAULT_SNAPSHOT_PATH;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--record") mode = "record";
    else if (arg === "--verify") mode = "verify";
    else if (arg === "--snapshot" && argv[i + 1]) {
      snapshotPath = path.resolve(argv[i + 1]);
      i += 1;
    }
  }
  return { mode, snapshotPath };
}

function sha256(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function createInterpreterSandbox() {
  const sandbox = {
    window: {},
    console,
    localeRuntime: { current: "zh-Hans" },
    t: (k, fb) => (typeof fb === "string" ? fb : k),
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, "site/app/paradox-script-localization.js"), "utf8"), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, "site/app/paradox-script-modifier-icons.js"), "utf8"), ctx);
  sandbox.PDX_SCRIPT_LOC = sandbox.window.PDX_SCRIPT_LOC;
  sandbox.PDX_MODIFIER_ICONS = sandbox.window.PDX_MODIFIER_ICONS;
  sandbox.PDX_JOURNAL_ICONS = sandbox.window.PDX_JOURNAL_ICONS;
  vm.runInContext(
    fs.readFileSync(path.join(root, "site/app/paradox-script-interpreter.js"), "utf8"),
    ctx,
    { filename: path.join(root, "site/app/paradox-script-interpreter.js") },
  );
  return ctx;
}

function loadChunk(filePath) {
  const w = {};
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), { window: w });
  return w.VIC3_DATA_CHUNK || {};
}

function resolveExistingFiles(candidates) {
  return candidates.filter(([, p]) => fs.existsSync(p));
}

function collectCorpusEntries(ctx) {
  const entries = {};
  const counts = {
    companies: 0,
    partiesRaw: 0,
    partiesChunk: 0,
    lawAmendments: 0,
    characters: 0,
    characterTraits: 0,
    military: 0,
  };

  const companySources = resolveExistingFiles([
    ["v1.15.1", path.join(root, "site/versions/1.15.1/data-companies.js")],
    ["v1.15.2", path.join(mainRepoRoot, "site/versions/1.15.2/data-companies.js")],
    ["v1.15.3", path.join(mainRepoRoot, "site/versions/1.15.3/data-companies.js")],
    ["vc", path.join(mainRepoRoot, "Victorian Century Database/data-companies.js")],
  ]);
  const companyChunks = companySources.map(([tag, file]) => [tag, loadChunk(file).companies || []]);

  const partyRawFiles = [];
  for (const [setTag, base] of [["vanilla", gameRoot], ["vc", vcRoot]]) {
    const dir = path.join(base, "common", "parties");
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".txt")).sort()) {
        partyRawFiles.push([setTag, f, fs.readFileSync(path.join(dir, f), "utf8")]);
      }
    }
  }

  const partyChunkSources = resolveExistingFiles([
    ["v1.15.3", path.join(mainRepoRoot, "site/versions/1.15.3/data-parties.js")],
    ["vc", path.join(mainRepoRoot, "site/vc/data-parties.js")],
  ]).map(([tag, file]) => [tag, loadChunk(file).parties || []]);

  const lawSources = resolveExistingFiles([
    ["v1.15.3", path.join(mainRepoRoot, "site/versions/1.15.3/data-laws.js")],
    ["vc", path.join(mainRepoRoot, "site/vc/data-laws.js")],
  ]).map(([tag, file]) => [tag, loadChunk(file).lawAmendments || []]);

  const characterSources = resolveExistingFiles([
    ["v1.15.3", path.join(mainRepoRoot, "site/versions/1.15.3/data-characters.js")],
    ["vc", path.join(mainRepoRoot, "site/vc/data-characters.js")],
  ]).map(([tag, file]) => {
    const chunk = loadChunk(file);
    return [tag, chunk.characters || [], chunk.characterTraits || []];
  });

  const militarySources = resolveExistingFiles([
    ["v1.15.3", path.join(mainRepoRoot, "site/versions/1.15.3/data-military.js")],
    ["vc", path.join(mainRepoRoot, "site/vc/data-military.js")],
  ]).map(([tag, file]) => {
    const chunk = loadChunk(file);
    return [tag, chunk.mobilizationOptions || [], chunk.shipTypes || []];
  });

  const record = (id, html) => {
    assert.equal(typeof html, "string", `Expected string HTML for ${id}`);
    assert.doesNotMatch(html, /undefined|\[object Object\]/, `Corrupted token in ${id}`);
    entries[id] = html;
  };

  for (const lang of ["zh-Hans", "en"]) {
    ctx.localeRuntime.current = lang;

    // 1. Companies
    for (const [setTag, companies] of companyChunks) {
      for (const company of companies) {
        for (const field of ["possible_raw", "potential_raw", "attainable_raw", "prestige_goods_trigger_raw"]) {
          const raw = company[field];
          if (!raw || !String(raw).trim()) continue;
          record(`company/${setTag}/${company.key}/${field}/${lang}`, ctx.interpretParadoxScriptHtml(raw, company));
        }
        record(`companyCard/${setTag}/${company.key}/${lang}`, ctx.renderCompanyConditionInterpreterHtml(company));
        if (lang === "zh-Hans") counts.companies += 1;
      }
    }

    // 2a. Raw party files
    for (const [setTag, fileName, content] of partyRawFiles) {
      const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/);
      const top = ctx.parseParadoxScript(content);
      for (const party of top) {
        if (lang === "zh-Hans") counts.partiesRaw += 1;
        for (const sec of party.children || []) {
          if (!["name", "valid_for_country", "available_for_interest_group", "join_weight"].includes(sec.key)) continue;
          const raw = lines.slice(sec.line - 1, sec.endLine).join("\n");
          const id = `partyRaw/${setTag}/${fileName}/${party.key}/${sec.key}/${lang}`;
          if (sec.key === "join_weight") {
            record(id, ctx.renderParadoxWeightBlockHtml({ title: "join_weight", raw, scope: "ig", key: "join-weight" }));
          } else if (sec.key === "name") {
            record(id, ctx.renderParadoxNameVariantsHtml({ title: "name", raw, scope: "country" }));
          } else {
            const scope = sec.key === "valid_for_country" ? "country" : "ig";
            record(id, ctx.renderParadoxConditionCardHtml({
              sections: [{ key: sec.key, title: sec.key, raw, scope, unwrap: sec.key }],
              scope,
            }));
          }
        }
      }
    }

    // 2b. Site data-parties.js chunks
    for (const [setTag, parties] of partyChunkSources) {
      for (const party of parties) {
        if (lang === "zh-Hans") counts.partiesChunk += 1;
        if (party.join_weight?.raw) {
          record(
            `partyChunk/${setTag}/${party.key}/join_weight/${lang}`,
            ctx.renderParadoxWeightBlockHtml({ title: "weight", raw: party.join_weight.raw, scope: "ig", key: "join-weight" }),
          );
        }
        (party.name_variants || []).forEach((variant, idx) => {
          if (variant.trigger?.raw) {
            record(
              `partyChunk/${setTag}/${party.key}/variant_${idx}_${variant.key}/${lang}`,
              ctx.renderParadoxConditionCardHtml({
                sections: [{ key: `trigger-${idx}`, title: "condition", raw: variant.trigger.raw, scope: "country" }],
                scope: "country",
              }),
            );
          }
        });
      }
    }

    // 3. Law Amendments (Conditions + AI weight + Activation/Deactivation Effects)
    for (const [setTag, amendments] of lawSources) {
      for (const amendment of amendments) {
        if (lang === "zh-Hans") counts.lawAmendments += 1;
        record(
          `lawAmendment/${setTag}/${amendment.key}/conditions/${lang}`,
          ctx.renderLawAmendmentConditionInterpreterHtml(amendment),
        );
        record(
          `lawAmendment/${setTag}/${amendment.key}/effects/${lang}`,
          ctx.renderLawAmendmentEffectsInterpreterHtml(amendment),
        );
      }
    }

    // 4. Characters & Character Traits
    for (const [setTag, characters, traits] of characterSources) {
      for (const ch of characters) {
        let hasScript = false;
        (ch.usage_blocks || []).forEach((ub, idx) => {
          const sections = [];
          if (ub.country_trigger_raw) sections.push({ key: `${ub.kind}_country`, title: "国家条件", raw: ub.country_trigger_raw, scope: "country" });
          if (ub.interest_group_trigger_raw) sections.push({ key: `${ub.kind}_ig`, title: "集团条件", raw: ub.interest_group_trigger_raw, scope: "interest_group" });
          if (ub.company_trigger_raw) sections.push({ key: `${ub.kind}_company`, title: "公司条件", raw: ub.company_trigger_raw, scope: "company" });
          if (!sections.length && ub.raw) sections.push({ key: ub.kind, title: "出现条件", raw: ub.raw, scope: "country" });
          if (sections.length) {
            hasScript = true;
            record(`character/${setTag}/${ch.key}/usage_${idx}/${lang}`, ctx.renderParadoxConditionCardHtml({ sections, scope: "country" }));
          }
        });
        const extraSections = [];
        if (ch.inline_trigger_raw) extraSections.push({ key: "inline_trigger", title: "触发条件", raw: ch.inline_trigger_raw, scope: "country" });
        if (ch.on_created_raw) extraSections.push({ key: "on_created", title: "创建效果", raw: ch.on_created_raw, scope: "character" });
        if (extraSections.length) {
          hasScript = true;
          record(`character/${setTag}/${ch.key}/extra/${lang}`, ctx.renderParadoxConditionCardHtml({ sections: extraSections, scope: "country" }));
        }
        if (hasScript && lang === "zh-Hans") counts.characters += 1;
      }

      for (const trait of traits) {
        let hasScript = false;
        if (trait.possible_raw) {
          hasScript = true;
          record(
            `characterTrait/${setTag}/${trait.key}/possible/${lang}`,
            ctx.renderParadoxConditionCardHtml({
              sections: [{ key: "possible", title: "获取条件", raw: trait.possible_raw, scope: "character" }],
              scope: "character",
            }),
          );
        }
        if (trait.weight_raw && String(trait.weight_raw).trim().startsWith("{")) {
          hasScript = true;
          record(
            `characterTrait/${setTag}/${trait.key}/weight/${lang}`,
            ctx.renderParadoxWeightBlockHtml({
              title: "生成权重",
              raw: `join_weight = ${trait.weight_raw}`,
              scope: "character",
              key: "weight",
            }),
          );
        }
        if (hasScript && lang === "zh-Hans") counts.characterTraits += 1;
      }
    }

    // 5. Military (Mobilization Options & Ship Types)
    for (const [setTag, mobOptions, shipTypes] of militarySources) {
      for (const opt of mobOptions) {
        if (String(opt.possible_raw || "").trim()) {
          if (lang === "zh-Hans") counts.military += 1;
          record(
            `military/${setTag}/mob_${opt.key}/possible/${lang}`,
            ctx.renderParadoxConditionCardHtml({
              sections: [{ key: "possible", title: "可用条件", raw: opt.possible_raw }],
              scope: "country",
              extraClass: "pdx-card-wide-label",
            }),
          );
        }
      }
      for (const ship of shipTypes) {
        const secs = [];
        if (String(ship.is_obsolete_raw || "").trim()) secs.push({ key: "is_obsolete", title: "过时条件", raw: ship.is_obsolete_raw });
        if (String(ship.is_very_obsolete_raw || "").trim()) secs.push({ key: "is_very_obsolete", title: "严重过时条件", raw: ship.is_very_obsolete_raw });
        if (secs.length) {
          if (lang === "zh-Hans") counts.military += 1;
          record(
            `military/${setTag}/ship_${ship.key}/obsolete/${lang}`,
            ctx.renderParadoxConditionCardHtml({
              sections: secs,
              scope: "country",
              extraClass: "pdx-card-wide-label",
            }),
          );
        }
      }
    }
  }

  // Verify top-level public functions exposed on sandbox context (required by build_wiki.mjs & check scripts)
  const requiredGlobals = [
    "parseParadoxScript",
    "pdxAnalyzeScript",
    "pdxCollectUnused",
    "pdxMarkAll",
    "pdxIsZh",
    "pdxAllTrivial",
    "pdxFormattedSource",
    "pdxTranslateStatements",
    "renderPdxConditionNodesHtml",
    "interpretParadoxScriptHtml",
    "renderParadoxConditionCardHtml",
    "renderCompanyConditionInterpreterHtml",
    "renderLawAmendmentConditionInterpreterHtml",
    "renderLawAmendmentEffectsInterpreterHtml",
    "renderParadoxWeightPlainHtml",
    "renderParadoxWeightBlockHtml",
    "renderParadoxNameVariantsHtml",
  ];
  for (const fnName of requiredGlobals) {
    assert.equal(typeof ctx[fnName], "function", `Missing top-level sandbox function ctx.${fnName}`);
  }

  const keys = Object.keys(entries).sort();
  const canonicalJson = JSON.stringify(Object.fromEntries(keys.map((k) => [k, entries[k]])));
  return {
    totalEntries: keys.length,
    digest: sha256(canonicalJson),
    counts,
    entries,
  };
}

const { mode, snapshotPath } = parseArgs(process.argv.slice(2));
const ctx = createInterpreterSandbox();
const current = collectCorpusEntries(ctx);

if (mode === "record") {
  fs.mkdirSync(path.dirname(snapshotPath), { recursive: true });
  fs.writeFileSync(
    snapshotPath,
    JSON.stringify(
      {
        recordedAt: new Date().toISOString(),
        totalEntries: current.totalEntries,
        digest: current.digest,
        counts: current.counts,
        entries: current.entries,
      },
      null,
      2,
    ),
    "utf8",
  );
  console.log(`Recorded golden snapshot: ${current.totalEntries} HTML renders across 5 boards`);
  console.log(`Counts:`, current.counts);
  console.log(`SHA-256: ${current.digest}`);
  console.log(`Saved to: ${snapshotPath}`);
} else {
  if (!fs.existsSync(snapshotPath)) {
    console.error(`Golden snapshot file not found: ${snapshotPath}\nRun with --record first.`);
    process.exit(1);
  }
  const baseline = JSON.parse(fs.readFileSync(snapshotPath, "utf8"));
  const baseKeys = Object.keys(baseline.entries);
  const currKeys = Object.keys(current.entries);

  const diffs = [];
  const baseSet = new Set(baseKeys);
  const currSet = new Set(currKeys);
  for (const k of baseKeys) {
    if (!currSet.has(k)) diffs.push(`MISSING key: ${k}`);
  }
  for (const k of currKeys) {
    if (!baseSet.has(k)) diffs.push(`EXTRA key: ${k}`);
  }
  for (const k of baseKeys) {
    if (!currSet.has(k)) continue;
    const a = baseline.entries[k];
    const b = current.entries[k];
    if (a !== b) {
      let pos = 0;
      const limit = Math.min(a.length, b.length);
      while (pos < limit && a[pos] === b[pos]) pos += 1;
      diffs.push(
        `DIFF in ${k} at char ${pos} (len ${a.length} -> ${b.length}):\n` +
        `  expected: ${JSON.stringify(a.slice(Math.max(0, pos - 40), pos + 80))}\n` +
        `  actual  : ${JSON.stringify(b.slice(Math.max(0, pos - 40), pos + 80))}`,
      );
    }
  }

  if (diffs.length || baseline.digest !== current.digest) {
    console.error(`GOLDEN SNAPSHOT MISMATCH (${diffs.length} diffs, digest ${baseline.digest} -> ${current.digest}):`);
    console.error(diffs.slice(0, 20).join("\n"));
    process.exit(1);
  }

  console.log(`Golden snapshot verified: ${current.totalEntries} HTML renders match 100% (0 bytes diff).`);
  console.log(`Counts:`, current.counts);
  console.log(`SHA-256: ${current.digest}`);
}
