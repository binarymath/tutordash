// ─────────────────────────────────────────────────────────────────────────────
// utils/documentValidator.js — Motor de "Raio-X Estrutural" de Planilhas e
// Formulários do TutorDash.
//
// Garante que cada card aceite e leia apenas documentos cuja assinatura interna
// (abas, cabeçalhos, colunas e dados) corresponda ao tipo esperado, impedindo
// leituras incorretas e oferecendo troca inteligente quando um arquivo válido
// é inserido no card errado.
// ─────────────────────────────────────────────────────────────────────────────

const normalizeText = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const normalizeToken = (value) =>
  normalizeText(value).replace(/[\s():%._\-/]+/g, '');

export const DOCUMENT_SLOT_INFO = {
  studentsUrl: {
    key: 'studentsUrl',
    title: 'Acompanhamento Tutoria',
    expectedSummary: 'Planilha com turmas, tutores e alunos (modelo por abas de turma ou tabela unificada).',
    expectedItems: [
      'Colunas de Aluno/Estudante/Tutorado e Tutor/Professor',
      'Abas de turma (ex.: 6A, 6B, 1A) ou coluna Turma/Série',
      'Pelo menos um estudante preenchido',
    ],
  },
  conceitoUrl: {
    key: 'conceitoUrl',
    title: 'Conselho de Classe',
    expectedSummary: 'Planilha do Conselho de Classe (Mapão SED) com notas bimestrais, faltas e frequência.',
    expectedItems: [
      'Cabeçalho de Aluno/Estudante com colunas de disciplinas e notas',
      'Indicadores de Conselho/SED (Faltas/TF, Frequência, Situação ou Tipo de Fechamento)',
      'Pelo menos um estudante com registros',
    ],
  },
  provaUrl: {
    key: 'provaUrl',
    title: 'Prova Paulista',
    expectedSummary: 'Planilha da Prova Paulista com resultados e notas por disciplina por estudante.',
    expectedItems: [
      'Coluna de Aluno/Estudante e coluna de Resultado / (%) Acertos',
      'Colunas de disciplinas avaliadas (ex.: LP, MAT, CIE, HIS, GEO)',
      'Estrutura sem coluna de Tutor ou linhas exclusivas de descritores',
    ],
  },
  disciplinaUrl: {
    key: 'disciplinaUrl',
    title: 'Descritores Prova Paulista',
    expectedSummary: 'Planilha de descritores/habilidades por disciplina na turma (Coluna D = Disciplina).',
    expectedItems: [
      'Coluna de Disciplina (Coluna D) e/ou cabeçalhos de Descritor/Habilidade',
      'Colunas de percentual (%) ou códigos de habilidade',
      'Pelo menos uma linha de disciplina preenchida',
    ],
  },
  itinerarioUrl: {
    key: 'itinerarioUrl',
    title: 'Itinerário Digital',
    expectedSummary: 'Planilha do Itinerário Digital com componentes, participação e acertos por estudante.',
    expectedItems: [
      'Coluna de Aluno/Nome e coluna de Componente/Itinerário',
      'Coluna de Participação, Acertos, Nota ou Resultado',
      'Pelo menos um registro de estudante preenchido',
    ],
  },
  formLink: {
    key: 'formLink',
    title: 'Formulário de Anotações',
    expectedSummary: 'Link ou arquivo do Google Forms usado para registro de anotações da tutoria.',
    expectedItems: [
      'Arquivo Google Forms (docs.google.com/forms/... ou forms.gle/...)',
      'Título relacionado a Anotações, Tutoria, Registro ou Acompanhamento',
    ],
  },
};

const OFFICIAL_SIGNATURE_MAP = {
  tutoria: 'studentsUrl',
  acompanhamentotutoria: 'studentsUrl',
  students: 'studentsUrl',
  conselho: 'conceitoUrl',
  conselhodeclasse: 'conceitoUrl',
  mapao: 'conceitoUrl',
  mapaosed: 'conceitoUrl',
  conceitos: 'conceitoUrl',
  provapaulista: 'provaUrl',
  prova: 'provaUrl',
  provas: 'provaUrl',
  descritores: 'disciplinaUrl',
  descritor: 'disciplinaUrl',
  descritorprovapaulista: 'disciplinaUrl',
  descritoresprovapaulista: 'disciplinaUrl',
  disciplinas: 'disciplinaUrl',
  itinerario: 'itinerarioUrl',
  itinerariodigital: 'itinerarioUrl',
  itinerarioformativo: 'itinerarioUrl',
};

const FORM_ALLOWED_TITLE_KEYWORDS = [
  'anotac',
  'tutoria',
  'tutordash',
  'tutor',
  'registro',
  'acompanhamento',
  'ocorrenc',
  'diario',
  'sessao',
  'sessoes',
  'atendimento',
  'aluno',
  'estudante',
  'turma',
  'pedagog',
  'conselho',
];

const KNOWN_DISCIPLINE_KEYWORDS = [
  'portugues',
  'lingua portuguesa',
  'matematica',
  'ciencias',
  'historia',
  'geografia',
  'ingles',
  'lingua inglesa',
  'arte',
  'biologia',
  'fisica',
  'quimica',
  'filosofia',
  'sociologia',
  'educacao fisica',
  'tecnologia',
  'redacao',
  'projeto de vida',
  'educacao financeira',
  'aprofundamento',
  'lp',
  'mat',
  'cie',
  'his',
  'geo',
  'ing',
  'bio',
  'fis',
  'qui',
  'soc',
  'fil',
  'tec',
  'ed fis',
];

const isClassTabName = (name) => /^\d+\s*[a-zA-Z]$/.test(String(name || '').trim());

const isBimestreTabName = (name) =>
  /^.+?[-_\s]+(?:[1-5]\s*(?:º|o|ª|b\b|bim|bime|bimestre|c\b|conc|conceito)|quinto|conceito\s*final|fechamento\s*final|conselho\s*final|cf\b)/i.test(
    String(name || '').trim()
  );

const isResponsesTabName = (name) => /^respostas\s*[-–]\s*\d+\s*[a-z]$/i.test(normalizeText(name));

const isTechnicalTabName = (name) => {
  const token = normalizeToken(name);
  return (
    token === 'config' ||
    token === '_config' ||
    token === 'logexclusoes' ||
    token === 'anotacoes' ||
    isResponsesTabName(name)
  );
};

const isStudentHeader = (token) =>
  token === 'aluno' ||
  token === 'alunos' ||
  token === 'nome' ||
  token === 'estudante' ||
  token === 'tutorado' ||
  token.includes('nomedoaluno') ||
  token.includes('aluno') ||
  token.includes('estudante') ||
  (token.includes('tutorado') && !token.includes('quantidade'));

const isTutorHeader = (token) =>
  token === 'tutor' ||
  token === 'tutora' ||
  token.includes('professor') ||
  token.includes('docente') ||
  (token.includes('tutor') && !token.includes('tutorad'));

const isTurmaHeader = (token) =>
  token.includes('turma') || token.includes('serie') || token.includes('classe');

const isAttendanceHeader = (token) =>
  token === 'tf' ||
  token === 'totaltf' ||
  token === 'totalfaltas' ||
  token === 'totalfalta' ||
  token === 'faltas' ||
  token === 'falta' ||
  token === 'freq' ||
  token === 'fre' ||
  token === 'frean' ||
  token === 'frequencia' ||
  token === 'frequenciaanual' ||
  token.includes('totalfalta') ||
  token.includes('totaldefalta') ||
  token.includes('frequen');

const isSituacaoHeader = (token) =>
  token === 'situacao' || token === 'status' || token === 'condicao';

const isKnownDisciplineText = (text) => {
  const norm = normalizeText(text);
  if (!norm) return false;
  return KNOWN_DISCIPLINE_KEYWORDS.some((kw) => {
    if (kw.length <= 3) {
      return new RegExp(`\\b${kw}\\b`).test(norm);
    }
    return norm.includes(kw);
  });
};

const looksLikeGradeOrPercent = (value) => {
  if (typeof value === 'number' && !Number.isNaN(value)) {
    return value >= 0 && value <= 100;
  }
  const str = String(value ?? '').trim();
  if (!str || str === '-') return false;
  if (/^\d{1,3}([.,]\d+)?\s*%$/.test(str)) return true;
  if (/^\d{1,2}([.,]\d+)?$/.test(str)) return true;
  if (/^(mb|b|r|i|s\/n|sn)$/i.test(str)) return true;
  return false;
};

const looksLikePersonName = (value) => {
  const str = String(value ?? '').trim();
  if (str.length < 3) return false;
  if (/^\d+([.,]\d+)?%?$/.test(str)) return false;
  if (!/[a-zA-ZÀ-ÿ]{2,}/.test(str)) return false;
  const norm = normalizeToken(str);
  if (
    ['aluno', 'alunos', 'nome', 'estudante', 'tutorado', 'total', 'totalgeral', 'legenda', 'situacao', 'disciplina'].includes(
      norm
    )
  ) {
    return false;
  }
  return true;
};

/**
 * Lê eventual carimbo oficial TutorDash na aba _CONFIG / CONFIG.
 * Exemplo futuro: chave TIPO_PLANILHA / TUTORDASH_SCHEMA com valor TUTORIA, CONSELHO, etc.
 */
export const readOfficialSignature = (wb, XLSX) => {
  if (!wb || !Array.isArray(wb.SheetNames) || !XLSX?.utils) return null;
  const configSheetName = wb.SheetNames.find((sn) => {
    const t = normalizeToken(sn);
    return t === 'config' || t === '_config';
  });
  if (!configSheetName || !wb.Sheets?.[configSheetName]) return null;

  const rows = XLSX.utils.sheet_to_json(wb.Sheets[configSheetName], { header: 1 }) || [];
  for (const row of rows.slice(0, 20)) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const keyToken = normalizeToken(row[0]);
    if (
      keyToken === 'tipoplanilha' ||
      keyToken === 'tutordashschema' ||
      keyToken === 'tutordashtipo' ||
      keyToken === 'tipodocumento'
    ) {
      const valToken = normalizeToken(row[1]);
      if (OFFICIAL_SIGNATURE_MAP[valToken]) {
        return OFFICIAL_SIGNATURE_MAP[valToken];
      }
    }
  }
  return null;
};

/**
 * Analisa a anatomia completa de um workbook (abas, cabeçalhos, colunas e dados).
 */
export const analyzeWorkbookAnatomy = (wb, XLSX) => {
  const sheetNames = Array.isArray(wb?.SheetNames) ? wb.SheetNames : [];
  const officialType = readOfficialSignature(wb, XLSX);

  const anatomy = {
    sheetCount: sheetNames.length,
    officialType,
    totalNonEmptyRows: 0,
    // Tutoria
    hasExplicitTutoriaTab: false,
    classTabCount: 0,
    hasUnifiedResponseTabs: false,
    hasTutoriaRoster: false,
    tutoriaStudentRows: 0,
    // Conselho de Classe / Mapão SED
    hasSedMetadata: false,
    hasFaltasOrFreq: false,
    hasSedSubHeaderMFA: false,
    hasConceitoSituacaoWithSubjects: false,
    hasConceitoSimpleGrades: false,
    conceitoStudentRows: 0,
    // Prova Paulista
    hasProvaResultCol: false,
    hasProvaSubjectCols: false,
    hasProvaScoreValues: false,
    provaStudentRows: 0,
    // Descritores Prova Paulista
    hasDescritorHeader: false,
    hasColDDisciplina: false,
    hasPercentHeaderOrDecimal: false,
    hasHabilidadeCode: false,
    descritorRows: 0,
    // Itinerário Digital
    hasItinerarioHeader: false,
    hasItinerarioTabOrCol: false,
    itinerarioRows: 0,
    // Gerais
    hasBimestreTabs: false,
    hasAnyStudentHeader: false,
    hasAnyTutorHeader: false,
  };

  if (sheetNames.length === 0 || !XLSX?.utils) return anatomy;

  const baseNames = ['tutoria', 'tutores', 'base'];
  anatomy.hasExplicitTutoriaTab = sheetNames.some((sn) => baseNames.includes(sn.toLowerCase().trim()));
  anatomy.classTabCount = sheetNames.filter(isClassTabName).length;
  anatomy.hasUnifiedResponseTabs = sheetNames.some(
    (sn) => isResponsesTabName(sn) || normalizeToken(sn) === 'anotacoes'
  );
  anatomy.hasBimestreTabs = sheetNames.some(isBimestreTabName);
  anatomy.hasItinerarioTabOrCol = sheetNames.some((sn) => normalizeText(sn).includes('itinerario'));

  const dataSheets = sheetNames.filter((sn) => !isTechnicalTabName(sn));
  const sheetsToInspect = (dataSheets.length > 0 ? dataSheets : sheetNames).slice(0, 8);

  for (const sheetName of sheetsToInspect) {
    const ws = wb.Sheets?.[sheetName];
    if (!ws) continue;

    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 }) || [];
    const nonEmptyRows = rows.filter(
      (r) => Array.isArray(r) && r.some((c) => c !== undefined && c !== null && String(c).trim() !== '')
    );
    anatomy.totalNonEmptyRows += nonEmptyRows.length;
    if (nonEmptyRows.length === 0) continue;

    const snLower = sheetName.toLowerCase().trim();
    const isBaseTab = baseNames.includes(snLower);
    const isClassTab = isClassTabName(sheetName);
    const isBimTab = isBimestreTabName(sheetName);

    // ── 1. Checagem de cabeçalho de Tutoria (primeiras 6 linhas) ────────────
    let sheetHasTutorCol = false;

    for (let r = 0; r < Math.min(rows.length, 6); r++) {
      const row = rows[r] || [];
      const tokens = row.map(normalizeToken);
      const hasS = tokens.some(isStudentHeader);
      const hasT = tokens.some(isTutorHeader);
      const hasTr = tokens.some(isTurmaHeader);
      const looksLikeTutorSummary =
        tokens.some((t) => t.includes('quantidade') || t === 'limite' || t.includes('email')) &&
        !hasTr &&
        !hasT;

      if (hasS) {
        anatomy.hasAnyStudentHeader = true;
      }
      if (hasT) {
        sheetHasTutorCol = true;
        anatomy.hasAnyTutorHeader = true;
      }

      if (!looksLikeTutorSummary && ((hasS && hasT) || (hasTr && hasT))) {
        const studentIdx = tokens.findIndex(isStudentHeader);
        const turmaIdx = tokens.findIndex(isTurmaHeader);
        const tutorIdx = tokens.findIndex(isTutorHeader);

        let validRowsInSheet = 0;
        for (const dataRow of rows.slice(r + 1, r + 40)) {
          if (!Array.isArray(dataRow)) continue;
          if (studentIdx !== -1 && looksLikePersonName(dataRow[studentIdx])) {
            validRowsInSheet++;
          } else if (studentIdx !== -1 && /^\d+$/.test(String(dataRow[studentIdx] || '').trim()) && looksLikePersonName(dataRow[studentIdx + 1])) {
            validRowsInSheet++;
          } else if (turmaIdx !== -1 && tutorIdx > turmaIdx + 1) {
            // Formato legado com alunos entre coluna Turma e coluna Tutor
            const between = dataRow.slice(turmaIdx + 1, tutorIdx);
            if (between.some(looksLikePersonName)) validRowsInSheet++;
          }
        }

        if (validRowsInSheet > 0) {
          anatomy.hasTutoriaRoster = true;
          anatomy.tutoriaStudentRows += validRowsInSheet;
        }
        break;
      }
    }

    // Se a aba é explicitamente de cadastro de Tutoria ("tutoria"/"tutores"/"base") ou turma pura com Tutor,
    // não contabiliza nos sinais de Conselho/Prova/Descritores/Itinerário.
    if (isBaseTab || (isClassTab && sheetHasTutorCol)) {
      continue;
    }

    // ── 2. Checagem de Itinerário Digital (primeiras 5 linhas) ──────────────
    for (let r = 0; r < Math.min(rows.length, 5); r++) {
      const row = rows[r] || [];
      const norms = row.map(normalizeText);
      const tokens = row.map(normalizeToken);
      const sIdx = tokens.findIndex(isStudentHeader);
      const compIdx = norms.findIndex((c) => c.includes('componente') || c.includes('itinerario'));
      const partIdx = norms.findIndex((c) => c.includes('participa'));
      const acertosIdx = norms.findIndex(
        (c) => c.includes('acerto') || c.includes('nota') || c.includes('resultado')
      );

      if (norms.some((c) => c.includes('itinerario'))) {
        anatomy.hasItinerarioTabOrCol = true;
      }

      if (sIdx !== -1 && compIdx !== -1 && (partIdx !== -1 || acertosIdx !== -1)) {
        let validItRows = 0;
        for (const dataRow of rows.slice(r + 1, r + 40)) {
          if (!Array.isArray(dataRow)) continue;
          if (looksLikePersonName(dataRow[sIdx]) && String(dataRow[compIdx] || '').trim()) {
            validItRows++;
          }
        }
        anatomy.hasItinerarioHeader = true;
        anatomy.itinerarioRows += validItRows;
        break;
      }
    }

    // ── 3. Checagem de Descritores Prova Paulista (Coluna D = Disciplina) ───
    {
      let headerIdx = 0;
      if (
        rows[0] &&
        rows[0].filter((c) => c !== undefined && c !== null && String(c).trim() !== '').length <= 1 &&
        rows[1] &&
        rows[1].filter((c) => c !== undefined && c !== null && String(c).trim() !== '').length > 1
      ) {
        headerIdx = 1;
      }

      const headerRow = rows[headerIdx] || [];
      const headerNorms = headerRow.map(normalizeText);
      const headerTokens = headerRow.map(normalizeToken);

      const hasDescKeywordInHeader = headerNorms.some(
        (h) =>
          h.includes('descritor') ||
          h.includes('habilidade') ||
          h.includes('competencia') ||
          h === 'disciplina' ||
          h.includes('disciplina')
      );
      const hasPercentCol = headerNorms.some((h) => h.includes('%') || h.includes('acerto') || h.includes('percent'));
      const hasStudentInThisHeader = headerTokens.some(isStudentHeader);

      if (hasDescKeywordInHeader && !hasStudentInThisHeader && !sheetHasTutorCol) {
        anatomy.hasDescritorHeader = true;
      }
      if (hasPercentCol) {
        anatomy.hasPercentHeaderOrDecimal = true;
      }

      // Inspeciona Coluna D (índice 3) e códigos de habilidade / valores percentuais nas primeiras 25 linhas
      let colDDiscHits = 0;
      let validDescRows = 0;
      for (const dataRow of rows.slice(headerIdx + 1, headerIdx + 26)) {
        if (!Array.isArray(dataRow)) continue;
        const colD = String(dataRow[3] ?? '').trim();
        if (colD) {
          if (isKnownDisciplineText(colD) || /\s*-\s*\d{3,5}\s*$/.test(colD)) {
            colDDiscHits++;
          }
          if (!hasStudentInThisHeader && !sheetHasTutorCol && colD.length >= 2) {
            validDescRows++;
          }
        }
        for (const cell of dataRow) {
          const cellStr = String(cell ?? '').trim();
          if (/^(EF\d{2}[A-Z]{2}\d{2}|EM\d{2}[A-Z]{2,3}\d{2,3}|D\d{2,3}|H\d{2,3})$/i.test(cellStr)) {
            anatomy.hasHabilidadeCode = true;
          }
          if (typeof cell === 'number' && cell > 0 && cell <= 1 && hasPercentCol) {
            anatomy.hasPercentHeaderOrDecimal = true;
          }
        }
      }

      if (colDDiscHits > 0 && !hasStudentInThisHeader && !sheetHasTutorCol) {
        anatomy.hasColDDisciplina = true;
        anatomy.descritorRows += Math.max(colDDiscHits, validDescRows);
      } else if (hasDescKeywordInHeader && !hasStudentInThisHeader && !sheetHasTutorCol && validDescRows > 0) {
        anatomy.descritorRows += validDescRows;
      }
    }

    // ── 4. Checagem de Conselho de Classe (Mapão SED) — até linha 35 ────────
    let conceitoHeaderIdx = -1;
    let conceitoAlunoCol = -1;
    for (let r = 0; r < Math.min(rows.length, 35); r++) {
      const row = rows[r] || [];
      for (let c = 0; c < row.length; c++) {
        const norm = normalizeText(row[c]);
        const token = normalizeToken(row[c]);
        if (
          norm.startsWith('tipo fecham') ||
          norm.startsWith('tipo de fecham') ||
          norm.includes('rendimento escolar') ||
          norm.includes('conselho') ||
          norm === 'turma:' ||
          norm.startsWith('turma:')
        ) {
          anatomy.hasSedMetadata = true;
        }
        if (conceitoHeaderIdx === -1 && isStudentHeader(token)) {
          conceitoHeaderIdx = r;
          conceitoAlunoCol = c;
          anatomy.hasAnyStudentHeader = true;
        }
      }
      if (conceitoHeaderIdx !== -1) break;
    }

    if (conceitoHeaderIdx !== -1 && !sheetHasTutorCol) {
      const hRow = rows[conceitoHeaderIdx] || [];
      const nextRow = rows[conceitoHeaderIdx + 1] || [];
      const combinedHeaders = hRow.map((h, i) => {
        const sub = nextRow[i];
        return [h, sub].filter((x) => x !== undefined && x !== null && String(x).trim() !== '').join(' ');
      });

      const hTokens = hRow.map(normalizeToken);
      const nextTokens = nextRow.map(normalizeToken);
      const combinedTokens = combinedHeaders.map(normalizeToken);

      const hasAtt = combinedTokens.some(isAttendanceHeader);
      const hasSubMFA = nextTokens.includes('m') && nextTokens.includes('f');
      const hasSit = hTokens.some((t, idx) => idx !== conceitoAlunoCol && isSituacaoHeader(t));

      if (hasAtt) anatomy.hasFaltasOrFreq = true;
      if (hasSubMFA) anatomy.hasSedSubHeaderMFA = true;

      // Conta colunas de disciplinas / notas (ignorando aluno, ra, nº, situação, faltas, freq)
      const subjectCols = [];
      hRow.forEach((h, idx) => {
        if (idx === conceitoAlunoCol) return;
        const t = normalizeToken(h);
        if (!t) return;
        if (
          t === 'ra' ||
          t === 'nrra' ||
          t === 'n' ||
          t === 'no' ||
          t === 'numero' ||
          t === 'nº' ||
          isSituacaoHeader(t) ||
          isAttendanceHeader(t) ||
          t === 'turma' ||
          t === 'serie' ||
          t === 'total' ||
          t === 'ch' ||
          t === 'resultado' ||
          t.includes('acerto') ||
          t.includes('participa') ||
          t.includes('componente') ||
          t.includes('itinerario') ||
          t.includes('email') ||
          t.includes('telefone') ||
          t.includes('celular') ||
          t.includes('cpf') ||
          t.includes('endereco')
        ) {
          return;
        }
        subjectCols.push({ idx, label: String(h).trim(), known: isKnownDisciplineText(h) });
      });

      const knownSubjectCount = subjectCols.filter((s) => s.known).length;

      // Conta linhas de alunos válidas e verifica se as células nas colunas de matéria parecem notas
      const startRow = hasSubMFA ? conceitoHeaderIdx + 2 : conceitoHeaderIdx + 1;
      let validConceitoStudents = 0;
      let gradeLikeCells = 0;
      for (const dataRow of rows.slice(startRow, startRow + 30)) {
        if (!Array.isArray(dataRow)) continue;
        let hasStudentName = looksLikePersonName(dataRow[conceitoAlunoCol]);
        if (!hasStudentName && /^\d+$/.test(String(dataRow[conceitoAlunoCol] ?? '').trim())) {
          hasStudentName = looksLikePersonName(dataRow[conceitoAlunoCol + 1]);
        }
        if (!hasStudentName) continue;
        validConceitoStudents++;
        for (const sub of subjectCols.slice(0, 6)) {
          if (looksLikeGradeOrPercent(dataRow[sub.idx])) gradeLikeCells++;
        }
      }

      if (validConceitoStudents > 0) {
        anatomy.conceitoStudentRows += validConceitoStudents;
        if (hasSit && (subjectCols.length >= 1 || knownSubjectCount >= 1)) {
          anatomy.hasConceitoSituacaoWithSubjects = true;
        }
        if (knownSubjectCount >= 1 && gradeLikeCells > 0) {
          anatomy.hasConceitoSimpleGrades = true;
        }
      }

      // ── 5. Checagem de Prova Paulista (linha 0 com Aluno + Resultado/Disciplinas) ──
      if (conceitoHeaderIdx === 0 && !hasAtt && !hasSubMFA && !anatomy.hasItinerarioHeader) {
        const firstNorms = hRow.map(normalizeText);
        const hasResultHeader = firstNorms.some(
          (h) =>
            h.includes('resultado') ||
            h.includes('acerto') ||
            h.includes('nota pp') ||
            h.includes('prova paulista') ||
            h.includes('%')
        );

        // Coluna D (índice 3) no padrão oficial da Prova Paulista é o resultado (%) e E+ são disciplinas
        const col3HasScoreValues = rows
          .slice(1, 20)
          .some((r) => Array.isArray(r) && looksLikeGradeOrPercent(r[3]));

        const subjectColsFromE = hRow
          .slice(4)
          .filter((h) => String(h || '').trim() !== '');

        const hasKnownSubjectsInRow0 = knownSubjectCount >= 1 || subjectColsFromE.some(isKnownDisciplineText);

        if (hasResultHeader) anatomy.hasProvaResultCol = true;
        if (hasKnownSubjectsInRow0 || (subjectColsFromE.length >= 2 && isBimTab)) {
          anatomy.hasProvaSubjectCols = true;
        }
        if (col3HasScoreValues || gradeLikeCells > 0) {
          anatomy.hasProvaScoreValues = true;
        }
        if (validConceitoStudents > 0) {
          anatomy.provaStudentRows += validConceitoStudents;
        }
      }
    }
  }

  return anatomy;
};

/**
 * Avalia se a anatomia analisada satisfaz cada um dos 5 tipos de planilha.
 */
const evaluateSlotCandidates = (anatomy) => {
  const results = {};

  // 1. Acompanhamento Tutoria (studentsUrl)
  {
    const matched = [];
    const missing = [];
    if (anatomy.hasExplicitTutoriaTab) matched.push('Aba de Tutoria/Tutores identificada');
    if (anatomy.classTabCount > 0) matched.push(`${anatomy.classTabCount} aba(s) de turma detectada(s)`);
    if (anatomy.hasTutoriaRoster) matched.push('Colunas de Aluno e Tutor encontradas');
    if (anatomy.tutoriaStudentRows > 0) matched.push(`${anatomy.tutoriaStudentRows}+ estudante(s) identificado(s)`);

    if (!anatomy.hasTutoriaRoster) {
      missing.push('Não encontramos colunas de Aluno/Tutorado e Tutor/Professor na estrutura');
    }
    if (anatomy.tutoriaStudentRows === 0) {
      missing.push('Não encontramos registros válidos de estudantes');
    }

    const valid = anatomy.hasTutoriaRoster && anatomy.tutoriaStudentRows > 0;
    const score =
      (valid ? 60 : 0) +
      (anatomy.hasExplicitTutoriaTab ? 20 : 0) +
      (anatomy.classTabCount > 0 ? 15 : 0) +
      (anatomy.hasUnifiedResponseTabs ? 15 : 0);

    results.studentsUrl = { valid, score, matchedChecks: matched, missingChecks: missing };
  }

  // 2. Itinerário Digital (itinerarioUrl)
  {
    const matched = [];
    const missing = [];
    if (anatomy.hasItinerarioHeader) matched.push('Colunas de Aluno, Componente e Participação/Acertos encontradas');
    if (anatomy.hasItinerarioTabOrCol) matched.push('Identificação de Itinerário presente');
    if (anatomy.itinerarioRows > 0) matched.push('Registros de avaliação do Itinerário encontrados');

    if (!anatomy.hasItinerarioHeader) {
      missing.push('Não encontramos colunas de Aluno, Componente/Itinerário e Participação/Acertos');
    }
    if (anatomy.itinerarioRows === 0) {
      missing.push('Não encontramos linhas preenchidas de estudantes no Itinerário');
    }

    const valid = anatomy.hasItinerarioHeader && anatomy.itinerarioRows > 0;
    const score =
      (valid ? 75 : 0) +
      (anatomy.hasItinerarioTabOrCol ? 25 : 0);

    results.itinerarioUrl = { valid, score, matchedChecks: matched, missingChecks: missing };
  }

  // 3. Descritores Prova Paulista (disciplinaUrl)
  {
    const matched = [];
    const missing = [];
    if (anatomy.hasColDDisciplina) matched.push('Coluna D com disciplinas reconhecidas');
    if (anatomy.hasDescritorHeader) matched.push('Cabeçalhos de Descritores/Habilidades/Disciplina encontrados');
    if (anatomy.hasPercentHeaderOrDecimal) matched.push('Colunas de percentual (%) identificadas');
    if (anatomy.hasHabilidadeCode) matched.push('Códigos de habilidade/descritor detectados');

    if (!anatomy.hasColDDisciplina && !anatomy.hasDescritorHeader) {
      missing.push('Não encontramos a estrutura de Disciplina (Coluna D) / Descritores');
    }
    if (anatomy.descritorRows === 0) {
      missing.push('Não encontramos linhas de disciplinas/descritores preenchidas');
    }

    const valid =
      !anatomy.hasTutoriaRoster &&
      !anatomy.hasItinerarioHeader &&
      (anatomy.hasColDDisciplina || (anatomy.hasDescritorHeader && anatomy.hasPercentHeaderOrDecimal)) &&
      anatomy.descritorRows > 0;

    const score =
      (valid ? 70 : 0) +
      (anatomy.hasColDDisciplina ? 15 : 0) +
      (anatomy.hasHabilidadeCode ? 15 : 0) +
      (anatomy.hasBimestreTabs ? 5 : 0);

    results.disciplinaUrl = { valid, score, matchedChecks: matched, missingChecks: missing };
  }

  // 4. Conselho de Classe (conceitoUrl)
  {
    const matched = [];
    const missing = [];
    if (anatomy.hasSedMetadata) matched.push('Cabeçalho institucional do Mapão SED / Conselho detectado');
    if (anatomy.hasFaltasOrFreq || anatomy.hasSedSubHeaderMFA) matched.push('Colunas de Faltas (TF) e/ou Frequência encontradas');
    if (anatomy.hasConceitoSituacaoWithSubjects) matched.push('Colunas de Situação do aluno e disciplinas identificadas');
    if (anatomy.hasConceitoSimpleGrades) matched.push('Notas por disciplina identificadas');

    if (!anatomy.hasAnyStudentHeader) {
      missing.push('Não encontramos a coluna de Aluno/Estudante');
    }
    if (!anatomy.hasSedMetadata && !anatomy.hasFaltasOrFreq && !anatomy.hasSedSubHeaderMFA && !anatomy.hasConceitoSituacaoWithSubjects && !anatomy.hasConceitoSimpleGrades) {
      missing.push('Não encontramos colunas de notas, faltas ou frequência do Conselho de Classe');
    }
    if (anatomy.conceitoStudentRows === 0) {
      missing.push('Não encontramos linhas válidas de estudantes com notas');
    }

    // Diferencia Conselho de Classe vs Prova Paulista:
    // Se tem sinal explícito de SED (metadata, Faltas/Freq, M/F/AC ou Situação+Disciplinas) é Conselho forte.
    // Se NÃO tem sinal de SED mas tem "Resultado/% Acertos" da Prova Paulista, é Prova Paulista (não Conselho).
    const strongSedSignal =
      anatomy.hasSedMetadata ||
      anatomy.hasFaltasOrFreq ||
      anatomy.hasSedSubHeaderMFA ||
      anatomy.hasConceitoSituacaoWithSubjects;

    const looksStrictlyLikeProva =
      !strongSedSignal && anatomy.hasProvaResultCol;

    const valid =
      !anatomy.hasTutoriaRoster &&
      !anatomy.hasItinerarioHeader &&
      !looksStrictlyLikeProva &&
      anatomy.conceitoStudentRows > 0 &&
      (strongSedSignal || anatomy.hasConceitoSimpleGrades);

    const score =
      (valid ? 60 : 0) +
      (anatomy.hasSedMetadata ? 20 : 0) +
      (anatomy.hasFaltasOrFreq || anatomy.hasSedSubHeaderMFA ? 20 : 0) +
      (anatomy.hasConceitoSituacaoWithSubjects ? 10 : 0);

    results.conceitoUrl = { valid, score, matchedChecks: matched, missingChecks: missing };
  }

  // 5. Prova Paulista (provaUrl)
  {
    const matched = [];
    const missing = [];
    if (anatomy.hasProvaResultCol) matched.push('Coluna de Resultado / (%) Acertos identificada');
    if (anatomy.hasProvaSubjectCols) matched.push('Colunas de disciplinas da Prova Paulista encontradas');
    if (anatomy.hasProvaScoreValues) matched.push('Notas/percentuais de desempenho identificados');
    if (anatomy.hasBimestreTabs) matched.push('Abas no padrão Turma-Bimestre detectadas');

    if (!anatomy.hasAnyStudentHeader) {
      missing.push('Não encontramos a coluna de Aluno/Estudante');
    }
    if (!anatomy.hasProvaResultCol && !anatomy.hasProvaSubjectCols) {
      missing.push('Não encontramos colunas de Resultado (%) e disciplinas avaliadas na Prova Paulista');
    }
    if (anatomy.provaStudentRows === 0) {
      missing.push('Não encontramos registros de desempenho dos estudantes');
    }

    const strongSedSignal =
      anatomy.hasSedMetadata ||
      anatomy.hasFaltasOrFreq ||
      anatomy.hasSedSubHeaderMFA;

    const valid =
      !anatomy.hasTutoriaRoster &&
      !anatomy.hasItinerarioHeader &&
      !strongSedSignal &&
      anatomy.provaStudentRows > 0 &&
      ((anatomy.hasProvaResultCol && (anatomy.hasProvaSubjectCols || anatomy.hasProvaScoreValues)) ||
        (anatomy.hasProvaSubjectCols && anatomy.hasProvaScoreValues && anatomy.hasBimestreTabs));

    const score =
      (valid ? 65 : 0) +
      (anatomy.hasProvaResultCol ? 20 : 0) +
      (anatomy.hasProvaSubjectCols ? 10 : 0) +
      (anatomy.hasBimestreTabs ? 5 : 0);

    results.provaUrl = { valid, score, matchedChecks: matched, missingChecks: missing };
  }

  return results;
};

/**
 * Valida se uma planilha (workbook XLSX) corresponde ao card esperado (`expectedKey`).
 * Retorna um laudo estruturado com `valid`, `detectedType`, `matchedChecks`, `missingChecks`,
 * `reasonCode` e `summary`.
 */
export const validateWorkbookForSlot = (wb, XLSX, expectedKey, metadata = {}) => {
  const slotInfo = DOCUMENT_SLOT_INFO[expectedKey] || {
    key: expectedKey,
    title: 'Documento',
    expectedItems: [],
  };

  if (!wb || !Array.isArray(wb.SheetNames) || wb.SheetNames.length === 0) {
    return {
      valid: false,
      expectedType: expectedKey,
      detectedType: null,
      confidence: 'none',
      isOfficialModel: false,
      matchedChecks: [],
      missingChecks: ['A planilha não contém abas legíveis.'],
      reasonCode: 'EMPTY_SPREADSHEET',
      summary: `A planilha enviada para "${slotInfo.title}" está vazia ou não possui abas válidas.`,
      fileName: metadata.name || '',
    };
  }

  const anatomy = analyzeWorkbookAnatomy(wb, XLSX);

  if (anatomy.totalNonEmptyRows <= 1 && !anatomy.officialType) {
    return {
      valid: false,
      expectedType: expectedKey,
      detectedType: null,
      confidence: 'none',
      isOfficialModel: false,
      matchedChecks: [],
      missingChecks: ['A planilha está vazia ou contém apenas cabeçalho sem registros preenchidos.'],
      reasonCode: 'EMPTY_SPREADSHEET',
      summary: `A planilha enviada para "${slotInfo.title}" está vazia ou sem dados preenchidos.`,
      fileName: metadata.name || '',
    };
  }

  // Assinatura oficial opcional na aba _CONFIG tem precedência máxima
  if (anatomy.officialType) {
    if (anatomy.officialType === expectedKey) {
      return {
        valid: true,
        expectedType: expectedKey,
        detectedType: expectedKey,
        confidence: 'high',
        isOfficialModel: true,
        matchedChecks: ['Modelo oficial TutorDash verificado via assinatura _CONFIG'],
        missingChecks: [],
        reasonCode: 'OK',
        summary: `Modelo oficial de ${slotInfo.title} verificado com sucesso.`,
        fileName: metadata.name || '',
      };
    }

    const detectedInfo = DOCUMENT_SLOT_INFO[anatomy.officialType];
    return {
      valid: false,
      expectedType: expectedKey,
      detectedType: anatomy.officialType,
      confidence: 'high',
      isOfficialModel: true,
      matchedChecks: [`Modelo oficial identificado como "${detectedInfo?.title || anatomy.officialType}"`],
      missingChecks: [`Este arquivo pertence ao card "${detectedInfo?.title || anatomy.officialType}", não a "${slotInfo.title}".`],
      reasonCode: 'WRONG_DOCUMENT_TYPE',
      summary: `Esta planilha não é de ${slotInfo.title}. Ela corresponde ao card ${detectedInfo?.title || anatomy.officialType}.`,
      fileName: metadata.name || '',
    };
  }

  const evaluations = evaluateSlotCandidates(anatomy);
  const expectedEval = evaluations[expectedKey] || {
    valid: false,
    score: 0,
    matchedChecks: [],
    missingChecks: ['Tipo de documento não suportado para validação.'],
  };

  // Identifica qual tipo do TutorDash tem maior aderência estrutural
  const validCandidates = Object.entries(evaluations)
    .filter(([, ev]) => ev.valid)
    .sort((a, b) => b[1].score - a[1].score);

  const bestCandidateKey = validCandidates.length > 0 ? validCandidates[0][0] : null;
  const bestCandidateScore = validCandidates.length > 0 ? validCandidates[0][1].score : 0;

  // Se o slot esperado passou E não há outro slot com assinatura fortemente dominante
  if (expectedEval.valid) {
    const otherDominates =
      bestCandidateKey &&
      bestCandidateKey !== expectedKey &&
      bestCandidateScore >= expectedEval.score + 20;

    if (!otherDominates) {
      return {
        valid: true,
        expectedType: expectedKey,
        detectedType: expectedKey,
        confidence: expectedEval.score >= 75 ? 'high' : 'medium',
        isOfficialModel: false,
        matchedChecks: expectedEval.matchedChecks,
        missingChecks: [],
        reasonCode: 'OK',
        summary: `Estrutura de ${slotInfo.title} verificada com sucesso.`,
        fileName: metadata.name || '',
      };
    }
  }

  // Se não bateu com o card esperado, mas corresponde claramente a OUTRO card do TutorDash
  if (bestCandidateKey && bestCandidateKey !== expectedKey) {
    const detectedInfo = DOCUMENT_SLOT_INFO[bestCandidateKey];
    return {
      valid: false,
      expectedType: expectedKey,
      detectedType: bestCandidateKey,
      confidence: 'high',
      isOfficialModel: false,
      matchedChecks: evaluations[bestCandidateKey].matchedChecks,
      missingChecks:
        expectedEval.missingChecks.length > 0
          ? expectedEval.missingChecks
          : [`Esta planilha tem estrutura de "${detectedInfo?.title}".`],
      reasonCode: 'WRONG_DOCUMENT_TYPE',
      summary: `Esta planilha não corresponde a ${slotInfo.title}. Identificamos que ela é do tipo ${detectedInfo?.title || bestCandidateKey}.`,
      fileName: metadata.name || '',
    };
  }

  // Caso contrário, planilha incompatível (não pertence a nenhum modelo do TutorDash)
  return {
    valid: false,
    expectedType: expectedKey,
    detectedType: null,
    confidence: 'none',
    isOfficialModel: false,
    matchedChecks: [],
    missingChecks:
      expectedEval.missingChecks.length > 0
        ? expectedEval.missingChecks
        : ['A estrutura interna desta planilha não corresponde ao padrão esperado pelo TutorDash.'],
    reasonCode: 'INVALID_STRUCTURE',
    summary: `Esta planilha não é compatível com "${slotInfo.title}" e não pode ser lida corretamente pelo sistema.`,
    fileName: metadata.name || '',
  };
};

/**
 * Valida o card "Formulário de Anotações" (Opção A):
 * - Exige obrigatoriamente Google Forms (MIME ou URL de Forms)
 * - Quando o nome do arquivo está disponível (Picker ou Drive API), exige que o título
 *   contenha termos relacionados a Anotações / Tutoria / TutorDash / Registro / Acompanhamento.
 */
export const validateFormDocument = ({ url = '', name = '', mimeType = '' } = {}) => {
  const cleanUrl = String(url || '').trim();
  const lowerUrl = cleanUrl.toLowerCase();
  const cleanMime = String(mimeType || '').toLowerCase().trim();

  const isSheetMimeOrUrl =
    cleanMime === 'application/vnd.google-apps.spreadsheet' ||
    lowerUrl.includes('docs.google.com/spreadsheets');

  if (isSheetMimeOrUrl) {
    return {
      valid: false,
      expectedType: 'formLink',
      detectedType: null,
      confidence: 'none',
      isOfficialModel: false,
      matchedChecks: [],
      missingChecks: [
        'Este arquivo é uma planilha (Google Sheets), não um Google Forms.',
        'Selecione ou cole o link do Formulário de Anotações (docs.google.com/forms/...).',
      ],
      reasonCode: 'WRONG_MIME_TYPE',
      summary: 'O card "Formulário de Anotações" aceita somente Google Forms, não planilhas.',
      fileName: name || '',
    };
  }

  const isGoogleFormUrl =
    lowerUrl.includes('docs.google.com/forms') ||
    lowerUrl.includes('forms.gle/') ||
    lowerUrl.includes('forms.google.com/');
  const isGoogleFormMime = cleanMime === 'application/vnd.google-apps.form';

  if (!isGoogleFormMime && !isGoogleFormUrl) {
    return {
      valid: false,
      expectedType: 'formLink',
      detectedType: null,
      confidence: 'none',
      isOfficialModel: false,
      matchedChecks: [],
      missingChecks: [
        'O link ou arquivo não é um Google Forms válido.',
        'Use um endereço iniciado por https://docs.google.com/forms/... ou https://forms.gle/...',
      ],
      reasonCode: 'WRONG_MIME_TYPE',
      summary: 'O card "Formulário de Anotações" aceita apenas arquivos ou links do Google Forms.',
      fileName: name || '',
    };
  }

  // Opção A: quando o nome real do formulário está disponível, verifica afinidade pedagógica/tutoria
  const trimmedName = String(name || '').trim();
  if (trimmedName) {
    const normName = normalizeText(trimmedName);
    const hasExpectedKeyword = FORM_ALLOWED_TITLE_KEYWORDS.some((kw) => normName.includes(kw));
    if (!hasExpectedKeyword) {
      return {
        valid: false,
        expectedType: 'formLink',
        detectedType: null,
        confidence: 'none',
        isOfficialModel: false,
        matchedChecks: ['Arquivo identificado como Google Forms'],
        missingChecks: [
          `O título "${trimmedName}" não indica ser um formulário de Anotações/Tutoria.`,
          'Use o Formulário de Anotações da tutoria (ex.: contendo "Anotações", "Tutoria", "Registro" ou "TutorDash" no nome).',
        ],
        reasonCode: 'INVALID_FORM_TITLE',
        summary: `O formulário "${trimmedName}" não parece ser o Formulário de Anotações da tutoria.`,
        fileName: trimmedName,
      };
    }

    return {
      valid: true,
      expectedType: 'formLink',
      detectedType: 'formLink',
      confidence: 'high',
      isOfficialModel: normName.includes('tutordash'),
      matchedChecks: ['Google Forms verificado', 'Título compatível com Formulário de Anotações'],
      missingChecks: [],
      reasonCode: 'OK',
      summary: 'Formulário de Anotações verificado com sucesso.',
      fileName: trimmedName,
    };
  }

  return {
    valid: true,
    expectedType: 'formLink',
    detectedType: 'formLink',
    confidence: 'medium',
    isOfficialModel: false,
    matchedChecks: ['Link do Google Forms verificado'],
    missingChecks: [],
    reasonCode: 'OK',
    summary: 'Link do Google Forms verificado com sucesso.',
    fileName: '',
  };
};

/**
 * Descobre o melhor card para uma planilha com base apenas na estrutura interna
 * (usado na seleção múltipla em lote para confirmar a classificação).
 */
export const detectBestWorkbookSlot = (wb, XLSX, metadata = {}) => {
  if (!wb || !Array.isArray(wb.SheetNames) || wb.SheetNames.length === 0) return null;
  const anatomy = analyzeWorkbookAnatomy(wb, XLSX);
  if (anatomy.officialType) {
    return {
      fieldKey: anatomy.officialType,
      validation: validateWorkbookForSlot(wb, XLSX, anatomy.officialType, metadata),
    };
  }
  const evaluations = evaluateSlotCandidates(anatomy);
  const best = Object.entries(evaluations)
    .filter(([, ev]) => ev.valid)
    .sort((a, b) => b[1].score - a[1].score)[0];

  if (!best) return null;
  return {
    fieldKey: best[0],
    validation: validateWorkbookForSlot(wb, XLSX, best[0], metadata),
  };
};
