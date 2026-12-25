import type { MapDataPayload, MapPoleEntryRaw, VectorMapTopology } from "../types";

export interface NormalizedPole {
  /** Coordinates in world space (8192x3616 when vector topology is active, else working raster space) */
  x: number;
  y: number;
  clearance: number;
  candidates: Array<[number, number]>;
}

export interface CompiledSplitOwnerPoly {
  stateKey: string;
  ownerTag: string;
  path: Path2D;
}

export interface CompiledVectorMap {
  width: number;
  height: number;
  statePaths: Map<string, Path2D>;
  stateKeys: string[];
  /** Precompiled individual shared arc paths for outer-boundary-only selection stroking */
  arcPaths: Path2D[];
  /** stateKey -> list of unsigned arc indices forming its boundary */
  stateArcIds: Map<string, number[]>;
  /** Pure-vector owner sub-polygons for split states (v2 topology) */
  splitOwnerPolys: CompiledSplitOwnerPoly[];
  splitStateKeys: Set<string>;
  splitBordersPath: Path2D;
  allLandPath: Path2D;
  internalBordersPath: Path2D;
  coastBordersPath: Path2D;
}

export interface DecodedMapGrid {
  sourceWidth: number;
  sourceHeight: number;
  /** Working raster grid width (used for O(1) picking and terrain/owner pixel layers) */
  width: number;
  /** Working raster grid height */
  height: number;
  downsampleFactor: number;
  stateKeys: string[];
  ownerKeys: string[];
  terrainKeys: string[];
  stateIndexByKey: Map<string, number>;
  stateIndexBuf: Uint16Array;
  ownerIndexBuf: Uint16Array | null;
  terrainIndexBuf: Uint8Array | null;
  /** Precomputed pole coordinates in native source (8192x3616) space */
  sourcePoles: Map<string, NormalizedPole>;
  /** Precomputed pole coordinates in working raster space */
  statePoles: Map<string, NormalizedPole>;
}

export interface MapTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export interface MapPickResult {
  stateKey: string;
  ownerTag: string;
  terrainKey: string;
  workX: number;
  workY: number;
}

export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RasterPaintSpec {
  mode: "state" | "terrain" | "owner";
  /** Hex color per stateKey (land states) */
  stateColors: Map<string, string>;
  /** Hex color per terrainKey when mode === "terrain" */
  terrainColors?: Map<string, string>;
  /** Hex color per ownerTag when mode === "owner" */
  ownerColors?: Map<string, string>;
  /** Split states (2+ starting owners) that require pixel-level owner rendering instead of single-state vector fill */
  splitStateKeys?: ReadonlySet<string>;
  /** Single selected starting owner tag for pixel-accurate highlighting inside split states */
  selectedOwnerTag?: string;
  /** Stronger border highlight for territory focus (e.g., formable/releasable country) */
  emphasizeSelectedBorder?: boolean;
  /** Set of sea state keys (always painted with seaColor) */
  seaStateKeys: ReadonlySet<string>;
  /** When non-null, states outside this set are dimmed to mutedColor (or darkened in terrain/owner mode) */
  visibleStateKeys?: ReadonlySet<string> | null;
  /** Selected state keys (multi-select highlight) */
  selectedStateKeys?: ReadonlySet<string>;
  /** Currently hovered state key */
  hoveredStateKey?: string | null;
  /** Ocean / sea base hex */
  seaColor?: string;
  /** Muted / filtered-out land hex */
  mutedColor?: string;
}

export interface MapOverlayLabel {
  stateKey: string;
  text: string;
  priority?: number;
  kind?: "value" | "name";
  ownerTag?: string;
  memberStateKeys?: string[];
}

export interface MapTraitIconItem {
  key: string;
  url: string;
  matched: boolean;
  priority: number;
}

export interface MapStateTraitIconCluster {
  stateKey: string;
  icons: MapTraitIconItem[];
  priority: number;
}

export interface ExportLegendItem {
  color: string;
  label: string;
}

export const DEFAULT_SEA_HEX = "#1d303c";
export const DEFAULT_MUTED_HEX = "#2e3230";
export const DEFAULT_EMPTY_LAND_HEX = "#4e544f";

/**
 * Picks a memory-safe integer downsample factor for the auxiliary pixel picking / terrain grid.
 * When vector topology is loaded, state layers render at infinite vector resolution regardless of this factor.
 */
export function chooseDownsampleFactor(
  sourceWidth: number,
  sourceHeight: number,
  preference: "auto" | "desktop" | "mobile" = "auto",
): number {
  const totalPixels = sourceWidth * sourceHeight;
  if (totalPixels <= 2048 * 1024) return 1;
  if (preference === "mobile") return 4;
  if (preference === "desktop") return 2;

  if (typeof window !== "undefined") {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const lowMem = typeof nav.deviceMemory === "number" && nav.deviceMemory <= 4;
    const narrowTouch =
      (window.innerWidth <= 900 || window.screen.width <= 900) &&
      (navigator.maxTouchPoints > 0 || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
    if (lowMem || narrowTouch) {
      return 4;
    }
  }
  return 2;
}

/**
 * Streams a legacy RLE `[value, count, ...]` array directly into a downsampled Uint16Array
 * without ever allocating a full-resolution intermediate buffer.
 */
export function decodeRleDownsampledUint16(
  runs: number[],
  srcWidth: number,
  srcHeight: number,
  factor: number,
): Uint16Array {
  const dstWidth = Math.ceil(srcWidth / factor);
  const dstHeight = Math.ceil(srcHeight / factor);
  const out = new Uint16Array(dstWidth * dstHeight);
  if (factor <= 1) {
    let cursor = 0;
    const total = dstWidth * dstHeight;
    for (let i = 0; i < runs.length; i += 2) {
      const value = runs[i] || 0;
      const len = runs[i + 1] || 0;
      if (len <= 0) continue;
      const end = Math.min(total, cursor + len);
      out.fill(value, cursor, end);
      cursor = end;
      if (cursor >= total) break;
    }
    return out;
  }

  let srcPos = 0;
  const totalSrc = srcWidth * srcHeight;
  for (let i = 0; i < runs.length; i += 2) {
    const value = runs[i] || 0;
    let remaining = runs[i + 1] || 0;
    if (remaining <= 0) continue;
    if (srcPos >= totalSrc) break;
    if (value === 0) {
      srcPos += remaining;
      continue;
    }

    while (remaining > 0 && srcPos < totalSrc) {
      const srcY = Math.floor(srcPos / srcWidth);
      const srcX = srcPos - srcY * srcWidth;
      const rowAvail = srcWidth - srcX;
      const take = remaining < rowAvail ? remaining : rowAvail;

      if (srcY % factor === 0) {
        const dstY = srcY / factor;
        const dstRowOffset = dstY * dstWidth;
        const firstX = srcX % factor === 0 ? srcX : srcX + (factor - (srcX % factor));
        const endX = srcX + take;
        for (let x = firstX; x < endX; x += factor) {
          out[dstRowOffset + x / factor] = value;
        }
      }

      srcPos += take;
      remaining -= take;
    }
  }
  return out;
}

/**
 * Streams an RLE array directly into a downsampled Uint8Array (for terrain indices).
 */
export function decodeRleDownsampledUint8(
  runs: number[],
  srcWidth: number,
  srcHeight: number,
  factor: number,
): Uint8Array {
  const dstWidth = Math.ceil(srcWidth / factor);
  const dstHeight = Math.ceil(srcHeight / factor);
  const out = new Uint8Array(dstWidth * dstHeight);
  if (factor <= 1) {
    let cursor = 0;
    const total = dstWidth * dstHeight;
    for (let i = 0; i < runs.length; i += 2) {
      const value = runs[i] || 0;
      const len = runs[i + 1] || 0;
      if (len <= 0) continue;
      const end = Math.min(total, cursor + len);
      out.fill(value, cursor, end);
      cursor = end;
      if (cursor >= total) break;
    }
    return out;
  }

  let srcPos = 0;
  const totalSrc = srcWidth * srcHeight;
  for (let i = 0; i < runs.length; i += 2) {
    const value = runs[i] || 0;
    let remaining = runs[i + 1] || 0;
    if (remaining <= 0) continue;
    if (srcPos >= totalSrc) break;
    if (value === 0) {
      srcPos += remaining;
      continue;
    }

    while (remaining > 0 && srcPos < totalSrc) {
      const srcY = Math.floor(srcPos / srcWidth);
      const srcX = srcPos - srcY * srcWidth;
      const rowAvail = srcWidth - srcX;
      const take = remaining < rowAvail ? remaining : rowAvail;

      if (srcY % factor === 0) {
        const dstY = srcY / factor;
        const dstRowOffset = dstY * dstWidth;
        const firstX = srcX % factor === 0 ? srcX : srcX + (factor - (srcX % factor));
        const endX = srcX + take;
        for (let x = firstX; x < endX; x += factor) {
          out[dstRowOffset + x / factor] = value;
        }
      }

      srcPos += take;
      remaining -= take;
    }
  }
  return out;
}

function hydrateStatePoles(
  raw: Record<string, MapPoleEntryRaw> | undefined,
  factor: number,
  dstWidth: number,
  dstHeight: number,
): Map<string, NormalizedPole> {
  const map = new Map<string, NormalizedPole>();
  if (!raw) return map;
  const inv = 1 / factor;
  for (const [key, entry] of Object.entries(raw)) {
    if (!key || !entry) continue;
    const rawPts = Array.isArray(entry.candidates)
      ? entry.candidates
      : Array.isArray(entry.p)
        ? entry.p
        : [];
    const candidates: Array<[number, number]> = [];
    for (const pt of rawPts) {
      let sx = NaN;
      let sy = NaN;
      if (Array.isArray(pt) && pt.length >= 2) {
        sx = Number(pt[0]);
        sy = Number(pt[1]);
      } else if (pt && typeof pt === "object" && !Array.isArray(pt)) {
        sx = Number(pt.x);
        sy = Number(pt.y);
      }
      if (Number.isFinite(sx) && Number.isFinite(sy)) {
        const x = Math.min(dstWidth - 1, Math.max(0, sx * inv));
        const y = Math.min(dstHeight - 1, Math.max(0, sy * inv));
        candidates.push([x, y]);
      }
      if (candidates.length >= 6) break;
    }
    if (!candidates.length) continue;
    const clearance = Number(entry.clearance ?? entry.c ?? 0) * inv;
    map.set(key, {
      x: candidates[0][0],
      y: candidates[0][1],
      clearance: Number.isFinite(clearance) ? clearance : 0,
      candidates,
    });
  }
  return map;
}

/**
 * Compiles compact shared-arc VectorMapTopology JSON into GPU-friendly Canvas Path2D geometries
 * in native 8192x3616 world coordinates for infinite-resolution crisp rendering.
 */
export function compileVectorMap(topo: VectorMapTopology): CompiledVectorMap | null {
  if (typeof Path2D === "undefined") return null;
  const invScale = 1 / (topo.scale || 1);

  // Decode delta-encoded shared arcs into Float32Array coordinate arrays
  const decodedArcs: Float32Array[] = new Array(topo.arcs.length);
  const arcPaths: Path2D[] = new Array(topo.arcs.length);
  const internalBordersPath = new Path2D();
  const coastBordersPath = new Path2D();

  for (let i = 0; i < topo.arcs.length; i += 1) {
    const raw = topo.arcs[i];
    const coords = new Float32Array(raw.length);
    let x = raw[0] || 0;
    let y = raw[1] || 0;
    coords[0] = x * invScale;
    coords[1] = y * invScale;
    for (let j = 2; j < raw.length; j += 2) {
      x += raw[j];
      y += raw[j + 1];
      coords[j] = x * invScale;
      coords[j + 1] = y * invScale;
    }
    decodedArcs[i] = coords;

    const singleArcPath = new Path2D();
    const borderTarget = topo.arcMeta[i] === 2 ? coastBordersPath : internalBordersPath;
    if (coords.length >= 4) {
      singleArcPath.moveTo(coords[0], coords[1]);
      borderTarget.moveTo(coords[0], coords[1]);
      for (let j = 2; j < coords.length; j += 2) {
        singleArcPath.lineTo(coords[j], coords[j + 1]);
        borderTarget.lineTo(coords[j], coords[j + 1]);
      }
    }
    arcPaths[i] = singleArcPath;
  }

  const buildRingsPath = (rings: number[][], arcPool: Float32Array[]): Path2D => {
    const path = new Path2D();
    for (const ringArcs of rings) {
      let moved = false;
      for (let aIdx = 0; aIdx < ringArcs.length; aIdx += 1) {
        const signed = ringArcs[aIdx];
        const reversed = signed < 0;
        const arc = arcPool[reversed ? ~signed : signed];
        if (!arc || arc.length < 4) continue;

        if (!reversed) {
          if (!moved) {
            path.moveTo(arc[0], arc[1]);
            moved = true;
          }
          for (let j = 2; j < arc.length; j += 2) {
            path.lineTo(arc[j], arc[j + 1]);
          }
        } else {
          const last = arc.length - 2;
          if (!moved) {
            path.moveTo(arc[last], arc[last + 1]);
            moved = true;
          }
          for (let j = last - 2; j >= 0; j -= 2) {
            path.lineTo(arc[j], arc[j + 1]);
          }
        }
      }
      if (moved) {
        path.closePath();
      }
    }
    return path;
  };

  const statePaths = new Map<string, Path2D>();
  const stateArcIds = new Map<string, number[]>();
  const allLandPath = new Path2D();
  const stateKeys: string[] = [];

  for (const [stateKey, rings] of Object.entries(topo.states)) {
    const path = buildRingsPath(rings, decodedArcs);
    const arcIds: number[] = [];
    for (const ringArcs of rings) {
      for (let aIdx = 0; aIdx < ringArcs.length; aIdx += 1) {
        const signed = ringArcs[aIdx];
        arcIds.push(signed < 0 ? ~signed : signed);
      }
    }
    statePaths.set(stateKey, path);
    stateArcIds.set(stateKey, arcIds);
    allLandPath.addPath(path);
    stateKeys.push(stateKey);
  }

  // Compile optional v2 split-state pure-vector owner sub-polygons & internal split borders
  const splitOwnerPolys: CompiledSplitOwnerPoly[] = [];
  const splitStateKeys = new Set<string>();
  const splitBordersPath = new Path2D();

  if (topo.splitArcs && topo.splitOwners) {
    const decodedSplitArcs: Float32Array[] = new Array(topo.splitArcs.length);
    for (let i = 0; i < topo.splitArcs.length; i += 1) {
      const raw = topo.splitArcs[i];
      const coords = new Float32Array(raw.length);
      let x = raw[0] || 0;
      let y = raw[1] || 0;
      coords[0] = x * invScale;
      coords[1] = y * invScale;
      for (let j = 2; j < raw.length; j += 2) {
        x += raw[j];
        y += raw[j + 1];
        coords[j] = x * invScale;
        coords[j + 1] = y * invScale;
      }
      decodedSplitArcs[i] = coords;
    }

    // Track split-arc reference counts inside each state so only interior split-owner borders (count === 2) are stroked
    for (const [stateKey, pieces] of Object.entries(topo.splitOwners)) {
      if (!pieces || pieces.length === 0) continue;
      splitStateKeys.add(stateKey);
      const localArcCount = new Map<number, number>();
      for (const piece of pieces) {
        const path = buildRingsPath(piece.rings, decodedSplitArcs);
        splitOwnerPolys.push({ stateKey, ownerTag: piece.owner, path });
        for (const ringArcs of piece.rings) {
          for (let aIdx = 0; aIdx < ringArcs.length; aIdx += 1) {
            const absId = ringArcs[aIdx] < 0 ? ~ringArcs[aIdx] : ringArcs[aIdx];
            localArcCount.set(absId, (localArcCount.get(absId) || 0) + 1);
          }
        }
      }
      for (const [arcId, cnt] of localArcCount.entries()) {
        if (cnt < 2) continue;
        const coords = decodedSplitArcs[arcId];
        if (!coords || coords.length < 4) continue;
        splitBordersPath.moveTo(coords[0], coords[1]);
        for (let j = 2; j < coords.length; j += 2) {
          splitBordersPath.lineTo(coords[j], coords[j + 1]);
        }
      }
    }
  }

  return {
    width: topo.width,
    height: topo.height,
    statePaths,
    stateKeys,
    arcPaths,
    stateArcIds,
    splitOwnerPolys,
    splitStateKeys,
    splitBordersPath,
    allLandPath,
    internalBordersPath,
    coastBordersPath,
  };
}

/**
 * Decodes `VIC3_MAP_DATA` into compact typed arrays for O(1) pixel picking and pixel-level terrain/owner layers.
 */
export function decodeMapPayload(
  payload: MapDataPayload,
  preference: "auto" | "desktop" | "mobile" = "auto",
  _seaStateKeys?: ReadonlySet<string>,
): DecodedMapGrid {
  const sourceWidth = payload.width || 8192;
  const sourceHeight = payload.height || 3616;
  const factor = chooseDownsampleFactor(sourceWidth, sourceHeight, preference);
  const width = Math.ceil(sourceWidth / factor);
  const height = Math.ceil(sourceHeight / factor);

  const stateKeys = payload.stateKeys || [""];
  const ownerKeys = payload.ownerKeys || [""];
  const terrainKeys = payload.terrainKeys || [""];

  const stateIndexByKey = new Map<string, number>();
  for (let i = 1; i < stateKeys.length; i += 1) {
    const key = stateKeys[i];
    if (key) stateIndexByKey.set(key, i);
  }

  const stateIndexBuf = decodeRleDownsampledUint16(payload.runs, sourceWidth, sourceHeight, factor);
  const ownerIndexBuf = payload.ownerRuns
    ? decodeRleDownsampledUint16(payload.ownerRuns, sourceWidth, sourceHeight, factor)
    : null;
  const terrainIndexBuf = payload.terrainRuns
    ? decodeRleDownsampledUint8(payload.terrainRuns, sourceWidth, sourceHeight, factor)
    : null;

  const sourcePoles = hydrateStatePoles(payload.statePoles, 1, sourceWidth, sourceHeight);
  const statePoles = hydrateStatePoles(payload.statePoles, factor, width, height);

  return {
    sourceWidth,
    sourceHeight,
    width,
    height,
    downsampleFactor: factor,
    stateKeys,
    ownerKeys,
    terrainKeys,
    stateIndexByKey,
    stateIndexBuf,
    ownerIndexBuf,
    terrainIndexBuf,
    sourcePoles,
    statePoles,
  };
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = (hex || "").trim().replace(/^#/, "");
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 0,
      parseInt(clean[1] + clean[1], 16) || 0,
      parseInt(clean[2] + clean[2], 16) || 0,
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0,
    ];
  }
  return [100, 104, 102];
}

function mixHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = hexToRgbTuple(hexA);
  const [r2, g2, b2] = hexToRgbTuple(hexB);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function packRgba32(r: number, g: number, b: number, a = 255): number {
  return ((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
}

function blendRgb32(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number,
  t: number,
): number {
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return packRgba32(r, g, b, 255);
}

/**
 * Hybrid Vector + Raster Map Engine:
 * - State layers (Resource, MAPI, Traits, Strategic, Delta) render purely via precompiled 8192x3616 Path2D
 *   geometries at native screen HiDPI resolution (zero pixelation at any zoom!).
 * - Pixel layers (Land Terrain, Split-State Starting Owners) render inside a crisp vector coastline clip
 *   using a single reusable offscreen ImageData buffer + vector border overlay.
 */
export class MapRasterEngine {
  readonly grid: DecodedMapGrid;
  readonly vectorMap: CompiledVectorMap | null;
  readonly worldWidth: number;
  readonly worldHeight: number;
  private offscreen: HTMLCanvasElement;
  private offCtx: CanvasRenderingContext2D;
  private imageData: ImageData;
  private pixels32: Uint32Array;
  private lastSpec: RasterPaintSpec | null = null;
  private vectorFillBuckets: Map<string, Path2D[]> = new Map();

  constructor(grid: DecodedMapGrid, vectorMap: CompiledVectorMap | null = null) {
    this.grid = grid;
    this.vectorMap = vectorMap;
    this.worldWidth = vectorMap ? vectorMap.width : grid.width;
    this.worldHeight = vectorMap ? vectorMap.height : grid.height;

    this.offscreen = document.createElement("canvas");
    this.offscreen.width = grid.width;
    this.offscreen.height = grid.height;
    const ctx = this.offscreen.getContext("2d", { alpha: false });
    if (!ctx) {
      throw new Error("2D canvas context unavailable");
    }
    this.offCtx = ctx;
    this.imageData = ctx.createImageData(grid.width, grid.height);
    this.pixels32 = new Uint32Array(this.imageData.data.buffer);
  }

  get isVectorActive(): boolean {
    return Boolean(this.vectorMap);
  }

  private get activePoles(): Map<string, NormalizedPole> {
    return this.vectorMap ? this.grid.sourcePoles : this.grid.statePoles;
  }

  dispose(): void {
    this.offscreen.width = 0;
    this.offscreen.height = 0;
  }

  /**
   * Updates active paint spec.
   * - In vector state mode: groups state Path2D handles by fill color in < 1ms (zero raster write!).
   * - In terrain/owner mode (or fallback without vector topology): repaints reusable offscreen ImageData.
   */
  paintRaster(spec: RasterPaintSpec): void {
    this.lastSpec = spec;

    // Pure vector mode for state layers AND v2 owner layers (including split states — zero raster pixelation!)
    if (
      this.vectorMap &&
      (spec.mode === "state" || (spec.mode === "owner" && this.vectorMap.splitOwnerPolys.length > 0))
    ) {
      const buckets = new Map<string, Path2D[]>();
      const pushBucket = (color: string, path: Path2D) => {
        let arr = buckets.get(color);
        if (!arr) {
          arr = [path];
          buckets.set(color, arr);
        } else {
          arr.push(path);
        }
      };
      const muted = spec.mutedColor || DEFAULT_MUTED_HEX;
      const hoverTint = "#f5ecce";
      const selectedTint = "#ebc462";

      if (spec.mode === "state") {
        for (const stateKey of this.vectorMap.stateKeys) {
          const path = this.vectorMap.statePaths.get(stateKey);
          if (!path) continue;
          const visible = !spec.visibleStateKeys || spec.visibleStateKeys.has(stateKey);
          let color = visible
            ? spec.stateColors.get(stateKey) || DEFAULT_EMPTY_LAND_HEX
            : muted;
          if (spec.selectedStateKeys?.has(stateKey)) {
            color = spec.emphasizeSelectedBorder ? color : mixHex(color, selectedTint, 0.34);
          } else if (spec.hoveredStateKey === stateKey) {
            color = mixHex(color, hoverTint, 0.24);
          }
          pushBucket(color, path);
        }
      } else {
        // Pure-vector owner mode: non-split states via statePaths, split states via splitOwnerPolys!
        const selOwner = spec.selectedOwnerTag || "";
        const vSplitKeys = this.vectorMap.splitStateKeys;
        for (const stateKey of this.vectorMap.stateKeys) {
          if (vSplitKeys.has(stateKey)) continue;
          const path = this.vectorMap.statePaths.get(stateKey);
          if (!path) continue;
          const visible = !spec.visibleStateKeys || spec.visibleStateKeys.has(stateKey);
          const isSel = Boolean(spec.selectedStateKeys?.has(stateKey));
          let color = spec.stateColors.get(stateKey) || DEFAULT_EMPTY_LAND_HEX;
          if (selOwner) {
            if (isSel) {
              color = mixHex(color, selectedTint, 0.22);
            } else if (spec.hoveredStateKey === stateKey) {
              color = mixHex(color, hoverTint, 0.24);
            } else {
              color = mixHex(color, muted, 0.76);
            }
          } else {
            if (!visible) color = mixHex(color, muted, 0.76);
            if (isSel) color = mixHex(color, selectedTint, 0.22);
            else if (spec.hoveredStateKey === stateKey) color = mixHex(color, hoverTint, 0.24);
          }
          pushBucket(color, path);
        }

        for (const piece of this.vectorMap.splitOwnerPolys) {
          const visible = !spec.visibleStateKeys || spec.visibleStateKeys.has(piece.stateKey);
          const rawColor = piece.ownerTag
            ? spec.ownerColors?.get(piece.ownerTag) || DEFAULT_EMPTY_LAND_HEX
            : DEFAULT_EMPTY_LAND_HEX;
          let color = rawColor;
          if (selOwner) {
            if (piece.ownerTag === selOwner) {
              color = mixHex(color, selectedTint, 0.22);
            } else if (spec.hoveredStateKey === piece.stateKey) {
              color = mixHex(color, hoverTint, 0.24);
            } else {
              color = mixHex(color, muted, 0.76);
            }
          } else {
            if (!visible) color = mixHex(color, muted, 0.76);
            if (spec.selectedStateKeys?.has(piece.stateKey)) {
              color = mixHex(color, selectedTint, 0.22);
            } else if (spec.hoveredStateKey === piece.stateKey) {
              color = mixHex(color, hoverTint, 0.24);
            }
          }
          pushBucket(color, piece.path);
        }
      }

      this.vectorFillBuckets = buckets;
      return;
    }

    const { width, height, stateKeys, stateIndexBuf, ownerIndexBuf, terrainIndexBuf } = this.grid;
    const total = width * height;
    const out = this.pixels32;

    const [seaR, seaG, seaB] = hexToRgbTuple(spec.seaColor || DEFAULT_SEA_HEX);
    const sea32 = packRgba32(seaR, seaG, seaB);
    const [mutR, mutG, mutB] = hexToRgbTuple(spec.mutedColor || DEFAULT_MUTED_HEX);
    const muted32 = packRgba32(mutR, mutG, mutB);

    const selectedAccent: [number, number, number] = [235, 196, 98];
    const hoverAccent: [number, number, number] = [245, 236, 206];

    const stateCount = stateKeys.length;
    const isSeaFlags = new Uint8Array(stateCount);
    const isSelectedFlags = new Uint8Array(stateCount);
    const isVisibleFlags = new Uint8Array(stateCount);
    const statePalette = new Uint32Array(stateCount);

    isSeaFlags[0] = 1;
    statePalette[0] = sea32;

    const hoveredIdx = spec.hoveredStateKey
      ? this.grid.stateIndexByKey.get(spec.hoveredStateKey) ?? -1
      : -1;

    for (let i = 1; i < stateCount; i += 1) {
      const key = stateKeys[i];
      const sea = !key || spec.seaStateKeys.has(key);
      if (sea) {
        isSeaFlags[i] = 1;
        statePalette[i] = sea32;
        continue;
      }
      const visible = !spec.visibleStateKeys || spec.visibleStateKeys.has(key);
      isVisibleFlags[i] = visible ? 1 : 0;
      const selected = Boolean(spec.selectedStateKeys?.has(key));
      isSelectedFlags[i] = selected ? 1 : 0;
      const rawHex = visible
        ? spec.stateColors.get(key) || DEFAULT_EMPTY_LAND_HEX
        : spec.mutedColor || DEFAULT_MUTED_HEX;
      const [r, g, b] = hexToRgbTuple(rawHex);
      if (selected) {
        statePalette[i] = blendRgb32(r, g, b, selectedAccent[0], selectedAccent[1], selectedAccent[2], 0.36);
      } else if (i === hoveredIdx) {
        statePalette[i] = blendRgb32(r, g, b, hoverAccent[0], hoverAccent[1], hoverAccent[2], 0.25);
      } else {
        statePalette[i] = packRgba32(r, g, b);
      }
    }

    if (spec.mode === "terrain" && terrainIndexBuf) {
      const tKeys = this.grid.terrainKeys;
      const terrain32 = new Uint32Array(tKeys.length);
      const terrainDim32 = new Uint32Array(tKeys.length);
      const terrainSel32 = new Uint32Array(tKeys.length);
      const terrainHover32 = new Uint32Array(tKeys.length);
      for (let t = 0; t < tKeys.length; t += 1) {
        const [tr, tg, tb] = hexToRgbTuple(spec.terrainColors?.get(tKeys[t]) || "#6e726c");
        terrain32[t] = packRgba32(tr, tg, tb);
        terrainDim32[t] = blendRgb32(tr, tg, tb, mutR, mutG, mutB, 0.72);
        terrainSel32[t] = blendRgb32(tr, tg, tb, selectedAccent[0], selectedAccent[1], selectedAccent[2], 0.34);
        terrainHover32[t] = blendRgb32(tr, tg, tb, hoverAccent[0], hoverAccent[1], hoverAccent[2], 0.24);
      }

      for (let i = 0; i < total; i += 1) {
        const sIdx = stateIndexBuf[i];
        if (isSeaFlags[sIdx]) {
          out[i] = sea32;
          continue;
        }
        const tIdx = terrainIndexBuf[i];
        if (isSelectedFlags[sIdx]) out[i] = terrainSel32[tIdx];
        else if (sIdx === hoveredIdx) out[i] = terrainHover32[tIdx];
        else if (!isVisibleFlags[sIdx]) out[i] = terrainDim32[tIdx];
        else out[i] = terrain32[tIdx];
      }
    } else if (spec.mode === "owner" && ownerIndexBuf) {
      const oKeys = this.grid.ownerKeys;
      const owner32 = new Uint32Array(oKeys.length);
      const ownerDim32 = new Uint32Array(oKeys.length);
      const ownerSel32 = new Uint32Array(oKeys.length);
      const ownerHover32 = new Uint32Array(oKeys.length);
      for (let o = 0; o < oKeys.length; o += 1) {
        const [or, og, ob] = hexToRgbTuple(spec.ownerColors?.get(oKeys[o]) || "#565a58");
        owner32[o] = packRgba32(or, og, ob);
        ownerDim32[o] = blendRgb32(or, og, ob, mutR, mutG, mutB, 0.76);
        ownerSel32[o] = blendRgb32(or, og, ob, selectedAccent[0], selectedAccent[1], selectedAccent[2], 0.28);
        ownerHover32[o] = blendRgb32(or, og, ob, hoverAccent[0], hoverAccent[1], hoverAccent[2], 0.24);
      }

      const selectedOwnerIdx = spec.selectedOwnerTag ? oKeys.indexOf(spec.selectedOwnerTag) : -1;

      for (let i = 0; i < total; i += 1) {
        const sIdx = stateIndexBuf[i];
        if (isSeaFlags[sIdx]) {
          out[i] = sea32;
          continue;
        }
        const oIdx = ownerIndexBuf[i];
        if (oIdx === 0) {
          if (selectedOwnerIdx > 0) {
            out[i] = muted32;
          } else {
            out[i] = isVisibleFlags[sIdx] ? statePalette[sIdx] : muted32;
          }
          continue;
        }
        if (selectedOwnerIdx > 0) {
          if (oIdx === selectedOwnerIdx) out[i] = ownerSel32[oIdx];
          else if (sIdx === hoveredIdx) out[i] = ownerHover32[oIdx];
          else out[i] = ownerDim32[oIdx];
        } else if (isSelectedFlags[sIdx]) {
          out[i] = ownerSel32[oIdx];
        } else if (sIdx === hoveredIdx) {
          out[i] = ownerHover32[oIdx];
        } else if (!isVisibleFlags[sIdx]) {
          out[i] = ownerDim32[oIdx];
        } else {
          out[i] = owner32[oIdx];
        }
      }

      // Crisp pixel-level national borders inside split states (aligns with 1.x addCountryBorders)
      const countryBorder32 = packRgba32(18, 23, 22);
      for (let y = 0; y < height - 1; y += 1) {
        const rowStart = y * width;
        for (let x = 0; x < width - 1; x += 1) {
          const i = rowStart + x;
          const sIdx = stateIndexBuf[i];
          if (!sIdx || isSeaFlags[sIdx]) continue;
          const oIdx = ownerIndexBuf[i];
          const sameStateRight = stateIndexBuf[i + 1] === sIdx;
          const sameStateDown = stateIndexBuf[i + width] === sIdx;
          if (
            (sameStateRight && ownerIndexBuf[i + 1] !== oIdx) ||
            (sameStateDown && ownerIndexBuf[i + width] !== oIdx)
          ) {
            out[i] = countryBorder32;
          }
        }
      }

      // Pure vector fill buckets for all non-split states so state colors strictly match vector borders
      const buckets = new Map<string, Path2D[]>();
      if (this.vectorMap && spec.splitStateKeys) {
        const muted = spec.mutedColor || DEFAULT_MUTED_HEX;
        const hoverTint = "#f5ecce";
        const selectedTint = "#ebc462";
        for (const stateKey of this.vectorMap.stateKeys) {
          if (spec.splitStateKeys.has(stateKey)) continue;
          const path = this.vectorMap.statePaths.get(stateKey);
          if (!path) continue;
          const visible = !spec.visibleStateKeys || spec.visibleStateKeys.has(stateKey);
          const isSel = Boolean(spec.selectedStateKeys?.has(stateKey));
          let color = spec.stateColors.get(stateKey) || DEFAULT_EMPTY_LAND_HEX;
          if (selectedOwnerIdx > 0) {
            if (isSel) {
              color = mixHex(color, selectedTint, 0.28);
            } else if (spec.hoveredStateKey === stateKey) {
              color = mixHex(color, hoverTint, 0.24);
            } else {
              color = mixHex(color, muted, 0.76);
            }
          } else {
            if (!visible) color = mixHex(color, muted, 0.76);
            if (isSel) color = mixHex(color, selectedTint, 0.28);
            else if (spec.hoveredStateKey === stateKey) color = mixHex(color, hoverTint, 0.24);
          }
          let arr = buckets.get(color);
          if (!arr) {
            arr = [path];
            buckets.set(color, arr);
          } else {
            arr.push(path);
          }
        }
      }
      this.vectorFillBuckets = buckets;
    } else {
      this.vectorFillBuckets = new Map();
      for (let i = 0; i < total; i += 1) {
        out[i] = statePalette[stateIndexBuf[i]];
      }
    }

    this.offCtx.putImageData(this.imageData, 0, 0);
  }

  private drawVectorWorldTile(
    ctx: CanvasRenderingContext2D,
    scale: number,
    spec: RasterPaintSpec | null,
    useRasterClip: boolean,
  ): void {
    const vmap = this.vectorMap;
    if (!vmap) return;

    if (useRasterClip) {
      ctx.save();
      ctx.clip(vmap.allLandPath, "evenodd");
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.offscreen, 0, 0, vmap.width, vmap.height);
      ctx.restore();
      // Overlay pure vector fills for all single-owner states in owner mode so edges match borders identically
      if (spec?.mode === "owner" && this.vectorFillBuckets.size > 0) {
        for (const [color, paths] of this.vectorFillBuckets.entries()) {
          ctx.fillStyle = color;
          for (let i = 0; i < paths.length; i += 1) {
            ctx.fill(paths[i], "evenodd");
          }
        }
      }
    } else {
      for (const [color, paths] of this.vectorFillBuckets.entries()) {
        ctx.fillStyle = color;
        for (let i = 0; i < paths.length; i += 1) {
          ctx.fill(paths[i], "evenodd");
        }
      }
    }

    // Crisp constant-screen-width internal borders & coastlines
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.lineWidth = Math.max(0.55, Math.min(1.15, 0.72)) / scale;
    ctx.strokeStyle = "rgba(18, 22, 22, 0.46)";
    ctx.stroke(vmap.internalBordersPath);

    // Pure-vector internal national borders inside split states (zero pixelation at any zoom)
    if (spec?.mode === "owner" && vmap.splitOwnerPolys.length > 0) {
      ctx.lineWidth = Math.max(0.6, Math.min(1.2, 0.8)) / scale;
      ctx.strokeStyle = "rgba(18, 22, 22, 0.56)";
      ctx.stroke(vmap.splitBordersPath);
    }

    ctx.lineWidth = Math.max(0.85, Math.min(1.5, 1.08)) / scale;
    ctx.strokeStyle = "rgba(9, 17, 24, 0.78)";
    ctx.stroke(vmap.coastBordersPath);

    // Subtle crisp vector highlight for hovered state
    if (spec?.hoveredStateKey) {
      const hPath = vmap.statePaths.get(spec.hoveredStateKey);
      if (hPath) {
        ctx.lineWidth = 1.6 / scale;
        ctx.strokeStyle = "rgba(248, 242, 222, 0.78)";
        ctx.stroke(hPath);
      }
    }

    // Outer-boundary-only subtle highlight for selected states (hides messy interior borders!)
    if (spec?.selectedStateKeys && spec.selectedStateKeys.size > 0) {
      const arcCount = new Map<number, number>();
      for (const key of spec.selectedStateKeys) {
        const ids = vmap.stateArcIds.get(key);
        if (!ids) continue;
        for (let i = 0; i < ids.length; i += 1) {
          const id = ids[i];
          arcCount.set(id, (arcCount.get(id) || 0) + 1);
        }
      }

      const outerOutline = new Path2D();
      for (const [arcId, cnt] of arcCount.entries()) {
        if (cnt === 1 && vmap.arcPaths[arcId]) {
          outerOutline.addPath(vmap.arcPaths[arcId]);
        }
      }

      ctx.lineWidth = 2.0 / scale;
      ctx.strokeStyle = "rgba(12, 16, 18, 0.44)";
      ctx.stroke(outerOutline);
      ctx.lineWidth = 1.15 / scale;
      ctx.strokeStyle = "rgba(232, 198, 120, 0.86)";
      ctx.stroke(outerOutline);
    }
  }

  /**
   * Renders the map + crisp vector borders + pole numeric labels + selection box onto the visible canvas.
   */
  renderViewport(
    ctx: CanvasRenderingContext2D,
    viewWidth: number,
    viewHeight: number,
    transform: MapTransform,
    options?: {
      labels?: MapOverlayLabel[];
      showLabels?: boolean;
      traitIconClusters?: MapStateTraitIconCluster[];
      traitIconImages?: ReadonlyMap<string, HTMLImageElement>;
      visibleStateKeys?: ReadonlySet<string> | null;
      specificTraitFilterActive?: boolean;
      selectionBox?: ScreenRect | null;
      selectedStateKeys?: ReadonlySet<string>;
      seaColor?: string;
    },
  ): void {
    const mapW = this.worldWidth;
    const mapH = this.worldHeight;
    const scaledW = mapW * transform.scale;
    const scaledH = mapH * transform.scale;

    ctx.save();
    ctx.fillStyle = options?.seaColor || DEFAULT_SEA_HEX;
    ctx.fillRect(0, 0, viewWidth, viewHeight);

    const startTile = Math.floor(-transform.offsetX / scaledW) - 1;
    const endTile = Math.ceil((viewWidth - transform.offsetX) / scaledW) + 1;
    const useVector = Boolean(this.vectorMap);
    const useRasterClip = Boolean(
      this.vectorMap &&
        this.lastSpec &&
        this.lastSpec.mode !== "state" &&
        !(this.lastSpec.mode === "owner" && this.vectorMap.splitOwnerPolys.length > 0),
    );

    for (let tile = startTile; tile <= endTile; tile += 1) {
      const dx = transform.offsetX + tile * scaledW;
      if (dx + scaledW < 0 || dx > viewWidth) continue;
      if (useVector) {
        ctx.save();
        ctx.translate(dx, transform.offsetY);
        ctx.scale(transform.scale, transform.scale);
        this.drawVectorWorldTile(ctx, transform.scale, this.lastSpec, useRasterClip);
        ctx.restore();
      } else {
        ctx.imageSmoothingEnabled = transform.scale < 1.8;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(this.offscreen, dx, transform.offsetY, scaledW, scaledH);
      }
    }

    // Draw native state trait icons (zoom-adaptive + screen-space AABB anti-overlap)
    if (
      options?.traitIconClusters &&
      options.traitIconClusters.length > 0 &&
      options.traitIconImages &&
      options.traitIconImages.size > 0
    ) {
      this.drawTraitIconClusters(
        ctx,
        viewWidth,
        viewHeight,
        transform,
        options.traitIconClusters,
        options.traitIconImages,
        startTile,
        endTile,
        options.visibleStateKeys ?? null,
        Boolean(options.specificTraitFilterActive),
      );
    }

    // Draw pole numeric labels
    if (options?.showLabels !== false && options?.labels && options.labels.length > 0) {
      const minScaleForLabels = (viewWidth / mapW) * 0.92;
      if (transform.scale >= minScaleForLabels) {
        this.drawPoleLabels(ctx, viewWidth, viewHeight, transform, options.labels, startTile, endTile);
      }
    }

    // Draw selection box
    if (options?.selectionBox) {
      const { x, y, width, height } = options.selectionBox;
      ctx.fillStyle = "rgba(196, 159, 86, 0.2)";
      ctx.strokeStyle = "#e3c072";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(x, y, width, height);
      ctx.strokeRect(x, y, width, height);
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  private drawTraitIconClusters(
    ctx: CanvasRenderingContext2D,
    viewWidth: number,
    viewHeight: number,
    transform: MapTransform,
    clusters: MapStateTraitIconCluster[],
    iconImages: ReadonlyMap<string, HTMLImageElement>,
    startTile: number,
    endTile: number,
    visibleStateKeys: ReadonlySet<string> | null,
    specificFilterActive: boolean,
  ): void {
    const scaledW = this.worldWidth * transform.scale;
    const poles = this.activePoles;
    const fitScale = viewWidth / Math.max(1, this.worldWidth);
    const relZoom = transform.scale / Math.max(fitScale, 1e-6);

    // Smooth zoom-adaptive screen pixel icon size (17px global overview -> 32px zoomed in)
    const iconPx = Math.round(Math.max(17, Math.min(32, 15.5 + relZoom * 3.1)));
    // Keep clear breathing room between adjacent icons in the same state (no edge overlap)
    const stepPx = Math.round(iconPx * 1.12);
    const padPx = specificFilterActive ? 2 : Math.max(3, Math.round(iconPx * 0.16));
    const maxIconsPerState = specificFilterActive
      ? 4
      : relZoom < 1.45
        ? 1
        : relZoom < 2.4
          ? 2
          : 4;
    const minClearance = specificFilterActive
      ? 0
      : relZoom < 1.25
        ? 6.5
        : relZoom < 2.0
          ? 3.2
          : 0;

    // Sort clusters: visible + matched + higher priority + larger state clearance first
    const ordered = [...clusters].sort((a, b) => {
      const visA = !visibleStateKeys || visibleStateKeys.has(a.stateKey) ? 1 : 0;
      const visB = !visibleStateKeys || visibleStateKeys.has(b.stateKey) ? 1 : 0;
      if (visA !== visB) return visB - visA;
      if (a.priority !== b.priority) return b.priority - a.priority;
      const clA = poles.get(a.stateKey)?.clearance ?? 0;
      const clB = poles.get(b.stateKey)?.clearance ?? 0;
      return clB - clA;
    });

    const placed: Array<[number, number, number, number]> = [];
    const collides = (x0: number, y0: number, x1: number, y1: number): boolean => {
      for (let k = 0; k < placed.length; k += 1) {
        const box = placed[k];
        if (x0 < box[2] && x1 > box[0] && y0 < box[3] && y1 > box[1]) {
          return true;
        }
      }
      return false;
    };

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    for (const cluster of ordered) {
      const pole = poles.get(cluster.stateKey);
      if (!pole) continue;

      const isVisible = !visibleStateKeys || visibleStateKeys.has(cluster.stateKey);
      if (specificFilterActive && !isVisible) continue;
      if (!specificFilterActive && minClearance > 0 && pole.clearance * transform.scale < minClearance) {
        continue;
      }

      const sy = transform.offsetY + pole.y * transform.scale;
      if (sy < -iconPx || sy > viewHeight + iconPx) continue;

      // Filter & deduplicate icon URLs for clean layout
      const candidates: Array<{ img: HTMLImageElement; matched: boolean }> = [];
      for (const item of cluster.icons) {
        if (specificFilterActive && !item.matched) continue;
        const img = iconImages.get(item.url);
        if (!img || !img.complete || img.naturalWidth === 0) continue;
        candidates.push({ img, matched: item.matched });
        if (candidates.length >= maxIconsPerState) break;
      }
      if (candidates.length === 0) continue;

      for (let tile = startTile; tile <= endTile; tile += 1) {
        const sx = transform.offsetX + tile * scaledW + pole.x * transform.scale;
        if (sx < -iconPx * 2 || sx > viewWidth + iconPx * 2) continue;

        // Safe in-state radial nudge radius for 9-direction collision avoidance
        const nudgeR = Math.min(pole.clearance * transform.scale * 0.52, iconPx * 0.85);
        const offsets: Array<[number, number]> =
          nudgeR >= 4
            ? [
                [0, 0],
                [0, -nudgeR],
                [0, nudgeR],
                [-nudgeR, 0],
                [nudgeR, 0],
                [-nudgeR * 0.72, -nudgeR * 0.72],
                [nudgeR * 0.72, -nudgeR * 0.72],
                [-nudgeR * 0.72, nudgeR * 0.72],
                [nudgeR * 0.72, nudgeR * 0.72],
              ]
            : [[0, 0]];

        // Try placing full cluster (with gentle in-state avoidance); if crowded, step down icon count
        let countToDraw = candidates.length;
        let placedBox: [number, number, number, number] | null = null;
        let finalCenterX = sx;
        let finalCenterY = sy;

        outer: while (countToDraw >= 1) {
          const totalW = iconPx + (countToDraw - 1) * stepPx;
          for (let oi = 0; oi < offsets.length; oi += 1) {
            const cxTry = sx + offsets[oi][0];
            const cyTry = sy + offsets[oi][1];
            const x0 = cxTry - totalW * 0.5 - padPx;
            const x1 = cxTry + totalW * 0.5 + padPx;
            const y0 = cyTry - iconPx * 0.5 - padPx;
            const y1 = cyTry + iconPx * 0.5 + padPx;
            if (!collides(x0, y0, x1, y1)) {
              placedBox = [x0, y0, x1, y1];
              finalCenterX = cxTry;
              finalCenterY = cyTry;
              break outer;
            }
          }
          countToDraw -= 1;
        }
        if (!placedBox || countToDraw <= 0) continue;

        placed.push(placedBox);
        const startCenterX = finalCenterX - ((countToDraw - 1) * stepPx) / 2;
        for (let i = 0; i < countToDraw; i += 1) {
          const entry = candidates[i];
          ctx.globalAlpha = isVisible ? (entry.matched ? 1 : 0.25) : 0.24;
          const cx = startCenterX + i * stepPx;
          ctx.drawImage(
            entry.img,
            Math.round(cx - iconPx * 0.5),
            Math.round(finalCenterY - iconPx * 0.5),
            iconPx,
            iconPx,
          );
        }
      }
    }

    ctx.restore();
  }

  private drawPoleLabels(
    ctx: CanvasRenderingContext2D,
    viewWidth: number,
    viewHeight: number,
    transform: MapTransform,
    labels: MapOverlayLabel[],
    startTile: number,
    endTile: number,
  ): void {
    const scaledW = this.worldWidth * transform.scale;
    const poles = this.activePoles;
    const relZoom = transform.scale / (viewWidth / this.worldWidth);
    const isNameMode = labels.some((l) => l.kind === "name");
    const fontSize = isNameMode
      ? Math.max(10.5, Math.min(14.5, Math.round((9.5 + relZoom * 1.15) * 2) / 2))
      : Math.max(10, Math.min(15, Math.round(9.5 + relZoom * 1.35)));
    ctx.font = isNameMode
      ? `600 ${fontSize}px "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`
      : `700 ${fontSize}px ui-monospace, "Cascadia Code", Consolas, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = isNameMode ? 3.2 : 3;
    ctx.strokeStyle = isNameMode ? "rgba(10, 12, 14, 0.88)" : "rgba(12, 14, 16, 0.92)";
    ctx.fillStyle = isNameMode ? "rgba(247, 241, 227, 0.95)" : "#f7f3e8";

    // True screen-space AABB collision detection + clearance gating -> guaranteed zero label overlap
    const placed: Array<[number, number, number, number]> = [];
    const padX = isNameMode ? 8 : 5;
    const padY = isNameMode ? 5 : 3;
    const halfH = fontSize * 0.56 + padY;
    const minScreenClearance = isNameMode
      ? relZoom < 1.35
        ? 4.0
        : relZoom < 2.2
          ? 2.2
          : 0
      : relZoom < 1.6
        ? 5.5
        : relZoom < 2.8
          ? 3.0
          : 0;
    const visibleFilter = this.lastSpec?.visibleStateKeys;

    const sorted = [...labels].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    for (const item of sorted) {
      if (!item.text) continue;
      if (visibleFilter && !visibleFilter.has(item.stateKey)) continue;
      const anchorPole = poles.get(item.stateKey);
      if (!anchorPole) continue;
      const isMajorCountry = Boolean(
        item.kind === "name" && item.memberStateKeys && item.memberStateKeys.length >= 4,
      );
      if (!isMajorCountry && minScreenClearance > 0 && anchorPole.clearance * transform.scale < minScreenClearance) {
        continue;
      }

      // For multi-state countries, center the label over the contiguous homeland cluster around anchorPole
      let worldX = anchorPole.x;
      let worldY = anchorPole.y;
      if (item.kind === "name" && item.memberStateKeys && item.memberStateKeys.length >= 3) {
        const maxSpanX = this.worldWidth * 0.26;
        const maxSpanY = this.worldHeight * 0.18;
        const decayRadius = this.worldWidth * 0.085;
        let sumW = 0;
        let sumX = 0;
        let sumY = 0;
        for (const mk of item.memberStateKeys) {
          if (visibleFilter && !visibleFilter.has(mk)) continue;
          const mp = poles.get(mk);
          if (!mp) continue;
          let dx = mp.x - anchorPole.x;
          if (dx > this.worldWidth * 0.5) dx -= this.worldWidth;
          if (dx < -this.worldWidth * 0.5) dx += this.worldWidth;
          const dy = mp.y - anchorPole.y;
          if (Math.abs(dx) > maxSpanX || Math.abs(dy) > maxSpanY) continue;
          const dist = Math.hypot(dx, dy);
          const prox = 1 / (1 + (dist / decayRadius) * (dist / decayRadius));
          const w = Math.max(1, mp.clearance * mp.clearance) * prox;
          sumW += w;
          sumX += (anchorPole.x + dx) * w;
          sumY += mp.y * w;
        }
        if (sumW > 0) {
          worldX = ((sumX / sumW) % this.worldWidth + this.worldWidth) % this.worldWidth;
          worldY = sumY / sumW;
        }
      }

      const sy = transform.offsetY + worldY * transform.scale;
      if (sy < halfH + 4 || sy > viewHeight - halfH - 4) continue;

      const textW = ctx.measureText(item.text).width;
      const halfW = textW * 0.5 + padX;

      for (let tile = startTile; tile <= endTile; tile += 1) {
        const sx = transform.offsetX + tile * scaledW + worldX * transform.scale;
        if (sx < halfW + 4 || sx > viewWidth - halfW - 4) continue;
        const x0 = sx - halfW;
        const x1 = sx + halfW;
        const y0 = sy - halfH;
        const y1 = sy + halfH;

        let overlaps = false;
        for (let k = 0; k < placed.length; k += 1) {
          const box = placed[k];
          if (x0 < box[2] && x1 > box[0] && y0 < box[3] && y1 > box[1]) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) continue;
        placed.push([x0, y0, x1, y1]);
        ctx.strokeText(item.text, Math.round(sx), Math.round(sy));
        ctx.fillText(item.text, Math.round(sx), Math.round(sy));
      }
    }
  }

  /**
   * O(1) pixel picking from viewport CSS coordinates to the working index grid.
   */
  pickAtScreen(screenX: number, screenY: number, transform: MapTransform): MapPickResult | null {
    const { width, height, stateIndexBuf, ownerIndexBuf, terrainIndexBuf, stateKeys, ownerKeys, terrainKeys } =
      this.grid;
    const worldX = (screenX - transform.offsetX) / transform.scale;
    const worldY = (screenY - transform.offsetY) / transform.scale;
    if (worldY < 0 || worldY >= this.worldHeight) return null;

    const wrappedWorldX = ((worldX % this.worldWidth) + this.worldWidth) % this.worldWidth;
    const workX = Math.min(width - 1, Math.max(0, Math.floor((wrappedWorldX / this.worldWidth) * width)));
    const workY = Math.min(height - 1, Math.max(0, Math.floor((worldY / this.worldHeight) * height)));
    const offset = workY * width + workX;

    const stateIdx = stateIndexBuf[offset];
    const ownerIdx = ownerIndexBuf ? ownerIndexBuf[offset] : 0;
    const terrainIdx = terrainIndexBuf ? terrainIndexBuf[offset] : 0;

    return {
      stateKey: stateKeys[stateIdx] || "",
      ownerTag: ownerKeys[ownerIdx] || "",
      terrainKey: terrainKeys[terrainIdx] || "",
      workX,
      workY,
    };
  }

  /**
   * Samples all unique land state keys intersecting a screen-space box selection rectangle.
   */
  pickStatesInScreenRect(
    rect: ScreenRect,
    transform: MapTransform,
    seaStateKeys: ReadonlySet<string>,
  ): string[] {
    const { width, height, stateIndexBuf, stateKeys } = this.grid;
    const x0 = Math.min(rect.x, rect.x + rect.width);
    const x1 = Math.max(rect.x, rect.x + rect.width);
    const y0 = Math.min(rect.y, rect.y + rect.height);
    const y1 = Math.max(rect.y, rect.y + rect.height);

    const scaleX = width / this.worldWidth;
    const scaleY = height / this.worldHeight;

    const wy0 = Math.max(0, Math.floor(((y0 - transform.offsetY) / transform.scale) * scaleY));
    const wy1 = Math.min(height - 1, Math.ceil(((y1 - transform.offsetY) / transform.scale) * scaleY));
    if (wy1 < wy0) return [];

    const wx0 = Math.floor(((x0 - transform.offsetX) / transform.scale) * scaleX);
    const wx1 = Math.ceil(((x1 - transform.offsetX) / transform.scale) * scaleX);
    const spanX = Math.min(width, Math.max(1, wx1 - wx0));
    const step = Math.max(1, Math.floor(Math.max(spanX, wy1 - wy0) / 180));

    const foundIndices = new Set<number>();
    for (let wy = wy0; wy <= wy1; wy += step) {
      const rowOff = wy * width;
      for (let dx = 0; dx <= spanX; dx += step) {
        const wx = (((wx0 + dx) % width) + width) % width;
        const idx = stateIndexBuf[rowOff + wx];
        if (idx > 0) foundIndices.add(idx);
      }
    }

    const keys: string[] = [];
    for (const idx of foundIndices) {
      const key = stateKeys[idx];
      if (key && !seaStateKeys.has(key)) {
        keys.push(key);
      }
    }
    return keys;
  }

  computeFitTransform(viewWidth: number, viewHeight: number): MapTransform {
    const scaleX = viewWidth / this.worldWidth;
    const scaleY = viewHeight / this.worldHeight;
    const chosen = Math.min(scaleX, scaleY);
    const offsetX = (viewWidth - this.worldWidth * chosen) / 2;
    const offsetY = (viewHeight - this.worldHeight * chosen) / 2;
    return { scale: chosen, offsetX, offsetY };
  }

  /**
   * Computes a centered zoom transform framing a set of target states,
   * using circular-gap minimization along X so trans-Pacific / global regions never break.
   */
  computeFocusTransform(
    stateKeys: Iterable<string>,
    viewWidth: number,
    viewHeight: number,
    maxScale = 24,
  ): MapTransform | null {
    const poles = this.activePoles;
    const pts: Array<{ x: number; y: number; r: number }> = [];
    for (const key of stateKeys) {
      const pole = poles.get(key);
      if (!pole) continue;
      pts.push({ x: pole.x, y: pole.y, r: Math.max(pole.clearance * 1.45, this.worldWidth * 0.012) });
    }
    if (pts.length === 0) return null;

    const fit = this.computeFitTransform(viewWidth, viewHeight);
    if (pts.length === 1) {
      const p = pts[0];
      const targetScale = Math.min(maxScale, Math.max(fit.scale * 2.2, fit.scale * 3.4));
      return {
        scale: targetScale,
        offsetX: viewWidth / 2 - p.x * targetScale,
        offsetY: viewHeight / 2 - p.y * targetScale,
      };
    }

    // Find minimal circular X arc covering all points (handles wrap-around cleanly)
    const sortedX = pts.map((p) => p.x).sort((a, b) => a - b);
    let maxGap = -1;
    let gapEndIdx = 0;
    for (let i = 0; i < sortedX.length; i += 1) {
      const cur = sortedX[i];
      const next = i + 1 < sortedX.length ? sortedX[i + 1] : sortedX[0] + this.worldWidth;
      const gap = next - cur;
      if (gap > maxGap) {
        maxGap = gap;
        gapEndIdx = (i + 1) % sortedX.length;
      }
    }
    const arcStart = sortedX[gapEndIdx];
    const arcSpan = Math.max(this.worldWidth * 0.03, this.worldWidth - maxGap);
    let minY = Infinity;
    let maxY = -Infinity;
    let maxR = 0;
    for (const p of pts) {
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      if (p.r > maxR) maxR = p.r;
    }

    // If states span > 78% of globe width (e.g. British Empire worldwide), cleanly show full fit view
    if (arcSpan > this.worldWidth * 0.78) {
      return fit;
    }

    const paddedW = arcSpan + maxR * 2.4;
    const paddedH = Math.max(this.worldHeight * 0.05, maxY - minY + maxR * 2.4);
    const scaleX = (viewWidth * 0.84) / paddedW;
    const scaleY = (viewHeight * 0.84) / paddedH;
    const chosen = Math.max(fit.scale, Math.min(maxScale, fit.scale * 6.5, Math.min(scaleX, scaleY)));
    const centerX = (arcStart + arcSpan / 2) % this.worldWidth;
    const centerY = (minY + maxY) / 2;
    return {
      scale: chosen,
      offsetX: viewWidth / 2 - centerX * chosen,
      offsetY: viewHeight / 2 - centerY * chosen,
    };
  }

  getPoleInWorld(stateKey: string): NormalizedPole | undefined {
    return this.activePoles.get(stateKey);
  }

  /**
   * Exports a crisp high-resolution vector PNG (4096x1808) with embedded title, labels, and legend strip.
   */
  exportPngDataUrl(options: {
    title: string;
    subtitle?: string;
    labels?: MapOverlayLabel[];
    traitIconClusters?: MapStateTraitIconCluster[];
    traitIconImages?: ReadonlyMap<string, HTMLImageElement>;
    visibleStateKeys?: ReadonlySet<string> | null;
    specificTraitFilterActive?: boolean;
    legend?: ExportLegendItem[];
  }): string {
    const outCanvas = document.createElement("canvas");
    const w = this.vectorMap ? 4096 : this.grid.width;
    const h = this.vectorMap ? 1808 : this.grid.height;
    outCanvas.width = w;
    outCanvas.height = h;
    const ctx = outCanvas.getContext("2d");
    if (!ctx) return "";

    ctx.fillStyle = this.lastSpec?.seaColor || DEFAULT_SEA_HEX;
    ctx.fillRect(0, 0, w, h);

    const exportScale = w / this.worldWidth;
    if (this.vectorMap) {
      ctx.save();
      ctx.scale(exportScale, exportScale);
      const useRasterClip = Boolean(this.lastSpec && this.lastSpec.mode !== "state");
      this.drawVectorWorldTile(ctx, exportScale, this.lastSpec, useRasterClip);
      ctx.restore();
    } else {
      ctx.drawImage(this.offscreen, 0, 0, w, h);
    }

    if (
      options.traitIconClusters &&
      options.traitIconClusters.length > 0 &&
      options.traitIconImages &&
      options.traitIconImages.size > 0
    ) {
      this.drawTraitIconClusters(
        ctx,
        w,
        h,
        { scale: exportScale, offsetX: 0, offsetY: 0 },
        options.traitIconClusters,
        options.traitIconImages,
        0,
        0,
        options.visibleStateKeys ?? null,
        Boolean(options.specificTraitFilterActive),
      );
    }

    if (options.labels && options.labels.length > 0) {
      const poles = this.activePoles;
      const fontSize = Math.max(14, Math.round(w / 170));
      ctx.font = `700 ${fontSize}px ui-monospace, "Cascadia Code", Consolas, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(3, fontSize * 0.22);
      ctx.strokeStyle = "rgba(12, 14, 16, 0.92)";
      ctx.fillStyle = "#f8f4e8";
      for (const item of options.labels) {
        if (!item.text) continue;
        const pole = poles.get(item.stateKey);
        if (!pole) continue;
        ctx.strokeText(item.text, Math.round(pole.x * exportScale), Math.round(pole.y * exportScale));
        ctx.fillText(item.text, Math.round(pole.x * exportScale), Math.round(pole.y * exportScale));
      }
    }

    const pad = Math.round(w * 0.012);
    const plaqueW = Math.min(w - pad * 2, Math.round(w * 0.42));
    const hasLegend = Boolean(options.legend && options.legend.length > 0);
    const titleSize = Math.max(18, Math.round(w / 95));
    const subSize = Math.max(13, Math.round(w / 145));
    const plaqueH = hasLegend ? titleSize * 3.8 : titleSize * 2.5;
    const px = pad;
    const py = h - plaqueH - pad;

    ctx.fillStyle = "rgba(22, 23, 24, 0.9)";
    ctx.strokeStyle = "rgba(196, 159, 86, 0.7)";
    ctx.lineWidth = 2;
    ctx.fillRect(px, py, plaqueW, plaqueH);
    ctx.strokeRect(px, py, plaqueW, plaqueH);

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#f0eadc";
    ctx.font = `700 ${titleSize}px "Source Han Serif SC", "Noto Serif CJK SC", serif`;
    ctx.fillText(options.title, px + 16, py + 12);

    if (options.subtitle) {
      ctx.fillStyle = "#a6a29a";
      ctx.font = `400 ${subSize}px "Source Han Serif SC", "Noto Serif CJK SC", sans-serif`;
      ctx.fillText(options.subtitle, px + 16, py + 16 + titleSize * 1.15);
    }

    if (hasLegend && options.legend) {
      let lx = px + 16;
      const ly = py + plaqueH - subSize - 14;
      ctx.font = `600 ${subSize}px ui-monospace, sans-serif`;
      for (const item of options.legend.slice(0, 8)) {
        ctx.fillStyle = item.color;
        ctx.fillRect(lx, ly + 2, subSize, subSize - 2);
        ctx.fillStyle = "#eee8dd";
        ctx.fillText(item.label, lx + subSize + 6, ly);
        lx += subSize + 18 + ctx.measureText(item.label).width;
        if (lx > px + plaqueW - 80) break;
      }
    }

    const url = outCanvas.toDataURL("image/png");
    outCanvas.width = 0;
    outCanvas.height = 0;
    return url;
  }
}
