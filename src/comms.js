// Boss in-battle CRT comms controller (Kira, Athrun, Rau Le Creuset, EA & ZAFT A-tier pilots)

const NAMED_ACES = new Set(['kira', 'athrun', 'creuset']);
const FACTION_CLASSES = ['faction-zeon', 'faction-efsf', 'faction-justice', 'faction-zaft'];

export function createMegaBossComms({
  el,
  pilotEl,
  textEl,
  imgEl,
  sigEl,
  pilotUrls,
  t,
  sfx,
  isTouchUiEnabled,
}) {
  const commsState = {
    active: false,
    pilotKey: null,
    fullText: '',
    shownChars: 0,
    charAccum: 0,
    pauseTimer: 0,
    lastTickChar: 0,
    holdTimer: 0,
  };

  function resolveTarget(bossOrPilot) {
    if (typeof bossOrPilot === 'string') {
      if (bossOrPilot === 'kira' || bossOrPilot === 'amuro') {
        return { pilotKey: 'kira', pilotLabelKey: 'comms.pilot.kira', themeClass: 'faction-efsf' };
      }
      if (bossOrPilot === 'athrun') {
        return { pilotKey: 'athrun', pilotLabelKey: 'comms.pilot.athrun', themeClass: 'faction-justice' };
      }
      if (bossOrPilot === 'creuset' || bossOrPilot === 'char') {
        return { pilotKey: 'creuset', pilotLabelKey: 'comms.pilot.creuset', themeClass: 'faction-zeon' };
      }
      if (bossOrPilot === 'ea_pilot') {
        return { pilotKey: 'ea_pilot', pilotLabelKey: 'comms.pilot.ea_pilot', themeClass: 'faction-efsf' };
      }
      if (bossOrPilot === 'zaft_pilot') {
        return { pilotKey: 'zaft_pilot', pilotLabelKey: 'comms.pilot.zaft_pilot', themeClass: 'faction-zaft' };
      }
      return null;
    }
    if (!bossOrPilot) return null;
    if (bossOrPilot.type === 'boss_O15019') {
      return { pilotKey: 'kira', pilotLabelKey: 'comms.pilot.kira', themeClass: 'faction-efsf' };
    }
    if (bossOrPilot.type === 'boss_O15067') {
      return { pilotKey: 'kira', pilotLabelKey: 'comms.pilot.kira_meteor', themeClass: 'faction-efsf' };
    }
    if (bossOrPilot.type === 'boss_O15071') {
      return { pilotKey: 'athrun', pilotLabelKey: 'comms.pilot.athrun', themeClass: 'faction-justice' };
    }
    if (bossOrPilot.type === 'boss_O15070') {
      return { pilotKey: 'athrun', pilotLabelKey: 'comms.pilot.athrun_meteor', themeClass: 'faction-justice' };
    }
    if (bossOrPilot.type === 'boss_O16022') {
      return { pilotKey: 'creuset', pilotLabelKey: 'comms.pilot.creuset', themeClass: 'faction-zeon' };
    }
    if (bossOrPilot.isBoss && !bossOrPilot.isEscort) {
      if (bossOrPilot.enemyFaction === 'ea') {
        return { pilotKey: 'ea_pilot', pilotLabelKey: 'comms.pilot.ea_pilot', themeClass: 'faction-efsf' };
      }
      if (bossOrPilot.enemyFaction === 'zaft') {
        return { pilotKey: 'zaft_pilot', pilotLabelKey: 'comms.pilot.zaft_pilot', themeClass: 'faction-zaft' };
      }
    }
    return null;
  }

  function hide() {
    commsState.active = false;
    commsState.pilotKey = null;
    commsState.fullText = '';
    commsState.shownChars = 0;
    commsState.charAccum = 0;
    commsState.pauseTimer = 0;
    commsState.lastTickChar = 0;
    commsState.holdTimer = 0;
    if (textEl) textEl.classList.remove('typing');
    if (el) {
      el.classList.remove('open', 'phase-intro', 'phase-damaged', 'phase-retreat', ...FACTION_CLASSES);
    }
  }

  function trigger(bossOrPilot, phase = 'intro', overrideTier = null) {
    if (!el) return;
    const resolved = resolveTarget(bossOrPilot);
    if (!resolved) return;
    const { pilotKey, pilotLabelKey, themeClass } = resolved;
    const isAce = NAMED_ACES.has(pilotKey);

    // Generic A-tier pilots only have intro and defeat (retreat) lines
    if (!isAce && phase === 'damaged') return;
    // Never let a generic pilot interrupt an active named-ace transmission
    if (!isAce && commsState.active && NAMED_ACES.has(commsState.pilotKey)) return;

    const line = t(`comms.${pilotKey}.1.${phase}`);
    const imgUrl = (pilotUrls && (pilotUrls[`${pilotKey}_${phase}`] || pilotUrls[`${pilotKey}_intro`])) || '';

    el.classList.toggle('touch-mode', isTouchUiEnabled());
    el.classList.remove(...FACTION_CLASSES);
    el.classList.add(themeClass);
    el.classList.remove('phase-intro', 'phase-damaged', 'phase-retreat');
    el.classList.add(`phase-${phase}`);
    if (pilotEl) pilotEl.textContent = t(pilotLabelKey);
    if (sigEl) sigEl.textContent = phase === 'retreat' ? 'SIGNAL ERR' : (phase === 'damaged' ? 'WARN ●' : 'REC ●');
    if (imgEl) imgEl.src = imgUrl;
    if (textEl) {
      textEl.textContent = '';
      textEl.classList.add('typing');
    }

    commsState.active = true;
    commsState.pilotKey = pilotKey;
    commsState.fullText = line;
    commsState.shownChars = 0;
    commsState.charAccum = 0;
    commsState.pauseTimer = 0;
    commsState.lastTickChar = 0;
    commsState.holdTimer = isAce ? 3.8 : 2.8;

    el.classList.add('open');
    sfx.playCommsBeep(phase !== 'intro');
  }

  function tick(dt, { isPlaying, gameOver, pauseMenuOpen }) {
    if (!commsState.active) return;
    if (!isPlaying || gameOver) {
      hide();
      return;
    }
    if (pauseMenuOpen) return; // Hold current line while ESC pause menu is open

    const full = commsState.fullText;
    if (commsState.shownChars < full.length) {
      if (commsState.pauseTimer > 0) {
        commsState.pauseTimer = Math.max(0, commsState.pauseTimer - dt);
        return;
      }
      commsState.charAccum += dt * 22;
      if (commsState.charAccum >= 1) {
        const step = Math.min(full.length - commsState.shownChars, Math.floor(commsState.charAccum));
        commsState.charAccum -= step;
        const next = commsState.shownChars + 1;
        commsState.shownChars = next;
        const ch = full[next - 1] || '';
        if (textEl) textEl.textContent = full.slice(0, next);
        if (/[！？。…!\?.]/.test(ch)) {
          commsState.pauseTimer = 0.13;
        } else if (/[，、,]/.test(ch)) {
          commsState.pauseTimer = 0.07;
        } else if (ch !== '「' && ch !== '」' && ch !== ' ' && next - commsState.lastTickChar >= 2) {
          commsState.lastTickChar = next;
          sfx.playTypeTick?.();
        }
        if (next >= full.length && textEl) {
          textEl.classList.remove('typing');
        }
      }
    } else {
      commsState.holdTimer -= dt;
      if (commsState.holdTimer <= 0) {
        hide();
      }
    }
  }

  return { hide, trigger, tick };
}
