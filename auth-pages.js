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

  function formatAuthError(err, fallbackMsg) {
    if (!navigator.onLine) {
      return 'Sem conexão com a internet. Verifique sua rede e tente novamente.';
    }
    const msg = String((err && err.message) || '').toLowerCase();
    if (msg.includes('failed to fetch') || msg.includes('network') || msg.includes('fetch')) {
      return 'Falha de conexão com o servidor. Verifique sua internet e tente novamente.';
    }
    if (msg.includes('invalid login credentials')) {
      return 'E-mail ou senha inválidos.';
    }
    if (msg.includes('user already registered') || msg.includes('already been registered')) {
      return 'Este e-mail já está cadastrado. Tente entrar na sua conta.';
    }
    if (msg.includes('password should be at least')) {
      return 'A senha deve ter pelo menos 6 caracteres.';
    }
    if (msg.includes('invalid email') || msg.includes('unable to validate email')) {
      return 'Informe um endereço de e-mail em formato válido.';
    }
    if (err && err.status === 429) {
      return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
    }
    return (err && err.message) || fallbackMsg;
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
    }).catch(() => {
      // Ignora erro silencioso de verificação inicial de sessão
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

        let redirected = false;
        if (submitBtn) submitBtn.disabled = true;
        showFeedback('Entrando...', 'info');

        try {
          const { error } = await sb.auth.signInWithPassword({ email, password });
          if (error) {
            showFeedback(formatAuthError(error, 'E-mail ou senha inválidos.'), 'error');
            return;
          }

          redirected = true;
          window.location.href = '../';
        } catch (err) {
          showFeedback(
            formatAuthError(err, 'Erro inesperado ao tentar entrar. Tente novamente.'),
            'error'
          );
        } finally {
          if (!redirected && submitBtn) {
            submitBtn.disabled = false;
          }
        }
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
    }).catch(() => {
      // Ignora erro silencioso de verificação inicial de sessão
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

        let redirected = false;
        if (submitBtn) submitBtn.disabled = true;
        showFeedback('Criando conta...', 'info');

        try {
          const { data, error } = await sb.auth.signUp({
            email,
            password,
            options: {
              data: { display_name: name },
            },
          });

          if (error) {
            showFeedback(formatAuthError(error, 'Não foi possível criar a conta.'), 'error');
            return;
          }

          form.reset();
          if (data && data.session) {
            redirected = true;
            window.location.href = '../';
          } else {
            showFeedback(
              'Conta criada! Se o login não iniciou automaticamente, desative "Confirm email" no painel do Supabase (Authentication → Providers → Email) e faça login.',
              'info'
            );
          }
        } catch (err) {
          showFeedback(
            formatAuthError(err, 'Erro inesperado ao criar a conta. Tente novamente.'),
            'error'
          );
        } finally {
          if (!redirected && submitBtn) {
            submitBtn.disabled = false;
          }
        }
      });
    }
  }
})();
