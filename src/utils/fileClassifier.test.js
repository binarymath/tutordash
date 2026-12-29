// src/utils/fileClassifier.test.js
// Testes da classificação automática de arquivos do TutorDash (seleção múltipla)

import { describe, it, expect, vi } from 'vitest';
import {
  classifyFileByMetadata,
  classifyWorkbookContent,
  classifySelectedFiles,
} from './fileClassifier';

describe('fileClassifier — classifyFileByMetadata', () => {
  it('identifica os 4 documentos padrão do Drive (com sufixo Modelo ou sem espaço no hífen)', () => {
    expect(
      classifyFileByMetadata({
        name: 'TutorDash - Acompanhamento Tutoria - Modelo',
        mimeType: 'application/vnd.google-apps.spreadsheet',
      })
    ).toBe('studentsUrl');

    expect(
      classifyFileByMetadata({
        name: 'TutorDash - Conselho de Classe - Modelo',
        mimeType: 'application/vnd.google-apps.spreadsheet',
      })
    ).toBe('conceitoUrl');

    expect(
      classifyFileByMetadata({
        name: 'TutorDash - Prova Paulista -Modelo',
        mimeType: 'application/vnd.google-apps.spreadsheet',
      })
    ).toBe('provaUrl');

    expect(
      classifyFileByMetadata({
        name: 'Tutordash - Anotações - Modelo',
        mimeType: 'application/vnd.google-apps.form',
      })
    ).toBe('formLink');
  });

  it('identifica corretamente independentemente do sufixo (EF, EM, Ensino Fundamental, Ensino Médio)', () => {
    expect(classifyFileByMetadata({ name: 'TutorDash - Acompanhamento Tutoria - Ensino Fundamental' })).toBe('studentsUrl');
    expect(classifyFileByMetadata({ name: 'TutorDash - Acompanhamento Tutoria - EM' })).toBe('studentsUrl');
    expect(classifyFileByMetadata({ name: 'TutorDash - Conselho de Classe - EF' })).toBe('conceitoUrl');
    expect(classifyFileByMetadata({ name: 'TutorDash - Conselho de Classe - Ensino Médio' })).toBe('conceitoUrl');
    expect(classifyFileByMetadata({ name: 'TutorDash - Prova Paulista - EF' })).toBe('provaUrl');
    expect(classifyFileByMetadata({ name: 'TutorDash - Prova Paulista - Ensino Médio' })).toBe('provaUrl');
    expect(
      classifyFileByMetadata({
        name: 'Tutordash - Anotações - EF',
        mimeType: 'application/vnd.google-apps.form',
      })
    ).toBe('formLink');
  });

  it('distingue Descritores Prova Paulista de Prova Paulista e reconhece Itinerário Digital', () => {
    expect(classifyFileByMetadata({ name: 'TutorDash - Descritores Prova Paulista - EM' })).toBe('disciplinaUrl');
    expect(classifyFileByMetadata({ name: 'Descritores e Habilidades - EF' })).toBe('disciplinaUrl');
    expect(classifyFileByMetadata({ name: 'TutorDash - Itinerário Digital - Ensino Médio' })).toBe('itinerarioUrl');
    expect(classifyFileByMetadata({ name: 'TutorDash - Prova Paulista - EM' })).toBe('provaUrl');
  });

  it('retorna null para nomes genéricos sem pistas', () => {
    expect(
      classifyFileByMetadata({
        name: 'Planilha Escola 2026',
        mimeType: 'application/vnd.google-apps.spreadsheet',
      })
    ).toBeNull();
  });
});

describe('fileClassifier — classifyWorkbookContent (fallback por conteúdo)', () => {
  const fakeXLSX = {
    utils: {
      sheet_to_json: (ws) => ws,
    },
  };

  it('reconhece planilha de Acompanhamento Tutoria pela aba "Tutoria"', () => {
    const wb = {
      SheetNames: ['Tutoria', '6º Ano A'],
      Sheets: { Tutoria: [['Aluno', 'Tutor']], '6º Ano A': [] },
    };
    expect(classifyWorkbookContent(wb, fakeXLSX)).toBe('studentsUrl');
  });

  it('reconhece Conselho de Classe por colunas de Faltas/Frequência/Situação', () => {
    const wb = {
      SheetNames: ['1º Bimestre'],
      Sheets: {
        '1º Bimestre': [['Nome do Aluno', 'Matemática', 'Faltas', 'Frequência', 'Situação']],
      },
    };
    expect(classifyWorkbookContent(wb, fakeXLSX)).toBe('conceitoUrl');
  });

  it('reconhece Itinerário Digital por cabeçalho', () => {
    const wb = {
      SheetNames: ['Turmas'],
      Sheets: {
        Turmas: [['Aluno', 'Itinerário Digital', 'Média']],
      },
    };
    expect(classifyWorkbookContent(wb, fakeXLSX)).toBe('itinerarioUrl');
  });
});

describe('fileClassifier — classifySelectedFiles (lote completo)', () => {
  it('distribui 4 arquivos selecionados de uma vez e usa fallback para arquivo genérico', async () => {
    const inspectContent = vi.fn().mockResolvedValue('provaUrl');
    const files = [
      {
        id: '1',
        name: 'TutorDash - Acompanhamento Tutoria - EF',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        url: 'https://docs.google.com/spreadsheets/d/1/edit',
      },
      {
        id: '2',
        name: 'TutorDash - Conselho de Classe - EF',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        url: 'https://docs.google.com/spreadsheets/d/2/edit',
      },
      {
        id: '3',
        name: 'Arquivo Genérico 2026',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        url: 'https://docs.google.com/spreadsheets/d/3/edit',
      },
      {
        id: '4',
        name: 'Tutordash - Anotações - EF',
        mimeType: 'application/vnd.google-apps.form',
        url: 'https://docs.google.com/forms/d/4/edit',
      },
    ];

    const { matched, unmatched } = await classifySelectedFiles(files, { inspectContent });

    expect(matched.studentsUrl.id).toBe('1');
    expect(matched.conceitoUrl.id).toBe('2');
    expect(matched.provaUrl.id).toBe('3');
    expect(matched.formLink.id).toBe('4');
    expect(inspectContent).toHaveBeenCalledTimes(1);
    expect(inspectContent).toHaveBeenCalledWith('https://docs.google.com/spreadsheets/d/3/edit');
    expect(unmatched).toHaveLength(0);
  });

  it('identifica 100% dos 5 documentos reais da pasta TutorDash (incluindo Descritor no singular)', async () => {
    const files = [
      {
        id: 'a',
        name: 'TutorDash - Acompanhamento Tutoria - Modelo',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        url: 'https://docs.google.com/spreadsheets/d/a/edit',
      },
      {
        id: 'b',
        name: 'Tutordash - Anotações - Modelo',
        mimeType: 'application/vnd.google-apps.form',
        url: 'https://docs.google.com/forms/d/b/edit',
      },
      {
        id: 'c',
        name: 'TutorDash - Conselho de Classe - Modelo',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        url: 'https://docs.google.com/spreadsheets/d/c/edit',
      },
      {
        id: 'd',
        name: 'Tutordash - Descritor Prova Paulista - Modelo',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        url: 'https://docs.google.com/spreadsheets/d/d/edit',
      },
      {
        id: 'e',
        name: 'TutorDash - Prova Paulista -Modelo',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        url: 'https://docs.google.com/spreadsheets/d/e/edit',
      },
    ];

    const { matched, unmatched } = await classifySelectedFiles(files);

    expect(matched.studentsUrl.id).toBe('a');
    expect(matched.formLink.id).toBe('b');
    expect(matched.conceitoUrl.id).toBe('c');
    expect(matched.disciplinaUrl.id).toBe('d');
    expect(matched.provaUrl.id).toBe('e');
    expect(unmatched).toHaveLength(0);
  });

  it('envia arquivos não reconhecidos ou duplicados para unmatched sem perder nenhum', async () => {
    const inspectContent = vi.fn().mockResolvedValue(null);
    const files = [
      {
        id: '1',
        name: 'TutorDash - Prova Paulista - EF',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        url: 'https://docs.google.com/spreadsheets/d/1/edit',
      },
      {
        id: '2',
        name: 'TutorDash - Prova Paulista - EM',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        url: 'https://docs.google.com/spreadsheets/d/2/edit',
      },
      {
        id: '3',
        name: 'Planilha Aleatória',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        url: 'https://docs.google.com/spreadsheets/d/3/edit',
      },
    ];

    const { matched, unmatched } = await classifySelectedFiles(files, { inspectContent });

    expect(matched.provaUrl.id).toBe('1');
    expect(unmatched).toHaveLength(2);
    expect(unmatched[0]).toMatchObject({ reason: 'duplicate', duplicateOfField: 'provaUrl' });
    expect(unmatched[1]).toMatchObject({ reason: 'unrecognized', duplicateOfField: null });
  });
});
