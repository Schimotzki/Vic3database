// VC 数据的大版本备份。规则（用户 2026-11-28 定）：
//   1. 每次更新大版本（游戏大版本或 VC 模组大版本）前，先备份当前数据；
//   2. 更新完成并验证后，移除上一个大版本的备份，只保留最近一份。
//
// 用法：
//   node scripts/backup_vc_major.mjs backup  <标签>   例如 1.15.2
//   node scripts/backup_vc_major.mjs prune   <标签>   删除 <标签> 之外的备份；只在更新完成后运行
//   node scripts/backup_vc_major.mjs list
//
// 备份对象是被 .gitignore 忽略、无法从 git 恢复的 VC 生成物：
//   database/victorian_century、output_victorian_century、site/vc、Victorian Century Database
// 备份目录：backups/vc-major/<标签>/，附 MANIFEST.json（每个文件的大小与 sha256）。
// prune 只删除 backups/vc-major/ 下的目录，不碰 backups/ 里的其它内容。
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BACKUP_ROOT = path.join(ROOT, "backups", "vc-major");
const SOURCES = ["database/victorian_century", "output_victorian_century", "site/vc", "Victorian Century Database"];

const [mode, label] = process.argv.slice(2);
if (mode === "backup") backup(requireLabel(label));
else if (mode === "prune") prune(requireLabel(label));
else if (mode === "list") list();
else {
  console.error("用法：backup_vc_major.mjs backup|prune <标签> | list");
  process.exit(2);
}

function requireLabel(value) {
  if (!/^[0-9A-Za-z][0-9A-Za-z._-]*$/.test(value || "")) {
    console.error("标签只能含字母、数字、点、下划线、连字符，例如 1.15.2");
    process.exit(2);
  }
  return value;
}

function walk(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, out);
    else out.push(path.relative(base, full).replaceAll("\\", "/"));
  }
  return out;
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function backup(tag) {
  const target = path.join(BACKUP_ROOT, tag);
  if (fs.existsSync(target)) {
    console.error(`备份已存在：${path.relative(ROOT, target)}。同一标签不覆盖；换标签或先手动处理。`);
    process.exit(1);
  }
  const manifest = { schema_version: 1, label: tag, created_at: new Date().toISOString(), sources: {} };
  for (const source of SOURCES) {
    const from = path.join(ROOT, source);
    if (!fs.existsSync(from)) {
      console.error(`缺少备份对象：${source}`);
      process.exit(1);
    }
    const files = walk(from);
    const to = path.join(target, source);
    for (const rel of files) {
      const dest = path.join(to, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(from, rel), dest);
    }
    manifest.sources[source] = Object.fromEntries(files.map((rel) => {
      const copy = path.join(to, rel);
      const hash = sha256(copy);
      if (hash !== sha256(path.join(from, rel))) throw new Error(`备份校验失败：${source}/${rel}`);
      return [rel, { size: fs.statSync(copy).size, sha256: hash }];
    }));
    console.log(`${source}: ${files.length} 个文件`);
  }
  fs.writeFileSync(path.join(target, "MANIFEST.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`备份完成：${path.relative(ROOT, target)}`);
}

function prune(keep) {
  if (!fs.existsSync(path.join(BACKUP_ROOT, keep, "MANIFEST.json"))) {
    console.error(`保留的备份 ${keep} 不存在或没有 MANIFEST.json，拒绝删除任何东西。`);
    process.exit(1);
  }
  const removed = [];
  for (const entry of fs.readdirSync(BACKUP_ROOT, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === keep) continue;
    fs.rmSync(path.join(BACKUP_ROOT, entry.name), { recursive: true, force: true });
    removed.push(entry.name);
  }
  console.log(removed.length ? `已移除：${removed.join(", ")}` : "没有其它备份需要移除。");
  console.log(`保留：${keep}`);
}

function list() {
  if (!fs.existsSync(BACKUP_ROOT)) return console.log("没有备份。");
  for (const entry of fs.readdirSync(BACKUP_ROOT, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifestFile = path.join(BACKUP_ROOT, entry.name, "MANIFEST.json");
    const created = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, "utf8")).created_at : "（无 MANIFEST）";
    console.log(`${entry.name}\t${created}`);
  }
}
