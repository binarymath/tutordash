// ─────────────────────────────────────────────────────────────────────────────
// utils/fileClassifier.js — Identificação automática de planilhas e formulários
// selecionados em lote no Google Drive Picker.
//
// Camadas:
//   1. Tipo MIME / URL (Google Forms → Formulário de Anotações)
//   2. Nome normalizado (ignora sufixos de período como Modelo, EF, EM, Ensino Médio...)
//   3. Conteúdo/abas da planilha (fallback quando o nome for genérico)
// ─────────────────────────────────────────────────────────────────────────────

export const normalizeClassifierText = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-_/.,()[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Classifica um arquivo usando tipo MIME, URL e nome do documento.
 * Retorna o fieldKey do card ('studentsUrl', 'conceitoUrl', 'provaUrl',
 * 'formLink', 'disciplinaUrl', 'itinerarioUrl') ou null quando não reconhecido.
 */
export const classifyFileByMetadata = ({ name = '', mimeType = '', url = '' } = {}) => {
  const cleanMime = String(mimeType || '').toLowerCase().trim();
  const cleanUrl = String(url || '').toLowerCase().trim();
  const normName = normalizeClassifierText(name);

  // Camada 1: Google Forms (100% determinístico)
  if (
    cleanMime === 'application/vnd.google-apps.form' ||
    cleanUrl.includes('docs.google.com/forms') ||
    cleanUrl.includes('forms.gle')
  ) {
    return 'formLink';
  }

  if (!normName) return null;

  // Camada 2: Nome do arquivo (ordem prioriza termos mais específicos primeiro)
  // 2.1 Descritores Prova Paulista (antes de "prova paulista" para evitar ambiguidade)
  if (
    normName.includes('descritor') ||
    normName.includes('habilidade') ||
    normName.includes('disciplinas') ||
    /\bdisciplina\b/.test(normName)
  ) {
    return 'disciplinaUrl';
  }

  // 2.2 Itinerário Digital
  if (normName.includes('itinerario')) {
    return 'itinerarioUrl';
  }

  // 2.3 Acompanhamento Tutoria (Base Obrigatória)
  if (
    normName.includes('acompanhamento') ||
    normName.includes('tutoria') ||
    /\btutores\b/.test(normName)
  ) {
    return 'studentsUrl';
  }

  // 2.4 Conselho de Classe / Mapão SED
  if (
    normName.includes('conselho') ||
    normName.includes('mapao') ||
    /\bsed\b/.test(normName) ||
    normName.includes('conceito') ||
    normName.includes('historico bimestral')
  ) {
    return 'conceitoUrl';
  }

  // 2.5 Prova Paulista
  if (
    normName.includes('prova paulista') ||
    /\bprova\b/.test(normName) ||
    /\bpp\b/.test(normName)
  ) {
    return 'provaUrl';
  }

  return null;
};

/**
 * Classifica uma planilha a partir das abas e cabeçalhos internos (Camada 3).
 * Usado apenas como fallback quando o nome do arquivo for genérico.
 */
export const classifyWorkbookContent = (wb, XLSX) => {
  if (!wb || !Array.isArray(wb.SheetNames) || wb.SheetNames.length === 0 || !XLSX?.utils) {
    return null;
  }

  const normalizedSheets = wb.SheetNames.map((sn) => normalizeClassifierText(sn));

  // 1. Abas explícitas da planilha de Tutoria
  if (normalizedSheets.some((sn) => sn === 'tutoria' || sn === 'tutores' || sn === 'base')) {
    return 'studentsUrl';
  }

  // Coleta amostra leve de cabeçalhos (primeiras 10 linhas de até 4 abas)
  let hasTutorCol = false;
  let hasTutoradoCol = false;
  let hasItinerario = normalizedSheets.some((sn) => sn.includes('itinerario'));
  let hasDescritor = normalizedSheets.some((sn) => sn.includes('descritor') || sn.includes('habilidade'));
  let hasFaltasOuFreq = false;
  let hasSituacao = false;
  let hasProvaSignal = normalizedSheets.some((sn) => sn.includes('prova'));

  const sampleSheets = wb.SheetNames.slice(0, 4);
  for (const sheetName of sampleSheets) {
    const ws = wb.Sheets?.[sheetName];
    if (!ws) continue;
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, blankrows: false }) || [];
    const headerRows = rows.slice(0, 10);

    for (const row of headerRows) {
      if (!Array.isArray(row)) continue;
      for (const cell of row) {
        const text = normalizeClassifierText(cell);
        if (!text) continue;
        if (text === 'tutor' || text.includes('professor tutor')) hasTutorCol = true;
        if (text.includes('tutorado') || text === 'aluno' || text === 'estudante' || text === 'nome do aluno') {
          hasTutoradoCol = true;
        }
        if (text.includes('itinerario')) hasItinerario = true;
        if (text.includes('descritor') || text.includes('habilidade') || text.includes('acerto')) {
          hasDescritor = true;
        }
        if (text === 'faltas' || text === 'tf' || text.includes('frequencia') || text.includes('freq')) {
          hasFaltasOuFreq = true;
        }
        if (text.includes('situacao') || text.includes('matricula')) {
          hasSituacao = true;
        }
        if (text.includes('prova paulista') || text === 'resultado' || text === 'nota pp') {
          hasProvaSignal = true;
        }
      }
    }
  }

  if (hasTutorCol && hasTutoradoCol) return 'studentsUrl';
  if (hasItinerario) return 'itinerarioUrl';
  if (hasDescritor && !hasFaltasOuFreq) return 'disciplinaUrl';
  if (hasFaltasOuFreq || hasSituacao) return 'conceitoUrl';
  if (hasProvaSignal) return 'provaUrl';

  return null;
};

/**
 * Classifica um lote de arquivos selecionados no Google Picker.
 * Retorna:
 *   - matched: mapa { [fieldKey]: file }
 *   - unmatched: lista de { file, reason, duplicateOfField } para atribuição manual se necessário
 */
export const classifySelectedFiles = async (files = [], { inspectContent } = {}) => {
  const matched = {};
  const unmatched = [];

  for (const file of files) {
    if (!file || !file.url) continue;

    let fieldKey = classifyFileByMetadata(file);

    // Camada 3: fallback por conteúdo quando o nome for genérico e não for Form
    if (!fieldKey && typeof inspectContent === 'function' && file.mimeType !== 'application/vnd.google-apps.form') {
      try {
        fieldKey = await inspectContent(file.url);
      } catch {
        fieldKey = null;
      }
    }

    if (!fieldKey) {
      unmatched.push({ file, reason: 'unrecognized', duplicateOfField: null });
      continue;
    }

    if (matched[fieldKey]) {
      unmatched.push({ file, reason: 'duplicate', duplicateOfField: fieldKey });
      continue;
    }

    matched[fieldKey] = file;
  }

  return { matched, unmatched };
};
