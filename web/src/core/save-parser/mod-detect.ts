import type { SiteId } from "../types";
import type { SaveModHint } from "./types";

interface ModSignatureRule {
  siteId: SiteId;
  modNamePatterns: RegExp[];
  entityKeyPatterns: RegExp[];
  label: string;
}

const SUBSITE_MOD_RULES: readonly ModSignatureRule[] = [
  {
    siteId: "victorian-century",
    label: "Victorian Century (VC)",
    modNamePatterns: [
      /victorian\s*century/i,
      /维多利亚世纪/,
      /維多利亞世紀/,
      /\bvc\b.*(?:mod|overhaul|edition)/i,
    ],
    entityKeyPatterns: [
      /^company_vc_/i,
      /^building_vc_/i,
      /^law_vc_/i,
      /^pm_vc_/i,
      /^vc_/,
    ],
  },
  {
    siteId: "tr-rr-compat",
    label: "TR-RR Compatibility",
    modNamePatterns: [
      /tr[\s_-]*rr/i,
      /tech\s*&?\s*res.*real[\s-]*world/i,
    ],
    entityKeyPatterns: [/^tr_rr_/i],
  },
  {
    siteId: "real-world-resources",
    label: "Explorable Real-World Resources (ERWR)",
    modNamePatterns: [
      /explorable\s+real[\s-]*world\s+resources/i,
      /real[\s-]*world\s+resources/i,
      /\berwr\b/i,
      /真实世界资源/,
    ],
    entityKeyPatterns: [/^erwr_/i, /^bg_erwr_/i, /^building_erwr_/i],
  },
  {
    siteId: "realism-ai",
    label: "Realism AI (RA)",
    modNamePatterns: [/realism\s*ai/i, /\bra_character/i],
    entityKeyPatterns: [/^ra_/, /^building_ra_/i],
  },
];

/**
 * Detects enabled mods and recommends a matching Vic3 Database subsite (VC / ERWR / RA / TR-RR)
 * when the save's mod metadata or script key signatures clearly match a supported subsite.
 */
export function detectSaveModHint(input: {
  detectedMods?: string[];
  entityKeys?: Iterable<string>;
  rawMetaStrings?: Iterable<string>;
}): SaveModHint {
  const detectedMods = Array.from(
    new Set((input.detectedMods || []).map((s) => s.trim()).filter(Boolean)),
  );
  const allNames = [...detectedMods, ...(input.rawMetaStrings ? Array.from(input.rawMetaStrings) : [])];
  const entityKeyList = input.entityKeys ? Array.from(input.entityKeys) : [];

  const matchedReasons: string[] = [];
  let recommendedSiteId: SiteId | null = null;

  for (const rule of SUBSITE_MOD_RULES) {
    let hit = false;
    for (const modName of allNames) {
      if (rule.modNamePatterns.some((re) => re.test(modName))) {
        matchedReasons.push(`meta:${rule.label}`);
        hit = true;
        break;
      }
    }
    if (!hit && entityKeyList.length > 0) {
      for (const key of entityKeyList) {
        if (rule.entityKeyPatterns.some((re) => re.test(key))) {
          matchedReasons.push(`key:${key}`);
          hit = true;
          break;
        }
      }
    }
    if (hit && !recommendedSiteId) {
      recommendedSiteId = rule.siteId;
    }
  }

  return {
    detectedMods,
    recommendedSiteId,
    matchedReasons,
  };
}
