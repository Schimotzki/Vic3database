// Zero-dependency deterministic bundler for Paradox Script Interpreter v3.
// Concatenates scripts/pdx-interpreter/01..09 ES modules in topological DAG order,
// strips local ESM import/export wrappers safely (comment/string aware), guards against
// duplicate top-level declarations across modules, preserves top-level `function` declarations
// (required by browser <script> globals AND Node `vm.runInNewContext` sandboxes such as build_wiki.mjs),
// and writes CRLF output to site/app/paradox-script-interpreter.js.
//
// Usage:
//   node scripts/build_pdx_interpreter.mjs          # build site/app/paradox-script-interpreter.js
//   node scripts/build_pdx_interpreter.mjs --check  # verify output is up-to-date with modular sources
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { PDX_MODULE_FILES } from "./pdx-interpreter/index.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(root, "scripts", "pdx-interpreter");
const outFile = path.join(root, "site", "app", "paradox-script-interpreter.js");

function toCrlf(text) {
  return text.replace(/\r?\n/g, "\r\n");
}

/**
 * Replace comments and string/template literal payloads with spaces (preserving newlines)
 * so top-level keyword/identifier scanners never misfire on comments like `/* import tariffs *\/`.
 */
export function maskCommentsAndStrings(code) {
  let out = "";
  let i = 0;
  const len = code.length;
  const scanQuoted = (quote) => {
    out += " ";
    i += 1;
    while (i < len) {
      const ch = code[i];
      if (ch === "\\") {
        out += "  ";
        i += 2;
        continue;
      }
      if (ch === quote) {
        out += " ";
        i += 1;
        break;
      }
      out += ch === "\n" ? "\n" : " ";
      i += 1;
    }
  };
  const scanTemplate = () => {
    out += " ";
    i += 1;
    while (i < len) {
      const ch = code[i];
      if (ch === "\\") {
        out += "  ";
        i += 2;
        continue;
      }
      if (ch === "`") {
        out += " ";
        i += 1;
        break;
      }
      if (ch === "$" && code[i + 1] === "{") {
        out += "  ";
        i += 2;
        let depth = 1;
        while (i < len && depth > 0) {
          const c2 = code[i];
          if (c2 === "'" || c2 === '"') {
            scanQuoted(c2);
            continue;
          }
          if (c2 === "`") {
            scanTemplate();
            continue;
          }
          if (c2 === "{") depth += 1;
          else if (c2 === "}") depth -= 1;
          out += c2 === "\n" ? "\n" : (depth === 0 ? " " : c2);
          i += 1;
        }
        continue;
      }
      out += ch === "\n" ? "\n" : " ";
      i += 1;
    }
  };

  let lastSigChar = "";
  const regexPreceders = new Set(["", "(", ",", "=", ":", "[", "!", "&", "|", "?", "{", "}", ";", "+", "-", "*", "%", "<", ">", "~", "^", "\n"]);
  const scanRegexLiteral = () => {
    out += " ";
    i += 1;
    let inCharClass = false;
    while (i < len) {
      const ch = code[i];
      if (ch === "\\") {
        out += "  ";
        i += 2;
        continue;
      }
      if (ch === "[") inCharClass = true;
      else if (ch === "]") inCharClass = false;
      else if (ch === "/" && !inCharClass) {
        out += " ";
        i += 1;
        while (i < len && /[a-z]/i.test(code[i])) {
          out += " ";
          i += 1;
        }
        break;
      }
      if (ch === "\n") break;
      out += " ";
      i += 1;
    }
    lastSigChar = "/";
  };

  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === "/" && next === "/") {
      while (i < len && code[i] !== "\n") {
        out += " ";
        i += 1;
      }
      continue;
    }
    if (ch === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < len && !(code[i] === "*" && code[i + 1] === "/")) {
        out += code[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      if (i < len) {
        out += "  ";
        i += 2;
      }
      continue;
    }
    if (ch === "/" && regexPreceders.has(lastSigChar)) {
      scanRegexLiteral();
      continue;
    }
    if (ch === "'" || ch === '"') {
      scanQuoted(ch);
      lastSigChar = ch;
      continue;
    }
    if (ch === "`") {
      scanTemplate();
      lastSigChar = "`";
      continue;
    }
    if (!/[ \t\r]/.test(ch)) lastSigChar = ch;
    out += ch;
    i += 1;
  }
  return out;
}

export function stripModuleSyntax(source, fileName) {
  let body = source.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  // Bounded relative ESM import matcher: never spans across arbitrary code statements
  body = body.replace(
    /^import\s+(?:(?:\{[^}]*\}|\*\s+as\s+[A-Za-z_$][\w$]*|[A-Za-z_$][\w$]*)\s+from\s+)?["']\.\/[^"'\n]+["'];?[ \t]*\n?/gm,
    "",
  );
  // Strip `export { ... };` blocks
  body = body.replace(/^export\s*\{[^}]*\};?[ \t]*\n?/gm, "");
  // Unwrap inline `export function` / `export const` / `export let` / `export class`
  body = body.replace(/^export\s+(?=(?:async\s+)?function\b|const\b|let\b|class\b)/gm, "");

  // Guard against leftover ESM import/export tokens in real code (ignoring comments & strings)
  const masked = maskCommentsAndStrings(body);
  if (/^\s*(?:import|export)\b/m.test(masked)) {
    throw new Error(`Leftover ESM import/export syntax detected after stripping ${fileName}`);
  }
  return body.trim();
}

export function collectTopLevelSymbols(strippedCode) {
  const masked = maskCommentsAndStrings(strippedCode);
  const symbols = [];
  const declRe = /^(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)\b/gm;
  let match;
  while ((match = declRe.exec(masked)) !== null) {
    symbols.push(match[1]);
  }
  return symbols;
}

export function assertUniqueTopLevelSymbols(moduleEntries) {
  const seen = new Map();
  for (const { fileName, code } of moduleEntries) {
    for (const sym of collectTopLevelSymbols(code)) {
      if (seen.has(sym)) {
        throw new Error(`Duplicate top-level symbol "${sym}" across ${seen.get(sym)} and ${fileName}`);
      }
      seen.set(sym, fileName);
    }
  }
}

export function buildInterpreterBundleText() {
  const banner = [
    "/*",
    " * Paradox (Clausewitz) Script Interpreter v3 — Bundled Classic Script",
    " *",
    " * AUTO-GENERATED by `node scripts/build_pdx_interpreter.mjs` from `scripts/pdx-interpreter/*.mjs`.",
    " * Edit the modular ES source files under `scripts/pdx-interpreter/` and re-run the builder.",
    " *",
    " * Preserves top-level function declarations for both browser `<script>` loading and Node `vm` sandboxes.",
    " */",
  ].join("\n");

  const moduleEntries = PDX_MODULE_FILES.map((fileName) => {
    const fullPath = path.join(srcDir, fileName);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Missing interpreter module: ${fullPath}`);
    }
    const raw = fs.readFileSync(fullPath, "utf8");
    const stripped = stripModuleSyntax(raw, fileName);
    return { fileName, code: stripped };
  });

  assertUniqueTopLevelSymbols(moduleEntries);

  const sections = moduleEntries.map(
    ({ fileName, code }) => `/* ═══════════════════════ Source: scripts/pdx-interpreter/${fileName} ═══════════════════════ */\n\n${code}`,
  );

  const combinedLf = `${banner}\n\n${sections.join("\n\n")}\n`;

  // Syntax & sandbox smoke check via Node vm before touching disk
  const probeCtx = vm.createContext({ window: {}, console });
  probeCtx.globalThis = probeCtx;
  vm.runInContext(combinedLf, probeCtx, { filename: "paradox-script-interpreter.bundle-probe.js" });
  const requiredVmGlobals = [
    "parseParadoxScript",
    "pdxAnalyzeScript",
    "pdxCollectUnused",
    "pdxMarkAll",
    "pdxIsZh",
    "pdxAllTrivial",
    "pdxFormattedSource",
    "renderPdxConditionNodesHtml",
    "renderParadoxConditionCardHtml",
    "renderCompanyConditionInterpreterHtml",
    "renderLawAmendmentConditionInterpreterHtml",
    "renderLawAmendmentEffectsInterpreterHtml",
    "renderParadoxWeightPlainHtml",
    "renderParadoxWeightBlockHtml",
    "renderPopQualificationsInterpreterHtml",
    "renderDecisionInterpreterHtml",
    "renderJournalInterpreterHtml",
    "renderEventInterpreterHtml",
    "renderEventOptionInterpreterHtml",
    "renderParadoxNameVariantsHtml",
  ];
  for (const fn of requiredVmGlobals) {
    if (typeof probeCtx[fn] !== "function") {
      throw new Error(`Bundled output missing required top-level vm function: ${fn}`);
    }
  }

  return toCrlf(combinedLf);
}

const isMain = path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url);
if (isMain) {
  const checkOnly = process.argv.includes("--check");
  const expected = buildInterpreterBundleText();

  if (checkOnly) {
    if (!fs.existsSync(outFile)) {
      console.error(`Missing bundled file: ${outFile}`);
      process.exit(1);
    }
    const actual = fs.readFileSync(outFile, "utf8");
    if (actual !== expected) {
      console.error(`Bundle out of sync: ${outFile} differs from scripts/pdx-interpreter/*.mjs. Run node scripts/build_pdx_interpreter.mjs.`);
      process.exit(1);
    }
    console.log(`build_pdx_interpreter --check: ok (${PDX_MODULE_FILES.length} modules -> ${Buffer.byteLength(expected, "utf8")} bytes)`);
  } else {
    fs.writeFileSync(outFile, expected, "utf8");
    console.log(`Built ${outFile} from ${PDX_MODULE_FILES.length} modules (${Buffer.byteLength(expected, "utf8")} bytes, CRLF).`);
  }
}
