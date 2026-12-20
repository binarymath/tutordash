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
const SESSION_AUTH_KEY = 'tutordash_google_session';

let gisLoadPromise = null;
let needsConsentPrompt = false;

const readStoredSession = () => {
  try {
    if (typeof sessionStorage === 'undefined') {
      return { accessToken: null, email: '', expiresAt: 0 };
    }
    const raw = sessionStorage.getItem(SESSION_AUTH_KEY);
    if (!raw) return { accessToken: null, email: '', expiresAt: 0 };
    const parsed = JSON.parse(raw);
    if (parsed?.accessToken && parsed?.expiresAt && Date.now() < parsed.expiresAt - 30_000) {
      return {
        accessToken: String(parsed.accessToken),
        email: String(parsed.email || ''),
        expiresAt: Number(parsed.expiresAt) || 0,
      };
    }
    sessionStorage.removeItem(SESSION_AUTH_KEY);
  } catch {
    // ambiente sem sessionStorage
  }
  return { accessToken: null, email: '', expiresAt: 0 };
};

const writeStoredSession = (state) => {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (state?.accessToken) {
      sessionStorage.setItem(SESSION_AUTH_KEY, JSON.stringify(state));
    } else {
      sessionStorage.removeItem(SESSION_AUTH_KEY);
    }
  } catch {
    // ambiente sem sessionStorage
  }
};

let authState = readStoredSession();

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

const readEnvGoogleClientId = () => {
  try {
    const raw = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    return raw ? String(raw).trim() : '';
  } catch {
    return '';
  }
};

export const getGoogleClientId = () => {
  const envClientId = readEnvGoogleClientId();
  if (envClientId) return envClientId;

  try {
    const saved = localStorage.getItem(CUSTOM_CLIENT_ID_KEY);
    return saved ? saved.trim() : '';
  } catch {
    return '';
  }
};

export const hasEnvGoogleClientId = () => {
  return Boolean(readEnvGoogleClientId());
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
    writeStoredSession(authState);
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
  writeStoredSession(authState);
  notifyListeners();
};

export const __setGoogleAuthForTests = (nextState) => {
  authState = {
    accessToken: nextState?.accessToken || null,
    email: nextState?.email || '',
    expiresAt: nextState?.expiresAt || (nextState?.accessToken ? Date.now() + 3600_000 : 0),
  };
  writeStoredSession(authState);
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
      const resolveIfReady = () => {
        if (window.google?.accounts?.oauth2) {
          resolve(window.google);
          return true;
        }
        return false;
      };

      const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
      if (existing) {
        if (resolveIfReady()) return;
        existing.addEventListener('load', () => {
          if (!resolveIfReady()) {
            gisLoadPromise = null;
            reject(new Error('SDK de autenticação do Google indisponível.'));
          }
        });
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
        if (!resolveIfReady()) {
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

export const preloadGoogleIdentityScript = () => {
  if (!getGoogleClientId()) return;
  loadGoogleIdentityScript().catch(() => {});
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

const requestTokenFromGoogle = (google, clientId, prompt) => {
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

        const grantedScope = String(response.scope || '');
        if (grantedScope && !grantedScope.includes('drive.readonly') && !grantedScope.includes('auth/drive')) {
          needsConsentPrompt = true;
          reject(
            new Error(
              'Permissão de leitura do Google Drive não foi marcada na tela do Google. Clique em "Conectar com Google" novamente e marque a caixa de acesso ao Google Drive.'
            )
          );
          return;
        }

        needsConsentPrompt = false;
        const expiresInSec = Number(response.expires_in) || 3600;
        const email = await fetchGoogleUserEmail(response.access_token);

        authState = {
          accessToken: response.access_token,
          email,
          expiresAt: Date.now() + expiresInSec * 1000,
        };
        writeStoredSession(authState);
        notifyListeners();
        resolve(getGoogleAuthState());
      },
      error_callback: (err) => {
        if (err?.type === 'popup_failed_to_open') {
          reject(new Error('O navegador bloqueou a janela de login do Google. Permita pop-ups para este site e tente novamente.'));
          return;
        }
        if (err?.type === 'popup_closed') {
          reject(new Error('Login com Google não concluído (janela fechada). Se apareceu erro na janela do Google, verifique no Google Cloud Console se https://tutordashdracker.vercel.app está em Origens JavaScript autorizadas e seu e-mail em Usuários de teste.'));
          return;
        }
        reject(new Error('Não foi possível abrir o login do Google. Verifique se pop-ups estão permitidos.'));
      },
    });

    tokenClient.requestAccessToken({ prompt });
  });
};

export const markGoogleConsentRequired = () => {
  needsConsentPrompt = true;
};

export const signInWithGoogle = ({ prompt } = {}) => {
  const effectivePrompt = prompt ?? (needsConsentPrompt ? 'consent select_account' : 'select_account');
  const clientId = getGoogleClientId();
  if (!clientId) {
    return Promise.reject(
      new Error(
        'Client ID do Google OAuth não configurado. Defina VITE_GOOGLE_CLIENT_ID na Vercel ou informe o Client ID nas Configurações.'
      )
    );
  }

  // Mantém a abertura do pop-up síncrona dentro do clique do usuário quando o SDK já está carregado
  if (typeof window !== 'undefined' && window.google?.accounts?.oauth2) {
    return requestTokenFromGoogle(window.google, clientId, effectivePrompt);
  }

  return loadGoogleIdentityScript().then((google) =>
    requestTokenFromGoogle(google, clientId, effectivePrompt)
  );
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

