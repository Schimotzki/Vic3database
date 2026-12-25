import fs from "node:fs";
import path from "node:path";

export const appSections = [
  "app/site-manifest.js",
  "app/router.js",
  "app/runtime.js",
  "app/i18n.js",
  "app/data.js",
  "app/ui.js",
  "app/company-location-rules.js",
  "app/company-solver-core.js",
  "app/company-solver.js",
  "app/company-composer-core.js",
  "app/company-composer.js",
  "app/boards.js",
  "app/link-icons.js",
  "app/news.js",
  "app/filters.js",
  "app/country-start-name.js",
  "app/presentation.js",
  "app/map.js",
  "app/components.js",
  "app/characters.js",
  "app/achievements.js",
  "app/content-dynamic-text.js",
  "app/content-country-links.js",
  "app/events.js",
  "app/journals.js",
  "app/decisions.js",
  "app/needs.js",
  "app/pops-calc.js",
  "app/pops.js",
  "app/economy-calc.js",
  "app/economy.js",
  "app/output-calculator.js",
  "app/industry-planner.js",
  "app/military.js",
  "app/culture-incorporation.js",
  "app/state-statistics.js",
  "app/bootstrap.js",
];

export const styleSections = [
  "styles/foundation.css",
  "styles/filters.css",
  "styles/map.css",
  "styles/records.css",
  "styles/shell.css",
  "styles/home.css",
  "styles/news.css",
  "styles/dialogs.css",
  "styles/technology.css",
  "styles/achievements.css",
  "styles/events.css",
  "styles/content-associations.css",
  "styles/economy.css",
  "styles/output-calculator.css",
  "styles/industry-planner.css",
  "styles/needs.css",
  "styles/pops.css",
  "styles/characters.css",
  "styles/military.css",
  "styles/map-tools.css",
  "styles/theme-palette.css",
];

export function readSiteAppSource(root) {
  return readSections(root, appSections);
}

export function readSiteStyleSource(root) {
  return readSections(root, styleSections);
}

function readSections(root, sections) {
  return sections.map((section) => (
    fs.readFileSync(path.join(root, "site", section), "utf8").replace(/^\uFEFF/, "")
  )).join("\n");
}
