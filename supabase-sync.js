(() => {
  const SUPABASE_URL = 'https://jatcvjbuuwjceemhfmfg.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_wsGhYk3WPRtbAho9LhaggQ_h9f4tCk4';
  const MIGRATED_USERS_KEY = 'ficha_2d6_migrated_users';
  const ACTIVE_SHEET_PREFIX = 'ficha_2d6_active_sheet_';
  const AUTOSAVE_DELAY_MS = 1000;

  const bridge = window.Ficha2d6Bridge;
  if (!bridge) return;

  // Elementos da toolbar
  const btnAuth = document.getElementById('btn-auth');
  const btnSheets = document.getElementById('btn-sheets');
  const syncStatusEl = document.getElementById('sync-status');

  // Elementos do modal de autenticação
  const authModal = document.getElementById('auth-modal');
  const btnCloseAuthModal = document.getElementById('btn-close-auth-modal');
  const authLoggedOutView = document.getElementById('auth-logged-out-view');
  const authLoggedInView = document.getElementById('auth-logged-in-view');
  const authFeedback = document.getElementById('auth-feedback');
  const accountFeedback = document.getElementById('account-feedback');
  const accountEmailEl = document.getElementById('account-email');
  const loginForm = document.getElementById('auth-login-form');
  const signupForm = document.getElementById('auth-signup-form');
  const resetForm = document.getElementById('auth-reset-form');
  const updatePasswordForm = document.getElementById('auth-update-password-form');
  const btnLogout = document.getElementById('btn-logout');

  // Elementos do modal de fichas
  const sheetsModal = document.getElementById('sheets-modal');
  const btnCloseSheetsModal = document.getElementById('btn-close-sheets-modal');
  const btnCreateSheet = document.getElementById('btn-create-sheet');
  const btnDuplicateSheet = document.getElementById('btn-duplicate-sheet');
  const sheetsFeedback = document.getElementById('sheets-feedback');
  const sheetsListEl = document.getElementById('sheets-list');

  // Se o SDK CDN não carregou (ex.: usuário sem internet), mantém modo 100% local
  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    if (btnAuth) btnAuth.hidden = true;
    return;
  }

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

  // Estado de sessão e sincronização
  let currentUser = null;
  let activeSheetId = null;
  let sheetsCache = [];
  let saveTimer = null;
  let pendingSync = false;
  let isSyncing = false;
  let isLoadingRemoteSheet = false;

  function getRedirectUrl() {
    return `${window.location.origin}${window.location.pathname}`;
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

  // ---------- Garante profile do usuário (fallback ao trigger) ----------
  async function ensureProfile(user) {
    if (!user) return;
    const displayName =
      (user.user_metadata && user.user_metadata.display_name) ||
      (user.email ? user.email.split('@')[0] : 'Jogador');
    await sb
      .from('profiles')
      .upsert({ id: user.id, display_name: displayName }, { onConflict: 'id', ignoreDuplicates: true });
  }

  // ---------- Sincronização com Supabase ----------
  async function syncActiveSheetToCloud() {
    if (!currentUser || !activeSheetId || isLoadingRemoteSheet) return;
    if (isSyncing) {
      pendingSync = true;
      return;
    }

    isSyncing = true;
    pendingSync = false;
    setSyncStatus('Salvando...', 'saving');

    try {
      const payload = bridge.collectData();
      const name = bridge.getSheetName();

      const { data, error } = await sb
        .from('sheets')
        .update({ name, data: payload })
        .eq('id', activeSheetId)
        .eq('user_id', currentUser.id)
        .select('id, name, updated_at')
        .single();

      if (error) throw error;

      // Atualiza nome/data no cache local da lista de fichas
      sheetsCache = sheetsCache.map((s) =>
        s.id === data.id ? { ...s, name: data.name, updated_at: data.updated_at } : s
      );
      if (!sheetsModal.hidden) renderSheetsList();

      setSyncStatus('Salvo na nuvem', 'saved');
    } catch (err) {
      console.warn('Falha ao sincronizar com Supabase:', err);
      pendingSync = true;
      setSyncStatus(navigator.onLine ? 'Erro ao salvar' : 'Offline (salvo local)', 'error');
    } finally {
      isSyncing = false;
      if (pendingSync && navigator.onLine) {
        scheduleCloudSave();
      }
    }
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

  async function flushPendingSave() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (pendingSync && currentUser && activeSheetId) {
      await syncActiveSheetToCloud();
    }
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
    currentUser = user;
    updateAuthUI();

    try {
      setSyncStatus('Conectando...', 'saving');
      await ensureProfile(user);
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
    currentUser = null;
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
    if (btnAuth) {
      btnAuth.textContent = isLoggedIn ? 'Conta' : 'Entrar';
    }
    if (btnSheets) {
      btnSheets.hidden = !isLoggedIn;
    }
    if (authLoggedOutView) authLoggedOutView.hidden = isLoggedIn;
    if (authLoggedInView) authLoggedInView.hidden = !isLoggedIn;
    if (accountEmailEl && currentUser) {
      accountEmailEl.textContent = currentUser.email || '';
    }
  }

  // ---------- Modais e Eventos de UI ----------
  function openAuthModal(tab = 'login') {
    showFeedback(authFeedback, '');
    showFeedback(accountFeedback, '');
    if (!currentUser) switchAuthTab(tab);
    if (authModal) authModal.hidden = false;
  }

  function closeAuthModal() {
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

  function switchAuthTab(tabName) {
    document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.authTab === tabName);
    });
    if (loginForm) loginForm.hidden = tabName !== 'login';
    if (signupForm) signupForm.hidden = tabName !== 'signup';
    if (resetForm) resetForm.hidden = tabName !== 'reset';
    showFeedback(authFeedback, '');
  }

  document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchAuthTab(btn.dataset.authTab));
  });

  if (btnAuth) btnAuth.addEventListener('click', () => openAuthModal('login'));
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

  // Login
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('auth-login-email').value.trim();
      const password = document.getElementById('auth-login-password').value;
      showFeedback(authFeedback, 'Entrando...', 'info');
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        showFeedback(authFeedback, 'E-mail ou senha inválidos.', 'error');
        return;
      }
      loginForm.reset();
      closeAuthModal();
    });
  }

  // Cadastro
  if (signupForm) {
    signupForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const displayName = document.getElementById('auth-signup-name').value.trim();
      const email = document.getElementById('auth-signup-email').value.trim();
      const password = document.getElementById('auth-signup-password').value;
      showFeedback(authFeedback, 'Criando conta...', 'info');
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: getRedirectUrl(),
          data: displayName ? { display_name: displayName } : {},
        },
      });
      if (error) {
        showFeedback(authFeedback, error.message || 'Não foi possível criar a conta.', 'error');
        return;
      }
      signupForm.reset();
      if (data.session) {
        closeAuthModal();
      } else {
        showFeedback(
          authFeedback,
          'Conta criada! Verifique seu e-mail para confirmar o cadastro antes de entrar.',
          'success'
        );
      }
    });
  }

  // Recuperação de senha
  if (resetForm) {
    resetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('auth-reset-email').value.trim();
      showFeedback(authFeedback, 'Enviando link...', 'info');
      const { error } = await sb.auth.resetPasswordForEmail(email, {
        redirectTo: getRedirectUrl(),
      });
      if (error) {
        showFeedback(authFeedback, error.message || 'Não foi possível enviar o e-mail.', 'error');
        return;
      }
      resetForm.reset();
      showFeedback(
        authFeedback,
        'Link de recuperação enviado! Confira sua caixa de entrada e spam.',
        'success'
      );
    });
  }

  // Atualizar senha (logado ou pós-recuperação)
  if (updatePasswordForm) {
    updatePasswordForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const newPassword = document.getElementById('auth-new-password').value;
      showFeedback(accountFeedback, 'Atualizando senha...', 'info');
      const { error } = await sb.auth.updateUser({ password: newPassword });
      if (error) {
        showFeedback(accountFeedback, error.message || 'Não foi possível atualizar a senha.', 'error');
        return;
      }
      updatePasswordForm.reset();
      showFeedback(accountFeedback, 'Senha atualizada com sucesso!', 'success');
    });
  }

  // Logout
  if (btnLogout) {
    btnLogout.addEventListener('click', async () => {
      await flushPendingSave();
      await sb.auth.signOut();
      closeAuthModal();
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
    if (event === 'PASSWORD_RECOVERY') {
      if (session && session.user) {
        currentUser = session.user;
        updateAuthUI();
        openAuthModal();
        showFeedback(accountFeedback, 'Defina sua nova senha abaixo.', 'info');
      }
      return;
    }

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
  });
})();
