import { describe, expect, it } from "vitest";
import {
  filterGalleryManifestItems,
  findGalleryItemByEventMedia,
  formatGalleryDuration,
  formatGalleryFileSize,
  getGalleryDlcLabel,
  type GalleryManifest,
  type GalleryManifestItem,
} from "../domain/gallery-engine";
import { cleanVic3Markup, entityText, preferWebpAssetUrl, webpFallbackPngUrl } from "../i18n";
import { dedentParadoxScript } from "@/components/PdxScriptCard";

const SAMPLE_ITEMS: GalleryManifestItem[] = [
  {
    id: "ls:victoria3_load_0",
    category: "loadingscreen",
    subCategory: "base",
    mediaType: "image",
    siteScope: "all",
    dlcId: "base",
    fileName: "victoria3_load_0.dds",
    sourceRelPath: "gfx/loadingscreens/victoria3_load_0.dds",
    thumbUrl: "/assets/gallery/thumb/loadingscreens/victoria3_load_0.webp",
    fullUrl: "/assets/gallery/full/loadingscreens/victoria3_load_0.webp",
    width: 3840,
    height: 2160,
    aspectRatio: 1.778,
    aspectBucket: "landscape",
    fileSizeBytes: 1500000,
    titleEn: "Victoria3 Load 0",
  },
  {
    id: "bk2:africa_animism",
    category: "video",
    subCategory: "event",
    mediaType: "video",
    siteScope: "all",
    dlcId: "base",
    fileName: "africa_animism.bk2",
    sourceRelPath: "gfx/event_pictures/africa_animism.bk2",
    videoKey: "africa_animism",
    videoAliases: ["africa_animism"],
    thumbUrl: "/assets/gallery/thumb/video/africa_animism.webp",
    posterUrl: "/assets/gallery/poster/africa_animism.webp",
    fullUrl: "/assets/gallery/video/africa_animism.mp4",
    ready: true,
    width: 1700,
    height: 1200,
    aspectRatio: 1.417,
    aspectBucket: "landscape",
    durationSec: 10,
    fileSizeBytes: 3600000,
    titleEn: "Africa Animism",
    eventIds: ["africa_event.1"],
  },
  {
    id: "bk2:dlc019_menu_video",
    category: "video",
    subCategory: "menu",
    mediaType: "video",
    siteScope: "all",
    dlcId: "dlc019",
    fileName: "menu_video.bk2",
    sourceRelPath: "dlc/dlc019_ip5/gfx/interface/illustrations/frontend/menu_video.bk2",
    thumbUrl: "/assets/gallery/thumb/video/dlc019_menu_video.webp",
    posterUrl: "/assets/gallery/poster/dlc019_menu_video.webp",
    fullUrl: "/assets/gallery/video/dlc019_menu_video.mp4",
    ready: true,
    width: 3840,
    height: 2160,
    aspectRatio: 1.778,
    aspectBucket: "landscape",
    durationSec: 30,
    fileSizeBytes: 24000000,
    titleEn: "Main Menu Background",
  },
  {
    id: "vc-ill:joi_chi_bgm",
    category: "illustration",
    subCategory: "vc_music",
    mediaType: "image",
    siteScope: "vc",
    dlcId: "vc",
    fileName: "joi_chi_bgm.dds",
    sourceRelPath: "vc/gfx/interface/illustrations/music_player/joi_chi_bgm.dds",
    thumbUrl: "/assets/gallery/thumb/vc_music/joi_chi_bgm.webp",
    fullUrl: "/assets/gallery/full/vc_music/joi_chi_bgm.webp",
    width: 1200,
    height: 1200,
    aspectRatio: 1,
    aspectBucket: "square",
    fileSizeBytes: 420000,
    titleEn: "VC Music Cover · Chi",
  },
];

describe("gallery-engine & webp asset helpers", () => {
  it("isolates VC-exclusive covers to victorian-century site only", () => {
    const vanilla = filterGalleryManifestItems({
      items: SAMPLE_ITEMS,
      category: "illustration",
      siteId: "vic3",
      dlc: "all",
      aspect: "all",
      query: "",
    });
    const vc = filterGalleryManifestItems({
      items: SAMPLE_ITEMS,
      category: "illustration",
      siteId: "victorian-century",
      dlc: "all",
      aspect: "all",
      query: "",
    });
    expect(vanilla).toHaveLength(0);
    expect(vc).toHaveLength(1);
    expect(vc[0].id).toBe("vc-ill:joi_chi_bgm");
  });

  it("filters videos by subCategory, DLC, and linked event ID", () => {
    const onlyMenu = filterGalleryManifestItems({
      items: SAMPLE_ITEMS,
      category: "video",
      siteId: "vic3",
      dlc: "all",
      aspect: "all",
      videoSub: "menu",
      query: "",
    });
    expect(onlyMenu.map((i) => i.id)).toEqual(["bk2:dlc019_menu_video"]);

    const byEvent = filterGalleryManifestItems({
      items: SAMPLE_ITEMS,
      category: "video",
      siteId: "vic3",
      dlc: "all",
      aspect: "all",
      query: "africa_event.1",
    });
    expect(byEvent.map((i) => i.id)).toEqual(["bk2:africa_animism"]);
  });

  it("matches event video aliases back to gallery manifest items", () => {
    const manifest: GalleryManifest = {
      version: "1.15.3",
      generatedAt: "2026-12-24T00:00:00Z",
      counts: {
        total: SAMPLE_ITEMS.length,
        loadingscreen: 1,
        video: 2,
        videoReady: 2,
        illustration: 1,
        vcExclusive: 1,
      },
      items: SAMPLE_ITEMS,
    };
    const found = findGalleryItemByEventMedia(manifest, "africa_animism", "video");
    expect(found?.id).toBe("bk2:africa_animism");
  });

  it("preserves official English DLC names and formats size/duration cleanly", () => {
    expect(getGalleryDlcLabel("dlc018", "zh-Hans")).toBe("The Great Wave");
    expect(getGalleryDlcLabel("dlc019", "zh-Hans")).toBe("State and Revolution");
    expect(formatGalleryDuration(10)).toBe("10.0s");
    expect(formatGalleryDuration(75)).toBe("1:15");
    expect(formatGalleryFileSize(512 * 1024)).toBe("512 KB");
    expect(formatGalleryFileSize(3 * 1024 * 1024)).toBe("3.00 MB");
  });

  it("converts converted PNG asset paths to WebP while leaving unrelated paths untouched", () => {
    expect(preferWebpAssetUrl("assets/flags/GBR/GBR.png")).toBe("assets/flags/GBR/GBR.webp");
    expect(preferWebpAssetUrl("/vc/assets/flags/GBR/GBR.png")).toBe("/vc/assets/flags/GBR/GBR.png");
    expect(preferWebpAssetUrl("/vc/assets/prestige-goods/pg_test.png")).toBe("/vc/assets/prestige-goods/pg_test.webp");
    expect(preferWebpAssetUrl("/assets/laws/law_test.png")).toBe("/assets/laws/law_test.webp");
    expect(preferWebpAssetUrl("/assets/companies/company_krupp.png")).toBe("/assets/companies/company_krupp.png");
    expect(preferWebpAssetUrl("/assets/ideologies/socialist.png")).toBe("/assets/ideologies/socialist.png");
    expect(preferWebpAssetUrl("/assets/concept-icons/state.png")).toBe("/assets/concept-icons/state.png");
    expect(webpFallbackPngUrl("/assets/flags/GBR/GBR.webp")).toBe("/assets/flags/GBR/GBR.png");
  });

  it("resolves official GetDefine / GetBattleCondition macros and missing VC modifier fallbacks", () => {
    expect(
      cleanVic3Markup(
        "每[GetDefine('NPops','INDIVIDUALS_PER_POP_INFRASTRUCTURE')|vK]人口产生的基础设施",
        "zh-Hans",
      ),
    ).toBe("每100K人口产生的基础设施");
    expect(
      cleanVic3Markup(
        "Infrastructure per [GetDefine('NPops','INDIVIDUALS_PER_POP_INFRASTRUCTURE')|vK] Pops",
        "en",
      ),
    ).toBe("Infrastructure per 100K Pops");
    expect(
      cleanVic3Markup("[GetBattleCondition('battle_condition_charted_terrain').GetName] 概率", "zh-Hans"),
    ).toBe("地形勘测 概率");
    expect(
      cleanVic3Markup("[GetBattleCondition('battle_condition_lost').GetName] Chance", "en"),
    ).toBe("Lost Chance");

    const enRuntime = {
      locale: "en" as const,
      uiMessages: {},
      dataMessages: {
        "company:company_benz_cie:unit_combat_unit_type_light_tanks_offense_mult.name": "",
      },
    };
    expect(
      entityText(
        enRuntime,
        {
          key: "unit_combat_unit_type_light_tanks_offense_mult",
          loc: { name: "company:company_benz_cie:unit_combat_unit_type_light_tanks_offense_mult.name" },
        },
        "name",
      ),
    ).toBe("Light Tanks Offense");
    expect(
      entityText(
        { locale: "zh-Hans", uiMessages: {}, dataMessages: { "a.name": "state_manchu_standard_of_living_add" } },
        { key: "state_manchu_standard_of_living_add", loc: { name: "a.name" } },
        "name",
      ),
    ).toBe("满的生活水平");
  });

  it("dedents extracted Paradox script blocks with nested trailing tabs", () => {
    const raw =
      "trigger = {\n\t\t\tcoa_def_communist_flag_trigger = yes\n\t\t\tscope:actor ?= { capital ?= { state_region = s:STATE_LANCASHIRE } }\n\t\t}";
    expect(dedentParadoxScript(raw)).toBe(
      "trigger = {\n\tcoa_def_communist_flag_trigger = yes\n\tscope:actor ?= { capital ?= { state_region = s:STATE_LANCASHIRE } }\n}",
    );
  });
});
