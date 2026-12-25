import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/core/app-context";
import { loadVectorMapTopology } from "@/core/data-loader";
import { entityText, tLocale } from "@/core/i18n";
import { compileVectorMap, type CompiledVectorMap } from "@/core/map/map-engine";
import type { StateRegionRecord, VectorMapTopology } from "@/core/types";

interface CompanyLocationMiniMapProps {
  hqKeys: ReadonlySet<string>;
  eligibleKeys: ReadonlySet<string>;
  allKeys: string[];
  stateByKey: ReadonlyMap<string, StateRegionRecord>;
  companyName: string;
}

interface ViewBoxTransform {
  scale: number;
  tx: number;
  ty: number;
}

function computeStateBBoxFromTopo(
  topo: VectorMapTopology,
  keys: Iterable<string>,
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const invScale = 1 / (topo.scale || 1);

  for (const key of keys) {
    const rings = topo.states[key];
    if (!rings) continue;
    for (const ring of rings) {
      for (const signedArc of ring) {
        const arcIdx = signedArc >= 0 ? signedArc : ~signedArc;
        const arc = topo.arcs[arcIdx];
        if (!arc || arc.length < 2) continue;
        let x = arc[0];
        let y = arc[1];
        for (let i = 0; i < arc.length; i += 2) {
          if (i > 0) {
            x += arc[i];
            y += arc[i + 1];
          }
          const wx = x * invScale;
          const wy = y * invScale;
          if (wx < minX) minX = wx;
          if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy;
          if (wy > maxY) maxY = wy;
        }
      }
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

/**
 * Pure-vector interactive company location mini-map.
 * Renders HQ states (#d9985a) vs eligible states (#7fb08a) on the shared 8192x3616 topology,
 * supporting wheel zoom, drag pan, hover state tooltip, and click navigation to /state-region/:key.
 */
export function CompanyLocationMiniMap({
  hqKeys,
  eligibleKeys,
  allKeys,
  stateByKey,
  companyName,
}: CompanyLocationMiniMapProps) {
  const { route, version, locale, i18n, navigate } = useApp();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const [topology, setTopology] = useState<VectorMapTopology | null>(null);
  const [compiled, setCompiled] = useState<CompiledVectorMap | null>(null);
  const [transform, setTransform] = useState<ViewBoxTransform>({ scale: 0.1, tx: 0, ty: 0 });
  const [hoverInfo, setHoverInfo] = useState<{
    key: string;
    label: string;
    isHq: boolean;
    x: number;
    y: number;
  } | null>(null);
  const dragRef = useRef<{ active: boolean; moved: boolean; lastX: number; lastY: number }>({
    active: false,
    moved: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    let cancelled = false;
    loadVectorMapTopology(route.siteId, version).then((topo) => {
      if (cancelled || !topo) return;
      setTopology(topo);
      setCompiled(compileVectorMap(topo));
    });
    return () => {
      cancelled = true;
    };
  }, [route.siteId, version]);

  const allKeySet = useMemo(() => new Set(allKeys), [allKeys]);

  const computeInitialTransform = useCallback((): ViewBoxTransform => {
    const box = boxRef.current;
    const w = box?.clientWidth || 420;
    const h = box?.clientHeight || 300;
    if (!topology || !compiled) {
      return { scale: w / 8192, tx: 0, ty: 0 };
    }
    const bbox = computeStateBBoxFromTopo(topology, allKeys);
    if (!bbox) {
      const s = Math.min(w / compiled.width, h / compiled.height);
      return {
        scale: s,
        tx: (w - compiled.width * s) / 2,
        ty: (h - compiled.height * s) / 2,
      };
    }
    const spanX = Math.max(bbox.maxX - bbox.minX, 320);
    const spanY = Math.max(bbox.maxY - bbox.minY, 220);
    const padX = Math.max(spanX * 0.35, 160);
    const padY = Math.max(spanY * 0.35, 120);
    const s = Math.min(w / (spanX + padX * 2), h / (spanY + padY * 2), 1.6);
    const clamped = Math.max(s, Math.min(w / compiled.width, h / compiled.height));
    const cx = (bbox.minX + bbox.maxX) / 2;
    const cy = (bbox.minY + bbox.maxY) / 2;
    return {
      scale: clamped,
      tx: w / 2 - cx * clamped,
      ty: h / 2 - cy * clamped,
    };
  }, [topology, compiled, allKeys]);

  useEffect(() => {
    if (!compiled || !topology) return;
    setTransform(computeInitialTransform());
  }, [compiled, topology, computeInitialTransform]);

  // Paint pure-vector canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box || !compiled) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = box.clientWidth || 420;
    const cssH = box.clientHeight || 300;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = "#17222b";
    ctx.fillRect(0, 0, cssW, cssH);

    ctx.translate(transform.tx, transform.ty);
    ctx.scale(transform.scale, transform.scale);

    // Base land mass
    ctx.fillStyle = "#323735";
    ctx.fill(compiled.allLandPath);

    // Eligible states
    ctx.fillStyle = "#7fb08a";
    for (const key of eligibleKeys) {
      const path = compiled.statePaths.get(key);
      if (path) ctx.fill(path);
    }

    // Preferred / initial HQ states
    ctx.fillStyle = "#d9985a";
    for (const key of hqKeys) {
      const path = compiled.statePaths.get(key);
      if (path) ctx.fill(path);
    }

    // Hover highlight
    if (hoverInfo?.key) {
      const hPath = compiled.statePaths.get(hoverInfo.key);
      if (hPath) {
        ctx.fillStyle = "rgba(255, 244, 214, 0.28)";
        ctx.fill(hPath);
      }
    }

    // Crisp vector borders
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(18, 22, 24, 0.55)";
    ctx.lineWidth = Math.max(0.5, 0.85 / transform.scale);
    ctx.stroke(compiled.internalBordersPath);

    ctx.strokeStyle = "rgba(12, 16, 18, 0.82)";
    ctx.lineWidth = Math.max(0.7, 1.15 / transform.scale);
    ctx.stroke(compiled.coastBordersPath);

    ctx.restore();
  }, [compiled, transform, hqKeys, eligibleKeys, hoverInfo]);

  const pickStateAt = useCallback(
    (clientX: number, clientY: number): { key: string; relX: number; relY: number } | null => {
      const canvas = canvasRef.current;
      const box = boxRef.current;
      if (!canvas || !box || !compiled) return null;
      const rect = box.getBoundingClientRect();
      const relX = clientX - rect.left;
      const relY = clientY - rect.top;
      const wx = (relX - transform.tx) / transform.scale;
      const wy = (relY - transform.ty) / transform.scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // Prioritize company-relevant states first for crisp hit-testing
      for (const key of allKeys) {
        const path = compiled.statePaths.get(key);
        if (path && ctx.isPointInPath(path, wx, wy)) {
          ctx.restore();
          return { key, relX, relY };
        }
      }
      ctx.restore();
      return null;
    },
    [compiled, transform, allKeys],
  );

  const zoomBy = (factor: number, anchorX?: number, anchorY?: number) => {
    const box = boxRef.current;
    const cx = anchorX ?? (box?.clientWidth || 420) / 2;
    const cy = anchorY ?? (box?.clientHeight || 300) / 2;
    setTransform((prev) => {
      const nextScale = Math.min(Math.max(prev.scale * factor, 0.045), 3.5);
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        tx: cx - (cx - prev.tx) * ratio,
        ty: cy - (cy - prev.ty) * ratio,
      };
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: "var(--text-sm)", fontWeight: 700, color: "var(--vic-text-primary)" }}>
          {tLocale(locale, "v2.ui.ba9ed2f3", "Location Map")}{" "}
          <small className="v2-muted tnum">
            ({tLocale(locale, "v2.ui.9263b959", "{v0} states", { v0: allKeys.length })})
          </small>
        </span>
        <div className="v2-company-minimap-controls">
          <button
            type="button"
            className="v2-company-minimap-btn"
            aria-label={tLocale(locale, "board.technology.zoomIn", "Zoom in")}
            onClick={() => zoomBy(1.35)}
          >
            +
          </button>
          <button
            type="button"
            className="v2-company-minimap-btn"
            aria-label={tLocale(locale, "board.technology.zoomOut", "Zoom out")}
            onClick={() => zoomBy(1 / 1.35)}
          >
            −
          </button>
          <button
            type="button"
            className="v2-company-minimap-btn"
            aria-label={tLocale(locale, "v2.ui.25e1e9cb", "Reset view")}
            onClick={() => setTransform(computeInitialTransform())}
          >
            ↺
          </button>
        </div>
      </div>

      <div ref={boxRef} className="v2-company-minimap-box">
        <canvas
          ref={canvasRef}
          className="v2-company-minimap-canvas"
          aria-label={tLocale(locale, "v2.ui.cc80f944", "{v0} location map", { v0: companyName })}
          onWheel={(e) => {
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            zoomBy(e.deltaY < 0 ? 1.22 : 1 / 1.22, e.clientX - rect.left, e.clientY - rect.top);
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            dragRef.current = { active: true, moved: false, lastX: e.clientX, lastY: e.clientY };
          }}
          onPointerMove={(e) => {
            if (dragRef.current.active) {
              const dx = e.clientX - dragRef.current.lastX;
              const dy = e.clientY - dragRef.current.lastY;
              if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragRef.current.moved = true;
              dragRef.current.lastX = e.clientX;
              dragRef.current.lastY = e.clientY;
              setTransform((prev) => ({ ...prev, tx: prev.tx + dx, ty: prev.ty + dy }));
              setHoverInfo(null);
              return;
            }
            const hit = pickStateAt(e.clientX, e.clientY);
            if (hit && allKeySet.has(hit.key)) {
              const st = stateByKey.get(hit.key);
              setHoverInfo({
                key: hit.key,
                label: st ? entityText(i18n, st, "name", hit.key) : hit.key,
                isHq: hqKeys.has(hit.key),
                x: hit.relX,
                y: hit.relY,
              });
            } else {
              setHoverInfo(null);
            }
          }}
          onPointerUp={(e) => {
            const wasMoved = dragRef.current.moved;
            dragRef.current.active = false;
            if (!wasMoved) {
              const hit = pickStateAt(e.clientX, e.clientY);
              if (hit) {
                navigate(`/state-region/${encodeURIComponent(hit.key)}`);
              }
            }
          }}
          onPointerLeave={() => {
            dragRef.current.active = false;
            setHoverInfo(null);
          }}
        />
        {hoverInfo ? (
          <div
            className="v2-company-minimap-tooltip"
            style={{
              left: Math.min(hoverInfo.x + 12, (boxRef.current?.clientWidth || 320) - 160),
              top: Math.max(hoverInfo.y - 34, 8),
            }}
          >
            <strong>{hoverInfo.label}</strong>
            <span className="v2-muted" style={{ marginLeft: 6 }}>
              {hoverInfo.isHq
                ? tLocale(locale, "v2.ui.de9c2b71", "Preferred HQ")
                : tLocale(locale, "v2.ui.7460b3a6", "Eligible")}
            </span>
          </div>
        ) : null}
      </div>

      <div className="v2-company-minimap-legend">
        {hqKeys.size > 0 ? (
          <span>
            <i className="v2-company-minimap-swatch is-hq" />
            {tLocale(locale, "v2.ui.de9c2b71", "Preferred HQ")}
          </span>
        ) : null}
        {eligibleKeys.size > 0 ? (
          <span>
            <i className="v2-company-minimap-swatch is-eligible" />
            {tLocale(locale, "v2.ui.6326585b", "Eligible States")}
          </span>
        ) : null}
        <span style={{ marginLeft: "auto" }}>
          {tLocale(locale, "v2.ui.3e759bba", "Drag · Wheel zoom · Click state")}
        </span>
      </div>
    </div>
  );
}
