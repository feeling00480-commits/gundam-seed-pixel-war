// Gundam SEED + SEED C.E.73 STARGAZER — 62 SD Units Registry
// Strictly 3 main weapons per unit: [1] Primary, [2] Melee, [3] Special Heavy/System (builtin3)

const FACTION_STYLE = {
  ea:   { accent: '#60a5fa', titleColor: '#bfdbfe', facLabel: 'EARTH ALLIANCE · 地球聯合軍' },
  zaft: { accent: '#f87171', titleColor: '#fecaca', facLabel: 'Z.A.F.T. · 札夫特軍' },
  orb:  { accent: '#fbbf24', titleColor: '#fde68a', facLabel: 'THREE SHIPS ALLIANCE · 三艦同盟（歐普）' },
};

const TIER_BASE = {
  S: { ap: 1620, speed: 1.42, boost: 175, regen: 1.55, dashCd: 0.62, armorPct: 15, meleeMult: 1.38 },
  A: { ap: 1340, speed: 1.24, boost: 145, regen: 1.30, dashCd: 0.78, armorPct: 10, meleeMult: 1.25 },
  B: { ap: 1120, speed: 1.13, boost: 122, regen: 1.15, dashCd: 0.88, armorPct: 6,  meleeMult: 1.12 },
  C: { ap: 930,  speed: 1.03, boost: 105, regen: 1.02, dashCd: 1.00, armorPct: 2,  meleeMult: 1.00 },
};

const BEAM_PINK = { length: 108, range: 740, speed: 1340, width: 1.15, color: [1.0, 0.24, 0.58] };
const BEAM_GREEN = { length: 108, range: 740, speed: 1340, width: 1.15, color: [0.22, 1.0, 0.52] };
const BEAM_CYAN = { length: 106, range: 740, speed: 1340, width: 1.10, color: [0.22, 0.90, 1.0] };
const BEAM_GOLD = { length: 112, range: 760, speed: 1360, width: 1.20, color: [1.0, 0.85, 0.25] };
const BEAM_PISTOL = { length: 74, range: 560, speed: 1260, width: 0.90, color: [1.0, 0.28, 0.62] };
const BEAM_SPRAY = { length: 34, range: 430, speed: 1180, width: 1.05, color: [1.0, 0.28, 0.62], spray: true };

function mkUnit({
  id, faction, tier, nameZh, nameEn, role, desc, portraitKey,
  ap, speed, boost, armorPct, meleeMult,
  rifleLabel, baseAmmo, baseDmg, baseFireCd, beam, twinPrimary, explosivePrimary, railgunPrimary, shotgunPellets,
  missilePrimary, missilePrimaryCount, missilePrimaryMesh, stargazerRings,
  primaryBurst, primaryBurstInterval,
  boomerangPrimary, boomerangCount, boomerangMesh, boomerangSlowPct, boomerangSlowDur,
  meleeLabel, meleeColor, meleeStyle = 'saber',
  w2,
  w3,
  w4,
  w3TransformModel,
  isNonHumanoid = false,
  hangarScale,
  hangarZoom,
}) {
  const fs = FACTION_STYLE[faction];
  const tb = TIER_BASE[tier];
  const mkSlotObj = (w) => ({
    weapon: w.weapon,
    name: w.name,
    short: w.short || w.name,
    ammo: w.ammo,
    dmg: w.dmg,
    cd: w.cd,
    ...(w.twin ? { twin: true } : {}),
    ...(w.count ? { count: w.count } : {}),
    ...(w.burst ? { burst: w.burst } : {}),
    ...(w.burstInterval ? { burstInterval: w.burstInterval } : {}),
    ...(w.speed ? { speed: w.speed } : {}),
    ...(w.lat ? { lat: w.lat } : {}),
    ...(w.zOff ? { zOff: w.zOff } : {}),
    ...(w.mesh ? { mesh: w.mesh } : {}),
    ...(w.slowPct ? { slowPct: w.slowPct } : {}),
    ...(w.slowDur ? { slowDur: w.slowDur } : {}),
    ...(w.beamColor ? { beamColor: w.beamColor } : {}),
    ...(w.seedCannon ? { seedCannon: true } : {}),
    ...(w.greenCannon ? { greenCannon: true } : {}),
    ...(w.homingBeam ? { homingBeam: true } : {}),
    ...(w.anchor ? { anchor: true } : {}),
    ...(w.beamBolt ? { beamBolt: true } : {}),
    ...(w.stealthDur ? { stealthDur: w.stealthDur } : {}),
    ...(w.duration ? { duration: w.duration } : {}),
    ...(w.headTwin ? { headTwin: true } : {}),
    ...(w.rushDmg ? { rushDmg: w.rushDmg } : {}),
    ...(w.rushDist ? { rushDist: w.rushDist } : {}),
    ...(w.rangeMult ? { rangeMult: w.rangeMult } : {}),
    ...(w.rushStyle ? { rushStyle: w.rushStyle } : {}),
    ...(w.hitRadius ? { hitRadius: w.hitRadius } : {}),
    ...(w.beamWidth ? { beamWidth: w.beamWidth } : {}),
    ...(w.beamLength ? { beamLength: w.beamLength } : {}),
    ...(w.railgun ? { railgun: true } : {}),
    labelKey: '', // resolved directly via unit.builtin*.short
  });
  const w2Obj = w2 ? mkSlotObj(w2) : null;
  const resolvedMeleeLabel = w2Obj ? w2Obj.name : meleeLabel;
  const isBeamMelee = w2Obj
    ? false
    : (/光束|斬艦|對艦/.test(resolvedMeleeLabel) || ((/巴庫|拉寇/.test(nameZh)) && /獠牙|爪/.test(resolvedMeleeLabel)));
  const resolvedMeleeColor = isBeamMelee ? (meleeColor || [1.0, 0.36, 0.64]) : [0.78, 0.82, 0.86];
  const w3Obj = mkSlotObj(w3);
  const w4Obj = w4 ? mkSlotObj(w4) : null;
  return {
    id,
    code: id,
    faction,
    tier,
    nameZh,
    nameEn,
    unitName: `${id} // ${nameZh}`,
    role: role || `${tier} 級機體 · ${nameEn}`,
    desc: desc || `${nameZh}（${nameEn}）。配置 ${w4Obj ? '4' : '3'} 種原廠武裝：${rifleLabel}／${resolvedMeleeLabel}／${w3Obj.name}${w4Obj ? `／${w4Obj.name}` : ''}。`,
    titleColor: fs.titleColor,
    accent: fs.accent,
    facLabel: fs.facLabel,
    portraitKey: portraitKey || id,
    hasSpecialWeapons: false,
    noSubWeapon: true,
    baseAp: ap ?? tb.ap,
    speed: speed ?? tb.speed,
    boost: boost ?? tb.boost,
    regen: tb.regen,
    dashCd: tb.dashCd,
    armorPct: armorPct ?? tb.armorPct,
    meleeMult: meleeMult ?? tb.meleeMult,
    rifleLabel,
    baseAmmo,
    baseDmg,
    baseFireCd,
    ...(beam ? { beam } : {}),
    ...(twinPrimary ? { twinPrimary: true } : {}),
    ...(explosivePrimary ? { explosivePrimary: true } : {}),
    ...(railgunPrimary ? { railgunPrimary: true } : {}),
    ...(shotgunPellets ? { shotgunPellets } : {}),
    ...(missilePrimary ? { missilePrimary: true, missilePrimaryCount: missilePrimaryCount || 1, missilePrimaryMesh: missilePrimaryMesh || '1312' } : {}),
    ...(stargazerRings ? { stargazerRings: true } : {}),
    ...(primaryBurst ? { primaryBurst, primaryBurstInterval: primaryBurstInterval || 0.08 } : {}),
    ...(boomerangPrimary ? { boomerangPrimary: true, boomerangCount: boomerangCount || 2, boomerangMesh: boomerangMesh || '1313', boomerangSlowPct: boomerangSlowPct ?? 0.25, boomerangSlowDur: boomerangSlowDur ?? 3.0 } : {}),
    meleeLabel: resolvedMeleeLabel,
    meleeColor: resolvedMeleeColor,
    meleeStyle,
    isBeamMelee,
    ...(w2Obj ? { builtin2: w2Obj } : {}),
    builtin3: w3Obj,
    ...(w4Obj ? { builtin4: w4Obj } : {}),
    ...(w3TransformModel ? { w3TransformModel } : {}),
    isNonHumanoid,
    ...(hangarScale ? { hangarScale } : {}),
    ...(hangarZoom ? { hangarZoom } : {}),
  };
}

export const SD_UNIT_LIST = [
  // ======================== 地球聯合軍（聯合 · EA · 13 台） ========================
  mkUnit({
    id: 'O15110', faction: 'ea', tier: 'S', nameZh: '完美攻擊鋼彈', nameEn: 'PERFECT STRIKE GUNDAM',
    rifleLabel: '350mm 連裝機砲', baseAmmo: 46, baseDmg: 56, baseFireCd: 0.135,
    meleeLabel: '斬艦刀三連斬', meleeColor: [0.35, 0.92, 1.0], meleeMult: 1.50,
    w3: { weapon: 'boomerang', name: '光束迴力鏢（追蹤・緩速）', short: '追蹤迴力鏢', ammo: 3, dmg: 165, cd: 5.0, count: 2, speed: 460, slowPct: 0.25, slowDur: 3.0, mesh: '1313' },
    w4: { weapon: 'asr', name: '320mm 阿格尼超高衝擊砲', short: '阿格尼砲', ammo: 2, dmg: 500, cd: 6.2, speed: 1080, seedCannon: true, beamWidth: 2.4, beamLength: 210 },
  }),
  mkUnit({
    id: 'O15003', faction: 'ea', tier: 'A', nameZh: '攻擊鋼彈', nameEn: 'STRIKE GUNDAM',
    rifleLabel: '高能光束步槍', baseAmmo: 12, baseDmg: 225, baseFireCd: 0.68, beam: BEAM_PINK,
    meleeLabel: '破甲者匕首連斬', meleeColor: [0.82, 0.90, 1.0], meleeStyle: 'knife',
    w3: { weapon: 'vulcan', name: '75mm 頭部火神砲', short: '頭部火神砲', ammo: 99, dmg: 10, cd: 3.5, duration: 2.8, burstInterval: 0.082, speed: 680, headTwin: true },
  }),
  mkUnit({
    id: 'O15011', faction: 'ea', tier: 'A', nameZh: '翔翼型攻擊鋼彈', nameEn: 'AILE STRIKE',
    speed: 1.32, boost: 155,
    rifleLabel: '高能光束步槍', baseAmmo: 12, baseDmg: 240, baseFireCd: 0.62, beam: BEAM_PINK,
    meleeLabel: '光束軍刀三連斬', meleeColor: [1.0, 0.36, 0.66],
    w3: { weapon: 'vulcan', name: '75mm 頭部火神砲', short: '頭部火神砲', ammo: 99, dmg: 10, cd: 3.5, duration: 2.8, burstInterval: 0.082, speed: 680, headTwin: true },
  }),
  mkUnit({
    id: 'O15013', faction: 'ea', tier: 'A', nameZh: '巨劍型攻擊鋼彈', nameEn: 'SWORD STRIKE',
    rifleLabel: '光束迴力鏢（追蹤・緩速）', baseAmmo: 6, baseDmg: 155, baseFireCd: 0.78,
    boomerangPrimary: true, boomerangCount: 2, boomerangMesh: '1313', boomerangSlowPct: 0.25, boomerangSlowDur: 3.0,
    meleeLabel: '施維特格維爾斬艦刀', meleeColor: [0.30, 0.95, 1.0], meleeMult: 1.58,
    w3: { weapon: 'whip', name: '火箭錨（潘瑟鐵爪）', short: '火箭錨', ammo: 99, dmg: 185, cd: 4.5, anchor: true },
  }),
  mkUnit({
    id: 'O15001', faction: 'ea', tier: 'A', nameZh: '巨砲型攻擊鋼彈', nameEn: 'LAUNCHER STRIKE',
    rifleLabel: '350mm 連裝機砲', baseAmmo: 44, baseDmg: 52, baseFireCd: 0.14,
    w2: { weapon: 'missile', name: '肩部 6 連裝導彈', short: '6連導彈', ammo: 3, dmg: 72, cd: 6.0, count: 6 },
    w3: { weapon: 'asr', name: '320mm 阿格尼超高衝擊砲', short: '阿格尼砲', ammo: 2, dmg: 500, cd: 6.0, speed: 1060, seedCannon: true, beamWidth: 2.4, beamLength: 210 },
  }),
  mkUnit({
    id: 'O15016', faction: 'ea', tier: 'A', nameZh: '瘟神鋼彈', nameEn: 'CALAMITY GUNDAM',
    portraitKey: 'O15015',
    ap: 1420, armorPct: 12,
    rifleLabel: '115mm 二連裝衝角砲（3連射）', baseAmmo: 10, baseDmg: 34, baseFireCd: 0.62, twinPrimary: true, primaryBurst: 3, primaryBurstInterval: 0.08,
    w2: { weapon: 'bazooka', name: '337mm 電漿脫殼式火箭砲', short: '電漿火箭砲', ammo: 4, dmg: 300, cd: 5.8 },
    w3: { weapon: 'asr', name: '125mm 二連裝高能量長射程光束砲', short: '雙高能光束砲', ammo: 2, dmg: 250, cd: 6.6, twin: true, speed: 1080, greenCannon: true, beamColor: [0.24, 1.0, 0.50], beamWidth: 1.72, beamLength: 215 },
  }),
  mkUnit({
    id: 'O15022', faction: 'ea', tier: 'A', nameZh: '侵略鋼彈', nameEn: 'RAIDER GUNDAM',
    speed: 1.30,
    rifleLabel: '100mm 雙聯裝機砲', baseAmmo: 42, baseDmg: 32, baseFireCd: 0.13, twinPrimary: true,
    meleeLabel: '碎球鎚三連重擊', meleeColor: [1.0, 0.56, 0.20], meleeStyle: 'fist',
    w3: { weapon: 'asr', name: '口部超高能光束砲', short: '口部能量砲', ammo: 2, dmg: 430, cd: 6.2, speed: 1020, seedCannon: true, beamWidth: 2.3, beamLength: 200 },
  }),
  mkUnit({
    id: 'O15029', faction: 'ea', tier: 'A', nameZh: '禁斷鋼彈', nameEn: 'FORBIDDEN GUNDAM',
    ap: 1390, armorPct: 13,
    rifleLabel: '88mm 雙聯裝磁軌砲', baseAmmo: 6, baseDmg: 145, baseFireCd: 0.62, railgunPrimary: true, twinPrimary: true,
    meleeLabel: '重鐮斬擊三連斬', meleeColor: [1.0, 0.28, 0.32], meleeMult: 1.42,
    w3: { weapon: 'asr', name: '誘導電漿光束砲', short: '誘導電漿砲', ammo: 2, dmg: 510, cd: 5.8, speed: 980, homingBeam: true, beamColor: [1.0, 0.14, 0.22], beamWidth: 2.15, beamLength: 220 },
  }),
  mkUnit({
    id: 'O15077', faction: 'ea', tier: 'A', nameZh: '漆黑攻擊鋼彈', nameEn: 'STRIKE NOIR GUNDAM',
    portraitKey: 'O15053',
    speed: 1.32, boost: 155,
    rifleLabel: '雙管光束手槍', baseAmmo: 16, baseDmg: 88, baseFireCd: 0.39, beam: BEAM_SPRAY, twinPrimary: true,
    meleeLabel: '斬艦刀二刀流', meleeColor: [0.85, 0.38, 1.0], meleeMult: 1.45,
    w3: { weapon: 'asr', name: '雙連裝線性磁軌砲', short: '雙線性砲', ammo: 3, dmg: 185, cd: 6.0, twin: true, speed: 1120, railgun: true },
  }),
  mkUnit({
    id: 'O15051', faction: 'ea', tier: 'A', nameZh: '蔚藍決鬥鋼彈', nameEn: 'BLU DUEL GUNDAM',
    rifleLabel: 'M7G2 型收納式光束槍', baseAmmo: 16, baseDmg: 90, baseFireCd: 0.39, beam: BEAM_SPRAY, twinPrimary: true,
    meleeLabel: '光束軍刀三連斬', meleeColor: [1.0, 0.36, 0.66],
    w3: { weapon: 'asr', name: 'M443 型「蠍子」機動磁軌砲', short: '蠍子磁軌砲', ammo: 3, dmg: 350, cd: 5.8, speed: 1120, railgun: true },
  }),
  mkUnit({
    id: 'O15063', faction: 'ea', tier: 'A', nameZh: '翠綠暴風鋼彈', nameEn: 'VERDE BUSTER GUNDAM',
    portraitKey: 'O15052',
    ap: 1400, armorPct: 12,
    rifleLabel: 'M9009B 複合刺刀裝備型光束步槍 ×2', baseAmmo: 12, baseDmg: 108, baseFireCd: 0.56, beam: BEAM_GREEN, twinPrimary: true,
    w2: { weapon: 'asr', name: '94mm 高能量光束加農炮（左肩）', short: '94mm 光束炮', ammo: 3, dmg: 380, cd: 6.2, speed: 1080, seedCannon: true, beamWidth: 2.3, beamLength: 215 },
    w3: { weapon: 'asr', name: '350mm 發射器（右肩）', short: '350mm 磁軌砲', ammo: 3, dmg: 350, cd: 6.0, speed: 1120, railgun: true },
  }),
  mkUnit({
    id: 'O15004', faction: 'ea', tier: 'C', nameZh: '攻擊刃', nameEn: 'STRIKE DAGGER',
    rifleLabel: '57mm 光束步槍', baseAmmo: 12, baseDmg: 160, baseFireCd: 0.64, beam: BEAM_PINK,
    meleeLabel: '光束軍刀三連斬', meleeColor: [1.0, 0.36, 0.66],
    w3: { weapon: 'vulcan', name: '75mm 頭部火神砲', short: '頭部火神砲', ammo: 99, dmg: 8, cd: 3.5, duration: 2.8, burstInterval: 0.082, speed: 680, headTwin: true },
  }),
  mkUnit({
    id: 'O15086', faction: 'ea', tier: 'C', nameZh: '105 屠殺刃', nameEn: '105 SLAUGHTER DAGGER',
    rifleLabel: '高能光束步槍', baseAmmo: 12, baseDmg: 175, baseFireCd: 0.60, beam: BEAM_PINK,
    meleeLabel: '光束軍刀三連斬', meleeColor: [1.0, 0.36, 0.66],
    w3: { weapon: 'asr', name: '雙連裝磁軌砲', short: '雙磁軌砲', ammo: 3, dmg: 145, cd: 6.2, twin: true, speed: 1040, railgun: true },
  }),

  // ======================== 三艦同盟（歐普 · ORB · 6 台精選） ========================
  mkUnit({
    id: 'O15019', faction: 'orb', tier: 'S', nameZh: '自由鋼彈', nameEn: 'FREEDOM GUNDAM',
    ap: 1650, speed: 1.46, boost: 180,
    rifleLabel: '天狼座光束步槍', baseAmmo: 12, baseDmg: 295, baseFireCd: 0.56, beam: BEAM_PINK,
    meleeLabel: '蜥蜴光束軍刀', meleeColor: [1.0, 0.34, 0.68], meleeMult: 1.42,
    w3: { weapon: 'asr', name: '旗魚式雙連裝磁軌砲', short: '旗魚磁軌砲', ammo: 3, dmg: 215, cd: 5.8, twin: true, speed: 1120, railgun: true },
    w4: { weapon: 'asr', name: 'M100「鯨式」電漿收束光束砲', short: '鯨式電漿砲', ammo: 2, dmg: 265, cd: 6.8, twin: true, seedCannon: true, beamWidth: 2.35, beamLength: 235 },
  }),
  mkUnit({
    id: 'O15067', faction: 'orb', tier: 'S', nameZh: '自由鋼彈（流星裝備）', nameEn: 'FREEDOM GUNDAM (METEOR)',
    ap: 1780, speed: 1.40, boost: 185, armorPct: 16,
    rifleLabel: '93.7cm 高能收束火線砲', baseAmmo: 6, baseDmg: 175, baseFireCd: 0.68,
    beam: { width: 1.65, length: 225, speed: 1120, range: 560, color: [0.22, 1.0, 0.48], greenCannon: true, holdDur: 0.24 }, twinPrimary: true,
    meleeLabel: 'MA-X200 型光束軍刀', meleeColor: [1.0, 0.32, 0.80], meleeMult: 1.62,
    w3: { weapon: 'missile', name: '60cm 反艦飛彈發射管', short: '反艦飛彈', ammo: 4, dmg: 48, cd: 5.0, count: 16 },
    w4: { weapon: 'asr', name: '120cm 高能收束火線砲', short: '120cm火線砲', ammo: 2, dmg: 270, cd: 6.8, twin: true, seedCannon: true, beamWidth: 2.55, beamLength: 250 },
  }),
  mkUnit({
    id: 'O15071', faction: 'orb', tier: 'S', nameZh: '正義鋼彈', nameEn: 'JUSTICE GUNDAM',
    portraitKey: 'O15017',
    ap: 1650, speed: 1.48, boost: 182,
    rifleLabel: '天狼座光束步槍', baseAmmo: 12, baseDmg: 285, baseFireCd: 0.56, beam: BEAM_PINK,
    meleeLabel: '雙頭光束軍刀', meleeColor: [1.0, 0.32, 0.72], meleeMult: 1.52,
    w3: { weapon: 'boomerang', name: '光束迴力鏢（追蹤・緩速）', short: '追蹤迴力鏢', ammo: 3, dmg: 190, cd: 4.8, count: 2, speed: 460, slowPct: 0.25, slowDur: 3.0, mesh: '2226' },
    w4: { weapon: 'fatum', name: 'Fatum-00 飛行背包', short: 'Fatum-00', ammo: 1, rushDmg: 220, dmg: 44, cd: 10.5, duration: 6.0, rushDist: 165, beamColor: [0.24, 1.0, 0.50] },
  }),
  mkUnit({
    id: 'O15070', faction: 'orb', tier: 'S', nameZh: '正義鋼彈（流星裝備）', nameEn: 'JUSTICE GUNDAM (METEOR)',
    ap: 1780, speed: 1.42, boost: 185, armorPct: 16,
    rifleLabel: '93.7cm 高能收束火線砲', baseAmmo: 6, baseDmg: 175, baseFireCd: 0.68,
    beam: { width: 1.65, length: 225, speed: 1120, range: 560, color: [0.22, 1.0, 0.48], greenCannon: true, holdDur: 0.24 }, twinPrimary: true,
    meleeLabel: 'MA-X200 型光束軍刀', meleeColor: [1.0, 0.36, 0.92], meleeMult: 1.62,
    w3: { weapon: 'missile', name: '60cm 反艦飛彈發射管', short: '反艦飛彈', ammo: 4, dmg: 48, cd: 5.0, count: 16 },
    w4: { weapon: 'asr', name: '120cm 高能收束火線砲', short: '120cm火線砲', ammo: 2, dmg: 270, cd: 6.8, twin: true, seedCannon: true, beamWidth: 2.55, beamLength: 250 },
  }),
  mkUnit({
    id: 'O15056', faction: 'orb', tier: 'A', nameZh: '翔翼攻擊（穆專用機）', nameEn: 'AILE STRIKE (MU LA FLAGA CUSTOM)',
    speed: 1.34, boost: 158,
    rifleLabel: '高能光束步槍', baseAmmo: 12, baseDmg: 250, baseFireCd: 0.60, beam: BEAM_PINK,
    meleeLabel: '光束軍刀三連斬', meleeColor: [1.0, 0.36, 0.66],
    w3: { weapon: 'bazooka', name: '350mm 火箭筒', short: '火箭筒', ammo: 3, dmg: 350, cd: 6.0 },
  }),
  mkUnit({
    id: 'O15005', faction: 'orb', tier: 'C', nameZh: 'M1 異端', nameEn: 'M1 ASTRAY',
    rifleLabel: '71 式光束步槍', baseAmmo: 12, baseDmg: 165, baseFireCd: 0.62, beam: BEAM_PINK,
    meleeLabel: '70 式光束軍刀', meleeColor: [1.0, 0.36, 0.66],
    w3: { weapon: 'vulcan', name: '75mm 頭部火神砲', short: '頭部火神砲', ammo: 99, dmg: 8, cd: 3.5, duration: 2.8, burstInterval: 0.082, speed: 680, headTwin: true },
  }),

  // ======================== 札夫特（ZAFT · 22 台，含觀星者） ========================
  mkUnit({
    id: 'O16022', faction: 'zaft', tier: 'S', nameZh: '神意鋼彈', nameEn: 'PROVIDENCE GUNDAM',
    ap: 1720, speed: 1.40, boost: 178, armorPct: 16,
    rifleLabel: '審判光束步槍', baseAmmo: 12, baseDmg: 300, baseFireCd: 0.58, beam: BEAM_GREEN,
    meleeLabel: '大型複合光束軍刀', meleeColor: [0.35, 1.0, 0.50], meleeMult: 1.46,
    w3: { weapon: 'salvo5', name: '龍騎兵齊射（5管光束噴槍）', short: '龍騎兵齊射', ammo: 4, dmg: 85, cd: 4.8, count: 5, beamColor: [0.24, 1.0, 0.50] },
    w4: { weapon: 'funnel', name: '龍騎兵系統（DRAGOON）', short: '龍騎兵系統', ammo: 1, dmg: 38, cd: 12.0, duration: 10.0, count: 8, beamColor: [0.24, 1.0, 0.50] },
  }),
  mkUnit({
    id: 'O15059', faction: 'zaft', tier: 'A', nameZh: '觀星者鋼彈', nameEn: 'STARGAZER GUNDAM',
    ap: 1360, speed: 1.36, boost: 160,
    rifleLabel: 'KMS71/J 型光束手槍', baseAmmo: 16, baseDmg: 175, baseFireCd: 0.42,
    beam: { length: 34, range: 430, speed: 1180, width: 1.05, color: [0.24, 1.0, 0.68], spray: true },
    meleeLabel: '光輪光束切割', meleeColor: [0.28, 1.0, 0.56], meleeMult: 1.38, stargazerRings: true,
    w3: { weapon: 'rush', rushStyle: 'stargazer', name: '光輝傳遞者', short: '光輝傳遞者', ammo: 99, dmg: 430, hitRadius: 52, cd: 4.8, duration: 0.28, speed: 500 },
  }),
  mkUnit({
    id: 'O16008', faction: 'zaft', tier: 'A', nameZh: '神盾鋼彈', nameEn: 'AEGIS GUNDAM',
    speed: 1.30,
    rifleLabel: '60mm 高能光束步槍', baseAmmo: 12, baseDmg: 235, baseFireCd: 0.60, beam: BEAM_GREEN,
    meleeLabel: '四肢光束軍刀亂舞', meleeColor: [1.0, 0.34, 0.68], meleeMult: 1.42,
    w3TransformModel: 'O16009',
    w3: { weapon: 'asr', name: '海妖魔獸腹部光束砲', short: '海妖魔獸砲', ammo: 2, dmg: 520, cd: 5.8, speed: 1040, seedCannon: true, beamWidth: 2.4, beamLength: 210 },
  }),
  mkUnit({
    id: 'O16010', faction: 'zaft', tier: 'A', nameZh: '決鬥鋼彈', nameEn: 'DUEL GUNDAM',
    rifleLabel: '57mm 高能光束步槍', baseAmmo: 12, baseDmg: 230, baseFireCd: 0.62, beam: BEAM_GREEN,
    meleeLabel: '光束軍刀三連斬', meleeColor: [1.0, 0.36, 0.66],
    w3: { weapon: 'bazooka', name: '175mm 榴彈砲', short: '175mm 榴彈砲', ammo: 3, dmg: 330, cd: 5.8 },
  }),
  mkUnit({
    id: 'O16011', faction: 'zaft', tier: 'A', nameZh: '決鬥鋼彈（突擊護甲）', nameEn: 'DUEL GUNDAM ASSAULTSHROUD',
    ap: 1410, armorPct: 12,
    rifleLabel: '57mm 高能光束步槍', baseAmmo: 12, baseDmg: 240, baseFireCd: 0.60, beam: BEAM_GREEN,
    meleeLabel: '光束軍刀三連斬', meleeColor: [1.0, 0.36, 0.66],
    w3: { weapon: 'asr', name: '「破壞神（Shiva）」115mm 電磁軌道砲', short: '破壞神磁軌砲', ammo: 3, dmg: 360, cd: 5.8, speed: 1120, railgun: true },
  }),
  mkUnit({
    id: 'O16012', faction: 'zaft', tier: 'A', nameZh: '暴風鋼彈', nameEn: 'BUSTER GUNDAM',
    ap: 1380, armorPct: 11,
    rifleLabel: '超高衝擊長射程狙擊步槍', baseAmmo: 5, baseDmg: 330, baseFireCd: 1.05,
    beam: { length: 215, range: 600, speed: 1120, width: 1.72, color: [0.24, 1.0, 0.50], greenCannon: true, holdDur: 0.26 },
    w2: { weapon: 'shotgun', name: '對裝甲霰彈砲', short: '對裝甲霰彈', ammo: 4, dmg: 38, cd: 5.4, count: 9, rangeMult: 1.5 },
    w3: { weapon: 'missile', name: '6 連裝導彈發射箱', short: '6連導彈', ammo: 3, dmg: 72, cd: 6.0, count: 6 },
  }),
  mkUnit({
    id: 'O16013', faction: 'zaft', tier: 'A', nameZh: '電擊鋼彈', nameEn: 'BLITZ GUNDAM',
    speed: 1.32, boost: 154,
    rifleLabel: '盾載光束步槍', baseAmmo: 12, baseDmg: 225, baseFireCd: 0.60, beam: BEAM_GREEN,
    meleeLabel: '光束軍刀三連斬', meleeColor: [1.0, 0.36, 0.66], meleeMult: 1.35,
    w3: {
      weapon: 'asr',
      name: '3 連裝「槍騎兵標槍」＋海市蜃樓隱形 (5s)',
      short: '槍騎兵・海市蜃樓',
      ammo: 1,
      dmg: 135,
      cd: 16.0,
      burst: 3,
      burstInterval: 0.085,
      speed: 1120,
      railgun: true,
      mesh: '1309',
      slowPct: 0.20,
      slowDur: 3.0,
      stealthDur: 5.0,
    },
  }),
  mkUnit({
    id: 'O16001', faction: 'zaft', tier: 'B', nameZh: '拉寇', nameEn: 'LAGOWE',
    isNonHumanoid: true, hangarScale: 1.0, hangarZoom: 2.3,
    rifleLabel: '雙管光束砲', baseAmmo: 12, baseDmg: 100, baseFireCd: 0.60, beam: BEAM_GREEN, twinPrimary: true,
    meleeLabel: '雙頭光束獠牙', meleeColor: [1.0, 0.55, 0.25], meleeStyle: 'claw',
    w3: { weapon: 'rush', name: '光束牙突擊衝刺', short: '光束牙衝刺', ammo: 99, dmg: 340, hitRadius: 42, cd: 5.0, duration: 0.24, speed: 480 },
  }),
  mkUnit({
    id: 'O16003', faction: 'zaft', tier: 'B', nameZh: '席古', nameEn: 'CGUE',
    rifleLabel: '76mm 重突擊機槍', baseAmmo: 44, baseDmg: 34, baseFireCd: 0.088,
    meleeLabel: '重斬刀三連斬', meleeColor: [0.85, 0.92, 1.0],
    w3: { weapon: 'vulcan', name: '28mm 盾載連裝格林機砲', short: '盾載格林砲', ammo: 99, dmg: 18, cd: 3.8, duration: 1.02, burstInterval: 0.052, speed: 740, headTwin: false },
  }),
  mkUnit({
    id: 'O16006', faction: 'zaft', tier: 'B', nameZh: '蓋茲', nameEn: 'GuAIZ',
    rifleLabel: '光束步槍', baseAmmo: 12, baseDmg: 205, baseFireCd: 0.62, beam: BEAM_GREEN,
    meleeLabel: '光束爪連斬', meleeColor: [1.0, 0.36, 0.66],
    w3: { weapon: 'bazooka', name: '175mm 榴彈砲', short: '175mm 榴彈砲', ammo: 3, dmg: 310, cd: 5.8 },
  }),
  mkUnit({
    id: 'O16007', faction: 'zaft', tier: 'B', nameZh: '蓋茲（指揮官機）', nameEn: 'GuAIZ (COMMANDER TYPE)',
    ap: 1180, speed: 1.18,
    rifleLabel: '高能光束步槍', baseAmmo: 12, baseDmg: 215, baseFireCd: 0.58, beam: BEAM_GREEN,
    meleeLabel: '光束爪連斬', meleeColor: [1.0, 0.36, 0.66],
    w3: { weapon: 'whip', name: 'EEQ7R 延展制動器', short: '延展制動器', ammo: 99, dmg: 170, cd: 4.5, anchor: true },
  }),
  mkUnit({
    id: 'O16043', faction: 'zaft', tier: 'B', nameZh: '基恩（米蓋爾專用機）', nameEn: 'GINN (MIGUEL CUSTOM)',
    ap: 1160, speed: 1.18, boost: 128,
    rifleLabel: '76mm 重突擊機槍', baseAmmo: 44, baseDmg: 35, baseFireCd: 0.084,
    meleeLabel: '重斬刀三連斬', meleeColor: [1.0, 0.62, 0.25], meleeMult: 1.22,
    w3: { weapon: 'missile', name: '帕爾杜斯 3 連裝飛彈', short: '3連飛彈', ammo: 3, dmg: 105, cd: 5.8, count: 3 },
  }),
  mkUnit({
    id: 'O16052', faction: 'zaft', tier: 'B', nameZh: '地獄犬型巴庫獵犬', nameEn: 'KERBEROS BuCUE HOUND',
    isNonHumanoid: true, hangarScale: 1.0, hangarZoom: 2.3,
    rifleLabel: '雙連裝光束砲', baseAmmo: 12, baseDmg: 104, baseFireCd: 0.60, beam: BEAM_GREEN, twinPrimary: true,
    meleeLabel: '地獄犬光束獠牙', meleeColor: [1.0, 0.36, 0.66], meleeStyle: 'claw',
    w3: { weapon: 'rush', name: '光束牙突擊衝刺', short: '光束牙衝刺', ammo: 99, dmg: 340, hitRadius: 42, cd: 5.0, duration: 0.24, speed: 480 },
  }),
  mkUnit({
    id: 'O16059', faction: 'zaft', tier: 'B', nameZh: '地獄犬型巴庫（亞歷克機）', nameEn: 'KERBEROS BuCUE HOUND (ALEC CUSTOM)',
    isNonHumanoid: true, hangarScale: 1.0, hangarZoom: 2.3,
    ap: 1180, speed: 1.20,
    rifleLabel: '高能光束砲', baseAmmo: 12, baseDmg: 108, baseFireCd: 0.60, beam: BEAM_GREEN, twinPrimary: true,
    meleeLabel: '地獄犬光束獠牙', meleeColor: [0.35, 1.0, 0.55], meleeStyle: 'claw',
    w3: { weapon: 'rush', name: '光束牙突擊衝刺', short: '光束牙衝刺', ammo: 99, dmg: 340, hitRadius: 42, cd: 5.0, duration: 0.24, speed: 480 },
  }),
  mkUnit({
    id: 'O16002', faction: 'zaft', tier: 'C', nameZh: '基恩（特火重粒子砲）', nameEn: 'GINN',
    rifleLabel: '76mm 重突擊機槍', baseAmmo: 36, baseDmg: 28, baseFireCd: 0.095,
    meleeLabel: '重斬刀三連斬', meleeColor: [0.80, 0.88, 0.96],
    w3: { weapon: 'asr', name: '特火重粒子砲', short: '特火重粒子砲', ammo: 2, dmg: 410, cd: 5.8, speed: 1020, greenCannon: true, beamColor: [0.24, 1.0, 0.50], beamWidth: 1.78, beamLength: 205 },
  }),
  mkUnit({
    id: 'O16015', faction: 'zaft', tier: 'C', nameZh: '基恩（帕爾杜斯）', nameEn: 'GINN (PARDUS)',
    rifleLabel: '76mm 重突擊機槍', baseAmmo: 36, baseDmg: 28, baseFireCd: 0.095,
    meleeLabel: '重斬刀三連斬', meleeColor: [0.80, 0.88, 0.96],
    w3: { weapon: 'missile', name: '帕爾杜斯飛彈莢艙', short: '飛彈莢艙', ammo: 3, dmg: 85, cd: 6.0, count: 4 },
  }),
  mkUnit({
    id: 'O16042', faction: 'zaft', tier: 'C', nameZh: '基恩（D裝備）', nameEn: 'GINN (D EQUIPMENT)',
    rifleLabel: 'M66 犬式短距離誘導彈發射筒', baseAmmo: 8, baseDmg: 155, baseFireCd: 0.56, missilePrimary: true, missilePrimaryCount: 1, missilePrimaryMesh: '4262',
    meleeLabel: '重斬刀三連斬', meleeColor: [0.80, 0.88, 0.96],
    w3: { weapon: 'missile', name: 'M68 雄豹 3 連裝短距離誘導彈', short: '雄豹誘導彈', ammo: 3, dmg: 68, cd: 6.2, count: 6 },
  }),
  mkUnit({
    id: 'O16014', faction: 'zaft', tier: 'C', nameZh: '札烏特', nameEn: 'ZuOOT',
    isNonHumanoid: true, hangarScale: 1.0, hangarZoom: 2.35,
    rifleLabel: '雙聯裝機關砲', baseAmmo: 38, baseDmg: 24, baseFireCd: 0.14, twinPrimary: true,
    meleeLabel: '砲架衝撞', meleeColor: [1.0, 0.72, 0.28], meleeStyle: 'fist',
    w3: { weapon: 'bazooka', name: '雙連裝加農砲', short: '雙加農砲', ammo: 3, dmg: 145, cd: 6.2, twin: true },
  }),
  mkUnit({
    id: 'O16017', faction: 'zaft', tier: 'C', nameZh: '巴庫（13連裝飛彈艙裝備）', nameEn: 'BuCUE',
    isNonHumanoid: true, hangarScale: 1.0, hangarZoom: 2.3,
    rifleLabel: '400mm 口徑 13 連裝飛彈', baseAmmo: 7, baseDmg: 105, baseFireCd: 0.62, missilePrimary: true, missilePrimaryCount: 2, missilePrimaryMesh: '1312',
    meleeLabel: '前爪突擊', meleeColor: [0.95, 0.75, 0.35], meleeStyle: 'claw',
    w3: { weapon: 'rush', name: '光束牙突擊衝刺', short: '光束牙衝刺', ammo: 99, dmg: 300, hitRadius: 42, cd: 5.0, duration: 0.24, speed: 480 },
  }),
  mkUnit({
    id: 'O16020', faction: 'zaft', tier: 'C', nameZh: '巴庫（雙管磁軌砲）', nameEn: 'BuCUE (2*RAIL GUN)',
    isNonHumanoid: true, hangarScale: 1.0, hangarZoom: 2.3,
    rifleLabel: '450mm 2 連裝磁軌砲', baseAmmo: 6, baseDmg: 115, baseFireCd: 0.62, railgunPrimary: true, twinPrimary: true,
    meleeLabel: '前爪突擊', meleeColor: [0.95, 0.75, 0.35], meleeStyle: 'claw',
    w3: { weapon: 'rush', name: '光束牙突擊衝刺', short: '光束牙衝刺', ammo: 99, dmg: 300, hitRadius: 42, cd: 5.0, duration: 0.24, speed: 480 },
  }),
  mkUnit({
    id: 'O16019', faction: 'zaft', tier: 'C', nameZh: '迪恩', nameEn: 'DINN',
    speed: 1.12, boost: 116,
    rifleLabel: '連裝突擊霰彈砲', baseAmmo: 8, baseDmg: 18, baseFireCd: 0.56, shotgunPellets: 7,
    meleeLabel: '格鬥鉤爪', meleeColor: [0.80, 0.90, 1.0], meleeStyle: 'claw',
    w3: { weapon: 'missile', name: '空對地飛彈', short: '空對地飛彈', ammo: 3, dmg: 88, cd: 6.0, count: 4 },
  }),
  mkUnit({
    id: 'O16021', faction: 'zaft', tier: 'C', nameZh: '佐諾', nameEn: 'ZNO',
    ap: 980, armorPct: 6,
    rifleLabel: '音速魚雷砲', baseAmmo: 6, baseDmg: 195, baseFireCd: 0.70, explosivePrimary: true,
    meleeLabel: '爪擊三連斬', meleeColor: [0.35, 0.90, 1.0], meleeStyle: 'claw',
    w3: { weapon: 'asr', name: '胸部熱能光束砲', short: '熱能砲', ammo: 4, dmg: 265, cd: 5.0, speed: 1320, beamBolt: true, beamColor: [0.22, 1.0, 0.52], beamWidth: 1.55, beamLength: 138 },
  }),
];

export const SD_UNITS = Object.fromEntries(SD_UNIT_LIST.map((u) => [u.id, u]));

// Enemy spawn pools when playing AS each faction
// - mooks: all C-rank opposing units
// - bosses: all A-rank opposing units
// - megaSquads: exact scripted SEED team formations on Mega-Boss waves (enc % 3 === 0)
// - freedomIntrudeChance: 30% Freedom Gundam (O15019) intrusion on every boss wave (EA / ZAFT)
export const SD_FACTION_POOLS = {
  ea: {
    enemyFaction: 'zaft',
    mooks: ['O16002', 'O16015', 'O16042', 'O16014', 'O16017', 'O16020', 'O16019', 'O16021'],
    bEscorts: ['O16001', 'O16003', 'O16006', 'O16007', 'O16043', 'O16052', 'O16059'],
    bosses: ['O16008', 'O16010', 'O16011', 'O16012', 'O16013', 'O15059'],
    megaSquads: [
      { label: '札夫特四小強', members: ['O16008', 'O16011', 'O16012', 'O16013'] },
      { label: '神意鋼彈精銳隊', leader: 'O16022', bEscortCount: 3 },
    ],
    megaBoss: 'O16022', // 神意鋼彈
    freedomIntrudeChance: 0.30,
  },
  zaft: {
    enemyFaction: 'ea',
    mooks: ['O15004', 'O15086'],
    bEscorts: [],
    bosses: ['O15003', 'O15011', 'O15013', 'O15001', 'O15016', 'O15022', 'O15029', 'O15077', 'O15051', 'O15063'],
    megaSquads: [
      { label: '聯合三小強', members: ['O15029', 'O15022', 'O15016'] },
      { label: '幻痛三人組', members: ['O15077', 'O15051', 'O15063'] },
    ],
    megaBoss: 'O15029', // 禁斷鋼彈
    freedomIntrudeChance: 0.30,
  },
  orb: {
    dualFaction: true,
    mooksEa: ['O15004', 'O15086'],
    mooksZaft: ['O16002', 'O16015', 'O16042', 'O16014', 'O16017', 'O16020', 'O16019', 'O16021'],
    mooks: ['O15004', 'O15086', 'O16002', 'O16015', 'O16042', 'O16014', 'O16017', 'O16020', 'O16019', 'O16021'],
    bossesEa: ['O15003', 'O15011', 'O15013', 'O15001', 'O15016', 'O15022', 'O15029', 'O15077', 'O15051', 'O15063'],
    bossesZaft: ['O16008', 'O16010', 'O16011', 'O16012', 'O16013', 'O15059'],
    bEscortsZaft: ['O16001', 'O16003', 'O16006', 'O16007', 'O16043', 'O16052', 'O16059'],
    bosses: ['O15003', 'O15011', 'O15013', 'O15001', 'O15016', 'O15022', 'O15029', 'O15077', 'O15051', 'O15063', 'O16008', 'O16010', 'O16011', 'O16012', 'O16013', 'O15059'],
    megaBoss: 'O16022',
    freedomIntrudeChance: 0,
  },
};

// Terrain rules for ZAFT ground / amphibious units (巴庫×2、拉寇、地獄犬巴庫×2、迪恩、佐諾、札烏特)
export const ZAFT_LAND_SEA_IDS = new Set([
  'O16017', 'O16020', 'O16001', 'O16052', 'O16059', 'O16019', 'O16021', 'O16014',
]);

const ZAFT_SPACE_MOOKS = ['O16002', 'O16015', 'O16042'];
const ZAFT_SPACE_B_ESCORTS = ['O16003', 'O16006', 'O16007', 'O16043'];
const ZAFT_DESERT_SWARM = [
  'O16017', 'O16017', 'O16020', 'O16020', 'O16001', 'O16052', 'O16059', 'O16019', 'O16019',
];
const ZAFT_DESERT_GROUND_STD = ['O16002', 'O16015', 'O16042', 'O16014'];
const ZAFT_DESERT_B_ESCORTS = [
  'O16001', 'O16052', 'O16059', 'O16001', 'O16052', 'O16003', 'O16006',
];
const ZAFT_ONOGORO_AMPHIB = [
  'O16021', 'O16021', 'O16021', 'O16019', 'O16019', 'O16017', 'O16020',
];

export function pickZaftMookForMap(mapId, fallbackPool = SD_FACTION_POOLS.ea.mooks) {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  if (mapId === 'abaoaqu') {
    return pick(ZAFT_SPACE_MOOKS);
  }
  if (mapId === 'african_desert') {
    return Math.random() < 0.82 ? pick(ZAFT_DESERT_SWARM) : pick(ZAFT_DESERT_GROUND_STD);
  }
  if (mapId === 'onogoro') {
    return Math.random() < 0.50 ? pick(ZAFT_ONOGORO_AMPHIB) : pick(ZAFT_DESERT_GROUND_STD);
  }
  return pick(fallbackPool);
}

export function getZaftBEscortsForMap(mapId, fallbackEscorts = SD_FACTION_POOLS.ea.bEscorts) {
  if (mapId === 'abaoaqu') return [...ZAFT_SPACE_B_ESCORTS];
  if (mapId === 'african_desert') return [...ZAFT_DESERT_B_ESCORTS];
  return [...fallbackEscorts];
}

export function getPreloadMooksForMap(faction, mapId) {
  const pool = SD_FACTION_POOLS[faction] || SD_FACTION_POOLS.ea;
  const zaftPriority = mapId === 'abaoaqu'
    ? [...ZAFT_SPACE_MOOKS]
    : mapId === 'african_desert'
      ? ['O16017', 'O16020', 'O16001', 'O16052', 'O16059', 'O16019']
      : mapId === 'onogoro'
        ? ['O16021', 'O16019', 'O16017', 'O16020', 'O16002', 'O16015']
        : pool.mooks.slice(0, 6);
  if (pool.dualFaction) {
    return [...new Set([...pool.mooksEa, ...zaftPriority])];
  }
  if (pool.enemyFaction === 'zaft') {
    return [...new Set(zaftPriority)];
  }
  return pool.mooks.slice(0, 6);
}

export const SD_PRELOAD_IDS = ['O15011', 'O15004', 'O16002', 'O15019', 'O15005'];
