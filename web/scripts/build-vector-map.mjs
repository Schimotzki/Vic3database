import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(WEB_DIR, "..");

function findMainSiteDir() {
  const localSite = path.resolve(REPO_ROOT, "site");
  const gitMarker = path.resolve(REPO_ROOT, ".git");
  try {
    if (fs.existsSync(gitMarker) && fs.statSync(gitMarker).isFile()) {
      const content = fs.readFileSync(gitMarker, "utf8");
      const match = /gitdir:\s*(.+)/i.exec(content);
      if (match) {
        const gitDir = path.resolve(REPO_ROOT, match[1].trim());
        const commonDirPath = path.resolve(gitDir, "commondir");
        const commonDir = fs.existsSync(commonDirPath)
          ? path.resolve(gitDir, fs.readFileSync(commonDirPath, "utf8").trim())
          : path.resolve(gitDir, "..", "..");
        const mainSite = path.resolve(commonDir, "..", "site");
        if (fs.existsSync(mainSite)) return mainSite;
      }
    }
  } catch {
    // Fallback to local site/
  }
  return localSite;
}

function loadLegacyScript(filePath) {
  const source = fs.readFileSync(filePath, "utf8");
  const box = {};
  new Function("window", "self", source)(box, box);
  return box;
}

function decodeRleFullUint16(runs, length) {
  const out = new Uint16Array(length);
  let cursor = 0;
  for (let i = 0; i < runs.length; i += 2) {
    const val = runs[i] || 0;
    const len = runs[i + 1] || 0;
    if (len <= 0) continue;
    const end = Math.min(length, cursor + len);
    if (val !== 0) out.fill(val, cursor, end);
    cursor = end;
  }
  return out;
}

function isSeaState(state, seaSrKeys) {
  if (!state) return true;
  if (state.is_sea) return true;
  if (Array.isArray(state.strategic_regions) && state.strategic_regions.length > 0) {
    if (state.strategic_regions.every((sr) => seaSrKeys.has(sr.key))) return true;
  }
  const hasLand =
    Number(state.arable_land) > 0 ||
    (Array.isArray(state.starting_owners) && state.starting_owners.length > 0) ||
    (Array.isArray(state.arable_resources) && state.arable_resources.length > 0) ||
    Boolean(state.subsistence_building);
  if (hasLand) return false;
  return true;
}

/**
 * Removes collinear interior points from a pixel-grid polyline before smoothing.
 */
function stripCollinear(pts) {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const [x0, y0] = out[out.length - 1];
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    if ((x1 - x0) * (y2 - y1) !== (y1 - y0) * (x2 - x1)) {
      out.push(pts[i]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * One-pass Chaikin corner smoothing that keeps start & end junction vertices strictly fixed
 * so adjacent states share identical endpoints with zero cracks.
 */
function chaikinSmooth(pts, closed) {
  if (pts.length <= 3) return pts;
  const out = [];
  if (closed) {
    const n = pts.length - 1; // pts[0] === pts[n]
    for (let i = 0; i < n; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      // Preserve long straight segments without shrinking them excessively
      if (dx * dx + dy * dy > 36) {
        out.push(a);
        out.push([a[0] + dx * 0.2, a[1] + dy * 0.2]);
        out.push([a[0] + dx * 0.8, a[1] + dy * 0.8]);
      } else {
        out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
    }
    out.push(out[0]);
    return out;
  }

  out.push(pts[0]);
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    const q = [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25];
    const r = [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75];
    if (i > 0) out.push(q);
    if (i < pts.length - 2) out.push(r);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function sqSegDist(p, a, b) {
  let x = a[0];
  let y = a[1];
  let dx = b[0] - x;
  let dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = b[0];
      y = b[1];
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }
  dx = p[0] - x;
  dy = p[1] - y;
  return dx * dx + dy * dy;
}

function simplifyDP(pts, tolerance) {
  if (pts.length <= 2) return pts;
  const sqTol = tolerance * tolerance;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];

  while (stack.length > 0) {
    const [first, last] = stack.pop();
    let maxSq = 0;
    let maxIdx = -1;
    for (let i = first + 1; i < last; i += 1) {
      const d = sqSegDist(pts[i], pts[first], pts[last]);
      if (d > maxSq) {
        maxSq = d;
        maxIdx = i;
      }
    }
    if (maxSq > sqTol && maxIdx !== -1) {
      keep[maxIdx] = 1;
      stack.push([first, maxIdx], [maxIdx, last]);
    }
  }

  const out = [];
  for (let i = 0; i < pts.length; i += 1) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

/**
 * Extracts crack-free shared-arc vector topology from a full-resolution 8192x3616 state index grid.
 */
function buildTopology(stateBuf, width, height, stateKeys, isSeaIndex) {
  const stride = width + 1;
  const t0 = Date.now();

  // Zero out sea states so sea is uniformly 0
  const landBuf = new Uint16Array(width * height);
  for (let i = 0; i < stateBuf.length; i += 1) {
    const s = stateBuf[i];
    if (s > 0 && !isSeaIndex[s]) {
      landBuf[i] = s;
    }
  }

  // Collect directed unit boundary edges around every land pixel:
  // For each edge (u -> v), `left` is the state on its left (inside), `right` is on its right (outside).
  // Store undirected shared edges grouped by canonical pair key `pair = (min << 16) | max`.
  // Also count undirected vertex degree across ALL boundary edges so any junction (deg !== 2) locks.
  const vertexDegree = new Map();
  const incDeg = (v) => vertexDegree.set(v, (vertexDegree.get(v) || 0) + 1);

  // Per-state directed half-edges: stateIdx -> Map<fromVertex, toVertex[]>
  const stateDirectedEdges = new Map();
  const addDirected = (s, u, v) => {
    let adj = stateDirectedEdges.get(s);
    if (!adj) {
      adj = new Map();
      stateDirectedEdges.set(s, adj);
    }
    let arr = adj.get(u);
    if (!arr) {
      arr = [v];
      adj.set(u, arr);
    } else {
      arr.push(v);
    }
  };

  // Horizontal edges between row y-1 (top) and row y (bottom), for y = 0..height
  for (let y = 0; y <= height; y += 1) {
    const topRow = y > 0 ? (y - 1) * width : -1;
    const botRow = y < height ? y * width : -1;
    const vRow = y * stride;
    for (let x = 0; x < width; x += 1) {
      const top = topRow >= 0 ? landBuf[topRow + x] : 0;
      const bot = botRow >= 0 ? landBuf[botRow + x] : 0;
      if (top === bot) continue;
      const vLeft = vRow + x;
      const vRight = vRow + x + 1;
      incDeg(vLeft);
      incDeg(vRight);
      // In screen coordinates (y down):
      // Edge (vLeft -> vRight) has `top` on its LEFT, `bot` on its RIGHT.
      // Edge (vRight -> vLeft) has `bot` on its LEFT, `top` on its RIGHT.
      if (top > 0) addDirected(top, vLeft, vRight);
      if (bot > 0) addDirected(bot, vRight, vLeft);
    }
  }

  // Vertical edges between col x-1 (left) and col x (right), for x = 0..width
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    const vTopRow = y * stride;
    const vBotRow = (y + 1) * stride;
    for (let x = 0; x <= width; x += 1) {
      const left = x > 0 ? landBuf[row + x - 1] : 0;
      const right = x < width ? landBuf[row + x] : 0;
      if (left === right) continue;
      const vTop = vTopRow + x;
      const vBot = vBotRow + x;
      incDeg(vTop);
      incDeg(vBot);
      // In screen coordinates (y down):
      // Edge (vBot -> vTop) has `left` on its LEFT, `right` on its RIGHT.
      // Edge (vTop -> vBot) has `right` on its LEFT, `left` on its RIGHT.
      if (left > 0) addDirected(left, vBot, vTop);
      if (right > 0) addDirected(right, vTop, vBot);
    }
  }

  console.log(`  Edges extracted in ${Date.now() - t0}ms (boundary vertices: ${vertexDegree.size})`);

  // Trace closed directed rings for each state, splitting at junction vertices (deg !== 2)
  // and deduplicating shared arcs by canonical endpoint+second-vertex signature so neighboring
  // states share the EXACT same smoothed arc (forward or reversed).
  const arcs = []; // Each arc: flat Int32Array-like [x0*2, y0*2, x1*2, y1*2, ...] (0.5px precision)
  const arcMeta = []; // 1 = state-state internal border, 2 = coastline
  const arcLookup = new Map(); // canonicalKey -> arcIndex
  const stateRings = {}; // stateKey -> number[][] (each ring is array of signed arc indices: +i or ~i for reversed)

  // Helper: check if an undirected unit edge (u, v) is coastline or internal state border
  const classifyUnitEdge = (u, v) => {
    const ux = u % stride;
    const uy = (u - ux) / stride;
    const vx = v % stride;
    const vy = (v - vx) / stride;
    let a = 0;
    let b = 0;
    if (uy === vy) {
      // horizontal edge at y = uy, x = min(ux, vx)
      const x = ux < vx ? ux : vx;
      a = uy > 0 ? landBuf[(uy - 1) * width + x] : 0;
      b = uy < height ? landBuf[uy * width + x] : 0;
    } else {
      // vertical edge at x = ux, y = min(uy, vy)
      const y = uy < vy ? uy : vy;
      a = ux > 0 ? landBuf[y * width + (ux - 1)] : 0;
      b = ux < width ? landBuf[y * width + ux] : 0;
    }
    return a === 0 || b === 0 ? 2 : 1;
  };

  const registerArc = (vertexChain, closed) => {
    // Canonicalize direction so forward & reverse traversals hit the exact same smoothed arc!
    const n = vertexChain.length;
    let canonicalChain = vertexChain;
    let reversed = false;

    if (closed) {
      // Rotate closed ring to start at minimum vertex id, and orient so second vertex < second-to-last
      const bodyLen = n - 1;
      let minIdx = 0;
      for (let i = 1; i < bodyLen; i += 1) {
        if (vertexChain[i] < vertexChain[minIdx]) minIdx = i;
      }
      const prevV = vertexChain[(minIdx - 1 + bodyLen) % bodyLen];
      const nextV = vertexChain[(minIdx + 1) % bodyLen];
      reversed = prevV < nextV;
      const rotated = new Array(n);
      if (!reversed) {
        for (let i = 0; i < bodyLen; i += 1) rotated[i] = vertexChain[(minIdx + i) % bodyLen];
      } else {
        for (let i = 0; i < bodyLen; i += 1) rotated[i] = vertexChain[(minIdx - i + bodyLen) % bodyLen];
      }
      rotated[bodyLen] = rotated[0];
      canonicalChain = rotated;
    } else {
      // Open arc: compare endpoints; if equal (self-loop at a junction), compare second vs penultimate
      const first = vertexChain[0];
      const last = vertexChain[n - 1];
      if (first > last || (first === last && vertexChain[1] > vertexChain[n - 2])) {
        reversed = true;
        canonicalChain = [...vertexChain].reverse();
      }
    }

    const sig = `${closed ? "C" : "O"}:${canonicalChain[0]}:${canonicalChain[1]}:${canonicalChain[canonicalChain.length - 2]}:${canonicalChain[canonicalChain.length - 1]}:${n}`;
    let arcId = arcLookup.get(sig);
    if (arcId === undefined) {
      const kind = classifyUnitEdge(canonicalChain[0], canonicalChain[1]);
      const rawPts = canonicalChain.map((v) => {
        const x = v % stride;
        const y = (v - x) / stride;
        return [x, y];
      });
      const stripped = stripCollinear(rawPts);
      // Smooth away 1px pixel staircase, then simplify cleanly while preserving sharp geography
      const smoothed = chaikinSmooth(stripped, closed);
      const simplified = simplifyDP(smoothed, 0.55);
      const flat = [];
      for (let i = 0; i < simplified.length; i += 1) {
        flat.push(Math.round(simplified[i][0] * 2), Math.round(simplified[i][1] * 2));
      }
      arcId = arcs.length;
      arcs.push(flat);
      arcMeta.push(kind);
      arcLookup.set(sig, arcId);
    }
    return reversed ? ~arcId : arcId;
  };

  let totalRings = 0;
  for (const [stateIdx, adj] of stateDirectedEdges.entries()) {
    const stateKey = stateKeys[stateIdx];
    if (!stateKey) continue;
    const rings = [];

    // Trace all directed Eulerian cycles for this state using right-most turn tie-breaking at degree-4 vertices
    const dirOf = (u, v) => {
      const ux = u % stride;
      const uy = (u - ux) / stride;
      const vx = v % stride;
      const vy = (v - vx) / stride;
      if (vx > ux) return 0; // E
      if (vy > uy) return 1; // S
      if (vx < ux) return 2; // W
      return 3; // N
    };

    for (const [startV, startTargets] of adj.entries()) {
      while (startTargets.length > 0) {
        const firstNext = startTargets.pop();
        const cycle = [startV, firstNext];
        let prev = startV;
        let cur = firstNext;
        let guard = 0;

        while (cur !== startV && guard < 2_000_000) {
          guard += 1;
          const nexts = adj.get(cur);
          if (!nexts || nexts.length === 0) break;
          let chosenIdx = 0;
          if (nexts.length > 1) {
            // Prefer sharpest left turn (keeps interior on the left without figure-8 crossing)
            const inDir = dirOf(prev, cur);
            let bestTurn = 99;
            for (let k = 0; k < nexts.length; k += 1) {
              const outDir = dirOf(cur, nexts[k]);
              // Left turn = (inDir + 3) % 4, straight = inDir, right = (inDir + 1) % 4
              const rel = (outDir - inDir + 4) % 4;
              const rank = rel === 3 ? 0 : rel === 0 ? 1 : rel === 1 ? 2 : 3;
              if (rank < bestTurn) {
                bestTurn = rank;
                chosenIdx = k;
              }
            }
          }
          const nxt = nexts.splice(chosenIdx, 1)[0];
          cycle.push(nxt);
          prev = cur;
          cur = nxt;
        }

        if (cycle.length < 4 || cycle[cycle.length - 1] !== startV) continue;

        // Split cycle at junction vertices (degree !== 2)
        const junctionIndices = [];
        for (let i = 0; i < cycle.length - 1; i += 1) {
          if ((vertexDegree.get(cycle[i]) || 0) !== 2) {
            junctionIndices.push(i);
          }
        }

        const ringArcs = [];
        if (junctionIndices.length === 0) {
          // Pure isolated island or lake ring
          ringArcs.push(registerArc(cycle, true));
        } else {
          const bodyLen = cycle.length - 1;
          for (let j = 0; j < junctionIndices.length; j += 1) {
            const a = junctionIndices[j];
            const b = junctionIndices[(j + 1) % junctionIndices.length];
            const chain = [];
            let idx = a;
            chain.push(cycle[idx]);
            do {
              idx = (idx + 1) % bodyLen;
              chain.push(cycle[idx]);
            } while (idx !== b);
            ringArcs.push(registerArc(chain, false));
          }
        }

        if (ringArcs.length > 0) {
          rings.push(ringArcs);
          totalRings += 1;
        }
      }
    }

    if (rings.length > 0) {
      stateRings[stateKey] = rings;
    }
  }

  console.log(
    `  Topology built in ${Date.now() - t0}ms: ${Object.keys(stateRings).length} states, ${totalRings} rings, ${arcs.length} shared arcs`,
  );

  // Delta-encode arc coordinates for compact JSON transfer
  const deltaArcs = arcs.map((flat) => {
    const out = new Array(flat.length);
    out[0] = flat[0];
    out[1] = flat[1];
    for (let i = 2; i < flat.length; i += 2) {
      out[i] = flat[i] - flat[i - 2];
      out[i + 1] = flat[i + 1] - flat[i - 1];
    }
    return out;
  });

  return {
    version: 1,
    width,
    height,
    scale: 2, // coordinates stored at 0.5px precision
    arcMeta,
    arcs: deltaArcs,
    states: stateRings,
  };
}

function generateForSite(mainSiteDir, regionsRel, mapRel, outName) {
  const regPath = path.join(mainSiteDir, regionsRel);
  const mapPath = path.join(mainSiteDir, mapRel);
  if (!fs.existsSync(regPath) || !fs.existsSync(mapPath)) return;

  console.log(`\n[${outName}] Decoding full RLE from ${mapRel}...`);
  const regionsBox = loadLegacyScript(regPath);
  const mapBox = loadLegacyScript(mapPath);
  const chunk = regionsBox.VIC3_DATA_CHUNK;
  const mapData = mapBox.VIC3_MAP_DATA;

  const seaSrKeys = new Set(
    (chunk.strategicRegions || [])
      .filter((sr) => String(sr.source_file || "").includes("water_strategic_regions") || /_sea$/i.test(sr.key))
      .map((sr) => sr.key),
  );
  const stateByKey = new Map((chunk.stateRegions || []).map((s) => [s.key, s]));
  const isSeaIndex = new Uint8Array(mapData.stateKeys.length);
  isSeaIndex[0] = 1;
  for (let i = 1; i < mapData.stateKeys.length; i += 1) {
    const key = mapData.stateKeys[i];
    if (!key || isSeaState(stateByKey.get(key), seaSrKeys)) {
      isSeaIndex[i] = 1;
    }
  }

  const stateBuf = decodeRleFullUint16(mapData.runs, mapData.width * mapData.height);
  const topo = buildTopology(stateBuf, mapData.width, mapData.height, mapData.stateKeys, isSeaIndex);

  // Also extract pure-vector sub-polygons for all split states (2+ starting owners) so zoomed-in split borders have zero pixelation
  if (Array.isArray(mapData.ownerRuns) && mapData.ownerRuns.length > 0 && Array.isArray(mapData.ownerKeys)) {
    const ownerBuf = decodeRleFullUint16(mapData.ownerRuns, mapData.width * mapData.height);
    // Identify split states directly from full-res pixels
    const ownersPerState = new Map();
    for (let i = 0; i < stateBuf.length; i += 1) {
      const s = stateBuf[i];
      if (!s || isSeaIndex[s]) continue;
      const o = ownerBuf[i];
      if (!o) continue;
      let set = ownersPerState.get(s);
      if (!set) {
        set = new Set([o]);
        ownersPerState.set(s, set);
      } else if (set.size < 2 && !set.has(o)) {
        set.add(o);
      } else {
        set.add(o);
      }
    }

    const splitStateIndices = new Set();
    for (const [s, set] of ownersPerState.entries()) {
      if (set.size > 1) splitStateIndices.add(s);
    }

    if (splitStateIndices.size > 0) {
      // Build a combined buffer where non-split land states keep ID 1..N, and split-state (state, owner) pairs get unique IDs
      // so shared junctions with neighboring non-split states stay strictly crack-free!
      const baseCount = mapData.stateKeys.length;
      const pairKeyToId = new Map();
      const combinedKeys = [...mapData.stateKeys];
      const combinedSea = new Uint8Array(baseCount + 1024);
      combinedSea.set(isSeaIndex);
      const combinedBuf = new Uint16Array(stateBuf.length);

      for (let i = 0; i < stateBuf.length; i += 1) {
        const s = stateBuf[i];
        if (!s || isSeaIndex[s]) continue;
        if (!splitStateIndices.has(s)) {
          combinedBuf[i] = s;
          continue;
        }
        const o = ownerBuf[i] || 0;
        const sKey = mapData.stateKeys[s];
        const oTag = mapData.ownerKeys[o] || "";
        const compositeKey = `${sKey}::${oTag}`;
        let pid = pairKeyToId.get(compositeKey);
        if (pid === undefined) {
          pid = combinedKeys.length;
          pairKeyToId.set(compositeKey, pid);
          combinedKeys.push(compositeKey);
        }
        combinedBuf[i] = pid;
      }

      const fullSplitTopo = buildTopology(
        combinedBuf,
        mapData.width,
        mapData.height,
        combinedKeys,
        combinedSea,
      );

      // Compact only arcs referenced by split-state sub-polygons
      const splitOwners = {};
      const oldToNewArc = new Map();
      const splitArcs = [];
      const splitArcMeta = [];
      const remapArcRef = (ref) => {
        const reversed = ref < 0;
        const oldIdx = reversed ? ~ref : ref;
        let newIdx = oldToNewArc.get(oldIdx);
        if (newIdx === undefined) {
          newIdx = splitArcs.length;
          oldToNewArc.set(oldIdx, newIdx);
          splitArcs.push(fullSplitTopo.arcs[oldIdx]);
          splitArcMeta.push(fullSplitTopo.arcMeta[oldIdx]);
        }
        return reversed ? ~newIdx : newIdx;
      };

      let subPolyCount = 0;
      for (const [compKey, rings] of Object.entries(fullSplitTopo.states)) {
        const sep = compKey.indexOf("::");
        if (sep === -1) continue;
        const sKey = compKey.slice(0, sep);
        const ownerTag = compKey.slice(sep + 2);
        const remappedRings = rings.map((ring) => ring.map(remapArcRef));
        if (!splitOwners[sKey]) splitOwners[sKey] = [];
        splitOwners[sKey].push({ owner: ownerTag, rings: remappedRings });
        subPolyCount += 1;
      }

      topo.version = 2;
      topo.splitArcs = splitArcs;
      topo.splitArcMeta = splitArcMeta;
      topo.splitOwners = splitOwners;
      console.log(
        `  Split-state vector polygons: ${Object.keys(splitOwners).length} split states, ${subPolyCount} owner pieces, ${splitArcs.length} shared arcs`,
      );
    }
  }

  const outDir = path.join(WEB_DIR, "public", "map-vector");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, outName);
  const json = JSON.stringify(topo);
  fs.writeFileSync(outPath, json, "utf8");
  const mb = (Buffer.byteLength(json, "utf8") / (1024 * 1024)).toFixed(2);
  console.log(`  Wrote ${outPath} (${mb} MB uncompressed)`);
}

function main() {
  const mainSiteDir = findMainSiteDir();
  console.log("Main site dir:", mainSiteDir);
  generateForSite(mainSiteDir, "versions/1.15.3/data-regions.js", "versions/1.15.3/map-data.js", "vic3-1.15.3.json");
  generateForSite(mainSiteDir, "vc/data-regions.js", "vc/map-data.js", "vc.json");
}

main();
