import { WORLD_W, WORLD_H } from '../math.js';
import {
  SD_UNITS, SD_UNIT_LIST, SD_FACTION_POOLS, SD_PRELOAD_IDS,
  ZAFT_LAND_SEA_IDS, pickZaftMookForMap, getZaftBEscortsForMap, getPreloadMooksForMap,
} from './sd_units.js?v=2.0';
export {
  SD_UNIT_LIST, SD_FACTION_POOLS, SD_PRELOAD_IDS,
  ZAFT_LAND_SEA_IDS, pickZaftMookForMap, getZaftBEscortsForMap, getPreloadMooksForMap,
};

export function normalize3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export const MAP_CX = WORLD_W * 0.5; // 768
export const MAP_CY = WORLD_H * 0.5; // 768

export const MAX_HOVER_ALTITUDE = 42;
export const MAX_WAIST_TWIST = (70 * Math.PI) / 180; // ±70° (140° total waist twist!)
export const BASE_MISSILE_CD = 5.0;
export const BASE_WHIP_CD = 5.0;
export const BASE_RELOAD_DUR = 1.85;
export const MELEE_DASH_MAX_DIST = 68; // Matches Quick Boost distance (~68 world units)
export const MELEE_HITSTUN_DUR = 0.5;   // 0.5s stagger on every melee hit (global player + enemies)
export const MELEE_PROTECT_HITS = 6;    // 2 full 3-hit combos (6 hits) triggers stagger protection!
export const MELEE_PROTECT_DUR = 1.5;   // 1.5s white Super-Armor protection immunity!
export const MELEE_CHAIN_WINDOW = 2.4;  // Chain counter resets if unhit for 2.4s
export const WHIP_PARALYSIS_DUR = 2.0;  // 2.0s electric paralysis after Heat Rod pull!
export const BASE_DASH_CD = 0.44;

export const LIGHTING_PRESETS = [
  {
    name: '暖金夕陽',
    bg: [0.09, 0.11, 0.14],
    sunDir: normalize3([-0.74, -0.36, 0.56]),
    sunColor: [1.20, 0.82, 0.45],
    ambColor: [0.36, 0.42, 0.51],
    shadowTint: [0.74, 0.82, 0.96],
    vignetteTint: [0.48, 0.52, 0.62],
    exposure: 1.07,
  },
  {
    name: '陰鬱鉛灰',
    bg: [0.08, 0.10, 0.12],
    sunDir: normalize3([-0.55, -0.40, 0.73]),
    sunColor: [0.85, 0.87, 0.90],
    ambColor: [0.39, 0.44, 0.49],
    shadowTint: [0.70, 0.76, 0.86],
    vignetteTint: [0.42, 0.48, 0.56],
    exposure: 1.03,
  },
  {
    name: '餘燼黃昏',
    bg: [0.07, 0.07, 0.10],
    sunDir: normalize3([-0.82, -0.28, 0.40]),
    sunColor: [1.25, 0.57, 0.28],
    ambColor: [0.25, 0.29, 0.39],
    shadowTint: [0.62, 0.68, 0.88],
    vignetteTint: [0.38, 0.36, 0.50],
    exposure: 1.08,
  },
];

// Orbital High-Contrast Space Lighting (Jachin Due Zero-G & Space Hangar!)
export const SPACE_LIGHTING = {
  name: '雅金・杜威宙域',
  bg: [0.022, 0.032, 0.068],
  sunDir: normalize3([-0.68, -0.42, 0.60]),
  sunColor: [1.14, 1.08, 1.00],
  ambColor: [0.34, 0.40, 0.54],
  shadowTint: [0.62, 0.72, 0.94],
  vignetteTint: [0.22, 0.30, 0.48],
  exposure: 1.08,
};

// Warm North African Sahara Sunlight (African Desert)
export const DESERT_LIGHTING = {
  name: '非洲沙漠',
  bg: [0.16, 0.12, 0.08],
  sunDir: normalize3([-0.72, -0.34, 0.60]),
  sunColor: [1.14, 0.96, 0.68],
  ambColor: [0.46, 0.39, 0.30],
  shadowTint: [0.76, 0.66, 0.58],
  vignetteTint: [0.52, 0.44, 0.34],
  exposure: 1.06,
};

// Sunlit Orb Tropical Pacific Coastal Base (Onogoro Island)
export const COASTAL_LIGHTING = {
  name: '於能碁呂島',
  bg: [0.06, 0.14, 0.22],
  sunDir: normalize3([-0.64, -0.38, 0.66]),
  sunColor: [1.12, 1.04, 0.88],
  ambColor: [0.38, 0.48, 0.56],
  shadowTint: [0.68, 0.80, 0.94],
  vignetteTint: [0.36, 0.48, 0.58],
  exposure: 1.06,
};

// Daylight Modern Harbor Metropolis (@BeyondTheBoxCN warm golden afternoon sun vs deep cobalt-indigo shadows!)
export const METROPOLIS_LIGHTING = {
  name: '港都新都會',
  bg: [0.11, 0.19, 0.30],
  sunDir: normalize3([-0.70, -0.34, 0.62]),
  sunColor: [1.28, 0.98, 0.64],
  ambColor: [0.34, 0.44, 0.60],
  shadowTint: [0.58, 0.70, 0.92],
  vignetteTint: [0.34, 0.42, 0.56],
  exposure: 1.06,
};

// Multi-Theater Native Pixel Map Architecture (Heliopolis City, Jachin Due, African Desert, Onogoro Island, Metropolis)
export const MAP_CONFIGS = {
  ruins: {
    id: 'ruins',
    spaceMode: false,
    gravity: 290,
    hasBuildings: true,
    hasGrass: true,
    hasBeamSweep: false,
    enemySupport: null,
    hasDestructibleBuildings: true,
    groundTheme: 0,
  },
  abaoaqu: {
    id: 'abaoaqu',
    spaceMode: true,
    gravity: 0,
    hasBuildings: false,
    hasGrass: false,
    hasBeamSweep: true,
    enemySupport: null,
    groundTheme: 0,
  },
  african_desert: {
    id: 'african_desert',
    spaceMode: false,
    gravity: 290,
    hasBuildings: true,
    hasGrass: true,
    hasBeamSweep: false,
    enemySupport: null,
    isDesert: true,
    groundTheme: 1,
  },
  onogoro: {
    id: 'onogoro',
    spaceMode: false,
    gravity: 290,
    hasBuildings: true,
    hasGrass: true,
    hasBeamSweep: false,
    enemySupport: null,
    hasWaterSlow: true,
    hasDestructibleBuildings: true,
    groundTheme: 2,
  },
  metropolis: {
    id: 'metropolis',
    spaceMode: false,
    gravity: 290,
    hasBuildings: true,
    hasGrass: true,
    hasBeamSweep: false,
    enemySupport: null,
    isMetropolis: true,
    hasDestructibleBuildings: true,
    groundTheme: 3,
  },
};

// 3 Factions: Earth Alliance (ea), ZAFT (zaft), Three Ships Alliance / Orb (orb)
export const FACTIONS = {
  ea: {
    id: 'ea',
    name: '地球聯合軍',
    unitName: 'O15011 // 翔翼型攻擊鋼彈',
    defaultUnit: 'O15011',
    portraitKey: 'emblem_ea',
    accent: '#60a5fa',
    enemyName: '札夫特部隊',
    bossName: '神意鋼彈',
    bossPortrait: 'O16022',
  },
  zaft: {
    id: 'zaft',
    name: '札夫特',
    unitName: 'O16002 // 基恩',
    defaultUnit: 'O16002',
    portraitKey: 'emblem_zaft',
    accent: '#f87171',
    enemyName: '聯合／歐普部隊',
    bossName: '自由鋼彈',
    bossPortrait: 'O15019',
  },
  orb: {
    id: 'orb',
    name: '三艦同盟（歐普）',
    unitName: 'O15019 // 自由鋼彈',
    defaultUnit: 'O15019',
    portraitKey: 'emblem_orb',
    accent: '#fbbf24',
    enemyName: '聯合／札夫特部隊',
    bossName: '神意鋼彈',
    bossPortrait: 'O16022',
  },
};

export const PLAYABLE_UNITS = SD_UNITS;

const WARSHIP_CATALOG = [
  {
    id: 'ship_archangel', faction: 'THREE SHIPS ALLIANCE · 強襲機動特裝艦', color: '#ffd56b',
    name: 'LCAM-01XA 大天使號', role: '強襲機動特裝艦 · 420m', portrait: 'archangel',
    desc: '三艦同盟旗艦。配備戈德菲高能火線砲、羅安格林陽電子破城砲、勇者線性砲與全彈防空彈幕。',
    hasPoses: true, isSpaceUnit: true, isShip: true, hideBasicPoses: true, hangarScale: 0.62, hangarZoom: 1.55,
  },
  {
    id: 'ship_eternal', faction: 'THREE SHIPS ALLIANCE · MS 專用支援母艦', color: '#ff82b2',
    name: 'FFMH-Y101 永恆號', role: 'MS 支援母艦 · 300m', portrait: 'eternal',
    desc: '搭載自由與正義專用 METEOR 流星裝備的粉紅母艦，配備艦首主光束砲與側艙飛彈莢艙。',
    hasPoses: true, isSpaceUnit: true, isShip: true, hideBasicPoses: true, hangarScale: 0.58, hangarZoom: 1.55,
  },
  {
    id: 'ship_nazca', faction: 'Z.A.F.T. · 高速驅逐艦', color: '#56d496',
    name: 'DDMH 納斯卡級', role: '高速驅逐艦 · 255m', portrait: 'nazca',
    desc: '札夫特高速宇宙驅逐艦，流線三爪艦身搭載重型光束砲、球形 MS 彈射艙與多向飛彈莢艙。',
    hasPoses: true, isSpaceUnit: true, isShip: true, hideBasicPoses: true, hangarScale: 0.60, hangarZoom: 1.58,
  },
  {
    id: 'ship_agamemnon', faction: 'EARTH ALLIANCE · 旗艦級宇宙母艦', color: '#7c9ce0',
    name: '阿伽門農級宇宙母艦', role: '宇宙母艦 · 300m', portrait: 'agamemnon',
    desc: '地球聯合宇宙艦隊旗艦母艦，配備 Mk.71 雙連裝主砲、艦首 VLS 飛彈艙與八座近防炮。',
    hasPoses: true, isSpaceUnit: true, isShip: true, hideBasicPoses: true, hangarScale: 0.62, hangarZoom: 1.58,
  },
  {
    id: 'ship_nelson', faction: 'EARTH ALLIANCE · 宇宙主力戰艦', color: '#98a8c0',
    name: '納爾遜級宇宙戰艦', role: '宇宙戰艦 · 250m', portrait: 'nelson',
    desc: '地球聯合主力宇宙戰艦，配備前／後／腹三座雙連重砲、艦首砲與兩側雙連副砲陣列。',
    hasPoses: true, isSpaceUnit: true, isShip: true, hideBasicPoses: true, hangarScale: 0.64, hangarZoom: 1.62,
  },
];

export const HANGAR_CATALOG = [
  ...SD_UNIT_LIST.map((u) => ({
    id: u.id,
    faction: u.facLabel,
    factionId: u.faction,
    tier: u.tier,
    color: u.accent,
    name: u.nameZh,
    role: u.role,
    portrait: u.portraitKey || u.id,
    desc: u.desc,
    hasPoses: true,
    isNonHumanoid: !!u.isNonHumanoid,
    hangarScale: u.hangarScale || 1.0,
    hangarZoom: (u.id === 'O15067' || u.id === 'O15070') ? 2.15 : (u.isNonHumanoid ? 2.95 : 3.25),
  })),
  ...WARSHIP_CATALOG,
];

export const HANGAR_WEAPONS = {
  ...Object.fromEntries(
    SD_UNIT_LIST.map((u) => [
      u.id,
      [
        { key: 'rifle',   label: u.rifleLabel },
        { key: 'melee',   label: u.meleeLabel },
        { key: 'special', label: u.builtin3?.name || '重武裝' },
        ...(u.builtin4 ? [{ key: 'w4', label: u.builtin4.name }] : []),
      ],
    ])
  ),
  ship_archangel: [
    { key: 'aa_gott', labelKey: 'hw.aa_gott' },
    { key: 'aa_loh',  labelKey: 'hw.aa_loh' },
    { key: 'aa_val',  labelKey: 'hw.aa_val' },
    { key: 'aa_all',  labelKey: 'hw.aa_all' },
  ],
  ship_eternal: [
    { key: 'et_main',   labelKey: 'hw.et_main' },
    { key: 'et_meteor', labelKey: 'hw.et_meteor' },
    { key: 'et_miss',   labelKey: 'hw.et_miss' },
    { key: 'et_all',    labelKey: 'hw.et_all' },
  ],
  ship_nazca: [
    { key: 'nz_main', labelKey: 'hw.nz_main' },
    { key: 'nz_sub',  labelKey: 'hw.nz_sub' },
    { key: 'nz_miss', labelKey: 'hw.nz_miss' },
    { key: 'nz_all',  labelKey: 'hw.nz_all' },
  ],
  ship_agamemnon: [
    { key: 'ag_main', labelKey: 'hw.ag_main' },
    { key: 'ag_vls',  labelKey: 'hw.ag_vls' },
    { key: 'ag_ciws', labelKey: 'hw.ag_ciws' },
    { key: 'ag_all',  labelKey: 'hw.ag_all' },
  ],
  ship_nelson: [
    { key: 'nl_main', labelKey: 'hw.nl_main' },
    { key: 'nl_bow',  labelKey: 'hw.nl_bow' },
    { key: 'nl_miss', labelKey: 'hw.nl_miss' },
    { key: 'nl_all',  labelKey: 'hw.nl_all' },
  ],
};

export const UPGRADE_POOL = [
  {
    id: 'mg_power',
    name: '主武裝強化',
    desc: '主武裝傷害 +16%、射速 +8%（上限 +60%），換彈加速 10%。',
    apply: (m) => {
      m.mgDmgMult += 0.16;
      m.mgRateMult = Math.min(1.60, m.mgRateMult + 0.08);
      m.reloadMult = Math.max(0.45, m.reloadMult * 0.90);
    },
  },
  {
    id: 'axe_power',
    name: '近戰武裝出力過載',
    desc: '近戰連斬傷害 +35%、斬擊範圍 +14%、揮刀速度 +10%，強化破防連段。',
    apply: (m) => {
      m.axeDmgMult += 0.35;
      m.axeRangeMult = Math.min(1.85, m.axeRangeMult + 0.14);
      m.axeSpeedMult = Math.min(1.55, m.axeSpeedMult + 0.10);
    },
  },
  {
    id: 'missile_salvo',
    name: '副武／重裝出力過載',
    desc: '副武裝與 3 號重武裝傷害 +25%、冷卻縮短 15%（飛彈額外 +2 枚）。',
    apply: (m) => {
      m.specialDmgMult += 0.25;
      m.missileCount = Math.min(12, m.missileCount + 2);
      m.missileCdMult = Math.max(0.42, m.missileCdMult * 0.85);
    },
  },
  {
    id: 'thruster_boost',
    name: '高出力陸戰推進器',
    desc: '推進條上限 +22%、回復速度 +25%，制空與閃避更持久。',
    apply: (m) => { m.maxBoost = Math.round(m.maxBoost * 1.22); m.boost = m.maxBoost; m.boostRegenMult += 0.25; },
  },
  {
    id: 'armor_repair',
    name: '超硬鋼裝甲補強',
    desc: '最大 AP +18%，並立即緊急修復 35% 最大 AP。',
    apply: (m) => {
      const addAp = Math.round(m.maxAp * 0.18);
      m.maxAp += addAp;
      m.ap = Math.min(m.maxAp, m.ap + Math.round(m.maxAp * 0.35));
    },
  },
  {
    id: 'mobility_tune',
    name: '關節驅動液壓強化',
    desc: '移動與空中橫移速度 +12%，噴射閃避冷卻縮短 18%。',
    apply: (m) => { m.speedMult = Math.min(2.15, m.speedMult + 0.12); m.qbCdMult = Math.max(0.42, m.qbCdMult * 0.82); },
  },
  // Build-Defining Synergy Upgrades
  {
    id: 'qb_overdrive',
    synergy: true,
    name: '推進超頻連擊',
    desc: '推進閃避後獲得 2.2 秒超頻：主武裝不耗彈且傷害 +45% 暴擊（疊加 +20%）。',
    apply: (m) => { m.synQbOverdrive = (m.synQbOverdrive || 0) + 1; },
  },
  {
    id: 'melee_siphon',
    synergy: true,
    name: '斬擊動能回收',
    desc: '近戰擊破回復 45% 推進、重置閃避冷卻、返還 40% 副武裝冷卻並修復 35 AP（疊加增強）。',
    apply: (m) => { m.synMeleeSiphon = (m.synMeleeSiphon || 0) + 1; },
  },
  {
    id: 'chain_detonate',
    synergy: true,
    name: '反應堆連鎖爆轟',
    desc: '擊破敵機時引發電漿連鎖爆炸（傷害隨疊加與副重武裝強化提升），炸飛周遭敵軍。',
    apply: (m) => { m.synChainDetonate = (m.synChainDetonate || 0) + 1; },
  },
  {
    id: 'evade_salvo',
    synergy: true,
    name: '迴避反擊齊射',
    desc: '推進閃避時自動以武裝 1 朝最近敵軍反擊 2 發（不耗彈藥，每層 +1 發，冷卻 2.0s）。',
    apply: (m) => { m.synEvadeSalvo = (m.synEvadeSalvo || 0) + 1; },
  },
];

export const UPGRADE_VISUALS = {
  drop_a:         { icon: 'assets/ui/icon_bazooka.webp',  accent: '#ff7644', serial: 'DROP-03' },
  drop_b:         { icon: 'assets/ui/icon_bazooka.webp',  accent: '#ff7644', serial: 'DROP-04' },
  mg_power:       { icon: 'assets/ui/icon_rifle.webp',    accent: '#5cd6ff', serial: 'MOD-01' },
  axe_power:      { icon: 'assets/ui/icon_saber.webp',    accent: '#ff72b2', serial: 'MOD-02' },
  missile_salvo:  { icon: 'assets/ui/icon_missile.webp',  accent: '#ffba42', serial: 'MOD-03' },
  thruster_boost: { icon: 'assets/ui/icon_thruster.webp', accent: '#68e0ff', serial: 'MOD-04' },
  armor_repair:   { icon: 'assets/ui/icon_shield.webp',   accent: '#52e8a8', serial: 'MOD-05' },
  mobility_tune:  { icon: 'assets/ui/icon_legs.webp',     accent: '#ffce4e', serial: 'MOD-06' },
  qb_overdrive:   { icon: 'assets/ui/icon_rifle.webp',    accent: '#ffd452', serial: 'SYN-01' },
  melee_siphon:   { icon: 'assets/ui/icon_saber.webp',    accent: '#52f5c0', serial: 'SYN-02' },
  chain_detonate: { icon: 'assets/ui/icon_bazooka.webp',  accent: '#ff7048', serial: 'SYN-03' },
  evade_salvo:    { icon: 'assets/ui/icon_rifle.webp',    accent: '#6ce2ff', serial: 'SYN-04' },
};

export const BOSS_META = Object.fromEntries(
  SD_UNIT_LIST.map((u) => [
    `boss_${u.id}`,
    {
      nameZh: u.nameZh,
      labelKey: '',
      portraitKey: u.portraitKey || u.id,
      hpMult: u.tier === 'S' ? 1.15 : u.tier === 'A' ? 1.00 : 0.85,
      spd: u.tier === 'S' ? 112 : u.tier === 'A' ? 96 : 82,
      isMegaBoss: u.id === 'O16022' || u.id === 'O15019' || u.id === 'O15071' || u.id === 'O15067' || u.id === 'O15070',
    },
  ])
);

export const RIG_TINTS = {
  head:      [1.00, 0.82, 0.40, 0.72],
  torso:     [0.30, 0.66, 0.87, 0.72],
  backpack:  [0.65, 0.55, 0.98, 0.78],
  pelvis:    [0.96, 0.64, 0.38, 0.72],
  upperArmR: [0.98, 0.44, 0.52, 0.74],
  forearmR:  [0.95, 0.25, 0.38, 0.74],
  upperArmL: [0.22, 0.74, 0.97, 0.74],
  forearmL:  [0.06, 0.56, 0.85, 0.74],
  thighR:    [0.29, 0.87, 0.50, 0.72],
  shinR:     [0.98, 0.80, 0.08, 0.72],
  thighL:    [0.18, 0.78, 0.42, 0.72],
  shinL:     [0.92, 0.72, 0.05, 0.72],
  weapon:    [0.96, 0.45, 0.71, 0.80],
};

export const PILOT_COMMS_URLS = {
  kira_intro: './assets/portraits/pilot_kira_intro.webp?v=2.0',
  kira_damaged: './assets/portraits/pilot_kira_damaged.webp?v=2.0',
  kira_retreat: './assets/portraits/pilot_kira_damaged.webp?v=2.0',
  athrun_intro: './assets/portraits/pilot_athrun_intro.webp?v=2.1',
  athrun_damaged: './assets/portraits/pilot_athrun_damaged.webp?v=2.1',
  athrun_retreat: './assets/portraits/pilot_athrun_damaged.webp?v=2.1',
  creuset_intro: './assets/portraits/pilot_creuset_intro.webp?v=2.0',
  creuset_damaged: './assets/portraits/pilot_creuset_damaged.webp?v=2.0',
  creuset_retreat: './assets/portraits/pilot_creuset_damaged.webp?v=2.0',
  ea_pilot_intro: './assets/portraits/pilot_ea_intro.webp?v=2.1',
  ea_pilot_retreat: './assets/portraits/pilot_ea_damaged.webp?v=2.1',
  zaft_pilot_intro: './assets/portraits/pilot_zaft_intro.webp?v=2.1',
  zaft_pilot_retreat: './assets/portraits/pilot_zaft_damaged.webp?v=2.1',
};

// High-detail transparent titanium-silver weapon blueprint icons for V5 Cockpit HUD
export const HUD_WEAPON_KEYS = [
  'beam_rifle', 'beam_saber', 'bazooka', 'vulcan',
  'zaku_mg', 'heat_hawk', 'missile_pod', 'shotgun',
  'efsf_mg', 'beam_spray', 'asr', 'heat_saber',
  'whip', 'sturm_faust', 'scatter_beam', 'fist',
  'railgun', 'beam_cannon', 'boomerang', 'funnel',
];

export const HUD_WEAPON_EXT = {
  railgun: 'svg',
  beam_cannon: 'svg',
  boomerang: 'svg',
  funnel: 'svg',
};

export function getWeaponArtKey(unit, slotIdx, specialWeapon = null) {
  if (slotIdx === 1) {
    if (unit.missilePrimary) return 'missile_pod';
    if (unit.boomerangPrimary) return 'boomerang';
    if (unit.railgunPrimary) return 'railgun';
    if (unit.explosivePrimary) return 'bazooka';
    if (unit.shotgunPellets) return 'shotgun';
    if (unit.beam) {
      if (unit.beam.seedCannon || unit.beam.greenCannon) return 'beam_cannon';
      if (unit.beam.spray) return 'beam_spray';
      return 'beam_rifle';
    }
    return unit.faction === 'zaft' ? 'zaku_mg' : 'efsf_mg';
  }
  if (slotIdx === 2) {
    if (unit.builtin2) {
      const b2 = unit.builtin2;
      if (b2.weapon === 'shotgun') return 'shotgun';
      if (b2.weapon === 'missile') return 'missile_pod';
      if (b2.weapon === 'bazooka') return 'bazooka';
      if (b2.railgun) return 'railgun';
      if (b2.seedCannon || b2.greenCannon || b2.homingBeam || b2.weapon === 'asr') return 'beam_cannon';
      return 'beam_cannon';
    }
    if (unit.meleeStyle === 'fist') return 'fist';
    if (unit.meleeStyle === 'claw') {
      return (unit.isBeamMelee && /光束/.test(unit.meleeLabel || '')) ? 'beam_saber' : 'fist';
    }
    if (unit.meleeStyle === 'knife' || unit.isBeamMelee === false) return 'heat_saber';
    return 'beam_saber';
  }
  if (slotIdx === 3) {
    const b3 = unit.builtin3;
    const w = b3?.weapon || specialWeapon;
    if (w === 'vulcan') return 'vulcan';
    if (w === 'boomerang') return 'boomerang';
    if (w === 'rush') return 'beam_saber';
    if (w === 'funnel') return 'funnel';
    if (w === 'salvo5') return 'beam_spray';
    if (w === 'whip') return 'whip';
    if (w === 'missile') return 'missile_pod';
    if (w === 'bazooka') return 'bazooka';
    if (b3?.railgun) return 'railgun';
    if (b3?.seedCannon || b3?.greenCannon || b3?.homingBeam || w === 'asr') return 'beam_cannon';
    return 'beam_cannon';
  }
  if (slotIdx === 4) {
    const b4 = unit.builtin4;
    if (!b4) return null;
    if (b4.weapon === 'funnel' || b4.weapon === 'fatum') return 'funnel';
    if (b4.weapon === 'salvo5') return 'beam_spray';
    if (b4.weapon === 'missile') return 'missile_pod';
    if (b4.weapon === 'bazooka') return 'bazooka';
    if (b4.railgun) return 'railgun';
    return 'beam_cannon';
  }
  return null;
}
