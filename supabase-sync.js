(() => {
  const MIGRATED_USERS_KEY = 'ficha_2d6_migrated_users';
  const ACTIVE_SHEET_PREFIX = 'ficha_2d6_active_sheet_';
  const CLOUD_SESSION_CACHE_KEY = 'ficha_2d6_cloud_session_cache';
  const UNSYNCED_BACKUP_PREFIX = 'ficha_2d6_unsynced_backup_';
  const AUTOSAVE_DELAY_MS = 1000;

  const bridge = window.Ficha2d6Bridge;
  const supaConfig = window.Ficha2d6Supabase;
  if (!bridge || !supaConfig) return;

  // Elementos da toolbar
  const btnAuth = document.getElementById('btn-auth');
  const btnSheets = document.getElementById('btn-sheets');
  const syncStatusEl = document.getElementById('sync-status');

  // Elementos do modal de conta (usuário autenticado)
  const authModal = document.getElementById('auth-modal');
  const btnCloseAuthModal = document.getElementById('btn-close-auth-modal');
  const accountFeedback = document.getElementById('account-feedback');
  const accountDisplayNameEl = document.getElementById('account-display-name');
  const updatePasswordForm = document.getElementById('auth-update-password-form');
  const logoutSyncWarningEl = document.getElementById('logout-sync-warning');
  const btnLogoutRetry = document.getElementById('btn-logout-retry');
  const btnLogoutForce = document.getElementById('btn-logout-force');
  const btnLogout = document.getElementById('btn-logout');

  // Elementos do modal de fichas
  const sheetsModal = document.getElementById('sheets-modal');
  const btnCloseSheetsModal = document.getElementById('btn-close-sheets-modal');
  const btnCreateSheet = document.getElementById('btn-create-sheet');
  const btnDuplicateSheet = document.getElementById('btn-duplicate-sheet');
  const sheetsFeedback = document.getElementById('sheets-feedback');
  const sheetsListEl = document.getElementById('sheets-list');

  // Elementos do modal de recuperação de backup
  const backupModal = document.getElementById('backup-recovery-modal');
  const btnCloseBackupModal = document.getElementById('btn-close-backup-modal');
  const backupSheetNameEl = document.getElementById('backup-sheet-name');
  const backupSavedAtEl = document.getElementById('backup-saved-at');
  const backupFeedbackEl = document.getElementById('backup-recovery-feedback');
  const btnRecoverBackup = document.getElementById('btn-recover-backup');
  const btnDiscardBackup = document.getElementById('btn-discard-backup');

  // Elementos da Zona de Perigo / Exclusão Permanente de Conta
  const btnOpenDeleteAccount = document.getElementById('btn-open-delete-account');
  const deleteAccountModal = document.getElementById('delete-account-modal');
  const btnCloseDeleteAccountModal = document.getElementById('btn-close-delete-account-modal');
  const btnCancelDeleteAccount = document.getElementById('btn-cancel-delete-account');
  const deleteAccountForm = document.getElementById('delete-account-form');
  const deleteConfirmWordEl = document.getElementById('delete-account-confirm-word');
  const deletePasswordEl = document.getElementById('delete-account-password');
  const deleteAccountFeedbackEl = document.getElementById('delete-account-feedback');
  const btnConfirmDeleteAccount = document.getElementById('btn-confirm-delete-account');

  // Se o SDK CDN não carregou (ex.: usuário sem internet), mantém modo 100% local
  const sb = supaConfig.createClient();
  if (!sb) {
    if (btnAuth) btnAuth.hidden = true;
    return;
  }

  // Estado de sessão e sincronização
  let currentUser = null;
  let currentDisplayName = '';
  let activeSheetId = null;
  let sheetsCache = [];
  let saveTimer = null;
  let pendingSync = false;
  let isSyncing = false;
  let inFlightSyncPromise = null;
  let isLoadingRemoteSheet = false;
  let activeRecoveryBackup = null;
  let isProcessingBackup = false;
  let isDeletingAccount = false;
  let isDeletingSheet = false;

  function resolveDisplayName(user, profileName = '') {
    const fromProfile = String(profileName || '').trim();
    if (fromProfile) return fromProfile;
    const fromMeta = String(
      (user && user.user_metadata && user.user_metadata.display_name) || ''
    ).trim();
    if (fromMeta) return fromMeta;
    return 'Jogador';
  }

  function showFeedback(el, message, type = 'info') {
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      el.className = 'modal-feedback';
      return;
    }
    el.textContent = message;
    el.className = `modal-feedback feedback-${type}`;
    el.hidden = false;
  }

  function setSyncStatus(text, state = '') {
    if (!syncStatusEl) return;
    if (!text) {
      syncStatusEl.hidden = true;
      syncStatusEl.textContent = '';
      syncStatusEl.className = 'sync-status';
      return;
    }
    syncStatusEl.textContent = text;
    syncStatusEl.className = `sync-status ${state ? `sync-${state}` : ''}`.trim();
    syncStatusEl.hidden = false;
  }

  function getMigratedUsers() {
    try {
      const parsed = JSON.parse(localStorage.getItem(MIGRATED_USERS_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function markUserMigrated(userId) {
    const list = getMigratedUsers();
    if (!list.includes(userId)) {
      list.push(userId);
      try {
        localStorage.setItem(MIGRATED_USERS_KEY, JSON.stringify(list));
      } catch {
        // Ignora erro de cota apenas para a flag de migração
      }
    }
  }

  function getStoredLocalSheet() {
    try {
      const raw = localStorage.getItem(bridge.STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      const hasName = Boolean(parsed.fields && String(parsed.fields.nome || '').trim());
      const hasCombat = Array.isArray(parsed.combatItems) && parsed.combatItems.length > 0;
      const hasInv = Array.isArray(parsed.inventoryItems) && parsed.inventoryItems.length > 0;
      const hasNotes = Boolean(
        parsed.fields &&
        (String(parsed.fields['habilidades-especiais'] || '').trim() ||
          String(parsed.fields['vantagens-desvantagens'] || '').trim() ||
          String(parsed.fields['nota-anotacoes'] || '').trim())
      );
      if (!hasName && !hasCombat && !hasInv && !hasNotes && !parsed.portrait) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function saveActiveSheetPreference(userId, sheetId) {
    try {
      if (sheetId) localStorage.setItem(`${ACTIVE_SHEET_PREFIX}${userId}`, sheetId);
      else localStorage.removeItem(`${ACTIVE_SHEET_PREFIX}${userId}`);
    } catch {
      // Ignora erro de storage
    }
  }

  function getActiveSheetPreference(userId) {
    try {
      return localStorage.getItem(`${ACTIVE_SHEET_PREFIX}${userId}`);
    } catch {
      return null;
    }
  }

  function getBackupStorageKey(userId, sheetId) {
    return `${UNSYNCED_BACKUP_PREFIX}${userId}_${sheetId}`;
  }

  function isValidBackupData(data) {
    return Boolean(data && typeof data === 'object' && !Array.isArray(data) && Object.keys(data).length > 0);
  }

  function saveUnsyncedBackup(userId, sheetId) {
    if (!currentUser || !userId || currentUser.id !== userId) {
      return { ok: false, isQuota: false, message: 'Usuário autenticado inválido para criar backup.' };
    }
    if (!sheetId || typeof sheetId !== 'string') {
      return { ok: false, isQuota: false, message: 'Nenhuma ficha ativa encontrada para criar backup.' };
    }

    let collected;
    try {
      collected = bridge.collectData();
    } catch (err) {
      console.warn('Falha ao coletar dados da ficha para backup:', err);
      return { ok: false, isQuota: false, message: 'Não foi possível coletar os dados atuais da ficha.' };
    }

    if (!isValidBackupData(collected)) {
      return { ok: false, isQuota: false, message: 'Dados da ficha inválidos ou vazios para backup.' };
    }

    const key = getBackupStorageKey(userId, sheetId);
    const payload = {
      userId,
      sheetId,
      name: bridge.getSheetName(),
      data: collected,
      savedAt: new Date().toISOString(),
    };

    try {
      const serialized = JSON.stringify(payload);
      localStorage.setItem(key, serialized);
      // Confirma que o backup foi efetivamente gravado
      const verified = localStorage.getItem(key);
      if (!verified || verified !== serialized) {
        return { ok: false, isQuota: false, message: 'Não foi possível confirmar a gravação do backup local.' };
      }
      return { ok: true, key };
    } catch (err) {
      console.warn('Não foi possível preservar backup local pendente:', err);
      const isQuota = Boolean(err && err.name === 'QuotaExceededError');
      return {
        ok: false,
        isQuota,
        message: isQuota
          ? 'Limite de armazenamento local atingido. Não foi possível salvar o backup local.'
          : 'Erro ao gravar o backup local no navegador.',
      };
    }
  }

  function getBackupTimestamp(savedAt) {
    if (!savedAt || typeof savedAt !== 'string') return -1;
    const ms = Date.parse(savedAt);
    return Number.isFinite(ms) ? ms : -1;
  }

  function getValidBackupsForUser(userId) {
    if (!userId) return [];
    const bestBySheetId = new Map();
    const userSheetIds = new Set(sheetsCache.map((s) => s.id));
    const prefix = `${UNSYNCED_BACKUP_PREFIX}${userId}_`;
    const legacyKey = `${UNSYNCED_BACKUP_PREFIX}${userId}`;

    try {
      const candidateKeys = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (key.startsWith(prefix) || key === legacyKey) {
          candidateKeys.push(key);
        }
      }

      candidateKeys.forEach((key) => {
        try {
          const raw = localStorage.getItem(key);
          if (!raw) return;
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== 'object') return;
          if (parsed.userId && parsed.userId !== userId) return;
          if (typeof parsed.sheetId !== 'string' || !parsed.sheetId) return;
          if (!userSheetIds.has(parsed.sheetId)) return;
          if (!isValidBackupData(parsed.data)) return;

          const timestamp = getBackupTimestamp(parsed.savedAt);
          const candidate = {
            storageKey: key,
            userId,
            sheetId: parsed.sheetId,
            name: String(parsed.name || '').trim() || 'Ficha sem nome',
            data: parsed.data,
            savedAt: parsed.savedAt || '',
            timestamp,
          };

          const existing = bestBySheetId.get(parsed.sheetId);
          if (!existing || candidate.timestamp > existing.timestamp) {
            bestBySheetId.set(parsed.sheetId, candidate);
          }
        } catch {
          // Ignora backup corrompido sem apagar outros dados
        }
      });
    } catch (err) {
      console.warn('Erro ao consultar backups pendentes:', err);
    }

    return Array.from(bestBySheetId.values()).sort((a, b) => b.timestamp - a.timestamp);
  }

  function isAllowedBackupKeyForUser(key, userId) {
    if (!key || typeof key !== 'string' || !userId || typeof userId !== 'string') return false;
    return key.startsWith(`${UNSYNCED_BACKUP_PREFIX}${userId}_`) || key === `${UNSYNCED_BACKUP_PREFIX}${userId}`;
  }

  function removeValidatedBackupKey(key, userId, sheetId) {
    if (!isAllowedBackupKeyForUser(key, userId)) {
      return { ok: false, message: 'Chave de backup inválida para a conta autenticada.' };
    }

    const raw = localStorage.getItem(key);
    if (raw === null) {
      return { ok: true };
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, message: 'O conteúdo do backup local não pôde ser validado.' };
    }

    const matchesAccount = Boolean(parsed && typeof parsed === 'object' && (!parsed.userId || parsed.userId === userId));
    const matchesSheet = Boolean(parsed && parsed.sheetId === sheetId);
    if (!matchesAccount || !matchesSheet) {
      return { ok: false, message: 'O backup encontrado não corresponde à conta ou ficha esperada.' };
    }

    localStorage.removeItem(key);
    if (localStorage.getItem(key) !== null) {
      return { ok: false, message: 'Não foi possível confirmar a remoção do backup local.' };
    }

    return { ok: true };
  }

  function clearUnsyncedBackup(userId, sheetId, storageKey = null) {
    if (!userId || typeof userId !== 'string' || !sheetId || typeof sheetId !== 'string') {
      return { ok: false, message: 'Conta ou ficha inválida para remover backup.' };
    }

    try {
      // Quando uma chave exata é informada (ex.: backup.storageKey), remove apenas essa chave após validação
      if (storageKey !== null && storageKey !== undefined) {
        return removeValidatedBackupKey(storageKey, userId, sheetId);
      }

      // Fallback sem storageKey explícita: valida e remove chave principal e legada da mesma conta/ficha
      const primaryKey = getBackupStorageKey(userId, sheetId);
      const primaryRes = removeValidatedBackupKey(primaryKey, userId, sheetId);
      if (!primaryRes.ok) return primaryRes;

      const legacyKey = `${UNSYNCED_BACKUP_PREFIX}${userId}`;
      const rawLegacy = localStorage.getItem(legacyKey);
      if (rawLegacy !== null) {
        try {
          const parsed = JSON.parse(rawLegacy);
          if (parsed && (!parsed.userId || parsed.userId === userId) && parsed.sheetId === sheetId) {
            const legacyRes = removeValidatedBackupKey(legacyKey, userId, sheetId);
            if (!legacyRes.ok) return legacyRes;
          }
        } catch {
          // Não remove chave legada se não corresponder à ficha
        }
      }

      return { ok: true };
    } catch (err) {
      console.warn('Falha ao remover backup local:', err);
      return { ok: false, message: 'Erro ao remover o backup local no navegador.' };
    }
  }

  // ---------- Garante e sincroniza profile/display_name do usuário ----------
  async function ensureProfile(user) {
    if (!user) return 'Jogador';
    const metaName = String(
      (user.user_metadata && user.user_metadata.display_name) || ''
    ).trim();

    try {
      const { data: existing, error: selectError } = await sb
        .from('profiles')
        .select('display_name')
        .eq('id', user.id)
        .maybeSingle();

      if (selectError) {
        console.warn('Não foi possível consultar o perfil:', selectError);
        return resolveDisplayName(user);
      }

      const profileName = String((existing && existing.display_name) || '').trim();

      if (!existing) {
        const initialName = metaName || 'Jogador';
        await sb
          .from('profiles')
          .upsert(
            { id: user.id, display_name: initialName },
            { onConflict: 'id', ignoreDuplicates: true }
          );
        return initialName;
      }

      if (metaName && !profileName) {
        await sb
          .from('profiles')
          .update({ display_name: metaName })
          .eq('id', user.id);
        return metaName;
      }

      return resolveDisplayName(user, profileName);
    } catch (err) {
      console.warn('Falha inesperada ao sincronizar perfil:', err);
      return resolveDisplayName(user);
    }
  }

  // ---------- Sincronização com Supabase (pipeline único serializado) ----------
  async function syncActiveSheetToCloud() {
    if (isDeletingAccount || isDeletingSheet) return false;
    if (!currentUser || !activeSheetId || isLoadingRemoteSheet) return true;

    // Se já existe um fluxo de sincronização ativo, aguarda essa única Promise centralizada.
    // O loop interno drena automaticamente qualquer pendingSync marcado durante o envio.
    if (inFlightSyncPromise) {
      return await inFlightSyncPromise;
    }

    const drainSyncQueue = async () => {
      isSyncing = true;
      let targetUserId = null;
      let targetSheetId = null;

      try {
        while (
          currentUser &&
          activeSheetId &&
          !isLoadingRemoteSheet &&
          !isDeletingAccount &&
          !isDeletingSheet
        ) {
          targetUserId = currentUser.id;
          targetSheetId = activeSheetId;

          setSyncStatus('Salvando...', 'saving');
          const payload = bridge.collectData();
          const name = bridge.getSheetName();

          // Marca como em envio; qualquer edição ou renomeação durante o await voltará pendingSync para true
          pendingSync = false;

          const { data, error } = await sb
            .from('sheets')
            .update({ name, data: payload })
            .eq('id', targetSheetId)
            .eq('user_id', targetUserId)
            .select('id, name, updated_at')
            .single();

          if (error) throw error;

          // Verifica se usuário ou ficha ativa mudaram durante o await do UPDATE
          const sameUser = Boolean(currentUser && currentUser.id === targetUserId);
          const sameSheet = sameUser && activeSheetId === targetSheetId;

          if (!sameUser) {
            return false;
          }

          // Atualiza apenas a entrada correspondente à ficha que foi salva no cache do mesmo usuário
          sheetsCache = sheetsCache.map((s) =>
            s.id === data.id ? { ...s, name: data.name, updated_at: data.updated_at } : s
          );
          if (!sheetsModal.hidden) renderSheetsList();

          if (!sameSheet) {
            // A ficha ativa mudou durante o request: não altera status nem estado da ficha atual
            return false;
          }

          if (!pendingSync) {
            setSyncStatus('Salvo na nuvem', 'saved');
            return true;
          }
        }

        if (isDeletingAccount || isDeletingSheet) return false;
        return !pendingSync;
      } catch (err) {
        console.warn('Falha ao sincronizar com Supabase:', err);
        const stillSameContext = Boolean(
          currentUser && currentUser.id === targetUserId && activeSheetId === targetSheetId
        );
        if (stillSameContext) {
          pendingSync = true;
          setSyncStatus(navigator.onLine ? 'Erro ao salvar' : 'Offline (salvo local)', 'error');
        }
        return false;
      } finally {
        isSyncing = false;
      }
    };

    let currentPromise = null;
    currentPromise = drainSyncQueue().finally(() => {
      if (inFlightSyncPromise === currentPromise) {
        inFlightSyncPromise = null;
      }
    });
    inFlightSyncPromise = currentPromise;
    return await currentPromise;
  }

  function scheduleCloudSave() {
    if (isDeletingAccount || isDeletingSheet || !currentUser || !activeSheetId || isLoadingRemoteSheet) return;
    pendingSync = true;
    setSyncStatus('Alterações pendentes...', 'saving');
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      syncActiveSheetToCloud();
    }, AUTOSAVE_DELAY_MS);
  }

  function hasPendingChanges() {
    return Boolean(pendingSync || saveTimer !== null || isSyncing || inFlightSyncPromise);
  }

  async function flushPendingSave() {
    if (isDeletingAccount || isDeletingSheet) return false;
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      pendingSync = true;
    }
    if (inFlightSyncPromise) {
      const inFlightOk = await inFlightSyncPromise;
      if (!inFlightOk || isDeletingAccount || isDeletingSheet) return false;
    }
    if (pendingSync && currentUser && activeSheetId && !isDeletingAccount && !isDeletingSheet) {
      return await syncActiveSheetToCloud();
    }
    return !pendingSync;
  }

  // ---------- Operações CRUD de Fichas ----------
  async function fetchUserSheets() {
    if (!currentUser) return [];
    const { data, error } = await sb
      .from('sheets')
      .select('id, name, created_at, updated_at')
      .eq('user_id', currentUser.id)
      .order('updated_at', { ascending: false });

    if (error) throw error;
    sheetsCache = data || [];
    return sheetsCache;
  }

  async function openSheetById(sheetId) {
    if (!currentUser || !sheetId) return false;

    // Protege contra perda de alterações pendentes antes de trocar de ficha
    if (activeSheetId && activeSheetId !== sheetId && hasPendingChanges()) {
      const synced = await flushPendingSave();
      if (!synced) {
        showFeedback(
          sheetsFeedback,
          'Não foi possível salvar as alterações da ficha atual. A troca foi cancelada para proteger seus dados.',
          'error'
        );
        return false;
      }
    }

    setSyncStatus('Carregando ficha...', 'saving');
    isLoadingRemoteSheet = true;

    try {
      const { data, error } = await sb
        .from('sheets')
        .select('id, name, data, updated_at')
        .eq('id', sheetId)
        .eq('user_id', currentUser.id)
        .single();

      if (error) throw error;

      activeSheetId = data.id;
      saveActiveSheetPreference(currentUser.id, data.id);

      bridge.resetSheetUI();
      if (data.data && typeof data.data === 'object' && Object.keys(data.data).length > 0) {
        bridge.applyData(data.data);
      }
      bridge.saveLocalOnly();

      setSyncStatus('Salvo na nuvem', 'saved');
      if (!sheetsModal.hidden) renderSheetsList();
      return true;
    } catch (err) {
      console.warn('Erro ao abrir ficha:', err);
      setSyncStatus('Erro ao carregar', 'error');
      showFeedback(sheetsFeedback, 'Não foi possível abrir a ficha selecionada.', 'error');
      return false;
    } finally {
      isLoadingRemoteSheet = false;
    }
  }

  async function createSheetInCloud(initialName, initialData) {
    if (!currentUser) return null;
    const name = (initialName || 'Nova Ficha').trim() || 'Nova Ficha';
    const { data, error } = await sb
      .from('sheets')
      .insert({
        user_id: currentUser.id,
        name,
        data: initialData || {},
      })
      .select('id, name, created_at, updated_at')
      .single();

    if (error) throw error;
    sheetsCache = [data, ...sheetsCache];
    return data;
  }

  async function handleCreateNewSheet() {
    if (!currentUser) return;
    showFeedback(sheetsFeedback, '');

    if (activeSheetId && hasPendingChanges()) {
      const synced = await flushPendingSave();
      if (!synced) {
        showFeedback(
          sheetsFeedback,
          'Não foi possível salvar as alterações da ficha atual. A criação da nova ficha foi cancelada.',
          'error'
        );
        return;
      }
    }

    try {
      // Cria a nova ficha na nuvem ANTES de alterar ou limpar a interface atual
      const created = await createSheetInCloud('Nova Ficha', {});
      if (!created) return;

      isLoadingRemoteSheet = true;
      try {
        activeSheetId = created.id;
        saveActiveSheetPreference(currentUser.id, created.id);
        bridge.resetSheetUI();
        bridge.saveLocalOnly();
      } finally {
        isLoadingRemoteSheet = false;
      }

      setSyncStatus('Salvo na nuvem', 'saved');
      renderSheetsList();
      closeSheetsModal();
    } catch (err) {
      console.warn('Erro ao criar ficha:', err);
      showFeedback(sheetsFeedback, 'Não foi possível criar uma nova ficha. Sua ficha atual foi mantida.', 'error');
    }
  }

  async function handleDuplicateCurrentSheet() {
    if (!currentUser) return;
    showFeedback(sheetsFeedback, '');

    if (activeSheetId && hasPendingChanges()) {
      const synced = await flushPendingSave();
      if (!synced) {
        showFeedback(
          sheetsFeedback,
          'Não foi possível salvar as alterações da ficha atual. A duplicação foi cancelada.',
          'error'
        );
        return;
      }
    }

    try {
      const currentData = bridge.collectData();
      const copyName = `${bridge.getSheetName()} (Cópia)`;
      const copyData = {
        ...currentData,
        fields: {
          ...(currentData.fields || {}),
          nome: copyName,
        },
      };
      const created = await createSheetInCloud(copyName, copyData);
      if (created) {
        const opened = await openSheetById(created.id);
        renderSheetsList();
        if (opened) {
          showFeedback(sheetsFeedback, 'Ficha duplicada com sucesso!', 'success');
        }
      }
    } catch (err) {
      console.warn('Erro ao duplicar ficha:', err);
      showFeedback(sheetsFeedback, 'Não foi possível duplicar a ficha. A ficha original permanece intacta.', 'error');
    }
  }

  async function handleRenameSheet(sheet) {
    if (!currentUser) return;
    const nextName = prompt('Novo nome da ficha:', sheet.name || 'Nova Ficha');
    if (nextName === null) return;
    const trimmed = nextName.trim();
    if (!trimmed) return;

    showFeedback(sheetsFeedback, '');

    try {
      if (sheet.id === activeSheetId) {
        // Atualiza a interface e persiste localmente primeiro para nunca perder o novo nome em caso de falha
        const nomeInput = document.getElementById('nome');
        if (nomeInput) {
          nomeInput.value = trimmed;
        }
        bridge.saveLocalOnly();

        // Cancela timer pendente e sinaliza pendência para o pipeline único de sincronização
        if (saveTimer) {
          clearTimeout(saveTimer);
          saveTimer = null;
        }
        pendingSync = true;
        setSyncStatus('Salvando...', 'saving');

        // Aguarda o pipeline único (se já houver envio em andamento, ele drena esta renomeação na próxima iteração)
        const synced = await syncActiveSheetToCloud();
        if (!synced) {
          sheetsCache = sheetsCache.map((s) => (s.id === sheet.id ? { ...s, name: trimmed } : s));
          renderSheetsList();
          showFeedback(
            sheetsFeedback,
            'O nome foi atualizado localmente, mas ainda não foi sincronizado com a nuvem.',
            'error'
          );
          return;
        }
      } else {
        const { data: existingSheet, error: fetchErr } = await sb
          .from('sheets')
          .select('data')
          .eq('id', sheet.id)
          .eq('user_id', currentUser.id)
          .single();

        if (fetchErr) throw fetchErr;

        const existingData =
          existingSheet && existingSheet.data && typeof existingSheet.data === 'object'
            ? existingSheet.data
            : {};

        const updatedInactiveData = {
          ...existingData,
          fields: {
            ...(existingData.fields || {}),
            nome: trimmed,
          },
        };

        const { data, error } = await sb
          .from('sheets')
          .update({ name: trimmed, data: updatedInactiveData })
          .eq('id', sheet.id)
          .eq('user_id', currentUser.id)
          .select('id, name, updated_at')
          .single();

        if (error) throw error;

        sheetsCache = sheetsCache.map((s) =>
          s.id === sheet.id ? { ...s, name: data.name, updated_at: data.updated_at } : s
        );
      }

      renderSheetsList();
    } catch (err) {
      console.warn('Erro ao renomear ficha:', err);
      showFeedback(sheetsFeedback, 'Não foi possível renomear a ficha.', 'error');
    }
  }

  async function handleDeleteSheet(sheet) {
    if (!currentUser) return;
    if (!confirm(`Deseja excluir permanentemente a ficha "${sheet.name || 'sem nome'}"?`)) return;

    showFeedback(sheetsFeedback, '');
    const isDeletingActive = sheet.id === activeSheetId;
    let hadPendingSync = false;

    if (isDeletingActive) {
      isDeletingSheet = true;
      const hadTimer = saveTimer !== null;
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      hadPendingSync = pendingSync || hadTimer;
      pendingSync = false;

      if (inFlightSyncPromise) {
        try {
          await inFlightSyncPromise;
        } catch {
          // Ignora erro de sincronização anterior durante exclusão da ficha
        }
      }
    }

    try {
      const { error } = await sb
        .from('sheets')
        .delete()
        .eq('id', sheet.id)
        .eq('user_id', currentUser.id);

      if (error) throw error;

      sheetsCache = sheetsCache.filter((s) => s.id !== sheet.id);

      if (isDeletingActive) {
        activeSheetId = null;
        pendingSync = false;
        isDeletingSheet = false;

        if (sheetsCache.length > 0) {
          await openSheetById(sheetsCache[0].id);
        } else {
          const created = await createSheetInCloud('Nova Ficha', {});
          if (created) {
            isLoadingRemoteSheet = true;
            try {
              activeSheetId = created.id;
              saveActiveSheetPreference(currentUser.id, created.id);
              bridge.resetSheetUI();
              bridge.saveLocalOnly();
            } finally {
              isLoadingRemoteSheet = false;
            }
            setSyncStatus('Salvo na nuvem', 'saved');
          }
        }
      }
      renderSheetsList();
    } catch (err) {
      console.warn('Erro ao excluir ficha:', err);
      if (isDeletingActive) {
        isDeletingSheet = false;
        if (hadPendingSync) pendingSync = true;
      }
      showFeedback(sheetsFeedback, 'Não foi possível excluir a ficha. Seus dados foram preservados.', 'error');
    } finally {
      isDeletingSheet = false;
    }
  }

  function formatDate(isoStr) {
    if (!isoStr) return '';
    try {
      return new Date(isoStr).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }

  function renderSheetsList() {
    if (!sheetsListEl) return;
    sheetsListEl.innerHTML = '';

    if (sheetsCache.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-list-msg';
      empty.textContent = 'Nenhuma ficha cadastrada na nuvem.';
      sheetsListEl.appendChild(empty);
      return;
    }

    sheetsCache.forEach((sheet) => {
      const item = document.createElement('div');
      item.className = `sheet-list-item ${sheet.id === activeSheetId ? 'active' : ''}`;

      const info = document.createElement('div');
      info.className = 'sheet-list-info';

      const titleRow = document.createElement('div');
      titleRow.className = 'sheet-list-title-row';

      const nameEl = document.createElement('strong');
      nameEl.textContent = sheet.name || 'Ficha sem nome';
      titleRow.appendChild(nameEl);

      if (sheet.id === activeSheetId) {
        const badge = document.createElement('span');
        badge.className = 'card-value-badge';
        badge.textContent = 'Ativa';
        titleRow.appendChild(badge);
      }

      const dateEl = document.createElement('span');
      dateEl.className = 'sheet-list-date';
      dateEl.textContent = `Atualizada em ${formatDate(sheet.updated_at)}`;

      info.append(titleRow, dateEl);

      const actions = document.createElement('div');
      actions.className = 'card-actions';

      if (sheet.id !== activeSheetId) {
        const btnOpen = document.createElement('button');
        btnOpen.type = 'button';
        btnOpen.className = 'card-action-btn';
        btnOpen.textContent = 'Abrir';
        btnOpen.addEventListener('click', async () => {
          const opened = await openSheetById(sheet.id);
          if (opened) closeSheetsModal();
        });
        actions.appendChild(btnOpen);
      }

      const btnRename = document.createElement('button');
      btnRename.type = 'button';
      btnRename.className = 'card-action-btn';
      btnRename.textContent = 'Renomear';
      btnRename.addEventListener('click', () => handleRenameSheet(sheet));

      const btnDelete = document.createElement('button');
      btnDelete.type = 'button';
      btnDelete.className = 'card-action-btn card-action-danger';
      btnDelete.textContent = 'Excluir';
      btnDelete.addEventListener('click', () => handleDeleteSheet(sheet));

      actions.append(btnRename, btnDelete);
      item.append(info, actions);
      sheetsListEl.appendChild(item);
    });
  }

  // ---------- Migração assistida do localStorage ----------
  async function maybeMigrateLocalSheet(user) {
    const migrated = getMigratedUsers();
    if (migrated.includes(user.id)) return null;

    const localData = getStoredLocalSheet();
    if (!localData) {
      markUserMigrated(user.id);
      return null;
    }

    const localName = (localData.fields && String(localData.fields.nome || '').trim()) || 'Ficha Local';
    const accepted = confirm(
      `Encontramos a ficha local "${localName}" salva neste dispositivo.\n\nDeseja importá-la para sua conta na nuvem agora?`
    );

    if (!accepted) {
      markUserMigrated(user.id);
      return null;
    }

    try {
      const created = await createSheetInCloud(localName, localData);
      markUserMigrated(user.id);
      return created;
    } catch (err) {
      console.warn('Falha ao migrar ficha local:', err);
      alert('Não foi possível importar a ficha local agora. Seus dados locais continuam intactos.');
      return null;
    }
  }

  // ---------- Preferência de Aparência por Conta (Supabase Auth user_metadata) ----------
  let appearanceSyncSeq = 0;

  function applyAccountAppearanceFromUser(user) {
    if (!user || typeof bridge.applyAppearance !== 'function' || typeof bridge.getAppearance !== 'function') {
      return;
    }
    const meta = (user && user.user_metadata) || {};
    const validThemes = Array.isArray(supaConfig.VALID_THEME_IDS)
      ? supaConfig.VALID_THEME_IDS
      : ['black-electric-blue'];
    const hasRemoteTheme = typeof meta.ui_theme === 'string' && validThemes.includes(meta.ui_theme);
    const hasRemoteMode = meta.ui_mode === 'dark' || meta.ui_mode === 'light';
    const current = bridge.getAppearance();

    if (hasRemoteTheme || hasRemoteMode) {
      bridge.applyAppearance(
        hasRemoteTheme ? meta.ui_theme : current.theme,
        hasRemoteMode ? meta.ui_mode : current.mode,
        { persistLocal: true, notifyCloud: false }
      );
    } else if (navigator.onLine) {
      // Primeira vez nesta conta: registra a aparência atual no perfil da conta
      sb.auth.updateUser({
        data: { ui_theme: current.theme, ui_mode: current.mode },
      }).catch(() => {
        // Ignora erro silencioso de seed inicial
      });
    }
  }

  async function syncAppearanceToAccount({ theme, mode }) {
    if (typeof bridge.setAppearanceFeedback !== 'function') return;
    if (!currentUser || isDeletingAccount) {
      bridge.setAppearanceFeedback('Preferência salva neste dispositivo.', 'info');
      return;
    }
    if (!navigator.onLine) {
      bridge.setAppearanceFeedback('Salvo localmente. Conecte-se para sincronizar na conta.', 'info');
      return;
    }

    const reqSeq = ++appearanceSyncSeq;
    const targetUserId = currentUser.id;
    bridge.setAppearanceFeedback('Salvando preferência na conta...', 'info');

    try {
      const { data, error } = await sb.auth.updateUser({
        data: { ui_theme: theme, ui_mode: mode },
      });
      if (error) throw error;
      if (reqSeq !== appearanceSyncSeq || !currentUser || currentUser.id !== targetUserId) return;
      if (data && data.user) {
        currentUser = data.user;
      }
      bridge.setAppearanceFeedback('Preferência salva na sua conta.', 'success');
    } catch (err) {
      console.warn('Falha ao salvar preferência de aparência na conta:', err);
      if (reqSeq !== appearanceSyncSeq) return;
      bridge.setAppearanceFeedback(
        'Tema aplicado localmente, mas não foi possível salvar na conta agora.',
        'error'
      );
    }
  }

  // ---------- Ciclo de Autenticação ----------
  async function handleSignedIn(user) {
    if (!user) return;
    if (currentUser && currentUser.id === user.id) return;

    currentUser = user;
    currentDisplayName = resolveDisplayName(user);
    // Isola o cache de sessão da nuvem imediatamente para não misturar com a ficha local de visitante
    bridge.setStorageKey(CLOUD_SESSION_CACHE_KEY);
    applyAccountAppearanceFromUser(user);
    updateAuthUI();

    try {
      setSyncStatus('Conectando...', 'saving');
      currentDisplayName = await ensureProfile(user);
      updateAuthUI();

      await fetchUserSheets();

      const migratedSheet = await maybeMigrateLocalSheet(user);

      if (migratedSheet) {
        await openSheetById(migratedSheet.id);
      } else if (sheetsCache.length > 0) {
        const preferredId = getActiveSheetPreference(user.id);
        const target = sheetsCache.find((s) => s.id === preferredId) || sheetsCache[0];
        await openSheetById(target.id);
      } else {
        bridge.resetSheetUI();
        const created = await createSheetInCloud('Nova Ficha', bridge.collectData());
        if (created) {
          activeSheetId = created.id;
          saveActiveSheetPreference(user.id, created.id);
          bridge.saveLocalOnly();
        }
        setSyncStatus('Salvo na nuvem', 'saved');
      }

      // Verifica backups não sincronizados de sessões anteriores desta conta
      checkPendingBackupsForCurrentUser();
    } catch (err) {
      console.warn('Erro ao inicializar sessão na nuvem:', err);
      setSyncStatus('Erro de conexão', 'error');
    }
  }

  function handleSignedOut() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    try {
      localStorage.removeItem(CLOUD_SESSION_CACHE_KEY);
    } catch {
      // Ignora erro de storage
    }
    bridge.setStorageKey(bridge.STORAGE_KEY);
    currentUser = null;
    currentDisplayName = '';
    activeSheetId = null;
    sheetsCache = [];
    pendingSync = false;
    updateAuthUI();
    setSyncStatus('');
    closeSheetsModal();
    closeBackupModal();
    closeDeleteAccountModal();
    bridge.resetSheetUI();
    bridge.loadLocal();
  }

  // ---------- Recuperação de Backups Pendentes ----------
  function setBackupControlsDisabled(disabled) {
    if (btnRecoverBackup) btnRecoverBackup.disabled = disabled;
    if (btnDiscardBackup) btnDiscardBackup.disabled = disabled;
    if (btnCloseBackupModal) btnCloseBackupModal.disabled = disabled;
  }

  function openBackupModal(backup) {
    if (!backupModal || !backup) return;
    activeRecoveryBackup = backup;
    const sheetMeta = sheetsCache.find((s) => s.id === backup.sheetId);
    const displayName = (sheetMeta && sheetMeta.name) || backup.name || 'Ficha sem nome';
    if (backupSheetNameEl) backupSheetNameEl.textContent = displayName;
    if (backupSavedAtEl) {
      backupSavedAtEl.textContent = backup.savedAt
        ? `Backup salvo em ${formatDate(backup.savedAt)}`
        : 'Backup de sessão anterior';
    }
    showFeedback(backupFeedbackEl, '');
    setBackupControlsDisabled(false);
    backupModal.hidden = false;
  }

  function closeBackupModal() {
    activeRecoveryBackup = null;
    if (backupModal) backupModal.hidden = true;
    showFeedback(backupFeedbackEl, '');
  }

  function checkPendingBackupsForCurrentUser() {
    if (!currentUser) return;
    const backups = getValidBackupsForUser(currentUser.id);
    if (backups.length > 0) {
      openBackupModal(backups[0]);
    } else {
      closeBackupModal();
    }
  }

  async function handleRecoverBackup() {
    if (!currentUser || !activeRecoveryBackup || isProcessingBackup) return;
    const backup = activeRecoveryBackup;

    if (backup.userId !== currentUser.id) {
      showFeedback(backupFeedbackEl, 'Este backup não pertence à conta atual.', 'error');
      return;
    }

    isProcessingBackup = true;
    setBackupControlsDisabled(true);
    showFeedback(backupFeedbackEl, 'Recuperando e sincronizando alterações...', 'info');

    try {
      // Garante que o backup será aplicado exclusivamente à ficha correspondente
      if (activeSheetId !== backup.sheetId) {
        await openSheetById(backup.sheetId);
      }

      if (activeSheetId !== backup.sheetId) {
        showFeedback(
          backupFeedbackEl,
          'Não foi possível abrir a ficha correspondente para aplicar o backup. O backup foi preservado.',
          'error'
        );
        return;
      }

      // Aplicação idempotente: reseta a UI antes de aplicar o snapshot completo do backup
      isLoadingRemoteSheet = true;
      try {
        bridge.resetSheetUI();
        bridge.applyData(backup.data);
        bridge.saveLocalOnly();
      } finally {
        isLoadingRemoteSheet = false;
      }

      // Marca como pendente e sincroniza com a nuvem antes de apagar o backup
      pendingSync = true;
      const synced = await syncActiveSheetToCloud();

      if (!synced) {
        showFeedback(
          backupFeedbackEl,
          'As alterações foram restauradas na ficha, mas não foi possível sincronizar com a nuvem agora. O backup foi preservado.',
          'error'
        );
        return;
      }

      // Somente após confirmação de sincronização bem-sucedida, tenta remover a chave exata do backup e confirma a remoção
      const clearRes = clearUnsyncedBackup(currentUser.id, backup.sheetId, backup.storageKey);
      if (!clearRes.ok) {
        showFeedback(
          backupFeedbackEl,
          'Os dados foram sincronizados com a nuvem, mas não foi possível remover o backup local. O backup ainda permanece salvo neste navegador.',
          'error'
        );
        return;
      }

      showFeedback(backupFeedbackEl, 'Alterações recuperadas e sincronizadas com sucesso!', 'success');

      setTimeout(() => {
        if (!currentUser) return;
        const remaining = getValidBackupsForUser(currentUser.id);
        if (remaining.length > 0) {
          openBackupModal(remaining[0]);
        } else {
          closeBackupModal();
        }
      }, 900);
    } catch (err) {
      console.warn('Falha ao recuperar backup:', err);
      showFeedback(
        backupFeedbackEl,
        'Ocorreu um erro ao recuperar o backup. Seus dados existentes e o backup foram preservados.',
        'error'
      );
    } finally {
      isProcessingBackup = false;
      setBackupControlsDisabled(false);
    }
  }

  function handleDiscardBackup() {
    if (!currentUser || !activeRecoveryBackup || isProcessingBackup) return;
    const backup = activeRecoveryBackup;

    if (backup.userId !== currentUser.id) return;

    const confirmed = confirm(
      `Tem certeza que deseja descartar o backup da ficha "${backup.name}"?\n\nAs alterações não sincronizadas desta sessão anterior serão perdidas permanentemente.`
    );
    if (!confirmed) return;

    const clearRes = clearUnsyncedBackup(currentUser.id, backup.sheetId, backup.storageKey);
    if (!clearRes.ok) {
      showFeedback(
        backupFeedbackEl,
        clearRes.message || 'Não foi possível descartar o backup local. Tente novamente.',
        'error'
      );
      return;
    }

    showFeedback(backupFeedbackEl, 'Backup descartado com sucesso.', 'success');
    const remaining = getValidBackupsForUser(currentUser.id);
    if (remaining.length > 0) {
      openBackupModal(remaining[0]);
    } else {
      closeBackupModal();
    }
  }

  if (btnRecoverBackup) btnRecoverBackup.addEventListener('click', handleRecoverBackup);
  if (btnDiscardBackup) btnDiscardBackup.addEventListener('click', handleDiscardBackup);
  if (btnCloseBackupModal) {
    btnCloseBackupModal.addEventListener('click', () => {
      if (!isProcessingBackup) closeBackupModal();
    });
  }

  function updateAuthUI() {
    const isLoggedIn = Boolean(currentUser);
    const labelName = currentDisplayName || 'Jogador';
    if (btnAuth) {
      btnAuth.textContent = isLoggedIn ? `Conta: ${labelName}` : 'Entrar';
      btnAuth.title = isLoggedIn ? `Bem-vindo, ${labelName}! Clique para gerenciar sua conta` : 'Entrar ou criar conta';
    }
    if (btnSheets) {
      btnSheets.hidden = !isLoggedIn;
    }
    if (accountDisplayNameEl) {
      accountDisplayNameEl.textContent = isLoggedIn ? `Bem-vindo, ${labelName}!` : '';
    }
  }

  // ---------- Modais e Eventos de UI ----------
  function openAccountModal() {
    if (!currentUser) {
      window.location.href = 'login/';
      return;
    }
    showFeedback(accountFeedback, '');
    if (logoutSyncWarningEl) logoutSyncWarningEl.hidden = true;
    if (authModal) authModal.hidden = false;
  }

  function closeAuthModal() {
    if (logoutSyncWarningEl) logoutSyncWarningEl.hidden = true;
    if (authModal) authModal.hidden = true;
  }

  async function openSheetsModal() {
    if (!currentUser || !sheetsModal) return;
    showFeedback(sheetsFeedback, '');
    sheetsModal.hidden = false;
    renderSheetsList();
    try {
      await fetchUserSheets();
      renderSheetsList();
    } catch {
      showFeedback(sheetsFeedback, 'Não foi possível atualizar a lista de fichas.', 'error');
    }
  }

  function closeSheetsModal() {
    if (sheetsModal) sheetsModal.hidden = true;
  }

  if (btnAuth) btnAuth.addEventListener('click', openAccountModal);
  if (btnCloseAuthModal) btnCloseAuthModal.addEventListener('click', closeAuthModal);
  if (authModal) {
    authModal.addEventListener('click', (e) => {
      if (e.target === authModal) closeAuthModal();
    });
  }

  if (btnSheets) btnSheets.addEventListener('click', openSheetsModal);
  if (btnCloseSheetsModal) btnCloseSheetsModal.addEventListener('click', closeSheetsModal);
  if (sheetsModal) {
    sheetsModal.addEventListener('click', (e) => {
      if (e.target === sheetsModal) closeSheetsModal();
    });
  }

  if (btnCreateSheet) btnCreateSheet.addEventListener('click', handleCreateNewSheet);
  if (btnDuplicateSheet) btnDuplicateSheet.addEventListener('click', handleDuplicateCurrentSheet);

  // Atualizar senha (usuário logado)
  if (updatePasswordForm) {
    const updatePassSubmitBtn = updatePasswordForm.querySelector('button[type="submit"]');
    updatePasswordForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const newPasswordInput = document.getElementById('auth-new-password');
      const newPassword = newPasswordInput ? newPasswordInput.value : '';

      if (newPassword.length < 6) {
        showFeedback(accountFeedback, 'A nova senha deve ter pelo menos 6 caracteres.', 'error');
        if (newPasswordInput) newPasswordInput.focus();
        return;
      }

      if (updatePassSubmitBtn) updatePassSubmitBtn.disabled = true;
      showFeedback(accountFeedback, 'Atualizando senha...', 'info');

      try {
        const { error } = await sb.auth.updateUser({ password: newPassword });
        if (error) {
          const msg = !navigator.onLine
            ? 'Sem conexão com a internet. Verifique sua rede e tente novamente.'
            : (error.message || 'Não foi possível atualizar a senha.');
          showFeedback(accountFeedback, msg, 'error');
          return;
        }
        updatePasswordForm.reset();
        showFeedback(accountFeedback, 'Senha atualizada com sucesso!', 'success');
      } catch (err) {
        const msg = !navigator.onLine
          ? 'Sem conexão com a internet. Verifique sua rede e tente novamente.'
          : ((err && err.message) || 'Erro inesperado ao atualizar a senha.');
        showFeedback(accountFeedback, msg, 'error');
      } finally {
        if (updatePassSubmitBtn) updatePassSubmitBtn.disabled = false;
      }
    });
  }

  // Logout com proteção de alterações pendentes
  function setLogoutControlsDisabled(disabled) {
    if (btnLogout) btnLogout.disabled = disabled;
    if (btnLogoutRetry) btnLogoutRetry.disabled = disabled;
    if (btnLogoutForce) btnLogoutForce.disabled = disabled;
  }

  async function performSignOut({ preserveUnsynced = false } = {}) {
    const signingOutUserId = currentUser ? currentUser.id : null;
    const signingOutSheetId = activeSheetId;

    if (preserveUnsynced && signingOutUserId && signingOutSheetId) {
      bridge.saveLocalOnly();
      const backupRes = saveUnsyncedBackup(signingOutUserId, signingOutSheetId);
      if (!backupRes.ok) {
        const forceWithoutBackup = confirm(
          `${backupRes.message}\n\nSe você sair agora, as alterações não sincronizadas poderão ser perdidas. Deseja sair mesmo sem backup local?`
        );
        if (!forceWithoutBackup) {
          showFeedback(accountFeedback, `${backupRes.message} Você continua conectado.`, 'error');
          return false;
        }
      }
    }

    let signedOut = false;
    try {
      const { error } = await sb.auth.signOut();
      if (error) {
        const localRes = await sb.auth.signOut({ scope: 'local' });
        if (!localRes.error) signedOut = true;
      } else {
        signedOut = true;
      }
    } catch (err) {
      console.warn('Erro ao encerrar sessão remotamente, aplicando signOut local:', err);
      try {
        const localRes = await sb.auth.signOut({ scope: 'local' });
        if (!localRes.error) signedOut = true;
      } catch (localErr) {
        console.warn('Falha ao encerrar sessão local:', localErr);
      }
    }

    if (!signedOut) {
      showFeedback(
        accountFeedback,
        'Não foi possível encerrar a sessão agora. Você continua conectado.',
        'error'
      );
      return false;
    }

    // Só limpa o cache ativo e a tela DEPOIS de o logout ser confirmado
    if (currentUser) {
      handleSignedOut();
    }
    closeAuthModal();
    return true;
  }

  async function attemptLogoutWithSync() {
    if (!currentUser) return;
    setLogoutControlsDisabled(true);
    if (logoutSyncWarningEl) logoutSyncWarningEl.hidden = true;

    try {
      if (hasPendingChanges()) {
        showFeedback(accountFeedback, 'Sincronizando alterações pendentes...', 'info');
        const synced = await flushPendingSave();
        if (!synced) {
          showFeedback(accountFeedback, '');
          if (logoutSyncWarningEl) logoutSyncWarningEl.hidden = false;
          return;
        }
      }

      showFeedback(accountFeedback, 'Encerrando sessão...', 'info');
      await performSignOut({ preserveUnsynced: false });
    } finally {
      setLogoutControlsDisabled(false);
    }
  }

  if (btnLogout) {
    btnLogout.addEventListener('click', attemptLogoutWithSync);
  }

  if (btnLogoutRetry) {
    btnLogoutRetry.addEventListener('click', attemptLogoutWithSync);
  }

  if (btnLogoutForce) {
    btnLogoutForce.addEventListener('click', async () => {
      if (!currentUser) return;
      const confirmed = confirm(
        'Suas alterações recentes ainda não foram sincronizadas com a nuvem e podem não estar disponíveis em outros dispositivos.\n\nUma cópia local será preservada apenas para esta conta neste navegador. Deseja sair mesmo assim?'
      );
      if (!confirmed) return;

      setLogoutControlsDisabled(true);
      showFeedback(accountFeedback, 'Encerrando sessão...', 'info');
      try {
        await performSignOut({ preserveUnsynced: true });
      } finally {
        setLogoutControlsDisabled(false);
      }
    });
  }

  // ---------- Exclusão Permanente de Conta (via Edge Function segura) ----------
  function updateDeleteSubmitState() {
    if (!btnConfirmDeleteAccount || !deleteConfirmWordEl || !deletePasswordEl) return;
    const wordOk = deleteConfirmWordEl.value.trim() === 'EXCLUIR';
    const passOk = deletePasswordEl.value.length > 0;
    btnConfirmDeleteAccount.disabled = isDeletingAccount || !wordOk || !passOk;
  }

  function openDeleteAccountModal() {
    if (!currentUser || !deleteAccountModal) return;
    closeAuthModal();
    if (deleteAccountForm) deleteAccountForm.reset();
    showFeedback(deleteAccountFeedbackEl, '');
    isDeletingAccount = false;
    updateDeleteSubmitState();
    deleteAccountModal.hidden = false;
    if (deleteConfirmWordEl) deleteConfirmWordEl.focus();
  }

  function closeDeleteAccountModal() {
    if (isDeletingAccount) return;
    if (deleteAccountForm) deleteAccountForm.reset();
    showFeedback(deleteAccountFeedbackEl, '');
    updateDeleteSubmitState();
    if (deleteAccountModal) deleteAccountModal.hidden = true;
  }

  function clearAllLocalDataForDeletedAccount(userId) {
    if (!userId) return;
    try {
      // Remove apenas cache da sessão logada, preferência de ficha ativa e backups desta conta
      localStorage.removeItem(CLOUD_SESSION_CACHE_KEY);
      localStorage.removeItem(`${ACTIVE_SHEET_PREFIX}${userId}`);

      const prefix = `${UNSYNCED_BACKUP_PREFIX}${userId}_`;
      const legacyKey = `${UNSYNCED_BACKUP_PREFIX}${userId}`;
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (key.startsWith(prefix) || key === legacyKey) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((key) => localStorage.removeItem(key));

      // Remove apenas este userId da lista de migração
      const migrated = getMigratedUsers().filter((id) => id !== userId);
      localStorage.setItem(MIGRATED_USERS_KEY, JSON.stringify(migrated));
    } catch (err) {
      console.warn('Erro ao limpar caches locais da conta excluída:', err);
    }
    // Importante: nunca apaga bridge.STORAGE_KEY (ficha local de visitante) nem chaves de outras contas
  }

  function mapDeleteAccountError(code, fallbackMessage) {
    switch (code) {
      case 'INVALID_PASSWORD':
        return 'Senha atual incorreta.';
      case 'REAUTH_FAILED':
      case 'UNAUTHORIZED':
        return 'Falha na reautenticação. Verifique sua senha ou faça login novamente.';
      case 'DELETE_DATA_FAILED':
      case 'DELETE_SHEETS_FAILED':
        return 'Não foi possível excluir os dados da sua conta no banco. Sua conta continua ativa.';
      case 'DELETE_PROFILE_FAILED':
      case 'DELETE_ACCOUNT_FAILED':
        return fallbackMessage || 'Não foi possível concluir a exclusão da conta. Tente novamente.';
      case 'DELETE_DATA_CLEANUP_FAILED':
        return 'A conta foi removida da autenticação, mas houve falha ao confirmar a limpeza final dos dados.';
      case 'INVALID_CONFIRMATION':
        return 'Digite exatamente EXCLUIR para confirmar.';
      case 'PASSWORD_REQUIRED':
        return 'Informe sua senha atual.';
      default:
        return fallbackMessage || 'Não foi possível excluir a conta. Tente novamente.';
    }
  }

  if (btnOpenDeleteAccount) {
    btnOpenDeleteAccount.addEventListener('click', openDeleteAccountModal);
  }
  if (btnCloseDeleteAccountModal) {
    btnCloseDeleteAccountModal.addEventListener('click', closeDeleteAccountModal);
  }
  if (btnCancelDeleteAccount) {
    btnCancelDeleteAccount.addEventListener('click', closeDeleteAccountModal);
  }
  if (deleteAccountModal) {
    deleteAccountModal.addEventListener('click', (e) => {
      if (e.target === deleteAccountModal) closeDeleteAccountModal();
    });
  }
  if (deleteConfirmWordEl) {
    deleteConfirmWordEl.addEventListener('input', updateDeleteSubmitState);
  }
  if (deletePasswordEl) {
    deletePasswordEl.addEventListener('input', updateDeleteSubmitState);
  }

  if (deleteAccountForm) {
    deleteAccountForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentUser || isDeletingAccount) return;

      const confirmWord = (deleteConfirmWordEl?.value || '').trim();
      const password = deletePasswordEl?.value || '';

      if (confirmWord !== 'EXCLUIR' || !password) {
        updateDeleteSubmitState();
        return;
      }

      if (!navigator.onLine) {
        showFeedback(
          deleteAccountFeedbackEl,
          'Sem conexão com a internet. Conecte-se para excluir sua conta.',
          'error'
        );
        return;
      }

      isDeletingAccount = true;
      updateDeleteSubmitState();
      if (btnCancelDeleteAccount) btnCancelDeleteAccount.disabled = true;
      if (btnCloseDeleteAccountModal) btnCloseDeleteAccountModal.disabled = true;
      showFeedback(deleteAccountFeedbackEl, 'Preparando exclusão e validando senha...', 'info');

      // Cancela temporizador de autosave e bloqueia novas sincronizações durante a exclusão
      const hadTimer = saveTimer !== null;
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      const hadPendingSync = pendingSync || hadTimer;
      pendingSync = false;

      // Se houver uma sincronização já em andamento, aguarda sua conclusão para evitar concorrência com a exclusão
      if (inFlightSyncPromise) {
        try {
          await inFlightSyncPromise;
        } catch {
          // Ignora erro da sincronização antiga pois a conta será excluída
        }
      }

      const deletedUserId = currentUser.id;
      let deletedSuccess = false;

      try {
        showFeedback(deleteAccountFeedbackEl, 'Validando senha e excluindo conta permanentemente...', 'info');
        const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
        const accessToken = sessionData && sessionData.session ? sessionData.session.access_token : '';
        if (sessionErr || !accessToken) {
          showFeedback(
            deleteAccountFeedbackEl,
            'Sua sessão expirou. Faça login novamente antes de excluir a conta.',
            'error'
          );
          return;
        }

        const response = await fetch(`${supaConfig.SUPABASE_URL}/functions/v1/delete-account`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
            apikey: supaConfig.SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({
            confirmation: confirmWord,
            password,
          }),
        });

        let result = {};
        try {
          result = await response.json();
        } catch {
          result = {};
        }

        if (!response.ok || !result.deleted) {
          showFeedback(
            deleteAccountFeedbackEl,
            mapDeleteAccountError(result.code, result.error),
            'error'
          );
          return;
        }

        deletedSuccess = true;
        // Somente após confirmação da exclusão no servidor: limpa dados locais da conta, encerra sessão e redireciona
        clearAllLocalDataForDeletedAccount(deletedUserId);
        try {
          await sb.auth.signOut({ scope: 'local' });
        } catch {
          // Sessão remota já foi removida junto ao usuário no Supabase Auth
        }

        if (currentUser) {
          handleSignedOut();
        }

        showFeedback(
          deleteAccountFeedbackEl,
          'Sua conta e todas as suas fichas na nuvem foram excluídas permanentemente. Redirecionando...',
          'success'
        );

        setTimeout(() => {
          window.location.href = 'login/';
        }, 1200);
      } catch (err) {
        console.warn('Erro de conexão ao excluir conta:', err);
        showFeedback(
          deleteAccountFeedbackEl,
          'Falha de conexão ao tentar excluir a conta. Nenhum dado local foi removido.',
          'error'
        );
      } finally {
        if (!deletedSuccess) {
          isDeletingAccount = false;
          if (hadPendingSync) pendingSync = true;
          if (btnCancelDeleteAccount) btnCancelDeleteAccount.disabled = false;
          if (btnCloseDeleteAccountModal) btnCloseDeleteAccountModal.disabled = false;
          updateDeleteSubmitState();
        }
      }
    });
  }

  // Conecta o autosave da ficha à sincronização na nuvem
  bridge.setCloudSaveListener(() => {
    scheduleCloudSave();
  });

  if (typeof bridge.setAppearanceSyncListener === 'function') {
    bridge.setAppearanceSyncListener(syncAppearanceToAccount);
  }

  // Flush ao ocultar aba / reconectar internet
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && !isDeletingAccount) {
      flushPendingSave();
    }
  });

  window.addEventListener('online', () => {
    if (pendingSync && currentUser && activeSheetId && !isDeletingAccount) {
      syncActiveSheetToCloud();
    }
  });

  // Escuta mudanças de sessão do Supabase Auth
  sb.auth.onAuthStateChange((event, session) => {
    if (session && session.user) {
      if (!currentUser || currentUser.id !== session.user.id) {
        handleSignedIn(session.user);
      }
    } else if (currentUser) {
      handleSignedOut();
    }
  });

  // Verifica sessão inicial ao abrir a página
  sb.auth.getSession().then(({ data }) => {
    if (data && data.session && data.session.user) {
      handleSignedIn(data.session.user);
    } else {
      updateAuthUI();
    }
  }).catch(() => {
    updateAuthUI();
  });
})();
