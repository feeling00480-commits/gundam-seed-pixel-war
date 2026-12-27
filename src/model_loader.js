import { loadScultaGlb } from './glb_loader.js?v=1.9.1';
import { loadSdUnitRig, loadSdFxMesh } from './rigged_glb.js?v=2.3';
import { PLAYABLE_UNITS, SD_FACTION_POOLS, SD_PRELOAD_IDS, MAP_CONFIGS, getPreloadMooksForMap } from './data/config.js?v=2.3';

const SPACE_CONFIGS = {
  ship_whitebase: { url: './assets/models/ship_whitebase.glb', dyn: ['hatch_main_l', 'hatch_main_r', 'cannon_main', 'shield_l_u', 'shield_l_d', 'shield_r_u', 'shield_r_d', 'mega_l', 'mega_r'] },
  ship_salamis:   { url: './assets/models/ship_salamis.glb',   dyn: [] },
  ship_magellan:  { url: './assets/models/ship_magellan.glb',  dyn: [] },
  ship_musai:     { url: './assets/models/ship_musai.glb',     dyn: [] },
  ship_chibe:     { url: './assets/models/ship_chibe.glb',     dyn: [] },
};

export function createModelLoader({ renderer, heroModels, spaceModels, stageModels = {} }) {
  const gl = renderer.gl;

  function uploadGroupedGlb(parsed, dynamicGroups = null) {
    const parts = {};
    const list = [];
    const dynSet = dynamicGroups ? new Set(dynamicGroups) : null;
    const staticChunks = [];
    let staticFloats = 0, staticVerts = 0, staticTris = 0;
    for (const [k, part] of Object.entries(parsed)) {
      if (!part || !part.triCount || !part.data) continue;
      if (dynSet && !dynSet.has(k)) {
        staticChunks.push(part.data);
        staticFloats += part.data.length;
        staticVerts += part.vertexCount || Math.round(part.data.length / 11);
        staticTris += part.triCount;
      } else {
        const mesh = renderer.uploadTriMesh(part, 1.0);
        parts[k] = mesh;
        list.push({ group: k, mesh });
      }
    }
    if (staticFloats > 0) {
      const merged = new Float32Array(staticFloats);
      let off = 0;
      for (let i = 0; i < staticChunks.length; i++) {
        merged.set(staticChunks[i], off);
        off += staticChunks[i].length;
      }
      const hullMesh = renderer.uploadTriMesh({ data: merged, vertexCount: staticVerts, triCount: staticTris }, 1.0);
      parts.hull = hullMesh;
      list.unshift({ group: 'hull', mesh: hullMesh });
    }
    return { parts, list };
  }

  const jobs = new Map();
  const pending = new Map();
  const ready = new Set();

  // Register lazy-load jobs for all 62 SD SEED + STARGAZER units
  for (const [id, unit] of Object.entries(PLAYABLE_UNITS)) {
    jobs.set(id, async () => {
      heroModels[id] = await loadSdUnitRig(gl, id, {
        detailLevel: 0,
        meleeColor: unit.meleeColor,
        isBeamMelee: unit.isBeamMelee !== false,
      });
      if (!heroModels[id]) throw new Error('Missing SD rig ' + id);
      if (unit.w3TransformModel && !heroModels[unit.w3TransformModel]) {
        heroModels[unit.w3TransformModel] = await loadSdUnitRig(gl, unit.w3TransformModel, {
          detailLevel: 0,
          meleeColor: unit.meleeColor,
          isBeamMelee: false,
        });
      }
    });
  }

  // All ground theaters (Heliopolis, African Desert, Onogoro Island) are native pixel-art; keep warship loader only.

  // Keep the 5 warship GLBs
  for (const [id, cfg] of Object.entries(SPACE_CONFIGS)) {
    jobs.set(id, async () => {
      const parsed = await loadScultaGlb(cfg.url, 1);
      const model = uploadGroupedGlb(parsed, cfg.dyn);
      if (!model.list.length) throw new Error('Empty model ' + id);
      spaceModels[id] = model;
    });
  }

  function ensure(id) {
    if (!id) return Promise.resolve(false);
    if (ready.has(id)) return Promise.resolve(true);
    if (pending.has(id)) return pending.get(id);
    if (!jobs.has(id)) return Promise.resolve(false);
    const task = Promise.resolve().then(jobs.get(id)).then(() => {
      if (gl.isContextLost()) throw new Error('WebGL context lost');
      ready.add(id);
      return true;
    }).catch((err) => {
      console.warn('Model failed:', id, err);
      return false;
    }).finally(() => pending.delete(id));
    pending.set(id, task);
    return task;
  }

  async function preload({ mobile, lowMemory, progress }) {
    // Fast boot: preload only the 5 warships + 5 starter/mook SD units
    const ids = [...Object.keys(SPACE_CONFIGS), ...SD_PRELOAD_IDS].filter((id) => jobs.has(id));
    const count = () => ids.filter((id) => ready.has(id)).length;
    for (let pass = 0; pass < 3; pass++) {
      const queue = ids.filter((id) => !ready.has(id));
      if (!queue.length) break;
      if (pass) await new Promise((resolve) => setTimeout(resolve, pass * 600));
      progress(count(), ids.length, pass);
      async function worker() {
        while (queue.length) {
          await ensure(queue.shift());
          progress(count(), ids.length, pass);
          await new Promise((resolve) => setTimeout(resolve, mobile ? 16 : 0));
        }
      }
      await Promise.all(Array.from({ length: lowMemory ? 1 : mobile ? 2 : 5 }, worker));
    }
    return ids.filter((id) => !ready.has(id));
  }

  async function ensureSdFx() {
    if (heroModels.sdFx && Object.keys(heroModels.sdFx).length > 0) return heroModels.sdFx;
    heroModels.sdFx = heroModels.sdFx || {};
    try {
      const r = await fetch('./assets/fx/sd/manifest.json');
      if (!r.ok) return heroModels.sdFx;
      const manifest = await r.json();
      const ids = Array.isArray(manifest?.meshes) ? manifest.meshes : [];
      await Promise.allSettled(ids.map(async (id) => {
        if (heroModels.sdFx[id]) return;
        heroModels.sdFx[id] = await loadSdFxMesh(gl, id);
      }));
    } catch (err) {
      console.warn('SD FX manifest load failed:', err);
    }
    return heroModels.sdFx;
  }

  const ensureHero = (id) => ensure(id);
  const ensureSculta = () => Promise.resolve(false);
  const ensureSpace = (id) => ensure(id);
  const ensureHeavyGear = () => Promise.resolve([]);

  function ensureHangarUnit(id) {
    if (SPACE_CONFIGS[id]) return ensureSpace(id);
    return ensureHero(id);
  }

  function ensureTheaterAssets(mapId) {
    const cfg = MAP_CONFIGS[mapId];
    if (cfg?.isDesert) {
      // Preload charred MS wreck models for African Desert
      return Promise.allSettled(['O16002', 'O15004', 'O16017', 'O16014'].map((wid) => ensureHero(wid)));
    }
    if (mapId === 'abaoaqu') {
      return Promise.allSettled([
        ensureSpace('ship_whitebase'),
        ensureSpace('ship_salamis'),
        ensureSpace('ship_magellan'),
        ensureSpace('ship_musai'),
        ensureSpace('ship_chibe'),
      ]);
    }
    return Promise.resolve([]);
  }

  function ensureBattleAssets({ unitId, faction, isSpace, mapId }) {
    const pool = SD_FACTION_POOLS[faction] || SD_FACTION_POOLS.ea;
    const resolvedMapId = mapId || (isSpace ? 'abaoaqu' : 'ruins');
    const priorityMooks = getPreloadMooksForMap(faction, resolvedMapId);
    const p1 = Promise.allSettled([
      ensureHero(unitId),
      ...priorityMooks.map((id) => ensureHero(id)),
    ]);
    p1.finally(() => {
      for (const mId of pool.mooks) ensureHero(mId);
      for (const bId of pool.bosses) ensureHero(bId);
      for (const eId of (pool.bEscorts || pool.bEscortsZaft || [])) ensureHero(eId);
      for (const sq of (pool.megaSquads || [])) {
        if (sq.leader) ensureHero(sq.leader);
        for (const mid of (sq.members || [])) ensureHero(mid);
      }
      if (pool.megaBoss) ensureHero(pool.megaBoss);
      if (pool.freedomIntrudeChance > 0) {
        for (const intId of ['O15019', 'O15071', 'O15067', 'O15070']) ensureHero(intId);
      }
      if (isSpace) ensureTheaterAssets('abaoaqu');
    });
    return p1;
  }

  return {
    preload: async (opts) => {
      const [missing] = await Promise.all([preload(opts), ensureSdFx()]);
      return missing;
    },
    ensureSdFx,
    ensureHeavyGear,
    ensureHero,
    ensureSculta,
    ensureSpace,
    ensureHangarUnit,
    ensureTheaterAssets,
    ensureBattleAssets,
  };
}
