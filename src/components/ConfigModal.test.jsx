// src/components/ConfigModal.test.jsx
// Testes abrangentes do ConfigModal — renderização, inputs, salvar,
// perfis múltiplos, criação de perfil e loading state.

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import ConfigModal from './ConfigModal';
import * as api from '../services/api';
import { __setGoogleAuthForTests, clearGoogleAuthSession, setCustomGoogleClientId } from '../services/googleAuth';

// ── Dados de teste ────────────────────────────────────────────────────────────

const defaultProfiles = {
  Principal: {
    studentsUrl: 'https://sheet.example/students',
    notesUrl: 'https://sheet.example/notes',
    provaUrl: 'https://sheet.example/prova',
    conceitoUrl: 'https://sheet.example/conceito',
    formLink: 'https://forms.google.com/abc',
  },
};

const defaultProps = {
  activeProfile: 'Principal',
  profiles: defaultProfiles,
  changeProfile: vi.fn(),
  saveProfile: vi.fn(),
  onClose: vi.fn(),
  onLoad: vi.fn(),
  isLoading: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  // Garante que window.prompt retorna null por padrão
  global.prompt = vi.fn().mockReturnValue(null);
});

// ── Renderização base ─────────────────────────────────────────────────────────

describe('ConfigModal — renderização', () => {
  it('exibe o título "Configuração 360º"', () => {
    render(<ConfigModal {...defaultProps} />);
    expect(screen.getByText(/configuração 360º/i)).toBeInTheDocument();
  });

  it('exibe botão de fechar', () => {
    render(<ConfigModal {...defaultProps} />);
    expect(screen.getAllByRole('button')[0]).toBeInTheDocument();
  });

  it('chama onClose ao clicar no botão X', () => {
    const onClose = vi.fn();
    render(<ConfigModal {...defaultProps} onClose={onClose} />);
    fireEvent.click(screen.getAllByRole('button')[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('exibe labels de configuração', () => {
    render(<ConfigModal {...defaultProps} />);
    expect(screen.getByText(/tutoria/i)).toBeInTheDocument();
    expect(screen.getByText(/planilha de anotações/i)).toBeInTheDocument();
    expect(screen.getByText(/prova paulista/i)).toBeInTheDocument();
    expect(screen.getByText(/histórico bimestral/i)).toBeInTheDocument();
  });
});

// ── Inputs de URL ─────────────────────────────────────────────────────────────

describe('ConfigModal — inputs de URL', () => {
  it('pré-preenche o campo de Tutoria com a URL salva', () => {
    render(<ConfigModal {...defaultProps} />);
    const input = screen.getByPlaceholderText(/link \(qualquer ficheiro sheets\)/i);
    expect(input.value).toBe('https://sheet.example/students');
  });

  it('pré-preenche o campo de Anotações', () => {
    render(<ConfigModal {...defaultProps} />);
    const inputs = screen.getAllByPlaceholderText(/link\.\.\./i);
    expect(inputs[0].value).toBe('https://sheet.example/notes');
  });

  it('pré-preenche o campo de Prova Paulista', () => {
    render(<ConfigModal {...defaultProps} />);
    const inputs = screen.getAllByPlaceholderText(/link\.\.\./i);
    expect(inputs[1].value).toBe('https://sheet.example/prova');
  });

  it('pré-preenche o campo de Histórico Bimestral', () => {
    render(<ConfigModal {...defaultProps} />);
    const input = screen.getByPlaceholderText(/link da folha de cálculo/i);
    expect(input.value).toBe('https://sheet.example/conceito');
  });

  it('pré-preenche o campo de Link do Forms', () => {
    render(<ConfigModal {...defaultProps} />);
    const formInput = screen.getByPlaceholderText(/cole o link do seu google forms/i);
    expect(formInput.value).toBe('https://forms.google.com/abc');
  });

  it('atualiza o campo de Tutoria ao digitar', () => {
    render(<ConfigModal {...defaultProps} />);
    const input = screen.getByPlaceholderText(/link \(qualquer ficheiro sheets\)/i);
    fireEvent.change(input, { target: { value: 'https://nova-url.com' } });
    expect(input.value).toBe('https://nova-url.com');
  });

  it('atualiza o campo de Anotações ao digitar', () => {
    render(<ConfigModal {...defaultProps} />);
    const inputs = screen.getAllByPlaceholderText(/link\.\.\./i);
    fireEvent.change(inputs[0], { target: { value: 'https://notas-url.com' } });
    expect(inputs[0].value).toBe('https://notas-url.com');
  });

  it('atualiza o campo de Prova Paulista ao digitar', () => {
    render(<ConfigModal {...defaultProps} />);
    const inputs = screen.getAllByPlaceholderText(/link\.\.\./i);
    fireEvent.change(inputs[1], { target: { value: 'https://prova-url.com' } });
    expect(inputs[1].value).toBe('https://prova-url.com');
  });

  it('atualiza o campo de Conceito ao digitar', () => {
    render(<ConfigModal {...defaultProps} />);
    const input = screen.getByPlaceholderText(/link da folha de cálculo/i);
    fireEvent.change(input, { target: { value: 'https://conceito-url.com' } });
    expect(input.value).toBe('https://conceito-url.com');
  });

  it('atualiza o campo de Forms ao digitar', () => {
    render(<ConfigModal {...defaultProps} />);
    const formInput = screen.getByPlaceholderText(/cole o link do seu google forms/i);
    fireEvent.change(formInput, { target: { value: 'https://forms.google.com/xyz' } });
    expect(formInput.value).toBe('https://forms.google.com/xyz');
  });
});

// ── Botão Salvar e Sincronizar ────────────────────────────────────────────────

describe('ConfigModal — botão Salvar', () => {
  it('está habilitado quando studentsUrl está preenchida', () => {
    render(<ConfigModal {...defaultProps} />);
    const saveBtn = screen.getByText(/salvar e sincronizar/i).closest('button');
    expect(saveBtn).not.toBeDisabled();
  });

  it('está desabilitado quando studentsUrl está vazia', () => {
    const profiles = { Principal: { studentsUrl: '', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '' } };
    render(<ConfigModal {...defaultProps} profiles={profiles} />);
    const saveBtn = screen.getByText(/salvar e sincronizar/i).closest('button');
    expect(saveBtn).toBeDisabled();
  });

  it('está desabilitado quando isLoading=true', () => {
    render(<ConfigModal {...defaultProps} isLoading={true} />);
    const allBtns = screen.getAllByRole('button');
    const saveBtn = allBtns[allBtns.length - 1];
    expect(saveBtn).toBeDisabled();
  });

  it('chama saveProfile, onLoad (com a configuração salva) e onClose ao salvar', () => {
    const saveProfile = vi.fn();
    const onLoad = vi.fn();
    const onClose = vi.fn();
    render(<ConfigModal {...defaultProps} saveProfile={saveProfile} onLoad={onLoad} onClose={onClose} />);
    fireEvent.click(screen.getByText(/salvar e sincronizar/i).closest('button'));
    expect(saveProfile).toHaveBeenCalledWith('Principal', expect.objectContaining({
      studentsUrl: 'https://sheet.example/students',
    }));
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(onLoad).toHaveBeenCalledWith(expect.objectContaining({
      studentsUrl: 'https://sheet.example/students',
    }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('salva com dados editados no formulário', () => {
    const saveProfile = vi.fn();
    render(<ConfigModal {...defaultProps} saveProfile={saveProfile} />);
    const input = screen.getByPlaceholderText(/link \(qualquer ficheiro sheets\)/i);
    fireEvent.change(input, { target: { value: 'https://editada.com' } });
    fireEvent.click(screen.getByText(/salvar e sincronizar/i).closest('button'));
    expect(saveProfile).toHaveBeenCalledWith('Principal', expect.objectContaining({
      studentsUrl: 'https://editada.com',
    }));
  });
});

// ── Tabs de perfis ────────────────────────────────────────────────────────────

describe('ConfigModal — tabs de perfis', () => {
  it('exibe a tab do perfil ativo', () => {
    render(<ConfigModal {...defaultProps} />);
    expect(screen.getByText('Principal')).toBeInTheDocument();
  });

  it('exibe múltiplos perfis como tabs', () => {
    const multiProfiles = {
      Principal: { studentsUrl: 'https://a.com', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '' },
      Secundário: { studentsUrl: 'https://b.com', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '' },
    };
    render(<ConfigModal {...defaultProps} profiles={multiProfiles} />);
    expect(screen.getByText('Principal')).toBeInTheDocument();
    expect(screen.getByText('Secundário')).toBeInTheDocument();
  });

  it('chama changeProfile ao clicar em outra tab', () => {
    const changeProfile = vi.fn();
    const multiProfiles = {
      Principal: { studentsUrl: 'https://a.com', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '' },
      Secundário: { studentsUrl: 'https://b.com', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '' },
    };
    render(<ConfigModal {...defaultProps} profiles={multiProfiles} changeProfile={changeProfile} />);
    fireEvent.click(screen.getByText('Secundário'));
    expect(changeProfile).toHaveBeenCalledWith('Secundário');
  });

  it('exibe botão "+" para criar novo perfil', () => {
    render(<ConfigModal {...defaultProps} />);
    expect(screen.getByTitle('Novo Perfil')).toBeInTheDocument();
  });

  it('abre modal discreto ao clicar no botão "+"', () => {
    render(<ConfigModal {...defaultProps} />);
    fireEvent.click(screen.getByTitle('Novo Perfil'));
    expect(screen.getByText('Novo Período')).toBeInTheDocument();
  });

  it('não cria perfil quando modal é cancelado', () => {
    const changeProfile = vi.fn();
    const saveProfile = vi.fn();
    render(<ConfigModal {...defaultProps} changeProfile={changeProfile} saveProfile={saveProfile} />);
    fireEvent.click(screen.getByTitle('Novo Perfil'));
    fireEvent.click(screen.getByRole('button', { name: /cancelar/i }));
    expect(changeProfile).not.toHaveBeenCalled();
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it('cria novo perfil quando preenchido e confirmado no modal discreto', () => {
    const changeProfile = vi.fn();
    render(<ConfigModal {...defaultProps} changeProfile={changeProfile} />);
    fireEvent.click(screen.getByTitle('Novo Perfil'));
    const input = screen.getByPlaceholderText('Ex: Ensino Médio');
    fireEvent.change(input, { target: { value: 'Novo Perfil' } });
    fireEvent.click(screen.getByRole('button', { name: /^Salvar$/i }));
    expect(changeProfile).toHaveBeenCalledWith('Novo Perfil');
  });

  it('permite renomear período existente chamando renameProfile via modal discreto', () => {
    const renameProfile = vi.fn();
    render(<ConfigModal {...defaultProps} renameProfile={renameProfile} />);
    const renameBtn = screen.getByTitle('Renomear período "Principal"');
    expect(renameBtn).toBeInTheDocument();
    fireEvent.click(renameBtn);

    expect(screen.getByText('Renomear Período')).toBeInTheDocument();
    const input = screen.getByPlaceholderText('Ex: Ensino Médio');
    fireEvent.change(input, { target: { value: 'Ensino Médio' } });
    fireEvent.click(screen.getByRole('button', { name: /^Salvar$/i }));
    expect(renameProfile).toHaveBeenCalledWith('Principal', 'Ensino Médio');
  });
});

// ── Troca de perfil ativo ─────────────────────────────────────────────────────

describe('ConfigModal — troca de perfil ativo', () => {
  it('atualiza os inputs quando o perfil ativo muda via props', () => {
    const multiProfiles = {
      Principal: { studentsUrl: 'https://a.com', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '' },
      Secundário: { studentsUrl: 'https://b.com', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '' },
    };
    const { rerender } = render(
      <ConfigModal {...defaultProps} profiles={multiProfiles} activeProfile="Principal" />
    );
    expect(screen.getByPlaceholderText(/link \(qualquer ficheiro sheets\)/i).value).toBe('https://a.com');

    rerender(
      <ConfigModal {...defaultProps} profiles={multiProfiles} activeProfile="Secundário" />
    );
    expect(screen.getByPlaceholderText(/link \(qualquer ficheiro sheets\)/i).value).toBe('https://b.com');
  });

  it('salva o perfil atual antes de mudar para outra tab', () => {
    const saveProfile = vi.fn();
    const changeProfile = vi.fn();
    const multiProfiles = {
      Principal: { studentsUrl: 'https://a.com', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '', disciplinaUrl: '', customLinks: [] },
      Secundário: { studentsUrl: 'https://b.com', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '', disciplinaUrl: '', customLinks: [] },
    };
    render(
      <ConfigModal
        {...defaultProps}
        profiles={multiProfiles}
        activeProfile="Principal"
        saveProfile={saveProfile}
        changeProfile={changeProfile}
      />
    );

    fireEvent.click(screen.getByText('Secundário'));
    expect(saveProfile).toHaveBeenCalledWith('Principal', expect.any(Object));
    expect(changeProfile).toHaveBeenCalledWith('Secundário');
  });

  it('exibe o campo de Planilha de Disciplinas isolado do período', () => {
    render(<ConfigModal {...defaultProps} />);
    expect(screen.getByPlaceholderText(/link planilha disciplinas/i)).toBeInTheDocument();
  });
});

// ── Formato unificado (oculta card "2. Planilha de Anotações") ────────────────

describe('ConfigModal — planilha unificada', () => {
  it('oculta o card "2. Planilha de Anotações" quando o link de Tutoria é do formato unificado e limpa notesUrl ao salvar', async () => {
    const unifiedUrl = 'https://docs.google.com/spreadsheets/d/1g4zBCqpBRn_gSguFpsiTAEe_H8YpILm3Yap25gQK80g/edit';
    const inspectSpy = vi.spyOn(api, 'inspectStudentsSpreadsheetFormat').mockResolvedValue(true);
    const isUnifiedSpy = vi.spyOn(api, 'isUnifiedStudentsUrl').mockReturnValue(false);

    const saveProfile = vi.fn();
    const profiles = {
      EF2027: {
        studentsUrl: unifiedUrl,
        notesUrl: 'https://sheet.example/old-notes',
        provaUrl: '',
        conceitoUrl: '',
        formLink: '',
      },
    };

    render(
      <ConfigModal
        {...defaultProps}
        activeProfile="EF2027"
        profiles={profiles}
        saveProfile={saveProfile}
      />
    );

    await waitFor(() => {
      expect(screen.queryByText(/2\. planilha de anotações/i)).not.toBeInTheDocument();
    });
    expect(screen.getByText(/planilha unificada detectada/i)).toBeInTheDocument();
    expect(screen.getByText('1/4 Links OK')).toBeInTheDocument();

    fireEvent.click(screen.getByText(/salvar e sincronizar/i).closest('button'));
    expect(saveProfile).toHaveBeenCalledWith('EF2027', expect.objectContaining({
      studentsUrl: unifiedUrl,
      notesUrl: '',
    }));

    inspectSpy.mockRestore();
    isUnifiedSpy.mockRestore();
  });

  it('volta a exibir o card "2. Planilha de Anotações" ao trocar para um link de formato legado', async () => {
    const unifiedUrl = 'https://docs.google.com/spreadsheets/d/UNIFIED_ONLY/edit';
    const legacyUrl = 'https://docs.google.com/spreadsheets/d/LEGACY_SHEET/edit';
    const isUnifiedSpy = vi.spyOn(api, 'isUnifiedStudentsUrl').mockImplementation((u) => u === unifiedUrl);
    const inspectSpy = vi.spyOn(api, 'inspectStudentsSpreadsheetFormat').mockResolvedValue(false);

    const profiles = {
      EF2027: { studentsUrl: unifiedUrl, notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '' },
    };

    render(<ConfigModal {...defaultProps} activeProfile="EF2027" profiles={profiles} />);
    expect(screen.queryByText(/2\. planilha de anotações/i)).not.toBeInTheDocument();

    const studentsInput = screen.getByPlaceholderText(/link \(qualquer ficheiro sheets\)/i);
    fireEvent.change(studentsInput, { target: { value: legacyUrl } });

    await waitFor(() => {
      expect(screen.getByText(/2\. planilha de anotações/i)).toBeInTheDocument();
    });

    inspectSpy.mockRestore();
    isUnifiedSpy.mockRestore();
  });

  it('exibe controle de conexão Google OAuth para planilhas privadas e reflete estado conectado', () => {
    setCustomGoogleClientId('');
    clearGoogleAuthSession();

    const { rerender } = render(<ConfigModal {...defaultProps} />);
    expect(screen.getByText(/acesso a planilhas privadas \(google\)/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /configurar google oauth/i })).toBeInTheDocument();

    act(() => {
      __setGoogleAuthForTests({
        accessToken: 'token-abc',
        email: 'gestor@escola.sp.gov.br',
        expiresAt: Date.now() + 3600_000,
      });
    });

    rerender(<ConfigModal {...defaultProps} />);
    expect(screen.getByText(/gestor@escola\.sp\.gov\.br/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /desconectar/i })).toBeInTheDocument();

    act(() => {
      clearGoogleAuthSession();
    });
  });
});
