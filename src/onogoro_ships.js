// Neutral Orb Surface Warships patrolling the Onogoro Island ocean!
//   - 3 sleek Aegis-style destroyers cruising clear sea lanes with bow/stern wake ripples
//   - Fires short 3-round weak CIWS/Vulcan tracer bursts at nearby hostile MS (range 340u, dmg 7)
//   - Non-hostile to player, walkable decks (z = 11), not required targets for wave completion

import { buildRot3, clamp } from './math.js';

export function createOnogoroNavalShips(shipMesh) {
  if (!shipMesh) return [];
  return [
    {
      id: 1, mesh: shipMesh,
      x: 520, y: 815, z: -1.2,
      minX: 465, maxX: 655,
      dir: 1, yaw: 0, speed: 18,
      halfX: 44, halfY: 12, deckZ: 11,
      wakeCd: 0.2, burstCd: 1.0, burstLeft: 0, shotCd: 0, targetRef: null,
      phase: 0.4,
    },
    {
      id: 2, mesh: shipMesh,
      x: 990, y: 825, z: -1.2,
      minX: 880, maxX: 1070,
      dir: -1, yaw: Math.PI, speed: 16,
      halfX: 44, halfY: 12, deckZ: 11,
      wakeCd: 0.4, burstCd: 1.4, burstLeft: 0, shotCd: 0, targetRef: null,
      phase: 2.1,
    },
    {
      id: 3, mesh: shipMesh,
      x: 760, y: 1325, z: -1.2,
      minX: 540, maxX: 1000,
      dir: 1, yaw: 0, speed: 20,
      halfX: 44, halfY: 12, deckZ: 11,
      wakeCd: 0.1, burstCd: 1.8, burstLeft: 0, shotCd: 0, targetRef: null,
      phase: 4.0,
    },
  ];
}

export function updateOnogoroNavalShips(ships, dt, time, destructibles, cb = null) {
  if (!ships || ships.length === 0) return;
  for (let i = 0; i < ships.length; i++) {
    const s = ships[i];
    // Gentle naval cruise & wave bobbing
    s.x += s.dir * s.speed * dt;
    if (s.x >= s.maxX) { s.x = s.maxX; s.dir = -1; }
    else if (s.x <= s.minX) { s.x = s.minX; s.dir = 1; }
    const targetYaw = s.dir > 0 ? 0 : Math.PI;
    s.yaw = targetYaw;
    s.z = -1.2 + Math.sin(time * 1.4 + s.phase) * 0.45;

    // Subtle bow & stern water wake ripples
    s.wakeCd -= dt;
    if (s.wakeCd <= 0) {
      s.wakeCd = 0.52;
      cb?.addRipple?.(s.x - s.dir * 38, s.y, 26);
      cb?.addRipple?.(s.x + s.dir * 42, s.y, 16);
    }

    // Weak CIWS / Vulcan fire against nearby enemy MS within 340 world units
    if (s.burstLeft > 0) {
      s.shotCd -= dt;
      if (s.shotCd <= 0) {
        s.shotCd = 0.11;
        s.burstLeft--;
        const t = s.targetRef;
        if (t && t.isEnemy && t.hp > 0) {
          const tx = s.x + s.dir * (s.burstLeft % 2 === 0 ? 22 : -16);
          const ty = s.y;
          const tz = s.z + 10.5;
          const dx = t.x - tx, dy = t.y - ty, dz = ((t.z || 0) + (t.height || 24) * 0.48) - tz;
          const dxy = Math.max(8, Math.hypot(dx, dy));
          const aim = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.08;
          const spd = 680;
          const vz = clamp(dz / Math.max(0.05, dxy / spd), -180, 180);
          cb?.spawnVulcan?.(tx, ty, tz, Math.cos(aim) * spd, Math.sin(aim) * spd, vz);
          cb?.addFlashLight?.(tx, ty, tz, 1.0, 0.82, 0.34, 28, 0.9, 0.06);
          cb?.playVulcan?.();
        } else {
          s.burstLeft = 0;
        }
      }
    } else {
      s.burstCd -= dt;
      if (s.burstCd <= 0 && destructibles) {
        let best = null, bestD2 = 340 * 340;
        for (let k = 0; k < destructibles.length; k++) {
          const t = destructibles[k];
          if (!t.isEnemy || t.hp <= 0) continue;
          const d2 = (t.x - s.x) ** 2 + (t.y - s.y) ** 2;
          if (d2 < bestD2) { bestD2 = d2; best = t; }
        }
        if (best) {
          s.targetRef = best;
          s.burstLeft = 3;
          s.shotCd = 0;
          s.burstCd = 1.6 + Math.random() * 0.8;
        } else {
          s.burstCd = 0.5;
        }
      }
    }
  }
}

export function getOnogoroShipFloorZ(ships, x, y, currentZ, baseFloor = 0) {
  if (!ships) return baseFloor;
  let fz = baseFloor;
  for (let i = 0; i < ships.length; i++) {
    const s = ships[i];
    if (x >= s.x - s.halfX - 4 && x <= s.x + s.halfX + 4 && y >= s.y - s.halfY - 4 && y <= s.y + s.halfY + 4) {
      if (currentZ >= s.deckZ - 6) fz = Math.max(fz, s.deckZ);
    }
  }
  return fz;
}

export function resolveOnogoroShipCollisions(ships, ent, radius) {
  if (!ships) return;
  for (let i = 0; i < ships.length; i++) {
    const s = ships[i];
    if ((ent.z || 0) >= s.deckZ - 4) continue;
    const x0 = s.x - s.halfX, x1 = s.x + s.halfX;
    const y0 = s.y - s.halfY, y1 = s.y + s.halfY;
    if (ent.x + radius < x0 || ent.x - radius > x1 || ent.y + radius < y0 || ent.y - radius > y1) continue;
    const cx = clamp(ent.x, x0, x1), cy = clamp(ent.y, y0, y1);
    const dx = ent.x - cx, dy = ent.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 === 0) {
      const dl = ent.x - x0, dr = x1 - ent.x, dt = ent.y - y0, db = y1 - ent.y;
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) ent.x = x0 - radius;
      else if (m === dr) ent.x = x1 + radius;
      else if (m === dt) ent.y = y0 - radius;
      else ent.y = y1 + radius;
    } else if (d2 < radius * radius) {
      const d = Math.sqrt(d2);
      ent.x += (dx / d) * (radius - d);
      ent.y += (dy / d) * (radius - d);
    }
  }
}

export function pushOnogoroShipDraws(ships, voxelDraws, shadows, lights, camX, camY, cullX, cullY) {
  if (!ships) return;
  for (let i = 0; i < ships.length; i++) {
    const s = ships[i];
    if (Math.abs(s.x - camX) > cullX + 60 || Math.abs(s.y - camY) > cullY + 40) continue;
    voxelDraws.push({ mesh: s.mesh, x: s.x, y: s.y, z: s.z, rot: buildRot3(s.yaw) });
    shadows.push({ x: s.x, y: s.y, z: 12, radius: 40 });
    lights.push({ x: s.x, y: s.y, z: s.z + 24, r: 1.0, g: 0.72, b: 0.30, radius: 46, intensity: 0.42 });
  }
}
