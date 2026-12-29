// ─────────────────────────────────────────────────────────────────────────────
// utils/sheetSources.js — Validação de URLs e metadados das fontes de dados
// Compartilhado entre OnboardingLoginView, FileSourceCard e ConfigModal.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Validação inteligente de links em tempo real para planilhas Google Sheets
 * e formulários externos (Google Forms).
 */
export const validateUrl = (url, type = 'sheet') => {
  if (!url || !url.trim()) return { status: 'empty', message: '' };
  const str = url.trim();

  // Verifica se o texto tem formato mínimo de endereço
  if (!str.includes('.') || str.includes(' ') || str.length < 5) {
    return {
      status: 'invalid',
      message: 'Insira um link web válido (ex: https://docs.google.com/spreadsheets/d/...).',
    };
  }

  // Prevenção de equívocos comuns no Google Workspace
  if (type === 'sheet') {
    if (
      str.includes('drive.google.com/drive/folders') ||
      (str.includes('drive.google.com/drive/u/') && str.includes('/folders/'))
    ) {
      return {
        status: 'invalid',
        message: 'Link de pasta do Drive detectado. Abra a planilha e copie o link do arquivo.',
      };
    }
    if (str.includes('docs.google.com/document')) {
      return {
        status: 'invalid',
        message: 'Link do Google Docs (texto). O sistema requer uma planilha (Sheets).',
      };
    }
    if (str.includes('docs.google.com/presentation')) {
      return {
        status: 'invalid',
        message: 'Link de apresentação. O sistema requer uma planilha Google Sheets.',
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

  // Validação específica para planilhas do Google Sheets
  if (str.includes('docs.google.com/spreadsheets')) {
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

  // Validação específica para Formulários Google
  if (type === 'form') {
    if (str.includes('docs.google.com/forms') || str.includes('forms.gle')) {
      return {
        status: 'valid',
        message: 'Formulário Google Forms verificado e pronto',
      };
    }
    return {
      status: 'valid',
      message: 'Link externo verificado e pronto',
    };
  }

  // Links válidos genéricos (compatível com testes e planilhas web)
  return {
    status: 'valid',
    message: 'Link verificado e pronto',
  };
};

export const CORE_SHEET_SOURCES = [
  {
    key: 'studentsUrl',
    title: 'Planilha de Tutoria',
    shortTitle: 'Tutoria',
    badge: 'Obrigatória',
    required: true,
    type: 'sheet',
    accent: 'blue',
    description: 'Base de turmas, tutores e alunos',
    helperText: 'Planilha principal do sistema. Se usar o modelo unificado, as anotações serão detectadas automaticamente.',
    placeholder: 'https://docs.google.com/spreadsheets/d/...',
    pickerLabel: 'Planilha de Tutoria',
  },
  {
    key: 'conceitoUrl',
    title: 'Mapão SED',
    shortTitle: 'Mapão SED',
    badge: 'Recomendada',
    required: false,
    type: 'sheet',
    accent: 'amber',
    description: 'Notas bimestrais, faltas e frequência',
    helperText: 'Folha de cálculo com o histórico bimestral (Mapão da SED) para conselho de classe e alertas.',
    placeholder: 'https://docs.google.com/spreadsheets/d/...',
    pickerLabel: 'Planilha Mapão SED',
  },
  {
    key: 'provaUrl',
    title: 'Prova Paulista',
    shortTitle: 'Prova Paulista',
    badge: 'Recomendada',
    required: false,
    type: 'sheet',
    accent: 'indigo',
    description: 'Avaliação externa e comparativos',
    helperText: 'Resultados da Prova Paulista por estudante para gráficos comparativos e ranking.',
    placeholder: 'https://docs.google.com/spreadsheets/d/...',
    pickerLabel: 'Planilha Prova Paulista',
  },
  {
    key: 'notesUrl',
    title: 'Planilha de Anotações',
    shortTitle: 'Anotações',
    badge: 'Opcional',
    required: false,
    type: 'sheet',
    accent: 'emerald',
    description: 'Diário de sessões de tutoria',
    helperText: 'Necessária apenas se a sua Planilha de Tutoria ainda não for do modelo unificado.',
    placeholder: 'https://docs.google.com/spreadsheets/d/...',
    pickerLabel: 'Planilha de Anotações',
    hideWhenUnified: true,
  },
  {
    key: 'formLink',
    title: 'Formulário (Forms)',
    shortTitle: 'Formulário',
    badge: 'Opcional',
    required: false,
    type: 'form',
    accent: 'sky',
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
    badge: 'Complementar',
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
    badge: 'Complementar',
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
