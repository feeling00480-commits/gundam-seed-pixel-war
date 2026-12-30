import { t } from './i18n.js?v=2.5';
import { getPixelPortrait } from './portraits.js?v=2.5';
import { drawArmorPlate, drawHudSegBar } from './hud_helpers.js';

const FONT = 'Consolas, "Microsoft JhengHei", monospace';

function percent(unit) {
  return Math.ceil(100 * unit.hp / unit.maxHp) + '%';
}

function drawPortrait(ctx, unit, x, y, size) {
  const portrait = getPixelPortrait(unit.portraitKey);
  if (portrait) ctx.drawImage(portrait, x, y, size, size);
  ctx.strokeStyle = unit.isMegaBoss || unit.isWhiteBase ? '#e0bd68' : '#d46878';
  ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
}

function drawPrimary(ctx, boss, width, height, compact) {
  const mega = boss.isMegaBoss;
  const broken = boss.armorBreakTimer > 0;
  const color = mega ? '#e0a84c' : '#c85868';
  drawArmorPlate(ctx, [
    [7, 0], [width - 7, 0], [width, 7], [width, height - 5],
    [width - 5, height], [5, height], [0, height - 5], [0, 7],
  ], 0, height, '#321c22', '#221318', '#130b0e', color);

  const left = compact ? 10 : height + 5;
  if (!compact) drawPortrait(ctx, boss, 6, 4, height - 8);
  const right = width - 10;
  const baseline = compact ? 15 : 17;
  const hp = compact ? percent(boss) : Math.ceil(boss.hp) + '/' + boss.maxHp;
  let status = '';
  if (broken) status = t('hud.armor_break');
  else if (!compact && boss.rangedArmorPct > 0) {
    status = t('hud.ranged_def', { pct: Math.round(boss.rangedArmorPct * 100) });
  }
  ctx.font = '900 13px ' + FONT;
  ctx.fillStyle = broken ? '#ffd158' : status ? '#a7dbf8' : '#fff1ef';
  const detail = status ? status + '  ' + hp : hp;
  ctx.textAlign = 'right';
  ctx.fillText(detail, right, baseline);
  const available = right - left - ctx.measureText(detail).width - 10;
  ctx.textAlign = 'left';
  ctx.fillStyle = mega ? '#f2d478' : '#ffacb7';
  const prefix = compact ? (mega ? '★ ' : '') : t(mega ? 'hud.megaboss_prefix' : 'hud.boss_prefix') + ' // ';
  ctx.fillText(prefix + boss.label, left, baseline, available);
  drawHudSegBar(ctx, left, baseline + 5, right - left - 2, compact ? 7 : 9,
    boss.hp / boss.maxHp, 24, broken ? '#f0aa3c' : mega ? '#e86842' : '#e64c62', '#421e27');
}

function drawOthers(ctx, bosses, primary, compact, space) {
  const count = bosses.length - 1;
  if (compact) {
    ctx.fillStyle = '#ffd4db';
    ctx.fillText(t('hud.other_bosses', { count }), 8, 15, space - 12);
    return;
  }
  const step = 34;
  const limit = count * step <= space ? count : Math.max(0, Math.floor((space - 32) / step));
  let shown = 0;
  for (const boss of bosses) {
    if (shown >= limit) break;
    if (boss === primary) continue;
    const x = 8 + shown * step;
    drawPortrait(ctx, boss, x + 3, 2, 20);
    ctx.fillStyle = '#563039';
    ctx.fillRect(x, 24, 26, 3);
    ctx.fillStyle = boss.isMegaBoss ? '#ff9955' : '#ff627b';
    ctx.fillRect(x, 24, 26 * boss.hp / boss.maxHp, 3);
    shown++;
  }
  if (shown < count) {
    ctx.fillStyle = '#ffced4';
    ctx.fillText('+' + (count - shown), 8 + shown * step, 20);
  }
}

export function drawBossHud(ctx, {
  bosses, primary, ship, ships, compact, width, top, aimOffsetX, aimY, banner, warning, opacity,
}) {
  const shipList = Array.isArray(ships) && ships.length ? ships : (ship ? [ship] : []);
  const others = primary && bosses.length > 1;
  if (!primary && !shipList.length && !banner && !warning) return;
  const w = Math.min(compact ? 334 : 430, width);
  const h = compact ? 33 : 38;
  const row = compact ? 21 : 30;
  const inColumn = Math.abs(aimOffsetX) < w / 2 + 14;
  const secondTop = primary ? top + h + 3 : top;
  const alpha = ctx.globalAlpha;
  ctx.save();
  ctx.translate(Math.round((width - w) / 2), top);
  ctx.imageSmoothingEnabled = false;
  ctx.lineWidth = 1;
  ctx.textAlign = 'left';
  if (primary) {
    if (inColumn && aimY >= top - 8 && aimY <= top + h + 8) ctx.globalAlpha = alpha * 0.38;
    drawPrimary(ctx, primary, w, h, compact);
    ctx.translate(0, h + 3);
  }

  // Alerts share the secondary row, so the HUD never grows into the aiming area.
  ctx.font = 'bold 12px ' + FONT;
  const aimingAtRow = inColumn && aimY >= secondTop - 8 && aimY <= secondTop + row + 8;
  ctx.globalAlpha = aimingAtRow && !warning ? alpha * 0.38 : alpha;
  if (warning || banner) {
    ctx.globalAlpha *= opacity;
    ctx.fillStyle = warning ? '#340e1c' : '#151c24';
    ctx.fillRect(0, 0, w, row);
    ctx.fillStyle = warning ? '#ff607c' : '#d8a650';
    ctx.fillRect(0, 0, 3, row);
    ctx.fillRect(w - 3, 0, 3, row);
    ctx.textAlign = 'center';
    ctx.fillStyle = warning ? '#ffe2e8' : '#ffe49e';
    ctx.fillText(warning || banner, w / 2, Math.round(row / 2) + 4, w - 14);
  } else if (others || shipList.length) {
    ctx.fillStyle = 'rgba(12, 17, 27, 0.84)';
    ctx.fillRect(0, 0, w, row);
    const reserve = shipList.length === 0 ? 0 : (shipList.length === 1 ? (compact ? 108 : 210) : (compact ? 176 : 268));
    if (others) drawOthers(ctx, bosses, primary, compact, w - reserve);
    if (shipList.length) {
      const icon = row - 4;
      const shownShips = shipList.slice(0, 2);
      const slotW = shownShips.length === 1
        ? (others ? reserve - 10 : w - 16)
        : Math.floor((others ? reserve - 14 : w - 24) / shownShips.length);
      let cursorX = others ? (w - reserve + 6) : 8;
      for (let si = 0; si < shownShips.length; si++) {
        const sObj = shownShips[si];
        const shortName = compact
          ? (sObj.shipId === 'ship_archangel' ? '大天使' : (sObj.shipId === 'ship_eternal' ? '永恆' : t('hud.flagship')))
          : (shownShips.length > 1 ? sObj.label.replace(/^LCAM-01XA |^FFMH-Y101 /, '') : sObj.label);
        const label = shortName + ' ' + percent(sObj);
        const maxLw = Math.max(36, slotW - icon - 8);
        drawPortrait(ctx, sObj, cursorX, 2, icon);
        ctx.fillStyle = sObj.shipId === 'ship_eternal' ? '#ff9ec2' : '#ffcd93';
        ctx.fillText(label, cursorX + icon + 5, compact ? 15 : 19, maxLw);
        cursorX += slotW + 6;
      }
    }
  }
  ctx.restore();
}
