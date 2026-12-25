import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const require = createRequire(import.meta.url);
const ts = require(path.resolve(repoRoot, "web/node_modules/typescript"));

const SRC_ROOT = path.join(repoRoot, "web/src");
const SKIP_FILES = new Set([
  "core/i18n.ts",
  "core/locales-config.ts",
  "core/router.ts",
  "core/site-manifest.ts",
  "core/pdx-interpreter.ts",
  "core/zh-search-normalize.ts",
  "core/pinyin.ts",
  "core/data-loader.ts",
  "components/GlobalSearchModal.tsx",
]);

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

function addImport(source, rel, symbolName, fromModule) {
  const escaped = symbolName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(`\\bimport\\b[^;]*\\b${escaped}\\b`).test(source)) return source;
  const modPath =
    fromModule === "locales-config"
      ? rel.startsWith("core/domain/") || rel.startsWith("core/map/")
        ? "../locales-config"
        : "@/core/locales-config"
      : rel.startsWith("core/domain/") || rel.startsWith("core/map/")
        ? "../i18n"
        : "@/core/i18n";

  const existing = source.match(
    new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*["']${modPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'];`),
  );
  if (existing) {
    const names = existing[1].trim();
    const updated = names.endsWith(",")
      ? `import { ${names} ${symbolName} } from "${modPath}";`
      : `import { ${names}, ${symbolName} } from "${modPath}";`;
    return source.replace(existing[0], updated);
  }
  const firstImport = source.match(/^import\b[^\n]*\n/m);
  if (firstImport) {
    const idx = firstImport.index;
    return `${source.slice(0, idx)}import { ${symbolName} } from "${modPath}";\n${source.slice(idx)}`;
  }
  return `import { ${symbolName} } from "${modPath}";\n${source}`;
}

function main() {
  const extractedPath = path.join(repoRoot, "scripts/data/v2-ui-extracted.json");
  const extracted = fs.existsSync(extractedPath)
    ? JSON.parse(fs.readFileSync(extractedPath, "utf8"))
    : {};

  // Remove the 2 property-key false positives & add manual CollapsiblePillGroup keys
  delete extracted["v2.ui.a6dbf808"];
  delete extracted["v2.ui.1f9f6c8b"];
  extracted["v2.ui.collapseItems"] = { zh: "收起（共 {v0} 项）", en: "Collapse ({v0})" };
  extracted["v2.ui.showAllItems"] = { zh: "展开全部 {v0} 项", en: "Show all {v0} items" };

  // Also add AppShell & GlobalSearchModal new v2 keys
  const shellKeys = {
    "v2.nav.group.domestic": { zh: "内政", en: "Domestic" },
    "v2.nav.group.economy": { zh: "经济", en: "Economy" },
    "v2.nav.group.society": { zh: "社会与内容", en: "Society & Content" },
    "v2.nav.group.tools": { zh: "工具", en: "Tools" },
    "v2.nav.outputCalc": { zh: "产值计算器", en: "Output Calculator" },
    "v2.nav.industryPlanner": { zh: "产业链规划器", en: "Industry Planner" },
    "v2.nav.regionsMap": { zh: "地域与地图", en: "State Regions & Map" },
    "v2.nav.popsProfessions": { zh: "人群与职业", en: "Pops & Professions" },
    "v2.nav.techSimulator": { zh: "科技研究模拟器", en: "Tech Simulator" },
    "v2.nav.qualificationCalc": { zh: "资质计算器", en: "Qualification Calculator" },
    "v2.nav.newsUpdates": { zh: "资讯与更新", en: "News & Updates" },
    "v2.searchShort": { zh: "全站搜索…", en: "Search…" },
    "v2.search.quickJumps": { zh: "快速入口", en: "Quick Jumps" },
    "v2.search.loading": { zh: "正在加载搜索索引…", en: "Loading search index…" },
    "v2.footer.siteLinks": { zh: "站内导航", en: "Site links" },
    "v2.footer.databases": { zh: "资料库矩阵", en: "Databases" },
    "v2.entity.igFlavor": { zh: "利益集团风味", en: "IG Flavor" },
    "v2.entity.igTrait": { zh: "利益集团特质", en: "IG Trait" },
  };
  Object.assign(extracted, shellKeys);

  const staticPairs = new Map();
  const files = walkTsFiles(SRC_ROOT);
  let upgradedIsEnDecls = 0;
  let upgradedDirectChecks = 0;
  let upgradedBiPickers = 0;
  let filesTouched = 0;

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

    const reps = [];
    let needIsChinese = false;
    let needPickBi = false;

    const visit = (node) => {
      // Collect static `{ zh: "...", en: "..." }` or `{ labelZh: "...", labelEn: "..." }` objects for 12-locale UI dictionary
      if (ts.isObjectLiteralExpression(node)) {
        const props = new Map();
        for (const p of node.properties) {
          if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && ts.isStringLiteral(p.initializer)) {
            props.set(p.name.text, p.initializer.text);
          }
        }
        const pairs = [
          ["zh", "en"],
          ["labelZh", "labelEn"],
          ["titleZh", "titleEn"],
          ["nameZh", "nameEn"],
          ["descZh", "descEn"],
          ["fallbackZh", "fallbackEn"],
        ];
        for (const [zk, ek] of pairs) {
          if (props.has(zk) && props.has(ek)) {
            const zhVal = props.get(zk);
            const enVal = props.get(ek);
            if (zhVal && enVal) {
              const h = crypto.createHash("sha1").update(`${zhVal}\0${enVal}`).digest("hex").slice(0, 8);
              staticPairs.set(`v2.pair.${h}`, { zh: zhVal, en: enVal });
            }
          }
        }
      }

      // Upgrade `const isEn = locale === "en"` -> `const isEn = !isChineseLocale(locale)`
      // so non-Chinese languages (ja/ko/ru/de/fr/es/pl/pt-BR/tr) never accidentally fall into Chinese branch!
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.name.text === "isEn" &&
        node.initializer
      ) {
        const initTxt = node.initializer.getText(sf).replace(/\s+/g, "");
        const m = /^([A-Za-z_$][A-Za-z0-9_$.]*)===["']en["']$/.exec(initTxt);
        if (m && /(?:^|\.)locale$/.test(m[1])) {
          reps.push({
            start: node.initializer.getStart(sf),
            end: node.initializer.getEnd(),
            text: `!isChineseLocale(${m[1]})`,
          });
          needIsChinese = true;
          upgradedIsEnDecls += 1;
          return;
        }
      }

      // Upgrade inline `locale === "en"` / `locale !== "en"` / `locale === "zh-Hans"` / `locale !== "zh-Hans"`
      // in conditional expressions or boolean checks
      if (ts.isBinaryExpression(node)) {
        const op = node.operatorToken.kind;
        if (
          op === ts.SyntaxKind.EqualsEqualsEqualsToken ||
          op === ts.SyntaxKind.ExclamationEqualsEqualsToken
        ) {
          const lhs = node.left.getText(sf).trim();
          const rhs = node.right.getText(sf).trim();
          if (/(?:^|\.)locale$/.test(lhs) && (rhs === '"en"' || rhs === "'en'")) {
            // Check if parent is conditional `locale === "en" ? a.en : a.zh`
            if (
              ts.isConditionalExpression(node.parent) &&
              node.parent.condition === node &&
              op === ts.SyntaxKind.EqualsEqualsEqualsToken
            ) {
              const tText = node.parent.whenTrue.getText(sf).trim();
              const fText = node.parent.whenFalse.getText(sf).trim();
              if (
                !/[<>]/.test(tText) &&
                !/[<>]/.test(fText) &&
                /(?:\.(?:en|labelEn|titleEn|nameEn|descEn|fallbackEn)\b|En\b)/.test(tText) &&
                /(?:\.(?:zh|labelZh|titleZh|nameZh|descZh|fallbackZh)\b|Zh\b)/.test(fText)
              ) {
                reps.push({
                  start: node.parent.getStart(sf),
                  end: node.parent.getEnd(),
                  text: `pickBilingualText(${lhs}, ${fText}, ${tText})`,
                });
                needPickBi = true;
                upgradedBiPickers += 1;
                return;
              }
            }
            reps.push({
              start: node.getStart(sf),
              end: node.getEnd(),
              text:
                op === ts.SyntaxKind.EqualsEqualsEqualsToken
                  ? `!isChineseLocale(${lhs})`
                  : `isChineseLocale(${lhs})`,
            });
            needIsChinese = true;
            upgradedDirectChecks += 1;
            return;
          }
          if (/(?:^|\.)locale$/.test(lhs) && (rhs === '"zh-Hans"' || rhs === "'zh-Hans'")) {
            reps.push({
              start: node.getStart(sf),
              end: node.getEnd(),
              text:
                op === ts.SyntaxKind.EqualsEqualsEqualsToken
                  ? `isChineseLocale(${lhs})`
                  : `!isChineseLocale(${lhs})`,
            });
            needIsChinese = true;
            upgradedDirectChecks += 1;
            return;
          }
        }
      }

      // Upgrade `isEn ? obj.en : obj.zh` inside components/helpers where `locale` is in scope
      if (ts.isConditionalExpression(node)) {
        const condTxt = node.condition.getText(sf).trim();
        if (condTxt === "isEn") {
          const tText = node.whenTrue.getText(sf).trim();
          const fText = node.whenFalse.getText(sf).trim();
          if (
            !/[<>]/.test(tText) &&
            !/[<>]/.test(fText) &&
            /(?:\.(?:en|labelEn|titleEn|nameEn|descEn|fallbackEn)\b|\ben\b|En$)/.test(tText) &&
            /(?:\.(?:zh|labelZh|titleZh|nameZh|descZh|fallbackZh)\b|\bzh\b|Zh$)/.test(fText) &&
            /\blocale\b/.test(source)
          ) {
            // Only apply if enclosing function actually has `locale` in scope
            let cur = node.parent;
            let hasLocale = false;
            while (cur) {
              if (
                ts.isFunctionDeclaration(cur) ||
                ts.isFunctionExpression(cur) ||
                ts.isArrowFunction(cur)
              ) {
                const txt = cur.getText(sf);
                if (/\b(?:locale)\b/.test(txt) && !/\bconst\s+locale\b/.test(txt.slice(0, 0))) {
                  for (const p of cur.parameters) {
                    if (p.getText(sf).includes("locale")) hasLocale = true;
                  }
                  if (cur.body && ts.isBlock(cur.body)) {
                    for (const st of cur.body.statements) {
                      if (ts.isVariableStatement(st) && /\blocale\b/.test(st.declarationList.getText(sf))) {
                        hasLocale = true;
                      }
                    }
                  }
                }
              }
              cur = cur.parent;
            }
            if (hasLocale) {
              reps.push({
                start: node.getStart(sf),
                end: node.getEnd(),
                text: `pickBilingualText(locale, ${fText}, ${tText})`,
              });
              needPickBi = true;
              upgradedBiPickers += 1;
              return;
            }
          }
        }
      }

      ts.forEachChild(node, visit);
    };

    visit(sf);
    if (reps.length === 0) continue;

    // Filter out overlapping spans (keep outer)
    reps.sort((a, b) => a.start - b.start || b.end - a.end);
    const nonOverlapping = [];
    let lastEnd = -1;
    for (const r of reps) {
      if (r.start >= lastEnd) {
        nonOverlapping.push(r);
        lastEnd = r.end;
      }
    }
    nonOverlapping.sort((a, b) => b.start - a.start);
    let next = source;
    for (const r of nonOverlapping) {
      next = next.slice(0, r.start) + r.text + next.slice(r.end);
    }
    if (needIsChinese) next = addImport(next, rel, "isChineseLocale", "locales-config");
    if (needPickBi) next = addImport(next, rel, "pickBilingualText", "i18n");
    if (source.includes("\r\n")) next = next.replace(/\r?\n/g, "\r\n");

    fs.writeFileSync(filePath, next, "utf8");
    filesTouched += 1;
  }

  for (const [k, v] of staticPairs.entries()) {
    if (!extracted[k]) extracted[k] = v;
  }
  const sortedOut = Object.fromEntries(
    Object.entries(extracted).sort(([a], [b]) => a.localeCompare(b)),
  );
  fs.writeFileSync(extractedPath, `${JSON.stringify(sortedOut, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        filesTouched,
        upgradedIsEnDecls,
        upgradedDirectChecks,
        upgradedBiPickers,
        staticPairsFound: staticPairs.size,
        totalExtractedKeys: Object.keys(sortedOut).length,
      },
      null,
      2,
    ),
  );
}

main();
