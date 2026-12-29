// ─────────────────────────────────────────────────────────────────────────────
// services/googleAuth.js — Autenticação Google OAuth 2.0 (Google Identity Services)
// + Google Picker API (escopo mínimo drive.file — LGPD Art. 6º, III)
// Permite ler planilhas privadas do Google Drive diretamente no navegador,
// sem tornar o link público e sem guardar tokens sensíveis em localStorage.
// ─────────────────────────────────────────────────────────────────────────────

import { isSharedComputerMode } from '../utils/privacyStorage';

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const GAPI_SCRIPT_URL = 'https://apis.google.com/js/api.js';

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DRIVE_READONLY_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const USERINFO_EMAIL_SCOPE = 'https://www.googleapis.com/auth/userinfo.email';

const CUSTOM_CLIENT_ID_KEY = 'tutordash_google_client_id';
const CUSTOM_API_KEY_KEY = 'tutordash_google_api_key';
const SCOPE_MODE_KEY = 'tutordash_google_scope_mode';
const SESSION_AUTH_KEY = 'tutordash_google_session';

let gisLoadPromise = null;
let pickerLoadPromise = null;
let needsConsentPrompt = false;

const readStoredSession = () => {
  try {
    if (typeof sessionStorage === 'undefined') {
      return { accessToken: null, email: '', expiresAt: 0, grantedScope: '' };
    }
    const raw = sessionStorage.getItem(SESSION_AUTH_KEY);
    if (!raw) return { accessToken: null, email: '', expiresAt: 0, grantedScope: '' };
    const parsed = JSON.parse(raw);
    if (parsed?.accessToken && parsed?.expiresAt && Date.now() < parsed.expiresAt - 30_000) {
      return {
        accessToken: String(parsed.accessToken),
        email: String(parsed.email || ''),
        expiresAt: Number(parsed.expiresAt) || 0,
        grantedScope: String(parsed.grantedScope || ''),
      };
    }
    sessionStorage.removeItem(SESSION_AUTH_KEY);
  } catch {
    // ambiente sem sessionStorage
  }
  return { accessToken: null, email: '', expiresAt: 0, grantedScope: '' };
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

const readEnvValue = (key) => {
  try {
    const raw = import.meta.env?.[key];
    return raw ? String(raw).trim() : '';
  } catch {
    return '';
  }
};

const readPrefValue = (key) => {
  try {
    if (typeof sessionStorage !== 'undefined') {
      const fromSession = sessionStorage.getItem(key);
      if (fromSession) return fromSession.trim();
    }
  } catch {
    // ignora
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const fromLocal = localStorage.getItem(key);
      return fromLocal ? fromLocal.trim() : '';
    }
  } catch {
    // ignora
  }
  return '';
};

const writePrefValue = (key, value) => {
  const clean = String(value || '').trim();
  const shared = isSharedComputerMode();
  try {
    if (shared) {
      if (typeof sessionStorage !== 'undefined') {
        if (clean) sessionStorage.setItem(key, clean);
        else sessionStorage.removeItem(key);
      }
      if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
    } else {
      if (typeof localStorage !== 'undefined') {
        if (clean) localStorage.setItem(key, clean);
        else localStorage.removeItem(key);
      }
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key);
    }
  } catch {
    // ignora
  }
};

export const getGoogleClientId = () => {
  const envClientId = readEnvValue('VITE_GOOGLE_CLIENT_ID');
  if (envClientId) return envClientId;
  return readPrefValue(CUSTOM_CLIENT_ID_KEY);
};

export const hasEnvGoogleClientId = () => Boolean(readEnvValue('VITE_GOOGLE_CLIENT_ID'));

export const getGoogleApiKey = () => {
  const envApiKey = readEnvValue('VITE_GOOGLE_API_KEY');
  if (envApiKey) return envApiKey;
  return readPrefValue(CUSTOM_API_KEY_KEY);
};

export const hasEnvGoogleApiKey = () => Boolean(readEnvValue('VITE_GOOGLE_API_KEY'));

export const getGoogleAppId = () => {
  const envAppId = readEnvValue('VITE_GOOGLE_APP_ID');
  if (envAppId) return envAppId;

  const clientId = getGoogleClientId();
  const prefix = clientId.split('-')[0];
  return /^\d+$/.test(prefix) ? prefix : '';
};

export const getGoogleScopeMode = () => {
  const hasApiKey = Boolean(getGoogleApiKey());
  const saved = readPrefValue(SCOPE_MODE_KEY);
  if (saved === 'drive.readonly') return 'drive.readonly';
  if (saved === 'drive.file' && hasApiKey) return 'drive.file';
  // Padrão LGPD (Princípio da Necessidade): usa drive.file automaticamente quando a Picker API Key
  // está configurada; sem Picker API Key, usa drive.readonly para evitar erro appNotAuthorizedToFile.
  return hasApiKey ? 'drive.file' : 'drive.readonly';
};

export const setGoogleScopeMode = (mode) => {
  const normalized = mode === 'drive.readonly' ? 'drive.readonly' : 'drive.file';
  writePrefValue(SCOPE_MODE_KEY, normalized);
  notifyListeners();
};

export const setCustomGoogleClientId = (clientId) => {
  writePrefValue(CUSTOM_CLIENT_ID_KEY, clientId);
  notifyListeners();
};

export const setCustomGoogleApiKey = (apiKey) => {
  writePrefValue(CUSTOM_API_KEY_KEY, apiKey);
  notifyListeners();
};

export const getValidGoogleAccessToken = () => {
  if (!authState.accessToken) return null;
  // Margem de segurança de 30s antes da expiração
  if (authState.expiresAt && Date.now() >= authState.expiresAt - 30_000) {
    authState = { accessToken: null, email: '', expiresAt: 0, grantedScope: '' };
    writeStoredSession(authState);
    notifyListeners();
    return null;
  }
  return authState.accessToken;
};

export const getGoogleAuthState = () => {
  const token = getValidGoogleAccessToken();
  const clientId = getGoogleClientId();
  const apiKey = getGoogleApiKey();
  const appId = getGoogleAppId();
  const scopeMode = getGoogleScopeMode();
  const grantedScope = token ? authState.grantedScope : '';
  const isMinimalScope = grantedScope
    ? grantedScope.includes('drive.file') && !grantedScope.includes('drive.readonly')
    : scopeMode === 'drive.file';

  return {
    isConnected: Boolean(token),
    accessToken: token,
    email: token ? authState.email : '',
    expiresAt: token ? authState.expiresAt : 0,
    grantedScope,
    scopeMode,
    isMinimalScope,
    hasClientId: Boolean(clientId),
    hasEnvClientId: hasEnvGoogleClientId(),
    clientId,
    apiKey,
    hasApiKey: Boolean(apiKey),
    hasEnvApiKey: hasEnvGoogleApiKey(),
    appId,
    canUsePicker: Boolean(clientId && apiKey && appId),
  };
};

export const subscribeGoogleAuth = (listener) => {
  if (typeof listener !== 'function') return () => { };
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const clearGoogleAuthSession = () => {
  authState = { accessToken: null, email: '', expiresAt: 0, grantedScope: '' };
  writeStoredSession(authState);
  notifyListeners();
};

export const __setGoogleAuthForTests = (nextState) => {
  authState = {
    accessToken: nextState?.accessToken || null,
    email: nextState?.email || '',
    expiresAt: nextState?.expiresAt || (nextState?.accessToken ? Date.now() + 3600_000 : 0),
    grantedScope: nextState?.grantedScope || '',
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

const loadGooglePickerScript = () => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Picker disponível apenas no navegador.'));
  }

  if (window.google?.picker?.PickerBuilder) {
    return Promise.resolve(window.google.picker);
  }

  if (!pickerLoadPromise) {
    pickerLoadPromise = new Promise((resolve, reject) => {
      const initPickerFromGapi = () => {
        if (!window.gapi?.load) {
          pickerLoadPromise = null;
          reject(new Error('SDK do Google Picker indisponível.'));
          return;
        }
        window.gapi.load('picker', {
          callback: () => {
            if (window.google?.picker?.PickerBuilder) {
              resolve(window.google.picker);
            } else {
              pickerLoadPromise = null;
              reject(new Error('Não foi possível inicializar o seletor de arquivos do Google Drive.'));
            }
          },
          onerror: () => {
            pickerLoadPromise = null;
            reject(new Error('Erro ao carregar o Google Picker. Verifique se a Google Picker API está ativada.'));
          },
        });
      };

      if (window.gapi?.load) {
        initPickerFromGapi();
        return;
      }

      const existing = document.querySelector(`script[src="${GAPI_SCRIPT_URL}"]`);
      if (existing) {
        existing.addEventListener('load', initPickerFromGapi);
        existing.addEventListener('error', () => {
          pickerLoadPromise = null;
          reject(new Error('Não foi possível carregar o script da API do Google Picker.'));
        });
        return;
      }

      const script = document.createElement('script');
      script.src = GAPI_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onload = initPickerFromGapi;
      script.onerror = () => {
        pickerLoadPromise = null;
        reject(new Error('Não foi possível carregar o Google Picker. Verifique sua conexão.'));
      };
      document.head.appendChild(script);
    });
  }

  return pickerLoadPromise;
};

export const preloadGoogleIdentityScript = () => {
  if (!getGoogleClientId()) return;
  loadGoogleIdentityScript().catch(() => { });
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

const buildRequestedScopes = (scopeMode) => {
  const driveScope = scopeMode === 'drive.readonly' ? DRIVE_READONLY_SCOPE : DRIVE_FILE_SCOPE;
  return `${driveScope} ${USERINFO_EMAIL_SCOPE}`;
};

const requestTokenFromGoogle = (google, clientId, prompt, scopeMode) => {
  return new Promise((resolve, reject) => {
    const requestedScope = buildRequestedScopes(scopeMode);
    const tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: requestedScope,
      callback: async (response) => {
        if (!response || response.error || !response.access_token) {
          const reason = response?.error_description || response?.error || 'Login cancelado.';
          reject(new Error(`Não foi possível conectar com o Google: ${reason}`));
          return;
        }

        const grantedScope = String(response.scope || '');
        const hasDriveGrant =
          !grantedScope ||
          grantedScope.includes('drive.file') ||
          grantedScope.includes('drive.readonly') ||
          grantedScope.includes('auth/drive');

        if (!hasDriveGrant) {
          needsConsentPrompt = true;
          reject(
            new Error(
              'Permissão de acesso ao Google Drive não foi marcada na tela do Google. Clique em "Conectar com Google" novamente e marque a caixa de acesso às planilhas.'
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
          grantedScope: grantedScope || requestedScope,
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
          reject(new Error('Login com Google não concluído (janela fechada). Verifique no Google Cloud Console se o domínio está em Origens JavaScript autorizadas.'));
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

export const signInWithGoogle = ({ prompt, scopeMode } = {}) => {
  const effectiveScopeMode = scopeMode || getGoogleScopeMode();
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
    return requestTokenFromGoogle(window.google, clientId, effectivePrompt, effectiveScopeMode);
  }

  return loadGoogleIdentityScript().then((google) =>
    requestTokenFromGoogle(google, clientId, effectivePrompt, effectiveScopeMode)
  );
};

// Abre o seletor oficial do Google Drive (Google Picker) diretamente em
// "Compartilhados comigo", exibindo pastas e planilhas ou formulários com busca
// facilitada para autorizar exclusivamente o arquivo escolhido (escopo mínimo drive.file — LGPD).
export const openGoogleDrivePicker = async ({
  title = 'Selecionar planilha do Google Drive',
  query = '',
  fileType = 'sheet',
  multiSelect = false,
} = {}) => {
  const clientId = getGoogleClientId();
  const apiKey = getGoogleApiKey();
  const appId = getGoogleAppId();

  if (!clientId) {
    throw new Error('Configure o Client ID do Google OAuth antes de usar o seletor do Google Drive.');
  }
  if (!apiKey) {
    throw new Error('Configure a Google Picker API Key (VITE_GOOGLE_API_KEY) nas Configurações para selecionar arquivos com acesso mínimo (drive.file).');
  }
  if (!appId) {
    throw new Error('App ID (número do projeto Google Cloud) não identificado a partir do Client ID.');
  }

  let accessToken = getValidGoogleAccessToken();
  if (!accessToken) {
    const auth = await signInWithGoogle({ scopeMode: getGoogleScopeMode() });
    accessToken = auth.accessToken;
  }

  const pickerApi = await loadGooglePickerScript();
  const cleanQuery = String(query || '').trim();

  return new Promise((resolve, reject) => {
    try {
      // Inclui pastas + arquivos do tipo solicitado para permitir navegar por pastas compartilhadas da escola
      const allowedMimeTypes =
        fileType === 'form'
          ? [
              'application/vnd.google-apps.folder',
              'application/vnd.google-apps.form',
            ].join(',')
          : fileType === 'any'
          ? [
              'application/vnd.google-apps.folder',
              'application/vnd.google-apps.spreadsheet',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'text/csv',
              'application/vnd.google-apps.form',
            ].join(',')
          : [
              'application/vnd.google-apps.folder',
              'application/vnd.google-apps.spreadsheet',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'text/csv',
            ].join(',');

      const buildDocsView = ({ ownedByMe = null, enableDrives = false, label = '' } = {}) => {
        const viewId = pickerApi.ViewId?.DOCS || pickerApi.ViewId?.SPREADSHEETS;
        const view = new pickerApi.DocsView(viewId)
          .setIncludeFolders(true)
          .setSelectFolderEnabled(false)
          .setMimeTypes(allowedMimeTypes);

        if (ownedByMe !== null && typeof view.setOwnedByMe === 'function') {
          view.setOwnedByMe(ownedByMe);
        }
        // Regra da API Google Picker: nunca combinar setOwnedByMe(true) com setEnableDrives(true)
        if (enableDrives && ownedByMe !== true && typeof view.setEnableDrives === 'function') {
          view.setEnableDrives(true);
        }
        if (pickerApi.DocsViewMode?.LIST && typeof view.setMode === 'function') {
          view.setMode(pickerApi.DocsViewMode.LIST);
        }
        if (label && typeof view.setLabel === 'function') {
          view.setLabel(label);
        }
        if (cleanQuery && typeof view.setQuery === 'function') {
          view.setQuery(cleanQuery);
        }
        return view;
      };

      // Aba 1 (padrão ao abrir): Compartilhados comigo / Drives compartilhados
      const sharedWithMeView = buildDocsView({
        ownedByMe: false,
        enableDrives: true,
        label: 'Compartilhados comigo',
      });
      // Aba 2: Meu Drive (sem enableDrives para não retornar lista vazia nem duplicar Drives compartilhados)
      const myDriveView = buildDocsView({
        ownedByMe: true,
        enableDrives: false,
        label: 'Meu Drive',
      });

      const cleanOrigin = `${window.location.protocol}//${window.location.host}`;
      const viewportW = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1024;
      const viewportH = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 700;
      const horizontalMargin = viewportW < 640 ? 16 : 32;
      const verticalMargin = viewportH < 640 ? 24 : 32;
      const pickerWidth = Math.max(300, Math.min(960, viewportW - horizontalMargin));
      const pickerHeight = Math.max(340, Math.min(620, viewportH - verticalMargin));

      const builder = new pickerApi.PickerBuilder()
        .setTitle(title)
        .setLocale('pt-BR')
        .setOAuthToken(accessToken)
        .setDeveloperKey(apiKey)
        .setAppId(appId)
        .addView(sharedWithMeView)
        .addView(myDriveView);

      if (typeof builder.setSize === 'function') {
        builder.setSize(pickerWidth, pickerHeight);
      }

      if (typeof builder.setOrigin === 'function') {
        builder.setOrigin(cleanOrigin);
      }

      if (pickerApi.Feature?.SUPPORT_DRIVES && typeof builder.enableFeature === 'function') {
        builder.enableFeature(pickerApi.Feature.SUPPORT_DRIVES);
      }

      if (multiSelect && pickerApi.Feature?.MULTISELECT_ENABLED && typeof builder.enableFeature === 'function') {
        builder.enableFeature(pickerApi.Feature.MULTISELECT_ENABLED);
      }

      const mapPickedDocument = (doc) => {
        const mimeType = doc[pickerApi.Document.MIME_TYPE] || '';
        const fileId = doc[pickerApi.Document.ID];
        const fileName = doc[pickerApi.Document.NAME] || '';
        const isForm = mimeType === 'application/vnd.google-apps.form' || fileType === 'form';
        const fallbackUrl = isForm
          ? `https://docs.google.com/forms/d/${fileId}/viewform`
          : `https://docs.google.com/spreadsheets/d/${fileId}/edit`;
        const fileUrl = doc[pickerApi.Document.URL] || fallbackUrl;
        return {
          id: fileId,
          name: fileName,
          mimeType,
          url: isForm ? fileUrl : `https://docs.google.com/spreadsheets/d/${fileId}/edit`,
          rawUrl: fileUrl,
        };
      };

      const picker = builder
        .setCallback((data) => {
          const action = data?.[pickerApi.Response.ACTION];
          if (action === pickerApi.Action.PICKED) {
            const docs = data?.[pickerApi.Response.DOCUMENTS] || [];
            if (docs.length === 0) {
              resolve(multiSelect ? [] : null);
              return;
            }

            if (multiSelect) {
              const validFiles = docs
                .filter((doc) => (doc[pickerApi.Document.MIME_TYPE] || '') !== 'application/vnd.google-apps.folder')
                .map(mapPickedDocument);

              if (validFiles.length === 0) {
                reject(new Error('Selecione os arquivos dentro da pasta (não apenas a pasta).'));
                return;
              }
              resolve(validFiles);
              return;
            }

            const doc = docs[0];
            const mimeType = doc[pickerApi.Document.MIME_TYPE] || '';
            if (mimeType === 'application/vnd.google-apps.folder') {
              const targetLabel = fileType === 'form' ? 'o formulário' : 'a planilha';
              reject(new Error(`Selecione ${targetLabel} dentro da pasta (não a pasta em si).`));
              return;
            }
            resolve(mapPickedDocument(doc));
          } else if (action === pickerApi.Action.CANCEL) {
            resolve(multiSelect ? [] : null);
          }
        })
        .build();

      picker.setVisible(true);
    } catch (err) {
      reject(new Error(err?.message || 'Não foi possível abrir o seletor do Google Drive.'));
    }
  });
};

export const signOutGoogle = () => {
  const token = authState.accessToken;
  clearGoogleAuthSession();

  try {
    if (token && typeof window !== 'undefined' && window.google?.accounts?.oauth2?.revoke) {
      window.google.accounts.oauth2.revoke(token, () => { });
    }
  } catch {
    // revogação best-effort
  }
};

export const clearAllGoogleAuthData = () => {
  signOutGoogle();
  try {
    localStorage.removeItem(CUSTOM_CLIENT_ID_KEY);
    localStorage.removeItem(CUSTOM_API_KEY_KEY);
    localStorage.removeItem(SCOPE_MODE_KEY);
  } catch {
    // ignora
  }
  try {
    sessionStorage.removeItem(CUSTOM_CLIENT_ID_KEY);
    sessionStorage.removeItem(CUSTOM_API_KEY_KEY);
    sessionStorage.removeItem(SCOPE_MODE_KEY);
  } catch {
    // ignora
  }
  notifyListeners();
};
