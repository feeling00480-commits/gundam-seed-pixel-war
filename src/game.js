import { drawPixelHud, loadPixelHud } from './pixel-hud.js?v=2.0';
import { drawMotion, drawSdSubtree, pose, combatPose, strikes } from './motion.js?v=2.1';
// UC 0079 // 廢墟都市戰線 — Dual-Faction FHD 1920x1080 2D Pixel Action Roguelite
// - Title Menu -> [Play: ZEON MS-06J Zaku II vs EFSF RGM-79[G] Ground GM] & [Live 3D Pixel Mecha Hangar]
// - Official Artwork Pixel-Filtered Portraits (Bayer dithered + quantized military palette)
// - Faction Bosses: Wave 2+ spawns RX-79[G] Ground Gundam (for ZEON) or MS-07B-3 Gouf Custom (for EFSF)!
// - Armored Vehicles: M61A5 Type-61 5+ (EFSF) & HT-01B Magella Attack (ZEON)!

import {
  LOGICAL_W, LOGICAL_H, FBO_W, FBO_H, WORLD_W, WORLD_H, setViewportAspect,
  SIN_E, COS_E, setCameraElevation,
  clamp, lerp, wrapAngle, lerpAngle, buildRot3, transformVec3,
  screenToWorld, worldToScreen,
} from './math.js';
import { PixelRenderer, MAX_PARTICLES } from './renderer.js?v=2.4';
import {
  buildSupplyCrateMesh, buildWreckedCarMesh, buildMilitaryTruckMesh,
  buildFuelClusterMesh, buildBarrierMesh, buildSandbagBunkerMesh,
  buildRuinedBusMesh, buildHedgehogMesh, buildAmmoPalletMesh,
  buildGeneratorMesh, buildWreckedApcMesh,
  buildSpaceAsteroidMesh, buildSpaceDebrisMesh,
} from './assets_units.js?v=1.8';
import {
  generateRuinedCityMap, buildGrassFieldData, buildRuinedStructures,
  generateDesertMap, generateOnogoroMap, buildDesertStructures, buildOnogoroStructures,
  generateMetropolisMap, buildMetropolisStructures, buildMetropolisVehicles, buildOnogoroNavalShip,
} from './assets_city.js?v=2.3';
import {
  createDestructibleBuildingSystem,
  disposeDestructibleBuildings,
  buildMetropolisDestructibles,
  buildMetropolisStaticScenery,
  buildRuinsDestructibles,
  buildOnogoroDestructibles,
  rebuildBuildingShadowMap,
  getDestructibleBuildingFloorZ,
  resolveDestructibleBuildingCollisions,
  hitDestructibleBuilding,
  carveBuildingImpact,
  splashDestructibleBuildings,
  updateDestructibleBuildings,
  pushDestructibleBuildingDraws,
} from './destructible_buildings.js?v=2.1';
import {
  createMetropolisTraffic,
  hitTrafficVehicle,
  updateMetropolisTraffic,
  pushMetropolisTrafficDraws,
} from './metropolis_traffic.js?v=1.0';
import {
  createOnogoroNavalShips,
  updateOnogoroNavalShips,
  getOnogoroShipFloorZ,
  resolveOnogoroShipCollisions,
  pushOnogoroShipDraws,
} from './onogoro_ships.js?v=1.0';
import { loadPixelPortraits, getPixelPortrait, getPortraitDataUrl } from './portraits.js?v=2.5';
import { createModelLoader } from './model_loader.js?v=2.8';
import {
  swapRemoveAt, createPool,
  createParticleSlot, resetParticle,
  createRippleSlot, resetRipple,
  createWindWaveSlot, resetWindWave,
  createFlashLightSlot, resetFlashLight,
  createScorchSlot, resetScorch,
  createDashGhostSlot, resetDashGhost,
  createFloatingTextSlot, resetFloatingText,
} from './pool.js';
import { SoundEngine } from './audio.js?v=1.8';
import { t, getLang, setLang } from './i18n.js?v=2.5';
const i18nT = t;
import {
  normalize3, MAP_CX, MAP_CY,
  MAX_HOVER_ALTITUDE, MAX_WAIST_TWIST, BASE_MISSILE_CD, BASE_WHIP_CD,
  BASE_RELOAD_DUR, MELEE_DASH_MAX_DIST, MELEE_HITSTUN_DUR,
  MELEE_PROTECT_HITS, MELEE_PROTECT_DUR, MELEE_CHAIN_WINDOW,
  WHIP_PARALYSIS_DUR, BASE_DASH_CD,
  LIGHTING_PRESETS, SPACE_LIGHTING, DESERT_LIGHTING, COASTAL_LIGHTING, METROPOLIS_LIGHTING, MAP_CONFIGS, FACTIONS,
  PLAYABLE_UNITS, HANGAR_CATALOG, HANGAR_WEAPONS, UPGRADE_POOL,
  UPGRADE_VISUALS, BOSS_META, RIG_TINTS, PILOT_COMMS_URLS,
  HUD_WEAPON_KEYS, HUD_WEAPON_EXT, getWeaponArtKey, SD_FACTION_POOLS,
  pickZaftMookForMap, getZaftBEscortsForMap,
} from './data/config.js?v=2.5';
import {
  GP_STORAGE_KEY, GP_DEFAULT_MAP, GP_ACTION_ORDER, GP_BTN_LABELS,
  KM_STORAGE_KEY, KM_ACTION_ORDER, KM_DEFAULT_MAP,
  KB_STORAGE_KEY, KB_DEFAULT_MAP,
  saveSettings, loadSettings, loadRecords, applyRunRecords,
  loadGamepadMap, saveGamepadMap as persistGamepadMap, getGamepadBtnLabel,
  loadStringBindMap, saveStringBindMap, bindKeyInMap, getInputCodeLabel,
} from './storage.js?v=1.3';
import {
  buildRuinsStaticBuildings, buildDesertStaticBuildings, buildOnogoroStaticBuildings,
  extractBuildingFootprints,
  getFloorHeightAt as queryFloorHeightAt,
  getCursorSurface as queryCursorSurface,
  resolveBuildingCollisions as resolveBuildings,
  hitBuilding as testHitBuilding,
} from './world_layout.js?v=2.1';
import { createMegaBossComms } from './comms.js?v=2.1';
import {
  drawPixelBox, drawTrail, drawHeatRodWire, drawStatusOverlay,
  beamGlow, hudPoly, drawArmorPlate, drawHudHazardStripes,
  drawHudLedSlit,
  drawFloatingTexts,
} from './hud_helpers.js';
import { drawBossHud } from './boss_hud.js?v=2.5';

window.__bootAlive = true;
(function () {
  const f = document.getElementById('boot-bar-fill');
  const p = document.getElementById('boot-pct');
  const s = document.getElementById('boot-status');
  if (f) f.style.width = '12%';
  if (p) p.textContent = '12%';
  if (s) s.textContent = 'BUILDING PIXEL RENDERER...';
})();

const IDENTITY_ROT3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
function getActiveMap() {
  return MAP_CONFIGS[state.mapId] || MAP_CONFIGS.ruins;
}
function isSpaceMap() {
  return !!getActiveMap().spaceMode;
}
const theaterCache = {};
let activeGroundTheaterId = 'ruins';
function getActiveCityMap() {
  if (state.mode === 'playing' && theaterCache[activeGroundTheaterId]?.map) {
    return theaterCache[activeGroundTheaterId].map;
  }
  return theaterCache.ruins?.map || cityMap;
}
function getActiveStaticBuildings() {
  if (state.mode === 'playing' && theaterCache[activeGroundTheaterId]?.staticBuildings) {
    return theaterCache[activeGroundTheaterId].staticBuildings;
  }
  return staticBuildings;
}
function getActivePlayableBounds() {
  return { minX: 180, maxX: WORLD_W - 180, minY: 180, maxY: WORLD_H - 180 };
}
function sampleStageTerrainZ(x, y) {
  if (state.mode === 'playing' && getActiveMap().hasWaterSlow && getActiveCityMap().isWater(x, y)) {
    return -13.5;
  }
  return 0;
}
function isInStageWater(x, y) {
  return state.mode === 'playing' && !!getActiveMap().hasWaterSlow && getActiveCityMap().isWater(x, y);
}

function getActiveUnit() {
  return PLAYABLE_UNITS[state.unitId] || PLAYABLE_UNITS.O15011;
}

function getTierDiffRate(unit = getActiveUnit()) {
  if (unit.tier === 'S') return 2.15;
  if (unit.tier === 'A') return 1.75;
  if (unit.tier === 'B') return 1.35;
  return 1.0;
}

function getDifficultyMult(wave = state.wave) {
  const rate = getTierDiffRate();
  return 1.0 + Math.max(0, wave - 1) * 0.16 * rate;
}

// ======================== DOM ELEMENTS & VIEWPORT ========================
const stageEl = document.getElementById('stage');
const glCanvas = document.getElementById('gl-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const cockpitCanvas = document.getElementById('cockpit-canvas');
const cockpitCtx = cockpitCanvas.getContext('2d');
const hudCtx = hudCanvas.getContext('2d');
const perfEl = document.getElementById('perf');

const topLeftEl = document.getElementById('top-left');
const topRightEl = document.getElementById('top-right');
const bottomRightEl = document.getElementById('bottom-right');
const hudPortraitImg = document.getElementById('hud-portrait');
const hudUnitTitle = document.getElementById('hud-unit-title');
const hudUnitSub = document.getElementById('hud-unit-sub');
const hudKeys1 = document.getElementById('hud-keys-1');

const btnZoom = document.getElementById('btn-zoom');
const btnLight = document.getElementById('btn-light');
const btnMenu = document.getElementById('btn-menu');
const btnMute = document.getElementById('btn-mute');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnTouchMode = document.getElementById('btn-touch-mode');
const btnAimMode = document.getElementById('btn-aim-mode');
const btnBindTabKm = document.getElementById('btn-bind-tab-km');
const btnBindTabKb = document.getElementById('btn-bind-tab-kb');
const btnBindTabPad = document.getElementById('btn-bind-tab-pad');

const touchControlsEl = document.getElementById('touch-controls');
const touchJoyZone = document.getElementById('touch-joy-zone');
const touchJoyBase = document.getElementById('touch-joy-base');
const touchJoyKnob = document.getElementById('touch-joy-knob');
const touchBtnPause = document.getElementById('touch-btn-pause');
const tbtnW1 = document.getElementById('tbtn-w1');
const tbtnW2 = document.getElementById('tbtn-w2');
const tbtnW3 = document.getElementById('tbtn-w3');
const tbtnSub = document.getElementById('tbtn-sub');
const tbtnJump = document.getElementById('tbtn-jump');
const tbtnDash = document.getElementById('tbtn-dash');
const tbtnW1Sub = document.getElementById('tbtn-w1-sub');
const tbtnW2Sub = document.getElementById('tbtn-w2-sub');
const tbtnW3Sub = document.getElementById('tbtn-w3-sub');
const tbtnW3IconHeavy = document.getElementById('tbtn-w3-icon-heavy');
const tbtnW3IconWhip = document.getElementById('tbtn-w3-icon-whip');
const tbtnSubSub = document.getElementById('tbtn-sub-sub');
const tbtnJumpSub = document.getElementById('tbtn-jump-sub');
const tbtnDashSub = document.getElementById('tbtn-dash-sub');

const titleOverlay = document.getElementById('title-overlay');
const mapOverlay = document.getElementById('map-overlay');
const factionOverlay = document.getElementById('faction-overlay');
const unitOverlay = document.getElementById('unit-overlay');
const unitSelectTitle = document.getElementById('unit-select-title');
const unitGridDynamic = document.getElementById('unit-grid-dynamic');
const unitTierFilterEl = document.getElementById('unit-tier-filter');
const pauseOverlay = document.getElementById('pause-overlay');
const pauseHeader = document.getElementById('pause-header');
const pauseMainList = document.getElementById('pause-main-list');
const pauseControlsPanel = document.getElementById('pause-controls-panel');
const pauseSettingsPanel = document.getElementById('pause-settings-panel');
const pauseGamepadPanel = document.getElementById('pause-gamepad-panel');
const gpBindGridEl = document.getElementById('gp-bind-grid');
const hangarUi = document.getElementById('hangar-ui');
const upgOverlay = document.getElementById('upgrade-overlay');
const upgTitle = document.getElementById('upg-title');
const upgCardsEl = document.getElementById('upg-cards');
const goOverlay = document.getElementById('gameover-overlay');
const goTitle = document.getElementById('go-title');
const goSub = document.getElementById('go-sub');
const goStats = document.getElementById('go-stats');
const goBest = document.getElementById('go-best');
const goActionsEl = document.getElementById('go-actions');
const titleBestEl = document.getElementById('title-best-record');
const webglLostOverlay = document.getElementById('webgl-lost-overlay');
const webglLostTitleEl = document.getElementById('webgl-lost-title');
const webglLostDescEl = document.getElementById('webgl-lost-desc');
const btnWebglReload = document.getElementById('btn-webgl-reload');
const btnQuality = document.getElementById('btn-quality');
let _goUnlockTimer = null;

const hangarPortraitImg = document.getElementById('hangar-portrait');
const hangarFactionEl = document.getElementById('hangar-faction');
const hangarNameEl = document.getElementById('hangar-name');
const hangarRoleEl = document.getElementById('hangar-role');
const hangarDescEl = document.getElementById('hangar-desc');
const hangarTabsEl = document.getElementById('hangar-tabs');
const hangarWeaponRowEl = document.getElementById('hangar-weapon-row');
const hangarWeaponLabelEl = document.getElementById('hangar-weapon-label');
const hangarWeaponListEl = document.getElementById('hangar-weapon-list');
const hangarActionRowEl = document.getElementById('hangar-action-row');
const hangarActionListEl = document.getElementById('hangar-action-list');
const hangarVehicleNoteEl = document.getElementById('hangar-vehicle-note');
const btnHangarSpin = document.getElementById('btn-hangar-spin');
const btnHangarFront = document.getElementById('btn-hangar-front');
const btnHangarBackView = document.getElementById('btn-hangar-backview');
const hangarStatsEl = document.getElementById('hangar-stats');
const hangarDemoBadgeEl = document.getElementById('hangar-demo-badge');
const btnHangarRig = document.getElementById('btn-hangar-rig');
const hangarRigLegend = document.getElementById('hangar-rig-legend');

const bossCommsEl = document.getElementById('boss-comms');
const bossCommsPilotEl = document.getElementById('boss-comms-pilot');
const bossCommsTextEl = document.getElementById('boss-comms-text');
const bossCommsImgEl = document.getElementById('boss-comms-img');
const bossCommsSigEl = document.getElementById('boss-comms-sig');

// Preload all 6 Mega-Boss CRT pilot portraits so comms appear with zero pop-in
for (const url of [
  ...Object.values(PILOT_COMMS_URLS),
  './assets/portraits/gameover_crack_pixel.webp?v=1.5',
  './assets/ui/card_back_efsf.webp',
  './assets/ui/card_back_zeon.webp',
  './assets/ui/icon_bazooka.webp',
  './assets/ui/icon_rifle.webp',
  './assets/ui/icon_saber.webp',
  './assets/ui/icon_missile.webp',
  './assets/ui/icon_legs.webp',
  './assets/ui/icon_thruster.webp',
  './assets/ui/icon_shield.webp',
]) {
  const pre = new Image();
  pre.src = url;
}

// High-detail transparent titanium-silver weapon blueprint icons for V5 Cockpit HUD
const HUD_WEAPON_IMGS = {};
for (const wk of HUD_WEAPON_KEYS) {
  const img = new Image();
  const ext = HUD_WEAPON_EXT[wk] || 'webp';
  img.src = `./assets/ui/hud_weapons/${wk}.${ext}`;
  HUD_WEAPON_IMGS[wk] = img;
}
let pixelHud = null;
const pixelHudReady = loadPixelHud().then(kit => { pixelHud = kit; }).catch(error => {
  console.error('[Cockpit]', error);
});

const renderer = new PixelRenderer(glCanvas);
const sfx = new SoundEngine();

const QUALITY_DENSITY = { standard: 2.0, hd: 2.5 };
let currentViewportAspect = 16 / 9;
let _lastFboAspect = 0;
let _lastFboZoom = 0;
let _lastFboDensity = 0;

function getQualityPixelDensity() {
  return QUALITY_DENSITY[_stateRef?.quality === 'hd' ? 'hd' : 'standard'];
}

function syncQualityUi() {
  if (!btnQuality) return;
  const isHd = _stateRef?.quality === 'hd';
  btnQuality.textContent = t(isHd ? 'set.quality.hd' : 'set.quality.standard');
  btnQuality.classList.toggle('active', isHd);
}

function syncPixelFbo(force = false) {
  const z = Math.max(0.5, _stateRef ? _stateRef.targetZoom : 1.3);
  const d = _stateRef ? getQualityPixelDensity() : QUALITY_DENSITY.standard;
  const aspect = currentViewportAspect;
  if (!force && aspect === _lastFboAspect && Math.abs(z - _lastFboZoom) < 1e-4 && Math.abs(d - _lastFboDensity) < 1e-4) {
    return;
  }
  _lastFboAspect = aspect;
  _lastFboZoom = z;
  _lastFboDensity = d;
  const maxH = isMobilePerfMode() ? 720 : 1080;
  const targetH = clamp((LOGICAL_H / z) * d, 96, maxH);
  setViewportAspect(aspect, targetH);
  if (glCanvas.width !== FBO_W || glCanvas.height !== FBO_H) {
    resizeCanvasBuffer(glCanvas, FBO_W, FBO_H);
    if (typeof renderer !== 'undefined' && renderer) renderer.resizeFbo();
  }
}

function toggleQuality() {
  state.quality = state.quality === 'hd' ? 'standard' : 'hd';
  state.pixelDensity = QUALITY_DENSITY[state.quality];
  sfx.playHitClank();
  syncPixelFbo(true);
  syncQualityUi();
  savePersistedSettings();
}

function savePersistedSettings() {
  saveSettings({
    muted: sfx.muted,
    lightPresetIdx: state.lightPresetIdx,
    userZoomOverride: state.userZoomOverride,
    quality: state.quality,
  });
}

function loadPersistedSettings() {
  const saved = loadSettings();
  if (!saved) {
    syncPixelFbo(true);
    syncQualityUi();
    return;
  }
  if (typeof saved.muted === 'boolean') {
    sfx.muted = saved.muted;
    if (sfx.bgmEl) sfx.bgmEl.muted = saved.muted;
  }
  if (Number.isInteger(saved.lightPresetIdx) && saved.lightPresetIdx >= 0 && saved.lightPresetIdx < LIGHTING_PRESETS.length) {
    state.lightPresetIdx = saved.lightPresetIdx;
    state.lightFrom = null;
    state.lightBlend = 1.0;
  }
  if (saved.userZoomOverride === null) {
    state.userZoomOverride = null;
  } else if (typeof saved.userZoomOverride === 'number' && getZoomPresets().some((z) => Math.abs(z - saved.userZoomOverride) < 0.05)) {
    state.userZoomOverride = saved.userZoomOverride;
    state.targetZoom = saved.userZoomOverride;
    state.zoom = saved.userZoomOverride;
  } else {
    state.userZoomOverride = null;
  }
  state.quality = saved.quality === 'hd' ? 'hd' : 'standard';
  state.pixelDensity = QUALITY_DENSITY[state.quality];
  syncPixelFbo(true);
  syncQualityUi();
}

function recordRunProgress(isFinal = false) {
  const res = applyRunRecords({
    wave: state.wave,
    kills: state.totalKills,
    mapId: state.mapId,
    isFinal,
  });
  syncTitleBestRecordUi(res.rec);
  return res;
}

function syncTitleBestRecordUi(rec = loadRecords()) {
  if (!titleBestEl) return;
  if (rec.bestWave > 0) {
    titleBestEl.textContent = t('title.best', { wave: rec.bestWave, kills: rec.bestKills });
  } else {
    titleBestEl.textContent = '';
  }
}

if (btnWebglReload) {
  btnWebglReload.addEventListener('click', () => {
    window.location.reload();
  });
}
if (btnQuality) {
  btnQuality.addEventListener('click', toggleQuality);
}

renderer.onContextLost = () => {
  if (state.mode === 'playing') {
    recordRunProgress(false);
    state.paused = true;
  }
  sfx.setBackgroundHidden(true);
  if (webglLostTitleEl) webglLostTitleEl.textContent = t('webgl.lost_title');
  if (webglLostDescEl) webglLostDescEl.textContent = t('webgl.lost_desc');
  if (btnWebglReload) btnWebglReload.textContent = t('webgl.reload');
  if (webglLostOverlay) webglLostOverlay.classList.add('open');
};

renderer.onContextRestored = () => {
  window.location.reload();
};

let viewCssW = 1280;
let viewCssH = 720;
let viewDpr = 1;
let uiScale = 0.65;
let rawViewScale = 1.0;
let cockpitWidth = 1280;
let cockpitHeight = 96;
let desktopCoreWidth = 672;
let touchCoreWidth = 460;
const COCKPIT_ASPECT = 304 / 2200;
// The horizontal rail at each screen edge occupies the bottom 80 art pixels.
const COCKPIT_RAIL_ASPECT = 80 / 2200;
let safeInsetLeft = 0;
let safeInsetRight = 0;
let safeInsetTop = 0;
let _stateRef = null;

const IS_MOBILE_DEVICE = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || Boolean(window.matchMedia?.('(pointer: coarse)').matches) || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
function isMobilePerfMode() {
  if (IS_MOBILE_DEVICE) return true;
  const touchActive = !!(_stateRef && (_stateRef.touchMode === 'on' || (_stateRef.touchMode === 'auto' && _stateRef.isTouchDevice)));
  return touchActive && Math.min(window.innerWidth || 1280, window.innerHeight || 720) <= 600;
}
function getActiveMaxParticles() {
  return isMobilePerfMode() ? 560 : Math.min(1400, MAX_PARTICLES);
}
function getActiveMaxLights() {
  return isMobilePerfMode() ? 10 : 16;
}
function getActiveGrassCount() {
  return isMobilePerfMode() ? 24000 : grassField.count;
}

function getZoomPresets() {
  return [1.0, 1.3, 1.5];
}

function getDefaultZoom() {
  return getZoomPresets()[1]; // Default 1.3x (presets: 1.0x / 1.3x / 1.5x)
}

function getPreferredBattleZoom() {
  return state.userZoomOverride !== null ? state.userZoomOverride : getDefaultZoom();
}

// Even assigning the current size clears the canvas and resets its drawing state.
function resizeCanvasBuffer(canvas, width, height) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}

function resizeViewports() {
  const vw = window.visualViewport ? Math.round(window.visualViewport.width) : window.innerWidth;
  const vh = window.visualViewport ? Math.round(window.visualViewport.height) : window.innerHeight;
  const rawAspect = vw / Math.max(1, vh);
  const clampedAspect = clamp(rawAspect, 1.15, 2.5);
  const mobilePerf = isMobilePerfMode();
  currentViewportAspect = clampedAspect;
  syncPixelFbo(true);

  if (rawAspect > 2.5) {
    viewCssH = vh;
    viewCssW = Math.floor(vh * 2.5);
  } else if (rawAspect < 1.15) {
    viewCssW = vw;
    viewCssH = Math.floor(vw / 1.15);
  } else {
    // 100% edge-to-edge full screen across all modern phones (19.5:9 / 20:9), tablets (4:3 / 16:10), and PCs (16:9 / 21:9)!
    viewCssW = vw;
    viewCssH = vh;
  }
  // Use native Retina 2x DPR on 2D HUD canvas even on mobile (3D FBO stays at 360p -> crisp HUD with zero 3D perf loss!)
  viewDpr = Math.min(2, window.devicePixelRatio || 1);
  // Prevent 8K 2D canvas allocations on ultra-high-res 4K@2x displays
  if (!mobilePerf && viewCssW * viewDpr > 3840) {
    viewDpr = Math.max(1, 3840 / Math.max(1, viewCssW));
  }

  // Unified resolution-independent UI scale:
  // - PC: 0.65x of 720p baseline (= ~1.0x native at 1920x1080 FHD, 1.30x at 2K, 1.95x at 4K -> crisp & compact!)
  // - Mobile/Touch: keeps full mobile-tuned ergonomic scaling untouched!
  rawViewScale = clamp(Math.min(viewCssW / 1280, viewCssH / 720), 0.42, 3.2);
  uiScale = mobilePerf ? rawViewScale : clamp(rawViewScale * 0.65, 0.52, 2.4);
  const pcModalScale = mobilePerf ? 1.0 : clamp(rawViewScale * 0.68, 0.72, 1.9);
  document.documentElement.style.setProperty('--ui-scale', uiScale.toFixed(4));
  document.documentElement.style.setProperty('--pc-scale', pcModalScale.toFixed(4));
  document.documentElement.style.setProperty('--view-scale', rawViewScale.toFixed(4));
  const rootCs = getComputedStyle(document.documentElement);
  safeInsetLeft = parseFloat(rootCs.getPropertyValue('--sai-left')) || 0;
  safeInsetRight = parseFloat(rootCs.getPropertyValue('--sai-right')) || 0;
  safeInsetTop = parseFloat(rootCs.getPropertyValue('--sai-top')) || 0;

  glCanvas.style.width = `${viewCssW}px`;
  glCanvas.style.height = `${viewCssH}px`;

  resizeCanvasBuffer(hudCanvas, Math.round(viewCssW * viewDpr), Math.round(viewCssH * viewDpr));
  hudCanvas.style.width = `${viewCssW}px`;
  hudCanvas.style.height = `${viewCssH}px`;
  desktopCoreWidth = .70 * Math.min(viewCssW, 960 * rawViewScale, viewCssH * 1.4);
  touchCoreWidth = Math.min(vw * .60, vh * 1.25, 530);
  cockpitWidth = vw;
  cockpitHeight = Math.ceil(Math.max(desktopCoreWidth, touchCoreWidth) * COCKPIT_ASPECT);
  resizeCanvasBuffer(cockpitCanvas, Math.round(cockpitWidth * viewDpr), Math.round(cockpitHeight * viewDpr));
  cockpitCanvas.style.width = `${cockpitWidth}px`;
  cockpitCanvas.style.height = `${cockpitHeight}px`;
  document.documentElement.style.setProperty('--desktop-hud-height', `${Math.ceil(desktopCoreWidth * COCKPIT_ASPECT)}px`);
  document.documentElement.style.setProperty('--touch-hud-height', `${Math.ceil(touchCoreWidth * COCKPIT_ASPECT)}px`);
  document.documentElement.style.setProperty('--touch-rail-height', `${Math.ceil(touchCoreWidth * COCKPIT_RAIL_ASPECT)}px`);
  scheduleFitOverlays();
}

// Universal Zero-Scroll Viewport Auto-Fit: Guarantees Hangar & ALL Modals scale cleanly to fit ANY resolution without vertical scrolling!
let _fitOverlayRaf = 0;
function fitAllOverlaysToViewport() {
  _fitOverlayRaf = 0;
  const vw = window.visualViewport ? Math.round(window.visualViewport.width) : window.innerWidth;
  const vh = window.visualViewport ? Math.round(window.visualViewport.height) : window.innerHeight;
  if (vw < 100 || vh < 100) return;

  // 1. Hangar Showcase (3-Column Split): dynamically fit Middle Dossier AND maximize Right Roster portrait tile size with ZERO scroll!
  const hUi = document.getElementById('hangar-ui');
  if (hUi && hUi.classList.contains('open')) {
    let hs = clamp(Math.min(vw / 1160, vh / 660), 0.36, 1.55);
    hUi.style.setProperty('--hs', hs.toFixed(4));
    const dos = document.getElementById('hangar-dossier');
    if (dos) {
      for (let iter = 0; iter < 3; iter++) {
        const ch = dos.clientHeight;
        const sh = dos.scrollHeight;
        if (ch > 0 && sh > ch + 1) {
          hs = Math.max(0.28, hs * (ch / sh) * 0.96);
          hUi.style.setProperty('--hs', hs.toFixed(4));
        } else {
          break;
        }
      }
    }
    // Right Roster: Scrollable 3-Faction MS + Warships grid (size tiles cleanly to fit column width without squishing!)
    const roster = document.getElementById('hangar-roster');
    if (roster) {
      const cs = getComputedStyle(roster);
      const padX = (parseFloat(cs.paddingLeft) || 8) + (parseFloat(cs.paddingRight) || 8);
      const rw = Math.max(80, roster.clientWidth - padX);
      const gap = Math.max(3, 5 * hs);
      const cols = rw >= 260 ? 4 : 3;
      const tile = Math.max(44, Math.min(72, Math.floor((rw - (cols - 1) * gap - 12) / cols)));
      hUi.style.setProperty('--roster-cols', String(cols));
      hUi.style.setProperty('--roster-tile', `${tile}px`);
    }
  }

  // 2. All Modal Overlays (Title, Map, Faction, Unit, Settings, Controls, Pause, Supply Drop, Game Over):
  //    Scale down proportionally whenever natural content exceeds 94% viewport height/width (ZERO vertical scrolling!)
  const boxes = document.querySelectorAll(
    '.modal-backdrop.open > .modal-box, .modal-backdrop.open > .pause-box, #title-overlay.open > .title-clean-wrap, #gameover-overlay.open > .go-stage'
  );
  boxes.forEach((box) => {
    // Wide selection menus & pause/settings modals manage internal scrolling cleanly at 1:1 scale (keeps touch scroll smooth on iOS)!
    if (box.classList.contains('wide-menu') || box.classList.contains('pause-box')) {
      box.style.transform = 'none';
      return;
    }
    box.style.transform = 'none';
    box.style.transformOrigin = 'center center';
    const rect = box.getBoundingClientRect();
    const bw = Math.max(box.scrollWidth, rect.width);
    const bh = Math.max(box.scrollHeight, rect.height);
    if (bw > 0 && bh > 0) {
      const s = Math.min(1, (vw * 0.95) / bw, (vh * 0.94) / bh);
      if (s < 0.995) {
        box.style.transform = `scale(${s.toFixed(4)})`;
      }
    }
  });
}
function scheduleFitOverlays() {
  if (!_fitOverlayRaf) _fitOverlayRaf = requestAnimationFrame(fitAllOverlaysToViewport);
}
// Auto-fit immediately whenever any overlay opens/closes or updates its internal content!
if (typeof MutationObserver !== 'undefined') {
  const _ovObs = new MutationObserver(() => scheduleFitOverlays());
  document.querySelectorAll('.modal-backdrop, #hangar-ui, #title-overlay').forEach((el) => {
    _ovObs.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
  });
  ['hangar-dossier', 'hangar-roster', 'unit-overlay', 'pause-overlay', 'upgrade-overlay'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) _ovObs.observe(el, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
  });
}

window.addEventListener('resize', resizeViewports);
window.addEventListener('orientationchange', () => setTimeout(resizeViewports, 80));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resizeViewports);
resizeViewports();

// ======================== OLD UC MS/TANK/POD RIGS REMOVED ========================
// Replaced by 62 SD SEED + STARGAZER GLBs loaded dynamically from assets/models/sd/

// ======================== BOOT PRELOADER PROGRESS ========================
const bootLoaderEl = document.getElementById('boot-loader');
const bootBarFillEl = document.getElementById('boot-bar-fill');
const bootPctEl = document.getElementById('boot-pct');
const bootStatusEl = document.getElementById('boot-status');
let _bootDone = false;
function setBootProgress(pct, label) {
  if (_bootDone) return;
  const p = clamp(Math.round(pct), 6, 100);
  if (bootBarFillEl) bootBarFillEl.style.width = `${p}%`;
  if (bootPctEl) bootPctEl.textContent = `${p}%`;
  if (bootStatusEl && label) bootStatusEl.textContent = label;
}

function finishBootLoader() {
  if (_bootDone) return;
  _bootDone = true;
  window.__bootReady = true;
  if (bootBarFillEl) bootBarFillEl.style.width = '100%';
  if (bootPctEl) bootPctEl.textContent = '100%';
  if (bootStatusEl) bootStatusEl.textContent = 'ALL SYSTEMS ONLINE // READY';
  resizeViewports();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (typeof window.__bootDismiss === 'function') window.__bootDismiss();
      else if (bootLoaderEl) {
        bootLoaderEl.classList.add('done');
        setTimeout(() => { if (bootLoaderEl) bootLoaderEl.style.display = 'none'; }, 400);
      }
    });
  });
}

setBootProgress(18, 'WEBGL PIXEL ENGINE ONLINE...');


const spaceModels = {
  ship_archangel: null,
  ship_eternal: null,
  ship_nazca: null,
  ship_agamemnon: null,
  ship_nelson: null,
};

// 62 SD SEED + STARGAZER GLBs loaded on demand from assets/models/sd/
const heroModels = {};
// Static flat 3D C.E. GLB stage models loaded on demand from assets/maps/sd/
const stageModels = {};

const modelLoader = createModelLoader({
  renderer,
  heroModels,
  spaceModels,
  stageModels,
});

const titleLogoReady = new Promise((resolve) => {
  const img = document.querySelector('.title-logo-img');
  if (!img || img.complete) return resolve();
  img.addEventListener('load', resolve, { once: true });
  img.addEventListener('error', resolve, { once: true });
});

async function bootGame() {
  const retry = document.getElementById('boot-retry');
  retry.hidden = true;
  const missing = await modelLoader.preload({
    mobile: isMobilePerfMode(),
    lowMemory: navigator.deviceMemory <= 2,
    progress(done, total, pass) {
      setBootProgress(18 + 80 * done / total,
        (pass ? '重新載入 ' + pass + '/2' : '機體與武裝初始化') + '  //  ' + done + ' / ' + total);
    },
  });
  if (missing.length) {
    bootStatusEl.textContent = '載入失敗 ' + missing.length + ' 項 · ' + missing[0];
    retry.onclick = () => renderer.gl.isContextLost() ? location.reload() : bootGame();
    retry.hidden = false;
    return;
  }
  setBootProgress(98, 'HUD 初始化中…');
  await Promise.race([Promise.allSettled([titleLogoReady, pixelHudReady]),
    new Promise(resolve => setTimeout(resolve, 5000))]);
  showTitleMenu();
  requestAnimationFrame(loop);
  finishBootLoader();
}

const supplyCrateMesh = renderer.uploadVoxelMesh(buildSupplyCrateMesh());
const carRustMesh = renderer.uploadVoxelMesh(buildWreckedCarMesh('#6e5544'));
const carSlateMesh = renderer.uploadVoxelMesh(buildWreckedCarMesh('#4d5a64'));
const truckMesh = renderer.uploadVoxelMesh(buildMilitaryTruckMesh());
const fuelMesh = renderer.uploadVoxelMesh(buildFuelClusterMesh());
const barrierMesh = renderer.uploadVoxelMesh(buildBarrierMesh());
const sandbagMesh = renderer.uploadVoxelMesh(buildSandbagBunkerMesh());
const busMesh = renderer.uploadVoxelMesh(buildRuinedBusMesh());
const hedgehogMesh = renderer.uploadVoxelMesh(buildHedgehogMesh());
const ammoPalletMesh = renderer.uploadVoxelMesh(buildAmmoPalletMesh());
const generatorMesh = renderer.uploadVoxelMesh(buildGeneratorMesh());
const apcWreckMesh = renderer.uploadVoxelMesh(buildWreckedApcMesh());
const spaceAsteroidMeshes = [
  renderer.uploadVoxelMesh(buildSpaceAsteroidMesh(0)),
  renderer.uploadVoxelMesh(buildSpaceAsteroidMesh(1)),
  renderer.uploadVoxelMesh(buildSpaceAsteroidMesh(2)),
];
const spaceDebrisMesh = renderer.uploadVoxelMesh(buildSpaceDebrisMesh());

const cityBaked = buildRuinedStructures();
const cityMeshes = {
  overpass: renderer.uploadVoxelMesh(cityBaked.overpass),
  ruinA: renderer.uploadVoxelMesh(cityBaked.ruinA),
  ruinB: renderer.uploadVoxelMesh(cityBaked.ruinB),
  lRuin: renderer.uploadVoxelMesh(cityBaked.lRuin),
  containerRed: renderer.uploadVoxelMesh(cityBaked.containerRed),
  containerTeal: renderer.uploadVoxelMesh(cityBaked.containerTeal),
  containerOlive: renderer.uploadVoxelMesh(cityBaked.containerOlive),
  rubbleWall: renderer.uploadVoxelMesh(cityBaked.rubbleWall),
  streetlamp: renderer.uploadVoxelMesh(cityBaked.streetlamp),
  pillboxBunker: renderer.uploadVoxelMesh(cityBaked.pillboxBunker),
  industrialSilo: renderer.uploadVoxelMesh(cityBaked.industrialSilo),
  collapsedBridge: renderer.uploadVoxelMesh(cityBaked.collapsedBridge),
  watchTower: renderer.uploadVoxelMesh(cityBaked.watchTower),
};

// ======================== EVENLY DISTRIBUTED 1536×1536 NATIVE PIXEL THEATERS ========================
const staticBuildings = buildRuinsStaticBuildings(cityMeshes);

const cityMap = generateRuinedCityMap();
const ruinsTextures = renderer.createCityTextures(cityMap.albedo, cityMap.masks, cityMap.width, cityMap.height);
renderer.setGroundTextures(ruinsTextures.albedoTex, ruinsTextures.masksTex);

const buildingFootprints = extractBuildingFootprints(staticBuildings);
const grassField = buildGrassFieldData(cityMap, buildingFootprints, IS_MOBILE_DEVICE ? 24000 : 64000);
const ruinsGrass = renderer.createGrassVao(grassField.data, grassField.count);
renderer.setGrassVao(ruinsGrass.vao, ruinsGrass.count);

let destrBldSys = createDestructibleBuildingSystem(buildRuinsDestructibles(renderer));
let metropolisTraffic = null;
let metroVehicleMeshes = null;
let onogoroShips = null;

function getActiveDestrBuildings() {
  return (state.mode === 'playing' && destrBldSys) ? destrBldSys.buildings : null;
}

function getBuildingDamageCallbacks() {
  return {
    addParticle,
    addFlashLight,
    addScorch,
    addFloatingText,
    damageTarget,
    damagePlayer,
    spawnMetalSlugExplosion,
    updateDynamicVoxelMesh: (mesh, data, count) => renderer.updateDynamicVoxelMesh(mesh, data, count),
    onBuildingCollapsed() {
      if (destrBldSys) {
        const am = getActiveMap();
        const sunDir = am.isMetropolis
          ? METROPOLIS_LIGHTING.sunDir
          : (am.hasWaterSlow ? COASTAL_LIGHTING.sunDir : LIGHTING_PRESETS[0].sunDir);
        rebuildBuildingShadowMap(destrBldSys, getActiveStaticBuildings(), sunDir, renderer);
      }
    },
    addShake(amt) { state.shake = Math.min(15, Math.max(state.shake, amt)); },
    sfxCollapse() { sfx.playMetalSlugExplosion(true); },
  };
}

theaterCache.ruins = {
  map: cityMap,
  staticBuildings,
  albedoTex: ruinsTextures.albedoTex,
  masksTex: ruinsTextures.masksTex,
  grassVao: ruinsGrass.vao,
  grassCount: ruinsGrass.count,
};

function ensureGroundTheater(mapId) {
  const tid = (mapId === 'african_desert' || mapId === 'onogoro' || mapId === 'metropolis') ? mapId : 'ruins';
  if (theaterCache[tid]) return theaterCache[tid];
  if (tid === 'african_desert') {
    const baked = buildDesertStructures();
    const meshes = {};
    for (const [k, v] of Object.entries(baked)) meshes[k] = renderer.uploadVoxelMesh(v);
    const buildings = buildDesertStaticBuildings(meshes);
    const map = generateDesertMap();
    const tex = renderer.createCityTextures(map.albedo, map.masks, map.width, map.height);
    const fps = extractBuildingFootprints(buildings);
    const gf = buildGrassFieldData(map, fps, IS_MOBILE_DEVICE ? 10000 : 22000);
    const gv = renderer.createGrassVao(gf.data, gf.count);
    theaterCache.african_desert = {
      map, staticBuildings: buildings, albedoTex: tex.albedoTex, masksTex: tex.masksTex,
      grassVao: gv.vao, grassCount: gv.count,
    };
  } else if (tid === 'onogoro') {
    const baked = buildOnogoroStructures();
    const meshes = {};
    for (const [k, v] of Object.entries(baked)) meshes[k] = renderer.uploadVoxelMesh(v);
    const shipMesh = renderer.uploadVoxelMesh(buildOnogoroNavalShip());
    const buildings = buildOnogoroStaticBuildings(meshes);
    const map = generateOnogoroMap();
    const tex = renderer.createCityTextures(map.albedo, map.masks, map.width, map.height);
    const fps = extractBuildingFootprints(buildings);
    const gf = buildGrassFieldData(map, fps, IS_MOBILE_DEVICE ? 14000 : 32000);
    const gv = renderer.createGrassVao(gf.data, gf.count);
    theaterCache.onogoro = {
      map, staticBuildings: buildings, albedoTex: tex.albedoTex, masksTex: tex.masksTex,
      grassVao: gv.vao, grassCount: gv.count, shipMesh,
    };
  } else if (tid === 'metropolis') {
    const baked = buildMetropolisStructures();
    const meshes = {};
    for (const [k, v] of Object.entries(baked)) meshes[k] = renderer.uploadVoxelMesh(v);
    const vBaked = buildMetropolisVehicles();
    const vMeshes = {};
    for (const [k, v] of Object.entries(vBaked)) vMeshes[k] = renderer.uploadVoxelMesh(v);
    metroVehicleMeshes = vMeshes;
    const scenery = buildMetropolisStaticScenery(meshes);
    const map = generateMetropolisMap();
    const tex = renderer.createCityTextures(map.albedo, map.masks, map.width, map.height);
    const gf = buildGrassFieldData(map, [], IS_MOBILE_DEVICE ? 6000 : 12000);
    const gv = renderer.createGrassVao(gf.data, gf.count);
    theaterCache.metropolis = {
      map, staticBuildings: scenery, albedoTex: tex.albedoTex, masksTex: tex.masksTex,
      grassVao: gv.vao, grassCount: gv.count, destrMeshes: meshes, vehicleMeshes: vMeshes,
    };
  }
  return theaterCache[tid] || theaterCache.ruins;
}

function activateGroundTheater(mapId) {
  const tid = (mapId === 'african_desert' || mapId === 'onogoro' || mapId === 'metropolis') ? mapId : 'ruins';
  const th = ensureGroundTheater(tid);
  activeGroundTheaterId = tid;
  renderer.setGroundTextures(th.albedoTex, th.masksTex);
  renderer.setGrassVao(th.grassVao, th.grassCount);
  if (destrBldSys) {
    disposeDestructibleBuildings(destrBldSys, renderer);
    destrBldSys = null;
  }
  if (tid === 'metropolis') {
    destrBldSys = createDestructibleBuildingSystem(buildMetropolisDestructibles(renderer));
    rebuildBuildingShadowMap(destrBldSys, th.staticBuildings, METROPOLIS_LIGHTING.sunDir, renderer);
    metropolisTraffic = createMetropolisTraffic(th.vehicleMeshes, IS_MOBILE_DEVICE ? 36 : 48);
    onogoroShips = null;
  } else if (tid === 'ruins') {
    destrBldSys = createDestructibleBuildingSystem(buildRuinsDestructibles(renderer));
    rebuildBuildingShadowMap(destrBldSys, th.staticBuildings, LIGHTING_PRESETS[0].sunDir, renderer);
    metropolisTraffic = null;
    onogoroShips = null;
  } else if (tid === 'onogoro') {
    destrBldSys = createDestructibleBuildingSystem(buildOnogoroDestructibles(renderer));
    rebuildBuildingShadowMap(destrBldSys, th.staticBuildings, COASTAL_LIGHTING.sunDir, renderer);
    metropolisTraffic = null;
    onogoroShips = createOnogoroNavalShips(th.shipMesh);
  } else {
    renderer.clearBuildingShadowMap();
    metropolisTraffic = null;
    onogoroShips = null;
  }
  return th;
}

// ======================== LOAD OFFICIAL PIXEL-FILTERED PORTRAITS ========================
function applyPortraitsToDom() {
  const bind = (id, key) => {
    const el = document.getElementById(id);
    const url = getPortraitDataUrl(key);
    if (el && url) el.src = url;
  };
  bind('emblem-ea-img', 'emblem_ea');
  bind('emblem-zaft-img', 'emblem_zaft');
  bind('emblem-orb-img', 'emblem_orb');
  refreshActivePortraitDom();
}

function refreshActivePortraitDom() {
  const unit = getActiveUnit();
  const pUrl = getPortraitDataUrl(unit.portraitKey);
  if (pUrl) hudPortraitImg.src = pUrl;
  if (state.mode === 'hangar') {
    const item = HANGAR_CATALOG[state.hangarIdx];
    const hUrl = getPortraitDataUrl(item.portrait);
    if (hUrl) hangarPortraitImg.src = hUrl;
  }
}
loadPixelPortraits(applyPortraitsToDom);

// ======================== GAME STATE ========================
let nextEntityId = 100;

const state = {
  mode: 'title', // 'title' | 'map' | 'faction' | 'unit' | 'hangar' | 'playing'
  mapId: 'ruins', // 'ruins' | 'abaoaqu'
  faction: 'ea', // 'ea' | 'zaft' | 'orb'
  unitId: 'O15011', // 62 SD SEED + STARGAZER model codes
  unitTierFilter: 'ALL',
  time: 0,
  hitstop: 0,
  shake: 0,
  zoom: 1.3,
  targetZoom: 1.3,
  userZoomOverride: null,
  quality: 'standard',
  pixelDensity: 2.0,
  lightPresetIdx: 0,
  lightFrom: null,
  lightBlend: 1.0,
  lightFadeDur: 2.8,
  camX: MAP_CX,
  camY: MAP_CY,
  mouseScreenX: LOGICAL_W * 0.65,
  mouseScreenY: LOGICAL_H * 0.46,
  mouseGroundX: MAP_CX + 80,
  mouseGroundY: MAP_CY,
  mouseGroundZ: 0,
  mouseDownL: false,
  mouseDownR: false,
  keys: new Set(),
  lockedTarget: null,
  missileMarkers: [],

  // Showcase Hangar State
  hangarIdx: 0,
  hangarAngle: 1.32,
  hangarAutoSpin: true,
  hangarViewMode: 'spin', // 'front' | 'back' | 'spin'
  hangarPose: 0, // Used for Rig Check / Ref Skeletal Anims
  hangarWeapon: 'rifle', // Direct-select weapon key: 'rifle' | 'melee' | 'bazooka' | 'asr' | 'launcher' | 'gatling'
  hangarAction: 'idle',  // Direct-select action key: 'idle' | 'attack' | 'walk' | 'air' | 'dash'
  hangarAttackTimer: 0,  // Single-attack weapon demonstration countdown
  hangarAttackDur: 0.7,
  hangarAttackStart: 0,
  hangarAttackSeq: 0,
  hangarMeleeStep: 0,
  hangarRigMode: 0, // 0=OFF, 1=T-POSE, 2=T-POSE + Part-Color Rig Check!

  // Roguelite Wave & Boss State
  paused: false,
  pauseMenuOpen: false,
  pauseSubPanel: 'main', // 'main' | 'controls' | 'settings'
  settingsFromTitle: false,
  touchMode: (() => {
    try {
      const s = window.localStorage.getItem('gundam_pixel_touch');
      return (s === 'on' || s === 'off' || s === 'auto') ? s : 'auto';
    } catch { return 'auto'; }
  })(),
  isTouchDevice: ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || Boolean(window.matchMedia?.('(pointer: coarse)').matches),
  aimMode: (() => { try { return window.localStorage.getItem('gundam_pixel_aim_mode_v1') === 'semi' ? 'semi' : 'manual'; } catch { return 'manual'; } })(),
  mouseButtonsDown: new Set(),
  quickReturnWeapon: null,
  quickReturnTimer: 0,
  touchMoveX: 0,
  touchMoveY: 0,
  touchFire1: false,
  touchFire2: false,
  touchFire3: false,
  touchSubHeld: false,
  touchJumpHeld: false,
  autoFireMg: false,
  gamepadActive: false,
  gpMoveX: 0, gpMoveY: 0, gpAimX: 0, gpAimY: 0,
  gpFire1: false, gpFire2: false, gpFire3: false, gpJumpHeld: false,
  lastSkill23Time: -99,
  upgradeOpenTs: 0,
  gameOverTs: 0,
  upgradePending: false,
  waveClearing: false,
  upgradeChoosing: false,
  upgradeTimer: 0,
  bonusBuffQueue: 0,
  bonusBuffActive: false,
  bonusBuffReason: '',
  bonusBuffTimer: 0,
  dying: false,
  dyingElapsed: 0,
  dyingStage: 0,
  gameOver: false,
  countdownTimer: 0,
  goFlashTimer: 0,
  wave: 1,
  waveKills: 0,
  waveQuota: 5,
  totalKills: 0,
  normalBossesDefeated: 0,
  bossEncounterCount: 0,
  megaBossEncounters: 0,
  spawnTimer: 1.8,
  pendingUpgrades: [],
  waveBannerTimer: 0,
  waveBannerText: '',
  hudBoss: null,
  activeBosses: [],
  freedomIntro: null,
  tsaIntrudeCount: 0,
};
_stateRef = state;
if (isMobilePerfMode()) resizeViewports();

const mech = {
  x: MAP_CX - 18, y: MAP_CY + 8, z: 0,
  vx: 0, vy: 0, vz: 0,
  legYaw: 0, aimYaw: 0,
  pitch: 0, roll: 0,
  stridePhase: 0, grounded: true,
  footImpact: 0, landingSquat: 0, lastStepIndex: 0,
  ap: 1000, maxAp: 1000, hitFlash: 0, invulnTimer: 0,
  boost: 100, maxBoost: 100, boostRegenDelay: 0, overheated: false, isHovering: false,
  qbTimer: 0, qbCooldown: 0,

  weapon: 1,
  specialWeapon: null, // 'bazooka' | 'asr' | null
  specialAmmo: 0, specialMaxAmmo: 0, specialCooldown: 0, twinBazReloadTimer: 0,
  w2Ammo: 0, w2MaxAmmo: 0, w2Cooldown: 0, w2ReloadTimer: 0, shoot2AnimTimer: 0,
  ammo: 100, maxAmmo: 100, reloadTimer: 0, reloadMult: 1.0,
  fireCooldown: 0, missileCooldown: 0, missileMaxCd: BASE_MISSILE_CD, recoilR: 0,
  whipCooldown: 0, whipMaxCd: BASE_WHIP_CD, whipTime: 0,
  rushTimer: 0, rushCooldown: 0, rushMaxCd: 5.0, rushDirX: 0, rushDirY: 0, rushTickTimer: 0, rushHitSet: null,
  funnelActiveTimer: 0, funnelCooldown: 0, funnelMaxCd: 12.0,
  w4Ammo: 0, w4MaxAmmo: 0, w4ReloadTimer: 0, shoot4AnimTimer: 0,
  fatumActiveTimer: 0, fatumCooldown: 0, fatumMaxCd: 10.5,

  axeSwingTime: 0, axeSwingDur: 0.36, axeComboStep: 0, axeHitApplied: false, axeCooldown: 0,
  meleeDashTimer: 0, meleeDashCooldown: 0, meleeDashTx: 0, meleeDashTy: 0, meleeDashStop: 16,

  // Global Melee Hitstun, Heat Rod Paralysis & 6-Hit White Protection State
  hitstunTimer: 0, paralysisTimer: 0,
  meleeHitChain: 0, meleeChainWindow: 0, stunImmuneTimer: 0, statusVfxTimer: 0,

  mgDmgMult: 1.0, mgRateMult: 1.0, axeDmgMult: 1.0, axeRangeMult: 1.0, axeSpeedMult: 1.0, specialDmgMult: 1.0,
  vulcanBurstTimer: 0,
  stealthTimer: 0, stealthMaxDur: 5.0, stealthLastX: 0, stealthLastY: 0,
  missileCount: 6, missileCdMult: 1.0, boostRegenMult: 1.0, speedMult: 1.0, qbCdMult: 1.0,
  synQbOverdrive: 0, synMeleeSiphon: 0, synChainDetonate: 0, synEvadeSalvo: 0,
  qbOverdriveTimer: 0, evadeSalvoIcd: 0,

  stepRippleTimer: 0,
  muzzlePos: { x: MAP_CX - 18, y: MAP_CY + 8, z: 20 },
};

let destructibles = [];
let pickups = [];
let projectiles = [];
let activeWhips = [];
let activeFunnels = [];
let hangarFunnels = [];
let activeFatum = null;
let hangarFatum = null;
let funnelSfxCd = 0;
let particles = [];
let ripples = [];
let windWaves = [];
let scorches = [];
let flashLights = [];
let dashGhosts = [];
let floatingTexts = [];
let delayedBlasts = [];
let spaceFleet = [];
let bossShipEvents = [];
let spaceBeamSweeps = [];
let spaceBeamSweepCd = 4.5;
let hangarShots = [];
let hangarShotCd = 0;
let hangarShotBudget = 0;
let hangarVulcanCd = 0;
let hangarVulcanStep = 0;
let hangarBeamSfxPlayed = false;
const hangarMuzzlePos = { x: 0, y: 0, z: 22, valid: false };
let floatingAsh = [];

for (let i = 0; i < (IS_MOBILE_DEVICE ? 44 : 115); i++) {
  floatingAsh.push({
    x: 160 + Math.random() * (WORLD_W - 320),
    y: 160 + Math.random() * (WORLD_H - 320),
    z: 8 + Math.random() * 56,
    vx: 9 + Math.random() * 14,
    vy: 2 + Math.random() * 6,
    phase: Math.random() * Math.PI * 2,
    size: 2.8, sprite: 22, r: 0.95, g: 0.85, b: 0.72, alpha: 0.65,
  });
}

// 8 Perimeter Avenue Reinforcement Spawn Gates across the expanded 1536×1536 city!
const SPAWN_GATES = [
  { x: MAP_CX, y: 210, jitterX: 140, jitterY: 20 },
  { x: MAP_CX, y: WORLD_H - 210, jitterX: 140, jitterY: 20 },
  { x: 210, y: MAP_CY, jitterX: 20, jitterY: 140 },
  { x: WORLD_W - 210, y: MAP_CY, jitterX: 20, jitterY: 140 },
  { x: 340, y: 220, jitterX: 60, jitterY: 20 },
  { x: WORLD_W - 340, y: 220, jitterX: 60, jitterY: 20 },
  { x: 340, y: WORLD_H - 220, jitterX: 60, jitterY: 20 },
  { x: WORLD_W - 340, y: WORLD_H - 220, jitterX: 60, jitterY: 20 },
];

// ======================== UI MODE NAVIGATION (TITLE / FACTION / HANGAR / PLAY) ========================
function isTouchUiEnabled() {
  if (state.touchMode === 'on') return true;
  if (state.touchMode === 'off') return false;
  return state.isTouchDevice && !state.gamepadActive;
}

let _resetJoyTracking = null;

function clearTouchInputs() {
  state.touchMoveX = 0;
  state.touchMoveY = 0;
  state.touchFire1 = false;
  state.touchFire2 = false;
  state.touchFire3 = false;
  state.touchSubHeld = false;
  state.touchJumpHeld = false;
  if (_resetJoyTracking) _resetJoyTracking();
  if (touchJoyBase) touchJoyBase.classList.remove('visible');
  if (touchJoyKnob) touchJoyKnob.style.transform = 'translate(0px, 0px)';
  [tbtnW1, tbtnW2, tbtnW3, tbtnSub, tbtnJump, tbtnDash].forEach((b) => b && b.classList.remove('pressed'));
}

function syncTouchUiVisibility() {
  if (!touchControlsEl) return;
  const touchOn = isTouchUiEnabled();
  const show = touchOn && state.mode === 'playing' && !state.paused && !state.gameOver && !state.dying && !state.pauseMenuOpen;
  touchControlsEl.classList.toggle('active', show);
  touchControlsEl.classList.toggle('intruder-intro', !!state.freedomIntro);
  if (bossCommsEl) bossCommsEl.classList.toggle('touch-mode', touchOn);
  if (!show || state.freedomIntro) clearTouchInputs();
}

// ======================== MEGA-BOSS IN-BATTLE CRT COMMS ========================
const megaBossComms = createMegaBossComms({
  el: bossCommsEl,
  pilotEl: bossCommsPilotEl,
  textEl: bossCommsTextEl,
  imgEl: bossCommsImgEl,
  sigEl: bossCommsSigEl,
  pilotUrls: PILOT_COMMS_URLS,
  t,
  sfx,
  isTouchUiEnabled,
});

function hideMegaBossComms() {
  megaBossComms.hide();
}

function triggerMegaBossComms(bossOrPilot, phase = 'intro', overrideTier = null) {
  megaBossComms.trigger(bossOrPilot, phase, overrideTier);
}

function tickMegaBossComms(dt) {
  megaBossComms.tick(dt, {
    isPlaying: state.mode === 'playing',
    gameOver: state.gameOver,
    pauseMenuOpen: state.pauseMenuOpen,
  });
}

function setHudVisible(vis) {
  stageEl.classList.toggle('playing', vis && !state.pauseMenuOpen && !isTouchUiEnabled());
  syncTouchUiVisibility();
}

function showPausePanel(panel) {
  state.pauseSubPanel = panel;
  if (panel !== 'gamepad') cancelGamepadBind();
  pauseMainList.classList.toggle('hidden-group', panel !== 'main');
  pauseControlsPanel.classList.toggle('open', panel === 'controls');
  pauseSettingsPanel.classList.toggle('open', panel === 'settings');
  if (pauseGamepadPanel) pauseGamepadPanel.classList.toggle('open', panel === 'gamepad');
  pauseHeader.textContent =
    panel === 'controls' ? t('pause.header.controls') :
    panel === 'settings' ? t('pause.header.settings') :
    panel === 'gamepad' ? t('pause.header.gamepad') :
    t('pause.header.main');
  if (panel === 'gamepad') {
    _bindConfigTab = state.gamepadActive ? 'pad' : (isPcManualMode() ? 'km' : 'kb');
    renderGamepadBindUi();
  }
  const setBackBtn = document.getElementById('btn-pause-set-back');
  if (setBackBtn) {
    setBackBtn.textContent = state.settingsFromTitle ? t('pause.back_title') : t('pause.back_pause');
  }
  if (panel === 'main') pauseMainList.scrollTop = 0;
  else if (panel === 'controls') pauseControlsPanel.scrollTop = 0;
  else if (panel === 'settings') pauseSettingsPanel.scrollTop = 0;
  else if (panel === 'gamepad' && pauseGamepadPanel) pauseGamepadPanel.scrollTop = 0;
  scheduleFitOverlays();
}

function openTitleSettings() {
  state.settingsFromTitle = true;
  state.pauseMenuOpen = true;
  titleOverlay.classList.remove('open');
  showPausePanel('settings');
  pauseOverlay.classList.add('open');
}

function openPauseMenu() {
  if (state.mode !== 'playing' || state.gameOver || upgOverlay.classList.contains('open')) return;
  state.settingsFromTitle = false;
  state.pauseMenuOpen = true;
  state.paused = true;
  state.shake = 0;
  state.hitstop = 0;
  state.mouseDownL = false;
  state.mouseDownR = false;
  state.keys.clear();
  showPausePanel('main');
  pauseOverlay.classList.add('open');
  stageEl.classList.remove('playing');
  syncTouchUiVisibility();
}

function closePauseMenu() {
  const fromTitle = state.settingsFromTitle;
  state.pauseMenuOpen = false;
  state.settingsFromTitle = false;
  pauseOverlay.classList.remove('open');
  if (fromTitle && state.mode === 'title') {
    titleOverlay.classList.add('open');
  } else if (state.mode === 'playing' && !state.gameOver && !upgOverlay.classList.contains('open')) {
    state.paused = false;
    stageEl.classList.toggle('playing', !isTouchUiEnabled());
  }
  syncTouchUiVisibility();
}

function showTitleMenu() {
  sfx.stopBgm();
  hideMegaBossComms();
  state.freedomIntro = null;
  setCameraElevation(33);
  activateGroundTheater('ruins');
  state.mode = 'title';
  state.paused = true;
  state.dying = false;
  state.dyingElapsed = 0;
  state.dyingStage = 0;
  state.gameOver = false;
  mech.destroyed = false;
  state.pauseMenuOpen = false;
  state.settingsFromTitle = false;
  state.shake = 0;
  state.hitstop = 0;
  state.targetZoom = 1.0;
  setHudVisible(false);
  titleOverlay.classList.add('open');
  if (mapOverlay) mapOverlay.classList.remove('open');
  factionOverlay.classList.remove('open');
  unitOverlay.classList.remove('open');
  pauseOverlay.classList.remove('open');
  hangarUi.classList.remove('open');
  upgOverlay.classList.remove('open');
  if (_goUnlockTimer) { clearTimeout(_goUnlockTimer); _goUnlockTimer = null; }
  if (goActionsEl) goActionsEl.classList.remove('ready');
  goOverlay.classList.remove('open');
  syncTitleBestRecordUi();
}

function showMapSelect() {
  sfx.stopBgm();
  state.mode = 'map';
  state.paused = true;
  setHudVisible(false);
  titleOverlay.classList.remove('open');
  if (mapOverlay) mapOverlay.classList.add('open');
  factionOverlay.classList.remove('open');
  unitOverlay.classList.remove('open');
  hangarUi.classList.remove('open');
}

function showFactionSelect() {
  sfx.stopBgm();
  modelLoader.ensureTheaterAssets(state.mapId);
  state.mode = 'faction';
  state.paused = true;
  setHudVisible(false);
  titleOverlay.classList.remove('open');
  if (mapOverlay) mapOverlay.classList.remove('open');
  factionOverlay.classList.add('open');
  unitOverlay.classList.remove('open');
  hangarUi.classList.remove('open');
}

function renderUnitSelectGrid(factionId, tierFilter = state.unitTierFilter || 'ALL') {
  if (!unitGridDynamic) return;
  state.unitTierFilter = tierFilter;
  const allFactionUnits = Object.values(PLAYABLE_UNITS).filter((u) => u.faction === factionId);
  const tierCounts = { ALL: allFactionUnits.length, S: 0, A: 0, B: 0, C: 0 };
  for (const u of allFactionUnits) {
    if (tierCounts[u.tier] !== undefined) tierCounts[u.tier] += 1;
  }
  if (unitTierFilterEl) {
    unitTierFilterEl.querySelectorAll('[data-tier]').forEach((b) => {
      const tk = b.getAttribute('data-tier');
      b.classList.toggle('active', tk === tierFilter);
      let cntEl = b.querySelector('.tier-cnt');
      if (!cntEl) {
        cntEl = document.createElement('span');
        cntEl.className = 'tier-cnt';
        b.appendChild(cntEl);
      }
      cntEl.textContent = String(tierCounts[tk] ?? 0);
    });
  }
  const tierOrd = { S: 0, A: 1, B: 2, C: 3 };
  const units = allFactionUnits
    .filter((u) => tierFilter === 'ALL' || u.tier === tierFilter)
    .sort((a, b) => (tierOrd[a.tier] ?? 9) - (tierOrd[b.tier] ?? 9));
  unitGridDynamic.innerHTML = '';
  units.forEach((u, idx) => {
    const card = document.createElement('div');
    card.className = 'faction-card unit-select-card';
    card.dataset.tier = u.tier;
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.style.setProperty('--stagger', String(Math.min(idx, 15)));
    const imgUrl = getPortraitDataUrl(u.portraitKey || u.id);
    const w3Name = u.builtin3?.short || '—';
    const w4Line = u.builtin4 ? `<div class="faction-desc unit-select-wep" title="[4] ${u.builtin4.short}"><span class="wep-slot">[4]</span>${u.builtin4.short}</div>` : '';
    card.innerHTML = `
      <img class="faction-portrait unit-select-portrait" src="${imgUrl}" alt="${u.nameZh}" />
      <div class="unit-select-info">
        <div class="faction-badge unit-select-badge"><span class="unit-tier-pill">${u.tier}</span><span class="unit-id-code">${u.id}${u.isNonHumanoid ? ' · 特殊' : ''}</span></div>
        <div class="faction-name unit-select-name">${u.nameZh}</div>
        <div class="faction-desc unit-select-wep" title="[1] ${u.rifleLabel}"><span class="wep-slot">[1]</span>${u.rifleLabel}</div>
        <div class="faction-desc unit-select-wep" title="[2] ${u.meleeLabel}"><span class="wep-slot">[2]</span>${u.meleeLabel}</div>
        <div class="faction-desc unit-select-wep" title="[3] ${w3Name}"><span class="wep-slot">[3]</span>${w3Name}</div>
        ${w4Line}
      </div>
    `;
    const launchUnit = () => {
      sfx.unlock();
      startGameWithFaction(u.faction, u.id);
    };
    card.addEventListener('click', launchUnit);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        launchUnit();
      }
    });
    unitGridDynamic.appendChild(card);
  });
}

function showUnitSelect(factionId) {
  sfx.playBgm(factionId);
  state.mode = 'unit';
  state.faction = factionId;
  state.paused = true;
  setHudVisible(false);
  titleOverlay.classList.remove('open');
  if (mapOverlay) mapOverlay.classList.remove('open');
  factionOverlay.classList.remove('open');
  unitOverlay.classList.add('open');
  hangarUi.classList.remove('open');

  unitSelectTitle.textContent = `${t(`fac.${factionId}`)} // ${t('unit.header')}`;
  renderUnitSelectGrid(factionId, 'ALL');
}

function openHangar() {
  state.freedomIntro = null;
  setCameraElevation(33);
  activateGroundTheater('ruins');
  state.mode = 'hangar';
  state.paused = true;
  state.shake = 0;
  state.hitstop = 0;
  state.targetZoom = window.innerWidth <= 920 || window.innerHeight <= 540 ? 2.25 : 2.65;
  state.hangarAngle = 1.32;
  state.hangarAutoSpin = true;
  state.hangarViewMode = 'spin';
  state.hangarAttackTimer = 0;
  state.hangarAction = 'idle';
  setHudVisible(false);
  titleOverlay.classList.remove('open');
  if (mapOverlay) mapOverlay.classList.remove('open');
  factionOverlay.classList.remove('open');
  unitOverlay.classList.remove('open');
  hangarUi.classList.add('open');
  syncHangarViewTabs();
  selectHangarUnit(state.hangarIdx);
}

function syncHangarViewTabs() {
  if (btnHangarFront) btnHangarFront.classList.toggle('active', !state.hangarAutoSpin && state.hangarViewMode === 'front');
  if (btnHangarBackView) btnHangarBackView.classList.toggle('active', !state.hangarAutoSpin && state.hangarViewMode === 'back');
  if (btnHangarSpin) {
    btnHangarSpin.classList.toggle('spin-on', state.hangarAutoSpin);
    btnHangarSpin.classList.toggle('active', false);
    btnHangarSpin.textContent = t('hangar.spin_tab', { val: state.hangarAutoSpin ? 'ON' : 'OFF' });
  }
}

function renderHangarStats(unitId) {
  if (!hangarStatsEl) return;
  const u = PLAYABLE_UNITS[unitId];
  if (!u) {
    hangarStatsEl.innerHTML = '';
    hangarStatsEl.style.display = 'none';
    return;
  }
  hangarStatsEl.style.display = 'flex';
  const ap = u.baseAp || 900;
  const spd = u.speed || 1.0;
  const apScore = Math.max(2, Math.min(10, Math.round((ap - 620) / 95)));
  const spdScore = Math.max(2, Math.min(10, Math.round((spd - 0.72) / 0.085)));
  const tierScore = u.tier === 'S' ? 10 : (u.tier === 'A' ? 9 : (u.tier === 'B' ? 7 : 5));
  const tierLabel = u.tier === 'S' ? 'S 級特裝' : (u.tier === 'A' ? t('hangar.tier.A') : (u.tier === 'B' ? t('hangar.tier.B') : t('hangar.tier.C')));
  const makeRow = (lbl, val, filled, col) => {
    let segs = '';
    for (let i = 0; i < 10; i++) {
      segs += `<span class="hangar-stat-seg" style="${i < filled ? `background:${col};` : ''}"></span>`;
    }
    return `<div class="hangar-stat-row"><span class="hangar-stat-lbl">${lbl}</span><span class="hangar-stat-segs">${segs}</span><span class="hangar-stat-val">${val}</span></div>`;
  };
  hangarStatsEl.innerHTML =
    makeRow(t('hangar.stat.ap'), `${ap}`, apScore, '#52e8a8') +
    makeRow(t('hangar.stat.spd'), `${spd.toFixed(2)}×`, spdScore, '#68e0ff') +
    makeRow(t('hangar.stat.tier'), tierLabel, tierScore, '#ffce4e');
}

let _lastHangarUiMs = 0;
function updateHangarDemoUi(force = false) {
  const now = performance.now();
  if (!force && now - _lastHangarUiMs < 70) return;
  _lastHangarUiMs = now;
  const playing = state.hangarAttackTimer > 0 && state.hangarAction === 'attack';
  if (hangarDemoBadgeEl) {
    if (playing) {
      const item = HANGAR_CATALOG[state.hangarIdx];
      const wList = item ? (HANGAR_WEAPONS[item.id] || []) : [];
      const wObj = wList.find((w) => w.key === state.hangarWeapon);
      const wLabel = wObj ? (wObj.labelKey ? t(wObj.labelKey) : wObj.label) : '';
      hangarDemoBadgeEl.textContent = `▶ ${wLabel}`;
      hangarDemoBadgeEl.classList.add('active');
    } else {
      hangarDemoBadgeEl.classList.remove('active');
    }
  }
  const activeBtn = hangarWeaponListEl?.querySelector('.hangar-wep-btn.playing');
  if (activeBtn) {
    const playEl = activeBtn.querySelector('.hangar-wep-play');
    const barEl = activeBtn.querySelector('.hangar-wep-bar');
    if (playing) {
      const den = Math.max(0.1, state.hangarAttackDur || 0.7);
      if (playEl) playEl.textContent = '▶ 演示中';
      if (barEl) barEl.style.width = `${Math.max(0, Math.min(100, (state.hangarAttackTimer / den) * 100))}%`;
    }
  }
}

function renderHangarSelectors() {
  const item = HANGAR_CATALOG[state.hangarIdx];
  if (!item) return;
  hangarWeaponListEl.innerHTML = '';
  hangarActionListEl.innerHTML = '';

  const isHeroMs = !!HANGAR_WEAPONS[item.id];
  if (!item.hasPoses) {
    hangarWeaponRowEl.style.display = 'none';
    hangarActionRowEl.style.display = 'none';
    hangarVehicleNoteEl.style.display = 'block';
    updateHangarDemoUi();
    return;
  }

  hangarVehicleNoteEl.style.display = 'none';

  // Articulated Hero MS: Clickable 3-Second Auto-Play Weapon Cards + Compact Basic Pose Row!
  if (isHeroMs) {
    const weapons = HANGAR_WEAPONS[item.id];
    if (!weapons.some((w) => w.key === state.hangarWeapon)) {
      state.hangarWeapon = weapons[0].key;
    }
    hangarWeaponRowEl.style.display = 'block';
    hangarActionRowEl.style.display = item.hideBasicPoses ? 'none' : 'flex';
    hangarWeaponLabelEl.textContent = t('hangar.sec.weapons');

    const slotTags = ['[1]', '[2]', '[3]', '[4]', '[5]'];
    weapons.forEach((w, wi) => {
      const isSelected = state.hangarWeapon === w.key;
      const isPlaying = isSelected && state.hangarAction === 'attack' && state.hangarAttackTimer > 0;
      const b = document.createElement('button');
      b.className = 'hangar-wep-btn' + (isPlaying ? ' playing' : (isSelected ? ' selected' : ''));
      const pct = isPlaying ? Math.round((state.hangarAttackTimer / Math.max(0.1, state.hangarAttackDur || 0.7)) * 100) : 0;
      b.innerHTML = `
        <div class="hangar-wep-top">
          <span>${slotTags[wi] || '[W]'}</span>
          <span class="hangar-wep-play">${isPlaying ? '▶ 演示中' : '▶ 演示'}</span>
        </div>
        <div class="hangar-wep-name">${w.labelKey ? t(w.labelKey) : w.label}</div>
        <div class="hangar-wep-bar" style="width:${pct}%"></div>
      `;
      b.addEventListener('click', () => {
        const uMeta = PLAYABLE_UNITS[item.id];
        const bw = uMeta?.builtin3?.weapon;
        const bw4 = uMeta?.builtin4?.weapon;
        const isSeedCannon = (w.key === 'rifle' && !!uMeta?.beam?.seedCannon) || (w.key === 'special' && !!uMeta?.builtin3?.seedCannon) || (w.key === 'w4' && !!uMeta?.builtin4?.seedCannon);
        let dur = 0.65;
        let budget = 1;
        hangarFatum = null;
        if (w.key !== 'w4' && !(w.key === 'special' && bw === 'funnel')) hangarFunnels = [];
        if (item.isShip) {
          dur = (w.key === 'aa_loh' || w.key === 'aa_all' || w.key === 'et_meteor' || w.key === 'et_all' || w.key === 'nz_all' || w.key === 'ag_all' || w.key === 'nl_all') ? 2.8 : 2.2;
          budget = 1;
          sfx.playHitClank();
        } else if (w.key === 'melee') {
          if (uMeta?.builtin2) {
            const b2 = uMeta.builtin2;
            budget = 1;
            dur = b2.seedCannon ? 0.72 : (b2.weapon === 'missile' ? 0.85 : 0.65);
            sfx.playHitClank();
          } else {
            const step = (state.hangarWeapon === 'melee') ? ((state.hangarMeleeStep + 1) % 3) : 0;
            state.hangarMeleeStep = step;
            dur = (strikes[step]?.duration || 0.42) + 0.12;
            budget = 0;
            sfx.playPlasmaBlade();
          }
        } else if (w.key === 'w4' && bw4 === 'funnel') {
          budget = 0;
          dur = 3.8;
          sfx.playBeam(false);
          hangarFunnels = [];
          const fMeshes = ['2098', '2099', '2098', '2099', '2098', '2099', '2099', '2099'];
          const fCount = uMeta.builtin4.count || 8;
          for (let fi = 0; fi < fCount; fi++) {
            const a = (fi / fCount) * Math.PI * 2 + 0.35;
            const dist = 54 + (fi % 2) * 24;
            hangarFunnels.push({
              mesh: fMeshes[fi % fMeshes.length],
              x: MAP_CX, y: MAP_CY, z: 22,
              goalX: MAP_CX + Math.cos(a) * dist,
              goalY: MAP_CY + Math.sin(a) * dist,
              goalZ: 24 + (fi % 3) * 8,
              yaw: a,
              fireCd: 0.45 + fi * 0.12,
              age: 0,
            });
          }
        } else if (w.key === 'w4' && bw4 === 'fatum') {
          budget = 0;
          dur = 4.5;
          const fa = state.hangarAngle;
          const endX = MAP_CX + Math.cos(fa) * 82;
          const endY = MAP_CY + Math.sin(fa) * 82;
          hangarFatum = {
            x: MAP_CX, y: MAP_CY, z: 22,
            startX: MAP_CX, startY: MAP_CY, endX, endY,
            goalX: endX, goalY: endY, goalZ: 26,
            yaw: fa, pitch: 0, phase: 'launch',
            age: 0, retargetCd: 0.9, fireCd: 0.35,
          };
          sfx.playQuickBoost();
          sfx.playPlasmaBlade();
        } else if (w.key === 'w4') {
          budget = 1;
          dur = (item.id === 'O15019' || item.id === 'O15110') ? 1.05 : 0.78;
          sfx.playHitClank();
        } else if (w.key === 'special' && bw === 'whip') {
          budget = 0;
          dur = 0.85;
          if (uMeta.builtin3.anchor) sfx.playHitClank();
          else sfx.playPlasmaBlade();
        } else if (w.key === 'special' && bw === 'rush') {
          budget = 0;
          dur = 0.72;
          sfx.playPlasmaBlade();
        } else if (w.key === 'special' && bw === 'funnel') {
          budget = 0;
          dur = 3.8;
          sfx.playBeam(false);
          hangarFunnels = [];
          const fMeshes = ['2098', '2099', '2098', '2099', '2098', '2099', '2099', '2099'];
          const fCount = uMeta.builtin3.count || 8;
          for (let fi = 0; fi < fCount; fi++) {
            const a = (fi / fCount) * Math.PI * 2 + 0.35;
            const dist = 54 + (fi % 2) * 24;
            hangarFunnels.push({
              mesh: fMeshes[fi % fMeshes.length],
              x: MAP_CX, y: MAP_CY, z: 22,
              goalX: MAP_CX + Math.cos(a) * dist,
              goalY: MAP_CY + Math.sin(a) * dist,
              goalZ: 24 + (fi % 3) * 8,
              yaw: a,
              fireCd: 0.45 + fi * 0.12,
              age: 0,
            });
          }
        } else if (w.key === 'special' && bw === 'vulcan') {
          const vInt = uMeta.builtin3.burstInterval || 0.082;
          if (!uMeta.builtin3.headTwin) {
            const fireDur = uMeta.builtin3.duration || 1.02;
            dur = fireDur + 0.31;
            budget = Math.max(8, Math.floor((fireDur - 0.04) / vInt));
          } else {
            dur = Math.min(2.2, uMeta.builtin3.duration || 1.8);
            budget = Math.max(8, Math.ceil(dur / vInt));
          }
          sfx.playHitClank();
        } else if (w.key === 'special' && (uMeta?.builtin3?.stealthDur || 0) > 0) {
          budget = uMeta.builtin3.burst || 3;
          dur = 3.2;
          sfx.playHitClank();
        } else if (w.key === 'special' && (uMeta?.builtin3?.burst || 0) > 1) {
          budget = uMeta.builtin3.burst;
          dur = Math.max(0.65, budget * (uMeta.builtin3.burstInterval || 0.06) + 0.18);
          sfx.playHitClank();
        } else if (w.key === 'rifle' && uMeta?.primaryBurst > 1) {
          budget = uMeta.primaryBurst;
          dur = Math.max(0.58, budget * (uMeta.primaryBurstInterval || 0.08) + 0.22);
          sfx.playHitClank();
        } else if (w.key === 'rifle' && uMeta && !uMeta.beam && !uMeta.explosivePrimary && !uMeta.railgunPrimary && !uMeta.shotgunPellets && !uMeta.boomerangPrimary && (uMeta.baseFireCd || 0.5) < 0.25) {
          budget = 5;
          dur = 0.62;
          sfx.playHitClank();
        } else {
          budget = 1;
          dur = isSeedCannon ? 0.72 : (bw === 'missile' ? 0.85 : 0.65);
          sfx.playHitClank();
        }
        let hangarWindup = 0.04;
        const hRigMeta = heroModels[item.id]?.inspection?.rigMeta;
        if (w.key === 'rifle' && (hRigMeta?.muzzleNodes?.slot1FireTime || 0) >= 0.40) {
          const actSpd = hRigMeta.actions?.shoot1?.speed || 1.2;
          hangarWindup = Math.max(0.04, (hRigMeta.muzzleNodes.slot1FireTime / actSpd) - 0.03);
          dur = Math.max(dur, hangarWindup + 0.62);
        } else if (w.key === 'special' && bw === 'vulcan' && !uMeta.builtin3.headTwin) {
          const actSpd3 = hRigMeta?.actions?.shoot3?.speed || 1.0;
          hangarWindup = Math.max(0.04, ((hRigMeta?.muzzleNodes?.slot3FireTime || 0.167) / actSpd3) - 0.02);
        } else if (w.key === 'special' && bw === 'missile' && (hRigMeta?.muzzleNodes?.slot3FireTime || 0) >= 0.22) {
          const actSpd3 = hRigMeta.actions?.shoot3?.speed || 1.2;
          hangarWindup = Math.max(0.04, (hRigMeta.muzzleNodes.slot3FireTime / actSpd3) - 0.02);
          dur = Math.max(dur, hangarWindup + 0.72);
        } else if (w.key === 'w4' && bw4 === 'asr' && (hRigMeta?.muzzleNodes?.slot4FireTime || 0) >= 0.40) {
          const actSpd4 = hRigMeta.actions?.shoot4?.speed || 1.0;
          hangarWindup = Math.max(0.04, (hRigMeta.muzzleNodes.slot4FireTime / actSpd4) - 0.04);
          dur = Math.max(dur, hangarWindup + 0.75);
        }
        state.hangarWeapon = w.key;
        state.hangarAction = 'attack';
        state.hangarAttackDur = dur;
        state.hangarAttackTimer = dur;
        state.hangarAttackStart = state.time;
        state.hangarAttackSeq = (state.hangarAttackSeq || 0) + 1;
        hangarShotCd = hangarWindup;
        hangarShotBudget = budget;
        hangarVulcanCd = 0.04;
        hangarVulcanStep = 0;
        hangarBeamSfxPlayed = false;
        renderHangarSelectors();
      });
      hangarWeaponListEl.appendChild(b);
    });

    const actions = [
      { key: 'idle', label: t('hangar.act.idle') },
      { key: 'walk', label: t('hangar.act.walk') },
      { key: 'dash', label: t('hangar.act.dash') },
      { key: 'air',  label: t('hangar.act.air') },
    ];
    actions.forEach((a) => {
      const b = document.createElement('button');
      b.className = 'hangar-pose-btn' + (state.hangarAction === a.key ? ' active' : '');
      b.textContent = a.label;
      b.addEventListener('click', () => {
        state.hangarAttackTimer = 0;
        state.hangarAction = a.key;
        renderHangarSelectors();
      });
      hangarActionListEl.appendChild(b);
    });
    updateHangarDemoUi();
    return;
  }
}

function selectHangarUnit(idx) {
  state.hangarIdx = idx;
  state.hangarPose = 0;
  state.hangarAttackTimer = 0;
  state.hangarAttackDur = 0.7;
  state.hangarMeleeStep = 0;
  hangarShots = [];
  hangarFunnels = [];
  hangarFatum = null;
  hangarShotCd = 0;
  hangarShotBudget = 0;
  hangarVulcanCd = 0;
  hangarVulcanStep = 0;
  hangarBeamSfxPlayed = false;
  hangarMuzzlePos.valid = false;
  const item = HANGAR_CATALOG[idx];
  modelLoader.ensureHangarUnit(item.id);
  const weapons = HANGAR_WEAPONS[item.id];
  state.hangarWeapon = weapons ? weapons[0].key : 'rifle';
  state.hangarAction = 'idle';
  const compactH = window.innerWidth <= 920 || window.innerHeight <= 540;
  const baseZ = item.hangarZoom || (compactH ? 2.25 : 2.65);
  state.targetZoom = compactH && item.hangarZoom ? Math.max(1.2, item.hangarZoom * 0.85) : baseZ;
  const isEa = item.factionId === 'ea' || item.faction.includes('EARTH FEDERATION');
  const isOrb = item.factionId === 'orb';
  hangarFactionEl.textContent = item.factionId ? t(`hangar.fac.${item.factionId}`) : (isEa ? t('hangar.fac.ea') : t('hangar.fac.zaft'));
  hangarFactionEl.classList.toggle('efsf', isEa || isOrb);
  hangarNameEl.textContent = item.isShip ? t(`hc.${item.id}.name`) : item.name;
  hangarRoleEl.textContent = item.isShip ? t(`hc.${item.id}.role`) : item.role;
  hangarDescEl.textContent = item.isShip ? t(`hc.${item.id}.desc`) : item.desc;
  renderHangarStats(item.id);
  renderHangarSelectors();
  const url = getPortraitDataUrl(item.portrait);
  if (url) hangarPortraitImg.src = url;
  // Rebuild Right-Column Scrollable Categorized Unit Roster: 3 Factions + Warships
  const prevScroll = hangarTabsEl.scrollTop;
  hangarTabsEl.innerHTML = '';
  const groups = [
    { key: 'ea',   label: '▸ 地球聯合軍',       cls: 'ea',   match: (u) => !u.isShip && u.factionId === 'ea' },
    { key: 'zaft', label: '▸ 札夫特',           cls: 'zaft', match: (u) => !u.isShip && u.factionId === 'zaft' },
    { key: 'orb',  label: '▸ 三艦同盟（歐普）', cls: 'orb',  match: (u) => !u.isShip && u.factionId === 'orb' },
    { key: 'ship', label: t('hangar.cat.ship'), cls: 'ship', match: (u) => !!u.isShip },
  ];
  const tierOrdH = { S: 0, A: 1, B: 2, C: 3 };
  groups.forEach((g) => {
    const items = HANGAR_CATALOG
      .map((u, i) => ({ u, i }))
      .filter(({ u }) => g.match(u))
      .sort((a, b) => (g.key === 'ship' ? 0 : ((tierOrdH[a.u.tier] ?? 9) - (tierOrdH[b.u.tier] ?? 9))));
    if (!items.length) return;
    const sec = document.createElement('div');
    sec.className = 'hangar-cat-group';
    const title = document.createElement('div');
    title.className = `hangar-cat-title ${g.cls}`;
    title.textContent = `${g.label} (${items.length})`;
    const grid = document.createElement('div');
    grid.className = 'hangar-cat-grid';
    items.forEach(({ u, i }) => {
      const b = document.createElement('button');
      const cls = u.isShip ? 'ship' : (u.factionId === 'zaft' ? 'zeon' : (u.factionId === 'orb' ? 'orb' : 'efsf'));
      b.className = `hangar-thumb-btn ${cls}` + (i === idx ? ' active' : '');
      b.title = u.isShip ? t(`hc.${u.id}.name`) : `${u.name} (${u.id})`;
      const img = document.createElement('img');
      const thumbUrl = getPortraitDataUrl(u.portrait);
      if (thumbUrl) img.src = thumbUrl;
      img.alt = u.name;
      b.appendChild(img);
      b.addEventListener('click', () => selectHangarUnit(i));
      grid.appendChild(b);
    });
    sec.appendChild(title);
    sec.appendChild(grid);
    hangarTabsEl.appendChild(sec);
  });
  hangarTabsEl.scrollTop = prevScroll;
  scheduleFitOverlays();
}

function startGameWithFaction(factionId, unitId = null) {
  const defaultId = FACTIONS[factionId]?.defaultUnit || 'O15011';
  const resolvedUnitId = unitId || defaultId;
  const unit = PLAYABLE_UNITS[resolvedUnitId] || PLAYABLE_UNITS.O15011;
  state.faction = unit.faction;
  state.unitId = unit.id;
  state.mode = 'playing';
  const activeMapStart = getActiveMap();
  if (typeof activeMapStart.lightingIdx === 'number') {
    state.lightPresetIdx = activeMapStart.lightingIdx;
  }
  modelLoader.ensureTheaterAssets(state.mapId);
  modelLoader.ensureBattleAssets({ unitId: unit.id, faction: state.faction, isSpace: isSpaceMap(), mapId: state.mapId });
  state.targetZoom = getPreferredBattleZoom();
  state.zoom = state.targetZoom;
  try { screen.orientation?.lock?.('landscape')?.catch?.(() => {}); } catch {}
  btnZoom.textContent = t('set.zoom_btn', { val: state.targetZoom.toFixed(1) });
  btnZoom.classList.toggle('active', Math.abs(state.targetZoom - getDefaultZoom()) > 0.05);

  const wl = getLocalizedWeaponLabel(unit);
  topLeftEl.style.borderLeftColor = unit.accent;
  hudUnitTitle.textContent = getLocalizedUnitName(unit.id);
  hudUnitTitle.style.color = unit.titleColor;
  hudUnitSub.textContent = `${t(`fac.${state.faction}`)} · FHD 1920×1080`;
  const w3Label = unit.builtin3?.short || '—';
  hudKeys1.innerHTML = `<kbd>1</kbd> ${wl.rifle} (<kbd>R</kbd>) &nbsp; <kbd>2</kbd> ${wl.melee} &nbsp; <kbd>3</kbd> ${w3Label}`;
  refreshActivePortraitDom();

  titleOverlay.classList.remove('open');
  if (mapOverlay) mapOverlay.classList.remove('open');
  factionOverlay.classList.remove('open');
  unitOverlay.classList.remove('open');
  pauseOverlay.classList.remove('open');
  hangarUi.classList.remove('open');
  state.pauseMenuOpen = false;
  setHudVisible(true);

  resetRun();
  sfx.playSortie();
}

function getLocalizedUnitName(unitId) {
  const u = PLAYABLE_UNITS[unitId];
  return u ? u.nameZh : unitId;
}

function getLocalizedWeaponLabel(unit) {
  return {
    rifle: unit.rifleLabel || '光束步槍',
    melee: unit.meleeLabel || '光束軍刀三連斬',
  };
}

function getLocalizedHeavy(factionId, which) {
  const u = getActiveUnit();
  if (u?.builtin3) {
    return { key: u.builtin3.weapon, name: u.builtin3.name, short: u.builtin3.short, ammo: u.builtin3.ammo, desc: '' };
  }
  return { key: 'asr', name: '高能光束砲', short: '光束砲', ammo: 4, desc: '' };
}

function applyI18n() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  });

  // Update simplified unit card weapon descriptions
  const unitKeys = ['zaku', 'gouf', 'char', 'dom', 'kampfer', 'gm', 'gundam', 'gm79', 'rx78', 'guncannon'];
  for (const k of unitKeys) {
    const el = document.getElementById(`desc-${k}`);
    if (el) {
      el.innerHTML = `• ${t('unit.weapons_prefix')}${t(`unit.${k}.weapons`)}<br/>• ${t('unit.airdrop_prefix')}${t(`unit.${k}.airdrop`)}`;
    }
  }

  // Update Language toggle button active state
  const curLang = getLang();
  document.querySelectorAll('[data-lang]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-lang') === curLang);
  });

  // Update Settings buttons
  if (btnTouchMode) {
    btnTouchMode.textContent = t(`set.touch.${state.touchMode}`);
    btnTouchMode.classList.toggle('active', state.touchMode === 'on');
  }
  syncAimModeUi();
  if (btnZoom) {
    const shownZoom = state.mode === 'playing' ? state.targetZoom : getPreferredBattleZoom();
    btnZoom.textContent = t('set.zoom_btn', { val: shownZoom.toFixed(1) });
    btnZoom.classList.toggle('active', Math.abs(shownZoom - getDefaultZoom()) > 0.05);
  }
  syncQualityUi();
  if (btnLight) btnLight.textContent = `[G] ${t(`light.${state.lightPresetIdx}`)}`;
  if (btnMute) {
    btnMute.textContent = t('set.mute_btn', { val: sfx.muted ? 'OFF' : 'ON' });
    btnMute.classList.toggle('active', sfx.muted);
  }
  syncTitleBestRecordUi();
  syncFullscreenUi();
  syncTouchUiVisibility();

  // Update Pause header & back button
  if (pauseOverlay.classList.contains('open')) {
    showPausePanel(state.pauseSubPanel);
  } else {
    pauseHeader.textContent = t('pause.header.main');
  }

  // Update Hangar view tabs & selectors
  syncHangarViewTabs();
  if (btnHangarRig) btnHangarRig.textContent = t(`hangar.rig.${state.hangarRigMode}`);
  if (state.mode === 'hangar') {
    selectHangarUnit(state.hangarIdx);
  }

  // Update Controls loadout hint when playing
  if (state.mode === 'playing') {
    const unit = getActiveUnit();
    const wl = getLocalizedWeaponLabel(unit);
    const w3Label = unit.builtin3?.short || '—';
    hudKeys1.innerHTML = `<kbd>1</kbd> ${wl.rifle} (<kbd>R</kbd>) &nbsp; <kbd>2</kbd> ${wl.melee} &nbsp; <kbd>3</kbd> ${w3Label}`;
  }
}

document.getElementById('btn-pause-resume').addEventListener('click', () => { sfx.unlock(); closePauseMenu(); });
document.getElementById('btn-pause-restart').addEventListener('click', () => { sfx.unlock(); closePauseMenu(); resetRun(); });
document.getElementById('btn-pause-controls').addEventListener('click', () => { sfx.unlock(); showPausePanel('controls'); });
document.getElementById('btn-pause-settings').addEventListener('click', () => { sfx.unlock(); showPausePanel('settings'); });
document.getElementById('btn-pause-menu').addEventListener('click', () => { sfx.unlock(); showTitleMenu(); });
document.getElementById('btn-pause-ctrl-back').addEventListener('click', () => { sfx.unlock(); showPausePanel('main'); });
document.getElementById('btn-pause-set-back').addEventListener('click', () => {
  sfx.unlock();
  if (state.settingsFromTitle) closePauseMenu();
  else showPausePanel('main');
});
const btnOpenGpConfig = document.getElementById('btn-open-gp-config');
if (btnOpenGpConfig) btnOpenGpConfig.addEventListener('click', () => { sfx.unlock(); showPausePanel('gamepad'); });
const btnPauseGpBack = document.getElementById('btn-pause-gp-back');
if (btnPauseGpBack) btnPauseGpBack.addEventListener('click', () => { sfx.unlock(); showPausePanel('settings'); });
const btnGpReset = document.getElementById('btn-gp-reset');
if (btnGpReset) btnGpReset.addEventListener('click', () => { sfx.unlock(); resetGamepadMap(); });

document.querySelectorAll('[data-lang]').forEach((btn) => {
  btn.addEventListener('click', () => {
    sfx.unlock();
    setLang(btn.getAttribute('data-lang'));
    applyI18n();
  });
});

function isFullscreenActive() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}
function syncFullscreenUi() {
  if (!btnFullscreen) return;
  const on = isFullscreenActive();
  btnFullscreen.textContent = t('set.fullscreen_btn', { val: on ? 'ON' : 'OFF' });
  btnFullscreen.classList.toggle('active', on);
}
function enterFullscreenSafe() {
  try {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req && !isFullscreenActive()) {
      const p = req.call(el, { navigationUI: 'hide' });
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch {}
}
function toggleFullscreen() {
  try {
    if (isFullscreenActive()) {
      const ex = document.exitFullscreen || document.webkitExitFullscreen;
      if (ex) { const p = ex.call(document); if (p && typeof p.catch === 'function') p.catch(() => {}); }
    } else {
      enterFullscreenSafe();
    }
  } catch {}
}
document.addEventListener('fullscreenchange', () => { syncFullscreenUi(); resizeViewports(); });
document.addEventListener('webkitfullscreenchange', () => { syncFullscreenUi(); resizeViewports(); });
if (btnFullscreen) btnFullscreen.addEventListener('click', () => { sfx.unlock(); toggleFullscreen(); });

document.getElementById('btn-start-play').addEventListener('click', () => {
  sfx.unlock();
  if (IS_MOBILE_DEVICE) enterFullscreenSafe();
  showMapSelect();
});
document.getElementById('btn-map-back')?.addEventListener('click', showTitleMenu);
document.getElementById('choose-map-ruins')?.addEventListener('click', () => { sfx.unlock(); state.mapId = 'ruins'; showFactionSelect(); });
document.getElementById('choose-map-abaoaqu')?.addEventListener('click', () => { sfx.unlock(); state.mapId = 'abaoaqu'; modelLoader.ensureTheaterAssets('abaoaqu'); showFactionSelect(); });
document.getElementById('choose-map-african_desert')?.addEventListener('click', () => { sfx.unlock(); state.mapId = 'african_desert'; modelLoader.ensureTheaterAssets('african_desert'); showFactionSelect(); });
document.getElementById('choose-map-onogoro')?.addEventListener('click', () => { sfx.unlock(); state.mapId = 'onogoro'; modelLoader.ensureTheaterAssets('onogoro'); showFactionSelect(); });
document.getElementById('choose-map-metropolis')?.addEventListener('click', () => { sfx.unlock(); state.mapId = 'metropolis'; showFactionSelect(); });
document.getElementById('btn-open-settings').addEventListener('click', () => { sfx.unlock(); openTitleSettings(); });
document.getElementById('btn-open-hangar').addEventListener('click', () => { sfx.unlock(); openHangar(); });
document.getElementById('btn-faction-back').addEventListener('click', showMapSelect);
document.getElementById('choose-faction-ea')?.addEventListener('click', () => { sfx.unlock(); showUnitSelect('ea'); });
document.getElementById('choose-faction-zaft')?.addEventListener('click', () => { sfx.unlock(); showUnitSelect('zaft'); });
document.getElementById('choose-faction-orb')?.addEventListener('click', () => { sfx.unlock(); showUnitSelect('orb'); });
document.getElementById('btn-unit-back').addEventListener('click', () => { sfx.unlock(); showFactionSelect(); });
if (unitTierFilterEl) {
  unitTierFilterEl.querySelectorAll('[data-tier]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx.unlock();
      renderUnitSelectGrid(state.faction, btn.getAttribute('data-tier') || 'ALL');
    });
  });
}
document.getElementById('btn-hangar-back').addEventListener('click', showTitleMenu);
if (btnHangarFront) {
  btnHangarFront.addEventListener('click', () => {
    state.hangarAutoSpin = false;
    state.hangarViewMode = 'front';
    state.hangarAngle = 1.32;
    syncHangarViewTabs();
  });
}
if (btnHangarBackView) {
  btnHangarBackView.addEventListener('click', () => {
    state.hangarAutoSpin = false;
    state.hangarViewMode = 'back';
    state.hangarAngle = 1.32 + Math.PI;
    syncHangarViewTabs();
  });
}
if (btnHangarSpin) {
  btnHangarSpin.addEventListener('click', () => {
    state.hangarAutoSpin = !state.hangarAutoSpin;
    state.hangarViewMode = state.hangarAutoSpin ? 'spin' : 'front';
    syncHangarViewTabs();
  });
}
if (btnHangarRig) {
  btnHangarRig.addEventListener('click', () => {
    state.hangarRigMode = (state.hangarRigMode + 1) % 3;
    if (state.hangarRigMode !== 2) state.hangarPose = 0;
    renderHangarSelectors();
    btnHangarRig.textContent = t(`hangar.rig.${state.hangarRigMode}`);
    btnHangarRig.classList.toggle('active', state.hangarRigMode > 0);
    if (hangarRigLegend) hangarRigLegend.style.display = state.hangarRigMode === 2 ? 'block' : 'none';
  });
}

// ======================== ENEMY & BOSS FACTORY ========================
function createEnemyMs(msType, x, y, z = 0, wave = 1, perched = false) {
  const diff = getDifficultyMult(wave);
  const hp = Math.round((400 + (wave - 1) * 70) * (0.58 + 0.42 * diff));
  const a = Math.atan2(mech.y - y, mech.x - x);
  const uMeta = PLAYABLE_UNITS[msType];
  return {
    id: nextEntityId++,
    type: msType,
    enemyFaction: uMeta?.faction || 'zaft',
    label: uMeta ? uMeta.nameZh : msType,
    isEnemy: true,
    isMs: true,
    x, y, z, vx: 0, vy: 0,
    perched,
    hp, maxHp: hp,
    radius: (msType === 'O15067' || msType === 'O15070') ? 20 : 10,
    height: (msType === 'O15067' || msType === 'O15070') ? 46 : 28,
    legYaw: a, aimYaw: a,
    stride: Math.random() * 6.28,
    footImpact: 0, lastStepIndex: 0,
    strafeDir: Math.random() < 0.5 ? 1 : -1,
    strafeTimer: 1.0 + Math.random() * 1.4,
    fireCd: 1.1 + Math.random() * 1.1,
    burstLeft: 0, burstCd: 0,
    evadeCd: 1.5 + Math.random() * 1.5,
    evadeTimer: 0,
    smokeCd: 0,
    hitFlash: 0,
    hitstunTimer: 0, paralysisTimer: 0, armorBreakTimer: 0,
    meleeHitChain: 0, meleeChainWindow: 0, stunImmuneTimer: 0, statusVfxTimer: 0,
  };
}

function createEnemyTank(tankType, x, y, wave = 1) {
  const diff = getDifficultyMult(wave);
  const isPod = tankType === 'ball' || tankType === 'oggo';
  // Fire-support units (Ball, Oggo, Type-61, Magella): ~45% of regular mook MS HP!
  const hp = Math.round((165 + (wave - 1) * 28) * (0.58 + 0.42 * diff));
  const a = Math.atan2(mech.y - y, mech.x - x);
  const labelMap = { type61: 'M61A5 TYPE-61', magella: 'HT-01B MAGELLA', ball: 'RB-79 BALL', oggo: 'MP-02A OGGO' };
  return {
    id: nextEntityId++,
    type: tankType, // 'type61' | 'magella' | 'ball' | 'oggo'
    label: labelMap[tankType] || tankType.toUpperCase(),
    isEnemy: true,
    isTank: true,
    isSpacePod: isPod,
    skirt: Math.random() < 0.55,
    x, y, z: isPod ? 12 : 0, vx: 0, vy: 0,
    bobPhase: Math.random() * Math.PI * 2,
    hp, maxHp: hp,
    radius: isPod ? 11 : 12, height: isPod ? 14 : 12,
    hullYaw: a, turretYaw: a,
    flankSign: Math.random() < 0.5 ? 1 : -1,
    fireCd: 1.5 + Math.random() * 1.3,
    mgCd: 1.0 + Math.random() * 0.6,
    smokeCd: 0,
    hitFlash: 0,
    hitstunTimer: 0, paralysisTimer: 0, armorBreakTimer: 0,
    meleeHitChain: 0, meleeChainWindow: 0, stunImmuneTimer: 0, statusVfxTimer: 0,
  };
}

function sampleUniqueWeighted(pool, count) {
  const remaining = [...pool];
  const out = [];
  while (out.length < count && remaining.length > 0) {
    const picked = remaining[Math.floor(Math.random() * remaining.length)];
    out.push(picked);
    for (let i = remaining.length - 1; i >= 0; i--) {
      if (remaining[i] === picked) remaining.splice(i, 1);
    }
  }
  return out;
}

function pickInitialMookId(idx = 0) {
  const pool = SD_FACTION_POOLS[state.faction] || SD_FACTION_POOLS.ea;
  if (pool.dualFaction) {
    if (idx % 2 === 0) return pool.mooksEa[Math.floor(Math.random() * pool.mooksEa.length)];
    return pickZaftMookForMap(state.mapId, pool.mooksZaft);
  }
  if (pool.enemyFaction === 'zaft') {
    return pickZaftMookForMap(state.mapId, pool.mooks);
  }
  return pool.mooks[Math.floor(Math.random() * pool.mooks.length)];
}

function pickRandomBTierBossTypes(faction, count) {
  const fpool = SD_FACTION_POOLS[faction] || SD_FACTION_POOLS.ea;
  const rawEscorts = (faction === 'ea' || faction === 'orb')
    ? getZaftBEscortsForMap(state.mapId, fpool.bEscorts || fpool.bEscortsZaft || fpool.bosses)
    : (fpool.bEscorts || fpool.bEscortsZaft || fpool.bosses);
  const picked = sampleUniqueWeighted(rawEscorts, count);
  while (picked.length < count && rawEscorts.length > 0) {
    picked.push(rawEscorts[Math.floor(Math.random() * rawEscorts.length)]);
  }
  return picked.map((id) => `boss_${id}`);
}

function createBossUnit(bossType, wave, sx, sy, squadHpScale, encounterNum = 0, bossEncTotal = 1, opts = {}) {
  const unitCode = bossType.replace(/^boss_/, '');
  const uMeta = PLAYABLE_UNITS[unitCode];
  const meta = BOSS_META[bossType] || { nameZh: uMeta?.nameZh || unitCode, portraitKey: unitCode, hpMult: 1.0, spd: 92 };
  const isMegaBoss = !!opts.isMegaBoss || (!opts.isEscort && !!meta.isMegaBoss);
  const isEscort = !!opts.isEscort || uMeta?.tier === 'B';
  const diff = getDifficultyMult(wave);
  const activeTier = getActiveUnit().tier;
  const tierBase = activeTier === 'S' ? 1.38 : (activeTier === 'A' ? 1.24 : (activeTier === 'B' ? 1.12 : 1.0));
  const tierScale = (0.66 + 0.34 * diff) * tierBase;
  const encBoost = Math.pow(1.09, Math.max(0, bossEncTotal - 1));
  const escortMult = isEscort ? 0.55 : 1.0;
  const baseHp = isMegaBoss
    ? (4200 + Math.max(0, wave - 2) * 460) * tierScale * encBoost * squadHpScale
    : (2650 + Math.max(0, wave - 2) * 320) * tierScale * encBoost * (meta.hpMult || 1.0) * squadHpScale * escortMult;
  const hp = Math.round(baseHp);
  // Progressive Ranged Armor vs Weapon 1 (bypassed 100% by Melee & Weapon 3/4 or Armor Break!)
  const baseArmor = bossEncTotal >= 9
    ? Math.min(0.45, 0.35 + Math.floor((bossEncTotal - 6) / 3) * 0.05)
    : (bossEncTotal >= 6 ? 0.32 : (bossEncTotal >= 4 ? 0.24 : (bossEncTotal >= 3 ? 0.16 : 0)));
  const rangedArmorPct = opts.isIntruder
    ? Math.min(0.48, Math.max(baseArmor, 0.28))
    : (isMegaBoss ? Math.min(0.45, Math.max(baseArmor, 0.18)) : baseArmor);
  const a = Math.atan2(mech.y - sy, mech.x - sx);

  return {
    id: nextEntityId++,
    type: bossType,
    enemyFaction: opts.enemyFaction || uMeta?.faction || 'zaft',
    label: uMeta?.nameZh || meta.nameZh || (meta.labelKey ? t(meta.labelKey) : unitCode),
    portraitKey: uMeta?.portraitKey || meta.portraitKey || unitCode,
    hoverGlide: !!meta.hoverGlide,
    bossSpd: (meta.spd || 92) * (opts.isIntruder ? 1.28 : (isMegaBoss ? 1.16 : 1.06)),
    isEnemy: true,
    isBoss: true,
    isMegaBoss,
    isEscort,
    isIntruder: !!opts.isIntruder,
    bossEncNum: bossEncTotal,
    rangedArmorPct,
    armorBreakTimer: 0,
    encounterNum: isMegaBoss ? encounterNum : 0,
    damagedDialogShown: false,
    isMs: true,
    x: sx, y: sy, z: isSpaceMap() ? 12 : sampleStageTerrainZ(sx, sy), vx: 0, vy: 0,
    hp, maxHp: hp,
    radius: (unitCode === 'O15067' || unitCode === 'O15070') ? 20 : 13,
    height: (unitCode === 'O15067' || unitCode === 'O15070') ? 46 : 32,
    legYaw: a, aimYaw: a,
    stride: 0,
    footImpact: 0, lastStepIndex: 0,
    strafeDir: Math.random() < 0.5 ? 1 : -1, strafeTimer: opts.isIntruder ? 0.8 : 1.05,
    fireCd: opts.isIntruder ? 0.7 : (0.95 + Math.random() * 0.4), burstLeft: 0, burstCd: 0,
    heavyCd: opts.isIntruder ? 1.6 : (isMegaBoss ? 2.1 : (2.6 + Math.random() * 0.9)),
    whipCd: 4.0, whipTime: 0,
    slashTime: 0, slashDur: 0.56, slashHitDone: false,
    gatlingRecoil: 0, cannonTime: 0,
    muzzlePos: { x: sx, y: sy, z: 22 },
    evadeCd: opts.isIntruder ? 0.75 : (isMegaBoss ? 0.95 : 1.35),
    evadeTimer: 0,
    stealthTimer: 0, stealthCd: 0,
    smokeCd: 0, hitFlash: 0,
    hitstunTimer: 0, paralysisTimer: 0,
    meleeHitChain: 0, meleeChainWindow: 0, stunImmuneTimer: 0, statusVfxTimer: 0,
  };
}

function findFreedomLandingPos() {
  const pb = getActivePlayableBounds();
  const minX = pb.minX + 75, maxX = pb.maxX - 75;
  const minY = pb.minY + 75, maxY = pb.maxY - 75;
  const toCx = Math.atan2(MAP_CY - mech.y, MAP_CX - mech.x);
  const candAngles = [
    -Math.PI * 0.5, -Math.PI * 0.35, -Math.PI * 0.65, toCx,
    0, Math.PI, -Math.PI * 0.18, -Math.PI * 0.82,
    Math.PI * 0.25, Math.PI * 0.75, Math.PI * 0.5, toCx + 0.5,
  ];
  const dist = 115;
  let fallback = null;
  for (const ang of candAngles) {
    const cx = clamp(mech.x + Math.cos(ang) * dist, minX, maxX);
    const cy = clamp(mech.y + Math.sin(ang) * dist, minY, maxY);
    const probe = { x: cx, y: cy, z: 0 };
    resolveBuildingCollisions(probe, 20);
    const disp = Math.hypot(probe.x - cx, probe.y - cy);
    if (!fallback) fallback = { x: probe.x, y: probe.y };
    if (disp < 4) {
      return { x: probe.x, y: probe.y, z: isSpaceMap() ? 12 : sampleStageTerrainZ(probe.x, probe.y) };
    }
  }
  const fx = fallback ? fallback.x : clamp(mech.x, minX, maxX);
  const fy = fallback ? fallback.y : clamp(mech.y - 110, minY, maxY);
  return { x: fx, y: fy, z: isSpaceMap() ? 12 : sampleStageTerrainZ(fx, fy) };
}

function spawnFactionBoss(wave) {
  state.bossEncounterCount++;
  const enc = state.bossEncounterCount;
  const isMegaWave = (enc % 3 === 0);
  const fpool = SD_FACTION_POOLS[state.faction] || SD_FACTION_POOLS.ea;
  const pb = getActivePlayableBounds();
  const entries = []; // { id, x, y, faction, isMegaBoss, isEscort, isIntruder }
  let squadLabel = '';

  const pickRand = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5);

  if (state.faction === 'orb') {
    // Three Ships Alliance: face BOTH EA and ZAFT bosses simultaneously (they fight each other!)
    if (isMegaWave) {
      state.normalBossesDefeated = 0;
      state.megaBossEncounters++;
      const eaSquad = Math.random() < 0.5 ? ['O15029', 'O15022', 'O15016'] : ['O15077', 'O15051', 'O15063'];
      const zaftUseProv = Math.random() < 0.5;
      eaSquad.forEach((id, i) => {
        entries.push({ id, side: 'W', idx: i, total: eaSquad.length, faction: 'ea', isMegaBoss: i === 0 });
      });
      if (zaftUseProv) {
        const bEscPool = getZaftBEscortsForMap(state.mapId, fpool.bEscortsZaft || []);
        const bEsc = sampleUniqueWeighted(bEscPool, 2);
        const zList = ['O16022', ...bEsc];
        zList.forEach((id, i) => {
          entries.push({ id, side: 'E', idx: i, total: zList.length, faction: 'zaft', isMegaBoss: i === 0, isEscort: i > 0 });
        });
        squadLabel = '三勢力大混戰（聯合三機 VS 神意隊）';
      } else {
        const zList = shuffle(['O16008', 'O16011', 'O16012', 'O16013']).slice(0, 3);
        zList.forEach((id, i) => {
          entries.push({ id, side: 'E', idx: i, total: zList.length, faction: 'zaft', isMegaBoss: i === 0 });
        });
        squadLabel = '三勢力大混戰（聯合三機 VS 札夫特小強）';
      }
    } else {
      const eaId = pickRand(fpool.bossesEa);
      const zaftId = pickRand(fpool.bossesZaft);
      entries.push({ id: eaId, side: 'W', idx: 0, total: 1, faction: 'ea', isMegaBoss: false });
      entries.push({ id: zaftId, side: 'E', idx: 0, total: 1, faction: 'zaft', isMegaBoss: false });
    }
  } else if (isMegaWave) {
    state.normalBossesDefeated = 0;
    state.megaBossEncounters++;
    const squads = fpool.megaSquads || [];
    const chosen = squads.length > 0 ? pickRand(squads) : null;
    if (chosen) {
      squadLabel = chosen.label || '';
      if (chosen.leader && chosen.bEscortCount) {
        const escPool = fpool.enemyFaction === 'zaft'
          ? getZaftBEscortsForMap(state.mapId, fpool.bEscorts || [])
          : (fpool.bEscorts || []);
        const escIds = sampleUniqueWeighted(escPool, chosen.bEscortCount);
        const all = [chosen.leader, ...escIds];
        all.forEach((id, i) => {
          entries.push({ id, side: 'N', idx: i, total: all.length, faction: fpool.enemyFaction, isMegaBoss: i === 0, isEscort: i > 0 });
        });
      } else {
        const all = chosen.members || [fpool.megaBoss];
        all.forEach((id, i) => {
          entries.push({ id, side: 'N', idx: i, total: all.length, faction: fpool.enemyFaction, isMegaBoss: i === 0 });
        });
      }
    } else {
      entries.push({ id: fpool.megaBoss, side: 'N', idx: 0, total: 1, faction: fpool.enemyFaction, isMegaBoss: true });
    }
  } else {
    // Normal Boss Wave: random A-rank boss(es)
    const bCount = enc >= 5 ? 2 : 1;
    const picks = shuffle(fpool.bosses).slice(0, bCount);
    picks.forEach((id, i) => {
      entries.push({ id, side: 'N', idx: i, total: picks.length, faction: fpool.enemyFaction, isMegaBoss: false });
    });
  }

  // Fair multi-boss squad HP curve
  const totalMain = entries.length;
  const squadHpScale = totalMain <= 1 ? 1.0 : (totalMain === 2 ? 0.78 : (totalMain === 3 ? 0.62 : (totalMain === 4 ? 0.52 : 0.46)));

  let megaBossRef = null;
  let freedomBossRef = null;
  const spawned = [];

  for (const e of entries) {
    let sx, sy;
    const bossDist = 300 + (e.idx % 2) * 55;
    if (e.side === 'W') {
      sx = clamp(mech.x - bossDist - (e.idx % 2) * 32, pb.minX + 60, pb.maxX - 60);
      sy = clamp(mech.y - 70 + (e.idx - (e.total - 1) * 0.5) * 90, pb.minY + 60, pb.maxY - 60);
    } else if (e.side === 'E') {
      sx = clamp(mech.x + bossDist + (e.idx % 2) * 32, pb.minX + 60, pb.maxX - 60);
      sy = clamp(mech.y - 70 + (e.idx - (e.total - 1) * 0.5) * 90, pb.minY + 60, pb.maxY - 60);
    } else {
      const spreadX = (e.idx - (e.total - 1) * 0.5) * 88 + (Math.random() - 0.5) * 16;
      const preferNorth = mech.y - pb.minY > 260;
      sx = clamp(mech.x + spreadX, pb.minX + 60, pb.maxX - 60);
      sy = clamp(mech.y + (preferNorth ? -bossDist : bossDist) + (e.idx % 2) * 26, pb.minY + 60, pb.maxY - 60);
    }
    const boss = createBossUnit(`boss_${e.id}`, wave, sx, sy, squadHpScale, state.megaBossEncounters, enc, {
      enemyFaction: e.faction,
      isMegaBoss: e.isMegaBoss,
      isEscort: e.isEscort,
    });
    resolveBuildingCollisions(boss, boss.radius + 6);
    boss.z = isSpaceMap() ? 12 : sampleStageTerrainZ(boss.x, boss.y);
    modelLoader.ensureHero(e.id);
    destructibles.push(boss);
    state.activeBosses.push(boss);
    spawned.push(boss);
    if (boss.isMegaBoss && !megaBossRef) megaBossRef = boss;
    addWindShockwave(boss.x, boss.y, boss.isMegaBoss ? 155 : 118, boss.isMegaBoss ? 2.1 : 1.6, 270);
  }

  // Three Ships Alliance intrusion progression:
  //   Round 1: Freedom/Justice (no METEOR) + Eternal (Space) / Archangel (Ground)
  //   Round 2–3: Freedom/Justice (chance of METEOR) + Archangel + Eternal
  //   Round 4+: BOTH Freedom AND Justice (each 50% METEOR) + Archangel + Eternal
  const activeIntruders = [];
  if ((fpool.freedomIntrudeChance || 0) > 0 && (isMegaWave || Math.random() < fpool.freedomIntrudeChance)) {
    state.tsaIntrudeCount++;
    const r = state.tsaIntrudeCount;
    let intruderIds;
    if (r >= 4) {
      intruderIds = [
        Math.random() < 0.50 ? 'O15067' : 'O15019', // Freedom (50% METEOR)
        Math.random() < 0.50 ? 'O15070' : 'O15071', // Justice (50% METEOR)
      ];
    } else {
      const isJustice = Math.random() < 0.5;
      const meteorChance = r === 1 ? 0 : (r === 2 ? 0.45 : 0.55);
      const useMeteor = meteorChance > 0 && Math.random() < meteorChance;
      intruderIds = [isJustice ? (useMeteor ? 'O15070' : 'O15071') : (useMeteor ? 'O15067' : 'O15019')];
    }
    const baseLand = findFreedomLandingPos();
    intruderIds.forEach((intruderId, idx) => {
      const isJustice = intruderId === 'O15071' || intruderId === 'O15070';
      const useMeteor = intruderId === 'O15067' || intruderId === 'O15070';
      const offX = intruderIds.length > 1 ? (idx === 0 ? -52 : 52) : 0;
      const offY = intruderIds.length > 1 ? (idx === 0 ? -18 : 22) : 0;
      const lx = clamp(baseLand.x + offX, pb.minX + 60, pb.maxX - 60);
      const ly = clamp(baseLand.y + offY, pb.minY + 60, pb.maxY - 60);
      const lz = isSpaceMap() ? 12 : sampleStageTerrainZ(lx, ly);
      const fBoss = createBossUnit(`boss_${intruderId}`, wave, lx, ly, useMeteor ? 1.55 : 1.35, state.megaBossEncounters, enc, {
        enemyFaction: 'orb',
        isMegaBoss: true,
        isIntruder: true,
      });
      fBoss.z = lz + 330;
      const faceA = Math.atan2(mech.y - ly, mech.x - lx);
      fBoss.aimYaw = faceA;
      fBoss.legYaw = faceA;
      fBoss.evadeTimer = 0.25;
      modelLoader.ensureHero(intruderId);
      destructibles.push(fBoss);
      state.activeBosses.push(fBoss);
      spawned.push(fBoss);
      activeIntruders.push({ boss: fBoss, unitId: intruderId, isJustice, useMeteor, landX: lx, landY: ly, landZ: lz, startZ: lz + 330 });
    });
    freedomBossRef = activeIntruders[0].boss;
    const shipList = r === 1
      ? (isSpaceMap() ? ['ship_eternal'] : ['ship_archangel'])
      : ['ship_archangel', 'ship_eternal'];
    shipList.forEach((sid, idx) => {
      spawnBossWarship(sid, wave, { flank: idx === 0 ? 'left' : 'right', laneOffset: shipList.length > 1 ? (idx === 0 ? -80 : 85) : 0 });
    });
    sfx.playBgm('orb');
    hideMegaBossComms();
    const lead = activeIntruders[0];
    state.freedomIntro = {
      boss: lead.boss,
      extraBosses: activeIntruders.slice(1),
      unitId: lead.unitId,
      isJustice: lead.isJustice,
      useMeteor: lead.useMeteor,
      t: 0,
      durLock: 0.35,
      durDescend: 0.70,
      durHold: 0.95,
      landX: lead.landX,
      landY: lead.landY,
      landZ: lead.landZ,
      startZ: lead.startZ,
      savedZoom: state.targetZoom,
      ghostCd: 0,
      impactDone: false,
    };
    syncTouchUiVisibility();
  } else if (state.faction === 'orb' && isMegaWave && isSpaceMap()) {
    // ORB players still encounter an enemy ace warship on Space mega-waves
    spawnBossWarship(Math.random() < 0.5 ? 'ship_nazca' : 'ship_agamemnon', wave, { flank: 'left', laneOffset: 0 });
  }

  // Stable fallback order for the HUD. Lock changes never reorder the squad.
  state.activeBosses.sort((a, b) => Number(b.isMegaBoss) - Number(a.isMegaBoss));
  state.waveBannerTimer = 3.8;
  const freedomTag = activeIntruders.length
    ? `  ⚠ ${activeIntruders.map((x) => x.boss.label).join(' & ')}亂入！`
    : '';
  if (squadLabel) {
    state.waveBannerText = t('banner.megaboss_in', { boss: squadLabel }) + freedomTag;
  } else if (megaBossRef) {
    state.waveBannerText = t('banner.megaboss_in', { boss: megaBossRef.label }) + freedomTag;
  } else {
    const names = spawned.filter((b) => !b.isIntruder).map((b) => b.label).join(' & ');
    state.waveBannerText = t('banner.boss_in', { boss: names }) + freedomTag;
  }
  sfx.playBossWarning();
  if (!freedomBossRef) {
    const creusetBoss = spawned.find((b) => b.type === 'boss_O16022');
    const introSpeaker = creusetBoss || megaBossRef || spawned.find((b) => !b.isIntruder && !b.isEscort);
    if (introSpeaker) triggerMegaBossComms(introSpeaker, 'intro');
  }
}

function spawnReinforcementUnit() {
  const candidates = SPAWN_GATES.filter((g) => Math.hypot(g.x - mech.x, g.y - mech.y) > 190);
  const gate = candidates.length > 0
    ? candidates[Math.floor(Math.random() * candidates.length)]
    : SPAWN_GATES[Math.floor(Math.random() * SPAWN_GATES.length)];

  const sx = clamp(gate.x + (Math.random() - 0.5) * gate.jitterX, Math.max(195, getActivePlayableBounds().minX + 15), Math.min(WORLD_W - 195, getActivePlayableBounds().maxX - 15));
  const sy = clamp(gate.y + (Math.random() - 0.5) * gate.jitterY, Math.max(195, getActivePlayableBounds().minY + 15), Math.min(WORLD_H - 195, getActivePlayableBounds().maxY - 15));

  const msType = pickInitialMookId(Math.floor(Math.random() * 2));
  modelLoader.ensureHero(msType);
  const spawnZ = isSpaceMap() ? 12 : sampleStageTerrainZ(sx, sy);
  const unit = createEnemyMs(msType, sx, sy, spawnZ, state.wave, false);
  if (!isSpaceMap()) resolveBuildingCollisions(unit, 16);

  destructibles.push(unit);
  addParticle({
    x: sx, y: sy, z: spawnZ + 6, vx: 0, vy: 0, vz: 18,
    size: 16, growRate: 14, sprite: 22, age: 0, life: 0.4,
    r: 0.9, g: 0.85, b: 0.75, alpha: 0.7,
  });
}

function resetRun() {
  upgOverlay.classList.remove('open');
  if (_goUnlockTimer) { clearTimeout(_goUnlockTimer); _goUnlockTimer = null; }
  if (goActionsEl) goActionsEl.classList.remove('ready');
  goOverlay.classList.remove('open');
  if (state.mode === 'playing') sfx.playBgm(state.faction);

  state.paused = false;
  state.upgradePending = false;
  state.waveClearing = false;
  state.upgradeChoosing = false;
  state.upgradeTimer = 0;
  state.dying = false;
  state.dyingElapsed = 0;
  state.dyingStage = 0;
  state.gameOver = false;
  mech.destroyed = false;
  state.targetZoom = getPreferredBattleZoom();
  state.shake = 0;
  state.hitstop = 0;
  state.countdownTimer = 3.0;
  state.goFlashTimer = 0;
  state.keys.clear();
  clearTouchInputs();
  state.autoFireMg = false;
  state.mouseDownL = false;
  state.mouseDownR = false;
  state.freedomIntro = null;
  syncTouchUiVisibility();
  state.wave = 1;
  state.waveKills = 0;
  state.waveQuota = 5; // Crisp pace -> Boss arrives right at Wave 2!
  state.totalKills = 0;
  state.normalBossesDefeated = 0;
  state.bossEncounterCount = 0;
  state.megaBossEncounters = 0;
  state.tsaIntrudeCount = 0;
  hideMegaBossComms();
  state.spawnTimer = 2.8;
  state.hudBoss = null;
  state.lockedTarget = null;
  state.activeBosses = [];
  state.missileMarkers = [];
  state.bonusBuffQueue = 0;
  state.bonusBuffActive = false;
  state.bonusBuffReason = '';
  state.bonusBuffTimer = 0;
  bossShipEvents = [];

  state.waveBannerTimer = 0;
  state.waveBannerText = '';

  const unit = getActiveUnit();
  const inSpace = isSpaceMap();
  const activeMapCfg = getActiveMap();
  setCameraElevation(33);
  if (!inSpace) activateGroundTheater(activeMapCfg.id);
  else activateGroundTheater('ruins');
  // Safe spawn: Space launches ahead of Flagship; Desert near south road; Onogoro on north Orb dock; Metropolis at central crossroads!
  const spawnX = MAP_CX;
  const spawnY = inSpace
    ? 1095
    : activeMapCfg.id === 'onogoro'
      ? 560
      : activeMapCfg.id === 'african_desert'
        ? 1265
        : activeMapCfg.isMetropolis
          ? 768
          : (WORLD_H - 255);
  const spawnZ = inSpace ? 12 : 0;
  Object.assign(mech, {
    x: spawnX, y: spawnY, z: spawnZ, vx: 0, vy: 0, vz: 0,
    grounded: !inSpace,
    legYaw: -Math.PI * 0.5, aimYaw: -Math.PI * 0.5,
    stridePhase: 0, footImpact: 0, landingSquat: 0, lastStepIndex: -1,
    pitch:0,roll:0,qbTimer:0,qbCooldown:0,fireCooldown:0,
    ap: unit.baseAp, maxAp: unit.baseAp, hitFlash: 0, invulnTimer: 0,
    boost: 100, maxBoost: 100, overheated: false, boostRegenDelay: 0,
    weapon: 1, specialWeapon: null, specialAmmo: 0, specialMaxAmmo: 0, specialCooldown: 0, twinBazReloadTimer: 0,
    w2Ammo: 0, w2MaxAmmo: 0, w2Cooldown: 0, w2ReloadTimer: 0, shoot2AnimTimer: 0,
    ammo: unit.baseAmmo, maxAmmo: unit.baseAmmo, reloadTimer: 0, reloadMult: 1.0,
    missileCooldown: 0, missileMaxCd: BASE_MISSILE_CD, whipCooldown: 0, whipMaxCd: BASE_WHIP_CD, whipTime: 0,
    rushTimer: 0, rushCooldown: 0, rushMaxCd: 5.0, rushDirX: 0, rushDirY: 0, rushTickTimer: 0, rushHitSet: null,
    funnelActiveTimer: 0, funnelCooldown: 0, funnelMaxCd: 12.0,
    w4Ammo: 0, w4MaxAmmo: 0, w4ReloadTimer: 0, shoot4AnimTimer: 0,
    fatumActiveTimer: 0, fatumCooldown: 0, fatumMaxCd: 10.5,
    vulcanCooldown:0, vulcanBurstTimer:0, vulcanSide:1, salvoTime:0, airBlend:0, dashBlend:0, reverse:1, recoilR:0,
    stealthTimer: 0, stealthMaxDur: 5.0, stealthLastX: 0, stealthLastY: 0,
    axeSwingTime: 0, axeComboStep: 0, axeCooldown: 0,
    meleeDashTimer: 0, meleeDashCooldown: 0, meleeDashTx: 0, meleeDashTy: 0, meleeDashStop: 16,
    hitstunTimer: 0, paralysisTimer: 0,
    meleeHitChain: 0, meleeChainWindow: 0, stunImmuneTimer: 0, statusVfxTimer: 0,
    mgDmgMult: 1.0, mgRateMult: 1.0, axeDmgMult: 1.0, axeRangeMult: 1.0, axeSpeedMult: 1.0, specialDmgMult: 1.0,
    missileCount: 6, missileCdMult: 1.0, boostRegenMult: 1.0, speedMult: 1.0, qbCdMult: 1.0,
    synQbOverdrive: 0, synMeleeSiphon: 0, synChainDetonate: 0, synEvadeSalvo: 0,
    qbOverdriveTimer: 0, evadeSalvoIcd: 0,
  });
  mech.speedMult=unit.speed??1;
  mech.boost=mech.maxBoost=unit.boost??100;
  mech.boostRegenMult=unit.regen??1;
  mech.qbCdMult=unit.dashCd??1;
  if (unit.builtin2) {
    mech.w2Ammo = unit.builtin2.ammo;
    mech.w2MaxAmmo = unit.builtin2.ammo;
    mech.w2ReloadTimer = 0;
    mech.w2Cooldown = 0;
  }
  if (unit.builtin3) {
    mech.specialWeapon = unit.builtin3.weapon;
    mech.specialAmmo = unit.builtin3.ammo;
    mech.specialMaxAmmo = unit.builtin3.ammo;
    mech.twinBazReloadTimer = 0;
  }
  if (unit.builtin4) {
    mech.w4Ammo = unit.builtin4.ammo || 0;
    mech.w4MaxAmmo = unit.builtin4.ammo || 0;
    mech.w4ReloadTimer = 0;
    if (unit.builtin4.weapon === 'funnel') mech.funnelMaxCd = unit.builtin4.cd || 12.0;
    if (unit.builtin4.weapon === 'fatum') mech.fatumMaxCd = unit.builtin4.cd || 10.5;
  }
  activeFatum = null;
  mech.beamReady=0;
  state.beamClick=false;
  // Frame player clearly near the bottom of the screen looking North toward the battlefield
  state.camX = spawnX;
  state.camY = spawnY - 115;

  projectiles = [];
  activeWhips = [];
  activeFunnels = [];
  activeFatum = null;
  particlePool.clearArray(particles);
  ripplePool.clearArray(ripples);
  windWavePool.clearArray(windWaves);
  flashLightPool.clearArray(flashLights);
  scorchPool.clearArray(scorches);
  dashGhostPool.clearArray(dashGhosts);
  floatingTextPool.clearArray(floatingTexts);
  dashGhostTimer = 0;
  dashGhostCursor = 0;
  floatingTextCursor = 0;
  particleOverwriteCursor = 0;
  rippleOverwriteCursor = 0;
  windWaveOverwriteCursor = 0;
  flashLightOverwriteCursor = 0;
  scorchOverwriteCursor = 0;
  pickups = [];
  delayedBlasts = [];

  let initMookIdx = 0;
  const pickMook = () => {
    const mId = pickInitialMookId(initMookIdx++);
    modelLoader.ensureHero(mId);
    return mId;
  };

  // Initialize Opposing 3-Ship SEED Battle Lines (EA/ORB: Agamemnon + Nelson×2 | ZAFT: Nazca×3)
  spaceFleet = [];
  bossShipEvents = [];
  if (inSpace) {
    modelLoader.ensureTheaterAssets('abaoaqu');
    const playerSide = state.faction;
    const enemySide = playerSide === 'zaft' ? 'ea' : 'zaft';
    const mkShip = (side, shipClass, homeX, homeY, yaw, phase) => {
      const isZaft = (side === 'zaft');
      const shipId = !isZaft
        ? (shipClass === 'flagship' ? 'ship_agamemnon' : 'ship_nelson')
        : 'ship_nazca';
      const label = !isZaft
        ? (shipClass === 'flagship' ? '阿伽門農級母艦' : '納爾遜級戰艦')
        : (shipClass === 'flagship' ? '納斯卡級旗艦' : '納斯卡級驅逐艦');
      const isFriendly = (side === playerSide);
      const baseHp = shipClass === 'flagship' ? 2700 : 1400;
      const maxHp = Math.round(baseHp * (isFriendly ? 1.35 : 1.0));
      return {
        id: nextEntityId++,
        shipId, type: shipId, side, shipClass, label,
        isWarship: true, isEnemy: false, isFriendly,
        x: homeX, y: homeY, z: 14, homeX, homeY, yaw,
        scale: shipClass === 'flagship' ? 2.85 : (isZaft ? 2.50 : 2.55),
        phase, hp: maxHp, maxHp,
        radius: shipClass === 'flagship' ? 76 : 62, height: 66,
        hitFlash: 0, smokeCd: 0,
        fireCd: (isFriendly ? 5.2 : 4.2) + Math.random() * 4.2,
        shellCd: 3.5 + Math.random() * 3.5,
        patrolX: homeX, patrolY: homeY, patrolCd: 1.5 + Math.random() * 2.5,
        baseYaw: yaw,
        respawnDelay: shipClass === 'flagship' ? 30.0 : 15.0,
        respawnTimer: 0, entering: false,
      };
    };
    // Player Faction Battle Line at BOTTOM (higher Y = lower screen, facing UP -PI/2, clear behind player spawn!)
    spaceFleet.push(
      mkShip(playerSide, 'cruiser',  405, 1400, -Math.PI * 0.5, 0.4),
      mkShip(playerSide, 'flagship', 768, 1372, -Math.PI * 0.5, 1.5),
      mkShip(playerSide, 'cruiser', 1131, 1400, -Math.PI * 0.5, 2.7),
    );
    // Enemy Faction Battle Line at TOP (lower Y = upper screen, facing DOWN +PI/2!)
    spaceFleet.push(
      mkShip(enemySide, 'cruiser',  405, 140, Math.PI * 0.5, 0.9),
      mkShip(enemySide, 'flagship', 768, 168, Math.PI * 0.5, 2.1),
      mkShip(enemySide, 'cruiser', 1131, 140, Math.PI * 0.5, 3.4),
    );
  }
  spaceBeamSweeps = [];
  spaceBeamSweepCd = 4.5;

  const makeProp = (type, x, y, yaw) => {
    const id = nextEntityId++;
    if (type === 'asteroid0' || type === 'asteroid1' || type === 'asteroid2') {
      const vi = type === 'asteroid1' ? 1 : (type === 'asteroid2' ? 2 : 0);
      return {
        id, type: 'asteroid', label: 'ASTEROID', mesh: spaceAsteroidMeshes[vi],
        x, y, z: 4 + Math.random() * 10, yaw,
        driftVx: (Math.random() - 0.5) * 8.5, driftVy: (Math.random() - 0.5) * 8.5,
        spinSpeed: (Math.random() - 0.5) * 0.45, bobPhase: Math.random() * Math.PI * 2,
        hp: vi === 1 ? 190 : 125, maxHp: vi === 1 ? 190 : 125,
        radius: vi === 1 ? 16 : 13, height: 18, hitFlash: 0,
      };
    }
    if (type === 'spaceDebris') {
      return {
        id, type: 'spaceDebris', label: 'HULL DEBRIS', mesh: spaceDebrisMesh,
        x, y, z: 5 + Math.random() * 9, yaw,
        driftVx: (Math.random() - 0.5) * 10, driftVy: (Math.random() - 0.5) * 10,
        spinSpeed: (Math.random() - 0.5) * 0.55, bobPhase: Math.random() * Math.PI * 2,
        hp: 110, maxHp: 110, radius: 13, height: 15, hitFlash: 0,
      };
    }
    if (type === 'bus')        return { id, type, label: 'RUINED BUS',  mesh: busMesh,        x, y, z: 0, yaw, hp: 185, maxHp: 185, radius: 17, height: 15, hitFlash: 0 };
    if (type === 'apc')        return { id, type, label: 'APC WRECK',   mesh: apcWreckMesh,   x, y, z: 0, yaw, hp: 165, maxHp: 165, radius: 14, height: 12, hitFlash: 0 };
    if (type === 'truck')      return { id, type, label: 'SUPPLY TRUCK',mesh: truckMesh,      x, y, z: 0, yaw, hp: 140, maxHp: 140, radius: 14, height: 13, hitFlash: 0 };
    if (type === 'carRust')    return { id, type: 'car', label: 'WRECK',mesh: carRustMesh,    x, y, z: 0, yaw, hp: 90,  maxHp: 90,  radius: 11, height: 10, hitFlash: 0 };
    if (type === 'carSlate')   return { id, type: 'car', label: 'WRECK',mesh: carSlateMesh,   x, y, z: 0, yaw, hp: 90,  maxHp: 90,  radius: 11, height: 10, hitFlash: 0 };
    if (type === 'hedgehog')   return { id, type, label: 'HEDGEHOGS',   mesh: hedgehogMesh,   x, y, z: 0, yaw, hp: 125, maxHp: 125, radius: 11, height: 10, hitFlash: 0 };
    if (type === 'sandbag')    return { id, type, label: 'SANDBAGS',    mesh: sandbagMesh,    x, y, z: 0, yaw, hp: 110, maxHp: 110, radius: 11, height: 8,  hitFlash: 0 };
    if (type === 'barrier')    return { id, type, label: 'BARRIER',     mesh: barrierMesh,    x, y, z: 0, yaw, hp: 85,  maxHp: 85,  radius: 10, height: 8,  hitFlash: 0 };
    if (type === 'ammoPallet') return { id, type, label: 'AMMO CRATES', mesh: ammoPalletMesh, x, y, z: 0, yaw, hp: 75,  maxHp: 75,  radius: 10, height: 11, hitFlash: 0 };
    if (type === 'generator')  return { id, type, label: 'GENERATOR',   mesh: generatorMesh,  x, y, z: 0, yaw, hp: 50,  maxHp: 50,  radius: 10, height: 12, hitFlash: 0 };
    return                            { id, type: 'fuel', label: 'FUEL DRUMS', mesh: fuelMesh, x, y, z: 0, yaw, hp: 28,  maxHp: 28,  radius: 9,  height: 10, hitFlash: 0 };
  };

  if (inSpace) {
    destructibles = [
      createEnemyMs(pickMook(), 920, 740, 12, 1, false),
      createEnemyMs(pickMook(), 768, 560, 14, 1, false),
      createEnemyMs(pickMook(), 610, 790, 12, 1, false),
      createEnemyMs(pickMook(), 885, 845, 12, 1, false),
      createEnemyMs(pickMook(), 625, 690, 12, 1, false),
      createEnemyMs(pickMook(), 768, 885, 12, 1, false),
    ];
    // Adaptive Floating Destructible Asteroids & Warship Hull Debris (Mobile: 44 slightly larger, PC: 58 — dense cover, ~35% lighter!)
    const rockTypes = ['asteroid0', 'asteroid1', 'asteroid2', 'spaceDebris'];
    const rockCount = IS_MOBILE_DEVICE ? 44 : 58;
    for (let i = 0; i < rockCount; i++) {
      let rx = 205 + Math.random() * (WORLD_W - 410);
      let ry = 285 + Math.random() * 910;
      if (Math.hypot(rx - spawnX, ry - spawnY) < 155) {
        rx = rx < spawnX ? Math.max(210, rx - 180) : Math.min(WORLD_W - 210, rx + 180);
      }
      const rType = rockTypes[i % rockTypes.length];
      const prop = makeProp(rType, rx, ry, Math.random() * Math.PI * 2);
      if (IS_MOBILE_DEVICE && prop.type === 'asteroid') { prop.scale = 1.18; prop.radius = Math.round(prop.radius * 1.15); }
      destructibles.push(prop);
    }
    for (const sh of spaceFleet) {
      if (!sh.isFriendly && sh.hp > 0) destructibles.push(sh);
    }
  } else if (activeMapCfg.isMetropolis) {
    // Daylight Harbor Metropolis: spawn initial vanguard & destructible true-scale street vehicles along wide avenues!
    const mookCoords = [[768, 635], [768, 900], [600, 768], [936, 768], [416, 610], [1120, 610]];
    destructibles = mookCoords.map(([mx, my], i) => {
      const mId = pickInitialMookId(i);
      modelLoader.ensureHero(mId);
      return createEnemyMs(mId, mx, my, 0, 1, false);
    });
    const metroProps = [
      ['bus', 660, 742, 0.0], ['carSlate', 715, 796, 0.04], ['truck', 852, 742, Math.PI],
      ['carRust', 822, 800, 0.0], ['bus', 742, 470, Math.PI * 0.5], ['carSlate', 796, 1052, Math.PI * 0.5],
      ['barrier', 698, 704, 0.0], ['fuel', 846, 708, 0.4], ['apc', 416, 748, 0.02], ['bus', 1120, 788, 0.0],
      ['carSlate', 550, 746, 0.0], ['truck', 980, 790, Math.PI],
    ];
    for (const [kind, px, py, yaw] of metroProps) {
      const prop = makeProp(kind, px, py, yaw);
      prop.z = 0;
      destructibles.push(prop);
    }
  } else if (activeMapCfg.isDesert || activeMapCfg.hasWaterSlow) {
    const pb = getActivePlayableBounds();
    const activeThMap = getActiveCityMap();
    const activeBlds = getActiveStaticBuildings();
    const hitsStatic = (px, py, pad = 26) => activeBlds.some((sb) =>
      sb.colliders.some((c) => c.z0 < 3 && px >= c.x0 - pad && px <= c.x1 + pad && py >= c.y0 - pad && py <= c.y1 + pad)
    );
    const findClear = (minX, maxX, minY, maxY, requireDry = false) => {
      for (let tries = 0; tries < 40; tries++) {
        const px = minX + Math.random() * Math.max(40, maxX - minX);
        const py = minY + Math.random() * Math.max(40, maxY - minY);
        if (Math.hypot(px - spawnX, py - spawnY) < 125) continue;
        if (requireDry && activeThMap.isWater(px, py)) continue;
        if (!hitsStatic(px, py, 24)) return [px, py];
      }
      return [MAP_CX, requireDry ? 460 : 768];
    };
    const mookCoords = activeMapCfg.id === 'onogoro'
      ? [[610, 480], [925, 480], [768, 795], [560, 960], [975, 960], [768, 1105]]
      : [[920, 740], [768, 565], [610, 790], [885, 845], [625, 690], [768, 885]];
    destructibles = mookCoords.map(([mx, my], i) => {
      const mId = pickInitialMookId(i);
      modelLoader.ensureHero(mId);
      const mz = sampleStageTerrainZ(mx, my);
      return createEnemyMs(mId, mx, my, mz, 1, false);
    });
    if (activeMapCfg.isDesert) {
      // African Desert: 10 charred soot-black MS wrecks + 16 destructible desert cover obstacles
      const wreckIds = ['O16002', 'O15004', 'O16017', 'O16014'];
      for (const wid of wreckIds) modelLoader.ensureHero(wid);
      for (let i = 0; i < 10; i++) {
        const [wx, wy] = findClear(pb.minX + 55, pb.maxX - 55, pb.minY + 55, pb.maxY - 55, false);
        const wid = wreckIds[i % wreckIds.length];
        destructibles.push({
          id: nextEntityId++,
          type: 'charred_ms',
          label: '機體殘骸',
          wreckModelId: wid,
          isEnemy: false,
          x: wx, y: wy, z: 0,
          yaw: Math.random() * Math.PI * 2,
          pitch: 0.72 + Math.random() * 0.50,
          roll: (Math.random() < 0.5 ? -1 : 1) * (0.50 + Math.random() * 0.60),
          hp: 260, maxHp: 260,
          radius: 17, height: 22,
          smokeCd: Math.random() * 0.5,
          hitFlash: 0,
        });
      }
      const desertProps = ['sandbag', 'barrier', 'apc', 'ammoPallet', 'fuel', 'asteroid0', 'asteroid1'];
      for (let i = 0; i < 16; i++) {
        const [px, py] = findClear(pb.minX + 50, pb.maxX - 50, pb.minY + 50, pb.maxY - 50, false);
        const prop = makeProp(desertProps[i % desertProps.length], px, py, Math.random() * Math.PI * 2);
        prop.z = 0;
        prop.driftVx = 0; prop.driftVy = 0; prop.spinSpeed = 0;
        destructibles.push(prop);
      }
    } else {
      // Onogoro Island: 12 military dock cover props strictly on dry concrete/island ground
      const milTypes = ['ammoPallet', 'fuel', 'generator', 'crate', 'barrier'];
      for (let i = 0; i < 12; i++) {
        const [px, py] = findClear(pb.minX + 45, pb.maxX - 45, 180, 1220, true);
        const prop = makeProp(milTypes[i % milTypes.length], px, py, Math.random() * Math.PI * 2);
        prop.z = 0;
        destructibles.push(prop);
      }
    }
  } else {
  destructibles = [
    // Initial enemy vanguard: pure SD MS (tanks & pods removed)
    createEnemyMs(pickMook(), 920, 740, 0, 1, false),
    createEnemyMs(pickMook(), 768, 560, 28, 1, true), // perched on North Overpass!
    createEnemyMs(pickMook(), 610, 790, 0, 1, false),
    createEnemyMs(pickMook(), 885, 845, 0, 1, false),
    createEnemyMs(pickMook(), 625, 690, 0, 1, false),
    createEnemyMs(pickMook(), 768, 885, 0, 1, false),

    // === 54 DIVERSE DESTRUCTIBLE COVER PROPS EVENLY DISTRIBUTED ACROSS ALL 9 SECTORS ===
    // 1) Central Plaza & Main Crossroads
    makeProp('bus',        832, 720,  0.14),
    makeProp('apc',        692, 836, -0.45),
    makeProp('truck',      812, 804,  0.22),
    makeProp('hedgehog',   746, 692,  0.08),
    makeProp('sandbag',    798, 846,  0.15),
    makeProp('barrier',    686, 738,  1.45),
    makeProp('ammoPallet', 846, 762, -0.18),
    makeProp('generator',  710, 678,  0.25),
    makeProp('fuel',       848, 822,  0.40),
    makeProp('fuel',       664, 796,  1.10),

    // 2) North Sector (around North Overpass & North Avenue)
    makeProp('bus',        716, 488, -0.10),
    makeProp('carRust',    828, 492,  1.35),
    makeProp('hedgehog',   766, 368,  0.05),
    makeProp('sandbag',    688, 356,  0.40),
    makeProp('ammoPallet', 842, 344, -0.22),
    makeProp('fuel',       792, 444,  0.70),

    // 3) South Sector (around South Overpass & South Avenue)
    makeProp('apc',        822, 1054,  0.32),
    makeProp('truck',      702, 1072, -0.18),
    makeProp('barrier',    766, 1188,  0.06),
    makeProp('sandbag',    838, 1180, -0.35),
    makeProp('generator',  692, 1172,  0.15),
    makeProp('fuel',       752, 1068,  0.95),

    // 4) West Sector (West Boulevard)
    makeProp('bus',        442, 718,  0.08),
    makeProp('carSlate',   482, 820, -0.42),
    makeProp('hedgehog',   344, 760,  1.52),
    makeProp('ammoPallet', 382, 692,  0.20),
    makeProp('barrier',    406, 840,  0.12),
    makeProp('fuel',       474, 774,  0.55),

    // 5) East Sector (East Boulevard)
    makeProp('apc',        1088, 762, -0.25),
    makeProp('truck',      1014, 728,  0.16),
    makeProp('hedgehog',   1186, 772,  1.48),
    makeProp('sandbag',    1098, 846, -1.20),
    makeProp('generator',  1026, 850,  0.10),
    makeProp('fuel',       1148, 738,  0.30),

    // 6) North-West Quadrant
    makeProp('truck',      342, 418,  0.35),
    makeProp('carRust',    478, 348, -0.28),
    makeProp('sandbag',    372, 514,  0.65),
    makeProp('ammoPallet', 512, 430,  0.12),
    makeProp('fuel',       406, 368,  0.80),

    // 7) North-East Quadrant
    makeProp('bus',        1156, 368, -0.15),
    makeProp('carSlate',   1038, 422,  0.55),
    makeProp('barrier',    1146, 518,  1.50),
    makeProp('generator',  1058, 344, -0.20),
    makeProp('fuel',       1178, 456,  0.25),

    // 8) South-West Quadrant
    makeProp('apc',        376, 1148,  0.48),
    makeProp('carRust',    486, 1188, -0.16),
    makeProp('hedgehog',   364, 1026,  0.30),
    makeProp('ammoPallet', 474, 1032, -0.40),
    makeProp('fuel',       414, 1168,  1.05),

    // 9) South-East Quadrant
    makeProp('truck',      1156, 1162, -0.30),
    makeProp('carSlate',   1036, 1168,  0.85),
    makeProp('sandbag',    1152, 1036,  2.50),
    makeProp('barrier',    1042, 1044,  0.18),
    makeProp('generator',  1186, 1104, -0.12),
    makeProp('fuel',       1088, 1132,  0.60),
  ];
  }
}

const BOSS_SHIP_META = {
  ship_archangel: { label: 'LCAM-01XA 大天使號', portrait: 'archangel', side: 'orb',  scale: 2.80, radius: 78, hpMul: 1.00 },
  ship_eternal:   { label: 'FFMH-Y101 永恆號',   portrait: 'eternal',   side: 'orb',  scale: 2.75, radius: 74, hpMul: 0.90 },
  ship_nazca:     { label: 'DDMH 納斯卡級 · 王牌艦', portrait: 'nazca', side: 'zaft', scale: 2.75, radius: 74, hpMul: 0.95 },
  ship_agamemnon: { label: '阿伽門農級 · 旗艦',  portrait: 'agamemnon', side: 'ea',   scale: 2.85, radius: 78, hpMul: 1.00 },
  ship_nelson:    { label: '納爾遜級 · 旗艦',    portrait: 'nelson',    side: 'ea',   scale: 2.65, radius: 70, hpMul: 0.85 },
};

function spawnBossWarship(shipId, wave, opts = {}) {
  if (bossShipEvents.some((s) => s.shipId === shipId && s.hp > 0 && !s.retreating)) return null;
  const meta = BOSS_SHIP_META[shipId] || BOSS_SHIP_META.ship_archangel;
  const diff = getDifficultyMult(wave);
  const activeTier = getActiveUnit().tier;
  const tierBase = activeTier === 'S' ? 1.38 : (activeTier === 'A' ? 1.24 : (activeTier === 'B' ? 1.12 : 1.0));
  const tierScale = (0.70 + 0.30 * diff) * tierBase;
  const encBoost = Math.pow(1.12, Math.max(0, state.megaBossEncounters - 1));
  const maxHp = Math.round((5600 + Math.max(0, wave - 2) * 680) * tierScale * encBoost * meta.hpMul);
  const fromLeft = opts.flank !== 'right';
  const inSpace = isSpaceMap();
  const baseY = clamp((inSpace ? 470 : Math.min(WORLD_H - 360, Math.max(300, mech.y - 210))) + (opts.laneOffset || 0), 270, WORLD_H - 270);
  const ship = {
    id: nextEntityId++,
    shipId, type: shipId,
    side: meta.side,
    portraitKey: meta.portrait,
    shipClass: 'bossship',
    label: meta.label,
    isWarship: true, isWhiteBase: true, isBossShip: true, isEnemy: false, isFriendly: false,
    x: fromLeft ? -110 : (WORLD_W + 110),
    y: baseY,
    z: inSpace ? 16 : 26,
    homeY: baseY,
    dirX: fromLeft ? 1 : -1,
    cruiseSpd: shipId === 'ship_eternal' ? 35 : 30,
    yaw: fromLeft ? 0 : Math.PI,
    scale: meta.scale,
    phase: Math.random() * Math.PI * 2,
    hp: maxHp, maxHp,
    radius: meta.radius,
    height: inSpace ? 68 : 76,
    hitFlash: 0, smokeCd: 0,
    mainCd: 2.5 + Math.random() * 1.4,
    megaCd: 5.2 + Math.random() * 1.8,
    vulcanCd: 0.2, vulcanBurst: 0, vulcanStep: 0,
    deploy: 0, deployTimer: 0,
    retreating: false,
  };
  modelLoader.ensureSpace(ship.shipId);
  bossShipEvents.push(ship);
  destructibles.push(ship);
  state.waveBannerTimer = 3.8;
  return ship;
}

function queueBonusBuff(reason, immediate = false) {
  state.bonusBuffQueue++;
  state.bonusBuffReason = reason;
  if (immediate && !state.paused && !state.upgradePending && !state.gameOver) {
    state.bonusBuffTimer = 1.15;
  }
}

function damageFriendlyShip(sh, dmg, ix, iy, iz) {
  if (!sh || sh.hp <= 0 || sh.retreating) return;
  sh.hp = Math.max(0, sh.hp - dmg);
  sh.hitFlash = 1.0;
  for (let i = 0; i < 4; i++) {
    const a = Math.random() * Math.PI * 2;
    addParticle({
      x: ix ?? sh.x, y: iy ?? sh.y, z: iz ?? (sh.z + 20),
      vx: Math.cos(a) * (40 + Math.random() * 60), vy: Math.sin(a) * (40 + Math.random() * 60),
      vz: 24 + Math.random() * 44, gravity: 140, size: 6, scaleY: 0.45,
      sprite: 18, alignVel: true, age: 0, life: 0.24, r: 1, g: 0.85, b: 0.45, alpha: 1, emissive: true,
    });
  }
  if (sh.hp <= 0) {
    spawnMetalSlugExplosion(sh.x, sh.y, sh.z + 22, true);
    for (let b = 1; b <= 4; b++) {
      delayedBlasts.push({
        delay: b * 0.16,
        fn: () => spawnMetalSlugExplosion(sh.x + (Math.random() - 0.5) * 65, sh.y + (Math.random() - 0.5) * 55, sh.z + 14 + b * 6, true),
      });
    }
    addWindShockwave(sh.x, sh.y, 190, 2.2, 310);
    state.shake = Math.min(12, state.shake + 7);
    if (sh.isWhiteBase) {
      state.waveBannerTimer = 3.2;
      state.waveBannerText = `${sh.label}嚴重受損撤退！`;
      bossShipEvents = bossShipEvents.filter((b) => b !== sh);
    } else {
      sh.respawnTimer = sh.respawnDelay || (sh.shipClass === 'flagship' ? 30.0 : 15.0);
      state.waveBannerTimer = 2.4;
      state.waveBannerText = `我方${sh.label}擊沉！${Math.round(sh.respawnTimer)}秒後增援`;
    }
  }
}

function openWaveUpgrade(isBonus = false) {
  if (upgOverlay.classList.contains('open') || state.gameOver || state.mode !== 'playing') return;
  state.paused = true;
  state.bonusBuffActive = !!isBonus;
  state.shake = 0;
  state.hitstop = 0;
  state.mouseDownL = false;
  state.mouseDownR = false;
  const fac = FACTIONS[state.faction];
  const unit = getActiveUnit();
  const heavyA = getLocalizedHeavy(state.faction, 'A');
  const heavyB = getLocalizedHeavy(state.faction, 'B');

  const heavyDrops = (unit.bazookaOnly ? [heavyA] : [heavyA, heavyB]).map((weapon, wi) => ({
    id: wi === 0 ? 'drop_a' : 'drop_b', isWeaponDrop: true,
    name: `${t('upg.drop_prefix')}${weapon.name}`,
    desc: unit.bazookaOnly ? t('wpn.efsf_bazooka_only_desc', { ammo: weapon.ammo }) : weapon.desc,
    apply(m) {
      m.specialWeapon = weapon.key;
      m.specialAmmo = m.specialMaxAmmo = weapon.ammo;
      m.ap = Math.min(m.maxAp, m.ap + 250);
      m.weapon = 3;
    },
  }));

  const localizeUpg = (u) => ({
    ...u,
    name: t(`upg.${u.id}.name`),
    desc: t(`upg.${u.id}.desc`),
  });
  const synPool = UPGRADE_POOL.filter((u) => u.synergy).map(localizeUpg).sort(() => Math.random() - 0.5);
  const stdPool = UPGRADE_POOL.filter((u) => !u.synergy).map(localizeUpg).sort(() => Math.random() - 0.5);
  const picks = [];
  if (!isBonus && unit.hasSpecialWeapons && Math.random() < 0.80) {
    picks.push(heavyDrops[Math.floor(Math.random() * heavyDrops.length)], synPool[0], stdPool[0]);
  } else {
    // Guarantee at least 1 build-defining Synergy upgrade in every wave roll!
    picks.push(synPool[0], stdPool[0], stdPool[1]);
  }
  state.pendingUpgrades = picks.sort(() => Math.random() - 0.5);

  const fpool = SD_FACTION_POOLS[state.faction] || SD_FACTION_POOLS.ea;
  const nextWave = state.wave + 1;
  const bossNext = (nextWave % 2 === 0);
  const nextEnc = state.bossEncounterCount + 1;
  const isMegaNext = bossNext && (nextEnc % 3 === 0);
  let nextBossName;
  if (isMegaNext) {
    const aceName = PLAYABLE_UNITS[fpool.megaBoss]?.nameZh || fpool.megaBoss;
    const esc = Math.max(0, Math.floor(nextEnc / 3) - 1);
    nextBossName = esc > 0 ? `${aceName} + ${esc}× ACE` : aceName;
  } else {
    const cnt = 1 + Math.floor(nextEnc / 3);
    nextBossName = `${t(`fac.enemy.${state.faction}`)} ACE ×${cnt}`;
  }
  if (isBonus) {
    upgTitle.textContent = '★ 特別作戰獎勵 · 額外強化補給 ★';
    document.getElementById('upg-sub').textContent = state.bonusBuffReason || '特別作戰獎勵！選擇 1 項額外強化';
  } else {
    upgTitle.textContent = t('upg.title', { wave: state.wave, faction: t(`fac.${state.faction}`) });
    document.getElementById('upg-sub').textContent = bossNext
      ? (isMegaNext
        ? t('upg.sub.megaboss', { wave: nextWave, boss: nextBossName })
        : t('upg.sub.boss', { wave: nextWave, boss: nextBossName }))
      : t('upg.sub.normal');
  }

  const keyLabels = ['Z', 'X', 'V'];
  const cardBackUrl = state.faction === 'zaft' ? 'assets/ui/card_back_zeon.webp' : 'assets/ui/card_back_efsf.webp';
  state.upgradeChoosing = false;
  upgCardsEl.innerHTML = '';
  const cardEls = [];
  state.pendingUpgrades.forEach((u, idx) => {
    const vis = UPGRADE_VISUALS[u.id] || { icon: 'assets/ui/icon_rifle.webp', accent: '#5cd6ff', serial: 'MOD-00' };
    const card = document.createElement('div');
    card.className = 'upg-card';
    card.style.setProperty('--card-accent', vis.accent);
    card.innerHTML = `
      <div class="upg-card-inner">
        <div class="upg-card-face upg-card-front">
          <div class="upg-top-row">
            <span class="upg-key">[${keyLabels[idx]}] ${u.isWeaponDrop ? t('upg.tag.weapon') : (u.synergy ? t('upg.tag.synergy') : t('upg.tag.passive'))}</span>
            <span class="upg-serial">${vis.serial}</span>
          </div>
          <div class="upg-icon-box"><img class="upg-icon-img" src="${vis.icon}" alt="${u.name}" /></div>
          <div class="upg-name">${u.name}</div>
          <div class="upg-desc">${u.desc}</div>
        </div>
        <div class="upg-card-face upg-card-back" style="background-image:url('${cardBackUrl}')"></div>
      </div>
    `;
    card.addEventListener('click', () => chooseUpgrade(idx));
    upgCardsEl.appendChild(card);
    cardEls.push(card);
  });
  state.upgradeOpenTs = performance.now();
  upgOverlay.classList.add('open');
  syncTouchUiVisibility();
  // Staggered 3D card flip-in choreography (left -> center -> right) with tactile metallic flip SFX
  cardEls.forEach((el, idx) => {
    setTimeout(() => {
      if (!upgOverlay.classList.contains('open')) return;
      el.classList.add('flipped');
      sfx.playCardFlip(idx);
    }, 95 + idx * 130);
  });
}

function chooseUpgrade(index) {
  if (!state.paused || state.gameOver || state.mode !== 'playing' || state.upgradeChoosing) return;
  if (performance.now() - state.upgradeOpenTs < 550) return; // Anti-mis-tap guard during 3D flip!
  const u = state.pendingUpgrades[index];
  if (!u) return;
  state.upgradeChoosing = true;
  const cards = upgCardsEl.querySelectorAll('.upg-card');
  cards.forEach((el, i) => {
    el.classList.add(i === index ? 'chosen' : 'dismissed');
  });
  sfx.playQuickBoost();

  setTimeout(() => {
    if (state.mode !== 'playing' || state.gameOver) {
      state.upgradeChoosing = false;
      return;
    }
    u.apply(mech);
    // Wave Clear Automatic Field Repair (+18% Max AP; +15% on Bonus Buff)
    const wasBonus = state.bonusBuffActive;
    state.bonusBuffActive = false;
    const waveHeal = Math.round(mech.maxAp * (wasBonus ? 0.15 : 0.18));
    mech.ap = Math.min(mech.maxAp, mech.ap + waveHeal);
    addFlashLight(mech.x, mech.y, mech.z + 18, 0.35, 1.0, 0.65, 85, 2.2, 0.28);
    mech.missileMaxCd = BASE_MISSILE_CD * mech.missileCdMult;
    mech.whipMaxCd = BASE_WHIP_CD * mech.missileCdMult;
    state.upgradeChoosing = false;
    upgOverlay.classList.remove('open');

    if (wasBonus) {
      state.bonusBuffQueue = Math.max(0, state.bonusBuffQueue - 1);
      if (state.bonusBuffQueue > 0) {
        setTimeout(() => openWaveUpgrade(true), 120);
        return;
      }
      state.paused = false;
      syncTouchUiVisibility();
      return;
    }

    state.wave++;
    recordRunProgress(false);
    state.waveKills = 0;
    const tierExtra = getTierDiffRate() > 1.5 ? 2 : (getTierDiffRate() > 1.2 ? 1 : 0);
    state.waveQuota = 5 + (state.wave - 1) * (2 + tierExtra);
    state.upgradePending = false;
    state.waveClearing = false;
    state.upgradeTimer = 0;

    // If E.F.S.F. earned a White Base Protection Bonus Buff on this wave, pop it right before starting the next wave!
    if (state.bonusBuffQueue > 0) {
      state.paused = false;
      setTimeout(() => openWaveUpgrade(true), 140);
    } else {
      state.paused = false;
      syncTouchUiVisibility();
    }

    if (state.wave % 2 === 0 && state.activeBosses.length === 0) {
      spawnFactionBoss(state.wave);
      spawnReinforcementUnit();
      spawnReinforcementUnit();
    } else {
      state.waveBannerTimer = 2.4;
      state.waveBannerText = t('banner.waveN', { wave: state.wave, enemy: t(`fac.enemy.${state.faction}`) });
      for (let i = 0; i < 3; i++) spawnReinforcementUnit();
    }
  }, 240);
}

// ======================== VFX & METAL SLUG EXPLOSIONS ========================
const particlePool = createPool(createParticleSlot, 1600);
const ripplePool = createPool(createRippleSlot, 32);
const windWavePool = createPool(createWindWaveSlot, 40);
const flashLightPool = createPool(createFlashLightSlot, 64);
const scorchPool = createPool(createScorchSlot, 48);
const dashGhostPool = createPool(createDashGhostSlot, 8);
const floatingTextPool = createPool(createFloatingTextSlot, 32);
let dashGhostTimer = 0;
let dashGhostCursor = 0;
let floatingTextCursor = 0;
let particleOverwriteCursor = 0;
let rippleOverwriteCursor = 0;
let windWaveOverwriteCursor = 0;
let flashLightOverwriteCursor = 0;
let scorchOverwriteCursor = 0;

function addParticle(spec) {
  const cap = getActiveMaxParticles();
  if (particles.length >= cap) {
    const idx = particleOverwriteCursor % cap;
    resetParticle(particles[idx], spec);
    particleOverwriteCursor = (particleOverwriteCursor + 1) % cap;
    return;
  }
  const obj = particlePool.acquire();
  resetParticle(obj, spec);
  particles.push(obj);
}
function beamSparks(p) {
  const rifle=!!p.beam.range;
  const count=rifle?24:10;
  const angle=Math.atan2(-p.vy,-p.vx);
  const z=Math.max(1,p.z);
  // Scatter back off the surface, with a few wider, faster splinters.
  for(let i=0;i<count;i++){
    const a=angle+((i+Math.random())/count-.5)*4.5;
    const speed=(48+Math.random()*108)*(rifle?1:.72);
    const bright=i%3===0;
    addParticle({x:p.x,y:p.y,z,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,
      vz:(z<4?25:-38)+Math.random()*112,gravity:310,drag:2.6,bounce:.22,
      size:(bright?8:5)*(rifle?1:.8),scaleY:.46,alignVel:true,sprite:18,
      age:0,life:.12+Math.random()*(rifle?.22:.14),
      r:1,g:bright?.86:.32,b:bright?.94:.78,alpha:1,emissive:true});
  }
  addFlashLight(p.x,p.y,z,1,.25,.59,rifle?56:36,1.8,.12);
  addParticle({x:p.x,y:p.y,z,vx:0,vy:0,vz:0,size:rifle?19:13,
    sprite:16,rot:angle,age:0,life:.105,r:1,g:.7,b:.94,alpha:1,emissive:true});
}
// High-velocity solid railgun armor-pierce impact: crisp metallic sparks & kinetic puff, NO big explosion fireball!
function spawnRailgunImpact(x, y, z, yaw = 0) {
  const iz = Math.max(1, z);
  const backA = yaw + Math.PI;
  for (let i = 0; i < 7; i++) {
    const a = backA + (i - 3) * 0.42 + (Math.random() - 0.5) * 0.25;
    const spd = 85 + Math.random() * 115;
    addParticle({
      x, y, z: iz, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
      vz: 18 + Math.random() * 68, gravity: 280, drag: 2.2, bounce: 0.2,
      size: i % 2 === 0 ? 6.5 : 4.5, scaleY: 0.45, alignVel: true, sprite: 18,
      age: 0, life: 0.14 + Math.random() * 0.08,
      r: 1.0, g: 0.92, b: 0.62, alpha: 1, emissive: true,
    });
  }
  addParticle({
    x, y, z: iz, vx: Math.cos(backA) * 18, vy: Math.sin(backA) * 18, vz: 10,
    size: 8.0, growRate: 14, sprite: 22, age: 0, life: 0.20,
    r: 0.90, g: 0.92, b: 0.98, alpha: 0.58,
  });
  addFlashLight(x, y, iz, 1.0, 0.92, 0.68, 42, 1.6, 0.06);
  sfx.playHitClank();
}
function addRipple(x, y, maxRadius = 38) {
  if (ripples.length >= 24) {
    const idx = rippleOverwriteCursor % 24;
    resetRipple(ripples[idx], x, y, maxRadius, 1.45);
    rippleOverwriteCursor = (rippleOverwriteCursor + 1) % 24;
    return;
  }
  const obj = ripplePool.acquire();
  resetRipple(obj, x, y, maxRadius, 1.45);
  ripples.push(obj);
}
function addWindShockwave(x, y, maxRadius = 100, strength = 1.65, speed = 260) {
  if (windWaves.length >= 32) {
    const idx = windWaveOverwriteCursor % 32;
    resetWindWave(windWaves[idx], x, y, maxRadius, strength, speed);
    windWaveOverwriteCursor = (windWaveOverwriteCursor + 1) % 32;
    return;
  }
  const obj = windWavePool.acquire();
  resetWindWave(obj, x, y, maxRadius, strength, speed);
  windWaves.push(obj);
}
function addFlashLight(x, y, z, r, g, b, radius, intensity, life) {
  if (flashLights.length >= 48) {
    const idx = flashLightOverwriteCursor % 48;
    resetFlashLight(flashLights[idx], x, y, z, r, g, b, radius, intensity, life);
    flashLightOverwriteCursor = (flashLightOverwriteCursor + 1) % 48;
    return;
  }
  const obj = flashLightPool.acquire();
  resetFlashLight(obj, x, y, z, r, g, b, radius, intensity, life);
  flashLights.push(obj);
}
function addFloatingText(x, y, z, text, color = '#ffe078', scale = 1.0, life = 0.72) {
  if (floatingTexts.length >= 28) {
    const idx = floatingTextCursor % 28;
    resetFloatingText(floatingTexts[idx], x, y, z, text, color, scale, life);
    floatingTextCursor = (floatingTextCursor + 1) % 28;
    return;
  }
  const ft = floatingTextPool.acquire();
  resetFloatingText(ft, x, y, z, text, color, scale, life);
  floatingTexts.push(ft);
}

function addScorch(x, y, radius, strength = 0.85) {
  if (getActiveCityMap().isWater(x, y)) return;
  if (scorches.length >= 36) {
    const idx = scorchOverwriteCursor % 36;
    resetScorch(scorches[idx], x, y, radius, strength);
    scorchOverwriteCursor = (scorchOverwriteCursor + 1) % 36;
    return;
  }
  const obj = scorchPool.acquire();
  resetScorch(obj, x, y, radius, strength);
  scorches.push(obj);
}

function triggerMsFootstep(ent, isPlayer, sideSign, heavyLanding = false) {
  const rightA = ent.legYaw + Math.PI * 0.5;
  const footX = ent.x + Math.cos(rightA) * (sideSign * 4.8);
  const footY = ent.y + Math.sin(rightA) * (sideSign * 4.8);
  const inWater = ent.z < 1.5 && getActiveCityMap().isWater(footX, footY);

  ent.footImpact = heavyLanding ? 1.0 : 0.85;
  addWindShockwave(footX, footY, heavyLanding ? 82 : 34, heavyLanding ? 1.35 : 0.58, heavyLanding ? 235 : 145);

  if (isPlayer) {
    sfx.playFootstep(inWater, heavyLanding);
    state.shake = Math.min(5.5, state.shake + (heavyLanding ? 2.1 : 0.52));
  } else if (ent.isBoss && Math.hypot(ent.x - mech.x, ent.y - mech.y) < 280) {
    sfx.playFootstep(inWater, false);
    state.shake = Math.min(4.0, state.shake + 0.28);
  }

  if (inWater) {
    addRipple(footX, footY, heavyLanding ? 52 : 30);
    const splashCnt = heavyLanding ? 5 : 2;
    for (let i = 0; i < splashCnt; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 16 + Math.random() * (heavyLanding ? 36 : 22);
      addParticle({
        x: footX, y: footY, z: 2,
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, vz: (heavyLanding ? 36 : 24) + Math.random() * 14,
        gravity: 145, size: heavyLanding ? 12 : 9, sprite: 28, animStart: 28, animFrames: 4,
        age: 0, life: 0.30 + Math.random() * 0.1, r: 1, g: 1, b: 1, alpha: 0.85,
      });
    }
  } else {
    const puffCnt = heavyLanding ? 6 : (isPlayer ? 3 : 2);
    for (let i = 0; i < puffCnt; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (heavyLanding ? 22 : 12) + Math.random() * 18;
      addParticle({
        x: footX + (Math.random() - 0.5) * 5, y: footY + (Math.random() - 0.5) * 5, z: ent.z + 1.5,
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, vz: 8 + Math.random() * 10,
        drag: 2.8, size: (heavyLanding ? 12 : 8.5) + Math.random() * 3, growRate: 11,
        sprite: 22, age: 0, life: (heavyLanding ? 0.44 : 0.34) + Math.random() * 0.1,
        r: 0.78, g: 0.74, b: 0.68, alpha: heavyLanding ? 0.78 : 0.60,
      });
    }
  }
}

function spawnMetalSlugExplosion(x, y, z, big = true) {
  sfx.playMetalSlugExplosion(big);
  if (state.mode === 'playing' && (!state.paused || state.gameOver)) {
    state.shake = Math.min(11, state.shake + (big ? 7.2 : 3.4));
  }
  if (big && !state.paused) state.hitstop = Math.max(state.hitstop, 0.03);
  addWindShockwave(x, y, big ? 128 : 70, big ? 1.9 : 1.05, big ? 280 : 220);

  if (getActiveCityMap().isWater(x, y) || getActiveCityMap().isWater(x + 14, y) || getActiveCityMap().isWater(x - 14, y)) {
    addRipple(x, y, big ? 74 : 42);
    for (let i = 0; i < (big ? 10 : 5); i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 22 + Math.random() * 52;
      addParticle({
        x, y, z: 2, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, vz: 48 + Math.random() * 55,
        gravity: 165, size: 13 + Math.random() * 8, sprite: 28, animStart: 28, animFrames: 4,
        age: 0, life: 0.42 + Math.random() * 0.2, r: 1, g: 1, b: 1, alpha: 0.92, rot: Math.random() * 6.28,
      });
    }
  } else {
    addScorch(x, y, big ? 28 : 15, big ? 0.92 : 0.65);
  }

  addFlashLight(x, y, z + 10, 1.0, 0.58, 0.18, big ? 150 : 85, big ? 3.8 : 2.1, big ? 0.56 : 0.28);
  addParticle({
    x, y, z: Math.max(2, z + 2), vx: 0, vy: 0, vz: 0, gravity: 0,
    size: big ? 20 : 12, growRate: big ? 132 : 78, sprite: 20, age: 0, life: 0.22,
    r: 1.0, g: 0.92, b: 0.72, alpha: 0.95, emissive: true,
  });

  const mobileScale = isMobilePerfMode() ? 0.62 : 1.0;
  const lobeCount = Math.max(3, Math.round((big ? 10 : 4) * mobileScale));
  for (let i = 0; i < lobeCount; i++) {
    const delay = i * (big ? 0.022 : 0.018);
    const ang = (i / lobeCount) * Math.PI * 2 + Math.random() * 0.6;
    const spread = i === 0 ? 0 : (big ? 5 + Math.random() * 15 : 3 + Math.random() * 7);
    const liftZ = z + (i === 0 ? 4 : 3 + i * (big ? 3.6 : 1.8));
    delayedBlasts.push({
      delay,
      fn: () => {
        const useAlt = i % 2 === 1 && !big;
        addParticle({
          x: x + Math.cos(ang) * spread, y: y + Math.sin(ang) * spread, z: liftZ,
          vx: Math.cos(ang) * (big ? 16 : 10), vy: Math.sin(ang) * (big ? 16 : 10),
          vz: (big ? 30 : 18) + Math.random() * 26, gravity: -12, drag: 2.2,
          size: (big ? 27 : 16) + Math.random() * (big ? 15 : 7), growRate: big ? 18 : 10,
          sprite: useAlt ? 24 : 0, animStart: useAlt ? 24 : 0, animFrames: useAlt ? 4 : 8,
          age: 0, life: (big ? 0.46 : 0.28) + Math.random() * 0.16,
          r: 1, g: 1, b: 1, alpha: 1, emissive: true, rot: (Math.random() - 0.5) * 0.5,
          spawnSmokeOnEnd: big && i < (isMobilePerfMode() ? 3 : 6),
        });
      },
    });
  }

  const smokeCount = Math.max(2, Math.round((big ? 9 : 3) * mobileScale));
  for (let i = 0; i < smokeCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 6 + Math.random() * (big ? 20 : 9);
    addParticle({
      x: x + Math.cos(a) * sp * 0.5, y: y + Math.sin(a) * sp * 0.5, z: z + 6 + Math.random() * 10,
      vx: Math.cos(a) * sp + 10, vy: Math.sin(a) * sp, vz: 24 + Math.random() * 24,
      gravity: -6, drag: 1.4, size: (big ? 23 : 14) + Math.random() * 11, growRate: 15,
      sprite: 8, animStart: 8, animFrames: 8, age: 0, life: (big ? 0.98 : 0.55) + Math.random() * 0.45,
      r: 1, g: 0.96, b: 0.94, alpha: 0.96, rot: Math.random() * 6.28,
    });
  }

  const sparkCount = Math.max(4, Math.round((big ? 22 : 8) * mobileScale));
  for (let i = 0; i < sparkCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 48 + Math.random() * (big ? 150 : 85);
    addParticle({
      x, y, z: z + 4, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, vz: 42 + Math.random() * (big ? 115 : 65),
      gravity: 220, bounce: 0.45, size: 6 + Math.random() * 4, scaleY: 0.45, sprite: 18, alignVel: true,
      age: 0, life: 0.45 + Math.random() * 0.45, r: 1, g: 0.92, b: 0.65, alpha: 1, emissive: true,
    });
  }
  if (big) {
    const debrisCount = Math.max(5, Math.round(11 * mobileScale));
    for (let i = 0; i < debrisCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 98;
      addParticle({
        x, y, z: z + 6, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, vz: 62 + Math.random() * 95,
        gravity: 230, bounce: 0.35, size: 6.5 + Math.random() * 5, sprite: 23, rotSpeed: (Math.random() - 0.5) * 14,
        age: 0, life: 0.88 + Math.random() * 0.55, r: 1, g: 1, b: 1, alpha: 1,
      });
    }
  }
}

function damageTarget(t, dmg, impactX, impactY, impactZ, knockback = 0, kbAngle = 0, dmgKind = 'primary', isCrit = false, isRivalAttack = false) {
  if (t.hp <= 0) return;
  let finalDmg = dmg;
  let deflected = false;
  // Intruder Crossfire Armor: prevent enemy mooks/bosses from melting Freedom/Justice in 3-way battles!
  if (isRivalAttack && t.isIntruder) {
    finalDmg = Math.max(1, Math.round(finalDmg * 0.40));
  }
  // Boss Active Boost-Evade Graze: dodging mitigates incoming ranged fire!
  if (t.isBoss && (t.evadeTimer || 0) > 0.15 && dmgKind !== 'melee') {
    finalDmg = Math.max(1, Math.round(finalDmg * 0.55));
    deflected = true;
  }
  // Progressive Boss Ranged Armor reduces Weapon 1 shots unless Armor-Broken by Melee! Melee & Weapon 3 bypass 100%.
  if (t.isBoss && dmgKind === 'primary' && (t.rangedArmorPct || 0) > 0 && (t.armorBreakTimer || 0) <= 0) {
    finalDmg = Math.max(1, Math.round(finalDmg * (1 - t.rangedArmorPct)));
    deflected = true;
  }
  if ((t.armorBreakTimer || 0) > 0) {
    finalDmg = Math.round(finalDmg * 1.30);
  }
  // Mirage Colloid stealth buff: +30% outgoing player damage while cloaked, +30% vulnerability on cloaked enemies!
  if (!isRivalAttack && t.isEnemy && (mech.stealthTimer || 0) > 0) {
    finalDmg = Math.round(finalDmg * 1.30);
  }
  if (t.isEnemy && (t.stealthTimer || 0) > 0) {
    finalDmg = Math.round(finalDmg * 1.30);
  }
  t.hp -= finalDmg;
  t.hitFlash = 1.0;
  sfx.playHitClank();
  if (isCrit && t.isEnemy) {
    addFloatingText(impactX, impactY, impactZ + 12, `CRIT! ${finalDmg}`, '#ffe066', 1.05, 0.65);
    for (let ck = 0; ck < 3; ck++) {
      addParticle({
        x: impactX, y: impactY, z: impactZ,
        vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90, vz: 30 + Math.random() * 45,
        gravity: 210, size: 6.5, scaleY: 0.45, sprite: 18, alignVel: true,
        age: 0, life: 0.24, r: 1.0, g: 0.90, b: 0.35, alpha: 1, emissive: true,
      });
    }
  }

  if (deflected && Math.random() < 0.45) {
    addParticle({
      x: impactX, y: impactY, z: impactZ, vx: (Math.random() - 0.5) * 35, vy: (Math.random() - 0.5) * 35, vz: 25,
      size: 9, growRate: 18, sprite: 20, age: 0, life: 0.14,
      r: 0.48, g: 0.82, b: 1.0, alpha: 0.85, emissive: true,
    });
  }

  if (t.isMegaBoss && t.hp > 0 && !t.damagedDialogShown && t.hp <= t.maxHp * 0.45) {
    t.damagedDialogShown = true;
    triggerMegaBossComms(t, 'damaged');
  }

  if (knockback > 0 && t.isMs && !t.perched) {
    const kbResist = t.isBoss ? 0.35 : 1.0;
    t.vx = (t.vx || 0) + Math.cos(kbAngle) * knockback * kbResist;
    t.vy = (t.vy || 0) + Math.sin(kbAngle) * knockback * kbResist;
  }

  for (let i = 0; i < 5; i++) {
    const a = Math.random() * Math.PI * 2;
    addParticle({
      x: impactX, y: impactY, z: impactZ,
      vx: Math.cos(a) * (42 + Math.random() * 68), vy: Math.sin(a) * (42 + Math.random() * 68),
      vz: 28 + Math.random() * 55, gravity: 190, bounce: 0.4, size: 6, scaleY: 0.45,
      sprite: 18, alignVel: true, age: 0, life: 0.25 + Math.random() * 0.22,
      r: 1, g: 0.9, b: 0.55, alpha: 1, emissive: true,
    });
  }

  if (t.hp <= 0) {
    const isFuel = t.type === 'fuel' || t.type === 'generator';
    const isBig = isFuel || t.isEnemy || t.type === 'truck' || t.type === 'car' || t.type === 'bus' || t.type === 'apc';
    spawnMetalSlugExplosion(t.x, t.y, t.z + t.height * 0.35, isBig);

    if (t.isWarship) {
      // Epic 4-stage Capital Ship Metal Slug Chain Detonation!
      for (let b = 1; b <= 4; b++) {
        delayedBlasts.push({
          delay: b * 0.16,
          fn: () => spawnMetalSlugExplosion(t.x + (Math.random() - 0.5) * 72, t.y + (Math.random() - 0.5) * 60, t.z + 14 + b * 6, true),
        });
      }
      addWindShockwave(t.x, t.y, 200, 2.4, 320);
      state.shake = Math.min(13, state.shake + 8);
      // Drop supply crate safely inside the playable arena (never stranded past the top warship border!)
      pickups.push({ x: clamp(t.x, 215, WORLD_W - 215), y: clamp(t.y + (t.y < 240 ? 95 : 0), 220, WORLD_H - 220), z: Math.max(0, t.z), age: 0 });
      if (t.isWhiteBase) {
        bossShipEvents = bossShipEvents.filter((b) => b !== t);
        state.waveBannerTimer = 3.4;
        state.waveBannerText = `${t.label}擊退！獲得額外強化補給機會！`;
        queueBonusBuff(`擊退 ${t.label}！額外強化補給獎勵`, true);
      } else {
        t.respawnTimer = t.respawnDelay || (t.shipClass === 'flagship' ? 30.0 : 15.0);
        state.waveBannerTimer = 2.6;
        state.waveBannerText = `敵軍${t.label}擊沉！${Math.round(t.respawnTimer)}秒後增援`;
      }
    } else if (t.isBoss) {
      // Epic 3-stage Boss Metal Slug Detonation + Guaranteed Supply Crate + Multi-Boss Squad Tracking!
      state.activeBosses = state.activeBosses.filter((boss) => boss.hp > 0);
      if (t.isIntruder && !state.dying && !state.gameOver && !state.activeBosses.some((boss) => boss.isIntruder)) {
        sfx.playBgm(state.faction);
      }
      if (t.isMegaBoss || !t.isEscort) {
        triggerMegaBossComms(t, 'retreat');
      }
      for (let b = 1; b <= 3; b++) {
        delayedBlasts.push({
          delay: b * 0.16,
          fn: () => spawnMetalSlugExplosion(t.x + (Math.random() - 0.5) * 28, t.y + (Math.random() - 0.5) * 28, t.z + 12 + b * 4, true),
        });
      }
      pickups.push({ x: clamp(t.x, 215, WORLD_W - 215), y: clamp(t.y, 220, WORLD_H - 220), z: 0, age: 0 });
      state.waveBannerTimer = 2.8;
      state.waveBannerText = t.isMegaBoss
        ? i18nT('banner.megaboss_out', { boss: t.label })
        : i18nT('banner.boss_out', { boss: t.label });
      // Smoothly cross-fade battlefield lighting once ALL bosses on the wave are defeated!
      if (state.activeBosses.length === 0) {
        if (!t.isMegaBoss) state.normalBossesDefeated++;
        const otherLights = LIGHTING_PRESETS.map((_, i) => i).filter((i) => i !== state.lightPresetIdx);
        if (otherLights.length > 0) {
          transitionToLighting(otherLights[Math.floor(Math.random() * otherLights.length)], 3.0);
        }
      }
    } else if (t.isMs || isFuel || t.type === 'truck' || t.type === 'bus' || t.type === 'apc') {
      delayedBlasts.push({
        delay: 0.14,
        fn: () => spawnMetalSlugExplosion(t.x + (Math.random() - 0.5) * 20, t.y + (Math.random() - 0.5) * 20, t.z + 10, t.isMs || isFuel),
      });
    }

    if (t.isEnemy && mech.synChainDetonate > 0) {
      const chainLvl = mech.synChainDetonate;
      const chainR = 72 + (chainLvl - 1) * 12;
      const chainDmg = Math.round(95 * chainLvl * mech.specialDmgMult);
      const cx = t.x, cy = t.y, cz = t.z + 10;
      addFloatingText(cx, cy, cz + 26, 'CHAIN!', '#ff8852', 1.12, 0.72);
      delayedBlasts.push({
        delay: 0.09,
        fn: () => {
          spawnMetalSlugExplosion(cx, cy, cz, true);
          addFlashLight(cx, cy, cz + 12, 1.0, 0.50, 0.22, chainR * 1.4, 3.2, 0.28);
          for (const other of destructibles) {
            if (other !== t && other.hp > 0 && Math.hypot(other.x - cx, other.y - cy) < chainR) {
              damageTarget(other, chainDmg, other.x, other.y, other.z + 10, 140, Math.atan2(other.y - cy, other.x - cx), 'heavy');
            }
          }
        },
      });
    }
    if (t.isEnemy) {
      state.totalKills++;
      state.waveKills += t.isBoss ? 2 : 1;
      if (!t.isBoss && Math.random() < (t.isMs ? 0.40 : 0.28)) {
        pickups.push({ x: clamp(t.x, 215, WORLD_W - 215), y: clamp(t.y, 220, WORLD_H - 220), z: Math.max(0, t.z), age: 0 });
      }
      // Wait for ALL Bosses on this wave to be defeated before advancing!
      const bossAlive = state.activeBosses.length > 0;
      if (state.waveKills >= state.waveQuota && !bossAlive && !state.paused && !state.gameOver && !state.upgradePending) {
        state.upgradePending = true;
        state.waveClearing = true;
        state.upgradeTimer = t.isMegaBoss ? 2.2 : 1.35;
        // Clear remaining enemy projectiles during wave-clear slow-mo so the player never takes a cheap hit!
        for (let pi = projectiles.length - 1; pi >= 0; pi--) {
          if (projectiles[pi].enemy) swapRemoveAt(projectiles, pi);
        }
        state.waveBannerTimer = 1.6;
        state.waveBannerText = i18nT('banner.wave_clear', { wave: state.wave });
        sfx.playCardFlip(1);
      }
    }

    const splashR = isFuel ? 84 : (t.isMs ? 54 : 36);
    const splashDmg = isFuel ? 135 : 48;
    for (const other of destructibles) {
      if (other !== t && other.hp > 0) {
        const d = Math.hypot(other.x - t.x, other.y - t.y);
        if (d < splashR) {
          delayedBlasts.push({
            delay: 0.08 + (d / splashR) * 0.12,
            fn: () => damageTarget(other, splashDmg, other.x, other.y, other.z + 6),
          });
        }
      }
    }
  }
}

// ======================== GLOBAL MELEE HITSTUN, PARALYSIS & 6-HIT WHITE PROTECTION ========================
function triggerWhiteProtectionVfx(ent) {
  const ex = ent.x, ey = ent.y, ez = (ent.z || 0) + 18;
  addFlashLight(ex, ey, ez, 1.0, 1.0, 1.0, 115, 3.4, 0.36);
  addWindShockwave(ex, ey, 95, 1.35, 250);
  addParticle({
    x: ex, y: ey, z: ez, vx: 0, vy: 0, vz: 0, size: 18, growRate: 118, sprite: 20,
    age: 0, life: 0.24, r: 1.0, g: 1.0, b: 1.0, alpha: 1.0, emissive: true,
  });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const spd = 34 + Math.random() * 44;
    addParticle({
      x: ex + Math.cos(a) * 6, y: ey + Math.sin(a) * 6, z: (ent.z || 0) + 8 + Math.random() * 18,
      vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, vz: 32 + Math.random() * 38,
      drag: 2.8, size: 7.5 + Math.random() * 4, sprite: 22,
      age: 0, life: 0.42 + Math.random() * 0.22, r: 1.0, g: 1.0, b: 1.0, alpha: 0.96, emissive: true,
    });
  }
}

function applyMeleeHitstun(ent, isPlayer) {
  if (!ent) return;
  if ((ent.stunImmuneTimer || 0) > 0) {
    // Active 1.5s White Protection: deflect stagger cleanly!
    addParticle({
      x: ent.x, y: ent.y, z: (ent.z || 0) + 20, vx: 0, vy: 0, vz: 18,
      size: 14, growRate: 44, sprite: 20, age: 0, life: 0.14,
      r: 1.0, g: 1.0, b: 1.0, alpha: 0.95, emissive: true,
    });
    return;
  }
  ent.meleeHitChain = (ent.meleeHitChain || 0) + 1;
  ent.meleeChainWindow = MELEE_CHAIN_WINDOW;

  const protectHits = (!isPlayer && (ent.isMegaBoss || ent.isIntruder)) ? 4 : MELEE_PROTECT_HITS;
  if (ent.meleeHitChain >= protectHits) {
    // Trigger 1.5s White Stagger Protection (4 hits for Mega-Boss/Intruder, 6 hits otherwise)
    ent.meleeHitChain = 0;
    ent.meleeChainWindow = 0;
    ent.hitstunTimer = 0;
    ent.paralysisTimer = 0;
    ent.stunImmuneTimer = MELEE_PROTECT_DUR;
    ent.hitFlash = 1.0;
    triggerWhiteProtectionVfx(ent);
    sfx.playQuickBoost();
    return;
  }

  // Apply Melee Hitstun (35% shorter for Mega-Bosses & Intruders so they can't be trivially stunlocked)
  const stunDur = (!isPlayer && (ent.isMegaBoss || ent.isIntruder)) ? MELEE_HITSTUN_DUR * 0.65 : MELEE_HITSTUN_DUR;
  ent.hitstunTimer = Math.max(ent.hitstunTimer || 0, stunDur);
  if (isPlayer) {
    ent.axeSwingTime = 0;
    ent.meleeDashTimer = 0;
    ent.qbTimer = 0;
    ent.whipTime = 0;
  } else {
    ent.slashTime = 0;
    ent.burstLeft = 0;
    ent.evadeTimer = 0;
    ent.whipTime = 0;
  }
}

function applyParalysis(ent, isPlayer, dur = WHIP_PARALYSIS_DUR) {
  if (!ent) return;
  if ((ent.stunImmuneTimer || 0) > 0) {
    addParticle({
      x: ent.x, y: ent.y, z: (ent.z || 0) + 20, vx: 0, vy: 0, vz: 18,
      size: 15, growRate: 45, sprite: 20, age: 0, life: 0.16,
      r: 1.0, g: 1.0, b: 1.0, alpha: 0.96, emissive: true,
    });
    return;
  }
  ent.paralysisTimer = Math.max(ent.paralysisTimer || 0, dur);
  if (isPlayer) {
    ent.axeSwingTime = 0;
    ent.meleeDashTimer = 0;
    ent.qbTimer = 0;
    ent.whipTime = 0;
  } else {
    ent.slashTime = 0;
    ent.burstLeft = 0;
    ent.evadeTimer = 0;
    ent.whipTime = 0;
  }
  addFlashLight(ent.x, ent.y, (ent.z || 0) + 18, 0.45, 0.92, 1.0, 95, 2.8, 0.24);
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * Math.PI * 2;
    addParticle({
      x: ent.x, y: ent.y, z: (ent.z || 0) + 14 + Math.random() * 12,
      vx: Math.cos(a) * (45 + Math.random() * 65), vy: Math.sin(a) * (45 + Math.random() * 65),
      vz: 24 + Math.random() * 45, gravity: 140, size: 6.5, scaleY: 0.45, sprite: 18, alignVel: true,
      age: 0, life: 0.28 + Math.random() * 0.16, r: 0.55, g: 0.95, b: 1.0, alpha: 1, emissive: true,
    });
  }
}

function tickStaggerAndStatus(ent, dt) {
  if ((ent.hitstunTimer || 0) > 0) ent.hitstunTimer = Math.max(0, ent.hitstunTimer - dt);
  if ((ent.paralysisTimer || 0) > 0) ent.paralysisTimer = Math.max(0, ent.paralysisTimer - dt);
  if ((ent.armorBreakTimer || 0) > 0) ent.armorBreakTimer = Math.max(0, ent.armorBreakTimer - dt);
  if ((ent.stunImmuneTimer || 0) > 0) ent.stunImmuneTimer = Math.max(0, ent.stunImmuneTimer - dt);
  if ((ent.slowTimer || 0) > 0) ent.slowTimer = Math.max(0, ent.slowTimer - dt);
  if ((ent.meleeChainWindow || 0) > 0) {
    ent.meleeChainWindow = Math.max(0, ent.meleeChainWindow - dt);
    if (ent.meleeChainWindow <= 0) ent.meleeHitChain = 0;
  }
  ent.statusVfxTimer = Math.max(0, (ent.statusVfxTimer || 0) - dt);
  if (ent.statusVfxTimer <= 0) {
    if ((ent.stunImmuneTimer || 0) > 0) {
      // Continuous White Super-Armor Aura Particles!
      ent.statusVfxTimer = 0.065;
      const a = Math.random() * Math.PI * 2;
      addParticle({
        x: ent.x + Math.cos(a) * 10, y: ent.y + Math.sin(a) * 10, z: (ent.z || 0) + 4 + Math.random() * 20,
        vx: Math.cos(a) * 14, vy: Math.sin(a) * 14, vz: 38 + Math.random() * 22,
        size: 6.5 + Math.random() * 3, sprite: 22, age: 0, life: 0.30,
        r: 1.0, g: 1.0, b: 1.0, alpha: 0.92, emissive: true,
      });
    } else if ((ent.paralysisTimer || 0) > 0) {
      // Continuous Crackling Electric Paralysis Sparks!
      ent.statusVfxTimer = 0.08;
      const a = Math.random() * Math.PI * 2;
      addParticle({
        x: ent.x + Math.cos(a) * 11, y: ent.y + Math.sin(a) * 11, z: (ent.z || 0) + 8 + Math.random() * 22,
        vx: (Math.random() - 0.5) * 45, vy: (Math.random() - 0.5) * 45, vz: 18 + Math.random() * 26,
        size: 6.5, scaleY: 0.45, sprite: 18, alignVel: true, age: 0, life: 0.16,
        r: Math.random() < 0.5 ? 0.55 : 1.0, g: 0.96, b: Math.random() < 0.5 ? 1.0 : 0.45, alpha: 1, emissive: true,
      });
    } else if ((ent.slowTimer || 0) > 0) {
      ent.statusVfxTimer = 0.11;
      const a = Math.random() * Math.PI * 2;
      addParticle({
        x: ent.x + Math.cos(a) * 9, y: ent.y + Math.sin(a) * 9, z: (ent.z || 0) + 4 + Math.random() * 18,
        vx: Math.cos(a) * 10, vy: Math.sin(a) * 10, vz: 16 + Math.random() * 14,
        size: 5.5, sprite: 22, age: 0, life: 0.28,
        r: 0.35, g: 0.92, b: 1.0, alpha: 0.78, emissive: true,
      });
    }
  }
}

function getHeatRodOrigin(caster, isPlayer) {
  if (isPlayer) {
    const uid = state.unitId || '';
    if (heroModels[uid]?.inspection?.isSdAnimated) {
      const mList = currentMuzzles(3);
      if (mList?.[0]) return mList[0];
    }
  }
  const rig = heroModels.gouf?.inspection;
  if (rig) {
    const inp = isPlayer
      ? { ...playerMotion(), whip: 1 }
      : { ...enemyMotion(caster), whip: 1 };
    const { muzzle } = pose('gouf', rig.bones, inp);
    if (muzzle) return muzzle;
  }
  return [
    caster.x + Math.cos(caster.aimYaw) * 14,
    caster.y + Math.sin(caster.aimYaw) * 14,
    (caster.z || 0) + 24,
  ];
}

function fireHeatRod(caster, isPlayer, tx, ty, tz) {
  const b3 = isPlayer ? getActiveUnit().builtin3 : PLAYABLE_UNITS[caster.type]?.builtin3;
  const isAnchor = !!b3?.anchor;
  if (isPlayer) {
    if (state.paused || mech.whipCooldown > 0 || mech.hitstunTimer > 0 || mech.paralysisTimer > 0) return;
    mech.whipMaxCd = (b3?.cd || BASE_WHIP_CD) * mech.missileCdMult;
    mech.whipCooldown = mech.whipMaxCd;
    mech.whipTime = 0.56;
    mech.axeSwingTime = 0;
    mech.meleeDashTimer = 0;
    if (heroModels[state.unitId]?.inspection?.isSdAnimated) {
      mech.shoot3AnimTimer = 0.72;
      mech.shootSeq = (mech.shootSeq || 0) + 1;
    }
  } else {
    caster.whipTime = 0.56;
    caster.slashTime = 0;
    caster.burstLeft = 0;
  }

  const aim = Math.atan2(ty - caster.y, tx - caster.x);
  caster.aimYaw = aim;
  caster.legYaw = lerpAngle(caster.legYaw, aim, 0.55);
  const [ox, oy, oz] = getHeatRodOrigin(caster, isPlayer);

  if (isAnchor) {
    sfx.playHitClank();
  } else {
    sfx.playPlasmaBlade();
    addFlashLight(ox, oy, oz, 0.45, 0.92, 1.0, 75, 2.2, 0.16);
  }
  activeWhips.push({
    friendly: isPlayer,
    caster,
    aim,
    isAnchor,
    whipDmg: b3?.dmg || 85,
    originX: ox, originY: oy, originZ: oz,
    tipX: ox, tipY: oy, tipZ: oz,
    targetX: tx, targetY: ty, targetZ: tz,
    phase: 'extend',
    age: 0,
    phaseTime: 0,
    maxRange: isAnchor ? 310 : 230,
    hooked: null,
    pullStartX: 0, pullStartY: 0,
    pullGoalX: 0, pullGoalY: 0,
  });
}

function finalizeMissionFailed() {
  if (state.gameOver) return;
  state.dying = false;
  state.gameOver = true;
  state.paused = true;
  state.gameOverTs = performance.now();
  sfx.playBgm('gameover');
  const unit = getActiveUnit();
  const code = unit.unitName.split(' ')[0];
  const titleStr = t('go.title');
  goTitle.textContent = titleStr;
  goTitle.dataset.text = titleStr;
  if (goSub) goSub.textContent = t('go.sub', { code });
  goStats.textContent = t('go.stats', { unit: getLocalizedUnitName(unit.id), wave: state.wave, kills: state.totalKills });
  const { rec, isNewBestWave, isNewBestKills } = recordRunProgress(true);
  if (goBest) {
    goBest.textContent = t('go.best', { wave: rec.bestWave, kills: rec.bestKills }) + ((isNewBestWave || isNewBestKills) ? t('go.new_record') : '');
  }
  if (_goUnlockTimer) { clearTimeout(_goUnlockTimer); _goUnlockTimer = null; }
  if (goActionsEl) goActionsEl.classList.remove('ready');
  goOverlay.classList.add('open');
  syncTouchUiVisibility();
  // Short anti-mis-tap delay after slow-motion death sequence before buttons slowly fade in!
  _goUnlockTimer = setTimeout(() => {
    _goUnlockTimer = null;
    if (state.gameOver && goActionsEl) goActionsEl.classList.add('ready');
  }, 850);
}

function tickDyingSequence(realDt) {
  state.dyingElapsed += realDt;
  // Stage 1 (0.42s): Secondary torso blast
  if (state.dyingStage < 1 && state.dyingElapsed >= 0.42) {
    state.dyingStage = 1;
    mech.hitFlash = 1.0;
    state.shake = Math.max(state.shake, 11.5);
    spawnMetalSlugExplosion(mech.x + (Math.random() - 0.5) * 14, mech.y + (Math.random() - 0.5) * 14, mech.z + 22, true);
    addFlashLight(mech.x, mech.y, mech.z + 24, 1.0, 0.65, 0.22, 130, 3.2, 0.24);
  }
  // Stage 2 (0.88s): Reactor overload blast
  if (state.dyingStage < 2 && state.dyingElapsed >= 0.88) {
    state.dyingStage = 2;
    mech.hitFlash = 1.0;
    state.shake = Math.max(state.shake, 13.5);
    spawnMetalSlugExplosion(mech.x + (Math.random() - 0.5) * 18, mech.y + (Math.random() - 0.5) * 18, mech.z + 16, true);
    addWindShockwave(mech.x, mech.y, 125, 1.8, 260);
    addFlashLight(mech.x, mech.y, mech.z + 20, 1.0, 0.82, 0.42, 165, 3.8, 0.28);
  }
  // Stage 3 (1.38s): Final Core Detonation — Mobile Suit blows apart!
  if (state.dyingStage < 3 && state.dyingElapsed >= 1.38) {
    state.dyingStage = 3;
    mech.destroyed = true;
    state.shake = 15.0;
    spawnMetalSlugExplosion(mech.x, mech.y, mech.z + 20, true);
    spawnMetalSlugExplosion(mech.x + 12, mech.y - 10, mech.z + 12, true);
    spawnMetalSlugExplosion(mech.x - 12, mech.y + 8, mech.z + 26, true);
    addWindShockwave(mech.x, mech.y, 175, 2.4, 310);
    addFlashLight(mech.x, mech.y, mech.z + 24, 1.0, 0.92, 0.65, 220, 4.8, 0.40);
    addScorch(mech.x, mech.y, 34, 0.92);
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const sp = 75 + Math.random() * 135;
      addParticle({
        x: mech.x, y: mech.y, z: mech.z + 16 + Math.random() * 14,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 60 + Math.random() * 95,
        gravity: 210, bounce: 0.42, size: 7 + Math.random() * 5, sprite: 18, alignVel: true,
        age: 0, life: 0.55 + Math.random() * 0.35, r: 1.0, g: 0.86, b: 0.48, alpha: 1, emissive: true,
      });
    }
  }
  // Stage 4 (2.15s): Smooth fade-in to Mission Failed overlay
  if (state.dyingElapsed >= 2.15) {
    finalizeMissionFailed();
  }
}

function damagePlayer(dmg, ix, iy, iz) {
  if (state.gameOver || state.dying || state.mode !== 'playing') return;
  if (mech.invulnTimer > 0) {
    // Quick Boost I-Frame Dodge Spark!
    addParticle({
      x: mech.x, y: mech.y, z: mech.z + 20, vx: 0, vy: 0, vz: 14,
      size: 14, growRate: 60, sprite: 20, age: 0, life: 0.14,
      r: 0.72, g: 0.96, b: 1.0, alpha: 0.92, emissive: true,
    });
    return;
  }
  const waveDmgMult = 1.0 + Math.max(0, state.wave - 1) * 0.06 * getTierDiffRate();
  let scaledDmg = dmg * waveDmgMult;
  // Melee Swing Hyper-Armor: 40% damage reduction while actively slashing!
  if (mech.axeSwingTime > 0) scaledDmg *= 0.60;
  // Mirage Colloid fragility penalty: +30% incoming damage while cloaked!
  if ((mech.stealthTimer || 0) > 0) scaledDmg *= 1.30;
  // Keep fractional AP so armor works equally well against small rapid hits.
  mech.ap = Math.max(0, Math.round(mech.ap*100 - scaledDmg*(100-getActiveUnit().armorPct))/100);
  mech.hitFlash = 0.42;
  state.shake = Math.min(9, state.shake + (dmg >= 40 ? 4.2 : 1.6));
  sfx.playHitClank();

  for (let k = 0; k < 4; k++) {
    const a = Math.random() * 6.28;
    addParticle({
      x: ix, y: iy, z: iz, vx: Math.cos(a) * 65, vy: Math.sin(a) * 65, vz: 42,
      gravity: 185, size: 6, scaleY: 0.45, sprite: 18, alignVel: true,
      age: 0, life: 0.25, r: 1, g: 0.85, b: 0.5, alpha: 1, emissive: true,
    });
  }

  if (mech.ap <= 0) {
    state.dying = true;
    state.dyingElapsed = 0;
    state.dyingStage = 0;
    state.autoFireMg = false;
    state.mouseDownL = false;
    state.mouseDownR = false;
    mech.vulcanBurstTimer = 0;
    mech.stealthTimer = 0;
    mech.hitFlash = 1.0;
    state.hitstop = 0.08;
    state.shake = 12.5;
    // Dramatic fatal hit recoil away from impact
    const kbAng = Math.atan2(mech.y - iy, mech.x - ix);
    mech.vx = Math.cos(kbAng) * 95;
    mech.vy = Math.sin(kbAng) * 95;
    mech.pitch = -0.28;
    state.targetZoom = Math.min(1.75, state.zoom * 1.22);
    state.freedomIntro = null;
    hideMegaBossComms();
    sfx.stopBgm();
    spawnMetalSlugExplosion(ix, iy, Math.max(12, iz), true);
    addWindShockwave(mech.x, mech.y, 110, 1.6, 240);
    addFlashLight(mech.x, mech.y, mech.z + 22, 1.0, 0.72, 0.28, 150, 3.6, 0.26);
    syncTouchUiVisibility();
  }
}

// ======================== INPUT & CONTROLS ========================
function startReload() {
  if (mech.reloadTimer > 0 || mech.ammo >= mech.maxAmmo) return;
  mech.reloadTimer = BASE_RELOAD_DUR * mech.reloadMult;
  sfx.playHitClank();
}

window.addEventListener('keydown', (e) => {
  if (!_bootDone) return;
  sfx.unlock();
  const code = e.code;

  // Interactive Keyboard / Mouse+KB Keybinding Capture in Key Config Panel!
  if (_kbListeningAction || _kmListeningAction) {
    e.preventDefault();
    if (code === 'Escape') {
      cancelGamepadBind();
      return;
    }
    if (_kmListeningAction) {
      bindKeyInMap(kmMap, KM_ACTION_ORDER, _kmListeningAction, code, saveKmMap);
      _kmListeningAction = null;
    } else if (_kbListeningAction) {
      bindKeyInMap(kbMap, GP_ACTION_ORDER, _kbListeningAction, code, saveKbMap);
      _kbListeningAction = null;
    }
    sfx.playHitClank();
    renderGamepadBindUi();
    return;
  }

  if (state.mode === 'title' && state.settingsFromTitle && code === 'Escape') {
    closePauseMenu();
    return;
  }
  if (state.mode === 'hangar') {
    if (code === 'ArrowLeft' || code === 'KeyA') selectHangarUnit((state.hangarIdx + HANGAR_CATALOG.length - 1) % HANGAR_CATALOG.length);
    else if (code === 'ArrowRight' || code === 'KeyD') selectHangarUnit((state.hangarIdx + 1) % HANGAR_CATALOG.length);
    else if (code === 'Escape') showTitleMenu();
    return;
  }
  if (state.mode !== 'playing') return;

  if (state.gameOver) {
    if (code === 'KeyR' && performance.now() - state.gameOverTs >= 900) resetRun();
    return;
  }
  if (state.dying) return;
  if (code === 'Escape') {
    if (_gpListeningAction || _kbListeningAction || _kmListeningAction) { cancelGamepadBind(); return; }
    if (!upgOverlay.classList.contains('open')) {
      if (!state.pauseMenuOpen) openPauseMenu();
      else if (state.pauseSubPanel === 'gamepad') showPausePanel('settings');
      else if (state.pauseSubPanel !== 'main') showPausePanel('main');
      else closePauseMenu();
    }
    return;
  }
  if (state.paused) {
    if (!state.pauseMenuOpen) {
      if (code === 'KeyZ') chooseUpgrade(0);
      else if (code === 'KeyX') chooseUpgrade(1);
      else if (code === 'KeyV') chooseUpgrade(2);
    }
    return;
  }
  if (state.countdownTimer > 0) return;

  const activeMap = getActivePcBindMap();
  state.keys.add(code);
  if (code === 'Space' || code === activeMap.jump) e.preventDefault();

  if (code === 'KeyG') {
    cycleLighting();
  } else if (code === 'KeyM') {
    toggleMute();
  } else {
    dispatchPcBoundInput(code, activeMap);
  }
});

window.addEventListener('keyup', (e) => state.keys.delete(e.code));

// Mouse button capture for Key Config (Mouse+KB Manual tab!)
window.addEventListener('mousedown', (e) => {
  if (!_kmListeningAction) return;
  if (e.target && e.target.closest && e.target.closest('#btn-pause-gp-back, #btn-gp-reset, .gp-tab-btn')) return;
  e.preventDefault();
  e.stopPropagation();
  const code = `Mouse${e.button}`;
  bindKeyInMap(kmMap, KM_ACTION_ORDER, _kmListeningAction, code, saveKmMap);
  _kmListeningAction = null;
  sfx.playHitClank();
  renderGamepadBindUi();
}, true);

glCanvas.addEventListener('mousemove', (e) => {
  const rect = glCanvas.getBoundingClientRect();
  state.mouseScreenX = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
  state.mouseScreenY = ((e.clientY - rect.top) / rect.height) * LOGICAL_H;
  if (state.mode === 'hangar' && e.buttons === 1) {
    state.hangarAutoSpin = false;
    state.hangarViewMode = 'custom';
    syncHangarViewTabs();
    state.hangarAngle -= e.movementX * 0.015;
  }
});

// Hangar mouse wheel zoom + 1-finger touch drag rotation + 2-finger pinch-to-zoom on the 3D viewport!
glCanvas.addEventListener('wheel', (e) => {
  if (state.mode !== 'hangar') return;
  e.preventDefault();
  state.targetZoom = clamp(state.targetZoom - Math.sign(e.deltaY) * 0.22, 0.95, 3.8);
}, { passive: false });
let _hangarTouchX = null;
let _hangarPinchDist = null;
let _hangarPinchZoom = 2.0;
const getTouchPairDist = (touches) => Math.hypot(
  touches[1].clientX - touches[0].clientX,
  touches[1].clientY - touches[0].clientY
);
glCanvas.addEventListener('touchstart', (e) => {
  if (state.mode !== 'hangar') return;
  if (e.touches.length === 2) {
    e.preventDefault();
    _hangarTouchX = null;
    _hangarPinchDist = Math.max(10, getTouchPairDist(e.touches));
    _hangarPinchZoom = state.targetZoom;
  } else if (e.touches.length === 1) {
    _hangarPinchDist = null;
    _hangarTouchX = e.touches[0].clientX;
  }
}, { passive: false });
glCanvas.addEventListener('touchmove', (e) => {
  if (state.mode !== 'hangar') return;
  if (e.touches.length === 2) {
    e.preventDefault();
    const curDist = Math.max(10, getTouchPairDist(e.touches));
    if (_hangarPinchDist === null) {
      _hangarPinchDist = curDist;
      _hangarPinchZoom = state.targetZoom;
    } else {
      const ratio = curDist / _hangarPinchDist;
      state.targetZoom = clamp(_hangarPinchZoom * ratio, 0.95, 3.8);
    }
    return;
  }
  if (_hangarTouchX === null || e.touches.length !== 1) return;
  e.preventDefault();
  const nx = e.touches[0].clientX;
  const dx = nx - _hangarTouchX;
  _hangarTouchX = nx;
  state.hangarAutoSpin = false;
  state.hangarViewMode = 'custom';
  syncHangarViewTabs();
  state.hangarAngle -= dx * 0.018;
}, { passive: false });
glCanvas.addEventListener('touchend', (e) => {
  if (state.mode !== 'hangar') return;
  if (e.touches.length === 1) {
    // Smooth handoff from 2-finger pinch back to 1-finger rotate with zero angle jump!
    _hangarPinchDist = null;
    _hangarTouchX = e.touches[0].clientX;
  } else if (e.touches.length < 2) {
    _hangarPinchDist = null;
    _hangarTouchX = null;
  }
}, { passive: true });
glCanvas.addEventListener('touchcancel', () => {
  _hangarPinchDist = null;
  _hangarTouchX = null;
}, { passive: true });

glCanvas.addEventListener('mousedown', (e) => {
  if (e.button === 1) e.preventDefault();
  if (state.mode !== 'playing' || state.paused || state.countdownTimer > 0 || state.freedomIntro) return;
  sfx.unlock();
  const code = `Mouse${e.button}`;
  state.mouseButtonsDown.add(code);
  if (e.button === 0) state.mouseDownL = true;
  if (e.button === 2) state.mouseDownR = true;
  if (isPcManualMode()) {
    dispatchPcBoundInput(code, kmMap);
  }
});
window.addEventListener('mouseup', (e) => {
  state.mouseButtonsDown.delete(`Mouse${e.button}`);
  if (e.button === 0) state.mouseDownL = false;
  if (e.button === 2) state.mouseDownR = false;
});
window.addEventListener('blur', () => {
  state.keys.clear();
  state.mouseButtonsDown.clear();
  state.mouseDownL = false;
  state.mouseDownR = false;
});
glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
glCanvas.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });

function toggleZoom() {
  const presets = getZoomPresets();
  const cur = state.mode === 'playing' ? state.targetZoom : getPreferredBattleZoom();
  let idx = presets.findIndex((z) => Math.abs(z - cur) < 0.05);
  if (idx < 0) idx = 1;
  const next = presets[(idx + 1) % presets.length];
  state.userZoomOverride = next;
  if (state.mode === 'playing') state.targetZoom = next;
  btnZoom.textContent = t('set.zoom_btn', { val: next.toFixed(1) });
  btnZoom.classList.toggle('active', Math.abs(next - getDefaultZoom()) > 0.05);
  savePersistedSettings();
}
function cloneLighting(p) {
  return {
    bg: [...p.bg],
    sunDir: [...p.sunDir],
    sunColor: [...p.sunColor],
    ambColor: [...p.ambColor],
    shadowTint: [...p.shadowTint],
    vignetteTint: [...p.vignetteTint],
    exposure: p.exposure,
  };
}

function getInterpolatedLighting() {
  const target = LIGHTING_PRESETS[state.lightPresetIdx] || LIGHTING_PRESETS[0];
  if (!state.lightFrom || state.lightBlend >= 1.0) return target;
  const u = clamp(state.lightBlend, 0, 1);
  const s = u * u * (3 - 2 * u); // Smoothstep ease-in-out
  const a = state.lightFrom;
  const lerp3 = (v0, v1) => [lerp(v0[0], v1[0], s), lerp(v0[1], v1[1], s), lerp(v0[2], v1[2], s)];
  return {
    bg: lerp3(a.bg, target.bg),
    sunDir: normalize3(lerp3(a.sunDir, target.sunDir)),
    sunColor: lerp3(a.sunColor, target.sunColor),
    ambColor: lerp3(a.ambColor, target.ambColor),
    shadowTint: lerp3(a.shadowTint, target.shadowTint),
    vignetteTint: lerp3(a.vignetteTint, target.vignetteTint),
    exposure: lerp(a.exposure, target.exposure, s),
  };
}

function transitionToLighting(nextIdx, dur = 2.8) {
  state.lightFrom = cloneLighting(getInterpolatedLighting());
  state.lightPresetIdx = nextIdx % LIGHTING_PRESETS.length;
  state.lightBlend = 0;
  state.lightFadeDur = Math.max(0.2, dur);
  if (btnLight) btnLight.textContent = `[G] ${t(`light.${state.lightPresetIdx}`)}`;
}

function cycleLighting() {
  transitionToLighting((state.lightPresetIdx + 1) % LIGHTING_PRESETS.length, 0.9);
  savePersistedSettings();
}
function toggleMute() {
  const m = sfx.toggleMute();
  btnMute.textContent = t('set.mute_btn', { val: m ? 'OFF' : 'ON' });
  btnMute.classList.toggle('active', m);
  savePersistedSettings();
}

function firePlayerHeatRod() {
  if (state.paused || state.countdownTimer > 0 || mech.hitstunTimer > 0 || mech.paralysisTimer > 0) return;
  const target = (state.lockedTarget && state.lockedTarget.hp > 0) ? state.lockedTarget : null;
  const tx = target ? target.x : state.mouseGroundX;
  const ty = target ? target.y : state.mouseGroundY;
  const tz = target ? (target.z + target.height * 0.45) : (state.mouseGroundZ + 14);
  fireHeatRod(mech, true, tx, ty, tz);
}

// ======================== MOBILE / TABLET TOUCH CONTROLS ========================
window.addEventListener('touchstart', () => {
  let changed = false;
  if (!state.isTouchDevice) { state.isTouchDevice = true; changed = true; }
  if (state.gamepadActive) {
    state.gamepadActive = false;
    clearGamepadFocus();
    changed = true;
  }
  if (changed) {
    resizeViewports();
    syncTouchUiVisibility();
  }
}, { passive: true });

if (btnTouchMode) {
  btnTouchMode.addEventListener('click', () => {
    sfx.unlock();
    const order = ['auto', 'on', 'off'];
    state.touchMode = order[(order.indexOf(state.touchMode) + 1) % order.length];
    try { window.localStorage.setItem('gundam_pixel_touch', state.touchMode); } catch {}
    state.userZoomOverride = null;
    savePersistedSettings();
    if (state.mode === 'playing') state.targetZoom = getDefaultZoom();
    resizeViewports();
    applyI18n();
  });
}

if (touchBtnPause) {
  touchBtnPause.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    sfx.unlock();
    openPauseMenu();
  });
}

// Left Floating Transparent Joystick (spawns wherever thumb touches on left half — rock-solid iOS/Android multi-touch!)
let joyTouchId = null;
let joyPointerId = null;
let joyOriginX = 0;
let joyOriginY = 0;
const JOY_MAX_R = 46;
const JOY_FOLLOW_R = JOY_MAX_R * 1.35;

if (touchJoyZone && touchJoyBase && touchJoyKnob) {
  const startJoy = (cx, cy) => {
    joyOriginX = cx;
    joyOriginY = cy;
    touchJoyBase.style.left = `${joyOriginX}px`;
    touchJoyBase.style.top = `${joyOriginY}px`;
    touchJoyKnob.style.transform = 'translate(0px, 0px)';
    touchJoyBase.classList.add('visible');
    state.touchMoveX = 0;
    state.touchMoveY = 0;
  };

  const moveJoy = (cx, cy) => {
    let dx = cx - joyOriginX;
    let dy = cy - joyOriginY;
    let dist = Math.hypot(dx, dy);
    // Soft dynamic follow if thumb pulls far beyond outer ring so reverse-direction steering stays instant
    if (dist > JOY_FOLLOW_R) {
      const pull = dist - JOY_FOLLOW_R;
      const vw = window.innerWidth || 844;
      const vh = window.innerHeight || 390;
      joyOriginX = clamp(joyOriginX + (dx / dist) * pull, 34, vw * 0.48);
      joyOriginY = clamp(joyOriginY + (dy / dist) * pull, 40, vh - 34);
      touchJoyBase.style.left = `${joyOriginX.toFixed(1)}px`;
      touchJoyBase.style.top = `${joyOriginY.toFixed(1)}px`;
      dx = cx - joyOriginX;
      dy = cy - joyOriginY;
      dist = Math.hypot(dx, dy);
    }
    if (dist > JOY_MAX_R) {
      dx = (dx / dist) * JOY_MAX_R;
      dy = (dy / dist) * JOY_MAX_R;
    }
    touchJoyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    const norm = Math.min(1, dist / JOY_MAX_R);
    if (norm < 0.12) {
      state.touchMoveX = 0;
      state.touchMoveY = 0;
    } else {
      state.touchMoveX = dx / JOY_MAX_R;
      state.touchMoveY = dy / JOY_MAX_R;
    }
  };

  const resetJoy = () => {
    joyTouchId = null;
    joyPointerId = null;
    state.touchMoveX = 0;
    state.touchMoveY = 0;
    touchJoyBase.classList.remove('visible');
    touchJoyKnob.style.transform = 'translate(0px, 0px)';
  };
  _resetJoyTracking = resetJoy;

  // Primary: Native Touch Events tracked on window so multi-touch & iOS Safari edge slides NEVER drop!
  touchJoyZone.addEventListener('touchstart', (e) => {
    if (state.mode !== 'playing' || state.paused || state.gameOver) return;
    e.preventDefault();
    sfx.unlock();
    if (joyTouchId !== null) return;
    const t0 = e.changedTouches[0];
    if (!t0) return;
    joyTouchId = t0.identifier;
    joyPointerId = null;
    startJoy(t0.clientX, t0.clientY);
  }, { passive: false });

  window.addEventListener('touchmove', (e) => {
    if (joyTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const ti = e.changedTouches[i];
      if (ti.identifier === joyTouchId) {
        if (e.cancelable) e.preventDefault();
        moveJoy(ti.clientX, ti.clientY);
        break;
      }
    }
  }, { passive: false });

  const endTouchJoy = (e) => {
    if (joyTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId) {
        resetJoy();
        break;
      }
    }
  };
  window.addEventListener('touchend', endTouchJoy, { passive: true });
  window.addEventListener('touchcancel', endTouchJoy, { passive: true });

  // Secondary: Mouse/Pen Pointer fallback (desktop touch-mode testing)
  touchJoyZone.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return; // handled cleanly by native touch events above!
    if (joyPointerId !== null) return;
    if (state.mode !== 'playing' || state.paused || state.gameOver) return;
    e.preventDefault();
    sfx.unlock();
    joyPointerId = e.pointerId;
    try { touchJoyZone.setPointerCapture(e.pointerId); } catch {}
    startJoy(e.clientX, e.clientY);
  });

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || e.pointerId !== joyPointerId) return;
    e.preventDefault();
    moveJoy(e.clientX, e.clientY);
  });

  const endPointerJoy = (e) => {
    if (e.pointerType === 'touch' || e.pointerId !== joyPointerId) return;
    resetJoy();
  };
  window.addEventListener('pointerup', endPointerJoy);
  window.addEventListener('pointercancel', endPointerJoy);
  touchJoyZone.addEventListener('lostpointercapture', endPointerJoy);
}

// Right Fixed 5-Button Action Pad (Upper 3: WPN 1/2/3, Lower 2: SUB / JUMP)
function bindTouchBtn(el, onDown, onUp) {
  if (!el) return;
  let activePid = null;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    sfx.unlock();
    if (state.mode !== 'playing' || state.paused || state.gameOver) return;
    activePid = e.pointerId;
    try { el.setPointerCapture(e.pointerId); } catch {}
    el.classList.add('pressed');
    onDown?.();
  });
  const release = (e) => {
    if (activePid !== null && e.pointerId !== activePid) return;
    activePid = null;
    el.classList.remove('pressed');
    onUp?.();
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
}

// [1] Primary Weapon: Drag DOWN = Auto-Fire ON, Drag UP = Auto-Fire OFF (works for ALL primary weapons, MG + Beam!), Double-Tap = Manual Reload!
if (tbtnW1) {
  let w1Pid = null;
  let w1StartY = 0;
  let w1LastTapTs = 0;
  let w1Dragged = false;

  tbtnW1.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    sfx.unlock();
    if (state.mode !== 'playing' || state.paused || state.gameOver) return;
    const nowTs = performance.now();
    // Double-tap Weapon 1 on mobile to manually reload!
    if (nowTs - w1LastTapTs < 320 && mech.ammo < mech.maxAmmo && mech.reloadTimer <= 0) {
      startReload();
    }
    w1LastTapTs = nowTs;

    w1Pid = e.pointerId;
    w1StartY = e.clientY;
    w1Dragged = false;
    try { tbtnW1.setPointerCapture(e.pointerId); } catch {}
    tbtnW1.classList.add('pressed');
    mech.weapon = 1;
    state.touchFire1 = true;
    if (state.countdownTimer <= 0 && getActiveUnit().beam) state.beamClick = true;
  });

  tbtnW1.addEventListener('pointermove', (e) => {
    if (e.pointerId !== w1Pid) return;
    const dy = e.clientY - w1StartY;
    tbtnW1.classList.toggle('pulling', dy >= 10 && !w1Dragged);
    tbtnW1.classList.toggle('pulling-up', dy <= -10 && !w1Dragged);
    if (dy >= 22 && !w1Dragged) {
      w1Dragged = true;
      tbtnW1.classList.remove('pulling', 'pulling-up');
      if (!state.autoFireMg) {
        state.autoFireMg = true;
        sfx.playHitClank();
        updateTouchButtonsUi();
      }
    } else if (dy <= -22 && !w1Dragged) {
      w1Dragged = true;
      tbtnW1.classList.remove('pulling', 'pulling-up');
      if (state.autoFireMg) {
        state.autoFireMg = false;
        sfx.playHitClank();
        updateTouchButtonsUi();
      }
    }
  });

  const endW1 = (e) => {
    if (w1Pid !== null && e.pointerId !== w1Pid) return;
    w1Pid = null;
    tbtnW1.classList.remove('pressed', 'pulling', 'pulling-up');
    state.touchFire1 = false;
  };
  tbtnW1.addEventListener('pointerup', endW1);
  tbtnW1.addEventListener('pointercancel', endW1);
}

bindTouchBtn(tbtnW2, () => {
  mech.weapon = 2;
  state.touchFire2 = true;
  state.lastSkill23Time = state.time;
  if (state.countdownTimer <= 0 && mech.hitstunTimer <= 0 && mech.paralysisTimer <= 0) {
    triggerMeleeCombo();
  }
}, () => { state.touchFire2 = false; state.lastSkill23Time = state.time; });

bindTouchBtn(tbtnW3, () => {
  if (state.countdownTimer > 0 || mech.hitstunTimer > 0 || mech.paralysisTimer > 0) return;
  state.lastSkill23Time = state.time;
  const unit = getActiveUnit();
  if (unit.builtin3) {
    const bw3 = unit.builtin3.weapon;
    const ready = bw3 === 'whip'
      ? (mech.whipCooldown <= 0.01)
      : (bw3 === 'rush'
        ? (mech.rushCooldown <= 0.01)
        : (bw3 === 'funnel'
          ? (mech.funnelActiveTimer <= 0 && activeFunnels.length === 0 && mech.funnelCooldown <= 0.01)
          : (bw3 === 'vulcan'
            ? (mech.vulcanBurstTimer <= 0 && mech.twinBazReloadTimer <= 0)
            : (mech.specialAmmo > 0 && mech.twinBazReloadTimer <= 0))));
    if (ready) {
      if (bw3 !== 'vulcan') mech.weapon = 3;
      state.touchFire3 = (bw3 !== 'vulcan');
      fireSpecialWeapon();
    } else if (bw3 === 'vulcan' && mech.vulcanBurstTimer > 0) {
      // Already firing auto-burst; ignore repeat press without CD banner spam
    } else {
      const rem = bw3 === 'whip' ? mech.whipCooldown : (bw3 === 'rush' ? mech.rushCooldown : (bw3 === 'funnel' ? (mech.funnelActiveTimer > 0 ? mech.funnelActiveTimer : mech.funnelCooldown) : mech.twinBazReloadTimer));
      state.waveBannerTimer = 1.1;
      state.waveBannerText = `${unit.builtin3.short} CD ${rem.toFixed(1)}s`;
    }
  } else {
    state.waveBannerTimer = 1.3;
    state.waveBannerText = t('banner.no_spec_gouf');
  }
}, () => { state.touchFire3 = false; state.lastSkill23Time = state.time; });

bindTouchBtn(tbtnSub, () => {
  const u = getActiveUnit();
  if (u.builtin4) {
    state.touchSubHeld = true;
    if (state.countdownTimer <= 0 && mech.hitstunTimer <= 0 && mech.paralysisTimer <= 0) fireWeapon4();
    return;
  }
  if (u.noSubWeapon) return;
  state.touchSubHeld = true;
  if (state.countdownTimer > 0 || mech.hitstunTimer > 0 || mech.paralysisTimer > 0) return;
  if (u.vulcan || u.tripleGunSub) triggerAutoSubBurst();
  else if (u.scatterBeamSub) fireScatteringBeam();
  else if (u.sturmFaustSub) fireSturmFaust();
  else fireMissilePods();
}, () => { state.touchSubHeld = false; });

bindTouchBtn(tbtnJump, () => {
  state.touchJumpHeld = true;
}, () => { state.touchJumpHeld = false; });

bindTouchBtn(tbtnDash, () => {
  if (state.countdownTimer <= 0) triggerQuickBoost();
}, null);

const _touchUiCache = {};
function _setTxt(key, el, val) {
  if (el && _touchUiCache[key] !== val) {
    _touchUiCache[key] = val;
    el.textContent = val;
  }
}
function _setCls(key, el, cls, on) {
  const b = !!on;
  if (el && _touchUiCache[key] !== b) {
    _touchUiCache[key] = b;
    el.classList.toggle(cls, b);
  }
}
function _setDisp(key, el, val) {
  if (el && _touchUiCache[key] !== val) {
    _touchUiCache[key] = val;
    el.style.display = val;
  }
}

function updateTouchButtonsUi() {
  if (!touchControlsEl || !touchControlsEl.classList.contains('active')) return;
  const unit = getActiveUnit();

  // [1] Primary Weapon (diff-cached: zero redundant mobile DOM mutations per frame!)
  _setTxt('w1s', tbtnW1Sub, mech.reloadTimer > 0 ? `${mech.reloadTimer.toFixed(1)}s` : `${mech.ammo}`);
  _setCls('w1e', tbtnW1, 'equipped', mech.weapon === 1);
  _setCls('w1a', tbtnW1, 'auto-fire', state.autoFireMg);

  // [2] Melee or Built-in Ranged Slot 2
  if (unit.builtin2) {
    const ready2 = mech.w2Ammo > 0 && mech.w2ReloadTimer <= 0;
    _setTxt('w2s', tbtnW2Sub, ready2 ? `${mech.w2Ammo}` : `${mech.w2ReloadTimer.toFixed(1)}s`);
    _setCls('w2e', tbtnW2, 'equipped', mech.weapon === 2 && ready2);
  } else {
    _setTxt('w2s', tbtnW2Sub, mech.axeSwingTime > 0 ? `${mech.axeComboStep + 1}/3` : '');
    _setCls('w2e', tbtnW2, 'equipped', mech.weapon === 2);
  }

  // [3] Weapon 3 (builtin3)
  const bw3Ui = unit.builtin3?.weapon;
  const isWhipW3 = bw3Ui === 'whip';
  _setDisp('w3ih', tbtnW3IconHeavy, isWhipW3 ? 'none' : 'block');
  _setDisp('w3iw', tbtnW3IconWhip, isWhipW3 ? 'block' : 'none');
  if (unit.builtin3) {
    let ready = false;
    let subTxt = '';
    if (isWhipW3) {
      ready = mech.whipCooldown <= 0.01;
      subTxt = ready ? '' : `${mech.whipCooldown.toFixed(1)}s`;
    } else if (bw3Ui === 'rush') {
      ready = mech.rushCooldown <= 0.01;
      subTxt = ready ? '' : `${mech.rushCooldown.toFixed(1)}s`;
    } else if (bw3Ui === 'funnel') {
      if (mech.funnelActiveTimer > 0) {
        ready = true;
        subTxt = `${mech.funnelActiveTimer.toFixed(1)}s`;
      } else {
        ready = activeFunnels.length === 0 && mech.funnelCooldown <= 0.01;
        subTxt = ready ? '' : `${mech.funnelCooldown.toFixed(1)}s`;
      }
    } else if (bw3Ui === 'vulcan') {
      if (mech.vulcanBurstTimer > 0.01) {
        ready = true;
        subTxt = `${mech.vulcanBurstTimer.toFixed(1)}s`;
      } else {
        ready = mech.twinBazReloadTimer <= 0.01;
        subTxt = ready ? 'AUTO' : `${mech.twinBazReloadTimer.toFixed(1)}s`;
      }
    } else {
      ready = mech.specialAmmo > 0 && mech.twinBazReloadTimer <= 0;
      subTxt = ready ? (unit.builtin3.twin ? `2×${mech.specialAmmo}` : `${mech.specialAmmo}`) : `${mech.twinBazReloadTimer.toFixed(1)}s`;
    }
    _setTxt('w3s', tbtnW3Sub, subTxt);
    _setCls('w3e', tbtnW3, 'equipped', mech.weapon === 3 && ready);
    _setCls('w3d', tbtnW3, 'dimmed', !ready);
  } else {
    _setTxt('w3s', tbtnW3Sub, '');
    _setCls('w3e', tbtnW3, 'equipped', false);
    _setCls('w3d', tbtnW3, 'dimmed', true);
  }

  // [SUB] Weapon 4 for upgraded SD units, otherwise hidden/dimmed
  if (unit.builtin4) {
    const b4 = unit.builtin4;
    let ready4 = false;
    let subTxt4 = '';
    if (b4.weapon === 'fatum') {
      if (activeFatum) { ready4 = true; subTxt4 = `${mech.fatumActiveTimer.toFixed(1)}s`; }
      else { ready4 = mech.fatumCooldown <= 0.01; subTxt4 = ready4 ? '' : `${mech.fatumCooldown.toFixed(1)}s`; }
    } else if (b4.weapon === 'funnel') {
      if (activeFunnels.length > 0 || mech.funnelActiveTimer > 0) { ready4 = true; subTxt4 = `${mech.funnelActiveTimer.toFixed(1)}s`; }
      else { ready4 = mech.funnelCooldown <= 0.01; subTxt4 = ready4 ? '' : `${mech.funnelCooldown.toFixed(1)}s`; }
    } else {
      ready4 = mech.w4Ammo > 0 && mech.w4ReloadTimer <= 0;
      subTxt4 = ready4 ? (b4.twin ? `2×${mech.w4Ammo}` : `${mech.w4Ammo}`) : `${mech.w4ReloadTimer.toFixed(1)}s`;
    }
    _setTxt('subs', tbtnSubSub, subTxt4);
    _setCls('suba', tbtnSub, 'auto-fire', (b4.weapon === 'fatum' && !!activeFatum) || (b4.weapon === 'funnel' && activeFunnels.length > 0));
    _setCls('subd', tbtnSub, 'dimmed', !ready4);
  } else if (unit.noSubWeapon) {
    _setTxt('subs', tbtnSubSub, '');
    _setCls('suba', tbtnSub, 'auto-fire', false);
    _setCls('subd', tbtnSub, 'dimmed', true);
  } else {
  let subTxt;
  const isBurstSub = !!(unit.vulcan || unit.tripleGunSub);
  const burstActive = isBurstSub && mech.vulcanBurstTimer > 0.01;
  if (isBurstSub) {
    subTxt = burstActive ? `${mech.vulcanBurstTimer.toFixed(1)}s` : (mech.missileCooldown <= 0.01 ? '3.5s' : `${mech.missileCooldown.toFixed(1)}s`);
  } else if (unit.scatterBeamSub) subTxt = mech.missileCooldown <= 0.01 ? '130°' : `${mech.missileCooldown.toFixed(1)}s`;
  else if (unit.sturmFaustSub) subTxt = mech.missileCooldown <= 0.01 ? '×2' : `${mech.missileCooldown.toFixed(1)}s`;
  else subTxt = mech.missileCooldown <= 0.01 ? `${mech.missileCount}` : `${mech.missileCooldown.toFixed(1)}s`;
  _setTxt('subs', tbtnSubSub, subTxt);
  _setCls('suba', tbtnSub, 'auto-fire', burstActive);
  _setCls('subd', tbtnSub, 'dimmed', !burstActive && mech.missileCooldown > 0.01);
  }

  // [JUMP] Jump / Hover (boost % only)
  _setTxt('jmps', tbtnJumpSub, mech.overheated ? '!' : `${Math.round((mech.boost / Math.max(1, mech.maxBoost)) * 100)}%`);
  _setCls('jmpd', tbtnJump, 'dimmed', mech.overheated);

  // [DASH] Quick Boost Dash cooldown
  const dashDim = mech.overheated || mech.qbCooldown > 0.02 || mech.boost < 18;
  _setTxt('dshs', tbtnDashSub, mech.qbCooldown > 0.05 ? `${mech.qbCooldown.toFixed(1)}s` : '');
  _setCls('dshd', tbtnDash, 'dimmed', dashDim);
}

if (btnZoom) btnZoom.addEventListener('click', toggleZoom);
if (btnLight) btnLight.addEventListener('click', cycleLighting);
if (btnMenu) btnMenu.addEventListener('click', showTitleMenu);
if (btnMute) btnMute.addEventListener('click', toggleMute);
document.getElementById('btn-retry').addEventListener('click', () => {
  if (performance.now() - state.gameOverTs < 850) return;
  sfx.unlock();
  resetRun();
});
document.getElementById('btn-go-menu').addEventListener('click', () => {
  if (performance.now() - state.gameOverTs < 850) return;
  sfx.unlock();
  showTitleMenu();
});

// ======================== PLAYER COMBAT ACTIONS (SHARED ZEON / EFSF) ========================
function triggerQuickBoost() {
  if (state.paused || mech.hitstunTimer > 0 || mech.paralysisTimer > 0 || mech.qbCooldown > 0 || mech.overheated || mech.boost < 18) return;
  mech.boost = Math.max(0, mech.boost - 18);
  if (mech.boost <= 1) mech.overheated = true;
  mech.boostRegenDelay = 0.5;
  mech.qbTimer = 0.24;
  mech.invulnTimer = 0.20; // 0.20s Quick Boost I-Frame!
  mech.qbCooldown = BASE_DASH_CD * mech.qbCdMult;

  let dx = (state.keys.has('KeyD') ? 1 : 0) - (state.keys.has('KeyA') ? 1 : 0) + state.touchMoveX + state.gpMoveX;
  let dy = (state.keys.has('KeyS') ? 1 : 0) - (state.keys.has('KeyW') ? 1 : 0) + state.touchMoveY + state.gpMoveY;
  const dl = Math.hypot(dx, dy);
  if (dl < 0.12) { dx = Math.cos(mech.aimYaw); dy = Math.sin(mech.aimYaw); }
  else { dx /= dl; dy /= dl; }

  mech.vx = dx * 290 * mech.speedMult;
  mech.vy = dy * 290 * mech.speedMult;
  mech.legYaw = Math.atan2(dy, dx);

  if (mech.synQbOverdrive > 0) {
    mech.qbOverdriveTimer = 2.2;
    addFloatingText(mech.x, mech.y, mech.z + 38, 'OVERDRIVE!', '#ffd452', 1.12, 0.75);
    addFlashLight(mech.x, mech.y, mech.z + 22, 1.0, 0.85, 0.28, 110, 3.0, 0.25);
  }
  if (mech.synEvadeSalvo > 0 && mech.evadeSalvoIcd <= 0) {
    const livingEnemies = destructibles.filter((e) => e.isEnemy && e.hp > 0 && Math.hypot(e.x - mech.x, e.y - mech.y) <= 560);
    if (livingEnemies.length > 0) {
      livingEnemies.sort((a, b) => Math.hypot(a.x - mech.x, a.y - mech.y) - Math.hypot(b.x - mech.x, b.y - mech.y));
      mech.evadeSalvoIcd = 2.0;
      const salvoCount = 2 + (mech.synEvadeSalvo - 1);
      firePrimary({ counter: true, target: livingEnemies[0] });
      for (let sm = 1; sm < salvoCount; sm++) {
        const plannedTgt = livingEnemies[sm % livingEnemies.length];
        delayedBlasts.push({
          delay: sm * 0.09,
          fn: () => {
            if (state.gameOver || state.mode !== 'playing') return;
            let chosen = plannedTgt && plannedTgt.hp > 0 ? plannedTgt : null;
            if (!chosen) {
              const fallback = destructibles
                .filter((e) => e.isEnemy && e.hp > 0 && Math.hypot(e.x - mech.x, e.y - mech.y) <= 560)
                .sort((a, b) => Math.hypot(a.x - mech.x, a.y - mech.y) - Math.hypot(b.x - mech.x, b.y - mech.y));
              chosen = fallback[0] || null;
            }
            if (chosen) firePrimary({ counter: true, target: chosen });
          },
        });
      }
      addFloatingText(mech.x, mech.y, mech.z + 48, 'COUNTER FIRE!', '#6ce2ff', 1.0, 0.72);
    }
  }
  sfx.playQuickBoost();
  state.shake = Math.min(8, state.shake + 2.6);
  addWindShockwave(mech.x, mech.y, 120, 1.85, 290);
  if (getActiveCityMap().isWater(mech.x, mech.y)) addRipple(mech.x, mech.y, 62);
  addFlashLight(mech.x - dx * 10, mech.y - dy * 10, mech.z + 18, 1.0, 0.65, 0.25, 95, 2.8, 0.22);

  addParticle({
    x: mech.x - dx * 12, y: mech.y - dy * 12, z: mech.z + 18, vx: -dx * 65, vy: -dy * 65, vz: 6,
    size: 11, growRate: 85, sprite: 20, age: 0, life: 0.20,
    r: state.faction === 'efsf' ? 0.55 : 1.0, g: state.faction === 'efsf' ? 0.95 : 0.78, b: state.faction === 'efsf' ? 1.0 : 0.35,
    alpha: 0.95, emissive: true,
  });
  for (let i = 0; i < 8; i++) {
    const a = Math.atan2(-dy, -dx) + (Math.random() - 0.5) * 1.1;
    addParticle({
      x: mech.x - dx * 10, y: mech.y - dy * 10, z: mech.z + 10 + Math.random() * 8,
      vx: Math.cos(a) * (70 + Math.random() * 70), vy: Math.sin(a) * (70 + Math.random() * 70), vz: 12 + Math.random() * 18,
      drag: 3.5, size: 12 + Math.random() * 6, growRate: 14, sprite: 8, animStart: 8, animFrames: 8,
      age: 0, life: 0.45 + Math.random() * 0.2, r: 0.95, g: 0.92, b: 0.88, alpha: 0.85,
    });
  }
}

function playerMotion(salvo=false) {
  const weapon=salvo?3:mech.weapon;
  const heavy=salvo?null:(weapon===3?mech.specialWeapon:null);
  const effFlash=mech.stunImmuneTimer>0?Math.max(mech.hitFlash,.42+.24*Math.sin(state.time*26)):mech.hitFlash;
  return {
    entityKey: 'player',
    x:mech.x,y:mech.y,z:mech.z,vx:mech.vx,vy:mech.vy,legYaw:mech.legYaw,aimYaw:mech.aimYaw,
    pitch:mech.pitch,roll:mech.roll,time:state.time,hitFlash:effFlash,
    stride:mech.stridePhase,speed:Math.hypot(mech.vx,mech.vy),reverse:mech.reverse,
    air:isSpaceMap()?Math.max(mech.airBlend,0.72):mech.airBlend,dash:mech.dashBlend,vertical:clamp(mech.vz/120,-1,1),
    impact:mech.footImpact,landing:mech.landingSquat,weapon,heavy,
    shoot1Timer: mech.shoot1AnimTimer || 0,
    shoot2Timer: mech.shoot2AnimTimer || 0,
    shoot3Timer: mech.shoot3AnimTimer || 0,
    shoot4Timer: mech.shoot4AnimTimer || 0,
    rushTimer: mech.rushTimer || 0,
    funnelsDeployed: (mech.funnelActiveTimer || 0) > 0 || activeFunnels.length > 0,
    fatumDeployed: Boolean(activeFatum),
    shootSeq: mech.shootSeq || 0,
    rigTint: ((mech.stealthTimer || 0) > 0 && (mech.stealthTimer > 0.8 || (Math.floor(state.time * 16) % 2 === 0)))
      ? [0.50, 0.86, 1.0, -2.0]
      : null,
    live:true,template:weapon===1&&getActiveUnit().beam?(mech.beamReady>0?2:1):undefined,
    spray:state.unitId==='ref_gm79',
    launcher:salvo,recoil:mech.recoilR,whip:mech.whipTime>0?1:0,
    reload:weapon===1?clamp(mech.reloadTimer*3,0,1):0,
    range:mech.axeRangeMult, swing:mech.axeSwingTime>0?1-mech.axeSwingTime/mech.axeSwingDur:-1,combo:mech.axeComboStep
  };
}

function resolveDisplayModelId(unitId, isShoot3Active) {
  const u = PLAYABLE_UNITS[unitId];
  if (isShoot3Active && u?.w3TransformModel && heroModels[u.w3TransformModel]?.inspection) {
    return u.w3TransformModel;
  }
  return unitId;
}

function currentMuzzles(forceSlot = 0){
  const id = state.unitId || 'O15011';
  const isS3 = forceSlot === 3 || (!forceSlot && (mech.shoot3AnimTimer || 0) > 0);
  const showId = resolveDisplayModelId(id, isS3);
  const rig=heroModels[showId]?.inspection;
  if(rig){
    const pm = playerMotion();
    if (forceSlot) pm.firePoseSlot = forceSlot;
    const cp=combatPose(heroModels,showId,pm);
    if(cp.muzzles?.length)return cp.muzzles;
    if(cp.muzzle)return [cp.muzzle];
  }
  return [[mech.muzzlePos.x,mech.muzzlePos.y,mech.muzzlePos.z]];
}

function currentMuzzle(){
  return currentMuzzles()[0];
}

function pickSdProjectileMesh(unitId, slotKind, fallbackMesh) {
  const proj = heroModels[unitId]?.inspection?.projectiles?.[slotKind];
  if (proj?.mesh) {
    return { sdMesh: proj.mesh, sdScale: clamp((proj.scale || 10) * 0.24, 1.5, 3.0) };
  }
  if (fallbackMesh) {
    return { sdMesh: fallbackMesh, sdScale: 2.2 };
  }
  return { sdMesh: null, sdScale: 1.0 };
}

function spawnHomingBoomerangs({ origins, count = 2, aim, speed = 460, damage = 200, meshId = '2226', sdScale = 2.3, slowPct = 0.25, slowDur = 3.0, dmgKind = 'heavy', target = null, isCrit = false }) {
  const total = Math.max(1, count);
  for (let i = 0; i < total; i++) {
    const launch = () => {
      if (state.gameOver || state.mode !== 'playing') return;
      const origin = origins[i % origins.length] || [mech.x, mech.y, mech.z + 18];
      const side = (i % 2 === 0 ? -1 : 1);
      const fanA = aim + side * 0.24;
      projectiles.push({
        type: 'boomerang', friendly: true, isCrit: !!isCrit, dmgKind,
        sdMesh: meshId, sdScale,
        x: origin[0], y: origin[1], z: origin[2],
        vx: Math.cos(fanA) * speed, vy: Math.sin(fanA) * speed, vz: 0,
        homingSpeed: speed, targetRef: target,
        slowPct, slowDur, spin: Math.random() * 6.28,
        damage, age: 0, life: 1.9, trailTimer: 0,
      });
      sfx.playBeam(false);
      addFlashLight(origin[0], origin[1], origin[2], 1.0, 0.35, 0.85, 65, 2.0, 0.12);
    };
    if (i === 0) launch();
    else delayedBlasts.push({ delay: i * 0.07, fn: launch });
  }
}

function firePrimary(opts = null) {
  const isCounter = Boolean(opts?.counter);
  if (!isCounter && mech.reloadTimer > 0) return;
  const isOverdrive = mech.qbOverdriveTimer > 0 && mech.synQbOverdrive > 0;
  const critMult = isOverdrive ? (1.45 + (mech.synQbOverdrive - 1) * 0.20) : 1.0;
  if (!isCounter && !isOverdrive) {
    if (mech.ammo <= 0) { startReload(); return; }
    mech.ammo--;
    if (mech.ammo === 0) startReload();
  }

  const unit = getActiveUnit();
  if (!isCounter) mech.fireCooldown = unit.baseFireCd / mech.mgRateMult;
  mech.recoilR = 1.0;
  mech.shoot1AnimTimer = (unit.beam?.greenCannon || unit.beam?.seedCannon)
    ? Math.max(0.55, Math.min(0.95, (unit.baseFireCd || 0.9) * 0.85))
    : 0.50;
  mech.shootSeq = (mech.shootSeq || 0) + 1;
  mech.muzzleAlt = (mech.muzzleAlt || 0) + 1;
  if(unit.beam){
    mech.beamReady=.85;
    sfx.playBeam(unit.id==='ref_rx78' || unit.id==='guncannon');
  }else if(unit.shotgunPellets){
    sfx.playShotgun();
  }else if(!unit.explosivePrimary){
    sfx.playAutocannon(false);
  }

  const effectiveTarget = isCounter ? (opts.target || state.lockedTarget) : state.lockedTarget;
  let tx = effectiveTarget ? effectiveTarget.x : state.mouseGroundX;
  let ty = effectiveTarget ? effectiveTarget.y : state.mouseGroundY;
  const tz = effectiveTarget ? (effectiveTarget.z + effectiveTarget.height * 0.5) : (state.mouseGroundZ + 4);
  mech.aimYaw = Math.atan2(ty - mech.y, tx - mech.x);
  const muzzles = currentMuzzles();
  const [mx, my, mz] = muzzles[mech.muzzleAlt % muzzles.length];
  // Moderate velocity lead prediction (65%) on locked moving enemies so MG / Bazooka / Shotgun don't whiff fast bosses
  const leadSpeed = unit.explosivePrimary ? 540 : unit.shotgunPellets ? 540 : (unit.beam?.speed ?? 580);
  if (effectiveTarget && effectiveTarget.isEnemy && effectiveTarget.hp > 0) {
    const rawDist = Math.hypot(tx - mx, ty - my);
    const leadT = clamp(rawDist / leadSpeed, 0, 0.40);
    tx += (effectiveTarget.vx || 0) * leadT * 0.65;
    ty += (effectiveTarget.vy || 0) * leadT * 0.65;
  }
  const exactAim = Math.atan2(ty - my, tx - mx) + (unit.beam?0:(Math.random() - 0.5) * 0.036);
  const distXY = Math.max(12, Math.hypot(tx - mx, ty - my));
  const speed = unit.beam?.range ? unit.beam.speed / Math.hypot(1,(tz-mz)/distXY) : unit.beam?.speed ?? 580;
  const vz = unit.beam ? (tz-mz)*speed/distXY : clamp((tz - mz) / Math.max(0.04, distXY / speed), -160, 160);

  if (unit.explosivePrimary) {
    // Bazooka / rocket primary weapon using official SDGO 3D mesh
    sfx.playMetalSlugExplosion(false);
    state.shake = Math.min(9, state.shake + 3.5);
    const rSpd = 540;
    const rVz = clamp((tz - mz) / Math.max(0.05, distXY / rSpd), -150, 150);
    const pm = pickSdProjectileMesh(unit.id, 'slot1', '0435');
    projectiles.push({
      type: 'bazooka_rocket', friendly: true, isCrit: isOverdrive,
      sdMesh: pm.sdMesh, sdScale: pm.sdScale,
      x: mx, y: my, z: mz, vx: Math.cos(exactAim) * rSpd, vy: Math.sin(exactAim) * rSpd, vz: rVz,
      damage: Math.round(unit.baseDmg * mech.mgDmgMult * critMult), age: 0, life: 1.5, smokeTimer: 0,
    });
    addFlashLight(mx, my, mz, 1.0, 0.72, 0.28, 95, 2.5, 0.12);
    return;
  }
  if (unit.railgunPrimary) {
    // High-velocity armor-piercing solid railgun (no big explosion) using official SDGO 2096 slug mesh
    sfx.playAutocannon(true);
    state.shake = Math.min(8, state.shake + 2.4);
    const rSpd = 880;
    const rVz = clamp((tz - mz) / Math.max(0.04, distXY / rSpd), -180, 180);
    const pm = pickSdProjectileMesh(unit.id, 'slot1', '2096');
    const rOrigins = unit.twinPrimary
      ? (muzzles.length === 2
        ? muzzles
        : (() => {
            const perpX = -Math.sin(exactAim), perpY = Math.cos(exactAim);
            return [[mx - perpX * 6, my - perpY * 6, mz], [mx + perpX * 6, my + perpY * 6, mz]];
          })())
      : [[mx, my, mz]];
    for (const [ox, oy, oz] of rOrigins) {
      projectiles.push({
        type: 'asr_slug', railgun: true, friendly: true, dmgKind: 'primary', isCrit: isOverdrive,
        sdMesh: pm.sdMesh, sdScale: Math.max(1.3, pm.sdScale * 0.8),
        x: ox, y: oy, z: oz,
        vx: Math.cos(exactAim) * rSpd, vy: Math.sin(exactAim) * rSpd, vz: rVz,
        damage: Math.round(unit.baseDmg * mech.mgDmgMult * critMult), age: 0, life: 0.85,
        hitIds: new Set(), trailTimer: 0,
      });
      addParticle({
        x: ox, y: oy, z: oz, vx: 0, vy: 0, vz: 0, size: 9.5, sprite: 16,
        rot: exactAim, age: 0, life: 0.055, r: 1.0, g: 0.94, b: 0.72, alpha: 0.95, emissive: true,
      });
      addFlashLight(ox, oy, oz, 1.0, 0.90, 0.62, 52, 1.8, 0.07);
    }
    return;
  }
  if (unit.shotgunPellets) {
    // MS-18E Kampfer: High-Density 10-Pellet Shotgun Spread (+30% range)!
    const pellets = unit.shotgunPellets;
    const life = unit.shotgunShortRange ? 0.41 : 0.62;
    for (let k = 0; k < pellets; k++) {
      const spreadA = exactAim + (k - (pellets - 1) * 0.5) * 0.064 + (Math.random() - 0.5) * 0.025;
      const pSpd = 540 + (Math.random() - 0.5) * 45;
      projectiles.push({
        type: 'bullet', friendly: true, isCrit: isOverdrive,
        x: mx, y: my, z: mz, vx: Math.cos(spreadA) * pSpd, vy: Math.sin(spreadA) * pSpd, vz,
        damage: Math.round(unit.baseDmg * mech.mgDmgMult * critMult), age: 0, life, lit: (k % 2 === 0),
      });
    }
    addFlashLight(mx, my, mz, 1.0, 0.85, 0.42, 95, 2.4, 0.08);
    return;
  }

  if (unit.boomerangPrimary) {
    spawnHomingBoomerangs({
      origins: muzzles,
      count: unit.boomerangCount || 2,
      aim: exactAim,
      speed: 460,
      damage: Math.round(unit.baseDmg * mech.mgDmgMult * critMult),
      meshId: unit.boomerangMesh || '1313',
      sdScale: 2.3,
      slowPct: unit.boomerangSlowPct ?? 0.25,
      slowDur: unit.boomerangSlowDur ?? 3.0,
      dmgKind: 'primary',
      target: effectiveTarget,
      isCrit: isOverdrive,
    });
    return;
  }

  if (unit.primaryBurst > 1 && !unit.beam) {
    const burst = isCounter ? 1 : unit.primaryBurst;
    const tickDt = unit.primaryBurstInterval || 0.08;
    const emitKineticTwinVolley = (bi) => {
      if (state.gameOver || state.mode !== 'playing') return;
      const mNow = currentMuzzles(1);
      const [bMx, bMy, bMz] = mNow[0];
      const aNow = mech.aimYaw + (Math.random() - 0.5) * 0.025;
      const used = unit.twinPrimary
        ? (mNow.length === 2
          ? mNow
          : (() => {
              const perpX = -Math.sin(aNow), perpY = Math.cos(aNow);
              return [[bMx - perpX * 6, bMy - perpY * 6, bMz], [bMx + perpX * 6, bMy + perpY * 6, bMz]];
            })())
        : [[bMx, bMy, bMz]];
      const vzNow = clamp((tz - bMz) / Math.max(0.04, distXY / speed), -160, 160);
      for (const [ox, oy, oz] of used) {
        projectiles.push({
          type: 'bullet', friendly: true, isCrit: isOverdrive,
          x: ox, y: oy, z: oz,
          vx: Math.cos(aNow) * speed, vy: Math.sin(aNow) * speed, vz: vzNow,
          damage: Math.round(unit.baseDmg * mech.mgDmgMult * critMult), age: 0,
          life: 1.25, lit: true,
        });
        addParticle({
          x: ox, y: oy, z: oz, vx: mech.vx * 0.3, vy: mech.vy * 0.3, vz: 0,
          size: 13 + Math.random() * 3, sprite: Math.random() < 0.5 ? 16 : 17, rot: Math.random() * 6.28,
          age: 0, life: 0.055, r: 1, g: 0.96, b: 0.78, alpha: 1, emissive: true,
        });
        addFlashLight(ox, oy, oz, 1.0, 0.76, 0.32, 68, 1.7, 0.06);
      }
      if (bi > 0) sfx.playAutocannon(true);
      const rightA = mech.aimYaw + Math.PI * 0.5 + (Math.random() - 0.5) * 0.4;
      addParticle({
        x: bMx - Math.cos(aNow) * 11, y: bMy - Math.sin(aNow) * 11, z: bMz + 2,
        vx: Math.cos(rightA) * (35 + Math.random() * 24) + mech.vx * 0.4,
        vy: Math.sin(rightA) * (35 + Math.random() * 24) + mech.vy * 0.4,
        vz: 40 + Math.random() * 25, gravity: 215, bounce: 0.5,
        size: 3.8, scaleY: 0.5, sprite: 18, rotSpeed: 16, age: 0, life: 0.72, r: 1.0, g: 0.85, b: 0.35, alpha: 1,
      });
    };
    emitKineticTwinVolley(0);
    for (let bi = 1; bi < burst; bi++) {
      delayedBlasts.push({ delay: bi * tickDt, fn: () => emitKineticTwinVolley(bi) });
    }
    return;
  }

  if (unit.missilePrimary) {
    const cnt = unit.missilePrimaryCount || 1;
    const target = effectiveTarget;
    const sdMesh = unit.missilePrimaryMesh || '1312';
    const pm = pickSdProjectileMesh(unit.id, 'slot1', sdMesh);
    for (let k = 0; k < cnt; k++) {
      const mIdx = ((mech.primaryMuzzleIdx || 0) + k) % muzzles.length;
      const [ox, oy, oz] = muzzles[mIdx] || [mx, my, mz];
      const fan = cnt > 1 ? ((k - (cnt - 1) * 0.5) * 0.24) : 0;
      const initA = exactAim + fan;
      projectiles.push({
        type: 'missile', friendly: true, dmgKind: 'primary', isCrit: isOverdrive,
        sdMesh: unit.missilePrimaryMesh || pm.sdMesh, sdScale: pm.sdScale,
        x: ox, y: oy, z: oz,
        vx: Math.cos(initA) * 165, vy: Math.sin(initA) * 165, vz: 68 + k * 14,
        targetRef: target, tx, ty, tz,
        damage: Math.round(unit.baseDmg * mech.mgDmgMult * critMult), age: 0, life: 2.2, smokeTimer: 0,
      });
    }
    mech.primaryMuzzleIdx = ((mech.primaryMuzzleIdx || 0) + cnt) % muzzles.length;
    sfx.playMissileLaunch();
    addFlashLight(mx, my, mz, 1.0, 0.72, 0.28, 72, 2.0, 0.10);
    return;
  }

  const rigBc = heroModels[unit.id]?.inspection?.beamColors?.slot1;
  const effBeam = unit.beam && rigBc && !unit.beam.color ? { ...unit.beam, color: rigBc } : unit.beam;
  const usedOrigins = unit.twinPrimary
    ? (muzzles.length === 2
      ? muzzles
      : (() => {
          const perpX = -Math.sin(exactAim), perpY = Math.cos(exactAim);
          return [[mx - perpX * 6, my - perpY * 6, mz], [mx + perpX * 6, my + perpY * 6, mz]];
        })())
    : [[mx, my, mz]];
  for (const [ox, oy, oz] of usedOrigins) {
    if (effBeam?.seedCannon) {
      const extSpd = Math.max(2400, (effBeam.speed || 1020) * 2.4);
      const extVz = clamp((tz - oz) * extSpd / distXY, -360, 360);
      const holdDur = effBeam.holdDur ?? 0.30;
      const bRange = effBeam.range || 580;
      projectiles.push({
        type: 'bullet',
        beam: { ...effBeam, holdDur, speed: extSpd, range: bRange, length: bRange },
        piercing: true, hitIds: new Set(), seedPhase: Math.random() * 10,
        ox, oy, oz,
        friendly: true, isCrit: isOverdrive,
        x: ox, y: oy, z: oz,
        vx: Math.cos(exactAim) * extSpd, vy: Math.sin(exactAim) * extSpd, vz: extVz,
        damage: Math.round(unit.baseDmg * mech.mgDmgMult * critMult), age: 0,
        life: bRange / extSpd + holdDur,
        lit: true,
      });
    } else if (effBeam?.greenCannon) {
      const extSpd = Math.max(2400, (effBeam.speed || 1120) * 2.2);
      const extVz = clamp((tz - oz) * extSpd / distXY, -340, 340);
      const holdDur = effBeam.holdDur ?? 0.26;
      const bRange = effBeam.range || 600;
      projectiles.push({
        type: 'bullet',
        beam: { ...effBeam, holdDur, speed: extSpd, range: bRange, length: bRange, greenCannon: true },
        piercing: true, hitIds: new Set(), seedPhase: Math.random() * 10,
        ox, oy, oz,
        friendly: true, isCrit: isOverdrive,
        x: ox, y: oy, z: oz,
        vx: Math.cos(exactAim) * extSpd, vy: Math.sin(exactAim) * extSpd, vz: extVz,
        damage: Math.round(unit.baseDmg * mech.mgDmgMult * critMult), age: 0,
        life: bRange / extSpd + holdDur,
        lit: true,
      });
    } else {
      projectiles.push({
        type: 'bullet', beam: effBeam, friendly: true, isCrit: isOverdrive,
        x: ox, y: oy, z: oz,
        vx: Math.cos(exactAim) * speed, vy: Math.sin(exactAim) * speed, vz,
        damage: Math.round(unit.baseDmg * mech.mgDmgMult * critMult), age: 0,
        life: effBeam?.range ? (effBeam.range + effBeam.length) / effBeam.speed : 1.25,
        lit: unit.twinPrimary ? true : (mech.ammo % 2 === 0),
      });
    }
  }

  if (unit.beam) {
    const bc = unit.beam.color || [1, 0.24, 0.57];
    for (const [ox, oy, oz] of usedOrigins) {
      addFlashLight(ox, oy, oz, bc[0], bc[1], bc[2], Math.min(95, unit.beam.length + 25), 2.2, 0.12);
      addParticle({
        x: ox, y: oy, z: oz, vx: 0, vy: 0, vz: 0, size: unit.beam.width * 6, sprite: 16,
        rot: exactAim, age: 0, life: 0.065, r: bc[0], g: bc[1], b: bc[2], alpha: 1, emissive: true,
      });
    }
    return;
  }
  addParticle({
    x: mx, y: my, z: mz, vx: mech.vx * 0.3, vy: mech.vy * 0.3, vz: 0,
    size: 14 + Math.random() * 4, sprite: Math.random() < 0.5 ? 16 : 17, rot: Math.random() * 6.28,
    age: 0, life: 0.055, r: 1, g: 0.96, b: 0.78, alpha: 1, emissive: true,
  });
  addFlashLight(mx, my, mz, 1.0, 0.76, 0.32, 74, 1.8, 0.06);

  const rightA = mech.aimYaw + Math.PI * 0.5 + (Math.random() - 0.5) * 0.4;
  addParticle({
    x: mx - Math.cos(exactAim) * 11, y: my - Math.sin(exactAim) * 11, z: mz + 2,
    vx: Math.cos(rightA) * (35 + Math.random() * 24) + mech.vx * 0.4,
    vy: Math.sin(rightA) * (35 + Math.random() * 24) + mech.vy * 0.4,
    vz: 40 + Math.random() * 25, gravity: 215, bounce: 0.5,
    size: 3.8, scaleY: 0.5, sprite: 18, rotSpeed: 16, age: 0, life: 0.72, r: 1.0, g: 0.85, b: 0.35, alpha: 1,
  });
}

function triggerAutoSubBurst() {
  if (state.paused || mech.vulcanBurstTimer > 0 || mech.missileCooldown > 0) return;
  const u = getActiveUnit();
  mech.vulcanBurstTimer = 3.5;
  mech.missileMaxCd = 2.5 * mech.missileCdMult;
  if (u.vulcan) fireVulcan();
  else if (u.tripleGunSub) fireGoufTripleGun();
}

let lastInterceptTextTime = -99;

function getHeadVulcanMuzzles(ent, aimYaw, unitId, isPlayer = false) {
  if (isPlayer) {
    const head = heroModels[unitId]?.inspection && combatPose(heroModels, unitId, playerMotion()).joints?.head;
    if (head && head.p && head.r) {
      const offL = transformVec3(head.r, -1.85, 1.8, 2.2);
      const offR = transformVec3(head.r,  1.85, 1.8, 2.2);
      const lx = head.p[0] + offL.x, ly = head.p[1] + offL.y, lz = head.p[2] + offL.z;
      const rx = head.p[0] + offR.x, ry = head.p[1] + offR.y, rz = head.p[2] + offR.z;
      if (Number.isFinite(lx) && Number.isFinite(ly) && Number.isFinite(lz) && Number.isFinite(rx) && Number.isFinite(ry) && Number.isFinite(rz)) {
        return [[lx, ly, lz], [rx, ry, rz]];
      }
    }
  }
  const perpX = -Math.sin(aimYaw), perpY = Math.cos(aimYaw);
  const fwd = 5.5, lat = 3.4;
  const hz = (ent.z || 0) + (ent.height ? Math.min(26, ent.height * 0.78) : 23.5);
  const cx = ent.x + Math.cos(aimYaw) * fwd;
  const cy = ent.y + Math.sin(aimYaw) * fwd;
  return [
    [cx + perpX * lat, cy + perpY * lat, hz],
    [cx - perpX * lat, cy - perpY * lat, hz],
  ];
}

function findIncomingMissileForCiws(x, y, maxDist = 240) {
  let best = null;
  let bestD = maxDist;
  for (let k = 0; k < projectiles.length; k++) {
    const ep = projectiles[k];
    if (!ep.friendly && ep.type === 'missile' && ep.life > 0 && !ep.intercepted) {
      const md = Math.hypot(ep.x - x, ep.y - y);
      if (md < bestD) { bestD = md; best = ep; }
    }
  }
  return best;
}

function interceptEnemyMissile(ep, hitX, hitY, hitZ) {
  if (!ep || ep.intercepted) return;
  ep.intercepted = true;
  ep.life = 0;
  addFlashLight(hitX, hitY, hitZ, 1.0, 0.85, 0.35, 38, 1.5, 0.08);
  addParticle({
    x: hitX, y: hitY, z: hitZ, vx: 0, vy: 0, vz: 6,
    size: 11, growRate: 14, sprite: 8, animStart: 8, animFrames: 8,
    age: 0, life: 0.28, r: 1.0, g: 0.88, b: 0.52, alpha: 0.9,
  });
  for (let si = 0; si < 6; si++) {
    const sa = Math.random() * Math.PI * 2;
    const sp = 35 + Math.random() * 55;
    addParticle({
      x: hitX, y: hitY, z: hitZ,
      vx: Math.cos(sa) * sp, vy: Math.sin(sa) * sp, vz: 18 + Math.random() * 38,
      gravity: 160, size: 3.4 + Math.random() * 1.4, scaleY: 0.65,
      sprite: 18, rot: sa, age: 0, life: 0.22 + Math.random() * 0.14,
      r: 1.0, g: 0.86, b: 0.28, alpha: 1, emissive: true,
    });
  }
  if (state.time - lastInterceptTextTime >= 0.45) {
    lastInterceptTextTime = state.time;
    addFloatingText(hitX, hitY, hitZ + 8, 'INTERCEPT', '#fde047', 0.78, 0.55);
  }
}

function fireVulcan() {
  if (mech.vulcanCooldown > 0) return;
  mech.vulcanCooldown = 0.075;
  const muzzles = getHeadVulcanMuzzles(mech, mech.aimYaw, state.unitId, true);
  const cx = (muzzles[0][0] + muzzles[1][0]) * 0.5;
  const cy = (muzzles[0][1] + muzzles[1][1]) * 0.5;

  // Canon Head-Vulcan CIWS: auto-intercept incoming enemy missiles within 240 units!
  const interceptProj = findIncomingMissileForCiws(cx, cy, 240);
  if (interceptProj) {
    const distM = Math.hypot(interceptProj.x - cx, interceptProj.y - cy);
    for (const [ox, oy, oz] of muzzles) {
      const dx = interceptProj.x - ox, dy = interceptProj.y - oy, dz = interceptProj.z - oz;
      const inv = 620 / Math.max(1, Math.hypot(dx, dy, dz));
      const yaw = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.02;
      const flat = Math.hypot(dx, dy) * inv;
      projectiles.push({
        type: 'bullet', friendly: true, vulcan: true, dmgKind: 'sub', x: ox, y: oy, z: oz,
        vx: flat * Math.cos(yaw), vy: flat * Math.sin(yaw), vz: dz * inv,
        damage: Math.round(10 * mech.specialDmgMult), age: 0, life: 0.5,
      });
      addParticle({ x: ox, y: oy, z: oz, vx: 0, vy: 0, vz: 0, size: 5.2, sprite: 16, rot: yaw, age: 0, life: 0.04, r: 1.0, g: 0.94, b: 0.22, alpha: 1, emissive: true });
    }
    if (distM < 95) interceptEnemyMissile(interceptProj, interceptProj.x, interceptProj.y, interceptProj.z);
    addFlashLight(cx, cy, muzzles[0][2], 1.0, 0.90, 0.14, 24, 0.75, 0.045);
    sfx.playAutocannon(true);
    return;
  }

  const target = (state.lockedTarget && state.lockedTarget.hp > 0) ? state.lockedTarget : null;
  let tx = target ? target.x : state.mouseGroundX;
  let ty = target ? target.y : state.mouseGroundY;
  const tz = target ? (target.z + target.height * 0.5) : (state.mouseGroundZ + 4);
  if (target && target.isEnemy) {
    const leadT = clamp(Math.hypot(tx - cx, ty - cy) / 620, 0, 0.35);
    tx += (target.vx || 0) * leadT * 0.65;
    ty += (target.vy || 0) * leadT * 0.65;
  }
  for (const [ox, oy, oz] of muzzles) {
    const dx = tx - ox, dy = ty - oy, dz = tz - oz;
    const yaw = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.036;
    const speed = 620 / Math.max(1, Math.hypot(dx, dy, dz));
    const flat = Math.hypot(dx, dy) * speed;
    projectiles.push({
      type: 'bullet', friendly: true, vulcan: true, dmgKind: 'sub', x: ox, y: oy, z: oz,
      vx: flat * Math.cos(yaw), vy: flat * Math.sin(yaw), vz: dz * speed,
      damage: Math.round(10 * mech.specialDmgMult), age: 0, life: 0.78,
    });
    addParticle({ x: ox, y: oy, z: oz, vx: 0, vy: 0, vz: 0, size: 5.2, sprite: 16, rot: yaw, age: 0, life: 0.04, r: 1.0, g: 0.94, b: 0.22, alpha: 1, emissive: true });
  }
  addFlashLight(cx, cy, muzzles[0][2], 1.0, 0.90, 0.14, 24, 0.75, 0.045);
  sfx.playAutocannon(true);
}

function fireBuiltinVulcanTick(unit) {
  if (mech.vulcanCooldown > 0) return;
  const b3 = unit?.builtin3;
  if (!b3 || b3.weapon !== 'vulcan') return;
  mech.vulcanCooldown = b3.burstInterval || 0.082;
  const vSpd = b3.speed || 680;
  const muzzles = b3.headTwin
    ? getHeadVulcanMuzzles(mech, mech.aimYaw, unit.id, true)
    : [currentMuzzles(3)[0]];
  const cx = muzzles.reduce((a, m) => a + m[0], 0) / muzzles.length;
  const cy = muzzles.reduce((a, m) => a + m[1], 0) / muzzles.length;
  const cz = muzzles.reduce((a, m) => a + m[2], 0) / muzzles.length;

  // Priority 1: CIWS auto-intercept incoming enemy homing missiles!
  const interceptProj = findIncomingMissileForCiws(mech.x, mech.y, 245);
  let tx, ty, tz;
  if (interceptProj) {
    const md = Math.hypot(interceptProj.x - mech.x, interceptProj.y - mech.y);
    const leadT = clamp(md / vSpd, 0, 0.28);
    tx = interceptProj.x + (interceptProj.vx || 0) * leadT * 0.55;
    ty = interceptProj.y + (interceptProj.vy || 0) * leadT * 0.55;
    tz = interceptProj.z + (interceptProj.vz || 0) * leadT * 0.35;
    if (md < 95) interceptEnemyMissile(interceptProj, interceptProj.x, interceptProj.y, interceptProj.z);
  } else {
    const target = (state.lockedTarget && state.lockedTarget.hp > 0) ? state.lockedTarget : null;
    tx = target ? target.x : state.mouseGroundX;
    ty = target ? target.y : state.mouseGroundY;
    tz = target ? (target.z + target.height * 0.48) : (state.mouseGroundZ + 6);
    if (target && target.isEnemy) {
      const leadT = clamp(Math.hypot(tx - cx, ty - cy) / vSpd, 0, 0.35);
      tx += (target.vx || 0) * leadT * 0.7;
      ty += (target.vy || 0) * leadT * 0.7;
    }
  }
  const dmg = Math.round((b3.dmg || 14) * mech.specialDmgMult);
  const spread = b3.headTwin ? 0.032 : 0.048;
  for (let mi = 0; mi < muzzles.length; mi++) {
    const [ox, oy, oz] = muzzles[mi];
    const dx = tx - ox, dy = ty - oy, dz = tz - oz;
    const yaw = Math.atan2(dy, dx) + (Math.random() - 0.5) * spread;
    const inv = vSpd / Math.max(1, Math.hypot(dx, dy, dz));
    const flat = Math.hypot(dx, dy) * inv;
    projectiles.push({
      type: 'bullet', vulcan: true, friendly: true, dmgKind: 'heavy',
      x: ox, y: oy, z: oz,
      vx: flat * Math.cos(yaw), vy: flat * Math.sin(yaw), vz: clamp(dz * inv, -220, 220),
      damage: dmg, age: 0, life: 0.72, lit: (mi === 0),
    });
    addParticle({
      x: ox, y: oy, z: oz, vx: 0, vy: 0, vz: 0, size: 5.0, sprite: 16,
      rot: yaw, age: 0, life: 0.04, r: 1.0, g: 0.92, b: 0.35, alpha: 1, emissive: true,
    });
  }
  addFlashLight(cx, cy, cz, 1.0, 0.90, 0.16, 22, 0.65, 0.04);
  sfx.playAutocannon(true);
}

function fireGoufTripleGun() {
  if (mech.vulcanCooldown > 0) return;
  mech.vulcanCooldown = 0.27;
  // MS-07B-3 Gouf Custom Canon Left-Forearm 3-Barrel 35mm Machine Gun (3 parallel high-velocity shells!)
  const perpA = mech.aimYaw + Math.PI * 0.5;
  const ox = mech.x + Math.cos(mech.aimYaw) * 14 - Math.cos(perpA) * 9;
  const oy = mech.y + Math.sin(mech.aimYaw) * 14 - Math.sin(perpA) * 9;
  const oz = mech.z + 20;
  const target = (state.lockedTarget && state.lockedTarget.hp > 0) ? state.lockedTarget : null;
  let tx = target ? target.x : state.mouseGroundX;
  let ty = target ? target.y : state.mouseGroundY;
  const tz = target ? (target.z + target.height * 0.5) : (state.mouseGroundZ + 4);
  if (target && target.isEnemy) {
    const leadT = clamp(Math.hypot(tx - ox, ty - oy) / 560, 0, 0.35);
    tx += (target.vx || 0) * leadT * 0.65;
    ty += (target.vy || 0) * leadT * 0.65;
  }
  const baseYaw = Math.atan2(ty - oy, tx - ox);
  const distXY = Math.max(12, Math.hypot(tx - ox, ty - oy));
  const spd = 560;
  const vz = clamp((tz - oz) / Math.max(0.04, distXY / spd), -150, 150);
  const dmg = Math.round(12 * mech.specialDmgMult);
  for (let b = -1; b <= 1; b++) {
    const yaw = baseYaw + b * 0.022 + (Math.random() - 0.5) * 0.012;
    const lx = ox + Math.cos(perpA) * (b * 2.4);
    const ly = oy + Math.sin(perpA) * (b * 2.4);
    projectiles.push({
      type: 'bullet', friendly: true, vulcan: true, dmgKind: 'sub',
      x: lx, y: ly, z: oz + (b === 0 ? 1.5 : -0.5),
      vx: Math.cos(yaw) * spd, vy: Math.sin(yaw) * spd, vz,
      damage: dmg, age: 0, life: 0.78,
    });
  }
  addParticle({ x: ox, y: oy, z: oz, vx: 0, vy: 0, vz: 0, size: 14, sprite: 16, rot: baseYaw, age: 0, life: 0.06, r: 1.0, g: 0.78, b: 0.20, alpha: 1, emissive: true });
  addFlashLight(ox, oy, oz, 1.0, 0.76, 0.18, 54, 1.5, 0.055);
  sfx.playAutocannon(true);
}

function fireScatteringBeam() {
  if (state.paused || mech.missileCooldown > 0) return;
  mech.missileMaxCd = 6.0 * mech.missileCdMult;
  mech.missileCooldown = mech.missileMaxCd;

  const range = MELEE_DASH_MAX_DIST * mech.speedMult + 35 * mech.axeRangeMult + 18;
  const halfCone = (65 * Math.PI) / 180; // 130-degree forward fan cone
  const ox = mech.x + Math.cos(mech.aimYaw) * 10;
  const oy = mech.y + Math.sin(mech.aimYaw) * 10;
  const oz = mech.z + 24;

  sfx.playBeam(true);
  state.shake = Math.min(8, state.shake + 3.2);
  addFlashLight(ox, oy, oz, 1.0, 0.94, 0.45, 165, 4.0, 0.28);
  addWindShockwave(ox, oy, 110, 1.5, 260);

  // Golden 130° Scattering Beam Flash Rays VFX
  for (let i = 0; i < 22; i++) {
    const u = i / 21;
    const ang = mech.aimYaw + (u - 0.5) * (halfCone * 2);
    const spd = 290 + (i % 3) * 55;
    addParticle({
      x: ox, y: oy, z: oz + (Math.random() - 0.5) * 4,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, vz: (Math.random() - 0.5) * 24,
      drag: 1.6, size: 12 + (i % 2) * 4, growRate: 16, sprite: 16, rot: ang,
      age: 0, life: clamp(range / spd, 0.22, 0.40),
      r: 1.0, g: 0.95, b: 0.48, alpha: 0.96, emissive: true,
    });
  }

  for (const t of destructibles) {
    if (!t.isEnemy || t.hp <= 0) continue;
    const dx = t.x - mech.x, dy = t.y - mech.y;
    const d = Math.hypot(dx, dy) - (t.radius || 0);
    if (d <= range) {
      const angDiff = Math.abs(wrapAngle(Math.atan2(dy, dx) - mech.aimYaw));
      if (angDiff <= halfCone) {
        damageTarget(t, Math.round(75 * mech.specialDmgMult), t.x, t.y, (t.z || 0) + 18, 0, 0, 'sub');
        if (t.hp > 0) applyParalysis(t, false, 2.0);
      }
    }
  }
}

function fireSturmFaust() {
  if (state.paused || mech.missileCooldown > 0) return;
  mech.missileMaxCd = BASE_MISSILE_CD * mech.missileCdMult;
  mech.missileCooldown = mech.missileMaxCd;

  const target = state.lockedTarget;
  const aimX = target ? target.x : state.mouseGroundX;
  const aimY = target ? target.y : state.mouseGroundY;
  const aimZ = target ? (target.z + target.height * 0.48) : (state.mouseGroundZ + 6);
  state.missileMarkers.push({ x: aimX, y: aimY, z: aimZ, targetRef: target, life: 0.9, maxLife: 0.9 });

  for (let i = 0; i < 2; i++) {
    delayedBlasts.push({
      delay: i * 0.085,
      fn: () => {
        if (state.gameOver || state.mode !== 'playing') return;
        sfx.playMissileLaunch();
        const side = i === 0 ? 1 : -1;
        const perpA = mech.aimYaw + Math.PI * 0.5;
        const lx = mech.x + Math.cos(mech.aimYaw) * 14 + Math.cos(perpA) * 6.5 * side;
        const ly = mech.y + Math.sin(mech.aimYaw) * 14 + Math.sin(perpA) * 6.5 * side;
        const lz = mech.z + 21;
        let tx = (target && target.hp > 0) ? target.x : aimX;
        let ty = (target && target.hp > 0) ? target.y : aimY;
        const tz = (target && target.hp > 0) ? (target.z + target.height * 0.48) : aimZ;
        const rSpd = 490;
        if (target && target.isEnemy && target.hp > 0) {
          const leadT = clamp(Math.hypot(tx - lx, ty - ly) / rSpd, 0, 0.4);
          tx += (target.vx || 0) * leadT * 0.85;
          ty += (target.vy || 0) * leadT * 0.85;
        }
        const a = Math.atan2(ty - ly, tx - lx) + side * 0.025;
        const dXY = Math.max(12, Math.hypot(tx - lx, ty - ly));
        const vz = clamp((tz - lz) / Math.max(0.05, dXY / rSpd), -160, 160);
        projectiles.push({
          type: 'bazooka_rocket', friendly: true, dmgKind: 'sub',
          x: lx, y: ly, z: lz, vx: Math.cos(a) * rSpd, vy: Math.sin(a) * rSpd, vz,
          damage: Math.round(205 * mech.specialDmgMult), age: 0, life: 1.5, smokeTimer: 0,
        });
        addFlashLight(lx, ly, lz, 1.0, 0.72, 0.30, 85, 2.2, 0.12);
        addParticle({
          x: lx, y: ly, z: lz, vx: -Math.cos(a) * 26, vy: -Math.sin(a) * 26, vz: 14,
          size: 13, growRate: 12, sprite: 22, age: 0, life: 0.28, r: 1, g: 0.92, b: 0.82, alpha: 0.95,
        });
      },
    });
  }
}

function fireMissilePods() {
  if(getActiveUnit().vulcan) return;
  if (state.paused || mech.missileCooldown > 0) return;
  mech.missileMaxCd = BASE_MISSILE_CD * mech.missileCdMult;
  mech.missileCooldown = mech.missileMaxCd;

  const target = state.lockedTarget;
  const aimX = target ? target.x : state.mouseGroundX;
  const aimY = target ? target.y : state.mouseGroundY;
  const aimZ = target ? (target.z + target.height * 0.45) : state.mouseGroundZ;
  const count = mech.missileCount;
  if(state.faction==='efsf')mech.salvoTime=.48+count*.048;

  state.missileMarkers.push({ x: aimX, y: aimY, z: aimZ, targetRef: target, life: 1.1, maxLife: 1.1 });

  for (let i = 0; i < count; i++) {
    delayedBlasts.push({
      delay: i * 0.048,
      fn: () => {
        if (state.gameOver || state.mode !== 'playing') return;
        sfx.playMissileLaunch();
        const side = (i % 2 === 0) ? 1 : -1;
        const sideAngle = mech.legYaw + Math.PI * 0.5 * side;
        let launchX = mech.x + Math.cos(sideAngle) * 10 + Math.cos(mech.aimYaw) * 4;
        let launchY = mech.y + Math.sin(sideAngle) * 10 + Math.sin(mech.aimYaw) * 4;
        let launchZ = state.faction === 'zeon' ? (mech.z + 7 + (i % 3) * 2) : (mech.z + 24 + (i % 2) * 3);
        const uid = state.unitId;
        if (uid === 'char' && heroModels.char?.inspection) {
          const { joints } = combatPose(heroModels, 'char', playerMotion());
          if (joints.shoulderR) {
            const tx = [-8.2, -6.2, -4.2, -2.2, -0.2][i % 5];
            const { p, r } = joints.shoulderR;
            const off = transformVec3(r, tx, 1.9, 5.3);
            launchX = p[0] + off.x; launchY = p[1] + off.y; launchZ = p[2] + off.z;
          }
        } else if (state.faction==='efsf' && heroModels[uid]?.inspection) {
          const { equipment } = pose(uid, heroModels[uid].inspection.bones, playerMotion(true));
          if (equipment.supplyLauncher) {
            const tube = [[2.67,3.83],[2.66,5.77],[.92,7.51],[-1.02,7.51],[-2.77,5.76],[-2.77,3.81]][i%6];
            const { p, r } = equipment.supplyLauncher;
            const off = transformVec3(r, tube[0], 4.3, tube[1]);
            launchX = p[0] + off.x; launchY = p[1] + off.y; launchZ = p[2] + off.z;
          }
        }
        const fan = (i - (count - 1) * 0.5) * 0.26;
        const initA = mech.aimYaw + fan;
        const tightScatter = target ? 3 : 7;

        projectiles.push({
          type: 'missile', friendly: true, dmgKind: 'sub',
          x: launchX, y: launchY, z: launchZ,
          vx: Math.cos(initA) * 125, vy: Math.sin(initA) * 125, vz: 95 + (i % 3) * 16,
          targetRef: target, tx: aimX + (Math.random() - 0.5) * tightScatter,
          ty: aimY + (Math.random() - 0.5) * tightScatter, tz: aimZ + 2,
          damage: Math.round(75 * mech.specialDmgMult), age: 0, life: 2.2, smokeTimer: 0,
        });
        addParticle({
          x: launchX, y: launchY, z: launchZ,
          vx: -Math.cos(mech.aimYaw) * 22, vy: -Math.sin(mech.aimYaw) * 22, vz: 18,
          size: 12, growRate: 12, sprite: 22, age: 0, life: 0.26, r: 1, g: 0.92, b: 0.8, alpha: 0.95,
        });
      },
    });
  }
}

function fireBeamFangRush() {
  const unit = getActiveUnit();
  const b3 = unit.builtin3;
  if (state.paused || !b3 || b3.weapon !== 'rush') return;
  if (mech.rushCooldown > 0 || mech.rushTimer > 0 || mech.hitstunTimer > 0 || mech.paralysisTimer > 0) return;
  const tx = state.lockedTarget ? state.lockedTarget.x : state.mouseGroundX;
  const ty = state.lockedTarget ? state.lockedTarget.y : state.mouseGroundY;
  const aim = Math.atan2(ty - mech.y, tx - mech.x);
  mech.aimYaw = aim;
  mech.legYaw = aim;
  mech.rushDirX = Math.cos(aim);
  mech.rushDirY = Math.sin(aim);
  mech.rushTimer = b3.duration || 0.24;
  mech.rushMaxCd = Math.max(1.8, (b3.cd || 5.0) * mech.missileCdMult);
  mech.rushCooldown = mech.rushMaxCd;
  mech.rushTickTimer = 0;
  mech.rushHitSet = new Set();
  mech.axeSwingTime = 0;
  mech.meleeDashTimer = 0;
  mech.invulnTimer = Math.max(mech.invulnTimer, (b3.duration || 0.24) + 0.08);
  sfx.playPlasmaBlade();
  addWindShockwave(mech.x, mech.y, 110, 1.8, 320);
  addFlashLight(mech.x, mech.y, mech.z + 18, 0.92, 0.96, 1.0, 115, 2.8, 0.16);
}

function fireFunnelSystem(specOverride = null) {
  const unit = getActiveUnit();
  const isW4 = specOverride && specOverride === unit.builtin4;
  const bF = specOverride || (unit.builtin4?.weapon === 'funnel' ? unit.builtin4 : unit.builtin3);
  if (state.paused || !bF || bF.weapon !== 'funnel') return;
  if (mech.funnelActiveTimer > 0 || activeFunnels.length > 0 || mech.funnelCooldown > 0) return;
  if (mech.hitstunTimer > 0 || mech.paralysisTimer > 0) return;
  const dur = bF.duration || 10.0;
  const count = bF.count || 8;
  mech.funnelActiveTimer = dur;
  mech.funnelMaxCd = Math.max(4.0, (bF.cd || 12.0) * mech.missileCdMult);
  if (isW4) mech.shoot4AnimTimer = 0.55;
  else mech.shoot3AnimTimer = 0.55;
  mech.shootSeq = (mech.shootSeq || 0) + 1;
  activeFunnels = [];
  const fMeshes = ['2098', '2099', '2098', '2099', '2098', '2099', '2099', '2099'];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
    const dist = 95 + Math.random() * 130;
    const gx = clamp(mech.x + Math.cos(a) * dist, 210, WORLD_W - 210);
    const gy = clamp(mech.y + Math.sin(a) * dist, 210, WORLD_H - 210);
    activeFunnels.push({
      mesh: fMeshes[i % fMeshes.length],
      x: mech.x, y: mech.y, z: mech.z + 24,
      vx: Math.cos(a) * 180, vy: Math.sin(a) * 180, vz: 30,
      goalX: gx, goalY: gy, goalZ: 24 + Math.random() * 20,
      yaw: a, pitch: 0,
      phase: 'active',
      retargetTimer: 1.6 + Math.random() * 1.4,
      fireCd: 0.35 + Math.random() * 0.55,
      recallAge: 0,
      dmg: bF.dmg || 38,
      beamColor: bF.beamColor || [0.24, 1.0, 0.50],
    });
  }
  sfx.playBeam(false);
  addFlashLight(mech.x, mech.y, mech.z + 26, 0.32, 1.0, 0.56, 125, 2.8, 0.22);
  addWindShockwave(mech.x, mech.y, 96, 1.3, 240);
}

function fireWeapon4() {
  const unit = getActiveUnit();
  const b4 = unit.builtin4;
  if (state.paused || !b4 || mech.hitstunTimer > 0 || mech.paralysisTimer > 0) return;

  if (b4.weapon === 'funnel') {
    if (activeFunnels.length > 0 || mech.funnelActiveTimer > 0 || mech.funnelCooldown > 0.01) {
      state.waveBannerTimer = 1.1;
      state.waveBannerText = `${b4.short} CD ${(activeFunnels.length > 0 ? mech.funnelActiveTimer : mech.funnelCooldown).toFixed(1)}s`;
      return;
    }
    fireFunnelSystem(b4);
    return;
  }

  if (b4.weapon === 'fatum') {
    if (activeFatum || mech.fatumCooldown > 0.01) {
      state.waveBannerTimer = 1.1;
      state.waveBannerText = `${b4.short} CD ${(activeFatum ? mech.fatumActiveTimer : mech.fatumCooldown).toFixed(1)}s`;
      return;
    }
    const tx = state.lockedTarget ? state.lockedTarget.x : state.mouseGroundX;
    const ty = state.lockedTarget ? state.lockedTarget.y : state.mouseGroundY;
    const ang = Math.atan2(ty - mech.y, tx - mech.x);
    mech.aimYaw = ang;
    mech.shoot4AnimTimer = 0.52;
    mech.shootSeq = (mech.shootSeq || 0) + 1;
    const pb = getActivePlayableBounds();
    const rushDist = b4.rushDist || 165;
    const endX = clamp(mech.x + Math.cos(ang) * rushDist, pb.minX + 20, pb.maxX - 20);
    const endY = clamp(mech.y + Math.sin(ang) * rushDist, pb.minY + 20, pb.maxY - 20);
    mech.fatumActiveTimer = b4.duration || 6.0;
    mech.fatumMaxCd = Math.max(4.5, (b4.cd || 10.5) * mech.missileCdMult);
    activeFatum = {
      phase: 'launch',
      x: mech.x, y: mech.y, z: mech.z + 18,
      startX: mech.x, startY: mech.y,
      endX, endY,
      yaw: ang, pitch: 0,
      launchT: 0, launchDur: 0.30,
      goalX: endX, goalY: endY, goalZ: mech.z + 24,
      retargetTimer: 0.35, fireCd: 0.25, recallAge: 0,
      hitSet: new Set(),
      b4,
    };
    sfx.playQuickBoost();
    sfx.playPlasmaBlade();
    addWindShockwave(mech.x, mech.y, 118, 1.9, 320);
    addFlashLight(mech.x, mech.y, mech.z + 20, 0.95, 0.42, 0.65, 120, 2.8, 0.18);
    return;
  }

  if (mech.w4Ammo <= 0 || mech.w4ReloadTimer > 0) {
    state.waveBannerTimer = 1.1;
    state.waveBannerText = `${b4.short} CD ${mech.w4ReloadTimer.toFixed(1)}s`;
    return;
  }

  let tx = state.lockedTarget ? state.lockedTarget.x : state.mouseGroundX;
  let ty = state.lockedTarget ? state.lockedTarget.y : state.mouseGroundY;
  const tz = state.lockedTarget ? (state.lockedTarget.z + state.lockedTarget.height * 0.48) : (state.mouseGroundZ + 6);
  const aim = Math.atan2(ty - mech.y, tx - mech.x);
  mech.aimYaw = aim;
  mech.shoot4AnimTimer = (unit.id === 'O15019' || unit.id === 'O15110') ? 0.92 : 0.72;
  mech.shootSeq = (mech.shootSeq || 0) + 1;
  mech.w4Ammo--;
  if (mech.w4Ammo <= 0) {
    mech.w4ReloadTimer = Math.max(2.5, (b4.cd || 6.8) * mech.missileCdMult);
  }
  mech.recoilR = 1.45;
  state.shake = Math.min(11, state.shake + 6.0);
  mech.vx -= Math.cos(aim) * 62;
  mech.vy -= Math.sin(aim) * 62;
  const muzzles = currentMuzzles(4);
  const [mx, my, mz] = muzzles[0];
  const distXY = Math.max(14, Math.hypot(tx - mx, ty - my));
  const speed = 2500;
  const holdDur = 0.30;
  const bRange = 610;
  const bWidth = b4.beamWidth || 2.4;
  const vz = clamp((tz - mz) / Math.max(0.03, distXY / speed), -340, 340);
  const origins = (b4.twin || muzzles.length >= 2)
    ? (muzzles.length >= 2
      ? [muzzles[0], muzzles[1]]
      : (() => {
          const px = -Math.sin(aim), py = Math.cos(aim);
          return [[mx - px * 9, my - py * 9, mz], [mx + px * 9, my + py * 9, mz]];
        })())
    : [[mx, my, mz]];
  const eachDmg = b4.dmg || 265;
  for (const [ox, oy, oz] of origins) {
    projectiles.push({
      type: 'bullet',
      beam: { width: bWidth, length: bRange, range: bRange, speed, color: b4.beamColor || [1.0, 0.14, 0.22], seedCannon: true, holdDur },
      piercing: true, hitIds: new Set(), seedPhase: Math.random() * 10,
      ox, oy, oz,
      friendly: true, dmgKind: 'heavy',
      x: ox, y: oy, z: oz,
      vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed, vz,
      damage: Math.round(eachDmg * mech.specialDmgMult), age: 0, life: bRange / speed + holdDur,
    });
  }
  sfx.playBeamMagnum();
  addFlashLight(mx, my, mz, 1.0, 0.22, 0.30, 155, 3.8, 0.18);
  addWindShockwave(mx, my, 108, 1.6, 300);
}

function fireSpecialWeapon() {
  const unit = getActiveUnit();
  const b3 = unit.builtin3;
  if (state.paused || !b3) return;
  if (b3.weapon === 'whip') {
    firePlayerHeatRod();
    return;
  }
  if (b3.weapon === 'rush') {
    fireBeamFangRush();
    return;
  }
  if (b3.weapon === 'funnel') {
    fireFunnelSystem();
    return;
  }
  if (b3.weapon === 'salvo5' && activeFunnels.length > 0) {
    state.waveBannerTimer = 1.1;
    state.waveBannerText = '龍騎兵部署中，無法齊射';
    return;
  }
  if (b3.weapon === 'vulcan') {
    if (mech.vulcanBurstTimer > 0 || mech.twinBazReloadTimer > 0) return;
    if (!b3.headTwin) {
      const fireDur = b3.duration || 1.02;
      mech.shoot3AnimTimer = fireDur + 0.30;
      mech.shootSeq = (mech.shootSeq || 0) + 1;
      mech.vulcanBurstTimer = fireDur + 0.14;
      mech.vulcanCooldown = 0.14;
    } else {
      mech.vulcanBurstTimer = b3.duration || 2.8;
      mech.vulcanCooldown = 0;
      fireBuiltinVulcanTick(unit);
    }
    return;
  }
  if (mech.specialCooldown > 0 || !mech.specialWeapon || mech.specialAmmo <= 0) return;
  if (mech.twinBazReloadTimer > 0) return;

  const isBazooka = b3.weapon === 'bazooka';
  const isMissile = b3.weapon === 'missile';
  const projSpeed = isBazooka ? (b3.speed || 470) : (b3.speed || 980);
  let tx = state.lockedTarget ? state.lockedTarget.x : state.mouseGroundX;
  let ty = state.lockedTarget ? state.lockedTarget.y : state.mouseGroundY;
  const tz = state.lockedTarget ? (state.lockedTarget.z + state.lockedTarget.height * 0.48) : (state.mouseGroundZ + 6);
  mech.aimYaw = Math.atan2(ty - mech.y, tx - mech.x);
  mech.shoot3AnimTimer = 0.80;
  mech.shootSeq = (mech.shootSeq || 0) + 1;
  if (unit.w3TransformModel && heroModels[unit.w3TransformModel]?.inspection) {
    addFlashLight(mech.x, mech.y, mech.z + 20, 1.0, 0.45, 0.78, 95, 2.6, 0.16);
    addParticle({ x: mech.x, y: mech.y, z: mech.z + 20, vx: 0, vy: 0, vz: 0, size: 22, growRate: 48, sprite: 20, age: 0, life: 0.18, r: 1.0, g: 0.62, b: 0.90, alpha: 0.82, emissive: true });
  }
  const muzzles = currentMuzzles(3);
  const [mx, my, mz] = muzzles[0];
  if (state.lockedTarget && state.lockedTarget.isEnemy && state.lockedTarget.hp > 0) {
    const rawDist = Math.hypot(tx - mx, ty - my);
    const leadT = clamp(rawDist / projSpeed, 0, 0.45);
    tx += (state.lockedTarget.vx || 0) * leadT * 0.85;
    ty += (state.lockedTarget.vy || 0) * leadT * 0.85;
  }
  const aim = Math.atan2(ty - my, tx - mx);
  mech.aimYaw = aim;
  const distXY = Math.max(14, Math.hypot(tx - mx, ty - my));

  mech.specialAmmo--;
  mech.recoilR = 1.4;
  if ((b3.stealthDur || 0) > 0) {
    mech.stealthTimer = b3.stealthDur;
    mech.stealthMaxDur = b3.stealthDur;
    mech.stealthLastX = mech.x;
    mech.stealthLastY = mech.y;
    addFlashLight(mech.x, mech.y, mech.z + 20, 0.55, 0.88, 1.0, 95, 2.4, 0.22);
    addParticle({
      x: mech.x, y: mech.y, z: mech.z + 18, vx: 0, vy: 0, vz: 6,
      size: 20, growRate: 64, sprite: 20, age: 0, life: 0.28,
      r: 0.52, g: 0.88, b: 1.0, alpha: 0.85, emissive: true,
    });
    addFloatingText(mech.x, mech.y, mech.z + 34, `MIRAGE COLLOID ${b3.stealthDur.toFixed(1)}s`, '#67e8f9', 0.90, 0.90);
    sfx.playQuickBoost();
  }

  if (b3.weapon === 'salvo5') {
    mech.specialCooldown = 0.72;
    mech.shoot3AnimTimer = 0.55;
    const cnt = b3.count || 5;
    const bSpd = 1220;
    const bCol = b3.beamColor || [0.24, 1.0, 0.50];
    for (let si = 0; si < cnt; si++) {
      const [ox, oy, oz] = muzzles[si % muzzles.length] || [mx, my, mz];
      const fan = (si - (cnt - 1) * 0.5) * 0.055;
      const aNow = aim + fan;
      const dXY = Math.max(12, Math.hypot(tx - ox, ty - oy));
      const vzNow = clamp((tz - oz) / Math.max(0.03, dXY / bSpd), -220, 220);
      projectiles.push({
        type: 'bullet',
        beam: { length: 42, range: 480, speed: bSpd, width: 1.15, color: bCol, spray: true },
        friendly: true, dmgKind: 'heavy',
        x: ox, y: oy, z: oz,
        vx: Math.cos(aNow) * bSpd, vy: Math.sin(aNow) * bSpd, vz: vzNow,
        damage: Math.round((b3.dmg || 85) * mech.specialDmgMult),
        age: 0, life: (480 + 42) / bSpd, lit: true,
      });
      addFlashLight(ox, oy, oz, 0.24, 1.0, 0.50, 40, 1.2, 0.07);
    }
    sfx.playBeam(false);
    addWindShockwave(mech.x, mech.y, 92, 1.4, 240);
  } else if (b3.weapon === 'boomerang') {
    mech.specialCooldown = 0.65;
    spawnHomingBoomerangs({
      origins: muzzles,
      count: b3.count || 2,
      aim,
      speed: b3.speed || 460,
      damage: Math.round((b3.dmg || 220) * mech.specialDmgMult),
      meshId: b3.mesh || '2226',
      sdScale: 2.3,
      slowPct: b3.slowPct ?? 0.25,
      slowDur: b3.slowDur ?? 3.0,
      dmgKind: 'heavy',
      target: state.lockedTarget,
    });
  } else if (b3.weapon === 'vulcan') {
    // Handled above via hands-free auto-burst timer (no ammo deduction)
  } else if (isMissile) {
    mech.specialCooldown = 0.75;
    const count = b3.count || 6;
    const target = state.lockedTarget;
    const pm = pickSdProjectileMesh(unit.id, 'slot3', '1312');
    state.missileMarkers.push({ x: tx, y: ty, z: tz, targetRef: target, life: 1.0, maxLife: 1.0 });
    for (let i = 0; i < count; i++) {
      delayedBlasts.push({
        delay: i * 0.045,
        fn: () => {
          if (state.gameOver || state.mode !== 'playing') return;
          sfx.playMissileLaunch();
          const fan = (i - (count - 1) * 0.5) * 0.28;
          const initA = mech.aimYaw + fan;
          const mOrigin = muzzles[i % muzzles.length];
          const lx = mOrigin ? mOrigin[0] : mech.x;
          const ly = mOrigin ? mOrigin[1] : mech.y;
          const lz = mOrigin ? mOrigin[2] : (mech.z + 18);
          projectiles.push({
            type: 'missile', friendly: true, dmgKind: 'heavy',
            sdMesh: pm.sdMesh, sdScale: pm.sdScale,
            x: lx, y: ly, z: lz,
            vx: Math.cos(initA) * 145, vy: Math.sin(initA) * 145, vz: 95 + (i % 3) * 18,
            targetRef: target, tx: tx + (Math.random() - 0.5) * 10, ty: ty + (Math.random() - 0.5) * 10, tz,
            damage: Math.round((b3.dmg || 140) * mech.specialDmgMult), age: 0, life: 2.2, smokeTimer: 0,
          });
        },
      });
    }
  } else if (isBazooka) {
    mech.specialCooldown = b3.twin ? 0.78 : 0.85;
    sfx.playMetalSlugExplosion(false);
    state.shake = Math.min(11, state.shake + 5.2);
    const speed = projSpeed;
    const vz = clamp((tz - mz) / Math.max(0.05, distXY / speed), -150, 150);
    const pm = pickSdProjectileMesh(unit.id, 'slot3', '0435');
    if (b3.twin || muzzles.length === 2) {
      const origins = muzzles.length === 2
        ? muzzles
        : (() => {
            const perpX = -Math.sin(aim), perpY = Math.cos(aim);
            const lat = b3.lat || 9.0;
            return [[mx - perpX * lat, my - perpY * lat, mz + (b3.zOff || 0)], [mx + perpX * lat, my + perpY * lat, mz + (b3.zOff || 0)]];
          })();
      const eachDmg = b3.twin ? (b3.dmg || 190) : Math.round((b3.dmg || 340) * 0.5);
      for (let oi = 0; oi < origins.length; oi++) {
        const [ox, oy, oz] = origins[oi];
        const sAim = aim + (oi === 0 ? -0.012 : 0.012);
        projectiles.push({
          type: 'bazooka_rocket', friendly: true, dmgKind: 'heavy',
          sdMesh: pm.sdMesh, sdScale: pm.sdScale,
          x: ox, y: oy, z: oz,
          vx: Math.cos(sAim) * speed, vy: Math.sin(sAim) * speed, vz,
          damage: Math.round(eachDmg * mech.specialDmgMult), age: 0, life: 1.8, smokeTimer: 0,
        });
      }
    } else {
      projectiles.push({
        type: 'bazooka_rocket', friendly: true, dmgKind: 'heavy',
        sdMesh: pm.sdMesh, sdScale: pm.sdScale,
        x: mx, y: my, z: mz, vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed, vz,
        damage: Math.round((b3.dmg || 340) * mech.specialDmgMult), age: 0, life: 1.8, smokeTimer: 0,
      });
    }
    addFlashLight(mx, my, mz, 1.0, 0.72, 0.28, 120, 3.0, 0.16);
    addWindShockwave(mech.x, mech.y, 92, 1.4, 240);
  } else if (b3.homingBeam) {
    // UNIQUE to Forbidden Gundam (O15029): single center SEED red-white plasma beam with subtle curving homing steering!
    mech.specialCooldown = 0.85;
    sfx.playBeamMagnum();
    state.shake = Math.min(11, state.shake + 5.6);
    mech.vx -= Math.cos(aim) * 60;
    mech.vy -= Math.sin(aim) * 60;
    const speed = Math.max(1700, (b3.speed || 980) * 1.9);
    const holdDur = 0.32;
    const bRange = 620;
    const bWidth = b3.beamWidth || 2.15;
    const vz = clamp((tz - mz) / Math.max(0.04, distXY / speed), -300, 300);
    projectiles.push({
      type: 'bullet',
      beam: { width: bWidth, length: bRange, range: bRange, speed, color: b3.beamColor || [1.0, 0.14, 0.22], homingBeam: true, holdDur },
      piercing: true, hitIds: new Set(), seedPhase: Math.random() * 10,
      ox: mx, oy: my, oz: mz,
      beamPts: [{ x: mx, y: my, z: mz }],
      targetRef: (state.lockedTarget && state.lockedTarget.hp > 0) ? state.lockedTarget : null,
      turnRate: 3.4,
      friendly: true, dmgKind: 'heavy',
      x: mx, y: my, z: mz,
      vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed, vz,
      damage: Math.round((b3.dmg || 440) * mech.specialDmgMult), age: 0, life: bRange / speed + holdDur + 0.25,
    });
    addFlashLight(mx, my, mz, 1.0, 0.22, 0.30, 150, 3.6, 0.18);
    addWindShockwave(mx, my, 102, 1.5, 280);
  } else if (b3.beamBolt) {
    mech.specialCooldown = 0.62;
    const bSpd = b3.speed || 1320;
    const bLen = b3.beamLength || 138;
    const bWidth = b3.beamWidth || 1.55;
    const bCol = b3.beamColor || [0.22, 1.0, 0.52];
    const vz = clamp((tz - mz) / Math.max(0.03, distXY / bSpd), -280, 280);
    projectiles.push({
      type: 'bullet',
      beam: { length: bLen, range: 740, speed: bSpd, width: bWidth, color: bCol },
      friendly: true, dmgKind: 'heavy',
      x: mx, y: my, z: mz,
      vx: Math.cos(aim) * bSpd, vy: Math.sin(aim) * bSpd, vz,
      damage: Math.round((b3.dmg || 265) * mech.specialDmgMult),
      age: 0, life: (740 + bLen) / bSpd, lit: true,
    });
    sfx.playBeam(false);
    addFlashLight(mx, my, mz, bCol[0], bCol[1], bCol[2], 65, 1.8, 0.09);
  } else if (b3.greenCannon) {
    mech.specialCooldown = 0.85;
    sfx.playBeamMagnum();
    state.shake = Math.min(11, state.shake + 5.2);
    mech.vx -= Math.cos(aim) * 58;
    mech.vy -= Math.sin(aim) * 58;
    const speed = Math.max(2400, (b3.speed || 1080) * 2.3);
    const holdDur = 0.26;
    const bRange = 600;
    const bWidth = b3.beamWidth || 1.72;
    const vz = clamp((tz - mz) / Math.max(0.03, distXY / speed), -340, 340);
    const origins = (b3.twin || muzzles.length === 2)
      ? (muzzles.length === 2
        ? muzzles
        : (() => {
            const perpX = -Math.sin(aim), perpY = Math.cos(aim);
            return [[mx - perpX * 8, my - perpY * 8, mz], [mx + perpX * 8, my + perpY * 8, mz]];
          })())
      : [[mx, my, mz]];
    const eachDmg = b3.twin ? (b3.dmg || 250) : ((origins.length === 2) ? Math.round((b3.dmg || 410) * 0.5) : (b3.dmg || 410));
    for (const [ox, oy, oz] of origins) {
      projectiles.push({
        type: 'bullet',
        beam: { width: bWidth, length: bRange, range: bRange, speed, color: b3.beamColor || [0.24, 1.0, 0.50], greenCannon: true, holdDur },
        piercing: true, hitIds: new Set(), seedPhase: Math.random() * 10,
        ox, oy, oz,
        friendly: true, dmgKind: 'heavy',
        x: ox, y: oy, z: oz,
        vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed, vz,
        damage: Math.round(eachDmg * mech.specialDmgMult), age: 0, life: bRange / speed + holdDur,
      });
    }
    addFlashLight(mx, my, mz, 0.28, 1.0, 0.52, 145, 3.4, 0.16);
    addWindShockwave(mx, my, 98, 1.4, 280);
  } else if (b3.seedCannon) {
    mech.specialCooldown = 0.85;
    sfx.playBeamMagnum();
    state.shake = Math.min(11, state.shake + 5.8);
    mech.vx -= Math.cos(aim) * 65;
    mech.vy -= Math.sin(aim) * 65;
    const speed = Math.max(2500, (b3.speed || 1080) * 2.4);
    const holdDur = 0.30;
    const bRange = 600;
    const bWidth = b3.beamWidth || 2.3;
    const vz = clamp((tz - mz) / Math.max(0.03, distXY / speed), -360, 360);
    const origins = (b3.twin || muzzles.length === 2)
      ? (muzzles.length === 2
        ? muzzles
        : (() => {
            const perpX = -Math.sin(aim), perpY = Math.cos(aim);
            return [[mx - perpX * 8, my - perpY * 8, mz], [mx + perpX * 8, my + perpY * 8, mz]];
          })())
      : [[mx, my, mz]];
    const eachDmg = b3.twin ? (b3.dmg || 255) : ((origins.length === 2) ? Math.round((b3.dmg || 410) * 0.5) : (b3.dmg || 410));
    for (const [ox, oy, oz] of origins) {
      projectiles.push({
        type: 'bullet',
        beam: { width: bWidth, length: bRange, range: bRange, speed, color: [1.0, 0.14, 0.22], seedCannon: true, holdDur },
        piercing: true, hitIds: new Set(), seedPhase: Math.random() * 10,
        ox, oy, oz,
        friendly: true, dmgKind: 'heavy',
        x: ox, y: oy, z: oz,
        vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed, vz,
        damage: Math.round(eachDmg * mech.specialDmgMult), age: 0, life: bRange / speed + holdDur,
      });
    }
    addFlashLight(mx, my, mz, 1.0, 0.22, 0.30, 155, 3.8, 0.18);
    addWindShockwave(mx, my, 108, 1.6, 300);
  } else {
    const isRail = !!b3.railgun;
    mech.specialCooldown = 0.85;
    state.shake = Math.min(11, state.shake + (isRail ? 4.0 : 5.6));
    mech.vx -= Math.cos(aim) * 65;
    mech.vy -= Math.sin(aim) * 65;
    const speed = projSpeed;
    const vz = clamp((tz - mz) / Math.max(0.03, distXY / speed), -240, 240);
    const pm = pickSdProjectileMesh(unit.id, 'slot3', b3.mesh || '2096');
    const sdMesh = b3.mesh || pm.sdMesh;
    const slowPct = b3.slowPct || 0;
    const slowDur = b3.slowDur || 0;
    if ((b3.burst || 0) > 1) {
      const burst = b3.burst;
      const tickDt = b3.burstInterval || 0.085;
      mech.specialCooldown = Math.max(0.65, burst * tickDt + 0.35);
      mech.shoot3AnimTimer = Math.max(0.72, burst * tickDt + 0.32);
      const fireBurstDart = (bi) => {
        if (state.gameOver || state.mode !== 'playing') return;
        const mNow = currentMuzzles(3);
        const [ox, oy, oz] = mNow[bi % mNow.length] || [mx, my, mz];
        const aNow = mech.aimYaw + (bi - (burst - 1) * 0.5) * 0.012;
        const vzNow = clamp((tz - oz) / Math.max(0.03, distXY / speed), -240, 240);
        projectiles.push({
          type: 'asr_slug', railgun: isRail, friendly: true, dmgKind: 'heavy',
          sdMesh, sdScale: pm.sdScale,
          slowPct, slowDur,
          x: ox, y: oy, z: oz,
          vx: Math.cos(aNow) * speed, vy: Math.sin(aNow) * speed, vz: vzNow,
          damage: Math.round((b3.dmg || 135) * mech.specialDmgMult), age: 0, life: 0.9, hitIds: new Set(), trailTimer: 0,
        });
        if (isRail) { sfx.playAutocannon(true); if (bi === 0) sfx.playHitClank(); }
        else sfx.playBeamMagnum();
        addFlashLight(ox, oy, oz, 1.0, 0.9, 0.55, isRail ? 88 : 145, isRail ? 2.4 : 3.6, isRail ? 0.09 : 0.15);
      };
      fireBurstDart(0);
      for (let bi = 1; bi < burst; bi++) {
        delayedBlasts.push({ delay: bi * tickDt, fn: () => fireBurstDart(bi) });
      }
      addWindShockwave(mx, my, isRail ? 68 : 105, isRail ? 1.0 : 1.6, 300);
    } else if (b3.twin || muzzles.length === 2) {
      if (isRail) { sfx.playAutocannon(true); sfx.playHitClank(); }
      else sfx.playBeamMagnum();
      const origins = muzzles.length === 2
        ? muzzles
        : (() => {
            const perpX = -Math.sin(aim), perpY = Math.cos(aim);
            return [[mx - perpX * 8, my - perpY * 8, mz], [mx + perpX * 8, my + perpY * 8, mz]];
          })();
      const eachDmg = b3.twin ? (b3.dmg || 220) : Math.round((b3.dmg || 400) * 0.5);
      for (const [ox, oy, oz] of origins) {
        projectiles.push({
          type: 'asr_slug', railgun: isRail, friendly: true, dmgKind: 'heavy',
          sdMesh, sdScale: pm.sdScale,
          slowPct, slowDur,
          x: ox, y: oy, z: oz,
          vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed, vz,
          damage: Math.round(eachDmg * mech.specialDmgMult), age: 0, life: 0.9, hitIds: new Set(), trailTimer: 0,
        });
      }
      addFlashLight(mx, my, mz, 1.0, 0.9, 0.55, isRail ? 88 : 145, isRail ? 2.4 : 3.6, isRail ? 0.09 : 0.15);
      addWindShockwave(mx, my, isRail ? 68 : 105, isRail ? 1.0 : 1.6, 300);
    } else {
      if (isRail) { sfx.playAutocannon(true); sfx.playHitClank(); }
      else sfx.playBeamMagnum();
      projectiles.push({
        type: 'asr_slug', railgun: isRail, friendly: true, dmgKind: 'heavy',
        sdMesh, sdScale: pm.sdScale,
        slowPct, slowDur,
        x: mx, y: my, z: mz, vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed, vz,
        damage: Math.round((b3.dmg || 400) * mech.specialDmgMult), age: 0, life: 0.9, hitIds: new Set(), trailTimer: 0,
      });
      addFlashLight(mx, my, mz, 1.0, 0.9, 0.55, isRail ? 88 : 145, isRail ? 2.4 : 3.6, isRail ? 0.09 : 0.15);
      addWindShockwave(mx, my, isRail ? 68 : 105, isRail ? 1.0 : 1.6, 300);
    }
  }

  if (mech.specialAmmo <= 0) {
    const minCd = (b3.stealthDur || 0) > 0 ? (b3.stealthDur + 7.0) : 2.5;
    mech.twinBazReloadTimer = Math.max(minCd, b3.cd * mech.missileCdMult);
    delayedBlasts.push({
      delay: 0.25,
      fn: () => {
        if (mech.specialAmmo <= 0 && mech.weapon === 3) mech.weapon = 1;
      },
    });
  }
}

function fireSlot2Ranged() {
  const unit = getActiveUnit();
  const b2 = unit.builtin2;
  if (state.paused || !b2) return;
  if (mech.w2Cooldown > 0 || mech.w2ReloadTimer > 0 || mech.w2Ammo <= 0) return;

  const isBazooka = b2.weapon === 'bazooka';
  const isMissile = b2.weapon === 'missile';
  const projSpeed = isBazooka ? (b2.speed || 470) : (b2.speed || 1060);
  let tx = state.lockedTarget ? state.lockedTarget.x : state.mouseGroundX;
  let ty = state.lockedTarget ? state.lockedTarget.y : state.mouseGroundY;
  const tz = state.lockedTarget ? (state.lockedTarget.z + state.lockedTarget.height * 0.48) : (state.mouseGroundZ + 6);
  mech.aimYaw = Math.atan2(ty - mech.y, tx - mech.x);
  mech.shoot2AnimTimer = 0.78;
  mech.shootSeq = (mech.shootSeq || 0) + 1;
  const muzzles = currentMuzzles(2);
  const [mx, my, mz] = muzzles[0];
  if (state.lockedTarget && state.lockedTarget.isEnemy && state.lockedTarget.hp > 0) {
    const rawDist = Math.hypot(tx - mx, ty - my);
    const leadT = clamp(rawDist / projSpeed, 0, 0.45);
    tx += (state.lockedTarget.vx || 0) * leadT * 0.85;
    ty += (state.lockedTarget.vy || 0) * leadT * 0.85;
  }
  const aim = Math.atan2(ty - my, tx - mx);
  mech.aimYaw = aim;
  const distXY = Math.max(14, Math.hypot(tx - mx, ty - my));

  mech.w2Ammo--;
  mech.recoilR = 1.25;

  if (isMissile) {
    mech.w2Cooldown = 0.72;
    const count = b2.count || 6;
    const target = state.lockedTarget;
    const pm = pickSdProjectileMesh(unit.id, 'slot3', '1312');
    state.missileMarkers.push({ x: tx, y: ty, z: tz, targetRef: target, life: 1.0, maxLife: 1.0 });
    for (let i = 0; i < count; i++) {
      delayedBlasts.push({
        delay: i * 0.045,
        fn: () => {
          if (state.gameOver || state.mode !== 'playing') return;
          sfx.playMissileLaunch();
          const fan = (i - (count - 1) * 0.5) * 0.28;
          const initA = mech.aimYaw + fan;
          const mOrigin = muzzles[i % muzzles.length];
          const lx = mOrigin ? mOrigin[0] : mech.x;
          const ly = mOrigin ? mOrigin[1] : mech.y;
          const lz = mOrigin ? mOrigin[2] : (mech.z + 20);
          projectiles.push({
            type: 'missile', friendly: true, dmgKind: 'heavy',
            sdMesh: pm.sdMesh, sdScale: pm.sdScale,
            x: lx, y: ly, z: lz,
            vx: Math.cos(initA) * 145, vy: Math.sin(initA) * 145, vz: 95 + (i % 3) * 18,
            targetRef: target, tx: tx + (Math.random() - 0.5) * 10, ty: ty + (Math.random() - 0.5) * 10, tz,
            damage: Math.round((b2.dmg || 145) * mech.specialDmgMult), age: 0, life: 2.2, smokeTimer: 0,
          });
        },
      });
    }
  } else if (isBazooka) {
    mech.w2Cooldown = 0.78;
    sfx.playMetalSlugExplosion(false);
    state.shake = Math.min(11, state.shake + 4.8);
    const speed = projSpeed;
    const vz = clamp((tz - mz) / Math.max(0.05, distXY / speed), -150, 150);
    const pm = pickSdProjectileMesh(unit.id, 'slot1', '0435');
    projectiles.push({
      type: 'bazooka_rocket', friendly: true, dmgKind: 'heavy',
      sdMesh: pm.sdMesh, sdScale: pm.sdScale,
      x: mx, y: my, z: mz, vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed, vz,
      damage: Math.round((b2.dmg || 340) * mech.specialDmgMult), age: 0, life: 1.8, smokeTimer: 0,
    });
    addFlashLight(mx, my, mz, 1.0, 0.72, 0.28, 118, 2.9, 0.16);
    addWindShockwave(mech.x, mech.y, 90, 1.35, 240);
  } else if (b2.weapon === 'shotgun') {
    mech.w2Cooldown = 0.92;
    const pellets = b2.count || 9;
    const pSpd = 620;
    const pLife = 0.62 * (b2.rangeMult || 1.5);
    const vzBase = clamp((tz - mz) / Math.max(0.05, distXY / pSpd), -150, 150);
    for (let k = 0; k < pellets; k++) {
      const spreadA = aim + (k - (pellets - 1) * 0.5) * 0.055 + (Math.random() - 0.5) * 0.02;
      const sp = pSpd + (Math.random() - 0.5) * 45;
      projectiles.push({
        type: 'bullet', friendly: true, dmgKind: 'heavy',
        x: mx, y: my, z: mz,
        vx: Math.cos(spreadA) * sp, vy: Math.sin(spreadA) * sp, vz: vzBase,
        damage: Math.round((b2.dmg || 38) * mech.specialDmgMult), age: 0, life: pLife, lit: (k % 2 === 0),
      });
    }
    sfx.playShotgun();
    state.shake = Math.min(10, state.shake + 4.2);
    addFlashLight(mx, my, mz, 1.0, 0.85, 0.42, 108, 2.6, 0.12);
    addWindShockwave(mx, my, 82, 1.25, 220);
  } else if (b2.seedCannon) {
    mech.w2Cooldown = 0.82;
    sfx.playBeamMagnum();
    state.shake = Math.min(11, state.shake + 5.6);
    mech.vx -= Math.cos(aim) * 58;
    mech.vy -= Math.sin(aim) * 58;
    const speed = Math.max(2500, (b2.speed || 1080) * 2.4);
    const holdDur = 0.30;
    const bRange = 600;
    const bWidth = b2.beamWidth || 2.3;
    const vz = clamp((tz - mz) / Math.max(0.03, distXY / speed), -360, 360);
    projectiles.push({
      type: 'bullet',
      beam: { width: bWidth, length: bRange, range: bRange, speed, color: [1.0, 0.14, 0.22], seedCannon: true, holdDur },
      piercing: true, hitIds: new Set(), seedPhase: Math.random() * 10,
      ox: mx, oy: my, oz: mz,
      friendly: true, dmgKind: 'heavy',
      x: mx, y: my, z: mz,
      vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed, vz,
      damage: Math.round((b2.dmg || 430) * mech.specialDmgMult), age: 0, life: bRange / speed + holdDur,
    });
    addFlashLight(mx, my, mz, 1.0, 0.22, 0.30, 152, 3.6, 0.18);
    addWindShockwave(mx, my, 105, 1.55, 290);
  }

  if (mech.w2Ammo <= 0) {
    mech.w2ReloadTimer = Math.max(2.2, b2.cd * mech.missileCdMult);
    delayedBlasts.push({
      delay: 0.22,
      fn: () => {
        if (mech.w2Ammo <= 0 && mech.weapon === 2) mech.weapon = 1;
      },
    });
  }
}

function triggerMeleeCombo() {
  if (getActiveUnit().builtin2) {
    fireSlot2Ranged();
    return;
  }
  if (mech.hitstunTimer > 0 || mech.paralysisTimer > 0 || mech.axeCooldown > 0 || mech.axeSwingTime > 0) return;
  startStrike(0);
}

function startStrike(step) {
  mech.axeComboStep = step;
  mech.axeSwingDur = strikes[step].duration / mech.axeSpeedMult;
  mech.axeSwingTime = mech.axeSwingDur;
  mech.axeCooldown = mech.axeSwingDur + (step === 2 ? 0.22 / mech.axeSpeedMult : 0);
  mech.axeHitApplied = false;
  mech.meleeDashTimer = 0;
  sfx.playPlasmaBlade();

  // Only Strike 1 (step === 0) can trigger the weakened short-range cursor-targeted dash (with independent anti-spam CD)!
  if (step === 0) {
    const target = (state.lockedTarget && state.lockedTarget.hp > 0) ? state.lockedTarget : null;
    const tx = target ? target.x : state.mouseGroundX;
    const ty = target ? target.y : state.mouseGroundY;
    const stopDist = target ? (target.radius + 18) : 14;
    const dx = tx - mech.x;
    const dy = ty - mech.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 4) {
      const ang = Math.atan2(dy, dx);
      mech.aimYaw = ang;
      mech.legYaw = lerpAngle(mech.legYaw, ang, 0.72);
    }

    const maxDash = MELEE_DASH_MAX_DIST * mech.speedMult; // Matches normal Quick Boost distance (~68 units), slightly slower & controlled!
    const travel = clamp(dist - stopDist, 0, maxDash);
    const dashDur = Math.min(0.24, strikes[0].hit * mech.axeSwingDur * 1.15);

    if (mech.meleeDashCooldown <= 0 && travel > 8) {
      const speed = clamp(travel / dashDur, 180, 255) * mech.speedMult;
      mech.vx = Math.cos(mech.aimYaw) * speed;
      mech.vy = Math.sin(mech.aimYaw) * speed;
      mech.meleeDashTimer = dashDur;
      mech.meleeDashCooldown = 1.45; // Independent of weapon-swap so Strike 1 dash cannot be cancel-spammed!
      mech.meleeDashTx = tx;
      mech.meleeDashTy = ty;
      mech.meleeDashStop = stopDist;

      // Subtle weakened thruster puff for Strike 1 gap-closer
      const bx = mech.x - Math.cos(mech.aimYaw) * 10;
      const by = mech.y - Math.sin(mech.aimYaw) * 10;
      addWindShockwave(mech.x, mech.y, 58, 0.85, 200);
      addFlashLight(bx, by, mech.z + 17, 1.0, 0.68, 0.28, 56, 1.4, 0.12);
      addParticle({
        x: bx, y: by, z: mech.z + 17, vx: -Math.cos(mech.aimYaw) * 42, vy: -Math.sin(mech.aimYaw) * 42, vz: 4,
        size: 7.5, growRate: 48, sprite: 20, age: 0, life: 0.14,
        r: state.faction === 'efsf' ? 0.55 : 1.0, g: state.faction === 'efsf' ? 0.95 : 0.78, b: state.faction === 'efsf' ? 1.0 : 0.35,
        alpha: 0.85, emissive: true,
      });
    } else {
      const lunge = 68 * mech.speedMult;
      mech.vx = Math.cos(mech.aimYaw) * lunge;
      mech.vy = Math.sin(mech.aimYaw) * lunge;
    }
  } else {
    // Strikes 2 & 3: NO dash effect — normal grounded follow-up steps only
    const lunge = [0, 34, 56][step] * mech.speedMult;
    mech.vx = Math.cos(mech.aimYaw) * lunge;
    mech.vy = Math.sin(mech.aimYaw) * lunge;
  }

  if (step === 2 && mech.grounded) { mech.vz = 68; mech.grounded = false; }
}

function executeMeleeStrikeHit() {
  const step = mech.axeComboStep;
  const isSlam = step === 2;
  const reach = (isSlam ? 45 : 35) * mech.axeRangeMult;
  const sx = mech.x + Math.cos(mech.aimYaw) * reach * 0.82;
  const sy = mech.y + Math.sin(mech.aimYaw) * reach * 0.82;
  const sz = mech.z + (isSlam ? 14 : 20);
  const mc = getActiveUnit().meleeColor;

  addFlashLight(sx, sy, sz, mc[0], mc[1], mc[2], isSlam ? 120 : 95, isSlam ? 3.5 : 2.8, 0.22);
  addWindShockwave(sx, sy, isSlam ? 115 : 88, isSlam ? 1.8 : 1.4, 260);
  if (isSlam) {
    addScorch(sx, sy, 20, 0.78);
    if (getActiveCityMap().isWater(sx, sy)) addRipple(sx, sy, 54);
    state.shake = Math.min(9, state.shake + 4.0);
  }

  const activeUnit = getActiveUnit();
  const baseDmg = (isSlam ? 215 : 145) * (activeUnit.meleeMult || 1.0) * mech.axeDmgMult;

  // Melee Blade Cleave: slice incoming small enemy projectiles out of the air!
  if (destrBldSys) {
    splashDestructibleBuildings(destrBldSys, sx, sy, sz, reach + 16, baseDmg, 'melee', getBuildingDamageCallbacks());
  }
  for (let pi = projectiles.length - 1; pi >= 0; pi--) {
    const ep = projectiles[pi];
    if (!ep.friendly && !ep.beam && Math.hypot(ep.x - sx, ep.y - sy) < reach + 20 && Math.abs(ep.z - sz) < 34) {
      addParticle({
        x: ep.x, y: ep.y, z: ep.z, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, vz: 28,
        size: 11, growRate: 24, sprite: 20, age: 0, life: 0.14, r: 1.0, g: 0.92, b: 0.45, alpha: 0.95, emissive: true,
      });
      swapRemoveAt(projectiles, pi);
    }
  }

  let landed = false;
  for (const t of destructibles) {
    if (t.hp <= 0) continue;
    const d = Math.hypot(t.x - sx, t.y - sy);
    if (d < t.radius + reach && Math.abs((t.z + t.height * 0.45) - sz) < 34) {
      // Execution Bonus (+40%) on Paralyzed / Heavy-Stunned enemies (Gouf Heat Rod / Dom Scatter Beam combo!)
      const isCrowdControlled = (t.paralysisTimer || 0) > 0 || (t.hitstunTimer || 0) > 0.35;
      const dmg = Math.round(baseDmg * (isCrowdControlled ? 1.40 : 1.0));
      const wasAlive = t.hp > 0;
      // Melee applies 4.0s Armor Break (+30% all damage taken & shatters Boss ranged armor!)
      if (t.isEnemy) {
        const wasBroken = (t.armorBreakTimer || 0) > 0;
        t.armorBreakTimer = Math.max(t.armorBreakTimer || 0, 4.0);
        if (t.isBoss) {
          if (!wasBroken) {
            addFloatingText(t.x, t.y, t.z + 44, 'ARMOR BREAK!', '#ff9c42', 1.15, 0.90);
            state.hitstop = Math.max(state.hitstop, 0.042);
          }
          addParticle({
            x: t.x, y: t.y, z: t.z + 24, vx: 0, vy: 0, vz: 22,
            size: 18, growRate: 34, sprite: 20, age: 0, life: 0.22,
            r: 1.0, g: 0.65, b: 0.18, alpha: 0.95, emissive: true,
          });
        }
      }
      damageTarget(t, dmg, t.x, t.y, t.z + 14, isSlam ? 180 : 110, mech.aimYaw, 'melee');
      if (t.isEnemy && t.hp > 0) applyMeleeHitstun(t, false);
      // Melee Grunt Kill Sustain (+25 AP)
      if (wasAlive && t.hp <= 0 && t.isEnemy && !t.isBoss) {
        mech.ap = Math.min(mech.maxAp, mech.ap + 25);
      }
      // Synergy: Melee Energy Siphon
      if (wasAlive && t.hp <= 0 && t.isEnemy && mech.synMeleeSiphon > 0) {
        const sLv = mech.synMeleeSiphon;
        mech.boost = Math.min(mech.maxBoost, mech.boost + mech.maxBoost * 0.45);
        mech.overheated = false;
        mech.qbCooldown = 0;
        const refundFrac = Math.min(0.75, 0.40 + (sLv - 1) * 0.15);
        mech.missileCooldown = Math.max(0, mech.missileCooldown * (1 - refundFrac));
        mech.ap = Math.min(mech.maxAp, mech.ap + 35 + (sLv - 1) * 20);
        addFloatingText(mech.x, mech.y, mech.z + 40, 'BOOST RESET!', '#52f5c0', 1.05, 0.72);
        addFlashLight(mech.x, mech.y, mech.z + 18, 0.30, 1.0, 0.78, 88, 2.2, 0.20);
      }
      landed = true;
    }
  }
  if (landed) {
    // Refund +18% Boost per landed slash so player can always Quick Boost out cleanly!
    mech.boost = Math.min(mech.maxBoost, mech.boost + mech.maxBoost * 0.18);
    mech.overheated = false;
    state.hitstop = Math.max(state.hitstop, isSlam ? 0.052 : 0.030);
    state.shake = Math.min(10, state.shake + (isSlam ? 5.5 : 4.5));
    if (isSlam) {
      addParticle({
        x: sx, y: sy, z: sz, vx: 0, vy: 0, vz: 6,
        size: 16, growRate: 115, sprite: 20, age: 0, life: 0.18,
        r: 1.0, g: 0.94, b: 0.72, alpha: 0.90, emissive: true,
      });
    }
  }
}

// ======================== COLLISION HELPERS ========================
function getFloorHeightAt(x, y, currentZ) {
  const baseZ = sampleStageTerrainZ(x, y);
  let fz = queryFloorHeightAt(getActiveStaticBuildings(), getActiveMap().hasBuildings, x, y, currentZ, baseZ);
  const dBlds = getActiveDestrBuildings();
  if (dBlds) fz = getDestructibleBuildingFloorZ(dBlds, x, y, currentZ, fz);
  if (onogoroShips) fz = getOnogoroShipFloorZ(onogoroShips, x, y, currentZ, fz);
  return fz;
}

function getCursorSurface(sx, sy) {
  return queryCursorSurface(getActiveStaticBuildings(), getActiveMap().hasBuildings, isSpaceMap(), sx, sy, state.camX, state.camY, state.zoom);
}

function resolveBuildingCollisions(ent, radius) {
  resolveBuildings(getActiveStaticBuildings(), getActiveMap().hasBuildings, ent, radius);
  const dBlds = getActiveDestrBuildings();
  if (dBlds) resolveDestructibleBuildingCollisions(dBlds, ent, radius);
  if (onogoroShips) resolveOnogoroShipCollisions(onogoroShips, ent, radius);
}

function hitBuilding(x, y, z) {
  if (testHitBuilding(getActiveStaticBuildings(), getActiveMap().hasBuildings, x, y, z)) return true;
  const dBlds = getActiveDestrBuildings();
  return !!(dBlds && hitDestructibleBuilding(dBlds, x, y, z));
}

function hitAndDamageBuilding(x, y, z, dmg, dirX, dirY, kind, dirZ = 0) {
  if (metropolisTraffic && hitTrafficVehicle(metropolisTraffic, x, y, z, kind === 'explosive' ? 16 : 9, getBuildingDamageCallbacks())) {
    if (kind !== 'explosive') return true;
  }
  const dBlds = getActiveDestrBuildings();
  if (dBlds) {
    const bh = hitDestructibleBuilding(dBlds, x, y, z);
    if (bh) {
      carveBuildingImpact(destrBldSys, bh.building, x, y, z, dirX, dirY, dirZ, dmg, kind, getBuildingDamageCallbacks());
      return true;
    }
  }
  return testHitBuilding(getActiveStaticBuildings(), getActiveMap().hasBuildings, x, y, z);
}

// ======================== FREEDOM SKY-DROP CUTSCENE ========================
function tickCutsceneVfx(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.life) { particlePool.release(p); swapRemoveAt(particles, i); continue; }
    if (p.drag) { const f = Math.exp(-p.drag * dt); p.vx *= f; p.vy *= f; p.vz *= f; }
    if (p.gravity && !isSpaceMap()) p.vz -= p.gravity * dt;
    p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt; p.z += (p.vz || 0) * dt;
    if (p.growRate) p.size += p.growRate * dt;
    if (p.rotSpeed) p.rot = (p.rot || 0) + p.rotSpeed * dt;
    if (p.alignVel) p.rot = Math.atan2(-(p.vy || 0) * SIN_E + (p.vz || 0) * COS_E, p.vx || 0.001);
    if (p.animFrames) p.sprite = p.animStart + Math.min(p.animFrames - 1, Math.floor((p.age / p.life) * p.animFrames));
  }
  for (let i = ripples.length - 1; i >= 0; i--) {
    const rp = ripples[i]; rp.age += dt * rp.speed;
    if (rp.age >= 1.0) { ripplePool.release(rp); swapRemoveAt(ripples, i); }
  }
  for (let i = windWaves.length - 1; i >= 0; i--) {
    const w = windWaves[i]; w.age += dt; w.ringRadius += w.speed * dt; w.strength *= Math.pow(0.18, dt);
    if (w.age >= w.maxLife || w.strength < 0.05) { windWavePool.release(w); swapRemoveAt(windWaves, i); }
  }
  for (let i = flashLights.length - 1; i >= 0; i--) {
    const fl = flashLights[i]; fl.life -= dt;
    if (fl.life <= 0) { flashLightPool.release(fl); swapRemoveAt(flashLights, i); }
  }
  for (let i = dashGhosts.length - 1; i >= 0; i--) {
    const g = dashGhosts[i]; g.age += dt;
    if (g.age >= g.life) { dashGhostPool.release(g); swapRemoveAt(dashGhosts, i); }
  }
}

function tickFreedomIntro(dt) {
  const fi = state.freedomIntro;
  if (!fi || !fi.boss || fi.boss.hp <= 0) {
    if (fi) state.targetZoom = fi.savedZoom;
    state.freedomIntro = null;
    syncTouchUiVisibility();
    return;
  }
  fi.t += dt;
  if (state.shake > 0) {
    state.shake = Math.max(0, state.shake - dt * 22);
    if (state.shake < 0.05) state.shake = 0;
  }
  tickCutsceneVfx(dt);

  const camTgtX = mech.x * 0.35 + fi.landX * 0.65;
  const camTgtY = mech.y * 0.35 + fi.landY * 0.65;
  state.camX = lerp(state.camX, camTgtX, Math.min(1, dt * 8));
  state.camY = lerp(state.camY, camTgtY, Math.min(1, dt * 8));
  state.targetZoom = Math.min(1.62, Math.max(1.45, fi.savedZoom * 1.12));

  const tDescStart = fi.durLock;
  const tImpact = fi.durLock + fi.durDescend;
  const tEnd = tImpact + fi.durHold;

  if (fi.t < tDescStart) {
    fi.boss.z = fi.startZ;
    if (fi.extraBosses) for (const eb of fi.extraBosses) if (eb.boss.hp > 0) eb.boss.z = eb.startZ;
    if (Math.random() < 0.65) {
      const a = Math.random() * Math.PI * 2;
      const rr = 10 + Math.random() * 24;
      addParticle({
        x: fi.landX + Math.cos(a) * rr, y: fi.landY + Math.sin(a) * rr, z: fi.landZ + 2,
        vx: 0, vy: 0, vz: 95 + Math.random() * 70, size: 4.5, growRate: 8, sprite: 20,
        age: 0, life: 0.28,
        r: fi.isJustice ? 1.0 : 0.42, g: fi.isJustice ? 0.44 : 0.90, b: fi.isJustice ? 0.68 : 1.0,
        alpha: 0.85, emissive: true,
      });
    }
  } else if (fi.t < tImpact) {
    const u = clamp((fi.t - tDescStart) / fi.durDescend, 0, 1);
    const e = 1 - Math.pow(1 - u, 2.35);
    fi.boss.z = lerp(fi.startZ, fi.landZ, e);
    fi.boss.evadeTimer = 0.25;
    if (fi.extraBosses) {
      for (const eb of fi.extraBosses) {
        if (eb.boss.hp > 0) {
          eb.boss.z = lerp(eb.startZ, eb.landZ, e);
          eb.boss.evadeTimer = 0.25;
        }
      }
    }
    for (let k = 0; k < 2; k++) {
      addParticle({
        x: fi.landX + (Math.random() - 0.5) * 16, y: fi.landY + (Math.random() - 0.5) * 16, z: fi.boss.z + 18,
        vx: (Math.random() - 0.5) * 35, vy: (Math.random() - 0.5) * 35, vz: 140 + Math.random() * 80,
        size: 10 + Math.random() * 6, growRate: 24, sprite: 20,
        age: 0, life: 0.22,
        r: k === 0 ? (fi.isJustice ? 1.0 : 0.45) : 1.0,
        g: k === 0 ? (fi.isJustice ? 0.45 : 0.92) : (fi.isJustice ? 0.78 : 0.88),
        b: k === 0 ? (fi.isJustice ? 0.68 : 1.0) : (fi.isJustice ? 0.86 : 0.42),
        alpha: 0.92, emissive: true,
      });
    }
    fi.ghostCd -= dt;
    if (fi.ghostCd <= 0) {
      fi.ghostCd = 0.045;
      const gSnap = enemyMotion(fi.boss);
      const gObj = dashGhostPool.acquire();
      resetDashGhost(
        gObj, gSnap,
        fi.isJustice ? 1.0 : 0.36, fi.isJustice ? 0.38 : 0.88, fi.isJustice ? 0.62 : 1.0,
        fi.unitId || 'O15019', 0.24
      );
      dashGhosts.push(gObj);
    }
  } else {
    if (!fi.impactDone) {
      fi.impactDone = true;
      fi.boss.z = fi.landZ;
      fi.boss.evadeTimer = 0;
      if (fi.extraBosses) {
        for (const eb of fi.extraBosses) {
          if (eb.boss.hp > 0) {
            eb.boss.z = eb.landZ;
            eb.boss.evadeTimer = 0;
            addWindShockwave(eb.landX, eb.landY, eb.useMeteor ? 250 : 210, eb.useMeteor ? 3.0 : 2.6, 330);
            addFlashLight(eb.landX, eb.landY, eb.landZ + 28, eb.isJustice ? 1.0 : 0.50, eb.isJustice ? 0.48 : 0.90, eb.isJustice ? 0.72 : 1.0, 200, 4.0, 0.40);
          }
        }
      }
      state.shake = 14.0;
      addWindShockwave(fi.landX, fi.landY, fi.useMeteor ? 265 : 225, fi.useMeteor ? 3.1 : 2.8, 340);
      addFlashLight(
        fi.landX, fi.landY, fi.landZ + 28,
        fi.isJustice ? 1.0 : 0.50, fi.isJustice ? 0.48 : 0.90, fi.isJustice ? 0.72 : 1.0,
        220, 4.4, 0.42
      );
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2 + (Math.random() - 0.5) * 0.16;
        const spd = 85 + Math.random() * 145;
        addParticle({
          x: fi.landX + Math.cos(a) * 14, y: fi.landY + Math.sin(a) * 14, z: fi.landZ + 4,
          vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, vz: 30 + Math.random() * 75,
          gravity: 165, drag: 1.8, size: 9 + Math.random() * 7, growRate: 18,
          sprite: i % 3 === 0 ? 20 : 8, animStart: i % 3 === 0 ? 0 : 8, animFrames: i % 3 === 0 ? 0 : 8,
          age: 0, life: 0.45 + Math.random() * 0.30,
          r: i % 3 === 0 ? (fi.isJustice ? 1.0 : 0.52) : 0.95,
          g: i % 3 === 0 ? (fi.isJustice ? 0.52 : 0.92) : 0.90,
          b: i % 3 === 0 ? (fi.isJustice ? 0.76 : 1.0) : 0.80,
          alpha: 0.95, emissive: i % 3 === 0,
        });
      }
      if (!isSpaceMap() && getActiveCityMap().isWater(fi.landX, fi.landY)) {
        addRipple(fi.landX, fi.landY, 64);
        addRipple(fi.landX, fi.landY, 34);
        for (let i = 0; i < 16; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 55 + Math.random() * 115;
          addParticle({
            x: fi.landX + Math.cos(a) * 10, y: fi.landY + Math.sin(a) * 10, z: 2,
            vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, vz: 90 + Math.random() * 110,
            gravity: 280, size: 5 + Math.random() * 4, growRate: 8, sprite: 20,
            age: 0, life: 0.45 + Math.random() * 0.25, r: 0.65, g: 0.92, b: 1.0, alpha: 0.9,
          });
        }
      }
      sfx.playMetalSlugExplosion(true);
      sfx.playBeam(true);
      triggerMegaBossComms(fi.boss, 'intro');
    }
    if (fi.t >= tEnd) {
      state.targetZoom = fi.savedZoom;
      state.freedomIntro = null;
      syncTouchUiVisibility();
    }
  }
}

// ======================== SIMULATION UPDATE ========================
function update(dt) {
  state.time += dt;
  state.zoom = lerp(state.zoom, state.targetZoom, Math.min(1, dt * 8));
  syncPixelFbo();

  if (state.mode === 'playing' && state.freedomIntro && !state.paused && !state.gameOver && !state.dying) {
    tickFreedomIntro(dt);
    return;
  }

  // Always decay screen shake cleanly (including during hitstop or post-death), and hard-zero on Pause / non-playing modes!
  if (state.mode !== 'playing' || (state.paused && !state.gameOver)) {
    state.shake = 0;
  } else if (state.shake > 0) {
    state.shake = Math.max(0, state.shake - dt * (state.dying ? 14 : 26));
    if (state.shake < 0.05) state.shake = 0;
  }

  // Idle / Hangar Background Updates
  for (const a of floatingAsh) {
    a.x += (a.vx + Math.sin(state.time + a.phase) * 5) * dt;
    a.y += (a.vy + Math.cos(state.time * 0.8 + a.phase) * 3) * dt;
    a.z += Math.sin(state.time * 1.4 + a.phase) * 4 * dt;
    if (a.x > WORLD_W - 140) a.x -= (WORLD_W - 280);
    if (a.y > WORLD_H - 140) a.y -= (WORLD_H - 280);
  }

  if (state.mode === 'hangar') {
    if (state.hangarAutoSpin) state.hangarAngle += dt * 0.72;
    if (state.hangarAttackTimer > 0) {
      state.hangarAttackTimer = Math.max(0, state.hangarAttackTimer - dt);
      if (state.hangarAttackTimer <= 0) {
        state.hangarAction = 'idle';
        renderHangarSelectors();
      } else {
        updateHangarDemoUi();
      }
    }
    // Live Hangar Weapon Firing: Exact 3D Muzzle Alignment + Twin 880mm Shells + 1s Continuous Warship Beams!
    const hItem = HANGAR_CATALOG[state.hangarIdx];
    if (state.hangarAction === 'attack' && state.hangarAttackTimer > 0 && hItem && !state.hangarRigMode) {
      hangarShotCd -= dt;
      hangarVulcanCd -= dt;
      const w = state.hangarWeapon;
      const ang = state.hangarAngle;
      const tDemo = Math.max(0, state.time - state.hangarAttackStart);
      const spawnHangarShot = (x, y, z, yaw, kind, speed, opts = {}) => {
        hangarShots.push({
          kind, x, y, z, ox: x, oy: y, oz: z,
          vx: Math.cos(yaw) * speed, vy: Math.sin(yaw) * speed, vz: opts.vz || 0,
          sdMesh: opts.sdMesh || null, sdScale: opts.sdScale || 1.0,
          turnRate: opts.turnRate || 0,
          maxDist: opts.maxDist || 0, holdDur: opts.holdDur || 0, stopped: false,
          age: 0, life: opts.life || 0.72,
          size: opts.size || 0,
          length: opts.length || 78, width: opts.width || 1.0,
          isZeonBeam: !!opts.isZeonBeam,
          seedCannon: !!opts.seedCannon,
          greenCannon: !!opts.greenCannon,
          homingBeam: !!opts.homingBeam,
          beamPts: opts.beamPts || null,
          seedPhase: opts.seedPhase ?? Math.random() * 10,
          colOut: opts.colOut || 'rgba(255,44,160,0.40)', colIn: opts.colIn || '#ff64c4',
        });
      };
      // SEED Warship Showcase: Sweeping Anti-Aircraft Vulcan Curtain (Archangel Full Salvo / Agamemnon CIWS)
      const isAaCiwsDemo = hItem.id === 'ship_archangel' && w === 'aa_all';
      const isAgCiwsDemo = hItem.id === 'ship_agamemnon' && (w === 'ag_ciws' || w === 'ag_all');
      if ((isAaCiwsDemo || isAgCiwsDemo) && hangarVulcanCd <= 0) {
        const sRig = getSeedShipHangarRig(hItem.id);
        if (sRig.firing) {
          const rotV = buildRot3(ang - Math.PI * 0.5);
          const scV = hItem.hangarScale || 0.62;
          const hxV = MAP_CX, hyV = MAP_CY, hzV = 10 + Math.sin(state.time * 2.0) * 1.8;
          const toWV = (lx, ly, lz) => {
            const v = transformVec3(rotV, lx * scV, ly * scV, lz * scV);
            return [hxV + v.x, hyV + v.y, hzV + v.z];
          };
          const mounts = isAaCiwsDemo
            ? [[4.49, -8.08, 4.08], [6.51, -14.76, 3.58], [4.44, -24.41, 4.08], [4.01, -15.36, -5.58]]
            : [[13.8, 14.3, 5.8], [17.8, 0.8, 5.6], [14.2, -26.7, 6.7], [5.8, -29.7, 16.7]];
          const m = mounts[hangarVulcanStep % mounts.length];
          const sweep = Math.sin(tDemo * 7.2) * 0.52;
          const spread = (Math.random() - 0.5) * 0.10;
          const vzFan = 8 + Math.sin(tDemo * 11.0 + hangarVulcanStep) * 24;
          const [rx, ry, rz] = toWV( m[0], m[1], m[2]);
          const [lx, ly, lz] = toWV(-m[0], m[1], m[2]);
          spawnHangarShot(rx, ry, rz, ang + sweep + spread, 'vulcan_tracer', 390, { vz: vzFan, life: 0.44, size: 4.2 });
          spawnHangarShot(lx, ly, lz, ang - sweep - spread, 'vulcan_tracer', 390, { vz: vzFan, life: 0.44, size: 4.2 });
          if (hangarVulcanStep % 2 === 0) sfx.playAutocannon(true);
          hangarVulcanStep++;
          hangarVulcanCd = 0.065;
        }
      }
      if (hangarShotCd <= 0 && hangarShotBudget > 0 && (w !== 'melee' || !!PLAYABLE_UNITS[hItem.id]?.builtin2) && w !== 'whip' && w !== 'scatter') {
        let didFire = true;
        if (hItem.isSpaceUnit) {
          const rotH = buildRot3(ang - Math.PI * 0.5);
          const sc = hItem.hangarScale || 0.72;
          const hx = MAP_CX, hy = MAP_CY, hz = 10 + Math.sin(state.time * 2.0) * 1.8;
          const toW = (lx, ly, lz) => {
            const v = transformVec3(rotH, lx * sc, ly * sc, lz * sc);
            return [hx + v.x, hy + v.y, hz + v.z];
          };
          if (hItem.isShip) {
            const sRig = getSeedShipHangarRig(hItem.id);
            if (sRig.firing) {
              if (!hangarBeamSfxPlayed && w !== 'ag_ciws' && w !== 'et_miss' && w !== 'nz_miss' && w !== 'ag_vls' && w !== 'nl_miss') {
                hangarBeamSfxPlayed = true;
                sfx.playBeamMagnum();
              }
              // Fire rocket/missile salvos for missile/all demos across all 5 SEED warships!
              const missDemo = (
                (hItem.id === 'ship_archangel' && w === 'aa_all') ||
                (hItem.id === 'ship_eternal' && (w === 'et_miss' || w === 'et_all')) ||
                (hItem.id === 'ship_nazca' && (w === 'nz_miss' || w === 'nz_all')) ||
                (hItem.id === 'ship_agamemnon' && (w === 'ag_vls' || w === 'ag_all')) ||
                (hItem.id === 'ship_nelson' && (w === 'nl_miss' || w === 'nl_all'))
              );
              if (missDemo) {
                const bays = hItem.id === 'ship_archangel' ? [[23.0, -37.0, 6.3], [13.8, -37.0, 6.3]]
                  : hItem.id === 'ship_eternal' ? [[26.5, 7.2, 6.8], [32.0, -10.0, 7.4]]
                  : hItem.id === 'ship_nazca' ? [[31.4, -4.5, 4.5], [24.0, 2.0, 10.2]]
                  : hItem.id === 'ship_agamemnon' ? [[6.2, 26.2, 5.1], [6.8, 27.6, 5.1]]
                  : [[5.6, 28.0, -3.2], [7.0, 28.0, -3.2]];
                for (const sgn of [-1, 1]) {
                  for (const [bx, by, bz] of bays) {
                    const [mx, my, mz] = toW(sgn * bx, by, bz);
                    const spreadA = sgn * (0.28 + Math.random() * 0.25);
                    spawnHangarShot(mx, my, mz, ang + spreadA, 'rocket', 255, { vz: 18 + (Math.random() - 0.5) * 26, life: 0.78 });
                  }
                }
                sfx.playMissileLaunch();
                hangarShotCd = 0.52;
              } else {
                didFire = false;
                hangarShotCd = 0.12;
              }
            } else {
              didFire = false;
              hangarShotCd = 0.05;
            }
          } else if (hItem.id === 'ball') {
            const [sx, sy, sz] = toW(0, 12.8, 19.75);
            spawnHangarShot(sx, sy, sz, ang, 'shell', 340, { life: 0.68 });
            sfx.playMissileLaunch();
            hangarShotCd = 0.56;
          } else if (hItem.id === 'oggo') {
            if (w === 'rocket') {
              const [sx1, sy1, sz1] = toW(-9.0, 4.4, 14.0);
              const [sx2, sy2, sz2] = toW(-7.8, 4.4, 12.4);
              spawnHangarShot(sx1, sy1, sz1, ang + (Math.random() - 0.5) * 0.06, 'rocket', 290, { life: 0.72 });
              spawnHangarShot(sx2, sy2, sz2, ang + (Math.random() - 0.5) * 0.06, 'rocket', 290, { life: 0.72 });
              sfx.playMissileLaunch();
              hangarShotCd = 0.56;
            } else {
              const [sx, sy, sz] = toW(5.6, 11.0, 17.9);
              spawnHangarShot(sx, sy, sz, ang + (Math.random() - 0.5) * 0.05, 'bullet', 420, { life: 0.52 });
              sfx.playAutocannon(false);
              hangarShotCd = 0.14;
            }
          }
        } else {
          const uMeta = PLAYABLE_UNITS[hItem.id];
          const hModelId = resolveDisplayModelId(hItem.id, w === 'special');
          const pmH = previewMotion(hModelId, MAP_CX, MAP_CY, ang);
          if (w === 'w4') pmH.firePoseSlot = 4;
          else if (w === 'special') pmH.firePoseSlot = 3;
          else if (w === 'melee' && uMeta?.builtin2) pmH.firePoseSlot = 2;
          else if (w === 'rifle') pmH.firePoseSlot = 1;
          const cp = heroModels[hModelId]?.inspection
            ? combatPose(heroModels, hModelId, pmH)
            : null;
          const mList = cp?.muzzles?.length ? cp.muzzles : [[MAP_CX + Math.cos(ang) * 14, MAP_CY + Math.sin(ang) * 14, 16]];
          hangarVulcanStep = (hangarVulcanStep || 0) + 1;
          const [mx, my, mz] = mList[hangarVulcanStep % mList.length];
          const rigBc = heroModels[hItem.id]?.inspection?.beamColors?.[w === 'special' ? 'slot3' : 'slot1'];
          if (w === 'w4' && uMeta?.builtin4) {
            const b4 = uMeta.builtin4;
            if (b4.weapon === 'asr' || b4.seedCannon) {
              const origins = (b4.twin || mList.length >= 2)
                ? (mList.length >= 2 ? [mList[0], mList[1]] : (() => {
                    const px = -Math.sin(ang), py = Math.cos(ang);
                    return [[mx - px * 8, my - py * 8, mz], [mx + px * 8, my + py * 8, mz]];
                  })())
                : [[mx, my, mz]];
              for (const [ox, oy, oz] of origins) {
                spawnHangarShot(ox, oy, oz, ang, 'beam', 1900, {
                  seedCannon: true, maxDist: 255, holdDur: 0.30,
                  width: b4.beamWidth || 2.4, length: 255,
                  life: 255 / 1900 + 0.30,
                  colOut: 'rgba(255,48,88,0.42)', colIn: '#ff2230',
                });
              }
              sfx.playBeamMagnum();
              hangarShotCd = 0.85;
            } else {
              didFire = false;
              hangarShotCd = 0.5;
            }
          } else if (w === 'rifle' && uMeta?.boomerangPrimary) {
            const bm = uMeta.boomerangMesh || '1313';
            for (let bi = 0; bi < (uMeta.boomerangCount || 2); bi++) {
              const [ox, oy, oz] = mList[bi % mList.length];
              const side = bi % 2 === 0 ? -1 : 1;
              spawnHangarShot(ox, oy, oz, ang + side * 0.24, 'boomerang', 340, {
                life: 0.95, sdMesh: bm, sdScale: 2.3, turnRate: -side * 0.95,
              });
            }
            sfx.playBeam(false);
            hangarShotCd = Math.max(0.75, uMeta.baseFireCd || 0.85);
          } else if (w === 'rifle' && uMeta?.missilePrimary) {
            const cnt = uMeta.missilePrimaryCount || 1;
            const sdMesh = uMeta.missilePrimaryMesh || '1312';
            const pm = pickSdProjectileMesh(hItem.id, 'slot1', sdMesh);
            for (let k = 0; k < cnt; k++) {
              const [ox, oy, oz] = mList[(hangarVulcanStep + k) % mList.length];
              const fan = cnt > 1 ? ((k - (cnt - 1) * 0.5) * 0.22) : 0;
              spawnHangarShot(ox, oy, oz, ang + fan, 'rocket', 300, {
                life: 0.82, vz: 22 + k * 12, sdMesh, sdScale: pm.sdScale,
              });
            }
            sfx.playMissileLaunch();
            hangarShotCd = Math.max(0.45, uMeta.baseFireCd || 0.58);
          } else if (w === 'rifle' && uMeta?.beam) {
            const isSeed = !!uMeta.beam.seedCannon;
            const isGreenC = !!uMeta.beam.greenCannon;
            const bc = uMeta.beam.color || rigBc || [1.0, 0.24, 0.65];
            const rgb255 = `${Math.round(bc[0] * 255)},${Math.round(bc[1] * 255)},${Math.round(bc[2] * 255)}`;
            const origins = (uMeta.twinPrimary && mList.length >= 2) ? [mList[0], mList[1]] : [[mx, my, mz]];
            for (const [ox, oy, oz] of origins) {
              if (isSeed) {
                spawnHangarShot(ox, oy, oz, ang, 'beam', 1900, {
                  maxDist: 255, holdDur: 0.30,
                  length: 255,
                  width: uMeta.beam.width || 2.4,
                  life: 255 / 1900 + 0.30,
                  isZeonBeam: false,
                  seedCannon: true,
                  colOut: `rgba(${rgb255},0.42)`,
                  colIn: `rgb(${rgb255})`,
                });
              } else if (isGreenC) {
                spawnHangarShot(ox, oy, oz, ang, 'beam', 1850, {
                  maxDist: 250, holdDur: uMeta.beam.holdDur ?? 0.26,
                  length: 250,
                  width: uMeta.beam.width || 1.72,
                  life: 250 / 1850 + (uMeta.beam.holdDur ?? 0.26),
                  isZeonBeam: true,
                  greenCannon: true,
                  colOut: 'rgba(42,255,128,0.44)',
                  colIn: '#38ff84',
                });
              } else {
                const isSpray = !!uMeta.beam.spray;
                spawnHangarShot(ox, oy, oz, ang, 'beam', isSpray ? 580 : 680, {
                  length: uMeta.beam.length || (isSpray ? 34 : 108),
                  width: uMeta.beam.width || (isSpray ? 1.05 : 1.15),
                  life: isSpray ? 0.34 : 0.40,
                  isZeonBeam: bc[1] > bc[0],
                  seedCannon: false,
                  colOut: `rgba(${rgb255},0.42)`,
                  colIn: `rgb(${rgb255})`,
                });
              }
            }
            if (isSeed || isGreenC) sfx.playBeamMagnum();
            else sfx.playBeam(true);
            hangarShotCd = Math.max((isSeed || isGreenC) ? 0.78 : 0.28, uMeta.baseFireCd || 0.56);
          } else if (w === 'rifle' && uMeta?.railgunPrimary) {
            const pm = pickSdProjectileMesh(hItem.id, 'slot1', '2096');
            const origins = (uMeta.twinPrimary && mList.length >= 2) ? [mList[0], mList[1]] : [[mx, my, mz]];
            for (const [ox, oy, oz] of origins) {
              spawnHangarShot(ox, oy, oz, ang, 'slug', 600, { life: 0.56, sdMesh: pm.sdMesh, sdScale: Math.max(1.3, pm.sdScale * 0.8) });
            }
            sfx.playAutocannon(true);
            hangarShotCd = Math.max(0.36, uMeta.baseFireCd || 0.58);
          } else if (w === 'rifle' && uMeta?.explosivePrimary) {
            const pm = pickSdProjectileMesh(hItem.id, 'slot1', '1312');
            spawnHangarShot(mx, my, mz, ang, 'rocket', 320, { life: 0.72, sdMesh: pm.sdMesh, sdScale: pm.sdScale });
            sfx.playMissileLaunch();
            hangarShotCd = Math.max(0.32, uMeta.baseFireCd || 0.56);
          } else if (w === 'rifle' && uMeta?.shotgunPellets) {
            for (let pi = 0; pi < uMeta.shotgunPellets; pi++) {
              const spread = (pi - (uMeta.shotgunPellets - 1) * 0.5) * 0.065;
              spawnHangarShot(mx, my, mz, ang + spread, 'bullet', 430, { life: 0.34 });
            }
            sfx.playShotgun();
            hangarShotCd = 0.56;
          } else if (w === 'rifle' && uMeta?.primaryBurst > 1) {
            const origins = (uMeta.twinPrimary && mList.length >= 2) ? [mList[0], mList[1]] : [[mx, my, mz]];
            for (const [ox, oy, oz] of origins) {
              spawnHangarShot(ox, oy, oz, ang + (Math.random() - 0.5) * 0.025, 'twin_shell', 480, { life: 0.48, size: 9.2 });
            }
            sfx.playAutocannon(true);
            hangarShotCd = uMeta.primaryBurstInterval || 0.08;
          } else if (w === 'melee' && uMeta?.builtin2) {
            const b2 = uMeta.builtin2;
            if (b2.weapon === 'missile') {
              const pm = pickSdProjectileMesh(hItem.id, 'slot3', '1312');
              for (let k = 0; k < (b2.count || 6); k++) {
                const [ox, oy, oz] = mList[k % mList.length];
                const fan = (k - ((b2.count || 6) - 1) * 0.5) * 0.14;
                spawnHangarShot(ox, oy, oz, ang + fan, 'rocket', 290, {
                  life: 0.88, vz: 28 + (k % 3) * 14, sdMesh: pm.sdMesh, sdScale: pm.sdScale,
                });
              }
              sfx.playMissileLaunch();
              hangarShotCd = 0.52;
            } else if (b2.weapon === 'bazooka') {
              const pm = pickSdProjectileMesh(hItem.id, 'slot1', '0435');
              spawnHangarShot(mx, my, mz, ang, 'rocket', 310, { life: 0.78, sdMesh: pm.sdMesh, sdScale: pm.sdScale });
              sfx.playMissileLaunch();
              hangarShotCd = 0.68;
            } else if (b2.weapon === 'shotgun') {
              const pCnt = b2.count || 9;
              const pLife = 0.34 * (b2.rangeMult || 1.5);
              for (let pi = 0; pi < pCnt; pi++) {
                const spread = (pi - (pCnt - 1) * 0.5) * 0.055;
                spawnHangarShot(mx, my, mz, ang + spread, 'bullet', 480, { life: pLife });
              }
              sfx.playShotgun();
              hangarShotCd = 0.72;
            } else if (b2.seedCannon) {
              spawnHangarShot(mx, my, mz, ang, 'beam', 1900, {
                seedCannon: true, maxDist: 255, holdDur: 0.30,
                width: b2.beamWidth || 2.3, length: 255,
                life: 255 / 1900 + 0.30,
                colOut: 'rgba(255,48,88,0.42)', colIn: '#ff2230',
              });
              sfx.playBeamMagnum();
              hangarShotCd = 0.80;
            }
          } else if (w === 'special' && uMeta?.builtin3) {
            const bw = uMeta.builtin3.weapon;
            if (bw === 'boomerang') {
              const bm = uMeta.builtin3.mesh || '2226';
              const cnt = uMeta.builtin3.count || 2;
              for (let bi = 0; bi < cnt; bi++) {
                const [ox, oy, oz] = mList[bi % mList.length];
                const side = bi % 2 === 0 ? -1 : 1;
                spawnHangarShot(ox, oy, oz, ang + side * 0.24, 'boomerang', 340, {
                  life: 0.95, sdMesh: bm, sdScale: 2.3, turnRate: -side * 0.95,
                });
              }
              sfx.playBeam(false);
              hangarShotCd = 0.85;
            } else if (bw === 'vulcan') {
              if (uMeta.builtin3.headTwin) {
                const perpX = -Math.sin(ang), perpY = Math.cos(ang);
                const hcx = MAP_CX + Math.cos(ang) * 5.5, hcy = MAP_CY + Math.sin(ang) * 5.5, hcz = 23.5;
                spawnHangarShot(hcx + perpX * 3.4, hcy + perpY * 3.4, hcz, ang + (Math.random() - 0.5) * 0.03, 'vulcan_tracer', uMeta.builtin3.speed || 680, { life: 0.45, size: 4.6 });
                spawnHangarShot(hcx - perpX * 3.4, hcy - perpY * 3.4, hcz, ang + (Math.random() - 0.5) * 0.03, 'vulcan_tracer', uMeta.builtin3.speed || 680, { life: 0.45, size: 4.6 });
                hangarShotCd = uMeta.builtin3.burstInterval || 0.082;
              } else {
                const [ox, oy, oz] = mList[0] || [mx, my, mz];
                spawnHangarShot(ox, oy, oz, ang + (Math.random() - 0.5) * 0.04, 'vulcan_tracer', uMeta.builtin3.speed || 740, { life: 0.45, size: 4.4 });
                hangarShotCd = uMeta.builtin3.burstInterval || 0.055;
              }
              sfx.playAutocannon(true);
            } else if (bw === 'missile' && mList.length >= 4) {
              const pm = pickSdProjectileMesh(hItem.id, 'slot3', '1312');
              for (let k = 0; k < 6; k++) {
                const [ox, oy, oz] = mList[(hangarVulcanStep + k) % mList.length];
                const fan = (k - 2.5) * 0.14;
                spawnHangarShot(ox, oy, oz, ang + fan, 'rocket', 290, {
                  life: 0.88, vz: 28 + (k % 3) * 14, sdMesh: pm.sdMesh, sdScale: pm.sdScale,
                });
              }
              sfx.playMissileLaunch();
              hangarShotCd = 0.52;
            } else if (uMeta.builtin3.homingBeam) {
              spawnHangarShot(mx, my, mz, ang, 'beam', 900, {
                homingBeam: true,
                beamPts: [{ x: mx, y: my, z: mz }],
                turnRate: 1.05,
                maxDist: 250, holdDur: 0.32,
                width: uMeta.builtin3.beamWidth || 2.15,
                length: 250,
                life: 250 / 900 + 0.35,
                colOut: 'rgba(255,48,88,0.44)',
                colIn: '#ff2230',
              });
              sfx.playBeamMagnum();
              hangarShotCd = 0.82;
            } else if (uMeta.builtin3.beamBolt) {
              spawnHangarShot(mx, my, mz, ang, 'beam', 760, {
                length: uMeta.builtin3.beamLength || 138,
                width: uMeta.builtin3.beamWidth || 1.55,
                life: 0.45,
                isZeonBeam: true, seedCannon: false,
                colOut: 'rgba(42,255,128,0.44)', colIn: '#38ff84',
              });
              sfx.playBeam(false);
              hangarShotCd = 0.65;
            } else if (uMeta.builtin3.greenCannon) {
              const origins = (uMeta.builtin3.twin || mList.length === 2)
                ? (mList.length >= 2 ? [mList[0], mList[1]] : (() => {
                    const px = -Math.sin(ang), py = Math.cos(ang);
                    return [[mx - px * 6, my - py * 6, mz], [mx + px * 6, my + py * 6, mz]];
                  })())
                : [[mx, my, mz]];
              for (const [ox, oy, oz] of origins) {
                spawnHangarShot(ox, oy, oz, ang, 'beam', 1850, {
                  greenCannon: true,
                  maxDist: 250, holdDur: 0.26,
                  width: uMeta.builtin3.beamWidth || 1.72,
                  length: 250,
                  life: 250 / 1850 + 0.26,
                  colOut: 'rgba(42,255,128,0.44)',
                  colIn: '#38ff84',
                });
              }
              sfx.playBeamMagnum();
              hangarShotCd = 0.78;
            } else if (uMeta.builtin3.seedCannon) {
              const origins = (uMeta.builtin3.twin || mList.length === 2)
                ? (mList.length >= 2 ? [mList[0], mList[1]] : (() => {
                    const px = -Math.sin(ang), py = Math.cos(ang);
                    return [[mx - px * 6, my - py * 6, mz], [mx + px * 6, my + py * 6, mz]];
                  })())
                : [[mx, my, mz]];
              for (const [ox, oy, oz] of origins) {
                spawnHangarShot(ox, oy, oz, ang, 'beam', 1900, {
                  seedCannon: true,
                  maxDist: 255, holdDur: 0.30,
                  width: uMeta.builtin3.beamWidth || 2.3,
                  length: 255,
                  life: 255 / 1900 + 0.30,
                  colOut: 'rgba(255,48,88,0.42)',
                  colIn: '#ff2230',
                });
              }
              sfx.playBeamMagnum();
              hangarShotCd = 0.80;
            } else if (bw === 'salvo5') {
              const cnt = uMeta.builtin3.count || 5;
              for (let si = 0; si < cnt; si++) {
                const [ox, oy, oz] = mList[si % mList.length];
                const fan = (si - (cnt - 1) * 0.5) * 0.06;
                spawnHangarShot(ox, oy, oz, ang + fan, 'beam', 620, {
                  length: 42, width: 1.15, life: 0.36,
                  isZeonBeam: true, seedCannon: false,
                  colOut: 'rgba(42,255,128,0.44)', colIn: '#38ff84',
                });
              }
              sfx.playBeam(false);
              hangarShotCd = 0.72;
            } else if (bw === 'whip' || bw === 'rush' || bw === 'funnel') {
              didFire = false;
              hangarShotCd = 0.5;
            } else {
              const fallback = bw === 'missile' ? '1312' : (bw === 'bazooka' ? '0435' : '2096');
              const pm = pickSdProjectileMesh(hItem.id, 'slot3', uMeta.builtin3.mesh || fallback);
              const sdMesh = uMeta.builtin3.mesh || pm.sdMesh;
              const isRail = !!uMeta.builtin3.railgun;
              if ((uMeta.builtin3.burst || 0) > 1) {
                const [ox, oy, oz] = mList[hangarVulcanStep % mList.length];
                spawnHangarShot(ox, oy, oz, ang, 'slug', isRail ? 640 : 460, { life: isRail ? 0.56 : 0.62, sdMesh, sdScale: pm.sdScale });
                sfx.playAutocannon(true);
                hangarShotCd = uMeta.builtin3.burstInterval || 0.085;
              } else {
                const origins = (uMeta.builtin3.twin || mList.length === 2)
                  ? (mList.length >= 2 ? [mList[0], mList[1]] : (() => {
                      const px = -Math.sin(ang), py = Math.cos(ang);
                      return [[mx - px * 6, my - py * 6, mz], [mx + px * 6, my + py * 6, mz]];
                    })())
                  : [[mx, my, mz]];
                for (const [ox, oy, oz] of origins) {
                  if (bw === 'bazooka' || bw === 'missile') {
                    spawnHangarShot(ox, oy, oz, ang, 'rocket', 310, { life: 0.78, sdMesh, sdScale: pm.sdScale });
                  } else {
                    spawnHangarShot(ox, oy, oz, ang, 'slug', isRail ? 640 : 460, { life: isRail ? 0.56 : 0.62, sdMesh, sdScale: pm.sdScale });
                  }
                }
                if (bw === 'bazooka' || bw === 'missile') sfx.playMissileLaunch();
                else if (isRail) sfx.playAutocannon(true);
                else sfx.playBeamMagnum();
                hangarShotCd = 0.68;
              }
            }
          } else if (w === 'rifle' && uMeta?.isNonHumanoid && heroModels[hItem.id]?.inspection?.projectiles?.slot1?.mesh) {
            const pm = pickSdProjectileMesh(hItem.id, 'slot1', '1312');
            spawnHangarShot(mx, my, mz, ang, 'rocket', 300, { life: 0.72, sdMesh: pm.sdMesh, sdScale: pm.sdScale });
            sfx.playMissileLaunch();
            hangarShotCd = 0.28;
          } else {
            spawnHangarShot(mx, my, mz, ang + (Math.random() - 0.5) * 0.05, 'bullet', 460, { life: 0.48 });
            sfx.playAutocannon(false);
            hangarShotCd = 0.09;
          }
        }
        if (didFire) hangarShotBudget = Math.max(0, hangarShotBudget - 1);
      }
    }
    for (let i = hangarShots.length - 1; i >= 0; i--) {
      const s = hangarShots[i];
      s.age += dt;
      if (s.seedCannon || s.greenCannon || s.homingBeam) {
        if (!s.stopped) {
          if (s.homingBeam && s.turnRate) {
            const c = Math.cos(s.turnRate * dt), sn = Math.sin(s.turnRate * dt);
            const nvx = s.vx * c - s.vy * sn, nvy = s.vx * sn + s.vy * c;
            s.vx = nvx; s.vy = nvy;
          }
          s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
          if (s.homingBeam && s.beamPts) {
            const lastPt = s.beamPts[s.beamPts.length - 1];
            if (!lastPt || Math.hypot(s.x - lastPt.x, s.y - lastPt.y) >= 8) {
              s.beamPts.push({ x: s.x, y: s.y, z: s.z });
            }
          }
          const dist = Math.hypot(s.x - s.ox, s.y - s.oy);
          const maxD = s.maxDist || 255;
          if (dist >= maxD) {
            const k = maxD / (dist || 1);
            if (!s.homingBeam) {
              s.x = s.ox + (s.x - s.ox) * k;
              s.y = s.oy + (s.y - s.oy) * k;
              s.z = s.oz + (s.z - s.oz) * k;
            }
            s.stopped = true;
            s.life = s.age + (s.holdDur || 0.30);
          }
        }
        if (s.age >= s.life) swapRemoveAt(hangarShots, i);
        continue;
      }
      if (s.turnRate) {
        const c = Math.cos(s.turnRate * dt), sn = Math.sin(s.turnRate * dt);
        const nvx = s.vx * c - s.vy * sn, nvy = s.vx * sn + s.vy * c;
        s.vx = nvx; s.vy = nvy;
      }
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (s.age >= s.life) swapRemoveAt(hangarShots, i);
    }
    // Live Hangar DRAGOON Funnel Showcase (O16022 Providence): scatter, fire weak green spray beams, then recall!
    if (hangarFunnels.length > 0) {
      const tDemoF = Math.max(0, state.time - state.hangarAttackStart);
      const recalling = tDemoF >= 2.9 || state.hangarAttackTimer <= 0.85 || (state.hangarWeapon !== 'special' && state.hangarWeapon !== 'w4');
      for (let i = hangarFunnels.length - 1; i >= 0; i--) {
        const f = hangarFunnels[i];
        f.age += dt;
        const txF = recalling ? MAP_CX : f.goalX;
        const tyF = recalling ? MAP_CY : f.goalY;
        const tzF = recalling ? 22 : f.goalZ + Math.sin(state.time * 4 + i) * 3.5;
        const spdK = recalling ? 7.5 : 4.2;
        f.x = lerp(f.x, txF, Math.min(1, dt * spdK));
        f.y = lerp(f.y, tyF, Math.min(1, dt * spdK));
        f.z = lerp(f.z, tzF, Math.min(1, dt * spdK));
        f.yaw = recalling
          ? Math.atan2(tyF - f.y, txF - f.x)
          : Math.atan2(Math.sin(state.time * 1.4 + i) * 40, Math.cos(state.time * 1.1 + i) * 40);
        if (!recalling && tDemoF > 0.35) {
          f.fireCd -= dt;
          if (f.fireCd <= 0) {
            f.fireCd = 0.65 + Math.random() * 0.55;
            const aimOut = Math.atan2(f.y - MAP_CY, f.x - MAP_CX) + (Math.random() - 0.5) * 1.1;
            hangarShots.push({
              kind: 'beam', x: f.x, y: f.y, z: f.z, ox: f.x, oy: f.y, oz: f.z,
              vx: Math.cos(aimOut) * 560, vy: Math.sin(aimOut) * 560, vz: -18,
              sdMesh: null, sdScale: 1.0, turnRate: 0, maxDist: 0, holdDur: 0, stopped: false,
              age: 0, life: 0.28, size: 0, length: 34, width: 1.05,
              isZeonBeam: true, seedCannon: false, greenCannon: false, homingBeam: false, beamPts: null, seedPhase: 0,
              colOut: 'rgba(42,255,128,0.44)', colIn: '#38ff84',
            });
            if (Math.random() < 0.45) sfx.playBeam(true);
          }
        }
        if (recalling && Math.hypot(f.x - MAP_CX, f.y - MAP_CY) < 10) {
          swapRemoveAt(hangarFunnels, i);
        }
      }
      if (state.hangarAttackTimer <= 0 && hangarFunnels.length > 0 && state.hangarWeapon !== 'special' && state.hangarWeapon !== 'w4') {
        hangarFunnels = [];
      }
    }
    // Live Hangar Fatum-00 Showcase (O15071 Justice): launch forward, roam firing twin green sprays, then return!
    if (hangarFatum) {
      const ff = hangarFatum;
      ff.age += dt;
      if (ff.age < 0.30) {
        const u = clamp(ff.age / 0.30, 0, 1);
        ff.x = lerp(ff.startX, ff.endX, 1 - (1 - u) * (1 - u));
        ff.y = lerp(ff.startY, ff.endY, 1 - (1 - u) * (1 - u));
      } else if (ff.age < 3.6 && state.hangarWeapon === 'w4') {
        ff.retargetCd -= dt;
        if (ff.retargetCd <= 0) {
          ff.retargetCd = 1.0;
          const ra = Math.random() * Math.PI * 2;
          ff.goalX = MAP_CX + Math.cos(ra) * (58 + Math.random() * 28);
          ff.goalY = MAP_CY + Math.sin(ra) * (58 + Math.random() * 28);
          ff.goalZ = 22 + Math.random() * 14;
        }
        ff.x = lerp(ff.x, ff.goalX, Math.min(1, dt * 4.2));
        ff.y = lerp(ff.y, ff.goalY, Math.min(1, dt * 4.2));
        ff.z = lerp(ff.z, ff.goalZ, Math.min(1, dt * 4.2));
        const aimOut = Math.atan2(ff.y - MAP_CY, ff.x - MAP_CX);
        ff.yaw = lerpAngle(ff.yaw, aimOut, Math.min(1, dt * 8));
        ff.fireCd -= dt;
        if (ff.fireCd <= 0) {
          ff.fireCd = 0.52;
          const px = -Math.sin(ff.yaw) * 6, py = Math.cos(ff.yaw) * 6;
          for (const sg of [-1, 1]) {
            hangarShots.push({
              kind: 'beam', x: ff.x + px * sg, y: ff.y + py * sg, z: ff.z, ox: ff.x + px * sg, oy: ff.y + py * sg, oz: ff.z,
              vx: Math.cos(ff.yaw) * 580, vy: Math.sin(ff.yaw) * 580, vz: -14,
              sdMesh: null, sdScale: 1.0, turnRate: 0, maxDist: 0, holdDur: 0, stopped: false,
              age: 0, life: 0.28, size: 0, length: 34, width: 1.05,
              isZeonBeam: true, seedCannon: false, greenCannon: false, homingBeam: false, beamPts: null, seedPhase: 0,
              colOut: 'rgba(42,255,128,0.44)', colIn: '#38ff84',
            });
          }
          sfx.playBeam(true);
        }
      } else {
        ff.x = lerp(ff.x, MAP_CX, Math.min(1, dt * 6.5));
        ff.y = lerp(ff.y, MAP_CY, Math.min(1, dt * 6.5));
        ff.z = lerp(ff.z, 20, Math.min(1, dt * 6.5));
        ff.yaw = Math.atan2(MAP_CY - ff.y, MAP_CX - ff.x);
        if (Math.hypot(ff.x - MAP_CX, ff.y - MAP_CY) < 12 || ff.age > 4.6) hangarFatum = null;
      }
    }
    // Frame the 3D MS or Giant Warship dead-center inside the narrower LEFT ~37.5% blueprint viewport at ANY zoom/aspect!
    const compact = window.innerWidth <= 920 || window.innerHeight <= 540;
    const xOffset = (LOGICAL_W * (compact ? 0.295 : 0.295)) / Math.max(1.0, state.zoom);
    state.camX = lerp(state.camX, MAP_CX + xOffset, Math.min(1, dt * 8));
    state.camY = lerp(state.camY, MAP_CY - (hItem?.isShip ? 6 : 14), Math.min(1, dt * 8));
    return;
  }
  if (state.mode !== 'playing') {
    state.camX = MAP_CX + Math.sin(state.time * 0.18) * 55;
    state.camY = MAP_CY + Math.cos(state.time * 0.14) * 35;
    return;
  }
  if (state.paused) {
    // Freeze right on the current battlefield frame during Wave Supply Drop / Game Over!
    return;
  }

  // 3-Second Battle Start Countdown (white "戰鬥開始" + 3..2..1 before combat unlocks!)
  if (state.countdownTimer > 0) {
    const prevSec = Math.ceil(state.countdownTimer);
    state.countdownTimer = Math.max(0, state.countdownTimer - dt);
    const curSec = Math.ceil(state.countdownTimer);
    if (curSec > 0 && curSec < prevSec) sfx.playHitClank();
    state.camX = lerp(state.camX, clamp(mech.x, 240, WORLD_W - 240), Math.min(1, dt * 6));
    state.camY = lerp(state.camY, clamp(mech.y - 115, 210, WORLD_H - 210), Math.min(1, dt * 6));
    if (state.countdownTimer <= 0) {
      state.goFlashTimer = 0.85;
      sfx.playQuickBoost();
      const fac = FACTIONS[state.faction];
      state.waveBannerTimer = 2.4;
      state.waveBannerText = t('banner.wave1', { enemy: t(`fac.enemy.${state.faction}`) });
    }
    return;
  }
  if (state.goFlashTimer > 0) state.goFlashTimer = Math.max(0, state.goFlashTimer - dt);

  if (state.hitstop > 0) { state.hitstop -= dt; return; }

  state.waveBannerTimer = Math.max(0, state.waveBannerTimer - dt);
  if (state.bonusBuffTimer > 0 && !state.upgradePending) {
    state.bonusBuffTimer -= dt;
    if (state.bonusBuffTimer <= 0) {
      state.bonusBuffTimer = 0;
      if (!state.gameOver && state.mode === 'playing' && state.bonusBuffQueue > 0 && !state.paused) {
        openWaveUpgrade(true);
        return;
      }
    }
  }
  if (state.upgradeTimer > 0) {
    state.upgradeTimer -= dt;
    if (state.upgradeTimer <= 0) {
      state.upgradeTimer = 0;
      state.waveClearing = false;
      if (!state.gameOver && state.mode === 'playing' && state.upgradePending) {
        openWaveUpgrade();
        return;
      }
    } else if (state.waveClearing) {
      // Cinematic 0.35x slow-motion during Wave Clear transition before Supply Drop cards flip in!
      dt *= 0.35;
    }
  }
  for (let i = state.missileMarkers.length - 1; i >= 0; i--) {
    state.missileMarkers[i].life -= dt;
    if (state.missileMarkers[i].life <= 0) swapRemoveAt(state.missileMarkers, i);
  }
  while (delayedBlasts.length > 96) swapRemoveAt(delayedBlasts, 0);
  for (let i = delayedBlasts.length - 1; i >= 0; i--) {
    delayedBlasts[i].delay -= dt;
    if (delayedBlasts[i].delay <= 0) {
      const fn = delayedBlasts[i].fn;
      swapRemoveAt(delayedBlasts, i);
      fn();
    }
  }

  // Endless 4-side reinforcement spawner (scales faster with higher Tier I / II / III difficulty!)
  const activeEnemies = destructibles.reduce((acc, d) => acc + (d.isEnemy && d.hp > 0 ? 1 : 0), 0);
  const diffMult = getDifficultyMult(state.wave);
  const tierBonusCap = state.wave >= 2 ? (getTierDiffRate() > 1.5 ? 2 : (getTierDiffRate() > 1.2 ? 1 : 0)) : 0;
  const maxActive = Math.min(13, 5 + state.wave + tierBonusCap);
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0 && activeEnemies < maxActive) {
    spawnReinforcementUnit();
    state.spawnTimer = Math.max(1.15, (4.2 - state.wave * 0.35) / Math.sqrt(diffMult));
  }

  // Cursor & FCS Lock-On (Mobile Touch Auto-Aim OR Gamepad OR PC Semi-Auto Mode!)
  if (isSemiAutoAimEnabled()) {
    const rsLen = state.gamepadActive ? Math.hypot(state.gpAimX, state.gpAimY) : 0;
    const hasManualStickAim = rsLen > 0.22;
    const stickAimA = hasManualStickAim ? Math.atan2(state.gpAimY, state.gpAimX) : 0;

    let bestVisible = null, bestVisScore = Infinity;
    let bestAny = null, bestAnyScore = Infinity;
    for (const t of destructibles) {
      const isHostileShip = t.isWarship && !t.isFriendly;
      if ((!t.isEnemy && !isHostileShip) || t.hp <= 0) continue;
      if ((t.stealthTimer || 0) > 0) continue; // Cloaked Blitz breaks auto-lock!
      const dx = t.x - mech.x, dy = t.y - mech.y;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq > 540 * 540) continue;
      let score = Math.sqrt(distanceSq);
      if (isHostileShip && !t.isWhiteBase) score += 95;
      if (hasManualStickAim) {
        const angDiff = Math.abs(wrapAngle(Math.atan2(dy, dx) - stickAimA));
        if (angDiff > 0.62) continue; // ~35° Right-Stick directional lock cone
        score *= 0.65 + angDiff * 1.4;
      }
      if (score >= bestVisScore) continue;
      if (score < bestAnyScore) { bestAnyScore = score; bestAny = t; }
      const sp = worldToScreen(t.x, t.y, t.z + t.height * 0.5, state.camX, state.camY, state.zoom);
      if (sp.x >= 14 && sp.x <= LOGICAL_W - 14 && sp.y >= 14 && sp.y <= LOGICAL_H - 14) {
        bestVisScore = score;
        bestVisible = t;
      }
    }
    const bestEnemy = bestVisible || bestAny;
    if (bestEnemy) {
      state.lockedTarget = bestEnemy;
      state.mouseGroundX = bestEnemy.x;
      state.mouseGroundY = bestEnemy.y;
      state.mouseGroundZ = bestEnemy.z;
      const sp = worldToScreen(bestEnemy.x, bestEnemy.y, bestEnemy.z + bestEnemy.height * 0.5, state.camX, state.camY, state.zoom);
      state.mouseScreenX = sp.x;
      state.mouseScreenY = sp.y;
    } else {
      state.lockedTarget = null;
      const mvX = state.touchMoveX + state.gpMoveX;
      const mvY = state.touchMoveY + state.gpMoveY;
      const jLen = Math.hypot(mvX, mvY);
      const aimA = hasManualStickAim ? stickAimA : (jLen > 0.15 ? Math.atan2(mvY, mvX) : mech.aimYaw);
      state.mouseGroundX = mech.x + Math.cos(aimA) * 110;
      state.mouseGroundY = mech.y + Math.sin(aimA) * 110;
      state.mouseGroundZ = mech.z;
      const sp = worldToScreen(state.mouseGroundX, state.mouseGroundY, mech.z + 18, state.camX, state.camY, state.zoom);
      state.mouseScreenX = sp.x;
      state.mouseScreenY = sp.y;
    }
  } else {
    const curSurf = getCursorSurface(state.mouseScreenX, state.mouseScreenY);
    state.mouseGroundX = curSurf.x;
    state.mouseGroundY = curSurf.y;
    state.mouseGroundZ = curSurf.z;

    // Enlarged PC Reticle Soft-Lock (ringR = 78px): any enemy inside the enlarged reticle auto-locks!
    const lockRadius = Math.max(88, 78 / Math.max(0.45, viewCssW / LOGICAL_W));
    let bestEnemy = null, bestEnemyDistSq = lockRadius ** 2;
    let bestProp = null, bestPropDistSq = (lockRadius * 0.58) ** 2;
    for (const t of destructibles) {
      if (t.hp <= 0 || (t.stealthTimer || 0) > 0) continue; // Cloaked Blitz breaks soft-lock!
      const sp = worldToScreen(t.x, t.y, t.z + t.height * 0.5, state.camX, state.camY, state.zoom);
      const dx = sp.x - state.mouseScreenX, dy = sp.y - state.mouseScreenY;
      const distSq = dx * dx + dy * dy;
      if (t.isEnemy || (t.isWarship && !t.isFriendly)) {
        if (distSq < bestEnemyDistSq) { bestEnemyDistSq = distSq; bestEnemy = t; }
      } else if (distSq < bestPropDistSq) {
        bestPropDistSq = distSq; bestProp = t;
      }
    }
    state.lockedTarget = bestEnemy || bestProp;
  }

  // Player Physics, Reload, Waist Twist Limit & Heavy MS Locomotion
  tickStaggerAndStatus(mech, dt);
  const playerIncap = state.dying || mech.hitstunTimer > 0 || mech.paralysisTimer > 0;
  mech.hitFlash = Math.max(0, mech.hitFlash - dt * 11);
  mech.invulnTimer = Math.max(0, mech.invulnTimer - dt);
  mech.footImpact = Math.max(0, mech.footImpact - dt * 5.6);
  mech.landingSquat = Math.max(0, mech.landingSquat - dt * 3.8);
  mech.qbTimer = Math.max(0, mech.qbTimer - dt);
  mech.qbCooldown = Math.max(0, mech.qbCooldown - dt);
  mech.beamReady=Math.max(0,mech.beamReady-dt);
  mech.fireCooldown = Math.max(0, mech.fireCooldown - dt);
  mech.specialCooldown = Math.max(0, mech.specialCooldown - dt);
  mech.salvoTime=Math.max(0,(mech.salvoTime||0)-dt);
  mech.vulcanCooldown = Math.max(0, mech.vulcanCooldown - dt);
  mech.missileCooldown = Math.max(0, mech.missileCooldown - dt);
  mech.whipCooldown = Math.max(0, mech.whipCooldown - dt);
  mech.whipTime = Math.max(0, mech.whipTime - dt);
  mech.rushCooldown = Math.max(0, (mech.rushCooldown || 0) - dt);
  if ((mech.stealthTimer || 0) > 0) {
    mech.stealthTimer = Math.max(0, mech.stealthTimer - dt);
    if (Math.random() < 0.26) {
      addParticle({
        x: mech.x + (Math.random() - 0.5) * 18,
        y: mech.y + (Math.random() - 0.5) * 18,
        z: mech.z + 6 + Math.random() * 24,
        vx: (Math.random() - 0.5) * 14,
        vy: (Math.random() - 0.5) * 14,
        vz: 12 + Math.random() * 14,
        size: 3.4, sprite: 20, age: 0, life: 0.24,
        r: 0.55, g: 0.90, b: 1.0, alpha: 0.65, emissive: true,
      });
    }
  }
  funnelSfxCd = Math.max(0, funnelSfxCd - dt);
  if (activeFunnels.length === 0) {
    mech.funnelCooldown = Math.max(0, (mech.funnelCooldown || 0) - dt);
  }
  if (mech.funnelActiveTimer > 0) {
    mech.funnelActiveTimer = Math.max(0, mech.funnelActiveTimer - dt);
    if (mech.funnelActiveTimer <= 0) {
      for (const f of activeFunnels) { f.phase = 'recall'; f.recallAge = 0; }
    }
  }
  if (activeFunnels.length > 0) {
    for (let i = activeFunnels.length - 1; i >= 0; i--) {
      const f = activeFunnels[i];
      if (f.phase === 'active') {
        f.retargetTimer -= dt;
        if (f.retargetTimer <= 0) {
          f.retargetTimer = 1.6 + Math.random() * 1.4;
          const ra = Math.random() * Math.PI * 2;
          const rd = 100 + Math.random() * 130;
          f.goalX = clamp(mech.x + Math.cos(ra) * rd, 205, WORLD_W - 205);
          f.goalY = clamp(mech.y + Math.sin(ra) * rd, 205, WORLD_H - 205);
          f.goalZ = 24 + Math.random() * 20;
        }
        const dx = f.goalX - f.x, dy = f.goalY - f.y, dz = f.goalZ - f.z;
        const dGoal = Math.hypot(dx, dy) || 1;
        const desSpd = Math.min(260, dGoal * 2.8);
        f.vx = lerp(f.vx, (dx / dGoal) * desSpd, Math.min(1, dt * 4.5));
        f.vy = lerp(f.vy, (dy / dGoal) * desSpd, Math.min(1, dt * 4.5));
        f.vz = lerp(f.vz, dz * 3.0, Math.min(1, dt * 4.5));
        f.x = clamp(f.x + f.vx * dt, 190, WORLD_W - 190);
        f.y = clamp(f.y + f.vy * dt, 190, WORLD_H - 190);
        f.z = clamp(f.z + f.vz * dt, 18, 56);

        // Pick a random nearby enemy within 480 units and fire weak green spray beams
        let nearby = [];
        for (let j = 0; j < destructibles.length; j++) {
          const t = destructibles[j];
          if ((!t.isEnemy && !(t.isWarship && !t.isFriendly)) || t.hp <= 0) continue;
          if ((t.x - f.x) ** 2 + (t.y - f.y) ** 2 <= 480 * 480) nearby.push(t);
        }
        if (nearby.length > 0) {
          const tgt = nearby[Math.floor(Math.random() * nearby.length)];
          const txT = tgt.x, tyT = tgt.y, tzT = (tgt.z || 0) + (tgt.height || 24) * 0.48;
          const aimF = Math.atan2(tyT - f.y, txT - f.x);
          f.yaw = lerpAngle(f.yaw, aimF, Math.min(1, dt * 10));
          f.fireCd -= dt;
          if (f.fireCd <= 0) {
            f.fireCd = 0.55 + Math.random() * 0.45;
            const bSpd = 1180;
            const dXY = Math.max(12, Math.hypot(txT - f.x, tyT - f.y));
            const vzF = clamp((tzT - f.z) / Math.max(0.03, dXY / bSpd), -220, 220);
            projectiles.push({
              type: 'bullet',
              beam: { length: 34, range: 430, speed: bSpd, width: 1.05, color: f.beamColor || [0.24, 1.0, 0.50], spray: true },
              friendly: true, dmgKind: 'heavy',
              x: f.x, y: f.y, z: f.z,
              vx: Math.cos(aimF) * bSpd, vy: Math.sin(aimF) * bSpd, vz: vzF,
              damage: Math.round((f.dmg || 38) * mech.specialDmgMult),
              age: 0, life: (430 + 34) / bSpd, lit: true,
            });
            addFlashLight(f.x, f.y, f.z, 0.24, 1.0, 0.50, 38, 1.2, 0.06);
            if (funnelSfxCd <= 0) {
              funnelSfxCd = 0.14;
              sfx.playBeam(true);
            }
          }
        } else {
          f.fireCd = Math.max(0, f.fireCd - dt * 0.5);
          if (Math.hypot(f.vx, f.vy) > 10) f.yaw = lerpAngle(f.yaw, Math.atan2(f.vy, f.vx), Math.min(1, dt * 6));
        }
      } else {
        f.recallAge = (f.recallAge || 0) + dt;
        const rx = mech.x - f.x, ry = mech.y - f.y, rz = (mech.z + 24) - f.z;
        const rDist = Math.hypot(rx, ry, rz) || 1;
        const rSpd = 460;
        f.x += (rx / rDist) * Math.min(rDist, rSpd * dt);
        f.y += (ry / rDist) * Math.min(rDist, rSpd * dt);
        f.z += (rz / rDist) * Math.min(rDist, rSpd * dt);
        f.yaw = Math.atan2(ry, rx);
        if (rDist < 14 || f.recallAge > 1.2) {
          swapRemoveAt(activeFunnels, i);
        }
      }
    }
    if (activeFunnels.length === 0 && mech.funnelActiveTimer <= 0) {
      mech.funnelCooldown = mech.funnelMaxCd;
      sfx.playHitClank();
    }
  }
  const rushStartX = mech.x;
  const rushStartY = mech.y;
  const wasRushing = mech.rushTimer > 0;
  const rushB3 = wasRushing ? getActiveUnit().builtin3 : null;
  if (mech.rushTimer > 0) {
    const rSpd = rushB3?.speed || 480;
    mech.rushTimer = Math.max(0, mech.rushTimer - dt);
    mech.vx = mech.rushDirX * rSpd;
    mech.vy = mech.rushDirY * rSpd;
    mech.aimYaw = mech.legYaw = Math.atan2(mech.rushDirY, mech.rushDirX);
    mech.dashBlend = 1.0;
    // Subtle rush particles (emerald green for Stargazer Voiture Lumiere, soft white mist for BuCUE/LaGOWE)
    const isStargazerRush = rushB3?.rushStyle === 'stargazer';
    const side = (Math.random() - 0.5) * 16;
    const px = -mech.rushDirY, py = mech.rushDirX;
    addParticle({
      x: mech.x + px * side - mech.rushDirX * 8,
      y: mech.y + py * side - mech.rushDirY * 8,
      z: mech.z + 6 + Math.random() * 12,
      vx: -mech.rushDirX * (95 + Math.random() * 60),
      vy: -mech.rushDirY * (95 + Math.random() * 60),
      vz: (Math.random() - 0.5) * 12,
      size: 7.0 + Math.random() * 4.5, sprite: 18, rot: mech.aimYaw,
      age: 0, life: 0.16,
      r: isStargazerRush ? 0.24 : 0.92,
      g: isStargazerRush ? 1.0 : 0.97,
      b: isStargazerRush ? 0.54 : 1.0,
      alpha: isStargazerRush ? 0.72 : 0.42, emissive: true,
    });
  }
  mech.axeCooldown = Math.max(0, mech.axeCooldown - dt);
  mech.meleeDashCooldown = Math.max(0, mech.meleeDashCooldown - dt);
  if (mech.weapon !== 2) {
    if (mech.axeSwingTime > 0) {
      // Prevent weapon-swap canceling to spam Strike 1 dash!
      mech.axeCooldown = Math.max(mech.axeCooldown, 0.55);
    }
    mech.axeSwingTime = 0;
    mech.meleeDashTimer = 0;
  }
  if (mech.meleeDashTimer > 0) {
    mech.meleeDashTimer = Math.max(0, mech.meleeDashTimer - dt);
    const rem = Math.hypot(mech.meleeDashTx - mech.x, mech.meleeDashTy - mech.y);
    if (rem <= mech.meleeDashStop) {
      mech.meleeDashTimer = 0;
      mech.vx *= 0.25;
      mech.vy *= 0.25;
    }
  }
  mech.recoilR = Math.max(0, mech.recoilR - dt * 8.5);
  mech.shoot1AnimTimer = Math.max(0, (mech.shoot1AnimTimer || 0) - dt);
  mech.shoot2AnimTimer = Math.max(0, (mech.shoot2AnimTimer || 0) - dt);
  mech.shoot3AnimTimer = Math.max(0, (mech.shoot3AnimTimer || 0) - dt);
  mech.shoot4AnimTimer = Math.max(0, (mech.shoot4AnimTimer || 0) - dt);
  mech.w2Cooldown = Math.max(0, (mech.w2Cooldown || 0) - dt);
  if (mech.w4ReloadTimer > 0) {
    mech.w4ReloadTimer -= dt;
    if (mech.w4ReloadTimer <= 0) {
      const b4 = getActiveUnit().builtin4;
      mech.w4ReloadTimer = 0;
      if (b4) { mech.w4Ammo = mech.w4MaxAmmo = b4.ammo; }
      sfx.playHitClank();
    }
  }
  if (!activeFatum) {
    mech.fatumCooldown = Math.max(0, (mech.fatumCooldown || 0) - dt);
  }
  if (activeFatum) {
    const f = activeFatum;
    if (f.phase === 'launch') {
      const prevX = f.x, prevY = f.y;
      f.launchT += dt;
      const u = clamp(f.launchT / Math.max(0.05, f.launchDur), 0, 1);
      const ease = 1 - Math.pow(1 - u, 2.2);
      f.x = lerp(f.startX, f.endX, ease);
      f.y = lerp(f.startY, f.endY, ease);
      f.z = lerp(mech.z + 18, Math.max(22, mech.z + 24), ease);
      addParticle({
        x: f.x, y: f.y, z: f.z - 2,
        vx: -Math.cos(f.yaw) * 90, vy: -Math.sin(f.yaw) * 90, vz: 0,
        size: 10, growRate: 14, sprite: 18, rot: f.yaw,
        age: 0, life: 0.16, r: 0.96, g: 0.96, b: 1.0, alpha: 0.45, emissive: true,
      });
      const sx = f.x - prevX, sy = f.y - prevY;
      const segLen2 = sx * sx + sy * sy;
      for (let j = 0; j < destructibles.length; j++) {
        const t = destructibles[j];
        if (!t.isEnemy || t.hp <= 0 || f.hitSet.has(t.id)) continue;
        const proj = segLen2 > 1e-4 ? clamp(((t.x - prevX) * sx + (t.y - prevY) * sy) / segLen2, 0, 1) : 0;
        const cx = prevX + sx * proj, cy = prevY + sy * proj;
        const dist = Math.hypot(t.x - cx, t.y - cy);
        if (dist <= (t.radius || 14) + 26) {
          f.hitSet.add(t.id);
          const dmg = Math.round((f.b4?.rushDmg || 220) * mech.specialDmgMult);
          damageDestructible(t, dmg, t.x, t.y, t.z + 14, f.yaw, 240, 'heavy');
        }
      }
      if (u >= 1) {
        f.phase = 'active';
        addWindShockwave(f.x, f.y, 92, 1.35, 220);
      }
    } else if (f.phase === 'active') {
      mech.fatumActiveTimer = Math.max(0, mech.fatumActiveTimer - dt);
      f.retargetTimer -= dt;
      if (f.retargetTimer <= 0) {
        f.retargetTimer = 1.15 + Math.random() * 0.95;
        const ra = Math.random() * Math.PI * 2;
        const rd = 90 + Math.random() * 95;
        f.goalX = clamp(mech.x + Math.cos(ra) * rd, 205, WORLD_W - 205);
        f.goalY = clamp(mech.y + Math.sin(ra) * rd, 205, WORLD_H - 205);
        f.goalZ = 22 + Math.random() * 18;
      }
      const dx = f.goalX - f.x, dy = f.goalY - f.y, dz = f.goalZ - f.z;
      const dGoal = Math.hypot(dx, dy) || 1;
      const desSpd = Math.min(250, dGoal * 2.8);
      f.x = clamp(f.x + (dx / dGoal) * desSpd * dt, 190, WORLD_W - 190);
      f.y = clamp(f.y + (dy / dGoal) * desSpd * dt, 190, WORLD_H - 190);
      f.z = lerp(f.z, f.goalZ, Math.min(1, dt * 4.5));

      let bestTgt = null, bestD2 = 520 * 520;
      for (let j = 0; j < destructibles.length; j++) {
        const t = destructibles[j];
        if ((!t.isEnemy && !(t.isWarship && !t.isFriendly)) || t.hp <= 0) continue;
        const d2 = (t.x - f.x) ** 2 + (t.y - f.y) ** 2;
        if (d2 < bestD2) { bestD2 = d2; bestTgt = t; }
      }
      if (bestTgt) {
        const txT = bestTgt.x, tyT = bestTgt.y, tzT = (bestTgt.z || 0) + (bestTgt.height || 24) * 0.48;
        const aimF = Math.atan2(tyT - f.y, txT - f.x);
        f.yaw = lerpAngle(f.yaw, aimF, Math.min(1, dt * 11));
        f.fireCd -= dt;
        if (f.fireCd <= 0) {
          f.fireCd = 0.48;
          const bSpd = 1180;
          const dXY = Math.max(12, Math.hypot(txT - f.x, tyT - f.y));
          const vzF = clamp((tzT - f.z) / Math.max(0.03, dXY / bSpd), -220, 220);
          const px = -Math.sin(aimF) * 6, py = Math.cos(aimF) * 6;
          for (const sg of [-1, 1]) {
            projectiles.push({
              type: 'bullet',
              beam: { length: 34, range: 430, speed: bSpd, width: 1.05, color: f.b4?.beamColor || [0.24, 1.0, 0.50], spray: true },
              friendly: true, dmgKind: 'heavy',
              x: f.x + px * sg, y: f.y + py * sg, z: f.z,
              vx: Math.cos(aimF) * bSpd, vy: Math.sin(aimF) * bSpd, vz: vzF,
              damage: Math.round((f.b4?.dmg || 44) * mech.specialDmgMult),
              age: 0, life: (430 + 34) / bSpd, lit: true,
            });
          }
          addFlashLight(f.x, f.y, f.z, 0.24, 1.0, 0.50, 44, 1.3, 0.06);
          if (funnelSfxCd <= 0) {
            funnelSfxCd = 0.14;
            sfx.playBeam(true);
          }
        }
      } else {
        f.fireCd = Math.max(0, f.fireCd - dt * 0.5);
        f.yaw = lerpAngle(f.yaw, Math.atan2(dy, dx), Math.min(1, dt * 6));
      }
      if (mech.fatumActiveTimer <= 0) {
        f.phase = 'recall';
        f.recallAge = 0;
      }
    } else {
      f.recallAge = (f.recallAge || 0) + dt;
      const rx = mech.x - f.x, ry = mech.y - f.y, rz = (mech.z + 18) - f.z;
      const rDist = Math.hypot(rx, ry, rz) || 1;
      const rSpd = 460;
      f.x += (rx / rDist) * Math.min(rDist, rSpd * dt);
      f.y += (ry / rDist) * Math.min(rDist, rSpd * dt);
      f.z += (rz / rDist) * Math.min(rDist, rSpd * dt);
      f.yaw = Math.atan2(ry, rx);
      if (rDist < 16 || f.recallAge > 1.1) {
        activeFatum = null;
        mech.fatumCooldown = mech.fatumMaxCd;
        sfx.playHitClank();
      }
    }
  }

  if (mech.reloadTimer > 0) {
    mech.reloadTimer -= dt;
    if (mech.reloadTimer <= 0) { mech.reloadTimer = 0; mech.ammo = mech.maxAmmo; sfx.playHitClank(); }
  }
  if (mech.w2ReloadTimer > 0) {
    mech.w2ReloadTimer -= dt;
    if (mech.w2ReloadTimer <= 0) {
      const b2 = getActiveUnit().builtin2;
      mech.w2ReloadTimer = 0;
      if (b2) { mech.w2Ammo = mech.w2MaxAmmo = b2.ammo; }
      sfx.playHitClank();
    }
  }
  if (mech.twinBazReloadTimer > 0) {
    mech.twinBazReloadTimer -= dt;
    if (mech.twinBazReloadTimer <= 0) {
      const b3 = getActiveUnit().builtin3;
      mech.twinBazReloadTimer = 0;
      if (b3) {
        mech.specialWeapon = b3.weapon;
        mech.specialAmmo = mech.specialMaxAmmo = b3.ammo;
      }
      sfx.playHitClank();
    }
  }

  if (mech.axeSwingTime > 0) {
    mech.axeSwingTime = Math.max(0, mech.axeSwingTime - dt);
    const progress = 1.0 - mech.axeSwingTime / mech.axeSwingDur;
    if (!mech.axeHitApplied && progress >= strikes[mech.axeComboStep].hit) {
      mech.axeHitApplied = true;
      executeMeleeStrikeHit();
    }
    if (mech.axeSwingTime === 0 && mech.axeComboStep < 2) startStrike(mech.axeComboStep+1);
  }

  let ix = playerIncap ? 0 : ((state.keys.has('KeyD') ? 1 : 0) - (state.keys.has('KeyA') ? 1 : 0) + state.touchMoveX + state.gpMoveX);
  let iy = playerIncap ? 0 : ((state.keys.has('KeyS') ? 1 : 0) - (state.keys.has('KeyW') ? 1 : 0) + state.touchMoveY + state.gpMoveY);
  const ilen = Math.hypot(ix, iy);
  if (ilen > 1) { ix /= ilen; iy /= ilen; }

  const inSpace = isSpaceMap();
  const inStageWater = !inSpace && getActiveMap().hasWaterSlow && isInStageWater(mech.x, mech.y) && mech.z <= 3;
  const waterSlowMult = inStageWater ? 0.56 : 1.0;
  const moveSpeed = (inSpace ? 152 : (mech.grounded ? 122 * waterSlowMult : 158)) * mech.speedMult;
  if (inStageWater && Math.hypot(mech.vx, mech.vy) > 15 && Math.random() < 0.42) {
    addRipple(mech.x, mech.y, 26);
    addParticle({
      x: mech.x + (Math.random() - 0.5) * 14, y: mech.y + (Math.random() - 0.5) * 14, z: 1.5,
      vx: -mech.vx * 0.15 + (Math.random() - 0.5) * 20, vy: -mech.vy * 0.15 + (Math.random() - 0.5) * 20,
      vz: 24 + Math.random() * 18, gravity: 110, size: 7, sprite: 28, animStart: 28, animFrames: 4,
      age: 0, life: 0.26, r: 0.85, g: 0.96, b: 1.0, alpha: 0.84,
    });
  }
  const isBraking = ilen === 0;
  const accel = (mech.qbTimer > 0 || mech.axeSwingTime > 0)
    ? 140
    : (inSpace ? (isBraking ? 155 : 460) : (mech.grounded ? (isBraking ? 560 : 420) : 450));
  if (mech.qbTimer <= 0 && mech.axeSwingTime <= 0 && !wasRushing) {
    mech.vx += clamp(ix * moveSpeed - mech.vx, -accel * dt, accel * dt);
    mech.vy += clamp(iy * moveSpeed - mech.vy, -accel * dt, accel * dt);
  } else if (mech.meleeDashTimer <= 0 && !wasRushing) {
    mech.vx *= Math.pow(inSpace ? 0.36 : 0.24, dt);
    mech.vy *= Math.pow(inSpace ? 0.36 : 0.24, dt);
  }

  const pcMap = getActivePcBindMap();
  const wantsHover = !playerIncap && (isInputCodeHeld(pcMap.jump) || state.touchJumpHeld || state.gpJumpHeld) && !mech.overheated && mech.boost > 0.5;
  mech.isHovering = wantsHover;
  if (inSpace) {
    // A Baoa Qu Zero-G: SPACE = AMBAC Vertical-Layer Dodge (surges up to Z=38 to evade Mega-Particle Beams & crossfire!)
    if (wantsHover) {
      mech.boost = Math.max(0, mech.boost - 34 * dt);
      mech.boostRegenDelay = 0.42;
      if (mech.boost <= 0.5) { mech.overheated = true; mech.boostRegenDelay = 1.0; }
      mech.vz = lerp(mech.vz, (MAX_HOVER_ALTITUDE - mech.z) * 7.5, Math.min(1, dt * 12));
    } else {
      const cruiseZ = 12 + Math.sin(state.time * 2.2) * 2.2;
      mech.vz = lerp(mech.vz, (cruiseZ - mech.z) * 5.2, Math.min(1, dt * 10));
    }
    if (mech.boostRegenDelay > 0) mech.boostRegenDelay -= dt;
    else {
      const regenRate = (mech.overheated ? 34 : 52) * mech.boostRegenMult;
      mech.boost = Math.min(mech.maxBoost, mech.boost + regenRate * dt);
      if (mech.overheated && mech.boost >= mech.maxBoost * 0.32) mech.overheated = false;
    }
    mech.x = clamp(mech.x + mech.vx * dt, 180, WORLD_W - 180);
    mech.y = clamp(mech.y + mech.vy * dt, 180, WORLD_H - 180);
    mech.z = clamp(mech.z + mech.vz * dt, 6, MAX_HOVER_ALTITUDE);
    mech.grounded = false;
  } else {
    const maxHoverZ = MAX_HOVER_ALTITUDE;
    if (wantsHover) {
      mech.boost = Math.max(0, mech.boost - 36 * dt);
      mech.boostRegenDelay = 0.45;
      if (mech.boost <= 0.5) { mech.overheated = true; mech.boostRegenDelay = 1.05; }
      const headroom = maxHoverZ - mech.z;
      mech.vz = headroom > 8 ? Math.min(120, mech.vz + 460 * dt) : lerp(mech.vz, clamp(headroom * 5.0, -30, 35), Math.min(1, dt * 12));
      mech.grounded = false;
    } else {
      mech.vz -= 290 * dt;
    }

    if (mech.boostRegenDelay > 0) mech.boostRegenDelay -= dt;
    else {
      const regenRate = (mech.grounded ? (mech.overheated ? 34 : 52) : 9) * mech.boostRegenMult;
      mech.boost = Math.min(mech.maxBoost, mech.boost + regenRate * dt);
      if (mech.overheated && mech.boost >= mech.maxBoost * 0.32) mech.overheated = false;
    }

    const _pbM = getActivePlayableBounds();
    mech.x = clamp(mech.x + mech.vx * dt, _pbM.minX, _pbM.maxX);
    mech.y = clamp(mech.y + mech.vy * dt, _pbM.minY, _pbM.maxY);
    resolveBuildingCollisions(mech, 12);

    const floorZ = getFloorHeightAt(mech.x, mech.y, mech.z);
    const prevMechZ = mech.z;
    mech.z += mech.vz * dt;
    if (mech.z > maxHoverZ) { mech.z = maxHoverZ; if (mech.vz > 0) mech.vz = 0; }
    // Smooth shore climb-out when stepping from deep water onto dry dock/beach
    if (getActiveMap().hasWaterSlow && prevMechZ < -1 && floorZ >= 0 && mech.vz <= 10 && !wantsHover) {
      mech.z = Math.min(floorZ, prevMechZ + 110 * dt);
      mech.vz = 0;
      mech.grounded = mech.z >= floorZ - 0.5;
    } else if (mech.z <= floorZ) {
      if (!mech.grounded && mech.vz < -50) {
        mech.landingSquat = clamp(-mech.vz / 165, 0.45, 1.0);
        triggerMsFootstep(mech, true, 0, true);
      }
      mech.z = floorZ; mech.vz = 0; mech.grounded = true;
    } else if (mech.z > floorZ + 1.5) mech.grounded = false;
    if (getActiveMap().hasWaterSlow && isInStageWater(mech.x, mech.y)) {
      if (prevMechZ > -1 && mech.z <= -1) {
        // Big plunge splash dropping into Onogoro ocean!
        sfx.playFootstep(true, true);
        addRipple(mech.x, mech.y, 48);
        addRipple(mech.x, mech.y, 30);
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
          const sp = 28 + Math.random() * 52;
          addParticle({
            x: mech.x + Math.cos(a) * 8, y: mech.y + Math.sin(a) * 8, z: 1.5,
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 52 + Math.random() * 44,
            gravity: 165, size: 9 + Math.random() * 4, sprite: 28, animStart: 28, animFrames: 4,
            age: 0, life: 0.42 + Math.random() * 0.16, r: 0.86, g: 0.96, b: 1.0, alpha: 0.92,
          });
        }
      } else if (prevMechZ <= 0 && mech.z > 0) {
        // Surface break-out splash boosting out of ocean!
        addRipple(mech.x, mech.y, 34);
        for (let k = 0; k < 6; k++) {
          const a = Math.random() * Math.PI * 2;
          addParticle({
            x: mech.x + Math.cos(a) * 8, y: mech.y + Math.sin(a) * 8, z: 1.5,
            vx: Math.cos(a) * 24, vy: Math.sin(a) * 24, vz: 28 + Math.random() * 20,
            gravity: 150, size: 7, sprite: 28, animStart: 28, animFrames: 4,
            age: 0, life: 0.28, r: 0.82, g: 0.95, b: 1.0, alpha: 0.80,
          });
        }
      }
    }
  }

  if (wasRushing) {
    if (!mech.rushHitSet) mech.rushHitSet = new Set();
    const isStargazerRush = rushB3?.rushStyle === 'stargazer';
    const halfW = rushB3?.hitRadius || (isStargazerRush ? 52 : 42);
    const endX = mech.x + mech.rushDirX * 24;
    const endY = mech.y + mech.rushDirY * 24;
    const segX = endX - rushStartX;
    const segY = endY - rushStartY;
    const segLen2 = segX * segX + segY * segY;
    const rDmg = Math.round((rushB3?.dmg || 320) * mech.specialDmgMult);
    let rushLanded = false;
    for (let j = 0; j < destructibles.length; j++) {
      const t = destructibles[j];
      if (t.hp <= 0 || t.isFriendly || mech.rushHitSet.has(t)) continue;
      if (Math.abs(((t.z || 0) + (t.height || 24) * 0.45) - (mech.z + 14)) > 56) continue;
      const u = segLen2 > 1e-3
        ? clamp(((t.x - rushStartX) * segX + (t.y - rushStartY) * segY) / segLen2, 0, 1)
        : 0;
      const cx = rushStartX + segX * u;
      const cy = rushStartY + segY * u;
      const rr = (t.radius || 14) + halfW;
      if ((t.x - cx) ** 2 + (t.y - cy) ** 2 <= rr * rr) {
        mech.rushHitSet.add(t);
        if (t.isEnemy) {
          t.armorBreakTimer = Math.max(t.armorBreakTimer || 0, 4.0);
        }
        damageTarget(t, rDmg, cx, cy, (t.z || 0) + 16, 185, mech.aimYaw, 'heavy');
        if (t.isEnemy && t.hp > 0) applyMeleeHitstun(t, false);
        addFloatingText(
          t.x, t.y, (t.z || 0) + 34, `${rDmg}`,
          isStargazerRush ? '#52ff9e' : '#ffe07d', 1.08, 0.58
        );
        addParticle({
          x: cx, y: cy, z: (t.z || 0) + 16, vx: 0, vy: 0, vz: 8,
          size: 16, growRate: 95, sprite: 20, age: 0, life: 0.18,
          r: isStargazerRush ? 0.28 : 1.0,
          g: isStargazerRush ? 1.0 : 0.94,
          b: isStargazerRush ? 0.58 : 0.85,
          alpha: 0.92, emissive: true,
        });
        addFlashLight(
          cx, cy, (t.z || 0) + 18,
          isStargazerRush ? 0.30 : 1.0,
          isStargazerRush ? 1.0 : 0.95,
          isStargazerRush ? 0.62 : 0.90,
          85, 2.4, 0.11
        );
        rushLanded = true;
      }
    }
    if (rushLanded) {
      state.shake = Math.min(10, state.shake + 4.2);
      state.hitstop = Math.max(state.hitstop, 0.022);
    }
    if (mech.rushTimer <= 0) {
      mech.vx *= 0.35;
      mech.vy *= 0.35;
      mech.rushHitSet = null;
    }
  }

  // Update A Baoa Qu Drifting Asteroids, Opposing 2x Battle Fleets (15s/30s Respawn), White Base Boss Event & Cross-Fire Mega-Particle Beams!
  if (inSpace) {
    for (const d of destructibles) {
      if (d.hp > 0 && (d.type === 'asteroid' || d.type === 'spaceDebris')) {
        d.x += (d.driftVx || 0) * dt;
        d.y += (d.driftVy || 0) * dt;
        d.yaw += (d.spinSpeed || 0) * dt;
        d.z = 8 + Math.sin(state.time * 1.3 + (d.bobPhase || 0)) * 3.2;
        if (d.x < 195 || d.x > WORLD_W - 195) d.driftVx = -(d.driftVx || 0);
        if (d.y < 195 || d.y > WORLD_H - 195) d.driftVy = -(d.driftVy || 0);
      }
    }

    // 1. Update Opposing 3-Ship Battle Lines (Slow Local Maneuvering + Cross-Fire Mega-Particle Beams & Heavy Artillery!)
    for (const sh of spaceFleet) {
      if (sh.hp <= 0) {
        sh.respawnTimer = Math.max(0, (sh.respawnTimer || 0) - dt);
        if (sh.respawnTimer <= 0) {
          const diff = getDifficultyMult(state.wave);
          const baseHp = (sh.shipClass === 'flagship' ? 2700 : 1400) + (state.wave - 1) * (sh.shipClass === 'flagship' ? 260 : 140);
          sh.maxHp = Math.round(baseHp * (0.72 + 0.28 * diff) * (sh.isFriendly ? 1.35 : 1.0));
          sh.hp = sh.maxHp;
          sh.hitFlash = 0;
          sh.x = sh.homeX;
          sh.y = sh.isFriendly ? (WORLD_H + 140) : -140;
          sh.patrolX = sh.homeX; sh.patrolY = sh.homeY;
          sh.entering = true;
          sh.fireCd = 3.5 + Math.random() * 2.5;
          sh.shellCd = 3.0 + Math.random() * 2.5;
          if (!sh.isFriendly && !destructibles.includes(sh)) destructibles.push(sh);
        }
        continue;
      }
      sh.hitFlash = Math.max(0, (sh.hitFlash || 0) - dt * 6);
      const baseYaw = sh.baseYaw ?? (sh.isFriendly ? -Math.PI * 0.5 : Math.PI * 0.5);
      if (sh.entering) {
        const dyH = sh.homeY - sh.y;
        sh.yaw = baseYaw;
        if (Math.abs(dyH) < 5) { sh.y = sh.homeY; sh.entering = false; }
        else sh.y += Math.sign(dyH) * Math.min(Math.abs(dyH), 95 * dt);
      } else {
        // Slow capital-ship tactical maneuvering within a local patrol pocket (±110 X, ±52 Y around station)!
        sh.patrolCd = (sh.patrolCd || 0) - dt;
        const dpx = (sh.patrolX ?? sh.homeX) - sh.x;
        const dpy = (sh.patrolY ?? sh.homeY) - sh.y;
        const dp = Math.hypot(dpx, dpy);
        if (sh.patrolCd <= 0 || dp < 14) {
          sh.patrolCd = 4.2 + Math.random() * 3.8;
          sh.patrolX = clamp(sh.homeX + (Math.random() - 0.5) * 210, 220, WORLD_W - 220);
          sh.patrolY = clamp(sh.homeY + (Math.random() - 0.5) * 96, sh.isFriendly ? 1285 : 110, sh.isFriendly ? 1425 : 260);
        }
        if (dp > 2) {
          const moveSpd = sh.shipClass === 'flagship' ? 18 : 24;
          sh.x += (dpx / dp) * Math.min(dp, moveSpd * dt);
          sh.y += (dpy / dp) * Math.min(dp, moveSpd * dt);
        }
        // Subtle hull heading swivel toward opposing fleet / player (±18° around base battle-line bearing)
        const desiredYaw = !sh.isFriendly
          ? (baseYaw + clamp(wrapAngle(Math.atan2(mech.y - sh.y, mech.x - sh.x) - baseYaw), -0.32, 0.32))
          : (baseYaw + Math.sin(state.time * 0.35 + sh.phase) * 0.22);
        sh.yaw = lerpAngle(sh.yaw, desiredYaw, Math.min(1, dt * 0.9));
      }
      sh.z = 14 + Math.sin(state.time * 0.75 + sh.phase) * 3.0;
      if (sh.hp < sh.maxHp * 0.45) {
        sh.smokeCd = (sh.smokeCd || 0) - dt;
        if (sh.smokeCd <= 0) {
          sh.smokeCd = 0.22;
          addParticle({
            x: sh.x + (Math.random() - 0.5) * 44, y: sh.y + (Math.random() - 0.5) * 36, z: sh.z + 24,
            vx: (Math.random() - 0.5) * 14, vy: (Math.random() - 0.5) * 14, vz: 20,
            size: 15, growRate: 12, sprite: 8, animStart: 8, animFrames: 8,
            age: 0, life: 0.75, r: 0.78, g: 0.72, b: 0.70, alpha: 0.85,
          });
        }
      }
      if (!sh.entering && !state.waveClearing) {
        // A. Opposing Warship Main Cannon Mega-Particle Beam Cross-Fire (slimmer razor-sharp beams!)
        sh.fireCd -= dt;
        if (sh.fireCd <= 0 && spaceBeamSweeps.length < 4) {
          sh.fireCd = (sh.shipClass === 'flagship' ? 7.0 : 9.2) + Math.random() * 4.2;
          const oppShips = spaceFleet.filter((o) => o.isFriendly !== sh.isFriendly && o.hp > 0 && !o.entering);
          let tx = sh.x + (Math.random() - 0.5) * 260;
          let ty = sh.isFriendly ? 160 : (WORLD_H - 160);
          if (!sh.isFriendly && Math.random() < 0.55) {
            tx = clamp(mech.x + (Math.random() - 0.5) * 130, 220, WORLD_W - 220);
            ty = mech.y;
          } else if (oppShips.length > 0) {
            const pick = oppShips[Math.floor(Math.random() * oppShips.length)];
            tx = pick.x + (Math.random() - 0.5) * 60;
            ty = pick.y;
          }
          const rawAng = Math.atan2(ty - sh.y, tx - sh.x);
          const ang = sh.yaw + clamp(wrapAngle(rawAng - sh.yaw), -0.46, 0.46);
          const muzzleOff = sh.shipClass === 'flagship' ? 92 : 72;
          const x0 = sh.x + Math.cos(sh.yaw) * muzzleOff;
          const y0 = sh.y + Math.sin(sh.yaw) * muzzleOff;
          spaceBeamSweeps.push({
            sourceShip: sh, isFriendly: sh.isFriendly, side: sh.side, beamColor: 'green',
            x0, y0, x1: x0 + Math.cos(ang) * 1380, y1: y0 + Math.sin(ang) * 1380,
            ang, halfWidth: sh.shipClass === 'flagship' ? 15 : 12,
            age: 0, warnDur: 1.9, fireDur: 1.0, fadeDur: 0.55, tickCd: 0,
          });
          if (!sh.isFriendly) sfx.playBossWarning();
        }
        // B. Secondary Warship Artillery Shell Barrage against Opposing Fleet & Player!
        sh.shellCd = (sh.shellCd ?? 4.0) - dt;
        if (sh.shellCd <= 0) {
          sh.shellCd = (sh.shipClass === 'flagship' ? 4.4 : 6.0) + Math.random() * 2.8;
          const oppShips = spaceFleet.filter((o) => o.isFriendly !== sh.isFriendly && o.hp > 0 && !o.entering);
          let tx = sh.x, ty = sh.isFriendly ? 180 : (WORLD_H - 180), tz = 18;
          if (!sh.isFriendly && Math.hypot(mech.x - sh.x, mech.y - sh.y) < 720 && Math.random() < 0.62) {
            tx = mech.x; ty = mech.y; tz = mech.z + 14;
          } else if (oppShips.length > 0) {
            const pick = oppShips[Math.floor(Math.random() * oppShips.length)];
            tx = pick.x + (Math.random() - 0.5) * 45; ty = pick.y; tz = pick.z + 16;
          }
          const sAng = Math.atan2(ty - sh.y, tx - sh.x) + (Math.random() - 0.5) * 0.08;
          const distS = Math.max(90, Math.hypot(tx - sh.x, ty - sh.y));
          const mOff = sh.shipClass === 'flagship' ? 76 : 58;
          const fx = sh.x + Math.cos(sh.yaw) * mOff, fy = sh.y + Math.sin(sh.yaw) * mOff;
          const spd = 290;
          projectiles.push({
            type: 'tank_shell', friendly: sh.isFriendly, fromWarship: true,
            damage: sh.isFriendly ? 78 : 26, shipDamage: 92,
            x: fx, y: fy, z: sh.z + 18,
            vx: Math.cos(sAng) * spd, vy: Math.sin(sAng) * spd,
            vz: clamp((tz - (sh.z + 18)) / Math.max(0.15, distS / spd), -45, 45),
            age: 0, life: 3.4,
          });
          addFlashLight(fx, fy, sh.z + 18, 1.0, 0.72, 0.25, 68, 1.8, 0.10);
        }
      }
    }
  } // end if (inSpace) for asteroids & opposing spaceFleet

  // 2. Update Boss Warships (Ground + Space! Archangel, Eternal, Nazca, Agamemnon, Nelson)
  for (let bsi = bossShipEvents.length - 1; bsi >= 0; bsi--) {
    const wb = bossShipEvents[bsi];
    wb.hitFlash = Math.max(0, (wb.hitFlash || 0) - dt * 6);
    if (wb.hp <= 0) {
      bossShipEvents.splice(bsi, 1);
      continue;
    }
    if (wb.retreating) {
      wb.x += wb.dirX * 115 * dt;
      wb.yaw = wb.dirX > 0 ? 0 : Math.PI;
      wb.deploy = lerp(wb.deploy || 0, 0, Math.min(1, dt * 4));
      if (wb.x < -220 || wb.x > WORLD_W + 220) bossShipEvents.splice(bsi, 1);
      continue;
    }
    let goalShip = null;
    let nearestSq = Infinity;
    if (inSpace) {
      for (const ship of spaceFleet) {
        if (ship.isFriendly === wb.isFriendly || ship.hp <= 0) continue;
        const dx = ship.x - wb.x, dy = ship.y - wb.y;
        const dSq = dx * dx + dy * dy;
        if (dSq <= nearestSq) { nearestSq = dSq; goalShip = ship; }
      }
    }
    const desiredY = goalShip ? clamp(goalShip.y + (wb.isFriendly ? 290 : -310), 340, 1110) : (wb.homeY || clamp(mech.y - 210, 290, WORLD_H - 340));
    let mvX = wb.dirX * wb.cruiseSpd;
    let mvY = clamp(desiredY - wb.y, -24, 24) * 0.95;
    if (wb.x > WORLD_W - 250 && wb.dirX > 0) wb.dirX = -1;
    else if (wb.x < 250 && wb.dirX < 0) wb.dirX = 1;
    const mvLen = Math.hypot(mvX, mvY) || 1;
    const maxSpd = (wb.x < 170 || wb.x > WORLD_W - 170) ? 52 : wb.cruiseSpd;
    if (mvLen > maxSpd) { mvX = (mvX / mvLen) * maxSpd; mvY = (mvY / mvLen) * maxSpd; }
    wb.x += mvX * dt;
    wb.y = clamp(wb.y + mvY * dt, 260, WORLD_H - 260);
    wb.yaw = lerpAngle(wb.yaw, Math.atan2(mvY, mvX), Math.min(1, dt * 1.4));
    wb.z = (inSpace ? 16 : 26) + Math.sin(state.time * 1.1 + wb.phase) * 3.0;
    const wantDeploy = (wb.deployTimer > 0) ? 1 : 0;
    wb.deployTimer = Math.max(0, (wb.deployTimer || 0) - dt);
    wb.deploy = lerp(wb.deploy || 0, wantDeploy, Math.min(1, dt * 3.5));

    if (wb.hp < wb.maxHp * 0.45) {
      wb.smokeCd = (wb.smokeCd || 0) - dt;
      if (wb.smokeCd <= 0) {
        wb.smokeCd = 0.20;
        addParticle({
          x: wb.x + (Math.random() - 0.5) * 52, y: wb.y + (Math.random() - 0.5) * 44, z: wb.z + 28,
          vx: 0, vy: 0, vz: 22, size: 15, growRate: 12, sprite: 8, animStart: 8, animFrames: 8,
          age: 0, life: 0.72, r: 0.80, g: 0.72, b: 0.68, alpha: 0.88,
        });
      }
    }

    let tgtX = mech.x, tgtY = mech.y, tgtZ = mech.z + 16;
    const distToPlayer = Math.hypot(mech.x - wb.x, mech.y - wb.y);
    const playerValid = !state.dying && !state.gameOver && (mech.stealthTimer || 0) <= 0 && distToPlayer < 780;
    if (!playerValid && goalShip) {
      tgtX = goalShip.x; tgtY = goalShip.y; tgtZ = goalShip.z + 18;
    } else if (!playerValid) {
      tgtX = mech.stealthLastX || wb.x;
      tgtY = mech.stealthLastY || wb.y;
    }

    const inArena = wb.x > 120 && wb.x < WORLD_W - 120 && !state.waveClearing;
    if (inArena) {
      const rotWB = buildRot3(wb.yaw - Math.PI * 0.5);
      const toWB = (lx, ly, lz) => {
        const v = transformVec3(rotWB, lx * wb.scale, ly * wb.scale, lz * wb.scale);
        return [wb.x + v.x, wb.y + v.y, wb.z + v.z];
      };
      // A. Primary Artillery / Homing Missile Salvo
      wb.mainCd -= dt;
      if (wb.mainCd <= 0 && (playerValid || goalShip)) {
        wb.deployTimer = Math.max(wb.deployTimer, 3.2);
        const aimA = Math.atan2(tgtY - wb.y, tgtX - wb.x);
        const targetIsPlayer = (tgtX === mech.x && tgtY === mech.y);
        if (wb.shipId === 'ship_archangel') {
          // Valiant Mk.8 twin yellow railgun shells + Hell-Dart homing missiles
          wb.mainCd = 4.2 + Math.random() * 1.4;
          const distT = Math.max(80, Math.hypot(tgtX - wb.x, tgtY - wb.y));
          const spd = 330;
          for (const sgn of [-1, 1]) {
            const [fx, fy, fz] = toWB(sgn * 25.0, -10.5, -4.4);
            projectiles.push({
              type: 'tank_shell', friendly: false, fromWarship: true,
              damage: 24, shipDamage: 78,
              x: fx, y: fy, z: fz, vx: Math.cos(aimA) * spd, vy: Math.sin(aimA) * spd,
              vz: clamp((tgtZ - fz) / Math.max(0.12, distT / spd), -65, 65), age: 0, life: 2.6,
            });
          }
          for (let mi = 0; mi < 6; mi++) {
            const sgn = mi < 3 ? -1 : 1;
            const [mx, my, mz] = toWB(sgn * 22.8, -36.0 - (mi % 3) * 3.4, 6.3);
            const launchA = wb.yaw + sgn * (0.95 + (mi % 3) * 0.25);
            projectiles.push({
              type: 'missile', friendly: false, fromWarship: true,
              damage: 13, shipDamage: 22,
              x: mx, y: my, z: mz, vx: Math.cos(launchA) * 180, vy: Math.sin(launchA) * 180, vz: 26 + (mi % 3) * 7,
              targetX: tgtX, targetY: tgtY, targetZ: tgtZ, targetPlayer: targetIsPlayer,
              smokeTimer: 0, age: 0, life: 3.1,
            });
          }
          sfx.playMissileLaunch();
        } else {
          // Eternal / Nazca / Agamemnon / Nelson: 8-missile balanced fan salvo
          wb.mainCd = 4.6 + Math.random() * 1.4;
          const bOff = wb.shipId === 'ship_eternal' ? [26.5, 7.2, 6.8]
            : wb.shipId === 'ship_nazca' ? [24.0, 2.0, 10.2]
            : wb.shipId === 'ship_agamemnon' ? [6.2, 26.2, 5.1]
            : [6.0, 28.0, -3.2];
          for (let mi = 0; mi < 8; mi++) {
            const sideSgn = (mi < 4) ? -1 : 1;
            const slot = mi % 4;
            const [mx, my, mz] = toWB(sideSgn * (bOff[0] + slot * 0.6), bOff[1] - slot * 2.5, bOff[2] + (slot % 2) * 1.4);
            const launchAng = wb.yaw + sideSgn * (0.65 + slot * 0.22);
            projectiles.push({
              type: 'missile', friendly: false, fromWarship: true,
              damage: 13, shipDamage: 24,
              x: mx, y: my, z: mz, vx: Math.cos(launchAng) * 185, vy: Math.sin(launchAng) * 185, vz: 24 + slot * 7,
              targetX: tgtX, targetY: tgtY, targetZ: tgtZ, targetPlayer: targetIsPlayer,
              smokeTimer: 0, age: 0, life: 3.1,
            });
          }
          addFlashLight(wb.x, wb.y, wb.z + 24, 1.0, 0.62, 0.28, 105, 2.2, 0.14);
          sfx.playMissileLaunch();
        }
      }

      // B. Heavy Beam Sweeps (Archangel: Lohengrin SEED red-white + Gottfried green | Eternal: METEOR SEED + Main green | Others: green)
      wb.megaCd -= dt;
      if (wb.megaCd <= 0) {
        wb.megaCd = 6.8 + Math.random() * 1.8;
        wb.deployTimer = Math.max(wb.deployTimer, 4.2);
        const aimA = Math.atan2(tgtY - wb.y, tgtX - wb.x);
        if (wb.shipId === 'ship_archangel') {
          const useLoh = Math.random() < 0.55;
          const bColor = useLoh ? 'seed' : 'green';
          for (const sgn of [-1, 1]) {
            const [px, py] = toWB(sgn * 14.05, useLoh ? 53.3 : 12.7, useLoh ? -9.1 : 10.1);
            spaceBeamSweeps.push({
              sourceShip: wb, isFriendly: false, side: wb.side, beamColor: bColor,
              x0: px, y0: py, x1: px + Math.cos(aimA) * 1240, y1: py + Math.sin(aimA) * 1240,
              ang: aimA, halfWidth: useLoh ? 14 : 11,
              age: 0, warnDur: 1.8, fireDur: 1.0, fadeDur: 0.55, tickCd: 0,
            });
          }
        } else if (wb.shipId === 'ship_eternal') {
          const useMeteor = Math.random() < 0.60;
          const bColor = useMeteor ? 'seed' : 'green';
          const mounts = useMeteor ? [[-15.2, 61.6, 2.3], [15.2, 61.6, 2.3]] : [[0, 23.5, 14.9]];
          for (const [ox, oy, oz] of mounts) {
            const [px, py] = toWB(ox, oy, oz);
            spaceBeamSweeps.push({
              sourceShip: wb, isFriendly: false, side: wb.side, beamColor: bColor,
              x0: px, y0: py, x1: px + Math.cos(aimA) * 1240, y1: py + Math.sin(aimA) * 1240,
              ang: aimA, halfWidth: useMeteor ? 13 : 11,
              age: 0, warnDur: 1.8, fireDur: 1.0, fadeDur: 0.55, tickCd: 0,
            });
          }
        } else {
          const [px, py] = toWB(0, 26.0, 9.0);
          spaceBeamSweeps.push({
            sourceShip: wb, isFriendly: false, side: wb.side, beamColor: 'green',
            x0: px, y0: py, x1: px + Math.cos(aimA) * 1240, y1: py + Math.sin(aimA) * 1240,
            ang: aimA, halfWidth: 13,
            age: 0, warnDur: 1.8, fireDur: 1.0, fadeDur: 0.55, tickCd: 0,
          });
        }
        sfx.playBossWarning();
      }

      // C. Sweeping Anti-Aircraft Vulcan Curtain
      if (wb.vulcanBurst > 0) {
        wb.vulcanBurst -= dt;
        wb.vulcanCd -= dt;
        if (wb.vulcanCd <= 0) {
          wb.vulcanCd = 0.14;
          const sweep = Math.sin(state.time * 6.5) * 0.58;
          const mounts = wb.shipId === 'ship_archangel'
            ? [[4.49, -8.08, 4.08], [6.51, -14.76, 3.58], [4.44, -24.41, 4.08]]
            : [[13.8, 14.3, 5.8], [17.8, 0.8, 5.6], [10.0, 4.0, 8.5]];
          const m = mounts[wb.vulcanStep % mounts.length];
          wb.vulcanStep++;
          const [rx, ry, rz] = toWB( m[0], m[1], m[2]);
          const [lx, ly, lz] = toWB(-m[0], m[1], m[2]);
          const rA = wb.yaw - Math.PI * 0.5 + sweep;
          const lA = wb.yaw + Math.PI * 0.5 - sweep;
          projectiles.push({ type: 'enemy_bolt', friendly: false, vulcan: true, damage: 9, x: rx, y: ry, z: rz, vx: Math.cos(rA) * 320, vy: Math.sin(rA) * 320, vz: 0, age: 0, life: 0.95 });
          projectiles.push({ type: 'enemy_bolt', friendly: false, vulcan: true, damage: 9, x: lx, y: ly, z: lz, vx: Math.cos(lA) * 320, vy: Math.sin(lA) * 320, vz: 0, age: 0, life: 0.95 });
        }
      } else {
        wb.vulcanCd -= dt;
        if (wb.vulcanCd <= 0) {
          wb.vulcanBurst = 2.0;
          wb.vulcanCd = 0.05;
          wb.deployTimer = Math.max(wb.deployTimer, 2.4);
        }
      }
    }
  }

  // 3. Update All Active Warship Mega-Particle Beams (Ground + Space!)
  for (let i = spaceBeamSweeps.length - 1; i >= 0; i--) {
    const sw = spaceBeamSweeps[i];
    if (sw.age < sw.warnDur && sw.sourceShip && sw.sourceShip.hp <= 0) {
      swapRemoveAt(spaceBeamSweeps, i);
      continue;
    }
    sw.age += dt;
    const totalDur = sw.warnDur + sw.fireDur + (sw.fadeDur || 0.55);
    if (sw.age >= sw.warnDur && sw.age < sw.warnDur + sw.fireDur) {
      if (sw.age - dt < sw.warnDur) {
        if (!sw.isFriendly) state.shake = Math.min(9, state.shake + 4.2);
        sfx.playBeamMagnum();
      }
      sw.tickCd -= dt;
      if (sw.tickCd <= 0) {
        sw.tickCd = 0.18;
        const dx = sw.x1 - sw.x0, dy = sw.y1 - sw.y0;
        const len2 = dx * dx + dy * dy || 1;
        const distToLine = (px, py) => {
          const u = clamp(((px - sw.x0) * dx + (py - sw.y0) * dy) / len2, 0, 1);
          return Math.hypot(px - (sw.x0 + dx * u), py - (sw.y0 + dy * u));
        };
        if (!state.dying && mech.z < 25 && mech.invulnTimer <= 0 && distToLine(mech.x, mech.y) < sw.halfWidth + 9) {
          damagePlayer(sw.isFriendly ? 58 : 75);
        }
        if (!sw.isFriendly && inSpace) {
          for (const fsh of spaceFleet) {
            if (!fsh.isFriendly || fsh.hp <= 0 || fsh.entering) continue;
            if (distToLine(fsh.x, fsh.y) < sw.halfWidth + fsh.radius * 0.72) {
              damageFriendlyShip(fsh, 64, fsh.x, fsh.y, fsh.z + 18);
            }
          }
        }
        for (const en of destructibles) {
          if (en.hp <= 0 || en === sw.sourceShip) continue;
          if (!sw.isFriendly && (en.isEnemy || en.isWarship)) continue;
          if ((en.z || 0) < 34 && distToLine(en.x, en.y) < sw.halfWidth + (en.radius || 12)) {
            const dmg = en.isBoss ? 24 : (en.isWhiteBase ? 30 : (en.isWarship ? 66 : (en.isEnemy ? 52 : 130)));
            damageTarget(en, dmg, en.x, en.y, (en.z || 10) + 12, 0, sw.ang, 'heavy');
          }
        }
      }
    } else if (sw.age >= totalDur) {
      swapRemoveAt(spaceBeamSweeps, i);
    }
  }

  for (let i = pickups.length - 1; i >= 0; i--) {
    const pk = pickups[i];
    pk.age += dt;
    const dxPk = mech.x - pk.x, dyPk = mech.y - pk.y;
    const distPk = Math.hypot(dxPk, dyPk);
    // Magnetic Tractor Pull within 145 units (smoothly pulls supply crate into MS even during Zero-G drift!)
    if (distPk < 145 && distPk > 1) {
      const pullSpd = lerp(195, 480, clamp(1 - distPk / 145, 0, 1));
      pk.x += (dxPk / distPk) * Math.min(distPk, pullSpd * dt);
      pk.y += (dyPk / distPk) * Math.min(distPk, pullSpd * dt);
      pk.z = lerp(pk.z || 0, mech.z + 10, Math.min(1, dt * 8));
    }
    if (distPk < 38) {
      mech.ap = Math.min(mech.maxAp, mech.ap + 240);
      mech.boost = mech.maxBoost;
      mech.overheated = false;
      sfx.playQuickBoost();
      addFlashLight(mech.x, mech.y, mech.z + 14, 0.35, 1.0, 0.6, 85, 2.4, 0.28);
      swapRemoveAt(pickups, i);
    } else if (pk.age > 24) swapRemoveAt(pickups, i);
  }

  // 140° Waist Limit
  const aimTargetX = state.lockedTarget ? state.lockedTarget.x : state.mouseGroundX;
  const aimTargetY = state.lockedTarget ? state.lockedTarget.y : state.mouseGroundY;
  mech.aimYaw = lerpAngle(mech.aimYaw, Math.atan2(aimTargetY - mech.y, aimTargetX - mech.x), Math.min(1, dt * 18));

  const speedXY = Math.hypot(mech.vx, mech.vy);
  if (speedXY > 10) {
    const moveYaw = Math.atan2(mech.vy, mech.vx);
    const moveVsAim = wrapAngle(moveYaw - mech.aimYaw);
    let desiredLegYaw = moveYaw, strideSign = 1;
    if (Math.abs(moveVsAim) > Math.PI * 0.55) { desiredLegYaw = wrapAngle(moveYaw + Math.PI); strideSign = -1; }
    mech.legYaw = lerpAngle(mech.legYaw, desiredLegYaw, Math.min(1, dt * 8.5));
    if (mech.grounded && mech.qbTimer <= 0) {
      if (getActiveUnit().hoverGlide) {
        // Hover-glide MS (MS-09 Dom & MS-18E Kampfer): smooth ground thruster dust puffs, NO heavy footstep thuds!
        if (Math.random() < 0.45) {
          addParticle({
            x: mech.x + (Math.random() - 0.5) * 14, y: mech.y + (Math.random() - 0.5) * 14, z: mech.z + 2,
            vx: -mech.vx * 0.22 + (Math.random() - 0.5) * 16, vy: -mech.vy * 0.22 + (Math.random() - 0.5) * 16, vz: 10 + Math.random() * 10,
            drag: 2.8, size: 10 + Math.random() * 4, growRate: 12, sprite: 22, age: 0, life: 0.34,
            r: 0.85, g: 0.88, b: 0.94, alpha: 0.58,
          });
        }
      } else {
        // Deliberate 55-ton 18m Mobile Suit cadence (~2.1 heavy steps/sec)
        mech.reverse = strideSign;
        mech.stridePhase += dt * (2.6 + speedXY * 0.032) * strideSign;
        const stepIdx = Math.floor((mech.stridePhase - Math.PI * 0.5) / Math.PI);
        if (stepIdx !== mech.lastStepIndex) {
          mech.lastStepIndex = stepIdx;
          const sideSign = (stepIdx % 2 === 0) ? 1 : -1;
          triggerMsFootstep(mech, true, sideSign, false);
        }
      }
    }
  } else if (mech.grounded) {
    // Smoothly settle legs back into planted heroic stance when stopping
    const nearestNeutral = Math.round(mech.stridePhase / Math.PI) * Math.PI;
    mech.stridePhase = lerp(mech.stridePhase, nearestNeutral, Math.min(1, dt * 6.5));
    mech.lastStepIndex = Math.floor((mech.stridePhase - Math.PI * 0.5) / Math.PI);
  }
  const waistDelta = wrapAngle(mech.aimYaw - mech.legYaw);
  if (Math.abs(waistDelta) > MAX_WAIST_TWIST) {
    const excess = Math.abs(waistDelta) - MAX_WAIST_TWIST;
    mech.legYaw = wrapAngle(mech.aimYaw - Math.sign(waistDelta) * MAX_WAIST_TWIST);
    if (mech.grounded && speedXY <= 10) mech.stridePhase += excess * 2.8;
  }

  const fwdDot = (mech.vx * Math.cos(mech.aimYaw) + mech.vy * Math.sin(mech.aimYaw)) / 180;
  const rightDot = (mech.vx * -Math.sin(mech.aimYaw) + mech.vy * Math.cos(mech.aimYaw)) / 180;
  mech.pitch = lerp(mech.pitch, clamp(-fwdDot * 0.22 - (wantsHover ? 0.16 : 0), -0.34, 0.20), Math.min(1, dt * 8.5));
  mech.roll = lerp(mech.roll, clamp(rightDot * 0.20, -0.26, 0.26), Math.min(1, dt * 8.5));

  const kbFire1 = isInputCodeHeld(pcMap.fire1);
  const kbFire2 = isInputCodeHeld(pcMap.melee);
  const kbFire3 = isInputCodeHeld(pcMap.heavy);
  if (kbFire2 || kbFire3) state.lastSkill23Time = state.time;
  if (mech.axeSwingTime > 0) state.lastSkill23Time = state.time;
  // Auto-return to Primary Weapon 1 after Melee or Heavy attack completes!
  if (state.quickReturnWeapon !== null) {
    if (mech.axeSwingTime > 0 || kbFire2 || kbFire3) {
      state.quickReturnTimer = Math.max(state.quickReturnTimer, 0.14);
    } else {
      state.quickReturnTimer -= dt;
      if (state.quickReturnTimer <= 0) {
        mech.weapon = state.quickReturnWeapon;
        state.quickReturnWeapon = null;
        state.quickReturnTimer = 0;
      }
    }
  }
  if (kbFire1 && !kbFire2 && !kbFire3 && mech.axeSwingTime <= 0 && mech.weapon !== 1) {
    mech.weapon = 1;
    state.quickReturnWeapon = null;
    state.quickReturnTimer = 0;
  }
  if (state.autoFireMg && mech.weapon !== 1 && !state.touchFire2 && !state.touchFire3 && !state.gpFire2 && !state.gpFire3 && !kbFire2 && !kbFire3 && mech.axeSwingTime <= 0 && (state.time - state.lastSkill23Time) >= 0.5) {
    mech.weapon = 1;
  }
  const activeUnit = getActiveUnit();
  const autoTarget = state.lockedTarget;
  const autoRangeOk = !autoTarget || !activeUnit.shotgunShortRange ||
    Math.hypot(autoTarget.x - mech.x, autoTarget.y - mech.y) <= 210 + (autoTarget.radius || 12);
  const autoPrimaryShouldFire = state.autoFireMg && mech.weapon === 1 &&
    autoTarget && autoTarget.isEnemy && autoTarget.hp > 0 && autoRangeOk;
  if (mech.vulcanBurstTimer > 0) {
    mech.vulcanBurstTimer = Math.max(0, mech.vulcanBurstTimer - dt);
    if (!playerIncap) {
      if (activeUnit.builtin3?.weapon === 'vulcan') fireBuiltinVulcanTick(activeUnit);
      else if (activeUnit.vulcan) fireVulcan();
      else if (activeUnit.tripleGunSub) fireGoufTripleGun();
    }
    if (mech.vulcanBurstTimer <= 0) {
      if (activeUnit.builtin3?.weapon === 'vulcan') {
        mech.twinBazReloadTimer = Math.max(2.0, (activeUnit.builtin3.cd || 3.5) * mech.missileCdMult);
      } else {
        mech.missileMaxCd = 2.5 * mech.missileCdMult;
        mech.missileCooldown = mech.missileMaxCd;
      }
    }
  }
  if (activeUnit.beam && mech.weapon===1) {
    if((state.beamClick || state.touchFire1 || state.gpFire1 || kbFire1 || autoPrimaryShouldFire) && !playerIncap && mech.fireCooldown<=0 && !mech.salvoTime) firePrimary();
  } else if ((state.touchFire1 || state.touchFire2 || state.touchFire3 || state.gpFire1 || state.gpFire2 || state.gpFire3 || kbFire1 || kbFire2 || kbFire3 || autoPrimaryShouldFire) && !playerIncap) {
    if (mech.weapon === 1 && mech.fireCooldown <= 0 && (state.touchFire1 || state.gpFire1 || kbFire1 || autoPrimaryShouldFire)) firePrimary();
    else if (mech.weapon === 2 && (activeUnit.builtin2 ? (mech.w2Cooldown <= 0) : (mech.axeCooldown <= 0 && mech.axeSwingTime <= 0)) && (state.touchFire2 || state.gpFire2 || kbFire2)) triggerMeleeCombo();
    else if (mech.weapon === 3 && mech.specialCooldown <= 0 && (state.touchFire3 || state.gpFire3 || kbFire3)) fireSpecialWeapon();
  }

  state.beamClick=false;
  mech.stepRippleTimer -= dt;
  mech.airBlend=lerp(mech.airBlend||0,Number(!mech.grounded),Math.min(1,dt*(mech.grounded?20:9)));
  mech.dashBlend=lerp(mech.dashBlend||0,Number(mech.qbTimer>0||mech.meleeDashTimer>0),Math.min(1,dt*18));
  const highThrust = wantsHover || mech.qbTimer > 0;
  if (highThrust && Math.random() < 0.92) {
    const backX = mech.x - Math.cos(mech.aimYaw) * 9, backY = mech.y - Math.sin(mech.aimYaw) * 9;
    addParticle({
      x: backX + (Math.random() - 0.5) * 7, y: backY + (Math.random() - 0.5) * 7, z: mech.z + 20 + (Math.random() - 0.5) * 3,
      vx: -mech.vx * 0.25 - Math.cos(mech.aimYaw) * 35 + (Math.random() - 0.5) * 18,
      vy: -mech.vy * 0.25 - Math.sin(mech.aimYaw) * 35 + (Math.random() - 0.5) * 18,
      vz: wantsHover ? -80 : -16, size: wantsHover ? 11.5 : 8.5, growRate: 6, sprite: 19,
      age: 0, life: 0.14 + Math.random() * 0.06, r: 1.0, g: wantsHover ? 0.82 : 0.72, b: wantsHover ? 0.36 : 0.28,
      alpha: 0.96, emissive: true,
    });
  }
  if (mech.grounded && mech.qbTimer > 0 && mech.stepRippleTimer <= 0) {
    mech.stepRippleTimer = 0.08;
    if (mech.z < 1 && getActiveCityMap().isWater(mech.x, mech.y)) addRipple(mech.x, mech.y, 38);
  }

  // Enemy AI (GM, Zaku, Boss RX-79[G], Boss Gouf Custom, Type-61, Magella Attack!)
  for (let idx = destructibles.length - 1; idx >= 0; idx--) {
    const t = destructibles[idx];
    if (t.hp <= 0) {
      swapRemoveAt(destructibles, idx);
      continue;
    }
    t.hitFlash = Math.max(0, t.hitFlash - dt * 7);

    if (t.isEnemy && t.hp < t.maxHp * 0.42) {
      t.smokeCd = (t.smokeCd || 0) - dt;
      if (t.smokeCd <= 0) {
        t.smokeCd = 0.18;
        addParticle({
          x: t.x + (Math.random() - 0.5) * 8, y: t.y + (Math.random() - 0.5) * 8, z: t.z + t.height * 0.55,
          vx: 8, vy: 2, vz: 22, size: 10, growRate: 10, sprite: 8, animStart: 8, animFrames: 8,
          age: 0, life: 0.65, r: 0.72, g: 0.7, b: 0.72, alpha: 0.85,
        });
      }
    }
    if (t.type === 'charred_ms') {
      t.smokeCd = (t.smokeCd || 0) - dt;
      if (t.smokeCd <= 0) {
        t.smokeCd = 0.35 + Math.random() * 0.25;
        addParticle({
          x: t.x + (Math.random() - 0.5) * 12, y: t.y + (Math.random() - 0.5) * 12, z: t.z + 10,
          vx: 10 + (Math.random() - 0.5) * 6, vy: 4 + (Math.random() - 0.5) * 5, vz: 20 + Math.random() * 10,
          size: 9, growRate: 9, sprite: 8, animStart: 8, animFrames: 8,
          age: 0, life: 0.85, r: 0.22, g: 0.20, b: 0.20, alpha: 0.62,
        });
      }
    }
    if (!t.isEnemy) continue;
    tickStaggerAndStatus(t, dt);
    if ((t.whipTime || 0) > 0) t.whipTime = Math.max(0, t.whipTime - dt);
    const enemyIncap = (t.hitstunTimer || 0) > 0 || (t.paralysisTimer || 0) > 0;
    if (enemyIncap) {
      t.vx = (t.vx || 0) * Math.pow(0.06, dt);
      t.vy = (t.vy || 0) * Math.pow(0.06, dt);
      if (!t.perched) {
        const slowMult = (t.slowTimer || 0) > 0 ? (1 - (t.slowPct || 0.25)) : 1.0;
        const _pbE1 = getActivePlayableBounds();
        t.x = clamp(t.x + t.vx * dt * slowMult, _pbE1.minX + 5, _pbE1.maxX - 5);
        t.y = clamp(t.y + t.vy * dt * slowMult, _pbE1.minY + 5, _pbE1.maxY - 5);
        resolveBuildingCollisions(t, t.isMs ? 14 : 12);
      }
      t.footImpact = Math.max(0, (t.footImpact || 0) - dt * 5.2);
      t.gatlingRecoil = Math.max(0, (t.gatlingRecoil || 0) - dt * 10);
      continue;
    }

    // 3-Way Faction Mutual Combat & Player-Proximity Priority:
    // Keep action centered on the player across the expanded 1536x1536 map so enemies don't stall in corners!
    const distMech = Math.hypot(mech.x - t.x, mech.y - t.y) || 1;
    let rivalTarget = null;
    const canFightRival = t.enemyFaction && (t.isIntruder ? distMech > 380 : (distMech > 340 && (t.isBoss || (t.id % 2 === 1))));
    if (canFightRival) {
      let bestRivalD = t.isIntruder ? Math.min(200, distMech * 0.50) : Math.min(240, distMech * 0.58);
      for (let ri = 0; ri < destructibles.length; ri++) {
        const other = destructibles[ri];
        if (!other.isEnemy || other.hp <= 0 || other === t || !other.enemyFaction || other.enemyFaction === t.enemyFaction) continue;
        const rd = Math.hypot(other.x - t.x, other.y - t.y);
        if (rd < bestRivalD) { bestRivalD = rd; rivalTarget = other; }
      }
    }
    t.currentTarget = rivalTarget;
    const playerCloaked = (mech.stealthTimer || 0) > 0;
    const blindToPlayer = playerCloaked && !rivalTarget;
    const focusWB = false;
    const tgtX = rivalTarget ? rivalTarget.x : (playerCloaked ? (mech.stealthLastX || t.x) : mech.x);
    const tgtY = rivalTarget ? rivalTarget.y : (playerCloaked ? (mech.stealthLastY || t.y) : mech.y);
    const tgtVx = rivalTarget ? (rivalTarget.vx || 0) : (playerCloaked ? 0 : mech.vx);
    const tgtVy = rivalTarget ? (rivalTarget.vy || 0) : (playerCloaked ? 0 : mech.vy);
    t.targetZ = rivalTarget ? (rivalTarget.z || 0) : mech.z;
    const dxP = tgtX - t.x, dyP = tgtY - t.y;
    const distP = Math.hypot(dxP, dyP) || 1;
    const angToPlayer = Math.atan2(dyP, dxP);

    if (t.isMs) {
      const eUnitCode = t.type?.replace(/^boss_/, '');
      const eMeta = PLAYABLE_UNITS[eUnitCode];
      const isRangedSpec = !!eMeta?.builtin2;
      const isMeleeSpec = !isRangedSpec && (
        (eMeta?.meleeMult || 1) >= 1.40 ||
        eMeta?.builtin3?.weapon === 'whip' ||
        eMeta?.builtin3?.weapon === 'rush' ||
        (eMeta?.builtin3?.stealthDur || 0) > 0 ||
        eMeta?.builtin4?.weapon === 'fatum'
      );
      const isAceMelee = t.isIntruder || isMeleeSpec;
      const leadT = clamp(distP / 280, 0, 0.58);
      const aimX = tgtX + tgtVx * leadT * 0.72;
      const aimY = tgtY + tgtVy * leadT * 0.72;
      const aimRate = t.isIntruder ? 11.0 : (t.isMegaBoss ? 9.5 : (t.isBoss ? 8.5 : 6.5));
      t.aimYaw = lerpAngle(t.aimYaw, Math.atan2(aimY - t.y, aimX - t.x), Math.min(1, dt * aimRate));
      t.evadeCd = Math.max(0, t.evadeCd - dt);
      t.evadeTimer = Math.max(0, t.evadeTimer - dt);
      t.stealthCd = Math.max(0, (t.stealthCd || 0) - dt);
      if ((t.stealthTimer || 0) > 0) {
        t.stealthTimer = Math.max(0, t.stealthTimer - dt);
        if (Math.random() < 0.24) {
          addParticle({
            x: t.x + (Math.random() - 0.5) * 18,
            y: t.y + (Math.random() - 0.5) * 18,
            z: t.z + 6 + Math.random() * 24,
            vx: (Math.random() - 0.5) * 14,
            vy: (Math.random() - 0.5) * 14,
            vz: 12 + Math.random() * 14,
            size: 3.4, sprite: 20, age: 0, life: 0.24,
            r: 0.55, g: 0.90, b: 1.0, alpha: 0.65, emissive: true,
          });
        }
      }

      if (!t.perched) {
        if (t.evadeCd <= 0) {
          const threatR = t.isIntruder ? 175 : (t.isMegaBoss ? 145 : (t.isBoss ? 120 : 88));
          let threat = null;
          for (const p of projectiles) {
            if (!p.friendly || p.stopped) continue;
            const pd = Math.hypot(p.x - t.x, p.y - t.y);
            if (pd >= threatR) continue;
            // Only evade shots actually heading toward this unit (dot product > 0)
            if ((t.x - p.x) * (p.vx || 0) + (t.y - p.y) * (p.vy || 0) > 0) {
              threat = p;
              break;
            }
          }
          const meleeThreat = mech.axeSwingTime > 0 && distP < 110;
          if (meleeThreat && t.isBoss && !isRangedSpec && !(t.slashTime > 0) && Math.random() < (t.isIntruder ? 0.52 : (t.isMegaBoss ? 0.42 : 0.28))) {
            // Active Saber Counter-Clash against melee rush!
            t.evadeCd = t.isIntruder ? 0.85 : 1.15;
            t.evadeTimer = 0.24;
            t.vx = Math.cos(angToPlayer) * 320;
            t.vy = Math.sin(angToPlayer) * 320;
            t.slashStep = 0;
            t.slashDur = strikes[0].duration * 1.25;
            t.slashTime = t.slashDur;
            t.slashHitDone = false;
            t.burstLeft = 0;
            addWindShockwave(t.x, t.y, 84, 1.4, 240);
            sfx.playQuickBoost();
          } else if (threat || meleeThreat) {
            t.evadeCd = t.isIntruder
              ? (0.72 + Math.random() * 0.33)
              : (t.isMegaBoss ? (0.90 + Math.random() * 0.40) : (t.isBoss ? (1.35 + Math.random() * 0.50) : (2.4 + Math.random() * 1.2)));
            t.evadeTimer = 0.28;
            const dodgeDir = Math.random() < 0.5 ? 1 : -1;
            const perpA = angToPlayer + Math.PI * 0.5 * dodgeDir;
            const dSpd = t.isIntruder ? 365 : (t.isMegaBoss ? 330 : (t.isBoss ? 285 : 215));
            const radialPush = isRangedSpec ? -135 : (isMeleeSpec ? (threat ? 65 : -25) : -30);
            t.vx = Math.cos(perpA) * dSpd + Math.cos(angToPlayer) * radialPush;
            t.vy = Math.sin(perpA) * dSpd + Math.sin(angToPlayer) * radialPush;
            t.legYaw = Math.atan2(t.vy, t.vx);
            // Coordinator Reflex Counter: immediately shorten fire/heavy CD on boost dodge!
            if (t.isBoss) {
              t.fireCd = Math.min(t.fireCd, t.isIntruder ? 0.12 : 0.22);
              t.heavyCd = Math.min(t.heavyCd, t.isIntruder ? 0.45 : 0.75);
            }
            addParticle({
              x: t.x, y: t.y, z: t.z + 18, vx: -t.vx * 0.3, vy: -t.vy * 0.3, vz: 8,
              size: 11, growRate: 60, sprite: 20, age: 0, life: 0.18,
              r: t.isIntruder ? 0.55 : 0.95,
              g: t.isIntruder ? 0.92 : 0.92,
              b: 1.0,
              alpha: 0.9, emissive: true,
            });
            addWindShockwave(t.x, t.y, 72, 1.2, 230);
          }
        }

        if (t.evadeTimer > 0) {
          t.vx *= Math.pow(0.25, dt); t.vy *= Math.pow(0.25, dt);
        } else {
          t.strafeTimer -= dt;
          if (t.strafeTimer <= 0) {
            t.strafeTimer = isMeleeSpec ? (0.55 + Math.random() * 0.40) : (isAceMelee ? (0.65 + Math.random() * 0.50) : (1.0 + Math.random() * 1.1));
            t.strafeDir = -t.strafeDir;
          }
          const desiredDist = isRangedSpec ? 250 : (isMeleeSpec ? 92 : 165);
          const radial = clamp((distP - desiredDist) / 65, isRangedSpec ? -1.0 : -0.55, isRangedSpec ? 0.85 : 1.0);
          const tangA = angToPlayer + Math.PI * 0.5 * t.strafeDir;
          const spdCap = t.bossSpd || (t.isBoss ? 92 : 62);
          t.vx = lerp(t.vx || 0, (Math.cos(angToPlayer) * radial + Math.cos(tangA) * (isAceMelee ? 0.88 : 0.75)) * spdCap, Math.min(1, dt * (isAceMelee ? 7.5 : 6)));
          t.vy = lerp(t.vy || 0, (Math.sin(angToPlayer) * radial + Math.sin(tangA) * (isAceMelee ? 0.88 : 0.75)) * spdCap, Math.min(1, dt * (isAceMelee ? 7.5 : 6)));
        }

        const slowMult = (t.slowTimer || 0) > 0 ? (1 - (t.slowPct || 0.25)) : 1.0;
        const eInWater = !isSpaceMap() && getActiveMap().hasWaterSlow && (t.z || 0) <= 2 && isInStageWater(t.x, t.y);
        const eWaterMult = (eInWater && eUnitCode !== 'O16021') ? 0.65 : 1.0;
        if (eInWater && Math.hypot(t.vx || 0, t.vy || 0) > 12 && Math.random() < 0.14) {
          addRipple(t.x, t.y, 20);
        }
        const _pbE1 = getActivePlayableBounds();
        t.x = clamp(t.x + t.vx * dt * slowMult * eWaterMult, _pbE1.minX + 5, _pbE1.maxX - 5);
        t.y = clamp(t.y + t.vy * dt * slowMult * eWaterMult, _pbE1.minY + 5, _pbE1.maxY - 5);
        resolveBuildingCollisions(t, 14);
        if (!isSpaceMap()) {
          const eFloor = getFloorHeightAt(t.x, t.y, t.z || 0);
          if (eFloor > (t.z || 0)) t.z = lerp(t.z || 0, eFloor, Math.min(1, dt * 10));
          else if ((t.z || 0) > eFloor) t.z = Math.max(eFloor, (t.z || 0) - 180 * dt);
        }
        const spd = Math.hypot(t.vx, t.vy);
        t.footImpact = Math.max(0, (t.footImpact || 0) - dt * 5.2);
        if (spd > 8) {
          t.legYaw = lerpAngle(t.legYaw, Math.atan2(t.vy, t.vx), Math.min(1, dt * 7.5));
          if (t.evadeTimer <= 0) {
            if (t.hoverGlide) {
              if (Math.random() < 0.35) {
                addParticle({
                  x: t.x + (Math.random() - 0.5) * 12, y: t.y + (Math.random() - 0.5) * 12, z: t.z + 2,
                  vx: -t.vx * 0.2, vy: -t.vy * 0.2, vz: 9 + Math.random() * 8,
                  drag: 2.8, size: 9 + Math.random() * 4, growRate: 10, sprite: 22, age: 0, life: 0.32,
                  r: 0.85, g: 0.88, b: 0.94, alpha: 0.52,
                });
              }
            } else {
              t.stride += dt * (2.5 + spd * 0.032);
              const eStepIdx = Math.floor((t.stride - Math.PI * 0.5) / Math.PI);
              if (eStepIdx !== t.lastStepIndex) {
                t.lastStepIndex = eStepIdx;
                triggerMsFootstep(t, false, (eStepIdx % 2 === 0) ? 1 : -1, false);
              }
            }
          }
        }
      }

      const wDiff = wrapAngle(t.aimYaw - t.legYaw);
      if (Math.abs(wDiff) > MAX_WAIST_TWIST) t.legYaw = wrapAngle(t.aimYaw - Math.sign(wDiff) * MAX_WAIST_TWIST);

      // Primary Burst Fire (Gouf Custom fires rapid 9-round 75mm Gatling Shield streams from exact barrel muzzle!)
      if (t.gatlingRecoil > 0) t.gatlingRecoil = Math.max(0, t.gatlingRecoil - dt * 10);
      if (t.slashTime > 0) {
        t.slashTime = Math.max(0, t.slashTime - dt);
        const sp = 1.0 - t.slashTime / (t.slashDur || 0.56);
        if (!t.slashHitDone && sp >= strikes[t.slashStep].hit) {
          t.slashHitDone = true;
          const fx = t.x + Math.cos(t.aimYaw) * 24, fy = t.y + Math.sin(t.aimYaw) * 24, fz = t.z + 20;
          addFlashLight(fx, fy, fz, .78, .85, .94, 105, 3, .18);
          addWindShockwave(fx, fy, 92, 1.5, 250);
          sfx.playPlasmaBlade();
          if (distP < 92) {
            const cloakMult = (t.stealthTimer || 0) > 0 ? 1.20 : 1.0;
            if (t.currentTarget && t.currentTarget.hp > 0) {
              damageTarget(t.currentTarget, Math.round([22, 26, 30][t.slashStep] * cloakMult), t.currentTarget.x, t.currentTarget.y, (t.currentTarget.z || 0) + 18, 95, t.aimYaw, 'melee', false, true);
            } else {
              damagePlayer(Math.round([12,14,16][t.slashStep] * cloakMult), mech.x, mech.y, mech.z + 18);
              applyMeleeHitstun(mech, true);
            }
          }
        }
        if (!t.slashTime && t.slashStep < 2) {
          t.slashStep++;
          t.slashTime = t.slashDur = strikes[t.slashStep].duration * 1.4;
          t.slashHitDone = false;
        }
      }

      t.fireCd -= dt;
      if (!blindToPlayer && t.fireCd <= 0 && distP < 440 && !(t.slashTime > 0)) {
        const isRapidMg = !eMeta?.beam && !eMeta?.railgunPrimary && !eMeta?.boomerangPrimary && !eMeta?.missilePrimary && !eMeta?.shotgunPellets && !eMeta?.explosivePrimary;
        if (t.isIntruder) {
          t.fireCd = (isRapidMg ? 0.68 : 0.62) + Math.random() * 0.35;
        } else if (t.isMegaBoss) {
          t.fireCd = 0.82 + Math.random() * 0.42;
        } else if (t.isBoss) {
          t.fireCd = 1.05 + Math.random() * 0.50;
        } else {
          t.fireCd = (isRapidMg ? 1.85 : 1.95) + Math.random() * 0.60;
        }
        t.burstLeft = isRapidMg ? (t.isBoss ? 5 : 4) : 1;
        t.burstCd = 0;
      }
      if (t.burstLeft > 0 && !(t.slashTime > 0)) {
        t.burstCd -= dt;
        if (t.burstCd <= 0) {
          t.burstLeft--;
          t.burstCd = 0.095;
          t.gatlingRecoil = 1.0;
          const a = t.aimYaw + (Math.random() - 0.5) * 0.045;
          const useMuz = Number.isFinite(t.muzzlePos?.x);
          const fx = useMuz ? t.muzzlePos.x : (t.x + Math.cos(a) * 16);
          const fy = useMuz ? t.muzzlePos.y : (t.y + Math.sin(a) * 16);
          const fz = useMuz ? t.muzzlePos.z : (t.z + 21);
          const sTag = { shooterFaction: t.enemyFaction, shooterId: t.id };
          const cloakMult = (t.stealthTimer || 0) > 0 ? 1.20 : 1.0;
          const dzCalc = (spd) => clamp(((t.targetZ ?? mech.z) + 18 - fz) / Math.max(0.08, distP / spd), -160, 160);
          if (eMeta?.boomerangPrimary) {
            const bSpd = 295;
            projectiles.push({
              ...sTag, type: 'boomerang', friendly: false, damage: Math.round((t.isBoss ? 22 : 16) * cloakMult),
              sdMesh: eMeta.boomerangMesh || '1313', sdScale: 2.0, spin: 0,
              x: fx, y: fy, z: fz, vx: Math.cos(a) * bSpd, vy: Math.sin(a) * bSpd, vz: dzCalc(bSpd),
              age: 0, life: 1.55,
            });
            sfx.playPlasmaBlade();
          } else if (eMeta?.missilePrimary) {
            const mc = Math.min(2, eMeta.missilePrimaryCount || 1);
            for (let mi = 0; mi < mc; mi++) {
              const ma = a + (mi - (mc - 1) * 0.5) * 0.24;
              projectiles.push({
                ...sTag, type: 'missile', friendly: false, damage: Math.round((t.isBoss ? 18 : 13) * cloakMult),
                sdMesh: eMeta.missilePrimaryMesh || '1312', smokeTimer: 0,
                x: fx, y: fy, z: fz + mi * 2, vx: Math.cos(ma) * 165, vy: Math.sin(ma) * 165, vz: 35,
                tx: tgtX, ty: tgtY, tz: (t.targetZ ?? mech.z) + 18, age: 0, life: 2.2,
              });
            }
            sfx.playMissileLaunch();
          } else if (eMeta?.railgunPrimary) {
            const rSpd = 470;
            const perpX = -Math.sin(a), perpY = Math.cos(a);
            const sides = eMeta.twinPrimary ? [-1, 1] : [0];
            for (const s of sides) {
              projectiles.push({
                ...sTag, type: 'asr_slug', friendly: false, damage: Math.round((t.isBoss ? 24 : 15) * cloakMult), trailTimer: 0,
                x: fx + perpX * s * 6, y: fy + perpY * s * 6, z: fz,
                vx: Math.cos(a) * rSpd, vy: Math.sin(a) * rSpd, vz: dzCalc(rSpd), age: 0, life: 1.35,
              });
            }
            addFlashLight(fx, fy, fz, 1.0, 0.88, 0.42, 70, 1.8, 0.09);
            sfx.playAutocannon();
          } else if (eMeta?.shotgunPellets) {
            const pc = Math.min(5, eMeta.shotgunPellets);
            for (let k = 0; k < pc; k++) {
              const sa = a + (k - (pc - 1) * 0.5) * 0.085;
              projectiles.push({
                ...sTag, type: 'enemy_bolt', friendly: false, damage: Math.round(10 * cloakMult), lit: k % 2 === 0,
                x: fx, y: fy, z: fz, vx: Math.cos(sa) * 310, vy: Math.sin(sa) * 310, vz: dzCalc(310), age: 0, life: 0.85,
              });
            }
            sfx.playAutocannon();
          } else if (eMeta?.explosivePrimary) {
            const rSpd = 285;
            projectiles.push({
              ...sTag, type: 'bazooka_rocket', friendly: false, damage: Math.round(24 * cloakMult), smokeTimer: 0,
              x: fx, y: fy, z: fz, vx: Math.cos(a) * rSpd, vy: Math.sin(a) * rSpd, vz: dzCalc(rSpd), age: 0, life: 1.6,
            });
            sfx.playMetalSlugExplosion(false);
          } else if (eMeta?.beam) {
            const bm = eMeta.beam;
            const isHeavyB = !!(bm.seedCannon || bm.greenCannon);
            const bSpd = bm.spray ? 380 : (isHeavyB ? 530 : 470);
            const bc = bm.color || [1.0, 0.28, 0.58];
            const perpX = -Math.sin(a), perpY = Math.cos(a);
            const sides = eMeta.twinPrimary ? [-1, 1] : [0];
            for (const s of sides) {
              projectiles.push({
                ...sTag, type: 'enemy_beam', friendly: false,
                damage: Math.round((isHeavyB ? (t.isBoss ? 28 : 20) : (bm.spray ? 15 : (t.isBoss ? 21 : 14))) * cloakMult),
                beam: {
                  length: bm.spray ? 28 : (isHeavyB ? 155 : 88),
                  range: bm.spray ? 340 : 560,
                  speed: bSpd,
                  width: isHeavyB ? 1.55 : (bm.spray ? 0.92 : 1.05),
                  color: bc,
                  ...(bm.seedCannon ? { seedCannon: true } : {}),
                  ...(bm.greenCannon ? { greenCannon: true } : {}),
                },
                x: fx + perpX * s * 6, y: fy + perpY * s * 6, z: fz,
                vx: Math.cos(a) * bSpd, vy: Math.sin(a) * bSpd, vz: dzCalc(bSpd),
                age: 0, life: bm.spray ? 1.0 : 1.25,
              });
            }
            addFlashLight(fx, fy, fz, bc[0], bc[1], bc[2], isHeavyB ? 86 : 62, isHeavyB ? 2.2 : 1.6, 0.10);
            sfx.playBeam(isHeavyB);
          } else {
            const spd = t.isBoss ? 310 : 265;
            projectiles.push({
              ...sTag, type: 'enemy_bolt', friendly: false, damage: Math.round((t.isBoss ? 14 : 11) * cloakMult),
              lit: (t.burstLeft % 2 === 0),
              x: fx, y: fy, z: fz, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, vz: dzCalc(spd), age: 0, life: 1.45,
            });
            addParticle({
              x: fx, y: fy, z: fz, vx: 0, vy: 0, vz: 0, size: 12, sprite: Math.random() < 0.5 ? 16 : 17, rot: Math.random() * 6.28,
              age: 0, life: 0.06, r: 1, g: 0.82, b: 0.48, alpha: 1, emissive: true,
            });
          }
        }
      }

      // Boss Full Player-Parity Multi-Slot Arsenal (Weighted Random across ALL owned W2/W3/W4 + Melee!)
      if (t.isBoss) {
        t.cannonTime = Math.max(0, (t.cannonTime || 0) - dt);
        t.heavyCd -= dt;
        if (!blindToPlayer && t.heavyCd <= 0 && distP < 480) {
          const livingB = Math.max(1, state.activeBosses.length);
          const bossTempo = t.isIntruder
            ? 1.0
            : clamp((1.0 - Math.max(0, (t.bossEncNum || 1) - 4) * 0.03) * (1 + (livingB - 1) * 0.24), 0.76, 1.75);
          t.heavyCd = t.isIntruder
            ? (1.75 + Math.random() * 0.65)
            : (t.isMegaBoss ? (2.05 + Math.random() * 0.75) : (2.55 + Math.random() * 0.90)) * bossTempo;
          const b2 = eMeta?.builtin2;
          const b3 = eMeta?.builtin3;
          const b4 = eMeta?.builtin4;
          const fx = Number.isFinite(t.muzzlePos?.x) ? t.muzzlePos.x : (t.x + Math.cos(t.aimYaw) * 20);
          const fy = Number.isFinite(t.muzzlePos?.y) ? t.muzzlePos.y : (t.y + Math.sin(t.aimYaw) * 20);
          const fz = Number.isFinite(t.muzzlePos?.z) ? t.muzzlePos.z : (t.z + 22);
          const sTag = { shooterFaction: t.enemyFaction, shooterId: t.id };
          const cloakMult = (t.stealthTimer || 0) > 0 ? 1.20 : 1.0;
          const dzHeavy = (spd) => clamp(((t.targetZ ?? mech.z) + 18 - fz) / Math.max(0.07, distP / spd), -130, 130);

          const launchEnemyMissiles = (count, dmg, zLaunch) => {
            for (let mi = 0; mi < count; mi++) {
              const fan = (mi - (count - 1) * 0.5) * 0.34;
              const initA = t.aimYaw + fan;
              projectiles.push({
                ...sTag, type: 'missile', friendly: false, damage: Math.round(dmg * cloakMult), sdMesh: '1312', smokeTimer: 0,
                x: t.x + Math.cos(initA) * 12, y: t.y + Math.sin(initA) * 12, z: t.z + zLaunch + (mi % 2) * 3,
                vx: Math.cos(initA) * 140, vy: Math.sin(initA) * 140, vz: 72 + (mi % 2) * 16,
                tx: tgtX, ty: tgtY, tz: (t.targetZ ?? mech.z) + 18, age: 0, life: 2.35,
              });
            }
            sfx.playMissileLaunch();
          };
          const fireEnemyCannon = (spec, speed = 535, fallbackDmg = 34) => {
            t.cannonTime = 0.72; t.gatlingRecoil = 1.4;
            const bc = spec.beamColor || (spec.greenCannon ? [0.24, 1.0, 0.50] : [1.0, 0.14, 0.22]);
            const perpX = -Math.sin(t.aimYaw), perpY = Math.cos(t.aimYaw);
            const sides = spec.twin ? [-1, 1] : [0];
            for (const s of sides) {
              projectiles.push({
                ...sTag, type: 'enemy_beam', friendly: false,
                damage: Math.round((spec.twin ? Math.max(20, fallbackDmg * 0.72) : fallbackDmg) * cloakMult),
                beam: {
                  length: spec.beamLength || 195, range: 640, speed,
                  width: spec.beamWidth || 1.75, color: bc,
                  ...(spec.seedCannon ? { seedCannon: true } : {}),
                  ...(spec.greenCannon ? { greenCannon: true } : {}),
                  ...(spec.homingBeam ? { homingBeam: true } : {}),
                },
                x: fx + perpX * s * 7, y: fy + perpY * s * 7, z: fz + 2,
                vx: Math.cos(t.aimYaw) * speed, vy: Math.sin(t.aimYaw) * speed, vz: dzHeavy(speed),
                age: 0, life: 1.38,
              });
            }
            addFlashLight(fx, fy, fz, bc[0], bc[1], bc[2], 125, 3.0, 0.18);
            sfx.playBeam(true);
          };
          const fireEnemyBazooka = () => {
            t.cannonTime = 0.62; t.gatlingRecoil = 1.3;
            const spd = 300;
            projectiles.push({
              ...sTag, type: 'bazooka_rocket', friendly: false, damage: Math.round(32 * cloakMult), sdMesh: '0435', smokeTimer: 0,
              x: fx, y: fy, z: fz + 3, vx: Math.cos(t.aimYaw) * spd, vy: Math.sin(t.aimYaw) * spd, vz: dzHeavy(spd),
              age: 0, life: 1.85,
            });
            addFlashLight(fx, fy, fz + 3, 1.0, 0.72, 0.30, 96, 2.5, 0.14);
            sfx.playMetalSlugExplosion(false);
          };
          const fireEnemyRailgun = (spec) => {
            t.cannonTime = 0.60; t.gatlingRecoil = 1.3;
            const spd = 470;
            const perpX = -Math.sin(t.aimYaw), perpY = Math.cos(t.aimYaw);
            const count = spec.burst || (spec.twin ? 2 : 1);
            for (let r = 0; r < count; r++) {
              const s = (r - (count - 1) * 0.5) * 8;
              projectiles.push({
                ...sTag, type: 'asr_slug', friendly: false,
                damage: Math.round((count >= 3 ? 17 : 26) * cloakMult), trailTimer: 0,
                x: fx + perpX * s, y: fy + perpY * s, z: fz,
                vx: Math.cos(t.aimYaw) * spd, vy: Math.sin(t.aimYaw) * spd, vz: dzHeavy(spd),
                age: 0, life: 1.45,
              });
            }
            addFlashLight(fx, fy, fz, 1.0, 0.90, 0.45, 95, 2.4, 0.13);
            sfx.playAutocannon();
          };
          const fireEnemyDragoon = (count) => {
            t.cannonTime = 0.68;
            sfx.playBeam(true);
            for (let fi = 0; fi < count; fi++) {
              const angF = (fi / count) * Math.PI * 2 + state.time * 0.7;
              const ox = t.x + Math.cos(angF) * 44;
              const oy = t.y + Math.sin(angF) * 44;
              const oz = t.z + 32 + (fi % 2) * 8;
              const emit = () => {
                if (t.hp <= 0 || state.gameOver || state.mode !== 'playing') return;
                const aimF = Math.atan2(tgtY - oy, tgtX - ox) + (Math.random() - 0.5) * 0.10;
                const fSpd = 480;
                projectiles.push({
                  ...sTag, type: 'enemy_beam', friendly: false, damage: Math.round(14 * cloakMult),
                  beam: { length: 68, range: 520, speed: fSpd, width: 0.95, color: [0.24, 1.0, 0.50] },
                  x: ox, y: oy, z: oz, vx: Math.cos(aimF) * fSpd, vy: Math.sin(aimF) * fSpd,
                  vz: clamp(((t.targetZ ?? mech.z) + 18 - oz) / Math.max(0.08, Math.hypot(tgtX - ox, tgtY - oy) / fSpd), -130, 130),
                  age: 0, life: 1.15,
                });
                addFlashLight(ox, oy, oz, 0.24, 1.0, 0.52, 54, 1.8, 0.12);
              };
              if (count <= 5) emit();
              else delayedBlasts.push({ delay: fi * 0.08, fn: emit });
            }
          };

          // Build weighted move list across ALL owned weapon slots!
          const moves = [];
          if (!b2 && distP < (isMeleeSpec ? 155 : 125)) {
            moves.push({ w: isMeleeSpec ? 3.2 : 1.6, fn: () => {
              t.vx = Math.cos(angToPlayer) * 325; t.vy = Math.sin(angToPlayer) * 325;
              t.evadeTimer = 0.26; t.slashStep = 0; t.slashDur = strikes[0].duration * 1.32;
              t.slashTime = t.slashDur; t.slashHitDone = false; t.burstLeft = 0;
              sfx.playQuickBoost();
            }});
          }
          // Slot 4 signature weapons (Freedom Full Burst, Justice Fatum-00, Providence DRAGOONs, METEOR cannons)
          if (b4) {
            if (b4.seedCannon) {
              moves.push({ w: 2.4, fn: () => {
                fireEnemyCannon(b4, 535, 36);
                if (b3?.railgun) {
                  addFloatingText(t.x, t.y, t.z + 46, 'FULL BURST!', '#ff7a90', 1.08, 0.85);
                  delayedBlasts.push({
                    delay: 0.15,
                    fn: () => {
                      if (t.hp <= 0 || state.gameOver || state.mode !== 'playing') return;
                      const ra = t.aimYaw;
                      const rPerpX = -Math.sin(ra), rPerpY = Math.cos(ra);
                      const rSpd = 475;
                      for (const rs of [-1, 1]) {
                        projectiles.push({
                          ...sTag, type: 'asr_slug', friendly: false, damage: 22, trailTimer: 0,
                          x: t.x + Math.cos(ra) * 18 + rPerpX * rs * 10,
                          y: t.y + Math.sin(ra) * 18 + rPerpY * rs * 10,
                          z: t.z + 20,
                          vx: Math.cos(ra) * rSpd, vy: Math.sin(ra) * rSpd, vz: dzHeavy(rSpd),
                          age: 0, life: 1.45,
                        });
                      }
                      sfx.playAutocannon(true);
                    },
                  });
                }
              }});
            } else if (b4.weapon === 'fatum') {
              moves.push({ w: isMeleeSpec ? 2.8 : 2.4, fn: () => {
                t.vx = Math.cos(angToPlayer) * 355; t.vy = Math.sin(angToPlayer) * 355;
                t.evadeTimer = 0.28; t.cannonTime = 0.55;
                const perpX = -Math.sin(t.aimYaw), perpY = Math.cos(t.aimYaw);
                const fSpd = 475;
                for (const s of [-1, 1]) {
                  projectiles.push({
                    ...sTag, type: 'enemy_beam', friendly: false, damage: Math.round(18 * cloakMult),
                    beam: { length: 58, range: 480, speed: fSpd, width: 1.0, color: [0.24, 1.0, 0.52] },
                    x: fx + perpX * s * 9, y: fy + perpY * s * 9, z: fz + 8,
                    vx: Math.cos(t.aimYaw) * fSpd, vy: Math.sin(t.aimYaw) * fSpd, vz: dzHeavy(fSpd),
                    age: 0, life: 1.15,
                  });
                }
                if (distP < 195) {
                  delayedBlasts.push({
                    delay: 0.18,
                    fn: () => {
                      if (t.hp <= 0 || state.gameOver || state.mode !== 'playing' || (t.slashTime || 0) > 0) return;
                      const dtgtX = (t.currentTarget && t.currentTarget.hp > 0) ? t.currentTarget.x : mech.x;
                      const dtgtY = (t.currentTarget && t.currentTarget.hp > 0) ? t.currentTarget.y : mech.y;
                      if (Math.hypot(dtgtX - t.x, dtgtY - t.y) < 135) {
                        t.slashStep = 0; t.slashDur = strikes[0].duration * 1.25;
                        t.slashTime = t.slashDur; t.slashHitDone = false; t.burstLeft = 0;
                        sfx.playPlasmaBlade();
                      }
                    },
                  });
                }
                addWindShockwave(t.x, t.y, 102, 1.7, 260);
                addFlashLight(fx, fy, fz + 8, 1.0, 0.40, 0.68, 95, 2.2, 0.16);
                sfx.playQuickBoost();
                sfx.playBeam(false);
              }});
            } else if (b4.weapon === 'funnel') {
              moves.push({ w: 2.4, fn: () => fireEnemyDragoon(6) });
            }
          }
          // Slot 3 weapons (includes Blitz Mirage Colloid + 3-burst railgun!)
          if (b3) {
            if ((b3.stealthDur || 0) > 0) {
              moves.push({ w: (t.stealthCd || 0) <= 0 ? 3.5 : 2.0, fn: () => {
                if ((t.stealthCd || 0) <= 0) {
                  t.stealthTimer = 4.0;
                  t.stealthCd = 15.0;
                  const side = Math.random() < 0.5 ? 1 : -1;
                  const da = angToPlayer + Math.PI * 0.35 * side;
                  t.vx = Math.cos(da) * 340;
                  t.vy = Math.sin(da) * 340;
                  t.evadeTimer = 0.28;
                  addFlashLight(t.x, t.y, t.z + 20, 0.55, 0.88, 1.0, 95, 2.4, 0.22);
                  addParticle({
                    x: t.x, y: t.y, z: t.z + 18, vx: 0, vy: 0, vz: 6,
                    size: 20, growRate: 64, sprite: 20, age: 0, life: 0.28,
                    r: 0.52, g: 0.88, b: 1.0, alpha: 0.85, emissive: true,
                  });
                  addFloatingText(t.x, t.y, t.z + 40, 'MIRAGE COLLOID!', '#67e8f9', 0.95, 0.90);
                  sfx.playQuickBoost();
                }
                fireEnemyRailgun(b3);
              }});
            } else if (b3.beamBolt) {
              moves.push({ w: 2.0, fn: () => {
                t.cannonTime = 0.52; t.gatlingRecoil = 1.0;
                const bc = b3.beamColor || [0.22, 1.0, 0.52];
                const spd = 540;
                projectiles.push({
                  ...sTag, type: 'enemy_beam', friendly: false, damage: Math.round(22 * cloakMult),
                  beam: { length: b3.beamLength || 138, range: 640, speed: spd, width: b3.beamWidth || 1.55, color: bc },
                  x: fx, y: fy, z: fz, vx: Math.cos(t.aimYaw) * spd, vy: Math.sin(t.aimYaw) * spd, vz: dzHeavy(spd),
                  age: 0, life: 1.28,
                });
                addFlashLight(fx, fy, fz, bc[0], bc[1], bc[2], 70, 1.8, 0.12);
                sfx.playBeam(false);
              }});
            } else if (b3.seedCannon || b3.greenCannon || b3.homingBeam) {
              moves.push({ w: 2.0, fn: () => fireEnemyCannon(b3, b3.homingBeam ? 490 : 535, 34) });
            } else if (b3.railgun) {
              moves.push({ w: 2.0, fn: () => fireEnemyRailgun(b3) });
            } else if (b3.weapon === 'salvo5' || b3.weapon === 'funnel') {
              moves.push({ w: 2.0, fn: () => fireEnemyDragoon(5) });
            } else if (b3.weapon === 'boomerang') {
              moves.push({ w: 2.0, fn: () => {
                const bSpd = 295;
                for (const s of [-1, 1]) {
                  const ba = t.aimYaw + s * 0.16;
                  projectiles.push({
                    ...sTag, type: 'boomerang', friendly: false, damage: Math.round(20 * cloakMult), sdMesh: '1313', sdScale: 2.0, spin: 0,
                    x: fx, y: fy, z: fz, vx: Math.cos(ba) * bSpd, vy: Math.sin(ba) * bSpd, vz: dzHeavy(bSpd),
                    age: 0, life: 1.6,
                  });
                }
                sfx.playPlasmaBlade();
              }});
            } else if (b3.weapon === 'whip' && distP > 85 && distP < 270 && (t.whipCd || 0) <= 0) {
              moves.push({ w: isMeleeSpec ? 2.6 : 2.0, fn: () => {
                t.whipCd = 5.5 + Math.random() * 2.0;
                fireHeatRod(t, false, tgtX, tgtY, (t.targetZ ?? mech.z) + 18);
              }});
            } else if (b3.weapon === 'rush') {
              moves.push({ w: isMeleeSpec ? 2.6 : 2.0, fn: () => {
                t.vx = Math.cos(angToPlayer) * 350; t.vy = Math.sin(angToPlayer) * 350;
                t.evadeTimer = 0.28; t.slashStep = 0; t.slashDur = strikes[0].duration * 1.25;
                t.slashTime = t.slashDur; t.slashHitDone = false; t.burstLeft = 0;
                addWindShockwave(t.x, t.y, 92, 1.5, 250);
                sfx.playQuickBoost();
              }});
            } else if (b3.weapon === 'missile') {
              const mc = (b3.count || 3) >= 12 ? 6 : Math.min(4, b3.count || 3);
              moves.push({ w: 2.0, fn: () => launchEnemyMissiles(mc, 18, 26) });
            } else if (b3.weapon === 'bazooka') {
              moves.push({ w: 2.0, fn: fireEnemyBazooka });
            } else if (b3.weapon === 'vulcan') {
              moves.push({ w: 1.8, fn: () => {
                const vSpd = 410;
                const enemyHeadTwin = !!b3.headTwin;
                const enemyTick = () => {
                  if (t.hp <= 0 || state.gameOver || state.mode !== 'playing') return;
                  const mList = enemyHeadTwin
                    ? getHeadVulcanMuzzles(t, t.aimYaw, t.type, false)
                    : [[t.x + Math.cos(t.aimYaw) * 14, t.y + Math.sin(t.aimYaw) * 14, t.z + 20]];
                  for (const [ox, oy, oz] of mList) {
                    const va = t.aimYaw + (Math.random() - 0.5) * 0.06;
                    projectiles.push({
                      ...sTag, type: 'bullet', friendly: false, vulcan: true, damage: Math.round(7 * cloakMult),
                      x: ox, y: oy, z: oz, vx: Math.cos(va) * vSpd, vy: Math.sin(va) * vSpd, vz: dzHeavy(vSpd),
                      age: 0, life: 0.9,
                    });
                  }
                  sfx.playAutocannon(true);
                };
                for (let v = 0; v < 4; v++) {
                  if (v === 0) enemyTick();
                  else delayedBlasts.push({ delay: v * 0.075, fn: enemyTick });
                }
              }});
            }
          }
          // Slot 2 ranged weapons (Buster shotgun, Launcher missiles, Calamity bazooka, Verde Buster cannon!)
          if (b2) {
            if (b2.weapon === 'shotgun') {
              moves.push({ w: distP < 220 ? 3.0 : 1.5, fn: () => {
                const pc = 7;
                for (let k = 0; k < pc; k++) {
                  const sa = t.aimYaw + (k - (pc - 1) * 0.5) * 0.08;
                  projectiles.push({
                    ...sTag, type: 'enemy_bolt', friendly: false, damage: Math.round(11 * cloakMult), lit: k % 2 === 0,
                    x: fx, y: fy, z: fz, vx: Math.cos(sa) * 310, vy: Math.sin(sa) * 310, vz: dzHeavy(310), age: 0, life: 0.85,
                  });
                }
                addFlashLight(fx, fy, fz, 1.0, 0.85, 0.42, 90, 2.2, 0.09);
                sfx.playShotgun();
              }});
            } else if (b2.weapon === 'missile') {
              moves.push({ w: 2.0, fn: () => launchEnemyMissiles(Math.min(4, b2.count || 4), 18, 28) });
            } else if (b2.weapon === 'bazooka') {
              moves.push({ w: 2.0, fn: fireEnemyBazooka });
            } else if (b2.seedCannon || b2.greenCannon) {
              moves.push({ w: 2.2, fn: () => fireEnemyCannon(b2, 540, 36) });
            }
          }

          if (moves.length > 0) {
            let totalW = 0;
            for (const m of moves) totalW += m.w;
            let pick = Math.random() * totalW;
            for (const m of moves) {
              pick -= m.w;
              if (pick <= 0) { m.fn(); break; }
            }
          }
        }
      }
    } else if (t.isTank) {
      // M61A5 Type-61, HT-01B Magella Attack, AND A Baoa Qu Space Pods (RB-79 Ball & MP-02A Oggo!)
      const isPod = !!t.isSpacePod;
      const desiredDist = isPod ? 155 : 175;
      const radial = clamp((distP - desiredDist) / 70, -0.45, 1.0);
      const tangA = angToPlayer + Math.PI * 0.5 * t.flankSign;
      const moveSpd = isPod ? 74 : 44;
      t.vx = lerp(t.vx || 0, (Math.cos(angToPlayer) * radial + Math.cos(tangA) * (isPod ? 0.68 : 0.45)) * moveSpd, Math.min(1, dt * (isPod ? 2.8 : 3.5)));
      t.vy = lerp(t.vy || 0, (Math.sin(angToPlayer) * radial + Math.sin(tangA) * (isPod ? 0.68 : 0.45)) * moveSpd, Math.min(1, dt * (isPod ? 2.8 : 3.5)));
      const slowMultT = (t.slowTimer || 0) > 0 ? (1 - (t.slowPct || 0.25)) : 1.0;
      const _pbE2 = getActivePlayableBounds();
      t.x = clamp(t.x + t.vx * dt * slowMultT, _pbE2.minX + 5, _pbE2.maxX - 5);
      t.y = clamp(t.y + t.vy * dt * slowMultT, _pbE2.minY + 5, _pbE2.maxY - 5);
      if (isPod) {
        t.z = 12 + Math.sin(state.time * 2.4 + (t.bobPhase || 0)) * 3.5;
      } else {
        resolveBuildingCollisions(t, 12);
      }
      if (isPod) {
        t.hullYaw = lerpAngle(t.hullYaw, angToPlayer, Math.min(1, dt * 4.5));
      } else if (Math.hypot(t.vx, t.vy) > 4) {
        t.hullYaw = lerpAngle(t.hullYaw, Math.atan2(t.vy, t.vx), Math.min(1, dt * 3.5));
      }

      const leadT = clamp(distP / 245, 0, 0.65);
      const aimA = Math.atan2((tgtY + tgtVy * leadT * 0.6) - t.y, (tgtX + tgtVx * leadT * 0.6) - t.x);
      t.turretYaw = lerpAngle(t.turretYaw, aimA, Math.min(1, dt * (isPod ? 4.8 : 3.2)));

      t.fireCd -= dt;
      if (!blindToPlayer && t.fireCd <= 0 && distP < 380) {
        const spd = isPod ? 275 : 248;
        if (t.type === 'ball') {
          // RB-79 Ball: Top 180mm Low-Recoil Cannon Shell!
          t.fireCd = 2.0 + Math.random() * 1.1;
          const fx = t.x + Math.cos(t.turretYaw) * 14, fy = t.y + Math.sin(t.turretYaw) * 14;
          projectiles.push({
            type: 'tank_shell', friendly: false, damage: 38, x: fx, y: fy, z: t.z + 10,
            vx: Math.cos(t.turretYaw) * spd, vy: Math.sin(t.turretYaw) * spd,
            vz: clamp(((t.targetZ ?? mech.z) + 12 - (t.z + 10)) / Math.max(0.08, distP / spd), -65, 65), age: 0, life: 1.9,
          });
          addFlashLight(fx, fy, t.z + 10, 1.0, 0.72, 0.28, 72, 2.0, 0.10);
        } else if (t.type === 'oggo') {
          // MP-02A Oggo: Rocket Pod ONLY (balanced directly against RB-79 Ball's 180mm Cannon!)
          t.fireCd = 2.05 + Math.random() * 1.05;
          const rightA = t.turretYaw + Math.PI * 0.5;
          const fx = t.x + Math.cos(t.turretYaw) * 10 - Math.cos(rightA) * 4.2;
          const fy = t.y + Math.sin(t.turretYaw) * 10 - Math.sin(rightA) * 4.2;
          projectiles.push({
            type: 'bazooka_rocket', friendly: false, damage: 36, smokeTimer: 0,
            x: fx, y: fy, z: t.z + 8,
            vx: Math.cos(t.turretYaw) * 265, vy: Math.sin(t.turretYaw) * 265,
            vz: clamp(((t.targetZ ?? mech.z) + 12 - (t.z + 8)) / Math.max(0.08, distP / 265), -65, 65),
            age: 0, life: 1.9,
          });
          addFlashLight(fx, fy, t.z + 8, 1.0, 0.62, 0.22, 70, 1.9, 0.10);
        } else if (t.type === 'type61') {
          t.fireCd = 2.3 + Math.random() * 1.2;
          const rightA = t.turretYaw + Math.PI * 0.5;
          for (const side of [-2.2, 2.2]) {
            const fx = t.x + Math.cos(t.turretYaw) * 17 + Math.cos(rightA) * side;
            const fy = t.y + Math.sin(t.turretYaw) * 17 + Math.sin(rightA) * side;
            projectiles.push({
              type: 'tank_shell', friendly: false, damage: 34, x: fx, y: fy, z: 7,
              vx: Math.cos(t.turretYaw) * spd, vy: Math.sin(t.turretYaw) * spd,
              vz: clamp((mech.z + 12 - 7) / Math.max(0.08, distP / spd), -65, 65), age: 0, life: 1.9,
            });
          }
          addFlashLight(t.x + Math.cos(t.turretYaw) * 16, t.y + Math.sin(t.turretYaw) * 16, 9, 1.0, 0.65, 0.2, 70, 2.0, 0.10);
        } else {
          t.fireCd = 2.3 + Math.random() * 1.2;
          const fx = t.x + Math.cos(t.turretYaw) * 20, fy = t.y + Math.sin(t.turretYaw) * 20;
          projectiles.push({
            type: 'tank_shell', friendly: false, damage: 44, x: fx, y: fy, z: 9,
            vx: Math.cos(t.turretYaw) * (spd + 20), vy: Math.sin(t.turretYaw) * (spd + 20),
            vz: clamp((mech.z + 12 - 9) / Math.max(0.08, distP / spd), -65, 65), age: 0, life: 1.9,
          });
          addFlashLight(t.x + Math.cos(t.turretYaw) * 16, t.y + Math.sin(t.turretYaw) * 16, 9, 1.0, 0.65, 0.2, 70, 2.0, 0.10);
        }
      }
      // Magella Base 3-Barrel Nose Autocannon
      if (t.type === 'magella') {
        t.mgCd -= dt;
        if (t.mgCd <= 0 && distP < 270) {
          t.mgCd = 1.6 + Math.random() * 0.9;
          const fx = t.x + Math.cos(t.hullYaw) * 12, fy = t.y + Math.sin(t.hullYaw) * 12;
          projectiles.push({
            type: 'enemy_bolt', friendly: false, damage: 14, x: fx, y: fy, z: 5,
            vx: Math.cos(t.hullYaw) * 260, vy: Math.sin(t.hullYaw) * 260, vz: 0, age: 0, life: 1.35,
          });
        }
      }
    }
  }

  // Update Active Gouf Heat Rod Grapple Wires (Extend -> Latch & Pull + 2s Paralysis -> Retract!)
  for (let i = activeWhips.length - 1; i >= 0; i--) {
    const w = activeWhips[i];
    w.age += dt;
    w.phaseTime += dt;
    const c = w.caster;
    if (!c || (w.friendly ? state.gameOver : c.hp <= 0) || (c.hitstunTimer || 0) > 0 || (c.paralysisTimer || 0) > 0) {
      swapRemoveAt(activeWhips, i);
      continue;
    }
    const [ox, oy, oz] = getHeatRodOrigin(c, w.friendly);
    w.originX = ox; w.originY = oy; w.originZ = oz;
    c.whipTime = Math.max(c.whipTime || 0, 0.08);

    if (w.phase === 'extend') {
      const spd = 1280;
      const stepDist = spd * dt;
      w.tipX += Math.cos(w.aim) * stepDist;
      w.tipY += Math.sin(w.aim) * stepDist;
      const curDist = Math.hypot(w.tipX - ox, w.tipY - oy);
      w.tipZ = lerp(oz, w.targetZ, clamp(curDist / Math.max(40, w.maxRange), 0, 1));

      let caught = null;
      if (w.friendly) {
        for (const t of destructibles) {
          if (!t.isEnemy || t.hp <= 0) continue;
          if (Math.hypot(t.x - w.tipX, t.y - w.tipY) < (t.radius || 13) + 14) {
            caught = t; break;
          }
        }
      } else {
        if (Math.hypot(mech.x - w.tipX, mech.y - w.tipY) < 22) caught = mech;
      }

      if (caught) {
        w.hooked = caught;
        w.phase = 'pull';
        w.phaseTime = 0;
        w.pullStartX = caught.x;
        w.pullStartY = caught.y;
        const angFromCaster = Math.atan2(caught.y - c.y, caught.x - c.x);
        const stopD = (caught.radius || 13) + 24;
        w.pullGoalX = clamp(c.x + Math.cos(angFromCaster) * stopD, 185, WORLD_W - 185);
        w.pullGoalY = clamp(c.y + Math.sin(angFromCaster) * stopD, 185, WORLD_H - 185);
        if (w.friendly) {
          damageTarget(caught, Math.round((w.whipDmg || 85) * Math.max(mech.axeDmgMult, mech.specialDmgMult)), caught.x, caught.y, (caught.z || 0) + 16, 0, w.aim, 'heavy');
          if (caught.hp > 0) applyParalysis(caught, false, WHIP_PARALYSIS_DUR);
        } else {
          damagePlayer(18, mech.x, mech.y, mech.z + 18);
          applyParalysis(mech, true, WHIP_PARALYSIS_DUR);
        }
        state.shake = Math.min(8, state.shake + 2.5);
      } else if (curDist >= w.maxRange || hitBuilding(w.tipX, w.tipY, w.tipZ)) {
        w.phase = 'retract';
        w.phaseTime = 0;
        w.retractStartX = w.tipX;
        w.retractStartY = w.tipY;
        w.retractStartZ = w.tipZ;
      }
    } else if (w.phase === 'pull') {
      const h = w.hooked;
      const pullDur = 0.24;
      const u = clamp(w.phaseTime / pullDur, 0, 1);
      const ease = 1 - Math.pow(1 - u, 3);
      if (h && (w.friendly ? h.hp > 0 : !state.gameOver)) {
        h.x = lerp(w.pullStartX, w.pullGoalX, ease);
        h.y = lerp(w.pullStartY, w.pullGoalY, ease);
        h.vx = 0; h.vy = 0;
        resolveBuildingCollisions(h, h.isMs || !w.friendly ? 14 : 12);
        w.tipX = h.x;
        w.tipY = h.y;
        w.tipZ = (h.z || 0) + 18;
      }
      if (u >= 1) {
        w.phase = 'retract';
        w.phaseTime = 0;
        w.retractStartX = w.tipX;
        w.retractStartY = w.tipY;
        w.retractStartZ = w.tipZ;
      }
    } else {
      const retDur = 0.13;
      const u = clamp(w.phaseTime / retDur, 0, 1);
      w.tipX = lerp(w.retractStartX, ox, u);
      w.tipY = lerp(w.retractStartY, oy, u);
      w.tipZ = lerp(w.retractStartZ, oz, u);
      if (u >= 1) {
        c.whipTime = 0;
        swapRemoveAt(activeWhips, i);
      }
    }
  }

  // Projectiles Update
  while (projectiles.length > 260) swapRemoveAt(projectiles, 0);
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.age += dt;
    if (p.age >= p.life) { swapRemoveAt(projectiles, i); continue; }

    let reachedGoal = false;
    if (p.type === 'missile') {
      let gx = p.tx, gy = p.ty, gz = p.tz;
      if (p.friendly) {
        if (p.targetRef && p.targetRef.hp > 0) { gx = p.targetRef.x; gy = p.targetRef.y; gz = p.targetRef.z + p.targetRef.height * 0.45; }
      } else if (p.targetPlayer === false && Number.isFinite(p.targetX)) {
        gx = p.targetX; gy = p.targetY; gz = p.targetZ || 20;
      } else {
        if ((mech.stealthTimer || 0) > 0) p.lostLock = true;
        if (p.lostLock) {
          // Mirage Colloid broke missile lock: fly dumb/straight along current vector!
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          if (Math.hypot(p.x - mech.x, p.y - mech.y) < 15 && Math.abs(p.z - (mech.z + 18)) < 22) {
            damagePlayer(p.damage || 18, p.x, p.y, p.z);
            spawnMetalSlugExplosion(p.x, p.y, p.z, false);
            swapRemoveAt(projectiles, i);
            continue;
          }
          if (p.z <= 0 || hitBuilding(p.x, p.y, p.z)) {
            spawnMetalSlugExplosion(p.x, p.y, p.z, false);
            swapRemoveAt(projectiles, i);
          }
          continue;
        }
        gx = mech.x; gy = mech.y; gz = mech.z + 20;
      }
      const dx = gx - p.x, dy = gy - p.y, dz = gz - p.z;
      const dist = Math.hypot(dx, dy, dz) || 1;
      if (dist < (p.friendly ? 10 : 14) && p.age > 0.16) reachedGoal = true;
      else {
        const mSpd = p.friendly ? 340 : 245;
        const turnRate = p.friendly ? (p.age < 0.16 ? 2.4 : 11.5) : (p.age < 0.20 ? 1.8 : 4.8);
        p.vx = lerp(p.vx, (dx / dist) * mSpd, Math.min(1, dt * turnRate));
        p.vy = lerp(p.vy, (dy / dist) * mSpd, Math.min(1, dt * turnRate));
        p.vz = lerp(p.vz, (dz / dist) * mSpd, Math.min(1, dt * turnRate));
      }
      p.smokeTimer -= dt;
      if (p.smokeTimer <= 0) {
        p.smokeTimer = 0.02;
        addParticle({
          x: p.x, y: p.y, z: p.z, vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 0.5) * 6, vz: 6,
          size: 8.5, growRate: 8, sprite: 22, age: 0, life: 0.36, r: 0.96, g: 0.92, b: 0.86, alpha: 0.86,
        });
      }
    } else if (p.type === 'bazooka_rocket') {
      p.smokeTimer -= dt;
      if (p.smokeTimer <= 0) {
        p.smokeTimer = 0.018;
        addParticle({
          x: p.x, y: p.y, z: p.z, vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 10, vz: 8,
          size: 11, growRate: 12, sprite: 22, age: 0, life: 0.45, r: 1.0, g: 0.92, b: 0.82, alpha: 0.92,
        });
      }
    } else if (p.type === 'boomerang') {
      p.spin = (p.spin || 0) + dt * 26;
      let tgt = (p.targetRef && p.targetRef.hp > 0) ? p.targetRef : null;
      if (!tgt && p.friendly) {
        let bestD = 380;
        for (const cand of destructibles) {
          if (!cand.isEnemy || cand.hp <= 0) continue;
          const d = Math.hypot(cand.x - p.x, cand.y - p.y);
          if (d < bestD) { bestD = d; tgt = cand; }
        }
        p.targetRef = tgt;
      }
      if (tgt) {
        const dx = tgt.x - p.x, dy = tgt.y - p.y, dz = (tgt.z + (tgt.height || 24) * 0.5) - p.z;
        const dist = Math.hypot(dx, dy, dz) || 1;
        const bSpd = p.homingSpeed || 460;
        const turnRate = p.age < 0.12 ? 3.5 : 10.5;
        p.vx = lerp(p.vx, (dx / dist) * bSpd, Math.min(1, dt * turnRate));
        p.vy = lerp(p.vy, (dy / dist) * bSpd, Math.min(1, dt * turnRate));
        p.vz = lerp(p.vz, (dz / dist) * bSpd, Math.min(1, dt * turnRate));
      }
      p.trailTimer = (p.trailTimer || 0) - dt;
      if (p.trailTimer <= 0) {
        p.trailTimer = 0.025;
        addParticle({
          x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, size: 7.5, growRate: 18, sprite: 20,
          age: 0, life: 0.14, r: 1.0, g: 0.38, b: 0.88, alpha: 0.72, emissive: true,
        });
      }
    } else if (p.type === 'asr_slug') {
      p.trailTimer -= dt;
      if (p.trailTimer <= 0) {
        if (p.railgun) {
          p.trailTimer = 0.016;
          addParticle({
            x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, size: 6.0, growRate: 10, sprite: 22,
            age: 0, life: 0.16, r: 0.92, g: 0.94, b: 1.0, alpha: 0.52,
          });
        } else {
          p.trailTimer = 0.012;
          addParticle({
            x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, size: 9, growRate: 45, sprite: 20,
            age: 0, life: 0.16, r: 1.0, g: 0.88, b: 0.55, alpha: 0.8, emissive: true,
          });
        }
      }
    }

    // Fast beams can cross an entire tank in one slow frame. Test along the
    // segment, stopping at the first obstacle or armor surface.
    if(p.beam || p.vulcan){
      // Only the leading edge collides normally; lingering SEED/Green/Homing beams keep their full trajectory active.
      if(p.stopped) {
        if ((p.beam?.seedCannon || p.beam?.greenCannon || p.beam?.homingBeam) && p.friendly && Number.isFinite(p.ox)) {
          if (!p.hitIds) p.hitIds = new Set();
          if (p.beam?.homingBeam && Array.isArray(p.beamPts) && p.beamPts.length >= 2) {
            for (let pi = 0; pi < p.beamPts.length - 1; pi++) {
              const a = p.beamPts[pi], b = p.beamPts[pi + 1];
              const segX = b.x - a.x, segY = b.y - a.y;
              const segLen2 = segX * segX + segY * segY;
              if (segLen2 < 1e-3) continue;
              const beamAng = Math.atan2(segY, segX);
              for (let j = 0; j < destructibles.length; j++) {
                const t = destructibles[j];
                if (t.hp <= 0 || p.hitIds.has(t.id)) continue;
                const u = clamp(((t.x - a.x) * segX + (t.y - a.y) * segY) / segLen2, 0, 1);
                const cz = a.z + (b.z - a.z) * u;
                if (cz < t.z - 8 || cz > t.z + t.height + 12) continue;
                const cx = a.x + segX * u, cy = a.y + segY * u;
                const r = t.radius + 10;
                if ((t.x - cx) ** 2 + (t.y - cy) ** 2 < r * r) {
                  p.hitIds.add(t.id);
                  damageTarget(t, p.damage, cx, cy, cz, p.beam.width * 24, beamAng, p.dmgKind || 'heavy', !!p.isCrit);
                  beamSparks({ ...p, x: cx, y: cy, z: cz });
                }
              }
            }
          } else {
            const segX = p.x - p.ox, segY = p.y - p.oy;
            const segLen2 = segX * segX + segY * segY;
            if (segLen2 > 1e-3) {
              const beamAng = Math.atan2(segY, segX);
              for (let j = 0; j < destructibles.length; j++) {
                const t = destructibles[j];
                if (t.hp <= 0 || p.hitIds.has(t.id)) continue;
                const u = clamp(((t.x - p.ox) * segX + (t.y - p.oy) * segY) / segLen2, 0, 1);
                const cz = p.oz + (p.z - p.oz) * u;
                if (cz < t.z - 6 || cz > t.z + t.height + 10) continue;
                const cx = p.ox + segX * u, cy = p.oy + segY * u;
                const r = t.radius + 9;
                if ((t.x - cx) ** 2 + (t.y - cy) ** 2 < r * r) {
                  p.hitIds.add(t.id);
                  damageTarget(t, p.damage, cx, cy, cz, p.beam.width * 24, beamAng, p.dmgKind || 'heavy', !!p.isCrit);
                  beamSparks({ ...p, x: cx, y: cy, z: cz });
                }
              }
            }
          }
        }
        continue;
      }
      if (p.beam?.homingBeam && p.friendly) {
        let tgt = (p.targetRef && p.targetRef.hp > 0) ? p.targetRef : null;
        if (!tgt) {
          let bestD2 = 580 * 580;
          for (let j = 0; j < destructibles.length; j++) {
            const t = destructibles[j];
            if (t.hp <= 0) continue;
            const d2 = (t.x - p.x) ** 2 + (t.y - p.y) ** 2;
            if (d2 < bestD2) { bestD2 = d2; tgt = t; }
          }
          p.targetRef = tgt;
        }
        if (tgt) {
          const curA = Math.atan2(p.vy, p.vx);
          const desA = Math.atan2(tgt.y - p.y, tgt.x - p.x);
          let diff = desA - curA;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const maxTurn = (p.turnRate || 3.4) * dt;
          const newA = curA + clamp(diff, -maxTurn, maxTurn);
          const hSpd = Math.hypot(p.vx, p.vy) || 1;
          p.vx = Math.cos(newA) * hSpd;
          p.vy = Math.sin(newA) * hSpd;
          const tz = (tgt.z || 0) + (tgt.height || 24) * 0.48;
          const eta = Math.max(0.05, Math.hypot(tgt.x - p.x, tgt.y - p.y) / hSpd);
          p.vz = lerp(p.vz, clamp((tz - p.z) / eta, -260, 260), Math.min(1, dt * 8));
        }
      }
      const speed=Math.hypot(p.vx,p.vy,p.vz);
      if(!Number.isFinite(speed) || speed < 1e-3){ swapRemoveAt(projectiles, i); continue; }
      const range=p.beam?.range;
      const remaining=range ? range/speed-(p.age-dt) : Infinity;
      const travel=Math.max(0, Math.min(dt,remaining));
      const steps=clamp(Math.ceil(speed*travel/4), 1, 64);
      let elapsed=0;
      for(let step=0;step<steps;step++){
        elapsed+=travel/steps;
        p.x+=p.vx*travel/steps; p.y+=p.vy*travel/steps; p.z+=p.vz*travel/steps;
        if (p.beam?.homingBeam && p.beamPts) {
          const lastPt = p.beamPts[p.beamPts.length - 1];
          if (!lastPt || Math.hypot(p.x - lastPt.x, p.y - lastPt.y) >= 12) {
            p.beamPts.push({ x: p.x, y: p.y, z: p.z });
          }
        }
        if(p.z<=0||hitBuilding(p.x,p.y,p.z))break;
        if(p.friendly){
          if (p.vulcan) {
            let intercepted = false;
            for (let m = 0; m < projectiles.length; m++) {
              const ep = projectiles[m];
              if (!ep.friendly && ep.type === 'missile' && ep.life > 0 && !ep.intercepted) {
                const mdx = p.x - ep.x, mdy = p.y - ep.y;
                if (mdx * mdx + mdy * mdy < 20 * 20 && Math.abs(p.z - ep.z) < 28) {
                  interceptEnemyMissile(ep, ep.x, ep.y, ep.z);
                  reachedGoal = true;
                  intercepted = true;
                  break;
                }
              }
            }
            if (intercepted) break;
          }
          const bonus = p.vulcan ? 2 : (p.piercing ? 10 : 4);
          if (p.piercing) {
            if (!p.hitIds) p.hitIds = new Set();
            for (let j = 0; j < destructibles.length; j++) {
              const t = destructibles[j];
              if (t.hp <= 0 || p.hitIds.has(t.id) || p.z < t.z - 6 || p.z > t.z + t.height + 10) continue;
              const dx = p.x - t.x, dy = p.y - t.y, r = t.radius + bonus;
              if (dx * dx + dy * dy < r * r) {
                p.hitIds.add(t.id);
                damageTarget(t, p.damage, p.x, p.y, p.z, p.beam.width * 24, Math.atan2(p.vy, p.vx), p.dmgKind || 'heavy', !!p.isCrit);
                beamSparks(p);
              }
            }
          } else {
            let target = null;
            for (let j = 0; j < destructibles.length; j++) {
              const t = destructibles[j];
              if (t.hp <= 0 || p.z < t.z - 4 || p.z > t.z + t.height + 6) continue;
              const dx = p.x - t.x, dy = p.y - t.y, r = t.radius + bonus;
              if (dx * dx + dy * dy < r * r) { target = t; break; }
            }
            if(target){
              damageTarget(target,p.damage,p.x,p.y,p.z,p.vulcan?6:p.beam.width*10,Math.atan2(p.vy,p.vx),p.dmgKind||(p.vulcan?'sub':'primary'),!!p.isCrit);
              reachedGoal=true;
              break;
            }
          }
        } else {
          if(p.z>=mech.z && p.z<=mech.z+40 && (p.x-mech.x)**2+(p.y-mech.y)**2<(13+(p.vulcan?2:4))**2){
            damagePlayer(p.damage,p.x,p.y,p.z);
            reachedGoal=true;
            break;
          }
          if (p.shooterFaction) {
            let hitRival = null;
            for (let j = 0; j < destructibles.length; j++) {
              const other = destructibles[j];
              if (!other.isEnemy || other.hp <= 0 || other.id === p.shooterId || !other.enemyFaction || other.enemyFaction === p.shooterFaction) continue;
              if (p.z < other.z - 4 || p.z > other.z + other.height + 6) continue;
              const rR = other.radius + 5;
              if ((p.x - other.x) ** 2 + (p.y - other.y) ** 2 < rR * rR) { hitRival = other; break; }
            }
            if (hitRival) {
              damageTarget(hitRival, Math.round((p.damage || 18) * 1.45), p.x, p.y, p.z, 12, Math.atan2(p.vy, p.vx), 'sub', false, true);
              reachedGoal = true;
              break;
            }
          }
          const hitWB = bossShipEvents.find((b) => b.isFriendly && b.hp > 0 && (p.x - b.x) ** 2 + (p.y - b.y) ** 2 < 68 * 68);
          if (hitWB) {
            damageFriendlyShip(hitWB, p.damage || 16, p.x, p.y, p.z);
            reachedGoal = true;
            break;
          }
        }
      }
      if(reachedGoal||p.z<=0||hitAndDamageBuilding(p.x,p.y,p.z,p.vulcan?18:Math.max(48,p.damage||70),p.vx,p.vy,'beam')){
        if (p.beam?.homingBeam && p.beamPts) p.beamPts.push({ x: p.x, y: p.y, z: p.z });
        if(p.vulcan) addFlashLight(p.x,p.y,p.z,1,.8,.3,16,.7,.045);
        else beamSparks(p);
        if(!range) swapRemoveAt(projectiles, i);
        else {
          p.stopped=true;
          p.impact=true;
          p.life=(p.beam?.seedCannon || p.beam?.greenCannon || p.beam?.homingBeam)
            ? p.age+(p.beam.holdDur ?? 0.30)
            : p.age-dt+elapsed+p.beam.length/speed;
        }
      } else if(remaining<=dt){
        if (p.beam?.homingBeam && p.beamPts) p.beamPts.push({ x: p.x, y: p.y, z: p.z });
        p.stopped=true;
        if(p.beam?.seedCannon || p.beam?.greenCannon || p.beam?.homingBeam) p.life=p.age+(p.beam.holdDur ?? 0.30);
      }
      continue;
    }
    // Swept multi-step movement for ultra-fast piercing 180mm Cannon & ASR-78 slugs (prevents tunneling!)
    if (p.type === 'asr_slug' && p.friendly) {
      const spd = Math.hypot(p.vx, p.vy, p.vz);
      const steps = clamp(Math.ceil((spd * dt) / 8), 1, 10);
      let blocked = false;
      for (let s = 0; s < steps; s++) {
        p.x += (p.vx * dt) / steps;
        p.y += (p.vy * dt) / steps;
        p.z += (p.vz * dt) / steps;
        for (const t of destructibles) {
          if (t.hp <= 0 || p.hitIds.has(t.id)) continue;
          const rLim = t.radius + 14;
          const adx = p.x - t.x, ady = p.y - t.y;
          if (adx > rLim || adx < -rLim || ady > rLim || ady < -rLim) continue;
          if (adx * adx + ady * ady < rLim * rLim && p.z >= t.z - 6 && p.z <= t.z + t.height + 10) {
            p.hitIds.add(t.id);
            damageTarget(t, p.damage, p.x, p.y, p.z, 190, Math.atan2(p.vy, p.vx), p.dmgKind || 'heavy');
            if (t.hp > 0 && p.slowPct > 0) {
              const wasSlow = (t.slowTimer || 0) > 0;
              t.slowTimer = Math.max(t.slowTimer || 0, p.slowDur || 3.0);
              t.slowPct = Math.max(t.slowPct || 0, p.slowPct);
              if (!wasSlow) {
                addFloatingText(p.x, p.y, p.z + 10, `SLOW -${Math.round(p.slowPct * 100)}%`, '#6cf0ff', 0.92, 0.72);
              }
            }
            if (p.railgun) {
              spawnRailgunImpact(p.x, p.y, p.z, Math.atan2(p.vy, p.vx));
              state.hitstop = Math.max(state.hitstop, 0.016);
            } else {
              spawnMetalSlugExplosion(p.x, p.y, p.z, false);
              state.hitstop = Math.max(state.hitstop, 0.036);
            }
          }
        }
        if (p.z <= 0 || hitAndDamageBuilding(p.x, p.y, p.z, Math.max(85, p.damage || 120), p.vx, p.vy, p.railgun ? 'kinetic' : 'explosive')) {
          if (p.railgun) spawnRailgunImpact(p.x, p.y, Math.max(1, p.z), Math.atan2(p.vy, p.vx));
          else spawnMetalSlugExplosion(p.x, p.y, Math.max(1, p.z), false);
          blocked = true;
          break;
        }
      }
      if (blocked) swapRemoveAt(projectiles, i);
      continue;
    }

    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;

    let hit = reachedGoal;
    if (!hit && p.friendly) {
      for (const t of destructibles) {
        if (t.hp <= 0) continue;
        if (p.hitIds && p.hitIds.has(t.id)) continue;
        const radBonus = p.type === 'bazooka_rocket' ? 16 : (p.type === 'boomerang' ? 11 : (p.type === 'missile' ? 9 : 5));
        const rLim = t.radius + radBonus;
        const adx = p.x - t.x, ady = p.y - t.y;
        if (adx > rLim || adx < -rLim || ady > rLim || ady < -rLim) continue;
        const zMin = t.isWarship ? (t.z - 28) : (t.z - 4);
        if (adx * adx + ady * ady < rLim * rLim && p.z >= zMin && p.z <= t.z + t.height + 6) {
          const pk = p.dmgKind || (p.type === 'missile' ? 'sub' : 'primary');
          const hitDmg = (p.fromWarship && t.isWhiteBase) ? 40 : ((p.fromWarship && t.isWarship && p.shipDamage) ? p.shipDamage : p.damage);
          damageTarget(t, hitDmg, p.x, p.y, p.z, p.type === 'bazooka_rocket' ? 160 : (p.type === 'missile' ? 65 : 14), Math.atan2(p.vy, p.vx), pk, !!p.isCrit);
          if (p.type === 'boomerang' && t.isEnemy && t.hp > 0) {
            const wasSlow = (t.slowTimer || 0) > 0;
            t.slowTimer = Math.max(t.slowTimer || 0, p.slowDur || 3.0);
            t.slowPct = Math.max(t.slowPct || 0, p.slowPct || 0.25);
            if (!wasSlow) {
              addFloatingText(p.x, p.y, p.z + 10, `SLOW -${Math.round((p.slowPct || 0.25) * 100)}%`, '#6cf0ff', 0.92, 0.72);
            }
            addFlashLight(p.x, p.y, p.z, 0.45, 0.92, 1.0, 48, 1.8, 0.14);
          }
          if (p.type === 'missile' || p.type === 'tank_shell') spawnMetalSlugExplosion(p.x, p.y, p.z, false);
          if (p.type === 'bazooka_rocket') {
            if (t.isEnemy) state.hitstop = Math.max(state.hitstop, 0.026);
            spawnMetalSlugExplosion(p.x, p.y, p.z, true);
            const splashDmg = Math.round(220 * (pk === 'heavy' || pk === 'sub' ? mech.specialDmgMult : mech.mgDmgMult));
            for (const other of destructibles) {
              if (other !== t && other.hp > 0 && Math.hypot(other.x - p.x, other.y - p.y) < 84) {
                damageTarget(other, splashDmg, other.x, other.y, other.z + 10, 120, Math.atan2(other.y - p.y, other.x - p.x), pk);
              }
            }
          }
          hit = true;
          break;
        }
      }
      // Friendly Warship Artillery Cross-Fire can also hit Player MS if caught in the barrage!
      if (!hit && p.fromWarship && p.age > 0.14) {
        const dxyP = Math.hypot(p.x - mech.x, p.y - mech.y);
        if (dxyP < 14 && p.z >= mech.z && p.z <= mech.z + 40) {
          damagePlayer(24, p.x, p.y, p.z);
          spawnMetalSlugExplosion(p.x, p.y, p.z, false);
          hit = true;
        }
      }
    } else if (!hit && !p.friendly) {
      const dxy = Math.hypot(p.x - mech.x, p.y - mech.y);
      const hitRad = p.type === 'bazooka_rocket' ? 16 : (p.type === 'asr_slug' ? 15 : 13);
      if (dxy < hitRad && p.z >= mech.z && p.z <= mech.z + 40) {
        damagePlayer(p.damage || 18, p.x, p.y, p.z);
        if (p.type === 'tank_shell' || p.type === 'bazooka_rocket' || p.type === 'asr_slug' || p.type === 'missile') {
          spawnMetalSlugExplosion(p.x, p.y, p.z, p.type === 'bazooka_rocket');
        }
        hit = true;
      }
      if (!hit && p.shooterFaction) {
        for (const other of destructibles) {
          if (!other.isEnemy || other.hp <= 0 || other.id === p.shooterId || !other.enemyFaction || other.enemyFaction === p.shooterFaction) continue;
          const rR = (other.radius || 12) + hitRad - 4;
          if (Math.hypot(p.x - other.x, p.y - other.y) < rR && p.z >= other.z - 4 && p.z <= other.z + other.height + 6) {
            damageTarget(other, Math.round((p.damage || 18) * 1.45), p.x, p.y, p.z, 18, Math.atan2(p.vy, p.vx), 'sub');
            if (p.type === 'tank_shell' || p.type === 'bazooka_rocket' || p.type === 'missile') {
              spawnMetalSlugExplosion(p.x, p.y, p.z, p.type === 'bazooka_rocket');
            }
            hit = true;
            break;
          }
        }
      }
      const hitWB = bossShipEvents.find((b) => b.isFriendly && b.hp > 0 && Math.hypot(p.x - b.x, p.y - b.y) < b.radius);
      if (!hit && hitWB) {
        damageFriendlyShip(hitWB, p.damage || 16, p.x, p.y, p.z);
        if (p.type === 'tank_shell' || p.type === 'bazooka_rocket' || p.type === 'missile') {
          spawnMetalSlugExplosion(p.x, p.y, p.z, false);
        }
        hit = true;
      } else if (!hit && inSpace) {
        for (const fsh of spaceFleet) {
          if (!fsh.isFriendly || fsh.hp <= 0 || fsh.entering) continue;
          if (Math.hypot(p.x - fsh.x, p.y - fsh.y) < fsh.radius * 0.88) {
            const sDmg = p.fromWarship ? (p.shipDamage || 85) : (p.damage || 16);
            damageFriendlyShip(fsh, sDmg, p.x, p.y, p.z);
            if (p.type === 'tank_shell' || p.type === 'bazooka_rocket') spawnMetalSlugExplosion(p.x, p.y, p.z, false);
            hit = true;
            break;
          }
        }
      }
    }

    if (reachedGoal || (!hit && (p.z <= 0 || hitAndDamageBuilding(p.x, p.y, p.z, p.type === 'bazooka_rocket' ? 210 : (p.type === 'missile' ? 115 : Math.max(55, p.damage || 60)), p.vx, p.vy, (p.type === 'bazooka_rocket' || p.type === 'missile' || p.type === 'tank_shell') ? 'explosive' : 'kinetic')))) {
      hit = true;
      const iz = Math.max(1, p.z);
      if (p.type === 'bazooka_rocket') {
        spawnMetalSlugExplosion(p.x, p.y, iz, true);
        if (destrBldSys) splashDestructibleBuildings(destrBldSys, p.x, p.y, iz, 78, 165, 'explosive', getBuildingDamageCallbacks());
        if (p.friendly) {
          const pk = p.dmgKind || 'primary';
          const splashDmg = Math.round(220 * (pk === 'heavy' || pk === 'sub' ? mech.specialDmgMult : mech.mgDmgMult));
          delayedBlasts.push({ delay: 0.11, fn: () => spawnMetalSlugExplosion(p.x + (Math.random() - 0.5) * 16, p.y + (Math.random() - 0.5) * 16, iz + 6, true) });
          for (const t of destructibles) {
            if (t.hp > 0 && Math.hypot(t.x - p.x, t.y - p.y) < 84) damageTarget(t, splashDmg, t.x, t.y, t.z + 10, 130, Math.atan2(t.y - p.y, t.x - p.x), pk);
          }
        } else if (Math.hypot(mech.x - p.x, mech.y - p.y) < 52) {
          damagePlayer(Math.round((p.damage || 34) * 0.65), p.x, p.y, iz);
        }
      } else if (p.type === 'asr_slug' || p.type === 'missile' || p.type === 'tank_shell') {
        spawnMetalSlugExplosion(p.x, p.y, iz, false);
        if (destrBldSys && (p.type === 'missile' || p.type === 'tank_shell')) {
          splashDestructibleBuildings(destrBldSys, p.x, p.y, iz, 52, 95, 'explosive', getBuildingDamageCallbacks());
        }
        if (p.type === 'missile') {
          if (p.friendly) {
            let directTarget = null;
            if (reachedGoal && p.targetRef && p.targetRef.hp > 0 && Math.hypot(p.targetRef.x - p.x, p.targetRef.y - p.y) < p.targetRef.radius + 22) {
              directTarget = p.targetRef;
              damageTarget(directTarget, p.damage || 75, p.x, p.y, iz, 65, Math.atan2(p.vy, p.vx), 'sub');
            }
            for (const t of destructibles) {
              if (t !== directTarget && t.hp > 0 && Math.hypot(t.x - p.x, t.y - p.y) < 38) damageTarget(t, Math.round(45 * mech.specialDmgMult), t.x, t.y, t.z + 8, 0, 0, 'sub');
            }
          } else if (Math.hypot(mech.x - p.x, mech.y - p.y) < 30) {
            damagePlayer(p.damage || 20, p.x, p.y, iz);
          }
        }
      } else if (iz <= 2 && getActiveCityMap().isWater(p.x, p.y)) {
        addRipple(p.x, p.y, 24);
        addParticle({
          x: p.x, y: p.y, z: 2, vx: 0, vy: 0, vz: 28, gravity: 140, size: 9,
          sprite: 28, animStart: 28, animFrames: 4, age: 0, life: 0.28, r: 1, g: 1, b: 1, alpha: 0.9,
        });
      } else {
        addParticle({
          x: p.x, y: p.y, z: iz + 2, vx: 0, vy: 0, vz: 14, size: 10,
          sprite: 24, animStart: 24, animFrames: 4, age: 0, life: 0.16, r: 1, g: 1, b: 1, alpha: 1, emissive: true,
        });
      }
    }
    if (hit) swapRemoveAt(projectiles, i);
  }

  if (!isSpaceMap() && destrBldSys) {
    updateDestructibleBuildings(destrBldSys, dt, mech, destructibles, getBuildingDamageCallbacks());
  }
  if (!isSpaceMap() && metropolisTraffic) {
    updateMetropolisTraffic(metropolisTraffic, dt, mech, destructibles, destrBldSys, getBuildingDamageCallbacks());
  }
  if (!isSpaceMap() && onogoroShips) {
    updateOnogoroNavalShips(onogoroShips, dt, state.time, destructibles, {
      addRipple,
      addFlashLight,
      playVulcan() { sfx.playAutocannon(true); },
      spawnVulcan(vx0, vy0, vz0, dvx, dvy, dvz) {
        projectiles.push({
          type: 'bullet',
          friendly: true, vulcan: true, dmgKind: 'sub',
          x: vx0, y: vy0, z: vz0,
          vx: dvx, vy: dvy, vz: dvz,
          damage: 7, age: 0, life: 0.62, lit: false,
        });
      },
    });
  }

  // Particles, Ripples, Winds, Lights
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.life) {
      if (p.spawnSmokeOnEnd) {
        const spMode = isSpaceMap();
        addParticle({
          x: p.x, y: p.y, z: p.z,
          vx: (Math.random() - 0.5) * (spMode ? 28 : 12) + (spMode ? 0 : 8),
          vy: (Math.random() - 0.5) * (spMode ? 28 : 12),
          vz: spMode ? (Math.random() - 0.5) * 26 : (18 + Math.random() * 14),
          size: p.size * 0.85, growRate: 12, sprite: 8, animStart: 8, animFrames: 8,
          age: 0, life: (spMode ? 0.55 : 0.85) + Math.random() * 0.35, r: 0.95, g: 0.92, b: 0.9, alpha: spMode ? 0.68 : 0.9,
        });
      }
      particlePool.release(p);
      swapRemoveAt(particles, i);
      continue;
    }
    if (p.drag) { const f = Math.exp(-p.drag * dt); p.vx *= f; p.vy *= f; p.vz *= f; }
    if (p.gravity && !isSpaceMap()) p.vz -= p.gravity * dt;
    p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt; p.z += (p.vz || 0) * dt;
    if (!isSpaceMap() && p.z < 0.5 && p.bounce) {
      p.z = 0.5; p.vz = Math.abs(p.vz) * p.bounce; p.vx *= 0.65; p.vy *= 0.65;
      if (getActiveCityMap().isWater(p.x, p.y) && Math.random() < 0.35) addRipple(p.x, p.y, 14);
    }
    if (p.growRate) p.size += p.growRate * dt;
    if (p.rotSpeed) p.rot = (p.rot || 0) + p.rotSpeed * dt;
    if (p.alignVel) p.rot = Math.atan2(-(p.vy || 0) * SIN_E + (p.vz || 0) * COS_E, p.vx || 0.001);
    if (p.animFrames) p.sprite = p.animStart + Math.min(p.animFrames - 1, Math.floor((p.age / p.life) * p.animFrames));
  }
  for (let i = ripples.length - 1; i >= 0; i--) {
    const rp = ripples[i];
    rp.age += dt * rp.speed;
    if (rp.age >= 1.0) { ripplePool.release(rp); swapRemoveAt(ripples, i); }
  }
  for (let i = windWaves.length - 1; i >= 0; i--) {
    const w = windWaves[i]; w.age += dt; w.ringRadius += w.speed * dt; w.strength *= Math.pow(0.18, dt);
    if (w.age >= w.maxLife || w.strength < 0.05) { windWavePool.release(w); swapRemoveAt(windWaves, i); }
  }
  for (let i = flashLights.length - 1; i >= 0; i--) {
    const fl = flashLights[i];
    fl.life -= dt;
    if (fl.life <= 0) { flashLightPool.release(fl); swapRemoveAt(flashLights, i); }
  }

  mech.qbOverdriveTimer = Math.max(0, mech.qbOverdriveTimer - dt);
  mech.evadeSalvoIcd = Math.max(0, mech.evadeSalvoIcd - dt);

  if (mech.qbTimer > 0 || mech.meleeDashTimer > 0) {
    dashGhostTimer -= dt;
    if (dashGhostTimer <= 0) {
      dashGhostTimer = 0.042;
      const snap = playerMotion(false);
      const idG = state.unitId || (state.faction === 'zeon' ? 'zaku' : 'gm');
      let gr = 0.38, gg = 1.0, gb = 0.56;
      if (mech.qbOverdriveTimer > 0) { gr = 1.0; gg = 0.80; gb = 0.28; }
      else if (idG === 'char') { gr = 1.0; gg = 0.42; gb = 0.36; }
      else if (state.faction === 'efsf') { gr = 0.32; gg = 0.90; gb = 1.0; }
      if (dashGhosts.length >= 4) {
        const gIdx = dashGhostCursor % 4;
        resetDashGhost(dashGhosts[gIdx], snap, gr, gg, gb, idG, 0.22);
        dashGhostCursor = (dashGhostCursor + 1) % 4;
      } else {
        const gObj = dashGhostPool.acquire();
        resetDashGhost(gObj, snap, gr, gg, gb, idG, 0.22);
        dashGhosts.push(gObj);
      }
    }
  } else {
    dashGhostTimer = 0;
  }
  for (let i = dashGhosts.length - 1; i >= 0; i--) {
    const g = dashGhosts[i];
    g.age += dt;
    if (g.age >= g.life) { dashGhostPool.release(g); swapRemoveAt(dashGhosts, i); }
  }
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.age += dt;
    ft.z += 24 * dt;
    if (ft.age >= ft.life) { floatingTextPool.release(ft); swapRemoveAt(floatingTexts, i); }
  }

  const lookAheadX = clamp((aimTargetX - mech.x) * 0.13, -52, 52);
  const lookAheadY = clamp((aimTargetY - mech.y) * 0.13, -38, 38);
  state.camX = lerp(state.camX, clamp(mech.x + lookAheadX, 240, WORLD_W - 240), Math.min(1, dt * 7.0));
  state.camY = lerp(state.camY, clamp(mech.y + lookAheadY - mech.z * 0.85, 210, WORLD_H - 210), Math.min(1, dt * 7.0));
}

// ======================== HELPER: PUSH 4-PART PROXIMITY-CLUSTERED HERO GLB ========================
// Uses rock-solid 3D proximity-clustered split (pelvis, legR, legL, upper) so ZERO shoulder/armor/weapon
// islands ever detach or fly off, while preserving 140° waist aiming, bipedal leg stride, recoil & slash twists!
// Column-major 3x3 matrix multiply matching buildRot3 / transformVec3
function mulRot3(a, b) {
  return new Float32Array([
    a[0] * b[0] + a[3] * b[1] + a[6] * b[2],
    a[1] * b[0] + a[4] * b[1] + a[7] * b[2],
    a[2] * b[0] + a[5] * b[1] + a[8] * b[2],
    a[0] * b[3] + a[3] * b[4] + a[6] * b[5],
    a[1] * b[3] + a[4] * b[4] + a[7] * b[5],
    a[2] * b[3] + a[5] * b[4] + a[8] * b[5],
    a[0] * b[6] + a[3] * b[7] + a[6] * b[8],
    a[1] * b[6] + a[4] * b[7] + a[7] * b[8],
    a[2] * b[6] + a[5] * b[7] + a[8] * b[8],
  ]);
}

function pushPlayableMsDraws(voxelDraws, rig, x, y, z, legYaw, aimYaw, pitch, roll, stridePhase, grounded, speedXY, weapon, specialWeapon, recoilR, reloadTimer, meleeState, hitFlash, outMuzzle, weightState = null) {
  const s = rig.scale;
  const footImpact = weightState ? (weightState.footImpact || 0) : 0;
  const landingSquat = weightState ? (weightState.landingSquat || 0) : 0;
  const isBoosting = weightState ? !!weightState.isBoosting : false;

  const walkBlend = (grounded && !isBoosting) ? clamp(speedXY / 55, 0, 1) : 0;
  const idleBlend = grounded ? (1.0 - walkBlend) : 0;
  const sn = Math.sin(stridePhase);
  const cs = Math.cos(stridePhase);
  const absSn = Math.abs(sn);

  // Heavy double-frequency hip drop at foot-plant peaks (|sin|=1) + hydraulic footImpact + landing squat
  const walkHipDrop = -Math.pow(absSn, 1.55) * 2.25 * walkBlend - footImpact * 1.15;
  const squatDrop = -landingSquat * 3.4;
  const stanceSetDrop = -0.55 * grounded;
  const idleBreath = Math.sin(state.time * 2.15) * 0.32 * idleBlend;

  const legRotYaw = legYaw - Math.PI * 0.5;
  const baseAimRotYaw = aimYaw - Math.PI * 0.5;

  // Lateral weight transfer onto planted leg + subtle hip lead twist
  const latShift = sn * 0.85 * walkBlend;
  const rightDirX = -Math.sin(legYaw);
  const rightDirY = Math.cos(legYaw);
  const px = x + rightDirX * latShift;
  const py = y + rightDirY * latShift;
  const hipZ = z + 44.0 * s + walkHipDrop + squatDrop + stanceSetDrop;

  let torsoYawOffset = 0, torsoPitchExtra = 0;
  let axeArmYawOff = 0, axeArmPitchOff = 0, axeArmRollOff = 0, leftArmGuardYaw = 0;

  if (weapon === 1 || weapon === 3) {
    torsoYawOffset = (specialWeapon === 'bazooka' && weapon === 3) ? -0.11 : -0.15;
  } else if (meleeState && meleeState.swingTime > 0) {
    // Articulated 3-Hit Combo sweeping dynamically from the Lowered Side-Rest Duelist Stance!
    // (For outward -X arm: yaw > 0 pulls back, yaw < 0 whips across front; roll > 0 lifts arm UP!)
    const p = 1.0 - meleeState.swingTime / meleeState.swingDur;
    const step = meleeState.comboStep;
    if (step === 0) {
      if (p < 0.24) { const u = p / 0.24; torsoYawOffset = lerp(0.14, -0.68, u); axeArmYawOff = lerp(0.04, 0.48, u); axeArmRollOff = lerp(-0.04, 0.48, u); axeArmPitchOff = lerp(0, 0.12, u); }
      else if (p < 0.58) { const u = (p - 0.24) / 0.34, e = 1 - Math.pow(1 - u, 3); torsoYawOffset = lerp(-0.68, 1.05, e); torsoPitchExtra = -0.22 * Math.sin(u * Math.PI); axeArmYawOff = lerp(0.48, -1.32, e); axeArmRollOff = lerp(0.48, 0.62, e); axeArmPitchOff = lerp(0.12, 0.24, e); }
      else { const u = (p - 0.58) / 0.42; torsoYawOffset = lerp(1.05, 0.14, u); axeArmYawOff = lerp(-1.32, 0.04, u); axeArmRollOff = lerp(0.62, -0.04, u); axeArmPitchOff = lerp(0.24, 0, u); }
    } else if (step === 1) {
      if (p < 0.22) { const u = p / 0.22; torsoYawOffset = lerp(0.20, 0.96, u); axeArmYawOff = lerp(0.04, -1.18, u); axeArmRollOff = lerp(-0.04, 0.56, u); }
      else if (p < 0.58) { const u = (p - 0.22) / 0.36, e = 1 - Math.pow(1 - u, 3); torsoYawOffset = lerp(0.96, -0.88, e); torsoPitchExtra = -0.20 * Math.sin(u * Math.PI); axeArmYawOff = lerp(-1.18, 0.72, e); axeArmRollOff = lerp(0.56, 0.32, e); axeArmPitchOff = lerp(0, -0.16, e); }
      else { const u = (p - 0.58) / 0.42; torsoYawOffset = lerp(-0.88, 0.14, u); axeArmYawOff = lerp(0.72, 0.04, u); axeArmRollOff = lerp(0.32, -0.04, u); axeArmPitchOff = lerp(-0.16, 0, u); }
    } else {
      if (p < 0.30) { const u = p / 0.30; torsoPitchExtra = lerp(0, 0.26, u); torsoYawOffset = lerp(0.14, -0.24, u); axeArmRollOff = lerp(-0.04, 1.48, u); axeArmYawOff = lerp(0.04, -0.28, u); axeArmPitchOff = lerp(0, 0.32, u); }
      else if (p < 0.60) { const u = (p - 0.30) / 0.30, e = u * u * (3 - 2 * u); torsoPitchExtra = lerp(0.26, -0.40, e); torsoYawOffset = lerp(-0.24, 0.36, e); axeArmRollOff = lerp(1.48, 0.18, e); axeArmYawOff = lerp(-0.28, -1.18, e); axeArmPitchOff = lerp(0.32, -0.42, e); }
      else { const u = (p - 0.60) / 0.40; torsoPitchExtra = lerp(-0.40, 0, u); torsoYawOffset = lerp(0.36, 0.14, u); axeArmRollOff = lerp(0.18, -0.04, u); axeArmYawOff = lerp(-1.18, 0.04, u); axeArmPitchOff = lerp(-0.42, 0, u); }
    }
    leftArmGuardYaw = -torsoYawOffset * 0.45;
  } else {
    // Heroic Lowered Side-Rest Melee Ready Stance (ROBOT魂 ver. A.N.I.M.E. silhouette!)
    const sway = Math.sin(state.time * 2.6) * 0.03;
    torsoYawOffset = 0.14;
    axeArmYawOff = 0.04;
    axeArmPitchOff = sway;
    axeArmRollOff = -0.04 - sway * 0.6;
    leftArmGuardYaw = -0.26;
  }

  // Pelvis orientation: subtle hip lead yaw, forward squat tilt, and weight-shift roll onto planted leg
  const pelvisWalkYaw = -sn * 0.075 * walkBlend;
  const pelvisWalkRoll = -sn * 0.052 * walkBlend;
  const pelvisPitch = pitch * 0.32 - 0.03 * walkBlend - landingSquat * 0.08;
  const pelvisRot = buildRot3(legRotYaw + pelvisWalkYaw, pelvisPitch, roll * 0.30 + pelvisWalkRoll);
  voxelDraws.push({ mesh: rig.pelvis, x: px, y: py, z: hipZ, rot: pelvisRot, hitFlash });

  // Asymmetric heavy leg stride + vertical boot lift on swinging leg + heroic Gunpla A-stance splay!
  const splay = 0.055 + landingSquat * 0.085 + (grounded ? 0 : 0.025);
  let legPitchR, legPitchL, legLiftR = 0, legLiftL = 0;
  if (!grounded || isBoosting) {
    // Dynamic Gundam thruster pose: right knee slightly forward, left leg swept back
    legPitchR = -0.18;
    legPitchL = -0.44;
  } else {
    const fwdSwing = 0.44 * walkBlend;
    const backPush = 0.35 * walkBlend;
    legPitchR = (sn >= 0 ? sn * fwdSwing : sn * backPush) + landingSquat * 0.14 + idleBlend * 0.03;
    legPitchL = (-sn >= 0 ? -sn * fwdSwing : -sn * backPush) + landingSquat * 0.14 - idleBlend * 0.04;
    // Lift the swinging boot visibly off the asphalt during swing-through
    legLiftR = Math.max(0, cs) * 2.25 * walkBlend;
    legLiftL = Math.max(0, -cs) * 2.25 * walkBlend;
  }
  const hipOffsetR = transformVec3(pelvisRot, -6.2 * s, 0, 0);
  const hipOffsetL = transformVec3(pelvisRot, 6.2 * s, 0, 0);
  voxelDraws.push({
    mesh: rig.legR,
    x: px + hipOffsetR.x, y: py + hipOffsetR.y, z: hipZ + hipOffsetR.z + legLiftR,
    rot: buildRot3(legRotYaw + pelvisWalkYaw * 0.45, legPitchR, roll * 0.18 + splay),
    hitFlash,
  });
  voxelDraws.push({
    mesh: rig.legL,
    x: px + hipOffsetL.x, y: py + hipOffsetL.y, z: hipZ + hipOffsetL.z + legLiftL,
    rot: buildRot3(legRotYaw + pelvisWalkYaw * 0.45, legPitchL, roll * 0.18 - splay),
    hitFlash,
  });

  // Counter-rotating heavy upper torso swagger + forward combat march poise + landing compression lean
  const torsoWalkYaw = sn * 0.065 * walkBlend;
  const torsoWalkRoll = sn * 0.040 * walkBlend;
  const torsoWalkPitch = -0.042 * grounded - 0.068 * walkBlend - footImpact * 0.042 - landingSquat * 0.14 + idleBreath * 0.04;
  const waistZ = hipZ + 4.0 * s + idleBreath;
  const torsoRot = buildRot3(
    baseAimRotYaw + torsoYawOffset + torsoWalkYaw,
    pitch + torsoPitchExtra + torsoWalkPitch,
    roll + torsoWalkRoll
  );
  voxelDraws.push({ mesh: rig.torso, x: px, y: py, z: waistZ, rot: torsoRot, hitFlash });

  // Delayed heavy weapon/arm inertia bob (trails hip impact slightly to convey 55-ton steel mass)
  const delayedStep = Math.pow(Math.abs(Math.sin(stridePhase - 0.38)), 1.5);
  const armInertiaZ = -delayedStep * 1.05 * walkBlend - footImpact * 0.65 - landingSquat * 1.1;
  const armInertiaPitch = -footImpact * 0.048 - landingSquat * 0.09 + idleBreath * 0.03;

  if (weapon === 1) {
    const reloadTilt = reloadTimer > 0 ? Math.sin(state.time * 12) * 0.14 + 0.28 : 0;
    const recoilY = -recoilR * 4.5 * s;
    const gunRot = buildRot3(
      baseAimRotYaw + torsoYawOffset + torsoWalkYaw * 0.65,
      pitch + torsoWalkPitch * 0.55 + armInertiaPitch + recoilR * 0.10 + reloadTilt,
      roll + torsoWalkRoll * 0.5
    );
    const shR = transformVec3(torsoRot, -14.0 * s, recoilY, 17.0 * s + armInertiaZ);
    const shL = transformVec3(torsoRot, 14.0 * s, recoilY * 0.9, 17.0 * s + armInertiaZ);
    voxelDraws.push({ mesh: rig.armR_rifle, x: px + shR.x, y: py + shR.y, z: waistZ + shR.z, rot: gunRot, hitFlash });
    voxelDraws.push({ mesh: rig.armL_rifle, x: px + shL.x, y: py + shL.y, z: waistZ + shL.z, rot: gunRot, hitFlash });
    if (outMuzzle) {
      const mOff = transformVec3(gunRot, 5.5 * s, 52.0 * s, -8.5 * s);
      outMuzzle.x = px + shR.x + mOff.x; outMuzzle.y = py + shR.y + mOff.y; outMuzzle.z = waistZ + shR.z + mOff.z;
    }
    if (rig.stowedMelee) {
      const stowOff = transformVec3(pelvisRot, 10.2 * s, -1.5 * s, -1.5 * s);
      voxelDraws.push({ mesh: rig.stowedMelee, x: px + stowOff.x, y: py + stowOff.y, z: hipZ + stowOff.z, rot: pelvisRot });
    }
  } else if (weapon === 3 && specialWeapon) {
    const isBaz = specialWeapon === 'bazooka';
    const recoilY = -recoilR * (isBaz ? 3.5 : 7.0) * s;
    const gunRot = buildRot3(
      baseAimRotYaw + torsoYawOffset + torsoWalkYaw * 0.6,
      pitch + torsoWalkPitch * 0.5 + armInertiaPitch + recoilR * 0.14,
      roll + torsoWalkRoll * 0.5
    );
    const shR = transformVec3(torsoRot, -14.0 * s, recoilY, 17.0 * s + armInertiaZ);
    const shL = transformVec3(torsoRot, 14.0 * s, recoilY * 0.9, 17.0 * s + armInertiaZ);
    voxelDraws.push({ mesh: isBaz ? rig.armR_heavyA : rig.armR_heavyB, x: px + shR.x, y: py + shR.y, z: waistZ + shR.z, rot: gunRot, hitFlash });
    voxelDraws.push({ mesh: isBaz ? rig.armL_heavyA : rig.armL_heavyB, x: px + shL.x, y: py + shL.y, z: waistZ + shL.z, rot: gunRot, hitFlash });
    if (outMuzzle) {
      const mOff = isBaz ? transformVec3(gunRot, 3.0 * s, 55.0 * s, 7.5 * s) : transformVec3(gunRot, 10.5 * s, 75.0 * s, -8.0 * s);
      outMuzzle.x = px + shR.x + mOff.x; outMuzzle.y = py + shR.y + mOff.y; outMuzzle.z = waistZ + shR.z + mOff.z;
    }
  } else {
    const shR = transformVec3(torsoRot, -14.0 * s, 1.5 * s, 17.2 * s + armInertiaZ * 0.7);
    const axeRot = buildRot3(baseAimRotYaw + torsoYawOffset * 0.55 + torsoWalkYaw * 0.5 + axeArmYawOff, pitch + torsoPitchExtra + torsoWalkPitch * 0.5 + axeArmPitchOff, roll + torsoWalkRoll + axeArmRollOff);
    voxelDraws.push({ mesh: rig.armR_melee, x: px + shR.x, y: py + shR.y, z: waistZ + shR.z, rot: axeRot, hitFlash });
    const shL = transformVec3(torsoRot, 14.0 * s, 0, 17.0 * s + armInertiaZ * 0.7);
    voxelDraws.push({ mesh: rig.armL_melee, x: px + shL.x, y: py + shL.y, z: waistZ + shL.z, rot: buildRot3(baseAimRotYaw + torsoYawOffset + leftArmGuardYaw, pitch + 0.15 + torsoWalkPitch * 0.5, roll + torsoWalkRoll), hitFlash });
    if (rig.stowedRifle) {
      const rsOff = transformVec3(torsoRot, 0, -11.5 * s, 13.0 * s);
      voxelDraws.push({ mesh: rig.stowedRifle, x: px + rsOff.x, y: py + rsOff.y, z: waistZ + rsOff.z, rot: buildRot3(baseAimRotYaw + torsoYawOffset + torsoWalkYaw, torsoWalkPitch, 0.35 + torsoWalkRoll) });
    }
  }

  const bpOff = rig.isScultaCad ? { x: 0, y: 0, z: 0 } : transformVec3(torsoRot, 0, -3.2 * s, 1.5 * s);
  voxelDraws.push({ mesh: rig.backpack, x: px + bpOff.x, y: py + bpOff.y, z: waistZ + bpOff.z, rot: torsoRot, hitFlash });
}

function pushGoufCustomDraws(voxelDraws, rig, x, y, z, legYaw, aimYaw, stride, speedXY, evading, hitFlash, footImpact = 0, combatState = null, outMuzzle = null) {
  const gs = rig.scale;
  const walkBlend = evading ? 0 : clamp(speedXY / 55, 0, 1);
  const idleBlend = evading ? 0 : (1.0 - walkBlend);
  const sn = Math.sin(stride);
  const cs = Math.cos(stride);
  const walkDrop = -Math.pow(Math.abs(sn), 1.55) * 2.3 * walkBlend - footImpact * 1.1;
  const idleBreath = Math.sin(state.time * 2.0 + x * 0.05) * 0.34 * idleBlend;

  const rightDirX = -Math.sin(legYaw);
  const rightDirY = Math.cos(legYaw);
  const px = x + rightDirX * (sn * 0.9 * walkBlend);
  const py = y + rightDirY * (sn * 0.9 * walkBlend);
  const hipZ = z + 44.0 * gs + walkDrop - 0.55;

  const legRotYaw = legYaw - Math.PI * 0.5;
  const baseAimYaw = aimYaw - Math.PI * 0.5;
  const baseLean = evading ? -0.24 : (-0.045 - 0.07 * walkBlend - footImpact * 0.04);
  const splay = 0.065;

  const pYaw = -sn * 0.075 * walkBlend;
  const pRoll = -sn * 0.052 * walkBlend;
  const pRot = buildRot3(legRotYaw + pYaw, baseLean * 0.4, pRoll);
  voxelDraws.push({ mesh: rig.pelvis, x: px, y: py, z: hipZ, rot: pRot, hitFlash });

  const offR = transformVec3(pRot, -6.2 * gs, 0, 0);
  const offL = transformVec3(pRot, 6.2 * gs, 0, 0);
  const legPitchR = evading ? -0.20 : ((sn >= 0 ? sn * 0.44 : sn * 0.35) * walkBlend + idleBlend * 0.03);
  const legPitchL = evading ? -0.44 : ((-sn >= 0 ? -sn * 0.44 : -sn * 0.35) * walkBlend - idleBlend * 0.04);
  const liftR = evading ? 0 : Math.max(0, cs) * 2.2 * walkBlend;
  const liftL = evading ? 0 : Math.max(0, -cs) * 2.2 * walkBlend;
  voxelDraws.push({ mesh: rig.legR, x: px + offR.x, y: py + offR.y, z: hipZ + offR.z + liftR, rot: buildRot3(legRotYaw + pYaw * 0.45, legPitchR, splay), hitFlash });
  voxelDraws.push({ mesh: rig.legL, x: px + offL.x, y: py + offL.y, z: hipZ + offL.z + liftL, rot: buildRot3(legRotYaw + pYaw * 0.45, legPitchL, -splay), hitFlash });

  // Articulated Norris Packard Gouf Custom Arm & Torso Kinematics:
  // Modes: 'guard' (heroic Gatling Shield angled guard + low-back swept Heat Sword),
  //        'gatling' (left Gatling Shield locked forward firing + right sword counter-poise),
  //        'slash' (dynamic 3-phase wide diagonal Heat Sword cleave!)
  const firing = combatState && combatState.firing;
  const recoil = combatState ? (combatState.recoil || 0) : 0;
  const slashTime = combatState ? (combatState.slashTime || 0) : 0;
  const slashDur = combatState ? (combatState.slashDur || 0.56) : 0.56;
  const hangarPose = combatState ? (combatState.hangarPose ?? -1) : -1;

  let torsoYawOff = 0.14; // slightly angled presenting iconic left Gatling Shield
  let torsoPitchExtra = 0;
  let swordYawOff = 0.04, swordPitchOff = 0.0, swordRollOff = -0.04;
  let gatYawOff = -0.10, gatPitchOff = -0.36, gatRollOff = 0.14;
  let gatRecoilY = 0;

  if (slashTime > 0) {
    // 3-Stage Explosive Diagonal Heat Sword Cleave sweeping from lowered side-rest!
    // (Outward -X arm: yaw > 0 winds back, yaw < 0 whips across front; roll > 0 raises blade!)
    const p = 1.0 - slashTime / slashDur;
    if (p < 0.25) {
      const u = p / 0.25;
      torsoYawOff = lerp(0.14, -0.72, u);
      torsoPitchExtra = lerp(0, 0.14, u);
      swordYawOff = lerp(0.04, 0.52, u);
      swordRollOff = lerp(-0.04, 0.56, u);
      swordPitchOff = lerp(0, 0.12, u);
      gatYawOff = lerp(-0.10, 0.42, u);
      gatPitchOff = lerp(-0.36, -0.42, u);
    } else if (p < 0.62) {
      const u = (p - 0.25) / 0.37;
      const e = 1 - Math.pow(1 - u, 3);
      torsoYawOff = lerp(-0.72, 0.98, e);
      torsoPitchExtra = -0.24 * Math.sin(u * Math.PI);
      swordYawOff = lerp(0.52, -1.28, e);
      swordRollOff = lerp(0.56, 0.64, e);
      swordPitchOff = lerp(0.12, 0.22, e);
      gatYawOff = lerp(0.42, 0.55, e);
      gatPitchOff = -0.42;
    } else {
      const u = (p - 0.62) / 0.38;
      torsoYawOff = lerp(0.98, 0.14, u);
      swordYawOff = lerp(-1.28, 0.04, u);
      swordRollOff = lerp(0.64, -0.04, u);
      swordPitchOff = lerp(0.22, 0, u);
      gatYawOff = lerp(0.55, -0.10, u);
      gatPitchOff = lerp(-0.42, -0.36, u);
    }
  } else if (hangarPose === 2) {
    // Hangar Showcase Pose 2: Dynamic Mid-Cleave Heat Sword Duelist Pose!
    torsoYawOff = -0.26;
    torsoPitchExtra = -0.10;
    swordYawOff = -0.68;
    swordRollOff = 0.54 + Math.sin(state.time * 2.5) * 0.04;
    swordPitchOff = 0.16;
    gatYawOff = 0.38;
    gatPitchOff = -0.34;
    gatRollOff = 0.16;
  } else if (firing || hangarPose === 1) {
    // Active 75mm 6-Barrel Gatling Suppression Aim (matching ROBOT魂 ver. A.N.I.M.E. firing silhouette!)
    torsoYawOff = 0.24;
    const vib = firing ? (Math.sin(state.time * 55) * 0.025 + recoil * 0.06) : 0;
    gatYawOff = -0.22; // aligns Gatling barrels dead-straight onto aimYaw!
    gatPitchOff = 0.08 + vib;
    gatRollOff = 0.04;
    gatRecoilY = -recoil * 3.2 * gs;
    // Right arm extends cleanly OUTWARD to the right side for firing balance!
    swordYawOff = 0.16;
    swordPitchOff = 0.04;
    swordRollOff = 0.26 + Math.sin(state.time * 3.0) * 0.03;
  } else {
    // Classic ROBOT魂 ver. A.N.I.M.E. Guard Pose (Heat Sword lowered cleanly at right side, heavy Gatling Shield hanging ready!)
    const sway = Math.sin(state.time * 2.4) * 0.03;
    torsoYawOff = 0.14;
    gatYawOff = -0.10;
    gatPitchOff = -0.38 + sway;
    gatRollOff = 0.14;
    swordYawOff = 0.04;
    swordPitchOff = -sway * 0.6;
    swordRollOff = -0.04 - sway * 0.5;
  }

  const waistZ = hipZ + 4.0 * gs + idleBreath;
  const torsoRot = buildRot3(
    baseAimYaw + torsoYawOff + sn * 0.065 * walkBlend,
    baseLean + torsoPitchExtra,
    sn * 0.040 * walkBlend
  );
  voxelDraws.push({ mesh: rig.torso, x: px, y: py, z: waistZ, rot: torsoRot, hitFlash });

  const bpOff = rig.isScultaCad ? { x: 0, y: 0, z: 0 } : transformVec3(torsoRot, 0, -1.5 * gs, 1.0 * gs);
  voxelDraws.push({ mesh: rig.backpack, x: px + bpOff.x, y: py + bpOff.y, z: waistZ + bpOff.z, rot: torsoRot, hitFlash });

  // Delayed heavy arm bob
  const armBobZ = -Math.pow(Math.abs(Math.sin(stride - 0.35)), 1.5) * 1.0 * walkBlend - footImpact * 0.6;

  // Right Arm (-X): Articulated Heat Sword Arm
  const shR = transformVec3(torsoRot, -14.5 * gs, 0, 16.5 * gs + armBobZ);
  const swordRot = buildRot3(
    baseAimYaw + torsoYawOff * 0.7 + swordYawOff,
    baseLean + torsoPitchExtra + swordPitchOff,
    swordRollOff
  );
  voxelDraws.push({ mesh: rig.armR_sword, x: px + shR.x, y: py + shR.y, z: waistZ + shR.z, rot: swordRot, hitFlash });

  // Left Arm (+X): Articulated 75mm 6-Barrel Gatling Shield Arm
  const shL = transformVec3(torsoRot, 14.5 * gs, gatRecoilY, 16.5 * gs + armBobZ);
  const gatRot = buildRot3(
    baseAimYaw + torsoYawOff + gatYawOff,
    baseLean + gatPitchOff,
    gatRollOff
  );
  voxelDraws.push({ mesh: rig.armL_gatling, x: px + shL.x, y: py + shL.y, z: waistZ + shL.z, rot: gatRot, hitFlash });

  // Exact 6-barrel Gatling rotary muzzle tip in world coordinates!
  if (outMuzzle) {
    const mOff = transformVec3(gatRot, 6.0 * gs, 56.5 * gs, -13.4 * gs);
    outMuzzle.x = px + shL.x + mOff.x;
    outMuzzle.y = py + shL.y + mOff.y;
    outMuzzle.z = waistZ + shL.z + mOff.z;
  }
}

function pushBossMsDraws(voxelDraws, rig, x, y, z, legYaw, aimYaw, stride, speedXY, evading, hitFlash, footImpact = 0, rigMode = 0) {
  const gs = rig.scale;
  const walkBlend = evading ? 0 : clamp(speedXY / 55, 0, 1);
  const idleBlend = evading ? 0 : (1.0 - walkBlend);
  const sn = Math.sin(stride);
  const cs = Math.cos(stride);
  const walkDrop = -Math.pow(Math.abs(sn), 1.55) * 2.3 * walkBlend - footImpact * 1.1;
  const idleBreath = Math.sin(state.time * 2.0 + x * 0.05) * 0.32 * idleBlend;

  const rightDirX = -Math.sin(legYaw);
  const rightDirY = Math.cos(legYaw);
  const px = x + rightDirX * (sn * 0.9 * walkBlend);
  const py = y + rightDirY * (sn * 0.9 * walkBlend);
  const hipZ = z + 44.0 * gs + walkDrop - 0.55;

  const legRotYaw = legYaw - Math.PI * 0.5;
  const torsoRotYaw = aimYaw - Math.PI * 0.5;
  const lean = evading ? -0.26 : (-0.045 - 0.07 * walkBlend - footImpact * 0.04);
  const splay = 0.06;

  const pYaw = -sn * 0.075 * walkBlend;
  const pRoll = -sn * 0.052 * walkBlend;
  const pRot = buildRot3(legRotYaw + pYaw, lean * 0.4, pRoll);
  voxelDraws.push({ mesh: rig.pelvis, x: px, y: py, z: hipZ, rot: pRot, hitFlash });

  const offR = transformVec3(pRot, -6.2 * gs, 0, 0);
  const offL = transformVec3(pRot, 6.2 * gs, 0, 0);
  const legPitchR = evading ? -0.20 : ((sn >= 0 ? sn * 0.44 : sn * 0.35) * walkBlend + idleBlend * 0.03);
  const legPitchL = evading ? -0.44 : ((-sn >= 0 ? -sn * 0.44 : -sn * 0.35) * walkBlend - idleBlend * 0.04);
  const liftR = evading ? 0 : Math.max(0, cs) * 2.2 * walkBlend;
  const liftL = evading ? 0 : Math.max(0, -cs) * 2.2 * walkBlend;

  voxelDraws.push({ mesh: rig.legR, x: px + offR.x, y: py + offR.y, z: hipZ + offR.z + liftR, rot: buildRot3(legRotYaw + pYaw * 0.45, legPitchR, splay), hitFlash });
  voxelDraws.push({ mesh: rig.legL, x: px + offL.x, y: py + offL.y, z: hipZ + offL.z + liftL, rot: buildRot3(legRotYaw + pYaw * 0.45, legPitchL, -splay), hitFlash });
  voxelDraws.push({
    mesh: rig.upper, x: px, y: py, z: hipZ + 4.0 * gs + idleBreath,
    rot: buildRot3(torsoRotYaw + sn * 0.065 * walkBlend, lean, sn * 0.040 * walkBlend),
    hitFlash,
  });
}

// ======================== ASSEMBLE RENDER FRAME ========================
// Reusable frame scratch buffers (zero per-frame array churn -> smooth mobile GC!)
const _frameVoxelDraws = [];
const _frameShadows = [];
const _frameLights = [];
const _frameWinds = [];
const _frameRipples = [];
const _frameScorches = [];
const _frameParticles = [];
const _frameObj = {
  camX: 0, camY: 0, zoom: 1, time: 0, lighting: null, spaceMode: false,
  voxelDraws: _frameVoxelDraws, lights: _frameLights, winds: _frameWinds,
  ripples: _frameRipples, shadows: _frameShadows, scorches: _frameScorches,
  mechDownwash: { x: 0, y: 0, z: 0, strength: 0 },
  particles: _frameParticles,
  maxLights: 16, maxParticles: MAX_PARTICLES, grassDrawCount: 64000,
  playerCut: [0, 0, 0, 0],
};

function ss01(x) {
  const c = clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
}

// Smooth deploy envelope for all 5 SEED warships in Hangar Showcase!
function getSeedShipHangarRig(modelId) {
  const idle = {
    gott: 0, loh1: 0, loh2: 0, valExt: 0, valRot: 0, cat: 0, ciws: 0, helldart: 0,
    hatch: 0, main: 0, pod: 0, meteor: 0, sub: 0, missile: 0, hangar: 0, vls: 0, bow: 0, flank: 0,
    firing: 0, beamPower: 0, tDemo: 0,
  };
  if (state.hangarAction !== 'attack' || state.hangarAttackTimer <= 0) return idle;
  const dur = Math.max(1.8, state.hangarAttackDur || 2.4);
  const tDemo = clamp(state.time - state.hangarAttackStart, 0, dur);
  const openT = ss01(tDemo / 0.45);
  const closeT = ss01((dur - tDemo) / 0.45);
  const env = Math.min(openT, closeT);
  const fireStart = 0.48;
  const fireEnd = dur - 0.55;
  const firing = (tDemo >= fireStart && tDemo <= fireEnd) ? 1 : 0;
  let beamPower = 0;
  if (tDemo >= fireStart && tDemo < fireEnd - 0.35) beamPower = clamp((tDemo - fireStart) / 0.12, 0, 1);
  else if (tDemo >= fireEnd - 0.35 && tDemo < fireEnd) beamPower = clamp((fireEnd - tDemo) / 0.35, 0, 1);
  const w = state.hangarWeapon;
  const rig = { ...idle, firing, beamPower, tDemo };
  if (modelId === 'ship_archangel') {
    if (w === 'aa_gott' || w === 'aa_all') rig.gott = env;
    if (w === 'aa_loh'  || w === 'aa_all') { rig.loh1 = Math.min(ss01(tDemo / 0.36), closeT); rig.loh2 = Math.min(ss01((tDemo - 0.22) / 0.36), closeT); }
    if (w === 'aa_val'  || w === 'aa_all') { rig.valExt = Math.min(ss01(tDemo / 0.32), closeT); rig.valRot = Math.min(ss01((tDemo - 0.18) / 0.40), closeT); }
    if (w === 'aa_all') { rig.ciws = env; rig.helldart = env; rig.cat = env; }
  } else if (modelId === 'ship_eternal') {
    if (w === 'et_main' || w === 'et_all') rig.main = env;
    if (w === 'et_meteor' || w === 'et_all') rig.meteor = env;
    if (w === 'et_miss' || w === 'et_all') rig.pod = env;
    if (w === 'et_all') rig.hatch = env;
  } else if (modelId === 'ship_nazca') {
    if (w === 'nz_main' || w === 'nz_all') rig.main = env;
    if (w === 'nz_sub'  || w === 'nz_all') rig.sub = env;
    if (w === 'nz_miss' || w === 'nz_all') rig.missile = env;
    if (w === 'nz_all') rig.hangar = env;
  } else if (modelId === 'ship_agamemnon') {
    if (w === 'ag_main' || w === 'ag_all') rig.main = env;
    if (w === 'ag_vls'  || w === 'ag_all') rig.vls = env;
    if (w === 'ag_ciws' || w === 'ag_all') rig.ciws = env;
    if (w === 'ag_all') rig.cat = env;
  } else if (modelId === 'ship_nelson') {
    if (w === 'nl_main' || w === 'nl_all') rig.main = env;
    if (w === 'nl_bow'  || w === 'nl_all') { rig.bow = env; rig.flank = env; }
  }
  return rig;
}

function getSeedShipGroupTransform(modelId, group, rig, recoil = 0) {
  let tx = 0, ty = 0, tz = 0, rotX = 0, rotY = 0, rotZ = 0, p0 = [0, 0, 0], pExt = [0, 0, 0];
  if (modelId === 'ship_archangel') {
    const gH = ss01((rig.gott || 0) / 0.25) * (1 - ss01(((rig.gott || 0) - 0.58) / 0.24));
    const gE = ss01(((rig.gott || 0) - 0.18) / 0.38);
    const gX = ss01(((rig.gott || 0) - 0.72) / 0.28);
    const hdS = ss01((rig.helldart || 0) / 0.48), hdP = ss01(((rig.helldart || 0) - 0.32) / 0.68);
    const hdR = 52.0 * Math.PI / 180;
    if (group === 'gottfried_hatch_ro' || group === 'gottfried_hatch_li') { tx =  2.75 * gH; tz = 0.08 * gH; }
    else if (group === 'gottfried_hatch_ri' || group === 'gottfried_hatch_lo') { tx = -2.75 * gH; tz = 0.08 * gH; }
    else if (group === 'gottfried_l' || group === 'gottfried_r') { tz = 4.65 * gE; }
    else if (group === 'gottfried_barrel_l' || group === 'gottfried_barrel_r') { ty = 2.75 * gX - recoil * 1.1; tz = 4.65 * gE; }
    else if (group === 'lohengrin_hatch_ld' || group === 'lohengrin_hatch_rd') { ty = 2.40 * (rig.loh1 || 0); tz = -2.85 * (rig.loh1 || 0); }
    else if (group === 'lohengrin_hatch_lu' || group === 'lohengrin_hatch_ru') {
      const s = group.endsWith('ru') ? 1 : -1;
      p0 = [s * 14.05, 38.69, -5.80]; pExt = p0; rotX = (26.0 * Math.PI / 180) * (rig.loh1 || 0);
    } else if (group === 'lohengrin_l' || group === 'lohengrin_r') { ty = 9.20 * (rig.loh2 || 0) - recoil * 0.9; tz = 2.75 * (rig.loh2 || 0); }
    else if (group === 'valiant_arm_r') tx =  4.60 * (rig.valExt || 0);
    else if (group === 'valiant_arm_l') tx = -4.60 * (rig.valExt || 0);
    else if (group === 'valiant_r') { p0 = [ 19.35, -20.62, -4.45]; pExt = [ 19.35 + 5.65 * (rig.valExt || 0), -20.62 - recoil * (rig.valRot || 0), -4.45]; rotZ =  Math.PI * (rig.valRot || 0); }
    else if (group === 'valiant_l') { p0 = [-19.35, -20.62, -4.45]; pExt = [-19.35 - 5.65 * (rig.valExt || 0), -20.62 - recoil * (rig.valRot || 0), -4.45]; rotZ = -Math.PI * (rig.valRot || 0); }
    else if (group === 'catapult_hatch_r') { p0 = [14.05, 20.85, 4.11]; pExt = p0; rotX = (30.44 * Math.PI / 180) * ss01((rig.cat || 0) / 0.42); }
    else if (group === 'catapult_rail_rear_r') { const cr = ss01(((rig.cat || 0) - 0.32) / 0.68); ty = 16.50 * cr; tz = 1.60 * cr; }
    else if (group === 'catapult_rail_front_r') { const cr = ss01(((rig.cat || 0) - 0.32) / 0.68); ty = 30.50 * cr; tz = 1.65 * cr; }
    else if (group === 'ciws_up') tz =  1.25 * (rig.ciws || 0);
    else if (group === 'ciws_dn') tz = -1.20 * (rig.ciws || 0);
    else if (group === 'helldart_shutter_ro') { p0 = [ 18.42, 0, 6.18]; pExt = p0; rotY =  hdR * hdS; }
    else if (group === 'helldart_shutter_ri') { p0 = [ 18.42, 0, 6.18]; pExt = p0; rotY = -hdR * hdS; }
    else if (group === 'helldart_shutter_lo') { p0 = [-18.42, 0, 6.18]; pExt = p0; rotY = -hdR * hdS; }
    else if (group === 'helldart_shutter_li') { p0 = [-18.42, 0, 6.18]; pExt = p0; rotY =  hdR * hdS; }
    else if (group === 'helldart_pod_ro' || group === 'helldart_pod_li') tx =  2.65 * hdP;
    else if (group === 'helldart_pod_lo' || group === 'helldart_pod_ri') tx = -2.65 * hdP;
  } else if (modelId === 'ship_eternal') {
    if (group === 'catapult_hatch_r') { p0 = [3.40, 0, 8.15]; pExt = p0; rotY = (62.0 * Math.PI / 180) * (rig.hatch || 0); }
    else if (group === 'catapult_hatch_l') { p0 = [-3.40, 0, 8.15]; pExt = p0; rotY = -(62.0 * Math.PI / 180) * (rig.hatch || 0); }
    else if (group === 'main_cannon') { p0 = [0, 4.00, 11.60]; pExt = p0; rotX = (8.0 * Math.PI / 180) * (rig.main || 0); }
    else if (group === 'main_barrel') {
      const ang = (8.0 * Math.PI / 180) * (rig.main || 0);
      const ext = 1.80 * (rig.main || 0) - recoil * 1.2;
      p0 = [0, 4.00, 11.60]; pExt = [0, 4.00 + Math.cos(ang) * ext, 11.60 + Math.sin(ang) * ext]; rotX = ang;
    } else if (group === 'pod_hatch_l' || group === 'pod_hatch_r') ty = -10.50 * (rig.pod || 0);
    else if (group === 'meteor_arm_r') tx =  2.20 * (rig.meteor || 0);
    else if (group === 'meteor_arm_l') tx = -2.20 * (rig.meteor || 0);
    else if (group === 'meteor_r') { tx =  4.40 * (rig.meteor || 0); ty = 3.60 * (rig.meteor || 0) - recoil * 1.0; }
    else if (group === 'meteor_l') { tx = -4.40 * (rig.meteor || 0); ty = 3.60 * (rig.meteor || 0) - recoil * 1.0; }
  } else if (modelId === 'ship_nazca') {
    if (group === 'main_cannon_r' || group === 'main_cannon_l') {
      const s = group.endsWith('_r') ? 1 : -1;
      p0 = [s * 4.55, 20.50, -5.10]; pExt = p0; rotX = (8.0 * Math.PI / 180) * (rig.main || 0);
    } else if (group === 'main_barrel_r' || group === 'main_barrel_l') {
      const s = group.endsWith('_r') ? 1 : -1;
      const ang = (8.0 * Math.PI / 180) * (rig.main || 0), ext = 2.60 * (rig.main || 0) - recoil * 1.2;
      p0 = [s * 4.55, 20.50, -5.10]; pExt = [s * 4.55, 20.50 + Math.cos(ang) * ext, -5.10 + Math.sin(ang) * ext]; rotX = ang;
    } else if (group === 'sub_turret_r' || group === 'sub_turret_l') {
      const s = group.endsWith('_r') ? 1 : -1;
      p0 = [s * 10.60, -3.20, 10.35]; pExt = p0; rotX = (8.0 * Math.PI / 180) * (rig.sub || 0);
    } else if (group === 'sub_barrel_r' || group === 'sub_barrel_l') {
      const s = group.endsWith('_r') ? 1 : -1;
      const ang = (8.0 * Math.PI / 180) * (rig.sub || 0), ext = 1.40 * (rig.sub || 0) - recoil * 0.9;
      p0 = [s * 10.60, -3.20, 10.35]; pExt = [s * 10.60, -3.20 + Math.cos(ang) * ext, 10.35 + Math.sin(ang) * ext]; rotX = ang;
    } else if (group === 'missile_lid_ru') { tx =  1.279 * (rig.missile || 0); ty =  0.197 * (rig.missile || 0); tz =  2.080 * (rig.missile || 0); }
    else if (group === 'missile_lid_lu')   { tx = -1.279 * (rig.missile || 0); ty =  0.197 * (rig.missile || 0); tz =  2.080 * (rig.missile || 0); }
    else if (group === 'missile_lid_rd')   { tx = -0.587 * (rig.missile || 0); ty = -0.090 * (rig.missile || 0); tz = -2.377 * (rig.missile || 0); }
    else if (group === 'missile_lid_ld')   { tx =  0.587 * (rig.missile || 0); ty = -0.090 * (rig.missile || 0); tz = -2.377 * (rig.missile || 0); }
    else if (group === 'hangar_door_r') { p0 = [0, 4.20, 5.65]; pExt = p0; rotZ = -(68.0 * Math.PI / 180) * (rig.hangar || 0); }
    else if (group === 'hangar_door_l') { p0 = [0, 4.20, 5.65]; pExt = p0; rotZ =  (68.0 * Math.PI / 180) * (rig.hangar || 0); }
    else if (group === 'catapult_shuttle') { ty = 17.50 * (rig.hangar || 0); tz = -2.15 * (rig.hangar || 0); }
  } else if (modelId === 'ship_agamemnon') {
    if (group === 'main_turret_r' || group === 'main_turret_l') {
      const s = group.endsWith('_r') ? 1 : -1;
      p0 = [s * 9.20, 9.80, 7.216]; pExt = p0; rotX = (10.0 * Math.PI / 180) * (rig.main || 0);
    } else if (group === 'main_barrel_r' || group === 'main_barrel_l') {
      const s = group.endsWith('_r') ? 1 : -1;
      const ang = (10.0 * Math.PI / 180) * (rig.main || 0), ext = 2.10 * (rig.main || 0) - recoil * 1.1;
      p0 = [s * 9.20, 9.80, 7.216]; pExt = [s * 9.20, 9.80 + Math.cos(ang) * ext, 7.216 + Math.sin(ang) * ext]; rotX = ang;
    } else if (group === 'catapult_door_r') { tx =  2.60 * (rig.cat || 0); ty = -6.80 * (rig.cat || 0); }
    else if (group === 'catapult_door_l')   { tx = -2.60 * (rig.cat || 0); ty = -6.80 * (rig.cat || 0); }
    else if (group === 'vls_hatch_r' || group === 'vls_hatch_l') {
      const s = group.endsWith('_r') ? 1 : -1;
      p0 = [s * 4.65, 26.20, 5.234]; pExt = p0; rotY = -s * (76.0 * Math.PI / 180) * (rig.vls || 0);
    } else if (group === 'ciws_turrets') tz = 0.90 * (rig.ciws || 0);
  } else if (modelId === 'ship_nelson') {
    const mAng = (10.0 * Math.PI / 180) * (rig.main || 0), mExt = 1.80 * (rig.main || 0) - recoil * 1.0;
    const bAng = (10.0 * Math.PI / 180) * (rig.bow || 0),  bExt = 1.40 * (rig.bow || 0)  - recoil * 0.9;
    if (group === 'main_turret_dorsal' || group === 'main_barrel_dorsal') {
      p0 = [0, -12.5, 10.703]; rotX = mAng;
      const ext = group.includes('barrel') ? mExt : 0;
      pExt = [0, -12.5 + Math.cos(mAng) * ext, 10.703 + Math.sin(mAng) * ext];
    } else if (group === 'main_turret_aft' || group === 'main_barrel_aft') {
      p0 = [0, -31.5, 10.901]; rotX = -mAng;
      const ext = group.includes('barrel') ? -mExt : 0;
      pExt = [0, -31.5 + Math.cos(rotX) * ext, 10.901 + Math.sin(rotX) * ext];
    } else if (group === 'main_turret_ventral' || group === 'main_barrel_ventral') {
      p0 = [0, -16.0, -8.889]; rotX = -mAng;
      const ext = group.includes('barrel') ? mExt : 0;
      pExt = [0, -16.0 + Math.cos(rotX) * ext, -8.889 + Math.sin(rotX) * ext];
    } else if (group === 'bow_turret' || group === 'bow_barrel') {
      p0 = [0, 21.5, 6.977]; rotX = bAng;
      const ext = group.includes('barrel') ? bExt : 0;
      pExt = [0, 21.5 + Math.cos(bAng) * ext, 6.977 + Math.sin(bAng) * ext];
    } else if (group === 'flank_turrets_r' || group === 'flank_turrets_l') {
      const s = group.endsWith('_r') ? 1 : -1;
      p0 = [s * 8.15, -12.8, 7.36]; pExt = p0; rotX = (4.0 * Math.PI / 180) * (rig.flank || 0);
    }
  }
  return { tx, ty, tz, rotX, rotY, rotZ, p0, pExt };
}

// Unified Sculta-GLB Space Model Drawer for all 5 articulated SEED warships!
function pushSpaceModelDraws(voxelDraws, modelId, x, y, z, yaw, scale = 1.0, opts = {}) {
  const mdl = spaceModels[modelId];
  if (!mdl) return;
  const shipRot = buildRot3(yaw - Math.PI * 0.5);
  const hitFlash = opts.hitFlash || 0;
  const recoil = opts.recoil || 0;
  const rig = opts.rig || null;
  const turretRot = opts.turretYaw !== undefined ? buildRot3(opts.turretYaw - Math.PI * 0.5) : shipRot;

  for (let i = 0; i < mdl.list.length; i++) {
    const { group, mesh } = mdl.list[i];
    let useRot = shipRot;
    let dx = 0, dy = 0, dz = 0;
    if (rig && group !== 'hull' && group !== 'bridge' && group !== 'wing' && group !== 'engine') {
      const tf = getSeedShipGroupTransform(modelId, group, rig, recoil);
      const hasRot = tf.rotX !== 0 || tf.rotY !== 0 || tf.rotZ !== 0;
      if (hasRot) {
        const localRot = buildRot3(tf.rotZ, tf.rotX, tf.rotY);
        const rp = transformVec3(localRot, tf.p0[0], tf.p0[1], tf.p0[2]);
        const ldx = (tf.pExt[0] - rp.x + tf.tx) * scale;
        const ldy = (tf.pExt[1] - rp.y + tf.ty) * scale;
        const ldz = (tf.pExt[2] - rp.z + tf.tz) * scale;
        const wOff = transformVec3(shipRot, ldx, ldy, ldz);
        dx = wOff.x; dy = wOff.y; dz = wOff.z;
        useRot = mulRot3(shipRot, localRot);
      } else if (tf.tx !== 0 || tf.ty !== 0 || tf.tz !== 0) {
        const wOff = transformVec3(shipRot, tf.tx * scale, tf.ty * scale, tf.tz * scale);
        dx = wOff.x; dy = wOff.y; dz = wOff.z;
      }
    } else if ((modelId === 'ball' || modelId === 'oggo') && group === 'turret') {
      useRot = turretRot;
      const off = transformVec3(useRot, 0, -recoil * 1.2 * scale, 0);
      dx = off.x; dy = off.y; dz = off.z;
    }
    voxelDraws.push({ mesh, x: x + dx, y: y + dy, z: z + dz, rot: useRot, voxelSize: scale, hitFlash });
  }
}

function buildRenderFrame() {
  const allowShake = state.mode === 'playing' && (!state.paused || state.gameOver) && state.shake > 0.1;
  const shakeX = allowShake ? (Math.random() - 0.5) * state.shake * 1.6 : 0;
  const shakeY = allowShake ? (Math.random() - 0.5) * state.shake * 1.6 : 0;
  const camX = state.camX + shakeX;
  const camY = state.camY + shakeY;

  const voxelDraws = _frameVoxelDraws; voxelDraws.length = 0;
  const shadows = _frameShadows; shadows.length = 0;
  const lights = _frameLights; lights.length = 0;
  const winds = _frameWinds; winds.length = 0;
  const culledRipples = _frameRipples; culledRipples.length = 0;
  const culledScorches = _frameScorches; culledScorches.length = 0;
  const renderParticles = _frameParticles; renderParticles.length = 0;

  const hangarItem = state.mode === 'hangar' ? HANGAR_CATALOG[state.hangarIdx] : null;
  const activeSpaceMode = (state.mode === 'hangar') ? !!hangarItem?.isSpaceUnit : (state.mode === 'playing' && isSpaceMap());
  const activeBuildings = getActiveStaticBuildings();
  setCameraElevation(33);

  // Static Native Pixel Theater Architecture (skipped cleanly in Deep Space Mode!)
  const invZoom = 1.0 / Math.max(0.62, state.zoom * 0.85);
  const cullX = 460 * invZoom;
  const cullY = 390 * invZoom;
  const fxCullX = cullX + 40;
  const fxCullY = cullY + 40;
  if (!activeSpaceMode) {
    for (let i = 0; i < activeBuildings.length; i++) {
      const sb = activeBuildings[i];
      if (Math.abs(sb.x - camX) > cullX || Math.abs(sb.y - camY) > cullY) continue;
      voxelDraws.push({ mesh: sb.mesh, x: sb.x, y: sb.y, z: sb.z, rot: sb.rot });
      if (sb.shadow) shadows.push(sb.shadow);
      if (sb.lampLight) {
        const flicker = 0.88 + 0.12 * Math.sin(state.time * 9.0 + sb.x);
        const lInt = sb.lampLight.intensity ?? 0.95;
        lights.push({ x: sb.lampLight.x, y: sb.lampLight.y, z: sb.lampLight.z, r: 1.0, g: 0.72, b: 0.36, radius: 85, intensity: lInt * flicker });
      }
    }
    if (state.mode === 'playing' && destrBldSys) {
      pushDestructibleBuildingDraws(destrBldSys, voxelDraws, shadows, lights, camX, camY, cullX, cullY, mech);
      if (metropolisTraffic) {
        pushMetropolisTrafficDraws(metropolisTraffic, voxelDraws, shadows, lights, camX, camY, cullX, cullY);
      }
      if (onogoroShips) {
        pushOnogoroShipDraws(onogoroShips, voxelDraws, shadows, lights, camX, camY, cullX, cullY);
      }
      const pScreen = worldToScreen(mech.x, mech.y, (mech.z || 0) + 18, camX, camY, state.zoom);
      _frameObj.playerCut[0] = pScreen.x;
      _frameObj.playerCut[1] = FBO_H - pScreen.y;
      _frameObj.playerCut[2] = mech.y;
      _frameObj.playerCut[3] = 1.0;
    } else {
      _frameObj.playerCut[3] = 0.0;
    }
  } else {
    _frameObj.playerCut[3] = 0.0;
  }

  // === HANGAR SHOWCASE MODE: Render Selected Unit Up-Close on Rotating Turntable ===
  if (state.mode === 'hangar') {
    const item = hangarItem;
    const hx = MAP_CX, hy = MAP_CY, hz = item?.isSpaceUnit ? (10 + Math.sin(state.time * 2.0) * 1.8) : 0;
    const ang = state.hangarAngle;
    const inspection = heroModels[item.id]?.inspection;
    if (inspection) {
      if (state.hangarRigMode) {
        drawInspection(voxelDraws, inspection, item.id, hx, hy, ang);
        hangarMuzzlePos.valid = false;
      } else {
        const showId = resolveDisplayModelId(item.id, state.hangarWeapon === 'special' && state.hangarAction === 'attack' && state.hangarAttackTimer > 0);
        const hPM = previewMotion(showId, hx, hy, ang);
        if (item.id === 'O16013' && state.hangarWeapon === 'special' && state.hangarAction === 'attack' && state.hangarAttackTimer > 0 && (state.time - state.hangarAttackStart) > 0.25) {
          hPM.rigTint = [0.50, 0.86, 1.0, -2.0];
        }
        drawMotion(voxelDraws, heroModels, showId, hPM, hangarMuzzlePos);
        hangarMuzzlePos.valid = Number.isFinite(hangarMuzzlePos.x);
      }
      shadows.push({ x: hx, y: hy, z: 22, radius: 22 });
    } else if (item.isSpaceUnit && spaceModels[item.id]) {
      const sc = item.hangarScale || 0.62;
      const rig = item.isShip ? getSeedShipHangarRig(item.id) : null;
      let recoil = 0;
      if (rig && rig.firing) {
        recoil = Math.max(0, 1 - ((rig.tDemo % 0.55) * 5.0));
      }
      pushSpaceModelDraws(voxelDraws, item.id, hx, hy, hz, ang, sc, { rig, recoil });
      if (item.isShip) {
        lights.push({ x: hx - Math.cos(ang) * 28, y: hy - Math.sin(ang) * 28, z: hz + 6, r: 0.45, g: 0.78, b: 1.0, radius: 95, intensity: 0.75 });
      }
    }
    for (let i = 0; i < hangarFunnels.length; i++) {
      const f = hangarFunnels[i];
      const fm = heroModels.sdFx?.[f.mesh];
      if (fm) {
        voxelDraws.push({ mesh: fm, x: f.x, y: f.y, z: f.z, rot: buildRot3(f.yaw - Math.PI * 0.5, 0, 0), voxelSize: 1.45, hitFlash: 0, rigTint: null });
        lights.push({ x: f.x, y: f.y, z: f.z, r: 0.24, g: 1.0, b: 0.52, radius: 34, intensity: 0.9 });
      }
    }
    if (hangarFatum) {
      drawSdSubtree(voxelDraws, heroModels, 'O15071', 'fatum', 'fatumRootIdx', {
        x: hangarFatum.x, y: hangarFatum.y, z: hangarFatum.z, yaw: hangarFatum.yaw, pitch: 0,
      });
      lights.push({ x: hangarFatum.x, y: hangarFatum.y, z: hangarFatum.z, r: 1.0, g: 0.35, b: 0.62, radius: 48, intensity: 1.1 });
    }

    // Render Live Hangar Demo Bullets, Rockets & Heavy Shells in the shared-depth pixel VFX pipeline!
    for (let i = 0; i < hangarShots.length; i++) {
      const s = hangarShots[i];
      if (s.kind === 'beam') {
        if (s.seedCannon || s.homingBeam) lights.push({ x: s.x, y: s.y, z: s.z, r: 1.0, g: 0.22, b: 0.30, radius: 66, intensity: 1.65 });
        else if (s.greenCannon) lights.push({ x: s.x, y: s.y, z: s.z, r: 0.24, g: 1.0, b: 0.52, radius: 62, intensity: 1.55 });
        else if (s.isZeonBeam) lights.push({ x: s.x, y: s.y, z: s.z, r: 0.25, g: 1.0, b: 0.45, radius: 42, intensity: 1.25 });
        else lights.push({ x: s.x, y: s.y, z: s.z, r: 1.0, g: 0.25, b: 0.65, radius: 42, intensity: 1.25 });
        continue;
      }
      const rotS = Math.atan2(-s.vy * SIN_E + s.vz * COS_E, s.vx);
      if (s.sdMesh && heroModels.sdFx?.[s.sdMesh]) {
        const isBoom = s.kind === 'boomerang';
        const hSpd = Math.max(1, Math.hypot(s.vx, s.vy));
        const pYaw = isBoom ? s.age * 24 : (Math.atan2(s.vy, s.vx) - Math.PI * 0.5);
        const pPitch = isBoom ? 0 : Math.atan2(s.vz || 0, hSpd);
        voxelDraws.push({ mesh: heroModels.sdFx[s.sdMesh], x: s.x, y: s.y, z: s.z, rot: buildRot3(pYaw, pPitch, 0), voxelSize: s.sdScale || 2.0, hitFlash: 0, rigTint: null });
        if (isBoom) {
          renderParticles.push({ x: s.x, y: s.y, z: s.z, size: 7.5, scaleY: 1.0, sprite: 20, rot: s.age * 18, r: 1.0, g: 0.35, b: 0.85, alpha: 0.65, emissive: true });
          lights.push({ x: s.x, y: s.y, z: s.z, r: 1.0, g: 0.35, b: 0.85, radius: 44, intensity: 1.25 });
        } else {
          renderParticles.push({ x: s.x, y: s.y, z: s.z, size: 6.5, scaleY: 0.7, sprite: 18, rot: rotS, r: 1.0, g: 0.85, b: 0.38, alpha: 0.85, emissive: true });
          lights.push({ x: s.x, y: s.y, z: s.z, r: 1.0, g: 0.72, b: 0.25, radius: 48, intensity: 1.25 });
        }
      } else if (s.kind === 'rocket') {
        renderParticles.push({ x: s.x, y: s.y, z: s.z, size: 13.5, scaleY: 0.56, sprite: 19, rot: rotS, r: 1.0, g: 0.82, b: 0.22, alpha: 1, emissive: true });
        lights.push({ x: s.x, y: s.y, z: s.z, r: 1.0, g: 0.64, b: 0.18, radius: 64, intensity: 1.6 });
      } else if (s.kind === 'vulcan_tracer') {
        const sz = s.size || 4.6;
        renderParticles.push({ x: s.x, y: s.y, z: s.z, size: sz, scaleY: 0.76, sprite: 18, rot: rotS, r: 1.0, g: 0.86, b: 0.14, alpha: 1, emissive: true });
        renderParticles.push({ x: s.x, y: s.y, z: s.z + 0.12, size: sz * 0.50, scaleY: 0.66, sprite: 18, rot: rotS, r: 1.0, g: 1.0, b: 0.82, alpha: 1, emissive: true });
        lights.push({ x: s.x, y: s.y, z: s.z, r: 1.0, g: 0.86, b: 0.14, radius: 24, intensity: 0.65 });
      } else if (s.kind === 'twin_shell') {
        const sz = s.size || 9.4;
        renderParticles.push({ x: s.x, y: s.y, z: s.z, size: sz, scaleY: 0.90, sprite: 18, rot: rotS, r: 1.0, g: 0.72, b: 0.06, alpha: 1, emissive: true });
        renderParticles.push({ x: s.x, y: s.y, z: s.z + 0.15, size: sz * 0.52, scaleY: 0.74, sprite: 18, rot: rotS, r: 1.0, g: 1.0, b: 0.78, alpha: 1, emissive: true });
        lights.push({ x: s.x, y: s.y, z: s.z, r: 1.0, g: 0.74, b: 0.18, radius: 46, intensity: 1.1 });
      } else if (s.kind === 'shell' || s.kind === 'slug') {
        renderParticles.push({ x: s.x, y: s.y, z: s.z, size: 15.0, scaleY: 0.92, sprite: 18, rot: rotS, r: 1.0, g: 0.86, b: 0.10, alpha: 1, emissive: true });
        renderParticles.push({ x: s.x, y: s.y, z: s.z + 0.15, size: 8.5, scaleY: 0.76, sprite: 18, rot: rotS, r: 1.0, g: 1.0, b: 0.76, alpha: 1, emissive: true });
        lights.push({ x: s.x, y: s.y, z: s.z, r: 1.0, g: 0.78, b: 0.20, radius: 56, intensity: 1.4 });
      } else {
        renderParticles.push({ x: s.x, y: s.y, z: s.z, size: 10.6, scaleY: 1.0, sprite: 18, rot: rotS, r: 1.0, g: 0.90, b: 0.04, alpha: 1, emissive: true });
        renderParticles.push({ x: s.x, y: s.y, z: s.z + 0.15, size: 5.4, scaleY: 0.84, sprite: 18, rot: rotS, r: 1.0, g: 1.0, b: 0.64, alpha: 1, emissive: true });
      }
    }

    // Subtle neutral gallery rim light (preserves deep arcade military palette without washing out colors!)
    lights.push({ x: hx - 25, y: hy + 30, z: 36, r: 0.92, g: 0.94, b: 0.98, radius: 135, intensity: activeSpaceMode ? 0.42 : 0.22 });
    _frameObj.camX = camX; _frameObj.camY = camY; _frameObj.zoom = state.zoom; _frameObj.time = state.time;
    _frameObj.lighting = activeSpaceMode ? SPACE_LIGHTING : LIGHTING_PRESETS[state.lightPresetIdx];
    _frameObj.spaceMode = activeSpaceMode;
    _frameObj.spaceFlip = false;
    _frameObj.skipGround = false;
    _frameObj.groundTheme = 0;
    _frameObj.mechDownwash.x = 0; _frameObj.mechDownwash.y = 0; _frameObj.mechDownwash.z = 99; _frameObj.mechDownwash.strength = 0;
    _frameObj.maxLights = getActiveMaxLights();
    _frameObj.maxParticles = getActiveMaxParticles();
    _frameObj.grassDrawCount = activeSpaceMode ? 0 : getActiveGrassCount();
    return _frameObj;
  }

  // === OPPOSING SPACE FLEETS & GROUND+SPACE BOSS WARSHIPS (Archangel / Eternal / Nazca / Agamemnon / Nelson) ===
  if (activeSpaceMode) {
    for (let i = 0; i < spaceFleet.length; i++) {
      const sh = spaceFleet[i];
      if (sh.hp <= 0) continue;
      if (Math.abs(sh.x - camX) > cullX + 165 || Math.abs(sh.y - camY) > cullY + 185) continue;
      pushSpaceModelDraws(voxelDraws, sh.shipId, sh.x, sh.y, sh.z, sh.yaw, sh.scale, {
        hitFlash: sh.hitFlash || 0,
      });
    }
  }
  for (let i = 0; i < bossShipEvents.length; i++) {
    const wb = bossShipEvents[i];
    if (wb.hp <= 0) continue;
    if (Math.abs(wb.x - camX) > cullX + 195 || Math.abs(wb.y - camY) > cullY + 205) continue;
    const d = wb.deploy || 0;
    const rig = {
      gott: d, loh1: d, loh2: d, valExt: d, valRot: d, cat: d * 0.6, ciws: d, helldart: d,
      hatch: d, main: d, pod: d, meteor: d, sub: d, missile: d, hangar: d * 0.7, vls: d, bow: d, flank: d,
    };
    pushSpaceModelDraws(voxelDraws, wb.shipId, wb.x, wb.y, wb.z, wb.yaw, wb.scale, {
      hitFlash: wb.hitFlash || 0,
      rig,
    });
    if (!activeSpaceMode) shadows.push({ x: wb.x, y: wb.y, z: 0, radius: 66 });
  }

  // === PLAY / TITLE BACKGROUND SCENE ===
  const speedXY = Math.hypot(mech.vx, mech.vy);

  if (state.mode === 'playing' && !state.gameOver && !mech.destroyed) {
    const id = state.unitId || FACTIONS[state.faction]?.defaultUnit || 'O15011';
    if (heroModels[id]) {
      for (let gi = 0; gi < dashGhosts.length; gi++) {
        const g = dashGhosts[gi];
        if (!heroModels[g.unitId]?.inspection) continue;
        const gAlpha = clamp((1.0 - g.age / Math.max(0.05, g.life)) * 0.62, 0, 1);
        if (gAlpha < 0.05) continue;
        drawMotion(voxelDraws, heroModels, g.unitId, {
          x: g.x, y: g.y, z: g.z, legYaw: g.legYaw, aimYaw: g.aimYaw,
          pitch: g.pitch, roll: g.roll, time: state.time, hitFlash: 0,
          stride: g.stride, speed: g.speed, reverse: g.reverse,
          air: g.air, dash: g.dash, vertical: g.vertical,
          impact: g.impact, landing: g.landing, weapon: g.weapon, heavy: g.heavy,
          live: g.live, template: g.template, spray: g.spray, launcher: g.launcher,
          recoil: g.recoil, whip: g.whip, combo: g.combo, swing: g.swing, range: g.range,
          isGhost: true,
          rigTint: [g.r, g.g, g.b, -gAlpha],
        }, null);
      }
      drawMotion(voxelDraws, heroModels, resolveDisplayModelId(id, (mech.shoot3AnimTimer || 0) > 0), playerMotion(false), mech.muzzlePos);
      if (!activeSpaceMode && getActiveMap().hasWaterSlow && mech.z < 1 && getActiveCityMap().isWater(mech.x, mech.y)) {
        const ringPulse = 1.0 + Math.sin(state.time * 8.0) * 0.14;
        renderParticles.push({
          x: mech.x, y: mech.y, z: 0.6, size: 24 * ringPulse, scaleY: 0.58,
          sprite: 20, rot: 0, r: 0.80, g: 0.96, b: 1.0, alpha: 0.78, emissive: false,
        });
      }
    }
    const playerCloakActive = (mech.stealthTimer || 0) > 0 && (mech.stealthTimer > 0.8 || (Math.floor(state.time * 16) % 2 === 0));
    if (!playerCloakActive) shadows.push({ x: mech.x, y: mech.y, z: mech.z + 20, radius: 19 });
  }

  const altFade = clamp(1.0 - mech.z / 76, 0.25, 1.0);
  const thrustPower = state.mode === 'playing'
    ? clamp(0.42 + (speedXY / 180) * 0.55 + (mech.isHovering ? 1.15 : 0) + (mech.qbTimer > 0 ? 0.95 : 0), 0.35, 2.0) * altFade
    : 0;
  if (thrustPower > 0.05) {
    const sideX = -Math.sin(mech.aimYaw) * 15, sideY = Math.cos(mech.aimYaw) * 15;
    winds.push({ x: mech.x + sideX, y: mech.y + sideY, radius: 62, strength: thrustPower, type: 1, spin: 1 });
    winds.push({ x: mech.x - sideX, y: mech.y - sideY, radius: 62, strength: thrustPower, type: 1, spin: -1 });
    lights.push({
      x: mech.x - Math.cos(mech.aimYaw) * 8, y: mech.y - Math.sin(mech.aimYaw) * 8, z: mech.z + 18,
      r: 1.0, g: 0.64, b: 0.24, radius: mech.isHovering ? 88 : 54,
      intensity: 0.5 + (mech.isHovering ? 1.45 : 0) + (mech.qbTimer > 0 ? 1.3 : 0),
    });
  }

  for (let i = 0; i < pickups.length; i++) {
    const pk = pickups[i];
    if (Math.abs(pk.x - camX) > cullX || Math.abs(pk.y - camY) > cullY) continue;
    const hoverZ = pk.z + 2 + Math.sin(state.time * 5 + pk.x) * 2;
    voxelDraws.push({ mesh: supplyCrateMesh, x: pk.x, y: pk.y, z: hoverZ, rot: buildRot3(state.time * 1.8) });
    lights.push({ x: pk.x, y: pk.y, z: hoverZ + 6, r: 0.35, g: 1.0, b: 0.62, radius: 48, intensity: 1.1 });
  }
  for (let i = 0; i < activeFunnels.length; i++) {
    const f = activeFunnels[i];
    if (Math.abs(f.x - camX) > cullX + 40 || Math.abs(f.y - camY) > cullY + 40) continue;
    const fm = heroModels.sdFx?.[f.mesh];
    if (fm) {
      voxelDraws.push({ mesh: fm, x: f.x, y: f.y, z: f.z, rot: buildRot3(f.yaw - Math.PI * 0.5, f.pitch || 0, 0), voxelSize: 1.45, hitFlash: 0, rigTint: null });
      lights.push({ x: f.x, y: f.y, z: f.z, r: 0.24, g: 1.0, b: 0.52, radius: 32, intensity: 0.85 });
    }
  }
  if (activeFatum && Math.abs(activeFatum.x - camX) <= cullX + 60 && Math.abs(activeFatum.y - camY) <= cullY + 60) {
    drawSdSubtree(voxelDraws, heroModels, 'O15071', 'fatum', 'fatumRootIdx', {
      x: activeFatum.x, y: activeFatum.y, z: activeFatum.z, yaw: activeFatum.yaw, pitch: activeFatum.pitch || 0,
    });
    lights.push({ x: activeFatum.x, y: activeFatum.y, z: activeFatum.z, r: 1.0, g: 0.35, b: 0.62, radius: 52, intensity: 1.15 });
  }

  // Render All Enemies, Bosses, Tanks & Diverse Urban Cover Props (viewport-culled!)
  for (const t of destructibles) {
    if (t.hp <= 0 || t.isWarship) continue;
    if (Math.abs(t.x - camX) > cullX || Math.abs(t.y - camY) > cullY) continue;
    const tSpd = Math.hypot(t.vx || 0, t.vy || 0);
    const unitId=t.type?.replace(/^boss_/,'');
    if (t.isMs && heroModels[unitId]?.inspection) {
      t.muzzlePos ??= {};
      const enemyCloakActive = (t.stealthTimer || 0) > 0 && (t.stealthTimer > 0.8 || (Math.floor(state.time * 16) % 2 === 0));
      if (enemyCloakActive) {
        t.muzzlePos.x = t.x + Math.cos(t.aimYaw) * 16;
        t.muzzlePos.y = t.y + Math.sin(t.aimYaw) * 16;
        t.muzzlePos.z = (t.z || 0) + 21;
      } else {
        drawMotion(voxelDraws, heroModels, resolveDisplayModelId(unitId, (t.cannonTime || 0) > 0), enemyMotion(t), t.muzzlePos);
        if (!activeSpaceMode && getActiveMap().hasWaterSlow && (t.z || 0) < 1 && getActiveCityMap().isWater(t.x, t.y)) {
          const erp = 1.0 + Math.sin(state.time * 7.2 + (t.id || 0)) * 0.14;
          renderParticles.push({
            x: t.x, y: t.y, z: 0.6, size: 22 * erp, scaleY: 0.58,
            sprite: 20, rot: 0, r: 0.80, g: 0.96, b: 1.0, alpha: 0.70, emissive: false,
          });
        }
        shadows.push({ x: t.x, y: t.y, z: t.z + 21, radius: t.isBoss ? 22 : 19 });
        if (t.isBoss) lights.push({ x: t.x, y: t.y, z: t.z + 26, r: 1.0, g: 0.82, b: 0.45, radius: 64, intensity: 0.75 });
      }
    } else if (t.type === 'charred_ms' && heroModels[t.wreckModelId]?.inspection) {
      drawMotion(voxelDraws, heroModels, t.wreckModelId, {
        x: t.x, y: t.y, z: t.z - 2.5,
        legYaw: t.yaw, aimYaw: t.yaw,
        pitch: t.pitch || 0.95, roll: t.roll || 0.65,
        time: 0, stride: 0, speed: 0, air: 0, dash: 0,
        weapon: 1, swing: -1, hitFlash: t.hitFlash || 0,
        rigTint: [0.05, 0.05, 0.06, 0.88], isGhost: true,
      });
      shadows.push({ x: t.x, y: t.y, z: t.z + 8, radius: 18 });
    } else if (t.mesh) {
      voxelDraws.push({ mesh: t.mesh, x: t.x, y: t.y, z: t.z, rot: buildRot3(t.yaw), hitFlash: t.hitFlash });
      if (t.type === 'bus' || t.type === 'truck' || t.type === 'apc' || t.type === 'car' || t.type === 'fuel' || t.type === 'generator') {
        const sr = t.type === 'bus' ? 22 : (t.type === 'truck' || t.type === 'apc' ? 17 : (t.type === 'car' ? 14 : 10));
        shadows.push({ x: t.x, y: t.y, z: 10, radius: sr });
      }
    }
  }

  // Viewport-cull winds, ripples, scorches, dynamic lights, particles, projectiles & ash!
  for (let i = 0; i < windWaves.length; i++) {
    const w = windWaves[i];
    if (Math.abs(w.x - camX) > fxCullX + w.radius || Math.abs(w.y - camY) > fxCullY + w.radius) continue;
    winds.push({ x: w.x, y: w.y, radius: w.radius, ringRadius: w.ringRadius, strength: w.strength, type: 2 });
  }
  for (let i = 0; i < ripples.length; i++) {
    const r = ripples[i];
    if (Math.abs(r.x - camX) > fxCullX || Math.abs(r.y - camY) > fxCullY) continue;
    culledRipples.push(r);
  }
  for (let i = 0; i < scorches.length; i++) {
    const sc = scorches[i];
    if (Math.abs(sc.x - camX) > fxCullX || Math.abs(sc.y - camY) > fxCullY) continue;
    culledScorches.push(sc);
  }
  for (let i = 0; i < flashLights.length; i++) {
    const fl = flashLights[i];
    if (Math.abs(fl.x - camX) > fxCullX + fl.radius || Math.abs(fl.y - camY) > fxCullY + fl.radius) continue;
    const fade = fl.life / fl.maxLife;
    lights.push({ x: fl.x, y: fl.y, z: fl.z, r: fl.r, g: fl.g, b: fl.b, radius: fl.radius, intensity: fl.intensity * fade * (0.85 + Math.random() * 0.25) });
  }
  for (let i = 0; i < particles.length; i++) {
    const pt = particles[i];
    if (Math.abs(pt.x - camX) > fxCullX || Math.abs(pt.y - camY) > fxCullY) continue;
    renderParticles.push(pt);
  }

  for (let i = 0; i < projectiles.length; i++) {
    const p = projectiles[i];
    if (Math.abs(p.x - camX) > fxCullX || Math.abs(p.y - camY) > fxCullY) continue;
    // Exact screen-space (+X right, +Y up) flight angle — fixes diagonal double-flip distortion!
    const rot = Math.atan2(-p.vy * SIN_E + p.vz * COS_E, p.vx);
    const effSdMesh = p.sdMesh || (p.type === 'missile' ? '1312' : p.type === 'bazooka_rocket' ? '0435' : p.type === 'asr_slug' ? '2096' : p.type === 'boomerang' ? '2226' : null);
    if (p.beam) {
      const bc = p.beam.color || [1, 0.22, 0.59];
      lights.push({ x: p.x, y: p.y, z: p.z, r: bc[0], g: bc[1], b: bc[2], radius: 36, intensity: 1.35 });
    } else if (effSdMesh && heroModels.sdFx?.[effSdMesh]) {
      const isBoom = p.type === 'boomerang';
      const hSpd = Math.max(1, Math.hypot(p.vx, p.vy));
      const pYaw = isBoom ? (p.spin || p.age * 24) : (Math.atan2(p.vy, p.vx) - Math.PI * 0.5);
      const pPitch = isBoom ? 0 : Math.atan2(p.vz || 0, hSpd);
      voxelDraws.push({ mesh: heroModels.sdFx[effSdMesh], x: p.x, y: p.y, z: p.z, rot: buildRot3(pYaw, pPitch, 0), voxelSize: p.sdScale || 2.1, hitFlash: 0, rigTint: null });
      if (isBoom) {
        renderParticles.push({ x: p.x, y: p.y, z: p.z, size: 7.5, scaleY: 1.0, sprite: 20, rot: p.spin || 0, r: 1.0, g: 0.35, b: 0.85, alpha: 0.65, emissive: true });
        lights.push({ x: p.x, y: p.y, z: p.z, r: 1.0, g: 0.35, b: 0.85, radius: 46, intensity: 1.3 });
      } else {
        renderParticles.push({ x: p.x, y: p.y, z: p.z, size: 6.0, scaleY: 0.7, sprite: 18, rot, r: 1.0, g: 0.84, b: 0.36, alpha: 0.82, emissive: true });
        lights.push({ x: p.x, y: p.y, z: p.z, r: 1.0, g: 0.68, b: 0.22, radius: 52, intensity: 1.35 });
      }
    } else if (p.vulcan) {
      renderParticles.push({x:p.x,y:p.y,z:p.z,size:4.8,scaleY:.78,sprite:18,rot,r:1.0,g:0.92,b:0.06,alpha:1,emissive:true});
      renderParticles.push({x:p.x,y:p.y,z:p.z+.10,size:2.5,scaleY:.68,sprite:18,rot,r:1.0,g:1.0,b:0.72,alpha:1,emissive:true});
      lights.push({x:p.x,y:p.y,z:p.z,r:1.0,g:0.90,b:0.10,radius:16,intensity:0.48});
    }else if (p.type === 'bullet') {
      // High-saturation bright vivid YELLOW flattened American football + tight bright lemon-white center glint
      renderParticles.push({ x: p.x, y: p.y, z: p.z, size: 10.6, scaleY: 1.0, sprite: 18, rot, r: 1.0, g: 0.90, b: 0.02, alpha: 1, emissive: true });
      renderParticles.push({ x: p.x, y: p.y, z: p.z + 0.15, size: 5.4, scaleY: 0.85, sprite: 18, rot, r: 1.0, g: 1.0, b: 0.62, alpha: 1, emissive: true });
      if (p.lit) lights.push({ x: p.x, y: p.y, z: p.z, r: 1.0, g: 0.86, b: 0.12, radius: 30, intensity: 0.75 });
    } else if (p.type === 'bazooka_rocket') {
      renderParticles.push({ x: p.x, y: p.y, z: p.z, size: 15.5, scaleY: 0.56, sprite: 19, rot, r: 1.0, g: p.friendly ? 0.84 : 0.42, b: p.friendly ? 0.22 : 0.14, alpha: 1, emissive: true });
      lights.push({ x: p.x, y: p.y, z: p.z, r: 1.0, g: p.friendly ? 0.62 : 0.34, b: 0.14, radius: 72, intensity: 1.9 });
    } else if (p.type === 'asr_slug') {
      renderParticles.push({ x: p.x, y: p.y, z: p.z, size: 17.0, scaleY: 0.88, sprite: 18, rot, r: 1.0, g: p.friendly ? 0.92 : 0.38, b: p.friendly ? 0.05 : 0.08, alpha: 1, emissive: true });
      renderParticles.push({ x: p.x, y: p.y, z: p.z + 0.15, size: 10.0, scaleY: 0.72, sprite: 18, rot, r: 1.0, g: p.friendly ? 1.0 : 0.85, b: p.friendly ? 0.78 : 0.32, alpha: 1, emissive: true });
      lights.push({ x: p.x, y: p.y, z: p.z, r: 1.0, g: p.friendly ? 0.88 : 0.45, b: 0.22, radius: 64, intensity: 1.55 });
    } else if (p.type === 'missile') {
      renderParticles.push({ x: p.x, y: p.y, z: p.z, size: 11.5, scaleY: 0.56, sprite: 19, rot, r: 1.0, g: p.friendly ? 0.86 : 0.38, b: p.friendly ? 0.35 : 0.15, alpha: 1, emissive: true });
      lights.push({ x: p.x, y: p.y, z: p.z, r: 1.0, g: p.friendly ? 0.65 : 0.35, b: 0.18, radius: 44, intensity: 1.0 });
    } else if (p.type === 'tank_shell') {
      // High-saturation vivid orange-red shell football + hot yellow center glint
      renderParticles.push({ x: p.x, y: p.y, z: p.z, size: 13.5, scaleY: 1.0, sprite: 18, rot, r: 1.0, g: 0.22, b: 0.02, alpha: 1, emissive: true });
      renderParticles.push({ x: p.x, y: p.y, z: p.z + 0.15, size: 7.0, scaleY: 0.85, sprite: 18, rot, r: 1.0, g: 0.92, b: 0.25, alpha: 1, emissive: true });
      lights.push({ x: p.x, y: p.y, z: p.z, r: 1.0, g: 0.38, b: 0.08, radius: 44, intensity: 1.15 });
    } else {
      // High-saturation blazing BRIGHT RED flattened American football + tight hot-orange-red center glint (zero muddy dark red or pale pink!)
      renderParticles.push({ x: p.x, y: p.y, z: p.z, size: 10.8, scaleY: 1.0, sprite: 18, rot, r: 1.0, g: 0.05, b: 0.03, alpha: 1, emissive: true });
      renderParticles.push({ x: p.x, y: p.y, z: p.z + 0.15, size: 5.2, scaleY: 0.82, sprite: 18, rot, r: 1.0, g: 0.48, b: 0.22, alpha: 1, emissive: true });
      if (p.lit) lights.push({ x: p.x, y: p.y, z: p.z, r: 1.0, g: 0.12, b: 0.06, radius: 30, intensity: 0.78 });
    }
  }

  for (let i = 0; i < floatingAsh.length; i++) {
    const a = floatingAsh[i];
    if (Math.abs(a.x - camX) > cullX || Math.abs(a.y - camY) > cullY) continue;
    renderParticles.push(a);
  }

  const activeMapForFrame = (state.mode === 'playing') ? getActiveMap() : null;
  _frameObj.camX = camX; _frameObj.camY = camY; _frameObj.zoom = state.zoom; _frameObj.time = state.time;
  _frameObj.lighting = activeSpaceMode
    ? SPACE_LIGHTING
    : activeMapForFrame?.isMetropolis
      ? METROPOLIS_LIGHTING
      : activeMapForFrame?.isDesert
        ? DESERT_LIGHTING
        : activeMapForFrame?.hasWaterSlow
          ? COASTAL_LIGHTING
          : getInterpolatedLighting();
  _frameObj.spaceMode = activeSpaceMode;
  _frameObj.spaceFlip = (state.mode === 'playing' && activeSpaceMode && state.faction === 'zaft');
  _frameObj.skipGround = false;
  _frameObj.groundTheme = activeMapForFrame ? (activeMapForFrame.groundTheme || 0) : 0;
  _frameObj.mechDownwash.x = mech.x; _frameObj.mechDownwash.y = mech.y; _frameObj.mechDownwash.z = mech.z; _frameObj.mechDownwash.strength = activeSpaceMode ? 0 : thrustPower;
  _frameObj.maxLights = getActiveMaxLights();
  _frameObj.maxParticles = getActiveMaxParticles();
  _frameObj.grassDrawCount = (activeSpaceMode || !getActiveMap().hasGrass) ? 0 : getActiveGrassCount();
  return _frameObj;
}

// ======================== RETRO PIXEL-ART HUD + BOSS BAR ========================
function drawCockpitContacts(ctx,cx,radCy,rxR,ryR) {
  const s = v => v * 3;
  // Live Radar Blips (Warships, Intruder Ship, Pickups, Enemy MS/Tanks/Bosses)
  const range = isSpaceMap() ? 680 : 540;
  if (isSpaceMap() && spaceFleet.length > 0) {
    for (const sh of spaceFleet) {
      if (sh.hp <= 0) continue;
      const dx = clamp((sh.x - mech.x) / range, -0.94, 0.94);
      const dy = clamp((sh.y - mech.y) / range, -0.94, 0.94);
      ctx.fillStyle = sh.isFriendly ? '#6ec6e8' : '#ff6a4c';
      const wB = sh.shipClass === 'flagship' ? s(5.5) : s(3.8);
      ctx.fillRect(cx + dx * rxR - wB * 0.5, radCy + dy * ryR - s(1.6), wB, s(3.2));
    }
  }
  for (const bs of bossShipEvents) {
    if (bs.hp <= 0 || bs.retreating) continue;
    const dx = clamp((bs.x - mech.x) / range, -0.94, 0.94);
    const dy = clamp((bs.y - mech.y) / range, -0.94, 0.94);
    ctx.fillStyle = bs.shipId === 'ship_eternal' ? '#ff82b2' : '#ff9848';
    ctx.fillRect(cx + dx * rxR - s(3), radCy + dy * ryR - s(2), s(6), s(4));
  }
  for (const pk of pickups) {
    const dx = (pk.x - mech.x) / range;
    const dy = (pk.y - mech.y) / range;
    if (dx * dx + dy * dy > 1.0) continue;
    ctx.fillStyle = '#5ef0a8';
    ctx.fillRect(cx + dx * rxR - s(1.2), radCy + dy * ryR - s(1.2), s(2.4), s(2.4));
  }
  for (const t of destructibles) {
    if (!t.isEnemy || t.hp <= 0) continue;
    let dx = (t.x - mech.x) / range;
    let dy = (t.y - mech.y) / range;
    const d = Math.hypot(dx, dy);
    if (d > 0.94) { dx = (dx / d) * 0.94; dy = (dy / d) * 0.94; }
    const bx = cx + dx * rxR, by = radCy + dy * ryR;
    if (t.isBoss) {
      ctx.fillStyle = '#f6d058';
      const dr = s(3.2);
      hudPoly(ctx, [[bx, by - dr], [bx + dr, by], [bx, by + dr], [bx - dr, by]]);
      ctx.fill();
    } else {
      ctx.fillStyle = t.isMs ? '#ff5060' : '#f29e4c';
      ctx.beginPath(); ctx.arc(bx, by, s(t.isMs ? 2.1 : 1.6), 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawBattleCockpit(coreWidth, slots, waveInfo) {
  if (!pixelHud) return;
  drawPixelHud(cockpitCtx, pixelHud, {
    width: cockpitWidth,
    bottom: cockpitHeight,
    coreWidth,
    ap: mech.ap,
    maxAp: mech.maxAp,
    boost: clamp(mech.boost / mech.maxBoost, 0, 1),
    overheated: mech.overheated,
    time: state.time,
    contacts: drawCockpitContacts,
    waveInfo,
    slots: slots?.map((slot) => ({
      key: slot.id,
      value: slot.empty ? '' : slot.valMain,
      progress: slot.empty ? null : slot.ratio,
      warn: slot.warn,
      active: slot.active,
      auto: slot.autoLit,
      disabled: slot.dim,
      empty: !!slot.empty,
      unavailable: true,
      icon: slot.empty || !slot.art ? null : HUD_WEAPON_IMGS[slot.art],
    })),
  });
}

function drawYellowRailgunBeam(ctx, tail, head, wScale, alpha = 1) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.globalAlpha = alpha;
  ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(head.x, head.y);
  ctx.lineWidth = wScale * 4.2; ctx.strokeStyle = 'rgba(255, 192, 18, 0.26)'; ctx.stroke();
  ctx.lineWidth = wScale * 2.2; ctx.strokeStyle = 'rgba(255, 222, 56, 0.72)'; ctx.stroke();
  ctx.lineWidth = wScale * 1.25; ctx.strokeStyle = '#ffe048'; ctx.stroke();
  ctx.lineWidth = wScale * 0.58; ctx.strokeStyle = '#fffef0'; ctx.stroke();
  ctx.fillStyle = 'rgba(255, 214, 48, 0.58)';
  ctx.beginPath(); ctx.arc(tail.x, tail.y, wScale * 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(tail.x, tail.y, wScale * 0.95, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Unified authentic Gundam beam head & tail renderer:
//   - 'rifle':   rounded cylindrical head (semi-circular dome) + tapering sharp comet tail
//   - 'capsule': plump rounded teardrop/oval energy packet + short tapered tail (spray/pistol/DRAGOON)
function drawStyledGundamBeam(ctx, tail, head, wScale, bc, style = 'rifle', alpha = 1) {
  const dx = head.x - tail.x;
  const dy = head.y - tail.y;
  const len = Math.hypot(dx, dy);
  const rgb = bc
    ? `${Math.round(bc[0] * 255)},${Math.round(bc[1] * 255)},${Math.round(bc[2] * 255)}`
    : '255,56,158';
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.globalCompositeOperation = 'lighter';

  if (len < 2) {
    const r = Math.max(1.5, wScale * (style === 'capsule' ? 2.1 : 1.7));
    ctx.fillStyle = `rgba(${rgb},0.38)`;
    ctx.beginPath(); ctx.arc(head.x, head.y, r * 1.9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(${rgb},0.92)`;
    ctx.beginPath(); ctx.arc(head.x, head.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff9ff';
    ctx.beginPath(); ctx.arc(head.x, head.y, r * 0.52, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }

  const ux = dx / len, uy = dy / len;
  const nx = -uy, ny = ux;
  const ang = Math.atan2(dy, dx);

  if (style === 'capsule') {
    // Teardrop / capsule energy packet: plump rounded head, sleek tapered tail
    const rHead = Math.max(1.6, wScale * 1.42);
    const drawTeardrop = (rMul, lenMul, col, coreShift = 0) => {
      const rx = rHead * rMul;
      const hx = head.x + ux * (rx * 0.15 + coreShift);
      const hy = head.y + uy * (rx * 0.15 + coreShift);
      const tx = head.x - ux * (len * lenMul);
      const ty = head.y - uy * (len * lenMul);
      const shoulderX = hx - ux * Math.min(len * lenMul * 0.35, rx * 1.25);
      const shoulderY = hy - uy * Math.min(len * lenMul * 0.35, rx * 1.25);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(shoulderX + nx * rx * 1.12, shoulderY + ny * rx * 1.12, hx + nx * rx * 0.92, hy + ny * rx * 0.92);
      ctx.arc(hx, hy, rx * 0.92, ang + Math.PI * 0.5, ang - Math.PI * 0.5, true);
      ctx.quadraticCurveTo(shoulderX - nx * rx * 1.12, shoulderY - ny * rx * 1.12, tx, ty);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    };
    drawTeardrop(2.35, 1.04, `rgba(${rgb},0.16)`);
    drawTeardrop(1.42, 1.00, `rgba(${rgb},0.42)`);
    drawTeardrop(1.00, 0.94, `rgba(${rgb},0.92)`);
    // Bright white oval energy core concentrated in forward 45%
    const cx = head.x - ux * Math.min(len * 0.18, rHead * 0.65);
    const cy = head.y - uy * Math.min(len * 0.18, rHead * 0.65);
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(1.2, Math.min(len * 0.32, rHead * 1.55)), Math.max(0.8, rHead * 0.56), ang, 0, Math.PI * 2);
    ctx.fillStyle = '#fff9ff';
    ctx.fill();
    ctx.restore();
    return;
  }

  // Standard beam rifle: rounded cylindrical dome head + smooth tapering comet tail
  const rHead = Math.max(1.25, wScale * 1.08);
  const drawComet = (rMul, tailRatio, lenMul, col) => {
    const rh = rHead * rMul;
    const rt = rh * tailRatio;
    const hx = head.x;
    const hy = head.y;
    const tx = head.x - ux * (len * lenMul);
    const ty = head.y - uy * (len * lenMul);
    const mx = tx + (hx - tx) * 0.58;
    const my = ty + (hy - ty) * 0.58;
    ctx.beginPath();
    ctx.moveTo(tx + nx * rt, ty + ny * rt);
    ctx.quadraticCurveTo(mx + nx * (rh * 0.78), my + ny * (rh * 0.78), hx + nx * rh, hy + ny * rh);
    ctx.arc(hx, hy, rh, ang + Math.PI * 0.5, ang - Math.PI * 0.5, true);
    ctx.quadraticCurveTo(mx - nx * (rh * 0.78), my - ny * (rh * 0.78), tx - nx * rt, ty - ny * rt);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
  };
  drawComet(2.85, 0.08, 1.02, `rgba(${rgb},0.11)`);
  drawComet(1.85, 0.08, 1.00, `rgba(${rgb},0.24)`);
  drawComet(1.18, 0.07, 0.96, `rgba(${rgb},0.82)`);
  // Intense white-hot core concentrated in the forward 65%
  drawComet(0.56, 0.04, 0.72, '#fff9ff');

  // Compact glow strictly at the cylindrical front dome (no bulb at tail!)
  ctx.fillStyle = `rgba(${rgb},0.34)`;
  ctx.beginPath(); ctx.arc(head.x, head.y, rHead * 2.15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(head.x, head.y, rHead * 0.52, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawBeamShockRings(ctx, head, ux, uy, wScale, rgbStr, alpha = 1) {
  const ang = Math.atan2(uy, ux);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = clamp(alpha, 0, 1);
  for (const [back, rMul, aMul] of [[wScale * 2.4, 2.35, 0.58], [wScale * 6.0, 3.15, 0.34]]) {
    const rx = head.x - ux * back;
    const ry = head.y - uy * back;
    ctx.beginPath();
    ctx.ellipse(rx, ry, Math.max(1.2, wScale * 0.72), Math.max(2.6, wScale * rMul), ang, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${rgbStr},${aMul.toFixed(2)})`;
    ctx.lineWidth = Math.max(0.85, wScale * 0.32);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGreenCannonBeam(ctx, tail, head, wScale, alpha = 1, opts = {}) {
  const dx = head.x - tail.x, dy = head.y - tail.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ux = dx / len, uy = dy / len;
  const nx = -uy, ny = ux;
  const ang = Math.atan2(dy, dx);
  const piercingTip = !!opts.piercingTip;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Flat butt cut at tail for authentic sustained particle-column cutoff!
  ctx.lineCap = 'butt';
  ctx.globalAlpha = alpha;
  ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(head.x, head.y);
  ctx.lineWidth = wScale * 4.2; ctx.strokeStyle = 'rgba(28, 255, 118, 0.20)'; ctx.stroke();
  ctx.lineWidth = wScale * 2.35; ctx.strokeStyle = 'rgba(42, 255, 128, 0.60)'; ctx.stroke();
  ctx.lineWidth = wScale * 1.45; ctx.strokeStyle = '#3eff84'; ctx.stroke();
  ctx.lineWidth = wScale * 0.72; ctx.strokeStyle = '#f2fff8'; ctx.stroke();

  if (piercingTip) {
    // High-output sniper / piercing wedge tip
    const tipX = head.x + ux * (wScale * 4.2);
    const tipY = head.y + uy * (wScale * 4.2);
    for (const [hw, col] of [[wScale * 1.45, 'rgba(42,255,128,0.48)'], [wScale * 0.76, '#3eff84'], [wScale * 0.38, '#f6fff9']]) {
      ctx.beginPath();
      ctx.moveTo(head.x + nx * hw, head.y + ny * hw);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(head.x - nx * hw, head.y - ny * hw);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    }
    drawBeamShockRings(ctx, head, ux, uy, wScale, '150,255,205', alpha);
  } else {
    // Standard Mega Particle Cannon rounded cylindrical dome front
    ctx.fillStyle = 'rgba(42, 255, 128, 0.52)';
    ctx.beginPath(); ctx.arc(head.x, head.y, wScale * 1.55, ang - Math.PI * 0.5, ang + Math.PI * 0.5); ctx.fill();
    ctx.fillStyle = '#3eff84';
    ctx.beginPath(); ctx.arc(head.x, head.y, wScale * 0.78, ang - Math.PI * 0.5, ang + Math.PI * 0.5); ctx.fill();
    ctx.fillStyle = '#f6fff9';
    ctx.beginPath(); ctx.arc(head.x, head.y, wScale * 0.38, ang - Math.PI * 0.5, ang + Math.PI * 0.5); ctx.fill();
  }

  // Subtle muzzle glow strictly while beam is actively firing (fades cleanly for flat detached tail)
  if (alpha > 0.78) {
    ctx.fillStyle = 'rgba(52, 255, 138, 0.42)';
    ctx.beginPath(); ctx.arc(tail.x, tail.y, wScale * 1.65, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(tail.x, tail.y, wScale * 0.65, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawHomingBeamPolyline(ctx, ptsScr, wScale, phase, alpha = 1) {
  if (!ptsScr || ptsScr.length < 2) return;
  const n = ptsScr.length;
  const traceCurve = () => {
    ctx.beginPath();
    ctx.moveTo(ptsScr[0].x, ptsScr[0].y);
    for (let i = 1; i < n; i++) ctx.lineTo(ptsScr[i].x, ptsScr[i].y);
  };
  const cumLen = [0];
  for (let i = 1; i < n; i++) {
    cumLen.push(cumLen[i - 1] + Math.hypot(ptsScr[i].x - ptsScr[i - 1].x, ptsScr[i].y - ptsScr[i - 1].y));
  }
  const totalLen = Math.max(1, cumLen[n - 1]);
  const ptAt = (u) => {
    const target = clamp(u, 0, 1) * totalLen;
    let idx = 1;
    while (idx < n - 1 && cumLen[idx] < target) idx++;
    const segL = Math.max(0.001, cumLen[idx] - cumLen[idx - 1]);
    const t = clamp((target - cumLen[idx - 1]) / segL, 0, 1);
    const a = ptsScr[idx - 1], b = ptsScr[idx];
    const ux = (b.x - a.x) / segL, uy = (b.y - a.y) / segL;
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), nx: -uy, ny: ux };
  };

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Pass 1: Outer crimson plasma aura (additive)
  ctx.globalCompositeOperation = 'lighter';
  traceCurve();
  ctx.lineWidth = wScale * 3.6; ctx.strokeStyle = 'rgba(255, 22, 48, 0.24)'; ctx.stroke();
  ctx.lineWidth = wScale * 2.3; ctx.strokeStyle = 'rgba(255, 62, 118, 0.34)'; ctx.stroke();

  // Pass 2: Luminous pure-white plasma sheath (normal blend for crisp SEED red-white contrast)
  ctx.globalCompositeOperation = 'source-over';
  traceCurve();
  ctx.lineWidth = wScale * 1.75; ctx.strokeStyle = '#ffffff'; ctx.stroke();

  // Crimson-red interlaced ribbons oscillating along the curved beam path
  const segs = Math.max(16, n * 3);
  const drawRibbon = (col, widthMul, freq, amp, shift) => {
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const p = ptAt(u);
      const env = 0.65 + 0.35 * Math.sin(u * Math.PI);
      const off = Math.sin(u * Math.PI * freq - phase * 6.5 + shift) * amp * wScale * env;
      const rx = p.x + p.nx * off, ry = p.y + p.ny * off;
      if (i === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
    }
    ctx.lineWidth = Math.max(1.0, wScale * widthMul);
    ctx.strokeStyle = col;
    ctx.stroke();
  };
  drawRibbon('#ff1424', 0.72, 3.4, 0.36, 0.0);
  drawRibbon('#ff4558', 0.44, 4.6, -0.38, 2.2);

  // Thin white highlight weaving over the crimson core
  ctx.beginPath();
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const p = ptAt(u);
    const off = Math.sin(u * Math.PI * 3.8 - phase * 6.5 + 1.1) * 0.30 * wScale;
    const rx = p.x + p.nx * off, ry = p.y + p.ny * off;
    if (i === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
  }
  ctx.lineWidth = Math.max(0.9, wScale * 0.32);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  // Pass 3: Subtle crackling lavender-white lightning arcs hugging the curve + muzzle/tip flares
  ctx.globalCompositeOperation = 'lighter';
  const tick = Math.floor(phase * 22);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      const p = ptAt(u);
      const jit = (Math.sin(i * 17.3 + tick * 4.1 + side * 2.7) * 0.55 + 0.5) * wScale * 1.15 * side;
      const ax = p.x + p.nx * jit, ay = p.y + p.ny * jit;
      if (i === 0) ctx.moveTo(ax, ay); else ctx.lineTo(ax, ay);
    }
    ctx.lineWidth = Math.max(0.9, wScale * 0.22);
    ctx.strokeStyle = 'rgba(218, 152, 255, 0.80)';
    ctx.stroke();
    ctx.lineWidth = Math.max(0.55, wScale * 0.10);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }

  const tail = ptsScr[0], head = ptsScr[n - 1];
  ctx.fillStyle = 'rgba(255, 55, 95, 0.48)';
  ctx.beginPath(); ctx.arc(tail.x, tail.y, wScale * 2.3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(head.x, head.y, wScale * 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(tail.x, tail.y, wScale * 1.0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(head.x, head.y, wScale * 1.08, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Iconic Gundam SEED heavy plasma cannon: white sheath interlaced with vivid crimson-red bands & crackling lavender lightning arcs!
function drawSeedRedWhiteCannonBeam(ctx, tail, head, wScale, phase, alpha = 1) {
  const dx = head.x - tail.x;
  const dy = head.y - tail.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ux = dx / len, uy = dy / len;
  const nx = -uy, ny = ux;
  const halfTail = wScale * 0.68;
  const halfHead = wScale * 1.05;
  const segs = 12;
  const pt = (u, side) => {
    const hw = halfTail + (halfHead - halfTail) * u;
    return [tail.x + dx * u + nx * hw * side, tail.y + dy * u + ny * hw * side];
  };

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Pass 1: Wide outer rose-violet plasma halo (additive, flat butt cutoff at tail!)
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(tail.x, tail.y);
  ctx.lineTo(head.x, head.y);
  ctx.lineWidth = wScale * 3.5;
  ctx.strokeStyle = 'rgba(225, 42, 138, 0.22)';
  ctx.stroke();
  ctx.lineWidth = wScale * 2.3;
  ctx.strokeStyle = 'rgba(255, 62, 118, 0.34)';
  ctx.stroke();

  // Pass 2: Normal blending so crimson-red clearly interlaces over pure white (flat cut tail column!)
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(tail.x, tail.y);
  ctx.lineTo(head.x, head.y);
  ctx.lineWidth = wScale * 1.75;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i <= segs; i++) {
    const [px, py] = pt(i / segs, -1);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  for (let i = segs; i >= 0; i--) {
    const [px, py] = pt(i / segs, 1);
    ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Flowing crimson-red interlaced ribbons alternating across the white sheath
  const drawRibbon = (col, widthMul, freq, amp, shift) => {
    ctx.beginPath();
    for (let i = 0; i <= segs * 2; i++) {
      const u = i / (segs * 2);
      const wave = Math.sin(u * Math.PI * freq - phase * 6.5 + shift) * amp;
      const taper = 0.72 + 0.28 * Math.sin(u * Math.PI);
      const hw = (halfTail + (halfHead - halfTail) * u) * widthMul * taper;
      const cx = tail.x + dx * u + nx * wave * (halfTail + (halfHead - halfTail) * u);
      const cy = tail.y + dy * u + ny * wave * (halfTail + (halfHead - halfTail) * u);
      const rx = cx + nx * hw, ry = cy + ny * hw;
      if (i === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
    }
    for (let i = segs * 2; i >= 0; i--) {
      const u = i / (segs * 2);
      const wave = Math.sin(u * Math.PI * freq - phase * 6.5 + shift) * amp;
      const taper = 0.72 + 0.28 * Math.sin(u * Math.PI);
      const hw = (halfTail + (halfHead - halfTail) * u) * widthMul * taper;
      const cx = tail.x + dx * u + nx * wave * (halfTail + (halfHead - halfTail) * u);
      const cy = tail.y + dy * u + ny * wave * (halfTail + (halfHead - halfTail) * u);
      ctx.lineTo(cx - nx * hw, cy - ny * hw);
    }
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
  };
  drawRibbon('#ee0e20', 0.56, 3.2, 0.42, 0.0);
  drawRibbon('#ff2634', 0.36, 4.4, -0.44, 2.2);

  // Thin white highlight weaving over parts of the red core for unmistakable red-white interleaving
  ctx.beginPath();
  for (let i = 0; i <= segs * 2; i++) {
    const u = i / (segs * 2);
    const wave = Math.sin(u * Math.PI * 3.8 - phase * 6.5 + 1.1) * 0.38;
    const [px, py] = pt(u, wave);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.lineWidth = Math.max(1.0, wScale * 0.34);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  // Pass 3: Crackling lavender-pink & white electric arcs + muzzle/head flares (additive)
  ctx.globalCompositeOperation = 'lighter';
  const tick = Math.floor(phase * 22);
  for (const side of [-1, 1]) {
    const arcPts = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const h = Math.sin((tick * 13.7 + i * 7.3 + side * 5.1) * 1.9);
      const edge = side * (1.05 + 0.50 * Math.abs(h)) * (i === 0 || i === 8 ? 0.55 : 1.0);
      arcPts.push([
        tail.x + dx * u + nx * wScale * edge,
        tail.y + dy * u + ny * wScale * edge,
      ]);
    }
    ctx.beginPath();
    for (let i = 0; i < arcPts.length; i++) {
      if (i === 0) ctx.moveTo(arcPts[i][0], arcPts[i][1]);
      else ctx.lineTo(arcPts[i][0], arcPts[i][1]);
    }
    ctx.lineWidth = Math.max(1.0, wScale * 0.24);
    ctx.strokeStyle = 'rgba(218, 152, 255, 0.82)';
    ctx.stroke();
    ctx.lineWidth = Math.max(0.6, wScale * 0.11);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }

  // Piercing conical lance tip + subtle shockwave distortion rings for SEED high-output cannons
  const tipX = head.x + ux * (wScale * 4.4);
  const tipY = head.y + uy * (wScale * 4.4);
  for (const [hw, col] of [[wScale * 1.55, 'rgba(255,55,95,0.45)'], [wScale * 0.92, '#ffffff'], [wScale * 0.48, '#ff2634']]) {
    ctx.beginPath();
    ctx.moveTo(head.x + nx * hw, head.y + ny * hw);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(head.x - nx * hw, head.y - ny * hw);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
  }
  drawBeamShockRings(ctx, head, ux, uy, wScale, '255,190,225', alpha);

  // Subtle muzzle flare only while actively firing (clean flat cutoff on fade)
  if (alpha > 0.78) {
    ctx.fillStyle = 'rgba(255, 55, 95, 0.42)';
    ctx.beginPath(); ctx.arc(tail.x, tail.y, wScale * 1.65, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(tail.x, tail.y, wScale * 0.65, 0, Math.PI * 2); ctx.fill();
  }

  ctx.restore();
}

function drawRushBreakthrough(ctx, frame, x, y, z, yaw, power = 1) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const px = -sin, py = cos;
  const cx = x, cy = y, cz = z + 11;
  const zm = frame.zoom;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Soft translucent airflow core wake streaming behind the nose
  const wakeFront = worldToScreen(cx + cos * 16, cy + sin * 16, cz, frame.camX, frame.camY, zm);
  const wakeBack = worldToScreen(cx - cos * 38, cy - sin * 38, cz, frame.camX, frame.camY, zm);
  const wakeGrad = ctx.createLinearGradient(wakeFront.x, wakeFront.y, wakeBack.x, wakeBack.y);
  wakeGrad.addColorStop(0, `rgba(255,255,255,${(0.32 * power).toFixed(3)})`);
  wakeGrad.addColorStop(0.38, `rgba(205,238,255,${(0.20 * power).toFixed(3)})`);
  wakeGrad.addColorStop(1, 'rgba(180,225,255,0)');
  ctx.strokeStyle = wakeGrad;
  ctx.lineWidth = Math.max(8, zm * 11.5);
  ctx.beginPath();
  ctx.moveTo(wakeFront.x, wakeFront.y);
  ctx.lineTo(wakeBack.x, wakeBack.y);
  ctx.stroke();

  // 2. Soft ground-level impact mist puffs under front & rear sonic-boom rings
  for (const [dOff, radMul, aMul] of [[12, 13, 0.22], [-10, 17, 0.16], [-30, 20, 0.12]]) {
    const gp = worldToScreen(cx + cos * dOff, cy + sin * dOff, z + 3, frame.camX, frame.camY, zm);
    const gr = radMul * zm;
    const mg = ctx.createRadialGradient(gp.x, gp.y, gr * 0.1, gp.x, gp.y, gr);
    mg.addColorStop(0, `rgba(235,248,255,${(aMul * power).toFixed(3)})`);
    mg.addColorStop(0.55, `rgba(200,230,255,${(aMul * 0.45 * power).toFixed(3)})`);
    mg.addColorStop(1, 'rgba(190,225,255,0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(gp.x, gp.y, gr, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. 3 soft 3D perpendicular Mach / sonic-boom rings sliding front -> rear
  const segs = 24;
  for (let ri = 0; ri < 3; ri++) {
    const u = (state.time * 3.8 + ri / 3) % 1;
    const distAlong = lerp(16, -34, u);
    const ringR = lerp(10.5, 22.5, u);
    const ringAlpha = Math.sin(u * Math.PI) * (0.95 - u * 0.35) * power;
    if (ringAlpha < 0.03) continue;

    ctx.beginPath();
    for (let si = 0; si <= segs; si++) {
      const th = (si / segs) * Math.PI * 2;
      const rc = Math.cos(th) * ringR;
      const rs = Math.sin(th) * ringR * 0.88;
      const pt = worldToScreen(
        cx + cos * distAlong + px * rc,
        cy + sin * distAlong + py * rc,
        cz + rs,
        frame.camX, frame.camY, zm
      );
      if (si === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();

    // Outer soft blue-white mist halo
    ctx.strokeStyle = `rgba(205,238,255,${(ringAlpha * 0.24).toFixed(3)})`;
    ctx.lineWidth = Math.max(4.5, zm * 5.6);
    ctx.stroke();
    // Medium soft white veil
    ctx.strokeStyle = `rgba(255,255,255,${(ringAlpha * 0.40).toFixed(3)})`;
    ctx.lineWidth = Math.max(2.0, zm * 2.5);
    ctx.stroke();
    // Thin crisp inner white rim
    ctx.strokeStyle = `rgba(255,255,255,${(ringAlpha * 0.72).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.8, zm * 1.0);
    ctx.stroke();
  }

  // 4. Subtle blurred faint white dynamic speed lines wrapping the rush corridor
  const lineCount = 11;
  for (let li = 0; li < lineCount; li++) {
    const phase = (state.time * (4.6 + (li % 3) * 0.9) + li * 0.37) % 1;
    const th = (li / lineCount) * Math.PI * 2 + 0.25;
    const rad = 11.5 + (li % 3) * 5.2;
    const latX = px * Math.cos(th) * rad;
    const latY = py * Math.cos(th) * rad;
    const latZ = Math.sin(th) * rad * 0.75;
    const headDist = lerp(18, -14, phase);
    const tailDist = headDist - (20 + (li % 4) * 7);
    const p0 = worldToScreen(cx + cos * headDist + latX, cy + sin * headDist + latY, cz + latZ, frame.camX, frame.camY, zm);
    const p1 = worldToScreen(cx + cos * tailDist + latX, cy + sin * tailDist + latY, cz + latZ, frame.camX, frame.camY, zm);
    const lAlpha = Math.sin(phase * Math.PI) * (0.16 + (li % 3) * 0.08) * power;
    if (lAlpha < 0.02) continue;
    const lg = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.45, `rgba(255,255,255,${lAlpha.toFixed(3)})`);
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = lg;
    ctx.lineWidth = Math.max(0.7, zm * (0.75 + (li % 3) * 0.35));
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }

  ctx.restore();
}

// Stargazer Gundam Voiture Lumiere — intersecting 3D emerald-green holographic energy rings!
function drawStargazerRings(ctx, frame, x, y, z, yaw, time, power = 1, mode = 'rush') {
  const zm = frame.zoom;
  const cx = x, cy = y, cz = z + 15;
  const isMelee = mode === 'melee';
  const rings = isMelee
    ? [
        { r: 27, tiltX: 0.65, tiltY: 0.35, spin: time * 8.5 + yaw },
        { r: 22, tiltX: -0.58, tiltY: 0.72, spin: -time * 9.8 + yaw + 1.4 },
      ]
    : [
        { r: 32, tiltX: 0.72, tiltY: 0.25, spin: time * 4.2 + yaw },
        { r: 29, tiltX: -0.68, tiltY: 0.55, spin: -time * 4.8 + yaw + 1.1 },
        { r: 34, tiltX: 0.18, tiltY: -0.78, spin: time * 3.6 + yaw + 2.2 },
        { r: 26, tiltX: -0.22, tiltY: -0.35, spin: -time * 5.2 + yaw + 0.7 },
      ];
  const segs = 30;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = clamp(power, 0, 1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const cScr = worldToScreen(cx, cy, cz, frame.camX, frame.camY, zm);
  const hR = (isMelee ? 22 : 30) * zm;
  const hg = ctx.createRadialGradient(cScr.x, cScr.y, hR * 0.1, cScr.x, cScr.y, hR);
  hg.addColorStop(0, `rgba(180,255,210,${(isMelee ? 0.18 : 0.26).toFixed(3)})`);
  hg.addColorStop(0.55, `rgba(38,255,120,${(isMelee ? 0.10 : 0.14).toFixed(3)})`);
  hg.addColorStop(1, 'rgba(20,255,110,0)');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.arc(cScr.x, cScr.y, hR, 0, Math.PI * 2);
  ctx.fill();

  for (const rg of rings) {
    const cxR = Math.cos(rg.tiltX), sxR = Math.sin(rg.tiltX);
    const cyR = Math.cos(rg.tiltY), syR = Math.sin(rg.tiltY);
    const czR = Math.cos(rg.spin), szR = Math.sin(rg.spin);
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * Math.PI * 2;
      const px = Math.cos(th) * rg.r;
      const py = Math.sin(th) * rg.r;
      const pz = 0;
      const y1 = py * cxR - pz * sxR, z1 = py * sxR + pz * cxR;
      const x2 = px * cyR + z1 * syR, z2 = -px * syR + z1 * cyR;
      const x3 = x2 * czR - y1 * szR, y3 = x2 * szR + y1 * czR;
      const sp = worldToScreen(cx + x3, cy + y3, cz + z2 * 0.85, frame.camX, frame.camY, zm);
      if (i === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(24, 255, 118, 0.26)';
    ctx.lineWidth = Math.max(4.8, zm * 5.2);
    ctx.stroke();
    ctx.strokeStyle = '#28ff78';
    ctx.lineWidth = Math.max(2.0, zm * 2.2);
    ctx.stroke();
    ctx.strokeStyle = '#eafff2';
    ctx.lineWidth = Math.max(0.8, zm * 0.9);
    ctx.stroke();
  }
  ctx.restore();
}

// Draw the intro in CSS pixels, before the combat HUD applies its own scale.
function drawIntruderIntro(ctx, frame, fi) {
  const sxScale = viewCssW / LOGICAL_W;
  const syScale = viewCssH / LOGICAL_H;
  const tImpact = fi.durLock + fi.durDescend;
  const tEnd = tImpact + fi.durHold;
  const enter = clamp(fi.t / 0.22, 0, 1);
  const exit = clamp((tEnd - fi.t) / 0.28, 0, 1);
  const barAmt = Math.min(enter, exit);
  const barH = Math.round(Math.max(30, 44 * uiScale, safeInsetTop + 25) * barAmt);

  if (fi.t < tImpact + 0.35) {
    const lp = worldToScreen(fi.landX, fi.landY, fi.landZ, frame.camX, frame.camY, frame.zoom);
    const lx = lp.x * sxScale, ly = lp.y * syScale;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (fi.t < tImpact) {
      const pulse = 0.55 + 0.45 * Math.sin(fi.t * 28);
      const rx = (28 + (fi.t < fi.durLock ? (1 - fi.t / fi.durLock) * 44 : 4)) * frame.zoom * sxScale;
      const ry = rx * SIN_E;
      ctx.strokeStyle = fi.isJustice
        ? `rgba(255, 118, 168, ${(0.85 * pulse).toFixed(3)})`
        : `rgba(110, 232, 255, ${(0.85 * pulse).toFixed(3)})`;
      ctx.lineWidth = Math.max(2, 2.8 * uiScale);
      ctx.beginPath(); ctx.ellipse(lx, ly, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.65 * pulse).toFixed(3)})`;
      ctx.lineWidth = Math.max(1, 1.4 * uiScale);
      ctx.beginPath(); ctx.ellipse(lx, ly, rx * 0.55, ry * 0.55, 0, 0, Math.PI * 2); ctx.stroke();
      const beamW = (fi.t < fi.durLock ? 10 : 28) * uiScale * (0.85 + 0.15 * Math.sin(fi.t * 42));
      const grad = ctx.createLinearGradient(lx - beamW, 0, lx + beamW, 0);
      grad.addColorStop(0, fi.isJustice ? 'rgba(255, 72, 138, 0)' : 'rgba(52, 196, 255, 0)');
      grad.addColorStop(0.5, fi.t < fi.durLock
        ? (fi.isJustice ? 'rgba(255, 148, 190, 0.36)' : 'rgba(130, 238, 255, 0.36)')
        : (fi.isJustice ? 'rgba(255, 224, 238, 0.65)' : 'rgba(220, 250, 255, 0.65)'));
      grad.addColorStop(1, fi.isJustice ? 'rgba(255, 72, 138, 0)' : 'rgba(52, 196, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(lx - beamW, 0, beamW * 2, ly);
    } else {
      const flA = clamp(1 - (fi.t - tImpact) / 0.35, 0, 1);
      const rad = (75 + (fi.t - tImpact) * 380) * uiScale;
      const rg = ctx.createRadialGradient(lx, ly, 4, lx, ly, rad);
      rg.addColorStop(0, `rgba(255, 255, 255, ${(flA * 0.85).toFixed(3)})`);
      rg.addColorStop(0.4, fi.isJustice
        ? `rgba(255, 112, 166, ${(flA * 0.52).toFixed(3)})`
        : `rgba(92, 224, 255, ${(flA * 0.52).toFixed(3)})`);
      rg.addColorStop(1, fi.isJustice ? 'rgba(255, 68, 132, 0)' : 'rgba(52, 180, 255, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(lx, ly, rad, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  if (barH > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(4, 7, 12, 0.94)';
    ctx.fillRect(0, 0, viewCssW, barH);
    ctx.fillRect(0, viewCssH - barH, viewCssW, barH);
    ctx.fillStyle = fi.isJustice ? 'rgba(255, 120, 168, 0.72)' : 'rgba(110, 218, 255, 0.68)';
    ctx.fillRect(0, barH - 2, viewCssW, 2);
    ctx.fillRect(0, viewCssH - barH, viewCssW, 2);
    if (barAmt > 0.45 && barH >= safeInsetTop + 16) {
      ctx.globalAlpha = clamp((barAmt - 0.45) / 0.45, 0, 1);
      ctx.font = `900 ${Math.max(11, Math.round(16 * uiScale))}px Consolas, "Microsoft JhengHei", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = fi.isJustice ? '#ff9ec2' : '#9cd8ff';
      const dropLabel = fi.isJustice
        ? (fi.useMeteor
          ? '⚠ METEOR INTERCEPT // ZGMF-X09A 正義鋼彈（流星裝備） 降臨'
          : '⚠ METEOR INTERCEPT // ZGMF-X09A 正義鋼彈 降臨')
        : (fi.useMeteor
          ? '⚠ METEOR INTERCEPT // ZGMF-X10A 自由鋼彈（流星裝備） 降臨'
          : '⚠ METEOR INTERCEPT // ZGMF-X10A 自由鋼彈 降臨');
      const left = safeInsetLeft + Math.max(12, 18 * uiScale);
      const right = Math.max(safeInsetRight + 12, isTouchUiEnabled() ? 90 : 12);
      ctx.fillText(dropLabel, left, (barH + safeInsetTop) / 2, viewCssW - left - right);
    }
    ctx.restore();
  }
}

function drawHud(frame) {
  const ctx = hudCtx;
  cockpitCtx.setTransform(cockpitCanvas.width/cockpitWidth, 0, 0, cockpitCanvas.height/cockpitHeight, 0, 0);
  cockpitCtx.clearRect(0, 0, cockpitWidth, cockpitHeight);
  ctx.save();
  ctx.setTransform(viewDpr, 0, 0, viewDpr, 0, 0);
  ctx.clearRect(0, 0, viewCssW, viewCssH);
  if (state.mode === 'playing' && state.freedomIntro) {
    drawIntruderIntro(ctx, frame, state.freedomIntro);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.scale(viewCssW/LOGICAL_W,viewCssH/LOGICAL_H);
  if(state.mode==='playing') for(const p of projectiles){
    if(!p.beam)continue;
    const rifle=!!p.beam.range;
    const tailTime=p.beam.length/Math.hypot(p.vx,p.vy,p.vz);
    // Both ends follow the original shot path, independent of later muzzle motion.
    const headTime=p.stopped ? p.life-tailTime : p.age;
    const span=headTime-Math.max(0,p.age-tailTime);
    const at=t=>worldToScreen(p.x-p.vx*t,p.y-p.vy*t,p.z-p.vz*t,frame.camX,frame.camY,frame.zoom);
    const head=at(0),tail=at(span);
    if (p.beam.homingBeam && Array.isArray(p.beamPts) && p.beamPts.length >= 1) {
      const rem = Math.max(0, p.life - p.age);
      const fade = clamp(rem / 0.12, 0, 1);
      const wShrink = 0.30 + 0.70 * fade;
      const ptsScr = p.beamPts.map((pt) => worldToScreen(pt.x, pt.y, pt.z, frame.camX, frame.camY, frame.zoom));
      ptsScr.push(head);
      drawHomingBeamPolyline(ctx, ptsScr, frame.zoom * p.beam.width * wShrink, state.time * 2.2 + (p.seedPhase || 0), fade);
      continue;
    }
    if (p.beam.greenCannon) {
      const gTail = Number.isFinite(p.ox)
        ? worldToScreen(p.ox, p.oy, p.oz, frame.camX, frame.camY, frame.zoom)
        : tail;
      const rem = Math.max(0, p.life - p.age);
      const fade = clamp(rem / 0.10, 0, 1);
      const wShrink = 0.30 + 0.70 * fade;
      drawGreenCannonBeam(ctx, gTail, head, frame.zoom * p.beam.width * wShrink, fade, { piercingTip: true });
      continue;
    }
    if (p.beam.seedCannon) {
      const seedTail = Number.isFinite(p.ox)
        ? worldToScreen(p.ox, p.oy, p.oz, frame.camX, frame.camY, frame.zoom)
        : tail;
      const rem = Math.max(0, p.life - p.age);
      const fade = clamp(rem / 0.10, 0, 1);
      const wShrink = 0.28 + 0.72 * fade;
      drawSeedRedWhiteCannonBeam(ctx, seedTail, head, frame.zoom * p.beam.width * wShrink, state.time * 2.2 + (p.seedPhase || 0), fade);
      continue;
    }
    const bAlpha = rifle ? clamp((p.life - p.age) / 0.045, 0, 1) : 1;
    const bStyle = (p.beam.spray || (p.beam.length || 100) <= 65) ? 'capsule' : 'rifle';
    drawStyledGundamBeam(ctx, tail, head, frame.zoom * p.beam.width, p.beam.color, bStyle, bAlpha);
  }
  for(const draw of frame.voxelDraws)if(draw.trail)drawTrail(ctx,frame,draw.trail);
  if (state.mode === 'playing') {
    const au = getActiveUnit();
    if (mech.rushTimer > 0) {
      const pwr = Math.min(1, mech.rushTimer / 0.14);
      if (au.builtin3?.rushStyle === 'stargazer') drawStargazerRings(ctx, frame, mech.x, mech.y, mech.z, mech.aimYaw, state.time, pwr, 'rush');
      else drawRushBreakthrough(ctx, frame, mech.x, mech.y, mech.z, mech.aimYaw, pwr);
    }
    if (au.stargazerRings && mech.axeSwingTime > 0) {
      drawStargazerRings(ctx, frame, mech.x, mech.y, mech.z, mech.aimYaw, state.time, Math.min(1, mech.axeSwingTime / 0.12), 'melee');
    }
  } else if (state.mode === 'hangar' && !state.hangarRigMode && state.hangarAction === 'attack' && state.hangarAttackTimer > 0) {
    const hItemR = HANGAR_CATALOG[state.hangarIdx];
    const hMetaR = PLAYABLE_UNITS[hItemR?.id];
    if (state.hangarWeapon === 'special' && hMetaR?.builtin3?.weapon === 'rush') {
      const pwr = Math.min(1, state.hangarAttackTimer / 0.18);
      if (hMetaR.builtin3.rushStyle === 'stargazer') drawStargazerRings(ctx, frame, MAP_CX, MAP_CY, 0, state.hangarAngle, state.time, pwr, 'rush');
      else drawRushBreakthrough(ctx, frame, MAP_CX, MAP_CY, 0, state.hangarAngle, pwr);
    } else if (state.hangarWeapon === 'melee' && hMetaR?.stargazerRings) {
      drawStargazerRings(ctx, frame, MAP_CX, MAP_CY, 0, state.hangarAngle, state.time, Math.min(1, state.hangarAttackTimer / 0.14), 'melee');
    }
  }
  for(const w of activeWhips){
    if (!w.isAnchor) drawHeatRodWire(ctx,frame,w.originX,w.originY,w.originZ,w.tipX,w.tipY,w.tipZ,state.time,w.phase==='pull');
  }
  const hWhipItem = state.mode === 'hangar' ? HANGAR_CATALOG[state.hangarIdx] : null;
  const isHangarWhip = hWhipItem && !state.hangarRigMode && (
    (hWhipItem.id === 'gouf' && state.hangarWeapon === 'whip') ||
    (PLAYABLE_UNITS[hWhipItem.id]?.builtin3?.weapon === 'whip' && !PLAYABLE_UNITS[hWhipItem.id]?.builtin3?.anchor && state.hangarWeapon === 'special' && state.hangarAction === 'attack' && state.hangarAttackTimer > 0)
  );
  if (isHangarWhip) {
    const ang = state.hangarAngle;
    let ox = MAP_CX, oy = MAP_CY, oz = 24;
    if (hWhipItem.id === 'gouf' && heroModels.gouf?.inspection) {
      const m = pose('gouf', heroModels.gouf.inspection.bones, previewMotion('gouf', MAP_CX, MAP_CY, ang)).muzzle;
      if (m) [ox, oy, oz] = m;
    } else if (heroModels[hWhipItem.id]?.inspection) {
      const pmW = previewMotion(hWhipItem.id, MAP_CX, MAP_CY, ang);
      pmW.firePoseSlot = 3;
      const m = combatPose(heroModels, hWhipItem.id, pmW).muzzle;
      if (m) [ox, oy, oz] = m;
    }
    const ext = state.hangarAction === 'attack' ? (0.35 + 0.65 * Math.abs(Math.sin(state.time * 3.8))) : 1.0;
    const reach = 74 * ext;
    drawHeatRodWire(ctx, frame, ox, oy, oz, ox + Math.cos(ang) * reach, oy + Math.sin(ang) * reach, oz - 6, state.time, false);
  }
  if (state.mode === 'hangar' && HANGAR_CATALOG[state.hangarIdx]?.id === 'dom' && state.hangarWeapon === 'scatter' && state.hangarAction === 'attack' && !state.hangarRigMode) {
    const ang = state.hangarAngle;
    const tDemo = Math.max(0, state.time - state.hangarAttackStart);
    const pulse = 1.0 - (tDemo % 0.95) / 0.95; // crisp repeating burst over the 3s demo
    const alpha = Math.pow(clamp(pulse, 0, 1), 1.35);
    if (alpha > 0.04) {
      const ox = MAP_CX + Math.cos(ang) * 7;
      const oy = MAP_CY + Math.sin(ang) * 7;
      const oz = 24.5;
      const oScr = worldToScreen(ox, oy, oz, frame.camX, frame.camY, frame.zoom);
      // Scatter / Spread Beam: flared jagged flame-like fan + fuzzy wide front + escaping energy sparks!
      const coneLen = 84 * (0.55 + 0.45 * (1 - pulse));
      const halfCone = (65 * Math.PI) / 180; // 130° cone
      const steps = 16;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath();
      ctx.moveTo(oScr.x, oScr.y);
      for (let i = 0; i <= steps; i++) {
        const a = ang - halfCone + (halfCone * 2 * i) / steps;
        const jag = (i % 2 === 0 ? 1.07 : 0.87) + 0.06 * Math.sin(state.time * 26 + i * 2.1);
        const p = worldToScreen(ox + Math.cos(a) * coneLen * jag, oy + Math.sin(a) * coneLen * jag, oz - 2, frame.camX, frame.camY, frame.zoom);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      const fanGrad = ctx.createRadialGradient(oScr.x, oScr.y, 4, oScr.x, oScr.y, coneLen * frame.zoom * 1.15);
      fanGrad.addColorStop(0, `rgba(255, 255, 232, ${(alpha * 0.82).toFixed(3)})`);
      fanGrad.addColorStop(0.55, `rgba(255, 232, 128, ${(alpha * 0.50).toFixed(3)})`);
      fanGrad.addColorStop(1, 'rgba(255, 204, 72, 0)');
      ctx.fillStyle = fanGrad;
      ctx.fill();
      // Escaping stray energy sparks fanning out beyond the flared rim
      for (let sp = 0; sp < 14; sp++) {
        const sa = ang - halfCone * 1.08 + (halfCone * 2.16 * ((sp * 0.37 + state.time * 0.8) % 1));
        const sd = coneLen * (0.48 + 0.68 * ((sp * 0.53 + state.time * 2.3) % 1));
        const ptS = worldToScreen(ox + Math.cos(sa) * sd, oy + Math.sin(sa) * sd, oz - 2 + Math.sin(sp * 3.1) * 4, frame.camX, frame.camY, frame.zoom);
        ctx.fillStyle = `rgba(255, 248, 198, ${(alpha * 0.85).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(ptS.x, ptS.y, Math.max(1.2, 2.2 * frame.zoom * 0.55), 0, Math.PI * 2); ctx.fill();
      }
      // Bright chest emitter starburst
      const coreR = (8 + 14 * alpha) * (state.zoom / 2.2);
      const grad = ctx.createRadialGradient(oScr.x, oScr.y, 1, oScr.x, oScr.y, coreR);
      grad.addColorStop(0, `rgba(255, 255, 255, ${(alpha * 0.98).toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(255, 232, 118, ${(alpha * 0.82).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 210, 80, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(oScr.x, oScr.y, coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  // Hangar Live Firing Beams — sleek consistent thickness (E.F.S.F. = Pink, ZEON = Green) & zero per-frame gradient churn!
  if (state.mode === 'hangar' && hangarShots.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < hangarShots.length; i++) {
      const s = hangarShots[i];
      if (s.kind !== 'beam') continue;
      const spd = Math.hypot(s.vx, s.vy, s.vz) || 1;
      const tailSpan = Math.min(s.age, s.length / spd);
      const head = worldToScreen(s.x, s.y, s.z, frame.camX, frame.camY, frame.zoom);
      const tail = worldToScreen(s.x - s.vx * tailSpan, s.y - s.vy * tailSpan, s.z - s.vz * tailSpan, frame.camX, frame.camY, frame.zoom);
      const alpha = clamp((s.life - s.age) / 0.08, 0, 1);
      if (s.homingBeam && Array.isArray(s.beamPts) && s.beamPts.length >= 1) {
        const rem = Math.max(0, s.life - s.age);
        const fade = clamp(rem / 0.12, 0, 1);
        const wShrink = 0.30 + 0.70 * fade;
        const ptsScr = s.beamPts.map((pt) => worldToScreen(pt.x, pt.y, pt.z, frame.camX, frame.camY, frame.zoom));
        ptsScr.push(head);
        drawHomingBeamPolyline(ctx, ptsScr, frame.zoom * (s.width || 2.15) * wShrink, state.time * 2.2 + (s.seedPhase || 0), fade);
        continue;
      }
      if (s.greenCannon) {
        const gTail = Number.isFinite(s.ox)
          ? worldToScreen(s.ox, s.oy, s.oz, frame.camX, frame.camY, frame.zoom)
          : tail;
        const rem = Math.max(0, s.life - s.age);
        const fade = clamp(rem / 0.10, 0, 1);
        const wShrink = 0.30 + 0.70 * fade;
        drawGreenCannonBeam(ctx, gTail, head, frame.zoom * (s.width || 1.72) * wShrink, fade, { piercingTip: true });
        continue;
      }
      if (s.seedCannon) {
        const seedTail = Number.isFinite(s.ox)
          ? worldToScreen(s.ox, s.oy, s.oz, frame.camX, frame.camY, frame.zoom)
          : tail;
        const rem = Math.max(0, s.life - s.age);
        const fade = clamp(rem / 0.10, 0, 1);
        const wShrink = 0.28 + 0.72 * fade;
        drawSeedRedWhiteCannonBeam(ctx, seedTail, head, frame.zoom * (s.width || 2.3) * wShrink, state.time * 2.2 + (s.seedPhase || 0), fade);
        continue;
      }
      const hCol = s.isZeonBeam ? [0.22, 1.0, 0.52] : (s.colIn === '#38ff84' ? [0.22, 1.0, 0.52] : [1.0, 0.24, 0.62]);
      const hStyle = (s.length || 78) <= 65 ? 'capsule' : 'rifle';
      drawStyledGundamBeam(ctx, tail, head, frame.zoom * (s.width || 1.0), hCol, hStyle, alpha);
    }
    ctx.restore();
  }
  // ALL 5 SEED WARSHIPS: Continuous Live Weapon Beams in Hangar Showcase (Green / SEED Red-White / Yellow)
  if (state.mode === 'hangar' && state.hangarAction === 'attack' && state.hangarAttackTimer > 0) {
    const hItem = HANGAR_CATALOG[state.hangarIdx];
    if (hItem?.isShip) {
      const sRig = getSeedShipHangarRig(hItem.id);
      const power = sRig.beamPower;
      if (power > 0.02) {
        const w = state.hangarWeapon;
        const ang = state.hangarAngle;
        const rotH = buildRot3(ang - Math.PI * 0.5);
        const sc = hItem.hangarScale || 0.62;
        const hx = MAP_CX, hy = MAP_CY, hz = 10 + Math.sin(state.time * 2.0) * 1.8;
        const toW = (lx, ly, lz) => {
          const v = transformVec3(rotH, lx * sc, ly * sc, lz * sc);
          return [hx + v.x, hy + v.y, hz + v.z];
        };
        const shots = []; // { m: [x,y,z], color: 'green'|'seed'|'yellow', width }
        if (hItem.id === 'ship_archangel') {
          if (w === 'aa_gott' || w === 'aa_all') for (const x of [-15.88, -11.83, 11.83, 15.88]) shots.push({ m: [x, 12.73, 10.11], color: 'green', w: 1.5 });
          if (w === 'aa_loh'  || w === 'aa_all') for (const s of [-1, 1]) shots.push({ m: [s * 14.05, 53.30, -9.15], color: 'seed', w: 2.9 });
          if (w === 'aa_val'  || w === 'aa_all') for (const s of [-1, 1]) shots.push({ m: [s * 25.00, -10.49, -4.45], color: 'yellow', w: 1.3 });
        } else if (hItem.id === 'ship_eternal') {
          if (w === 'et_main'   || w === 'et_all') shots.push({ m: [0, 23.53, 14.90], color: 'green', w: 2.1 });
          if (w === 'et_meteor' || w === 'et_all') {
            for (const s of [-1, 1]) {
              for (const az of [2.3, -1.3]) shots.push({ m: [s * 15.2, 61.6, az], color: 'seed', w: 2.3 });
              for (const pz of [5.4, -4.4]) shots.push({ m: [s * 15.2, 57.6, pz], color: 'yellow', w: 1.25 });
            }
          }
        } else if (hItem.id === 'ship_nazca') {
          if (w === 'nz_main' || w === 'nz_all') for (const s of [-1, 1]) shots.push({ m: [s * 5.20, 50.8, -5.45], color: 'green', w: 2.6 });
          if (w === 'nz_sub'  || w === 'nz_all') for (const s of [-1, 1]) for (const ox of [-0.66, 0.66]) shots.push({ m: [s * 10.60 + ox, 9.6, 12.1], color: 'green', w: 1.3 });
        } else if (hItem.id === 'ship_agamemnon') {
          if (w === 'ag_main' || w === 'ag_all') for (const s of [-1, 1]) for (const ox of [-0.85, 0.85]) shots.push({ m: [s * 9.20 + ox, 20.9, 8.15], color: 'green', w: 1.5 });
        } else if (hItem.id === 'ship_nelson') {
          if (w === 'nl_main' || w === 'nl_all') for (const ox of [-0.82, 0.82]) {
            shots.push({ m: [ox, -1.2, 13.4], color: 'green', w: 1.7 });
            shots.push({ m: [ox, -4.8, -11.4], color: 'green', w: 1.6 });
          }
          if (w === 'nl_bow' || w === 'nl_all') {
            shots.push({ m: [0, 30.8, 9.4], color: 'green', w: 1.3 });
            for (const s of [-1, 1]) for (const fy of [-4.5, -10.1]) for (const ox of [-0.36, 0.36]) shots.push({ m: [s * 8.15 + ox, fy, 8.1], color: 'green', w: 0.85 });
          }
        }
        const beamLen = 175 * clamp((sRig.tDemo - 0.48) / 0.14, 0.25, 1.0);
        for (let bi = 0; bi < shots.length; bi++) {
          const sh = shots[bi];
          const [ox, oy, oz] = sh.m;
          const p0 = toW(ox, oy, oz);
          const p1 = toW(ox, oy + beamLen, oz);
          const a = worldToScreen(p0[0], p0[1], p0[2], frame.camX, frame.camY, frame.zoom);
          const b = worldToScreen(p1[0], p1[1], p1[2], frame.camX, frame.camY, frame.zoom);
          const wS = frame.zoom * sh.w * (0.35 + 0.65 * power);
          if (sh.color === 'seed') drawSeedRedWhiteCannonBeam(ctx, a, b, wS, state.time * 2.2 + bi, power);
          else if (sh.color === 'yellow') drawYellowRailgunBeam(ctx, a, b, wS, power);
          else drawGreenCannonBeam(ctx, a, b, wS, power);
        }
      }
    }
  }
  // Live Warship Mega-Beam Sweeps (Ground + Space! Supports green / seed red-white / yellow!)
  if (state.mode === 'playing' && spaceBeamSweeps.length > 0) {
    for (const sw of spaceBeamSweeps) {
      const a = worldToScreen(sw.x0, sw.y0, 18, frame.camX, frame.camY, frame.zoom);
      const b = worldToScreen(sw.x1, sw.y1, 18, frame.camX, frame.camY, frame.zoom);
      const bCol = sw.beamColor || 'green';
      ctx.save();
      if (sw.age < sw.warnDur) {
        const frac = sw.age / sw.warnDur;
        const flash = 0.45 + 0.55 * Math.abs(Math.sin(state.time * (8 + frac * 14)));
        const warnAlpha = sw.isFriendly ? 0.85 : 1.0;
        ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        ctx.lineWidth = sw.halfWidth * 1.20 * frame.zoom;
        ctx.strokeStyle = bCol === 'seed'
          ? `rgba(255, 48, 96, ${((0.10 + 0.12 * flash) * warnAlpha).toFixed(3)})`
          : (bCol === 'yellow'
            ? `rgba(255, 206, 56, ${((0.09 + 0.11 * flash) * warnAlpha).toFixed(3)})`
            : `rgba(48, 255, 128, ${((0.08 + 0.10 * flash) * warnAlpha).toFixed(3)})`);
        ctx.stroke();
        ctx.setLineDash([12, 8]);
        ctx.lineDashOffset = -state.time * 85;
        ctx.lineWidth = Math.max(1.5, frame.zoom * 1.5);
        ctx.strokeStyle = bCol === 'seed'
          ? `rgba(255, 130, 165, ${((0.50 + 0.35 * flash) * warnAlpha).toFixed(3)})`
          : (bCol === 'yellow'
            ? `rgba(255, 232, 118, ${((0.48 + 0.35 * flash) * warnAlpha).toFixed(3)})`
            : `rgba(98, 255, 158, ${((0.45 + 0.35 * flash) * warnAlpha).toFixed(3)})`);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const elapsedFire = sw.age - sw.warnDur;
        const fadeDur = sw.fadeDur || 0.55;
        const power = elapsedFire <= sw.fireDur
          ? clamp(elapsedFire / 0.08, 0.2, 1.0)
          : clamp(1 - (elapsedFire - sw.fireDur) / fadeDur, 0, 1);
        const wBase = sw.halfWidth * 0.55 * frame.zoom * (0.35 + 0.65 * power);
        if (bCol === 'seed') drawSeedRedWhiteCannonBeam(ctx, a, b, wBase, state.time * 2.4, power);
        else if (bCol === 'yellow') drawYellowRailgunBeam(ctx, a, b, wBase, power);
        else drawGreenCannonBeam(ctx, a, b, wBase, power);
      }
      ctx.restore();
    }
  }
  ctx.restore();

  if (state.mode !== 'playing') { ctx.restore(); return; }

  const fac = FACTIONS[state.faction];
  const unit = getActiveUnit();
  const sxScale = viewCssW / LOGICAL_W;
  const syScale = viewCssH / LOGICAL_H;

  // Render Global Hitstun / Paralysis / White Protection Overlays for Player & All Enemies
  if (!state.gameOver) drawStatusOverlay(ctx, frame, mech, sxScale, syScale, state.time, t);
  for (const en of destructibles) {
    if (en.isEnemy && en.hp > 0) drawStatusOverlay(ctx, frame, en, sxScale, syScale, state.time, t);
  }
  drawFloatingTexts(ctx, frame, floatingTexts, sxScale, syScale);
  if (!state.gameOver && (mech.stealthTimer || 0) > 0) {
    const stSp = worldToScreen(mech.x, mech.y, mech.z + 36, frame.camX, frame.camY, frame.zoom);
    const stTxt = `海市蜃樓 ${mech.stealthTimer.toFixed(1)}s · 攻+30% / 傷+30%`;
    ctx.save();
    ctx.font = '900 11px Consolas, "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(4, 10, 18, 0.85)';
    ctx.fillRect(stSp.x * sxScale - 96, stSp.y * syScale - 14, 192, 16);
    ctx.fillStyle = '#67e8f9';
    ctx.fillText(stTxt, stSp.x * sxScale, stSp.y * syScale - 2);
    ctx.restore();
  }
  if (!state.gameOver && mech.qbOverdriveTimer > 0) {
    const odSp = worldToScreen(mech.x, mech.y, mech.z - 4, frame.camX, frame.camY, frame.zoom);
    const odTxt = `OVERDRIVE ${mech.qbOverdriveTimer.toFixed(1)}s`;
    ctx.save();
    ctx.font = '900 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#06090d';
    ctx.fillText(odTxt, odSp.x * sxScale + 1, odSp.y * syScale + 15);
    ctx.fillStyle = '#ffd452';
    ctx.fillText(odTxt, odSp.x * sxScale, odSp.y * syScale + 14);
    ctx.restore();
  }

  // Melee Dash+Slash Effective Range Ring (shown whenever weapon [2] Melee is equipped!)
  let inMeleeRange = false;
  if (!state.paused && mech.weapon === 2 && !getActiveUnit().builtin2) {
    const dashReady = mech.meleeDashCooldown <= 0;
    const dashReach = dashReady ? (MELEE_DASH_MAX_DIST * mech.speedMult) : 0;
    const slashReach = 35 * mech.axeRangeMult + 18;
    const totalReach = dashReach + slashReach;

    const target = (state.lockedTarget && state.lockedTarget.hp > 0) ? state.lockedTarget : null;
    const aimX = target ? target.x : state.mouseGroundX;
    const aimY = target ? target.y : state.mouseGroundY;
    const effDist = Math.hypot(aimX - mech.x, aimY - mech.y) - (target ? target.radius : 0);
    inMeleeRange = effDist <= totalReach;

    // Ground-plane projected range ring around the player MS
    ctx.save();
    ctx.beginPath();
    const segs = 36;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const sp = worldToScreen(
        mech.x + Math.cos(a) * totalReach,
        mech.y + Math.sin(a) * totalReach,
        mech.z + 2,
        state.camX, state.camY, state.zoom
      );
      const rx = sp.x * sxScale, ry = sp.y * syScale;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.setLineDash([7, 6]);
    ctx.lineWidth = inMeleeRange ? 2.2 : 1.5;
    ctx.strokeStyle = inMeleeRange
      ? (dashReady ? 'rgba(255, 206, 86, 0.78)' : 'rgba(255, 168, 88, 0.60)')
      : 'rgba(130, 150, 170, 0.34)';
    ctx.stroke();
    ctx.restore();
  }

  // Missile Target Beacons
  for (const m of state.missileMarkers) {
    const gx = (m.targetRef && m.targetRef.hp > 0) ? m.targetRef.x : m.x;
    const gy = (m.targetRef && m.targetRef.hp > 0) ? m.targetRef.y : m.y;
    const gz = (m.targetRef && m.targetRef.hp > 0) ? (m.targetRef.z + m.targetRef.height * 0.45) : m.z;
    const sp = worldToScreen(gx, gy, gz, state.camX, state.camY, state.zoom);
    const px = Math.round(sp.x * sxScale), py = Math.round(sp.y * syScale);
    const r = Math.round(10 + (m.life / m.maxLife) * 8);
    ctx.strokeStyle = 'rgba(255, 178, 64, 0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px - r, py - r, r * 2, r * 2);
  }

  // Reticle (+50% enlarged on PC so enemies inside the ring auto-lock cleanly!)
  if (!state.paused) {
    const mx = Math.round(state.mouseScreenX * sxScale);
    const my = Math.round(state.mouseScreenY * syScale);
    const locked = !!state.lockedTarget;
    const boostRatio = mech.boost / mech.maxBoost;
    const misReady = 1.0 - clamp(mech.missileCooldown / Math.max(0.1, mech.missileMaxCd), 0, 1);
    const autoAimUi = isSemiAutoAimEnabled();
    const rScale = autoAimUi ? 1.0 : (3.0 * Math.max(0.75, rawViewScale));
    const ringR = Math.round(26 * rScale);
    const crossScale = autoAimUi ? 1.0 : (1.75 * Math.max(0.75, rawViewScale));

    const isMelee = mech.weapon === 2 && !getActiveUnit().builtin2;
    const meleeLit = isMelee && inMeleeRange;
    const meleeDim = isMelee && !inMeleeRange;

    // Subtle soft-lock capture boundary on PC so player clearly sees auto-aim coverage!
    if (!autoAimUi && !meleeDim) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(mx, my, ringR, 0, Math.PI * 2);
      ctx.setLineDash([4, 5]);
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = locked ? 'rgba(255, 92, 58, 0.55)' : 'rgba(242, 219, 166, 0.24)';
      ctx.stroke();
      ctx.restore();
    }

    ctx.lineWidth = autoAimUi ? 2 : 2.5;
    ctx.beginPath();
    ctx.arc(mx, my, ringR, Math.PI * 0.65, Math.PI * (0.65 + 0.7 * boostRatio));
    ctx.strokeStyle = meleeDim
      ? 'rgba(100, 118, 136, 0.35)'
      : (mech.overheated ? '#ff3d3d' : (mech.isHovering ? '#ffb74d' : '#72e6ff'));
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(mx, my, ringR, -Math.PI * 0.35, -Math.PI * 0.35 + Math.PI * 0.7 * misReady);
    ctx.strokeStyle = meleeDim
      ? 'rgba(100, 118, 136, 0.28)'
      : (misReady >= 1 ? '#f5b041' : 'rgba(245, 176, 65, 0.35)');
    ctx.stroke();

    if (meleeLit) {
      // Bright glowing melee-in-range reticle (fast dual-stroke glow instead of slow mobile shadowBlur!)
      ctx.save();
      const mr = Math.round(18 * rScale);
      ctx.strokeStyle = 'rgba(255, 190, 66, 0.35)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffe57f';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.stroke();
      const arm = Math.round(10 * crossScale), gap = Math.round(5 * crossScale);
      ctx.fillStyle = '#fff1a8';
      ctx.fillRect(mx - gap - arm, my - 1, arm, 3);
      ctx.fillRect(mx + gap, my - 1, arm, 3);
      ctx.fillRect(mx - 1, my - gap - arm, 3, arm);
      ctx.fillRect(mx - 1, my + gap, 3, arm);
      ctx.fillRect(mx - 2, my - 2, 4, 4);
      ctx.font = '700 11px Consolas, "Microsoft JhengHei", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffe680';
      ctx.fillText(t('hud.can_slash'), mx, my + ringR + 14);
      ctx.restore();
    } else if (meleeDim) {
      // Dimmed out-of-range melee reticle (cannot reach in one dash-slash)
      const arm = Math.round(7 * crossScale), gap = Math.round(5 * crossScale);
      ctx.fillStyle = 'rgba(124, 140, 158, 0.48)';
      ctx.fillRect(mx - gap - arm, my - 1, arm, 2);
      ctx.fillRect(mx + gap, my - 1, arm, 2);
      ctx.fillRect(mx - 1, my - gap - arm, 2, arm);
      ctx.fillRect(mx - 1, my + gap, 2, arm);
      ctx.fillRect(mx - 1, my - 1, 2, 2);
    } else {
      const arm = Math.round(9 * crossScale), gap = Math.round(5 * crossScale);
      ctx.fillStyle = locked ? '#ff5733' : '#f2dba6';
      ctx.fillRect(mx - gap - arm, my - 1, arm, 2);
      ctx.fillRect(mx + gap, my - 1, arm, 2);
      ctx.fillRect(mx - 1, my - gap - arm, 2, arm);
      ctx.fillRect(mx - 1, my + gap, 2, arm);
      ctx.fillRect(mx - 1, my - 1, 2, 2);
    }

    if (mech.reloadTimer > 0) {
      const rRatio = 1.0 - mech.reloadTimer / (BASE_RELOAD_DUR * mech.reloadMult);
      const ry = my + ringR + 6;
      ctx.fillStyle = '#090c10';
      ctx.fillRect(mx - 26, ry, 52, 8);
      ctx.fillStyle = '#f5b041';
      ctx.fillRect(mx - 25, ry + 1, Math.round(50 * rRatio), 6);
      ctx.font = '700 10px Consolas, monospace';
      ctx.fillStyle = '#ffe094';
      ctx.fillText('RELOAD', mx - 18, ry + 18);
    }
  }

  // Space Battle-Line Warship HP Bars & Respawn Countdowns
  if (isSpaceMap() && spaceFleet.length > 0) {
    for (const sh of spaceFleet) {
      const sp = worldToScreen(sh.hp > 0 ? sh.x : sh.homeX, sh.hp > 0 ? sh.y : sh.homeY, 54, state.camX, state.camY, state.zoom);
      const px = Math.round(sp.x * sxScale), py = Math.round(sp.y * syScale);
      if (px < -40 || px > viewCssW + 40 || py < 30 || py > viewCssH - 30) continue;
      const bw = sh.shipClass === 'flagship' ? 88 : 66;
      if (sh.hp > 0) {
        const hpR = clamp(sh.hp / sh.maxHp, 0, 1);
        ctx.fillStyle = 'rgba(9, 13, 18, 0.84)';
        ctx.fillRect(px - bw * 0.5, py - 14, bw, 8);
        ctx.fillStyle = sh.isFriendly ? '#38bdf8' : '#ff5733';
        ctx.fillRect(px - bw * 0.5 + 1, py - 13, Math.round((bw - 2) * hpR), 6);
        ctx.font = '700 10px Consolas, "Microsoft JhengHei", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = sh.isFriendly ? '#bae6fd' : '#fecdd3';
        ctx.fillText(sh.shipClass === 'flagship' ? '旗艦' : '巡洋艦', px, py - 17);
        ctx.textAlign = 'left';
      } else if (sh.respawnTimer > 0) {
        ctx.font = '700 10px Consolas, "Microsoft JhengHei", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = sh.isFriendly ? '#7dd3fc' : '#fda4af';
        ctx.fillText(`${sh.shipClass === 'flagship' ? '旗艦' : '巡洋艦'}增援 ${Math.ceil(sh.respawnTimer)}s`, px, py - 12);
        ctx.textAlign = 'left';
      }
    }
  }

  // Off-Screen Enemy Chevrons & Micro HP Bars
  for (const t of destructibles) {
    if (!t.isEnemy || t.hp <= 0) continue;
    const sp = worldToScreen(t.x, t.y, t.z + t.height * 0.5, state.camX, state.camY, state.zoom);
    const px = Math.round(sp.x * sxScale), py = Math.round(sp.y * syScale);
    if (px < 12 || px > viewCssW - 12 || py < 12 || py > viewCssH - 12) {
      const cx = viewCssW * 0.5, cy = viewCssH * 0.5;
      const ang = Math.atan2(py - cy, px - cx);
      const ex = clamp(cx + Math.cos(ang) * (viewCssW * 0.46), 24, viewCssW - 24);
      const ey = clamp(cy + Math.sin(ang) * (viewCssH * 0.44), 60, viewCssH - 76);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.fillStyle = t.isBoss ? '#ff2a55' : (t.isMs ? '#ff5430' : '#f2b144');
      const sz = t.isBoss ? 12 : 9;
      ctx.beginPath();
      ctx.moveTo(sz, 0); ctx.lineTo(-5, -6); ctx.lineTo(-3, 0); ctx.lineTo(-5, 6); ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (t.hp < t.maxHp && !t.isBoss) {
      const hpR = clamp(t.hp / t.maxHp, 0, 1);
      const oy = t.isMs ? 36 : 22;
      ctx.fillStyle = '#090c10';
      ctx.fillRect(px - 22, py - oy, 44, 7);
      ctx.fillStyle = '#ff5733';
      ctx.fillRect(px - 21, py - oy + 1, Math.round(42 * hpR), 5);
    }
  }

  // FCS Lock-On Frame
  let aimX = state.mouseScreenX * sxScale;
  let aimY = state.mouseScreenY * syScale;
  if (state.lockedTarget?.hp > 0) {
    const t = state.lockedTarget;
    const sp = worldToScreen(t.x, t.y, t.z + t.height * 0.5, state.camX, state.camY, state.zoom);
    const sx = Math.round(sp.x * sxScale), sy = Math.round(sp.y * syScale);
    const r = t.isBoss ? 30 : (t.isMs ? 26 : 20);
    aimX = sx;
    aimY = sy;
    ctx.fillStyle = t.isBoss ? '#ff2a55' : (t.isEnemy ? '#ff5430' : '#f2b84b');
    ctx.fillRect(sx - r, sy - r, 8, 2); ctx.fillRect(sx - r, sy - r, 2, 8);
    ctx.fillRect(sx + r - 8, sy - r, 8, 2); ctx.fillRect(sx + r - 2, sy - r, 2, 8);
    ctx.fillRect(sx - r, sy + r - 2, 8, 2); ctx.fillRect(sx - r, sy + r - 8, 2, 8);
    ctx.fillRect(sx + r - 8, sy + r - 2, 8, 2); ctx.fillRect(sx + r - 2, sy + r - 8, 2, 8);

    const hpR = clamp(t.hp / t.maxHp, 0, 1);
    ctx.fillStyle = '#090c10';
    ctx.fillRect(sx - 25, sy - r - 11, 50, 7);
    ctx.fillStyle = t.isEnemy ? '#ff5733' : '#f0b849';
    ctx.fillRect(sx - 24, sy - r - 10, Math.round(48 * hpR), 5);

    ctx.font = '700 11px Consolas, "Microsoft JhengHei", monospace';
    const tag = t.isBoss ? 'LOCK' : `LOCK // ${t.label}`;
    const tw = Math.ceil(ctx.measureText(tag).width) + 12;
    drawPixelBox(ctx, sx + r + 6, sy - 11, tw, 18, '#10161e', t.isEnemy ? '#ff5430' : '#f2b84b');
    ctx.fillStyle = t.isEnemy ? '#ff9c80' : '#ffe098';
    ctx.fillText(tag, sx + r + 12, sy + 2);
  }

  // Screen-Space V5 Steel-Gray Armored Cockpit HUD (1:1 WYSIWYG proportions across Phone -> 720p -> 1080p -> 4K!)
  const touchHudMode = isTouchUiEnabled();
  const cockpitScale = rawViewScale;
  const cw = viewCssW / cockpitScale;
  const ch = viewCssH / cockpitScale;
  const HUD_ALPHA = 0.95;
  ctx.save();
  ctx.scale(cockpitScale, cockpitScale);
  ctx.globalAlpha = HUD_ALPHA;

  // Touch mode already shows wave and kill counts in the bottom cockpit.
  let bossTop = 8;
  if (!touchHudMode) {
    const hw = 342;
    const hh = 25;
    const hx = Math.round(cw * 0.5 - hw * 0.5);
    drawArmorPlate(ctx, [[hx - 12, 0], [hx + hw + 12, 0], [hx + hw, hh], [hx, hh]], 0, hh, '#2b323b', '#1b2027', '#11151b', '#6a7886', 1.4);
    drawHudHazardStripes(ctx, hx - 52, 5, 34, 6, '#909ca8', 1);
    drawHudHazardStripes(ctx, hx + hw + 18, 5, 34, 6, '#909ca8', -1);
    drawHudLedSlit(ctx, hx + 14, hh - 2, 36, 1.8, '#b4c4d4');
    drawHudLedSlit(ctx, hx + hw - 50, hh - 2, 36, 1.8, '#b4c4d4');
    ctx.font = '900 11px Consolas, "Microsoft JhengHei", monospace';
    ctx.fillStyle = '#edf3f8';
    ctx.fillText(`WAVE ${state.wave}`, hx + 10, 17);
    ctx.fillStyle = '#e8c870';
    ctx.fillText(`${unit.tier} ${getDifficultyMult(state.wave).toFixed(1)}×`, hx + 72, 17);
    ctx.fillStyle = '#c4cfd9';
    ctx.fillText(t('hud.kills', { cur: state.waveKills, max: state.waveQuota }), hx + 134, 17);
    ctx.fillStyle = '#edf3f8';
    ctx.textAlign = 'right';
    ctx.fillText(t('hud.total', { total: state.totalKills }), hx + hw - 10, 17);
    ctx.textAlign = 'left';
    bossTop = hh + 6;
  }

  const locked = state.lockedTarget;
  if (locked?.isBoss && locked.hp > 0 && state.activeBosses.includes(locked)) {
    state.hudBoss = locked;
  } else if (!state.hudBoss || state.hudBoss.hp <= 0) {
    state.hudBoss = state.activeBosses[0] || null;
  }
  const activeShips = bossShipEvents.filter((s) => s.hp > 0 && !s.retreating);
  const warning = spaceBeamSweeps.some((sw) => sw.age < sw.warnDur);
  const banner = state.waveBannerTimer > 0 && state.countdownTimer <= 0;
  if (state.hudBoss || activeShips.length || warning || banner) {
    // Keep text legible on short screens even when the cockpit is scaled down.
    const compact = touchHudMode || viewCssW <= 920 || viewCssH <= 540;
    const scale = compact ? clamp(cockpitScale, 0.9, 1.1) : Math.max(1, cockpitScale);
    const margin = Math.max(safeInsetLeft, safeInsetRight, touchHudMode ? 90 : 12);
    const width = Math.max(220, (viewCssW - margin * 2) / scale);
    const top = Math.ceil(Math.max(safeInsetTop + 4, bossTop * cockpitScale) / scale);
    ctx.save();
    ctx.scale(scale / cockpitScale, scale / cockpitScale);
    ctx.translate((viewCssW / scale - width) / 2, 0);
    drawBossHud(ctx, {
      bosses: state.activeBosses, primary: state.hudBoss, ships: activeShips, compact, width, top,
      aimOffsetX: (aimX - viewCssW / 2) / scale, aimY: aimY / scale,
      banner: banner ? state.waveBannerText : '',
      warning: warning ? `${t('space.beam_warn')}  ·  ${t('space.ambac')}` : '',
      opacity: warning ? 0.75 + 0.25 * Math.abs(Math.sin(state.time * 12)) : clamp(state.waveBannerTimer / 0.6, 0, 1),
    });
    ctx.restore();
  }

  // White-Text Battle Start & 3-Second Countdown Overlay
  if (state.countdownTimer > 0 || state.goFlashTimer > 0) {
    ctx.save();
    const cx = Math.round(cw * 0.5);
    const cy = Math.round(ch * 0.42);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (state.countdownTimer > 0) {
      const sec = Math.ceil(state.countdownTimer);
      const frac = state.countdownTimer - Math.floor(state.countdownTimer);
      const pop = 1.0 + Math.pow(frac, 3) * 0.22;
      const cdTitle = t('hud.countdown');
      ctx.font = '900 32px "Microsoft JhengHei", Consolas, sans-serif';
      ctx.fillStyle = '#070a0f';
      ctx.fillText(cdTitle, cx + 3, cy - 36 + 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(cdTitle, cx, cy - 36);
      ctx.save();
      ctx.translate(cx, cy + 30);
      ctx.scale(pop, pop);
      ctx.font = '900 72px Consolas, "Microsoft JhengHei", monospace';
      ctx.fillStyle = '#070a0f';
      ctx.fillText(String(sec), 4, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(sec), 0, 0);
      ctx.restore();
    } else {
      const cdGo = t('hud.countdown_go');
      const a = clamp(state.goFlashTimer / 0.85, 0, 1);
      ctx.globalAlpha = a;
      ctx.font = '900 44px "Microsoft JhengHei", Consolas, sans-serif';
      ctx.fillStyle = '#070a0f';
      ctx.fillText(cdGo, cx + 3, cy + 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(cdGo, cx, cy);
    }
    ctx.restore();
  }

  // Touch buttons sit above the compact cockpit. Keep wave info in the bottom row.
  if (touchHudMode) {
    drawBattleCockpit(touchCoreWidth, null, [
      `WAVE ${state.wave}`,
      `${unit.tier} ${getDifficultyMult(state.wave).toFixed(1)}×`,
      t('hud.kills', {cur:state.waveKills, max:state.waveQuota}),
      t('hud.total', {total:state.totalKills}),
    ]);
    ctx.restore();
    updateTouchButtonsUi();
    ctx.restore();
    return;
  }

  // 5. Bottom-Center PC V5 High-Craftsmanship Gunmetal-Gray WEAPONS Console!
  let k1Tag, k2Tag, k3Tag, k4Tag;
  if (state.gamepadActive) {
    k1Tag = getGamepadBtnLabel(gpMap.fire1).split('/')[0].trim();
    k2Tag = getGamepadBtnLabel(gpMap.melee).split('/')[0].trim();
    k3Tag = getGamepadBtnLabel(gpMap.heavy).split('/')[0].trim();
    k4Tag = getGamepadBtnLabel(gpMap.sub).split('/')[0].trim();
  } else {
    const m = getActivePcBindMap();
    k1Tag = getInputCodeLabel(m.fire1);
    k2Tag = getInputCodeLabel(m.melee);
    k3Tag = getInputCodeLabel(m.heavy);
    k4Tag = getInputCodeLabel(m.sub);
  }

  // Slot 1: Primary Ranged
  const wl = getLocalizedWeaponLabel(unit);
  const act1 = mech.weapon === 1;
  const auto1 = state.autoFireMg;
  const reloading1 = mech.reloadTimer > 0;
  const lowAmmo1 = !reloading1 && mech.ammo <= mech.maxAmmo * 0.2;
  const slot1 = {
    id: k1Tag,
    name: wl.rifle,
    art: getWeaponArtKey(unit, 1, mech.specialWeapon),
    valMain: reloading1 ? `${mech.reloadTimer.toFixed(1)}s` : String(mech.ammo).padStart(2, '0'),
    valSub: reloading1 ? '' : `/ ${mech.maxAmmo}`,
    ratio: reloading1 ? (1.0 - mech.reloadTimer / (BASE_RELOAD_DUR * mech.reloadMult)) : (mech.ammo / Math.max(1, mech.maxAmmo)),
    badge: auto1 ? 'AUTO' : (reloading1 ? 'RLD' : 'READY'),
    active: act1,
    autoLit: auto1,
    warn: lowAmmo1,
  };

  // Slot 2: Melee OR Built-in Ranged Slot 2
  let slot2;
  if (unit.builtin2) {
    const b2 = unit.builtin2;
    const b2Ready = mech.w2Ammo > 0 && mech.w2ReloadTimer <= 0;
    const b2MaxCd = Math.max(2.2, b2.cd * mech.missileCdMult);
    const b2Ratio = b2Ready
      ? (mech.w2Ammo / Math.max(1, mech.w2MaxAmmo))
      : (1.0 - clamp(mech.w2ReloadTimer / b2MaxCd, 0, 1));
    slot2 = {
      id: k2Tag,
      name: b2.short,
      art: getWeaponArtKey(unit, 2, mech.specialWeapon),
      valMain: b2Ready ? String(mech.w2Ammo).padStart(2, '0') : `${mech.w2ReloadTimer.toFixed(1)}s`,
      valSub: b2Ready ? `/ ${String(mech.w2MaxAmmo).padStart(2, '0')}` : '',
      ratio: b2Ratio,
      microIcon: b2.weapon === 'missile' ? 'reticle' : 'blast',
      active: mech.weapon === 2 && b2Ready,
    };
  } else {
    const act2 = mech.weapon === 2 || mech.axeSwingTime > 0;
    const dashRatio = 1.0 - clamp(mech.meleeDashCooldown / 1.45, 0, 1);
    slot2 = {
      id: k2Tag,
      name: wl.melee.replace(/三連斬|三連擊/, ''),
      art: getWeaponArtKey(unit, 2, mech.specialWeapon),
      valMain: mech.axeSwingTime > 0 ? `${mech.axeComboStep + 1}/3` : `${Math.round(dashRatio * 100)}%`,
      valSub: '',
      ratio: dashRatio,
      microIcon: 'flame',
      active: act2,
    };
  }

  // Slot 3: Built-in Weapon 3 (3-weapon SD loadout)
  const act3 = mech.weapon === 3;
  const b3 = unit.builtin3;
  let slot3;
  if (b3?.weapon === 'whip') {
    const whipReady = mech.whipCooldown <= 0.01;
    const whipRatio = 1.0 - clamp(mech.whipCooldown / Math.max(0.1, mech.whipMaxCd), 0, 1);
    slot3 = {
      id: k3Tag,
      name: b3.short,
      art: getWeaponArtKey(unit, 3, mech.specialWeapon),
      valMain: whipReady ? '100%' : `${mech.whipCooldown.toFixed(1)}s`,
      valSub: '',
      ratio: whipRatio,
      badge: whipReady ? 'READY' : '',
      microIcon: whipReady ? '' : 'reticle',
      active: act3,
    };
  } else if (b3?.weapon === 'rush') {
    const rushReady = mech.rushCooldown <= 0.01;
    const rushRatio = 1.0 - clamp(mech.rushCooldown / Math.max(0.1, mech.rushMaxCd || 5.0), 0, 1);
    slot3 = {
      id: k3Tag,
      name: b3.short,
      art: getWeaponArtKey(unit, 3, mech.specialWeapon),
      valMain: rushReady ? 'READY' : `${mech.rushCooldown.toFixed(1)}s`,
      valSub: '',
      ratio: rushRatio,
      badge: rushReady ? 'READY' : '',
      microIcon: rushReady ? 'flame' : '',
      active: act3 || mech.rushTimer > 0,
    };
  } else if (b3?.weapon === 'funnel') {
    const fActive = mech.funnelActiveTimer > 0 || activeFunnels.length > 0;
    const fReady = !fActive && mech.funnelCooldown <= 0.01;
    const fRatio = fActive
      ? clamp(mech.funnelActiveTimer / Math.max(0.1, b3.duration || 10.0), 0, 1)
      : (1.0 - clamp(mech.funnelCooldown / Math.max(0.1, mech.funnelMaxCd || 12.0), 0, 1));
    slot3 = {
      id: k3Tag,
      name: b3.short,
      art: getWeaponArtKey(unit, 3, mech.specialWeapon),
      valMain: fActive ? `${mech.funnelActiveTimer.toFixed(1)}s` : (fReady ? 'READY' : `${mech.funnelCooldown.toFixed(1)}s`),
      valSub: '',
      ratio: fRatio,
      badge: fActive ? 'ON' : (fReady ? 'READY' : ''),
      microIcon: fActive ? 'reticle' : '',
      active: fActive || (act3 && fReady),
    };
  } else if (b3?.weapon === 'vulcan') {
    const vActive = mech.vulcanBurstTimer > 0.01;
    const vReady = !vActive && mech.twinBazReloadTimer <= 0.01;
    const vMaxCd = Math.max(2.0, (b3.cd || 3.5) * mech.missileCdMult);
    slot3 = {
      id: k3Tag,
      name: b3.short,
      art: getWeaponArtKey(unit, 3, mech.specialWeapon),
      valMain: vActive ? `${mech.vulcanBurstTimer.toFixed(1)}s` : (vReady ? 'AUTO' : `${mech.twinBazReloadTimer.toFixed(1)}s`),
      valSub: '',
      ratio: vActive
        ? clamp(mech.vulcanBurstTimer / Math.max(0.1, b3.duration || 2.8), 0, 1)
        : (vReady ? 1 : (1.0 - clamp(mech.twinBazReloadTimer / vMaxCd, 0, 1))),
      badge: vActive ? 'AUTO' : (vReady ? 'READY' : ''),
      microIcon: vActive ? '' : 'reticle',
      active: vActive || (act3 && vReady),
      autoLit: vActive,
    };
  } else if (b3) {
    const stActive = (b3.stealthDur || 0) > 0 && (mech.stealthTimer || 0) > 0.01;
    const bazReady = mech.specialAmmo > 0 && mech.twinBazReloadTimer <= 0;
    const bazMinCd = (b3.stealthDur || 0) > 0 ? (b3.stealthDur + 7.0) : 2.5;
    const bazMaxCd = Math.max(bazMinCd, b3.cd * mech.missileCdMult);
    const bazRatio = stActive
      ? clamp(mech.stealthTimer / Math.max(0.1, mech.stealthMaxDur || b3.stealthDur || 5.0), 0, 1)
      : (bazReady
        ? (mech.specialAmmo / Math.max(1, mech.specialMaxAmmo))
        : (1.0 - clamp(mech.twinBazReloadTimer / bazMaxCd, 0, 1)));
    slot3 = {
      id: k3Tag,
      name: b3.short,
      art: getWeaponArtKey(unit, 3, mech.specialWeapon),
      valMain: stActive ? `${mech.stealthTimer.toFixed(1)}s` : (bazReady ? (b3.twin ? `2×${mech.specialAmmo}` : String(mech.specialAmmo).padStart(2, '0')) : `${mech.twinBazReloadTimer.toFixed(1)}s`),
      valSub: stActive ? '' : (bazReady ? (b3.twin ? '' : `/ ${String(mech.specialMaxAmmo).padStart(2, '0')}`) : ''),
      ratio: bazRatio,
      badge: stActive ? 'STEALTH' : '',
      microIcon: b3.weapon === 'missile' ? 'reticle' : 'blast',
      active: stActive || (act3 && bazReady),
      autoLit: stActive,
    };
  } else {
    slot3 = {
      id: k3Tag, name: '—', art: 'asr', valMain: '—', valSub: '', ratio: 0, dim: true, active: false,
    };
  }

  // Slot 4: Built-in Weapon 4 ([Q]) OR blank placeholder slot for units without W4
  const b4 = unit.builtin4;
  let slot4;
  if (b4?.weapon === 'fatum') {
    const fAct = Boolean(activeFatum);
    const fRdy = !fAct && mech.fatumCooldown <= 0.01;
    const fRat = fAct
      ? clamp(mech.fatumActiveTimer / Math.max(0.1, b4.duration || 6.0), 0, 1)
      : (1.0 - clamp(mech.fatumCooldown / Math.max(0.1, mech.fatumMaxCd || 10.5), 0, 1));
    slot4 = {
      id: k4Tag,
      name: b4.short,
      art: getWeaponArtKey(unit, 4, null),
      valMain: fAct ? `${mech.fatumActiveTimer.toFixed(1)}s` : (fRdy ? 'READY' : `${mech.fatumCooldown.toFixed(1)}s`),
      valSub: '',
      ratio: fRat,
      active: fAct,
    };
  } else if (b4?.weapon === 'funnel') {
    const fAct = mech.funnelActiveTimer > 0 || activeFunnels.length > 0;
    const fRdy = !fAct && mech.funnelCooldown <= 0.01;
    const fRat = fAct
      ? clamp(mech.funnelActiveTimer / Math.max(0.1, b4.duration || 10.0), 0, 1)
      : (1.0 - clamp(mech.funnelCooldown / Math.max(0.1, mech.funnelMaxCd || 12.0), 0, 1));
    slot4 = {
      id: k4Tag,
      name: b4.short,
      art: getWeaponArtKey(unit, 4, null),
      valMain: fAct ? `${mech.funnelActiveTimer.toFixed(1)}s` : (fRdy ? 'READY' : `${mech.funnelCooldown.toFixed(1)}s`),
      valSub: '',
      ratio: fRat,
      active: fAct,
    };
  } else if (b4) {
    const r4 = mech.w4Ammo > 0 && mech.w4ReloadTimer <= 0;
    const cd4 = Math.max(2.5, (b4.cd || 6.8) * mech.missileCdMult);
    slot4 = {
      id: k4Tag,
      name: b4.short,
      art: getWeaponArtKey(unit, 4, null),
      valMain: r4 ? (b4.twin ? `2×${mech.w4Ammo}` : String(mech.w4Ammo).padStart(2, '0')) : `${mech.w4ReloadTimer.toFixed(1)}s`,
      valSub: '',
      ratio: r4 ? (mech.w4Ammo / Math.max(1, mech.w4MaxAmmo)) : (1.0 - clamp(mech.w4ReloadTimer / cd4, 0, 1)),
      active: mech.shoot4AnimTimer > 0,
    };
  } else {
    slot4 = {
      id: k4Tag,
      name: '',
      art: null,
      valMain: '',
      valSub: '',
      ratio: 0,
      active: false,
      dim: true,
      empty: true,
    };
  }

  drawBattleCockpit(desktopCoreWidth, [slot1, slot2, slot3, slot4]);

  ctx.restore();
  updateTouchButtonsUi();
  ctx.restore();
}

// ======================== MAIN LOOP ========================
let lastTime = performance.now();
let fpsFrames = 0;
let fpsAccum = 0;

document.addEventListener('visibilitychange', () => {
  sfx.setBackgroundHidden(document.hidden);
  if (!document.hidden) lastTime = performance.now();
});

// ======================== NATIVE GAMEPAD CONTROLLER (RAZER EDGE / XBOX / PS / SWITCH) ========================
// Customizable button map (Razer Edge default: L2=Sub, R2=Heavy/W3, L1=Auto-Fire, R1=Reload, X=W1, Y=Melee, A=Jump, B=Dash)
function isSemiAutoAimEnabled() {
  return isTouchUiEnabled() || state.gamepadActive || state.aimMode === 'semi';
}

function isPcManualMode() {
  return !isTouchUiEnabled() && state.aimMode === 'manual';
}

function getActivePcBindMap() {
  return isPcManualMode() ? kmMap : kbMap;
}

function isInputCodeHeld(code) {
  if (!code) return false;
  if (code.startsWith('Mouse')) return state.mouseButtonsDown.has(code);
  return state.keys.has(code);
}

function dispatchPcBoundInput(code, map) {
  if (!code || !map || state.freedomIntro) return;
  if (code === map.fire1) {
    state.quickReturnWeapon = null;
    state.quickReturnTimer = 0;
    mech.weapon = 1;
    if (getActiveUnit().beam && mech.hitstunTimer <= 0 && mech.paralysisTimer <= 0) state.beamClick = true;
  } else if (code === map.melee) {
    state.lastSkill23Time = state.time;
    if (mech.hitstunTimer <= 0 && mech.paralysisTimer <= 0) {
      const b2 = getActiveUnit().builtin2;
      if (b2 && (mech.w2Ammo <= 0 || mech.w2ReloadTimer > 0)) {
        state.waveBannerTimer = 1.1;
        state.waveBannerText = `${b2.short} CD ${mech.w2ReloadTimer.toFixed(1)}s`;
      } else {
        if (mech.weapon !== 2) state.quickReturnWeapon = 1;
        mech.weapon = 2;
        triggerMeleeCombo();
        state.quickReturnTimer = 0.52;
      }
    }
  } else if (code === map.sub) {
    const u = getActiveUnit();
    if (u.builtin4) {
      fireWeapon4();
    } else if (!u.noSubWeapon && mech.hitstunTimer <= 0 && mech.paralysisTimer <= 0) {
      if (u.vulcan || u.tripleGunSub) triggerAutoSubBurst();
      else if (u.scatterBeamSub) fireScatteringBeam();
      else if (u.sturmFaustSub) fireSturmFaust();
      else fireMissilePods();
    }
  } else if (code === map.heavy || (map === kmMap && code === 'KeyE' && !Object.values(map).includes('KeyE'))) {
    state.lastSkill23Time = state.time;
    if (mech.hitstunTimer <= 0 && mech.paralysisTimer <= 0) {
      const unit = getActiveUnit();
      if (unit.builtin3?.weapon === 'whip') {
        firePlayerHeatRod();
      } else if (unit.builtin3?.weapon === 'rush') {
        fireBeamFangRush();
      } else if (unit.builtin3?.weapon === 'funnel') {
        fireFunnelSystem();
      } else if (unit.builtin3?.weapon === 'vulcan') {
        if (mech.vulcanBurstTimer <= 0 && mech.twinBazReloadTimer <= 0) {
          fireSpecialWeapon();
        } else if (mech.vulcanBurstTimer <= 0) {
          state.waveBannerTimer = 1.1;
          state.waveBannerText = `${unit.builtin3.short} CD ${mech.twinBazReloadTimer.toFixed(1)}s`;
        }
      } else if (unit.builtin3) {
        if (mech.specialAmmo > 0 && mech.twinBazReloadTimer <= 0) {
          if (mech.weapon !== 3) state.quickReturnWeapon = 1;
          mech.weapon = 3;
          fireSpecialWeapon();
          state.quickReturnTimer = 0.45;
        } else {
          state.waveBannerTimer = 1.1;
          state.waveBannerText = `${unit.builtin3.short} CD ${mech.twinBazReloadTimer.toFixed(1)}s`;
        }
      }
    }
  } else if (map.autoFire && code === map.autoFire) {
    state.autoFireMg = !state.autoFireMg;
    sfx.playHitClank();
    state.waveBannerTimer = 1.15;
    state.waveBannerText = t(state.autoFireMg ? 'gp.autofire_on' : 'gp.autofire_off');
  } else if (code === map.reload) {
    startReload();
  } else if (code === map.dash || (map.dash === 'ShiftLeft' && code === 'ShiftRight')) {
    triggerQuickBoost();
  } else if (code === map.zoom) {
    toggleZoom();
  }
}

function syncAimModeUi() {
  if (!btnAimMode) return;
  const isTouch = isTouchUiEnabled();
  if (isTouch) {
    btnAimMode.textContent = t('set.aim.mobile');
    btnAimMode.classList.add('active');
    btnAimMode.disabled = true;
    btnAimMode.style.opacity = '0.75';
  } else {
    btnAimMode.disabled = false;
    btnAimMode.style.opacity = '';
    const isSemi = state.aimMode === 'semi';
    btnAimMode.textContent = t(isSemi ? 'set.aim.semi' : 'set.aim.manual');
    btnAimMode.classList.toggle('active', isSemi);
  }
}

function saveKmMap() {
  saveStringBindMap(KM_STORAGE_KEY, kmMap);
}

function saveKbMap() {
  saveStringBindMap(KB_STORAGE_KEY, kbMap);
}

let gpMap = loadGamepadMap();
let kbMap = loadStringBindMap(KB_STORAGE_KEY, KB_DEFAULT_MAP, GP_ACTION_ORDER);
let kmMap = loadStringBindMap(KM_STORAGE_KEY, KM_DEFAULT_MAP, KM_ACTION_ORDER);
let _bindConfigTab = 'km'; // 'km' (Mouse+KB Manual) | 'kb' (Keyboard Semi-Auto) | 'pad' (Gamepad Semi-Auto)
let _gpListeningAction = null;
let _kbListeningAction = null;
let _kmListeningAction = null;
let _gpBindWaitRelease = false;

if (btnAimMode) {
  btnAimMode.addEventListener('click', () => {
    if (isTouchUiEnabled()) return;
    sfx.unlock();
    state.aimMode = state.aimMode === 'semi' ? 'manual' : 'semi';
    try { window.localStorage.setItem('gundam_pixel_aim_mode_v1', state.aimMode); } catch {}
    sfx.playHitClank();
    syncAimModeUi();
  });
}

function setBindConfigTab(tab) {
  _bindConfigTab = tab;
  cancelGamepadBind();
  renderGamepadBindUi();
}
if (btnBindTabKm)  btnBindTabKm.addEventListener('click',  () => { sfx.unlock(); sfx.playHitClank(); setBindConfigTab('km'); });
if (btnBindTabKb)  btnBindTabKb.addEventListener('click',  () => { sfx.unlock(); sfx.playHitClank(); setBindConfigTab('kb'); });
if (btnBindTabPad) btnBindTabPad.addEventListener('click', () => { sfx.unlock(); sfx.playHitClank(); setBindConfigTab('pad'); });

function saveGamepadMap() {
  persistGamepadMap(gpMap);
}

function cancelGamepadBind() {
  if (_gpListeningAction || _kbListeningAction || _kmListeningAction) {
    _gpListeningAction = null;
    _kbListeningAction = null;
    _kmListeningAction = null;
    _gpBindWaitRelease = false;
    renderGamepadBindUi();
  }
}

function resetGamepadMap() {
  if (_bindConfigTab === 'km') {
    kmMap = { ...KM_DEFAULT_MAP };
    saveKmMap();
  } else if (_bindConfigTab === 'kb') {
    kbMap = { ...KB_DEFAULT_MAP };
    saveKbMap();
  } else {
    gpMap = { ...GP_DEFAULT_MAP };
    saveGamepadMap();
  }
  _gpListeningAction = null;
  _kbListeningAction = null;
  _kmListeningAction = null;
  _gpBindWaitRelease = false;
  sfx.playHitClank();
  renderGamepadBindUi();
}

function startListeningGamepadBind(actionKey) {
  if (_gpListeningAction === actionKey) { cancelGamepadBind(); return; }
  _kbListeningAction = null;
  _kmListeningAction = null;
  _gpListeningAction = actionKey;
  _gpBindWaitRelease = true;
  sfx.playHitClank();
  renderGamepadBindUi();
}

function startListeningKbBind(actionKey) {
  if (_kbListeningAction === actionKey) { cancelGamepadBind(); return; }
  _gpListeningAction = null;
  _kmListeningAction = null;
  _gpBindWaitRelease = false;
  _kbListeningAction = actionKey;
  sfx.playHitClank();
  renderGamepadBindUi();
}

function startListeningKmBind(actionKey) {
  if (_kmListeningAction === actionKey) { cancelGamepadBind(); return; }
  _gpListeningAction = null;
  _kbListeningAction = null;
  _gpBindWaitRelease = false;
  _kmListeningAction = actionKey;
  sfx.playHitClank();
  renderGamepadBindUi();
}

function renderGamepadBindUi() {
  if (btnBindTabKm)  btnBindTabKm.classList.toggle('active', _bindConfigTab === 'km');
  if (btnBindTabKb)  btnBindTabKb.classList.toggle('active', _bindConfigTab === 'kb');
  if (btnBindTabPad) btnBindTabPad.classList.toggle('active', _bindConfigTab === 'pad');
  if (!gpBindGridEl) return;
  gpBindGridEl.innerHTML = '';

  const order = _bindConfigTab === 'km' ? KM_ACTION_ORDER : GP_ACTION_ORDER;
  for (const act of order) {
    const isList =
      (_bindConfigTab === 'km' && _kmListeningAction === act) ||
      (_bindConfigTab === 'kb' && _kbListeningAction === act) ||
      (_bindConfigTab === 'pad' && _gpListeningAction === act);

    const row = document.createElement('div');
    row.className = 'gp-bind-row';
    row.dataset.gpAct = act;
    const lbl = document.createElement('span');
    lbl.textContent = t(`gp.act.${act}`);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `gp-bind-key${_bindConfigTab !== 'pad' ? ' kb' : ''}${isList ? ' listening' : ''}`;

    if (_bindConfigTab === 'km') {
      btn.textContent = isList ? t('gp.listening_km') : getInputCodeLabel(kmMap[act]);
      btn.addEventListener('click', (e) => { e.stopPropagation(); sfx.unlock(); startListeningKmBind(act); });
    } else if (_bindConfigTab === 'kb') {
      btn.textContent = isList ? t('gp.listening_kb') : getInputCodeLabel(kbMap[act]);
      btn.addEventListener('click', (e) => { e.stopPropagation(); sfx.unlock(); startListeningKbBind(act); });
    } else {
      btn.textContent = isList ? t('gp.listening') : getGamepadBtnLabel(gpMap[act]);
      btn.addEventListener('click', (e) => { e.stopPropagation(); sfx.unlock(); startListeningGamepadBind(act); });
    }

    row.appendChild(lbl);
    row.appendChild(btn);
    gpBindGridEl.appendChild(row);
  }
}

const _gpPrevBtn = new Array(20).fill(false);
let _gpFocusEl = null;
let _gpFocusKey = '';
let _gpFocusIdx = 0;
let _gpNavCd = 0;

function clearGamepadFocus() {
  if (_gpFocusEl) { _gpFocusEl.classList.remove('gp-focus'); _gpFocusEl = null; }
  _gpFocusKey = '';
}

function getActiveMenuFocusable() {
  if (pauseOverlay && pauseOverlay.classList.contains('open')) {
    if (pauseGamepadPanel && pauseGamepadPanel.classList.contains('open')) {
      const items = [...pauseGamepadPanel.querySelectorAll('button')].filter((el) => el.offsetParent !== null);
      return { key: 'pause_gp', items, back: document.getElementById('btn-pause-gp-back') };
    }
    if (pauseControlsPanel && pauseControlsPanel.classList.contains('open')) {
      return { key: 'pause_ctrl', items: [document.getElementById('btn-pause-ctrl-back')].filter(Boolean), back: document.getElementById('btn-pause-ctrl-back') };
    }
    if (pauseSettingsPanel && pauseSettingsPanel.classList.contains('open')) {
      const items = [...pauseSettingsPanel.querySelectorAll('button')].filter((el) => el.offsetParent !== null);
      return { key: 'pause_set', items, back: document.getElementById('btn-pause-set-back') };
    }
    const items = [...pauseMainList.querySelectorAll('button')].filter((el) => el.offsetParent !== null);
    return { key: 'pause_main', items, back: document.getElementById('btn-pause-resume') };
  }
  if (upgOverlay && upgOverlay.classList.contains('open')) {
    const items = [...upgCardsEl.querySelectorAll('.upg-card')].filter((el) => el.offsetParent !== null);
    return { key: 'upgrade', items, back: null };
  }
  if (goOverlay && goOverlay.classList.contains('open')) {
    const items = [...goOverlay.querySelectorAll('button')].filter((el) => el.offsetParent !== null);
    return { key: 'gameover', items, back: document.getElementById('btn-go-menu') };
  }
  if (unitOverlay && unitOverlay.classList.contains('open')) {
    const items = [...unitOverlay.querySelectorAll('.faction-card, .px-back-btn')].filter((el) => el.offsetParent !== null);
    return { key: 'unit', items, back: document.getElementById('btn-unit-back') };
  }
  if (factionOverlay && factionOverlay.classList.contains('open')) {
    const items = [...factionOverlay.querySelectorAll('.emblem-card, .px-back-btn')].filter((el) => el.offsetParent !== null);
    return { key: 'faction', items, back: document.getElementById('btn-faction-back') };
  }
  if (mapOverlay && mapOverlay.classList.contains('open')) {
    const items = [...mapOverlay.querySelectorAll('.map-card, .px-back-btn')].filter((el) => el.offsetParent !== null);
    return { key: 'map', items, back: document.getElementById('btn-map-back') };
  }
  if (titleOverlay && titleOverlay.classList.contains('open')) {
    const items = [...titleOverlay.querySelectorAll('.title-menu-item')].filter((el) => el.offsetParent !== null);
    return { key: 'title', items, back: null };
  }
  return null;
}

function setGamepadFocus(items, idx, key) {
  if (!items || items.length === 0) { clearGamepadFocus(); return; }
  const wrapped = ((idx % items.length) + items.length) % items.length;
  const el = items[wrapped];
  if (_gpFocusEl && _gpFocusEl !== el) _gpFocusEl.classList.remove('gp-focus');
  _gpFocusEl = el;
  _gpFocusIdx = wrapped;
  _gpFocusKey = key;
  el.classList.add('gp-focus');
  try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch {}
}

function getPrimaryGamepad() {
  if (!navigator.getGamepads) return null;
  const pads = navigator.getGamepads();
  if (!pads) return null;
  for (let i = 0; i < pads.length; i++) {
    if (pads[i] && pads[i].connected) return pads[i];
  }
  return null;
}

window.addEventListener('gamepadconnected', () => {
  state.gamepadActive = true;
  syncTouchUiVisibility();
  if (state.mode === 'playing') {
    state.waveBannerTimer = 2.0;
    state.waveBannerText = 'GAMEPAD CONNECTED // 搖桿已連線';
  }
});
window.addEventListener('gamepaddisconnected', () => {
  if (!getPrimaryGamepad()) {
    state.gamepadActive = false;
    state.gpMoveX = state.gpMoveY = state.gpAimX = state.gpAimY = 0;
    state.gpFire1 = state.gpFire2 = state.gpFire3 = state.gpJumpHeld = false;
    clearGamepadFocus();
    syncTouchUiVisibility();
  }
});

function pollGamepad(dt) {
  const gp = getPrimaryGamepad();
  if (!gp) {
    state.gpMoveX = state.gpMoveY = state.gpAimX = state.gpAimY = 0;
    state.gpFire1 = state.gpFire2 = state.gpFire3 = state.gpJumpHeld = false;
    return;
  }

  const btns = gp.buttons || [];
  const axes = gp.axes || [];
  const isDown = (i) => !!(btns[i] && (btns[i].pressed || btns[i].value > 0.35));
  const justPressed = (i) => isDown(i) && !_gpPrevBtn[i];

  // Interactive "Press Any Button to Bind" Capture Mode!
  if (_gpListeningAction) {
    let anyPressedNow = false;
    for (let i = 0; i < Math.min(btns.length, 16); i++) {
      if (isDown(i)) { anyPressedNow = true; break; }
    }
    if (_gpBindWaitRelease) {
      if (!anyPressedNow) _gpBindWaitRelease = false;
    } else {
      for (let i = 0; i < Math.min(btns.length, 16); i++) {
        if (i === 9) continue; // Reserve Start for Pause/Cancel
        if (justPressed(i)) {
          const oldBtn = gpMap[_gpListeningAction];
          // Auto-swap if another action already uses button i!
          for (const k of GP_ACTION_ORDER) {
            if (k !== _gpListeningAction && gpMap[k] === i) {
              gpMap[k] = oldBtn;
            }
          }
          gpMap[_gpListeningAction] = i;
          saveGamepadMap();
          const boundAct = _gpListeningAction;
          _gpListeningAction = null;
          _gpBindWaitRelease = false;
          sfx.playQuickBoost();
          renderGamepadBindUi();
          // Keep focus right on the row we just bound!
          if (gpBindGridEl) {
            const items = [...pauseGamepadPanel.querySelectorAll('button')].filter((el) => el.offsetParent !== null);
            const idx = items.findIndex((el) => el.dataset.gpAct === boundAct);
            if (idx >= 0) setGamepadFocus(items, idx, 'pause_gp');
          }
          break;
        }
      }
      if (justPressed(9)) cancelGamepadBind();
    }
    for (let i = 0; i < 20; i++) _gpPrevBtn[i] = isDown(i);
    return;
  }

  // Raw sticks (standard mapping: 0,1 = Left Stick, 2,3 = Right Stick)
  const rawLx = axes[0] || 0, rawLy = axes[1] || 0;
  const rawRx = axes[2] || 0, rawRy = axes[3] || 0;
  const dpadX = (isDown(15) ? 1 : 0) - (isDown(14) ? 1 : 0);
  const dpadY = (isDown(13) ? 1 : 0) - (isDown(12) ? 1 : 0);

  let anyInput = Math.hypot(rawLx, rawLy) > 0.22 || Math.hypot(rawRx, rawRy) > 0.22;
  if (!anyInput) {
    for (let i = 0; i < Math.min(btns.length, 18); i++) {
      if (isDown(i)) { anyInput = true; break; }
    }
  }
  if (anyInput) {
    sfx.unlock();
    if (!state.gamepadActive) {
      state.gamepadActive = true;
      syncTouchUiVisibility();
    }
  }

  _gpNavCd = Math.max(0, _gpNavCd - dt);
  const menu = getActiveMenuFocusable();

  if (menu) {
    // Menu / Modal / Upgrade Card Navigation (100% playable on Razer Edge grips!)
    state.gpMoveX = state.gpMoveY = state.gpAimX = state.gpAimY = 0;
    state.gpFire1 = state.gpFire2 = state.gpFire3 = state.gpJumpHeld = false;

    if (state.gamepadActive) {
      if (_gpFocusKey !== menu.key || !_gpFocusEl || !menu.items.includes(_gpFocusEl)) {
        setGamepadFocus(menu.items, 0, menu.key);
      }
      const navX = dpadX !== 0 ? dpadX : (Math.abs(rawLx) > 0.55 ? Math.sign(rawLx) : 0);
      const navY = dpadY !== 0 ? dpadY : (Math.abs(rawLy) > 0.55 ? Math.sign(rawLy) : 0);
      if (_gpNavCd <= 0 && (navX !== 0 || navY !== 0)) {
        const delta = (navX > 0 || navY > 0) ? 1 : -1;
        setGamepadFocus(menu.items, _gpFocusIdx + delta, menu.key);
        sfx.playHitClank();
        _gpNavCd = 0.19;
      }
      const canConfirm = (menu.key !== 'upgrade' || (performance.now() - state.upgradeOpenTs >= 450))
        && (menu.key !== 'gameover' || (performance.now() - state.gameOverTs >= 900));
      if (justPressed(0) && canConfirm && _gpFocusEl) { // A = Confirm
        _gpFocusEl.click();
      } else if (justPressed(1) && canConfirm && menu.back) { // B = Back
        menu.back.click();
      } else if (justPressed(9) && state.mode === 'playing' && !state.gameOver && menu.key.startsWith('pause')) {
        closePauseMenu();
      }
    }
  } else if (state.mode === 'hangar') {
    clearGamepadFocus();
    state.gpMoveX = state.gpMoveY = state.gpAimX = state.gpAimY = 0;
    state.gpFire1 = state.gpFire2 = state.gpFire3 = state.gpJumpHeld = false;
    if (Math.abs(rawRx) > 0.22) {
      state.hangarAutoSpin = false;
      state.hangarAngle -= rawRx * dt * 2.6;
    }
    if (justPressed(1)) showTitleMenu(); // B = Back to Title
    if (justPressed(4) || justPressed(5)) { // LB / RB = Cycle hangar units
      const tabs = [...hangarTabsEl.querySelectorAll('.hangar-thumb-btn')];
      const cur = tabs.findIndex((tEl) => tEl.classList.contains('active'));
      if (tabs.length > 0) {
        const next = ((cur + (justPressed(5) ? 1 : -1)) + tabs.length) % tabs.length;
        tabs[next].click();
      }
    }
  } else if (state.mode === 'playing' && state.freedomIntro && !state.paused) {
    if (justPressed(9)) openPauseMenu();
  } else if (state.mode === 'playing' && !state.paused && !state.gameOver && !state.dying) {
    clearGamepadFocus();
    // Pause (Start = Btn 9)
    if (justPressed(9)) { openPauseMenu(); }

    // Left Stick + D-Pad Movement
    const lMag = Math.hypot(rawLx, rawLy);
    let mx = dpadX !== 0 ? dpadX : (lMag > 0.16 ? rawLx : 0);
    let my = dpadY !== 0 ? dpadY : (lMag > 0.16 ? rawLy : 0);
    const mLen = Math.hypot(mx, my);
    if (mLen > 1) { mx /= mLen; my /= mLen; }
    state.gpMoveX = mx;
    state.gpMoveY = my;

    // Right Stick Aiming
    const rMag = Math.hypot(rawRx, rawRy);
    state.gpAimX = rMag > 0.22 ? rawRx : 0;
    state.gpAimY = rMag > 0.22 ? rawRy : 0;

    // Jump / Hover (default A = 0)
    state.gpJumpHeld = isDown(gpMap.jump);

    // Quick Boost Dash (default R1 = 5)
    if (justPressed(gpMap.dash) && state.countdownTimer <= 0) triggerQuickBoost();

    // Auto-Fire Toggle (default L1 = 4)
    if (justPressed(gpMap.autoFire)) {
      state.autoFireMg = !state.autoFireMg;
      if (state.autoFireMg) mech.weapon = 1;
      sfx.playHitClank();
      state.waveBannerTimer = 1.25;
      state.waveBannerText = state.autoFireMg ? 'AUTO FIRE // 自動攻擊 ON' : 'AUTO FIRE // 自動攻擊 OFF';
      updateTouchButtonsUi();
    }

    // Reload (default L3 = 10, plus View/Back = 8)
    if (justPressed(gpMap.reload) || justPressed(8)) startReload();

    // Zoom Toggle (default R3 = 11)
    if (justPressed(gpMap.zoom)) toggleZoom();

    // Sub-Weapon (default L2 = 6)
    if (justPressed(gpMap.sub) && state.countdownTimer <= 0 && mech.hitstunTimer <= 0 && mech.paralysisTimer <= 0) {
      const u = getActiveUnit();
      if (u.vulcan || u.tripleGunSub) triggerAutoSubBurst();
      else if (u.scatterBeamSub) fireScatteringBeam();
      else if (u.sturmFaustSub) fireSturmFaust();
      else fireMissilePods();
    }

    // Weapon 3 / Gouf Heat Rod (default R2 = 7)
    const heavyDown = isDown(gpMap.heavy);
    state.gpFire3 = heavyDown;
    if (heavyDown) state.lastSkill23Time = state.time;
    if (justPressed(gpMap.heavy) && state.countdownTimer <= 0 && mech.hitstunTimer <= 0 && mech.paralysisTimer <= 0) {
      const unit = getActiveUnit();
      if (unit.builtin3?.weapon === 'whip') {
        firePlayerHeatRod();
      } else if (unit.builtin3?.weapon === 'rush') {
        fireBeamFangRush();
      } else if (unit.builtin3?.weapon === 'funnel') {
        fireFunnelSystem();
      } else if (unit.builtin3?.weapon === 'vulcan') {
        if (mech.vulcanBurstTimer <= 0 && mech.twinBazReloadTimer <= 0) {
          fireSpecialWeapon();
        } else if (mech.vulcanBurstTimer <= 0) {
          state.waveBannerTimer = 1.1;
          state.waveBannerText = `${unit.builtin3.short} CD ${mech.twinBazReloadTimer.toFixed(1)}s`;
        }
      } else if (unit.builtin3) {
        if (mech.specialAmmo > 0 && mech.twinBazReloadTimer <= 0) {
          mech.weapon = 3;
          fireSpecialWeapon();
        } else {
          state.waveBannerTimer = 1.1;
          state.waveBannerText = `${unit.builtin3.short} CD ${mech.twinBazReloadTimer.toFixed(1)}s`;
        }
      }
    }

    // Weapon 2 Melee (default Y = 3)
    const meleeDown = isDown(gpMap.melee);
    state.gpFire2 = meleeDown;
    if (meleeDown) state.lastSkill23Time = state.time;
    if (justPressed(gpMap.melee) && state.countdownTimer <= 0 && mech.hitstunTimer <= 0 && mech.paralysisTimer <= 0) {
      mech.weapon = 2;
      triggerMeleeCombo();
    }

    // Weapon 1 Primary Fire (default X = 2)
    const fire1Down = isDown(gpMap.fire1);
    state.gpFire1 = fire1Down;
    if (fire1Down && !meleeDown && !heavyDown) {
      mech.weapon = 1;
      if (justPressed(gpMap.fire1) && state.countdownTimer <= 0 && getActiveUnit().beam) {
        state.beamClick = true;
      }
    }
  } else {
    state.gpMoveX = state.gpMoveY = state.gpAimX = state.gpAimY = 0;
    state.gpFire1 = state.gpFire2 = state.gpFire3 = state.gpJumpHeld = false;
  }

  for (let i = 0; i < 20; i++) _gpPrevBtn[i] = isDown(i);
}

let loopErrorLogged = false;
function loop(now) {
  requestAnimationFrame(loop);
  if (document.hidden || renderer.contextLost) return;
  const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;

  fpsFrames++;
  fpsAccum += dt;
  if (fpsAccum >= 0.4) {
    const fps = Math.round(fpsFrames / fpsAccum);
    fpsFrames = 0;
    fpsAccum = 0;
    if (perfEl && pauseSettingsPanel && pauseSettingsPanel.classList.contains('open')) {
      const activeHero = heroModels[state.unitId];
      const meshLabel = activeHero
        ? `SD GLB TRIS: ${activeHero.totalTris.toLocaleString()}`
        : 'SD GLB: LOADING...';
      perfEl.textContent = `FPS: ${fps} | FBO: ${FBO_W}×${FBO_H} (${state.quality === 'hd' ? 'HD 2.5' : 'STD 2.0'})${isMobilePerfMode() ? ' (MOBILE)' : ''}${state.gamepadActive ? ' [GP]' : ''} | ${meshLabel} | GRASS: ${getActiveGrassCount().toLocaleString()} | FX: ${particles.length}`;
    }
  }

  try {
    pollGamepad(dt);
    if (state.lightBlend < 1.0) {
      state.lightBlend = Math.min(1.0, state.lightBlend + dt / Math.max(0.1, state.lightFadeDur));
    }
    tickMegaBossComms(dt);
    if (state.dying) {
      tickDyingSequence(dt);
      update(dt * 0.24);
    } else {
      update(dt);
    }
    const frame = buildRenderFrame();
    renderer.render(frame);
    drawHud(frame);
  } catch (err) {
    if (!loopErrorLogged) {
      loopErrorLogged = true;
      console.error('[Loop Error]', err);
    }
  }
}

// Initialize title screen with live ruined city backdrop
loadPersistedSettings();
applyI18n();
bootGame();


function drawInspection(draws, rig, id, x, y, angle) {
  if (rig?.isSdAnimated) {
    drawMotion(draws, heroModels, id, { entityKey: 'hangar_insp_' + id, time: state.time, x, y, legYaw: angle, aimYaw: angle, weapon: 1, swing: -1 }, null);
    return;
  }
  const rot = buildRot3(angle - Math.PI * 0.5);
  const draw = (mesh, pivot, name, local = null) => {
    if (!mesh) return;
    const offset = transformVec3(rot, ...pivot);
    const tintKey = name.replace('shoulder', 'upperArm').replace('hand', 'forearm').replace('foot', 'shin');
    draws.push({
      mesh, x: x + offset.x, y: y + offset.y, z: offset.z,
      rot: local ? mulRot3(rot, local) : rot,
      rigTint: state.hangarRigMode === 2 ? RIG_TINTS[tintKey] : null
    });
  };
  for (const [name, [, pivot]] of Object.entries(rig.bones)) {
    const grip=id==='gm'&&name==='handR'&&[1,3].includes(state.hangarPose);
    draw(rig.limbs[name],pivot,name,grip?buildRot3(0,Math.PI/2):null);
  }
  if (id === 'zaku') {
    if (heroModels.heavy?.zakuPodL && rig.bones.shinL) draw(heroModels.heavy.zakuPodL, rig.bones.shinL[1], 'shinL');
    if (heroModels.heavy?.zakuPodR && rig.bones.shinR) draw(heroModels.heavy.zakuPodR, rig.bones.shinR[1], 'shinR');
  } else if (id === 'char' && heroModels.heavy?.charShieldPod && rig.bones.shoulderR) {
    draw(heroModels.heavy.charShieldPod, rig.bones.shoulderR[1], 'shoulderR');
  }
  if (id !== 'gm' || !state.hangarPose) return;
  const gear = heroModels.gundam?.inspection?.gear;
  draw(gear?.gmShield, [16.5, 2.3, 35], 'weapon', buildRot3(Math.PI / 2));
  const held = [null, gear?.rifle, heroModels.refRx78Saber?.inspection?.gear.saber, gear?.supplyLauncher];
  const grip = state.hangarPose===2 ? [-20.1,0,34.35] : [-20.25,.8,35];
  draw(held[state.hangarPose], grip, 'weapon');
}



function previewMotion(id, x, y, angle) {
  const time = state.hangarAction === 'attack' ? Math.max(0, state.time - state.hangarAttackStart) : state.time;
  const w = state.hangarWeapon;
  const a = state.hangarAction;
  const input = { entityKey: 'hangar_' + id, time, animTime: state.time, x, y, legYaw: angle, aimYaw: angle, hangarAttack: a === 'attack', shootSeq: state.hangarAttackSeq };

  if(id.startsWith('ref_')){
    input.spray=w==='spray';
    input.live=true;
    if(w==='rifle'||w==='spray')input.template=2;
  }
  if (id === 'O16022' || PLAYABLE_UNITS[id]?.builtin3?.weapon === 'funnel' || PLAYABLE_UNITS[id]?.builtin4?.weapon === 'funnel') {
    input.funnelsDeployed = hangarFunnels.length > 0;
  }
  if (id === 'O15071' || PLAYABLE_UNITS[id]?.builtin4?.weapon === 'fatum') {
    input.fatumDeployed = Boolean(hangarFatum);
  }
  // 1. Apply Selected Weapon
  if (w === 'melee') {
    input.weapon = 2;
  } else if (w === 'w4') {
    input.weapon = 4;
    if (a === 'attack') input.shoot4Timer = 0.5;
  } else if (w === 'special') {
    input.weapon = 3;
    if (a === 'attack') {
      if (PLAYABLE_UNITS[id]?.builtin3?.weapon === 'rush') {
        input.rushTimer = 0.5;
        input.dash = 1;
      } else {
        input.shoot3Timer = 0.5;
      }
    }
  } else if (w === 'whip') {
    input.weapon = 2;
    input.whip = 1;
  } else if (w === 'bazooka') {
    input.weapon = 3;
    input.heavy = 'bazooka';
  } else if (w === 'asr') {
    input.weapon = 3;
    input.heavy = 'asr';
  } else if (w === 'launcher') {
    input.weapon = 3;
    input.launcher = true;
  } else {
    input.weapon = 1;
    if (a === 'attack') input.shoot1Timer = 0.5;
  }

  // 2. Apply Selected Action (works cleanly with EVERY weapon!)
  if (a === 'attack') {
    if (w === 'melee') {
      if (PLAYABLE_UNITS[id]?.builtin2) {
        input.shoot2Timer = 0.5;
        input.firePoseSlot = 2;
      } else {
        input.combo = state.hangarMeleeStep || 0;
        const dur = strikes[input.combo]?.duration || 0.42;
        input.swing = clamp(time / dur, 0, 1);
      }
      if (input.combo === 2) {
        input.air = Math.sin(Math.PI * Math.min(1, input.swing / 0.72));
        input.z = 7 * input.air;
      }
    } else if (w === 'asr') {
      input.recoil = Math.max(0, 1.4 - time * 6);
    } else if (w === 'bazooka' || w === 'launcher') {
      input.recoil = Math.max(0, 1.0 - time * 8);
    } else {
      input.recoil = Math.max(0, 1.0 - time * 6);
    }
  } else if (a === 'walk') {
    input.stride = time * 5.4;
    input.speed = 85;
    input.impact = Math.max(0, 1 - ((input.stride + Math.PI / 2) % Math.PI) * 1.15);
    input.pitch = -0.15;
  } else if (a === 'air') {
    const t = time % 2.6;
    input.air = clamp(Math.min(t, 2 - t) * 4, 0, 1);
    input.z = 11 * Math.sin(Math.PI * clamp(t / 2, 0, 1));
    input.vertical = Math.cos((t * Math.PI) / 2);
    input.landing = t < 2 ? 0 : Math.max(0, 1 - (t - 2) * 4);
    input.pitch = -0.22 * input.air;
  } else if (a === 'dash') {
    input.dash = clamp(Math.min(time % 1.25, 0.87 - (time % 1.25)) * 6, 0, 1);
  }
  return input;
}


function enemyMotion(t){
  const effFlash=(t.stunImmuneTimer||0)>0?Math.max(t.hitFlash||0,.42+.24*Math.sin(state.time*26)):(t.hitFlash||0);
  const floorZ = isSpaceMap() ? 12 : sampleStageTerrainZ(t.x, t.y);
  return {
    entityKey: 'enemy_' + t.id,
    x:t.x,y:t.y,z:t.z,vx:t.vx||0,vy:t.vy||0,legYaw:t.legYaw,aimYaw:t.aimYaw,time:state.time,
    stride:t.stride,speed:Math.hypot(t.vx,t.vy),dash:clamp(t.evadeTimer*12,0,1),
    air:clamp((t.z - floorZ) / 18, 0, 1),
    recoil:t.gatlingRecoil||0,impact:t.footImpact||0,hitFlash:effFlash,
    shoot1Timer: (t.gatlingRecoil || 0) > 0.15 ? 0.35 : 0,
    shoot3Timer: (t.cannonTime || 0) > 0 ? 0.45 : 0,
    whip:(t.whipTime||0)>0?1:0,
    weapon:(t.slashTime||0)>0?2:((t.cannonTime||0)>0?3:1),
    combo:t.slashStep||0, swing:(t.slashTime||0)>0?1-t.slashTime/t.slashDur:-1
  };
}
