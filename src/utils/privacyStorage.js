// ─────────────────────────────────────────────────────────────────────────────
// utils/privacyStorage.js — Gestão centralizada de consentimento LGPD,
// Modo Computador Compartilhado (sessionStorage) e limpeza completa de dados.
// ─────────────────────────────────────────────────────────────────────────────

export const LGPD_POLICY_VERSION = '2.0';
export const LGPD_POLICY_UPDATED_AT = '2026-12-20';

export const STORAGE_KEYS = {
  CONSENT: 'tutordash_lgpd_consent',
  CONFIG: 'tutorDashConfig',
  SHARED_MODE: 'tutordash_shared_mode',
  PRIVACY_MODE: 'tutordash_privacy_mode',
  SIGNED_OUT: 'tutordash_signed_out',
  GOOGLE_CLIENT_ID: 'tutordash_google_client_id',
  GOOGLE_API_KEY: 'tutordash_google_api_key',
  GOOGLE_SCOPE_MODE: 'tutordash_google_scope_mode',
  GOOGLE_SESSION: 'tutordash_google_session',
};

const parseConsentRaw = (raw, fromSession = false) => {
  if (!raw) return null;
  if (raw === 'true') {
    return {
      accepted: true,
      version: '1.0',
      acceptedAt: null,
      sharedMode: fromSession,
    };
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.accepted === true) {
      return {
        accepted: true,
        version: String(parsed.version || '1.0'),
        acceptedAt: parsed.acceptedAt || null,
        sharedMode: Boolean(parsed.sharedMode || fromSession),
      };
    }
  } catch {
    // valor inválido
  }
  return null;
};

export const readLgpdConsent = () => {
  try {
    if (typeof sessionStorage !== 'undefined') {
      const sessionConsent = parseConsentRaw(sessionStorage.getItem(STORAGE_KEYS.CONSENT), true);
      if (sessionConsent?.accepted) return sessionConsent;
    }
  } catch {
    // ambiente sem sessionStorage
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const localConsent = parseConsentRaw(localStorage.getItem(STORAGE_KEYS.CONSENT), false);
      if (localConsent?.accepted) {
        const sharedFlag = localStorage.getItem(STORAGE_KEYS.SHARED_MODE) === 'true';
        return { ...localConsent, sharedMode: localConsent.sharedMode || sharedFlag };
      }
    }
  } catch {
    // ambiente sem localStorage
  }

  return {
    accepted: false,
    version: null,
    acceptedAt: null,
    sharedMode: false,
  };
};

export const saveLgpdConsent = ({ sharedMode = false } = {}) => {
  const payload = JSON.stringify({
    accepted: true,
    version: LGPD_POLICY_VERSION,
    acceptedAt: new Date().toISOString(),
    sharedMode: Boolean(sharedMode),
  });

  try {
    if (sharedMode) {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(STORAGE_KEYS.CONSENT, payload);
        sessionStorage.setItem(STORAGE_KEYS.SHARED_MODE, 'true');
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(STORAGE_KEYS.CONSENT);
        localStorage.removeItem(STORAGE_KEYS.CONFIG);
        localStorage.removeItem(STORAGE_KEYS.SHARED_MODE);
      }
    } else {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEYS.CONSENT, payload);
        localStorage.removeItem(STORAGE_KEYS.SHARED_MODE);
      }
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(STORAGE_KEYS.CONSENT);
        sessionStorage.removeItem(STORAGE_KEYS.SHARED_MODE);
      }
    }
  } catch {
    // ambiente sem storage disponível
  }

  return {
    accepted: true,
    version: LGPD_POLICY_VERSION,
    acceptedAt: new Date().toISOString(),
    sharedMode: Boolean(sharedMode),
  };
};

export const isSharedComputerMode = () => {
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(STORAGE_KEYS.SHARED_MODE) === 'true') {
      return true;
    }
  } catch {
    // ignora
  }
  return readLgpdConsent().sharedMode;
};

export const setSharedComputerMode = (enabled, currentConfig = null) => {
  const shared = Boolean(enabled);
  const consent = readLgpdConsent();
  if (consent.accepted) {
    saveLgpdConsent({ sharedMode: shared });
  }
  if (currentConfig && consent.accepted) {
    writeStoredConfig(currentConfig, { hasConsent: true, sharedMode: shared });
  }
  return shared;
};

export const readStoredConfigRaw = () => {
  try {
    if (typeof sessionStorage !== 'undefined') {
      const fromSession = sessionStorage.getItem(STORAGE_KEYS.CONFIG);
      if (fromSession) return fromSession;
    }
  } catch {
    // ignora
  }

  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(STORAGE_KEYS.CONFIG);
    }
  } catch {
    // ignora
  }
  return null;
};

export const writeStoredConfig = (config, { hasConsent = false, sharedMode = false } = {}) => {
  // LGPD: nunca persiste configurações no navegador antes do aceite explícito
  if (!hasConsent) return;

  const serialized = JSON.stringify(config);
  try {
    if (sharedMode) {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(STORAGE_KEYS.CONFIG, serialized);
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(STORAGE_KEYS.CONFIG);
      }
    } else {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEYS.CONFIG, serialized);
      }
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(STORAGE_KEYS.CONFIG);
      }
    }
  } catch {
    // ignora falha de quota/storage privado
  }
};

export const readPrivacyMode = () => {
  try {
    if (typeof sessionStorage !== 'undefined') {
      return sessionStorage.getItem(STORAGE_KEYS.PRIVACY_MODE) === 'true';
    }
  } catch {
    // ignora
  }
  return false;
};

export const writePrivacyMode = (enabled) => {
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (enabled) {
        sessionStorage.setItem(STORAGE_KEYS.PRIVACY_MODE, 'true');
      } else {
        sessionStorage.removeItem(STORAGE_KEYS.PRIVACY_MODE);
      }
    }
  } catch {
    // ignora
  }
};

export const readSignedOutState = () => {
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(STORAGE_KEYS.SIGNED_OUT) === 'true') {
      return true;
    }
  } catch {
    // ignora
  }
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEYS.SIGNED_OUT) === 'true') {
      return true;
    }
  } catch {
    // ignora
  }
  return false;
};

export const writeSignedOutState = (signedOut, { sharedMode = false } = {}) => {
  const locked = Boolean(signedOut);
  try {
    if (!locked) {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEYS.SIGNED_OUT);
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(STORAGE_KEYS.SIGNED_OUT);
      return;
    }
    if (sharedMode) {
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(STORAGE_KEYS.SIGNED_OUT, 'true');
      if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEYS.SIGNED_OUT);
    } else {
      if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEYS.SIGNED_OUT, 'true');
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(STORAGE_KEYS.SIGNED_OUT);
    }
  } catch {
    // ignora
  }
};

export const wipeAllClientData = () => {
  const allKeys = Object.values(STORAGE_KEYS);
  try {
    if (typeof localStorage !== 'undefined') {
      allKeys.forEach((key) => localStorage.removeItem(key));
    }
  } catch {
    // ignora
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      allKeys.forEach((key) => sessionStorage.removeItem(key));
    }
  } catch {
    // ignora
  }
};

