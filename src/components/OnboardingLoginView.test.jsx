// src/components/OnboardingLoginView.test.jsx
// Testes abrangentes da tela unificada de Login + Inserção de Arquivos por Cards ("+")

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import OnboardingLoginView from './OnboardingLoginView';
import * as api from '../services/api';
import {
  __setGoogleAuthForTests,
  clearGoogleAuthSession,
  setCustomGoogleClientId,
  setCustomGoogleApiKey,
} from '../services/googleAuth';

const emptyProfiles = {
  Principal: {
    studentsUrl: '',
    notesUrl: '',
    provaUrl: '',
    conceitoUrl: '',
    formLink: '',
    disciplinaUrl: '',
    itinerarioUrl: '',
    customLinks: [],
  },
};

const defaultProps = {
  hasLgpdConsent: false,
  isSetupOpen: false,
  onEnterSetup: vi.fn(),
  onBackToLogin: vi.fn(),
  activeProfile: 'Principal',
  profiles: emptyProfiles,
  changeProfile: vi.fn(),
  saveProfile: vi.fn(),
  deleteProfile: vi.fn(),
  renameProfile: vi.fn(),
  onLoad: vi.fn(),
  isLoading: false,
  hasSavedStudentsUrl: false,
  sharedComputerMode: false,
  onToggleSharedComputerMode: vi.fn(),
  onRevokeConsent: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  setCustomGoogleClientId('');
  setCustomGoogleApiKey('');
  clearGoogleAuthSession();
  vi.spyOn(api, 'validateDocumentForSlot').mockImplementation(async (url, expectedKey, metadata = {}) => ({
    valid: true,
    expectedType: expectedKey,
    detectedType: expectedKey,
    confidence: 'high',
    isOfficialModel: false,
    matchedChecks: ['Estrutura verificada'],
    missingChecks: [],
    reasonCode: 'OK',
    summary: 'Estrutura verificada com sucesso.',
    fileName: metadata.name || '',
  }));
});

describe('OnboardingLoginView — Estágio 1 (Pré-consentimento LGPD)', () => {
  it('renderiza tela estilo login com links legais e os 3 cards pedagógicos sem botão Entrar', () => {
    render(<OnboardingLoginView {...defaultProps} hasLgpdConsent={false} />);

    expect(screen.getByRole('heading', { name: 'TutorDash' })).toBeInTheDocument();
    expect(screen.getByText(/painel pedagógico de acompanhamento escolar/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /política de privacidade/i })).toHaveAttribute('href', '/privacidade');
    expect(screen.getByRole('link', { name: /termos de serviço/i })).toHaveAttribute('href', '/termos');

    // 3 cards pedagógicos visíveis
    expect(screen.getByText('Acompanhamento de Turmas')).toBeInTheDocument();
    expect(screen.getByText('Apoio à Tutoria')).toBeInTheDocument();
    expect(screen.getByText('Relatórios e Análises')).toBeInTheDocument();

    // Ainda não mostra botão Entrar nem os cards "+"
    expect(screen.queryByRole('button', { name: /^entrar$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/conecte os arquivos do período/i)).not.toBeInTheDocument();
  });
});

describe('OnboardingLoginView — Estágio 2 (Pós-consentimento → Botão Entrar)', () => {
  it('mantém a mesma aparência da tela de login e exibe o botão Entrar', () => {
    const onEnterSetup = vi.fn();
    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={false}
        onEnterSetup={onEnterSetup}
      />
    );

    // Mesma estrutura visual mantida
    expect(screen.getByRole('heading', { name: 'TutorDash' })).toBeInTheDocument();
    expect(screen.getByText('Acompanhamento de Turmas')).toBeInTheDocument();
    expect(screen.getByText('Apoio à Tutoria')).toBeInTheDocument();
    expect(screen.getByText('Relatórios e Análises')).toBeInTheDocument();

    // Botão Entrar presente e funcional
    const enterBtn = screen.getByRole('button', { name: /entrar/i });
    expect(enterBtn).toBeInTheDocument();
    fireEvent.click(enterBtn);
    expect(onEnterSetup).toHaveBeenCalledTimes(1);
  });

  it('permite alternar Modo Computador Compartilhado na tela de login', () => {
    const onToggleSharedComputerMode = vi.fn();
    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={false}
        sharedComputerMode={false}
        onToggleSharedComputerMode={onToggleSharedComputerMode}
      />
    );

    const checkbox = screen.getByLabelText(/estou em computador compartilhado/i);
    fireEvent.click(checkbox);
    expect(onToggleSharedComputerMode).toHaveBeenCalledWith(true);
  });

  it('exibe carregamento automático para usuário recorrente com planilhas salvas', () => {
    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={false}
        hasSavedStudentsUrl={true}
        isLoading={true}
      />
    );

    expect(screen.getByText(/carregando suas turmas/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /gerenciar arquivos do período/i })).toBeInTheDocument();
  });

  it('mantém tela de login limpa sem atalho de carregamento direto quando bloqueado por saída', () => {
    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={false}
        isDriveAuthLocked={true}
        hasSavedStudentsUrl={false}
      />
    );

    expect(screen.queryByText(/sessão desconectada/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /entrar/i })).toBeInTheDocument();
    expect(screen.queryByText(/carregar planilhas já salvas diretamente/i)).not.toBeInTheDocument();
  });

  it('oculta nomes de planilhas vinculadas e bloqueia Abrir Painel quando isDriveAuthLocked=true', () => {
    const onLoad = vi.fn();
    const onClearDriveLockAndLinks = vi.fn();
    const lockedProfiles = {
      Principal: {
        ...emptyProfiles.Principal,
        studentsUrl: 'https://docs.google.com/spreadsheets/d/TUTORIA_123/edit',
        conceitoUrl: 'https://docs.google.com/spreadsheets/d/MAPAO_456/edit',
        sheetLabels: {
          studentsUrl: 'TutorDash - Acompanhamento Tutoria - Modelo',
          conceitoUrl: 'TutorDash - Conselho de Sala - Modelo',
        },
      },
    };

    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={true}
        isDriveAuthLocked={true}
        profiles={lockedProfiles}
        onLoad={onLoad}
        onClearDriveLockAndLinks={onClearDriveLockAndLinks}
      />
    );

    // Nenhuma planilha vinculada pode ficar visível enquanto desconectado
    expect(screen.queryByText(/acompanhamento tutoria/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/conselho de sala/i)).not.toBeInTheDocument();
    expect(screen.getByText(/google drive desconectado/i)).toBeInTheDocument();

    // Botão Abrir Painel deve permanecer desabilitado
    const openBtn = screen.getByRole('button', { name: /abrir painel/i });
    expect(openBtn).toBeDisabled();
    fireEvent.click(openBtn);
    expect(onLoad).not.toHaveBeenCalled();

    // Opção de começar com novos arquivos funciona
    fireEvent.click(screen.getByRole('button', { name: /começar com novos arquivos/i }));
    expect(onClearDriveLockAndLinks).toHaveBeenCalledTimes(1);
  });
});

describe('OnboardingLoginView — Estágio 3 (Cards com "+" no topo)', () => {
  it('recolhe os 3 cards informativos e exibe os 4 cards com "+" e apenas a tag Obrigatória em Acompanhamento Tutoria', () => {
    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={true}
      />
    );

    expect(screen.queryByText('Acompanhamento de Turmas')).not.toBeInTheDocument();
    expect(screen.getByText(/conecte os arquivos do período/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /adicionar acompanhamento tutoria/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /adicionar conselho de classe/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /adicionar prova paulista/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /adicionar formulário de anotações/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /planilha de anotações/i })).not.toBeInTheDocument();

    // Apenas a tag "Obrigatória" deve existir nos cards vazios (sem "Recomendada" ou "Opcional")
    expect(screen.getByText('Obrigatória')).toBeInTheDocument();
    expect(screen.queryByText(/recomendada/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/opcional/i)).not.toBeInTheDocument();

    // Botão Abrir Painel desabilitado enquanto Acompanhamento Tutoria não foi preenchida
    expect(screen.getByRole('button', { name: /abrir painel/i })).toBeDisabled();
  });

  it('abre painel inline ao clicar em um card "+", valida link, salva e habilita Abrir Painel', async () => {
    const saveProfile = vi.fn();
    const onLoad = vi.fn();

    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={true}
        saveProfile={saveProfile}
        onLoad={onLoad}
      />
    );

    // Clica no card "+" de Acompanhamento Tutoria
    fireEvent.click(screen.getByRole('button', { name: /adicionar acompanhamento tutoria/i }));

    const input = screen.getByLabelText(/link para acompanhamento tutoria/i);
    expect(input).toBeInTheDocument();

    // Testa URL inválida primeiro
    fireEvent.change(input, { target: { value: 'link invalido' } });
    expect(screen.getByText(/insira um link web válido/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /abrir painel/i })).toBeDisabled();

    // Cola link válido do Google Sheets e confirma
    const validUrl = 'https://docs.google.com/spreadsheets/d/1ABCdefGHIjklMNO/edit';
    fireEvent.change(input, { target: { value: validUrl } });
    expect(screen.getByText(/planilha google sheets verificada e pronta/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /confirmar/i }));

    await waitFor(() => {
      expect(saveProfile).toHaveBeenCalledWith(
        'Principal',
        expect.objectContaining({ studentsUrl: validUrl })
      );
    });
    expect(screen.getByText('1/4 conectados')).toBeInTheDocument();

    // Agora Abrir Painel está habilitado
    const openBtn = screen.getByRole('button', { name: /abrir painel/i });
    expect(openBtn).not.toBeDisabled();
    fireEvent.click(openBtn);

    expect(onLoad).toHaveBeenCalledWith(
      expect.objectContaining({ studentsUrl: validUrl })
    );
  });

  it('detecta planilha unificada automaticamente e limpa notesUrl legado ao abrir o painel', async () => {
    const unifiedUrl = 'https://docs.google.com/spreadsheets/d/UNIFIED_SHEET_ID/edit';
    const inspectSpy = vi.spyOn(api, 'inspectStudentsSpreadsheetFormat').mockResolvedValue(true);
    const isUnifiedSpy = vi.spyOn(api, 'isUnifiedStudentsUrl').mockReturnValue(false);

    const profiles = {
      Principal: {
        ...emptyProfiles.Principal,
        studentsUrl: unifiedUrl,
        notesUrl: 'https://sheet.example/old-notes',
      },
    };
    const saveProfile = vi.fn();
    const onLoad = vi.fn();

    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={true}
        profiles={profiles}
        saveProfile={saveProfile}
        onLoad={onLoad}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/planilha unificada detectada em acompanhamento tutoria/i)).toBeInTheDocument();
    });
    expect(screen.getByText('1/4 conectados')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /abrir painel/i }));
    expect(saveProfile).toHaveBeenCalledWith(
      'Principal',
      expect.objectContaining({ studentsUrl: unifiedUrl, notesUrl: '' })
    );

    inspectSpy.mockRestore();
    isUnifiedSpy.mockRestore();
  });

  it('permite expandir planilhas complementares e adicionar links rápidos', () => {
    const saveProfile = vi.fn();
    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={true}
        saveProfile={saveProfile}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /planilhas complementares e atalhos rápidos/i }));

    expect(screen.getByRole('button', { name: /adicionar descritores prova paulista/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /adicionar itinerário digital/i })).toBeInTheDocument();

    const quickLinksCard = screen.getByRole('button', { name: /adicionar links rápidos/i });
    fireEvent.click(quickLinksCard);

    // Painel de edição de Links Rápidos deve aparecer ABAIXO dos cards adicionais no DOM
    const quickLinksPanel = screen.getByRole('region', { name: /configurar links rápidos/i });
    expect(quickLinksCard.compareDocumentPosition(quickLinksPanel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText(/ex: drive 6º ano/i), {
      target: { value: 'Drive 7º Ano' },
    });
    fireEvent.change(screen.getByPlaceholderText('https://...'), {
      target: { value: 'https://drive.google.com/drive/my-drive' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^adicionar$/i }));

    expect(saveProfile).toHaveBeenCalledWith(
      'Principal',
      expect.objectContaining({
        customLinks: [
          expect.objectContaining({
            title: 'Drive 7º Ano',
            url: 'https://drive.google.com/drive/my-drive',
          }),
        ],
      })
    );
  });

  it('exibe botão Selecionar do Google Drive no editor inline quando Google Picker está ativo', () => {
    setCustomGoogleClientId('1234567890-abc.apps.googleusercontent.com');
    setCustomGoogleApiKey('AIzaPickerKey');

    const { rerender } = render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={true}
      />
    );

    act(() => {
      __setGoogleAuthForTests({
        accessToken: 'tok-123',
        email: 'coordenacao@escola.sp.gov.br',
        expiresAt: Date.now() + 3600_000,
      });
    });

    rerender(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={true}
      />
    );

    expect(screen.getByText('coordenacao@escola.sp.gov.br')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /adicionar acompanhamento tutoria/i }));
    expect(screen.getByRole('button', { name: /selecionar do google drive/i })).toBeInTheDocument();
  });

  it('permite selecionar planilha e formulário pelo Google Drive Picker sem abrir o painel até clicar em Abrir Painel', async () => {
    setCustomGoogleClientId('1234567890-abc.apps.googleusercontent.com');
    setCustomGoogleApiKey('AIzaPickerKey');

    const saveProfile = vi.fn();
    const onLoad = vi.fn();
    const pickerCalls = [];

    const originalGoogle = window.google;
    const setupFakePicker = (pickedDoc) => {
      class FakeDocsView {
        constructor(viewId) {
          this.viewId = viewId;
          this.mimeTypes = '';
        }
        setIncludeFolders() { return this; }
        setSelectFolderEnabled() { return this; }
        setMimeTypes(v) { this.mimeTypes = v; pickerCalls.push(v); return this; }
        setOwnedByMe() { return this; }
        setEnableDrives() { return this; }
        setMode() { return this; }
        setLabel() { return this; }
        setQuery() { return this; }
      }
      class FakePickerBuilder {
        setTitle() { return this; }
        setLocale() { return this; }
        setOAuthToken() { return this; }
        setDeveloperKey() { return this; }
        setAppId() { return this; }
        setOrigin() { return this; }
        addView() { return this; }
        enableFeature() { return this; }
        setCallback(cb) { this.cb = cb; return this; }
        build() {
          return {
            setVisible: () => {
              this.cb({
                action: 'picked',
                docs: [pickedDoc],
              });
            },
          };
        }
      }
      window.google = {
        picker: {
          ViewId: { DOCS: 'docs', SPREADSHEETS: 'spreadsheets' },
          DocsViewMode: { LIST: 'list' },
          Feature: { SUPPORT_DRIVES: 'support_drives' },
          Response: { ACTION: 'action', DOCUMENTS: 'docs' },
          Action: { PICKED: 'picked', CANCEL: 'cancel' },
          Document: { ID: 'id', NAME: 'name', URL: 'url', MIME_TYPE: 'mimeType' },
          DocsView: FakeDocsView,
          PickerBuilder: FakePickerBuilder,
        },
      };
    };

    try {
      act(() => {
        __setGoogleAuthForTests({
          accessToken: 'tok-drive-picker',
          email: 'gestor@escola.sp.gov.br',
          expiresAt: Date.now() + 3600_000,
        });
      });

      render(
        <OnboardingLoginView
          {...defaultProps}
          hasLgpdConsent={true}
          isSetupOpen={true}
          saveProfile={saveProfile}
          onLoad={onLoad}
        />
      );

      // 1) Seleciona Planilha de Tutoria diretamente pelo botão "Escolher no Drive" do card
      setupFakePicker({
        id: 'TUTORIA_DRIVE_ID',
        name: 'Tutoria 2026',
        mimeType: 'application/vnd.google-apps.spreadsheet',
      });
      const driveButtons = screen.getAllByRole('button', { name: /escolher no drive/i });
      fireEvent.click(driveButtons[0]);

      await waitFor(() => {
        expect(screen.getByText('Tutoria 2026')).toBeInTheDocument();
      });
      // Não pode abrir o painel automaticamente ao selecionar a planilha
      expect(onLoad).not.toHaveBeenCalled();

      // 2) Seleciona Formulário (Google Forms) pelo Picker
      setupFakePicker({
        id: 'FORM_DRIVE_ID',
        name: 'Formulário de Tutoria 2026',
        url: 'https://docs.google.com/forms/d/FORM_DRIVE_ID/edit',
        mimeType: 'application/vnd.google-apps.form',
      });
      const updatedDriveButtons = screen.getAllByRole('button', { name: /escolher no drive/i });
      fireEvent.click(updatedDriveButtons[updatedDriveButtons.length - 1]);

      await waitFor(() => {
        expect(screen.getByText('Formulário de Tutoria 2026')).toBeInTheDocument();
      });
      // Confirma que o Picker recebeu o MIME type de Google Forms
      expect(pickerCalls.some((m) => m.includes('application/vnd.google-apps.form'))).toBe(true);
      // Continua sem abrir o painel automaticamente
      expect(onLoad).not.toHaveBeenCalled();

      // 3) Só chama onLoad quando o usuário clica em "Abrir Painel"
      fireEvent.click(screen.getByRole('button', { name: /abrir painel/i }));
      expect(onLoad).toHaveBeenCalledTimes(1);
      expect(onLoad).toHaveBeenCalledWith(
        expect.objectContaining({
          studentsUrl: 'https://docs.google.com/spreadsheets/d/TUTORIA_DRIVE_ID/edit',
          formLink: 'https://docs.google.com/forms/d/FORM_DRIVE_ID/edit',
        })
      );
    } finally {
      window.google = originalGoogle;
      clearGoogleAuthSession();
    }
  });

  it('permite criar novo período inline no topo da tela de arquivos', () => {
    const changeProfile = vi.fn();
    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={true}
        changeProfile={changeProfile}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /novo período/i }));
    const input = screen.getByPlaceholderText('Ex: Ensino Médio');
    fireEvent.change(input, { target: { value: 'Ensino Médio' } });
    fireEvent.click(screen.getByRole('button', { name: /^salvar$/i }));

    expect(changeProfile).toHaveBeenCalledWith('Ensino Médio');
  });

  it('exibe as informações ativas nos cards quando aberto de dentro do painel (hasActiveDashboard=true)', () => {
    const onReturnToDashboard = vi.fn();
    const onLoad = vi.fn();
    const activeProfiles = {
      Principal: {
        ...emptyProfiles.Principal,
        studentsUrl: 'https://docs.google.com/spreadsheets/d/TUTORIA_123/edit',
        conceitoUrl: 'https://docs.google.com/spreadsheets/d/MAPAO_456/edit',
        disciplinaUrl: 'https://docs.google.com/spreadsheets/d/DISC_789/edit',
        sheetLabels: {
          studentsUrl: 'TutorDash - Acompanhamento Tutoria',
          conceitoUrl: 'Mapão SED 2026',
        },
      },
    };

    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={true}
        hasActiveDashboard={true}
        onReturnToDashboard={onReturnToDashboard}
        profiles={activeProfiles}
        onLoad={onLoad}
      />
    );

    expect(screen.getByText(/arquivos ativos do período/i)).toBeInTheDocument();
    expect(screen.getByText(/base ativa/i)).toBeInTheDocument();
    expect(screen.getByText('2/4 ativos')).toBeInTheDocument();
    expect(screen.getByText('TutorDash - Acompanhamento Tutoria')).toBeInTheDocument();
    expect(screen.getByText('Mapão SED 2026')).toBeInTheDocument();

    // Planilhas complementares já vêm expandidas quando há itens ativos
    expect(screen.getByText('Descritores Prova Paulista')).toBeInTheDocument();

    // Permite voltar ao painel diretamente
    fireEvent.click(screen.getByRole('button', { name: /voltar ao painel/i }));
    expect(onReturnToDashboard).toHaveBeenCalledTimes(1);

    // Botão principal muda para "Atualizar Painel"
    fireEvent.click(screen.getByRole('button', { name: /atualizar painel/i }));
    expect(onLoad).toHaveBeenCalledTimes(1);
  });

  it('seleciona todos os 4 arquivos de uma vez no Google Picker e identifica cada card automaticamente sem abrir o painel', async () => {
    setCustomGoogleClientId('1234567890-abc.apps.googleusercontent.com');
    setCustomGoogleApiKey('AIzaPickerKey');

    const saveProfile = vi.fn();
    const onLoad = vi.fn();
    const enabledFeatures = [];
    const originalGoogle = window.google;

    class FakeDocsView {
      setIncludeFolders() { return this; }
      setSelectFolderEnabled() { return this; }
      setMimeTypes() { return this; }
      setOwnedByMe() { return this; }
      setEnableDrives() { return this; }
      setMode() { return this; }
      setLabel() { return this; }
      setQuery() { return this; }
    }

    class FakePickerBuilder {
      setTitle() { return this; }
      setLocale() { return this; }
      setOAuthToken() { return this; }
      setDeveloperKey() { return this; }
      setAppId() { return this; }
      setOrigin() { return this; }
      setSize() { return this; }
      addView() { return this; }
      enableFeature(f) { enabledFeatures.push(f); return this; }
      setCallback(cb) { this.cb = cb; return this; }
      build() {
        return {
          setVisible: () => {
            this.cb({
              action: 'picked',
              docs: [
                {
                  id: 'ID_CONSELHO',
                  name: 'TutorDash - Conselho de Classe - Ensino Médio',
                  mimeType: 'application/vnd.google-apps.spreadsheet',
                },
                {
                  id: 'ID_PROVA',
                  name: 'TutorDash - Prova Paulista -EM',
                  mimeType: 'application/vnd.google-apps.spreadsheet',
                },
                {
                  id: 'ID_FORM',
                  name: 'Tutordash - Anotações - Ensino Médio',
                  url: 'https://docs.google.com/forms/d/ID_FORM/edit',
                  mimeType: 'application/vnd.google-apps.form',
                },
                {
                  id: 'ID_TUTORIA',
                  name: 'TutorDash - Acompanhamento Tutoria - Ensino Médio',
                  mimeType: 'application/vnd.google-apps.spreadsheet',
                },
              ],
            });
          },
        };
      }
    }

    window.google = {
      picker: {
        ViewId: { DOCS: 'docs', SPREADSHEETS: 'spreadsheets' },
        DocsViewMode: { LIST: 'list' },
        Feature: {
          SUPPORT_DRIVES: 'support_drives',
          MULTISELECT_ENABLED: 'multiselect_enabled',
        },
        Response: { ACTION: 'action', DOCUMENTS: 'docs' },
        Action: { PICKED: 'picked', CANCEL: 'cancel' },
        Document: { ID: 'id', NAME: 'name', URL: 'url', MIME_TYPE: 'mimeType' },
        DocsView: FakeDocsView,
        PickerBuilder: FakePickerBuilder,
      },
    };

    try {
      act(() => {
        __setGoogleAuthForTests({
          accessToken: 'tok-multi',
          email: 'gestor@escola.sp.gov.br',
          expiresAt: Date.now() + 3600_000,
        });
      });

      render(
        <OnboardingLoginView
          {...defaultProps}
          hasLgpdConsent={true}
          isSetupOpen={true}
          saveProfile={saveProfile}
          onLoad={onLoad}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /selecionar arquivos do drive/i }));

      await waitFor(() => {
        expect(screen.getByText('4/4 conectados')).toBeInTheDocument();
      });

      expect(enabledFeatures).toContain('multiselect_enabled');
      expect(screen.getByText('TutorDash - Acompanhamento Tutoria - Ensino Médio')).toBeInTheDocument();
      expect(screen.getByText('TutorDash - Conselho de Classe - Ensino Médio')).toBeInTheDocument();
      expect(screen.getByText('TutorDash - Prova Paulista -EM')).toBeInTheDocument();
      expect(screen.getByText('Tutordash - Anotações - Ensino Médio')).toBeInTheDocument();
      expect(screen.getByText(/4 arquivos identificados e validados automaticamente nos cards/i)).toBeInTheDocument();

      // Não abre o painel automaticamente
      expect(onLoad).not.toHaveBeenCalled();

      // Só abre ao clicar em Abrir Painel
      fireEvent.click(screen.getByRole('button', { name: /abrir painel/i }));
      expect(onLoad).toHaveBeenCalledTimes(1);
      expect(onLoad).toHaveBeenCalledWith(
        expect.objectContaining({
          studentsUrl: 'https://docs.google.com/spreadsheets/d/ID_TUTORIA/edit',
          conceitoUrl: 'https://docs.google.com/spreadsheets/d/ID_CONSELHO/edit',
          provaUrl: 'https://docs.google.com/spreadsheets/d/ID_PROVA/edit',
          formLink: 'https://docs.google.com/forms/d/ID_FORM/edit',
        })
      );
    } finally {
      window.google = originalGoogle;
      clearGoogleAuthSession();
    }
  });

  it('bloqueia planilha incompatível no Raio-X Estrutural e abre InvalidDocumentModal sem salvar', async () => {
    vi.spyOn(api, 'validateDocumentForSlot').mockResolvedValueOnce({
      valid: false,
      expectedType: 'studentsUrl',
      detectedType: null,
      reasonCode: 'INVALID_STRUCTURE',
      missingChecks: ['Não encontramos colunas de Aluno/Tutorado e Tutor/Professor na estrutura'],
      summary: 'Esta planilha não é compatível com "Acompanhamento Tutoria".',
      fileName: 'Controle Financeiro',
    });

    const saveProfile = vi.fn();
    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={true}
        saveProfile={saveProfile}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /adicionar acompanhamento tutoria/i }));
    const input = screen.getByLabelText(/link para acompanhamento tutoria/i);
    fireEvent.change(input, {
      target: { value: 'https://docs.google.com/spreadsheets/d/FINANCEIRO_999/edit' },
    });
    fireEvent.click(screen.getByRole('button', { name: /confirmar/i }));

    await waitFor(() => {
      expect(screen.getByText('Documento incompatível com este card')).toBeInTheDocument();
    });

    expect(saveProfile).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /abrir painel/i })).toBeDisabled();
  });

  it('oferece botão Mover para o card correto com 1 clique quando planilha é válida para outro card', async () => {
    const conselhoUrl = 'https://docs.google.com/spreadsheets/d/CONSELHO_WRONG_SLOT/edit';
    vi.spyOn(api, 'validateDocumentForSlot').mockResolvedValueOnce({
      valid: false,
      expectedType: 'studentsUrl',
      detectedType: 'conceitoUrl',
      reasonCode: 'WRONG_DOCUMENT_TYPE',
      missingChecks: ['Não encontramos colunas de Aluno/Tutorado e Tutor/Professor na estrutura'],
      summary: 'Esta planilha não corresponde a Acompanhamento Tutoria. Identificamos que ela é do tipo Conselho de Classe.',
      fileName: 'TutorDash - Conselho de Classe - EM',
    });

    const saveProfile = vi.fn();
    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={true}
        saveProfile={saveProfile}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /adicionar acompanhamento tutoria/i }));
    const input = screen.getByLabelText(/link para acompanhamento tutoria/i);
    fireEvent.change(input, { target: { value: conselhoUrl } });
    fireEvent.click(screen.getByRole('button', { name: /confirmar/i }));

    await waitFor(() => {
      expect(screen.getByText('Arquivo pertence a outro card')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /mover para conselho de classe/i }));

    expect(saveProfile).toHaveBeenCalledWith(
      'Principal',
      expect.objectContaining({
        studentsUrl: '',
        conceitoUrl: conselhoUrl,
      })
    );
    expect(screen.getByText('TutorDash - Conselho de Classe - EM')).toBeInTheDocument();
  });

  it('bloqueia link que não é Google Forms no card Formulário de Anotações', () => {
    const saveProfile = vi.fn();
    render(
      <OnboardingLoginView
        {...defaultProps}
        hasLgpdConsent={true}
        isSetupOpen={true}
        saveProfile={saveProfile}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /adicionar formulário de anotações/i }));
    const input = screen.getByLabelText(/link para formulário de anotações/i);
    fireEvent.change(input, {
      target: { value: 'https://docs.google.com/spreadsheets/d/NAO_E_FORM/edit' },
    });

    expect(screen.getByText(/este card aceita apenas google forms/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /confirmar/i }));
    expect(saveProfile).not.toHaveBeenCalled();
  });
});
