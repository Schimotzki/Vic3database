import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Decode RLE state runs from map-data.js into a flat Int32Array of state indexes.
 *
 * @param {number[]} runs
 * @param {number} expectedLength
 * @returns {Int32Array}
 */
export function decodeMapStateRuns(runs, expectedLength) {
  const indexes = new Int32Array(expectedLength);
  let cursor = 0;
  for (let i = 0; i < runs.length; i += 2) {
    const index = runs[i] || 0;
    const length = runs[i + 1] || 0;
    indexes.fill(index, cursor, cursor + length);
    cursor += length;
  }
  return indexes;
}

/**
 * Load sea state region keys from a data-regions.js file following site/app/components.js rules.
 *
 * @param {string} dataRegionsPath
 * @returns {Set<string>}
 */
export function loadSeaStateRegionKeys(dataRegionsPath) {
  const seaKeys = new Set();
  if (!dataRegionsPath || !fs.existsSync(dataRegionsPath)) return seaKeys;
  const raw = fs.readFileSync(dataRegionsPath, "utf8").replace(/^\uFEFF/, "");
  const jsonStart = raw.indexOf("{");
  const jsonEnd = raw.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd <= jsonStart) return seaKeys;
  const data = JSON.parse(raw.slice(jsonStart, jsonEnd + 1));
  const strategicRegions = Array.isArray(data?.strategicRegions) ? data.strategicRegions : [];
  for (const region of strategicRegions) {
    const sourceFile = String(region?.source_file || "");
    const title = String(region?.loc?.zh_hans || region?.loc?.en || region?.name || "");
    const isWrapped = title.length > 2 && title.startsWith("$") && title.endsWith("$");
    if (!sourceFile.includes("water_strategic_regions") && !isWrapped) continue;
    for (const stateRef of region?.states || []) {
      const key = typeof stateRef === "string" ? stateRef : stateRef?.key;
      if (key) seaKeys.add(key);
    }
  }
  return seaKeys;
}

/**
 * Compute dual-scale 2D Chamfer Distance Transform (Pole of Inaccessibility) anchors for all land states.
 *
 * @param {Int32Array|Uint16Array|Uint32Array|number[]} indexes
 * @param {number} width
 * @param {number} height
 * @param {string[]} stateKeysByIndex
 * @param {Set<string>|null} seaKeySet
 * @returns {Record<string, { c: number, p: number[][] }>}
 */
export function computeStatePolesFromIndexedGrid(
  indexes,
  width,
  height,
  stateKeysByIndex,
  seaKeySet = null,
) {
  const numStates = stateKeysByIndex.length;
  const halfW = Math.floor(width / 2);

  const area = new Int32Array(numStates);
  const sumX = new Float64Array(numStates);
  const sumY = new Float64Array(numStates);
  const leftCount = new Int32Array(numStates);
  const minX = new Int32Array(numStates).fill(width);
  const maxX = new Int32Array(numStates).fill(-1);
  const minY = new Int32Array(numStates).fill(height);
  const maxY = new Int32Array(numStates).fill(-1);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = indexes[rowStart + x];
      if (!idx) continue;
      area[idx] += 1;
      sumX[idx] += x;
      sumY[idx] += y;
      if (x < halfW) leftCount[idx] += 1;
      if (x < minX[idx]) minX[idx] = x;
      if (x > maxX[idx]) maxX[idx] = x;
      if (y < minY[idx]) minY[idx] = y;
      if (y > maxY[idx]) maxY[idx] = y;
    }
  }

  const poles = {};
  const W_H = 1.0;
  const W_V = 1.45;
  const W_D = 1.75;
  const INF = 1e6;

  for (let idx = 1; idx < numStates; idx += 1) {
    const key = stateKeysByIndex[idx];
    if (!key || !area[idx]) continue;
    if (seaKeySet && seaKeySet.has(key)) continue;

    const wraps = (maxX[idx] - minX[idx]) > halfW;
    const cy = sumY[idx] / area[idx];
    let cx;
    let boxMinX;
    let boxMaxX;
    let cxU;

    if (wraps) {
      cx = (((sumX[idx] + leftCount[idx] * width) / area[idx]) % width + width) % width;
      let uMinX = width * 2;
      let uMaxX = -1;
      for (let y = minY[idx]; y <= maxY[idx]; y += 1) {
        const rowStart = y * width;
        for (let x = minX[idx]; x <= maxX[idx]; x += 1) {
          if (indexes[rowStart + x] !== idx) continue;
          const ux = x < halfW ? x + width : x;
          if (ux < uMinX) uMinX = ux;
          if (ux > uMaxX) uMaxX = ux;
        }
      }
      boxMinX = uMinX;
      boxMaxX = uMaxX;
      cxU = cx < halfW ? cx + width : cx;
    } else {
      cx = sumX[idx] / area[idx];
      boxMinX = minX[idx];
      boxMaxX = maxX[idx];
      cxU = cx;
    }

    const bboxW = boxMaxX - boxMinX + 1;
    const bboxH = maxY[idx] - minY[idx] + 1;
    const step = bboxW * bboxH <= 80000 ? 1 : 4;
    const gw = Math.floor((bboxW + step - 1) / step) + 2;
    const gh = Math.floor((bboxH + step - 1) / step) + 2;
    const dt = new Float32Array(gw * gh);

    for (let gy = 1; gy < gh - 1; gy += 1) {
      const sy = Math.min(maxY[idx], minY[idx] + (gy - 1) * step);
      const rowStart = sy * width;
      const base = gy * gw;
      for (let gx = 1; gx < gw - 1; gx += 1) {
        const ux = Math.min(boxMaxX, boxMinX + (gx - 1) * step);
        const sx = ux % width;
        if (indexes[rowStart + sx] === idx) dt[base + gx] = INF;
      }
    }

    for (let gy = 1; gy < gh - 1; gy += 1) {
      const base = gy * gw;
      const up = (gy - 1) * gw;
      for (let gx = 1; gx < gw - 1; gx += 1) {
        const p = base + gx;
        const val = dt[p];
        if (val === 0) continue;
        let m = val;
        const d1 = dt[p - 1] + W_H;
        if (d1 < m) m = d1;
        const d2 = dt[up + gx] + W_V;
        if (d2 < m) m = d2;
        const d3 = dt[up + gx - 1] + W_D;
        if (d3 < m) m = d3;
        const d4 = dt[up + gx + 1] + W_D;
        if (d4 < m) m = d4;
        dt[p] = m;
      }
    }

    let maxDt = 0;
    for (let gy = gh - 2; gy >= 1; gy -= 1) {
      const base = gy * gw;
      const down = (gy + 1) * gw;
      for (let gx = gw - 2; gx >= 1; gx -= 1) {
        const p = base + gx;
        const val = dt[p];
        if (val === 0) continue;
        let m = val;
        const d1 = dt[p + 1] + W_H;
        if (d1 < m) m = d1;
        const d2 = dt[down + gx] + W_V;
        if (d2 < m) m = d2;
        const d3 = dt[down + gx + 1] + W_D;
        if (d3 < m) m = d3;
        const d4 = dt[down + gx - 1] + W_D;
        if (d4 < m) m = d4;
        dt[p] = m;
        if (m > maxDt) maxDt = m;
      }
    }

    if (maxDt <= 0) {
      poles[key] = {
        c: 0,
        p: [[((Math.round(cx) % width) + width) % width, Math.min(height - 1, Math.max(0, Math.round(cy)))]],
      };
      continue;
    }

    const maxClearancePx = Math.round(maxDt * step * 100) / 100;
    const thresh = maxDt * 0.84;
    const normSpan = Math.max(bboxW, bboxH, 10);
    const scoredPts = [];

    for (let gy = 1; gy < gh - 1; gy += 1) {
      const sy = Math.min(maxY[idx], minY[idx] + (gy - 1) * step);
      const base = gy * gw;
      for (let gx = 1; gx < gw - 1; gx += 1) {
        const d = dt[base + gx];
        if (d < thresh) continue;
        const ux = Math.min(boxMaxX, boxMinX + (gx - 1) * step);
        const distNorm = Math.hypot(ux - cxU, sy - cy) / normSpan;
        const score = distNorm - 0.35 * (d / maxDt);
        scoredPts.push([score, ux, ux % width, sy]);
      }
    }

    scoredPts.sort((a, b) => a[0] - b[0] || a[3] - b[3] || a[1] - b[1]);

    const chosenUnwrapped = [];
    const candidates = [];
    for (const [, ux, px, py] of scoredPts) {
      let ok = true;
      for (const [aux, ay] of chosenUnwrapped) {
        if (Math.abs(ux - aux) < 18 && Math.abs(py - ay) < 10) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      chosenUnwrapped.push([ux, py]);
      candidates.push([px, py]);
      if (candidates.length >= 8) break;
    }

    if (!candidates.length) {
      candidates.push([((Math.round(cx) % width) + width) % width, Math.min(height - 1, Math.max(0, Math.round(cy)))]);
    }

    poles[key] = {
      c: maxClearancePx,
      p: candidates,
    };
  }

  return poles;
}

/**
 * Compute statePoles directly from a parsed mapData object.
 *
 * @param {object} mapData
 * @param {Set<string>|null} seaKeySet
 * @returns {Record<string, { c: number, p: number[][] }>}
 */
export function computeStatePolesFromMapData(mapData, seaKeySet = null) {
  const width = Number(mapData?.width || 0);
  const height = Number(mapData?.height || 0);
  const stateKeys = Array.isArray(mapData?.stateKeys) ? mapData.stateKeys : [];
  const runs = Array.isArray(mapData?.runs) ? mapData.runs : [];
  if (!width || !height || !stateKeys.length || !runs.length) {
    throw new Error("Invalid mapData object: missing width, height, stateKeys, or runs");
  }
  const indexes = decodeMapStateRuns(runs, width * height);
  return computeStatePolesFromIndexedGrid(indexes, width, height, stateKeys, seaKeySet);
}

/**
 * Parse, enrich, and idempotently rewrite a map-data.js file with precomputed statePoles.
 *
 * @param {string} mapDataPath
 * @param {string} [regionsPath]
 * @returns {object}
 */
export function precomputeMapDataFile(mapDataPath, regionsPath = "") {
  const absMapPath = path.resolve(mapDataPath);
  const raw = fs.readFileSync(absMapPath, "utf8").replace(/^\uFEFF/, "");
  const jsonStart = raw.indexOf("{");
  const jsonEnd = raw.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd <= jsonStart) {
    throw new Error(`Invalid map-data.js format: ${absMapPath}`);
  }
  const mapData = JSON.parse(raw.slice(jsonStart, jsonEnd + 1));

  const resolvedRegionsPath = regionsPath
    ? path.resolve(regionsPath)
    : path.join(path.dirname(absMapPath), "data-regions.js");
  const seaKeySet = loadSeaStateRegionKeys(resolvedRegionsPath);

  const startedAt = performance.now();
  const statePoles = computeStatePolesFromMapData(mapData, seaKeySet.size ? seaKeySet : null);
  const elapsedMs = Math.round((performance.now() - startedAt) * 10) / 10;

  const updated = {
    width: mapData.width,
    height: mapData.height,
    stateKeys: mapData.stateKeys,
    ownerKeys: mapData.ownerKeys,
    terrainKeys: mapData.terrainKeys,
    runs: mapData.runs,
    ownerRuns: mapData.ownerRuns,
    terrainRuns: mapData.terrainRuns,
    statePoles,
  };
  for (const [key, value] of Object.entries(mapData)) {
    if (!(key in updated)) updated[key] = value;
  }

  const serialized = `window.VIC3_MAP_DATA=${JSON.stringify(updated)};\n`;
  fs.writeFileSync(absMapPath, serialized, "utf8");

  return {
    file: absMapPath,
    regionsUsed: fs.existsSync(resolvedRegionsPath) ? resolvedRegionsPath : "",
    seaStatesExcluded: seaKeySet.size,
    poleStates: Object.keys(statePoles).length,
    beforeBytes: Buffer.byteLength(raw, "utf8"),
    afterBytes: Buffer.byteLength(serialized, "utf8"),
    elapsedMs,
  };
}

function main(argv) {
  const files = [];
  let regionsPath = "";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--regions") {
      regionsPath = argv[i + 1] || "";
      if (!regionsPath) throw new Error("Missing path after --regions");
      i += 1;
    } else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node scripts/precompute_map_state_poles.mjs <map-data.js> [...] [--regions <data-regions.js>]");
      process.exit(0);
    } else {
      files.push(arg);
    }
  }
  if (!files.length) {
    throw new Error("Please specify at least one map-data.js file path");
  }
  const results = files.map((file) => precomputeMapDataFile(file, regionsPath));
  console.log(JSON.stringify(results, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
