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

  function saveUnsyncedBackup(userId, sheetId) {
    if (!userId || !sheetId) return;
    try {
      const backup = {
        sheetId,
        name: bridge.getSheetName(),
        data: bridge.collectData(),
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(`${UNSYNCED_BACKUP_PREFIX}${userId}`, JSON.stringify(backup));
    } catch (err) {
      console.warn('Não foi possível preservar backup local pendente:', err);
    }
  }

  function clearUnsyncedBackup(userId, sheetId) {
    if (!userId) return;
    try {
      const key = `${UNSYNCED_BACKUP_PREFIX}${userId}`;
      const raw = localStorage.getItem(key);
      if (!raw) return;
      if (!sheetId) {
        localStorage.removeItem(key);
        return;
      }
      const parsed = JSON.parse(raw);
      if (parsed && parsed.sheetId === sheetId) {
        localStorage.removeItem(key);
      }
    } catch {
      // Ignora erro de leitura/limpeza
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

  // ---------- Sincronização com Supabase ----------
  async function syncActiveSheetToCloud() {
    if (!currentUser || !activeSheetId || isLoadingRemoteSheet) return true;

    if (inFlightSyncPromise) {
      await inFlightSyncPromise;
      if (!pendingSync) return true;
    }

    const runSync = async () => {
      isSyncing = true;
      let syncRevisionDirty = false;
      const targetUserId = currentUser.id;
      const targetSheetId = activeSheetId;

      setSyncStatus('Salvando...', 'saving');

      try {
        const payload = bridge.collectData();
        const name = bridge.getSheetName();
        // Marca pendência como em envio; se houver nova edição durante o await,
        // scheduleCloudSave() voltará pendingSync para true.
        pendingSync = false;

        const { data, error } = await sb
          .from('sheets')
          .update({ name, data: payload })
          .eq('id', targetSheetId)
          .eq('user_id', targetUserId)
          .select('id, name, updated_at')
          .single();

        if (error) throw error;

        // Atualiza nome/data no cache local da lista de fichas
        sheetsCache = sheetsCache.map((s) =>
          s.id === data.id ? { ...s, name: data.name, updated_at: data.updated_at } : s
        );
        if (!sheetsModal.hidden) renderSheetsList();

        clearUnsyncedBackup(targetUserId, targetSheetId);

        syncRevisionDirty = pendingSync;
        if (!syncRevisionDirty) {
          setSyncStatus('Salvo na nuvem', 'saved');
        }
        return !syncRevisionDirty;
      } catch (err) {
        console.warn('Falha ao sincronizar com Supabase:', err);
        pendingSync = true;
        setSyncStatus(navigator.onLine ? 'Erro ao salvar' : 'Offline (salvo local)', 'error');
        return false;
      } finally {
        isSyncing = false;
        inFlightSyncPromise = null;
      }
    };

    inFlightSyncPromise = runSync();
    const ok = await inFlightSyncPromise;

    // Se novas edições chegaram durante o request anterior, sincroniza novamente para confirmar
    if (ok && pendingSync && currentUser && activeSheetId) {
      return syncActiveSheetToCloud();
    }

    return ok && !pendingSync;
  }

  function scheduleCloudSave() {
    if (!currentUser || !activeSheetId || isLoadingRemoteSheet) return;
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
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      pendingSync = true;
    }
    if (inFlightSyncPromise) {
      const inFlightOk = await inFlightSyncPromise;
      if (!inFlightOk) return false;
    }
    if (pendingSync && currentUser && activeSheetId) {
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
    if (!currentUser || !sheetId) return;
    await flushPendingSave();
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
    } catch (err) {
      console.warn('Erro ao abrir ficha:', err);
      setSyncStatus('Erro ao carregar', 'error');
      showFeedback(sheetsFeedback, 'Não foi possível abrir a ficha selecionada.', 'error');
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
    await flushPendingSave();
    showFeedback(sheetsFeedback, '');
    try {
      bridge.resetSheetUI();
      const emptyData = bridge.collectData();
      const created = await createSheetInCloud('Nova Ficha', emptyData);
      if (created) {
        activeSheetId = created.id;
        saveActiveSheetPreference(currentUser.id, created.id);
        bridge.saveLocalOnly();
        setSyncStatus('Salvo na nuvem', 'saved');
        renderSheetsList();
        closeSheetsModal();
      }
    } catch (err) {
      console.warn('Erro ao criar ficha:', err);
      showFeedback(sheetsFeedback, 'Não foi possível criar uma nova ficha.', 'error');
    }
  }

  async function handleDuplicateCurrentSheet() {
    if (!currentUser) return;
    await flushPendingSave();
    showFeedback(sheetsFeedback, '');
    try {
      const currentData = bridge.collectData();
      const copyName = `${bridge.getSheetName()} (Cópia)`;
      if (currentData.fields) {
        currentData.fields.nome = copyName;
      }
      const created = await createSheetInCloud(copyName, currentData);
      if (created) {
        await openSheetById(created.id);
        renderSheetsList();
        showFeedback(sheetsFeedback, 'Ficha duplicada com sucesso!', 'success');
      }
    } catch (err) {
      console.warn('Erro ao duplicar ficha:', err);
      showFeedback(sheetsFeedback, 'Não foi possível duplicar a ficha.', 'error');
    }
  }

  async function handleRenameSheet(sheet) {
    if (!currentUser) return;
    const nextName = prompt('Novo nome da ficha:', sheet.name || 'Nova Ficha');
    if (nextName === null) return;
    const trimmed = nextName.trim();
    if (!trimmed) return;

    try {
      const { error } = await sb
        .from('sheets')
        .update({ name: trimmed })
        .eq('id', sheet.id)
        .eq('user_id', currentUser.id);

      if (error) throw error;

      sheetsCache = sheetsCache.map((s) => (s.id === sheet.id ? { ...s, name: trimmed } : s));
      if (sheet.id === activeSheetId) {
        const nomeInput = document.getElementById('nome');
        if (nomeInput) {
          nomeInput.value = trimmed;
          bridge.saveLocalOnly();
        }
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

    try {
      const { error } = await sb
        .from('sheets')
        .delete()
        .eq('id', sheet.id)
        .eq('user_id', currentUser.id);

      if (error) throw error;

      sheetsCache = sheetsCache.filter((s) => s.id !== sheet.id);

      if (sheet.id === activeSheetId) {
        activeSheetId = null;
        if (sheetsCache.length > 0) {
          await openSheetById(sheetsCache[0].id);
        } else {
          bridge.resetSheetUI();
          const created = await createSheetInCloud('Nova Ficha', bridge.collectData());
          if (created) {
            activeSheetId = created.id;
            saveActiveSheetPreference(currentUser.id, created.id);
          }
        }
      }
      renderSheetsList();
    } catch (err) {
      console.warn('Erro ao excluir ficha:', err);
      showFeedback(sheetsFeedback, 'Não foi possível excluir a ficha.', 'error');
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
          await openSheetById(sheet.id);
          closeSheetsModal();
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

  // ---------- Ciclo de Autenticação ----------
  async function handleSignedIn(user) {
    if (!user) return;
    if (currentUser && currentUser.id === user.id) return;

    currentUser = user;
    currentDisplayName = resolveDisplayName(user);
    // Isola o cache de sessão da nuvem imediatamente para não misturar com a ficha local de visitante
    bridge.setStorageKey(CLOUD_SESSION_CACHE_KEY);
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
    bridge.resetSheetUI();
    bridge.loadLocal();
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
      // Garante cópia mais recente preservada sob chave exclusiva desta conta
      bridge.saveLocalOnly();
      saveUnsyncedBackup(signingOutUserId, signingOutSheetId);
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

  // Conecta o autosave da ficha à sincronização na nuvem
  bridge.setCloudSaveListener(() => {
    scheduleCloudSave();
  });

  // Flush ao ocultar aba / reconectar internet
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushPendingSave();
    }
  });

  window.addEventListener('online', () => {
    if (pendingSync && currentUser && activeSheetId) {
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
