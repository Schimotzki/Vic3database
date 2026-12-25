import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { loadSeaStateRegionKeys } from "./precompute_map_state_poles.mjs";

const root = process.cwd();
const mapSource = fs.readFileSync(path.join(root, "site/app/map.js"), "utf8").replace(/^\uFEFF/, "");
const context = {};

vm.runInNewContext(`
${functionSource(mapSource, "decodeMapRuns")}
${functionSource(mapSource, "computeMapStateCenters")}
${functionSource(mapSource, "normalizeMapPoleEntry")}
${functionSource(mapSource, "hydrateMapStatePoles")}
${functionSource(mapSource, "computeMapStatePoles")}
this.decodeMapRuns = decodeMapRuns;
this.computeMapStateCenters = computeMapStateCenters;
this.normalizeMapPoleEntry = normalizeMapPoleEntry;
this.hydrateMapStatePoles = hydrateMapStatePoles;
this.computeMapStatePoles = computeMapStatePoles;
`, context);

const interiorCenters = context.computeMapStateCenters(
  Uint16Array.from([0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0]),
  12,
  1,
  ["", "STATE_INTERIOR"],
);
assert.equal(interiorCenters.get("STATE_INTERIOR")?.x, 4, "interior state centers must remain arithmetic means");

const wrappedCenters = context.computeMapStateCenters(
  Uint16Array.from([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1]),
  12,
  1,
  ["", "STATE_CHUKOTKA"],
);
const chukotkaCenter = wrappedCenters.get("STATE_CHUKOTKA");
assert.ok(chukotkaCenter, "wrapped state center must exist");
assert.ok(
  Math.abs(chukotkaCenter.x - 11.5) < 0.001,
  `a state crossing the world seam must stay at the seam, received x=${chukotkaCenter.x}`,
);

const mapData = JSON.parse(read("site/versions/1.15.3/map-data.js").replace(/^window\.VIC3_MAP_DATA\s*=\s*/, "").replace(/;\s*$/, ""));
const actualCenters = context.computeMapStateCenters(
  context.decodeMapRuns(mapData.runs, mapData.width * mapData.height),
  mapData.width,
  mapData.height,
  mapData.stateKeys,
);
const actualKamchatkaCenter = actualCenters.get("STATE_KAMCHATKA");
assert.ok(actualKamchatkaCenter, "STATE_KAMCHATKA center must exist in 1.15.3 map data");
assert.ok(
  actualKamchatkaCenter.x > mapData.width * 0.95,
  `STATE_KAMCHATKA center must remain near the right edge, received x=${actualKamchatkaCenter.x}`,
);
assert.ok(
  actualKamchatkaCenter.y > 200 && actualKamchatkaCenter.y < 700,
  `STATE_KAMCHATKA center y should remain in the northern visible region, received y=${actualKamchatkaCenter.y}`,
);

// 1. 弯月形 / C 形合成州：质心落在州外部，Pole 主锚点必须落在州像素内部
{
  const w = 120;
  const h = 100;
  const grid = new Uint16Array(w * h);
  for (let y = 10; y <= 90; y += 1) {
    for (let x = 20; x <= 35; x += 1) grid[y * w + x] = 1;
  }
  for (let y = 10; y <= 24; y += 1) {
    for (let x = 20; x <= 95; x += 1) grid[y * w + x] = 1;
  }
  for (let y = 76; y <= 90; y += 1) {
    for (let x = 20; x <= 95; x += 1) grid[y * w + x] = 1;
  }
  const cCenters = context.computeMapStateCenters(grid, w, h, ["", "STATE_CRESCENT"]);
  const cc = cCenters.get("STATE_CRESCENT");
  assert.equal(grid[Math.round(cc.y) * w + Math.round(cc.x)], 0, "synthetic C-shape centroid should fall outside state pixels");
  const cPoles = context.computeMapStatePoles(grid, w, h, ["", "STATE_CRESCENT"]);
  const cp = cPoles.get("STATE_CRESCENT");
  assert.ok(cp && cp.clearance > 0, "C-shape pole must exist with positive clearance");
  assert.equal(grid[cp.y * w + cp.x], 1, `C-shape primary pole (${cp.x}, ${cp.y}) must lie inside state pixels`);
}

// 2. 宽大矩形合成州：多候选锚点数量与最小间距校验
{
  const w = 200;
  const h = 120;
  const grid = new Uint16Array(w * h);
  for (let y = 20; y <= 100; y += 1) {
    for (let x = 20; x <= 180; x += 1) grid[y * w + x] = 1;
  }
  const rPoles = context.computeMapStatePoles(grid, w, h, ["", "STATE_WIDE"]);
  const rp = rPoles.get("STATE_WIDE");
  assert.ok(rp && rp.candidates.length >= 2 && rp.candidates.length <= 8, `wide state should have 2..8 candidates, got ${rp?.candidates?.length}`);
  for (let i = 0; i < rp.candidates.length; i += 1) {
    const [ax, ay] = rp.candidates[i];
    assert.equal(grid[ay * w + ax], 1, `candidate ${i} (${ax},${ay}) must be inside state`);
    for (let j = i + 1; j < rp.candidates.length; j += 1) {
      const [bx, by] = rp.candidates[j];
      assert.ok(Math.abs(ax - bx) >= 18 || Math.abs(ay - by) >= 10, `candidates (${ax},${ay}) and (${bx},${by}) violate minimum spacing`);
    }
  }
}

// 3. 跨左右世界边缘合成州：左右两侧连续连通，主锚点与所有候选点都在州内
{
  const w = 160;
  const h = 80;
  const grid = new Uint16Array(w * h);
  for (let y = 20; y <= 60; y += 1) {
    for (let x = 0; x <= 15; x += 1) grid[y * w + x] = 1;
    for (let x = w - 16; x < w; x += 1) grid[y * w + x] = 1;
  }
  const wPoles = context.computeMapStatePoles(grid, w, h, ["", "STATE_SEAM"]);
  const wp = wPoles.get("STATE_SEAM");
  assert.ok(wp && wp.clearance > 0, "seam state pole must exist");
  for (const [px, py] of wp.candidates) {
    assert.ok(px >= 0 && px < w && py >= 0 && py < h, `seam candidate out of bounds: (${px}, ${py})`);
    assert.equal(grid[py * w + px], 1, `seam candidate (${px}, ${py}) must lie inside state pixels`);
  }
}

// 4. 真实地图（1.15.3）预计算 statePoles 与跨边缘州落点、水合一致性验证
const mapData1153 = mapData;
assert.ok(mapData1153.statePoles, "1.15.3 map-data.js must contain precomputed statePoles");
const seaKeys1153 = loadSeaStateRegionKeys(path.join(root, "site/versions/1.15.3/data-regions.js"));
const grid1153 = context.decodeMapRuns(mapData1153.runs, mapData1153.width * mapData1153.height);
const hydrated1153 = context.hydrateMapStatePoles(mapData1153.statePoles, mapData1153.width, mapData1153.height);
const computed1153 = context.computeMapStatePoles(grid1153, mapData1153.width, mapData1153.height, mapData1153.stateKeys, seaKeys1153);

for (const seamKey of ["STATE_KAMCHATKA", "STATE_FIJI", "STATE_EAST_MICRONESIA"]) {
  const sIdx = mapData1153.stateKeys.indexOf(seamKey);
  const pole = hydrated1153.get(seamKey);
  assert.ok(sIdx > 0 && pole, `${seamKey} must exist in 1.15.3 statePoles`);
  assert.equal(
    grid1153[pole.y * mapData1153.width + pole.x],
    sIdx,
    `1.15.3 ${seamKey} primary pole (${pole.x}, ${pole.y}) must lie inside its own state pixels`,
  );
}

for (const sampleKey of ["STATE_HOLLAND", "STATE_LOMBARDY", "STATE_KAMCHATKA", "STATE_FIJI"]) {
  const hPole = hydrated1153.get(sampleKey);
  const cPole = computed1153.get(sampleKey);
  assert.deepEqual(hPole, cPole, `${sampleKey}: hydrated precomputed pole must match runtime Float32Array computation`);
}

const kamchatkaPole1153 = hydrated1153.get("STATE_KAMCHATKA");
console.log(JSON.stringify({
  map_state_centers: "ok",
  kamchatka_x: actualKamchatkaCenter.x,
  kamchatka_pole_1153: [kamchatkaPole1153.x, kamchatkaPole1153.y],
  poles_1153: hydrated1153.size,
}));

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8").replace(/^\uFEFF/, "");
}

function functionSource(source, name) {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`missing ${name}`);
  const bodyStart = source.indexOf("{", start);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}" && --depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`unterminated ${name}`);
}
