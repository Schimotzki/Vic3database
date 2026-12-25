import { describe, expect, it } from "vitest";
import { getCountryDefaultFlagUrl } from "../country-flag-url";
import {
  DEVELOPER_ROUTE,
  isDeveloperEasterEggQuery,
  isDeveloperRoutePath,
  normalizeDeveloperQuery,
} from "../developer-easter-egg";

describe("Developer easter-egg search matcher & route guard", () => {
  it("matches all configured author name variants regardless of case, spaces, or separators", () => {
    const validQueries = [
      "霜月",
      "霜月雪见",
      "霜月雪見",
      "霜月ユキミ",
      "霜月 ユキミ",
      "Yukimi Schimotzki",
      "yukimi schimotzki",
      "SCHIMOTZKI YUKIMI",
      "Shimotsuki Yukimi",
      "shimotsuki-yukimi",
      "Yukimi_Shimotsuki",
      "Yukimi",
      "Shimotsuki",
      "Schimotzki",
    ];
    for (const q of validQueries) {
      expect(isDeveloperEasterEggQuery(q), `Expected match for "${q}"`).toBe(true);
    }
  });

  it("does not falsely match empty strings or ordinary game terms", () => {
    const nonMatching = ["", "   ", "法律", "普鲁士", "霜", "月", "Yukimiya", "Victoria 3", "steel"];
    for (const q of nonMatching) {
      expect(isDeveloperEasterEggQuery(q), `Expected no match for "${q}"`).toBe(false);
    }
    expect(normalizeDeveloperQuery("  Yukimi · Schimotzki ")).toBe("yukimischimotzki");
  });

  it("recognizes /developer and /yukimi route aliases", () => {
    expect(DEVELOPER_ROUTE).toBe("/developer");
    expect(isDeveloperRoutePath("/developer")).toBe(true);
    expect(isDeveloperRoutePath("/yukimi")).toBe(true);
    expect(isDeveloperRoutePath("/about")).toBe(false);
  });

  it("exports lightweight getCountryDefaultFlagUrl independently of country-engine", () => {
    expect(
      getCountryDefaultFlagUrl("GBR", {
        GBR: { tag: "GBR", variants: [{ key: "GBR", image: "assets/flags/GBR.png" }] },
      }),
    ).toContain("GBR");
    expect(getCountryDefaultFlagUrl("", {})).toBe("");
  });
});
