(() => {
  const STORAGE_KEY = 'ficha_2d6_v1';
  const THEME_KEY = 'ficha_2d6_theme';
  const THEME_ID_KEY = 'ficha_2d6_theme_id';
  const SOUND_KEY = 'ficha_2d6_sound';
  const ATB_OPTIONS = ['', 'FOR', 'DES', 'CON', 'INT', 'SAB', 'CAR', 'POD'];
  const EXTRA_DAMAGE_TYPES = ['Balístico', 'Cortante', 'Perfurante'];
  const SKILL_NAMES = [
    'Armas Brancas',
    'Armas de Fogo',
    'Atletismo',
    'Briga / Luta',
    'Ciências / História',
    'Esquiva / Acrobacia',
    'Investigação',
    'Medicina',
    'Tecnologia',
    'Percepção',
    'Furtividade',
    'Sobrevivência',
    'Arrombamento',
    'Pilotagem',
    'Intimidação',
    'Diplomacia',
    'Enganação',
    'Intuição',
    'Vontade',
  ];
  const LEGACY_SKILL_ROW_IDS = [
    ...Array.from({ length: 16 }, (_, i) => `skill-l-${i}`),
    ...Array.from({ length: 16 }, (_, i) => `skill-r-${i}`),
  ];

  // Elementos principais
  const campaignModeEl = document.getElementById('campaign-mode');
  const peModeEl = document.getElementById('pe-mode');
  const pvTotalEl = document.getElementById('pv-total');
  const pvHalfEl = document.getElementById('pv-half');
  const pvQuarterEl = document.getElementById('pv-quarter');
  const pvMortoEl = document.getElementById('pv-morto');
  const pvAtualEl = document.getElementById('pv-atual');
  const peTotalEl = document.getElementById('pe-total');
  const peAtualEl = document.getElementById('pe-atual');

  const portraitBox = document.getElementById('portrait-box');
  const portraitImg = document.getElementById('portrait-img');
  const portraitPlaceholder = document.getElementById('portrait-placeholder');
  const portraitInput = document.getElementById('portrait-input');
  const btnRemovePortrait = document.getElementById('btn-remove-portrait');

  // Estado dinâmico de Combate, Inventário e Histórico de Rolagens
  const MAX_ROLL_HISTORY = 200;
  const ROLL_HISTORY_TYPES = ['atributo', 'pericia', 'ataque', 'dano'];
  const ROLL_HISTORY_OUTCOMES = ['normal', 'critical', 'disaster', 'damage'];
  const ATTR_LABELS = {
    FOR: 'Força',
    DES: 'Destreza',
    CON: 'Constituição',
    INT: 'Inteligência',
    SAB: 'Sabedoria',
    CAR: 'Carisma',
    POD: 'Poder',
  };
  let combatItems = [];
  let inventoryItems = [];
  let rollHistory = [];
  let rollHistoryFilter = 'all';
  let editingCombatId = null;
  let editingInventoryId = null;
  let preservedHeaderAparencia = '';

  function hasOwn(obj, prop) {
    return Object.prototype.hasOwnProperty.call(obj, prop);
  }

  function generateRecordId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function generateUniqueId(prefix, usedIds) {
    let id;
    do {
      id = generateRecordId(prefix);
    } while (usedIds.has(id));
    usedIds.add(id);
    return id;
  }

  function populateAtbSelect(selectEl) {
    if (!selectEl) return;
    selectEl.innerHTML = '';
    ATB_OPTIONS.forEach((abbr) => {
      const opt = document.createElement('option');
      opt.value = abbr;
      opt.textContent = abbr || '—';
      selectEl.appendChild(opt);
    });
  }

  function calcCombatValue(atb, ptsRaw) {
    const atbStr = (atb || '').trim();
    const ptsStr = String(ptsRaw ?? '').trim();
    if (!atbStr && ptsStr === '') return '';
    return getAttrValue(atbStr) + (Number(ptsStr) || 0);
  }

  // ---------- Geração de linhas de perícias ----------
  function createAtbSelect(rowId) {
    const select = document.createElement('select');
    select.className = 'atb-select';
    select.dataset.rowId = rowId;
    populateAtbSelect(select);
    return select;
  }

  function createDieIconSvg() {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('skill-roll-icon');

    const rect = document.createElementNS(svgNS, 'rect');
    rect.setAttribute('x', '2');
    rect.setAttribute('y', '2');
    rect.setAttribute('width', '16');
    rect.setAttribute('height', '16');
    rect.setAttribute('rx', '3.5');
    rect.setAttribute('fill', 'none');
    rect.setAttribute('stroke', 'currentColor');
    rect.setAttribute('stroke-width', '1.7');
    svg.appendChild(rect);

    [
      [6.5, 6.5],
      [13.5, 6.5],
      [10, 10],
      [6.5, 13.5],
      [13.5, 13.5],
    ].forEach(([cx, cy]) => {
      const dot = document.createElementNS(svgNS, 'circle');
      dot.setAttribute('cx', String(cx));
      dot.setAttribute('cy', String(cy));
      dot.setAttribute('r', '1.35');
      dot.setAttribute('fill', 'currentColor');
      svg.appendChild(dot);
    });

    return svg;
  }

  function buildSkillRows(tbodyId, skillNames, rowIds) {
    const tbody = document.getElementById(tbodyId);
    if (!tbody) return;
    tbody.innerHTML = '';
    skillNames.forEach((name, i) => {
      const rowId = rowIds[i];
      const tr = document.createElement('tr');
      tr.dataset.calcRow = rowId;

      const tdName = document.createElement('td');
      const rollBtn = document.createElement('button');
      rollBtn.type = 'button';
      rollBtn.className = 'skill-roll-btn';
      rollBtn.title = `Rolar 2d6 — ${name}`;
      rollBtn.setAttribute('aria-label', `Rolar teste de ${name}`);
      rollBtn.addEventListener('click', () => rollSkillCheck(rowId, name));

      const skillName = document.createElement('span');
      skillName.className = 'skill-name';
      skillName.textContent = name;
      rollBtn.append(createDieIconSvg(), skillName);
      tdName.appendChild(rollBtn);

      const tdAtb = document.createElement('td');
      const selAtb = createAtbSelect(rowId);
      selAtb.id = `${rowId}-atb`;
      selAtb.dataset.save = '';
      tdAtb.appendChild(selAtb);

      const tdPts = document.createElement('td');
      const inpPts = document.createElement('input');
      inpPts.type = 'number';
      inpPts.className = 'pts-input';
      inpPts.id = `${rowId}-pts`;
      inpPts.dataset.save = '';
      tdPts.appendChild(inpPts);

      const tdVal = document.createElement('td');
      const inpVal = document.createElement('input');
      inpVal.type = 'number';
      inpVal.className = 'val-input';
      inpVal.id = `${rowId}-val`;
      inpVal.readOnly = true;
      tdVal.appendChild(inpVal);

      tr.append(tdName, tdAtb, tdPts, tdVal);
      tbody.appendChild(tr);
    });
  }

  // ---------- Sistema de Rolagem (Perícias, Ataque e Dano) ----------
  const rollModalEl = document.getElementById('roll-result-modal');
  const rollDialogEl = document.getElementById('roll-modal-dialog');
  const rollKickerEl = document.getElementById('roll-modal-kicker');
  const rollTitleEl = document.getElementById('roll-modal-title');
  const rollSpecialBannerEl = document.getElementById('roll-special-banner');
  const rollDiceStageEl = document.getElementById('roll-dice-stage');
  const rollBreakdownEl = document.getElementById('roll-breakdown');
  const rollFinalBoxEl = document.getElementById('roll-final-box');
  const rollFinalLabelEl = document.getElementById('roll-final-label');
  const rollFinalValueEl = document.getElementById('roll-final-value');
  const btnRollAgainEl = document.getElementById('btn-roll-again');
  const ROLL_ANIMATION_MS = 1950;
  const D6_PIP_LAYOUTS = {
    1: [5],
    2: [3, 7],
    3: [3, 5, 7],
    4: [1, 3, 7, 9],
    5: [1, 3, 5, 7, 9],
    6: [1, 3, 4, 6, 7, 9],
  };
  const D6_TARGET_ROTATIONS = {
    1: { x: 0, y: 0 },
    2: { x: 0, y: -90 },
    3: { x: -90, y: 0 },
    4: { x: 90, y: 0 },
    5: { x: 0, y: 90 },
    6: { x: 0, y: 180 },
  };
  let lastRollAction = null;
  let isRollAnimating = false;
  let activeRollToken = 0;
  let rollAnimationTimer = null;
  let soundEnabled = true;
  let audioCtx = null;
  let cachedNoiseBuffer = null;
  let activeSoundBus = null;
  let activeSoundSources = new Set();
  let specialSoundTimer = null;

  // ---------- Efeitos Sonoros (Web Audio API) ----------
  function getAudioContext() {
    if (!soundEnabled) return null;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!audioCtx) {
        audioCtx = new AudioCtx();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    } catch {
      return null;
    }
  }

  function getNoiseBuffer(ctx) {
    if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
      return cachedNoiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.25);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    cachedNoiseBuffer = buffer;
    return buffer;
  }

  function getActiveSoundBus(ctx) {
    if (!activeSoundBus) {
      const bus = ctx.createGain();
      bus.gain.setValueAtTime(1, ctx.currentTime);
      bus.connect(ctx.destination);
      activeSoundBus = bus;
    }
    return activeSoundBus;
  }

  function registerAudioSource(src) {
    activeSoundSources.add(src);
    src.onended = () => {
      activeSoundSources.delete(src);
    };
  }

  function stopDiceSounds() {
    if (specialSoundTimer !== null) {
      clearTimeout(specialSoundTimer);
      specialSoundTimer = null;
    }
    if (!audioCtx) {
      activeSoundSources.clear();
      activeSoundBus = null;
      return;
    }
    try {
      const now = audioCtx.currentTime;
      const busToStop = activeSoundBus;
      const sourcesToStop = Array.from(activeSoundSources);
      activeSoundBus = null;
      activeSoundSources.clear();

      if (busToStop) {
        busToStop.gain.cancelScheduledValues(now);
        busToStop.gain.setValueAtTime(Math.max(busToStop.gain.value, 0.0001), now);
        busToStop.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
      }

      sourcesToStop.forEach((src) => {
        try {
          src.stop(now + 0.03);
        } catch {
          // Fonte já encerrada
        }
      });

      if (busToStop) {
        setTimeout(() => {
          try {
            busToStop.disconnect();
          } catch {
            // Já desconectado
          }
        }, 60);
      }
    } catch {
      activeSoundSources.clear();
      activeSoundBus = null;
    }
  }

  function scheduleWoodTap(ctx, bus, startTime, volume, pitchCenter, resonanceHz) {
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = getNoiseBuffer(ctx);

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(pitchCenter, startTime);
    bandpass.Q.setValueAtTime(4.2, startTime);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, startTime);
    noiseGain.gain.linearRampToValueAtTime(volume, startTime + 0.003);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.026);

    noiseSrc.connect(bandpass);
    bandpass.connect(noiseGain);
    noiseGain.connect(bus);

    registerAudioSource(noiseSrc);
    noiseSrc.start(startTime);
    noiseSrc.stop(startTime + 0.032);

    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(resonanceHz, startTime);
    bodyOsc.frequency.exponentialRampToValueAtTime(resonanceHz * 0.58, startTime + 0.024);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, startTime);
    bodyGain.gain.linearRampToValueAtTime(volume * 0.55, startTime + 0.002);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.026);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(bus);

    registerAudioSource(bodyOsc);
    bodyOsc.start(startTime);
    bodyOsc.stop(startTime + 0.03);
  }

  function playDiceRollSound(diceCount = 2, durationMs = ROLL_ANIMATION_MS) {
    if (!soundEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    try {
      const bus = getActiveSoundBus(ctx);
      const baseTime = ctx.currentTime + 0.015;
      const maxSpanSec = Math.max(0.6, (durationMs - 180) / 1000);
      const tapCount = Math.min(15, 10 + Math.min(diceCount, 5));

      let elapsed = 0;
      for (let i = 0; i < tapCount; i += 1) {
        const progress = i / Math.max(1, tapCount - 1);
        const step = 0.055 + progress * progress * 0.145 + Math.random() * 0.022;
        if (i > 0) elapsed += step;
        if (elapsed > maxSpanSec) break;

        const vol = (0.072 - progress * 0.032) * (0.85 + Math.random() * 0.3);
        const pitch = 1150 + Math.random() * 1050;
        const resonance = 270 + Math.random() * 190;
        scheduleWoodTap(ctx, bus, baseTime + elapsed, Math.max(0.02, vol), pitch, resonance);
      }
    } catch {
      // Falha silenciosa se o navegador bloquear áudio
    }
  }

  function playDiceImpactSound(diceCount = 2) {
    if (!soundEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    try {
      const bus = getActiveSoundBus(ctx);
      const now = ctx.currentTime + 0.005;

      const triggerThud = (time, gainScale) => {
        const thudOsc = ctx.createOscillator();
        thudOsc.type = 'sine';
        thudOsc.frequency.setValueAtTime(185 + Math.random() * 25, time);
        thudOsc.frequency.exponentialRampToValueAtTime(78, time + 0.075);

        const thudGain = ctx.createGain();
        thudGain.gain.setValueAtTime(0.0001, time);
        thudGain.gain.linearRampToValueAtTime(0.15 * gainScale, time + 0.005);
        thudGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.085);

        thudOsc.connect(thudGain);
        thudGain.connect(bus);
        registerAudioSource(thudOsc);
        thudOsc.start(time);
        thudOsc.stop(time + 0.095);

        scheduleWoodTap(
          ctx,
          bus,
          time,
          0.11 * gainScale,
          1350 + Math.random() * 350,
          310 + Math.random() * 60
        );
      };

      triggerThud(now, 1);
      if (diceCount >= 2) {
        triggerThud(now + 0.055, 0.58);
      }
    } catch {
      // Falha silenciosa
    }
  }

  function playCriticalSound() {
    if (!soundEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    try {
      const bus = getActiveSoundBus(ctx);
      const now = ctx.currentTime + 0.01;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3000, now);
      filter.connect(bus);

      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.06;
        const osc = ctx.createOscillator();
        osc.type = idx === notes.length - 1 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        const gain = ctx.createGain();
        const peak = idx === notes.length - 1 ? 0.095 : 0.072;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);

        osc.connect(gain);
        gain.connect(filter);
        registerAudioSource(osc);
        osc.start(start);
        osc.stop(start + 0.4);
      });
    } catch {
      // Falha silenciosa
    }
  }

  function playDisasterSound() {
    if (!soundEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    try {
      const bus = getActiveSoundBus(ctx);
      const now = ctx.currentTime + 0.01;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, now);
      filter.connect(bus);

      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(148, now);
      osc1.frequency.exponentialRampToValueAtTime(74, now + 0.34);

      const gain1 = ctx.createGain();
      gain1.gain.setValueAtTime(0.0001, now);
      gain1.gain.linearRampToValueAtTime(0.14, now + 0.012);
      gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

      osc1.connect(gain1);
      gain1.connect(filter);
      registerAudioSource(osc1);
      osc1.start(now);
      osc1.stop(now + 0.4);

      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(98, now + 0.05);
      osc2.frequency.exponentialRampToValueAtTime(52, now + 0.38);

      const gain2 = ctx.createGain();
      gain2.gain.setValueAtTime(0.0001, now + 0.05);
      gain2.gain.linearRampToValueAtTime(0.11, now + 0.07);
      gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

      osc2.connect(gain2);
      gain2.connect(filter);
      registerAudioSource(osc2);
      osc2.start(now + 0.05);
      osc2.stop(now + 0.44);
    } catch {
      // Falha silenciosa
    }
  }

  function rollDie(sides = 6) {
    return Math.floor(Math.random() * sides) + 1;
  }

  function rollD6() {
    return rollDie(6);
  }

  function formatSignedMod(value) {
    const num = Number(value) || 0;
    if (num > 0) return `+${num}`;
    return String(num);
  }

  function normalizeLookupText(str) {
    return String(str ?? '')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function findSkillRowByName(skillName) {
    const target = normalizeLookupText(skillName);
    if (!target) return null;
    const idx = SKILL_NAMES.findIndex((name) => normalizeLookupText(name) === target);
    if (idx === -1) return null;
    return {
      rowId: LEGACY_SKILL_ROW_IDS[idx],
      skillName: SKILL_NAMES[idx],
    };
  }

  function prefersReducedMotion() {
    return Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function cancelActiveRollAnimation() {
    if (rollAnimationTimer !== null) {
      clearTimeout(rollAnimationTimer);
      rollAnimationTimer = null;
    }
    stopDiceSounds();
    activeRollToken += 1;
    isRollAnimating = false;
    if (btnRollAgainEl) btnRollAgainEl.disabled = false;
  }

  function closeSkillRollModal() {
    cancelActiveRollAnimation();
    if (!rollModalEl) return;
    rollModalEl.hidden = true;
  }

  function createD6Face(faceNum) {
    const face = document.createElement('div');
    face.className = `die-face die-face-${faceNum} die-face-pips`;
    const activePips = new Set(D6_PIP_LAYOUTS[faceNum] || []);
    for (let cell = 1; cell <= 9; cell += 1) {
      const slot = document.createElement('span');
      slot.className = activePips.has(cell) ? 'die-pip' : 'die-pip-empty';
      face.appendChild(slot);
    }
    return face;
  }

  function createNumberedDieFace(faceNum, displayValue, sides) {
    const face = document.createElement('div');
    face.className = `die-face die-face-${faceNum} die-face-numbered`;
    const tag = document.createElement('span');
    tag.className = 'die-face-type';
    tag.textContent = `d${sides}`;
    const num = document.createElement('span');
    num.className = 'die-face-val';
    num.textContent = String(displayValue);
    face.append(tag, num);
    return face;
  }

  function create3dDieElement(entry, index, animate) {
    const sides = Number(entry.sides) || 6;
    const value = Number(entry.value) || 1;
    const isD6 = sides === 6 && value >= 1 && value <= 6;

    const scene = document.createElement('div');
    scene.className = `die-scene${animate ? ' is-tossing' : ''}`;
    scene.style.setProperty('--die-delay', `${Math.min(index * 55, 220)}ms`);
    if (entry.title) scene.title = entry.title;
    scene.setAttribute('aria-label', `${entry.title || `d${sides}`}: ${value}`);

    const cube = document.createElement('div');
    cube.className = 'die-cube';

    if (isD6) {
      for (let f = 1; f <= 6; f += 1) {
        cube.appendChild(createD6Face(f));
      }
    } else {
      cube.appendChild(createNumberedDieFace(1, value, sides));
      for (let f = 2; f <= 6; f += 1) {
        const previewVal = ((value + f * 3 - 2) % sides) + 1;
        cube.appendChild(createNumberedDieFace(f, previewVal, sides));
      }
    }

    const baseTarget = isD6 ? D6_TARGET_ROTATIONS[value] : { x: 0, y: 0 };
    if (animate) {
      const startX = (index % 2 === 0 ? 1 : -1) * (45 + index * 25);
      const startY = (index % 2 === 0 ? -1 : 1) * (55 + index * 30);
      const spinsX = 3 + (index % 2);
      const spinsY = 3 + ((index + 1) % 2);
      const targetX = baseTarget.x + 360 * spinsX;
      const targetY = baseTarget.y + 360 * spinsY;

      cube.style.transition = 'none';
      cube.style.transform = `rotateX(${startX}deg) rotateY(${startY}deg)`;
      cube.dataset.targetTransform = `rotateX(${targetX}deg) rotateY(${targetY}deg)`;
    } else {
      cube.style.transition = 'none';
      cube.style.transform = `rotateX(${baseTarget.x}deg) rotateY(${baseTarget.y}deg)`;
    }

    const shadow = document.createElement('div');
    shadow.className = 'die-shadow';

    scene.append(cube, shadow);
    return { scene, cube };
  }

  function renderDiceStage(diceEntries, diceSumText = '', animate = false) {
    if (!rollDiceStageEl) return [];
    rollDiceStageEl.innerHTML = '';

    if (!Array.isArray(diceEntries) || diceEntries.length === 0) {
      rollDiceStageEl.hidden = true;
      return [];
    }

    rollDiceStageEl.hidden = false;
    rollDiceStageEl.dataset.diceSize =
      diceEntries.length >= 7 ? 'compact' : diceEntries.length >= 4 ? 'medium' : 'normal';

    const cubes = [];
    diceEntries.forEach((entry, idx) => {
      if (idx > 0) {
        const op = document.createElement('span');
        op.className = 'roll-dice-op';
        op.textContent = entry.op || '+';
        rollDiceStageEl.appendChild(op);
      } else if (entry.op === '-') {
        const op = document.createElement('span');
        op.className = 'roll-dice-op';
        op.textContent = '-';
        rollDiceStageEl.appendChild(op);
      }

      const { scene, cube } = create3dDieElement(entry, idx, animate);
      cubes.push(cube);
      rollDiceStageEl.appendChild(scene);
    });

    if (diceSumText !== '') {
      const eq = document.createElement('span');
      eq.className = 'roll-dice-op roll-sum-reveal';
      eq.textContent = '=';
      const sumBox = document.createElement('div');
      sumBox.className = 'roll-dice-sum roll-sum-reveal';
      sumBox.textContent = String(diceSumText);
      if (animate) {
        eq.hidden = true;
        sumBox.hidden = true;
      }
      rollDiceStageEl.append(eq, sumBox);
    }

    return cubes;
  }

  function openRollModal({
    kicker,
    title,
    outcome = 'normal',
    bannerText = '',
    diceEntries = [],
    diceSumText = '',
    breakdownRows = [],
    finalLabel = 'RESULTADO FINAL',
    finalValue = '',
    showFinal = true,
    allowRollAgain = true,
    onRollAgain = null,
  }) {
    if (!rollModalEl || !rollDialogEl) return;

    cancelActiveRollAnimation();
    const myToken = activeRollToken;
    const shouldAnimate =
      Array.isArray(diceEntries) && diceEntries.length > 0 && !prefersReducedMotion();

    lastRollAction = allowRollAgain && typeof onRollAgain === 'function' ? onRollAgain : null;

    if (rollKickerEl) rollKickerEl.textContent = kicker || 'ROLAGEM';
    if (rollTitleEl) rollTitleEl.textContent = title || '';

    const cubes = renderDiceStage(diceEntries, diceSumText, shouldAnimate);

    if (rollBreakdownEl) {
      rollBreakdownEl.innerHTML = '';
      if (Array.isArray(breakdownRows) && breakdownRows.length > 0) {
        breakdownRows.forEach(({ label, value }) => {
          const row = document.createElement('div');
          row.className = 'roll-breakdown-row';
          const lbl = document.createElement('span');
          lbl.className = 'roll-breakdown-label';
          lbl.textContent = label;
          const val = document.createElement('strong');
          val.className = 'roll-breakdown-value';
          val.textContent = String(value);
          row.append(lbl, val);
          rollBreakdownEl.appendChild(row);
        });
      }
    }

    if (rollFinalBoxEl && showFinal) {
      if (rollFinalLabelEl) rollFinalLabelEl.textContent = finalLabel;
      if (rollFinalValueEl) rollFinalValueEl.textContent = String(finalValue);
    }

    const hasDice = Array.isArray(diceEntries) && diceEntries.length > 0;
    const revealFinalState = () => {
      isRollAnimating = false;
      rollAnimationTimer = null;
      rollDialogEl.dataset.rollState = 'done';
      rollDialogEl.dataset.rollOutcome = outcome;

      if (hasDice) {
        playDiceImpactSound(diceEntries.length);
        if (outcome === 'critical' || outcome === 'disaster') {
          specialSoundTimer = setTimeout(() => {
            specialSoundTimer = null;
            if (myToken !== activeRollToken || rollModalEl.hidden) return;
            if (outcome === 'critical') playCriticalSound();
            else if (outcome === 'disaster') playDisasterSound();
          }, 95);
        }
      }

      if (rollSpecialBannerEl) {
        if (bannerText) {
          rollSpecialBannerEl.textContent = bannerText;
          rollSpecialBannerEl.hidden = false;
        } else {
          rollSpecialBannerEl.textContent = '';
          rollSpecialBannerEl.hidden = true;
        }
      }

      if (rollDiceStageEl) {
        rollDiceStageEl.querySelectorAll('.roll-sum-reveal').forEach((el) => {
          el.hidden = false;
        });
        rollDiceStageEl.querySelectorAll('.die-scene').forEach((scene) => {
          scene.classList.remove('is-tossing');
          scene.classList.add('is-settled');
        });
      }

      if (rollBreakdownEl) {
        rollBreakdownEl.hidden = !(Array.isArray(breakdownRows) && breakdownRows.length > 0);
      }
      if (rollFinalBoxEl) {
        rollFinalBoxEl.hidden = !showFinal;
      }
      if (btnRollAgainEl) {
        btnRollAgainEl.hidden = !lastRollAction;
        btnRollAgainEl.disabled = false;
      }
    };

    if (!shouldAnimate) {
      rollModalEl.hidden = false;
      revealFinalState();
      return;
    }

    isRollAnimating = true;
    rollDialogEl.dataset.rollState = 'rolling';
    rollDialogEl.dataset.rollOutcome = 'rolling';

    if (rollSpecialBannerEl) {
      rollSpecialBannerEl.textContent = 'Rolando dados...';
      rollSpecialBannerEl.hidden = false;
    }
    if (rollBreakdownEl) rollBreakdownEl.hidden = true;
    if (rollFinalBoxEl) rollFinalBoxEl.hidden = true;
    if (btnRollAgainEl) {
      btnRollAgainEl.hidden = !lastRollAction;
      btnRollAgainEl.disabled = true;
    }

    rollModalEl.hidden = false;
    playDiceRollSound(diceEntries.length, ROLL_ANIMATION_MS);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (myToken !== activeRollToken || rollModalEl.hidden) return;
        cubes.forEach((cube, idx) => {
          const duration = Math.max(1550, ROLL_ANIMATION_MS - idx * 40);
          cube.style.transition = `transform ${duration}ms cubic-bezier(0.16, 1, 0.3, 1)`;
          if (cube.dataset.targetTransform) {
            cube.style.transform = cube.dataset.targetTransform;
          }
        });
      });
    });

    rollAnimationTimer = setTimeout(() => {
      if (myToken !== activeRollToken || rollModalEl.hidden) return;
      revealFinalState();
    }, ROLL_ANIMATION_MS);
  }

  function rollAttributeCheck(attrAbbr) {
    if (isRollAnimating) return;
    const abbr = String(attrAbbr || '').trim().toUpperCase();
    if (!abbr) return;

    const attrVal = getAttrValue(abbr);
    const attrName = ATTR_LABELS[abbr] ? `${ATTR_LABELS[abbr]} (${abbr})` : abbr;

    const d1 = rollD6();
    const d2 = rollD6();
    const diceSum = d1 + d2;
    const total = diceSum + attrVal;

    const isDisaster = d1 === 1 && d2 === 1;
    const isCritical = d1 === 6 && d2 === 6;
    const outcome = isCritical ? 'critical' : isDisaster ? 'disaster' : 'normal';

    recordRollHistory({
      type: 'atributo',
      name: attrName,
      dice: [d1, d2],
      diceSum,
      formula: `2d6 ${formatSignedMod(attrVal)}`,
      modifiers: `Atributo (${abbr}) ${formatSignedMod(attrVal)}`,
      total,
      outcome,
      attr: abbr,
      attrVal,
    });

    openRollModal({
      kicker: 'TESTE DE ATRIBUTO',
      title: attrName,
      outcome,
      bannerText: isCritical
        ? 'Sucesso Crítico! (6 + 6)'
        : isDisaster
          ? 'Desastre! (1 + 1)'
          : '',
      diceEntries: [
        { value: d1, sides: 6, title: '1º dado (d6)' },
        { value: d2, sides: 6, title: '2º dado (d6)' },
      ],
      diceSumText: String(diceSum),
      breakdownRows: [
        { label: '2d6', value: `${d1} + ${d2} = ${diceSum}` },
        { label: `Atributo (${abbr})`, value: formatSignedMod(attrVal) },
      ],
      finalLabel: 'RESULTADO FINAL',
      finalValue: String(total),
      onRollAgain: () => rollAttributeCheck(abbr),
    });
  }

  function setupAttributesInteraction() {
    const panelEl = document.getElementById('attrs-panel');
    const toggleBtn = document.getElementById('btn-toggle-attrs-edit');
    const attrInputs = Array.from(document.querySelectorAll('[data-attr]'));
    const attrCards = Array.from(document.querySelectorAll('[data-attr-card]'));
    if (!panelEl || attrInputs.length === 0) return;

    let isEditMode = false;

    const applyMode = (editMode) => {
      isEditMode = Boolean(editMode);
      panelEl.dataset.attrsMode = isEditMode ? 'edit' : 'roll';

      if (toggleBtn) {
        toggleBtn.setAttribute('aria-pressed', String(isEditMode));
        toggleBtn.classList.toggle('is-active', isEditMode);
        toggleBtn.title = isEditMode
          ? 'Modo de edição ativo — clique para voltar ao modo de rolagem'
          : 'Ativar modo de edição dos atributos';
      }

      attrInputs.forEach((inp) => {
        const abbr = inp.dataset.attr || '';
        const label = ATTR_LABELS[abbr] || abbr;
        inp.readOnly = !isEditMode;
        if (isEditMode) {
          inp.removeAttribute('inputmode');
          inp.title = `Editar ${label}`;
        } else {
          inp.setAttribute('inputmode', 'none');
          inp.title = `Clique para rolar 2d6 + ${abbr}`;
          if (document.activeElement === inp) inp.blur();
        }
      });

      attrCards.forEach((card) => {
        const abbr = card.dataset.attrCard || '';
        const label = ATTR_LABELS[abbr] || abbr;
        card.title = isEditMode ? `Editando ${label}` : `Clique para rolar 2d6 + ${abbr}`;
      });
    };

    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        applyMode(!isEditMode);
      });
    }

    attrCards.forEach((card) => {
      const abbr = card.dataset.attrCard;
      card.addEventListener('click', () => {
        if (isEditMode) return;
        rollAttributeCheck(abbr);
      });
    });

    attrInputs.forEach((inp) => {
      const abbr = inp.dataset.attr;
      inp.addEventListener('keydown', (e) => {
        if (!isEditMode && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          rollAttributeCheck(abbr);
        }
      });
    });

    applyMode(false);
  }

  function rollSkillCheck(rowId, skillName) {
    if (isRollAnimating) return;
    const selAtb = document.getElementById(`${rowId}-atb`);
    const inpPts = document.getElementById(`${rowId}-pts`);

    const atbAbbr = (selAtb?.value || '').trim();
    const skillPts = Number(inpPts?.value) || 0;
    const attrVal = atbAbbr ? getAttrValue(atbAbbr) : 0;

    const d1 = rollD6();
    const d2 = rollD6();
    const diceSum = d1 + d2;
    const total = diceSum + skillPts + attrVal;

    const isDisaster = d1 === 1 && d2 === 1;
    const isCritical = d1 === 6 && d2 === 6;
    const outcome = isCritical ? 'critical' : isDisaster ? 'disaster' : 'normal';

    const attrModText = atbAbbr
      ? `Atributo (${atbAbbr}) ${formatSignedMod(attrVal)}`
      : `Atributo ${formatSignedMod(attrVal)}`;
    recordRollHistory({
      type: 'pericia',
      name: skillName,
      dice: [d1, d2],
      diceSum,
      formula: `2d6 ${formatSignedMod(skillPts)} ${formatSignedMod(attrVal)}`,
      modifiers: `Perícia ${formatSignedMod(skillPts)} • ${attrModText}`,
      total,
      outcome,
      skillName,
      skillPts,
      attr: atbAbbr,
      attrVal,
    });

    openRollModal({
      kicker: 'TESTE DE PERÍCIA',
      title: skillName,
      outcome,
      bannerText: isCritical
        ? 'Sucesso Crítico! (6 + 6)'
        : isDisaster
          ? 'Desastre! (1 + 1)'
          : '',
      diceEntries: [
        { value: d1, sides: 6, title: '1º dado (d6)' },
        { value: d2, sides: 6, title: '2º dado (d6)' },
      ],
      diceSumText: String(diceSum),
      breakdownRows: [
        { label: '2d6', value: `${d1} + ${d2} = ${diceSum}` },
        { label: 'Perícia', value: formatSignedMod(skillPts) },
        {
          label: atbAbbr ? `Atributo (${atbAbbr})` : 'Atributo (Nenhum)',
          value: formatSignedMod(attrVal),
        },
      ],
      finalLabel: 'RESULTADO FINAL',
      finalValue: String(total),
      onRollAgain: () => rollSkillCheck(rowId, skillName),
    });
  }

  function rollCombatAttack(combatId) {
    if (isRollAnimating) return;
    const item = combatItems.find((c) => c.id === combatId);
    if (!item) return;

    const linkedSkill = findSkillRowByName(item.skill);
    let resolvedSkillName = 'Nenhuma';
    let atbAbbr = '';
    let skillPts = 0;

    if (linkedSkill) {
      resolvedSkillName = linkedSkill.skillName;
      const selAtb = document.getElementById(`${linkedSkill.rowId}-atb`);
      const inpPts = document.getElementById(`${linkedSkill.rowId}-pts`);
      atbAbbr = (selAtb?.value || '').trim();
      skillPts = Number(inpPts?.value) || 0;
    } else if (!item.skill && (item.atb || item.pts)) {
      resolvedSkillName = 'Ataque (Legado)';
      atbAbbr = (item.atb || '').trim();
      skillPts = Number(item.pts) || 0;
    } else if (item.skill) {
      resolvedSkillName = `${item.skill} (não vinculada)`;
    }

    const attrVal = atbAbbr ? getAttrValue(atbAbbr) : 0;
    const d1 = rollD6();
    const d2 = rollD6();
    const diceSum = d1 + d2;
    const total = diceSum + skillPts + attrVal;

    const isDisaster = d1 === 1 && d2 === 1;
    const isCritical = d1 === 6 && d2 === 6;
    const outcome = isCritical ? 'critical' : isDisaster ? 'disaster' : 'normal';

    const attackTitle = item.name || 'Ataque sem nome';
    const attrModText = atbAbbr
      ? `Atributo (${atbAbbr}) ${formatSignedMod(attrVal)}`
      : `Atributo ${formatSignedMod(attrVal)}`;
    recordRollHistory({
      type: 'ataque',
      name: attackTitle,
      dice: [d1, d2],
      diceSum,
      formula: `2d6 ${formatSignedMod(skillPts)} ${formatSignedMod(attrVal)}`,
      modifiers: `Perícia (${resolvedSkillName}) ${formatSignedMod(skillPts)} • ${attrModText}`,
      total,
      outcome,
      skillName: resolvedSkillName,
      skillPts,
      attr: atbAbbr,
      attrVal,
    });

    openRollModal({
      kicker: 'ROLAGEM DE ATAQUE',
      title: attackTitle,
      outcome,
      bannerText: isCritical
        ? 'Sucesso Crítico! (6 + 6)'
        : isDisaster
          ? 'Desastre! (1 + 1)'
          : '',
      diceEntries: [
        { value: d1, sides: 6, title: '1º dado (d6)' },
        { value: d2, sides: 6, title: '2º dado (d6)' },
      ],
      diceSumText: String(diceSum),
      breakdownRows: [
        { label: 'Perícia', value: resolvedSkillName },
        { label: '2d6', value: `${d1} + ${d2} = ${diceSum}` },
        { label: 'Pontos da Perícia', value: formatSignedMod(skillPts) },
        {
          label: atbAbbr ? `Atributo (${atbAbbr})` : 'Atributo (Nenhum)',
          value: formatSignedMod(attrVal),
        },
      ],
      finalLabel: 'RESULTADO FINAL',
      finalValue: String(total),
      onRollAgain: () => rollCombatAttack(combatId),
    });
  }

  function parseDamageFormula(rawFormula) {
    const formula = String(rawFormula ?? '').trim();
    if (!formula) {
      return {
        ok: false,
        error: 'Nenhuma fórmula de dano cadastrada para este ataque.',
      };
    }

    if (!/^[0-9dD+\-\s]+$/.test(formula)) {
      return {
        ok: false,
        error: `Fórmula de dano inválida: "${formula}". Use formatos como 2d6+3, 1d8 ou 5.`,
      };
    }

    const termRegex = /\s*([+-]?)\s*(\d*[dD]\d+|\d+)\s*/y;
    const terms = [];
    let pos = 0;

    while (pos < formula.length) {
      termRegex.lastIndex = pos;
      const match = termRegex.exec(formula);
      if (!match) {
        return {
          ok: false,
          error: `Fórmula de dano inválida: "${formula}". Use formatos como 2d6+3, 1d8 ou 5.`,
        };
      }

      const signStr = match[1];
      const body = match[2];
      if (pos > 0 && !signStr) {
        return {
          ok: false,
          error: `Fórmula de dano inválida: "${formula}". Use formatos como 2d6+3, 1d8 ou 5.`,
        };
      }

      const sign = signStr === '-' ? -1 : 1;
      const diceMatch = body.match(/^(\d*)[dD](\d+)$/);
      if (diceMatch) {
        const count = diceMatch[1] === '' ? 1 : Number(diceMatch[1]);
        const sides = Number(diceMatch[2]);
        if (!Number.isInteger(count) || count < 1 || count > 100) {
          return {
            ok: false,
            error: `Quantidade de dados inválida em "${body}". Informe entre 1 e 100 dados.`,
          };
        }
        if (!Number.isInteger(sides) || sides < 2 || sides > 1000) {
          return {
            ok: false,
            error: `Tipo de dado inválido em "${body}". Informe entre d2 e d1000.`,
          };
        }
        terms.push({
          kind: 'dice',
          sign,
          count,
          sides,
          label: `${count}d${sides}`,
        });
      } else {
        const value = Number(body);
        if (!Number.isFinite(value)) {
          return {
            ok: false,
            error: `Modificador inválido em "${formula}".`,
          };
        }
        terms.push({ kind: 'mod', sign, value });
      }

      pos = termRegex.lastIndex;
    }

    if (terms.length === 0) {
      return {
        ok: false,
        error: `Fórmula de dano inválida: "${formula}".`,
      };
    }

    return { ok: true, formula, terms };
  }

  function rollCombatDamage(combatId) {
    if (isRollAnimating) return;
    const item = combatItems.find((c) => c.id === combatId);
    if (!item) return;

    const attackTitle = item.name || 'Ataque sem nome';
    const parsed = parseDamageFormula(item.damage);

    if (!parsed.ok) {
      openRollModal({
        kicker: 'ROLAGEM DE DANO',
        title: attackTitle,
        outcome: 'error',
        bannerText: parsed.error,
        diceEntries: [],
        breakdownRows: item.damage
          ? [{ label: 'Fórmula cadastrada', value: item.damage }]
          : [],
        showFinal: false,
        allowRollAgain: false,
      });
      return;
    }

    const diceEntries = [];
    const diceGroupTexts = [];
    let diceSubtotal = 0;
    let modTotal = 0;
    let hasMods = false;

    parsed.terms.forEach((term) => {
      if (term.kind === 'dice') {
        const rolls = [];
        for (let i = 0; i < term.count; i += 1) {
          const r = rollDie(term.sides);
          rolls.push(r);
          diceEntries.push({
            value: r,
            sides: term.sides,
            op: term.sign < 0 ? '-' : '+',
            title: `d${term.sides}`,
          });
        }
        const groupSum = rolls.reduce((acc, v) => acc + v, 0);
        diceSubtotal += term.sign * groupSum;
        const prefix = term.sign < 0 ? '-' : diceGroupTexts.length > 0 ? '+ ' : '';
        diceGroupTexts.push(`${prefix}${term.label} (${rolls.join(' + ')})`);
      } else {
        hasMods = true;
        modTotal += term.sign * term.value;
      }
    });

    const total = diceSubtotal + modTotal;
    const breakdownRows = [{ label: 'Fórmula', value: parsed.formula }];

    if (diceEntries.length > 0) {
      breakdownRows.push({
        label: 'Dados',
        value: `${diceGroupTexts.join(' ')} = ${diceSubtotal}`,
      });
    }
    if (hasMods || diceEntries.length === 0) {
      breakdownRows.push({
        label: diceEntries.length > 0 ? 'Modificadores' : 'Dano Fixo',
        value: diceEntries.length > 0 ? formatSignedMod(modTotal) : String(modTotal),
      });
    }
    if (item.damageType) {
      breakdownRows.push({ label: 'Tipo de Dano', value: item.damageType });
    }

    const rolledDiceValues = diceEntries.map((d) => d.value);
    const diceDetails = diceEntries.length > 0 ? `${diceGroupTexts.join(' ')} = ${diceSubtotal}` : '';
    const modSummary = hasMods
      ? `Modificadores ${formatSignedMod(modTotal)}`
      : diceEntries.length === 0
        ? `Dano fixo ${modTotal}`
        : 'Sem modificadores';

    recordRollHistory({
      type: 'dano',
      name: attackTitle,
      dice: rolledDiceValues,
      diceSum: diceSubtotal,
      formula: parsed.formula,
      modifiers: item.damageType ? `${modSummary} • ${item.damageType}` : modSummary,
      total,
      outcome: 'damage',
      damageFormula: parsed.formula,
      diceDetails,
      modTotal,
      damageType: item.damageType || '',
    });

    openRollModal({
      kicker: 'ROLAGEM DE DANO',
      title: attackTitle,
      outcome: 'damage',
      diceEntries,
      diceSumText: diceEntries.length > 1 ? String(diceSubtotal) : '',
      breakdownRows,
      finalLabel: 'DANO TOTAL',
      finalValue: String(total),
      onRollAgain: () => rollCombatDamage(combatId),
    });
  }

  // ---------- Histórico Permanente de Rolagens ----------
  const rollHistoryListEl = document.getElementById('roll-history-list');
  const rollHistoryCountEl = document.getElementById('roll-history-count');
  const rollHistoryFiltersEl = document.getElementById('roll-history-filters');
  const btnClearRollHistoryEl = document.getElementById('btn-clear-roll-history');

  function formatRollTimestamp(isoString) {
    if (!isoString) return '—';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return String(isoString);
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function getRollTypeLabel(type) {
    if (type === 'atributo') return 'Atributo';
    if (type === 'pericia') return 'Perícia';
    if (type === 'ataque') return 'Ataque';
    if (type === 'dano') return 'Dano';
    return 'Rolagem';
  }

  function recordRollHistory(entry) {
    const usedIds = new Set(rollHistory.map((item) => item.id));
    const record = {
      id: generateUniqueId('rol', usedIds),
      type: ROLL_HISTORY_TYPES.includes(entry.type) ? entry.type : 'pericia',
      name: String(entry.name || 'Rolagem').trim(),
      timestamp: new Date().toISOString(),
      dice: Array.isArray(entry.dice) ? entry.dice.map((n) => Number(n) || 0) : [],
      diceSum: Number(entry.diceSum) || 0,
      formula: String(entry.formula || '').trim(),
      modifiers: String(entry.modifiers || '').trim(),
      total: Number(entry.total) || 0,
      outcome: ROLL_HISTORY_OUTCOMES.includes(entry.outcome) ? entry.outcome : 'normal',
    };

    if (record.type === 'atributo') {
      record.attr = String(entry.attr || '').trim();
      record.attrVal = Number(entry.attrVal) || 0;
    } else if (record.type === 'pericia' || record.type === 'ataque') {
      record.skillName = String(entry.skillName || '').trim();
      record.skillPts = Number(entry.skillPts) || 0;
      record.attr = String(entry.attr || '').trim();
      record.attrVal = Number(entry.attrVal) || 0;
    } else if (record.type === 'dano') {
      record.damageFormula = String(entry.damageFormula || record.formula).trim();
      record.diceDetails = String(entry.diceDetails || '').trim();
      record.modTotal = Number(entry.modTotal) || 0;
      record.damageType = String(entry.damageType || '').trim();
    }

    rollHistory = [record, ...rollHistory].slice(0, MAX_ROLL_HISTORY);
    renderRollHistory();
    saveSheet();
  }

  function setRollHistoryFilter(nextFilter) {
    rollHistoryFilter = nextFilter || 'all';
    if (rollHistoryFiltersEl) {
      rollHistoryFiltersEl.querySelectorAll('[data-history-filter]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.historyFilter === rollHistoryFilter);
      });
    }
    renderRollHistory();
  }

  function renderRollHistory() {
    if (!rollHistoryListEl) return;
    rollHistoryListEl.innerHTML = '';

    const totalCount = rollHistory.length;
    const filtered =
      rollHistoryFilter === 'all'
        ? rollHistory
        : rollHistory.filter((item) => item.type === rollHistoryFilter);

    if (rollHistoryCountEl) {
      if (rollHistoryFilter === 'all') {
        rollHistoryCountEl.textContent = `${totalCount} ${totalCount === 1 ? 'registro' : 'registros'}`;
      } else {
        rollHistoryCountEl.textContent = `${filtered.length} de ${totalCount}`;
      }
    }

    if (btnClearRollHistoryEl) {
      btnClearRollHistoryEl.disabled = totalCount === 0;
    }

    if (filtered.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-list-msg';
      empty.textContent =
        totalCount === 0
          ? 'Nenhuma rolagem registrada ainda.'
          : 'Nenhuma rolagem encontrada para este filtro.';
      rollHistoryListEl.appendChild(empty);
      return;
    }

    filtered.forEach((rec) => {
      const card = document.createElement('article');
      card.className = 'dynamic-card history-card';
      card.dataset.rollOutcome = rec.outcome || 'normal';
      card.dataset.rollType = rec.type || 'pericia';

      const topRow = document.createElement('div');
      topRow.className = 'history-card-top';

      const mainInfo = document.createElement('div');
      mainInfo.className = 'history-card-info';

      const titleRow = document.createElement('div');
      titleRow.className = 'history-title-row';

      const typeBadge = document.createElement('span');
      typeBadge.className = `history-type-badge history-type-${rec.type}`;
      typeBadge.textContent = getRollTypeLabel(rec.type);

      const title = document.createElement('h4');
      title.className = 'card-title';
      title.textContent = rec.name || 'Rolagem';

      titleRow.append(typeBadge, title);

      if (rec.outcome === 'critical' || rec.outcome === 'disaster') {
        const specialBadge = document.createElement('span');
        specialBadge.className = `history-special-badge history-special-${rec.outcome}`;
        specialBadge.textContent = rec.outcome === 'critical' ? 'Sucesso Crítico' : 'Desastre';
        titleRow.appendChild(specialBadge);
      }

      const timeEl = document.createElement('span');
      timeEl.className = 'history-timestamp';
      timeEl.textContent = formatRollTimestamp(rec.timestamp);

      mainInfo.append(titleRow, timeEl);

      const totalBox = document.createElement('div');
      totalBox.className = 'history-total-box';
      const totalLbl = document.createElement('span');
      totalLbl.className = 'history-total-label';
      totalLbl.textContent = rec.type === 'dano' ? 'DANO' : 'TOTAL';
      const totalVal = document.createElement('strong');
      totalVal.className = 'history-total-value';
      totalVal.textContent = String(rec.total);
      totalBox.append(totalLbl, totalVal);

      topRow.append(mainInfo, totalBox);

      const details = document.createElement('div');
      details.className = 'history-card-details';

      if (Array.isArray(rec.dice) && rec.dice.length > 0) {
        const diceRow = document.createElement('div');
        diceRow.className = 'history-dice-row';

        const diceLbl = document.createElement('span');
        diceLbl.className = 'history-detail-label';
        diceLbl.textContent = 'Dados:';
        diceRow.appendChild(diceLbl);

        const diceChips = document.createElement('div');
        diceChips.className = 'history-dice-chips';
        rec.dice.forEach((val) => {
          const chip = document.createElement('span');
          chip.className = 'history-die-chip';
          chip.textContent = String(val);
          diceChips.appendChild(chip);
        });
        diceRow.appendChild(diceChips);

        const sumSpan = document.createElement('span');
        sumSpan.className = 'history-dice-sum';
        sumSpan.textContent = `= ${rec.diceSum}`;
        diceRow.appendChild(sumSpan);

        details.appendChild(diceRow);
      }

      const formulaLine = document.createElement('div');
      formulaLine.className = 'history-detail-line';
      const fLbl = document.createElement('span');
      fLbl.className = 'history-detail-label';
      fLbl.textContent = 'Fórmula:';
      const fVal = document.createElement('span');
      fVal.className = 'history-detail-value';
      fVal.textContent = rec.formula || '—';
      formulaLine.append(fLbl, fVal);
      details.appendChild(formulaLine);

      if (rec.modifiers) {
        const modLine = document.createElement('div');
        modLine.className = 'history-detail-line';
        const mLbl = document.createElement('span');
        mLbl.className = 'history-detail-label';
        mLbl.textContent = 'Detalhes:';
        const mVal = document.createElement('span');
        mVal.className = 'history-detail-value';
        mVal.textContent = rec.modifiers;
        modLine.append(mLbl, mVal);
        details.appendChild(modLine);
      }

      card.append(topRow, details);
      rollHistoryListEl.appendChild(card);
    });
  }

  function setupRollHistory() {
    if (rollHistoryFiltersEl) {
      rollHistoryFiltersEl.querySelectorAll('[data-history-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          setRollHistoryFilter(btn.dataset.historyFilter);
        });
      });
    }

    if (btnClearRollHistoryEl) {
      btnClearRollHistoryEl.addEventListener('click', () => {
        if (rollHistory.length === 0) return;
        if (
          !confirm(
            'Deseja limpar todo o histórico de rolagens deste personagem? Os demais dados da ficha não serão alterados.'
          )
        ) {
          return;
        }
        rollHistory = [];
        renderRollHistory();
        saveSheet();
      });
    }
  }

  function setupSkillRollModal() {
    if (!rollModalEl) return;
    const btnClose = document.getElementById('btn-close-roll-modal');
    const btnOk = document.getElementById('btn-roll-ok');

    if (btnClose) btnClose.addEventListener('click', closeSkillRollModal);
    if (btnOk) btnOk.addEventListener('click', closeSkillRollModal);
    if (btnRollAgainEl) {
      btnRollAgainEl.addEventListener('click', () => {
        if (typeof lastRollAction === 'function') {
          lastRollAction();
        }
      });
    }

    rollModalEl.addEventListener('click', (e) => {
      if (e.target === rollModalEl) closeSkillRollModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !rollModalEl.hidden) {
        closeSkillRollModal();
      }
    });
  }

  // ---------- Combate Dinâmico (Formulário + Cartões) ----------
  const combatFormEl = document.getElementById('combat-form');
  const combatFormTitleEl = document.getElementById('combat-form-title');
  const combatFormNameEl = document.getElementById('combat-form-name');
  const combatFormDamageEl = document.getElementById('combat-form-damage');
  const combatFormDamageTypeEl = document.getElementById('combat-form-damage-type');
  const combatFormRangeEl = document.getElementById('combat-form-range');
  const combatFormSkillEl = document.getElementById('combat-form-skill');
  const combatImageInputEl = document.getElementById('combat-form-image');
  const combatImagePreviewBoxEl = document.getElementById('combat-image-preview-box');
  const combatImagePreviewEl = document.getElementById('combat-image-preview');
  const btnCombatSelectImageEl = document.getElementById('btn-combat-select-image');
  const btnCombatRemoveImageEl = document.getElementById('btn-combat-remove-image');
  const combatFormNotesEl = document.getElementById('combat-form-notes');
  const combatListEl = document.getElementById('combat-list');

  let combatFormImageData = '';

  function setCombatFormImage(dataUrl) {
    combatFormImageData = dataUrl || '';
    if (combatFormImageData) {
      combatImagePreviewEl.src = combatFormImageData;
      combatImagePreviewBoxEl.hidden = false;
      btnCombatRemoveImageEl.hidden = false;
      btnCombatSelectImageEl.textContent = 'Trocar imagem';
    } else {
      combatImagePreviewEl.removeAttribute('src');
      combatImagePreviewBoxEl.hidden = true;
      btnCombatRemoveImageEl.hidden = true;
      btnCombatSelectImageEl.textContent = 'Selecionar imagem';
    }
  }

  function compressImageFile(file, maxDim = 480, quality = 0.78) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Erro ao ler imagem.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Não foi possível processar a imagem neste navegador.'));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          try {
            const compressed = canvas.toDataURL('image/jpeg', quality);
            if (!compressed || !compressed.startsWith('data:image/')) {
              reject(new Error('Falha ao comprimir a imagem selecionada.'));
              return;
            }
            resolve(compressed);
          } catch {
            reject(new Error('Não foi possível comprimir a imagem selecionada.'));
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function closeCombatForm() {
    if (!combatFormEl) return;
    editingCombatId = null;
    combatFormEl.reset();
    setCombatFormImage('');
    combatFormEl.hidden = true;
  }

  function openCombatForm(record = null) {
    if (!combatFormEl) return;
    if (record) {
      editingCombatId = record.id;
      combatFormTitleEl.textContent = 'Editar Ataque';
      combatFormNameEl.value = record.name || '';
      combatFormDamageEl.value = record.damage || '';
      combatFormDamageTypeEl.value = record.damageType || '';
      combatFormRangeEl.value = record.range || '';
      combatFormSkillEl.value = record.skill || '';
      combatFormNotesEl.value = record.notes || '';
      setCombatFormImage(record.image || '');
    } else {
      editingCombatId = null;
      combatFormTitleEl.textContent = 'Novo Ataque';
      combatFormEl.reset();
      setCombatFormImage('');
    }
    combatFormEl.hidden = false;
    combatFormNameEl.focus();
  }

  function renderCombatList() {
    if (!combatListEl) return;
    combatListEl.innerHTML = '';

    if (combatItems.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-list-msg';
      empty.textContent = 'Nenhum ataque cadastrado.';
      combatListEl.appendChild(empty);
      return;
    }

    combatItems.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'dynamic-card combat-card';
      card.dataset.recordId = item.id;

      const header = document.createElement('div');
      header.className = 'card-header';

      const titleWrap = document.createElement('div');
      titleWrap.className = 'card-title-wrap';

      if (item.image) {
        const thumb = document.createElement('img');
        thumb.className = 'combat-card-thumb';
        thumb.src = item.image;
        thumb.alt = item.name || 'Imagem do ataque';
        titleWrap.appendChild(thumb);
      }

      const title = document.createElement('h4');
      title.className = 'card-title';
      title.textContent = item.name || 'Ataque sem nome';
      titleWrap.appendChild(title);

      const legacyCalcVal = calcCombatValue(item.atb, item.pts);
      if (legacyCalcVal !== '') {
        const valBadge = document.createElement('span');
        valBadge.className = 'card-value-badge';
        valBadge.title = 'Valor Total (ATB + Pts)';
        valBadge.textContent = `VALOR ${legacyCalcVal}`;
        titleWrap.appendChild(valBadge);
      }

      const actions = document.createElement('div');
      actions.className = 'card-actions no-print';

      const btnEdit = document.createElement('button');
      btnEdit.type = 'button';
      btnEdit.className = 'card-action-btn';
      btnEdit.textContent = 'Editar';
      btnEdit.addEventListener('click', () => openCombatForm(item));

      const btnRemove = document.createElement('button');
      btnRemove.type = 'button';
      btnRemove.className = 'card-action-btn card-action-danger';
      btnRemove.textContent = 'Excluir';
      btnRemove.addEventListener('click', () => {
        if (!confirm(`Deseja excluir o ataque "${item.name || 'sem nome'}"?`)) return;
        if (editingCombatId === item.id) closeCombatForm();
        combatItems = combatItems.filter((c) => c.id !== item.id);
        renderCombatList();
        saveSheet();
      });

      actions.append(btnEdit, btnRemove);
      header.append(titleWrap, actions);

      const meta = document.createElement('div');
      meta.className = 'card-meta-grid combat-meta-grid';

      const addMeta = (container, label, value, fullWidth = false) => {
        const box = document.createElement('div');
        box.className = fullWidth ? 'card-meta-item card-meta-full' : 'card-meta-item';
        const lbl = document.createElement('span');
        lbl.className = 'card-meta-label';
        lbl.textContent = label;
        const val = document.createElement('span');
        val.className = 'card-meta-value';
        val.textContent = value !== '' && value !== undefined && value !== null ? String(value) : '—';
        box.append(lbl, val);
        container.appendChild(box);
      };

      addMeta(meta, 'Perícia', item.skill);
      addMeta(meta, 'Dano', item.damage);
      addMeta(meta, 'Alcance', item.range);
      addMeta(meta, 'Tipo de Dano', item.damageType);

      const rollActions = document.createElement('div');
      rollActions.className = 'combat-roll-actions no-print';

      const btnRollAttack = document.createElement('button');
      btnRollAttack.type = 'button';
      btnRollAttack.className = 'combat-roll-btn combat-roll-attack';
      btnRollAttack.append(createDieIconSvg(), document.createTextNode('Rolar Ataque'));
      btnRollAttack.addEventListener('click', () => rollCombatAttack(item.id));

      const btnRollDamage = document.createElement('button');
      btnRollDamage.type = 'button';
      btnRollDamage.className = 'combat-roll-btn combat-roll-damage';
      btnRollDamage.append(createDieIconSvg(), document.createTextNode('Rolar Dano'));
      btnRollDamage.addEventListener('click', () => rollCombatDamage(item.id));

      rollActions.append(btnRollAttack, btnRollDamage);

      card.append(header, rollActions, meta);

      const hasExtraDetails = Boolean(item.notes || item.atb || item.pts);

      if (hasExtraDetails) {
        const detailsEl = document.createElement('details');
        detailsEl.className = 'card-details';

        const summary = document.createElement('summary');
        summary.textContent = 'Detalhes do ataque';
        detailsEl.appendChild(summary);

        const detailsGrid = document.createElement('div');
        detailsGrid.className = 'card-meta-grid combat-details-grid';

        if (item.atb || item.pts) {
          addMeta(detailsGrid, 'ATB / Pts (Legado)', `${item.atb || '—'} / ${item.pts || '0'} (Valor ${legacyCalcVal !== '' ? legacyCalcVal : '—'})`, true);
        }

        if (item.notes) {
          addMeta(detailsGrid, 'Descrição', item.notes, true);
        }

        detailsEl.appendChild(detailsGrid);
        card.appendChild(detailsEl);
      }

      combatListEl.appendChild(card);
    });
  }

  function setupCombatDynamic() {
    const skillsDatalist = document.getElementById('combat-skills-datalist');
    if (skillsDatalist) {
      skillsDatalist.innerHTML = '';
      SKILL_NAMES.forEach((name) => {
        const opt = document.createElement('option');
        opt.value = name;
        skillsDatalist.appendChild(opt);
      });
    }

    const btnNew = document.getElementById('btn-new-combat');
    const btnCancel = document.getElementById('combat-form-cancel');

    if (btnNew) {
      btnNew.addEventListener('click', () => openCombatForm(null));
    }
    if (btnCancel) {
      btnCancel.addEventListener('click', () => closeCombatForm());
    }
    if (btnCombatSelectImageEl && combatImageInputEl) {
      btnCombatSelectImageEl.addEventListener('click', () => combatImageInputEl.click());
    }
    if (btnCombatRemoveImageEl) {
      btnCombatRemoveImageEl.addEventListener('click', () => {
        setCombatFormImage('');
        if (combatImageInputEl) combatImageInputEl.value = '';
      });
    }
    if (combatImageInputEl) {
      combatImageInputEl.addEventListener('change', async () => {
        const file = combatImageInputEl.files[0];
        if (!file) return;
        try {
          const dataUrl = await compressImageFile(file);
          setCombatFormImage(dataUrl);
        } catch (err) {
          alert(err.message || 'Não foi possível carregar a imagem.');
        }
        combatImageInputEl.value = '';
      });
    }
    if (combatFormEl) {
      combatFormEl.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = combatFormNameEl.value.trim();
        const damage = combatFormDamageEl.value.trim();
        const damageType = combatFormDamageTypeEl.value.trim();
        const range = combatFormRangeEl.value.trim();
        const skill = combatFormSkillEl.value.trim();
        const notes = combatFormNotesEl.value.trim();

        if (!name) {
          combatFormNameEl.focus();
          return;
        }
        if (!damage) {
          combatFormDamageEl.focus();
          return;
        }

        const payload = {
          name,
          damage,
          damageType,
          range,
          skill,
          image: combatFormImageData,
          notes,
        };

        const previousCombatItems = combatItems;
        if (editingCombatId) {
          combatItems = combatItems.map((item) =>
            item.id === editingCombatId ? { ...item, ...payload } : item
          );
        } else {
          const usedIds = new Set(combatItems.map((item) => item.id));
          combatItems = [
            ...combatItems,
            {
              id: generateUniqueId('cbt', usedIds),
              ...payload,
            },
          ];
        }

        if (!saveSheet()) {
          combatItems = previousCombatItems;
          return;
        }

        closeCombatForm();
        renderCombatList();
      });
    }
  }

  // ---------- Inventário Dinâmico (Formulário + Cartões) ----------
  const INVENTORY_STATUS_OPTIONS = ['Equipado', 'Mochila', 'Guardado'];
  const inventoryFormEl = document.getElementById('inventory-form');
  const inventoryFormTitleEl = document.getElementById('inventory-form-title');
  const invFormItemEl = document.getElementById('inv-form-item');
  const invFormDescEl = document.getElementById('inv-form-desc');
  const invFormQtdEl = document.getElementById('inv-form-qtd');
  const invFormStatusEl = document.getElementById('inv-form-status');
  const invFormPesoEl = document.getElementById('inv-form-peso');
  const invFormPesoTotalEl = document.getElementById('inv-form-peso-total');
  const inventoryListEl = document.getElementById('inventory-list');

  function parseDecimalValue(raw) {
    const cleaned = String(raw ?? '').trim().replace(',', '.');
    if (cleaned === '') return NaN;
    return Number(cleaned);
  }

  function formatWeight(num) {
    const safe = Number.isFinite(num) && num > 0 ? num : 0;
    return Number(safe.toFixed(3)).toString().replace('.', ',');
  }

  function calcItemTotalWeight(qtdRaw, pesoUnitRaw) {
    const pesoUnit = parseDecimalValue(pesoUnitRaw);
    if (!Number.isFinite(pesoUnit) || pesoUnit <= 0) return 0;
    const qtd = parseDecimalValue(qtdRaw);
    if (Number.isNaN(qtd)) return pesoUnit;
    if (!Number.isFinite(qtd) || qtd <= 0) return 0;
    return qtd * pesoUnit;
  }

  function normalizeInventoryStatus(rawStatus) {
    const cleaned = String(rawStatus ?? '').trim();
    const match = INVENTORY_STATUS_OPTIONS.find(
      (opt) => opt.toLowerCase() === cleaned.toLowerCase()
    );
    return match || 'Mochila';
  }

  function isItemCarried(status) {
    return normalizeInventoryStatus(status) !== 'Guardado';
  }

  function updateInventoryFormTotalWeight() {
    if (!invFormPesoTotalEl) return;
    const total = calcItemTotalWeight(invFormQtdEl?.value, invFormPesoEl?.value);
    invFormPesoTotalEl.value = formatWeight(total);
  }

  function closeInventoryForm() {
    if (!inventoryFormEl) return;
    editingInventoryId = null;
    inventoryFormEl.reset();
    if (invFormQtdEl) invFormQtdEl.value = '1';
    if (invFormStatusEl) invFormStatusEl.value = 'Mochila';
    updateInventoryFormTotalWeight();
    inventoryFormEl.hidden = true;
  }

  function openInventoryForm(record = null) {
    if (!inventoryFormEl) return;
    if (record) {
      editingInventoryId = record.id;
      inventoryFormTitleEl.textContent = 'Editar Item';
      invFormItemEl.value = record.item || '';
      invFormDescEl.value = record.descricao || '';
      invFormQtdEl.value = record.qtd ?? '1';
      invFormStatusEl.value = normalizeInventoryStatus(record.status);
      invFormPesoEl.value = record.pesoUnit ?? '';
    } else {
      editingInventoryId = null;
      inventoryFormTitleEl.textContent = 'Novo Item';
      inventoryFormEl.reset();
      invFormQtdEl.value = '1';
      invFormStatusEl.value = 'Mochila';
    }
    updateInventoryFormTotalWeight();
    inventoryFormEl.hidden = false;
    invFormItemEl.focus();
  }

  function renderInventoryList() {
    if (!inventoryListEl) return;
    inventoryListEl.innerHTML = '';

    if (inventoryItems.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-list-msg';
      empty.textContent = 'Nenhum item cadastrado.';
      inventoryListEl.appendChild(empty);
      return;
    }

    inventoryItems.forEach((rec) => {
      const status = normalizeInventoryStatus(rec.status);
      const carried = isItemCarried(status);
      const pesoUnitNum = parseDecimalValue(rec.pesoUnit);
      const pesoTotalNum = calcItemTotalWeight(rec.qtd, rec.pesoUnit);

      const card = document.createElement('article');
      card.className = `dynamic-card inventory-card${carried ? '' : ' inventory-card-stored'}`;
      card.dataset.recordId = rec.id;

      const header = document.createElement('div');
      header.className = 'card-header';

      const titleWrap = document.createElement('div');
      titleWrap.className = 'card-title-wrap';

      const title = document.createElement('h4');
      title.className = 'card-title';
      title.textContent = rec.item || 'Item sem nome';
      titleWrap.appendChild(title);

      const statusBadge = document.createElement('span');
      statusBadge.className = `inv-item-status-badge inv-status-${status.toLowerCase()}`;
      statusBadge.textContent = carried ? status : `${status} (fora da carga)`;
      titleWrap.appendChild(statusBadge);

      const actions = document.createElement('div');
      actions.className = 'card-actions no-print';

      const btnEdit = document.createElement('button');
      btnEdit.type = 'button';
      btnEdit.className = 'card-action-btn';
      btnEdit.textContent = 'Editar';
      btnEdit.addEventListener('click', () => openInventoryForm(rec));

      const btnRemove = document.createElement('button');
      btnRemove.type = 'button';
      btnRemove.className = 'card-action-btn card-action-danger';
      btnRemove.textContent = 'Remover';
      btnRemove.addEventListener('click', () => {
        if (editingInventoryId === rec.id) closeInventoryForm();
        inventoryItems = inventoryItems.filter((i) => i.id !== rec.id);
        renderInventoryList();
        updateInventorySummary();
        saveSheet();
      });

      actions.append(btnEdit, btnRemove);
      header.append(titleWrap, actions);
      card.appendChild(header);

      if (rec.descricao) {
        const desc = document.createElement('p');
        desc.className = 'inventory-card-desc';
        desc.textContent = rec.descricao;
        card.appendChild(desc);
      }

      const meta = document.createElement('div');
      meta.className = 'card-meta-grid inventory-meta-grid';

      const addMeta = (label, value) => {
        const box = document.createElement('div');
        box.className = 'card-meta-item';
        const lbl = document.createElement('span');
        lbl.className = 'card-meta-label';
        lbl.textContent = label;
        const val = document.createElement('span');
        val.className = 'card-meta-value';
        val.textContent = value !== '' && value !== undefined && value !== null ? String(value) : '—';
        box.append(lbl, val);
        meta.appendChild(box);
      };

      addMeta('Qtd / Cargas', rec.qtd !== '' ? rec.qtd : '1');
      addMeta('Status', status);
      addMeta('Peso Unit. (kg)', Number.isFinite(pesoUnitNum) ? formatWeight(pesoUnitNum) : '0');
      addMeta('Peso Total (kg)', formatWeight(pesoTotalNum));

      card.appendChild(meta);
      inventoryListEl.appendChild(card);
    });
  }

  function setupInventoryDynamic() {
    const btnNew = document.getElementById('btn-new-inventory');
    const btnCancel = document.getElementById('inv-form-cancel');

    if (btnNew) {
      btnNew.addEventListener('click', () => openInventoryForm(null));
    }
    if (btnCancel) {
      btnCancel.addEventListener('click', () => closeInventoryForm());
    }
    if (invFormQtdEl) {
      invFormQtdEl.addEventListener('input', updateInventoryFormTotalWeight);
    }
    if (invFormPesoEl) {
      invFormPesoEl.addEventListener('input', updateInventoryFormTotalWeight);
    }
    if (inventoryFormEl) {
      inventoryFormEl.addEventListener('submit', (e) => {
        e.preventDefault();
        const item = invFormItemEl.value.trim();
        const descricao = invFormDescEl.value.trim();
        const qtd = invFormQtdEl.value.trim();
        const status = normalizeInventoryStatus(invFormStatusEl.value);
        const pesoUnit = invFormPesoEl.value.trim();

        if (!item) {
          invFormItemEl.focus();
          return;
        }

        const payload = {
          item,
          descricao,
          qtd: qtd === '' ? '1' : qtd,
          status,
          pesoUnit,
        };

        const previousInventoryItems = inventoryItems;
        if (editingInventoryId) {
          inventoryItems = inventoryItems.map((rec) =>
            rec.id === editingInventoryId ? { id: rec.id, ...payload } : rec
          );
        } else {
          const usedIds = new Set(inventoryItems.map((rec) => rec.id));
          inventoryItems = [
            ...inventoryItems,
            {
              id: generateUniqueId('inv', usedIds),
              ...payload,
            },
          ];
        }

        if (!saveSheet()) {
          inventoryItems = previousInventoryItems;
          return;
        }

        closeInventoryForm();
        renderInventoryList();
        updateInventorySummary();
      });
    }
  }

  function updateInventorySummary() {
    const pesoTotalEl = document.getElementById('inv-peso-total');
    const pesoMaxEl = document.getElementById('inv-peso-max');
    const statusEl = document.getElementById('inv-status');
    if (!pesoTotalEl || !pesoMaxEl || !statusEl) return;

    let total = 0;
    inventoryItems.forEach((rec) => {
      if (!isItemCarried(rec.status)) return;
      total += calcItemTotalWeight(rec.qtd, rec.pesoUnit);
    });

    pesoTotalEl.value = formatWeight(total);
    const maxPeso = getAttrValue('FOR') * 5;
    pesoMaxEl.value = maxPeso;
    const isOver = total > maxPeso;
    statusEl.textContent = isOver ? 'Pesado' : 'Leve';
    statusEl.className = `status-badge ${isOver ? 'status-pesado' : 'status-leve'}`;
  }

  // ---------- Leitura de Atributos ----------
  function getAttrValue(abbr) {
    if (!abbr) return 0;
    const el = document.getElementById(`attr-${abbr}`);
    return el ? Number(el.value) || 0 : 0;
  }

  // Bônus de PVs extras por CON >= 3 (pág. 20 do livro de regras)
  function getConExtraPVs(con) {
    if (con < 3) return 0;
    if (con === 3) return 5;
    if (con === 4) return 10;
    if (con === 5) return 15;
    if (con === 6) return 20;
    if (con === 7) return 30;
    if (con === 8) return 40;
    if (con === 9) return 50;
    if (con >= 10) return 60;
    return 0;
  }

  // ---------- Cálculos ----------
  function updateVitals() {
    const con = getAttrValue('CON');
    const forVal = getAttrValue('FOR');
    const pod = getAttrValue('POD');
    const mode = campaignModeEl.value;
    const peBase = Number(peModeEl.value) || 10;

    if (pvTotalEl.dataset.manualOverride !== 'true') {
      const basePV = mode === 'heroic' ? 20 : 10;
      const totalPV = basePV + con + forVal + getConExtraPVs(con);
      pvTotalEl.value = totalPV;
      if (pvAtualEl.value === '') {
        pvAtualEl.value = totalPV;
      }
    }

    const currentTotalPV = Number(pvTotalEl.value) || 0;
    pvHalfEl.value = Math.floor(currentTotalPV / 2);
    pvQuarterEl.value = Math.floor(currentTotalPV / 4);

    if (pvMortoEl.dataset.manualOverride !== 'true') {
      const mortoVal = mode === 'heroic' ? -(con + forVal + 10) : -(con + forVal);
      pvMortoEl.value = mortoVal;
    }

    if (peTotalEl.dataset.manualOverride !== 'true') {
      const totalPE = pod + peBase;
      peTotalEl.value = totalPE;
      if (peAtualEl.value === '') {
        peAtualEl.value = totalPE;
      }
    }

    updateVitalBars();
  }

  function updateVitalBars() {
    const pvFill = document.getElementById('pv-bar-fill');
    const peFill = document.getElementById('pe-bar-fill');

    if (pvFill) {
      const pvAtual = Number(pvAtualEl.value) || 0;
      const pvTotal = Number(pvTotalEl.value) || 0;
      const pvPct = pvTotal > 0 ? Math.max(0, Math.min(100, (pvAtual / pvTotal) * 100)) : 0;
      pvFill.style.width = `${pvPct}%`;
    }

    if (peFill) {
      const peAtual = Number(peAtualEl.value) || 0;
      const peTotal = Number(peTotalEl.value) || 0;
      const pePct = peTotal > 0 ? Math.max(0, Math.min(100, (peAtual / peTotal) * 100)) : 0;
      peFill.style.width = `${pePct}%`;
    }
  }

  function updateRowValue(rowId) {
    const selAtb = document.getElementById(`${rowId}-atb`);
    const inpPts = document.getElementById(`${rowId}-pts`);
    const inpVal = document.getElementById(`${rowId}-val`);
    if (!selAtb || !inpPts || !inpVal) return;

    const atbAbbr = selAtb.value;
    const ptsRaw = inpPts.value.trim();

    if (!atbAbbr && ptsRaw === '') {
      inpVal.value = '';
      return;
    }

    const total = getAttrValue(atbAbbr) + (Number(ptsRaw) || 0);
    inpVal.value = total;
  }

  function updateAllCalcRows() {
    document.querySelectorAll('[data-calc-row]').forEach((row) => {
      updateRowValue(row.dataset.calcRow);
    });
    renderCombatList();
  }

  // ---------- Marcadores (Pontos Narrativos e Ação) ----------
  function setupMarkers() {
    document.querySelectorAll('.markers-row button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pressed = btn.getAttribute('aria-pressed') === 'true';
        btn.setAttribute('aria-pressed', String(!pressed));
        saveSheet();
      });
    });
  }

  // ---------- Retrato ----------
  function setPortrait(dataUrl) {
    if (dataUrl) {
      portraitImg.src = dataUrl;
      portraitImg.hidden = false;
      portraitPlaceholder.hidden = true;
      btnRemovePortrait.hidden = false;
    } else {
      portraitImg.removeAttribute('src');
      portraitImg.hidden = true;
      portraitPlaceholder.hidden = false;
      btnRemovePortrait.hidden = true;
    }
  }

  portraitBox.addEventListener('click', (e) => {
    if (e.target === btnRemovePortrait) return;
    portraitInput.click();
  });

  portraitInput.addEventListener('change', async () => {
    const file = portraitInput.files[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 480, 0.8);
      setPortrait(dataUrl);
      saveSheet();
    } catch (err) {
      alert(err.message || 'Não foi possível carregar a imagem do retrato.');
    }
    portraitInput.value = '';
  });

  btnRemovePortrait.addEventListener('click', (e) => {
    e.stopPropagation();
    setPortrait('');
    saveSheet();
  });

  // ---------- Migração de dados antigos ----------
  function hasLegacyCombatFields(fields) {
    if (!fields || typeof fields !== 'object') return false;
    return Object.keys(fields).some((key) =>
      /^(combat-exp|combat)-(\d+)-(name|atb|pts|details)$/.test(key)
    );
  }

  function hasLegacyInventoryFields(fields) {
    if (!fields || typeof fields !== 'object') return false;
    return Object.keys(fields).some((key) =>
      /^inv-(\d+)-(qtd|item|peso|dur|val)$/.test(key)
    );
  }

  function migrateLegacyCombat(fields) {
    if (!fields || typeof fields !== 'object') return [];
    const grouped = new Map();
    Object.entries(fields).forEach(([key, val]) => {
      const match = key.match(/^(combat-exp|combat)-(\d+)-(name|atb|pts|details)$/);
      if (!match) return;
      const groupKey = `${match[1]}-${match[2]}`;
      const field = match[3];
      if (!grouped.has(groupKey)) {
        grouped.set(groupKey, {
          order: (match[1] === 'combat-exp' ? 0 : 10000) + Number(match[2]),
          name: '',
          atb: '',
          pts: '',
          details: '',
        });
      }
      grouped.get(groupKey)[field] = String(val ?? '').trim();
    });

    return Array.from(grouped.values())
      .sort((a, b) => a.order - b.order)
      .filter((r) => r.name || r.atb || r.pts || r.details)
      .map(({ name, atb, pts, details }) => ({
        id: generateRecordId('cbt'),
        name,
        damage: '',
        crit: '',
        mult: '',
        attackBonus: '',
        damageType: '',
        range: '',
        skill: '',
        damageAttr: '',
        extraDamages: [],
        image: '',
        notes: details,
        atb,
        pts,
        details,
      }));
  }

  function buildLegacyInventoryDescription(dur, val) {
    const parts = [];
    if (dur) parts.push(`Durabilidade: ${dur}`);
    if (val) parts.push(`Valor: ${val}`);
    return parts.join(' • ');
  }

  function migrateLegacyInventory(fields) {
    if (!fields || typeof fields !== 'object') return [];
    const grouped = new Map();
    Object.entries(fields).forEach(([key, val]) => {
      const match = key.match(/^inv-(\d+)-(qtd|item|peso|dur|val)$/);
      if (!match) return;
      const idx = Number(match[1]);
      const field = match[2];
      if (!grouped.has(idx)) {
        grouped.set(idx, { order: idx, qtd: '', item: '', peso: '', dur: '', val: '' });
      }
      grouped.get(idx)[field] = String(val ?? '').trim();
    });

    return Array.from(grouped.values())
      .sort((a, b) => a.order - b.order)
      .filter((r) => r.qtd || r.item || r.peso || r.dur || r.val)
      .map(({ qtd, item, peso, dur, val }) => ({
        id: generateRecordId('inv'),
        item,
        descricao: buildLegacyInventoryDescription(dur, val),
        qtd: qtd || '1',
        status: 'Mochila',
        pesoUnit: peso,
      }));
  }

  function normalizeCombatList(list) {
    const usedIds = new Set();
    return list
      .filter((entry) => entry && typeof entry === 'object')
      .map((entry) => {
        const legacyDetails = String(entry.details ?? '').trim();
        const rawNotes = String(entry.notes ?? '').trim();
        const extraDamages = Array.isArray(entry.extraDamages)
          ? entry.extraDamages
            .filter((ed) => ed && typeof ed === 'object')
            .map((ed) => ({
              damage: String(ed.damage ?? '').trim(),
              type: EXTRA_DAMAGE_TYPES.includes(ed.type) ? ed.type : EXTRA_DAMAGE_TYPES[0],
            }))
            .filter((ed) => ed.damage)
          : [];

        const rawId = typeof entry.id === 'string' ? entry.id.trim() : '';
        let id;
        if (rawId && !usedIds.has(rawId)) {
          id = rawId;
          usedIds.add(id);
        } else {
          id = generateUniqueId('cbt', usedIds);
        }

        return {
          id,
          name: String(entry.name ?? '').trim(),
          damage: String(entry.damage ?? '').trim(),
          crit: String(entry.crit ?? '').trim(),
          mult: String(entry.mult ?? '').trim(),
          attackBonus: String(entry.attackBonus ?? '').trim(),
          damageType: String(entry.damageType ?? '').trim(),
          range: String(entry.range ?? '').trim(),
          skill: String(entry.skill ?? '').trim(),
          damageAttr: String(entry.damageAttr ?? '').trim(),
          extraDamages,
          image: typeof entry.image === 'string' ? entry.image : '',
          notes: rawNotes || legacyDetails,
          atb: String(entry.atb ?? '').trim(),
          pts: String(entry.pts ?? '').trim(),
          details: legacyDetails,
        };
      });
  }

  function normalizeInventoryList(list) {
    const usedIds = new Set();
    return list
      .filter((entry) => entry && typeof entry === 'object')
      .map((entry) => {
        const rawId = typeof entry.id === 'string' ? entry.id.trim() : '';
        let id;
        if (rawId && !usedIds.has(rawId)) {
          id = rawId;
          usedIds.add(id);
        } else {
          id = generateUniqueId('inv', usedIds);
        }

        const rawDesc = String(entry.descricao ?? entry.description ?? '').trim();
        const legacyDur = String(entry.dur ?? '').trim();
        const legacyVal = String(entry.val ?? '').trim();
        const descricao = rawDesc || buildLegacyInventoryDescription(legacyDur, legacyVal);
        const rawQtd = String(entry.qtd ?? '').trim();
        const rawPesoUnit = String(entry.pesoUnit ?? entry.peso ?? '').trim();

        return {
          id,
          item: String(entry.item ?? '').trim(),
          descricao,
          qtd: rawQtd === '' ? '1' : rawQtd,
          status: normalizeInventoryStatus(entry.status),
          pesoUnit: rawPesoUnit,
        };
      });
  }

  function normalizeRollHistory(list) {
    if (!Array.isArray(list)) return [];
    const usedIds = new Set();
    return list
      .filter((entry) => entry && typeof entry === 'object')
      .map((entry) => {
        const rawId = typeof entry.id === 'string' ? entry.id.trim() : '';
        let id;
        if (rawId && !usedIds.has(rawId)) {
          id = rawId;
          usedIds.add(id);
        } else {
          id = generateUniqueId('rol', usedIds);
        }

        const type = ROLL_HISTORY_TYPES.includes(entry.type) ? entry.type : 'pericia';
        const outcome = ROLL_HISTORY_OUTCOMES.includes(entry.outcome) ? entry.outcome : 'normal';
        const base = {
          id,
          type,
          name: String(entry.name ?? 'Rolagem').trim() || 'Rolagem',
          timestamp: typeof entry.timestamp === 'string' ? entry.timestamp : '',
          dice: Array.isArray(entry.dice) ? entry.dice.map((n) => Number(n) || 0) : [],
          diceSum: Number(entry.diceSum) || 0,
          formula: String(entry.formula ?? '').trim(),
          modifiers: String(entry.modifiers ?? '').trim(),
          total: Number(entry.total) || 0,
          outcome,
        };

        if (type === 'atributo') {
          base.attr = String(entry.attr ?? '').trim();
          base.attrVal = Number(entry.attrVal) || 0;
        } else if (type === 'pericia' || type === 'ataque') {
          base.skillName = String(entry.skillName ?? '').trim();
          base.skillPts = Number(entry.skillPts) || 0;
          base.attr = String(entry.attr ?? '').trim();
          base.attrVal = Number(entry.attrVal) || 0;
        } else if (type === 'dano') {
          base.damageFormula = String(entry.damageFormula ?? base.formula).trim();
          base.diceDetails = String(entry.diceDetails ?? '').trim();
          base.modTotal = Number(entry.modTotal) || 0;
          base.damageType = String(entry.damageType ?? '').trim();
        }

        return base;
      })
      .slice(0, MAX_ROLL_HISTORY);
  }

  // ---------- Persistência (localStorage + JSON) ----------
  function collectData() {
    const fields = {};
    document.querySelectorAll('[data-save]').forEach((el) => {
      if (el.id) fields[el.id] = el.value;
    });
    if (preservedHeaderAparencia !== '') {
      fields.aparencia = preservedHeaderAparencia;
    }

    const markers = {};
    document.querySelectorAll('[data-marker-group]').forEach((group) => {
      const key = group.dataset.markerGroup;
      markers[key] = Array.from(group.querySelectorAll('button')).map(
        (b) => b.getAttribute('aria-pressed') === 'true'
      );
    });

    return {
      campaignMode: campaignModeEl.value,
      peMode: peModeEl.value,
      pvTotalManual: pvTotalEl.dataset.manualOverride === 'true',
      pvMortoManual: pvMortoEl.dataset.manualOverride === 'true',
      peTotalManual: peTotalEl.dataset.manualOverride === 'true',
      portrait: portraitImg.hidden ? '' : portraitImg.src,
      fields,
      markers,
      combatItems: combatItems.map((c) => ({
        ...c,
        extraDamages: Array.isArray(c.extraDamages) ? c.extraDamages.map((ed) => ({ ...ed })) : [],
      })),
      inventoryItems: inventoryItems.map((i) => ({ ...i })),
      rollHistory: rollHistory.slice(0, MAX_ROLL_HISTORY).map((r) => ({
        ...r,
        dice: Array.isArray(r.dice) ? [...r.dice] : [],
      })),
    };
  }

  function applyData(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('Formato de dados incompatível.');
    }

    if (data.combatItems !== undefined && !Array.isArray(data.combatItems)) {
      throw new Error('Formato inválido para lista de combate.');
    }
    if (data.inventoryItems !== undefined && !Array.isArray(data.inventoryItems)) {
      throw new Error('Formato inválido para lista de inventário.');
    }
    if (data.rollHistory !== undefined && !Array.isArray(data.rollHistory)) {
      throw new Error('Formato inválido para histórico de rolagens.');
    }

    if (hasOwn(data, 'campaignMode') && data.campaignMode) campaignModeEl.value = data.campaignMode;
    if (hasOwn(data, 'peMode') && data.peMode) peModeEl.value = data.peMode;

    if (hasOwn(data, 'pvTotalManual')) {
      pvTotalEl.dataset.manualOverride = data.pvTotalManual ? 'true' : 'false';
    }
    if (hasOwn(data, 'pvMortoManual')) {
      pvMortoEl.dataset.manualOverride = data.pvMortoManual ? 'true' : 'false';
    }
    if (hasOwn(data, 'peTotalManual')) {
      peTotalEl.dataset.manualOverride = data.peTotalManual ? 'true' : 'false';
    }

    if (hasOwn(data, 'fields') && data.fields && typeof data.fields === 'object') {
      preservedHeaderAparencia = hasOwn(data.fields, 'aparencia')
        ? String(data.fields.aparencia ?? '')
        : '';
      Object.entries(data.fields).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
      });
    } else {
      preservedHeaderAparencia = '';
    }

    if (hasOwn(data, 'markers') && data.markers && typeof data.markers === 'object') {
      Object.entries(data.markers).forEach(([key, arr]) => {
        const group = document.querySelector(`[data-marker-group="${key}"]`);
        if (!group || !Array.isArray(arr)) return;
        const btns = group.querySelectorAll('button');
        arr.forEach((state, idx) => {
          if (btns[idx]) btns[idx].setAttribute('aria-pressed', String(Boolean(state)));
        });
      });
    }

    let migrated = false;
    if (hasOwn(data, 'combatItems')) {
      combatItems = normalizeCombatList(data.combatItems);
    } else if (hasOwn(data, 'fields') && hasLegacyCombatFields(data.fields)) {
      combatItems = migrateLegacyCombat(data.fields);
      migrated = true;
    }

    if (hasOwn(data, 'inventoryItems')) {
      inventoryItems = normalizeInventoryList(data.inventoryItems);
    } else if (hasOwn(data, 'fields') && hasLegacyInventoryFields(data.fields)) {
      inventoryItems = migrateLegacyInventory(data.fields);
      migrated = true;
    }

    if (hasOwn(data, 'rollHistory')) {
      rollHistory = normalizeRollHistory(data.rollHistory);
    } else {
      rollHistory = [];
    }

    if (hasOwn(data, 'portrait')) {
      setPortrait(data.portrait || '');
    }

    closeCombatForm();
    closeInventoryForm();
    updateVitals();
    updateAllCalcRows();
    renderInventoryList();
    updateInventorySummary();
    renderRollHistory();

    return { migrated };
  }

  let cloudSaveListener = null;
  let activeStorageKey = STORAGE_KEY;

  function saveSheet(options = {}) {
    const skipCloud = Boolean(options && options.skipCloud);
    try {
      localStorage.setItem(activeStorageKey, JSON.stringify(collectData()));
      if (!skipCloud && typeof cloudSaveListener === 'function') {
        cloudSaveListener();
      }
      return true;
    } catch (err) {
      console.warn('Não foi possível salvar no localStorage:', err);
      if (err && err.name === 'QuotaExceededError') {
        alert('Limite de armazenamento local atingido. A alteração não foi salva. Tente remover ou usar imagens menores.');
      } else {
        alert('Não foi possível salvar os dados no armazenamento local.');
      }
      return false;
    }
  }

  function resetSheetUI() {
    document.querySelectorAll('[data-save]').forEach((el) => {
      if (el.tagName === 'SELECT') el.selectedIndex = 0;
      else if (el.dataset.attr) el.value = el.dataset.attr === 'POD' ? '0' : '1';
      else el.value = '';
    });
    if (campaignModeEl) campaignModeEl.selectedIndex = 0;
    if (peModeEl) peModeEl.selectedIndex = 0;
    pvTotalEl.dataset.manualOverride = 'false';
    pvMortoEl.dataset.manualOverride = 'false';
    peTotalEl.dataset.manualOverride = 'false';
    document.querySelectorAll('.markers-row button').forEach((b) => {
      b.setAttribute('aria-pressed', 'false');
    });
    combatItems = [];
    inventoryItems = [];
    rollHistory = [];
    preservedHeaderAparencia = '';
    rollHistoryFilter = 'all';
    if (rollHistoryFiltersEl) {
      rollHistoryFiltersEl.querySelectorAll('[data-history-filter]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.historyFilter === 'all');
      });
    }
    closeCombatForm();
    closeInventoryForm();
    setPortrait('');
    updateVitals();
    updateAllCalcRows();
    renderInventoryList();
    updateInventorySummary();
    renderRollHistory();
  }

  function loadSheet() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const result = applyData(JSON.parse(raw));
        if (result && result.migrated) {
          saveSheet();
        }
        return;
      }
    } catch (err) {
      console.warn('Erro ao carregar ficha:', err);
    }
    updateVitals();
    updateAllCalcRows();
    renderInventoryList();
    updateInventorySummary();
    renderRollHistory();
  }

  // ---------- Exportação Completa para PDF / Impressão ----------
  const pdfExportEl = document.getElementById('pdf-export-sheet');
  const originalDocumentTitle = document.title;

  function createPdfEl(tag, className = '', text = '') {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== '' && text !== undefined && text !== null) {
      el.textContent = String(text);
    }
    return el;
  }

  function createPdfSection(titleText) {
    const section = createPdfEl('section', 'pdf-section');
    const heading = createPdfEl('h2', 'pdf-section-title', titleText);
    section.appendChild(heading);
    return section;
  }

  function createPdfMarkerVisual(states, shapeClass) {
    const arr = Array.isArray(states) ? states : [];
    const total = arr.length || 6;
    const count = arr.filter(Boolean).length;
    const wrap = createPdfEl('div', 'pdf-marker-line');
    const dots = createPdfEl('span', 'pdf-marker-dots');
    for (let i = 0; i < total; i += 1) {
      const dot = createPdfEl(
        'span',
        `pdf-marker-dot ${shapeClass}${arr[i] ? ' is-filled' : ''}`
      );
      dots.appendChild(dot);
    }
    const label = createPdfEl('span', 'pdf-marker-count', `${count}/${total}`);
    wrap.append(dots, label);
    return wrap;
  }

  function createPdfPageBanner(charName, pageLabel) {
    const banner = createPdfEl('div', 'pdf-page-banner');
    banner.append(
      createPdfEl('span', 'pdf-page-banner-brand', 'SISTEMA +2D6'),
      createPdfEl('span', 'pdf-page-banner-char', charName || 'Personagem'),
      createPdfEl('span', 'pdf-page-banner-title', pageLabel)
    );
    return banner;
  }

  function createPdfRuledLines(count = 4) {
    const wrap = createPdfEl('div', 'pdf-ruled-lines');
    for (let i = 0; i < count; i += 1) {
      wrap.appendChild(createPdfEl('div', 'pdf-ruled-line'));
    }
    return wrap;
  }

  function createPdfCheckbox(labelText, checked = false) {
    const item = createPdfEl('span', 'pdf-check-item');
    item.append(
      createPdfEl('span', `pdf-checkbox${checked ? ' is-checked' : ''}`),
      createPdfEl('span', 'pdf-check-label', labelText)
    );
    return item;
  }

  function createPdfTextOrRuledBlock(title, content, emptyLineCount, extraLineCount = 2) {
    const block = createPdfEl('div', 'pdf-text-block');
    block.appendChild(createPdfEl('h3', 'pdf-block-title', title));
    if (content) {
      block.appendChild(createPdfEl('p', 'pdf-pre-text', content));
      if (extraLineCount > 0) {
        block.appendChild(createPdfRuledLines(extraLineCount));
      }
    } else {
      block.appendChild(createPdfRuledLines(emptyLineCount));
    }
    return block;
  }

  function buildPrintSheet() {
    if (!pdfExportEl) return;
    pdfExportEl.innerHTML = '';

    // Garante que todos os cálculos estejam atualizados sem modificar dados
    updateVitals();
    updateInventorySummary();

    const data = collectData();
    const fields = data.fields || {};
    const markers = data.markers || {};
    const charName = String(fields.nome || '').trim();
    const playerName = String(fields.jogador || '').trim();

    // Ajusta título temporário para sugerir nome do arquivo ao salvar PDF
    document.title = charName
      ? `Ficha +2D6 — ${charName}`
      : originalDocumentTitle;

    // =========================================================================
    // PÁGINA 1 — IDENTIFICAÇÃO, ATRIBUTOS, PERÍCIAS E HABILIDADES
    // =========================================================================
    const page1 = createPdfEl('div', 'pdf-page pdf-page-1');

    const header = createPdfEl('header', 'pdf-header');
    const brandRow = createPdfEl('div', 'pdf-brand-row');
    const brandBadge = createPdfEl('div', 'pdf-brand-badge');
    brandBadge.append(
      createPdfEl('span', 'pdf-brand-sys', 'SISTEMA'),
      createPdfEl('span', 'pdf-brand-2d6', '+2D6')
    );
    brandRow.append(
      brandBadge,
      createPdfEl('span', 'pdf-doc-label', 'FICHA DE PERSONAGEM — IDENTIFICAÇÃO E PERÍCIAS')
    );
    header.appendChild(brandRow);

    const identityRow = createPdfEl(
      'div',
      `pdf-identity-row${data.portrait ? ' has-portrait' : ''}`
    );

    if (data.portrait) {
      const portraitWrap = createPdfEl('div', 'pdf-portrait-box');
      const img = document.createElement('img');
      img.src = data.portrait;
      img.alt = charName || 'Retrato do personagem';
      portraitWrap.appendChild(img);
      identityRow.appendChild(portraitWrap);
    }

    const identityGrid = createPdfEl('div', 'pdf-identity-grid');
    const addIdField = (label, value) => {
      const box = createPdfEl('div', 'pdf-id-field');
      box.append(
        createPdfEl('span', 'pdf-field-label', label),
        createPdfEl('span', `pdf-field-value${value ? '' : ' is-blank'}`, value || '')
      );
      identityGrid.appendChild(box);
    };

    addIdField('Personagem', charName);
    addIdField('Jogador', playerName);

    const campaignLabel =
      campaignModeEl?.options[campaignModeEl.selectedIndex]?.textContent || '';
    const peLabel =
      peModeEl?.options[peModeEl.selectedIndex]?.textContent || '';
    addIdField('Estilo da Campanha', campaignLabel);
    addIdField('Regra de PEs', peLabel);

    identityRow.appendChild(identityGrid);
    header.appendChild(identityRow);
    page1.appendChild(header);

    // Atributos
    const attrsSection = createPdfSection('Atributos');
    const attrsGrid = createPdfEl('div', 'pdf-attrs-grid');
    const attrDefs = [
      { abbr: 'FOR', name: 'Força' },
      { abbr: 'DES', name: 'Destreza' },
      { abbr: 'CON', name: 'Constituição' },
      { abbr: 'INT', name: 'Inteligência' },
      { abbr: 'SAB', name: 'Sabedoria' },
      { abbr: 'CAR', name: 'Carisma' },
      { abbr: 'POD', name: 'Poder' },
    ];
    attrDefs.forEach(({ abbr, name }) => {
      const card = createPdfEl('div', 'pdf-attr-box');
      card.append(
        createPdfEl('span', 'pdf-attr-abbr', abbr),
        createPdfEl('strong', 'pdf-attr-val', String(getAttrValue(abbr))),
        createPdfEl('span', 'pdf-attr-name', name)
      );
      attrsGrid.appendChild(card);
    });
    attrsSection.appendChild(attrsGrid);
    page1.appendChild(attrsSection);

    // Perícias (2 colunas limpas)
    const skillsSection = createPdfSection('Perícias');
    const skillsCols = createPdfEl('div', 'pdf-skills-columns');
    const halfCount = Math.ceil(SKILL_NAMES.length / 2);
    const skillGroups = [
      SKILL_NAMES.slice(0, halfCount).map((name, i) => ({ name, rowId: LEGACY_SKILL_ROW_IDS[i] })),
      SKILL_NAMES.slice(halfCount).map((name, i) => ({
        name,
        rowId: LEGACY_SKILL_ROW_IDS[halfCount + i],
      })),
    ];

    skillGroups.forEach((group) => {
      const table = createPdfEl('table', 'pdf-table pdf-skills-table');
      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      ['Perícia', 'ATB', 'PTS', 'Valor'].forEach((h, idx) => {
        headRow.appendChild(createPdfEl('th', idx > 0 ? 'pdf-col-num' : '', h));
      });
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      group.forEach(({ name, rowId }) => {
        const atb = document.getElementById(`${rowId}-atb`)?.value || '';
        const pts = document.getElementById(`${rowId}-pts`)?.value ?? '';
        const val = document.getElementById(`${rowId}-val`)?.value ?? '';
        const tr = document.createElement('tr');
        tr.append(
          createPdfEl('td', 'pdf-skill-name', name),
          createPdfEl('td', 'pdf-col-num', atb || ''),
          createPdfEl('td', 'pdf-col-num', pts !== '' ? pts : ''),
          createPdfEl('td', 'pdf-col-num pdf-col-strong', val !== '' ? val : '')
        );
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      skillsCols.appendChild(table);
    });

    skillsSection.appendChild(skillsCols);
    page1.appendChild(skillsSection);

    // Habilidades Especiais e Vantagens / Desvantagens
    const habSection = createPdfSection('Habilidades, Vantagens e Desvantagens');
    const habText = String(fields['habilidades-especiais'] || '').trim();
    const vantText = String(fields['vantagens-desvantagens'] || '').trim();
    habSection.append(
      createPdfTextOrRuledBlock('Habilidades Especiais', habText, 3, 2),
      createPdfTextOrRuledBlock('Vantagens e Desvantagens', vantText, 4, 2)
    );
    page1.appendChild(habSection);
    pdfExportEl.appendChild(page1);

    // =========================================================================
    // PÁGINA 2 — COMBATE, VIDA E RECURSOS
    // =========================================================================
    const page2 = createPdfEl('div', 'pdf-page pdf-page-break');
    page2.appendChild(createPdfPageBanner(charName, 'COMBATE, VIDA E RECURSOS'));

    const vitalsSection = createPdfSection('Vida, Energia, Defesa e Pontos');
    const vitalsGrid = createPdfEl('div', 'pdf-vitals-grid');

    // Vida (PVs) com caixa em branco para atualização à mão e checkboxes de condição
    const pvBox = createPdfEl('div', 'pdf-vital-card');
    pvBox.appendChild(createPdfEl('div', 'pdf-vital-title', 'VIDA (PVs)'));

    const pvTrack = createPdfEl('div', 'pdf-resource-track');
    const addTrackSlot = (parent, lbl, val, isBlank = false) => {
      const slot = createPdfEl('div', `pdf-track-slot${isBlank ? ' is-write-box' : ''}`);
      slot.append(
        createPdfEl('span', 'pdf-sub-label', lbl),
        createPdfEl('strong', 'pdf-track-val', isBlank ? '' : val)
      );
      parent.appendChild(slot);
    };
    addTrackSlot(pvTrack, 'Máximo', pvTotalEl?.value !== '' ? pvTotalEl.value : '0');
    addTrackSlot(pvTrack, 'Inicial', pvAtualEl?.value !== '' ? pvAtualEl.value : '0');
    addTrackSlot(pvTrack, 'Atual (mesa)', '', true);
    pvBox.appendChild(pvTrack);

    const pvConds = createPdfEl('div', 'pdf-conditions-list');
    pvConds.append(
      createPdfCheckbox(`Ferido (-2): ≤ ${pvHalfEl?.value !== '' ? pvHalfEl.value : '—'}`),
      createPdfCheckbox(`Aleijado (-4): ≤ ${pvQuarterEl?.value !== '' ? pvQuarterEl.value : '—'}`),
      createPdfCheckbox(`Morto: ${pvMortoEl?.value !== '' ? pvMortoEl.value : '—'}`)
    );
    pvBox.appendChild(pvConds);
    vitalsGrid.appendChild(pvBox);

    // Energia (PEs) + Armadura (RD) com campos para atualização manual
    const peArmorBox = createPdfEl('div', 'pdf-vital-card');
    peArmorBox.appendChild(createPdfEl('div', 'pdf-vital-title', 'ENERGIA (PEs) E ARMADURA'));

    const peTrack = createPdfEl('div', 'pdf-resource-track');
    addTrackSlot(peTrack, 'PE Máx.', peTotalEl?.value !== '' ? peTotalEl.value : '0');
    addTrackSlot(peTrack, 'Inicial', peAtualEl?.value !== '' ? peAtualEl.value : '0');
    addTrackSlot(peTrack, 'Atual (mesa)', '', true);
    peArmorBox.appendChild(peTrack);

    const armorRow = createPdfEl('div', 'pdf-armor-grid');
    addTrackSlot(armorRow, 'Armadura (RD)', String(fields['armadura-rd'] || '0'));
    addTrackSlot(armorRow, 'RD Temp.', '', true);
    peArmorBox.appendChild(armorRow);
    vitalsGrid.appendChild(peArmorBox);

    // Pontos Narrativos e Pontos de Ação (marcadores nítidos P&B para lápis)
    const pointsBox = createPdfEl('div', 'pdf-vital-card');
    pointsBox.appendChild(createPdfEl('div', 'pdf-vital-title', 'PONTOS NARRATIVOS E DE AÇÃO'));
    const pointsList = createPdfEl('div', 'pdf-points-list');
    const addPointRow = (lbl, states, shape) => {
      const row = createPdfEl('div', 'pdf-point-row');
      row.append(
        createPdfEl('span', 'pdf-point-label', lbl),
        createPdfMarkerVisual(states, shape)
      );
      pointsList.appendChild(row);
    };
    addPointRow('Narrativos (Recebidos)', markers['narrativos-recebidos'], 'pdf-dot-circle');
    addPointRow('Narrativos (Gastos)', markers['narrativos-gastos'], 'pdf-dot-square');
    addPointRow('Ação (Da Aventura)', markers['acao-aventura'], 'pdf-dot-circle');
    addPointRow('Ação (Gastos)', markers['acao-gastos'], 'pdf-dot-square');
    pointsBox.appendChild(pointsList);
    vitalsGrid.appendChild(pointsBox);

    vitalsSection.appendChild(vitalsGrid);
    page2.appendChild(vitalsSection);

    // Combate: ataques cadastrados + 2 blocos em branco para novos ataques na sessão
    const combatSection = createPdfSection('Combate — Ataques e Danos');
    const combatList = createPdfEl('div', 'pdf-combat-list');

    const addCombatMetaCell = (container, lbl, val, full = false, isBlank = false) => {
      const cell = createPdfEl('div', `pdf-meta-cell${full ? ' pdf-meta-full' : ''}${isBlank ? ' is-blank-cell' : ''}`);
      cell.append(
        createPdfEl('span', 'pdf-meta-label', lbl),
        createPdfEl('span', 'pdf-meta-value', isBlank ? '' : (val !== '' && val !== undefined ? String(val) : '—'))
      );
      container.appendChild(cell);
    };

    combatItems.forEach((item) => {
      const card = createPdfEl('article', 'pdf-combat-card');
      const cardHead = createPdfEl('div', 'pdf-combat-head');

      if (item.image) {
        const thumb = document.createElement('img');
        thumb.className = 'pdf-combat-thumb';
        thumb.src = item.image;
        thumb.alt = item.name || 'Imagem do ataque';
        cardHead.appendChild(thumb);
      }

      cardHead.appendChild(createPdfEl('h3', 'pdf-combat-name', item.name || 'Ataque sem nome'));

      const legacyVal = calcCombatValue(item.atb, item.pts);
      if (legacyVal !== '') {
        cardHead.appendChild(createPdfEl('span', 'pdf-tag', `VALOR ${legacyVal}`));
      }
      card.appendChild(cardHead);

      const metaGrid = createPdfEl('div', 'pdf-combat-meta');
      addCombatMetaCell(metaGrid, 'Perícia', item.skill);
      addCombatMetaCell(metaGrid, 'Dano', item.damage);
      addCombatMetaCell(metaGrid, 'Alcance', item.range);
      addCombatMetaCell(metaGrid, 'Tipo de Dano', item.damageType);
      if (item.atb || item.pts) {
        addCombatMetaCell(
          metaGrid,
          'ATB / Pts (Legado)',
          `${item.atb || '—'} / ${item.pts || '0'}`,
          true
        );
      }
      card.appendChild(metaGrid);

      if (item.notes) {
        const notesWrap = createPdfEl('div', 'pdf-combat-notes');
        notesWrap.append(
          createPdfEl('span', 'pdf-meta-label', 'Descrição'),
          createPdfEl('p', 'pdf-pre-text', item.notes)
        );
        card.appendChild(notesWrap);
      }

      combatList.appendChild(card);
    });

    // Espaços extras para anotar ataques/armas adquiridos durante a sessão
    const blankCombatCount = combatItems.length === 0 ? 3 : 2;
    for (let i = 0; i < blankCombatCount; i += 1) {
      const blankCard = createPdfEl('article', 'pdf-combat-card pdf-combat-blank');
      const head = createPdfEl('div', 'pdf-combat-head pdf-combat-head-blank');
      head.append(
        createPdfEl('span', 'pdf-meta-label', 'Ataque / Arma:'),
        createPdfEl('span', 'pdf-inline-write-line')
      );
      blankCard.appendChild(head);

      const metaGrid = createPdfEl('div', 'pdf-combat-meta');
      addCombatMetaCell(metaGrid, 'Perícia', '', false, true);
      addCombatMetaCell(metaGrid, 'Dano', '', false, true);
      addCombatMetaCell(metaGrid, 'Alcance', '', false, true);
      addCombatMetaCell(metaGrid, 'Tipo de Dano', '', false, true);
      blankCard.appendChild(metaGrid);

      const descRow = createPdfEl('div', 'pdf-combat-notes');
      descRow.append(
        createPdfEl('span', 'pdf-meta-label', 'Descrição'),
        createPdfRuledLines(1)
      );
      blankCard.appendChild(descRow);
      combatList.appendChild(blankCard);
    }

    combatSection.appendChild(combatList);
    page2.appendChild(combatSection);
    pdfExportEl.appendChild(page2);

    // =========================================================================
    // PÁGINA 3 — INVENTÁRIO E EQUIPAMENTOS
    // =========================================================================
    const page3 = createPdfEl('div', 'pdf-page pdf-page-break');
    page3.appendChild(createPdfPageBanner(charName, 'INVENTÁRIO E EQUIPAMENTOS'));

    const invSection = createPdfSection('Carga, Dinheiro e Itens');
    const invSummary = createPdfEl('div', 'pdf-inv-summary');
    const pesoTotalVal = document.getElementById('inv-peso-total')?.value || '0';
    const pesoMaxVal = document.getElementById('inv-peso-max')?.value || String(getAttrValue('FOR') * 5);
    const invStatusEl = document.getElementById('inv-status');
    const isOverweight = Boolean(invStatusEl?.classList.contains('status-pesado'));
    const dinheiroVal = String(fields['inv-dinheiro'] ?? '').trim();

    const addInvMetricPill = (lbl, val, writableLabel = '') => {
      const pill = createPdfEl('div', 'pdf-inv-pill');
      pill.append(
        createPdfEl('span', 'pdf-meta-label', lbl),
        createPdfEl('strong', 'pdf-inv-pill-val', val)
      );
      if (writableLabel) {
        const writeRow = createPdfEl('div', 'pdf-pill-write-row');
        writeRow.append(
          createPdfEl('span', 'pdf-sub-label', writableLabel),
          createPdfEl('span', 'pdf-inline-write-line')
        );
        pill.appendChild(writeRow);
      }
      invSummary.appendChild(pill);
    };

    addInvMetricPill('Peso Total (kg)', pesoTotalVal, 'Atual:');
    addInvMetricPill('Peso Máximo (kg)', pesoMaxVal);

    const statusPill = createPdfEl('div', 'pdf-inv-pill');
    statusPill.appendChild(createPdfEl('span', 'pdf-meta-label', 'Status de Carga'));
    const statusChecks = createPdfEl('div', 'pdf-status-checks');
    statusChecks.append(
      createPdfCheckbox('Leve', !isOverweight),
      createPdfCheckbox('Pesado', isOverweight)
    );
    statusPill.appendChild(statusChecks);
    invSummary.appendChild(statusPill);

    addInvMetricPill('Dinheiro', dinheiroVal !== '' ? dinheiroVal : '0', 'Atual:');
    invSection.appendChild(invSummary);

    // Tabela de Inventário (cabeçalho repetível entre páginas + linhas extras em branco)
    const invTable = createPdfEl('table', 'pdf-table pdf-inv-table');
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    [
      { label: 'Item', cls: '' },
      { label: 'Descrição / Efeito', cls: '' },
      { label: 'Qtd', cls: 'pdf-col-num' },
      { label: 'Status', cls: 'pdf-col-center' },
      { label: 'Peso Unit.', cls: 'pdf-col-num' },
      { label: 'Peso Total', cls: 'pdf-col-num' },
    ].forEach(({ label, cls }) => {
      headRow.appendChild(createPdfEl('th', cls, label));
    });
    thead.appendChild(headRow);
    invTable.appendChild(thead);

    const tbody = document.createElement('tbody');
    inventoryItems.forEach((rec) => {
      const status = normalizeInventoryStatus(rec.status);
      const carried = isItemCarried(status);
      const pesoUnitNum = parseDecimalValue(rec.pesoUnit);
      const pesoTotalNum = calcItemTotalWeight(rec.qtd, rec.pesoUnit);

      const tr = document.createElement('tr');
      if (!carried) tr.className = 'pdf-row-stored';
      tr.append(
        createPdfEl('td', 'pdf-inv-item-name', rec.item || 'Item sem nome'),
        createPdfEl('td', 'pdf-inv-item-desc', rec.descricao || '—'),
        createPdfEl('td', 'pdf-col-num', rec.qtd !== '' ? rec.qtd : '1'),
        createPdfEl(
          'td',
          'pdf-col-center',
          carried ? status : `${status} (fora)`
        ),
        createPdfEl(
          'td',
          'pdf-col-num',
          Number.isFinite(pesoUnitNum) ? formatWeight(pesoUnitNum) : '0'
        ),
        createPdfEl('td', 'pdf-col-num pdf-col-strong', formatWeight(pesoTotalNum))
      );
      tbody.appendChild(tr);
    });

    // Linhas extras em branco para adicionar itens manualmente durante a sessão
    const blankInvRows = inventoryItems.length === 0 ? 12 : inventoryItems.length < 10 ? 8 : 6;
    for (let i = 0; i < blankInvRows; i += 1) {
      const tr = createPdfEl('tr', 'pdf-inv-blank-row');
      for (let col = 0; col < 6; col += 1) {
        tr.appendChild(createPdfEl('td', col >= 2 ? 'pdf-col-num' : '', ''));
      }
      tbody.appendChild(tr);
    }

    invTable.appendChild(tbody);
    invSection.appendChild(invTable);
    page3.appendChild(invSection);
    pdfExportEl.appendChild(page3);

    // =========================================================================
    // PÁGINA 4 — DESCRIÇÃO DO PERSONAGEM E ANOTAÇÕES DA AVENTURA
    // =========================================================================
    const page4 = createPdfEl('div', 'pdf-page pdf-page-break');
    page4.appendChild(createPdfPageBanner(charName, 'DESCRIÇÃO E ANOTAÇÕES'));

    const profileSection = createPdfSection('Perfil e Histórico do Personagem');
    const profilePair = createPdfEl('div', 'pdf-desc-pair');
    profilePair.append(
      createPdfTextOrRuledBlock('Aparência', String(fields['nota-aparencia'] || '').trim(), 4, 2),
      createPdfTextOrRuledBlock('Personalidade', String(fields['nota-personalidade'] || '').trim(), 4, 2)
    );
    profileSection.append(
      profilePair,
      createPdfTextOrRuledBlock('Histórico do Personagem', String(fields['nota-historico'] || '').trim(), 5, 2),
      createPdfTextOrRuledBlock('Objetivo', String(fields['nota-objetivo'] || '').trim(), 3, 2)
    );
    page4.appendChild(profileSection);

    const notesSection = createPdfSection('Anotações da Sessão e da Aventura');
    const notesText = String(fields['nota-anotacoes'] || '').trim();
    notesSection.appendChild(
      createPdfTextOrRuledBlock('Anotações', notesText, 12, 8)
    );
    page4.appendChild(notesSection);
    pdfExportEl.appendChild(page4);
  }

  function clearPrintSheet() {
    document.title = originalDocumentTitle;
    if (pdfExportEl) {
      pdfExportEl.innerHTML = '';
    }
  }

  window.addEventListener('beforeprint', buildPrintSheet);
  window.addEventListener('afterprint', clearPrintSheet);

  // ---------- Eventos da barra de ferramentas ----------
  document.getElementById('btn-print').addEventListener('click', () => {
    buildPrintSheet();
    window.print();
  });

  document.getElementById('btn-export').addEventListener('click', () => {
    const data = collectData();
    const nome = (document.getElementById('nome').value || 'personagem-2d6')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${nome}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  const importFileEl = document.getElementById('import-file');
  document.getElementById('btn-import').addEventListener('click', () => {
    importFileEl.click();
  });

  importFileEl.addEventListener('change', () => {
    const file = importFileEl.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        applyData(parsed);
        saveSheet();
      } catch {
        alert('Arquivo JSON inválido.');
      }
    };
    reader.readAsText(file);
    importFileEl.value = '';
  });

  document.getElementById('btn-clear').addEventListener('click', () => {
    if (!confirm('Deseja limpar todos os campos da ficha atual?')) return;
    resetSheetUI();
    saveSheet();
  });

  // ---------- Listeners de edição ----------
  function bindEvents() {
    document.querySelectorAll('[data-attr]').forEach((el) => {
      el.addEventListener('input', () => {
        updateVitals();
        updateAllCalcRows();
        updateInventorySummary();
        saveSheet();
      });
    });

    campaignModeEl.addEventListener('change', () => {
      pvTotalEl.dataset.manualOverride = 'false';
      pvMortoEl.dataset.manualOverride = 'false';
      updateVitals();
      saveSheet();
    });

    peModeEl.addEventListener('change', () => {
      peTotalEl.dataset.manualOverride = 'false';
      updateVitals();
      saveSheet();
    });

    pvTotalEl.addEventListener('input', () => {
      pvTotalEl.dataset.manualOverride = pvTotalEl.value.trim() !== '' ? 'true' : 'false';
      updateVitals();
      saveSheet();
    });

    pvMortoEl.addEventListener('input', () => {
      pvMortoEl.dataset.manualOverride = pvMortoEl.value.trim() !== '' ? 'true' : 'false';
      saveSheet();
    });

    peTotalEl.addEventListener('input', () => {
      peTotalEl.dataset.manualOverride = peTotalEl.value.trim() !== '' ? 'true' : 'false';
      saveSheet();
    });

    document.getElementById('character-sheet').addEventListener('input', (e) => {
      if (e.target.closest('.inline-record-form')) return;
      const row = e.target.closest('[data-calc-row]');
      if (row) updateRowValue(row.dataset.calcRow);
      if (e.target === pvAtualEl || e.target === peAtualEl) {
        updateVitalBars();
      }
      saveSheet();
    });

    document.getElementById('character-sheet').addEventListener('change', (e) => {
      if (e.target.closest('.inline-record-form')) return;
      const row = e.target.closest('[data-calc-row]');
      if (row) updateRowValue(row.dataset.calcRow);
      saveSheet();
    });
  }

  // ---------- Preferência de Áudio das Rolagens ----------
  const btnSound = document.getElementById('btn-sound');
  const soundBtnLabelEl = document.getElementById('sound-btn-label');

  function applySoundPreference(enabled) {
    soundEnabled = Boolean(enabled);
    if (!soundEnabled) {
      stopDiceSounds();
    }
    if (btnSound) {
      btnSound.setAttribute('aria-pressed', String(soundEnabled));
      btnSound.classList.toggle('is-muted', !soundEnabled);
      btnSound.title = soundEnabled
        ? 'Sons das rolagens: Ativados (clique para desativar)'
        : 'Sons das rolagens: Desativados (clique para ativar)';
      const iconOn = btnSound.querySelector('.sound-icon-on');
      const iconOff = btnSound.querySelector('.sound-icon-off');
      if (iconOn) iconOn.hidden = !soundEnabled;
      if (iconOff) iconOff.hidden = soundEnabled;
    }
    if (soundBtnLabelEl) {
      soundBtnLabelEl.textContent = soundEnabled ? 'Som' : 'Mudo';
    }
  }

  function initSoundPreference() {
    try {
      const saved = localStorage.getItem(SOUND_KEY);
      applySoundPreference(saved !== 'off');
    } catch {
      applySoundPreference(true);
    }
  }

  if (btnSound) {
    btnSound.addEventListener('click', () => {
      const next = !soundEnabled;
      try {
        localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
      } catch {
        // Ignora erro de armazenamento local
      }
      applySoundPreference(next);
      if (next) {
        getAudioContext();
      }
    });
  }

  // ---------- Sistema de Aparência e Temas Personalizáveis ----------
  const THEMES_CATALOG = [
    {
      id: 'black-electric-blue',
      name: 'Black & Electric Blue',
      description: 'Identidade moderna e tecnológica em grafite profundo com azul elétrico.',
      preview: {
        dark: { bg: '#08090B', surface: '#171B22', accent: '#3985F7', secondary: '#5B9BFF', text: '#F1F4F8' },
        light: { bg: '#F3F5F9', surface: '#FFFFFF', accent: '#2563EB', secondary: '#3985F7', text: '#111827' },
      },
    },
    {
      id: 'blood-red-obsidian',
      name: 'Blood Red & Obsidian',
      description: 'Visual sombrio, elegante e intenso com obsidiana e vermelho carmesim.',
      preview: {
        dark: { bg: '#080809', surface: '#171719', accent: '#C6283D', secondary: '#8F1728', text: '#F0EDEF' },
        light: { bg: '#F7F4F5', surface: '#FFFFFF', accent: '#A61B2E', secondary: '#C6283D', text: '#1A1214' },
      },
    },
    {
      id: 'cosmic-psychedelic',
      name: 'Cosmic Psychedelic',
      description: 'Atmosfera cósmica e mística com gradientes sutis de roxo, magenta e rubi.',
      preview: {
        dark: { bg: 'linear-gradient(135deg, #090609, #1D0F24)', surface: '#1B1420', accent: '#D12B85', secondary: '#7928A6', text: '#F5EDF3' },
        light: { bg: 'linear-gradient(135deg, #F8F4FA, #EFE2F6)', surface: '#FFFFFF', accent: '#A6207E', secondary: '#7928A6', text: '#1E1324' },
      },
    },
    {
      id: 'liquid-blood',
      name: 'Liquid Blood',
      description: 'Estética orgânica e visceral com nuances líquidas de vinho e vermelho vivo.',
      preview: {
        dark: { bg: 'radial-gradient(circle at 20% 20%, #3A0D1C, #090608 75%)', surface: '#1D1116', accent: '#B51236', secondary: '#E1264B', text: '#F5EDF0' },
        light: { bg: 'radial-gradient(circle at 20% 20%, #F7D7E0, #FAF4F6 75%)', surface: '#FFFFFF', accent: '#A81031', secondary: '#C81A40', text: '#1F1116' },
      },
    },
    {
      id: 'acid-trip',
      name: 'Acid Trip',
      description: 'Paleta psicodélica vibrante combinando magenta, roxo elétrico e ciano.',
      preview: {
        dark: { bg: 'linear-gradient(135deg, #160A24, #2B1033 55%, #0F262A)', surface: '#211629', accent: '#ED35A6', secondary: '#36D6CF', text: '#F8F0FA' },
        light: { bg: 'linear-gradient(135deg, #F3E5FD, #FCE4F3 55%, #E0F7F5)', surface: '#FFFFFF', accent: '#C91F8A', secondary: '#0D9488', text: '#1C1224' },
      },
    },
    {
      id: 'toxic-neon',
      name: 'Toxic Neon',
      description: 'Estética cyberpunk radioativa em verde neon, esmeralda e grafite sombrio.',
      preview: {
        dark: { bg: 'radial-gradient(circle at 20% 20%, #1A3314, #090D08 75%)', surface: '#121C10', accent: '#B6FF00', secondary: '#00D878', text: '#EEF7E8' },
        light: { bg: 'radial-gradient(circle at 20% 20%, #D9F7B5, #F0F7E9 75%)', surface: '#F8FCF4', accent: '#7CFF00', secondary: '#00D878', text: '#15351C' },
      },
    },
  ];
  const VALID_THEME_IDS = THEMES_CATALOG.map((t) => t.id);

  const btnTheme = document.getElementById('btn-theme');
  const appearanceModalEl = document.getElementById('appearance-modal');
  const appearanceThemesGridEl = document.getElementById('appearance-themes-grid');
  const appearanceFeedbackEl = document.getElementById('appearance-feedback');
  let currentThemeId = 'black-electric-blue';
  let currentThemeMode = 'dark';
  let appearanceSyncListener = null;

  function normalizeThemeId(raw) {
    return VALID_THEME_IDS.includes(raw) ? raw : 'black-electric-blue';
  }

  function normalizeThemeMode(raw) {
    return raw === 'light' ? 'light' : 'dark';
  }

  function setAppearanceFeedback(message, type = 'info') {
    if (!appearanceFeedbackEl) return;
    if (!message) {
      appearanceFeedbackEl.hidden = true;
      appearanceFeedbackEl.textContent = '';
      appearanceFeedbackEl.className = 'modal-feedback';
      return;
    }
    appearanceFeedbackEl.textContent = message;
    appearanceFeedbackEl.className = `modal-feedback feedback-${type}`;
    appearanceFeedbackEl.hidden = false;
  }

  function renderAppearanceThemes() {
    if (!appearanceThemesGridEl) return;
    appearanceThemesGridEl.innerHTML = '';

    THEMES_CATALOG.forEach((theme) => {
      const isActive = theme.id === currentThemeId;
      const palette = theme.preview[currentThemeMode] || theme.preview.dark;

      const card = document.createElement('article');
      card.className = `theme-card${isActive ? ' is-active' : ''}`;
      card.dataset.themeOption = theme.id;

      const preview = document.createElement('div');
      preview.className = 'theme-preview';
      preview.style.background = palette.bg;

      const topBar = document.createElement('div');
      topBar.className = 'theme-preview-top';
      const bar = document.createElement('span');
      bar.className = 'theme-preview-bar';
      bar.style.background = palette.accent;
      const dots = document.createElement('span');
      dots.className = 'theme-preview-dots';
      const dot1 = document.createElement('span');
      dot1.className = 'theme-preview-dot';
      dot1.style.background = palette.accent;
      const dot2 = document.createElement('span');
      dot2.className = 'theme-preview-dot';
      dot2.style.background = palette.secondary;
      dots.append(dot1, dot2);
      topBar.append(bar, dots);

      const surface = document.createElement('div');
      surface.className = 'theme-preview-surface';
      surface.style.background = palette.surface;
      const line = document.createElement('span');
      line.className = 'theme-preview-line';
      line.style.background = palette.text;
      const pill = document.createElement('span');
      pill.className = 'theme-preview-pill';
      pill.style.background = palette.accent;
      surface.append(line, pill);

      preview.append(topBar, surface);

      const head = document.createElement('div');
      head.className = 'theme-card-head';
      const title = document.createElement('h4');
      title.className = 'theme-card-name';
      title.textContent = theme.name;
      head.appendChild(title);

      if (isActive) {
        const badge = document.createElement('span');
        badge.className = 'theme-active-badge';
        badge.textContent = 'Ativo';
        head.appendChild(badge);
      }

      const desc = document.createElement('p');
      desc.className = 'theme-card-desc';
      desc.textContent = theme.description;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isActive ? 'btn-secondary theme-card-btn' : 'btn-primary theme-card-btn';
      btn.textContent = isActive ? 'Tema selecionado' : 'Aplicar tema';
      btn.disabled = isActive;

      const selectTheme = () => {
        if (theme.id === currentThemeId) return;
        applyAppearance(theme.id, currentThemeMode, { persistLocal: true, notifyCloud: true });
      };

      card.addEventListener('click', (e) => {
        if (e.target === btn) return;
        selectTheme();
      });
      btn.addEventListener('click', selectTheme);

      card.append(preview, head, desc, btn);
      appearanceThemesGridEl.appendChild(card);
    });
  }

  function updateAppearanceModeButtons() {
    if (!appearanceModalEl) return;
    appearanceModalEl.querySelectorAll('[data-appearance-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.appearanceMode === currentThemeMode);
    });
  }

  function applyAppearance(themeId, mode, options = {}) {
    const { persistLocal = true, notifyCloud = false } = options;
    currentThemeId = normalizeThemeId(themeId);
    currentThemeMode = normalizeThemeMode(mode);

    document.documentElement.setAttribute('data-theme', currentThemeId);
    document.documentElement.setAttribute('data-mode', currentThemeMode);

    if (btnTheme) {
      btnTheme.textContent = currentThemeMode === 'dark' ? 'Tema Claro' : 'Tema Escuro';
    }

    if (persistLocal) {
      try {
        localStorage.setItem(THEME_ID_KEY, currentThemeId);
        localStorage.setItem(THEME_KEY, currentThemeMode);
      } catch {
        // Ignora erro de storage local
      }
    }

    updateAppearanceModeButtons();
    renderAppearanceThemes();

    if (notifyCloud) {
      if (typeof appearanceSyncListener === 'function') {
        appearanceSyncListener({ theme: currentThemeId, mode: currentThemeMode });
      } else {
        setAppearanceFeedback('Preferência salva neste dispositivo.', 'info');
      }
    }
  }

  function initTheme() {
    let savedMode = 'dark';
    let savedTheme = 'black-electric-blue';
    try {
      savedMode = normalizeThemeMode(localStorage.getItem(THEME_KEY) || 'dark');
      savedTheme = normalizeThemeId(localStorage.getItem(THEME_ID_KEY) || 'black-electric-blue');
    } catch {
      // Usa padrão
    }
    applyAppearance(savedTheme, savedMode, { persistLocal: false, notifyCloud: false });
  }

  function openAppearanceModal() {
    if (!appearanceModalEl) return;
    setAppearanceFeedback('');
    updateAppearanceModeButtons();
    renderAppearanceThemes();
    appearanceModalEl.hidden = false;
  }

  function closeAppearanceModal() {
    if (!appearanceModalEl) return;
    appearanceModalEl.hidden = true;
  }

  function setupAppearanceModal() {
    const btnMenuAppearance = document.getElementById('btn-appearance');
    const btnConfigAppearance = document.getElementById('btn-config-appearance');
    const btnCloseAppearance = document.getElementById('btn-close-appearance-modal');

    if (btnMenuAppearance) btnMenuAppearance.addEventListener('click', openAppearanceModal);
    if (btnConfigAppearance) btnConfigAppearance.addEventListener('click', openAppearanceModal);
    if (btnCloseAppearance) btnCloseAppearance.addEventListener('click', closeAppearanceModal);

    if (appearanceModalEl) {
      appearanceModalEl.addEventListener('click', (e) => {
        if (e.target === appearanceModalEl) closeAppearanceModal();
      });
      appearanceModalEl.querySelectorAll('[data-appearance-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextMode = btn.dataset.appearanceMode;
          if (nextMode === currentThemeMode) return;
          applyAppearance(currentThemeId, nextMode, { persistLocal: true, notifyCloud: true });
        });
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && appearanceModalEl && !appearanceModalEl.hidden) {
        closeAppearanceModal();
      }
    });
  }

  if (btnTheme) {
    btnTheme.addEventListener('click', () => {
      const nextMode = currentThemeMode === 'dark' ? 'light' : 'dark';
      applyAppearance(currentThemeId, nextMode, { persistLocal: true, notifyCloud: true });
    });
  }

  // ---------- Abas e Botões de Passo (<< < > >>) ----------
  function setupTabsAndSteps() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        const pane = document.getElementById(targetId);
        if (pane) pane.classList.add('active');
      });
    });

    document.querySelectorAll('[data-step-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.stepTarget);
        if (!target) return;
        const delta = Number(btn.dataset.step) || 0;
        const current = Number(target.value) || 0;
        target.value = current + delta;
        updateVitalBars();
        saveSheet();
      });
    });

    // Navegação Mobile
    const sheetEl = document.getElementById('character-sheet');
    const mobileFab = document.getElementById('mobile-nav-fab');
    const mobileDrawer = document.getElementById('mobile-nav-drawer');
    if (sheetEl && mobileFab && mobileDrawer) {
      sheetEl.setAttribute('data-mobile-view', 'info');
      const iconGrid = mobileFab.querySelector('.fab-icon-grid');
      const iconClose = mobileFab.querySelector('.fab-icon-close');

      const toggleDrawer = (open) => {
        mobileDrawer.hidden = !open;
        mobileFab.setAttribute('aria-expanded', String(open));
        if (iconGrid) iconGrid.hidden = open;
        if (iconClose) iconClose.hidden = !open;
      };

      mobileFab.addEventListener('click', () => {
        toggleDrawer(mobileDrawer.hidden);
      });

      mobileDrawer.querySelectorAll('[data-mobile-section]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sec = btn.dataset.mobileSection;
          sheetEl.setAttribute('data-mobile-view', sec);
          mobileDrawer.querySelectorAll('[data-mobile-section]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');

          const tabMap = {
            combate: 'tab-combate',
            habilidades: 'tab-habilidades',
            inventario: 'tab-inventario',
            descricao: 'tab-descricao',
            historico: 'tab-historico',
          };
          if (tabMap[sec]) {
            const tabBtn = document.querySelector(`.tab-btn[data-tab="${tabMap[sec]}"]`);
            if (tabBtn) tabBtn.click();
          }
          toggleDrawer(false);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      });
    }
  }

  // ---------- Ponte segura para integração em nuvem (Supabase) ----------
  window.Ficha2d6Bridge = {
    STORAGE_KEY,
    collectData,
    applyData,
    resetSheetUI,
    saveLocalOnly: () => saveSheet({ skipCloud: true }),
    loadLocal: loadSheet,
    setStorageKey: (key) => {
      activeStorageKey = key || STORAGE_KEY;
    },
    getSheetName: () => (document.getElementById('nome')?.value || '').trim() || 'Nova Ficha',
    setCloudSaveListener: (fn) => {
      cloudSaveListener = typeof fn === 'function' ? fn : null;
    },
    getAppearance: () => ({ theme: currentThemeId, mode: currentThemeMode }),
    applyAppearance,
    setAppearanceFeedback,
    setAppearanceSyncListener: (fn) => {
      appearanceSyncListener = typeof fn === 'function' ? fn : null;
    },
  };

  // ---------- Menu de ferramentas do cabeçalho ----------
  function setupToolsMenu() {
    const menuWrap = document.getElementById('tools-menu-wrap');
    const menuBtn = document.getElementById('btn-tools-menu');
    const menuPanel = document.getElementById('tools-menu-panel');
    if (!menuWrap || !menuBtn || !menuPanel) return;

    const setMenuOpen = (open) => {
      menuPanel.hidden = !open;
      menuBtn.setAttribute('aria-expanded', String(open));
    };

    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setMenuOpen(menuPanel.hidden);
    });

    menuPanel.addEventListener('click', (e) => {
      const clickedItem = e.target.closest('button.tools-menu-item');
      if (clickedItem) {
        setMenuOpen(false);
      }
    });

    document.addEventListener('click', (e) => {
      if (!menuPanel.hidden && !menuWrap.contains(e.target)) {
        setMenuOpen(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menuPanel.hidden) {
        setMenuOpen(false);
        menuBtn.focus();
      }
    });
  }

  // ---------- Inicialização ----------
  initTheme();
  initSoundPreference();
  setupAppearanceModal();
  setupToolsMenu();
  setupTabsAndSteps();
  setupCombatDynamic();
  setupInventoryDynamic();
  buildSkillRows(
    'skills-tbody',
    SKILL_NAMES,
    LEGACY_SKILL_ROW_IDS.slice(0, SKILL_NAMES.length)
  );
  setupSkillRollModal();
  setupAttributesInteraction();
  setupRollHistory();
  setupMarkers();
  bindEvents();
  loadSheet();
})();
