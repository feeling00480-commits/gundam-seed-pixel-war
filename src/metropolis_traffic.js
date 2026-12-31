// Live Fleeing Micro-Traffic System (48 tiny 18m-scale vehicles across avenues & elevated highway!)
//   - NYC yellow taxis, sedans, vans, city buses & flashing police cars
//   - Normal cruising along avenues AND smooth elevated highway ramps + 90° curve!
//   - Panic fleeing: swerves away at high speed when MS, explosions, or collapsing buildings are nearby!
//   - Destructible: crushed underfoot or blown up by weapons/collapses -> respawns cleanly at map border

import { WORLD_W, WORLD_H, buildRot3, clamp } from './math.js';

const VEH_KEYS = ['vehTaxi', 'vehSedanA', 'vehSedanB', 'vehVan', 'vehBus', 'vehPolice'];

// Elevated highway centerline path sample: West ramp (200,416,z=0) -> E-W deck -> 90° turn -> N-S deck -> South ramp (1120,1100,z=0)
const HW_PTS = [];
for (let x = 200; x <= 1060; x += 28) {
  const z = x < 310 ? ((x - 200) / 110) * 18 : 18;
  HW_PTS.push({ x, y: 416, z });
}
for (let a = 10; a <= 80; a += 14) {
  const rad = (-90 + a) * (Math.PI / 180);
  HW_PTS.push({ x: 1060 + Math.cos(rad) * 60, y: 476 + Math.sin(rad) * 60, z: 18 });
}
for (let y = 476; y <= 1100; y += 28) {
  const z = y > 990 ? ((1100 - y) / 110) * 18 : 18;
  HW_PTS.push({ x: 1120, y, z });
}

export function createMetropolisTraffic(vehicleMeshes, count = 48) {
  const cars = [];
  const ewLanes = [416 - 16, 416 + 16, 768 - 22, 768 + 22, 1120 - 16, 1120 + 16];
  const nsLanes = [416 - 16, 416 + 16, 768 - 22, 768 + 22, 1120 - 16, 1120 + 16];

  for (let i = 0; i < count; i++) {
    const key = VEH_KEYS[i % VEH_KEYS.length];
    const mesh = vehicleMeshes[key];
    if (!mesh) continue;
    const isHighway = i < 12;
    if (isHighway) {
      const idx = Math.floor((i / 12) * (HW_PTS.length - 1));
      const p = HW_PTS[idx];
      const next = HW_PTS[Math.min(HW_PTS.length - 1, idx + 1)];
      const yaw = Math.atan2(next.y - p.y, next.x - p.x);
      cars.push({
        id: i + 1, key, mesh, mode: 'hw',
        hwIdx: idx, hwT: 0, hwDir: i % 2 === 0 ? 1 : -1,
        laneOff: (i % 2 === 0 ? 6 : -6),
        x: p.x, y: p.y, z: p.z, yaw,
        speed: 48 + Math.random() * 18, baseSpeed: 48 + Math.random() * 18,
        panic: 0, alive: true, respawn: 0,
        isPolice: key === 'vehPolice', isBus: key === 'vehBus',
        sirenPhase: Math.random() * Math.PI * 2,
      });
    } else {
      const isEW = i % 2 === 0;
      const lane = isEW ? ewLanes[i % ewLanes.length] : nsLanes[i % nsLanes.length];
      const dir = (i % 4 < 2) ? 1 : -1;
      const pos = 220 + Math.random() * (WORLD_W - 440);
      cars.push({
        id: i + 1, key, mesh, mode: 'street', isEW, dir,
        x: isEW ? pos : lane,
        y: isEW ? lane : pos,
        z: 0,
        yaw: isEW ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5),
        speed: 38 + Math.random() * 20, baseSpeed: 38 + Math.random() * 20,
        panic: 0, alive: true, respawn: 0,
        isPolice: key === 'vehPolice', isBus: key === 'vehBus',
        sirenPhase: Math.random() * Math.PI * 2,
      });
    }
  }
  return { cars, meshes: vehicleMeshes };
}

function _killCar(car, cb) {
  if (!car.alive) return;
  car.alive = false;
  car.respawn = 6.0;
  cb?.addScorch?.(car.x, car.y, 12, 0.55);
  cb?.addFlashLight?.(car.x, car.y, car.z + 3, 1.0, 0.58, 0.16, 36, 1.15, 0.16);
  if (cb?.addParticle) {
    cb.addParticle({
      x: car.x, y: car.y, z: car.z + 3, vx: 0, vy: 0, vz: 20,
      size: 13, growRate: 14, sprite: 0, animStart: 0, animFrames: 8,
      age: 0, life: 0.42, r: 1.0, g: 0.85, b: 0.55, alpha: 0.95, emissive: true,
    });
    for (let k = 0; k < 4; k++) {
      const a = Math.random() * Math.PI * 2;
      cb.addParticle({
        x: car.x, y: car.y, z: car.z + 3,
        vx: Math.cos(a) * (35 + Math.random() * 40), vy: Math.sin(a) * (35 + Math.random() * 40), vz: 45 + Math.random() * 55,
        gravity: 240, size: 3.5, sprite: 23, age: 0, life: 0.5,
        r: 0.35, g: 0.32, b: 0.30, alpha: 0.95,
      });
    }
  }
}

export function hitTrafficVehicle(traffic, x, y, z, radius = 10, cb = null) {
  if (!traffic) return false;
  let hit = false;
  for (let i = 0; i < traffic.cars.length; i++) {
    const c = traffic.cars[i];
    if (!c.alive) continue;
    if (Math.abs((c.z || 0) - z) > 10) continue;
    if (Math.hypot(c.x - x, c.y - y) < radius + (c.isBus ? 5 : 3)) {
      _killCar(c, cb);
      hit = true;
    }
  }
  return hit;
}

export function updateMetropolisTraffic(traffic, dt, mech, destructibles, bldSys, cb = null) {
  if (!traffic) return;
  for (let i = 0; i < traffic.cars.length; i++) {
    const c = traffic.cars[i];
    if (!c.alive) {
      c.respawn -= dt;
      if (c.respawn <= 0) {
        c.alive = true;
        c.panic = 0;
        if (c.mode === 'hw') {
          c.hwIdx = c.hwDir > 0 ? 0 : HW_PTS.length - 1;
          const p = HW_PTS[c.hwIdx];
          c.x = p.x; c.y = p.y; c.z = p.z;
        } else {
          if (c.isEW) c.x = c.dir > 0 ? 190 : WORLD_W - 190;
          else c.y = c.dir > 0 ? 190 : WORLD_H - 270;
        }
      }
      continue;
    }

    // Detect nearby threat (Player MS, Enemy MS, or collapsing skyscraper!)
    let threatX = 0, threatY = 0, threatDist = 9999;
    if (mech) {
      const dm = Math.hypot(c.x - mech.x, c.y - mech.y);
      if (dm < threatDist) { threatDist = dm; threatX = mech.x; threatY = mech.y; }
      // MS crushes ground cars underfoot!
      if (dm < 14 && Math.abs((mech.z || 0) - c.z) < 8) {
        _killCar(c, cb);
        continue;
      }
    }
    if (bldSys) {
      for (let b = 0; b < bldSys.buildings.length; b++) {
        const bl = bldSys.buildings[b];
        if (!bl.collapsing) continue;
        const db = Math.hypot(c.x - bl.x, c.y - bl.y);
        if (db < Math.max(bl.halfX, bl.halfY) + 18) { _killCar(c, cb); break; }
        if (db < threatDist) { threatDist = db; threatX = bl.x; threatY = bl.y; }
      }
      if (!c.alive) continue;
    }
    if (destructibles && threatDist > 90) {
      for (let k = 0; k < destructibles.length; k++) {
        const t = destructibles[k];
        if (!t.isEnemy || t.hp <= 0) continue;
        const de = Math.hypot(c.x - t.x, c.y - t.y);
        if (de < threatDist) { threatDist = de; threatX = t.x; threatY = t.y; }
      }
    }

    if (threatDist < 175) {
      c.panic = Math.min(1.0, c.panic + dt * 2.5);
    } else {
      c.panic = Math.max(0, c.panic - dt * 0.6);
    }
    c.speed = c.baseSpeed * (1 + c.panic * 1.35);

    if (c.mode === 'hw') {
      c.hwT += (c.speed / 28) * dt * c.hwDir;
      while (c.hwT >= 1) { c.hwT -= 1; c.hwIdx++; }
      while (c.hwT < 0) { c.hwT += 1; c.hwIdx--; }
      if (c.hwIdx >= HW_PTS.length - 1) { c.hwIdx = 0; c.hwT = 0; }
      if (c.hwIdx < 0) { c.hwIdx = HW_PTS.length - 2; c.hwT = 0.99; }
      const p0 = HW_PTS[c.hwIdx];
      const p1 = HW_PTS[Math.min(HW_PTS.length - 1, c.hwIdx + 1)];
      const dx = p1.x - p0.x, dy = p1.y - p0.y;
      const yaw = Math.atan2(dy * c.hwDir, dx * c.hwDir);
      const nx = -Math.sin(yaw), ny = Math.cos(yaw);
      c.x = p0.x + dx * c.hwT + nx * c.laneOff;
      c.y = p0.y + dy * c.hwT + ny * c.laneOff;
      c.z = p0.z + (p1.z - p0.z) * c.hwT;
      c.yaw = yaw;
    } else {
      // Panic away from nearby threat along street direction!
      if (c.panic > 0.3) {
        const away = c.isEW ? Math.sign(c.x - threatX) : Math.sign(c.y - threatY);
        if (away !== 0) c.dir = away;
      }
      const targetYaw = c.isEW ? (c.dir > 0 ? 0 : Math.PI) : (c.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      // Slight panicked lateral swerve
      const swerve = c.panic > 0.2 ? Math.sin(c.sirenPhase * 3.5 + i) * 18 * c.panic * dt : 0;
      c.x += Math.cos(targetYaw) * c.speed * dt + (c.isEW ? 0 : swerve);
      c.y += Math.sin(targetYaw) * c.speed * dt + (c.isEW ? swerve : 0);
      c.z = 0;
      c.yaw = targetYaw;
      if (c.x < 175) c.x = WORLD_W - 180;
      else if (c.x > WORLD_W - 175) c.x = 180;
      if (c.y < 175) c.y = WORLD_H - 275;
      else if (c.y > WORLD_H - 265) c.y = 180;
    }
    c.sirenPhase += dt * (c.panic > 0.2 ? 9 : 4);
  }
}

export function pushMetropolisTrafficDraws(traffic, voxelDraws, shadows, lights, camX, camY, cullX, cullY) {
  if (!traffic) return;
  let sirenLights = 0;
  for (let i = 0; i < traffic.cars.length; i++) {
    const c = traffic.cars[i];
    if (!c.alive) continue;
    if (Math.abs(c.x - camX) > cullX || Math.abs(c.y - camY) > cullY) continue;
    voxelDraws.push({ mesh: c.mesh, x: c.x, y: c.y, z: c.z, rot: buildRot3(c.yaw) });
    shadows.push({ x: c.x, y: c.y, z: Math.max(2, c.z + 3), radius: c.isBus ? 8 : 5 });
    if (c.isPolice && sirenLights < 2) {
      sirenLights++;
      const isRed = Math.sin(c.sirenPhase) > 0;
      lights.push({ x: c.x, y: c.y, z: c.z + 5, r: isRed ? 1.0 : 0.15, g: isRed ? 0.15 : 0.65, b: isRed ? 0.15 : 1.0, radius: 42, intensity: 0.72 });
    }
  }
}
