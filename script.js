(() => {
  const STORAGE_KEY = 'ficha_2d6_v1';
  const THEME_KEY = 'ficha_2d6_theme';
  const ATB_OPTIONS = ['', 'FOR', 'DES', 'CON', 'INT', 'SAB', 'CAR', 'POD'];
  const COMBAT_ROWS = 5;
  const COMBAT_EXPANDED_ROWS = 20;
  const INVENTORY_ROWS = 20;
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
  const SKILLS_PER_COLUMN = Math.ceil(SKILL_NAMES.length / 2);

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

  // ---------- Geração de linhas dinâmicas ----------
  function createAtbSelect(rowId) {
    const select = document.createElement('select');
    select.className = 'atb-select';
    select.dataset.rowId = rowId;
    ATB_OPTIONS.forEach((abbr) => {
      const opt = document.createElement('option');
      opt.value = abbr;
      opt.textContent = abbr || '—';
      select.appendChild(opt);
    });
    return select;
  }

  function buildCombatRows(tbodyId = 'combat-tbody', prefix = 'combat', count = COMBAT_ROWS) {
    const tbody = document.getElementById(tbodyId);
    if (!tbody) return;
    tbody.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const rowId = `${prefix}-${i}`;
      const tr = document.createElement('tr');
      tr.dataset.calcRow = rowId;

      const tdName = document.createElement('td');
      const inpName = document.createElement('textarea');
      inpName.rows = 1;
      inpName.className = 'skill-name-input';
      inpName.id = `${rowId}-name`;
      inpName.dataset.save = '';
      inpName.addEventListener('input', () => autoResizeTextarea(inpName));
      tdName.appendChild(inpName);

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

      const tdDet = document.createElement('td');
      const inpDet = document.createElement('input');
      inpDet.type = 'text';
      inpDet.id = `${rowId}-details`;
      inpDet.dataset.save = '';
      tdDet.appendChild(inpDet);

      tr.append(tdName, tdAtb, tdPts, tdVal, tdDet);
      tbody.appendChild(tr);
    }
  }

  function buildSkillRows(tbodyId, skillNames, rowIds) {
    const tbody = document.getElementById(tbodyId);
    tbody.innerHTML = '';
    skillNames.forEach((name, i) => {
      const rowId = rowIds[i];
      const tr = document.createElement('tr');
      tr.dataset.calcRow = rowId;

      const tdName = document.createElement('td');
      const skillName = document.createElement('span');
      skillName.className = 'skill-name';
      skillName.textContent = name;
      tdName.appendChild(skillName);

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

  function buildInventoryRows() {
    const tbody = document.getElementById('inventory-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';
    const cols = ['qtd', 'item', 'peso', 'dur', 'val'];
    for (let i = 0; i < INVENTORY_ROWS; i++) {
      const tr = document.createElement('tr');
      cols.forEach((col) => {
        const td = document.createElement('td');
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.id = `inv-${i}-${col}`;
        inp.dataset.save = '';
        if (col === 'qtd' || col === 'peso') {
          inp.dataset.invWeight = '';
        }
        td.appendChild(inp);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
  }

  function updateInventorySummary() {
    const pesoTotalEl = document.getElementById('inv-peso-total');
    const pesoMaxEl = document.getElementById('inv-peso-max');
    const statusEl = document.getElementById('inv-status');
    if (!pesoTotalEl || !pesoMaxEl || !statusEl) return;

    let total = 0;
    for (let i = 0; i < INVENTORY_ROWS; i++) {
      const qtdRaw = (document.getElementById(`inv-${i}-qtd`)?.value || '').trim().replace(',', '.');
      const pesoRaw = (document.getElementById(`inv-${i}-peso`)?.value || '').trim().replace(',', '.');
      const peso = parseFloat(pesoRaw);
      if (Number.isNaN(peso)) continue;
      const qtd = parseFloat(qtdRaw);
      total += Number.isNaN(qtd) ? peso : qtd * peso;
    }

    pesoTotalEl.value = total.toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
    const maxPeso = getAttrValue('FOR') * 5;
    pesoMaxEl.value = maxPeso;
    const isOver = total > maxPeso;
    statusEl.textContent = isOver ? 'Pesado' : 'Leve';
    statusEl.className = `status-badge ${isOver ? 'status-pesado' : 'status-leve'}`;
  }

  function autoResizeTextarea(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }

  function resizeAllSkillNames() {
    document.querySelectorAll('.skill-name-input').forEach(autoResizeTextarea);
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

  portraitInput.addEventListener('change', () => {
    const file = portraitInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPortrait(reader.result);
      saveSheet();
    };
    reader.readAsDataURL(file);
    portraitInput.value = '';
  });

  btnRemovePortrait.addEventListener('click', (e) => {
    e.stopPropagation();
    setPortrait('');
    saveSheet();
  });

  // ---------- Persistência (localStorage + JSON) ----------
  function collectData() {
    const fields = {};
    document.querySelectorAll('[data-save]').forEach((el) => {
      if (el.id) fields[el.id] = el.value;
    });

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
    };
  }

  function applyData(data) {
    if (!data) return;
    if (data.campaignMode) campaignModeEl.value = data.campaignMode;
    if (data.peMode) peModeEl.value = data.peMode;

    pvTotalEl.dataset.manualOverride = data.pvTotalManual ? 'true' : 'false';
    pvMortoEl.dataset.manualOverride = data.pvMortoManual ? 'true' : 'false';
    peTotalEl.dataset.manualOverride = data.peTotalManual ? 'true' : 'false';

    if (data.fields) {
      Object.entries(data.fields).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
      });
    }

    if (data.markers) {
      Object.entries(data.markers).forEach(([key, arr]) => {
        const group = document.querySelector(`[data-marker-group="${key}"]`);
        if (!group || !Array.isArray(arr)) return;
        const btns = group.querySelectorAll('button');
        arr.forEach((state, idx) => {
          if (btns[idx]) btns[idx].setAttribute('aria-pressed', String(Boolean(state)));
        });
      });
    }

    setPortrait(data.portrait || '');
    updateVitals();
    updateAllCalcRows();
    updateInventorySummary();
    resizeAllSkillNames();
  }

  function saveSheet() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(collectData()));
    } catch (err) {
      console.warn('Não foi possível salvar no localStorage:', err);
    }
  }

  function loadSheet() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        applyData(JSON.parse(raw));
        return;
      }
    } catch (err) {
      console.warn('Erro ao carregar ficha:', err);
    }
    updateVitals();
    updateAllCalcRows();
  }

  // ---------- Eventos da barra de ferramentas ----------
  document.getElementById('btn-print').addEventListener('click', () => {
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
    if (!confirm('Deseja limpar todos os campos da ficha?')) return;
    localStorage.removeItem(STORAGE_KEY);
    document.querySelectorAll('[data-save]').forEach((el) => {
      if (el.tagName === 'SELECT') el.selectedIndex = 0;
      else if (el.dataset.attr) el.value = el.dataset.attr === 'POD' ? '0' : '1';
      else el.value = '';
    });
    pvTotalEl.dataset.manualOverride = 'false';
    pvMortoEl.dataset.manualOverride = 'false';
    peTotalEl.dataset.manualOverride = 'false';
    document.querySelectorAll('.markers-row button').forEach((b) => {
      b.setAttribute('aria-pressed', 'false');
    });
    setPortrait('');
    updateVitals();
    updateAllCalcRows();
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
      const row = e.target.closest('[data-calc-row]');
      if (row) updateRowValue(row.dataset.calcRow);
      if (e.target.hasAttribute('data-inv-weight') || e.target.id === 'inv-peso-max') {
        updateInventorySummary();
      }
      if (e.target === pvAtualEl || e.target === peAtualEl) {
        updateVitalBars();
      }
      saveSheet();
    });

    document.getElementById('character-sheet').addEventListener('change', (e) => {
      const row = e.target.closest('[data-calc-row]');
      if (row) updateRowValue(row.dataset.calcRow);
      saveSheet();
    });
  }

  // ---------- Tema Escuro ----------
  const btnTheme = document.getElementById('btn-theme');

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    if (btnTheme) {
      btnTheme.textContent = isDark ? 'Tema Claro' : 'Tema Escuro';
    }
  }

  function initTheme() {
    const savedTheme = localStorage.getItem(THEME_KEY) || 'dark';
    applyTheme(savedTheme);
  }

  if (btnTheme) {
    btnTheme.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      const next = current === 'dark' ? 'light' : 'dark';
      localStorage.setItem(THEME_KEY, next);
      applyTheme(next);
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

  // ---------- Inicialização ----------
  initTheme();
  setupTabsAndSteps();
  buildCombatRows('combat-expanded-tbody', 'combat-exp', COMBAT_EXPANDED_ROWS);
  buildInventoryRows();
  const skillSplitIndex = SKILLS_PER_COLUMN;
  buildSkillRows(
    'skills-tbody-left',
    SKILL_NAMES.slice(0, skillSplitIndex),
    LEGACY_SKILL_ROW_IDS.slice(0, skillSplitIndex)
  );
  buildSkillRows(
    'skills-tbody-right',
    SKILL_NAMES.slice(skillSplitIndex),
    LEGACY_SKILL_ROW_IDS.slice(skillSplitIndex, SKILL_NAMES.length)
  );
  setupMarkers();
  bindEvents();
  loadSheet();
})();
