// src/utils/documentValidator.test.js
// Testes abrangentes do motor de Raio-X Estrutural de Planilhas e Formulários

import { describe, it, expect } from 'vitest';
import {
  validateWorkbookForSlot,
  validateFormDocument,
  detectBestWorkbookSlot,
} from './documentValidator';

const fakeXLSX = {
  utils: {
    sheet_to_json: (ws) => ws || [],
  },
};

const makeWb = (sheetsObj) => ({
  SheetNames: Object.keys(sheetsObj),
  Sheets: sheetsObj,
});

// ── Fixtures realistas dos 5 tipos de planilhas do TutorDash ─────────────────

const tutoriaUnificadaWb = makeWb({
  _CONFIG: [
    ['Turma', 'Ativa'],
    ['6A', 'SIM'],
    ['6B', 'SIM'],
  ],
  Tutores: [
    ['Nome', 'Quantidade de tutorado', 'Limite', 'Endereço de Email'],
    ['Bruno Oliveira', 5, 5, 'bruno@escola.sp.gov.br'],
  ],
  '6A': [
    ['Aluno', 'Tutor', 'Status'],
    ['Lucas Oliveira', 'Bruno Oliveira', 'Ativo'],
    ['Mariana Costa', 'Bruno Oliveira', 'Ativo'],
  ],
  'Respostas - 6A': [
    ['Carimbo de data/hora', 'Turma', 'Aluno', 'Anotação'],
  ],
});

const tutoriaMedioWb = makeWb({
  Tutoria: [
    ['TURMA', 'TUTOR', 'TUTORADO'],
    ['1A', 'Prof Ana', 'João Silva'],
    ['2B', 'Prof Carlos', 'Maria Oliveira'],
  ],
});

const conselhoSedWb = makeWb({
  '3E-3B': [
    ['Registro e Controle do Rendimento Escolar'],
    ['Turma:', '3ª SERIE E'],
    ['Tipo Fechamento:', 'Conselho Terceiro Bimestre'],
    ['ALUNO', 'SITUAÇÃO', 'Matemática', 'Português', 'TF', 'Frequência'],
    ['João Silva', 'Ativo', '8,0', '7,5', '2', '96%'],
    ['Maria Oliveira', 'Ativo', '9,0', '8,5', '0', '100%'],
  ],
});

const provaPaulistaWb = makeWb({
  '8A-2Bim': [
    ['Aluno', 'RA', 'Turma', '(%) Acertos', 'LP', 'MAT', 'CIE', 'HIS'],
    ['João Silva', '123456', '8A', '72%', '8', '7', '6', '9'],
    ['Ana Clara', '654321', '8A', '85%', '9', '8', '9', '8'],
  ],
});

const descritoresWb = makeWb({
  '6A-1B': [
    ['Série', 'Turma', 'Código', 'Disciplina', 'Habilidade', '% Acerto'],
    ['6º Ano', '6A', 'EF06CI01', 'CIÊNCIAS - 8468', 'Classificar misturas', 0.65],
    ['6º Ano', '6A', 'EF06MA01', 'MATEMÁTICA - 1100', 'Comparar números naturais', 0.78],
  ],
});

const itinerarioWb = makeWb({
  '3A-2B': [
    ['Tipo de Ensino', 'Itinerário', 'Componente', 'NR RA', 'Nome', '(%) Participação', '(%) Acertos'],
    ['NOVO_ENSINO_MEDIO', 'HUMANAS', 'APROFUNDAMENTO DE FILOSOFIA - 9921', 101, 'CARLA ELOISA', 1, 1],
    ['NOVO_ENSINO_MEDIO', 'HUMANAS', 'APROFUNDAMENTO DE GEOGRAFIA - 9920', 101, 'CARLA ELOISA', 1, 0.8],
  ],
});

const planilhaFinanceiraWb = makeWb({
  Janeiro: [
    ['Data', 'Descrição', 'Categoria', 'Valor', 'Pago'],
    ['01/03/2026', 'Material escritório', 'Compras', '150,00', 'Sim'],
    ['05/03/2026', 'Energia elétrica', 'Contas', '320,00', 'Não'],
  ],
});

const listaContatosWb = makeWb({
  Contatos: [
    ['Nome', 'Telefone', 'Email', 'Endereço'],
    ['Carlos Alberto', '11999999999', 'carlos@email.com', 'Rua A, 10'],
    ['Fernanda Lima', '11888888888', 'fernanda@email.com', 'Rua B, 20'],
  ],
});

const planilhaVaziaWb = makeWb({
  Sheet1: [['Aluno', 'Tutor', 'Status']],
});

describe('documentValidator — validateWorkbookForSlot (planilhas válidas)', () => {
  it('aprova Acompanhamento Tutoria (modelo unificado multi-abas e modelo Ensino Médio)', () => {
    const r1 = validateWorkbookForSlot(tutoriaUnificadaWb, fakeXLSX, 'studentsUrl');
    expect(r1.valid).toBe(true);
    expect(r1.detectedType).toBe('studentsUrl');

    const r2 = validateWorkbookForSlot(tutoriaMedioWb, fakeXLSX, 'studentsUrl');
    expect(r2.valid).toBe(true);
    expect(r2.detectedType).toBe('studentsUrl');
  });

  it('aprova Conselho de Classe (Mapão SED)', () => {
    const res = validateWorkbookForSlot(conselhoSedWb, fakeXLSX, 'conceitoUrl');
    expect(res.valid).toBe(true);
    expect(res.detectedType).toBe('conceitoUrl');
  });

  it('aprova Prova Paulista', () => {
    const res = validateWorkbookForSlot(provaPaulistaWb, fakeXLSX, 'provaUrl');
    expect(res.valid).toBe(true);
    expect(res.detectedType).toBe('provaUrl');
  });

  it('aprova Descritores Prova Paulista', () => {
    const res = validateWorkbookForSlot(descritoresWb, fakeXLSX, 'disciplinaUrl');
    expect(res.valid).toBe(true);
    expect(res.detectedType).toBe('disciplinaUrl');
  });

  it('aprova Itinerário Digital', () => {
    const res = validateWorkbookForSlot(itinerarioWb, fakeXLSX, 'itinerarioUrl');
    expect(res.valid).toBe(true);
    expect(res.detectedType).toBe('itinerarioUrl');
  });

  it('reconhece assinatura oficial futura na aba _CONFIG com selo isOfficialModel', () => {
    const officialWb = makeWb({
      _CONFIG: [['TIPO_PLANILHA', 'CONSELHO']],
      Dados: [['A', 'B'], ['1', '2']],
    });

    const ok = validateWorkbookForSlot(officialWb, fakeXLSX, 'conceitoUrl');
    expect(ok.valid).toBe(true);
    expect(ok.isOfficialModel).toBe(true);

    const wrongSlot = validateWorkbookForSlot(officialWb, fakeXLSX, 'studentsUrl');
    expect(wrongSlot.valid).toBe(false);
    expect(wrongSlot.reasonCode).toBe('WRONG_DOCUMENT_TYPE');
    expect(wrongSlot.detectedType).toBe('conceitoUrl');
  });
});

describe('documentValidator — bloqueio de trocas de card (sugestão de mover)', () => {
  it('bloqueia Conselho de Classe no card Acompanhamento Tutoria e sugere mover para conceitoUrl', () => {
    const res = validateWorkbookForSlot(conselhoSedWb, fakeXLSX, 'studentsUrl');
    expect(res.valid).toBe(false);
    expect(res.reasonCode).toBe('WRONG_DOCUMENT_TYPE');
    expect(res.detectedType).toBe('conceitoUrl');
  });

  it('bloqueia Acompanhamento Tutoria no card Conselho de Classe e sugere mover para studentsUrl', () => {
    const res = validateWorkbookForSlot(tutoriaUnificadaWb, fakeXLSX, 'conceitoUrl');
    expect(res.valid).toBe(false);
    expect(res.reasonCode).toBe('WRONG_DOCUMENT_TYPE');
    expect(res.detectedType).toBe('studentsUrl');
  });

  it('bloqueia Descritores no card Prova Paulista e sugere mover para disciplinaUrl', () => {
    const res = validateWorkbookForSlot(descritoresWb, fakeXLSX, 'provaUrl');
    expect(res.valid).toBe(false);
    expect(res.reasonCode).toBe('WRONG_DOCUMENT_TYPE');
    expect(res.detectedType).toBe('disciplinaUrl');
  });

  it('bloqueia Itinerário Digital no card Prova Paulista e sugere mover para itinerarioUrl', () => {
    const res = validateWorkbookForSlot(itinerarioWb, fakeXLSX, 'provaUrl');
    expect(res.valid).toBe(false);
    expect(res.reasonCode).toBe('WRONG_DOCUMENT_TYPE');
    expect(res.detectedType).toBe('itinerarioUrl');
  });
});

describe('documentValidator — bloqueio de planilhas aleatórias, contatos e vazias', () => {
  const allSheetSlots = ['studentsUrl', 'conceitoUrl', 'provaUrl', 'disciplinaUrl', 'itinerarioUrl'];

  it('bloqueia planilha financeira em TODOS os 5 cards de planilha', () => {
    for (const slot of allSheetSlots) {
      const res = validateWorkbookForSlot(planilhaFinanceiraWb, fakeXLSX, slot);
      expect(res.valid).toBe(false);
      expect(res.detectedType).toBeNull();
      expect(res.reasonCode).toBe('INVALID_STRUCTURE');
    }
    expect(detectBestWorkbookSlot(planilhaFinanceiraWb, fakeXLSX)).toBeNull();
  });

  it('bloqueia planilha de lista de contatos (mesmo com coluna Nome) em TODOS os 5 cards', () => {
    for (const slot of allSheetSlots) {
      const res = validateWorkbookForSlot(listaContatosWb, fakeXLSX, slot);
      expect(res.valid).toBe(false);
      expect(res.detectedType).toBeNull();
    }
  });

  it('bloqueia planilha vazia (apenas cabeçalho)', () => {
    const res = validateWorkbookForSlot(planilhaVaziaWb, fakeXLSX, 'studentsUrl');
    expect(res.valid).toBe(false);
    expect(res.reasonCode).toBe('EMPTY_SPREADSHEET');
  });
});

describe('documentValidator — validateFormDocument (Opção A)', () => {
  it('aprova Google Forms com título compatível de Anotações/Tutoria', () => {
    const res = validateFormDocument({
      url: 'https://docs.google.com/forms/d/FORM_123/edit',
      name: 'Tutordash - Anotações - Ensino Médio',
      mimeType: 'application/vnd.google-apps.form',
    });
    expect(res.valid).toBe(true);
    expect(res.detectedType).toBe('formLink');
    expect(res.isOfficialModel).toBe(true);
  });

  it('bloqueia Google Forms com título totalmente não relacionado (Opção A)', () => {
    const res = validateFormDocument({
      url: 'https://docs.google.com/forms/d/FORM_FESTA/edit',
      name: 'Pesquisa de Satisfação da Cantina',
      mimeType: 'application/vnd.google-apps.form',
    });
    expect(res.valid).toBe(false);
    expect(res.reasonCode).toBe('INVALID_FORM_TITLE');
  });

  it('bloqueia Google Sheets ou site genérico no card Formulário de Anotações', () => {
    const sheetRes = validateFormDocument({
      url: 'https://docs.google.com/spreadsheets/d/SHEET_1/edit',
      name: 'TutorDash - Acompanhamento Tutoria',
      mimeType: 'application/vnd.google-apps.spreadsheet',
    });
    expect(sheetRes.valid).toBe(false);
    expect(sheetRes.reasonCode).toBe('WRONG_MIME_TYPE');

    const siteRes = validateFormDocument({
      url: 'https://www.google.com',
      name: '',
    });
    expect(siteRes.valid).toBe(false);
    expect(siteRes.reasonCode).toBe('WRONG_MIME_TYPE');
  });
});
