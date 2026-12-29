// ─────────────────────────────────────────────────────────────────────────────
// utils/sheetSources.js — Validação de URLs e metadados das fontes de dados
// Compartilhado entre OnboardingLoginView, FileSourceCard e ConfigModal.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Validação inteligente de links em tempo real para planilhas Google Sheets
 * e formulários Google Forms.
 * Com `strict: true`, planilhas exigem link Google Sheets (/d/...) ou arquivo .xlsx/.csv.
 */
export const validateUrl = (url, type = 'sheet', { strict = false } = {}) => {
  if (!url || !url.trim()) return { status: 'empty', message: '' };
  const str = url.trim();
  const lower = str.toLowerCase();

  // Verifica se o texto tem formato mínimo de endereço
  if (!str.includes('.') || str.includes(' ') || str.length < 5) {
    return {
      status: 'invalid',
      message:
        type === 'form'
          ? 'Insira um link válido do Google Forms (ex: https://docs.google.com/forms/d/...).'
          : 'Insira um link web válido (ex: https://docs.google.com/spreadsheets/d/...).',
    };
  }

  // Prevenção de equívocos comuns no Google Workspace
  if (
    lower.includes('drive.google.com/drive/folders') ||
    (lower.includes('drive.google.com/drive/u/') && lower.includes('/folders/'))
  ) {
    return {
      status: 'invalid',
      message: 'Link de pasta do Drive detectado. Selecione o arquivo específico e copie o link dele.',
    };
  }
  if (lower.includes('docs.google.com/document')) {
    return {
      status: 'invalid',
      message:
        type === 'form'
          ? 'Link do Google Docs (texto). Este card requer um Google Forms.'
          : 'Link do Google Docs (texto). O sistema requer uma planilha (Sheets).',
    };
  }
  if (lower.includes('docs.google.com/presentation')) {
    return {
      status: 'invalid',
      message:
        type === 'form'
          ? 'Link de apresentação. Este card requer um Google Forms.'
          : 'Link de apresentação. O sistema requer uma planilha Google Sheets.',
    };
  }

  if (type === 'sheet') {
    if (
      lower.includes('docs.google.com/forms') ||
      lower.includes('forms.gle/') ||
      lower.includes('forms.google.com/')
    ) {
      return {
        status: 'invalid',
        message: 'Link de Google Forms detectado. Use este link no card "Formulário de Anotações".',
      };
    }
  }

  if (type === 'form') {
    if (lower.includes('docs.google.com/spreadsheets')) {
      return {
        status: 'invalid',
        message: 'Link de planilha (Google Sheets) detectado. Este card aceita apenas Google Forms.',
      };
    }
  }

  // Validação de estrutura de URL
  let parsedUrl = null;
  try {
    const withProto = str.startsWith('http://') || str.startsWith('https://') ? str : `https://${str}`;
    parsedUrl = new URL(withProto);
  } catch {
    return {
      status: 'invalid',
      message: 'Estrutura de URL inválida. Verifique se o link foi copiado integralmente.',
    };
  }

  if (!parsedUrl.hostname || !parsedUrl.hostname.includes('.')) {
    return {
      status: 'invalid',
      message: 'Endereço web não reconhecido.',
    };
  }

  // Validação específica para Formulários Google (somente Google Forms)
  if (type === 'form') {
    if (
      lower.includes('docs.google.com/forms') ||
      lower.includes('forms.gle/') ||
      lower.includes('forms.google.com/')
    ) {
      return {
        status: 'valid',
        message: 'Formulário Google Forms verificado e pronto',
      };
    }
    return {
      status: 'invalid',
      message: 'Informe um link do Google Forms (docs.google.com/forms/... ou forms.gle/...).',
    };
  }

  // Validação específica para planilhas do Google Sheets
  if (lower.includes('docs.google.com/spreadsheets')) {
    if (!str.match(/\/d\/([a-zA-Z0-9-_]+)/)) {
      return {
        status: 'invalid',
        message: 'Link incompleto. O identificador /d/... da planilha não foi localizado.',
      };
    }
    return {
      status: 'valid',
      message: 'Planilha Google Sheets verificada e pronta',
    };
  }

  // Arquivos de planilha diretos (.xlsx, .xls, .csv ou exportação de planilha)
  const pathname = parsedUrl.pathname.toLowerCase();
  const isSpreadsheetFileUrl =
    pathname.endsWith('.xlsx') ||
    pathname.endsWith('.xls') ||
    pathname.endsWith('.csv') ||
    lower.includes('format=xlsx') ||
    lower.includes('format=csv');

  if (isSpreadsheetFileUrl) {
    return {
      status: 'valid',
      message: 'Arquivo de planilha verificado e pronto',
    };
  }

  if (strict) {
    return {
      status: 'invalid',
      message: 'Informe um link de planilha Google Sheets (docs.google.com/spreadsheets/d/...) ou arquivo .xlsx/.csv.',
    };
  }

  // Links válidos genéricos (compatível com testes legados)
  return {
    status: 'valid',
    message: 'Link verificado e pronto',
  };
};

export const CORE_SHEET_SOURCES = [
  {
    key: 'studentsUrl',
    title: 'Acompanhamento Tutoria',
    shortTitle: 'Acompanhamento Tutoria',
    badge: 'Obrigatória',
    required: true,
    type: 'sheet',
    accent: 'blue',
    description: 'Turmas, tutores, alunos e anotações',
    helperText: 'Planilha principal do sistema com turmas, tutores, estudantes e anotações de tutoria.',
    placeholder: 'https://docs.google.com/spreadsheets/d/...',
    pickerLabel: 'Acompanhamento Tutoria',
  },
  {
    key: 'conceitoUrl',
    title: 'Conselho de Classe',
    shortTitle: 'Conselho de Classe',
    badge: '',
    required: false,
    type: 'sheet',
    accent: 'amber',
    description: 'Notas bimestrais, faltas e frequência',
    helperText: 'Planilha do Conselho de Classe (Mapão SED) com notas bimestrais, faltas e frequência.',
    placeholder: 'https://docs.google.com/spreadsheets/d/...',
    pickerLabel: 'Conselho de Classe',
  },
  {
    key: 'provaUrl',
    title: 'Prova Paulista',
    shortTitle: 'Prova Paulista',
    badge: '',
    required: false,
    type: 'sheet',
    accent: 'indigo',
    description: 'Avaliação externa e comparativos',
    helperText: 'Resultados da Prova Paulista por estudante para gráficos comparativos e ranking.',
    placeholder: 'https://docs.google.com/spreadsheets/d/...',
    pickerLabel: 'Prova Paulista',
  },
  {
    key: 'formLink',
    title: 'Formulário de Anotações',
    shortTitle: 'Formulário de Anotações',
    badge: '',
    required: false,
    type: 'form',
    accent: 'navy',
    description: 'Atalho rápido de registro',
    helperText: 'Link do Google Forms que habilita o botão rápido "Anotações" no topo do painel.',
    placeholder: 'https://docs.google.com/forms/d/...',
    pickerLabel: 'Formulário de Anotações',
  },
];

export const EXTRA_SHEET_SOURCES = [
  {
    key: 'disciplinaUrl',
    title: 'Descritores Prova Paulista',
    shortTitle: 'Descritores',
    badge: '',
    required: false,
    type: 'sheet',
    accent: 'blue',
    description: 'Habilidades por disciplina na turma',
    helperText: 'Alimenta a tabela detalhada de descritores por disciplina na visão de turma.',
    placeholder: 'https://docs.google.com/spreadsheets/d/...',
    pickerLabel: 'Descritores Prova Paulista',
  },
  {
    key: 'itinerarioUrl',
    title: 'Itinerário Digital',
    shortTitle: 'Itinerário Digital',
    badge: '',
    required: false,
    type: 'sheet',
    accent: 'violet',
    description: 'Notas e médias do Itinerário Digital',
    helperText: 'Alimenta automaticamente o botão e a coluna de médias do Itinerário Digital no painel.',
    placeholder: 'https://docs.google.com/spreadsheets/d/...',
    pickerLabel: 'Itinerário Digital',
  },
];

export const ALL_SHEET_SOURCES = [...CORE_SHEET_SOURCES, ...EXTRA_SHEET_SOURCES];

export const getFriendlyLinkedLabel = (url, fileName, type = 'sheet') => {
  if (fileName) return fileName;
  const str = String(url || '').trim();
  if (!str) return '';
  if (str.includes('docs.google.com/spreadsheets')) return 'Google Sheets vinculado';
  if (str.includes('docs.google.com/forms') || str.includes('forms.gle')) return 'Google Forms vinculado';
  try {
    const withProto = str.startsWith('http://') || str.startsWith('https://') ? str : `https://${str}`;
    const host = new URL(withProto).hostname.replace(/^www\./, '');
    return type === 'form' ? `Link (${host})` : `Planilha (${host})`;
  } catch {
    return 'Link vinculado';
  }
};
