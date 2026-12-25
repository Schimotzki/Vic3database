import { isChineseLocale } from "@/core/locales-config";
import { useEffect } from "react";
import { EntityPill, type EntityColorGroup } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { formatNumber, tLocale, pickBilingualText } from "@/core/i18n";
import { SITE_MANIFESTS, siteDisplayTitle } from "@/core/site-manifest";
import "@/styles/light-pages.css";

interface PaletteGuideItem {
  group: EntityColorGroup;
  titleZh: string;
  titleEn: string;
  sampleZh: string;
  sampleEn: string;
  tagCode?: string;
  iconSrc?: string;
  descZh: string;
  descEn: string;
}

const ENTITY_PALETTE_GUIDE: readonly PaletteGuideItem[] = [
  {
    group: 1,
    titleZh: "1. 主权国家 · 赤陶暖红",
    titleEn: "1. Countries · Terracotta Red",
    sampleZh: "大不列颠",
    sampleEn: "Great Britain",
    tagCode: "GBR",
    descZh: "主权国家与 TAG（前置 3 字等宽徽标，不放小国旗）",
    descEn: "Countries & tags with leading 3-letter monospace badge",
  },
  {
    group: 2,
    titleZh: "2. 地理与自然 · 青松鼠尾草绿",
    titleEn: "2. Geography · Sage Green",
    sampleZh: "西西里",
    sampleEn: "Sicily",
    iconSrc: "/assets/concept-icons/state.png",
    descZh: "地域、战略区域、地理区域、地区特质",
    descEn: "State regions, strategic/geographic regions, state traits",
  },
  {
    group: 3,
    titleZh: "3. 产业与贸易 · 红铜暖琥珀",
    titleEn: "3. Industry & Trade · Warm Copper",
    sampleZh: "葡萄酒",
    sampleEn: "Wine",
    iconSrc: "/assets/goods/wine.webp",
    descZh: "建筑、生产方式、商品、名贵商品、公司、公司特许权",
    descEn: "Buildings, production methods, goods, prestige goods, companies",
  },
  {
    group: 4,
    titleZh: "4. 制度与法令 · 古典黄铜金",
    titleEn: "4. Laws & Decrees · Antique Brass",
    sampleZh: "资格性选举制",
    sampleEn: "Census Suffrage",
    iconSrc: "/assets/laws/census_voting.webp",
    descZh: "法律、法律修正案、机构、法令",
    descEn: "Laws, law amendments, institutions, decrees",
  },
  {
    group: 5,
    titleZh: "5. 内政派系 · 皇家靛蓝",
    titleEn: "5. Domestic Factions · Royal Indigo",
    sampleZh: "工会",
    sampleEn: "Trade Unions",
    iconSrc: "/assets/interest-groups/trade_unions.webp",
    descZh: "利益集团、集团特质与风味、政党、政治运动",
    descEn: "Interest groups, IG traits/flavors, political parties, movements",
  },
  {
    group: 6,
    titleZh: "6. 外交与国际 · 深海青",
    titleEn: "6. Diplomacy · Deep Teal",
    sampleZh: "国家集团",
    sampleEn: "Power Bloc",
    iconSrc: "/assets/concept-icons/all_powerblocs.png",
    descZh: "国家集团、条约与条款、外交行动、附属国类型",
    descEn: "Power blocs, treaties/articles, diplomatic actions, subject types",
  },
  {
    group: 7,
    titleZh: "7. 科技 · 青瓷天蓝",
    titleEn: "7. Technology · Celadon Blue",
    sampleZh: "铁路",
    sampleEn: "Railways",
    iconSrc: "/assets/technologies/railways.webp",
    descZh: "生产、军事与社会三类科技树条目",
    descEn: "Production, military, and society technologies",
  },
  {
    group: 8,
    titleZh: "8. 军事与动员 · 战地橄榄军绿",
    titleEn: "8. Military · Olive Green",
    sampleZh: "加农炮",
    sampleEn: "Cannon Artillery",
    iconSrc: "/assets/combat-units/combat_unit_type_cannon_artillery.webp",
    descZh: "陆军兵种、海军舰型、舰船改装、军队动员选项",
    descEn: "Land combat units, naval ship types, ship modifications, mobilization options",
  },
  {
    group: 9,
    titleZh: "9. 思潮与角色 · 烟熏梅紫",
    titleEn: "9. Ideologies & Characters · Smoked Plum",
    sampleZh: "社会主义者",
    sampleEn: "Socialist",
    iconSrc: "/assets/ideologies/socialist.png",
    descZh: "意识形态、人物特质、史实角色",
    descEn: "Ideologies, character traits, historical characters",
  },
  {
    group: 10,
    titleZh: "10. 人文与社会 · 暖藕荷丁香",
    titleEn: "10. Society & Pops · Warm Lilac",
    sampleZh: "法兰西",
    sampleEn: "French",
    iconSrc: "/assets/concept-icons/state_homelands.png",
    descZh: "文化、文化特质/组、宗教、人群职业、姓名池",
    descEn: "Cultures, culture traits, religions, pop professions, name pools",
  },
  {
    group: 11,
    titleZh: "11. 叙事、目标与系统 · 羊皮纸暖灰",
    titleEn: "11. Narrative & System · Parchment Grey",
    sampleZh: "Charters of Commerce",
    sampleEn: "Charters of Commerce",
    iconSrc: "/assets/dlc/dlc013.webp",
    descZh: "日志条目、事件、决议、成就、状态修正、DLC",
    descEn: "Journal entries, events, decisions, achievements, static modifiers, DLCs",
  },
];

export function AboutPage() {
  const { manifest, locale, version, dataset, switchSite, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const isHant = locale === "zh-Hant";
  const isJa = locale === "ja";

  useEffect(() => {
    const title = t("ui.about", "About");
    document.title = `${title} - ${siteDisplayTitle(manifest, locale)}`;
  }, [manifest, locale, isEn, t]);

  const chunks = dataset?.index?.chunks;
  const resourcesMeta = manifest.resourcesMeta;
  const compatBadge = dataset?.index?.meta?.compat_version || resourcesMeta?.versionBadge;
  const workshopHref = dataset?.index?.meta?.workshop_url || resourcesMeta?.workshopUrl;
  const bundleHref = resourcesMeta
    ? isChineseLocale(locale)
      ? resourcesMeta.bundleZhUrl
      : resourcesMeta.bundleEnUrl
    : "";
  const statEntries = [
    compatBadge
      ? { labelZh: "兼容补丁版本", labelEn: "Compat Version", value: compatBadge }
      : null,
    { labelZh: "游戏数据版本", labelEn: "Game Data Version", value: `v${version}` },
    chunks?.country?.counts?.countries
      ? { labelZh: "国家", labelEn: "Countries", value: formatNumber(chunks.country.counts.countries, locale, 0) }
      : null,
    chunks?.region?.counts?.stateRegions
      ? { labelZh: "地域", labelEn: "State Regions", value: formatNumber(chunks.region.counts.stateRegions, locale, 0) }
      : null,
    chunks?.law?.counts?.laws
      ? { labelZh: "法律", labelEn: "Laws", value: formatNumber(chunks.law.counts.laws, locale, 0) }
      : null,
    chunks?.building?.counts?.buildings
      ? { labelZh: "建筑", labelEn: "Buildings", value: formatNumber(chunks.building.counts.buildings, locale, 0) }
      : null,
    chunks?.goods?.counts?.goods
      ? { labelZh: "商品", labelEn: "Goods", value: formatNumber(chunks.goods.counts.goods, locale, 0) }
      : null,
    chunks?.company?.counts?.companies
      ? { labelZh: "公司", labelEn: "Companies", value: formatNumber(chunks.company.counts.companies, locale, 0) }
      : null,
    chunks?.technology?.counts?.technologies
      ? { labelZh: "科技", labelEn: "Technologies", value: formatNumber(chunks.technology.counts.technologies, locale, 0) }
      : null,
    chunks?.character?.counts?.characters
      ? { labelZh: "史实人物", labelEn: "Characters", value: formatNumber(chunks.character.counts.characters, locale, 0) }
      : null,
    chunks?.achievement?.counts?.achievements
      ? { labelZh: "成就", labelEn: "Achievements", value: formatNumber(chunks.achievement.counts.achievements, locale, 0) }
      : null,
    chunks?.pops?.counts?.popTypes
      ? { labelZh: "人群职业", labelEn: "Pop Professions", value: formatNumber(chunks.pops.counts.popTypes, locale, 0) }
      : null,
  ].filter((x): x is { labelZh: string; labelEn: string; value: string } => Boolean(x));

  return (
    <section className="v2-light-shell" aria-label={tLocale(locale, "v2.ui.53b03830", "About Vic3database")}>
      <header className="v2-light-header">
        <div>
          <h1 className="v2-light-title">{siteDisplayTitle(manifest, locale)}</h1>
          <p className="v2-muted" style={{ margin: "4px 0 0", fontSize: "var(--text-sm)" }}>
            {manifest.description[locale]}
          </p>
        </div>
        <span className="v2-tag is-accent" style={{ height: "var(--chip-height)" }}>
          Vic3 Database 2.x · {compatBadge ? `${compatBadge} · ` : ""}v{version}
        </span>
      </header>

      <section className="v2-card">
        <div className="v2-card-head">
          <h2 className="v2-section-title">
            <LucideIcon name="database" size={18} />
            <span>{tLocale(locale, "v2.ui.478f630e", "Dataset Overview")}</span>
          </h2>
        </div>
        <div className="v2-about-stats">
          {statEntries.map((item) => (
            <div key={item.labelEn} className="v2-about-stat-card">
              <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                {pickBilingualText(locale, item.labelZh, item.labelEn)}
              </span>
              <strong className="tnum" style={{ fontSize: "var(--text-lg)", color: "var(--vic-num-base)" }}>
                {item.value}
              </strong>
            </div>
          ))}
        </div>
      </section>

      {resourcesMeta ? (
        <section className="v2-card">
          <div className="v2-card-head">
            <h2 className="v2-section-title">
              <LucideIcon name="download" size={18} />
              <span>{pickBilingualText(locale, "数据表、8K 分布图与创意工坊", "Datasets, 8K Maps & Steam Workshop")}</span>
            </h2>
          </div>
          <div className="v2-tool-grid">
            {bundleHref ? (
              <a
                href={bundleHref}
                download
                className="v2-tool-card"
                style={{ textDecoration: "none" }}
              >
                <div className="v2-tool-card-head">
                  <span className="v2-tool-card-title">
                    <LucideIcon name="download" size={18} />
                    <span>{pickBilingualText(locale, resourcesMeta.bundleTitleZh, resourcesMeta.bundleTitleEn)}</span>
                  </span>
                  <span className="v2-tag tnum">{resourcesMeta.bundleSizeLabel}</span>
                </div>
                <p className="v2-tool-card-desc">
                  {pickBilingualText(locale, resourcesMeta.bundleDescZh, resourcesMeta.bundleDescEn)}
                </p>
              </a>
            ) : null}
            {workshopHref ? (
              <a
                href={workshopHref}
                target="_blank"
                rel="noopener noreferrer"
                className="v2-tool-card"
                style={{ textDecoration: "none" }}
              >
                <div className="v2-tool-card-head">
                  <span className="v2-tool-card-title">
                    <LucideIcon name="external-link" size={18} />
                    <span>{pickBilingualText(locale, resourcesMeta.workshopTitleZh, resourcesMeta.workshopTitleEn)}</span>
                  </span>
                  {compatBadge ? <span className="v2-tag is-accent">{compatBadge}</span> : null}
                </div>
                <p className="v2-tool-card-desc">
                  {pickBilingualText(locale, resourcesMeta.workshopDescZh, resourcesMeta.workshopDescEn)}
                </p>
              </a>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="v2-card">
        <div className="v2-card-head">
          <h2 className="v2-section-title">
            <LucideIcon name="palette" size={18} />
            <span>{tLocale(locale, "v2.ui.586465a5", "11-Color Entity Pill Design Language")}</span>
          </h2>
        </div>
        <p className="v2-muted" style={{ margin: "0 0 12px", fontSize: "var(--text-sm)" }}>
          {tLocale(locale, "v2.ui.90832c1a", "Across lists, detail sheets, and the Paradox script interpreter, game entities map deterministically to 11 semantic colors; non-entity attribute badges use neutral parchment grey.")}
        </p>
        <div className="v2-about-palette-grid">
          {ENTITY_PALETTE_GUIDE.map((item) => (
            <div key={item.group} className="v2-about-palette-item">
              <div className="v2-about-palette-head">
                <strong style={{ fontSize: "var(--text-sm)" }}>
                  {pickBilingualText(locale, item.titleZh, item.titleEn)}
                </strong>
                <EntityPill
                  colorGroup={item.group}
                  tagPrefix={item.tagCode}
                  iconSrc={item.iconSrc}
                  label={pickBilingualText(locale, item.sampleZh, item.sampleEn)}
                  interactive={false}
                />
              </div>
              <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-xs)" }}>
                {pickBilingualText(locale, item.descZh, item.descEn)}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="v2-card">
        <div className="v2-card-head">
          <h2 className="v2-section-title">
            <LucideIcon name="layers" size={18} />
            <span>{tLocale(locale, "v2.ui.c076f1ee", "Multi-Database Editions")}</span>
          </h2>
        </div>
        <div className="v2-sister-grid">
          {SITE_MANIFESTS.map((site) => (
            <button
              key={site.id}
              type="button"
              className={`v2-sister-card ${site.id === manifest.id ? "is-current" : ""}`}
              onClick={() => switchSite(site.id)}
            >
              <div className="v2-sister-head">
                <img
                  className="v2-sister-icon"
                  src={site.icon}
                  alt=""
                  onError={(e) => {
                    e.currentTarget.src = "/assets/brand/vicdata-icon.svg";
                  }}
                />
                <div>
                  <div style={{ fontWeight: 700, fontSize: "var(--text-sm)" }}>
                    {site.shortLabel[locale]}
                  </div>
                  <div className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    v{site.victoria3Version}
                  </div>
                </div>
              </div>
              <p className="v2-tool-card-desc">{site.description[locale]}</p>
            </button>
          ))}
        </div>
      </section>

      <section className="v2-card v2-about-legal-card">
        <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-xs)" }}>
          {tLocale(locale, "v2.ui.2a69fa81", "All game scripts, localization strings, and art assets are extracted directly from official Victoria 3 / respective mod installations for community reference. Victoria 3 is a trademark of Paradox Interactive AB.")}
        </p>
        <div className="v2-about-footer-meta">
          <span className="v2-about-contact-note">
            <LucideIcon name="mail" size={13} />
            <span>
              {isHant
                ? "聯絡與回饋信箱："
                : !isEn
                  ? "联系与反馈邮箱："
                  : isJa
                    ? "連絡・フィードバック："
                    : "Contact & Feedback: "}
            </span>
            <a href="mailto:vic3database@outlook.com" className="v2-about-contact-link">
              vic3database@outlook.com
            </a>
          </span>
          <p className="v2-about-maintainer-note">
            {isHant ? (
              <>
                由{" "}
                <a
                  href={buildHref("/developer")}
                  className="v2-about-maintainer-link"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigate("/developer");
                  }}
                >
                  霜月雪見
                </a>{" "}
                維護
              </>
            ) : !isEn ? (
              <>
                由{" "}
                <a
                  href={buildHref("/developer")}
                  className="v2-about-maintainer-link"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigate("/developer");
                  }}
                >
                  霜月雪见
                </a>{" "}
                维护
              </>
            ) : isJa ? (
              <>
                <a
                  href={buildHref("/developer")}
                  className="v2-about-maintainer-link"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigate("/developer");
                  }}
                >
                  霜月ユキミ
                </a>{" "}
                により保守
              </>
            ) : (
              <>
                Maintained by{" "}
                <a
                  href={buildHref("/developer")}
                  className="v2-about-maintainer-link"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigate("/developer");
                  }}
                >
                  Yukimi Schimotzki
                </a>
              </>
            )}
          </p>
        </div>
      </section>
    </section>
  );
}
