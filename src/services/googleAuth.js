// ─────────────────────────────────────────────────────────────────────────────
// services/googleAuth.js — Autenticação Google OAuth 2.0 (Google Identity Services)
// Permite ler planilhas privadas do Google Drive (escopo somente leitura)
// diretamente no navegador, sem tornar o link público e sem guardar tokens
// sensíveis em localStorage.
// ─────────────────────────────────────────────────────────────────────────────

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_READONLY_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');
const CUSTOM_CLIENT_ID_KEY = 'tutordash_google_client_id';

let gisLoadPromise = null;
let authState = {
  accessToken: null,
  email: '',
  expiresAt: 0,
};

const listeners = new Set();

const notifyListeners = () => {
  const snapshot = getGoogleAuthState();
  listeners.forEach((cb) => {
    try {
      cb(snapshot);
    } catch {
      // ignora erro isolado de ouvinte
    }
  });
};

export const getGoogleClientId = () => {
  const envClientId = typeof import.meta !== 'undefined' && import.meta.env?.VITE_GOOGLE_CLIENT_ID
    ? String(import.meta.env.VITE_GOOGLE_CLIENT_ID).trim()
    : '';
  if (envClientId) return envClientId;

  try {
    const saved = localStorage.getItem(CUSTOM_CLIENT_ID_KEY);
    return saved ? saved.trim() : '';
  } catch {
    return '';
  }
};

export const hasEnvGoogleClientId = () => {
  return Boolean(
    typeof import.meta !== 'undefined' &&
    import.meta.env?.VITE_GOOGLE_CLIENT_ID &&
    String(import.meta.env.VITE_GOOGLE_CLIENT_ID).trim()
  );
};

export const setCustomGoogleClientId = (clientId) => {
  const clean = String(clientId || '').trim();
  try {
    if (clean) {
      localStorage.setItem(CUSTOM_CLIENT_ID_KEY, clean);
    } else {
      localStorage.removeItem(CUSTOM_CLIENT_ID_KEY);
    }
  } catch {
    // ambiente sem localStorage
  }
  notifyListeners();
};

export const getValidGoogleAccessToken = () => {
  if (!authState.accessToken) return null;
  // Margem de segurança de 30s antes da expiração
  if (authState.expiresAt && Date.now() >= authState.expiresAt - 30_000) {
    authState = { accessToken: null, email: '', expiresAt: 0 };
    notifyListeners();
    return null;
  }
  return authState.accessToken;
};

export const getGoogleAuthState = () => {
  const token = getValidGoogleAccessToken();
  const clientId = getGoogleClientId();
  return {
    isConnected: Boolean(token),
    accessToken: token,
    email: token ? authState.email : '',
    expiresAt: token ? authState.expiresAt : 0,
    hasClientId: Boolean(clientId),
    hasEnvClientId: hasEnvGoogleClientId(),
    clientId,
  };
};

export const subscribeGoogleAuth = (listener) => {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const clearGoogleAuthSession = () => {
  authState = { accessToken: null, email: '', expiresAt: 0 };
  notifyListeners();
};

export const __setGoogleAuthForTests = (nextState) => {
  authState = {
    accessToken: nextState?.accessToken || null,
    email: nextState?.email || '',
    expiresAt: nextState?.expiresAt || (nextState?.accessToken ? Date.now() + 3600_000 : 0),
  };
  notifyListeners();
};

const loadGoogleIdentityScript = () => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Autenticação Google disponível apenas no navegador.'));
  }

  if (window.google?.accounts?.oauth2) {
    return Promise.resolve(window.google);
  }

  if (!gisLoadPromise) {
    gisLoadPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
      if (existing) {
        existing.addEventListener('load', () => resolve(window.google));
        existing.addEventListener('error', () => {
          gisLoadPromise = null;
          reject(new Error('Não foi possível carregar o serviço de login do Google.'));
        });
        return;
      }

      const script = document.createElement('script');
      script.src = GIS_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onload = () => {
        if (window.google?.accounts?.oauth2) {
          resolve(window.google);
        } else {
          gisLoadPromise = null;
          reject(new Error('SDK de autenticação do Google indisponível.'));
        }
      };
      script.onerror = () => {
        gisLoadPromise = null;
        reject(new Error('Não foi possível carregar o serviço de login do Google. Verifique sua conexão.'));
      };
      document.head.appendChild(script);
    });
  }

  return gisLoadPromise;
};

const fetchGoogleUserEmail = async (accessToken) => {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return '';
    const data = await res.json();
    return data?.email || '';
  } catch {
    return '';
  }
};

export const signInWithGoogle = async ({ prompt = 'select_account' } = {}) => {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error(
      'Client ID do Google OAuth não configurado. Defina VITE_GOOGLE_CLIENT_ID na Vercel ou informe o Client ID nas Configurações.'
    );
  }

  const google = await loadGoogleIdentityScript();

  return new Promise((resolve, reject) => {
    const tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_READONLY_SCOPES,
      callback: async (response) => {
        if (!response || response.error || !response.access_token) {
          const reason = response?.error_description || response?.error || 'Login cancelado.';
          reject(new Error(`Não foi possível conectar com o Google: ${reason}`));
          return;
        }

        const expiresInSec = Number(response.expires_in) || 3600;
        const email = await fetchGoogleUserEmail(response.access_token);

        authState = {
          accessToken: response.access_token,
          email,
          expiresAt: Date.now() + expiresInSec * 1000,
        };
        notifyListeners();
        resolve(getGoogleAuthState());
      },
      error_callback: (err) => {
        const msg = err?.type === 'popup_closed'
          ? 'Janela de login do Google fechada antes da conclusão.'
          : 'Não foi possível abrir o login do Google. Verifique se pop-ups estão permitidos.';
        reject(new Error(msg));
      },
    });

    tokenClient.requestAccessToken({ prompt });
  });
};

export const signOutGoogle = () => {
  const token = authState.accessToken;
  clearGoogleAuthSession();

  try {
    if (token && typeof window !== 'undefined' && window.google?.accounts?.oauth2?.revoke) {
      window.google.accounts.oauth2.revoke(token, () => {});
    }
  } catch {
    // revogação best-effort
  }
};

