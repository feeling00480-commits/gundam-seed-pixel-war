// Mega-Boss in-battle CRT comms controller (Kira Yamato & Rau Le Creuset)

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
    fullText: '',
    shownChars: 0,
    charAccum: 0,
    pauseTimer: 0,
    lastTickChar: 0,
    holdTimer: 0,
  };

  function hide() {
    commsState.active = false;
    commsState.fullText = '';
    commsState.shownChars = 0;
    commsState.charAccum = 0;
    commsState.pauseTimer = 0;
    commsState.lastTickChar = 0;
    commsState.holdTimer = 0;
    if (textEl) textEl.classList.remove('typing');
    if (el) {
      el.classList.remove('open', 'phase-intro', 'phase-damaged', 'phase-retreat', 'faction-zeon', 'faction-efsf');
    }
  }

  function trigger(bossOrPilot, phase = 'intro', overrideTier = null) {
    if (!el) return;
    let pilotKey = null;
    if (typeof bossOrPilot === 'string') {
      if (bossOrPilot === 'kira' || bossOrPilot === 'amuro') pilotKey = 'kira';
      else if (bossOrPilot === 'creuset' || bossOrPilot === 'char') pilotKey = 'creuset';
    } else if (bossOrPilot) {
      if (bossOrPilot.type === 'boss_O15019' || bossOrPilot.isIntruder) pilotKey = 'kira';
      else if (bossOrPilot.type === 'boss_O16022') pilotKey = 'creuset';
    }
    if (!pilotKey) return;

    const line = t(`comms.${pilotKey}.1.${phase}`);
    const imgUrl = (pilotUrls && (pilotUrls[`${pilotKey}_${phase}`] || pilotUrls[`${pilotKey}_intro`])) || '';

    el.classList.toggle('touch-mode', isTouchUiEnabled());
    el.classList.toggle('faction-zeon', pilotKey === 'creuset');
    el.classList.toggle('faction-efsf', pilotKey === 'kira');
    el.classList.remove('phase-intro', 'phase-damaged', 'phase-retreat');
    el.classList.add(`phase-${phase}`);
    if (pilotEl) pilotEl.textContent = t(`comms.pilot.${pilotKey}`);
    if (sigEl) sigEl.textContent = phase === 'retreat' ? 'SIGNAL ERR' : (phase === 'damaged' ? 'WARN ●' : 'REC ●');
    if (imgEl) imgEl.src = imgUrl;
    if (textEl) {
      textEl.textContent = '';
      textEl.classList.add('typing');
    }

    commsState.active = true;
    commsState.fullText = line;
    commsState.shownChars = 0;
    commsState.charAccum = 0;
    commsState.pauseTimer = 0;
    commsState.lastTickChar = 0;
    commsState.holdTimer = 3.8;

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
