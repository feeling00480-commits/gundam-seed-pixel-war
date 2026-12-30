// Retro Pixel-Art Portrait & 3D Bust-Up Snapshot Loader
// - Loads real 3D head+shoulders snapshot PNGs for all 62 SD SEED units (with procedural fallback)
// - Loads Bayer-dithered warship portraits and procedural 3-faction emblems
import { PLAYABLE_UNITS, SD_UNIT_LIST } from './data/config.js?v=2.5';

const BAYER4 = [
   0,  8,  2, 10,
  12,  4, 14,  6,
   3, 11,  1,  9,
  15,  7, 13,  5,
];

export const PORTRAIT_SPECS = {
  archangel: { src: './assets/portraits/archangel.png?v=3', crop: [0.16, 0.18, 0.68, 0.64], bgTop: '#1a2740', bgBot: '#0a101d', accent: '#ffd56b' },
  eternal:   { src: './assets/portraits/eternal.png?v=3',   crop: [0.16, 0.18, 0.68, 0.64], bgTop: '#3a182c', bgBot: '#160912', accent: '#ff82b2' },
  nazca:     { src: './assets/portraits/nazca.png?v=3',     crop: [0.16, 0.18, 0.68, 0.64], bgTop: '#142c24', bgBot: '#081410', accent: '#56d496' },
  agamemnon: { src: './assets/portraits/agamemnon.png?v=3', crop: [0.16, 0.18, 0.68, 0.64], bgTop: '#172038', bgBot: '#0a0e1a', accent: '#7c9ce0' },
  nelson:    { src: './assets/portraits/nelson.png?v=3',    crop: [0.16, 0.18, 0.68, 0.64], bgTop: '#1e242c', bgBot: '#0c0f14', accent: '#98a8c0' },
};

const FACTION_EMBLEM_URLS = {
  emblem_ea:   './assets/portraits/emblem_ea.png',
  emblem_zaft: './assets/portraits/emblem_zaft.png',
  emblem_orb:  './assets/portraits/emblem_orb.png',
};

const SD_PORTRAIT_URLS = Object.fromEntries(
  SD_UNIT_LIST.flatMap((u) => {
    const pKey = u.portraitKey || u.id;
    const url = `./assets/portraits/sd/${pKey}.png?v=2.0`;
    return pKey !== u.id ? [[u.id, url], [pKey, url]] : [[u.id, url]];
  })
);

const portraitCache = new Map();
const dataUrlCache = new Map();

function hexRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function pixelizeImage(img, spec, pixelSize = 72) {
  const c = document.createElement('canvas');
  c.width = pixelSize; c.height = pixelSize;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.clearRect(0, 0, pixelSize, pixelSize);

  const [cx, cy, cw, ch] = spec.crop;
  const sx = img.width * cx, sy = img.height * cy, sw = img.width * cw, sh = img.height * ch;
  const aspect = sw / sh;
  let dw = pixelSize, dh = pixelSize, dx = 0, dy = 0;
  if (aspect > 1) { dh = pixelSize / aspect; dy = (pixelSize - dh) * 0.5; }
  else { dw = pixelSize * aspect; dx = (pixelSize - dw) * 0.5; }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);

  const imgData = ctx.getImageData(0, 0, pixelSize, pixelSize);
  const d = imgData.data;
  const bgT = hexRgb(spec.bgTop), bgB = hexRgb(spec.bgBot), acc = hexRgb(spec.accent);
  const opaque = new Uint8Array(pixelSize * pixelSize);
  for (let i = 0; i < pixelSize * pixelSize; i++) opaque[i] = d[i * 4 + 3] > 95 ? 1 : 0;

  const levels = 7;
  const step = 255 / (levels - 1);
  for (let y = 0; y < pixelSize; y++) {
    const tY = y / (pixelSize - 1);
    const scan = (y % 2 === 0) ? 1.0 : 0.88;
    for (let x = 0; x < pixelSize; x++) {
      const idx = y * pixelSize + x, o = idx * 4;
      const bayer = (BAYER4[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * (255 / levels) * 0.85;
      if (opaque[idx]) {
        d[o + 0] = Math.max(0, Math.min(255, Math.round((((d[o+0]-128)*1.12+128)+bayer)/step)*step));
        d[o + 1] = Math.max(0, Math.min(255, Math.round((((d[o+1]-128)*1.12+128)+bayer)/step)*step));
        d[o + 2] = Math.max(0, Math.min(255, Math.round((((d[o+2]-128)*1.12+128)+bayer)/step)*step));
        d[o + 3] = 255;
      } else {
        const border = (x>0&&opaque[idx-1])||(x<pixelSize-1&&opaque[idx+1])||(y>0&&opaque[idx-pixelSize])||(y<pixelSize-1&&opaque[idx+pixelSize]);
        if (border) { d[o]=16; d[o+1]=20; d[o+2]=26; d[o+3]=255; }
        else {
          const grid = (x%12===0||y%12===0)?0.14:0;
          d[o] = Math.round(((bgT[0]*(1-tY)+bgB[0]*tY)+acc[0]*grid)*scan);
          d[o+1] = Math.round(((bgT[1]*(1-tY)+bgB[1]*tY)+acc[1]*grid)*scan);
          d[o+2] = Math.round(((bgT[2]*(1-tY)+bgB[2]*tY)+acc[2]*grid)*scan);
          d[o+3] = 255;
        }
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return c;
}

function makeFactionEmblem(kind) {
  const pw = 144, ph = 90;
  const c = document.createElement('canvas');
  c.width = pw; c.height = ph;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const themes = {
    ea:   { bg1: '#0f274a', bg2: '#061124', fg: '#60a5fa', hi: '#e0f2fe', sub: 'O.M.N.I.' },
    zaft: { bg1: '#421018', bg2: '#1a0609', fg: '#f87171', hi: '#fde68a', sub: 'Z.A.F.T.' },
    orb:  { bg1: '#3b2b0a', bg2: '#171004', fg: '#fbbf24', hi: '#fef3c7', sub: 'O.R.B.' },
  };
  const th = themes[kind] || themes.ea;
  const g = ctx.createLinearGradient(0, 0, 0, ph);
  g.addColorStop(0, th.bg1); g.addColorStop(1, th.bg2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, pw, ph);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let y = 0; y < ph; y += 2) ctx.fillRect(0, y, pw, 1);
  ctx.strokeStyle = th.fg; ctx.lineWidth = 2; ctx.strokeRect(4, 4, pw - 8, ph - 8);
  const cx = pw / 2, cy = ph / 2 - 4;
  ctx.save(); ctx.translate(cx, cy);
  if (kind === 'ea') {
    ctx.strokeStyle = th.fg; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = th.hi; ctx.beginPath(); ctx.moveTo(0,-14); ctx.lineTo(10,8); ctx.lineTo(0,3); ctx.lineTo(-10,8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = th.fg; ctx.fillRect(-38,-4,18,4); ctx.fillRect(-32,3,12,3); ctx.fillRect(20,-4,18,4); ctx.fillRect(20,3,12,3);
  } else if (kind === 'zaft') {
    ctx.fillStyle = th.fg; ctx.beginPath();
    ctx.moveTo(-20,-18); ctx.lineTo(20,-18); ctx.lineTo(4,0); ctx.lineTo(20,18); ctx.lineTo(-20,18); ctx.lineTo(-4,0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = th.hi;
    ctx.beginPath(); ctx.moveTo(-6,-12); ctx.lineTo(6,-12); ctx.lineTo(0,-2); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-6,12); ctx.lineTo(6,12); ctx.lineTo(0,2); ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = th.fg; ctx.beginPath(); ctx.arc(0,0,13,0,Math.PI*2); ctx.fill();
    ctx.fillStyle = th.hi; ctx.beginPath(); ctx.arc(0,0,7,0,Math.PI*2); ctx.fill();
    ctx.fillStyle = th.fg;
    ctx.beginPath(); ctx.moveTo(-14,0); ctx.lineTo(-40,-12); ctx.lineTo(-34,4); ctx.lineTo(-16,8); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(14,0); ctx.lineTo(40,-12); ctx.lineTo(34,4); ctx.lineTo(16,8); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = th.hi; ctx.font = 'bold 10px Consolas, monospace'; ctx.textAlign = 'center'; ctx.fillText(th.sub, cx, ph - 9);
  return c;
}

function makeSdUnitPortraitFallback(unit) {
  const s = 72;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const pals = { ea: '#162d4d', zaft: '#3c151c', orb: '#382a10' };
  ctx.fillStyle = pals[unit.faction] || '#162d4d';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = '#e6edf6'; ctx.font = 'bold 11px Consolas, monospace'; ctx.textAlign = 'center';
  ctx.fillText(unit.id, s/2, s/2 + 4);
  return c;
}

function ensureGenerated(key) {
  if (portraitCache.has(key)) return portraitCache.get(key);
  if (key === 'emblem_ea') { const c = makeFactionEmblem('ea'); portraitCache.set(key, c); return c; }
  if (key === 'emblem_zaft') { const c = makeFactionEmblem('zaft'); portraitCache.set(key, c); return c; }
  if (key === 'emblem_orb') { const c = makeFactionEmblem('orb'); portraitCache.set(key, c); return c; }
  const unit = PLAYABLE_UNITS[key];
  if (unit) {
    const fallback = makeSdUnitPortraitFallback(unit);
    portraitCache.set(key, fallback);
    return fallback;
  }
  return null;
}

export function loadPixelPortraits(onReady) {
  ensureGenerated('emblem_ea');
  ensureGenerated('emblem_zaft');
  ensureGenerated('emblem_orb');

  const shipEntries = Object.entries(PORTRAIT_SPECS);
  const emblemEntries = Object.entries(FACTION_EMBLEM_URLS);
  const sdEntries = Object.entries(SD_PORTRAIT_URLS);
  let remaining = shipEntries.length + emblemEntries.length + sdEntries.length;
  const done = () => { if (--remaining <= 0 && onReady) onReady(); };

  for (const [key, url] of emblemEntries) {
    const img = new Image();
    img.onload = () => {
      portraitCache.set(key, img);
      dataUrlCache.set(key, url);
      done();
    };
    img.onerror = done;
    img.src = url;
  }

  for (const [key, spec] of shipEntries) {
    const img = new Image();
    img.onload = () => {
      portraitCache.set(key, pixelizeImage(img, spec, 72));
      dataUrlCache.delete(key);
      done();
    };
    img.onerror = done;
    img.src = spec.src;
  }

  for (const [key, url] of sdEntries) {
    const img = new Image();
    img.onload = () => {
      portraitCache.set(key, img);
      dataUrlCache.set(key, url);
      done();
    };
    img.onerror = done;
    img.src = url;
  }
}

export function getPixelPortrait(key) {
  return ensureGenerated(key);
}

export function getPortraitDataUrl(key) {
  if (dataUrlCache.has(key)) return dataUrlCache.get(key);
  if (FACTION_EMBLEM_URLS[key]) return FACTION_EMBLEM_URLS[key];
  if (SD_PORTRAIT_URLS[key]) return SD_PORTRAIT_URLS[key];
  const c = ensureGenerated(key);
  if (!c) return '';
  const url = c.toDataURL('image/png');
  dataUrlCache.set(key, url);
  return url;
}
