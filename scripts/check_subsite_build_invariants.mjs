/**
 * 子站构建防回归检查（ERWR / Tech&Res Compat）。
 *
 * 背景：site-1.16.001 发布时，build_real_world_resources_site.mjs 与 build_tr_rr_compat_site.py
 * 覆盖了手工维护的文件（品牌图标、styles.css 令牌、webmanifest、siteVersion 格式）。
 * 本脚本只读，不写任何文件：
 *   1. ERWR 品牌图标哈希不变（svg 先把 CRLF 归一为 LF 再算）；ERWR 与 VC 品牌不得相同；
 *   2. ERWR site-manifest.js 的 siteVersion 是不带 site- 前缀的 1.x.xxx，页面版本串里没有 vsite-；
 *   3. 各站 site.webmanifest 的图标 src 只有一个 ?v=；
 *   4. ERWR / Compat 的 styles.css @import 令牌不低于主站同名文件，Compat 也不低于 ERWR；
 *   5. 两个构建脚本里的防护逻辑还在（静态检查）。
 *
 * 用法：node scripts/check_subsite_build_invariants.mjs
 * ERWR 品牌图标被有意更换时，同步更新下面的 ERWR_BRAND_SHA256。
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// 可用 --root <dir> 指向另一个仓库工作区（例如在工作树里检查 main 上的生成物）。
const scriptRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rootArg = process.argv.indexOf("--root");
const root = path.resolve(rootArg > 0 ? process.argv[rootArg + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const site = path.join(root, "site");
const erwr = path.join(site, "explorable-real-world-resources");
const compat = path.join(site, "tr-rr-compat");

const ERWR_BRAND_SHA256 = {
  "apple-touch-icon.png": "6b813fb775241b0c3033ee35a6cecf795f53920c9e8dd65b69c498ac6cf9ce48",
  "favicon-16.png": "e7349a42cf0038d0bee06ccdea40a85bd13fef9be7e15ab8209deb9ff3e1d7d3",
  "favicon-32.png": "f86a9f20da53dccb382a17e1776438c7bac8b2020eb8ec08620469c8e1120bc5",
  "vicdata-icon-192.png": "6927317562258dd1f7ad95bf823b089f328e6f0c5c50f9cd6af48450182dd3e0",
  "vicdata-icon-48.png": "ac9a85c6377664f14a22fdc16b667f9621cd3aa45597e1f376dd1111e6b4f9d1",
  "vicdata-icon-512.png": "22ef4ccd07435877a86ccbbac3dcd37fe0d7cda19d54fae3842b052206e3ff63",
  "vicdata-icon-64.png": "a4f393094f08757f655748ba248fb98998c287f5515d799a06880ac3a6f48ba6",
  "vicdata-icon-compact.svg": "1ff6aa537d461745bfc793a4e140c700ff8aa4e002f301d1093b70cb18e58aa1",
  "vicdata-icon.svg": "5b238209e2bb6bcb2be1cf16cacc8dd592f82bf504515acc443083162f828415",
};

const failures = [];
let checks = 0;
function check(condition, message) {
  checks += 1;
  if (!condition) failures.push(message);
}

function brandHash(file) {
  let data = fs.readFileSync(file);
  if (file.endsWith(".svg")) data = Buffer.from(data.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
  return createHash("sha256").update(data).digest("hex");
}

function parseToken(token) {
  const m = /^site-(\d+)\.(\d+)\.(\d+)$/.exec(String(token || ""));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function compareToken(a, b) {
  const pa = parseToken(a);
  const pb = parseToken(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  return 0;
}

function importTokens(file) {
  const tokens = new Map();
  const text = fs.readFileSync(file, "utf8");
  for (const m of text.matchAll(/@import url\("(styles\/[^"?]+)\?v=([^"]+)"\)/g)) tokens.set(m[1], m[2]);
  return tokens;
}

// 1. ERWR 品牌图标哈希
const brandDir = path.join(erwr, "assets", "brand");
for (const [name, expected] of Object.entries(ERWR_BRAND_SHA256)) {
  const file = path.join(brandDir, name);
  check(fs.existsSync(file), `ERWR 缺少品牌文件 assets/brand/${name}`);
  if (fs.existsSync(file)) check(brandHash(file) === expected, `ERWR 品牌图标被改动: assets/brand/${name}`);
}
const vcBrandIcon = path.join(root, "brand", "vc", "vicdata-icon.svg");
if (fs.existsSync(vcBrandIcon) && fs.existsSync(path.join(brandDir, "vicdata-icon.svg"))) {
  check(brandHash(vcBrandIcon) !== brandHash(path.join(brandDir, "vicdata-icon.svg")), "ERWR 品牌图标与 VC 酒红图标相同（被 VC 品牌覆盖）");
}

// 2. siteVersion 格式
const erwrManifest = fs.readFileSync(path.join(erwr, "site-manifest.js"), "utf8");
const erwrVersion = /"siteVersion":\s*"([^"]*)"/.exec(erwrManifest)?.[1] || "";
check(/^\d+\.\d+\.\d+$/.test(erwrVersion), `ERWR siteVersion 格式应为 1.x.xxx，实际 "${erwrVersion}"`);
check(!/vsite-/.test(erwrManifest), "ERWR site-manifest.js 出现 vsite-（版本号带了 site- 前缀）");
if (fs.existsSync(path.join(compat, "site-manifest.js"))) {
  check(!/vsite-/.test(fs.readFileSync(path.join(compat, "site-manifest.js"), "utf8")), "Compat site-manifest.js 出现 vsite-");
}
if (fs.existsSync(path.join(compat, "index.html"))) {
  check(!/vsite-/.test(fs.readFileSync(path.join(compat, "index.html"), "utf8")), "Compat index.html 出现 vsite-");
}
check(!/vsite-/.test(fs.readFileSync(path.join(erwr, "index.html"), "utf8")), "ERWR index.html 出现 vsite-");

// 3. webmanifest 只有一个 ?v=
// site/vc 是被 git 忽略的生成物，由旧版 VC 构建脚本产出过双重 ?v=；重建或手工修正前只告警，不阻断。
const warnings = [];
for (const dir of [site, erwr, path.join(site, "vc"), compat]) {
  const file = path.join(dir, "site.webmanifest");
  if (!fs.existsSync(file)) continue;
  const label = path.relative(site, dir) || "site";
  for (const icon of JSON.parse(fs.readFileSync(file, "utf8")).icons || []) {
    const ok = (icon.src.match(/\?v=/g) || []).length <= 1;
    if (label === "vc") {
      if (!ok) warnings.push(`${label}/site.webmanifest 图标出现多个 ?v=（生成物，需重建 VC 站）: ${icon.src}`);
    } else {
      check(ok, `${label}/site.webmanifest 图标出现多个 ?v=: ${icon.src}`);
    }
  }
}

// 4. styles.css @import 令牌不低于源文件
const mainTokens = importTokens(path.join(site, "styles.css"));
const erwrTokens = importTokens(path.join(erwr, "styles.css"));
for (const [name, token] of erwrTokens) {
  if (mainTokens.has(name)) check(compareToken(token, mainTokens.get(name)) >= 0, `ERWR styles.css ${name} 令牌 ${token} 低于主站 ${mainTokens.get(name)}`);
}
if (fs.existsSync(path.join(compat, "styles.css"))) {
  const compatTokens = importTokens(path.join(compat, "styles.css"));
  for (const [source, tokens] of [["ERWR", erwrTokens], ["主站", mainTokens]]) {
    for (const [name, token] of tokens) {
      if (compatTokens.has(name)) check(compareToken(compatTokens.get(name), token) >= 0, `Compat styles.css ${name} 令牌 ${compatTokens.get(name)} 低于${source} ${token}`);
    }
  }
}

// 5. 构建脚本中的防护逻辑还在
const erwrBuild = fs.readFileSync(path.join(scriptRoot, "scripts", "build_real_world_resources_site.mjs"), "utf8");
check(/keepManagedBrand/.test(erwrBuild), "ERWR 构建脚本缺少品牌图标保护（keepManagedBrand）");
check(/syncStylesheetTokens\(/.test(erwrBuild), "ERWR 构建脚本缺少 styles.css 令牌升级逻辑");
check(/siteVersion: ERWR_SITE_VERSION/.test(erwrBuild), "ERWR 构建脚本的 siteVersion 未使用不带前缀的版本号");
check(!/icon\.src \+= /.test(erwrBuild), "ERWR 构建脚本仍用 icon.src += 拼接令牌（会出现双重 ?v=）");
const compatBuild = fs.readFileSync(path.join(scriptRoot, "scripts", "build_tr_rr_compat_site.py"), "utf8");
check(/sync_compat_stylesheet\(\)/.test(compatBuild), "Compat 构建脚本缺少 styles.css 令牌取大逻辑");
check(!/shutil\.copy2\(MAIN_SITE_DIR \/ "styles\.css"/.test(compatBuild), "Compat 构建脚本仍直接复制主站 styles.css");

for (const warning of warnings) console.warn(`  warn: ${warning}`);
if (failures.length) {
  console.error(`check_subsite_build_invariants: FAILED (${failures.length}/${checks})`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(`check_subsite_build_invariants: ok (${checks} checks)`);
