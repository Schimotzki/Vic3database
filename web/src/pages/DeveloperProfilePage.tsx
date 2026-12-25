import { useEffect, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { NestedTooltip } from "@/components/NestedTooltip";
import { useApp } from "@/core/app-context";
import { isChineseLocale } from "@/core/locales-config";
import { isRouteSupportedBySite, siteDisplayTitle } from "@/core/site-manifest";
import "@/styles/developer-profile.css";

/**
 * Reserved 3D character model stage slot toggle.
 * Kept in code for future expansion; hidden by default.
 */
const SHOW_RESERVED_MODEL_SLOT = false;

type PortraitVariantId = "ring" | "chibi-lily" | "chibi-plain" | "fullbody-alpha" | "mist";

interface PortraitEdition {
  id: PortraitVariantId;
  labelZh: string;
  labelHant: string;
  labelJa: string;
  labelEn: string;
  src: string;
  stageClass: string;
}

interface CharacterTraitItem {
  key: string;
  category: "personality" | "skill";
  labelZh: string;
  labelHant: string;
  labelJa: string;
  labelEn: string;
  descZh: string;
  descHant: string;
  descJa: string;
  descEn: string;
  iconSrc: string;
}

interface TimelineEntry {
  id: string;
  periodZh: string;
  periodHant: string;
  periodJa: string;
  periodEn: string;
  bodyZh: string;
  bodyHant: string;
  bodyJa: string;
  bodyEn: string;
}

type LinkIconKind = "mask" | "github" | "afdian";

interface ExternalLinkItem {
  id: string;
  iconKind: LinkIconKind;
  iconSrc?: string;
  labelZh: string;
  labelHant: string;
  labelJa: string;
  labelEn: string;
  href: string;
  sub: string;
}

const PORTRAIT_EDITIONS: readonly PortraitEdition[] = [
  {
    id: "ring",
    labelZh: "圆框签名版",
    labelHant: "圓框簽名版",
    labelJa: "丸枠サイン版",
    labelEn: "Framed Ring",
    src: "/assets/brand/developer/avatar-ring.webp",
    stageClass: "is-ring",
  },
  {
    id: "chibi-lily",
    labelZh: "持花透明版",
    labelHant: "持花透明版",
    labelJa: "百合持ち透過版",
    labelEn: "Lily (Cutout)",
    src: "/assets/brand/developer/chibi-lily.webp",
    stageClass: "is-chibi-corner",
  },
  {
    id: "chibi-plain",
    labelZh: "常规透明版",
    labelHant: "常規透明版",
    labelJa: "通常透過版",
    labelEn: "Plain (Cutout)",
    src: "/assets/brand/developer/chibi-plain.webp",
    stageClass: "is-chibi-corner",
  },
  {
    id: "fullbody-alpha",
    labelZh: "立绘透明版",
    labelHant: "立繪透明版",
    labelJa: "立ち絵透過版",
    labelEn: "Standing (Cutout)",
    src: "/assets/brand/developer/fullbody-transparent.webp",
    stageClass: "is-fullbody-alpha",
  },
  {
    id: "mist",
    labelZh: "雪雾背景版",
    labelHant: "雪霧背景版",
    labelJa: "雪霧背景版",
    labelEn: "Snow Mist",
    src: "/assets/brand/developer/fullbody-mist.webp",
    stageClass: "is-fullbody-mist",
  },
];

const CHARACTER_TRAITS: readonly CharacterTraitItem[] = [
  {
    key: "aesthete",
    category: "personality",
    labelZh: "审美家",
    labelHant: "審美家",
    labelJa: "審美家",
    labelEn: "Aesthete",
    descZh: "该角色具有敏锐的审美能力并对美术有着浓厚的兴趣。",
    descHant: "該角色具有敏銳的審美能力並對美術有著濃厚的興趣。",
    descJa: "このキャラクターは、洗練された美的感覚を持ち、芸術に深い関心を持っている。",
    descEn: "This character possesses refined aesthetic sensibilities and a great interest in the fine arts.",
    iconSrc: "/assets/character-traits/aesthete.webp",
  },
  {
    key: "meticulous",
    category: "personality",
    labelZh: "谨小慎微",
    labelHant: "謹小慎微",
    labelJa: "几帳面",
    labelEn: "Meticulous",
    descZh: "该角色极其谨慎且尤为注重细节。",
    descHant: "該角色極其謹慎且尤為注重細節。",
    descJa: "このキャラクターは非常にこだわりが強く、細部にまで注意を払います。",
    descEn: "This character is extremely careful and pays extra attention to details.",
    iconSrc: "/assets/character-traits/meticulous.webp",
  },
  {
    key: "innovative",
    category: "personality",
    labelZh: "创新精神",
    labelHant: "創新精神",
    labelJa: "革新的",
    labelEn: "Innovative",
    descZh: "该角色对新奇又刺激的理念保持开放。",
    descHant: "該角色對新奇又刺激的理念保持開放。",
    descJa: "このキャラクターは新しくて奇想天外なアイデアに対しオープンです。",
    descEn: "This character is open to new and exciting ideas.",
    iconSrc: "/assets/character-traits/innovative.webp",
  },
  {
    key: "romantic",
    category: "personality",
    labelZh: "浪漫",
    labelHant: "浪漫",
    labelJa: "空想的",
    labelEn: "Romantic",
    descZh: "该角色充满浪漫思想。",
    descHant: "該角色充滿浪漫思想。",
    descJa: "このキャラクターはとても非現実的な考えを持っています。",
    descEn: "This character has rather romantic ideals.",
    iconSrc: "/assets/character-traits/romantic.webp",
  },
  {
    key: "literary",
    category: "skill",
    labelZh: "文学家",
    labelHant: "文學家",
    labelJa: "文学的",
    labelEn: "Literary",
    descZh: "该角色是写作技巧的大师，无论是作为作者、编辑还是出版商。",
    descHant: "該角色是寫作技巧的大師，無論是作為作者、編輯還是出版商。",
    descJa: "このキャラクターは執筆、編集、出版など、文章に関する技術に長けています。",
    descEn: "This character is a master of the craft of writing, whether as an author, editor, or publisher.",
    iconSrc: "/assets/character-traits/literary.webp",
  },
  {
    key: "erudite",
    category: "skill",
    labelZh: "博学",
    labelHant: "博學",
    labelJa: "博学",
    labelEn: "Erudite",
    descZh: "该角色受过精良的教育且热爱学术。",
    descHant: "該角色受過精良的教育且熱愛學術。",
    descJa: "このキャラクターは上質な教育を受け、学問を愛しています。",
    descEn: "This character had a refined education and a love of academia.",
    iconSrc: "/assets/character-traits/erudite.webp",
  },
];

const BIO_TIMELINE: readonly TimelineEntry[] = [
  {
    id: "2023-10",
    periodZh: "2023.10",
    periodHant: "2023.10",
    periodJa: "2023.10",
    periodEn: "2023.10",
    bodyZh:
      "开始以「霜月雪见」（霜月ユキミ / Shimotsuki Yukimi）的身份活跃于《维多利亚 3》、《都市：天际线》及城市轨道交通等社群。",
    bodyHant:
      "開始以「霜月雪見」（霜月ユキミ / Shimotsuki Yukimi）的身分活躍於《維多利亞 3》、《都市：天際線》及城市軌道交通等社群。",
    bodyJa:
      "「霜月ユキミ」（霜月雪見 / Shimotsuki Yukimi）名義で、『Victoria 3』、『Cities: Skylines』、都市鉄道関連コミュニティでの活動を開始。",
    bodyEn:
      "Began participating in Victoria 3, Cities: Skylines, and urban rail transit communities as Shimotsuki Yukimi (霜月雪见 / 霜月ユキミ).",
  },
  {
    id: "2023-11-12",
    periodZh: "2023.11 – 12",
    periodHant: "2023.11 – 12",
    periodJa: "2023.11 – 12",
    periodEn: "2023.11 – 12",
    bodyZh:
      "发布图文《天际线2 大学城布局思路分享》，基于游戏内建筑数据在 Excel 中逐一测算占地尺寸并推演网格排布方案，在《都市：天际线 2》发售初期引发了不少讨论；同期也为《都市：天际线 2》BWIKI 编写并补充了多篇条目。",
    bodyHant:
      "發布圖文《天際線2 大學城佈局思路分享》，基於遊戲內建築資料在 Excel 中逐一測算佔地尺寸並推演網格排布方案，在《都市：天際線 2》發售初期引發了不少討論；同期也為《都市：天際線 2》BWIKI 編寫並補充了多篇條目。",
    bodyJa:
      "図解記事『Cities: Skylines II 大学街レイアウト考察』を公開。ゲーム内データから各施設の敷地サイズを Excel で精査し、区画配置案を体系化して発売初期に反響を得た。同時期には『Cities: Skylines II』BWIKI の項目執筆・加筆にも参加。",
    bodyEn:
      "Published an illustrated guide on Cities: Skylines II university district planning, cataloging in-game building footprints in Excel to derive grid layouts during the launch window; also authored and expanded entries for the Cities: Skylines II BWIKI.",
  },
  {
    id: "2024-01-07",
    periodZh: "2024.01 – 07",
    periodHant: "2024.01 – 07",
    periodJa: "2024.01 – 07",
    periodEn: "2024.01 – 07",
    bodyZh:
      "1 至 3 月推出首部视频系列（大不列颠）；4 月起涉足模组汉化，并于 5 至 6 月在此基础上制作了第二部视频系列（意大利）；7 月开始系统整理《维多利亚 3》2D 美术素材，用于提升视频的视觉呈现品质。",
    bodyHant:
      "1 至 3 月推出首部影片系列（大不列顛）；4 月起涉足模組漢化，並於 5 至 6 月在此基礎上製作了第二部影片系列（義大利）；7 月開始系統整理《維多利亞 3》2D 美術素材，用於提升影片的視覺呈現品質。",
    bodyJa:
      "1～3 月に初の動画シリーズ（グレートブリテン編）を公開。4 月から MOD の中国語ローカライズに着手し、その成果を活かして 5～6 月に第 2 シリーズ（イタリア編）を制作。7 月からは映像品質向上のため『Victoria 3』の 2D アート素材を体系的に整理。",
    bodyEn:
      "Released a debut video series (Great Britain) from January to March; began mod localization in April and built on it for a second series (Italy) in May and June; started cataloging Victoria 3 2D art assets in July to elevate video presentation quality.",
  },
  {
    id: "2025-07",
    periodZh: "2025.07",
    periodHant: "2025.07",
    periodJa: "2025.07",
    periodEn: "2025.07",
    bodyZh:
      "启动《公司图鉴》系列视频，系统梳理并可视化展示游戏内公司信息，收获了社区的广泛好评。伴随版本更迭，该系列历经多轮迭代，逐渐沉淀出辨识度鲜明的视觉语言，也成为个人代表作。",
    bodyHant:
      "啟動《公司圖鑑》系列影片，系統梳理並視覺化展示遊戲內公司資訊，收穫了社群的廣泛好評。伴隨版本更迭，該系列歷經多輪迭代，逐漸沉澱出辨識度鮮明的視覺語言，也成為個人代表作。",
    bodyJa:
      "企業情報を体系的に可視化する動画シリーズ『会社図鑑』を開始し、コミュニティから高い評価を獲得。本体アップデートに合わせた改訂を重ねる中で独自のビジュアル表現を確立し、自身の代表作となった。",
    bodyEn:
      "Launched the Company Compendium video series to organize and visualize in-game company mechanics, earning wide community acclaim. Refined across major patches, it established a recognizable visual language and became a signature series.",
  },
  {
    id: "2026-06",
    periodZh: "2026.06",
    periodHant: "2026.06",
    periodJa: "2026.06",
    periodEn: "2026.06",
    bodyZh:
      "在 Excel 表格、Wiki 与视频等多种载体上的探索，催生了搭建独立资料站的构想，只是早先受限于精力、成本与技术条件未能付诸实践。2026 年 6 月，为更高效、准确地整理公司数据，开始借助 AI 批量提取与归纳游戏脚本，搭建可视化资料站 Vic3database，并于 7 月正式上线。历经半年持续迭代，站点已发展为「原版全量主站 + 四大模组专题子站（维多利亚世纪 VC、真实资源储量&耕地 ERWR、RA 历史时间线人物站、TRRR 兼容包）」五站并行的格局，涵盖全板块图鉴检索、交互地图、跨版本脚本解读及产值/产业链规划工作台，现正推进 2.x 多语种架构升级。",
    bodyHant:
      "在 Excel 表格、Wiki 與影片等多種載體上的探索，催生了搭建獨立資料站的構想，只是早先受限於精力、成本與技術條件未能付諸實踐。2026 年 6 月，為更高效、準確地整理公司資料，開始藉助 AI 批次提取與歸納遊戲腳本，搭建視覺化資料站 Vic3database，並於 7 月正式上線。歷經半年持續迭代，站點已發展為「原版全量主站 + 四大模組專題子站（維多利亞世紀 VC、真實資源儲量&耕地 ERWR、RA 歷史時間線人物站、TRRR 相容包）」五站並行的格局，涵蓋全板塊圖鑑檢索、互動地圖、跨版本腳本解讀及產值/產業鏈規劃工作台，現正推進 2.x 多語種架構升級。",
    bodyJa:
      "Excel・Wiki・動画と多様な媒体で情報を整理する中、独立したデータベースサイトを立ち上げる構想が生まれたものの、長らく時間・費用・技術面の制約で実現に至らなかった。2026 年 6 月、企業データの正確かつ効率的な整備を契機に AI によるスクリプト一括抽出と体系化に着手し、Web データベース Vic3database を構築、7 月に一般公開。約半年の継続開発を経て、「バニラ全量メインサイト＋4 つの MOD 専用サブサイト（Victorian Century [VC]、Explorable Real-World Resources [ERWR]、RA 歴史タイムライン人物サイト、TRRR 互換パッチ）」の 5 サイト体制へと成長し、全分野の図鑑検索・インタラクティブマップ・バージョン横断スクリプト解説・産出／産業チェーン計画ワークベンチを統合。現在 2.x 多言語アーキテクチャへの移行を推進中。",
    bodyEn:
      "Working across spreadsheets, wikis, and videos sparked the goal of building a dedicated reference site, though constraints in time, budget, and engineering capacity delayed execution. In June 2026, to compile company data more accurately and efficiently, began using AI to batch-extract and structure game scripts, launching Vic3database publicly in July. Over six months of steady iteration, it expanded into a five-site suite—the full vanilla database plus four mod subsites (Victorian Century VC, Explorable Real-World Resources ERWR, Realism AI History Line Characters, and the TRRR Compat Pack)—combining full-board lookup, interactive maps, cross-version script interpretation, and output/industry planning workbenches, with the 2.x multilingual architecture upgrade currently underway.",
  },
  {
    id: "2026-12",
    periodZh: "2026.12",
    periodHant: "2026.12",
    periodJa: "2026.12",
    periodEn: "2026.12",
    bodyZh:
      "在开发维护站群之余亦尝试模组制作。2026 年 12 月，依据真实资源储量模组的核算逻辑，重新计算并重置了 Tech & Res 模组的特有资源分布，发布 TRRR 兼容包；另有若干新模组正在筹备与制作中。",
    bodyHant:
      "在開發維護站群之餘亦嘗試模組製作。2026 年 12 月，依據真實資源儲量模組的核算邏輯，重新計算並重置了 Tech & Res 模組的特有資源分佈，發布 TRRR 相容包；另有若干新模組正在籌備與製作中。",
    bodyJa:
      "サイト群の保守と並行して MOD 制作にも着手。2026 年 12 月、Explorable Real-World Resources の資源算出ロジックに基づき Tech & Res 固有資源を再計算・再配置した TRRR 互換パッチを公開。ほかにも複数の新作 MOD を企画・制作中。",
    bodyEn:
      "Also branched into mod development alongside maintaining the database suite. In December 2026, recalculated and redistributed Tech & Res's unique resources using the Explorable Real-World Resources model to release the TRRR compatibility patch, with several additional mods currently in production.",
  },
];

const EXTERNAL_LINKS: readonly ExternalLinkItem[] = [
  {
    id: "bilibili",
    iconKind: "mask",
    iconSrc: "/assets/brand-icons/bilibili.svg",
    labelZh: "Bilibili",
    labelHant: "Bilibili",
    labelJa: "Bilibili",
    labelEn: "Bilibili",
    href: "https://space.bilibili.com/15703791",
    sub: "space.bilibili.com/15703791",
  },
  {
    id: "youtube",
    iconKind: "mask",
    iconSrc: "/assets/brand-icons/youtube.svg",
    labelZh: "YouTube",
    labelHant: "YouTube",
    labelJa: "YouTube",
    labelEn: "YouTube",
    href: "https://www.youtube.com/@YukimiSchimotzki",
    sub: "@YukimiSchimotzki",
  },
  {
    id: "steam",
    iconKind: "mask",
    iconSrc: "/assets/brand-icons/steam.svg",
    labelZh: "Steam 创意工坊",
    labelHant: "Steam 創意工坊",
    labelJa: "Steam ワークショップ",
    labelEn: "Steam Workshop",
    href: "https://steamcommunity.com/id/YukimiSchimotzki/myworkshopfiles/",
    sub: "YukimiSchimotzki",
  },
  {
    id: "github",
    iconKind: "github",
    labelZh: "GitHub",
    labelHant: "GitHub",
    labelJa: "GitHub",
    labelEn: "GitHub",
    href: "https://github.com/Schimotzki",
    sub: "github.com/Schimotzki",
  },
  {
    id: "afdian",
    iconKind: "afdian",
    labelZh: "BUY ME A TEA",
    labelHant: "BUY ME A TEA",
    labelJa: "BUY ME A TEA",
    labelEn: "BUY ME A TEA",
    href: "https://afdian.com/a/shimotsukiyukimi",
    sub: "afdian.com/a/shimotsukiyukimi",
  },
];

const WATERMARK_WORDMARK_SRC = "/assets/brand/developer/wordmark-serif.webp";

let cachedWordmarkPromise: Promise<HTMLImageElement | null> | null = null;
function loadWordmarkImage(): Promise<HTMLImageElement | null> {
  if (!cachedWordmarkPromise) {
    cachedWordmarkPromise = new Promise((resolve) => {
      const wm = new Image();
      wm.decoding = "async";
      wm.onload = () => resolve(wm);
      wm.onerror = () => resolve(null);
      wm.src = WATERMARK_WORDMARK_SRC;
    });
  }
  return cachedWordmarkPromise;
}

/**
 * Draws the portrait onto an HTML5 canvas with a sparse, refined diagonal watermark
 * reusing the official YUKIMI SCHIMOTZKI serif wordmark asset.
 */
function ProtectedPortraitCanvas({
  src,
  alt,
  className,
  watermarkAlpha,
}: {
  src: string;
  alt: string;
  className?: string;
  watermarkAlpha: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.decoding = "async";

    Promise.all([
      new Promise<HTMLImageElement | null>((resolve) => {
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      }),
      loadWordmarkImage(),
    ]).then(([portrait, wordmark]) => {
      if (cancelled || !portrait) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const w = portrait.naturalWidth || 800;
      const h = portrait.naturalHeight || 800;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(portrait, 0, 0, w, h);

      if (!wordmark || watermarkAlpha <= 0) return;

      // Crop tight vertical bounds of wordmark-serif.webp (1200x220, letters occupy y=70..156)
      const wmW = wordmark.naturalWidth || 1200;
      const wmH = wordmark.naturalHeight || 220;
      const cropY = Math.round(wmH * 0.30);
      const cropH = Math.max(1, Math.round(wmH * 0.42));

      // Scale watermark cleanly relative to artwork size with generous breathing room
      const baseUnit = Math.min(w, h);
      const drawW = Math.round(baseUnit * 0.44);
      const drawH = Math.max(12, Math.round(drawW * (cropH / wmW)));
      const stepX = Math.round(drawW * 1.68);
      const stepY = Math.round(drawH * 4.6);

      // Tint the white serif wordmark onto an offscreen canvas in crisp mid-slate steel-grey
      // so it stays clean and legible on both light hair/snow backgrounds and dark garments without muddy shadows
      const tintCanvas = document.createElement("canvas");
      tintCanvas.width = drawW;
      tintCanvas.height = drawH;
      const tCtx = tintCanvas.getContext("2d");
      if (!tCtx) return;
      tCtx.drawImage(wordmark, 0, cropY, wmW, cropH, 0, 0, drawW, drawH);
      tCtx.globalCompositeOperation = "source-in";
      tCtx.fillStyle = "#5c6c7d";
      tCtx.fillRect(0, 0, drawW, drawH);

      ctx.save();
      ctx.globalCompositeOperation = "source-atop";
      ctx.globalAlpha = watermarkAlpha;

      ctx.translate(w / 2, h / 2);
      ctx.rotate(-Math.PI / 8);

      const span = Math.ceil(Math.hypot(w, h) * 0.72);
      let rowIdx = 0;
      for (let y = -span; y <= span; y += stepY) {
        const rowShift = rowIdx % 2 === 0 ? 0 : Math.round(stepX * 0.5);
        for (let x = -span; x <= span; x += stepX) {
          ctx.drawImage(
            tintCanvas,
            x + rowShift - drawW / 2,
            y - drawH / 2,
            drawW,
            drawH,
          );
        }
        rowIdx++;
      }
      ctx.restore();
    });

    return () => {
      cancelled = true;
    };
  }, [src, watermarkAlpha]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={alt}
      className={className}
      draggable={false}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    />
  );
}

function ExternalLinkBrandIcon({ item }: { item: ExternalLinkItem }) {
  if (item.iconKind === "mask" && item.iconSrc) {
    return (
      <span
        className="v2-dev-brand-mask"
        aria-hidden="true"
        style={{
          maskImage: `url("${item.iconSrc}")`,
          WebkitMaskImage: `url("${item.iconSrc}")`,
        }}
      />
    );
  }
  if (item.iconKind === "github") {
    return (
      <svg
        className="v2-dev-brand-svg"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
      </svg>
    );
  }
  return (
    <svg
      className="v2-dev-brand-svg"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M13.68 2.15a.9.9 0 0 1 .85 1.18L12.74 9.2h4.78a.9.9 0 0 1 .73 1.43l-7.25 9.9a.9.9 0 0 1-1.58-.8l1.62-6.13H6.48a.9.9 0 0 1-.74-1.42l7.15-9.66a.9.9 0 0 1 .79-.37Z" />
    </svg>
  );
}

export function DeveloperProfilePage() {
  const { manifest, locale, t, navigate, buildHref } = useApp();
  const isZh = isChineseLocale(locale);
  const isHant = locale === "zh-Hant";
  const isJa = locale === "ja";

  const [selectedEdition] = useState<PortraitEdition>(
    () => PORTRAIT_EDITIONS[Math.floor(Math.random() * PORTRAIT_EDITIONS.length)],
  );
  const [previewOpen, setPreviewOpen] = useState(false);

  const pick = (zh: string, hant: string, en: string, ja?: string) =>
    isHant ? hant : isZh ? zh : isJa && ja ? ja : en;

  const canNavIg = isRouteSupportedBySite(manifest, "/interest-group");
  const canNavCharacter = isRouteSupportedBySite(manifest, "/character");

  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const title = pick(
      "霜月雪见 · 开发者档案",
      "霜月雪見 · 開發者檔案",
      "Yukimi Schimotzki · Developer Profile",
      "霜月ユキミ · 開発者プロフィール",
    );
    document.title = `${title} - ${siteName}`;
  }, [manifest, locale, isZh, isHant, isJa]);

  useEffect(() => {
    if (!previewOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewOpen]);

  const primaryName = pick("霜月雪见", "霜月雪見", "Yukimi Schimotzki", "霜月ユキミ");
  const altNamesLine = pick(
    "（霜月ユキミ/Yukimi Schimotzki）",
    "（霜月ユキミ/Yukimi Schimotzki）",
    " (霜月雪见 / 霜月ユキミ)",
    "（霜月雪見/Yukimi Schimotzki）",
  );
  const editionLabel = pick(
    selectedEdition.labelZh,
    selectedEdition.labelHant,
    selectedEdition.labelEn,
    selectedEdition.labelJa,
  );
  const igName = pick("知识分子", "知識分子", "Intelligentsia", "知識人");
  const igFieldLabel = t(
    "board.character.field.interestGroup",
    pick("利益集团", "利益集團", "Interest Group", "利益集団"),
  );
  const roleFieldLabel = t(
    "board.character.field.role",
    pick("角色身份", "角色身份", "Role", "役割"),
  );
  const roleLabel = pick("开发者", "開發者", "Developer", "開発者");

  const renderTraitPill = (trait: CharacterTraitItem) => {
    const label = pick(trait.labelZh, trait.labelHant, trait.labelEn, trait.labelJa);
    const desc = pick(trait.descZh, trait.descHant, trait.descEn, trait.descJa);
    const categoryLabel =
      trait.category === "personality"
        ? pick("性格特质", "性格特質", "Personality Trait", "性格特性")
        : pick("技能特质", "技能特質", "Skill Trait", "スキル特性");
    const target = `/character/traits/${encodeURIComponent(trait.key)}`;
    return (
      <EntityPill
        key={trait.key}
        colorGroup={9}
        iconSrc={trait.iconSrc}
        label={label}
        interactive={canNavCharacter}
        href={canNavCharacter ? buildHref(target) : undefined}
        onClick={canNavCharacter ? () => navigate(target) : undefined}
        tooltipTitle={label}
        tooltipContent={
          <div className="v2-dev-trait-tooltip">
            <div className="v2-dev-trait-tooltip-kind">{categoryLabel}</div>
            <p className="v2-dev-trait-tooltip-desc">{desc}</p>
          </div>
        }
      />
    );
  };

  const igIconNode = canNavIg ? (
    <a
      href={buildHref("/interest-group/ig_intelligentsia")}
      className="v2-dev-ig-icon-btn"
      aria-label={`${igFieldLabel}: ${igName}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        navigate("/interest-group/ig_intelligentsia");
      }}
    >
      <img
        src="/assets/interest-groups/intelligensia.webp"
        alt={igName}
        width="24"
        height="24"
        data-no-lightbox=""
      />
    </a>
  ) : (
    <span
      className="v2-dev-ig-icon-btn is-static"
      tabIndex={0}
      aria-label={`${igFieldLabel}: ${igName}`}
    >
      <img
        src="/assets/interest-groups/intelligensia.webp"
        alt={igName}
        width="24"
        height="24"
        data-no-lightbox=""
      />
    </span>
  );

  return (
    <div className="v2-dev-page">
      {/* Section A: In-Game Character Dossier Card */}
      <section
        className="v2-dev-dossier"
        aria-label={pick(
          "开发者人物档案",
          "開發者人物檔案",
          "Developer Character Dossier",
          "開発者キャラクター情報",
        )}
      >
        <div className="v2-dev-visual-col">
          <button
            type="button"
            className={`v2-dev-portrait-stage ${selectedEdition.stageClass}`}
            aria-label={pick(
              `放大预览 ${primaryName} 形象`,
              `放大預覽 ${primaryName} 形象`,
              `Zoom portrait of ${primaryName}`,
              `${primaryName} のビジュアルを拡大表示`,
            )}
            onClick={() => setPreviewOpen(true)}
            onContextMenu={(e) => e.preventDefault()}
            onDragStart={(e) => e.preventDefault()}
          >
            <ProtectedPortraitCanvas
              src={selectedEdition.src}
              alt={`${primaryName} — ${editionLabel}`}
              className="v2-dev-portrait-canvas"
              watermarkAlpha={0.1}
            />
            <span className="v2-dev-portrait-shield" aria-hidden="true" />
          </button>

          {SHOW_RESERVED_MODEL_SLOT ? (
            /* Reserved 3D character model stage slot (disabled by default) */
            <div className="v2-dev-model-slot" aria-hidden="true" />
          ) : null}
        </div>

        <div className="v2-dev-info-col">
          {/* Nameplate: Full Name + Role & IG Icons Inline + Serif Wordmark */}
          <header className="v2-dev-nameplate">
            <div className="v2-dev-nameplate-main">
              <div className="v2-dev-nameplate-identity">
                <h1 className="v2-dev-primary-name">
                  <span>{primaryName}</span>
                  <span className="v2-dev-name-sub">{altNamesLine}</span>
                </h1>

                <div className="v2-dev-header-badges">
                  <NestedTooltip
                    title={roleLabel}
                    content={<span>{roleFieldLabel}</span>}
                  >
                    <span
                      className="v2-dev-role-icon-btn"
                      tabIndex={0}
                      aria-label={`${roleFieldLabel}: ${roleLabel}`}
                    >
                      <img
                        className="v2-dev-role-icon"
                        src="/assets/brand/developer/role-developer.webp"
                        alt={roleLabel}
                        width="24"
                        height="24"
                        data-no-lightbox=""
                      />
                    </span>
                  </NestedTooltip>

                  <NestedTooltip
                    title={igName}
                    content={<span>{igFieldLabel}</span>}
                  >
                    {igIconNode}
                  </NestedTooltip>
                </div>
              </div>

              <div className="v2-dev-nameplate-wordmark">
                <img
                  className="v2-dev-wordmark-img"
                  src="/assets/brand/developer/wordmark-serif.webp"
                  alt="Yukimi Schimotzki"
                  data-no-lightbox=""
                />
              </div>
            </div>
          </header>

          {/* 6 Vanilla Character Traits (Frameless Compact Row) */}
          <div
            className="v2-dev-traits-flow"
            aria-label={pick(
              "人物特质",
              "人物特質",
              t("board.character.field.traits", "Character Traits"),
              "人物特性",
            )}
          >
            {CHARACTER_TRAITS.map(renderTraitPill)}
          </div>

          {/* One-line Identity Statement Bar */}
          <div className="v2-dev-tagline-box">
            <p className="v2-dev-tagline-text">
              {pick(
                "玩家，游戏社区贡献者，游戏资料库与模组开发者。",
                "玩家，遊戲社群貢獻者，遊戲資料庫與模組開發者。",
                "Player, game community contributor, and developer of game databases and mods.",
                "プレイヤー、ゲームコミュニティ貢献者、ゲームデータベース＆MOD 開発者。",
              )}
            </p>
          </div>
        </div>
      </section>

      {/* Section B: Chronological Biography */}
      <section className="v2-dev-panel">
        <h2 className="v2-dev-panel-title">
          <LucideIcon name="file-text" size={16} />
          <span>{pick("个人简介", "個人簡介", "Biography", "プロフィール")}</span>
        </h2>
        <ol className="v2-dev-timeline">
          {BIO_TIMELINE.map((entry) => (
            <li key={entry.id} className="v2-dev-timeline-item">
              <div className="v2-dev-timeline-axis">
                <span className="v2-dev-timeline-period tnum">
                  {pick(entry.periodZh, entry.periodHant, entry.periodEn, entry.periodJa)}
                </span>
                <span className="v2-dev-timeline-node" aria-hidden="true" />
              </div>
              <p className="v2-dev-timeline-body">
                {pick(entry.bodyZh, entry.bodyHant, entry.bodyEn, entry.bodyJa)}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* Section C: External Profiles (5 full-width rows) */}
      <section className="v2-dev-panel">
        <h2 className="v2-dev-panel-title">
          <LucideIcon name="link" size={16} />
          <span>
            {pick(
              "外部主页",
              "外部主頁",
              "External Profiles",
              "外部リンク",
            )}
          </span>
        </h2>
        <div className="v2-dev-links-list">
          {EXTERNAL_LINKS.map((item) => (
            <a
              key={item.id}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className="v2-dev-link-row"
            >
              <span className="v2-dev-link-main">
                <span className="v2-dev-link-icon">
                  <ExternalLinkBrandIcon item={item} />
                </span>
                <span className="v2-dev-link-label">
                  {pick(item.labelZh, item.labelHant, item.labelEn, item.labelJa)}
                </span>
              </span>
              <span className="v2-dev-link-right">
                <span className="v2-dev-link-sub">{item.sub}</span>
                <span className="v2-dev-link-ext" aria-hidden="true">
                  <LucideIcon name="external-link" size={14} />
                </span>
              </span>
            </a>
          ))}
        </div>
      </section>

      {/* Bottom Actions */}
      <div className="v2-dev-footer-actions">
        <button type="button" className="v2-btn" onClick={() => navigate("/about")}>
          <LucideIcon name="info" size={14} />
          <span>{pick("关于本站", "關於本站", "About Site", "このサイトについて")}</span>
        </button>
        <button type="button" className="v2-btn is-primary" onClick={() => navigate("/")}>
          <LucideIcon name="home" size={14} />
          <span>{pick("返回首页", "返回首頁", "Back to Home", "ホームへ戻る")}</span>
        </button>
      </div>

      {/* Protected Watermarked Portrait Zoom Preview */}
      {previewOpen ? (
        <div
          className="v2-dev-zoom-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`${primaryName} · ${editionLabel}`}
          onClick={() => setPreviewOpen(false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div
            className="v2-dev-zoom-dialog"
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            onDragStart={(e) => e.preventDefault()}
          >
            <div className="v2-dev-zoom-head">
              <span className="v2-dev-zoom-title">
                {primaryName} · {editionLabel}
              </span>
              <button
                type="button"
                className="v2-dev-zoom-close"
                aria-label={pick("关闭预览", "關閉預覽", "Close preview", "プレビューを閉じる")}
                onClick={() => setPreviewOpen(false)}
              >
                <LucideIcon name="x" size={16} />
              </button>
            </div>
            <div className="v2-dev-zoom-stage">
              <ProtectedPortraitCanvas
                src={selectedEdition.src}
                alt={`${primaryName} — ${editionLabel}`}
                className="v2-dev-zoom-canvas"
                watermarkAlpha={0.22}
              />
              <span className="v2-dev-portrait-shield" aria-hidden="true" />
            </div>
            <div className="v2-dev-zoom-foot">
              {pick(
                "仅限站内预览 · 形象版权归原作者所有，请勿保存或二传",
                "僅限站內預覽 · 形象版權歸原作者所有，請勿儲存或轉載",
                "In-site preview only · Artwork rights reserved; saving or redistribution prohibited",
                "サイト内プレビュー専用 · 著作権は制作者に帰属します（保存・転載禁止）",
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
