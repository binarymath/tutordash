import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import InvalidDocumentModal from './InvalidDocumentModal';

describe('InvalidDocumentModal', () => {
  it('não renderiza quando fechado ou sem itens', () => {
    const { container: c1 } = render(<InvalidDocumentModal isOpen={false} items={[]} />);
    expect(c1.firstChild).toBeNull();
  });

  it('exibe modal de troca inteligente com botão de 1 clique quando arquivo pertence a outro card', () => {
    const onMoveToCard = vi.fn();
    const onClose = vi.fn();
    const item = {
      expectedType: 'studentsUrl',
      detectedType: 'conceitoUrl',
      reasonCode: 'WRONG_DOCUMENT_TYPE',
      fileName: 'TutorDash - Conselho de Classe - Modelo',
      url: 'https://docs.google.com/spreadsheets/d/CONSELHO_1/edit',
      summary: 'Esta planilha não corresponde a Acompanhamento Tutoria. Identificamos que ela é do tipo Conselho de Classe.',
      missingChecks: ['Não encontramos colunas de Aluno/Tutorado e Tutor/Professor na estrutura'],
    };

    render(
      <InvalidDocumentModal
        isOpen={true}
        items={[item]}
        onClose={onClose}
        onMoveToCard={onMoveToCard}
      />
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Arquivo pertence a outro card')).toBeInTheDocument();
    expect(screen.getByText('TutorDash - Conselho de Classe - Modelo')).toBeInTheDocument();

    const moveBtn = screen.getByRole('button', { name: /mover para conselho de classe/i });
    fireEvent.click(moveBtn);
    expect(onMoveToCard).toHaveBeenCalledWith(item);
  });

  it('exibe checklist do que faltou e requisitos esperados para planilha incompatível', () => {
    const onClose = vi.fn();
    const item = {
      expectedType: 'studentsUrl',
      detectedType: null,
      reasonCode: 'INVALID_STRUCTURE',
      fileName: 'Controle Financeiro 2026',
      url: 'https://docs.google.com/spreadsheets/d/FIN_1/edit',
      summary: 'Esta planilha não é compatível com "Acompanhamento Tutoria".',
      missingChecks: ['Não encontramos colunas de Aluno/Tutorado e Tutor/Professor na estrutura'],
    };

    const { container } = render(
      <InvalidDocumentModal isOpen={true} items={[item]} onClose={onClose} />
    );

    expect(screen.getByText('Documento incompatível com este card')).toBeInTheDocument();
    expect(screen.getByText('Controle Financeiro 2026')).toBeInTheDocument();
    expect(screen.getByText(/o que o card acompanhamento tutoria espera/i)).toBeInTheDocument();

    // Não usa verde
    expect(container.innerHTML).not.toMatch(/emerald-|green-|teal-/);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
