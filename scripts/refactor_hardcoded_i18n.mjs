/**
 * AST-based codemod that extracts hardcoded bilingual ternaries (`isEn ? "EN" : "中文"`,
 * `locale === "en" ? ... : ...`, template literals with matching interpolations, and
 * redundant bilingual fallbacks inside `t(key, isEn ? "EN" : "中文")`) into the unified
 * 12-locale UI dictionary (`site/locales/ui.<lang>.js`) using `tLocale(locale, key, enFallback, args)`.
 *
 * Usage:
 *   node scripts/refactor_hardcoded_i18n.mjs --dry-run
 *   node scripts/refactor_hardcoded_i18n.mjs
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const require = createRequire(import.meta.url);
const ts = require(path.resolve(repoRoot, "web/node_modules/typescript"));

const DRY_RUN = process.argv.includes("--dry-run");
const SRC_ROOT = path.join(repoRoot, "web/src");
const SKIP_FILES = new Set([
  "core/i18n.ts",
  "core/locales-config.ts",
  "core/router.ts",
  "core/site-manifest.ts",
  "core/pdx-interpreter.ts",
  "core/zh-search-normalize.ts",
  "core/pinyin.ts",
]);

function loadExistingUiLocale(code) {
  const filePath = path.join(repoRoot, "site/locales", `ui.${code}.js`);
  if (!fs.existsSync(filePath)) return {};
  const sandbox = { window: {} };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), sandbox, { filename: filePath });
  return { ...(sandbox.VICDATA_UI_LOCALES?.[code]?.messages || {}) };
}

function walkTsFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      walkTsFiles(full, out);
    } else if (/\.tsx?$/.test(entry.name)) {
      const rel = path.relative(SRC_ROOT, full).replace(/\\/g, "/");
      if (!SKIP_FILES.has(rel)) out.push(full);
    }
  }
  return out.sort();
}

function isPureString(node) {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
}

function isStringOrTemplate(node) {
  return isPureString(node) || ts.isTemplateExpression(node);
}

function unwrapParens(node) {
  let cur = node;
  while (ts.isParenthesizedExpression(cur)) cur = cur.expression;
  return cur;
}

/**
 * Parses a condition expression and returns { isTrueEnglish, localeSource } if it is
 * a recognized bilingual locale test, or null otherwise.
 * `localeSource` is one of `"locale"`, `"i18n.locale"`, `"isEn"` (needs scope resolution).
 */
function parseLocaleCondition(condExpr) {
  const c = unwrapParens(condExpr);
  const txt = c.getText().replace(/\s+/g, "");
  if (txt === "isEn") return { isTrueEnglish: true, kind: "isEn" };
  if (txt === "!isEn") return { isTrueEnglish: false, kind: "isEn" };
  if (txt === "isZh") return { isTrueEnglish: false, kind: "isZh" };
  if (txt === "!isZh") return { isTrueEnglish: true, kind: "isZh" };

  const eqMatch = /^([A-Za-z_$][A-Za-z0-9_$.]*)(===|!==|==|!=)["'](en|zh-Hans)["']$/.exec(txt);
  if (eqMatch) {
    const [, lhs, op, target] = eqMatch;
    if (!/(?:^|\.)locale$/.test(lhs)) return null;
    const eq = op === "===" || op === "==";
    const isTrueEnglish = target === "en" ? eq : !eq;
    return { isTrueEnglish, kind: "expr", localeExpr: lhs };
  }
  return null;
}

function findEnclosingLocaleExpr(node, sf, condInfo) {
  if (condInfo.kind === "expr") return condInfo.localeExpr;
  // Walk up enclosing function / block scopes to find where `isEn` / `isZh` was declared
  const targetVar = condInfo.kind; // "isEn" or "isZh"
  let cur = node.parent;
  while (cur) {
    // Check function parameters
    if (
      ts.isFunctionDeclaration(cur) ||
      ts.isFunctionExpression(cur) ||
      ts.isArrowFunction(cur) ||
      ts.isMethodDeclaration(cur)
    ) {
      let hasLocaleParam = false;
      let hasI18nParam = false;
      let hasTargetVarParam = false;
      for (const p of cur.parameters) {
        if (ts.isIdentifier(p.name)) {
          if (p.name.text === "locale") hasLocaleParam = true;
          if (p.name.text === "i18n") hasI18nParam = true;
          if (p.name.text === targetVar) hasTargetVarParam = true;
        } else if (ts.isObjectBindingPattern(p.name)) {
          for (const el of p.name.elements) {
            if (ts.isIdentifier(el.name)) {
              if (el.name.text === "locale") hasLocaleParam = true;
              if (el.name.text === "i18n") hasI18nParam = true;
              if (el.name.text === targetVar) hasTargetVarParam = true;
            }
          }
        }
      }
      // Check body variable declarations for `const isEn = locale === "en"`
      if (cur.body && ts.isBlock(cur.body)) {
        for (const stmt of cur.body.statements) {
          if (ts.isVariableStatement(stmt)) {
            for (const decl of stmt.declarationList.declarations) {
              if (ts.isIdentifier(decl.name) && decl.name.text === targetVar && decl.initializer) {
                const initTxt = decl.initializer.getText(sf).replace(/\s+/g, "");
                const m = /^([A-Za-z_$][A-Za-z0-9_$.]*)(?:===|!==|==|!=)["'](?:en|zh-Hans)["']$/.exec(initTxt);
                if (m && /(?:^|\.)locale$/.test(m[1])) {
                  return m[1];
                }
              }
            }
          }
        }
      }
      if (hasTargetVarParam) {
        // Function takes `isEn: boolean` directly as parameter: only safe if `locale` is also a param
        if (hasLocaleParam) return "locale";
        if (hasI18nParam) return "i18n.locale";
        return null;
      }
      if (hasLocaleParam) return "locale";
      if (hasI18nParam) return "i18n.locale";
    }
    cur = cur.parent;
  }
  return null;
}

/**
 * Extracts template text + ordered interpolation expressions from a string/template AST node.
 */
function extractTemplateParts(node, sf) {
  const unwrapped = unwrapParens(node);
  if (isPureString(unwrapped)) {
    return { chunks: [unwrapped.text], exprs: [] };
  }
  if (ts.isTemplateExpression(unwrapped)) {
    const chunks = [unwrapped.head.text];
    const exprs = [];
    for (const span of unwrapped.templateSpans) {
      exprs.push(span.expression.getText(sf).trim());
      chunks.push(span.literal.text);
    }
    return { chunks, exprs };
  }
  return null;
}

function normalizeExprKey(exprText) {
  return exprText.replace(/\s+/g, " ").trim();
}

/**
 * Matches interpolations between EN and ZH template expressions.
 * Returns { enTemplate, zhTemplate, argsMap } or null if expressions cannot be matched safely.
 */
function alignBilingualTemplates(enNode, zhNode, sf) {
  const enParts = extractTemplateParts(enNode, sf);
  const zhParts = extractTemplateParts(zhNode, sf);
  if (!enParts || !zhParts) return null;

  // Reject strings containing raw `{word}` braces that could collide with our interpolation syntax
  const hasRawVarBrace = (chunks) => chunks.some((c) => /\{[A-Za-z0-9_]+\}/.test(c));
  if (hasRawVarBrace(enParts.chunks) || hasRawVarBrace(zhParts.chunks)) return null;

  if (enParts.exprs.length === 0 && zhParts.exprs.length === 0) {
    return {
      enTemplate: enParts.chunks[0],
      zhTemplate: zhParts.chunks[0],
      args: [],
    };
  }

  // Build ordered unique expression slots from EN, then verify every ZH expression matches one of them
  const exprToSlot = new Map();
  const args = [];
  const registerExpr = (rawExpr) => {
    const norm = normalizeExprKey(rawExpr);
    if (!exprToSlot.has(norm)) {
      const slot = `v${args.length}`;
      exprToSlot.set(norm, slot);
      args.push({ slot, expr: rawExpr });
    }
    return exprToSlot.get(norm);
  };

  let enTemplate = enParts.chunks[0];
  for (let i = 0; i < enParts.exprs.length; i += 1) {
    const slot = registerExpr(enParts.exprs[i]);
    enTemplate += `{${slot}}${enParts.chunks[i + 1]}`;
  }

  let zhTemplate = zhParts.chunks[0];
  for (let i = 0; i < zhParts.exprs.length; i += 1) {
    const norm = normalizeExprKey(zhParts.exprs[i]);
    let slot = exprToSlot.get(norm);
    if (!slot) {
      // If same count & same index (e.g. slightly different formatting helper), still allow matching by unique slot
      if (enParts.exprs.length === zhParts.exprs.length) {
        slot = registerExpr(zhParts.exprs[i]);
      } else {
        return null;
      }
    }
    zhTemplate += `{${slot}}${zhParts.chunks[i + 1]}`;
  }

  // Ensure every arg used in EN is also valid (or allow extra/fewer if all slots are defined in args)
  return { enTemplate, zhTemplate, args };
}

function isInsideNestedInterpolation(exprText) {
  // Bail out if an expression itself contains a locale ternary so inner/outer won't conflict
  return /\b(?:isEn|isZh)\b|locale\s*[!=]==?\s*["'](?:en|zh-Hans)["']/.test(exprText);
}

function makeStableUiKey(enText, zhText) {
  const hash = crypto
    .createHash("sha1")
    .update(`${zhText}\0${enText}`, "utf8")
    .digest("hex")
    .slice(0, 8);
  return `v2.ui.${hash}`;
}

function main() {
  const existingZh = loadExistingUiLocale("zh-Hans");
  const existingEn = loadExistingUiLocale("en");
  const pairToExistingKey = new Map();
  for (const [k, zhVal] of Object.entries(existingZh)) {
    const enVal = existingEn[k];
    if (typeof zhVal === "string" && typeof enVal === "string") {
      const sig = `${zhVal}\0${enVal}`;
      if (!pairToExistingKey.has(sig)) pairToExistingKey.set(sig, k);
    }
  }

  const extractedKeys = new Map(); // key -> { zh, en }
  const getOrAssignKey = (zhText, enText) => {
    const sig = `${zhText}\0${enText}`;
    const existing = pairToExistingKey.get(sig);
    if (existing) return existing;
    const key = makeStableUiKey(enText, zhText);
    if (!extractedKeys.has(key)) {
      extractedKeys.set(key, { zh: zhText, en: enText });
    }
    return key;
  };

  const files = walkTsFiles(SRC_ROOT);
  let totalReplaced = 0;
  let totalSimplifiedT = 0;
  let totalSkippedNoLocale = 0;
  let totalSkippedComplex = 0;
  let filesModified = 0;
  const skippedSamples = [];

  for (const filePath of files) {
    const source = fs.readFileSync(filePath, "utf8");
    const rel = path.relative(SRC_ROOT, filePath).replace(/\\/g, "/");
    const sf = ts.createSourceFile(
      filePath,
      source,
      ts.ScriptTarget.Latest,
      true,
      filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );

    const replacements = []; // { start, end, text }
    let needsTLocaleImport = false;

    function visit(node) {
      // Pattern A: `t("some.key", isEn ? "EN" : "ZH", ...)` -> `t("some.key", "EN", ...)`
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "t" &&
        node.arguments.length >= 2 &&
        isPureString(node.arguments[0]) &&
        ts.isConditionalExpression(unwrapParens(node.arguments[1]))
      ) {
        const keyStr = node.arguments[0].text;
        const condNode = unwrapParens(node.arguments[1]);
        const condInfo = parseLocaleCondition(condNode.condition);
        if (condInfo && isPureString(unwrapParens(condNode.whenTrue)) && isPureString(unwrapParens(condNode.whenFalse))) {
          const enText = (condInfo.isTrueEnglish ? unwrapParens(condNode.whenTrue) : unwrapParens(condNode.whenFalse)).text;
          const zhText = (condInfo.isTrueEnglish ? unwrapParens(condNode.whenFalse) : unwrapParens(condNode.whenTrue)).text;
          if (!existingZh[keyStr]) extractedKeys.set(keyStr, { zh: zhText, en: enText });
          else if (!existingEn[keyStr]) extractedKeys.set(keyStr, { zh: existingZh[keyStr], en: enText });
          replacements.push({
            start: node.arguments[1].getStart(sf),
            end: node.arguments[1].getEnd(),
            text: JSON.stringify(enText),
          });
          totalSimplifiedT += 1;
          return;
        }
      }

      // Pattern B: General bilingual conditional expression
      if (ts.isConditionalExpression(node)) {
        const condInfo = parseLocaleCondition(node.condition);
        if (condInfo) {
          const tBranch = unwrapParens(node.whenTrue);
          const fBranch = unwrapParens(node.whenFalse);
          if (isStringOrTemplate(tBranch) && isStringOrTemplate(fBranch)) {
            const enNode = condInfo.isTrueEnglish ? tBranch : fBranch;
            const zhNode = condInfo.isTrueEnglish ? fBranch : tBranch;
            const aligned = alignBilingualTemplates(enNode, zhNode, sf);
            if (!aligned || aligned.args.some((a) => isInsideNestedInterpolation(a.expr))) {
              totalSkippedComplex += 1;
              return;
            }
            const localeExpr = findEnclosingLocaleExpr(node, sf, condInfo);
            if (!localeExpr) {
              totalSkippedNoLocale += 1;
              if (skippedSamples.length < 30) {
                skippedSamples.push(`${rel}:L${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1} ${node.getText(sf).slice(0, 90)}`);
              }
              return;
            }

            const key = getOrAssignKey(aligned.zhTemplate, aligned.enTemplate);
            const argsStr =
              aligned.args.length > 0
                ? `, { ${aligned.args.map((a) => `${a.slot}: ${a.expr}`).join(", ")} }`
                : "";
            const callCode = `tLocale(${localeExpr}, ${JSON.stringify(key)}, ${JSON.stringify(aligned.enTemplate)}${argsStr})`;

            replacements.push({
              start: node.getStart(sf),
              end: node.getEnd(),
              text: callCode,
            });
            needsTLocaleImport = true;
            totalReplaced += 1;
            return;
          }
        }
      }

      ts.forEachChild(node, visit);
    }

    visit(sf);

    if (replacements.length === 0) continue;

    // Apply replacements from end to start so byte offsets stay exact
    replacements.sort((a, b) => b.start - a.start);
    let nextSource = source;
    for (const rep of replacements) {
      nextSource = nextSource.slice(0, rep.start) + rep.text + nextSource.slice(rep.end);
    }

    // Add `tLocale` import if needed
    if (needsTLocaleImport && !/\bimport\b[^;]*\btLocale\b/.test(nextSource)) {
      const existingI18nImport = nextSource.match(/import\s*\{([^}]*)\}\s*from\s*["'](@\/core\/i18n|\.\.\/i18n|\.\/i18n)["'];/);
      if (existingI18nImport) {
        const fullMatch = existingI18nImport[0];
        const names = existingI18nImport[1].trim();
        const modPath = existingI18nImport[2];
        const updated = names.endsWith(",")
          ? `import { ${names} tLocale } from "${modPath}";`
          : `import { ${names}, tLocale } from "${modPath}";`;
        nextSource = nextSource.replace(fullMatch, updated);
      } else {
        const importPath = rel.startsWith("core/domain/") || rel.startsWith("core/map/")
          ? "../i18n"
          : "@/core/i18n";
        const firstImportMatch = nextSource.match(/^import\b[^\n]*\n/m);
        if (firstImportMatch) {
          const idx = firstImportMatch.index;
          nextSource = `${nextSource.slice(0, idx)}import { tLocale } from "${importPath}";\n${nextSource.slice(idx)}`;
        } else {
          nextSource = `import { tLocale } from "${importPath}";\n${nextSource}`;
        }
      }
    }

    // Remove now-unused `const isEn = locale === "en";` / `const isZh = ...;` lines cleanly
    const sfAfter = ts.createSourceFile(
      filePath,
      nextSource,
      ts.ScriptTarget.Latest,
      true,
      filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const deadDecls = [];
    const countIdentInScope = (scopeNode, identName, declNameNode) => {
      let count = 0;
      const walkScope = (n) => {
        if (ts.isIdentifier(n) && n.text === identName && n !== declNameNode) {
          // Ignore property accesses like `obj.isEn`
          if (!(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)) {
            if (!(ts.isPropertyAssignment(n.parent) && n.parent.name === n)) {
              count += 1;
            }
          }
        }
        ts.forEachChild(n, walkScope);
      };
      walkScope(scopeNode);
      return count;
    };
    const findDead = (n) => {
      if (
        ts.isVariableStatement(n) &&
        n.declarationList.declarations.length === 1
      ) {
        const decl = n.declarationList.declarations[0];
        if (ts.isIdentifier(decl.name) && (decl.name.text === "isEn" || decl.name.text === "isZh") && decl.initializer) {
          const initTxt = decl.initializer.getText(sfAfter).replace(/\s+/g, "");
          if (/^[A-Za-z_$][A-Za-z0-9_$.]*(?:===|!==|==|!=)["'](?:en|zh-Hans)["']$/.test(initTxt)) {
            const scope = n.parent || sfAfter;
            if (countIdentInScope(scope, decl.name.text, decl.name) === 0) {
              deadDecls.push({ start: n.getFullStart(), end: n.getEnd() });
            }
          }
        }
      }
      ts.forEachChild(n, findDead);
    };
    findDead(sfAfter);
    if (deadDecls.length > 0) {
      deadDecls.sort((a, b) => b.start - a.start);
      for (const d of deadDecls) {
        nextSource = nextSource.slice(0, d.start) + nextSource.slice(d.end);
      }
    }

    // Preserve CRLF if original file used CRLF
    if (source.includes("\r\n")) {
      nextSource = nextSource.replace(/\r?\n/g, "\r\n");
    }

    filesModified += 1;
    if (!DRY_RUN) {
      fs.writeFileSync(filePath, nextSource, "utf8");
    }
  }

  const outExtracted = Object.fromEntries(
    [...extractedKeys.entries()].sort(([a], [b]) => a.localeCompare(b)),
  );
  if (!DRY_RUN) {
    const outPath = path.join(repoRoot, "scripts/data/v2-ui-extracted.json");
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(outExtracted, null, 2)}\n`, "utf8");
  }

  console.log(
    JSON.stringify(
      {
        dryRun: DRY_RUN,
        filesModified,
        totalReplaced,
        totalSimplifiedT,
        totalSkippedNoLocale,
        totalSkippedComplex,
        newKeysExtracted: extractedKeys.size,
        skippedSamples,
      },
      null,
      2,
    ),
  );
}

main();
