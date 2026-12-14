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

        if (!email) {
          showFeedback('Informe seu e-mail.', 'error');
          document.getElementById('login-email').focus();
          return;
        }
        if (!password) {
          showFeedback('Informe sua senha.', 'error');
          document.getElementById('login-password').focus();
          return;
        }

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
          showFeedback('Informe seu nome ou apelido.', 'error');
          document.getElementById('signup-name').focus();
          return;
        }

        if (!email) {
          showFeedback('Informe um e-mail válido.', 'error');
          document.getElementById('signup-email').focus();
          return;
        }

        if (password.length < 6) {
          showFeedback('A senha deve ter pelo menos 6 caracteres.', 'error');
          document.getElementById('signup-password').focus();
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
            'Conta criada! Se o login não iniciou automaticamente, desative "Confirm email" no painel do Supabase (Authentication → Providers → Email) e faça login.',
            'info'
          );
        }
      });
    }
  }
})();
