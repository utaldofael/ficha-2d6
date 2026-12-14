(() => {
  const cfg = window.Ficha2d6Supabase;
  if (!cfg) return;

  cfg.applySavedTheme();

  const feedbackEl = document.getElementById('auth-page-feedback');
  const pageType = document.body.dataset.authPage || '';

  function showFeedback(message, type = 'info') {
    if (!feedbackEl) return;
    if (!message) {
      feedbackEl.hidden = true;
      feedbackEl.textContent = '';
      feedbackEl.className = 'modal-feedback';
      return;
    }
    feedbackEl.textContent = message;
    feedbackEl.className = `modal-feedback feedback-${type}`;
    feedbackEl.hidden = false;
  }

  function resolveRelativeUrl(relativePath) {
    return new URL(relativePath, window.location.href).href;
  }

  // Botões de mostrar/ocultar senha
  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.togglePassword);
      if (!target) return;
      const isHidden = target.type === 'password';
      target.type = isHidden ? 'text' : 'password';
      btn.textContent = isHidden ? 'Ocultar' : 'Mostrar';
      btn.setAttribute('aria-label', isHidden ? 'Ocultar senha' : 'Mostrar senha');
    });
  });

  const sb = cfg.createClient();
  if (!sb) {
    showFeedback('Não foi possível conectar ao serviço de autenticação. Verifique sua conexão.', 'error');
    return;
  }

  // ---------- 1. PÁGINA DE LOGIN ----------
  if (pageType === 'login') {
    const form = document.getElementById('page-login-form');
    const rememberEl = document.getElementById('login-remember');
    const submitBtn = document.getElementById('login-submit-btn');

    if (rememberEl) {
      rememberEl.checked = cfg.getPersistPreference();
    }

    sb.auth.getSession().then(({ data }) => {
      if (data && data.session && data.session.user) {
        window.location.replace('../');
      }
    });

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;

        if (rememberEl) {
          cfg.setPersistPreference(rememberEl.checked);
        }

        if (submitBtn) submitBtn.disabled = true;
        showFeedback('Entrando...', 'info');

        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) {
          if (submitBtn) submitBtn.disabled = false;
          showFeedback('E-mail ou senha inválidos.', 'error');
          return;
        }

        window.location.href = '../';
      });
    }
  }

  // ---------- 2. PÁGINA DE CADASTRO ----------
  if (pageType === 'signup') {
    const form = document.getElementById('page-signup-form');
    const submitBtn = document.getElementById('signup-submit-btn');

    sb.auth.getSession().then(({ data }) => {
      if (data && data.session && data.session.user) {
        window.location.replace('../');
      }
    });

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('signup-name').value.trim();
        const email = document.getElementById('signup-email').value.trim();
        const password = document.getElementById('signup-password').value;
        const confirmPassword = document.getElementById('signup-password-confirm').value;

        if (!name) {
          showFeedback('Informe seu nome.', 'error');
          document.getElementById('signup-name').focus();
          return;
        }

        if (password !== confirmPassword) {
          showFeedback('As senhas não coincidem. Verifique e tente novamente.', 'error');
          document.getElementById('signup-password-confirm').focus();
          return;
        }

        if (submitBtn) submitBtn.disabled = true;
        showFeedback('Criando conta...', 'info');

        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: resolveRelativeUrl('../'),
            data: { display_name: name },
          },
        });

        if (error) {
          if (submitBtn) submitBtn.disabled = false;
          showFeedback(error.message || 'Não foi possível criar a conta.', 'error');
          return;
        }

        form.reset();
        if (data && data.session) {
          window.location.href = '../';
        } else {
          if (submitBtn) submitBtn.disabled = false;
          showFeedback(
            'Conta criada! Verifique seu e-mail para confirmar o cadastro antes de entrar.',
            'success'
          );
        }
      });
    }
  }

  // ---------- 3. PÁGINA DE RECUPERAÇÃO DE SENHA ----------
  if (pageType === 'reset') {
    const form = document.getElementById('page-reset-form');
    const submitBtn = document.getElementById('reset-submit-btn');

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('reset-email').value.trim();
        if (!email) return;

        if (submitBtn) submitBtn.disabled = true;
        showFeedback('Enviando solicitação...', 'info');

        const { error } = await sb.auth.resetPasswordForEmail(email, {
          redirectTo: resolveRelativeUrl('../atualizar-senha/'),
        });

        if (submitBtn) submitBtn.disabled = false;

        if (error && error.status === 429) {
          showFeedback('Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.', 'error');
          return;
        }

        form.reset();
        // Mensagem neutra sem revelar se o e-mail existe na base
        showFeedback(
          'Se o e-mail informado estiver cadastrado, você receberá um link de recuperação em breve. Verifique também sua caixa de spam.',
          'success'
        );
      });
    }
  }

  // ---------- 4. PÁGINA DE ATUALIZAÇÃO DE SENHA ----------
  if (pageType === 'update-password') {
    const form = document.getElementById('page-update-password-form');
    const submitBtn = document.getElementById('update-password-submit-btn');
    let recoveryReady = false;

    function enableRecoveryForm(ready) {
      recoveryReady = ready;
      if (submitBtn) submitBtn.disabled = !ready;
      if (!ready) {
        showFeedback(
          'Link de recuperação inválido ou expirado. Solicite um novo link na página de recuperação de senha.',
          'error'
        );
      } else {
        showFeedback('Sessão de recuperação validada. Defina sua nova senha abaixo.', 'info');
      }
    }

    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || (session && session.user)) {
        enableRecoveryForm(true);
      }
    });

    sb.auth.getSession().then(({ data }) => {
      if (data && data.session && data.session.user) {
        enableRecoveryForm(true);
      } else {
        const hasUrlToken =
          window.location.hash.includes('access_token') ||
          window.location.hash.includes('type=recovery') ||
          window.location.search.includes('code=');
        if (!hasUrlToken) {
          enableRecoveryForm(false);
        }
      }
    });

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!recoveryReady) return;

        const newPassword = document.getElementById('update-password').value;
        const confirmPassword = document.getElementById('update-password-confirm').value;

        if (newPassword !== confirmPassword) {
          showFeedback('As senhas não coincidem. Verifique e tente novamente.', 'error');
          document.getElementById('update-password-confirm').focus();
          return;
        }

        if (submitBtn) submitBtn.disabled = true;
        showFeedback('Salvando nova senha...', 'info');

        const { error } = await sb.auth.updateUser({ password: newPassword });
        if (error) {
          if (submitBtn) submitBtn.disabled = false;
          showFeedback(error.message || 'Não foi possível atualizar a senha.', 'error');
          return;
        }

        form.reset();
        showFeedback('Senha atualizada com sucesso! Redirecionando para a ficha...', 'success');
        setTimeout(() => {
          window.location.href = '../';
        }, 1400);
      });
    }
  }
})();
