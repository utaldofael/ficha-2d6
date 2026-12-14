(() => {
  const SUPABASE_URL = 'https://jatcvjbuuwjceemhfmfg.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_wsGhYk3WPRtbAho9LhaggQ_h9f4tCk4';
  const THEME_KEY = 'ficha_2d6_theme';
  const PERSIST_PREF_KEY = 'ficha_2d6_persist_session';

  function getPersistPreference() {
    try {
      return localStorage.getItem(PERSIST_PREF_KEY) !== 'session';
    } catch {
      return true;
    }
  }

  function setPersistPreference(shouldPersist) {
    try {
      localStorage.setItem(PERSIST_PREF_KEY, shouldPersist ? 'local' : 'session');
    } catch {
      // Ignora erro de storage
    }
  }

  // Storage adaptativo: suporta "Permanecer conectado" (localStorage) ou sessão temporária (sessionStorage)
  const adaptiveStorage = {
    getItem(key) {
      try {
        const localVal = window.localStorage.getItem(key);
        if (localVal !== null) return localVal;
        return window.sessionStorage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        if (getPersistPreference()) {
          window.localStorage.setItem(key, value);
          window.sessionStorage.removeItem(key);
        } else {
          window.sessionStorage.setItem(key, value);
          window.localStorage.removeItem(key);
        }
      } catch {
        // Ignora erro de storage
      }
    },
    removeItem(key) {
      try {
        window.localStorage.removeItem(key);
        window.sessionStorage.removeItem(key);
      } catch {
        // Ignora erro de storage
      }
    },
  };

  let cachedClient = null;

  function createClient() {
    if (cachedClient) return cachedClient;
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      return null;
    }
    cachedClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: adaptiveStorage,
      },
    });
    return cachedClient;
  }

  function applySavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY) || 'dark';
      document.documentElement.setAttribute('data-theme', saved === 'light' ? 'light' : 'dark');
    } catch {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  }

  window.Ficha2d6Supabase = {
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    THEME_KEY,
    createClient,
    getPersistPreference,
    setPersistPreference,
    applySavedTheme,
  };
})();
