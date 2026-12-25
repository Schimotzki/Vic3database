import fs from "node:fs";
import path from "node:path";
import { mergeEnglishAnnouncements, parseAnnouncements, parseEnglishAnnouncements, serializeAnnouncements } from "./lib/announcements.mjs";

const root = path.resolve(process.argv[2] || process.cwd());
const sourceFile = path.join(root, "announcements.md");
const outputFile = path.join(root, "site", "announcement-data.js");
const englishFile = path.join(root, "announcements.en.md");
const zhItems = parseAnnouncements(fs.readFileSync(sourceFile, "utf8"));
const items = fs.existsSync(englishFile)
  ? mergeEnglishAnnouncements(zhItems, parseEnglishAnnouncements(fs.readFileSync(englishFile, "utf8")))
  : zhItems;

const serialized = serializeAnnouncements(items);
fs.mkdirSync(path.dirname(outputFile), { recursive: true });
fs.writeFileSync(outputFile, serialized, "utf8");
const syncedTargets = [];
for (const vcSubdir of [path.join(root, "site", "vc"), path.join(root, "Victorian Century Database")]) {
  if (fs.existsSync(vcSubdir)) {
    const vcTarget = path.join(vcSubdir, "announcement-data.js");
    fs.writeFileSync(vcTarget, serialized, "utf8");
    syncedTargets.push(path.relative(root, vcTarget));
  }
}
console.log(JSON.stringify({ announcements: items.length, output: path.relative(root, outputFile), syncedTargets }));
