import { isChineseLocale } from "@/core/locales-config";
import { useEffect } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { formatNumber, tLocale, pickBilingualText } from "@/core/i18n";
import { SITE_MANIFESTS, isRouteSupportedBySite, siteDisplayTitle } from "@/core/site-manifest";

interface QuickToolDef {
  route: string;
  icon: string;
  titleKey?: string;
  descKey?: string;
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
  ready?: boolean;
}

const QUICK_TOOLS: QuickToolDef[] = [
  {
    route: "/region",
    icon: "map",
    titleZh: "地域与交互地图",
    titleEn: "State Regions & Interactive Map",
    descZh: "六大业务图层、AND/OR 多条件交集筛选、地图框选多州汇总账单与 ERWR/TR-RR 原版 Delta 对比。",
    descEn: "Six map layers, AND/OR intersection filters, box-select multi-state summary, and vanilla Delta diff.",
    ready: true,
  },
  {
    route: "/country",
    icon: "flag",
    titleZh: "国家与开局档案",
    titleEn: "Countries & 1836 Profiles",
    descZh: "左列表右矢量地图联动、1836 动态开局国名、国旗变体、可扩展主流文化、开局科技/法律/外交、利益集团与人物。",
    descEn: "Split list & vector map, 1836 dynamic names, flag variants, expandable cultures, starting tech/laws/diplomacy, IGs & characters.",
    ready: true,
  },
  {
    route: "/building/output",
    icon: "calculator",
    titleZh: "产值计算器",
    titleEn: "Output Calculator",
    descZh: "单厂/多方案对比、PM 切换、吞吐与规模经济加成、5×5 价格敏感度矩阵与 URL 分享。",
    descEn: "Multi-scenario profitability, PM comparison, EoS/throughput modifiers, and 5×5 price matrix.",
    ready: true,
  },
  {
    route: "/law",
    icon: "scale",
    titleZh: "法律与修正案",
    titleEn: "Laws & Amendments",
    descZh: "三层详情结构、利益集团与意识形态 5 级立场、按需懒加载 Paradox 脚本解读器。",
    descEn: "Three-tier reference view, IG/ideology 5-level stances, and lazy-loaded PDX script interpreter.",
    ready: true,
  },
  {
    route: "/character",
    icon: "users",
    titleZh: "历史人物与特质",
    titleEn: "Historical Characters & Traits",
    descZh: "收录 2,000–3,400+ 史实角色、高清静态肖像图集、人物特质进阶链、登场脚本解读与姓名池。",
    descEn: "2,000–3,400+ historical characters, portrait gallery, trait upgrade chains, spawn scripts, and name pools.",
    ready: true,
  },
  {
    route: "/military/army",
    icon: "shield",
    titleZh: "军事与舰船改装",
    titleEn: "Military & Naval Designer",
    descZh: "陆军兵种文化立绘、动员选项惩罚解析、海军舰型与实时槽位改装属性计算器。",
    descEn: "Army unit graphics, mobilization penalties, naval ship classes, and live ship modification calculator.",
    ready: true,
  },
  {
    route: "/region/statistics",
    icon: "bar-chart-3",
    titleZh: "地域资源与人口统计",
    titleEn: "State Resource & Pop Statistics",
    descZh: "多州或按国家汇总耕地、矿产与开局人口全球占比，支持地图选州、分属地区开关、ERWR/TR-RR 原版 Delta 对比、Excel 导出并直通产业链规划器。",
    descEn: "Aggregate arable land, minerals, and population shares with map picker, split-state toggle, vanilla Delta diff, Excel export & Planner handoff.",
    ready: true,
  },
  {
    route: "/achievement",
    icon: "trophy",
    titleZh: "成就图鉴",
    titleEn: "Achievements",
    descZh: "152 项成就按 4 档难度与官方资料片筛选，含关联国家跳转与 Paradox 脚本解读器。",
    descEn: "152 achievements filterable by difficulty and DLC with country links and PDX script interpreter.",
    ready: true,
  },
  {
    route: "/pops",
    icon: "graduation-cap",
    titleZh: "人群职业与资质",
    titleEn: "Pop Professions & Qualifications",
    descZh: "15 个职业属性图鉴、生活水平与识字率驱动的资质交互计算器及修正来源试算。",
    descEn: "15 professions directory, SoL & literacy qualification calculator, and modifier workbench.",
    ready: true,
  },
  {
    route: "/building/planner",
    icon: "factory",
    titleZh: "产业链规划器",
    titleEn: "Industry Planner",
    descZh: "列昂惕夫上下游配平、目标建筑与 PM 配置、多州资源/耕地约束校验、规模经济与利润缺口汇总。",
    descEn: "Leontief upstream balancing, PM presets, multi-state resource/arable checks, EoS & profit summary.",
    ready: true,
  },
  {
    route: "/company/solver",
    icon: "workflow",
    titleZh: "公司求解器",
    titleEn: "Company Solver",
    descZh: "Web Worker 异步搜索最优公司组合，支持国家视角、槽位限制、名贵商品、必选/排除与整合耗时排序。",
    descEn: "Async Web Worker search for optimal company combinations by target buildings, country, slots & prestige goods.",
    ready: true,
  },
  {
    route: "/company/composer",
    icon: "combine",
    titleZh: "公司组合器",
    titleEn: "Company Composer",
    descZh: "自由拼装公司与扩展建筑，对比覆盖重叠、名贵商品效应、繁荣加成叠加并一键导入求解器或产业链规划器。",
    descEn: "Assemble companies and extensions to inspect overlaps, prestige goods, stacked prosperity & send to Planner.",
    ready: true,
  },
  {
    route: "/gallery",
    icon: "images",
    titleKey: "v2.gallery.pageTitle",
    descKey: "v2.gallery.homeDesc",
    titleZh: "美术画廊与壁纸馆",
    titleEn: "Art Gallery & Wallpapers",
    descZh: "浏览 4K 加载屏壁纸、130+ 动态事件动画 MP4、主题插画、历史人物肖像与海陆军立绘，支持无损 PNG/MP4 一键下载与关联事件直达。",
    descEn: "Browse 4K loading screens, 130+ animated event MP4 clips, illustrations, portraits, and military art with PNG/MP4 downloads and event links.",
    ready: true,
  },
  {
    route: "/diff",
    icon: "git-compare",
    titleKey: "v2.diff.pageTitle",
    descKey: "v2.diff.homeDesc",
    titleZh: "版本与 Mod 变更对比",
    titleEn: "Version & Mod Diff",
    descZh: "自由对比跨版本快照（如 1.15.2 vs 1.15.3）或原版 vs VC / ERWR / TR-RR / RA 差异，字段级增减高亮与宽屏脚本对照。",
    descEn: "Compare game versions or vanilla vs Mod databases (VC / ERWR / TR-RR / RA) with field-level deltas and wide script diffs.",
    ready: true,
  },
  {
    route: "/loc",
    icon: "languages",
    titleKey: "v2.loc.pageTitle",
    descKey: "v2.loc.homeDesc",
    titleZh: "特殊文本与本地化反查",
    titleEn: "Special Text & Localization Lookup",
    descZh: "按 Key（如 *.tt / concept_* / custom_loc）或译文反查 12 语对照、保留原始格式标记与事件/日志/决议引用反查。",
    descEn: "Look up *.tt, concept_*, and custom_loc keys or reverse-search translations across all 12 languages with raw markup and script citations.",
    ready: true,
  },
];

export function HomePage() {
  const { manifest, locale, version, dataset, announcements, setSearchOpen, navigate, switchSite, t } =
    useApp();

  useEffect(() => {
    document.title = siteDisplayTitle(manifest, locale);
  }, [manifest, locale]);

  const counts = dataset?.index?.chunks;
  const isRaSite = manifest.id === "realism-ai";
  const resourcesMeta = manifest.resourcesMeta;
  const compatBadge = dataset?.index?.meta?.compat_version || resourcesMeta?.versionBadge;
  const workshopHref = dataset?.index?.meta?.workshop_url || resourcesMeta?.workshopUrl;
  const bundleHref = resourcesMeta
    ? isChineseLocale(locale)
      ? resourcesMeta.bundleZhUrl
      : resourcesMeta.bundleEnUrl
    : "";
  const canLaw = isRouteSupportedBySite(manifest, "/law");
  const canBuilding = isRouteSupportedBySite(manifest, "/building");
  const canCountry = isRouteSupportedBySite(manifest, "/country");
  const canCharacter = isRouteSupportedBySite(manifest, "/character");

  const homeTools: QuickToolDef[] = isRaSite
    ? [
        {
          route: "/character",
          icon: "users",
          titleZh: "历史人物总览",
          titleEn: "Historical Characters",
          descZh: "收录原版与 RA 历史时间线合并的 3,400+ 史实角色、国家归属、生卒与登场触发脚本解读。",
          descEn: "Browse 3,400+ merged vanilla + RA historical characters, nationalities, eras, and spawn scripts.",
          ready: true,
        },
        {
          route: "/character?view=gallery",
          icon: "image",
          titleZh: "高清静态肖像图集",
          titleEn: "Portrait Gallery",
          descZh: "浏览 1,900+ 拥有固定 DNA 的高清角色肖像，支持按国家、身份与 RA 新增/调整筛选。",
          descEn: "Explore 1,900+ high-resolution character portraits with country, role, and RA change filters.",
          ready: true,
        },
        {
          route: "/character/traits",
          icon: "sparkles",
          titleZh: "人物特质与进阶链",
          titleEn: "Character Traits & Chains",
          descZh: "209 项性格、技能与状况特质图标墙（含 RA 独有特质），支持按适用身份、修正与持有角色检索。",
          descEn: "209 personality, skill, and condition traits (including RA-exclusive traits) with modifiers and holders.",
          ready: true,
        },
      ]
    : QUICK_TOOLS.filter((tool) => isRouteSupportedBySite(manifest, tool.route));

  const searchPlaceholder = isRaSite
    ? tLocale(locale, "v2.ui.323215f1", "Search historical characters, traits, or keys…")
    : !canCountry && !canLaw
      ? t("v2.searchPlaceholder.regionOnly")
      : t("v2.searchPlaceholder");

  return (
    <div className="v2-home-grid">
      <section className="v2-home-header">
        <div className="v2-home-title-row">
          <div>
            <h1 className="v2-home-title">{siteDisplayTitle(manifest, locale)}</h1>
            <p className="v2-muted" style={{ margin: "4px 0 0", fontSize: "var(--text-sm)" }}>
              {t("v2.homeLead")}
            </p>
          </div>
          <div className="v2-home-stats">
            {compatBadge ? <span className="v2-tag is-accent">{compatBadge}</span> : null}
            <span className="v2-tag is-accent">v{version}</span>
            <span className="v2-tag">{t("v2.workbenchTag")}</span>
            {canLaw && (counts?.laws?.counts?.laws || counts?.law?.counts?.laws) ? (
              <span className="v2-tag tnum">
                {tLocale(locale, "party.laws", "Laws")}{" "}
                {formatNumber(counts?.law?.counts?.laws ?? 0, locale, 0)}
              </span>
            ) : null}
            {canBuilding && counts?.building?.counts?.buildings ? (
              <span className="v2-tag tnum">
                {tLocale(locale, "nav.building", "Buildings")}{" "}
                {formatNumber(counts.building.counts.buildings, locale, 0)}
              </span>
            ) : null}
            {canCountry && counts?.country?.counts?.countries ? (
              <span className="v2-tag tnum">
                {tLocale(locale, "nav.country", "Countries")}{" "}
                {formatNumber(counts.country.counts.countries, locale, 0)}
              </span>
            ) : null}
            {canCharacter && counts?.character?.counts?.characters ? (
              <span className="v2-tag tnum">
                {tLocale(locale, "nav.character", "Characters")}{" "}
                {formatNumber(counts.character.counts.characters, locale, 0)}
              </span>
            ) : null}
            {isRaSite && counts?.character?.counts?.characterTraits ? (
              <span className="v2-tag tnum">
                {tLocale(locale, "interestGroup.traits", "Traits")}{" "}
                {formatNumber(counts.character.counts.characterTraits, locale, 0)}
              </span>
            ) : null}
            {isRaSite && counts?.character?.counts?.characterPortraits ? (
              <span className="v2-tag tnum">
                {tLocale(locale, "v2.ui.c61ec5a0", "Portraits")}{" "}
                {formatNumber(counts.character.counts.characterPortraits, locale, 0)}
              </span>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          className="v2-home-search-bar"
          onClick={() => setSearchOpen(true)}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
            <LucideIcon name="search" size={18} />
            <span>{searchPlaceholder}</span>
          </span>
          <span className="v2-kbd">Ctrl+K</span>
        </button>
      </section>

      <section>
        <div className="v2-card-head">
          <h2 className="v2-section-title">
            <LucideIcon name="wrench" size={18} />
            <span>{t("v2.quickTools")}</span>
          </h2>
        </div>
        <div className="v2-tool-grid">
          {homeTools.map((tool) => (
            <button
              key={tool.route}
              type="button"
              className="v2-tool-card"
              onClick={() => {
                const [pathPart, qs] = tool.route.split("?");
                navigate(pathPart, qs ? { query: new URLSearchParams(qs) } : undefined);
              }}
            >
              <div className="v2-tool-card-head">
                <span className="v2-tool-card-title">
                  <LucideIcon name={tool.icon} size={18} />
                  <span>
                    {tool.titleKey
                      ? t(tool.titleKey, tool.titleEn)
                      : pickBilingualText(locale, tool.titleZh, tool.titleEn)}
                  </span>
                </span>
              </div>
              <p className="v2-tool-card-desc">
                {tool.descKey
                  ? t(tool.descKey, tool.descEn)
                  : pickBilingualText(locale, tool.descZh, tool.descEn)}
              </p>
            </button>
          ))}
          {resourcesMeta && bundleHref ? (
            <a
              href={bundleHref}
              download
              className="v2-tool-card"
              style={{ textDecoration: "none" }}
            >
              <div className="v2-tool-card-head">
                <span className="v2-tool-card-title">
                  <LucideIcon name="download" size={18} />
                  <span>
                    {pickBilingualText(locale, resourcesMeta.bundleTitleZh, resourcesMeta.bundleTitleEn)}
                  </span>
                </span>
                <span className="v2-tag tnum">{resourcesMeta.bundleSizeLabel}</span>
              </div>
              <p className="v2-tool-card-desc">
                {pickBilingualText(locale, resourcesMeta.bundleDescZh, resourcesMeta.bundleDescEn)}
              </p>
            </a>
          ) : null}
          {resourcesMeta && workshopHref ? (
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
                  <span>
                    {pickBilingualText(locale, resourcesMeta.workshopTitleZh, resourcesMeta.workshopTitleEn)}
                  </span>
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

      <div className="v2-home-split">
        <section className="v2-card">
          <div className="v2-card-head">
            <h2 className="v2-section-title">
              <LucideIcon name="milestone" size={18} />
              <span>{t("v2.sisterSites")}</span>
            </h2>
          </div>
          <div className="v2-sister-grid">
            {SITE_MANIFESTS.map((site) => {
              const current = site.id === manifest.id;
              return (
                <button
                  key={site.id}
                  type="button"
                  className={`v2-sister-card ${current ? "is-current" : ""}`}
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
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: "var(--text-sm)" }}>
                        {site.shortLabel[locale]}
                      </div>
                      <div className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                        {current
                          ? tLocale(locale, "v2.ui.40546a84", "Current Database")
                          : `v${site.victoria3Version}`}
                      </div>
                    </div>
                  </div>
                  <p className="v2-tool-card-desc">{site.description[locale]}</p>
                </button>
              );
            })}
          </div>
        </section>

        <section className="v2-card">
          <div className="v2-card-head">
            <h2 className="v2-section-title">
              <LucideIcon name="megaphone" size={18} />
              <span>{t("v2.recentUpdates")}</span>
            </h2>
            {manifest.modules.showNews ? (
              <button
                type="button"
                className="v2-btn"
                style={{ height: 30, fontSize: "var(--text-xs)" }}
                onClick={() => navigate("/news")}
              >
                <span>{tLocale(locale, "v2.ui.85d8cd58", "All News")}</span>
                <LucideIcon name="arrow-right" size={13} />
              </button>
            ) : null}
          </div>
          <div className="v2-ann-list">
            {announcements.slice(0, 4).map((ann, idx) => {
              const titleText =
                locale === "zh-Hant"
                  ? ann.title_zh_hant || ann.title
                  : !isChineseLocale(locale)
                    ? ann.title_en || ann.title
                    : ann.title;
              const bodyText = (
                locale === "zh-Hant"
                  ? ann.body_zh_hant || ann.body
                  : !isChineseLocale(locale)
                    ? ann.body_en || ann.body
                    : ann.body
              ).replace(/\*\*/g, "");
              const verMatch = String(ann.title).match(/站点\s*(\d+(?:\.\d+)+)/)?.[1];
              const annId = verMatch ? `site-${verMatch}` : "";
              const clickable = manifest.modules.showNews && Boolean(annId);
              return (
                <article
                  key={`${ann.date}-${idx}`}
                  className="v2-ann-item"
                  style={clickable ? { cursor: "pointer" } : undefined}
                  onClick={
                    clickable
                      ? () => navigate(`/news/${encodeURIComponent(annId)}`)
                      : undefined
                  }
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "baseline",
                      justifyContent: "space-between",
                      gap: 8,
                      marginBottom: 4,
                    }}
                  >
                    <strong style={{ fontSize: "var(--text-sm)" }}>{titleText}</strong>
                    <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
                      {ann.date}
                    </span>
                  </div>
                  <p
                    className="v2-muted"
                    style={{
                      margin: 0,
                      fontSize: "var(--text-xs)",
                      lineHeight: 1.5,
                      display: "-webkit-box",
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {bodyText}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
