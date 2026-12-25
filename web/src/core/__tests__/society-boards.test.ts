import { describe, expect, it } from "vitest";
import {
  buildEventReverseTriggers,
  buildJournalActivationSources,
  extractActivatedJournalIds,
  extractJournalMechanicsSummary,
  extractRequiredDlcIdsFromScript,
  filterAndGroupDecisions,
  filterAndGroupEvents,
  filterAndGroupJournals,
  formatContentScript,
  formatEventPlacement,
  formatReadableContentText,
  formatTimeoutLabel,
  getEventDlcInfo,
  getEventTitle,
  getSocietyModChange,
  mergeUnifiedEvents,
  normalizeEventType,
  parseDynamicContentSegments,
  parseSocietyRoute,
  resolveContentIconUrl,
  stripVic3ContentMacros,
} from "@/core/domain/society-engine";
import type { DecisionRecord, EventRecord, JournalEntryRecord } from "@/core/types";

describe("Society & Content Engine (Journals, Events, Decisions)", () => {
  it("parses journal, event, and decision routes cleanly", () => {
    expect(parseSocietyRoute("/journal")).toEqual({ tab: "journal", itemId: "" });
    expect(parseSocietyRoute("/journal/je_abolish_monarchy")).toEqual({
      tab: "journal",
      itemId: "je_abolish_monarchy",
    });
    expect(parseSocietyRoute("/event/1848.1")).toEqual({ tab: "event", itemId: "1848.1" });
    expect(parseSocietyRoute("/decision/revive_olympic_games_decision")).toEqual({
      tab: "decision",
      itemId: "revive_olympic_games_decision",
    });
  });

  it("strips @icon!, #formatting, [Concept(...)], bare [concept_*], and $var$ macros thoroughly", () => {
    const dataMessages = {
      concept_war: "战争",
      concept_wealth: "财富",
      custom_key: "加拿大宪法",
    };

    expect(
      stripVic3ContentMacros(
        "自18世纪中叶以来#O #B 阿尔萨斯洛林#!#!便以其#B 丰富的#v @slaves!奴隶#!与[concept_wealth]和[Concept('concept_ruler','统治者')]闻名",
        dataMessages,
      ),
    ).toBe("自18世纪中叶以来阿尔萨斯洛林便以其丰富的奴隶与财富和统治者闻名");

    expect(
      stripVic3ContentMacros(
        "根据#V $custom_key$#!规定，这[concept_war]将由#yellow 加拿大#!承担。",
        dataMessages,
      ),
    ).toBe("根据加拿大宪法规定，这战争将由加拿大承担。");

    // Official Victoria 3 concept dictionary resolution without needing dataMessages
    expect(
      stripVic3ContentMacros(
        "向俄罗斯王位和[concept_government]的所有继承者宣告，警惕$concept_decentralized_nations$。",
        undefined,
        "zh-Hans",
      ),
    ).toBe("向俄罗斯王位和政府的所有继承者宣告，警惕松散部族。");
    expect(
      stripVic3ContentMacros(
        "Preserve the [concept_government] against [concept_civil_war].",
        undefined,
        "en",
      ),
    ).toBe("Preserve the Government against Civil War.");

    // Compound #tooltippable;tooltip:... wrappers (common in VC journals)
    expect(
      stripVic3ContentMacros(
        "使得现存的#tooltippable;tooltip:[ROOT.GetCountry.GetTooltipTag],civil_service_system_modifier_effects_tt 文官制度#!沦为少数人的猎物",
        undefined,
        "zh-Hans",
      ),
    ).toBe("使得现存的文官制度沦为少数人的猎物");

    expect(
      formatReadableContentText(
        "议席为[SCOPE.sScriptValue('seat_val').GetValue|0]席",
        "zh-Hans",
      ),
    ).toBe("议席为（当前数值）席");
  });

  it("parses dynamic runtime expressions into bilingual hoverable segments", () => {
    const raw =
      "审判[ROOT.GetCountry.GetRuler.GetPrimaryRoleTitle][ROOT.GetCountry.GetRuler.GetFirstName]，保卫[ROOT.GetCountry.GetName]的[SCOPE.sGoods('coal_scope').GetName]";

    const zhSegs = parseDynamicContentSegments(raw, "zh-Hans");
    expect(zhSegs.filter((s) => s.kind === "dynamic").map((s) => s.label)).toEqual([
      "统治者头衔",
      "统治者名",
      "当前国家",
      "煤炭",
    ]);

    const enText = formatReadableContentText(raw, "en");
    expect(enText).toContain("(ruler title)");
    expect(enText).toContain("(ruler first name)");
    expect(enText).toContain("(current country)");
    expect(enText).toContain("(coal)");

    // Static entity & named party resolution + GetCustom specific official labels & variants
    const entityMsgs = {
      "ideology:ideology_utilitarian_leader.name": "功利主义者",
      "party:party_agrarian.name": "农业党",
    };
    expect(
      formatReadableContentText(
        "通过奉行[GetIdeology('ideology_utilitarian_leader').GetName]的方法，支持[SCOPE.sParty('sps_agrarian_party').GetName]；[SCOPE.sCountry('rival_gp_scope').GetCustom('afghanistan_delineation_northern_proposal')]",
        "zh-Hans",
        entityMsgs,
      ),
    ).toBe("通过奉行（功利主义者角色）的方法，支持（农业党）；（阿富汗北部边界提议）");

    const customSegs = parseDynamicContentSegments(
      "[SCOPE.GetRootScope.GetCountry.GetCustom('afghanistan_delineation_threaten_reprisals')]",
      "zh-Hans",
    );
    expect(customSegs[0]).toMatchObject({
      kind: "dynamic",
      label: "可选：军事报复威胁",
      optional: true,
    });
    if (customSegs[0].kind === "dynamic") {
      expect(customSegs[0].variants?.[0]).toContain("军事力量打击");
    }

    // SelectLocalization fallback resolution & VC glossary concepts
    const selMsgs = {
      "country:JAP.name": "日本",
      movement_socialist: "社会主义运动",
    };
    expect(
      formatReadableContentText(
        "关于[SelectLocalization(SCOPE.sCountry('japan_scope').IsValid, SCOPE.sCountry('japan_scope').GetName, 'JAP')]与[SelectLocalization(SCOPE.sPoliticalMovement('s').IsValid, SCOPE.sPoliticalMovement('s').GetName, 'movement_socialist')]",
        "zh-Hans",
        selMsgs,
      ),
    ).toBe("关于（日本（或相关国家））与（社会主义运动）");
    expect(
      stripVic3ContentMacros(
        "自[glossary_joi_napoleonic_wars]与[glossary_joi_battle_of_plassey]以来，[concept_indian_subcontinent]的[concept_bureaucrats]掌控着[concept_convoys]。",
        undefined,
        "zh-Hans",
      ),
    ).toBe("自拿破仑战争与普拉西战役以来，印度次大陆的官僚掌控着运输船。");
  });

  it("resolves vanilla and VC-only journal/event icons with zero broken paths", () => {
    expect(
      resolveContentIconUrl("gfx/interface/icons/event_icons/waving_flag.dds", "vic3"),
    ).toBe("/assets/event-icons/event_icons/waving_flag.webp");
    expect(
      resolveContentIconUrl("gfx/interface/icons/joi_icons/westminster_journal.png", "victorian-century"),
    ).toBe("/vc/assets/event-icons/joi_icons/westminster_journal.png");
    expect(
      resolveContentIconUrl("gfx/interface/icons/law_icons/freedom_of_conscience.dds", "victorian-century"),
    ).toBe("/vc/assets/event-icons/law_icons/freedom_of_conscience.webp");
  });

  it("extracts journal mechanics (progressbar, timeout, pulses, buttons, outcomes) and filters properly", () => {
    const sampleJournal: JournalEntryRecord = {
      id: "je_abolish_monarchy",
      group: "je_group_internal_affairs",
      icon: "gfx/interface/icons/event_icons/event_portrait.dds",
      progressbar: true,
      timeout: "1825",
      outcomes: [{ header: "je_standard_completion_header" }, { flags: ["timeout"] }],
      triggered_event_ids: ["1848.2", "1848.2"],
      country_scope: ["FRA"],
      raw: `je_abolish_monarchy = {
        on_monthly_pulse = { effect = { } }
        scripted_button = btn_proclaim_republic
        modifiers_while_active = { mod_test }
      }`,
      locales: {
        zhHans: { name: "消灭君主制", reason: "废除世袭统治。" },
        en: { name: "Stamp Out Monarchism", reason: "Remove hereditary rule." },
      },
      vc_change_kind: "adjusted",
    };

    const summary = extractJournalMechanicsSummary(sampleJournal);
    expect(summary.hasProgressbar).toBe(true);
    expect(summary.timeoutDays).toBe(1825);
    expect(summary.pulses).toEqual(["monthly"]);
    expect(summary.scriptedButtons).toEqual(["btn_proclaim_republic"]);
    expect(summary.outcomeCount).toBe(2);
    expect(summary.hasModifiersWhileActive).toBe(true);
    expect(summary.triggeredEventIds).toEqual(["1848.2"]);
    expect(formatTimeoutLabel(1825, "1825", "zh-Hans")).toBe("5 年（1825 天）");
    expect(formatTimeoutLabel(1825, "1825", "en")).toBe("5y (1825d)");

    const groups = [
      { id: "je_group_internal_affairs", locales: { zhHans: { name: "内政" }, en: { name: "Internal Affairs" } } },
    ];
    const grouped = filterAndGroupJournals(
      [sampleJournal],
      groups,
      { search: "君主", groupKey: "all", feature: "pulse", modChange: "adjusted" },
      "zh-Hans",
      "victorian-century",
    );
    expect(grouped).toHaveLength(1);
    expect(grouped[0].groupName).toBe("内政");
    expect(grouped[0].items).toHaveLength(1);
  });

  it("merges vanilla dual event chunks losslessly and normalizes dirty VC event_type strings", () => {
    expect(normalizeEventType("country_event·")).toBe("country_event");
    expect(normalizeEventType("state_event")).toBe("state_event");
    expect(normalizeEventType("")).toBe("(empty)");

    const fromEventsChunk: EventRecord[] = [
      {
        id: "event:1848.1",
        key: "1848.1",
        namespace: "1848",
        event_type: "country_event",
        script: { trigger: "trigger = { has_law = law_type:law_monarchy }", after: "after = { }" },
        options: [{ name_key: "1848.1.a", default_option: true, script: "option = { name = 1848.1.a }" }],
        locales: { zhHans: { title: "审判君主" }, en: { title: "The Trial" } },
      },
    ];
    const fromContentChunk: EventRecord[] = [
      {
        id: "1848.1",
        script_key: "1848.1",
        namespace: "1848",
        event_type: "country_event·",
        raw: "1848.1 = { type = country_event }",
        group_locales: { zhHans: "人民之春", en: "Springtime of the Peoples" },
        country_scope: ["FRA"],
        vc_change_kind: "added",
      },
    ];

    const merged = mergeUnifiedEvents(fromEventsChunk, fromContentChunk);
    expect(merged).toHaveLength(1);
    expect(merged[0].key).toBe("1848.1");
    expect(merged[0].event_type).toBe("country_event");
    expect(merged[0].script?.after).toBe("after = { }");
    expect(merged[0].raw).toContain("1848.1 =");
    expect(merged[0].group_locales?.zhHans).toBe("人民之春");
    expect(getEventTitle(merged[0], "zh-Hans")).toBe("审判君主");

    const filtered = filterAndGroupEvents(
      merged,
      {
        search: "",
        eventType: "country_event",
        flavorKind: "all",
        hiddenMode: "visible_only",
        groupKey: "1848",
        modChange: "added",
      },
      "zh-Hans",
      "victorian-century",
    );
    expect(filtered).toHaveLength(1);
    expect(filtered[0].groupTitle).toBe("人民之春");

    expect(formatEventPlacement("root", "zh-Hans")).toBe("触发主体 (root)");
    expect(formatEventPlacement("scope:coal_scope.capital", "zh-Hans")).toBe("煤炭首都");
    expect(formatEventPlacement("scope:current_expedition_location", "zh-Hans")).toBe("当前探险地点");
    expect(formatEventPlacement("scope:arab_bureaux_state", "zh-Hans")).toBe("阿拉伯事务局地区");
    expect(formatEventPlacement("scope:paris_scope", "en")).toBe("Paris");
  });

  it("filters decisions and enforces strict non-bubble-up mod change badges", () => {
    const decisionVanilla: DecisionRecord = {
      id: "revive_olympic_games_decision",
      source_file: "common/decisions/00_decisions.txt",
      group_locales: { zhHans: "通用决议", en: "Decisions" },
      locales: {
        zhHans: { name: "重启奥林匹克运动会", desc: "重启古代奥林匹克运动会。" },
        en: { name: "Revive the Olympic Games", desc: "Revive ancient games." },
      },
      vc_change_kind: "adjusted",
      vc_change_fields: ["related_countries"],
    };

    // Non-intrinsic field only -> must NOT bubble up mod badge
    expect(getSocietyModChange(decisionVanilla, "victorian-century")).toBeNull();
    // Base game site -> must ALWAYS be null
    expect(getSocietyModChange({ id: "x", vc_change_kind: "added" }, "vic3")).toBeNull();
    // Intrinsic added decision on VC -> shows VC added badge
    expect(getSocietyModChange({ id: "vc_dec", vc_change_kind: "added" }, "victorian-century")).toEqual({
      source: "VC",
      kind: "added",
      fields: undefined,
    });

    const grouped = filterAndGroupDecisions(
      [decisionVanilla],
      { search: "奥林匹克", groupKey: "all", modChange: "all" },
      "zh-Hans",
      "vic3",
    );
    expect(grouped).toHaveLength(1);
    expect(grouped[0].groupLabel).toBe("通用决议");
    expect(formatContentScript("a = { b = 1 }")).toContain("  b = 1");

    // Reverse trigger lookup: Journal + Decision + Upstream Event -> Target Event (dedup & no self-ref)
    const revMap = buildEventReverseTriggers(
      [{ id: "je_abolish_monarchy", triggered_event_ids: ["1848.2", "1848.2"] }],
      mergeUnifiedEvents([], [
        { id: "1848.1", triggered_event_ids: ["1848.2"] },
        { id: "1848.2", triggered_event_ids: ["1848.2"] },
      ]),
      [{ id: "dec_test", triggered_event_ids: ["1848.2"] }],
    );
    expect(revMap.get("1848.2")).toEqual([
      { kind: "journal", id: "je_abolish_monarchy" },
      { kind: "decision", id: "dec_test" },
      { kind: "event", id: "1848.1" },
    ]);
  });

  it("handles [Nbsp], TimeKeeper year, GetCityHubName, pronouns, expanded GetCustom, and event DLC/fire_only_once", () => {
    expect(
      formatReadableContentText(
        "[Nbsp]在[TimeKeeper.GetCurrentDate.Format('y年')]，[SCOPE.sState('capital_scope').GetCityHubName]的[SCOPE.GetRootScope.GetCountry.GetCustom('country_legislature_name')]由[SCOPE.sCharacter('agitator_scope').GetSheHe]主持。",
        "zh-Hans",
      ),
    ).toBe("在（当前年份），（首都城市）的（国家立法机构）由（他/她）主持。");

    expect(
      formatReadableContentText(
        "Consolidate the [SCOPE.GetRootScope.GetCountry.GetCustom('french_dynasty')] dynasty and [SCOPE.sCharacter('ruler_scope').GetHerHis] realm.",
        "en",
      ),
    ).toBe("Consolidate the (French dynasty) dynasty and (his/her) realm.");

    const evs = mergeUnifiedEvents(
      [
        {
          id: "algeria_events.6",
          key: "algeria_events.6",
          fire_only_once: true,
          dlc: ["dlc010", "dlc019", "dlc019"],
        } as unknown as EventRecord,
      ],
      [],
    );
    expect(evs[0].fire_only_once).toBe(true);
    expect(evs[0].dlc_ids).toEqual(["dlc010", "dlc019"]);
    expect(getEventDlcInfo("dlc010")).toEqual({
      id: "dlc010",
      name: "Sphere of Influence",
      iconUrl: "/assets/dlc/dlc010.webp",
    });

    const dlcFiltered = filterAndGroupEvents(
      evs,
      { search: "Sphere of Influence", eventType: "all", dlc: "dlc010", flavorKind: "all", hiddenMode: "all", groupKey: "all", modChange: "all" },
      "zh-Hans",
      "vic3",
    );
    expect(dlcFiltered).toHaveLength(1);
    const dlcMiss = filterAndGroupEvents(
      evs,
      { search: "", eventType: "all", dlc: "dlc004", flavorKind: "all", hiddenMode: "all", groupKey: "all", modChange: "all" },
      "zh-Hans",
      "vic3",
    );
    expect(dlcMiss).toHaveLength(0);
  });

  it("builds bidirectional add_journal_entry index and extracts positive has_dlc_feature requirements", () => {
    expect(
      extractRequiredDlcIdsFromScript(
        "OR = { has_dlc_feature = ep1_content has_dlc_feature = ip5_content } NOT = { has_dlc_feature = ep2_content }",
      ),
    ).toEqual(["dlc010", "dlc019"]);

    expect(
      extractActivatedJournalIds(
        "add_journal_entry = { type = je_suez_survey }\n# add_journal_entry = { type = je_commented }",
      ),
    ).toEqual(["je_suez_survey"]);

    const actMap = buildJournalActivationSources(
      [{ id: "je_suez_survey" }, { id: "je_upstream", raw: "add_journal_entry = { type = je_suez_survey }" }],
      mergeUnifiedEvents([], [{ id: "suez.1", raw: "add_journal_entry = { type = je_suez_survey }" }]),
      [{ id: "suez_survey_decision", when_taken_raw: "add_journal_entry = { type = je_suez_survey }" }],
    );
    expect(actMap.get("je_suez_survey")).toEqual([
      { kind: "decision", id: "suez_survey_decision" },
      { kind: "journal", id: "je_upstream" },
      { kind: "event", id: "suez.1" },
    ]);
  });
});
