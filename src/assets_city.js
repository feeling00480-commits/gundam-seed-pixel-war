// Procedural Ruined Urban Megacity Generator (UC 0079 Ground Warfare District):
//   1. 1024x1024 Pixel-Art Urban Ground Textures (Cracked Asphalt, Sidewalks, Strict WaterMask, GrassMask)
//   2. 40,000 Rooted Directional Grass Blades (strictly outside WaterMask, 3-6px tonal clumps)
//   3. Rich Ruined Urban Cover & Architecture:
//      - Collapsed Highway Overpass (jumpable deck Z = 26)
//      - Multi-story Brutalist Ruined Buildings (rooftops & shattered windows)
//      - L-Shaped Bombed-Out Ruin Walls (brick/concrete corner cover + rubble mounds)
//      - Concrete Rubble Walls, Industrial Shipping Containers, Bent Streetlamps & Steel Pylons

import { WORLD_W, WORLD_H, createRng, fbm2D, clamp, smoothstep } from './math.js';
import { VoxelGrid, MAT } from './voxel.js';

export function generateRuinedCityMap() {
  const W = WORLD_W;
  const H = WORLD_H;
  const albedo = new Uint8Array(W * H * 4);
  const masks = new Uint8Array(W * H * 4); // R: waterMask, G: grassMask, B: waterEdgeFoam, A: roadMask
  const waterBool = new Uint8Array(W * H);

  // Flooded street craters & sunken avenue puddles distributed across the expanded 1536x1536 district
  const puddles = [
    { x: 660,  y: 798,  rx: 96, ry: 50, rot: -0.18 },
    { x: 920,  y: 720,  rx: 86, ry: 46, rot: 0.20 },
    { x: 520,  y: 660,  rx: 68, ry: 40, rot: 0.12 },
    { x: 810,  y: 915,  rx: 76, ry: 38, rot: -0.10 },
    { x: 1080, y: 840,  rx: 74, ry: 44, rot: 0.28 },
    { x: 750,  y: 560,  rx: 62, ry: 36, rot: -0.22 },
    { x: 340,  y: 370,  rx: 76, ry: 44, rot: 0.15 },
    { x: 1180, y: 365,  rx: 78, ry: 42, rot: -0.24 },
    { x: 350,  y: 1150, rx: 82, ry: 46, rot: -0.14 },
    { x: 1175, y: 1160, rx: 80, ry: 44, rot: 0.22 },
    { x: 360,  y: 780,  rx: 72, ry: 40, rot: -0.08 },
    { x: 1190, y: 760,  rx: 74, ry: 42, rot: 0.16 },
    { x: 775,  y: 330,  rx: 68, ry: 38, rot: 0.08 },
    { x: 760,  y: 1210, rx: 72, ry: 38, rot: -0.16 },
  ];

  const CX = W * 0.5;
  const CY = H * 0.5;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const o = idx * 4;

      // 3x3 Ruined Megacity Street Grid: Central Grand Boulevards + Outer Ring Cross-Streets
      const distMainEW = Math.abs(y - CY);
      const distMainNS = Math.abs(x - CX);
      const distSubEW = Math.min(Math.abs(y - 340), Math.abs(y - (H - 340)));
      const distSubNS = Math.min(Math.abs(x - 340), Math.abs(x - (W - 340)));

      const onMainEW = distMainEW < 112;
      const onMainNS = distMainNS < 88;
      const onSubEW = distSubEW < 52;
      const onSubNS = distSubNS < 52;
      const onRoadEW = onMainEW || onSubEW;
      const onRoadNS = onMainNS || onSubNS;
      const onRoad = onRoadEW || onRoadNS;
      const onSidewalk = !onRoad && (
        distMainEW < 144 || distMainNS < 120 ||
        distSubEW < 76 || distSubNS < 76
      );

      const nLarge = fbm2D(x * 0.011, y * 0.011, 3);
      const nMed = fbm2D(x * 0.044 + 31.4, y * 0.044 + 17.2, 2);
      const nFine = fbm2D(x * 0.16 + 7.1, y * 0.16 + 9.3, 1);

      const crackRaw = Math.abs(fbm2D(x * 0.036 + 5.2, y * 0.036 + 11.8, 2) - 0.5);
      const isCrack = crackRaw < 0.020;

      let inWater = false;
      for (let pi = 0; pi < puddles.length; pi++) {
        const p = puddles[pi];
        const dx = x - p.x;
        const dy = y - p.y;
        const maxR = p.rx * 1.35;
        if (dx > maxR || dx < -maxR || dy > maxR || dy < -maxR) continue;
        const c = Math.cos(p.rot), s = Math.sin(p.rot);
        const rx = (dx * c - dy * s) / p.rx;
        const ry = (dx * s + dy * c) / p.ry;
        const d = Math.hypot(rx, ry) + (nMed - 0.5) * 0.42 + (nFine - 0.5) * 0.12;
        if (d < 0.86) {
          inWater = true;
          break;
        }
      }
      waterBool[idx] = inWater ? 1 : 0;

      let r, g, b;
      if (onRoad) {
        const grain = (nFine - 0.5) * 20 + (nLarge - 0.5) * 18;
        r = 62 + grain;
        g = 67 + grain;
        b = 74 + grain * 1.05;

        const centerLineEW = !onRoadNS && ((Math.abs(distMainEW - 3) < 2) || (onSubEW && Math.abs(distSubEW - 2) < 1.5));
        const dashLaneEW = !onRoadNS && onMainEW && Math.abs(distMainEW - 56) < 1.5 && (Math.floor(x / 22) % 2 === 0);
        const centerLineNS = !onRoadEW && ((Math.abs(distMainNS - 3) < 2) || (onSubNS && Math.abs(distSubNS - 2) < 1.5));
        const crosswalk =
          (Math.abs(distMainNS - 98) < 12 && distMainEW < 98 && (Math.floor(y / 10) % 2 === 0)) ||
          (Math.abs(distMainEW - 122) < 12 && distMainNS < 76 && (Math.floor(x / 10) % 2 === 0));

        if ((centerLineEW || centerLineNS) && nMed > 0.34) {
          r = 152 + grain * 0.5; g = 124 + grain * 0.5; b = 64;
        } else if ((dashLaneEW || crosswalk) && nMed > 0.38) {
          r = 132 + grain * 0.5; g = 136 + grain * 0.5; b = 138 + grain * 0.5;
        }
        if (isCrack) { r *= 0.54; g *= 0.55; b *= 0.58; }
      } else if (onSidewalk) {
        const seam = (x % 20 === 0 || y % 20 === 0);
        const grain = (nFine - 0.5) * 16 + (nLarge - 0.5) * 14;
        r = 96 + grain;
        g = 99 + grain;
        b = 102 + grain;
        if (seam || isCrack) { r *= 0.62; g *= 0.64; b *= 0.66; }
      } else {
        const soilMix = smoothstep(0.36, 0.62, nLarge);
        const grain = (nFine - 0.5) * 22;
        r = (84 * (1 - soilMix) + 52 * soilMix) + grain;
        g = (86 * (1 - soilMix) + 60 * soilMix) + grain;
        b = (88 * (1 - soilMix) + 50 * soilMix) + grain;
      }

      let grassMask = 0;
      if (!inWater) {
        if (!onRoad && !onSidewalk) {
          grassMask = smoothstep(0.24, 0.58, nLarge * 0.7 + nMed * 0.3);
        } else if (onSidewalk) {
          const nearCurb = Math.abs(distMainEW - 114) < 10 || Math.abs(distMainNS - 90) < 10 || Math.abs(distSubEW - 54) < 8 || Math.abs(distSubNS - 54) < 8;
          const seam = (x % 20 <= 1 || y % 20 <= 1);
          grassMask = nearCurb ? smoothstep(0.28, 0.62, nMed) * 0.94 : (seam || isCrack ? 0.68 : smoothstep(0.55, 0.78, nMed) * 0.52);
        } else {
          if (isCrack && nLarge > 0.34) grassMask = 0.75;
          else if (nLarge > 0.65 && nMed > 0.46) grassMask = 0.68;
        }
      }

      if (grassMask > 0.35 && !inWater) {
        r = r * 0.72 + 26 * 0.28;
        g = g * 0.72 + 44 * 0.28;
        b = b * 0.72 + 28 * 0.28;
      }

      albedo[o + 0] = clamp(Math.round(r), 0, 255);
      albedo[o + 1] = clamp(Math.round(g), 0, 255);
      albedo[o + 2] = clamp(Math.round(b), 0, 255);
      albedo[o + 3] = 255;

      masks[o + 0] = inWater ? 255 : 0;
      masks[o + 1] = clamp(Math.round(grassMask * 255), 0, 255);
      masks[o + 2] = 0;
      masks[o + 3] = onRoad ? 255 : 0;
    }
  }

  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      const idx = y * W + x;
      const o = idx * 4;
      if (waterBool[idx]) {
        const nearDry =
          !waterBool[idx - 1] || !waterBool[idx + 1] ||
          !waterBool[idx - W] || !waterBool[idx + W] ||
          !waterBool[idx - 2] || !waterBool[idx + 2] ||
          !waterBool[idx - W * 2] || !waterBool[idx + W * 2];
        if (nearDry) masks[o + 2] = 255;
      } else {
        const nearWet =
          waterBool[idx - 2] || waterBool[idx + 2] ||
          waterBool[idx - W * 2] || waterBool[idx + W * 2];
        if (nearWet) {
          albedo[o + 0] = Math.round(albedo[o + 0] * 0.68);
          albedo[o + 1] = Math.round(albedo[o + 1] * 0.70);
          albedo[o + 2] = Math.round(albedo[o + 2] * 0.75);
          masks[o + 1] = 0;
        }
      }
    }
  }

  return {
    width: W,
    height: H,
    albedo,
    masks,
    isWater(wx, wy) {
      const ix = clamp(Math.round(wx), 0, W - 1);
      const iy = clamp(Math.round(wy), 0, H - 1);
      return waterBool[iy * W + ix] === 1;
    },
    getGrassMask(wx, wy) {
      const ix = clamp(Math.round(wx), 0, W - 1);
      const iy = clamp(Math.round(wy), 0, H - 1);
      return masks[(iy * W + ix) * 4 + 1] / 255;
    },
  };
}

export function buildGrassFieldData(cityMap, buildingFootprints, targetCount = 40000) {
  const rng = createRng(20261217);
  const blades = [];

  const inBuilding = (x, y) => {
    for (const b of buildingFootprints) {
      if (x >= b.x0 - 2 && x <= b.x1 + 2 && y >= b.y0 - 2 && y <= b.y1 + 2) return true;
    }
    return false;
  };

  let attempts = 0;
  const maxAttempts = targetCount * 8;
  while (blades.length < targetCount * 6 && attempts < maxAttempts) {
    attempts++;
    const x = 110 + rng() * (WORLD_W - 220);
    const y = 110 + rng() * (WORLD_H - 220);
    if (cityMap.isWater(x, y)) continue;
    const gm = cityMap.getGrassMask(x, y);
    if (gm < 0.14 || rng() > gm) continue;
    if (inBuilding(x, y)) continue;

    const clumpTone = fbm2D(Math.floor(x / 5) * 0.45, Math.floor(y / 5) * 0.45, 2);
    const h = 5.4 + rng() * 6.8 * (0.65 + gm * 0.45);
    const phase = rng() * Math.PI * 2;
    const dry = clamp(fbm2D(x * 0.025 + 19, y * 0.025 + 4, 2) * 1.25 - 0.15, 0, 1);

    blades.push(x, y, h, clumpTone, phase, dry);
  }

  return { data: new Float32Array(blades), count: blades.length / 6 };
}

// Rich Ruined Urban Cover & Architecture Pack
export function buildRuinedStructures() {
  const scale = 1.0;

  // 1. Collapsed Concrete Highway Overpass (elevated deck at Z = 24..28)
  const overpass = new VoxelGrid();
  for (const px of [-38, 38]) {
    overpass.box(px - 6, -10, 0, px + 6, 10, 22, '#6d7278', MAT.CONCRETE, 0.07);
    overpass.box(px - 8, -12, 0, px + 8, 12, 4, '#585d63', MAT.CONCRETE, 0.06);
  }
  overpass.box(-58, -17, 22, 58, 17, 27, '#767a80', MAT.CONCRETE, 0.06);
  overpass.box(-56, -15, 27, 56, 15, 28, '#4e545d', MAT.CONCRETE, 0.05);
  overpass.box(-48, -1, 28, 42, 1, 28, '#c29944', MAT.CONCRETE);
  overpass.box(-56, -17, 28, 22, -15, 32, '#868a90', MAT.CONCRETE, 0.06);
  overpass.box(-30, 15, 28, 52, 17, 32, '#868a90', MAT.CONCRETE, 0.06);
  overpass.carveBox(46, -17, 22, 58, -2, 32);
  overpass.carveBox(50, -17, 22, 58, 17, 32);
  for (let i = 0; i < 6; i++) {
    const ry = -12 + i * 4.5;
    overpass.box(46, Math.round(ry), 25, 62 + (i % 3) * 3, Math.round(ry), 25, '#6b3b27', MAT.RUST);
  }
  overpass.box(-46, 16, 22, -18, 17, 28, '#384c32', MAT.FOLIAGE, 0.08);
  overpass.box(10, 16, 20, 30, 17, 27, '#3f5436', MAT.FOLIAGE, 0.08);

  // 2. Ruined Brutalist Corner Building (shattered windows, balconies, rebar, HVAC)
  function buildRuinBuilding(seedShift, heightZ = 34) {
    const g = new VoxelGrid();
    const rng = createRng(700 + seedShift);
    const W = 25, D = 21;
    g.box(-W, -D, 0, W, D, heightZ, '#72767b', MAT.CONCRETE, 0.07);
    g.carveBox(-W + 3, -D + 3, 2, W - 3, D - 3, heightZ - 3);
    for (let floorZ = 6; floorZ < heightZ - 8; floorZ += 13) {
      // Concrete floor ledge / balcony trim
      g.box(-W - 1, -D - 1, floorZ - 1, W + 1, D + 1, floorZ, '#5e6369', MAT.CONCRETE, 0.05);
      for (let wx = -W + 6; wx <= W - 8; wx += 10) {
        g.carveBox(wx, D - 3, floorZ, wx + 5, D + 2, floorZ + 7);
        g.carveBox(wx, -D - 2, floorZ, wx + 5, -D + 3, floorZ + 7);
        g.box(wx, D - 1, floorZ, wx + 2, D - 1, floorZ + 1, '#3b5466', MAT.GLASS);
      }
    }
    for (let z = heightZ - 14; z <= heightZ + 2; z++) {
      const cut = Math.floor((z - (heightZ - 14)) * 1.15);
      g.carveBox(W - cut - 4, D - cut - 4, z, W + 2, D + 2, z);
    }
    for (let i = 0; i < 4; i++) {
      const rx = W - 12 + i * 3;
      g.box(rx, D - 10, heightZ - 6, rx, D - 10, heightZ + 6 + Math.floor(rng() * 6), '#663a28', MAT.RUST);
    }
    g.box(-W + 5, -D + 5, heightZ + 1, -W + 14, -D + 13, heightZ + 7, '#5a6068', MAT.METAL_SPEC, 0.05);
    g.box(-W + 2, -D + 2, heightZ + 1, W - 12, -D + 3, heightZ + 4, '#83878c', MAT.CONCRETE, 0.05);
    g.box(-W, D - 1, 0, W - 6, D + 1, 5, '#3b4f34', MAT.FOLIAGE, 0.08);
    return g.bake(scale);
  }

  // 3. L-Shaped Bombed-Out Ruin Corner Wall (tactical cover with shattered window & rubble!)
  const lRuin = new VoxelGrid();
  lRuin.box(-18, -14, 0, 16, -9, 20, '#7a7874', MAT.CONCRETE, 0.08);
  lRuin.box(-18, -14, 0, -13, 14, 18, '#73726e', MAT.CONCRETE, 0.08);
  // Shattered doorway & window cutout
  lRuin.carveBox(-4, -15, 5, 6, -8, 14);
  lRuin.carveBox(6, -15, 13, 17, -8, 21);
  lRuin.carveBox(-19, 4, 10, -12, 15, 19);
  // Rubble mound & rusted girders inside corner
  lRuin.box(-12, -8, 0, 2, 4, 4, '#646464', MAT.CONCRETE, 0.12);
  lRuin.box(-10, -6, 4, -2, 0, 7, '#6f6c68', MAT.CONCRETE, 0.10);
  lRuin.box(8, -11, 13, 8, -11, 21, '#6b3b27', MAT.RUST);
  lRuin.box(-15, 6, 10, -15, 6, 17, '#6b3b27', MAT.RUST);
  lRuin.box(-17, -14, 0, 12, -13, 4, '#3c5236', MAT.FOLIAGE, 0.09);

  // 4. Industrial Corrugated Shipping Container (great tactical cover along the avenue!)
  function buildContainer(colorHex) {
    const g = new VoxelGrid();
    g.box(-18, -8, 0, 18, 8, 15, colorHex, MAT.RUST, 0.05);
    // Vertical corrugation ribs
    for (let x = -15; x <= 15; x += 4) {
      g.box(x, -9, 1, x, 9, 14, colorHex, MAT.METAL_SPEC, 0.04);
    }
    // Rusted top grime & corner steel posts
    g.box(-18, -8, 15, 18, 8, 15, '#594235', MAT.RUST, 0.09);
    g.box(-18, -8, 0, -17, -7, 15, '#3b3e42', MAT.METAL_SPEC);
    g.box(17, 7, 0, 18, 8, 15, '#3b3e42', MAT.METAL_SPEC);
    return g.bake(scale);
  }

  // 5. Crumbling Concrete Rubble Wall
  const rubbleWall = new VoxelGrid();
  rubbleWall.box(-18, -4, 0, 18, 4, 13, '#787b80', MAT.CONCRETE, 0.08);
  rubbleWall.carveBox(4, -5, 8, 19, 5, 14);
  rubbleWall.carveBox(-19, -5, 9, -8, 5, 14);
  rubbleWall.box(-6, 0, 13, -6, 0, 19, '#6c3e2b', MAT.RUST);
  rubbleWall.box(2, 0, 13, 2, 0, 17, '#6c3e2b', MAT.RUST);
  rubbleWall.box(-14, 3, 0, 10, 5, 4, '#3c5035', MAT.FOLIAGE, 0.09);

  // 6. Rusted Bent Streetlamp
  const streetlamp = new VoxelGrid();
  streetlamp.box(-2, -2, 0, 2, 2, 4, '#5a5f66', MAT.CONCRETE);
  streetlamp.box(-1, -1, 4, 1, 1, 29, '#4a4e54', MAT.RUST);
  streetlamp.box(-1, 0, 28, 1, 10, 30, '#4a4e54', MAT.RUST);
  streetlamp.box(-2, 8, 27, 2, 11, 29, '#ffba52', MAT.EMISSIVE_AMBER);

  // 7. Reinforced Concrete Military Pillbox Bunker (UC 0079 crossroads hardpoint!)
  const pillboxBunker = new VoxelGrid();
  pillboxBunker.box(-16, -12, 0, 16, 12, 14, '#6d7276', MAT.CONCRETE, 0.08);
  pillboxBunker.box(-18, -14, 12, 18, 14, 16, '#7c8185', MAT.CONCRETE, 0.06); // overhanging blast roof
  pillboxBunker.carveBox(-11, 9, 7, 11, 14, 11);                              // horizontal armored firing embrasure
  pillboxBunker.box(-11, 8, 7, 11, 9, 11, '#1d2126', MAT.METAL_SPEC);
  pillboxBunker.box(-14, -10, 16, -4, 4, 18, '#8b8168', MAT.CONCRETE, 0.09);  // roof sandbag trim
  pillboxBunker.box(8, -8, 16, 10, -6, 26, '#484d54', MAT.METAL_SPEC);        // comms antenna mast
  pillboxBunker.box(-15, 11, 0, 14, 13, 4, '#3c5035', MAT.FOLIAGE, 0.09);

  // 8. Twin Weathered Industrial Storage Silos (cylindrical silhouette cover!)
  const industrialSilo = new VoxelGrid();
  industrialSilo.box(-18, -10, 0, 18, 10, 3, '#5c6066', MAT.CONCRETE, 0.07);
  industrialSilo.cylinderZ(-8, 0, 3, 24, 7.6, '#7b7f82', MAT.METAL_SPEC);
  industrialSilo.cylinderZ(8, 0, 3, 21, 7.2, '#6f7378', MAT.METAL_SPEC);
  industrialSilo.cylinderZ(-8, 0, 15, 17, 7.8, '#b57b34', MAT.RUST); // weathered hazard band
  industrialSilo.cylinderZ(8, 0, 13, 15, 7.4, '#8a4033', MAT.RUST);
  industrialSilo.box(-12, -3, 22, 12, 3, 24, '#474c52', MAT.RUST);   // steel top catwalk bridge
  industrialSilo.box(-16, 8, 0, 14, 10, 4, '#3a4d33', MAT.FOLIAGE, 0.09);

  // 9. Collapsed Concrete Highway Slab & Exposed Rebar Ramp (diagonal low cover!)
  const collapsedBridge = new VoxelGrid();
  collapsedBridge.angledBox(0, 0, 6.5, 19.0, 9.5, 3.2, 0, -0.26, 0.08, '#73777d', MAT.CONCRETE);
  collapsedBridge.box(-18, -8, 0, -6, 8, 8, '#5f6369', MAT.CONCRETE, 0.10);
  collapsedBridge.box(-14, -6, 0, 12, 6, 3, '#54585e', MAT.CONCRETE, 0.11);
  for (let i = -2; i <= 2; i++) {
    collapsedBridge.box(16, i * 3, 8, 23 + Math.abs(i), i * 3, 8, '#6e3d29', MAT.RUST);
  }
  collapsedBridge.box(-14, 7, 0, 8, 9, 4, '#3c5236', MAT.FOLIAGE, 0.09);

  // 10. Bombed-Out Steel Radar / Guard Tower Base (skeletal industrial frame + beacon!)
  const watchTower = new VoxelGrid();
  watchTower.box(-12, -12, 0, 12, 12, 5, '#64686e', MAT.CONCRETE, 0.08);
  for (const sx of [-9, 9]) {
    for (const sy of [-9, 9]) {
      watchTower.box(sx - 1, sy - 1, 5, sx + 1, sy + 1, 21, '#484c52', MAT.RUST);
    }
  }
  watchTower.box(-10, -10, 14, 10, 10, 16, '#595d63', MAT.METAL_SPEC, 0.05); // mid steel deck
  watchTower.box(-8, -8, 21, 8, 8, 23, '#4f555c', MAT.METAL_SPEC, 0.05);     // top radar deck
  watchTower.box(-5, -4, 23, 5, 4, 28, '#6a7078', MAT.ARMOR_MATTE);          // comms box
  watchTower.box(-1, -1, 28, 1, 1, 31, '#ff6830', MAT.EMISSIVE_AMBER);       // warning beacon

  return {
    overpass: overpass.bake(scale),
    ruinA: buildRuinBuilding(11, 34),
    ruinB: buildRuinBuilding(29, 28),
    lRuin: lRuin.bake(scale),
    containerRed: buildContainer('#7d3e34'),
    containerTeal: buildContainer('#3f5e63'),
    containerOlive: buildContainer('#536147'),
    rubbleWall: rubbleWall.bake(scale),
    streetlamp: streetlamp.bake(scale),
    pillboxBunker: pillboxBunker.bake(scale),
    industrialSilo: industrialSilo.bake(scale),
    collapsedBridge: collapsedBridge.bake(scale),
    watchTower: watchTower.bake(scale),
  };
}

// ======================== AFRICAN DESERT NATIVE PIXEL MAP & VOXELS ========================
export function generateDesertMap() {
  const W = WORLD_W;
  const H = WORLD_H;
  const albedo = new Uint8Array(W * H * 4);
  const masks = new Uint8Array(W * H * 4);

  const rockPatches = [
    { x: 470, y: 470, rx: 145, ry: 95, rot: 0.22 },
    { x: 1085, y: 495, rx: 155, ry: 92, rot: -0.26 },
    { x: 485, y: 1065, rx: 150, ry: 98, rot: -0.18 },
    { x: 1065, y: 1055, rx: 145, ry: 105, rot: 0.30 },
    { x: 768, y: 768, rx: 120, ry: 72, rot: 0.08 },
    { x: 260, y: 775, rx: 110, ry: 130, rot: -0.12 },
    { x: 1275, y: 765, rx: 110, ry: 130, rot: 0.14 },
  ];

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const o = idx * 4;

      const nLarge = fbm2D(x * 0.0065 + 4.1, y * 0.0065 + 9.2, 3);
      const nMed = fbm2D(x * 0.028 + 17.5, y * 0.028 + 3.8, 2);
      const nFine = fbm2D(x * 0.14 + 21.3, y * 0.14 + 13.7, 1);

      // Gentle wind-blown Sahara sand dune ripples (smooth warm contrast, zero harsh black-yellow striping)
      const duneWave = Math.sin(x * 0.011 + y * 0.006 + nLarge * 4.4) * 0.5 + 0.5;
      const fineRipple = Math.sin(x * 0.085 + y * 0.042 + nMed * 3.1) * 0.5 + 0.5;
      const sandT = clamp(duneWave * 0.55 + nLarge * 0.28 + fineRipple * 0.17, 0, 1);

      // Warm sunlit gold rgb(206,166,108) -> warm amber trough rgb(156,116,70)
      let r = 156 + sandT * 50 + (nFine - 0.5) * 14;
      let g = 116 + sandT * 50 + (nFine - 0.5) * 12;
      let b = 70 + sandT * 38 + (nFine - 0.5) * 10;

      // Diagonal armored convoy dirt track crossing the basin (spatial landmark)
      const trackCenterY = H * 0.5 + (x - W * 0.5) * 0.34 + Math.sin(x * 0.0055) * 44;
      const distTrack = Math.abs(y - trackCenterY);
      const onTrack = distTrack < 48;
      if (onTrack) {
        const edgeFade = 1.0 - smoothstep(26, 48, distTrack);
        const tread = (Math.abs(distTrack - 16) < 4 || Math.abs(distTrack - 30) < 3.5) ? 0.86 : 1.0;
        const trR = (162 + (nFine - 0.5) * 12) * tread;
        const trG = (124 + (nFine - 0.5) * 10) * tread;
        const trB = (78 + (nFine - 0.5) * 8) * tread;
        r = r * (1 - edgeFade * 0.72) + trR * (edgeFade * 0.72);
        g = g * (1 - edgeFade * 0.72) + trG * (edgeFade * 0.72);
        b = b * (1 - edgeFade * 0.72) + trB * (edgeFade * 0.72);
      }

      // Exposed sandstone bedrock plateaus
      let rockAmt = 0;
      for (let i = 0; i < rockPatches.length; i++) {
        const p = rockPatches[i];
        const dx = x - p.x;
        const dy = y - p.y;
        const maxR = Math.max(p.rx, p.ry) * 1.3;
        if (dx > maxR || dx < -maxR || dy > maxR || dy < -maxR) continue;
        const c = Math.cos(p.rot), s = Math.sin(p.rot);
        const rx = (dx * c - dy * s) / p.rx;
        const ry = (dx * s + dy * c) / p.ry;
        const d = Math.hypot(rx, ry) + (nMed - 0.5) * 0.34;
        if (d < 0.94) rockAmt = Math.max(rockAmt, 1.0 - smoothstep(0.58, 0.94, d));
      }

      if (rockAmt > 0.02) {
        const stoneGrain = (nFine - 0.5) * 18 + (nMed - 0.5) * 14;
        const crack = Math.abs(fbm2D(x * 0.045 + 1.7, y * 0.045 + 8.3, 2) - 0.5) < 0.018 ? 0.78 : 1.0;
        const rkR = (142 + stoneGrain) * crack;
        const rkG = (114 + stoneGrain * 0.85) * crack;
        const rkB = (84 + stoneGrain * 0.7) * crack;
        r = r * (1 - rockAmt) + rkR * rockAmt;
        g = g * (1 - rockAmt) + rkG * rockAmt;
        b = b * (1 - rockAmt) + rkB * rockAmt;
      }

      // Sparse sun-dried desert scrub clustered around rock shelves & dry wadis
      let grassMask = 0;
      if (!onTrack && rockAmt > 0.08 && rockAmt < 0.65 && nMed > 0.50) {
        grassMask = smoothstep(0.50, 0.76, nMed) * 0.78;
      } else if (!onTrack && nLarge < 0.27 && nMed > 0.58) {
        grassMask = smoothstep(0.58, 0.82, nMed) * 0.52;
      }

      albedo[o + 0] = clamp(Math.round(r), 0, 255);
      albedo[o + 1] = clamp(Math.round(g), 0, 255);
      albedo[o + 2] = clamp(Math.round(b), 0, 255);
      albedo[o + 3] = 255;

      masks[o + 0] = 0; // No water in African Desert
      masks[o + 1] = clamp(Math.round(grassMask * 255), 0, 255);
      masks[o + 2] = 0;
      masks[o + 3] = onTrack ? 255 : 0;
    }
  }

  return {
    width: W,
    height: H,
    albedo,
    masks,
    isWater() { return false; },
    getGrassMask(wx, wy) {
      const ix = clamp(Math.round(wx), 0, W - 1);
      const iy = clamp(Math.round(wy), 0, H - 1);
      return masks[(iy * W + ix) * 4 + 1] / 255;
    },
  };
}

export function buildDesertStructures() {
  const scale = 1.0;

  // 1. Jumpable Wind-Carved Sandstone Natural Rock Arch (deck at Z = 24)
  const desertArch = new VoxelGrid();
  for (const px of [-38, 38]) {
    desertArch.box(px - 10, -12, 0, px + 10, 12, 22, '#9e754e', MAT.CONCRETE, 0.09);
    desertArch.box(px - 13, -15, 0, px + 13, 15, 6, '#87603e', MAT.CONCRETE, 0.08);
    desertArch.box(px - 11, -13, 10, px + 11, 13, 12, '#b5885c', MAT.CONCRETE, 0.07);
  }
  desertArch.box(-54, -15, 19, 54, 15, 24, '#aa7e54', MAT.CONCRETE, 0.08);
  desertArch.box(-50, -13, 24, 50, 13, 25, '#c49666', MAT.CONCRETE, 0.06);
  desertArch.carveBox(-26, -16, 0, 26, 16, 18);
  desertArch.box(-52, -16, 22, -24, -13, 26, '#b88b5d', MAT.CONCRETE, 0.07);
  desertArch.box(22, 13, 22, 50, 16, 26, '#966d48', MAT.CONCRETE, 0.07);

  // 2. Stepped Layered Terracotta-Ochre Sandstone Mesa (flat jumpable top)
  function buildMesa(seedShift, heightZ = 28) {
    const g = new VoxelGrid();
    const rng = createRng(910 + seedShift);
    const W = 28, D = 22;
    g.box(-W, -D, 0, W, D, Math.floor(heightZ * 0.35), '#8c6442', MAT.CONCRETE, 0.09);
    g.box(-W + 3, -D + 3, Math.floor(heightZ * 0.35), W - 3, D - 3, Math.floor(heightZ * 0.68), '#a67950', MAT.CONCRETE, 0.08);
    g.box(-W + 6, -D + 5, Math.floor(heightZ * 0.68), W - 6, D - 5, heightZ, '#bc8e5e', MAT.CONCRETE, 0.07);
    // Horizontal sedimentary strata trim
    g.box(-W + 2, -D + 2, Math.floor(heightZ * 0.45), W - 2, D - 2, Math.floor(heightZ * 0.45) + 1, '#c89b6b', MAT.CONCRETE, 0.05);
    g.box(-W + 5, -D + 4, Math.floor(heightZ * 0.78), W - 5, D - 4, Math.floor(heightZ * 0.78) + 1, '#845d3c', MAT.CONCRETE, 0.06);
    // Carve natural wind-eroded notches on opposite corners
    const cx = rng() > 0.5 ? W - 6 : -W + 2;
    g.carveBox(cx, D - 5, Math.floor(heightZ * 0.4), cx + 6, D + 2, heightZ + 2);
    g.box(-W + 8, -D + 7, heightZ, W - 8, D - 7, heightZ, '#cfa374', MAT.CONCRETE, 0.05);
    return g.bake(scale);
  }

  // 3. Desert Outpost Bunker (sun-bleached concrete, sandbags & radar dish)
  const desertBunker = new VoxelGrid();
  desertBunker.box(-17, -13, 0, 17, 13, 14, '#b8a88d', MAT.CONCRETE, 0.07);
  desertBunker.box(-19, -15, 12, 19, 15, 16, '#a29278', MAT.CONCRETE, 0.06);
  desertBunker.carveBox(-11, 10, 7, 11, 15, 11);
  desertBunker.box(-11, 9, 7, 11, 10, 11, '#1e1b18', MAT.METAL_SPEC);
  // Sandbag parapet & desert camo netting edge
  desertBunker.box(-16, -12, 16, 16, -9, 18, '#c7b287', MAT.CONCRETE, 0.08);
  desertBunker.box(-16, 9, 16, 16, 12, 18, '#c7b287', MAT.CONCRETE, 0.08);
  desertBunker.box(6, -6, 16, 10, -2, 23, '#5d5345', MAT.METAL_SPEC);
  desertBunker.box(3, -8, 22, 13, 0, 24, '#8c7e66', MAT.ARMOR_MATTE, 0.05);

  // 4. Eroded Sandstone Ridge / Adobe Ruin Wall
  const desertWall = new VoxelGrid();
  desertWall.box(-18, -5, 0, 18, 5, 14, '#b48b60', MAT.CONCRETE, 0.09);
  desertWall.box(-14, -6, 0, 12, 6, 4, '#9a7148', MAT.CONCRETE, 0.10);
  desertWall.carveBox(5, -6, 9, 19, 6, 15);
  desertWall.carveBox(-19, -6, 10, -9, 6, 15);
  desertWall.box(-12, 0, 14, -12, 0, 16, '#c79e72', MAT.CONCRETE);

  // 5. Half-Buried Rusted Armored Carrier Hulk tilted in sand
  const desertHulk = new VoxelGrid();
  desertHulk.angledBox(0, 0, 6.5, 16.5, 8.5, 6.0, 0.12, -0.18, 0.14, '#6b4735', MAT.RUST);
  desertHulk.angledBox(-2, 0, 11.5, 7.5, 5.5, 2.8, 0.12, -0.18, 0.35, '#4f3a30', MAT.RUST);
  desertHulk.box(-18, -10, 0, 16, 10, 3, '#b58a5e', MAT.CONCRETE, 0.09); // drifted sand bank

  // 6. Solar Desert Relay Beacon (casts warm amber point light)
  const desertBeacon = new VoxelGrid();
  desertBeacon.box(-3, -3, 0, 3, 3, 4, '#8e7e68', MAT.CONCRETE);
  desertBeacon.box(-1, -1, 4, 1, 1, 27, '#585148', MAT.METAL_SPEC);
  desertBeacon.box(-6, -2, 18, 6, 2, 20, '#2d4a66', MAT.GLASS); // solar wing
  desertBeacon.box(-2, -2, 27, 2, 2, 30, '#ffae42', MAT.EMISSIVE_AMBER);

  return {
    desertArch: desertArch.bake(scale),
    desertMesaA: buildMesa(17, 28),
    desertMesaB: buildMesa(43, 22),
    desertBunker: desertBunker.bake(scale),
    desertWall: desertWall.bake(scale),
    desertHulk: desertHulk.bake(scale),
    desertBeacon: desertBeacon.bake(scale),
  };
}

// ======================== ONOGORO ISLAND NATIVE PIXEL MAP & VOXELS ========================
export function generateOnogoroMap() {
  const W = WORLD_W;
  const H = WORLD_H;
  const albedo = new Uint8Array(W * H * 4);
  const masks = new Uint8Array(W * H * 4);
  const waterBool = new Uint8Array(W * H);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const o = idx * 4;

      const nLarge = fbm2D(x * 0.0085 + 11.2, y * 0.0085 + 5.7, 3);
      const nMed = fbm2D(x * 0.036 + 2.4, y * 0.036 + 19.8, 2);
      const nFine = fbm2D(x * 0.16 + 7.3, y * 0.16 + 3.1, 1);

      const onNorthDock = y < 692;
      const onWestJetty = x >= 245 && x <= 395 && y >= 688 && y <= 975;
      const onEastJetty = x >= 1141 && x <= 1291 && y >= 688 && y <= 975;
      const onJetty = onWestJetty || onEastJetty;

      // Offshore tropical reef island centered at (768, 1145)
      const idxX = (x - 768) / 185;
      const idxY = (y - 1145) / 95;
      const islandDist = Math.hypot(idxX, idxY) + (nMed - 0.5) * 0.28 + (nFine - 0.5) * 0.06;
      const onIsland = !onNorthDock && islandDist < 0.90;
      const onIslandBeach = onIsland && islandDist > 0.64;

      const isLand = onNorthDock || onJetty || onIsland;
      const inWater = !isLand;
      waterBool[idx] = inWater ? 1 : 0;

      let r = 20, g = 88, b = 128;
      let grassMask = 0;
      let onPad = false;

      if (onNorthDock || onJetty) {
        // Sunlit Orb concrete naval base apron & breakwater jetties (upper grass completely removed!)
        const grain = (nFine - 0.5) * 14 + (nLarge - 0.5) * 10;
        r = 126 + grain;
        g = 132 + grain;
        b = 138 + grain;
        const seam = (x % 28 === 0 || y % 28 === 0);
        if (seam) { r *= 0.76; g *= 0.77; b *= 0.79; }

        // Extended north-south MS launch runways, outer flank aprons & east-west base connector avenue
        const onMainRunway = onNorthDock && y >= 45 && y <= 635 && (
          Math.abs(x - 768) < 92 || Math.abs(x - 455) < 62 || Math.abs(x - 1081) < 62
        );
        const onFlankApron = onNorthDock && y >= 60 && y <= 630 && (
          Math.abs(x - 210) < 62 || Math.abs(x - 1326) < 62
        );
        const onCrossAve = onNorthDock && y >= 245 && y <= 305 && x >= 75 && x <= 1461;
        const onLaunchPad = onMainRunway || onFlankApron || onCrossAve;
        if (onLaunchPad) {
          onPad = true;
          r = 96 + grain * 0.7;
          g = 102 + grain * 0.7;
          b = 110 + grain * 0.7;
          if (Math.abs(y - 495) < 3 && Math.abs(x - 768) < 76) {
            r = 212; g = 186; b = 78;
          }
          if (Math.abs(y - 275) < 2 && (Math.floor(x / 22) % 2 === 0) && x >= 95 && x <= 1441) {
            r = 212; g = 186; b = 78;
          }
          if (onCrossAve && (Math.abs(y - 247) < 2 || Math.abs(y - 303) < 2)) {
            r = 198; g = 205; b = 212;
          }
          if ((Math.abs(x - 678) < 4 || Math.abs(x - 858) < 4) && !onCrossAve && (Math.floor(y / 18) % 2 === 0)) {
            r = 204; g = 210; b = 216;
          }
          if ((Math.abs(x - 395) < 2 || Math.abs(x - 515) < 2 || Math.abs(x - 1021) < 2 || Math.abs(x - 1141) < 2 ||
               Math.abs(x - 150) < 2 || Math.abs(x - 270) < 2 || Math.abs(x - 1266) < 2 || Math.abs(x - 1386) < 2) &&
              !onCrossAve && y >= 62 && y <= 628 && (Math.floor(y / 20) % 2 === 0)) {
            r = 196; g = 204; b = 212;
          }
        }

        // Yellow-black hazard warning border strip near seawall edge
        const onSeawallHazard = (onNorthDock && y >= 670 && y < 682 && !onJetty) ||
          (onWestJetty && (x <= 257 || x >= 383 || (y >= 956 && y < 967))) ||
          (onEastJetty && (x <= 1153 || x >= 1279 || (y >= 956 && y < 967)));
        if (onSeawallHazard) {
          const stripe = ((Math.floor((x + y) / 10)) % 2) === 0;
          r = stripe ? 208 : 42;
          g = stripe ? 168 : 44;
          b = stripe ? 42 : 48;
        }

        // Dark wet seawall concrete lip right along the ocean drop
        const onLip = (onNorthDock && y >= 682 && !onJetty) ||
          (onWestJetty && (x <= 251 || x >= 389 || y >= 967)) ||
          (onEastJetty && (x <= 1147 || x >= 1285 || y >= 967));
        if (onLip) {
          r = 70 + grain * 0.5;
          g = 78 + grain * 0.5;
          b = 86 + grain * 0.5;
        }
      } else if (onIsland) {
        if (onIslandBeach) {
          // Golden sandy beach rim around offshore reef island
          const sGrain = (nFine - 0.5) * 16 + (nMed - 0.5) * 12;
          r = 196 + sGrain;
          g = 178 + sGrain * 0.92;
          b = 132 + sGrain * 0.78;
        } else {
          // Lush green tropical island interior with volcanic rock patches
          const gGrain = (nFine - 0.5) * 18 + (nLarge - 0.5) * 14;
          const rockMix = smoothstep(0.60, 0.76, nMed);
          r = (60 * (1 - rockMix) + 92 * rockMix) + gGrain * 0.7;
          g = (112 * (1 - rockMix) + 94 * rockMix) + gGrain;
          b = (58 * (1 - rockMix) + 88 * rockMix) + gGrain * 0.7;
          grassMask = (1 - rockMix) * smoothstep(0.22, 0.55, nMed);
        }
      }

      albedo[o + 0] = clamp(Math.round(r), 0, 255);
      albedo[o + 1] = clamp(Math.round(g), 0, 255);
      albedo[o + 2] = clamp(Math.round(b), 0, 255);
      albedo[o + 3] = 255;

      masks[o + 0] = inWater ? 255 : 0;
      masks[o + 1] = clamp(Math.round(grassMask * 255), 0, 255);
      masks[o + 2] = 0;
      masks[o + 3] = onPad ? 255 : 0;
    }
  }

  // Shoreline surf foam + wet coastal concrete/sand border
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      const idx = y * W + x;
      const o = idx * 4;
      if (waterBool[idx]) {
        const nearDry =
          !waterBool[idx - 1] || !waterBool[idx + 1] ||
          !waterBool[idx - W] || !waterBool[idx + W] ||
          !waterBool[idx - 2] || !waterBool[idx + 2] ||
          !waterBool[idx - W * 2] || !waterBool[idx + W * 2];
        if (nearDry) masks[o + 2] = 255;
      } else {
        const nearWet =
          waterBool[idx - 2] || waterBool[idx + 2] ||
          waterBool[idx - W * 2] || waterBool[idx + W * 2];
        if (nearWet) {
          albedo[o + 0] = Math.round(albedo[o + 0] * 0.72);
          albedo[o + 1] = Math.round(albedo[o + 1] * 0.76);
          albedo[o + 2] = Math.round(albedo[o + 2] * 0.80);
          masks[o + 1] = 0;
        }
      }
    }
  }

  return {
    width: W,
    height: H,
    albedo,
    masks,
    isWater(wx, wy) {
      const ix = clamp(Math.round(wx), 0, W - 1);
      const iy = clamp(Math.round(wy), 0, H - 1);
      return waterBool[iy * W + ix] === 1;
    },
    getGrassMask(wx, wy) {
      const ix = clamp(Math.round(wx), 0, W - 1);
      const iy = clamp(Math.round(wy), 0, H - 1);
      return masks[(iy * W + ix) * 4 + 1] / 255;
    },
  };
}

export function buildOnogoroStructures() {
  const scale = 1.0;

  // 1. Jumpable Orb White-and-Slate Port Gantry / Catwalk Deck (Z = 26)
  const orbGantry = new VoxelGrid();
  for (const px of [-36, 36]) {
    orbGantry.box(px - 6, -10, 0, px + 6, 10, 22, '#4a5460', MAT.METAL_SPEC, 0.05);
    orbGantry.box(px - 8, -12, 0, px + 8, 12, 4, '#c4ccd4', MAT.CONCRETE, 0.04);
  }
  orbGantry.box(-50, -14, 21, 50, 14, 26, '#c8d0d8', MAT.CONCRETE, 0.04);
  orbGantry.box(-48, -12, 26, 48, 12, 26, '#58626d', MAT.METAL_SPEC, 0.04);
  orbGantry.box(-48, -14, 26, 48, -13, 29, '#e0a938', MAT.RUST); // safety rail
  orbGantry.box(-48, 13, 26, 48, 14, 29, '#e0a938', MAT.RUST);

  // 2. Orb Coastal Defense Command Building (sleek white + gunmetal + cyan glass)
  function buildOrbCommand(heightZ = 32) {
    const g = new VoxelGrid();
    const W = 24, D = 20;
    g.box(-W, -D, 0, W, D, heightZ, '#cdd4dc', MAT.CONCRETE, 0.05);
    g.box(-W - 1, -D - 1, 0, W + 1, D + 1, 4, '#5a6470', MAT.METAL_SPEC, 0.04);
    for (let z = 8; z < heightZ - 6; z += 10) {
      g.box(-W + 4, D - 1, z, W - 4, D + 1, z + 4, '#367599', MAT.GLASS);
      g.box(-W + 4, -D - 1, z, W - 4, -D + 1, z + 4, '#367599', MAT.GLASS);
    }
    g.box(-W + 2, -D + 2, heightZ, W - 2, D - 2, heightZ + 2, '#626c78', MAT.METAL_SPEC, 0.04);
    g.cylinderZ(6, 0, heightZ + 2, heightZ + 9, 6.0, '#dce2e8', MAT.ARMOR_MATTE); // radar dome
    g.box(-14, -8, heightZ + 2, -6, 6, heightZ + 7, '#4c5662', MAT.METAL_SPEC);
    return g.bake(scale);
  }

  // 3. White-Concrete Coastal Artillery Bunker facing the sea
  const orbBunker = new VoxelGrid();
  orbBunker.box(-16, -12, 0, 16, 12, 13, '#c8d0d6', MAT.CONCRETE, 0.06);
  orbBunker.box(-18, -14, 11, 18, 14, 16, '#dde2e8', MAT.CONCRETE, 0.04);
  orbBunker.carveBox(-11, 9, 6, 11, 15, 10);
  orbBunker.box(-11, 8, 6, 11, 9, 10, '#182430', MAT.METAL_SPEC);
  orbBunker.box(-10, -6, 16, -4, 4, 19, '#4c6578', MAT.METAL_SPEC);
  orbBunker.box(6, -6, 16, 8, -4, 24, '#3f4b56', MAT.METAL_SPEC);

  // 4. Port Shipping Container
  function buildOrbContainer(colorHex) {
    const g = new VoxelGrid();
    g.box(-18, -8, 0, 18, 8, 15, colorHex, MAT.METAL_SPEC, 0.04);
    for (let x = -15; x <= 15; x += 4) {
      g.box(x, -9, 1, x, 9, 14, colorHex, MAT.METAL_SPEC, 0.04);
    }
    g.box(-18, -8, 0, -17, -7, 15, '#3b444e', MAT.METAL_SPEC);
    g.box(17, 7, 0, 18, 8, 15, '#3b444e', MAT.METAL_SPEC);
    return g.bake(scale);
  }

  // 5. Dark Wet Basalt Sea Stack / Coastal Reef Rock
  function buildSeaRock(radius, heightZ) {
    const g = new VoxelGrid();
    g.box(-radius, -radius * 0.85, 0, radius, radius * 0.85, Math.floor(heightZ * 0.4), '#303b44', MAT.CONCRETE, 0.12);
    g.box(-radius + 4, -radius * 0.65, Math.floor(heightZ * 0.4), radius - 4, radius * 0.65, Math.floor(heightZ * 0.78), '#434d56', MAT.CONCRETE, 0.10);
    g.box(-radius + 8, -radius * 0.45, Math.floor(heightZ * 0.78), radius - 7, radius * 0.45, heightZ, '#566068', MAT.CONCRETE, 0.09);
    // White salty foam ring skirt right at waterline
    g.box(-radius - 1, -radius * 0.9, 0, radius + 1, radius * 0.9, 1, '#b8dce6', MAT.CONCRETE, 0.06);
    // Green coastal moss cap
    g.box(-radius + 9, -radius * 0.35, heightZ, radius - 9, radius * 0.35, heightZ + 1, '#3d6938', MAT.FOLIAGE, 0.10);
    return g.bake(scale);
  }

  // 6. White Naval Dock Floodlight Tower
  const orbFloodlight = new VoxelGrid();
  orbFloodlight.box(-2, -2, 0, 2, 2, 5, '#687480', MAT.CONCRETE);
  orbFloodlight.box(-1, -1, 5, 1, 1, 30, '#ccd4dc', MAT.METAL_SPEC);
  orbFloodlight.box(-4, -2, 29, 4, 2, 32, '#4c5662', MAT.METAL_SPEC);
  orbFloodlight.box(-3, 2, 29, 3, 3, 31, '#fff0c2', MAT.EMISSIVE_AMBER);

  return {
    orbGantry: orbGantry.bake(scale),
    orbCommandA: buildOrbCommand(32),
    orbCommandB: buildOrbCommand(24),
    orbBunker: orbBunker.bake(scale),
    orbContainerBlue: buildOrbContainer('#32587c'),
    orbContainerWhite: buildOrbContainer('#b8c2cc'),
    orbContainerOrange: buildOrbContainer('#b8632e'),
    seaRockLarge: buildSeaRock(20, 22),
    seaRockSmall: buildSeaRock(13, 14),
    orbFloodlight: orbFloodlight.bake(scale),
  };
}

// ======================== DAYLIGHT HARBOR METROPOLIS (NYC / TOKYO BAYFRONT) ========================
export function generateMetropolisMap() {
  const W = WORLD_W;
  const H = WORLD_H;
  const albedo = new Uint8Array(W * H * 4);
  const masks = new Uint8Array(W * H * 4); // R: waterMask, G: grassMask, B: waterEdgeFoam, A: roadMask
  const waterBool = new Uint8Array(W * H);

  // Avenue layout (matches buildMetropolisDestructibles block spacing cleanly!)
  // Major E-W avenues at y = 768 (half 58), y = 416 (half 38), y = 1120 (half 38)
  // Major N-S avenues at x = 768 (half 58), x = 416 (half 38), x = 1120 (half 38)
  // Far southern bayfront promenade: y = 1280..1302, water strictly at y > 1302 + small SE harbor indent
  const ewAves = [
    { c: 416, hw: 38, major: false },
    { c: 768, hw: 56, major: true },
    { c: 1120, hw: 38, major: false },
  ];
  const nsAves = [
    { c: 416, hw: 38, major: false },
    { c: 768, hw: 56, major: true },
    { c: 1120, hw: 38, major: false },
  ];

  // Single clean Central-West Fountain Pocket Park so all other blocks hold dense tight-packed skyscraper rows!
  const pocketParks = [
    { x0: 492, y0: 492, x1: 674, y1: 674 },
  ];

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const o = idx * 4;

      // Narrow scenic bayfront harbor strip along the far southern edge (NOT main focus!)
      const onPier = (y >= 1302 && y <= 1358) && (Math.abs(x - 560) < 22 || Math.abs(x - 960) < 22);
      const inSouthBay = !onPier && (y > 1302 || (x > 1190 && y > 1230));
      waterBool[idx] = inSouthBay ? 1 : 0;

      const nLarge = fbm2D(x * 0.012 + 5.1, y * 0.012 + 8.7, 2);
      const nMed = fbm2D(x * 0.045 + 14.3, y * 0.045 + 6.2, 2);
      const nFine = fbm2D(x * 0.18 + 11.2, y * 0.18 + 3.4, 1);

      if (inSouthBay) {
        albedo[o + 0] = 28;
        albedo[o + 1] = 88;
        albedo[o + 2] = 142;
        albedo[o + 3] = 255;
        masks[o + 0] = 255;
        masks[o + 1] = 0;
        masks[o + 2] = 0;
        masks[o + 3] = 0;
        continue;
      }

      // Harbor pier fingers & seawall promenade along far southern edge
      const onPromenade = onPier || (y >= 1274 && y <= 1302) || (x >= 1164 && x <= 1190 && y >= 1204) || (x >= 1164 && y >= 1204 && y <= 1230);
      if (onPromenade) {
        const tileSeam = (x % 14 === 0 || y % 14 === 0);
        const onHazard = (!onPier && y >= 1292 && y <= 1298) || (!onPier && x >= 1180 && x <= 1186 && y >= 1220);
        const onLip = (y >= 1298 && !onPier) || (onPier && (y >= 1354 || Math.abs(Math.abs(x - 560) - 22) < 3 || Math.abs(Math.abs(x - 960) - 22) < 3));
        const g = (nFine - 0.5) * 14;
        let r = (onPier ? 128 : 148) + g, gr = (onPier ? 120 : 154) + g, b = (onPier ? 110 : 162) + g;
        if (tileSeam) { r *= 0.84; gr *= 0.84; b *= 0.85; }
        if (onHazard) {
          const st = (Math.floor((x + y) / 9) % 2) === 0;
          r = st ? 212 : 42; gr = st ? 172 : 44; b = st ? 44 : 48;
        } else if (onLip) {
          r = 68 + g * 0.5; gr = 74 + g * 0.5; b = 82 + g * 0.5;
        }
        albedo[o + 0] = clamp(Math.round(r), 0, 255);
        albedo[o + 1] = clamp(Math.round(gr), 0, 255);
        albedo[o + 2] = clamp(Math.round(b), 0, 255);
        albedo[o + 3] = 255;
        masks[o + 0] = 0; masks[o + 1] = 0; masks[o + 2] = 0; masks[o + 3] = 0;
        continue;
      }

      let onEW = null, onNS = null;
      let nearSidewalk = false;
      for (const a of ewAves) {
        const d = Math.abs(y - a.c);
        if (d < a.hw) onEW = a;
        else if (d < a.hw + 20) nearSidewalk = true;
      }
      for (const a of nsAves) {
        const d = Math.abs(x - a.c);
        if (d < a.hw) onNS = a;
        else if (d < a.hw + 20) nearSidewalk = true;
      }

      const onRoad = !!(onEW || onNS);
      let r, gr, b;
      let grassMask = 0;

      if (onRoad) {
        // Rich slate-charcoal asphalt with longitudinal tire-wear darkening tracks & micro aggregate
        const grain = (nFine - 0.5) * 16 + (nLarge - 0.5) * 12 + (nMed - 0.5) * 8;
        r = 54 + grain;
        gr = 60 + grain;
        b = 68 + grain * 1.05;

        const dEW = onEW ? Math.abs(y - onEW.c) : 999;
        const dNS = onNS ? Math.abs(x - onNS.c) : 999;

        // Tire-wear tracks & subtle curb drop-shadow along sidewalks
        if (onEW && !onNS) {
          if (Math.abs(dEW - 14) < 5 || Math.abs(dEW - 40) < 5) { r -= 7; gr -= 7; b -= 6; }
          if (dEW > onEW.hw - 5) { r *= 0.72; gr *= 0.74; b *= 0.78; }
        } else if (onNS && !onEW) {
          if (Math.abs(dNS - 14) < 5 || Math.abs(dNS - 40) < 5) { r -= 7; gr -= 7; b -= 6; }
          if (dNS > onNS.hw - 5) { r *= 0.72; gr *= 0.74; b *= 0.78; }
        }

        // Occasional round manhole covers on avenues
        if ((Math.abs((x % 160) - 80) < 5 && Math.abs((y % 160) - 80) < 5)) {
          r = 42; gr = 46; b = 52;
        }

        // Crisp double-yellow avenue centerlines outside intersections
        if (onEW && !onNS && Math.abs(dEW - 2.6) < 1.3) {
          r = 228; gr = 188; b = 62;
        } else if (onNS && !onEW && Math.abs(dNS - 2.6) < 1.3) {
          r = 228; gr = 188; b = 62;
        }

        // White dashed lane dividers on major avenues
        if (onEW && !onNS && onEW.major && Math.abs(dEW - 28) < 1.2 && (Math.floor(x / 18) % 2 === 0)) {
          r = 224; gr = 228; b = 232;
        } else if (onNS && !onEW && onNS.major && Math.abs(dNS - 28) < 1.2 && (Math.floor(y / 18) % 2 === 0)) {
          r = 224; gr = 228; b = 232;
        }

        // Zebra crosswalks + painted white STOP bars at intersection approaches
        if (onEW && !onNS) {
          for (const a of nsAves) {
            const ad = Math.abs(x - a.c);
            if (Math.abs(ad - (a.hw + 8)) < 7 && (Math.floor(y / 7) % 2 === 0)) {
              r = 228; gr = 232; b = 234;
            } else if (Math.abs(ad - (a.hw + 20)) < 2.2) {
              r = 216; gr = 220; b = 224;
            }
          }
        } else if (onNS && !onEW) {
          for (const a of ewAves) {
            const ad = Math.abs(y - a.c);
            if (Math.abs(ad - (a.hw + 8)) < 7 && (Math.floor(x / 7) % 2 === 0)) {
              r = 228; gr = 232; b = 234;
            } else if (Math.abs(ad - (a.hw + 20)) < 2.2) {
              r = 216; gr = 220; b = 224;
            }
          }
        }
      } else if (nearSidewalk) {
        // Warm granite sidewalk slabs with curb edge highlight & occasional tree-planter soil squares
        const seam = (x % 16 === 0 || y % 16 === 0);
        const checker = ((Math.floor(x / 16) + Math.floor(y / 16)) % 2 === 0) ? 5 : -4;
        const grain = (nFine - 0.5) * 10 + (nLarge - 0.5) * 10 + checker;
        r = 128 + grain;
        gr = 131 + grain;
        b = 136 + grain;
        if (seam) { r *= 0.80; gr *= 0.81; b *= 0.82; }
        // Soil planter beds under boulevard trees along main avenues
        const nearEWPlanter = (Math.abs(y - 696) < 7 || Math.abs(y - 840) < 7) && (x > 480 && x < 1050 && Math.abs((x - 512) % 64) < 7 && Math.abs(x - 768) > 74);
        const nearNSPlanter = (Math.abs(x - 696) < 7 || Math.abs(x - 840) < 7) && (y > 490 && y < 1050 && Math.abs((y - 512) % 96) < 7 && Math.abs(y - 768) > 74);
        if (nearEWPlanter || nearNSPlanter) {
          r = 68 + grain * 0.5; gr = 86 + grain * 0.5; b = 52 + grain * 0.4;
          grassMask = 0.85;
        }
      } else {
        let matchedPark = null;
        for (const pk of pocketParks) {
          if (x >= pk.x0 && x <= pk.x1 && y >= pk.y0 && y <= pk.y1) { matchedPark = pk; break; }
        }
        const grain = (nFine - 0.5) * 12 + (nLarge - 0.5) * 12;
        if (matchedPark) {
          const pcx = (matchedPark.x0 + matchedPark.x1) * 0.5;
          const pcy = (matchedPark.y0 + matchedPark.y1) * 0.5;
          const dxp = x - pcx, dyp = y - pcy;
          const distC = Math.hypot(dxp, dyp);
          const onEdge = x < matchedPark.x0 + 5 || x > matchedPark.x1 - 5 || y < matchedPark.y0 + 5 || y > matchedPark.y1 - 5;
          const onWalk = Math.abs(dxp) < 7 || Math.abs(dyp) < 7;
          if (distC < 14) {
            // Central sparkling urban park fountain!
            if (distC > 11) { r = 178 + grain * 0.4; gr = 182 + grain * 0.4; b = 188 + grain * 0.4; }
            else { r = 56 + (nFine - 0.5) * 16; gr = 148 + (nFine - 0.5) * 18; b = 208 + (nFine - 0.5) * 20; }
          } else if (onEdge || onWalk || (distC >= 14 && distC < 20)) {
            const tile = (x % 10 === 0 || y % 10 === 0);
            r = 144 + grain * 0.5; gr = 142 + grain * 0.5; b = 136 + grain * 0.5;
            if (tile) { r *= 0.85; gr *= 0.85; b *= 0.85; }
          } else {
            // Textured lawn with real swaying pixel grass + hedge clusters!
            const canopy = fbm2D(x * 0.08 + 2.3, y * 0.08 + 7.1, 2);
            if (canopy > 0.60) { r = 38 + grain * 0.7; gr = 82 + grain * 0.9; b = 38 + grain * 0.6; }
            else if (canopy > 0.50) { r = 52 + grain * 0.8; gr = 108 + grain * 0.9; b = 48 + grain * 0.6; }
            else { r = 68 + grain * 0.9; gr = 118 + grain; b = 58 + grain * 0.7; }
            grassMask = 0.85;
          }
        } else {
          // Warm architectural granite/slate courtyard plazas (eliminates sterile graph paper!)
          const tx = Math.floor(x / 24), ty = Math.floor(y / 24);
          const tileTone = (fbm2D(tx * 0.43, ty * 0.43, 2) - 0.5) * 22;
          const alt = ((tx + ty) % 2 === 0) ? 4 : -4;
          const tile = (x % 24 === 0 || y % 24 === 0);
          r = 108 + tileTone + alt + grain * 0.7;
          gr = 110 + tileTone + alt + grain * 0.7;
          b = 116 + tileTone + alt + grain * 0.75;
          if (tile) { r *= 0.82; gr *= 0.82; b *= 0.84; }
        }
      }

      albedo[o + 0] = clamp(Math.round(r), 0, 255);
      albedo[o + 1] = clamp(Math.round(gr), 0, 255);
      albedo[o + 2] = clamp(Math.round(b), 0, 255);
      albedo[o + 3] = 255;

      masks[o + 0] = 0;
      masks[o + 1] = clamp(Math.round(grassMask * 255), 0, 255);
      masks[o + 2] = 0;
      masks[o + 3] = onRoad ? 255 : 0;
    }
  }

  // Bay shoreline foam mask
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      const idx = y * W + x;
      if (!waterBool[idx]) continue;
      if (!waterBool[idx - 1] || !waterBool[idx + 1] || !waterBool[idx - W] || !waterBool[idx + W] ||
          !waterBool[idx - W * 3] || !waterBool[idx - 3]) {
        masks[idx * 4 + 2] = 255;
      }
    }
  }

  return {
    width: W,
    height: H,
    albedo,
    masks,
    isWater(wx, wy) {
      const ix = clamp(Math.round(wx), 0, W - 1);
      const iy = clamp(Math.round(wy), 0, H - 1);
      return waterBool[iy * W + ix] === 1;
    },
    getGrassMask(wx, wy) {
      const ix = clamp(Math.round(wx), 0, W - 1);
      const iy = clamp(Math.round(wy), 0, H - 1);
      return masks[(iy * W + ix) * 4 + 1] / 255;
    },
  };
}

// Helper: hollow modular building tier generator at true 18m MS scale
// scale = 1.5 -> 1 voxel = 1.5 world units; 2 stories ≈ 12 world units ≈ 8 voxels (z: 0..7)
function _bakeMetroTier({
  halfX, halfY, hVox, scale = 1.5, wallColor, trimColor, glassColor, roofColor = null,
  matWall = MAT.CONCRETE, isBase = false, isTop = false, damaged = false,
  hasAwning = false, awningColor = '#c94938', hasHelipad = false, hasSpire = false,
  hasWaterTower = false, hasNeon = false, hasDiagBand = false,
  seed = 1,
}) {
  const g = new VoxelGrid();
  const rng = createRng(seed);

  // Solid outer shell
  g.box(-halfX, -halfY, 0, halfX, halfY, hVox, wallColor, matWall, damaged ? 0.09 : 0.04);
  // Hollow interior to keep voxel count lean for mobile WebGL2!
  if (halfX > 3 && halfY > 3 && hVox > 2) {
    g.carveBox(-halfX + 2, -halfY + 2, 1, halfX - 2, halfY - 2, hVox - 1);
  }

  // Dense story window bands (1 story ≈ 4 voxels = 6 world units at scale 1.5!)
  const storyH = 4;
  for (let z = 1; z < hVox; z++) {
    const inStoryRow = (z % storyH) === 1 || (z % storyH) === 2;
    if (z % storyH === 0) {
      // Concrete floor spandrel / mullion ledge
      g.box(-halfX, -halfY, z, halfX, halfY, z, trimColor, MAT.CONCRETE, 0.03);
    }
    if (inStoryRow) {
      for (let x = -halfX + 2; x <= halfX - 2; x += 3) {
        g.box(x, halfY, z, Math.min(halfX - 2, x + 1), halfY, z, glassColor, MAT.GLASS);
        g.box(x, -halfY, z, Math.min(halfX - 2, x + 1), -halfY, z, glassColor, MAT.GLASS);
      }
      for (let y = -halfY + 2; y <= halfY - 2; y += 3) {
        g.box(halfX, y, z, halfX, Math.min(halfY - 2, y + 1), z, glassColor, MAT.GLASS);
        g.box(-halfX, y, z, -halfX, Math.min(halfY - 2, y + 1), z, glassColor, MAT.GLASS);
      }
    }
  }

  // Ground lobby columns / shopfront awning
  if (isBase) {
    g.box(-halfX, -halfY, 0, halfX, halfY, 0, '#5a6068', MAT.CONCRETE, 0.04);
    g.carveBox(-3, halfY - 1, 0, 3, halfY + 1, 2);
    g.box(-3, halfY - 1, 0, 3, halfY - 1, 2, '#1f2b36', MAT.GLASS);
    if (hasAwning) {
      g.box(-halfX + 1, halfY + 1, 3, halfX - 1, halfY + 2, 3, awningColor, MAT.ARMOR_MATTE);
      g.box(-halfX + 2, halfY + 1, 2, halfX - 2, halfY + 1, 2, '#f5d27a', MAT.EMISSIVE_AMBER);
    }
  }

  // Optional dark graphite diagonal structural accent bands (emerald corporate towers!)
  if (hasDiagBand) {
    g.box(-halfX, halfY, 0, -halfX + 1, halfY, hVox, '#2b3440', MAT.METAL_SPEC);
    g.box(halfX - 1, halfY, 0, halfX, halfY, hVox, '#2b3440', MAT.METAL_SPEC);
    g.box(-halfX, halfY, Math.floor(hVox * 0.5), halfX, halfY, Math.floor(hVox * 0.5), '#364452', MAT.METAL_SPEC);
  }

  // Optional Tokyo vertical neon accent signboard on commercial mid-rise facades!
  if (hasNeon && !isTop) {
    const nx = seed % 2 === 0 ? (halfX + 1) : (-halfX - 1);
    const nCol = seed % 3 === 0 ? '#42f2ff' : '#ff9c38';
    const nMat = seed % 3 === 0 ? MAT.EMISSIVE_CYAN : MAT.EMISSIVE_AMBER;
    g.box(nx, 2, 2, nx, 2, hVox - 1, nCol, nMat);
    g.box(nx, 3, 2, nx, 3, hVox - 1, '#323842', MAT.METAL_SPEC);
  }

  // Rooftop parapet, HVAC mechanical units, optional helipad, NYC water tower or spire
  if (isTop) {
    const rCol = roofColor || '#68727c';
    g.box(-halfX, -halfY, hVox, halfX, halfY, hVox, rCol, MAT.CONCRETE, 0.05);
    g.box(-halfX, -halfY, hVox + 1, halfX, -halfY, hVox + 1, trimColor, MAT.CONCRETE);
    g.box(-halfX, halfY, hVox + 1, halfX, halfY, hVox + 1, trimColor, MAT.CONCRETE);
    g.box(-halfX, -halfY, hVox + 1, -halfX, halfY, hVox + 1, trimColor, MAT.CONCRETE);
    g.box(halfX, -halfY, hVox + 1, halfX, halfY, hVox + 1, trimColor, MAT.CONCRETE);
    if (hasHelipad) {
      g.box(-5, -5, hVox, 5, 5, hVox, '#4b525a', MAT.CONCRETE);
      g.box(-3, -3, hVox, -2, 3, hVox, '#f0c442', MAT.ARMOR_MATTE);
      g.box(2, -3, hVox, 3, 3, hVox, '#f0c442', MAT.ARMOR_MATTE);
      g.box(-2, 0, hVox, 2, 0, hVox, '#f0c442', MAT.ARMOR_MATTE);
    } else if (hasWaterTower) {
      // Classic NYC rooftop wooden water tower on steel legs!
      for (const lx of [-halfX + 4, -halfX + 7]) for (const ly of [-halfY + 4, -halfY + 7]) {
        g.box(lx, ly, hVox + 1, lx, ly, hVox + 3, '#3c4046', MAT.METAL_SPEC);
      }
      g.box(-halfX + 3, -halfY + 3, hVox + 4, -halfX + 8, -halfY + 8, hVox + 7, '#7d563c', MAT.RUST, 0.08);
      g.box(-halfX + 4, -halfY + 4, hVox + 8, -halfX + 7, -halfY + 7, hVox + 8, '#5a3d2a', MAT.RUST);
    } else {
      g.box(-halfX + 3, -halfY + 3, hVox + 1, -halfX + 8, -halfY + 7, hVox + 3, '#7e868e', MAT.METAL_SPEC, 0.04);
      g.box(halfX - 6, halfY - 5, hVox + 1, halfX - 3, halfY - 2, hVox + 2, '#929aa4', MAT.METAL_SPEC);
    }
    if (hasSpire) {
      g.box(0, 0, hVox + 1, 0, 0, hVox + 9, '#d6dce2', MAT.METAL_SPEC);
      g.set(0, 0, hVox + 10, '#ff4030', MAT.EMISSIVE_AMBER);
    }
  }

  // Damaged variant: jagged corner blowouts, shattered dark glass voids, exposed rusted rebar!
  if (damaged) {
    const cx = rng() < 0.5 ? halfX : -halfX;
    const cy = rng() < 0.5 ? halfY : -halfY;
    const sx = cx > 0 ? 1 : -1;
    const sy = cy > 0 ? 1 : -1;
    g.carveBox(cx - sx * 4, cy - sy * 4, Math.max(1, hVox - 4), cx + sx, cy + sy, hVox + 2);
    g.carveBox(-sx * 2, halfY - 1, Math.max(1, Math.floor(hVox * 0.3)), sx * 4, halfY + 1, Math.min(hVox, Math.floor(hVox * 0.85)));
    // Dark charred interior lip & exposed rusted I-beams / rebar
    for (let i = 0; i < 4; i++) {
      const rx = cx - sx * (1 + i);
      const ry = cy - sy * Math.floor(rng() * 3);
      g.box(rx, ry, Math.max(1, hVox - 3), rx, ry, hVox + 2 + Math.floor(rng() * 2), '#4e3528', MAT.RUST);
    }
    g.box(-halfX + 1, -halfY + 1, 1, halfX - 1, halfY - 1, 1, '#323438', MAT.CONCRETE, 0.08);
  }

  return g.bake(scale);
}

function _bakeRubbleMound(halfX, halfY, hMax, scale = 1.5, seed = 42) {
  const g = new VoxelGrid();
  const rng = createRng(seed);
  g.box(-halfX, -halfY, 0, halfX, halfY, 1, '#585c62', MAT.CONCRETE, 0.12);
  g.box(-halfX + 2, -halfY + 2, 1, halfX - 2, halfY - 2, 2, '#4a4e54', MAT.CONCRETE, 0.14);
  for (let i = 0; i < 10; i++) {
    const bx = Math.round((rng() - 0.5) * halfX * 1.4);
    const by = Math.round((rng() - 0.5) * halfY * 1.4);
    const bw = 2 + Math.floor(rng() * 3);
    const bh = 2 + Math.floor(rng() * Math.max(1, hMax - 1));
    g.box(bx - bw, by - bw, 0, bx + bw, by + bw, bh, rng() < 0.35 ? '#3e3d3c' : '#6c7076', MAT.CONCRETE, 0.12);
  }
  for (let i = 0; i < 5; i++) {
    const rx = Math.round((rng() - 0.5) * halfX * 1.2);
    const ry = Math.round((rng() - 0.5) * halfY * 1.2);
    g.box(rx, ry, 1, rx, ry, hMax + 2 + Math.floor(rng() * 2), '#5e3626', MAT.RUST);
  }
  return g.bake(scale);
}

export function buildMetropolisStructures() {
  const S = 1.5; // 18m MS = 32 units (~21.3 voxels) = 5-6 stories (~4 voxels/story)
  const mkPair = (cfg) => ({
    intact: _bakeMetroTier({ ...cfg, damaged: false, scale: S }),
    dmg: _bakeMetroTier({ ...cfg, damaged: true, scale: S }),
  });

  // Style A: Sleek Silver-Blue Glass Curtain-Wall Skyscraper (footprint ~48x39 world units, tier h = 12)
  const glassBase = mkPair({ halfX: 15, halfY: 12, hVox: 7, wallColor: '#b2c0cc', trimColor: '#c2ced8', glassColor: '#4ca2e6', matWall: MAT.METAL_SPEC, isBase: true, seed: 101 });
  const glassMid  = mkPair({ halfX: 15, halfY: 12, hVox: 7, wallColor: '#bac8d4', trimColor: '#cad6e0', glassColor: '#5cb0f0', matWall: MAT.METAL_SPEC, seed: 102 });
  const glassTop  = mkPair({ halfX: 15, halfY: 12, hVox: 8, wallColor: '#c2d0dc', trimColor: '#d0dce4', glassColor: '#6abcf6', roofColor: '#586472', matWall: MAT.METAL_SPEC, isTop: true, hasHelipad: true, hasSpire: true, seed: 103 });

  // Style B: Warm NYC Terracotta / Limestone Office Tower (rooftop wooden water tower!)
  const officeBase = mkPair({ halfX: 14, halfY: 12, hVox: 7, wallColor: '#b88464', trimColor: '#8d7460', glassColor: '#3e84a8', isBase: true, hasAwning: true, awningColor: '#2a5a8c', seed: 201 });
  const officeMid  = mkPair({ halfX: 14, halfY: 12, hVox: 7, wallColor: '#c69a7c', trimColor: '#9c826e', glassColor: '#4890b4', seed: 202 });
  const officeTop  = mkPair({ halfX: 14, halfY: 12, hVox: 8, wallColor: '#cca88c', trimColor: '#967c68', glassColor: '#529ac0', roofColor: '#6a625c', isTop: true, hasWaterTower: true, seed: 203 });

  // Style C: Compact 5-6F Tokyo Commercial / Neon Mid-Rise (MS-height!)
  const aptBase = mkPair({ halfX: 12, halfY: 10, hVox: 7, wallColor: '#c4bdb2', trimColor: '#8e8c88', glassColor: '#4c88aa', isBase: true, hasAwning: true, awningColor: '#cc4b37', hasNeon: true, seed: 301 });
  const aptMid  = mkPair({ halfX: 12, halfY: 10, hVox: 7, wallColor: '#cfc8bc', trimColor: '#989690', glassColor: '#5894b8', hasNeon: true, seed: 302 });
  const aptTop  = mkPair({ halfX: 12, halfY: 10, hVox: 7, wallColor: '#d4cec4', trimColor: '#8e8e8a', glassColor: '#609ec0', roofColor: '#666c72', isTop: true, seed: 303 });

  // Style D: Emerald-Teal Steel Corporate Twin-Wing Tower (diagonal structural accents!)
  const wingBase = mkPair({ halfX: 9, halfY: 12, hVox: 7, wallColor: '#667a8a', trimColor: '#90a4b4', glassColor: '#389ea6', matWall: MAT.METAL_SPEC, isBase: true, hasDiagBand: true, seed: 401 });
  const wingMid  = mkPair({ halfX: 9, halfY: 12, hVox: 7, wallColor: '#728898', trimColor: '#9ab0be', glassColor: '#42acb4', matWall: MAT.METAL_SPEC, hasDiagBand: true, seed: 402 });
  const wingTop  = mkPair({ halfX: 9, halfY: 12, hVox: 8, wallColor: '#7e94a4', trimColor: '#a6bac8', glassColor: '#4eb8c0', roofColor: '#4d5c68', matWall: MAT.METAL_SPEC, isTop: true, hasSpire: true, hasDiagBand: true, seed: 403 });

  // True-Scale 3D Boulevard Tree (height ~10-11 world units -> reaches MS hip/waist!)
  const metroTree = new VoxelGrid();
  metroTree.box(-2, -2, 0, 2, 2, 1, '#989ca2', MAT.CONCRETE); // concrete planter rim
  metroTree.box(-1, -1, 1, 1, 1, 1, '#4c3e2e', MAT.CONCRETE); // soil
  metroTree.box(0, 0, 1, 0, 0, 5, '#5a3e2b', MAT.RUST);        // trunk
  metroTree.ellipsoid(0, 0, 7.5, 4.2, 4.0, 3.0, '#3a7a3a', MAT.FOLIAGE);
  metroTree.ellipsoid(-1, 1, 8.8, 2.8, 2.6, 2.2, '#4f9948', MAT.FOLIAGE);
  metroTree.ellipsoid(1.5, -1, 7.2, 2.5, 2.4, 2.0, '#2e6430', MAT.FOLIAGE);

  // Outer Skyline Backdrop Towers (lean hollow scale=2.5 purely for non-playable horizon framing!)
  const mkBackdrop = (hx, hy, hz, wCol, tCol, gCol, seed) => {
    const g = new VoxelGrid();
    g.box(-hx, -hy, 0, hx, hy, hz, wCol, MAT.CONCRETE, 0.03);
    g.carveBox(-hx + 1, -hy + 1, 1, hx - 1, hy - 1, hz - 1);
    for (let z = 3; z < hz - 1; z += 3) {
      g.box(-hx, -hy, z, hx, hy, z, gCol, MAT.GLASS);
      if (z % 9 === 0) g.box(-hx, -hy, z + 1, hx, hy, z + 1, tCol, MAT.CONCRETE);
    }
    g.box(-hx + 2, -hy + 2, hz + 1, hx - 2, hy - 2, hz + 3, tCol, MAT.METAL_SPEC);
    g.set(0, 0, hz + 4, '#ff4030', MAT.EMISSIVE_AMBER);
    return g.bake(2.5);
  };

  // True-Scale Modern City Streetlamp (height = 11 world units -> reaches MS knee/waist!)
  const metroLamp = new VoxelGrid();
  metroLamp.box(-1, -1, 0, 1, 1, 2, '#5a626a', MAT.CONCRETE);
  metroLamp.set(0, 0, 3, '#464e58', MAT.METAL_SPEC);
  metroLamp.box(0, 0, 3, 0, 0, 10, '#626c76', MAT.METAL_SPEC);
  metroLamp.box(0, 0, 10, 0, 3, 10, '#626c76', MAT.METAL_SPEC);
  metroLamp.set(0, 3, 9, '#fff2c8', MAT.EMISSIVE_AMBER);

  // Modern Urban Elevated Expressway Overpass (legacy fallback deck)
  const metroOverpass = new VoxelGrid();
  for (const px of [-36, 36]) {
    metroOverpass.box(px - 5, -9, 0, px + 5, 9, 15, '#8a929c', MAT.CONCRETE, 0.04);
  }
  metroOverpass.box(-54, -15, 14, 54, 15, 17, '#9aa2ac', MAT.CONCRETE, 0.04);
  metroOverpass.box(-52, -13, 17, 52, 13, 18, '#525962', MAT.CONCRETE, 0.04);
  metroOverpass.box(-48, -1, 18, 48, 1, 18, '#e2b84a', MAT.CONCRETE);
  metroOverpass.box(-54, -15, 18, 54, -14, 20, '#bac2cc', MAT.CONCRETE);
  metroOverpass.box(-54, 14, 18, 54, 15, 20, '#bac2cc', MAT.CONCRETE);

  // === COMPLETE CONTINUOUS ELEVATED HIGHWAY MODULAR PACK (scale = 1.0, deck Z = 18) ===
  const _mkDeckStraight = (isNS, len = 120, piers = true) => {
    const g = new VoxelGrid();
    const hl = Math.round(len * 0.5);
    const hw = 15;
    if (!isNS) {
      if (piers) for (const px of [-hl * 0.55, hl * 0.55]) {
        g.box(px - 3, -5, 0, px + 3, 5, 14, '#7d8590', MAT.CONCRETE, 0.05);
        g.box(px - 4, -11, 13, px + 4, 11, 15, '#8e96a0', MAT.CONCRETE, 0.04);
      }
      g.box(-hl, -hw, 15, hl, hw, 17, '#8e96a0', MAT.CONCRETE, 0.04);
      g.box(-hl, -hw + 2, 18, hl, hw - 2, 18, '#464d56', MAT.CONCRETE, 0.05);
      g.box(-hl, -1, 18, hl, 0, 18, '#e6b842', MAT.CONCRETE);
      g.box(-hl, -hw, 18, hl, -hw + 1, 20, '#bcc4ce', MAT.CONCRETE, 0.03);
      g.box(-hl, hw - 1, 18, hl, hw, 20, '#bcc4ce', MAT.CONCRETE, 0.03);
    } else {
      if (piers) for (const py of [-hl * 0.55, hl * 0.55]) {
        g.box(-5, py - 3, 0, 5, py + 3, 14, '#7d8590', MAT.CONCRETE, 0.05);
        g.box(-11, py - 4, 13, 11, py + 4, 15, '#8e96a0', MAT.CONCRETE, 0.04);
      }
      g.box(-hw, -hl, 15, hw, hl, 17, '#8e96a0', MAT.CONCRETE, 0.04);
      g.box(-hw + 2, -hl, 18, hw - 2, hl, 18, '#464d56', MAT.CONCRETE, 0.05);
      g.box(-1, -hl, 18, 0, hl, 18, '#e6b842', MAT.CONCRETE);
      g.box(-hw, -hl, 18, -hw + 1, hl, 20, '#bcc4ce', MAT.CONCRETE, 0.03);
      g.box(hw - 1, -hl, 18, hw, hl, 20, '#bcc4ce', MAT.CONCRETE, 0.03);
    }
    return g.bake(1.0);
  };

  // West smooth sloped On-Ramp: x = -55 (z=0) -> x = +55 (z=18)
  const hwRampEW = new VoxelGrid();
  for (let x = -55; x <= 55; x++) {
    const t = (x + 55) / 110;
    const zTop = Math.round(t * 18);
    // Solid concrete embankment wall underneath ramp
    hwRampEW.box(x, -15, Math.max(0, zTop - 2), x, 15, zTop, '#8d959f', MAT.CONCRETE, 0.03);
    if (zTop > 2) {
      hwRampEW.box(x, -14, 0, x, -12, zTop - 1, '#78808a', MAT.CONCRETE, 0.04);
      hwRampEW.box(x, 12, 0, x, 14, zTop - 1, '#78808a', MAT.CONCRETE, 0.04);
      if ((x + 55) % 28 === 0) hwRampEW.box(x - 2, -13, 0, x + 2, 13, zTop - 2, '#6a727c', MAT.CONCRETE);
    }
    hwRampEW.box(x, -13, zTop, x, 13, zTop, '#464d56', MAT.CONCRETE, 0.04);
    hwRampEW.set(x, 0, zTop, '#e6b842', MAT.CONCRETE);
    hwRampEW.box(x, -15, zTop, x, -14, zTop + 2, '#bcc4ce', MAT.CONCRETE);
    hwRampEW.box(x, 14, zTop, x, 15, zTop + 2, '#bcc4ce', MAT.CONCRETE);
  }

  // South smooth sloped Off-Ramp: y = -55 (z=18) -> y = +55 (z=0)
  const hwRampNS = new VoxelGrid();
  for (let y = -55; y <= 55; y++) {
    const t = (y + 55) / 110;
    const zTop = Math.round((1 - t) * 18);
    hwRampNS.box(-15, y, Math.max(0, zTop - 2), 15, y, zTop, '#8d959f', MAT.CONCRETE, 0.03);
    if (zTop > 2) {
      hwRampNS.box(-14, y, 0, -12, y, zTop - 1, '#78808a', MAT.CONCRETE, 0.04);
      hwRampNS.box(12, y, 0, 14, y, zTop - 1, '#78808a', MAT.CONCRETE, 0.04);
      if ((y + 55) % 28 === 0) hwRampNS.box(-13, y - 2, 0, 13, y + 2, zTop - 2, '#6a727c', MAT.CONCRETE);
    }
    hwRampNS.box(-13, y, zTop, 13, y, zTop, '#464d56', MAT.CONCRETE, 0.04);
    hwRampNS.set(0, y, zTop, '#e6b842', MAT.CONCRETE);
    hwRampNS.box(-15, y, zTop, -14, y, zTop + 2, '#bcc4ce', MAT.CONCRETE);
    hwRampNS.box(14, y, zTop, 15, y, zTop + 2, '#bcc4ce', MAT.CONCRETE);
  }

  // Smooth 90° Elevated Curved Turn (centered at local (0,0), curve center at (-60, +60)?
  // Specifically connects West (-60, 0) moving +X into South (0, +60) moving +Y around pivot (-60, +60) radius 60!)
  const hwTurnNE = new VoxelGrid();
  const R = 60;
  for (let a = 0; a <= 90; a += 1.2) {
    const rad = (-90 + a) * (Math.PI / 180);
    const cx = -R + Math.cos(rad) * R;
    const cy = R + Math.sin(rad) * R;
    const nx = Math.cos(rad), ny = Math.sin(rad);
    for (let w = -15; w <= 15; w++) {
      const px = Math.round(cx + nx * w);
      const py = Math.round(cy + ny * w);
      const isEdge = Math.abs(w) >= 14;
      const isLine = Math.abs(w) < 0.8;
      hwTurnNE.box(px, py, 15, px, py, 17, '#8e96a0', MAT.CONCRETE);
      hwTurnNE.set(px, py, 18, isLine ? '#e6b842' : (isEdge ? '#bcc4ce' : '#464d56'), MAT.CONCRETE);
      if (isEdge) {
        hwTurnNE.box(px, py, 19, px, py, 20, '#bcc4ce', MAT.CONCRETE);
      }
    }
    if (Math.abs(a - 25) < 1.3 || Math.abs(a - 65) < 1.3) {
      hwTurnNE.box(Math.round(cx) - 4, Math.round(cy) - 4, 0, Math.round(cx) + 4, Math.round(cy) + 4, 15, '#78808a', MAT.CONCRETE);
    }
  }

  // Overhead green highway route sign gantry spanning elevated EW deck
  const hwSignGantry = new VoxelGrid();
  hwSignGantry.box(-1, -16, 17, 1, -15, 31, '#4a525c', MAT.METAL_SPEC);
  hwSignGantry.box(-1, 15, 17, 1, 16, 31, '#4a525c', MAT.METAL_SPEC);
  hwSignGantry.box(-1, -16, 30, 1, 16, 31, '#58626e', MAT.METAL_SPEC);
  hwSignGantry.box(0, -10, 26, 0, 10, 30, '#1f6e4a', MAT.ARMOR_MATTE);
  hwSignGantry.box(1, -8, 28, 1, 8, 28, '#e8f0ec', MAT.EMISSIVE_CYAN);
  hwSignGantry.box(1, -5, 27, 1, 5, 27, '#e8f0ec', MAT.ARMOR_MATTE);

  return {
    glassBase: glassBase.intact, glassBaseDmg: glassBase.dmg,
    glassMid: glassMid.intact,   glassMidDmg: glassMid.dmg,
    glassTop: glassTop.intact,   glassTopDmg: glassTop.dmg,

    officeBase: officeBase.intact, officeBaseDmg: officeBase.dmg,
    officeMid: officeMid.intact,   officeMidDmg: officeMid.dmg,
    officeTop: officeTop.intact,   officeTopDmg: officeTop.dmg,

    aptBase: aptBase.intact, aptBaseDmg: aptBase.dmg,
    aptMid: aptMid.intact,   aptMidDmg: aptMid.dmg,
    aptTop: aptTop.intact,   aptTopDmg: aptTop.dmg,

    wingBase: wingBase.intact, wingBaseDmg: wingBase.dmg,
    wingMid: wingMid.intact,   wingMidDmg: wingMid.dmg,
    wingTop: wingTop.intact,   wingTopDmg: wingTop.dmg,

    rubbleStd: _bakeRubbleMound(14, 11, 3, S, 501),
    rubbleSmall: _bakeRubbleMound(11, 9, 3, S, 502),
    rubbleWing: _bakeRubbleMound(8, 11, 3, S, 503),

    metroLamp: metroLamp.bake(1.0),
    metroTree: metroTree.bake(1.0),
    metroOverpass: metroOverpass.bake(1.0),
    hwStraightEW: _mkDeckStraight(false, 120, true),
    hwStraightNS: _mkDeckStraight(true, 120, true),
    hwRampEW: hwRampEW.bake(1.0),
    hwRampNS: hwRampNS.bake(1.0),
    hwTurnNE: hwTurnNE.bake(1.0),
    hwSignGantry: hwSignGantry.bake(1.0),
    metroBackdropA: mkBackdrop(12, 10, 48, '#96aac0', '#cfd8e2', '#427fb8', 601),
    metroBackdropB: mkBackdrop(11, 9, 58, '#c2bbb0', '#dad4c8', '#3e6a82', 602),
    metroBackdropC: mkBackdrop(13, 10, 42, '#8696a8', '#b8c4d0', '#386f9e', 603),
  };
}

// Tiny 18m-scale fleeing urban vehicles (scale = 0.65 -> length ~6-9u, knee-high to Gundam!)
export function buildMetropolisVehicles() {
  const S = 0.65;
  const mkCar = (bodyCol, roofCol, opts = {}) => {
    const g = new VoxelGrid();
    const hl = opts.isBus ? 9 : (opts.isVan ? 6 : 6);
    const hw = opts.isBus ? 3 : 3;
    const hBody = opts.isBus ? 4 : (opts.isVan ? 3 : 2);
    g.box(-hl, -hw, 1, hl, hw, hBody, bodyCol, MAT.METAL_SPEC, 0.03);
    if (opts.isBus) {
      g.box(-hl, -hw, hBody + 1, hl, hw, hBody + 3, roofCol, MAT.ARMOR_MATTE);
      for (let x = -hl + 2; x <= hl - 2; x += 3) {
        g.set(x, -hw, hBody + 1, '#365e7e', MAT.GLASS);
        g.set(x, hw, hBody + 1, '#365e7e', MAT.GLASS);
      }
      g.box(hl, -hw + 1, hBody + 1, hl, hw - 1, hBody + 2, '#365e7e', MAT.GLASS);
    } else if (opts.isVan) {
      g.box(-hl, -hw, hBody + 1, hl - 1, hw, hBody + 2, roofCol, MAT.ARMOR_MATTE);
      g.box(hl - 2, -hw + 1, hBody + 1, hl - 1, hw - 1, hBody + 2, '#28445c', MAT.GLASS);
    } else {
      g.box(-3, -hw + 1, hBody + 1, 2, hw - 1, hBody + 2, roofCol, MAT.ARMOR_MATTE);
      g.box(2, -hw + 1, hBody + 1, 3, hw - 1, hBody + 2, '#28445c', MAT.GLASS);
      g.box(-4, -hw + 1, hBody + 1, -3, hw - 1, hBody + 2, '#28445c', MAT.GLASS);
    }
    // Wheels
    for (const wx of [-hl + 2, hl - 2]) for (const wy of [-hw, hw]) {
      g.set(wx, wy, 0, '#1a1e24', MAT.CONCRETE);
    }
    // Headlights (+X front) & taillights (-X rear)
    g.set(hl, -hw + 1, 1, '#fff2b0', MAT.EMISSIVE_AMBER);
    g.set(hl, hw - 1, 1, '#fff2b0', MAT.EMISSIVE_AMBER);
    g.set(-hl, -hw + 1, 1, '#ff3a28', MAT.EMISSIVE_AMBER);
    g.set(-hl, hw - 1, 1, '#ff3a28', MAT.EMISSIVE_AMBER);
    if (opts.taxi) g.set(0, 0, hBody + 3, '#fff08a', MAT.EMISSIVE_AMBER);
    if (opts.police) {
      g.set(0, -1, hBody + 3, '#ff2e2e', MAT.EMISSIVE_AMBER);
      g.set(0, 1, hBody + 3, '#2ecaff', MAT.EMISSIVE_CYAN);
    }
    return g.bake(S);
  };
  return {
    vehTaxi:   mkCar('#f2be22', '#f2be22', { taxi: true }),
    vehSedanA: mkCar('#d2d8de', '#c4ccd4'),
    vehSedanB: mkCar('#9e2b2b', '#8e2424'),
    vehVan:    mkCar('#e2e4e6', '#d6d8dc', { isVan: true }),
    vehBus:    mkCar('#2e6aa4', '#d8dee4', { isBus: true }),
    vehPolice: mkCar('#1c222a', '#e6eaee', { police: true }),
  };
}

// Seamless single-volume VoxelGrid builder with INTERIOR FLOOR SLABS & STEEL CORE COLUMNS!
// Baked at scale = 2.0 so per-voxel beam piercing, blast craters & interior exposure run at 60fps mobile!
export function createBuildingVoxelGrid({ halfX, halfY, hVox, style = 'glass', seed = 1 }) {
  // === ORB NAVAL BASE STYLES (Onogoro Island: low-slung MS hangar sheds, command, coastal bunkers!) ===
  if (style === 'orb_hangar') {
    const g = new VoxelGrid();
    // Concrete floor slab + yellow-black hazard apron strip
    g.box(-halfX, -halfY, 0, halfX, halfY, 0, '#5a6470', MAT.CONCRETE, 0.05);
    g.box(-halfX, halfY, 0, halfX, halfY, 1, '#c8d0d8', MAT.CONCRETE);
    for (let x = -halfX; x <= halfX; x += 2) {
      g.set(x, halfY, 0, ((Math.abs(x) % 4) === 0) ? '#d8a62e' : '#30363e', MAT.ARMOR_MATTE);
    }
    // Lower side & back reinforced concrete walls
    g.box(-halfX, -halfY, 1, halfX, halfY, 4, '#c4ccd4', MAT.CONCRETE, 0.04);
    // Beveled Quonset arched steel hangar roof with structural ribs every 4 voxels!
    for (let y = -halfY; y <= halfY; y++) {
      const ny = y / Math.max(1, halfY);
      const roofZ = Math.round(4 + (1 - ny * ny * 0.82) * (hVox - 4));
      const isRib = (Math.abs(y) % 4) === 0;
      g.box(-halfX, y, Math.max(4, roofZ - 1), halfX, y, roofZ, isRib ? '#74808e' : '#cdd6de', MAT.METAL_SPEC, 0.04);
    }
    // Hollow interior MS hangar bay (exposed instantly when roof/walls are blasted!)
    g.carveBox(-halfX + 1, -halfY + 1, 1, halfX - 1, halfY - 1, 4);
    for (let y = -halfY + 2; y <= halfY - 2; y++) {
      const ny = y / Math.max(1, halfY);
      const rz = Math.round(4 + (1 - ny * ny * 0.82) * (hVox - 4));
      if (rz > 4) g.carveBox(-halfX + 1, y, 4, halfX - 1, y, rz - 2);
    }
    // Interior steel ceiling ribs & corner columns
    for (let x = -halfX + 4; x <= halfX - 4; x += 6) {
      g.box(x, -halfY + 1, 1, x, -halfY + 1, 5, '#46505c', MAT.METAL_SPEC);
      g.box(x, halfY - 1, 1, x, halfY - 1, 5, '#46505c', MAT.METAL_SPEC);
      g.box(x, -halfY + 1, 5, x, halfY - 1, 5, '#4a5662', MAT.METAL_SPEC);
    }
    // Recessed dark-steel sliding hangar bay doors on south (+Y) face + amber beacons!
    g.box(-halfX + 4, halfY, 1, halfX - 4, halfY, 5, '#343e4a', MAT.METAL_SPEC, 0.05);
    for (let x = -halfX + 7; x <= halfX - 7; x += 4) {
      g.box(x, halfY, 1, x, halfY, 5, '#222a32', MAT.METAL_SPEC);
    }
    g.set(-halfX + 3, halfY, 6, '#ffae38', MAT.EMISSIVE_AMBER);
    g.set(halfX - 3, halfY, 6, '#ffae38', MAT.EMISSIVE_AMBER);
    g.box(-3, -1, hVox + 1, 3, 1, hVox + 1, '#586470', MAT.METAL_SPEC);
    return g;
  }
  if (style === 'orb_command') {
    const g = new VoxelGrid();
    g.box(-halfX, -halfY, 0, halfX, halfY, hVox, '#cdd4dc', MAT.CONCRETE, 0.04);
    g.carveBox(-halfX + 1, -halfY + 1, 1, halfX - 1, halfY - 1, hVox - 1);
    for (let z = 3; z < hVox - 1; z += 3) {
      g.box(-halfX + 1, -halfY + 1, z, halfX - 1, halfY - 1, z, '#5a6470', MAT.CONCRETE, 0.04);
    }
    g.box(-halfX, -halfY, 0, halfX, halfY, 1, '#56606c', MAT.METAL_SPEC);
    for (let z = 4; z < hVox - 2; z += 4) {
      g.box(-halfX + 2, halfY, z, halfX - 2, halfY, z + 1, '#3e84b0', MAT.GLASS);
      g.box(-halfX + 2, -halfY, z, halfX - 2, -halfY, z + 1, '#3e84b0', MAT.GLASS);
    }
    g.box(-halfX + 1, -halfY + 1, hVox, halfX - 1, halfY - 1, hVox, '#626c78', MAT.METAL_SPEC);
    g.cylinderZ(2, 0, hVox + 1, hVox + 4, 3.0, '#dce2e8', MAT.ARMOR_MATTE);
    g.box(-halfX + 3, -2, hVox + 1, -halfX + 3, -2, hVox + 6, '#aeb8c2', MAT.METAL_SPEC);
    g.set(-halfX + 3, -2, hVox + 7, '#ff4830', MAT.EMISSIVE_AMBER);
    return g;
  }
  if (style === 'orb_bunker') {
    const g = new VoxelGrid();
    g.box(-halfX, -halfY, 0, halfX, halfY, hVox - 1, '#c8d0d6', MAT.CONCRETE, 0.05);
    g.box(-halfX - 1, -halfY - 1, hVox - 1, halfX + 1, halfY + 1, hVox, '#dce2e8', MAT.CONCRETE, 0.04);
    g.carveBox(-halfX + 1, -halfY + 1, 1, halfX - 1, halfY - 1, hVox - 2);
    g.box(-halfX + 2, halfY, 2, halfX - 2, halfY, 3, '#1a2430', MAT.METAL_SPEC);
    g.box(-2, 0, hVox + 1, 2, 0, hVox + 2, '#5c6670', MAT.METAL_SPEC);
    return g;
  }

  const g = new VoxelGrid();
  const rng = createRng(seed);
  const palettes = {
    glass:       { wall: '#a8b8c8', trim: '#c8d6e2', glass: '#4ca2e6', roof: '#566270', matW: MAT.METAL_SPEC, spire: true, helipad: true },
    terracotta:  { wall: '#b87d5e', trim: '#8f6c56', glass: '#3e7ea2', roof: '#665b55', matW: MAT.CONCRETE, waterTower: true },
    tokyo_comm:  { wall: '#ccc4b6', trim: '#8e8a84', glass: '#4c88aa', roof: '#646a70', matW: MAT.CONCRETE, neon: true, awning: '#cc4b37' },
    emerald_corp:{ wall: '#5c7282', trim: '#8ea2b2', glass: '#389ea6', roof: '#4a5864', matW: MAT.METAL_SPEC, diag: true, crown: true },
    corner_shop: { wall: '#c6b49c', trim: '#887c70', glass: '#42728e', roof: '#68625c', matW: MAT.CONCRETE, awning: '#2d6fa0', neon: true },
    ruin:        { wall: '#72767b', trim: '#585c62', glass: '#2c3a44', roof: '#4a4d52', matW: MAT.CONCRETE, ruined: true },
  };
  const pal = palettes[style] || palettes.glass;

  // 1) Exterior architectural shell
  g.box(-halfX, -halfY, 0, halfX, halfY, hVox, pal.wall, pal.matW, pal.ruined ? 0.09 : 0.04);
  // 2) Hollow interior room cavity
  if (halfX > 2 && halfY > 2 && hVox > 3) {
    g.carveBox(-halfX + 1, -halfY + 1, 1, halfX - 1, halfY - 1, hVox - 1);
  }
  // 3) Interior structural skeleton: concrete floor slabs every 3 voxels + 4 dark-steel corner core columns!
  //    (Hidden until an exterior wall is breached by beams/explosives -> reveals real 3D interior rooms!)
  for (let z = 3; z < hVox - 1; z += 3) {
    g.box(-halfX + 1, -halfY + 1, z, halfX - 1, halfY - 1, z, '#5a5e64', MAT.CONCRETE, 0.06);
    if (halfX > 3 && halfY > 3) {
      // Leave central stairwell void so deep craters reveal vertical depth!
      g.carveBox(-1, -1, z, 1, 1, z);
    }
  }
  for (const cx of [-halfX + 2, halfX - 2]) {
    for (const cy of [-halfY + 2, halfY - 2]) {
      if (Math.abs(cx) < halfX && Math.abs(cy) < halfY) {
        g.box(cx, cy, 1, cx, cy, hVox - 1, '#363e48', MAT.METAL_SPEC);
      }
    }
  }

  // 4) Dense exterior story window bands (1 story ≈ 3 voxels = 6 world units at scale 2.0!)
  for (let z = 1; z < hVox; z++) {
    if (z % 3 === 0) {
      g.box(-halfX, -halfY, z, halfX, halfY, z, pal.trim, MAT.CONCRETE, 0.03);
    } else if (z % 3 === 1 || z % 3 === 2) {
      for (let x = -halfX + 1; x <= halfX - 1; x += 2) {
        if (pal.ruined && rng() < 0.32) { g.del(x, halfY, z); continue; }
        g.set(x, halfY, z, pal.glass, MAT.GLASS);
        g.set(x, -halfY, z, pal.glass, MAT.GLASS);
      }
      for (let y = -halfY + 1; y <= halfY - 1; y += 2) {
        if (pal.ruined && rng() < 0.32) { g.del(halfX, y, z); continue; }
        g.set(halfX, y, z, pal.glass, MAT.GLASS);
        g.set(-halfX, y, z, pal.glass, MAT.GLASS);
      }
    }
  }

  // 5) Ground floor lobby + optional shop awning + Tokyo neon vertical signboard
  g.box(-halfX, -halfY, 0, halfX, halfY, 0, '#4c525a', MAT.CONCRETE, 0.04);
  if (pal.awning) {
    g.box(-halfX + 1, halfY + 1, 2, halfX - 1, halfY + 1, 2, pal.awning, MAT.ARMOR_MATTE);
  }
  if (pal.neon && hVox >= 10) {
    const nx = seed % 2 === 0 ? halfX + 1 : -halfX - 1;
    const nCol = seed % 3 === 0 ? '#42f2ff' : '#ff9c38';
    const nMat = seed % 3 === 0 ? MAT.EMISSIVE_CYAN : MAT.EMISSIVE_AMBER;
    g.box(nx, 1, 3, nx, 1, Math.min(hVox - 2, 11), nCol, nMat);
  }
  if (pal.diag) {
    g.box(-halfX, halfY, 0, -halfX, halfY, hVox, '#2b3440', MAT.METAL_SPEC);
    g.box(halfX, halfY, 0, halfX, halfY, hVox, '#2b3440', MAT.METAL_SPEC);
  }

  // 6) Roof membrane, parapet, helipad / NYC wooden water tower / spire / ruined jagged crown
  g.box(-halfX, -halfY, hVox, halfX, halfY, hVox, pal.roof, MAT.CONCRETE, 0.05);
  g.box(-halfX, -halfY, hVox + 1, halfX, -halfY, hVox + 1, pal.trim, MAT.CONCRETE);
  g.box(-halfX, halfY, hVox + 1, halfX, halfY, hVox + 1, pal.trim, MAT.CONCRETE);
  g.box(-halfX, -halfY, hVox + 1, -halfX, halfY, hVox + 1, pal.trim, MAT.CONCRETE);
  g.box(halfX, -halfY, hVox + 1, halfX, halfY, hVox + 1, pal.trim, MAT.CONCRETE);

  if (pal.helipad && halfX >= 6 && halfY >= 5) {
    g.box(-3, -3, hVox, 3, 3, hVox, '#444b52', MAT.CONCRETE);
    g.box(-2, -2, hVox, -2, 2, hVox, '#f0c442', MAT.ARMOR_MATTE);
    g.box(2, -2, hVox, 2, 2, hVox, '#f0c442', MAT.ARMOR_MATTE);
    g.box(-2, 0, hVox, 2, 0, hVox, '#f0c442', MAT.ARMOR_MATTE);
  } else if (pal.waterTower && halfX >= 6) {
    g.box(-halfX + 2, -halfY + 2, hVox + 1, -halfX + 4, -halfY + 4, hVox + 4, '#7d563c', MAT.RUST, 0.08);
    g.set(-halfX + 3, -halfY + 3, hVox + 5, '#5a3d2a', MAT.RUST);
  }
  if (pal.crown) {
    g.box(-halfX + 2, -halfY + 2, hVox + 1, halfX - 2, halfY - 2, hVox + 3, pal.wall, pal.matW);
    g.box(0, 0, hVox + 4, 0, 0, hVox + 8, '#d4dce2', MAT.METAL_SPEC);
    g.set(0, 0, hVox + 9, '#ff4030', MAT.EMISSIVE_AMBER);
  } else if (pal.spire) {
    g.box(0, 0, hVox + 1, 0, 0, hVox + 6, '#d4dce2', MAT.METAL_SPEC);
    g.set(0, 0, hVox + 7, '#ff4030', MAT.EMISSIVE_AMBER);
  }
  if (pal.ruined) {
    g.carveBox(halfX - 4, halfY - 4, Math.max(2, hVox - 4), halfX + 1, halfY + 1, hVox + 2);
    g.box(halfX - 3, halfY - 3, Math.max(2, hVox - 2), halfX - 3, halfY - 3, hVox + 2, '#683c2a', MAT.RUST);
    g.box(-halfX, halfY, 0, halfX - 3, halfY, 2, '#3b4f34', MAT.FOLIAGE, 0.08);
  }
  return g;
}

// Sleek Neutral Orb Aegis-Style Surface Warship (patrols Onogoro sea, fires weak CIWS Vulcan bursts at nearby enemies!)
export function buildOnogoroNavalShip() {
  const S = 1.15; // ~92 long x ~22 wide in world units
  const g = new VoxelGrid();
  // Tapered hull: +X is pointed bow, -X is stern helipad
  for (let x = -36; x <= 40; x++) {
    let hw;
    if (x > 16) hw = Math.max(1, Math.round(9 * (1 - (x - 16) / 25)));
    else if (x < -22) hw = Math.max(5, Math.round(9 - ((-22 - x) / 15) * 2.5));
    else hw = 9;
    // Waterline red-slate boot-top + sleek naval grey-white hull + gunmetal deck
    g.box(x, -hw, 0, x, hw, 1, '#5e3434', MAT.RUST);
    g.box(x, -hw, 2, x, hw, 5, '#aeb8c2', MAT.METAL_SPEC, 0.03);
    if (x > -24 && x < 26) g.box(x, -hw, 5, x, hw, 5, '#cdd4dc', MAT.ARMOR_MATTE);
    g.box(x, Math.max(0, -hw + 1), 6, x, Math.min(0, hw - 1), 6, '#505a64', MAT.METAL_SPEC);
    g.box(x, -hw + 1, 6, x, hw - 1, 6, '#505a64', MAT.METAL_SPEC);
  }
  // Aft Helicopter Landing Pad with yellow H!
  g.box(-34, -6, 6, -19, 6, 6, '#3e4650', MAT.CONCRETE);
  g.box(-30, -3, 6, -29, 3, 6, '#e6be42', MAT.ARMOR_MATTE);
  g.box(-24, -3, 6, -23, 3, 6, '#e6be42', MAT.ARMOR_MATTE);
  g.box(-29, 0, 6, -24, 0, 6, '#e6be42', MAT.ARMOR_MATTE);

  // Forward & Aft small twin CIWS/Vulcan turrets
  for (const tx of [22, -16]) {
    g.box(tx - 2, -2, 7, tx + 2, 2, 9, '#3b444e', MAT.METAL_SPEC);
    g.box(tx + 2, -1, 8, tx + 5, -1, 8, '#283038', MAT.METAL_SPEC);
    g.box(tx + 2, 1, 8, tx + 5, 1, 8, '#283038', MAT.METAL_SPEC);
  }

  // Tiered Aegis-style Bridge Superstructure
  g.box(-10, -6, 7, 13, 6, 11, '#c4ccd4', MAT.ARMOR_MATTE, 0.03);
  g.box(-6, -5, 12, 9, 5, 15, '#dce2e8', MAT.ARMOR_MATTE);
  // Panoramic cyan bridge windows
  g.box(9, -4, 13, 9, 4, 14, '#3694cc', MAT.GLASS);
  g.box(5, -5, 13, 8, -5, 14, '#3694cc', MAT.GLASS);
  g.box(5, 5, 13, 8, 5, 14, '#3694cc', MAT.GLASS);
  // Radar mast + navigation beacon
  g.box(-1, -2, 16, 2, 2, 19, '#98a4b0', MAT.METAL_SPEC);
  g.box(0, 0, 20, 1, 0, 25, '#86929e', MAT.METAL_SPEC);
  g.box(-1, -4, 22, 1, 4, 22, '#cfd6de', MAT.METAL_SPEC);
  g.set(0, 0, 26, '#ffae38', MAT.EMISSIVE_AMBER);
  // Twin exhaust funnels
  g.box(-8, -3, 12, -4, 3, 15, '#46505c', MAT.METAL_SPEC);
  g.box(-7, -2, 16, -5, 2, 16, '#283038', MAT.CONCRETE);
  return g.bake(S);
}

// Sparse destructible ruin building tiers for Heliopolis Ruins (ruins map)
export function buildRuinsDestructibleStructures() {
  const S = 1.5;
  const mkRuin = (isBase, isTop, damaged, seed) => {
    const g = new VoxelGrid();
    const halfX = 15, halfY = 12, hVox = 7;
    g.box(-halfX, -halfY, 0, halfX, halfY, hVox, '#72767b', MAT.CONCRETE, 0.08);
    g.carveBox(-halfX + 2, -halfY + 2, 1, halfX - 2, halfY - 2, hVox - 1);
    for (let z = 1; z < hVox; z++) {
      if (z % 4 === 0) g.box(-halfX, -halfY, z, halfX, halfY, z, '#5e6369', MAT.CONCRETE, 0.05);
      if ((z % 4) === 1 || (z % 4) === 2) {
        for (let x = -halfX + 3; x <= halfX - 3; x += 4) {
          g.carveBox(x, halfY - 1, z, x + 2, halfY + 1, z);
          g.carveBox(x, -halfY - 1, z, x + 2, -halfY + 1, z);
        }
      }
    }
    if (isBase) g.box(-halfX, halfY - 1, 0, halfX - 4, halfY + 1, 2, '#3b4f34', MAT.FOLIAGE, 0.08);
    if (isTop) {
      g.carveBox(halfX - 7, halfY - 7, hVox - 4, halfX + 1, halfY + 1, hVox + 1);
      g.box(halfX - 6, halfY - 6, hVox - 2, halfX - 6, halfY - 6, hVox + 3, '#683c2a', MAT.RUST);
      g.box(halfX - 3, halfY - 6, hVox - 2, halfX - 3, halfY - 6, hVox + 2, '#683c2a', MAT.RUST);
    }
    if (damaged) {
      g.carveBox(-halfX - 1, halfY - 3, 2, -halfX + 4, halfY + 1, hVox + 1);
      g.box(-halfX + 1, halfY - 1, 2, -halfX + 1, halfY - 1, hVox + 1, '#5d3424', MAT.RUST);
      g.box(-halfX + 3, halfY - 2, 1, -halfX + 3, halfY - 2, hVox + 2, '#5d3424', MAT.RUST);
    }
    return g.bake(S);
  };
  return {
    ruinTierBase: mkRuin(true, false, false, 701),
    ruinTierBaseDmg: mkRuin(true, false, true, 702),
    ruinTierMid: mkRuin(false, false, false, 703),
    ruinTierMidDmg: mkRuin(false, false, true, 704),
    ruinTierTop: mkRuin(false, true, false, 705),
    ruinTierTopDmg: mkRuin(false, true, true, 706),
    ruinRubble: _bakeRubbleMound(15, 12, 3, S, 707),
  };
}
