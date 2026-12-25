import { describe, expect, it } from "vitest";
import {
  buildCharacterTraitChains,
  computeResponsiveGridPagination,
  filterAndSortCharacterTraits,
  filterAndSortCharacters,
  formatTraitModifierValue,
  generateNameFromPool,
  getCharacterDisplayName,
  getCharacterModChange,
  getTraitModifierPolarityClass,
  matchesCharacterYearRange,
  normalizeCharacterDnaSourcePath,
  parseCharacterRoute,
  resolveCharacterPortrait,
  resolveCharacterReligionIconUrl,
  resolveCharacterRoleIconUrl,
  resolveCharacterTraitIconUrl,
  searchNamePoolsWithReverseLookup,
} from "@/core/domain/character-engine";
import type { I18nRuntime } from "@/core/i18n";
import type { CharacterRecord, CharacterTraitRecord, NamePoolRecord } from "@/core/types";

const mockI18n: I18nRuntime = {
  locale: "zh-Hans",
  uiMessages: {
    "enum.characterRole.ruler": "统治者",
    "enum.characterRole.general": "陆军将领",
  },
  dataMessages: {
    "character:gbr_victoria.name": "维多利亚",
    "character:ra_cavour.name": "加富尔",
    "character_trait:tactful.name": "圆滑",
    "character_trait:basic_offensive_planner.name": "进攻规划者",
    "character_trait:experienced_offensive_planner.name": "经验丰富的进攻规划者",
    "character_trait:expert_offensive_planner.name": "进攻规划专家",
  },
};

describe("character-engine", () => {
  it("parses character, trait, and name-pool routes cleanly", () => {
    expect(parseCharacterRoute("/character")).toEqual({ tab: "characters", selectedKey: "" });
    expect(parseCharacterRoute("/character/GBR_victoria")).toEqual({
      tab: "characters",
      selectedKey: "GBR_victoria",
    });
    expect(parseCharacterRoute("/character/traits")).toEqual({ tab: "traits", selectedKey: "" });
    expect(parseCharacterRoute("/character/traits/aesthete")).toEqual({
      tab: "traits",
      selectedKey: "aesthete",
    });
    expect(parseCharacterRoute("/character/name-pools/han")).toEqual({
      tab: "name-pools",
      selectedKey: "han",
    });
  });

  it("routes static portraits and trait icons cleanly across vanilla, VC, and RA without 404s", () => {
    const ch: CharacterRecord = {
      key: "ra_cavour",
      dna_key: "27_ita_dna_cavour",
      has_valid_dna: true,
    };
    const portraitsMap = {
      "27_ita_dna_cavour": {
        dna_key: "27_ita_dna_cavour",
        thumb: "assets/character-portraits/thumbs/27_ita_dna_cavour.webp",
        portrait: "assets/character-portraits/portraits/27_ita_dna_cavour.webp",
      },
    };

    expect(resolveCharacterPortrait(ch, portraitsMap, "vic3")).toEqual({
      thumb: "/assets/character-portraits/thumbs/27_ita_dna_cavour.webp",
      portrait: "/assets/character-portraits/portraits/27_ita_dna_cavour.webp",
    });
    expect(resolveCharacterPortrait(ch, portraitsMap, "victorian-century")).toEqual({
      thumb: "/vc/assets/character-portraits/thumbs/27_ita_dna_cavour.webp",
      portrait: "/vc/assets/character-portraits/portraits/27_ita_dna_cavour.webp",
    });
    expect(resolveCharacterPortrait(ch, portraitsMap, "realism-ai")).toEqual({
      thumb: "/ra/assets/character-portraits/thumbs/27_ita_dna_cavour.webp",
      portrait: "/ra/assets/character-portraits/portraits/27_ita_dna_cavour.webp",
    });

    const invalidDnaChar: CharacterRecord = { ...ch, has_valid_dna: false };
    expect(resolveCharacterPortrait(invalidDnaChar, portraitsMap, "realism-ai")).toBeNull();

    const raTrait: CharacterTraitRecord = {
      key: "ra_special",
      icon: "assets/character-traits/rawins.png",
    };
    expect(resolveCharacterTraitIconUrl(raTrait, "realism-ai")).toBe("/ra/assets/character-traits/rawins.png");
    expect(resolveCharacterTraitIconUrl(raTrait, "victorian-century")).toBe("/vc/assets/character-traits/rawins.png");
    expect(resolveCharacterTraitIconUrl(raTrait, "vic3")).toBe("/assets/character-traits/rawins.png");

    expect(resolveCharacterRoleIconUrl("admiral")).toBe("/assets/character-roles/admiral.webp");
    expect(resolveCharacterRoleIconUrl("unknown_role")).toBe("/assets/character-roles/politician.webp");
    expect(
      resolveCharacterReligionIconUrl(
        { key: "cheondoism", icon_source: "gfx/interface/icons/religion_icons/cheondoism.dds" },
        "realism-ai",
      ),
    ).toBe("/ra/assets/event-icons/religion_icons/cheondoism.webp");
    expect(
      resolveCharacterReligionIconUrl(
        { key: "catholic", icon_source: "gfx/interface/icons/religion_icons/catholic.dds" },
        "vic3",
      ),
    ).toBe("/assets/event-icons/religion_icons/catholic.webp");
    expect(normalizeCharacterDnaSourcePath("common/dna_data/01_dna.txt")).toBe("common/dna_data/01_dna.txt");
  });

  it("attributes mod changes per site without bubbling onto vanilla", () => {
    const rec: CharacterRecord = { key: "ra_cavour", vc_change_kind: "added" };
    expect(getCharacterModChange(rec, "vic3")).toBeNull();
    expect(getCharacterModChange(rec, "victorian-century")).toEqual({
      source: "VC",
      kind: "added",
      fields: undefined,
    });
    expect(getCharacterModChange(rec, "realism-ai")).toEqual({
      source: "RA",
      kind: "added",
      fields: undefined,
    });
  });

  it("filters characters by year range, portrait presence, role, and search query", () => {
    const victoria: CharacterRecord = {
      key: "gbr_victoria",
      loc: { name: "character:gbr_victoria.name" },
      primary_appearance: "starting",
      appearances: ["starting"],
      roles: ["ruler"],
      country_tags: ["GBR"],
      birth_date: "1819.5.24",
      dna_key: "dna_victoria",
      has_valid_dna: true,
    };
    const cavour: CharacterRecord = {
      key: "ra_cavour",
      loc: { name: "character:ra_cavour.name" },
      primary_appearance: "template",
      appearances: ["template"],
      roles: ["politician"],
      country_tags: ["SAR"],
      earliest_usage_date: "1848.1.1",
      latest_usage_date: "1861.6.6",
      vc_change_kind: "added",
    };

    expect(matchesCharacterYearRange(victoria, "1836", "1840")).toBe(true);
    expect(matchesCharacterYearRange(cavour, "1850", "1855")).toBe(true);
    expect(matchesCharacterYearRange(cavour, "1890", "1900")).toBe(false);

    const ctx = {
      i18n: mockI18n,
      siteId: "realism-ai" as const,
      portraitsMap: {
        dna_victoria: {
          thumb: "assets/character-portraits/thumbs/dna_victoria.webp",
          portrait: "assets/character-portraits/portraits/dna_victoria.webp",
        },
      },
      byTag: new Map(),
      byCulture: new Map(),
      byReligion: new Map(),
      byTrait: new Map(),
      byCompany: new Map(),
    };

    expect(getCharacterDisplayName(victoria, mockI18n)).toBe("维多利亚");

    const galleryOnly = filterAndSortCharacters(
      [victoria, cavour],
      {
        search: "",
        viewMode: "gallery",
        onlyPortrait: false,
        onlyValidDna: false,
        appearances: new Set(),
        roles: new Set(),
        countries: new Set(),
        cultures: new Set(),
        religions: new Set(),
        interestGroups: new Set(),
        ideologies: new Set(),
        dlcs: new Set(),
        modChangeKinds: new Set(),
        yearStart: "",
        yearEnd: "",
        sort: "default",
      },
      ctx,
    );
    expect(galleryOnly.map((c) => c.key)).toEqual(["gbr_victoria"]);

    const raAdded = filterAndSortCharacters(
      [victoria, cavour],
      {
        search: "加富尔",
        viewMode: "list",
        onlyPortrait: false,
        onlyValidDna: false,
        appearances: new Set(),
        roles: new Set(),
        countries: new Set(),
        cultures: new Set(),
        religions: new Set(),
        interestGroups: new Set(),
        ideologies: new Set(),
        dlcs: new Set(),
        modChangeKinds: new Set(["added"]),
        yearStart: "",
        yearEnd: "",
        sort: "name",
      },
      ctx,
    );
    expect(raAdded.map((c) => c.key)).toEqual(["ra_cavour"]);
  });

  it("builds directed trait upgrade chains while skipping inexperienced", () => {
    const traits: CharacterTraitRecord[] = [
      { key: "inexperienced", type: "skill", value: 1 },
      {
        key: "basic_offensive_planner",
        type: "skill",
        value: 1,
        replace_keys: ["inexperienced"],
      },
      {
        key: "experienced_offensive_planner",
        type: "skill",
        value: 2,
        replace_keys: ["basic_offensive_planner", "inexperienced"],
      },
      {
        key: "expert_offensive_planner",
        type: "skill",
        value: 3,
        replace_keys: ["experienced_offensive_planner"],
      },
    ];
    const chains = buildCharacterTraitChains(traits);
    expect(chains.has("inexperienced")).toBe(false);
    expect(chains.get("basic_offensive_planner")?.map((t) => t.key)).toEqual([
      "basic_offensive_planner",
      "experienced_offensive_planner",
      "expert_offensive_planner",
    ]);

    const filtered = filterAndSortCharacterTraits(
      traits,
      {
        search: "",
        types: new Set(["skill"]),
        scopes: new Set(),
        modChangeKinds: new Set(),
        sort: "type",
      },
      new Map(traits.map((t) => [t.key, t])),
      mockI18n,
      "vic3",
    );
    expect(filtered.length).toBe(4);

    expect(
      formatTraitModifierValue({ key: "character_popularity_add", value: 25, percent: false }, "zh-Hans"),
    ).toBe("+25");
    expect(
      formatTraitModifierValue({ key: "country_influence_mult", value: 0.1, percent: true }, "zh-Hans"),
    ).toBe("+10%");
    expect(getTraitModifierPolarityClass({ key: "x", polarity: "bad" })).toBe("is-bad");
  });

  it("rejects trait_child and star-branching clusters while preserving transitive linear chains", () => {
    const traits: CharacterTraitRecord[] = [
      // Transitive linear chain (ill -> severly_ill -> deathly_ill)
      { key: "ill", type: "condition", value: 1 },
      { key: "severly_ill", type: "condition", value: 2, replace_keys: ["ill"] },
      { key: "deathly_ill", type: "condition", value: 3, replace_keys: ["ill", "severly_ill"] },
      // RA-style star cluster replacing trait_child
      { key: "trait_child", type: "personality", value: 1 },
      { key: "trait_byzfm_porphyrogenitus", type: "personality", value: 1, replace_keys: ["trait_child"] },
      { key: "trait_grefm_bavarocrat", type: "personality", value: 1, replace_keys: ["trait_child"] },
      { key: "usfp_trait_antiexpansionist", type: "personality", value: 1, replace_keys: ["trait_child"] },
      { key: "usfp_trait_expansionist", type: "personality", value: 1, replace_keys: ["trait_child"] },
      // Generic branching cluster (should also be rejected even without trait_child)
      { key: "branch_root", type: "skill", value: 1 },
      { key: "branch_a", type: "skill", value: 2, replace_keys: ["branch_root"] },
      { key: "branch_b", type: "skill", value: 2, replace_keys: ["branch_root"] },
    ];

    const chains = buildCharacterTraitChains(traits);
    expect(chains.get("ill")?.map((t) => t.key)).toEqual(["ill", "severly_ill", "deathly_ill"]);
    expect(chains.has("trait_child")).toBe(false);
    expect(chains.has("trait_byzfm_porphyrogenitus")).toBe(false);
    expect(chains.has("branch_root")).toBe(false);
    expect(chains.has("branch_a")).toBe(false);

    // Default type sort orders personality -> skill -> condition
    const sorted = filterAndSortCharacterTraits(
      traits,
      { search: "", types: new Set(), scopes: new Set(), modChangeKinds: new Set(), sort: "type" },
      new Map(traits.map((t) => [t.key, t])),
      mockI18n,
      "realism-ai",
    );
    expect(sorted[0].type).toBe("personality");
    expect(sorted[sorted.length - 1].type).toBe("condition");
  });

  it("computes row-aligned responsive grid pagination for gallery and list views", () => {
    // 2500px ultra-wide gallery: 13 cols x 4 rows = 52 (no trailing orphan row)
    expect(computeResponsiveGridPagination("gallery", 2500, 4)).toEqual({ cols: 13, pageSize: 52 });
    // 1380px desktop gallery: 7 cols x 4 rows = 28
    expect(computeResponsiveGridPagination("gallery", 1380, 4)).toEqual({ cols: 7, pageSize: 28 });
    // 2500px list: 7 cols x 6 rows = 42
    expect(computeResponsiveGridPagination("list", 2500, 6)).toEqual({ cols: 7, pageSize: 42 });
    // Mobile single-column list keeps comfortable scroll batch
    expect(computeResponsiveGridPagination("list", 420, 6)).toEqual({ cols: 1, pageSize: 18 });
  });

  it("generates surname-first East Asian names and valid Paradox script snippets", () => {
    const hanPool: NamePoolRecord = {
      key: "han",
      name_zh: "汉",
      name_en: "Han",
      name_format: "last_first",
      name_entry_count: 2,
      name_pools: {
        male_common_first_names: ["Wei"],
        common_last_names: ["Li"],
      },
    };
    const dict = {
      zh: { Wei: "伟", Li: "李" },
      en: { Wei: "Wei", Li: "Li" },
      nativeOverrides: {},
    };
    const generated = generateNameFromPool(
      hanPool,
      dict,
      "zh-Hans",
      { gender: "male", rank: "common" },
      () => 0,
    );
    expect(generated?.zh).toBe("李伟");
    expect(generated?.en).toBe("Li Wei");
    expect(generated?.scriptSnippet).toContain("first_name = Wei");
    expect(generated?.scriptSnippet).toContain("last_name = Li");
    expect(generated?.scriptSnippet).toContain("culture = cu:han");

    const reverseHits = searchNamePoolsWithReverseLookup([hanPool], dict, "伟", "zh-Hans");
    expect(reverseHits).toHaveLength(1);
    expect(reverseHits[0].pool.key).toBe("han");
    expect(reverseHits[0].matchedNames.map((m) => m.zh)).toContain("伟");
  });
});
