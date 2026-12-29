import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PermissionDeniedModal from './PermissionDeniedModal';

const sampleDocs = [
  {
    key: 'studentsUrl',
    sourceTitle: 'Acompanhamento Tutoria',
    fileName: 'TutorDash - Acompanhamento Tutoria - Modelo',
    url: 'https://docs.google.com/spreadsheets/d/SHEET_1/edit',
    reason: 'PERMISSION_DENIED',
  },
  {
    key: 'conceitoUrl',
    sourceTitle: 'Conselho de Classe',
    fileName: 'TutorDash - Conselho de Classe - Modelo',
    url: 'https://docs.google.com/spreadsheets/d/SHEET_2/edit',
    reason: 'NOT_FOUND',
  },
  {
    key: 'provaUrl',
    sourceTitle: 'Prova Paulista',
    fileName: 'Google Sheets vinculado',
    url: 'https://docs.google.com/spreadsheets/d/SHEET_3/edit',
    reason: 'APP_NOT_AUTHORIZED',
  },
];

describe('PermissionDeniedModal', () => {
  it('não renderiza quando fechado ou sem documentos', () => {
    const { container: c1 } = render(
      <PermissionDeniedModal isOpen={false} documents={sampleDocs} />
    );
    expect(c1.firstChild).toBeNull();

    const { container: c2 } = render(
      <PermissionDeniedModal isOpen={true} documents={[]} />
    );
    expect(c2.firstChild).toBeNull();
  });

  it('exibe título claro e lista todos os documentos sem permissão com conta conectada', () => {
    render(
      <PermissionDeniedModal
        isOpen={true}
        documents={sampleDocs}
        connectedEmail="professor@escola.sp.gov.br"
        isConnected={true}
        hasClientId={true}
        onClose={vi.fn()}
        onOpenSettings={vi.fn()}
        onSwitchAccount={vi.fn()}
      />
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Você não tem permissão para acessar')).toBeInTheDocument();
    expect(screen.getByText(/os 3 documentos listados abaixo/i)).toBeInTheDocument();
    expect(screen.getByText(/professor@escola\.sp\.gov\.br/i)).toBeInTheDocument();
    expect(screen.getByText('3 arquivos')).toBeInTheDocument();

    // Lista todos os 3 documentos
    expect(screen.getByText('Acompanhamento Tutoria')).toBeInTheDocument();
    expect(screen.getByText('TutorDash - Acompanhamento Tutoria - Modelo')).toBeInTheDocument();
    expect(screen.getByText('Conselho de Classe')).toBeInTheDocument();
    expect(screen.getByText('TutorDash - Conselho de Classe - Modelo')).toBeInTheDocument();
    expect(screen.getByText('Prova Paulista')).toBeInTheDocument();

    // Badges de motivo
    expect(screen.getByText('Sem permissão nesta conta')).toBeInTheDocument();
    expect(screen.getByText('Não compartilhado com esta conta')).toBeInTheDocument();
    expect(screen.getByText('Não autorizado no seletor do Drive')).toBeInTheDocument();

    // Links "Solicitar" apontam para os documentos seguros
    const requestLinks = screen.getAllByRole('link', { name: /Solicitar/i });
    expect(requestLinks).toHaveLength(3);
    expect(requestLinks[0]).toHaveAttribute('href', 'https://docs.google.com/spreadsheets/d/SHEET_1/edit');
  });

  it('adapta textos para usuário desconectado e chama callbacks de ação corretamente', () => {
    const onClose = vi.fn();
    const onOpenSettings = vi.fn();
    const onSwitchAccount = vi.fn();

    render(
      <PermissionDeniedModal
        isOpen={true}
        documents={[sampleDocs[0]]}
        isConnected={false}
        hasClientId={true}
        isSetupOpen={false}
        onClose={onClose}
        onOpenSettings={onOpenSettings}
        onSwitchAccount={onSwitchAccount}
      />
    );

    expect(screen.getByText('1 arquivo')).toBeInTheDocument();
    expect(screen.getByText(/O documento abaixo é privado ou restrito/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Entrar com Google/i }));
    expect(onSwitchAccount).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Ajustar arquivos/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('fecha ao pressionar Escape ou clicar no botão fechar', () => {
    const onClose = vi.fn();
    render(
      <PermissionDeniedModal
        isOpen={true}
        documents={[sampleDocs[0]]}
        isConnected={true}
        isSetupOpen={true}
        hasClientId={true}
        onClose={onClose}
        onSwitchAccount={vi.fn()}
      />
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Entendi/i }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('não utiliza classes de cor verde no modal', () => {
    const { container } = render(
      <PermissionDeniedModal
        isOpen={true}
        documents={sampleDocs}
        isConnected={true}
        hasClientId={true}
        onClose={vi.fn()}
        onOpenSettings={vi.fn()}
        onSwitchAccount={vi.fn()}
      />
    );

    expect(container.innerHTML).not.toMatch(/emerald-|green-|teal-/);
  });
});
