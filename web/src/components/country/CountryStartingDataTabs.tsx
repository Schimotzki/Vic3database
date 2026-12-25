import { isChineseLocale } from "@/core/locales-config";
import { EntityPill } from "@/components/EntityPill";
import { useApp } from "@/core/app-context";
import {
  isCountryFlagTrue,
  summarizeCountryStartingResources,
  technologyIconUrl,
} from "@/core/domain/country-engine";
import { entityText, formatNumber, lawIconUrl, localizedCompare, tLocale, pickBilingualText } from "@/core/i18n";
import { buildingIconUrlByKey, getResourceDisplayName } from "@/core/map/map-layers";
import type {
  BuildingRecord,
  CountryRecord,
  CountryStartingDiplomacyRecord,
  CountryStartingLawRecord,
  LawAmendmentRecord,
  LawGroupRecord,
  StateRegionRecord,
  TechnologyRecord,
} from "@/core/types";

interface CountryResourcesTabProps {
  country: CountryRecord;
  byStateRegion: ReadonlyMap<string, StateRegionRecord>;
  byBuilding: ReadonlyMap<string, BuildingRecord>;
}

interface CountryTechnologyTabProps {
  country: CountryRecord;
  technologies: TechnologyRecord[];
  loading?: boolean;
}

interface CountryLawsTabProps {
  country: CountryRecord;
  lawGroupsByKey: ReadonlyMap<string, LawGroupRecord>;
  amendmentsByKey: ReadonlyMap<string, LawAmendmentRecord>;
  loading?: boolean;
}

interface CountryDiplomacyTabProps {
  country: CountryRecord;
  byTag: ReadonlyMap<string, CountryRecord>;
}

export function CountryResourcesTab({
  country,
  byStateRegion,
  byBuilding,
}: CountryResourcesTabProps) {
  const { i18n, locale, t } = useApp();
  const summary = summarizeCountryStartingResources(country, byStateRegion);

  const labelForResource = (key: string) => getResourceDisplayName(key, i18n, byBuilding);

  return (
    <div className="v2-country-tab-stack">
      <section className="v2-card v2-country-section">
        <div className="v2-country-section-head">
          <h3>{t("board.country.tabs.resources", "Resources")}</h3>
        </div>
        <p className="v2-country-status-note">
          {t(
            "board.country.resourcesDescription",
            "Aggregates starting 1836 territory population, arable land, and state-region resources.",
          )}
        </p>

        <div className="v2-country-kpi-row">
          <div className="v2-country-kpi">
            <span>{t("board.country.startingPopulation", "Starting Population")}</span>
            <strong className="v2-num">{formatNumber(summary.population, locale, 0)}</strong>
          </div>
          <div className="v2-country-kpi">
            <span>{t("board.country.startingStateCount", "Starting States")}</span>
            <strong className="v2-num">{formatNumber(summary.stateCount, locale, 0)}</strong>
          </div>
          <div className="v2-country-kpi">
            <span>{t("board.country.arableLand", "Arable Land")}</span>
            <strong className="v2-num">{formatNumber(summary.arableLand, locale, 0)}</strong>
          </div>
        </div>

        {summary.splitResourceExcluded ? (
          <p className="v2-country-split-note">
            {t(
              "board.country.splitResourceNote",
              "Split states count only this country's population; resource caps and arable land remain whole-state totals.",
            )}
          </p>
        ) : null}

        {summary.cappedResources.length === 0 &&
        summary.discoverableResources.length === 0 &&
        summary.arableResources.length === 0 ? (
          <p className="v2-muted v2-compact-empty">{t("ui.none", "None")}</p>
        ) : (
          <div className="v2-country-resource-grid">
            {summary.cappedResources.length > 0 ? (
              <div className="v2-country-resource-col">
                <h4>{tLocale(locale, "v2.ui.89014426", "Capped Resources")}</h4>
                <div className="v2-country-resource-rows">
                  {summary.cappedResources.map((item) => {
                    const icon = buildingIconUrlByKey(item.key);
                    return (
                      <div key={item.key} className="v2-country-resource-row">
                        <span className="v2-country-resource-name">
                          {icon ? (
                            <img
                              src={icon}
                              alt=""
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                          ) : null}
                          <span>{labelForResource(item.key)}</span>
                        </span>
                        <strong className="v2-num">{formatNumber(item.amount, locale, 0)}</strong>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {summary.discoverableResources.length > 0 ? (
              <div className="v2-country-resource-col">
                <h4>{tLocale(locale, "v2.ui.570f263b", "Discoverable Resources")}</h4>
                <div className="v2-country-resource-rows">
                  {summary.discoverableResources.map((item) => {
                    const icon = buildingIconUrlByKey(item.key);
                    const disc = item.discoveredAmount || 0;
                    const undisc = item.undiscoveredAmount || 0;
                    return (
                      <div key={item.key} className="v2-country-resource-row">
                        <span className="v2-country-resource-name">
                          {icon ? (
                            <img
                              src={icon}
                              alt=""
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                          ) : null}
                          <span>{labelForResource(item.key)}</span>
                        </span>
                        <strong className="v2-num">
                          {formatNumber(item.amount, locale, 0)}
                          {disc > 0 || undisc > 0 ? (
                            <small className="v2-muted">
                              {" "}
                              ({formatNumber(disc, locale, 0)}+{formatNumber(undisc, locale, 0)})
                            </small>
                          ) : null}
                        </strong>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {summary.arableResources.length > 0 ? (
              <div className="v2-country-resource-col">
                <h4>{tLocale(locale, "v2.ui.fda96617", "Agricultural Potential (States)")}</h4>
                <div className="v2-country-resource-rows">
                  {summary.arableResources.map((item) => {
                    const icon = buildingIconUrlByKey(item.key);
                    return (
                      <div key={item.key} className="v2-country-resource-row">
                        <span className="v2-country-resource-name">
                          {icon ? (
                            <img
                              src={icon}
                              alt=""
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                          ) : null}
                          <span>{labelForResource(item.key)}</span>
                        </span>
                        <strong className="v2-num">
                          {tLocale(locale, "v2.ui.b6439e04", "{v0} states", { v0: formatNumber(item.stateCount, locale, 0) })}
                        </strong>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}

export function CountryTechnologyTab({
  country,
  technologies,
  loading = false,
}: CountryTechnologyTabProps) {
  const { i18n, locale, t } = useApp();
  const existsAtStart = isCountryFlagTrue(country.existsAtStart);

  if (!existsAtStart) {
    return (
      <section className="v2-card v2-country-section">
        <h3>{t("board.country.tabs.technology", "Technology")}</h3>
        <p className="v2-country-status-note is-unavailable">
          {t(
            "board.country.startingDataNotPresent",
            "This country does not exist in 1836; no starting technology data is available.",
          )}
        </p>
      </section>
    );
  }

  if (loading && technologies.length === 0) {
    return (
      <section className="v2-card v2-country-section">
        <h3>{t("board.country.tabs.technology", "Technology")}</h3>
        <p className="v2-muted v2-compact-empty">
          {tLocale(locale, "v2.ui.4163414a", "Loading technology data…")}
        </p>
      </section>
    );
  }

  const researched = new Set<string>([
    ...(country.startingTechnologyTemplateTechnologies || []).map((x) => x.key),
    ...(country.startingTechnologies || []).map((x) => x.key),
  ]);
  for (const tech of technologies) {
    if (tech.era && (country.startingTechnologyEras || []).includes(tech.era)) {
      researched.add(tech.key);
    }
  }

  const era1Techs = technologies.filter((x) => x.era === "era_1");
  const era1Complete = era1Techs.length > 0 && era1Techs.every((x) => researched.has(x.key));

  const visibleEras = ["era_1", "era_2", "era_3"].filter((era) => {
    const items = technologies.filter((x) => x.era === era);
    if (!items.length) return false;
    const count = items.filter((x) => researched.has(x.key)).length;
    return era === "era_1" ? count < items.length : count > 0;
  });

  const categories = [
    { key: "production", label: t("board.country.technologyCategory.production", "Production") },
    { key: "military", label: t("board.country.technologyCategory.military", "Military") },
    { key: "society", label: t("board.country.technologyCategory.society", "Society") },
  ];

  const hasAnyStartingData =
    country.startingTechnologyTier != null ||
    researched.size > 0 ||
    (country.startingTechnologyEras && country.startingTechnologyEras.length > 0);

  return (
    <section className="v2-card v2-country-section">
      <div className="v2-country-section-head">
        <h3>{t("board.country.tabs.technology", "Technology")}</h3>
        <span className="v2-muted">
          {t("board.country.startingDataAvailable", "1836 Starting Data")}
        </span>
      </div>

      {!hasAnyStartingData ? (
        <p className="v2-muted v2-compact-empty">
          {tLocale(locale, "v2.ui.46a520eb", "Starting technology snapshot is not included in this dataset version.")}
        </p>
      ) : (
        <>
          <div className="v2-country-tech-meta">
            {country.startingTechnologyTier != null ? (
              <span className="v2-tag is-accent">
                {t("board.country.startingTechnologyTier", "Starting Tech Tier")}
                {tLocale(locale, "ui.colon", ": ")}
                {t(
                  "board.country.startingTechnologyTierValue",
                  tLocale(locale, "v2.ui.724be29f", "Tier {v0}", { v0: country.startingTechnologyTier }),
                  { value: country.startingTechnologyTier },
                )}
              </span>
            ) : null}
            <span className="v2-tag is-positive v2-num">
              {tLocale(locale, "v2.ui.1a95e587", "{v0} unlocked", { v0: formatNumber(researched.size, locale, 0) })}
            </span>
            {era1Complete ? (
              <span className="v2-tag is-accent">
                {t("board.country.technologyEraOneComplete", "All Era I Unlocked")}
              </span>
            ) : null}
          </div>

          <div className="v2-tech-era-stack">
            {visibleEras.map((era) => (
              <div key={era} className="v2-tech-era-box">
                <h4>{t(`enum.technologyEra.${era}`, era.replace("_", " ").toUpperCase())}</h4>
                <div className="v2-tech-cat-grid">
                  {categories.map((cat) => {
                    const items = technologies
                      .filter((x) => x.era === era && x.category === cat.key)
                      .sort(
                        (a, b) =>
                          Number(a.sort_order ?? Number.MAX_SAFE_INTEGER) -
                            Number(b.sort_order ?? Number.MAX_SAFE_INTEGER) ||
                          a.key.localeCompare(b.key),
                      );
                    return (
                      <div key={cat.key} className="v2-tech-cat-col">
                        <h5>{cat.label}</h5>
                        <div className="v2-tech-list">
                          {items.map((tech) => {
                            const unlocked = researched.has(tech.key);
                            const icon = technologyIconUrl(tech.icon);
                            const label = entityText(i18n, tech, "name", tech.key);
                            return (
                              <div
                                key={tech.key}
                                className={`v2-tech-item ${unlocked ? "is-researched" : "is-unresearched"}`}
                                title={label}
                              >
                                {icon ? (
                                  <img
                                    src={icon}
                                    alt=""
                                    loading="lazy"
                                    onError={(e) => {
                                      e.currentTarget.style.display = "none";
                                    }}
                                  />
                                ) : null}
                                <span>{label}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export function CountryLawsTab({
  country,
  lawGroupsByKey,
  amendmentsByKey,
  loading = false,
}: CountryLawsTabProps) {
  const { i18n, locale, navigate, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const existsAtStart = isCountryFlagTrue(country.existsAtStart);

  if (!existsAtStart) {
    return (
      <section className="v2-card v2-country-section">
        <h3>{t("board.country.tabs.laws", "Laws")}</h3>
        <p className="v2-country-status-note is-unavailable">
          {t(
            "board.country.startingDataNotPresent",
            "This country does not exist in 1836; no starting law data is available.",
          )}
        </p>
      </section>
    );
  }

  if (loading && lawGroupsByKey.size === 0) {
    return (
      <section className="v2-card v2-country-section">
        <h3>{t("board.country.tabs.laws", "Laws")}</h3>
        <p className="v2-muted v2-compact-empty">
          {tLocale(locale, "v2.ui.2f5b2b39", "Loading law data…")}
        </p>
      </section>
    );
  }

  const lawsAtStart = country.startingLaws || [];

  const categoryMeta: Array<{ key: string; label: string }> = [
    { key: "power_structure", label: t("enum.lawCategory.power_structure", "Power Structure") },
    { key: "economy", label: t("enum.lawCategory.economy", "Economy") },
    { key: "human_rights", label: t("enum.lawCategory.human_rights", "Human Rights") },
  ];

  const sourceLabel = (law: CountryStartingLawRecord): string => {
    if (law.source === "country_history")
      return t("board.country.startingLawSource.history", "Country History");
    if (law.source === "starting_politics_effect")
      return t("board.country.startingLawSource.politics", "Politics Template");
    if (law.source === "law_group_default")
      return t("board.country.startingLawSource.default", "Law Group Default");
    return t("board.country.startingLawSource.unknown", "Initial Setup");
  };

  const columns = categoryMeta
    .map((cat) => ({
      ...cat,
      laws: lawsAtStart
        .filter((law) => {
          const c = law.category || lawGroupsByKey.get(law.group || law.group_key || "")?.category || "";
          return c === cat.key;
        })
        .sort(
          (a, b) =>
            Number(a.group_sort_order ?? Number.MAX_SAFE_INTEGER) -
              Number(b.group_sort_order ?? Number.MAX_SAFE_INTEGER) ||
            localizedCompare(entityText(i18n, a), entityText(i18n, b), locale),
        ),
    }))
    .filter((col) => col.laws.length > 0);

  return (
    <section className="v2-card v2-country-section">
      <div className="v2-country-section-head">
        <h3>{t("board.country.tabs.laws", "Laws")}</h3>
        {columns.length > 0 ? (
          <span className="v2-muted">
            {t("board.country.startingDataAvailable", "1836 Starting Data")}
          </span>
        ) : null}
      </div>

      {columns.length === 0 ? (
        <p className="v2-muted v2-compact-empty">
          {tLocale(locale, "v2.ui.35cd6a5b", "Starting law snapshot is not included in this dataset version.")}
        </p>
      ) : (
        <div className="v2-starting-law-cols">
          {columns.map((col) => (
            <div key={col.key} className="v2-starting-law-col">
              <h4>{col.label}</h4>
              <div className="v2-starting-law-grid">
                {col.laws.map((law) => {
                  const icon = lawIconUrl(law.icon);
                  const lawName = entityText(i18n, law, "name", law.key);
                  const groupKey = law.group || law.group_key || "";
                  const groupRec = lawGroupsByKey.get(groupKey);
                  const groupName =
                    entityText(i18n, law, "groupName", "") ||
                    (groupRec ? entityText(i18n, groupRec, "name", "") : "") ||
                    (groupKey ? i18n.dataMessages[groupKey] || "" : "") ||
                    (!isEn ? law.group_name_zh || "" : "");
                  return (
                    <article key={law.key} className="v2-starting-law-card">
                      {icon ? (
                        <img
                          className="v2-starting-law-icon"
                          src={icon}
                          alt=""
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : null}
                      <div className="v2-starting-law-body">
                        <button
                          type="button"
                          className="v2-starting-law-title-btn"
                          onClick={() => navigate(`/law/${encodeURIComponent(law.key)}`)}
                        >
                          {lawName}
                        </button>
                        {groupName ? <span className="v2-muted v2-starting-law-group">{groupName}</span> : null}
                        <span className="v2-starting-law-source">{sourceLabel(law)}</span>
                        {law.starting_amendments && law.starting_amendments.length > 0 ? (
                          <div className="v2-starting-law-amendments">
                            <span>
                              {t("board.country.startingLawAmendments", "Amendments")}
                              {tLocale(locale, "ui.colon", ": ")}
                            </span>
                            {law.starting_amendments.map((amd) => {
                              const full = amendmentsByKey.get(amd.key);
                              const amdLabel =
                                entityText(i18n, amd, "name", "") ||
                                (full ? entityText(i18n, full, "name", amd.key) : amd.key);
                              return (
                                <button
                                  key={amd.key}
                                  type="button"
                                  className="v2-amendment-chip-btn"
                                  onClick={() =>
                                    navigate(`/law/amendments/${encodeURIComponent(amd.key)}`)
                                  }
                                >
                                  {amdLabel}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

const DIPLOMACY_GROUPS: ReadonlyArray<{
  key: string;
  labelKey: string;
  zh: string;
  en: string;
}> = [
  { key: "subject", labelKey: "board.country.diplomacy.subjects", zh: "附属关系", en: "Subjects" },
  { key: "pact", labelKey: "board.country.diplomacy.pacts", zh: "预设条约", en: "Pacts" },
  { key: "rivalry", labelKey: "board.country.diplomacy.rivalries", zh: "宿敌", en: "Rivalries" },
  { key: "relation", labelKey: "board.country.diplomacy.relations", zh: "关系值", en: "Relations" },
  { key: "truce", labelKey: "board.country.diplomacy.truces", zh: "停战", en: "Truces" },
  { key: "embargo", labelKey: "board.country.diplomacy.embargoes", zh: "禁运", en: "Embargoes" },
  { key: "obligation", labelKey: "board.country.diplomacy.obligations", zh: "义务", en: "Obligations" },
];

const DIPLOMACY_TYPE_KEYS: Readonly<Record<string, { i18nKey: string; zh: string; en: string }>> = {
  puppet: { i18nKey: "puppet", zh: "傀儡国", en: "Puppet" },
  vassal: { i18nKey: "vassal", zh: "附庸", en: "Vassal" },
  crown_land: { i18nKey: "crownLand", zh: "王冠领地", en: "Crown Land" },
  chartered_company: { i18nKey: "charteredCompany", zh: "特许公司", en: "Chartered Company" },
  colony: { i18nKey: "colony", zh: "殖民地", en: "Colony" },
  dominion: { i18nKey: "dominion", zh: "自治领", en: "Dominion" },
  personal_union: { i18nKey: "personalUnion", zh: "共主邦联", en: "Personal Union" },
  protectorate: { i18nKey: "protectorate", zh: "受保护国", en: "Protectorate" },
  tributary: { i18nKey: "tributary", zh: "朝贡国", en: "Tributary" },
  grant_own_market: { i18nKey: "grantOwnMarket", zh: "授予独立市场", en: "Grant Own Market" },
  decrease_payments: { i18nKey: "decreasePayments", zh: "降低宗主税", en: "Decrease Payments" },
};

export function CountryDiplomacyTab({ country, byTag }: CountryDiplomacyTabProps) {
  const { i18n, locale, navigate, t } = useApp();
  const existsAtStart = isCountryFlagTrue(country.existsAtStart);

  if (!existsAtStart) {
    return (
      <section className="v2-card v2-country-section">
        <h3>{t("board.country.tabs.diplomacy", "Diplomacy")}</h3>
        <p className="v2-country-status-note is-unavailable">
          {t(
            "board.country.startingDataNotPresent",
            "This country does not exist in 1836; no starting diplomacy data is available.",
          )}
        </p>
      </section>
    );
  }

  const records = country.startingDiplomacy || [];

  const formatTypeLabel = (key: string): string => {
    const info = DIPLOMACY_TYPE_KEYS[key];
    if (!info) return key || t("ui.none", "None");
    return t(`board.country.diplomacy.type.${info.i18nKey}`, pickBilingualText(locale, info.zh, info.en));
  };

  const describeRecord = (item: CountryStartingDiplomacyRecord): { text: string; tone: "pos" | "neg" | "neutral" } => {
    const subjectRole = item.subjectRole || item.subject_role || "";
    const subjectType = item.subjectType || item.subject_type || "";
    const pactType = item.pactType || item.pact_type || "";
    if (item.type === "subject") {
      const roleText =
        subjectRole === "subject"
          ? t("board.country.diplomacy.subjectRole", "Subject")
          : t("board.country.diplomacy.overlordRole", "Overlord");
      return { text: `${roleText} · ${formatTypeLabel(subjectType)}`, tone: "neutral" };
    }
    if (item.type === "pact") return { text: formatTypeLabel(pactType), tone: "neutral" };
    if (item.type === "relation") {
      const v = Number(item.value || 0);
      return {
        text: `${t("board.country.diplomacy.relationValue", "Relations")} ${v > 0 ? "+" : ""}${v}`,
        tone: v >= 0 ? "pos" : "neg",
      };
    }
    if (item.type === "truce") {
      return {
        text: t("board.country.diplomacy.months", tLocale(locale, "v2.ui.77e437ac", "{v0} months", { v0: item.months }), {
          value: item.months ?? 0,
        }),
        tone: "neutral",
      };
    }
    if (item.type === "rivalry") {
      return {
        text: t("board.country.diplomacy.rivalries", "Rivalry"),
        tone: "neg",
      };
    }
    if (item.type === "embargo") {
      return { text: t("board.country.diplomacy.embargoTarget", "Embargo"), tone: "neg" };
    }
    if (item.type === "obligation") {
      return {
        text: t("board.country.diplomacy.obligationTarget", "Owes Obligation"),
        tone: "neutral",
      };
    }
    return { text: item.type, tone: "neutral" };
  };

  const sections = DIPLOMACY_GROUPS.map((g) => ({
    ...g,
    items: records.filter((r) => r.type === g.key),
  })).filter((g) => g.items.length > 0);

  return (
    <section className="v2-card v2-country-section">
      <div className="v2-country-section-head">
        <h3>{t("board.country.tabs.diplomacy", "Diplomacy")}</h3>
        <span className="v2-muted">
          {t("board.country.startingDataAvailable", "1836 Starting Data")}
        </span>
      </div>

      {sections.length === 0 ? (
        <p className="v2-muted v2-compact-empty">
          {t("board.country.noStartingDiplomacy", "No starting diplomatic relations recorded.")}
        </p>
      ) : (
        <div className="v2-diplomacy-groups">
          {sections.map((sec) => (
            <div key={sec.key} className="v2-diplomacy-group">
              <h4>
                {t(sec.labelKey, pickBilingualText(locale, sec.zh, sec.en))}{" "}
                <span className="v2-muted v2-num">({formatNumber(sec.items.length, locale, 0)})</span>
              </h4>
              <div className="v2-diplomacy-list">
                {sec.items.map((item, idx) => {
                  const targetTag = item.targetTag || item.target_tag || item.target?.tag || "";
                  const targetCountry = byTag.get(targetTag);
                  const targetLabel =
                    (targetCountry ? entityText(i18n, targetCountry, "name", targetTag) : "") ||
                    (item.target ? entityText(i18n, item.target, "name", targetTag) : targetTag);
                  const desc = describeRecord(item);
                  return (
                    <div key={`${sec.key}:${targetTag}:${idx}`} className="v2-diplomacy-row">
                      <div className="v2-diplomacy-target">
                        {targetTag ? (
                          <EntityPill
                            colorGroup={1}
                            tagPrefix={targetTag}
                            label={targetLabel || targetTag}
                            onClick={() => navigate(`/country/${encodeURIComponent(targetTag)}`)}
                          />
                        ) : (
                          <span className="v2-muted">—</span>
                        )}
                      </div>
                      <span
                        className={`v2-diplomacy-kind v2-num ${
                          desc.tone === "pos"
                            ? "is-positive"
                            : desc.tone === "neg"
                              ? "is-negative"
                              : ""
                        }`}
                      >
                        {desc.text}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
