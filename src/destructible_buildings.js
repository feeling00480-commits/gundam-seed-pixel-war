// True Per-Voxel Dynamic Building Destruction Engine (DynamicVoxelBuilding)
//   - Seamless interior-framed hollow skyscrapers (interior floor slabs + steel core columns)
//   - Live GPU gl.bufferSubData per-voxel carving (beam piercing tunnels, blast craters, melee gouges)
//   - Instant interior exposure when exterior walls are breached!
//   - Incandescent molten beam slag rims that cool over ~4s into soot-charred ash
//   - Realistic downward pancake/shear implosive collapse (NOT rigid tipping LEGO blocks!)
//   - Real-time 256x256 R8 projected diagonal building & elevated highway shadow map!

import { WORLD_W, WORLD_H, buildRot3, clamp } from './math.js';
import { MAT } from './voxel.js';
import { createBuildingVoxelGrid } from './assets_city.js';

const IDENTITY_ROT = buildRot3(0);
const VOX_SCALE = 2.0; // 1 voxel = 2.0 world units (3 voxels/story = 6u; 18m MS = 32u ≈ 5-6 stories!)

let _nextBldId = 1;

function _vKey(x, y, z) {
  return ((x + 512) & 1023) | (((y + 512) & 1023) << 10) | (((z + 512) & 1023) << 20);
}

function _computeVoxelNormAo(voxelMap, x, y, z) {
  let nx = 0, ny = 0, nz = 0, occ = 0, upOcc = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0 && dz === 0) continue;
        if (voxelMap.has(_vKey(x + dx, y + dy, z + dz))) {
          const w = 1.0 / (dx * dx + dy * dy + dz * dz);
          nx -= dx * w; ny -= dy * w; nz -= dz * w;
          occ += w;
          if (dz >= 0) upOcc += w;
        }
      }
    }
  }
  const nl = Math.hypot(nx, ny, nz);
  if (nl > 0.001) { nx /= nl; ny /= nl; nz /= nl; }
  else { nx = 0; ny = 0; nz = 1; }
  const ao = Math.max(0.36, Math.min(1.0, 1.06 - occ * 0.042 - upOcc * 0.018));
  return [nx, ny, nz, ao];
}

function _isExposed(voxelMap, x, y, z) {
  return !(
    voxelMap.has(_vKey(x + 1, y, z)) && voxelMap.has(_vKey(x - 1, y, z)) &&
    voxelMap.has(_vKey(x, y + 1, z)) && voxelMap.has(_vKey(x, y - 1, z)) &&
    voxelMap.has(_vKey(x, y, z + 1)) && voxelMap.has(_vKey(x, y, z - 1))
  );
}

function _writeSlot(vboData, slot, v, nx, ny, nz, ao, scale) {
  const o = slot * 12;
  vboData[o + 0] = v.x * scale;
  vboData[o + 1] = v.y * scale;
  vboData[o + 2] = v.z * scale;
  vboData[o + 3] = v.z * scale;
  vboData[o + 4] = nx;
  vboData[o + 5] = ny;
  vboData[o + 6] = nz;
  vboData[o + 7] = v.mat;
  vboData[o + 8] = v.r;
  vboData[o + 9] = v.g;
  vboData[o + 10] = v.b;
  vboData[o + 11] = ao;
}

function _createDynamicBuilding(renderer, { x, y, halfX, halfY, hVox, style = 'glass', seed = 1 }) {
  const grid = createBuildingVoxelGrid({ halfX, halfY, hVox, style, seed });
  const voxelMap = grid.map;

  const floorInit = new Map();
  const floorAlive = new Map();
  const exposedList = [];
  for (const v of voxelMap.values()) {
    floorInit.set(v.z, (floorInit.get(v.z) || 0) + 1);
    floorAlive.set(v.z, (floorAlive.get(v.z) || 0) + 1);
    if (_isExposed(voxelMap, v.x, v.y, v.z)) exposedList.push(v);
  }

  const initialCount = exposedList.length;
  // Allocate generous headroom so newly exposed interior floor slabs & columns never overflow!
  const capacity = Math.ceil(initialCount * 1.55) + 160;
  const vboData = new Float32Array(capacity * 12);
  const exposedIdxMap = new Map();
  const slotToKey = new Int32Array(capacity);

  for (let i = 0; i < initialCount; i++) {
    const v = exposedList[i];
    const [nx, ny, nz, ao] = _computeVoxelNormAo(voxelMap, v.x, v.y, v.z);
    _writeSlot(vboData, i, v, nx, ny, nz, ao, VOX_SCALE);
    const k = _vKey(v.x, v.y, v.z);
    exposedIdxMap.set(k, i);
    slotToKey[i] = k;
  }

  const bounds = {
    minX: grid.minX * VOX_SCALE, maxX: grid.maxX * VOX_SCALE,
    minY: grid.minY * VOX_SCALE, maxY: grid.maxY * VOX_SCALE,
    minZ: grid.minZ * VOX_SCALE, maxZ: grid.maxZ * VOX_SCALE,
  };
  const mesh = renderer
    ? renderer.uploadDynamicVoxelMesh(vboData, initialCount, capacity, VOX_SCALE, bounds)
    : { count: initialCount, capacity, scale: VOX_SCALE, bounds, isDynamic: true };

  const rx = (halfX + 0.5) * VOX_SCALE;
  const ry = (halfY + 0.5) * VOX_SCALE;
  return {
    id: _nextBldId++,
    style,
    x, y, yaw: 0,
    rot: IDENTITY_ROT,
    scale: VOX_SCALE,
    halfX: rx,
    halfY: ry,
    x0: x - rx, x1: x + rx,
    y0: y - ry, y1: y + ry,
    maxZ: hVox,
    topAliveZ: (hVox + 1) * VOX_SCALE,
    rubbleH: 5.0,
    voxelMap,
    floorInit,
    floorAlive,
    exposedIdxMap,
    slotToKey,
    vboData,
    vboCount: initialCount,
    capacity,
    mesh,
    vboDirty: false,
    hotVoxels: [],    // { key, v, t, maxT }
    smokeVents: [],   // { x, y, z, life, cd }
    hitFlash: 0,
    collapsing: null, // { failZ, curZ, timer, smokeCd, hitEntities, hitPlayer }
    collapsed: false,
    shadowDirty: false,
  };
}

function _removeVoxel(b, k) {
  const v = b.voxelMap.get(k);
  if (!v) return false;
  b.voxelMap.delete(k);
  b.floorAlive.set(v.z, Math.max(0, (b.floorAlive.get(v.z) || 1) - 1));

  const slot = b.exposedIdxMap.get(k);
  if (slot !== undefined) {
    const last = b.vboCount - 1;
    if (slot < last) {
      const lastKey = b.slotToKey[last];
      b.vboData.copyWithin(slot * 12, last * 12, last * 12 + 12);
      b.slotToKey[slot] = lastKey;
      b.exposedIdxMap.set(lastKey, slot);
    }
    b.exposedIdxMap.delete(k);
    b.vboCount = last;
  }

  // Expose any newly uncovered interior neighbor (floor slabs, steel core columns, inner walls!)
  const dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  for (let d = 0; d < 6; d++) {
    const nx = v.x + dirs[d][0];
    const ny = v.y + dirs[d][1];
    const nz = v.z + dirs[d][2];
    const nk = _vKey(nx, ny, nz);
    const nv = b.voxelMap.get(nk);
    if (!nv || b.exposedIdxMap.has(nk)) continue;
    if (b.vboCount >= b.capacity) continue;
    const [nnx, nny, nnz, ao] = _computeVoxelNormAo(b.voxelMap, nx, ny, nz);
    const newSlot = b.vboCount++;
    _writeSlot(b.vboData, newSlot, nv, nnx, nny, nnz, ao, VOX_SCALE);
    b.exposedIdxMap.set(nk, newSlot);
    b.slotToKey[newSlot] = nk;
  }
  b.vboDirty = true;
  return true;
}

function _paintVoxelRim(b, k, r, g, bl, mat, isHot = false) {
  const v = b.voxelMap.get(k);
  if (!v) return;
  v.r = r; v.g = g; v.b = bl; v.mat = mat;
  const slot = b.exposedIdxMap.get(k);
  if (slot !== undefined) {
    const o = slot * 12;
    b.vboData[o + 7] = mat;
    b.vboData[o + 8] = r;
    b.vboData[o + 9] = g;
    b.vboData[o + 10] = bl;
    b.vboDirty = true;
  }
  if (isHot && b.hotVoxels.length < 180) {
    b.hotVoxels.push({ key: k, v, t: 3.6 + Math.random() * 1.4, maxT: 4.5 });
  }
}

export function createDestructibleBuildingSystem(buildings = []) {
  return {
    buildings,
    fallingSections: [], // kept empty for legacy compat
    shadowBuf: new Uint8Array(256 * 256),
    shadowDirty: true,
  };
}

export function disposeDestructibleBuildings(sys, renderer) {
  if (!sys || !renderer) return;
  for (let i = 0; i < sys.buildings.length; i++) {
    renderer.disposeVoxelMesh(sys.buildings[i].mesh);
  }
}

// ======================== TIGHT ORDERED MANHATTAN / TOKYO CITY BLOCKS ========================
export function buildMetropolisDestructibles(renderer) {
  const blds = [];
  let seed = 100;
  const addB = (x, y, halfX, halfY, hVox, style) => {
    blds.push(_createDynamicBuilding(renderer, { x, y, halfX, halfY, hVox, style, seed: seed++ }));
  };

  // Avenues: E-W & N-S at 416 (hw 38), 768 (hw 56), 1120 (hw 38)
  // Buildings hug sidewalks tightly shoulder-to-shoulder (3-5u fire alleys between neighbors)!
  // Elevated highway runs E-W at y=416 (x:200..1120) and N-S at x=1120 (y:416..1100) — completely clear!
  // Fountain Pocket Park sits at x:492..674, y:492..674.

  // --- Block NW (x: 185..358, y: 185..358) ---
  addB(218, 224, 14, 13, 28, 'glass');
  addB(280, 224, 14, 13, 22, 'terracotta');
  addB(334, 224, 11, 13, 18, 'tokyo_comm');
  addB(218, 294, 14, 14, 20, 'emerald_corp');
  addB(280, 294, 14, 14, 15, 'corner_shop');
  addB(334, 294, 11, 14, 12, 'tokyo_comm');

  // --- Block N-Center (x: 474..692, y: 185..358) ---
  addB(506, 222, 13, 13, 26, 'emerald_corp');
  addB(564, 222, 13, 13, 30, 'glass');
  addB(622, 222, 13, 13, 24, 'terracotta');
  addB(672, 222, 10, 13, 18, 'tokyo_comm');
  addB(506, 298, 13, 12, 16, 'tokyo_comm');
  addB(564, 298, 13, 12, 22, 'terracotta');
  addB(622, 298, 13, 12, 19, 'glass');
  addB(672, 298, 10, 12, 14, 'corner_shop');

  // --- Block N-East (x: 844..1062, y: 185..358) ---
  addB(876, 224, 13, 13, 24, 'terracotta');
  addB(934, 224, 13, 13, 30, 'glass');
  addB(992, 224, 13, 13, 26, 'emerald_corp');
  addB(1042, 224, 10, 13, 17, 'tokyo_comm');
  addB(876, 298, 13, 12, 15, 'corner_shop');
  addB(934, 298, 13, 12, 21, 'tokyo_comm');
  addB(992, 298, 13, 12, 24, 'glass');
  addB(1042, 298, 10, 12, 18, 'terracotta');

  // --- Block Far NE (x: 1178..1360, y: 185..358) ---
  addB(1214, 224, 14, 13, 26, 'glass');
  addB(1278, 224, 14, 13, 22, 'terracotta');
  addB(1334, 224, 11, 13, 28, 'emerald_corp');
  addB(1214, 298, 14, 12, 18, 'tokyo_comm');
  addB(1278, 298, 14, 12, 14, 'corner_shop');
  addB(1334, 298, 11, 12, 20, 'glass');

  // --- Block West-Mid (x: 185..358, y: 474..692) ---
  addB(218, 514, 14, 14, 22, 'terracotta');
  addB(280, 514, 14, 14, 19, 'tokyo_comm');
  addB(334, 514, 11, 14, 14, 'corner_shop');
  addB(218, 636, 14, 14, 24, 'glass');
  addB(280, 636, 14, 14, 18, 'emerald_corp');
  addB(334, 636, 11, 14, 13, 'tokyo_comm');

  // --- Block Inner-NE (x: 844..1062, y: 474..692; tight Manhattan corner right across from park!) ---
  addB(876, 512, 13, 13, 22, 'emerald_corp');
  addB(934, 512, 13, 13, 26, 'glass');
  addB(992, 512, 13, 13, 20, 'terracotta');
  addB(1042, 512, 10, 13, 15, 'tokyo_comm');
  addB(876, 636, 13, 13, 16, 'tokyo_comm');
  addB(934, 636, 13, 13, 18, 'terracotta');
  addB(992, 636, 13, 13, 22, 'glass');
  addB(1042, 636, 10, 13, 12, 'corner_shop');

  // --- Block East-Mid (x: 1178..1360, y: 474..692) ---
  addB(1214, 514, 14, 14, 24, 'glass');
  addB(1278, 514, 14, 14, 20, 'terracotta');
  addB(1334, 514, 11, 14, 17, 'tokyo_comm');
  addB(1214, 636, 14, 14, 19, 'emerald_corp');
  addB(1278, 636, 14, 14, 22, 'glass');
  addB(1334, 636, 11, 14, 14, 'corner_shop');

  // --- Block Inner-SW (x: 474..692, y: 844..1062) ---
  addB(506, 892, 13, 13, 19, 'terracotta');
  addB(564, 892, 13, 13, 22, 'glass');
  addB(622, 892, 13, 13, 16, 'tokyo_comm');
  addB(672, 892, 10, 13, 13, 'corner_shop');
  addB(506, 1018, 13, 13, 20, 'emerald_corp');
  addB(564, 1018, 13, 13, 16, 'tokyo_comm');
  addB(622, 1018, 13, 13, 23, 'terracotta');
  addB(672, 1018, 10, 13, 15, 'glass');

  // --- Block Inner-SE (x: 844..1062, y: 844..1062) ---
  addB(876, 892, 13, 13, 17, 'tokyo_comm');
  addB(934, 892, 13, 13, 24, 'glass');
  addB(992, 892, 13, 13, 19, 'terracotta');
  addB(1042, 892, 10, 13, 14, 'corner_shop');
  addB(876, 1018, 13, 13, 21, 'terracotta');
  addB(934, 1018, 13, 13, 15, 'corner_shop');
  addB(992, 1018, 13, 13, 22, 'emerald_corp');
  addB(1042, 1018, 10, 13, 18, 'glass');

  // --- Block South Bayfront Row (y: 1218, hugging seawall promenade!) ---
  addB(236, 1218, 13, 11, 14, 'corner_shop');
  addB(304, 1218, 13, 11, 16, 'tokyo_comm');
  addB(520, 1218, 13, 11, 16, 'terracotta');
  addB(584, 1218, 13, 11, 14, 'glass');
  addB(648, 1218, 12, 11, 12, 'corner_shop');
  addB(912, 1218, 13, 11, 15, 'glass');
  addB(978, 1218, 13, 11, 12, 'tokyo_comm');
  addB(1040, 1218, 11, 11, 14, 'corner_shop');

  return blds;
}

// Complete continuous L-shaped Elevated Highway with West On-Ramp, 90° Curved Turn, Sign Gantries & South Off-Ramp!
export function buildMetropolisStaticScenery(meshes) {
  const list = [];
  const addBackdrop = (mesh, x, y, yaw = 0) => {
    list.push({ mesh, x, y, z: 0, rot: buildRot3(yaw), colliders: [] });
  };

  // Outer Horizon Skyline Ring (North & far E/W)
  const bMeshes = [meshes.metroBackdropA, meshes.metroBackdropB, meshes.metroBackdropC];
  for (let i = 0; i < 16; i++) {
    addBackdrop(bMeshes[i % 3], 95 + i * 90, 52 + ((i % 2) * 28), (i % 2) * 0.06 - 0.03);
  }
  for (let i = 0; i < 12; i++) {
    const by = 180 + i * 96;
    addBackdrop(bMeshes[(i + 1) % 3], 64 + ((i % 2) * 28), by, 0);
    addBackdrop(bMeshes[(i + 2) % 3], 1472 - ((i % 2) * 28), by, 0);
  }

  // === CONTINUOUS L-SHAPED ELEVATED HIGHWAY (y = 416 E-W, curved 90° turn, x = 1120 N-S) ===
  // 1) West smooth On-Ramp: x = 200 (z=0) -> x = 310 (z=18)
  list.push({
    mesh: meshes.hwRampEW, x: 255, y: 416, z: 0, rot: IDENTITY_ROT,
    colliders: [],
    ramp: { axis: 'x', x0: 200, x1: 310, y0: 401, y1: 431, z0: 0, z1: 18 },
  });
  // 2) Continuous E-W Elevated Viaduct spans (x = 310..1060 at y = 416, deck z = 18)
  for (const cx of [370, 490, 610, 730, 850, 970]) {
    list.push({
      mesh: meshes.hwStraightEW, x: cx, y: 416, z: 0, rot: IDENTITY_ROT,
      colliders: [{ x0: cx - 60, x1: cx + 60, y0: 401, y1: 431, z0: 15, z1: 18 }],
    });
  }
  // Short connector to curved turn
  list.push({
    mesh: meshes.hwStraightEW, x: 1030, y: 416, z: 0, rot: IDENTITY_ROT,
    colliders: [{ x0: 1000, x1: 1060, y0: 401, y1: 431, z0: 15, z1: 18 }],
  });
  // Overhead green highway route sign gantries!
  if (meshes.hwSignGantry) {
    list.push({ mesh: meshes.hwSignGantry, x: 540, y: 416, z: 0, rot: IDENTITY_ROT, colliders: [] });
    list.push({ mesh: meshes.hwSignGantry, x: 860, y: 416, z: 0, rot: IDENTITY_ROT, colliders: [] });
  }
  // 3) Smooth 90° Curved Elevated Turn connecting (1060, 416) -> (1120, 476)
  list.push({
    mesh: meshes.hwTurnNE, x: 1120, y: 416, z: 0, rot: IDENTITY_ROT,
    colliders: [{ x0: 1060, x1: 1135, y0: 401, y1: 476, z0: 15, z1: 18 }],
  });
  // 4) Continuous N-S Elevated Viaduct spans (y = 476..990 at x = 1120, deck z = 18)
  for (const cy of [536, 656, 776, 896, 956]) {
    list.push({
      mesh: meshes.hwStraightNS, x: 1120, y: cy, z: 0, rot: IDENTITY_ROT,
      colliders: [{ x0: 1105, x1: 1135, y0: cy - 60, y1: cy + 60, z0: 15, z1: 18 }],
    });
  }
  // 5) South smooth Off-Ramp: y = 990 (z=18) -> y = 1100 (z=0)
  list.push({
    mesh: meshes.hwRampNS, x: 1120, y: 1045, z: 0, rot: IDENTITY_ROT,
    colliders: [],
    ramp: { axis: 'y', x0: 1105, x1: 1135, y0: 990, y1: 1100, z0: 18, z1: 0 },
  });

  // Slim modern 18m streetlamps along grand boulevards & bayfront promenade
  const addLamp = (x, y, yaw = 0) => list.push({
    mesh: meshes.metroLamp, x, y, z: 0, rot: buildRot3(yaw), colliders: [],
    lampLight: { x, y, z: 11, intensity: 0.42 },
  });
  for (const x of [480, 620, 700, 836, 920, 1056]) {
    addLamp(x, 702, 0);
    addLamp(x, 834, Math.PI);
  }
  for (const y of [520, 640, 920, 1040]) {
    addLamp(702, y, -Math.PI * 0.5);
    addLamp(834, y, Math.PI * 0.5);
  }
  for (const x of [240, 420, 600, 768, 940, 1120]) {
    addLamp(x, 1280, Math.PI);
  }

  // True-scale 3D boulevard trees lining grand avenues & fountain pocket park
  if (meshes.metroTree) {
    const addTree = (x, y, yaw = 0) => list.push({
      mesh: meshes.metroTree, x, y, z: 0, rot: buildRot3(yaw), colliders: [],
      shadow: { x, y, z: 9, radius: 11 },
    });
    for (const x of [512, 576, 650, 886, 960, 1024]) {
      addTree(x, 696, x * 0.13);
      addTree(x, 840, x * 0.21);
    }
    for (const y of [512, 608, 928, 1024]) {
      addTree(696, y, y * 0.17);
      addTree(840, y, y * 0.29);
    }
    for (const [px, py] of [[516, 516], [650, 516], [516, 650], [650, 650]]) {
      addTree(px, py, (px + py) * 0.05);
    }
  }
  return list;
}

// Sparse destructible ruin buildings for Heliopolis Ruins (now full per-voxel carvable!)
export function buildRuinsDestructibles(renderer) {
  const coords = [
    [540, 520, 12, 10, 16],
    [996, 518, 12, 10, 13],
    [536, 1016, 12, 10, 13],
    [1002, 1018, 12, 10, 16],
    [258, 252, 12, 10, 13],
    [1278, 256, 12, 10, 16],
    [260, 1278, 12, 10, 16],
    [1276, 1280, 12, 10, 13],
  ];
  return coords.map(([x, y, hx, hy, hv], i) => _createDynamicBuilding(renderer, {
    x, y, halfX: hx, halfY: hy, hVox: hv, style: 'ruin', seed: 900 + i,
  }));
}

// Onogoro Island Destructible Orb Naval Base (extended across full upper zone — 26 destructibles!)
export function buildOnogoroDestructibles(renderer) {
  const list = [];
  let s = 1200;
  const add = (x, y, hx, hy, hv, style) => list.push(_createDynamicBuilding(renderer, {
    x, y, halfX: hx, halfY: hy, hVox: hv, style, seed: s++,
  }));
  // 1) Far-North Upper Row (replacing former grass strip!)
  add(175, 155, 12, 10, 15, 'orb_command');
  add(345, 160, 15, 10, 9, 'orb_hangar');
  add(540, 155, 12, 10, 15, 'orb_command');
  add(768, 145, 15, 10, 9, 'orb_hangar');
  add(996, 155, 12, 10, 15, 'orb_command');
  add(1191, 160, 15, 10, 9, 'orb_hangar');
  add(1361, 155, 12, 10, 15, 'orb_command');
  // 2) Upper-Mid Command & Flank Row (south of y=245..305 east-west connector avenue)
  add(165, 340, 9, 7, 7, 'orb_bunker');
  add(305, 335, 12, 10, 15, 'orb_command');
  add(615, 335, 12, 10, 13, 'orb_command');
  add(768, 330, 9, 7, 7, 'orb_bunker');
  add(921, 335, 12, 10, 13, 'orb_command');
  add(1231, 335, 12, 10, 15, 'orb_command');
  add(1371, 340, 9, 7, 7, 'orb_bunker');
  // 3) Mid-South MS Hangar Line (keeps central lane x=768, spawn y=560 & enemy spawns clear!)
  add(235, 455, 15, 10, 9, 'orb_hangar');
  add(455, 455, 15, 10, 9, 'orb_hangar');
  add(625, 435, 15, 10, 9, 'orb_hangar');
  add(911, 435, 15, 10, 9, 'orb_hangar');
  add(1081, 455, 15, 10, 9, 'orb_hangar');
  add(1301, 455, 15, 10, 9, 'orb_hangar');
  // 4) Waterfront Command, Seawall & Jetty Bunkers
  add(350, 585, 12, 10, 12, 'orb_command');
  add(1186, 585, 12, 10, 12, 'orb_command');
  add(620, 628, 9, 7, 7, 'orb_bunker');
  add(916, 628, 9, 7, 7, 'orb_bunker');
  add(320, 905, 9, 7, 7, 'orb_bunker');
  add(1216, 905, 9, 7, 7, 'orb_bunker');
  return list;
}

// ======================== REAL-TIME 256x256 R8 DIAGONAL SHADOW MAP ========================
export function rebuildBuildingShadowMap(sys, staticScenery, sunDir, renderer) {
  if (!sys || !renderer) return;
  const N = 256;
  const buf = sys.shadowBuf || (sys.shadowBuf = new Uint8Array(N * N));
  buf.fill(0);
  const sz = Math.max(0.28, sunDir[2]);
  const sx = -sunDir[0] / sz;
  const sy = -sunDir[1] / sz;
  const toPx = N / WORLD_W;

  const stampExtruded = (x0, x1, y0, y1, h, val = 235) => {
    const steps = clamp(Math.ceil(h / 10), 2, 14);
    for (let s = 1; s <= steps; s++) {
      const f = (s / steps) * h;
      const px0 = clamp(Math.floor((x0 + sx * f) * toPx), 0, N - 1);
      const px1 = clamp(Math.ceil((x1 + sx * f) * toPx), 0, N - 1);
      const py0 = clamp(Math.floor((y0 + sy * f) * toPx), 0, N - 1);
      const py1 = clamp(Math.ceil((y1 + sy * f) * toPx), 0, N - 1);
      for (let py = py0; py <= py1; py++) {
        const row = py * N;
        for (let px = px0; px <= px1; px++) {
          if (buf[row + px] < val) buf[row + px] = val;
        }
      }
    }
  };

  for (let i = 0; i < sys.buildings.length; i++) {
    const b = sys.buildings[i];
    if (b.collapsed) continue;
    stampExtruded(b.x0, b.x1, b.y0, b.y1, Math.min(b.topAliveZ, 78), 240);
  }
  if (staticScenery) {
    for (let i = 0; i < staticScenery.length; i++) {
      const sb = staticScenery[i];
      if (!sb.colliders) continue;
      for (let k = 0; k < sb.colliders.length; k++) {
        const c = sb.colliders[k];
        if (c.z1 >= 14) stampExtruded(c.x0, c.x1, c.y0, c.y1, c.z1, 180);
      }
    }
  }
  renderer.updateBuildingShadowMap(buf);
  sys.shadowDirty = false;
}

// ======================== COLLISION, FLOOR HEIGHT & EXACT VOXEL HIT ========================
export function getDestructibleFootprints(buildings) {
  const out = [];
  if (!buildings) return out;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    out.push({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, z0: 0, z1: 12 });
  }
  return out;
}

export function getDestructibleBuildingFloorZ(buildings, x, y, currentZ, baseFloor = 0) {
  if (!buildings) return baseFloor;
  let floorZ = baseFloor;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (x < b.x0 - 4 || x > b.x1 + 4 || y < b.y0 - 4 || y > b.y1 + 4) continue;
    if (b.collapsed) {
      if (currentZ >= b.rubbleH - 6) floorZ = Math.max(floorZ, b.rubbleH);
      continue;
    }
    if (currentZ >= b.topAliveZ - 6) {
      floorZ = Math.max(floorZ, b.topAliveZ);
    }
  }
  return floorZ;
}

export function resolveDestructibleBuildingCollisions(buildings, ent, radius) {
  if (!buildings) return;
  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.collapsed) continue;
      if (ent.z >= b.topAliveZ - 4) continue;
      if (ent.x + radius < b.x0 || ent.x - radius > b.x1 || ent.y + radius < b.y0 || ent.y - radius > b.y1) continue;
      const cx = clamp(ent.x, b.x0, b.x1);
      const cy = clamp(ent.y, b.y0, b.y1);
      const dx = ent.x - cx, dy = ent.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 === 0) {
        const dl = ent.x - b.x0, dr = b.x1 - ent.x, dt = ent.y - b.y0, db = b.y1 - ent.y;
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) ent.x = b.x0 - radius;
        else if (m === dr) ent.x = b.x1 + radius;
        else if (m === dt) ent.y = b.y0 - radius;
        else ent.y = b.y1 + radius;
      } else if (d2 < radius * radius) {
        const d = Math.sqrt(d2);
        const push = radius - d;
        ent.x += (dx / d) * push;
        ent.y += (dy / d) * push;
      }
    }
  }
}

// TRUE PER-VOXEL HIT TEST: bullets & beams fly cleanly THROUGH carved holes & beam tunnels!
export function hitDestructibleBuilding(buildings, x, y, z) {
  if (!buildings) return null;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (b.collapsed) continue;
    if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1 || z < 0 || z > b.topAliveZ + 2) continue;
    const lx = Math.round((x - b.x) / VOX_SCALE);
    const ly = Math.round((y - b.y) / VOX_SCALE);
    const lz = Math.round(z / VOX_SCALE);
    if (b.voxelMap.has(_vKey(lx, ly, lz))) {
      return { building: b, lx, ly, lz };
    }
  }
  return null;
}

// ======================== VFX BURSTS ========================
function _spawnDebrisBurst(cb, x, y, z, count, isBeam = false, big = false) {
  if (!cb?.addParticle) return;
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = (big ? 45 : 22) + Math.random() * (big ? 110 : 65);
    if (isBeam && Math.random() < 0.62) {
      cb.addParticle({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 10,
        z: z + Math.random() * 6,
        vx: Math.cos(ang) * spd * 1.15,
        vy: Math.sin(ang) * spd * 1.15,
        vz: 30 + Math.random() * 75,
        gravity: 210,
        size: 3.0 + Math.random() * 2.8,
        sprite: 18, age: 0, life: 0.35 + Math.random() * 0.25,
        r: 1.0, g: 0.58 + Math.random() * 0.34, b: 0.14, alpha: 0.96, emissive: true,
      });
    } else {
      const shade = 0.28 + Math.random() * 0.38;
      cb.addParticle({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        z: z + Math.random() * 8,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz: 42 + Math.random() * (big ? 120 : 75),
        gravity: 260, bounce: 0.32,
        rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 14,
        size: (big ? 6.5 : 4.2) + Math.random() * (big ? 5.0 : 3.0),
        sprite: 23, age: 0, life: (big ? 0.92 : 0.60) + Math.random() * 0.35,
        r: shade, g: shade * 0.98, b: shade * 0.95, alpha: 0.96,
      });
    }
  }
}

function _spawnSmokeCloud(cb, x, y, z, count, scale = 1.0, dark = true) {
  if (!cb?.addParticle) return;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (12 + Math.random() * 34) * scale;
    const v = dark ? (0.28 + Math.random() * 0.14) : (0.72 + Math.random() * 0.16);
    cb.addParticle({
      x: x + (Math.random() - 0.5) * 18 * scale,
      y: y + (Math.random() - 0.5) * 18 * scale,
      z: z + Math.random() * 6,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: (24 + Math.random() * 36) * scale,
      size: (11 + Math.random() * 9) * scale, growRate: 15 * scale,
      sprite: 8, animStart: 8, animFrames: 8, age: 0, life: 0.85 + Math.random() * 0.55,
      r: v, g: v * 0.97, b: v * 0.94, alpha: 0.78,
    });
  }
}

function _spawnImpactRingAndDust(cb, x, y, z, big = true) {
  if (!cb?.addParticle) return;
  cb.addParticle({
    x, y, z: Math.max(2, z), vx: 0, vy: 0, vz: 0,
    size: big ? 28 : 16, scaleY: 0.62, growRate: big ? 150 : 95,
    sprite: 20, age: 0, life: big ? 0.30 : 0.22,
    r: 1.0, g: 0.94, b: 0.84, alpha: 0.85, emissive: true,
  });
  for (let i = 0; i < (big ? 6 : 3); i++) {
    const a = Math.random() * Math.PI * 2;
    const d = 10 + Math.random() * (big ? 26 : 12);
    cb.addParticle({
      x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: Math.max(2, z),
      vx: Math.cos(a) * (25 + Math.random() * 30), vy: Math.sin(a) * (25 + Math.random() * 30), vz: 16 + Math.random() * 22,
      size: big ? 18 : 11, growRate: 20,
      sprite: 28, animStart: 28, animFrames: 4, age: 0, life: 0.48 + Math.random() * 0.22,
      r: 0.88, g: 0.86, b: 0.82, alpha: 0.85,
    });
  }
}

// ======================== TRUE PER-VOXEL CARVING (PIERCING, CRATERS, MOLTEN SLAG) ========================
export function carveBuildingImpact(sys, building, hitX, hitY, hitZ, dirX, dirY, dirZ, dmg = 80, kind = 'kinetic', cb = null) {
  if (!sys || !building || building.collapsed) return false;
  const isBeam = kind === 'beam';
  const isExpl = kind === 'explosive';
  const isMelee = kind === 'melee';
  building.hitFlash = Math.min(0.65, building.hitFlash + 0.35);

  // Normalize ray direction
  const dl = Math.hypot(dirX, dirY, dirZ) || 1;
  const dx = dirX / dl, dy = dirY / dl, dz = (dirZ || 0) / dl;

  const affectedFloors = new Set();
  let carvedCount = 0;

  if (isBeam) {
    // True 3D Beam Piercing Tunnel! Heavy beams drill deep right through walls & interior floors!
    const radVox = clamp((3.2 + dmg * 0.012) / VOX_SCALE, 1.35, 3.0);
    const maxDist = clamp(18 + dmg * 0.08, 18, 42);
    const ri = Math.ceil(radVox + 1.4);
    for (let s = 0; s <= maxDist; s += 2.2) {
      const wx = hitX + dx * s, wy = hitY + dy * s, wz = hitZ + dz * s;
      const cx = (wx - building.x) / VOX_SCALE;
      const cy = (wy - building.y) / VOX_SCALE;
      const cz = wz / VOX_SCALE;
      for (let z = Math.floor(cz - ri); z <= Math.ceil(cz + ri); z++) {
        if (z < 1) continue;
        for (let y = Math.floor(cy - ri); y <= Math.ceil(cy + ri); y++) {
          for (let x = Math.floor(cx - ri); x <= Math.ceil(cx + ri); x++) {
            const dist = Math.hypot(x - cx, y - cy, z - cz);
            const k = _vKey(x, y, z);
            if (!building.voxelMap.has(k)) continue;
            if (dist <= radVox) {
              if (_removeVoxel(building, k)) { carvedCount++; affectedFloors.add(z); }
            } else if (dist <= radVox + 1.35) {
              _paintVoxelRim(building, k, 1.55, 0.52 + Math.random() * 0.25, 0.14, MAT.EMISSIVE_AMBER, true);
            }
          }
        }
      }
    }
    _spawnDebrisBurst(cb, hitX, hitY, hitZ, Math.min(10, 4 + carvedCount), true, false);
    cb?.addFlashLight?.(hitX, hitY, hitZ, 1.0, 0.55, 0.16, 52, 1.45, 0.16);
  } else {
    // Jagged spherical blast crater (explosives carve huge cavities exposing interior floors & steel!)
    const rawR = isExpl ? clamp(7.5 + dmg * 0.028, 8.0, 14.5) : (isMelee ? 6.5 : 4.5);
    const radVox = rawR / VOX_SCALE;
    const ri = Math.ceil(radVox + 1.2);
    const cx = (hitX - building.x) / VOX_SCALE;
    const cy = (hitY - building.y) / VOX_SCALE;
    const cz = hitZ / VOX_SCALE;
    for (let z = Math.floor(cz - ri); z <= Math.ceil(cz + ri); z++) {
      if (z < 1) continue;
      for (let y = Math.floor(cy - ri); y <= Math.ceil(cy + ri); y++) {
        for (let x = Math.floor(cx - ri); x <= Math.ceil(cx + ri); x++) {
          const jitter = (Math.sin(x * 3.1 + y * 5.7 + z * 2.3) * 0.28);
          const dist = Math.hypot(x - cx, y - cy, z - cz) + jitter;
          const k = _vKey(x, y, z);
          if (!building.voxelMap.has(k)) continue;
          if (dist <= radVox) {
            if (_removeVoxel(building, k)) { carvedCount++; affectedFloors.add(z); }
          } else if (dist <= radVox + 1.25) {
            if (isMelee) _paintVoxelRim(building, k, 1.45, 0.58, 0.18, MAT.EMISSIVE_AMBER, true);
            else _paintVoxelRim(building, k, 0.16, 0.15, 0.14, MAT.CONCRETE, false);
          }
        }
      }
    }
    _spawnDebrisBurst(cb, hitX, hitY, hitZ, isExpl ? 12 : 6, isMelee, isExpl);
    if (isExpl) {
      _spawnSmokeCloud(cb, hitX, hitY, hitZ, 4, 1.0, true);
      cb?.addShake?.(4.5);
      if (building.smokeVents.length < 6) {
        building.smokeVents.push({ x: hitX, y: hitY, z: hitZ, life: 12.0, cd: 0.2 });
      }
    }
  }

  // Re-check structural load-bearing integrity -> trigger realistic DOWNWARD IMPLOSION if <32% remains!
  if (carvedCount > 0 && !building.collapsing) {
    for (const z of affectedFloors) {
      if (z >= building.maxZ - 2) continue;
      const initN = building.floorInit.get(z) || 1;
      const aliveN = building.floorAlive.get(z) || 0;
      if (aliveN / initN < 0.42) {
        building.collapsing = {
          failZ: z,
          curZ: z,
          timer: 0,
          smokeCd: 0.04,
          hitEntities: new Set(),
          hitPlayer: false,
        };
        cb?.sfxCollapse?.();
        cb?.spawnMetalSlugExplosion?.(building.x, building.y, z * VOX_SCALE + 6, true);
        _spawnImpactRingAndDust(cb, building.x, building.y, z * VOX_SCALE + 4, true);
        cb?.addShake?.(9.5);
        break;
      }
    }
  }
  return carvedCount > 0;
}

// Legacy-compatible wrapper for existing callers
export function damageBuildingTier(sys, building, _tier, rawDmg, hitX, hitY, hitZ, dirX, dirY, kind = 'kinetic', cb = null) {
  return carveBuildingImpact(sys, building, hitX, hitY, hitZ, dirX, dirY, 0, rawDmg, kind, cb);
}

export function splashDestructibleBuildings(sys, x, y, z, radius, dmg, kind = 'explosive', cb = null) {
  if (!sys?.buildings) return;
  for (let i = 0; i < sys.buildings.length; i++) {
    const b = sys.buildings[i];
    if (b.collapsed) continue;
    const cx = clamp(x, b.x0, b.x1), cy = clamp(y, b.y0, b.y1);
    const dxy = Math.hypot(x - cx, y - cy);
    if (dxy > radius) continue;
    const cz = clamp(z, 2, b.topAliveZ);
    if (Math.hypot(dxy, z - cz) <= radius) {
      carveBuildingImpact(sys, b, cx, cy, cz, b.x - x, b.y - y, 0, dmg * (1 - (dxy / (radius + 1)) * 0.4), kind, cb);
    }
  }
}

// ======================== UPDATE COOLING SLAG, SMOKE & IMPLOSIVE COLLAPSE ========================
export function updateDestructibleBuildings(sys, dt, mech, destructibles, cb = null) {
  if (!sys) return;
  for (let i = 0; i < sys.buildings.length; i++) {
    const b = sys.buildings[i];
    if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 5.0);

    // 1) Cool incandescent molten beam slag back into soot-charred concrete
    if (b.hotVoxels.length > 0) {
      for (let h = b.hotVoxels.length - 1; h >= 0; h--) {
        const hv = b.hotVoxels[h];
        hv.t -= dt;
        const slot = b.exposedIdxMap.get(hv.key);
        if (!b.voxelMap.has(hv.key) || slot === undefined) {
          b.hotVoxels.splice(h, 1);
          continue;
        }
        const f = clamp(hv.t / hv.maxT, 0, 1);
        const o = slot * 12;
        if (f <= 0) {
          hv.v.mat = MAT.CONCRETE;
          hv.v.r = 0.18; hv.v.g = 0.17; hv.v.b = 0.16;
          b.vboData[o + 7] = MAT.CONCRETE;
          b.vboData[o + 8] = 0.18; b.vboData[o + 9] = 0.17; b.vboData[o + 10] = 0.16;
          b.hotVoxels.splice(h, 1);
        } else {
          const r = 0.18 + f * 1.35;
          const g = 0.17 + Math.pow(f, 1.8) * 0.65;
          const bl = 0.16 + Math.pow(f, 3.0) * 0.15;
          b.vboData[o + 8] = r; b.vboData[o + 9] = g; b.vboData[o + 10] = bl;
        }
        b.vboDirty = true;
      }
    }

    // 2) Persistent rising smoke vents from blast craters
    for (let s = b.smokeVents.length - 1; s >= 0; s--) {
      const sv = b.smokeVents[s];
      sv.life -= dt;
      if (sv.life <= 0) { b.smokeVents.splice(s, 1); continue; }
      sv.cd -= dt;
      if (sv.cd <= 0) {
        sv.cd = 0.28 + Math.random() * 0.24;
        _spawnSmokeCloud(cb, sv.x, sv.y, sv.z, 1, 0.72, true);
      }
    }

    // 3) Realistic downward pancake/shear implosive collapse!
    if (b.collapsing) {
      const col = b.collapsing;
      col.timer += dt;
      col.smokeCd -= dt;
      if (col.smokeCd <= 0) {
        col.smokeCd = 0.08;
        _spawnSmokeCloud(cb, b.x, b.y, Math.max(4, col.curZ * VOX_SCALE), 3, 1.35, false);
        _spawnDebrisBurst(cb, b.x, b.y, Math.max(4, col.curZ * VOX_SCALE), 5, false, true);
      }
      // Collapse floors downward steadily (~14 voxel-layers per second)
      const targetZ = Math.floor(Math.max(2, col.failZ + Math.max(0, b.maxZ - col.failZ) * (1 - col.timer * 1.15)));
      const keysToKill = [];
      for (const v of b.voxelMap.values()) {
        if (v.z >= targetZ && v.z >= 3) keysToKill.push(_vKey(v.x, v.y, v.z));
      }
      for (let k = 0; k < keysToKill.length; k++) _removeVoxel(b, keysToKill[k]);
      col.curZ = targetZ;
      b.topAliveZ = Math.max(b.rubbleH, targetZ * VOX_SCALE);

      // Crush nearby MS caught under falling concrete pancake!
      const crushR = Math.max(b.halfX, b.halfY) + 18;
      if (destructibles) {
        for (let k = 0; k < destructibles.length; k++) {
          const t = destructibles[k];
          if (!t.isEnemy || t.hp <= 0 || col.hitEntities.has(t.id)) continue;
          if (Math.hypot(t.x - b.x, t.y - b.y) < crushR && (t.z || 0) < b.topAliveZ + 12) {
            col.hitEntities.add(t.id);
            cb?.damageTarget?.(t, 220, t.x, t.y, (t.z || 0) + 12, 180, Math.atan2(t.y - b.y, t.x - b.x), 'heavy');
            cb?.addFloatingText?.(t.x, t.y, (t.z || 0) + 28, 'CRUSH!', '#ff9638', 1.25, 0.85);
          }
        }
      }
      if (mech && !col.hitPlayer && Math.hypot(mech.x - b.x, mech.y - b.y) < crushR && (mech.z || 0) < b.topAliveZ + 10) {
        col.hitPlayer = true;
        cb?.damagePlayer?.(40, b.x, b.y, (mech.z || 0) + 12);
        const ang = Math.atan2(mech.y - b.y, mech.x - b.x);
        mech.vx = (mech.vx || 0) + Math.cos(ang) * 190;
        mech.vy = (mech.vy || 0) + Math.sin(ang) * 190;
        cb?.addShake?.(11);
        cb?.addFloatingText?.(mech.x, mech.y, (mech.z || 0) + 34, 'COLLAPSE!', '#ff4e38', 1.35, 0.95);
      }

      if (targetZ <= 2 || col.timer > 1.3) {
        b.collapsing = null;
        b.collapsed = true;
        b.topAliveZ = b.rubbleH;
        b.shadowDirty = true;
        sys.shadowDirty = true;
        _spawnImpactRingAndDust(cb, b.x, b.y, 6, true);
        _spawnSmokeCloud(cb, b.x, b.y, 8, 8, 1.6, false);
        cb?.addScorch?.(b.x, b.y, 44, 0.82);
        cb?.addShake?.(12.5);
        cb?.sfxCollapse?.();
        cb?.spawnMetalSlugExplosion?.(b.x, b.y, 10, true);
        cb?.onBuildingCollapsed?.(b);
      }
    }

    // 4) Flush dynamic VBO to GPU once per frame if dirty!
    if (b.vboDirty && cb?.updateDynamicVoxelMesh) {
      cb.updateDynamicVoxelMesh(b.mesh, b.vboData, b.vboCount);
      b.vboDirty = false;
    }
  }
}

// ======================== RENDER DRAW LIST BUILDER ========================
export function pushDestructibleBuildingDraws(sys, voxelDraws, _shadows, lights, camX, camY, cullX, cullY, mech) {
  if (!sys) return;
  let extraLights = 0;
  for (let i = 0; i < sys.buildings.length; i++) {
    const b = sys.buildings[i];
    if (b.mesh.count === 0) continue;
    if (Math.abs(b.x - camX) > cullX + 36 || Math.abs(b.y - camY) > cullY + 36) continue;
    const occCut = (!b.collapsed && mech && b.y > mech.y + 8 && b.topAliveZ > (mech.z || 0) + 24 && Math.abs(b.x - mech.x) < b.halfX + 46) ? 1.0 : 0.0;
    voxelDraws.push({
      mesh: b.mesh,
      x: b.x, y: b.y, z: 0,
      rot: b.rot,
      hitFlash: b.hitFlash,
      damageFx: [0, 0, 0, occCut],
    });
    if (b.hotVoxels.length > 0 && extraLights < 4) {
      extraLights++;
      const hv = b.hotVoxels[0].v;
      lights.push({ x: b.x + hv.x * VOX_SCALE, y: b.y + hv.y * VOX_SCALE, z: hv.z * VOX_SCALE, r: 1.0, g: 0.48, b: 0.14, radius: 68, intensity: 0.9 });
    }
  }
}
