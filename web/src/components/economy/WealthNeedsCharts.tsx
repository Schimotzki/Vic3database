import { useEffect, useMemo, useState } from "react";
import { EconomyImg } from "@/components/economy/EconomyImg";
import { useApp } from "@/core/app-context";
import {
  getSolTierForWealth,
  solIconUrl,
  type NormalizedNeedCategory,
} from "@/core/domain/economy-boards-engine";
import { isChineseLocale } from "@/core/locales-config";
import { entityText, formatNumber, tLocale, pickBilingualText } from "@/core/i18n";
import type { NeedsBuyPackageRecord } from "@/core/types";

// High-separation 16-color palette (paired with subtle dash patterns for lines >= 10)
const NEED_PALETTE = [
  "#f0a45a", // warm amber
  "#5fc992", // bright emerald
  "#68b5f5", // crisp sky
  "#ef6f6c", // coral red
  "#e6cf6b", // brass gold
  "#c686e8", // orchid purple
  "#47cfd4", // cyan teal
  "#a9d164", // lime olive
  "#f28db8", // pink rose
  "#8794f5", // periwinkle
  "#ff8747", // tangerine
  "#38b28e", // jade green
  "#e0678e", // crimson rose
  "#7aa4d6", // steel blue
  "#d5c7a3", // parchment sand
  "#b5a0ff", // lavender
];

const NEED_DASH_PATTERNS = [
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  "6 3",
  "6 3",
  "3 2.5",
  "3 2.5",
  "8 3 2 3",
  "8 3 2 3",
  "2 2",
];

const QUICK_SOL_PRESETS = [
  { key: "destitute", level: 3, min: 1, max: 4, zh: "赤贫 3", en: "Destitute 3" },
  { key: "struggling", level: 7, min: 5, max: 9, zh: "挣扎 7", en: "Struggling 7" },
  { key: "impoverished", level: 12, min: 10, max: 14, zh: "贫困 12", en: "Impoverished 12" },
  { key: "middling", level: 17, min: 15, max: 19, zh: "温饱 17", en: "Middling 17" },
  { key: "secure", level: 22, min: 20, max: 24, zh: "安稳 22", en: "Secure 22" },
  { key: "prosperous", level: 27, min: 25, max: 29, zh: "宽裕 27", en: "Prosperous 27" },
  { key: "affluent", level: 35, min: 30, max: 39, zh: "殷实 35", en: "Affluent 35" },
  { key: "wealthy", level: 45, min: 40, max: 49, zh: "富有 45", en: "Wealthy 45" },
  { key: "lavish", level: 55, min: 50, max: 59, zh: "奢侈 55", en: "Lavish 55" },
  { key: "opulent", level: 75, min: 60, max: 99, zh: "奢华 75", en: "Opulent 75" },
];

const LOG_CANDIDATE_TICKS = [1, 10, 50, 200, 1000, 5000, 20000, 100000, 500000, 2000000];

interface WealthNeedsChartsProps {
  mode: "line" | "pie";
  needs: NormalizedNeedCategory[];
  packages: NeedsBuyPackageRecord[];
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeDonutArc(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startDeg: number,
  endDeg: number,
): string {
  const span = Math.min(endDeg - startDeg, 359.99);
  const startOuter = polarToCartesian(cx, cy, outerR, startDeg);
  const endOuter = polarToCartesian(cx, cy, outerR, startDeg + span);
  const startInner = polarToCartesian(cx, cy, innerR, startDeg + span);
  const endInner = polarToCartesian(cx, cy, innerR, startDeg);
  const largeArc = span > 180 ? 1 : 0;
  return [
    `M ${startOuter.x.toFixed(2)} ${startOuter.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${endOuter.x.toFixed(2)} ${endOuter.y.toFixed(2)}`,
    `L ${startInner.x.toFixed(2)} ${startInner.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${endInner.x.toFixed(2)} ${endInner.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

export function WealthNeedsCharts({ mode, needs, packages }: WealthNeedsChartsProps) {
  const { locale, i18n } = useApp();

  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth <= 640 : false,
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 640px)");
    const sync = () => setIsCompactViewport(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Line chart states
  const [useLogScale, setUseLogScale] = useState(true);
  const [maxLevel, setMaxLevel] = useState<30 | 50 | 99>(50);
  const [hiddenNeeds, setHiddenNeeds] = useState<Set<string>>(() => new Set());
  const [hoveredLevel, setHoveredLevel] = useState<number | null>(null);
  const [focusedNeedKey, setFocusedNeedKey] = useState<string>("");

  // Pie chart states
  const [pieLevel, setPieLevel] = useState<number>(20);
  const [hoveredSliceKey, setHoveredSliceKey] = useState<string>("");

  const colorByNeed = useMemo(
    () => new Map(needs.map((n, i) => [n.key, NEED_PALETTE[i % NEED_PALETTE.length]])),
    [needs],
  );
  const dashByNeed = useMemo(
    () => new Map(needs.map((n, i) => [n.key, NEED_DASH_PATTERNS[i % NEED_DASH_PATTERNS.length]])),
    [needs],
  );

  const pkgByLevel = useMemo(
    () => new Map(packages.map((p) => [p.level, p])),
    [packages],
  );

  // ==========================================================================
  // Mode A: Interactive SVG Line Chart (Responsive Desktop / Mobile ViewBox)
  // ==========================================================================
  if (mode === "line") {
    const visiblePackages = packages.filter((p) => p.level <= maxLevel);
    const activeNeeds = needs.filter((n) => !hiddenNeeds.has(n.key));

    let maxVal = 10;
    for (const pkg of visiblePackages) {
      for (const n of activeNeeds) {
        const v = pkg.values?.[n.key];
        if (Number.isFinite(v) && Number(v) > maxVal) maxVal = Number(v);
      }
    }

    // Dynamic upper ceiling tick so log curves never float above the highest gridline
    const logUpperTick =
      LOG_CANDIDATE_TICKS.find((t) => t >= maxVal) ??
      Math.pow(10, Math.ceil(Math.log10(Math.max(10, maxVal))));
    const scaleMax = useLogScale ? Math.max(logUpperTick, maxVal) : Math.ceil(maxVal * 1.05);

    const W = isCompactViewport ? 440 : 1040;
    const H = isCompactViewport ? 290 : 410;
    const padL = isCompactViewport ? 48 : 74;
    const padR = isCompactViewport ? 14 : 24;
    const padT = isCompactViewport ? 24 : 28;
    const padB = isCompactViewport ? 38 : 44;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const axisFontSize = isCompactViewport ? 11.5 : 12;

    const minLv = visiblePackages[0]?.level ?? 1;
    const endLv = visiblePackages[visiblePackages.length - 1]?.level ?? maxLevel;
    const xOf = (lv: number) =>
      padL + ((lv - minLv) / Math.max(1, endLv - minLv)) * plotW;

    const yOf = (val: number) => {
      if (useLogScale) {
        const logMax = Math.log10(Math.max(10, scaleMax));
        const clamped = Math.max(1, val);
        const logV = Math.log10(clamped);
        return padT + plotH - (logV / Math.max(0.01, logMax)) * plotH;
      }
      return padT + plotH - (Math.max(0, val) / Math.max(1, scaleMax)) * plotH;
    };

    const yTicks = useLogScale
      ? LOG_CANDIDATE_TICKS.filter((v) => v <= scaleMax)
      : [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(scaleMax * r));

    const xTickStep = isCompactViewport
      ? maxLevel <= 30
        ? 5
        : maxLevel <= 50
          ? 10
          : 20
      : maxLevel <= 50
        ? 5
        : 10;
    const xTicks: number[] = [1];
    for (let lv = xTickStep; lv <= endLv; lv += xTickStep) {
      if (lv > 1) xTicks.push(lv);
    }
    if (xTicks[xTicks.length - 1] !== endLv && endLv - xTicks[xTicks.length - 1] >= xTickStep * 0.45) {
      xTicks.push(endLv);
    }

    const hoveredPkg = hoveredLevel ? pkgByLevel.get(hoveredLevel) : null;
    const hoveredEntries = hoveredPkg
      ? activeNeeds
          .map((n) => ({
            key: n.key,
            label: entityText(i18n, n, "name", n.key),
            color: colorByNeed.get(n.key) || "#f0a45a",
            val: hoveredPkg.values?.[n.key],
          }))
          .filter((x) => Number.isFinite(x.val) && Number(x.val) > 0)
          .sort((a, b) => Number(b.val) - Number(a.val))
      : [];

    const toggleNeed = (key: string) => {
      setHiddenNeeds((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
    };

    const soloNeed = (key: string) => {
      const onlyThisVisible =
        !hiddenNeeds.has(key) && hiddenNeeds.size === Math.max(0, needs.length - 1);
      if (onlyThisVisible) {
        setHiddenNeeds(new Set());
      } else {
        setHiddenNeeds(new Set(needs.filter((n) => n.key !== key).map((n) => n.key)));
      }
    };

    const selectTopThree = () => {
      const refPkg = visiblePackages[visiblePackages.length - 1] || packages[packages.length - 1];
      const ranked = [...needs]
        .sort((a, b) => Number(refPkg?.values?.[b.key] || 0) - Number(refPkg?.values?.[a.key] || 0))
        .slice(0, 3)
        .map((n) => n.key);
      const keep = new Set(ranked);
      setHiddenNeeds(new Set(needs.filter((n) => !keep.has(n.key)).map((n) => n.key)));
    };

    const formatCompactTick = (val: number) => {
      if (isCompactViewport && val >= 10000) return `${Math.round(val / 1000)}k`;
      return formatNumber(val, locale, 0);
    };

    return (
      <div className="v2-needs-chart-wrap">
        <div className="v2-needs-chart-controls">
          <div className="v2-econ-filter-group">
            <span className="v2-econ-filter-label">{tLocale(locale, "v2.ui.17280afb", "Wealth Range")}</span>
            {([30, 50, 99] as const).map((cap) => (
              <button
                key={cap}
                type="button"
                className="v2-econ-chip"
                aria-pressed={maxLevel === cap}
                onClick={() => setMaxLevel(cap)}
              >
                1–{cap}
              </button>
            ))}
          </div>
          <div className="v2-econ-filter-group">
            <span className="v2-econ-filter-label">{tLocale(locale, "v2.ui.a14f7253", "Y Axis")}</span>
            <button
              type="button"
              className="v2-econ-chip"
              aria-pressed={useLogScale}
              onClick={() => setUseLogScale(true)}
            >
              {tLocale(locale, "v2.ui.0b00e840", "Logarithmic")}
            </button>
            <button
              type="button"
              className="v2-econ-chip"
              aria-pressed={!useLogScale}
              onClick={() => setUseLogScale(false)}
            >
              {tLocale(locale, "v2.ui.8028fd2f", "Linear")}
            </button>
          </div>
          <div className="v2-econ-filter-group">
            {hiddenNeeds.size > 0 ? (
              <button
                type="button"
                className="v2-econ-chip"
                onClick={() => setHiddenNeeds(new Set())}
              >
                {tLocale(locale, "v2.ui.fdd13966", "Show All")}
              </button>
            ) : (
              <button
                type="button"
                className="v2-econ-chip"
                onClick={selectTopThree}
              >
                {tLocale(locale, "v2.ui.d26137fb", "Top 3 Only")}
              </button>
            )}
            <span className="v2-muted" style={{ fontSize: 12 }}>
              {tLocale(locale, "v2.ui.3814cdd4", "Click: toggle · Double-click: solo")}
            </span>
          </div>
        </div>

        <div className="v2-needs-svg-stage">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="v2-needs-line-svg"
            role="img"
            aria-label={tLocale(locale, "v2.ui.227803b6", "Pop needs by wealth level line chart")}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * W;
              const ratio = Math.max(0, Math.min(1, (relX - padL) / plotW));
              const lv = Math.round(minLv + ratio * (endLv - minLv));
              setHoveredLevel(lv);
            }}
            onMouseLeave={() => setHoveredLevel(null)}
          >
            {/* Axis titles */}
            <text x={padL} y={13} textAnchor="start" fill="#8f8b82" fontSize={isCompactViewport ? 10.5 : 11.5}>
              {tLocale(locale, "v2.ui.b533c0e9", "Demand Value ({v0})", { v0: useLogScale ? "Log₁₀" : "Linear", v1: useLogScale ? "对数刻度" : "线性刻度" })}
            </text>
            <text x={padL + plotW / 2} y={H - 4} textAnchor="middle" fill="#8f8b82" fontSize={isCompactViewport ? 10.5 : 11.5}>
              {tLocale(locale, "v2.ui.ed7e1145", "Wealth Level")}
            </text>

            {/* Horizontal grid lines */}
            {yTicks.map((val) => {
              const y = yOf(val);
              return (
                <g key={`y:${val}`}>
                  <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="rgba(185,174,150,0.14)" strokeWidth={1} />
                  <text x={padL - 7} y={y + 4} textAnchor="end" fill="#a6a29a" fontSize={axisFontSize}>
                    {formatCompactTick(val)}
                  </text>
                </g>
              );
            })}

            {/* X axis ticks */}
            {xTicks.map((lv) => {
              const x = xOf(lv);
              return (
                <g key={`x:${lv}`}>
                  <line x1={x} x2={x} y1={padT} y2={H - padB} stroke="rgba(185,174,150,0.08)" strokeWidth={1} />
                  <text x={x} y={H - 20} textAnchor="middle" fill="#a6a29a" fontSize={axisFontSize}>
                    {lv}
                  </text>
                </g>
              );
            })}

            {/* Need curves */}
            {activeNeeds.map((need) => {
              const pts: string[] = [];
              for (const pkg of visiblePackages) {
                const v = pkg.values?.[need.key];
                if (!Number.isFinite(v) || Number(v) <= 0) continue;
                pts.push(`${xOf(pkg.level).toFixed(1)},${yOf(Number(v)).toFixed(1)}`);
              }
              if (pts.length < 2) return null;
              const isFocused = focusedNeedKey === need.key;
              const dimmed = Boolean(focusedNeedKey) && !isFocused;
              return (
                <polyline
                  key={need.key}
                  fill="none"
                  stroke={colorByNeed.get(need.key) || "#f0a45a"}
                  strokeWidth={isFocused ? 3 : isCompactViewport ? 1.8 : 2}
                  strokeDasharray={dashByNeed.get(need.key)}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  opacity={dimmed ? 0.2 : 0.95}
                  style={{ transition: "opacity 0.14s ease, stroke-width 0.14s ease" }}
                  points={pts.join(" ")}
                />
              );
            })}

            {/* Hover vertical crosshair */}
            {hoveredLevel !== null && hoveredPkg ? (
              <g>
                <line
                  x1={xOf(hoveredLevel)}
                  x2={xOf(hoveredLevel)}
                  y1={padT}
                  y2={H - padB}
                  stroke="rgba(217, 181, 106, 0.72)"
                  strokeDasharray="4 3"
                  strokeWidth={1.2}
                />
                {hoveredEntries.map((ent) => (
                  <circle
                    key={ent.key}
                    cx={xOf(hoveredLevel)}
                    cy={yOf(Number(ent.val))}
                    r={focusedNeedKey === ent.key ? 4.5 : 3.2}
                    fill={ent.color}
                    stroke="#1a1a19"
                    strokeWidth={1.2}
                    opacity={focusedNeedKey && focusedNeedKey !== ent.key ? 0.25 : 1}
                  />
                ))}
              </g>
            ) : null}
          </svg>

          {hoveredLevel !== null && hoveredPkg ? (
            <div className="v2-needs-hover-summary">
              <div className="v2-needs-hover-head">
                <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <EconomyImg
                    icon={solIconUrl(getSolTierForWealth(hoveredLevel).key)}
                    className="v2-sol-icon"
                  />
                  <span>
                    {tLocale(locale, "v2.ui.171be7b7", "Wealth Lv.{v0}", { v0: hoveredLevel })} ·{" "}
                    {getSolTierForWealth(hoveredLevel)[isChineseLocale(locale) ? "zh" : "en"]}
                  </span>
                </strong>
                <span className="v2-muted tnum">
                  {tLocale(locale, "board.needs.total", "Total")}{" "}
                  {formatNumber(
                    hoveredEntries.reduce((s, e) => s + Number(e.val || 0), 0),
                    locale,
                    0,
                  )}
                </span>
              </div>
              <div className="v2-needs-hover-grid">
                {hoveredEntries.map((ent) => (
                  <span key={ent.key} className="v2-needs-hover-item">
                    <i style={{ background: ent.color }} />
                    <span>{ent.label}</span>
                    <strong className="tnum">{formatNumber(Number(ent.val), locale, 0)}</strong>
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {/* Interactive Legend inside same card container */}
          <div className="v2-needs-legend">
            {needs.map((n) => {
              const hidden = hiddenNeeds.has(n.key);
              const color = colorByNeed.get(n.key) || "#f0a45a";
              const hasDash = Boolean(dashByNeed.get(n.key));
              return (
                <button
                  key={n.key}
                  type="button"
                  className={`v2-needs-legend-btn ${hidden ? "is-hidden" : ""} ${focusedNeedKey === n.key ? "is-focused" : ""}`}
                  aria-pressed={!hidden}
                  title={tLocale(locale, "v2.ui.cc087af2", "Click to toggle, double-click to solo")}
                  onClick={() => toggleNeed(n.key)}
                  onDoubleClick={() => soloNeed(n.key)}
                  onMouseEnter={() => {
                    if (!hidden) setFocusedNeedKey(n.key);
                  }}
                  onMouseLeave={() => setFocusedNeedKey("")}
                >
                  <span
                    className={`v2-needs-legend-swatch ${hasDash ? "is-dashed" : ""}`}
                    style={{ borderColor: color, background: hasDash ? "transparent" : color }}
                  />
                  <span>{entityText(i18n, n, "name", n.key)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // Mode B: Interactive Donut Pie Chart + Wealth Slider
  // ==========================================================================
  const currentPkg = pkgByLevel.get(pieLevel) || packages[0];
  const solTier = getSolTierForWealth(pieLevel);
  const slicesRaw = needs
    .map((n) => ({
      key: n.key,
      label: entityText(i18n, n, "name", n.key),
      color: colorByNeed.get(n.key) || "#f0a45a",
      val: Number(currentPkg?.values?.[n.key] ?? 0),
    }))
    .filter((s) => Number.isFinite(s.val) && s.val > 0)
    .sort((a, b) => b.val - a.val);

  const totalVal = slicesRaw.reduce((acc, s) => acc + s.val, 0);
  const maxShare = slicesRaw.length > 0 && totalVal > 0 ? slicesRaw[0].val / totalVal : 1;
  let accDeg = 0;
  const slices = slicesRaw.map((s) => {
    const share = totalVal > 0 ? s.val / totalVal : 0;
    const startDeg = accDeg;
    const endDeg = accDeg + share * 360;
    accDeg = endDeg;
    return { ...s, share, startDeg, endDeg };
  });

  const activeSlice = slices.find((s) => s.key === hoveredSliceKey) || null;
  const minSlider = packages[0]?.level ?? 1;
  const maxSlider = packages[packages.length - 1]?.level ?? 99;

  return (
    <div className="v2-needs-chart-wrap">
      <div className="v2-needs-pie-controls">
        <div className="v2-needs-slider-row">
          <label htmlFor="wealthPieSlider" style={{ fontWeight: 700, fontSize: "var(--text-sm)" }}>
            {tLocale(locale, "v2.ui.4ef35ac7", "Wealth Level: {v0}", { v0: pieLevel })}
          </label>
          <span className="v2-econ-meta-pill is-accent">
            <EconomyImg icon={solIconUrl(solTier.key)} className="v2-sol-icon" />
            <span>{pickBilingualText(locale, solTier.zh, solTier.en)}</span>
          </span>
          {Number.isFinite(currentPkg?.political_strength) ? (
            <span className="v2-econ-meta-pill">
              {tLocale(locale, "board.needs.politicalStrength", "Political Strength")}{" "}
              {formatNumber(Number(currentPkg?.political_strength), locale, 2)}
            </span>
          ) : null}
          <div className="v2-needs-slider-box">
            <span className="v2-needs-slider-bound tnum">{minSlider}</span>
            <input
              id="wealthPieSlider"
              type="range"
              min={minSlider}
              max={maxSlider}
              value={pieLevel}
              onChange={(e) => setPieLevel(Number(e.target.value))}
              className="v2-needs-slider"
            />
            <span className="v2-needs-slider-bound tnum">{maxSlider}</span>
          </div>
        </div>
        <div className="v2-needs-preset-strip">
          {QUICK_SOL_PRESETS.map((preset) => {
            const isExact = pieLevel === preset.level;
            const inTier = !isExact && pieLevel >= preset.min && pieLevel <= preset.max;
            return (
              <button
                key={preset.level}
                type="button"
                className={`v2-econ-chip v2-needs-preset-btn ${inTier ? "is-in-tier" : ""}`}
                aria-pressed={isExact}
                onClick={() => setPieLevel(preset.level)}
              >
                <EconomyImg icon={solIconUrl(preset.key)} className="v2-sol-icon" />
                <span>{pickBilingualText(locale, preset.zh, preset.en)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="v2-needs-pie-layout">
        <div className="v2-needs-donut-stage">
          <svg viewBox="0 0 300 300" className="v2-needs-donut-svg" role="img" aria-label={tLocale(locale, "v2.ui.f15480ec", "Wealth needs share pie chart")}>
            {slices.map((s) => {
              const isHover = hoveredSliceKey === s.key;
              return (
                <path
                  key={s.key}
                  d={describeDonutArc(150, 150, isHover ? 132 : 124, 74, s.startDeg, s.endDeg)}
                  fill={s.color}
                  stroke="#1c1c1b"
                  strokeWidth={0.9}
                  opacity={hoveredSliceKey && !isHover ? 0.5 : 1}
                  style={{ cursor: "pointer", transition: "opacity 0.14s ease" }}
                  onMouseEnter={() => setHoveredSliceKey(s.key)}
                  onMouseLeave={() => setHoveredSliceKey("")}
                />
              );
            })}
            <text x="150" y="138" textAnchor="middle" fill="#a6a29a" fontSize="13">
              {activeSlice ? activeSlice.label : tLocale(locale, "v2.ui.20ea0a37", "Lv.{v0} Total", { v0: pieLevel })}
            </text>
            <text x="150" y="165" textAnchor="middle" fill="#f0eadc" fontSize="22" fontWeight="700">
              {activeSlice
                ? `${(activeSlice.share * 100).toFixed(1)}%`
                : formatNumber(totalVal, locale, 0)}
            </text>
            {activeSlice ? (
              <text x="150" y="185" textAnchor="middle" fill="#d9b56a" fontSize="13">
                {formatNumber(activeSlice.val, locale, 0)}
              </text>
            ) : null}
          </svg>
        </div>

        <div className="v2-needs-pie-list">
          {slices.map((s) => {
            const isHover = hoveredSliceKey === s.key;
            const relWidth = maxShare > 0 ? Math.max((s.share / maxShare) * 100, 2) : 2;
            return (
              <div
                key={s.key}
                className={`v2-needs-pie-row ${isHover ? "is-hover" : ""}`}
                onMouseEnter={() => setHoveredSliceKey(s.key)}
                onMouseLeave={() => setHoveredSliceKey("")}
              >
                <div className="v2-needs-pie-row-top">
                  <span className="v2-needs-pie-name">
                    <i style={{ background: s.color }} />
                    <span>{s.label}</span>
                  </span>
                  <span className="v2-needs-pie-nums tnum">
                    <strong>{(s.share * 100).toFixed(1)}%</strong>
                    <span className="v2-muted">{formatNumber(s.val, locale, 0)}</span>
                  </span>
                </div>
                <div className="v2-needs-pie-bar-bg">
                  <div
                    className="v2-needs-pie-bar-fill"
                    style={{ width: `${relWidth}%`, background: s.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
