import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import { escapeHtml, sanitizeExternalUrl, maskStudentName, formatStudentDisplayName } from './helpers';
import LowGradesReportModal from '../components/LowGradesReportModal';
import {
  STORAGE_KEYS,
  LGPD_POLICY_VERSION,
  readLgpdConsent,
  saveLgpdConsent,
  writeStoredConfig,
  readStoredConfigRaw,
  isSharedComputerMode,
  wipeAllClientData,
} from './privacyStorage';
import {
  getGoogleAuthState,
  setCustomGoogleClientId,
  setCustomGoogleApiKey,
  __setGoogleAuthForTests,
  clearAllGoogleAuthData,
} from '../services/googleAuth';
import proxyHandler from '../../api/proxy';

describe('LGPD & Segurança — Sanitização e Pseudonimização', () => {
  it('escapa caracteres HTML perigosos (mitigação de XSS)', () => {
    const payload = '<img src=x onerror="alert(\'xss\')">&';
    expect(escapeHtml(payload)).toBe('&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;&amp;');
  });

  it('permite apenas protocolos http/https e bloqueia javascript:/data: em URLs externas', () => {
    expect(sanitizeExternalUrl('https://docs.google.com/forms/d/123')).toBe('https://docs.google.com/forms/d/123');
    expect(sanitizeExternalUrl('http://localhost:5173/teste')).toBe('http://localhost:5173/teste');
    expect(sanitizeExternalUrl('forms.gle/abc')).toBe('https://forms.gle/abc');
    expect(sanitizeExternalUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeExternalUrl('JAVASCRIPT:alert(1)')).toBe('');
    expect(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(sanitizeExternalUrl('vbscript:msgbox(1)')).toBe('');
  });

  it('mascara nomes completos de estudantes para iniciais no Modo Privacidade', () => {
    expect(maskStudentName('João Pedro da Silva')).toBe('J. P. S.');
    expect(maskStudentName('Maria Oliveira')).toBe('M. O.');
    expect(formatStudentDisplayName('Ana Beatriz de Souza', true)).toBe('A. B. S.');
    expect(formatStudentDisplayName('Ana Beatriz de Souza', false)).toBe('Ana Beatriz de Souza');
  });
});

describe('LGPD & Segurança — Consentimento, Modo Compartilhado e Limpeza Total', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('não grava configurações em localStorage antes do aceite LGPD', () => {
    writeStoredConfig({ activeProfile: 'Principal', profiles: {} }, { hasConsent: false, sharedMode: false });
    expect(localStorage.getItem(STORAGE_KEYS.CONFIG)).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEYS.CONFIG)).toBeNull();
  });

  it('salva consentimento versionado em localStorage no modo padrão', () => {
    saveLgpdConsent({ sharedMode: false });
    const consent = readLgpdConsent();
    expect(consent.accepted).toBe(true);
    expect(consent.version).toBe(LGPD_POLICY_VERSION);
    expect(consent.sharedMode).toBe(false);
    expect(consent.acceptedAt).toBeTruthy();
  });

  it('salva apenas em sessionStorage e remove localStorage no Modo Computador Compartilhado', () => {
    localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify({ activeProfile: 'Antigo' }));
    saveLgpdConsent({ sharedMode: true });
    writeStoredConfig({ activeProfile: 'Sessão' }, { hasConsent: true, sharedMode: true });

    expect(isSharedComputerMode()).toBe(true);
    expect(localStorage.getItem(STORAGE_KEYS.CONFIG)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.CONSENT)).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEYS.CONFIG)).toContain('Sessão');
    expect(readStoredConfigRaw()).toContain('Sessão');
  });

  it('revoga sessão Google OAuth e limpa 100% de localStorage e sessionStorage', () => {
    saveLgpdConsent({ sharedMode: false });
    writeStoredConfig({ activeProfile: 'Principal' }, { hasConsent: true, sharedMode: false });
    setCustomGoogleClientId('1234567890-abc.apps.googleusercontent.com');
    setCustomGoogleApiKey('AIzaTestKey');
    __setGoogleAuthForTests({ accessToken: 'tok-secret', email: 'prof@escola.sp.gov.br' });

    expect(getGoogleAuthState().isConnected).toBe(true);
    expect(getGoogleAuthState().canUsePicker).toBe(true);
    expect(getGoogleAuthState().scopeMode).toBe('drive.file');

    clearAllGoogleAuthData();
    wipeAllClientData();

    expect(getGoogleAuthState().isConnected).toBe(false);
    expect(sessionStorage.getItem(STORAGE_KEYS.GOOGLE_SESSION)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.GOOGLE_CLIENT_ID)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.GOOGLE_API_KEY)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.CONFIG)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.CONSENT)).toBeNull();
  });

  it('usa drive.readonly sem Picker API Key e drive.file automaticamente quando Picker API Key está configurada', () => {
    setCustomGoogleClientId('1234567890-abc.apps.googleusercontent.com');
    setCustomGoogleApiKey('');
    expect(getGoogleAuthState().scopeMode).toBe('drive.readonly');

    setCustomGoogleApiKey('AIzaPickerKey');
    expect(getGoogleAuthState().scopeMode).toBe('drive.file');
    expect(getGoogleAuthState().canUsePicker).toBe(true);
  });

  it('mantém credenciais Google fora do localStorage no Modo Computador Compartilhado', () => {
    saveLgpdConsent({ sharedMode: true });
    setCustomGoogleClientId('999999-shared.apps.googleusercontent.com');
    setCustomGoogleApiKey('AIzaSharedOnly');

    expect(localStorage.getItem(STORAGE_KEYS.GOOGLE_CLIENT_ID)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.GOOGLE_API_KEY)).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEYS.GOOGLE_CLIENT_ID)).toBe('999999-shared.apps.googleusercontent.com');
    expect(sessionStorage.getItem(STORAGE_KEYS.GOOGLE_API_KEY)).toBe('AIzaSharedOnly');
  });
});

describe('LGPD & Segurança — XSS e Modo Privacidade em LowGradesReportModal', () => {
  it('escapa payloads HTML na impressão e mascara nomes quando privacyMode está ativo', () => {
    let capturedHtml = '';
    const originalPrint = window.print;
    window.print = vi.fn(() => {
      const printNode = document.getElementById('lg-pa');
      capturedHtml = printNode ? printNode.innerHTML : '';
    });

    const students = [
      {
        nome: '<img src=x onerror=alert(1)> João Silva',
        turma: '6A',
        tutor: '<b>Prof</b>',
        situacao: 'Ativo',
        historicoConceitos: [
          { bimestre: '1º Bimestre', notas: { Matemática: '3,0' }, faltas: '2', frequencia: '95%' },
        ],
      },
    ];

    const { getByRole, queryByText } = render(
      React.createElement(LowGradesReportModal, {
        allStudents: students,
        initialPeriod: '1º Bimestre',
        privacyMode: false,
        onClose: () => {},
      })
    );

    const printBtn = getByRole('button', { name: /imprimir/i });
    fireEvent.click(printBtn);

    expect(capturedHtml).not.toContain('<img src=x');
    expect(capturedHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(capturedHtml).toContain('&lt;b&gt;Prof&lt;/b&gt;');
    expect(capturedHtml).toContain('LGPD');
    expect(queryByText(/João Silva/)).toBeTruthy();

    window.print = originalPrint;
  });
});

describe('LGPD & Segurança — Proxy (/api/proxy.js)', () => {
  const originalFetch = globalThis.fetch;

  const createMockRes = () => {
    const headers = {};
    const res = {
      statusCode: 200,
      body: null,
      headers,
      setHeader(k, v) {
        headers[k.toLowerCase()] = v;
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(data) {
        this.body = data;
        return this;
      },
      send(data) {
        this.body = data;
        return this;
      },
      end() {
        return this;
      },
    };
    return res;
  };

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('bloqueia origem CORS não autorizada (nunca emite *)', async () => {
    const req = {
      method: 'POST',
      headers: { origin: 'https://evil.example.com' },
      body: { url: 'https://docs.google.com/spreadsheets/d/123/export?format=csv' },
    };
    const res = createMockRes();
    await proxyHandler(req, res);

    expect(res.statusCode).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['cache-control']).toContain('no-store');
  });

  it('bloqueia protocolo http:// e domínios fora do Google Workspace', async () => {
    const resHttp = createMockRes();
    await proxyHandler(
      { method: 'POST', headers: { origin: 'https://tutordashdracker.vercel.app' }, body: { url: 'http://docs.google.com/spreadsheets/d/123/export?format=csv' } },
      resHttp
    );
    expect(resHttp.statusCode).toBe(403);

    const resHost = createMockRes();
    await proxyHandler(
      { method: 'POST', headers: { origin: 'https://tutordashdracker.vercel.app' }, body: { url: 'https://evil.com/data.csv' } },
      resHost
    );
    expect(resHost.statusCode).toBe(403);
  });

  it('aceita POST válido e retorna com Cache-Control no-store, private (sem cache em CDN)', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: 'https://docs.google.com/spreadsheets/d/123/export?format=csv',
      headers: new Headers({ 'content-type': 'text/csv; charset=utf-8' }),
      arrayBuffer: async () => new TextEncoder().encode('ALUNO,NOTA\nAna,9').buffer,
    });

    const req = {
      method: 'POST',
      headers: { origin: 'https://tutordashdracker.vercel.app' },
      body: { url: 'https://docs.google.com/spreadsheets/d/123/export?format=csv' },
    };
    const res = createMockRes();
    await proxyHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('https://tutordashdracker.vercel.app');
    expect(res.headers['cache-control']).toBe('no-store, no-cache, must-revalidate, private');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });

  it('bloqueia redirecionamento para domínio fora da allowlist', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: 'https://attacker.example.com/leak',
      headers: new Headers({ 'content-type': 'text/csv' }),
      arrayBuffer: async () => new ArrayBuffer(4),
    });

    const res = createMockRes();
    await proxyHandler(
      {
        method: 'POST',
        headers: { origin: 'https://tutordashdracker.vercel.app' },
        body: { url: 'https://docs.google.com/spreadsheets/d/123/export?format=csv' },
      },
      res
    );

    expect(res.statusCode).toBe(403);
  });
});
