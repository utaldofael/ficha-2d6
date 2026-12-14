(() => {
  const STORAGE_KEY = 'ficha_2d6_v1';
  const THEME_KEY = 'ficha_2d6_theme';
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

  // Estado dinâmico de Combate e Inventário
  let combatItems = [];
  let inventoryItems = [];
  let editingCombatId = null;
  let editingInventoryId = null;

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

  function buildSkillRows(tbodyId, skillNames, rowIds) {
    const tbody = document.getElementById(tbodyId);
    if (!tbody) return;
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

  // ---------- Combate Dinâmico (Formulário Completo + Cartões) ----------
  const combatFormEl = document.getElementById('combat-form');
  const combatFormTitleEl = document.getElementById('combat-form-title');
  const combatFormNameEl = document.getElementById('combat-form-name');
  const combatFormDamageEl = document.getElementById('combat-form-damage');
  const combatFormCritEl = document.getElementById('combat-form-crit');
  const combatFormMultEl = document.getElementById('combat-form-mult');
  const combatFormBonusEl = document.getElementById('combat-form-bonus');
  const combatFormDamageTypeEl = document.getElementById('combat-form-damage-type');
  const combatFormRangeEl = document.getElementById('combat-form-range');
  const combatFormSkillEl = document.getElementById('combat-form-skill');
  const combatFormDamageAttrEl = document.getElementById('combat-form-damage-attr');
  const combatExtraDamagesListEl = document.getElementById('combat-extra-damages-list');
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

  function addExtraDamageRow(data = { damage: '', type: 'Balístico' }) {
    if (!combatExtraDamagesListEl) return;
    const row = document.createElement('div');
    row.className = 'extra-damage-row';

    const dmgField = document.createElement('div');
    dmgField.className = 'form-field';
    const dmgLabel = document.createElement('label');
    dmgLabel.textContent = 'Dano *';
    const dmgInput = document.createElement('input');
    dmgInput.type = 'text';
    dmgInput.className = 'extra-damage-value';
    dmgInput.placeholder = 'Ex.: 1d6';
    dmgInput.required = true;
    dmgInput.value = data.damage || '';
    dmgField.append(dmgLabel, dmgInput);

    const typeField = document.createElement('div');
    typeField.className = 'form-field';
    const typeLabel = document.createElement('label');
    typeLabel.textContent = 'Tipo *';
    const typeSelect = document.createElement('select');
    typeSelect.className = 'extra-damage-type';
    typeSelect.required = true;
    EXTRA_DAMAGE_TYPES.forEach((optText) => {
      const opt = document.createElement('option');
      opt.value = optText;
      opt.textContent = optText;
      typeSelect.appendChild(opt);
    });
    typeSelect.value = EXTRA_DAMAGE_TYPES.includes(data.type) ? data.type : EXTRA_DAMAGE_TYPES[0];
    typeField.append(typeLabel, typeSelect);

    const btnRemove = document.createElement('button');
    btnRemove.type = 'button';
    btnRemove.className = 'btn-secondary btn-danger-outline btn-remove-extra';
    btnRemove.textContent = 'Remover';
    btnRemove.addEventListener('click', () => {
      row.remove();
    });

    row.append(dmgField, typeField, btnRemove);
    combatExtraDamagesListEl.appendChild(row);
  }

  function collectExtraDamages() {
    if (!combatExtraDamagesListEl) return { valid: true, items: [] };
    const rows = Array.from(combatExtraDamagesListEl.querySelectorAll('.extra-damage-row'));
    const items = [];
    for (const row of rows) {
      const dmgInput = row.querySelector('.extra-damage-value');
      const typeSelect = row.querySelector('.extra-damage-type');
      const damage = (dmgInput?.value || '').trim();
      const type = (typeSelect?.value || '').trim();
      if (!damage) {
        dmgInput?.focus();
        return { valid: false, items: [] };
      }
      if (!EXTRA_DAMAGE_TYPES.includes(type)) {
        typeSelect?.focus();
        return { valid: false, items: [] };
      }
      items.push({ damage, type });
    }
    return { valid: true, items };
  }

  function closeCombatForm() {
    if (!combatFormEl) return;
    editingCombatId = null;
    combatFormEl.reset();
    if (combatExtraDamagesListEl) combatExtraDamagesListEl.innerHTML = '';
    setCombatFormImage('');
    combatFormEl.hidden = true;
  }

  function openCombatForm(record = null) {
    if (!combatFormEl) return;
    if (combatExtraDamagesListEl) combatExtraDamagesListEl.innerHTML = '';
    if (record) {
      editingCombatId = record.id;
      combatFormTitleEl.textContent = 'Editar Ataque';
      combatFormNameEl.value = record.name || '';
      combatFormDamageEl.value = record.damage || '';
      combatFormCritEl.value = record.crit || '';
      combatFormMultEl.value = record.mult || '';
      combatFormBonusEl.value = record.attackBonus || '';
      combatFormDamageTypeEl.value = record.damageType || '';
      combatFormRangeEl.value = record.range || '';
      combatFormSkillEl.value = record.skill || '';
      combatFormDamageAttrEl.value = record.damageAttr || '';
      combatFormNotesEl.value = record.notes || '';
      setCombatFormImage(record.image || '');
      if (Array.isArray(record.extraDamages)) {
        record.extraDamages.forEach((ed) => addExtraDamageRow(ed));
      }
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

      addMeta(meta, 'Dano', item.damage);
      addMeta(meta, 'Crítico', item.crit);
      addMeta(meta, 'Multiplicador', item.mult);
      if (item.attackBonus) addMeta(meta, 'Ataque Bônus', item.attackBonus);
      if (item.damageType) addMeta(meta, 'Tipo de Dano', item.damageType);

      card.append(header, meta);

      const hasExtraDetails = Boolean(
        item.range ||
        item.skill ||
        item.damageAttr ||
        item.notes ||
        (Array.isArray(item.extraDamages) && item.extraDamages.length > 0) ||
        item.atb ||
        item.pts
      );

      if (hasExtraDetails) {
        const detailsEl = document.createElement('details');
        detailsEl.className = 'card-details';

        const summary = document.createElement('summary');
        summary.textContent = 'Detalhes do ataque';
        detailsEl.appendChild(summary);

        const detailsGrid = document.createElement('div');
        detailsGrid.className = 'card-meta-grid combat-details-grid';

        if (item.range) addMeta(detailsGrid, 'Alcance', item.range);
        if (item.skill) addMeta(detailsGrid, 'Perícia', item.skill);
        if (item.damageAttr) addMeta(detailsGrid, 'Atributo Dano', item.damageAttr);
        if (item.atb || item.pts) {
          addMeta(detailsGrid, 'ATB / Pts (Legado)', `${item.atb || '—'} / ${item.pts || '0'} (Valor ${legacyCalcVal !== '' ? legacyCalcVal : '—'})`);
        }

        if (Array.isArray(item.extraDamages) && item.extraDamages.length > 0) {
          const extraText = item.extraDamages.map((ed) => `${ed.damage} (${ed.type})`).join(' + ');
          addMeta(detailsGrid, 'Danos Extras', extraText, true);
        }

        if (item.notes) {
          addMeta(detailsGrid, 'Anotações', item.notes, true);
        }

        detailsEl.appendChild(detailsGrid);
        card.appendChild(detailsEl);
      }

      combatListEl.appendChild(card);
    });
  }

  function setupCombatDynamic() {
    populateAtbSelect(combatFormDamageAttrEl);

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
    const btnAddExtra = document.getElementById('btn-add-extra-damage');

    if (btnNew) {
      btnNew.addEventListener('click', () => openCombatForm(null));
    }
    if (btnCancel) {
      btnCancel.addEventListener('click', () => closeCombatForm());
    }
    if (btnAddExtra) {
      btnAddExtra.addEventListener('click', () => addExtraDamageRow());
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
        const crit = combatFormCritEl.value.trim();
        const mult = combatFormMultEl.value.trim();
        const attackBonus = combatFormBonusEl.value.trim();
        const damageType = combatFormDamageTypeEl.value.trim();
        const range = combatFormRangeEl.value.trim();
        const skill = combatFormSkillEl.value.trim();
        const damageAttr = combatFormDamageAttrEl.value;
        const notes = combatFormNotesEl.value.trim();

        if (!name) {
          combatFormNameEl.focus();
          return;
        }
        if (!damage) {
          combatFormDamageEl.focus();
          return;
        }
        if (!crit) {
          combatFormCritEl.focus();
          return;
        }
        if (!mult) {
          combatFormMultEl.focus();
          return;
        }

        const extraResult = collectExtraDamages();
        if (!extraResult.valid) return;

        const payload = {
          name,
          damage,
          crit,
          mult,
          attackBonus,
          damageType,
          range,
          skill,
          damageAttr,
          extraDamages: extraResult.items,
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
      combatItems: combatItems.map((c) => ({
        ...c,
        extraDamages: Array.isArray(c.extraDamages) ? c.extraDamages.map((ed) => ({ ...ed })) : [],
      })),
      inventoryItems: inventoryItems.map((i) => ({ ...i })),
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
      Object.entries(data.fields).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
      });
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

    if (hasOwn(data, 'portrait')) {
      setPortrait(data.portrait || '');
    }

    closeCombatForm();
    closeInventoryForm();
    updateVitals();
    updateAllCalcRows();
    renderInventoryList();
    updateInventorySummary();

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
    closeCombatForm();
    closeInventoryForm();
    setPortrait('');
    updateVitals();
    updateAllCalcRows();
    renderInventoryList();
    updateInventorySummary();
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
  setupToolsMenu();
  setupTabsAndSteps();
  setupCombatDynamic();
  setupInventoryDynamic();
  buildSkillRows(
    'skills-tbody',
    SKILL_NAMES,
    LEGACY_SKILL_ROW_IDS.slice(0, SKILL_NAMES.length)
  );
  setupMarkers();
  bindEvents();
  loadSheet();
})();
