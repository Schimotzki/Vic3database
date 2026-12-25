import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { resolveCountryInterestGroupTabs } from "../domain/country-engine";
import type { CountryRecord, InterestGroupRecord } from "../types";

const SRC_DIR = fileURLToPath(new URL("../..", import.meta.url));

describe("Mod-change attribution: country IG tabs (no bubbling from global IG definition)", () => {
  const country = {
    tag: "TST",
    interestGroups: [{ key: "ig_test_group" }, { key: "ig_changed_group", vc_change_kind: "added" }],
  } as unknown as CountryRecord;

  const byInterestGroup = new Map<string, InterestGroupRecord>([
    [
      "ig_test_group",
      { key: "ig_test_group", vc_change_kind: "adjusted", vc_change_fields: ["name"] } as unknown as InterestGroupRecord,
    ],
    ["ig_changed_group", { key: "ig_changed_group" } as unknown as InterestGroupRecord],
  ]);

  it("does not flag a country's IG tab when only the global IG definition was changed by the mod", () => {
    const tabs = resolveCountryInterestGroupTabs(country, byInterestGroup, "victorian-century");
    const tab = tabs.find((x) => x.key === "ig_test_group");
    expect(tab).toBeTruthy();
    expect(tab?.hasVcChange).toBe(false);
  });

  it("flags a country's IG tab when the country-specific IG entry itself was changed", () => {
    const tabs = resolveCountryInterestGroupTabs(country, byInterestGroup, "victorian-century");
    expect(tabs.find((x) => x.key === "ig_changed_group")?.hasVcChange).toBe(true);
  });

  it("never flags on the vanilla site", () => {
    const tabs = resolveCountryInterestGroupTabs(country, byInterestGroup, "vic3");
    expect(tabs.every((x) => x.hasVcChange === false)).toBe(true);
  });
});

describe("document.title sync contract (locale bundle loads asynchronously)", () => {
  function listTsx(dir: string): string[] {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...listTsx(full));
      else if (entry.name.endsWith(".tsx")) out.push(full);
    }
    return out;
  }

  it("every title effect that reads tLocale() re-runs when the UI bundle registers (deps include i18n or t)", () => {
    const offenders: string[] = [];
    const files = [...listTsx(path.join(SRC_DIR, "pages")), ...listTsx(path.join(SRC_DIR, "components"))];
    for (const file of files) {
      const text = fs.readFileSync(file, "utf8");
      let from = 0;
      for (;;) {
        const at = text.indexOf("document.title", from);
        if (at < 0) break;
        from = at + 14;
        const effectStart = text.lastIndexOf("useEffect(", at);
        if (effectStart < 0) continue;
        const depsMatch = /\}, \[([^\]]*)\]\);/.exec(text.slice(at));
        if (!depsMatch) continue;
        const body = text.slice(effectStart, at + depsMatch.index);
        if (!body.includes("tLocale(")) continue;
        if (!/\b(i18n|t)\b/.test(depsMatch[1])) {
          const line = text.slice(0, at).split("\n").length;
          offenders.push(`${path.relative(SRC_DIR, file)}:${line}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
