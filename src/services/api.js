import { normalizeName, formatBimestre, formatTurma, formatDisciplina, expandSiglaDisciplina, toScale10 } from '../utils/helpers';
import { classifyWorkbookContent } from '../utils/fileClassifier';
import {
  DOCUMENT_SLOT_INFO,
  validateWorkbookForSlot,
  validateFormDocument,
  detectBestWorkbookSlot,
} from '../utils/documentValidator';
import { getValidGoogleAccessToken, getGoogleAuthState, clearGoogleAuthSession, markGoogleConsentRequired, setGoogleScopeMode } from './googleAuth';


let xlsxModulePromise = null;

export const getXLSX = async () => {
  if (!xlsxModulePromise) {
    xlsxModulePromise = import('xlsx');
  }
  return xlsxModulePromise;
};

export const createInvalidDocumentError = (validation) => {
  const err = new Error(
    validation?.summary || 'O arquivo selecionado não possui a estrutura compatível com este card.'
  );
  err.code = 'INVALID_DOCUMENT_STRUCTURE';
  err.validation = validation;
  return err;
};

const createPrivateSheetError = (message, reason = 'PRIVATE_UNAUTHENTICATED') => {
  const err = new Error(
    message ||
      'Esta planilha é privada. Entre com sua conta Google para acessá-la com segurança, sem precisar torná-la pública.'
  );
  err.code = 'PRIVATE_SHEET';
  err.reason = reason;
  return err;
};

const isHtmlArrayBuffer = (arrayBuffer) => {
  if (!arrayBuffer || arrayBuffer.byteLength < 10) return false;
  try {
    const head = new TextDecoder('utf-8')
      .decode(new Uint8Array(arrayBuffer.slice(0, 256)))
      .trim()
      .toLowerCase();
    return head.startsWith('<!doctype html') || head.startsWith('<html') || head.includes('accounts.google.com');
  } catch {
    return false;
  }
};

const isHtmlText = (text) => {
  if (!text) return false;
  const head = String(text).slice(0, 256).trim().toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html') || head.includes('accounts.google.com');
};

const parseDriveApiError = async (res) => {
  let rawMessage = '';
  let reason = '';
  try {
    const json = await res.json();
    rawMessage = String(json?.error?.message || '');
    reason = String(json?.error?.errors?.[0]?.reason || json?.error?.status || '');
  } catch {
    // corpo não-JSON
  }

  const lowerMsg = rawMessage.toLowerCase();
  const lowerReason = reason.toLowerCase();
  const connectedEmail = getGoogleAuthState().email;
  const emailHint = connectedEmail ? ` (${connectedEmail})` : '';

  if (
    lowerReason.includes('accessnotconfigured') ||
    lowerReason.includes('servicedisabled') ||
    lowerMsg.includes('has not been used in project') ||
    lowerMsg.includes('is disabled')
  ) {
    return createPrivateSheetError(
      'A Google Drive API não está ativada no projeto do Google Cloud do seu Client ID. Ative a Google Drive API no Google Cloud Console e tente novamente.',
      'API_DISABLED'
    );
  }

  if (
    lowerReason.includes('appnotauthorizedtofile') ||
    lowerMsg.includes('user has not granted the app') ||
    lowerMsg.includes('app is not authorized')
  ) {
    const authState = getGoogleAuthState();
    if (authState.canUsePicker) {
      return createPrivateSheetError(
        `Esta planilha ainda não foi autorizada para o TutorDash${emailHint}. Abra as Configurações e clique em "Selecionar do Drive" para liberar somente este arquivo.`,
        'APP_NOT_AUTHORIZED'
      );
    }
    setGoogleScopeMode('drive.readonly');
    markGoogleConsentRequired();
    clearGoogleAuthSession();
    return createPrivateSheetError(
      'Precisamos atualizar a permissão de leitura do Google Drive para abrir planilhas pelo link. Clique em "Entrar com Google" abaixo para continuar.',
      'APP_NOT_AUTHORIZED'
    );
  }

  if (
    lowerReason.includes('insufficientpermissions') ||
    lowerReason.includes('insufficient_scope') ||
    lowerMsg.includes('insufficient authentication scopes') ||
    lowerMsg.includes('insufficient permission')
  ) {
    markGoogleConsentRequired();
    clearGoogleAuthSession();
    return createPrivateSheetError(
      'A permissão de leitura do Google Drive não foi marcada no login. Clique em "Entrar com Google" novamente e marque a caixa de acesso ao Google Drive.',
      'INSUFFICIENT_SCOPE'
    );
  }

  if (res.status === 404 || lowerReason.includes('notfound')) {
    const authState = getGoogleAuthState();
    if (authState.isMinimalScope && authState.canUsePicker) {
      return createPrivateSheetError(
        `Esta planilha ainda não foi autorizada no seletor do Google Drive${emailHint}. Abra as Configurações e clique em "Selecionar do Drive" para autorizar somente este arquivo.`,
        'APP_NOT_AUTHORIZED'
      );
    }
    return createPrivateSheetError(
      `Não encontramos esta planilha na conta conectada${emailHint}. Verifique se o arquivo foi compartilhado com esse e-mail ou conecte outra conta Google.`,
      'NOT_FOUND'
    );
  }

  return createPrivateSheetError(
    `A conta conectada${emailHint} não tem permissão para abrir esta planilha. Verifique se ela foi compartilhada com esse e-mail ou entre com outra conta Google.`,
    'PERMISSION_DENIED'
  );
};

// ─────────────────────────────────────────────────────────────────────────────────────
// Baixa uma planilha como ArrayBuffer (XLSX):
// - Se o usuário estiver conectado via Google OAuth 2.0 e a URL for do Google Drive/Sheets,
//   usa diretamente a Google Drive API v3 com Bearer token (suporta planilhas 100% privadas).
// - Caso contrário, usa o proxy interno /api/proxy (planilhas públicas) e detecta
//   redirecionamentos de login / HTML para informar claramente quando a planilha é privada.
// ─────────────────────────────────────────────────────────────────────────────────────
const fetchSpreadsheetBuffer = async (url, contextLabel = 'planilha') => {
  const cleanUrl = String(url || '').trim();
  const idMatch = cleanUrl.match(/\/d\/([^/\s]+)/);
  const accessToken = getValidGoogleAccessToken();

  if (idMatch && accessToken) {
    const cleanId = idMatch[1].replace(/\s+/g, '');
    const exportMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const driveExportUrl = `https://www.googleapis.com/drive/v3/files/${cleanId}/export?mimeType=${encodeURIComponent(exportMime)}`;

    let res = await fetch(driveExportUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    // Se o arquivo no Drive já for um .xlsx enviado (não nativo Google Sheets), baixa o binário direto
    if (res.status === 400) {
      const mediaUrl = `https://www.googleapis.com/drive/v3/files/${cleanId}?alt=media&supportsAllDrives=true`;
      res = await fetch(mediaUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    }

    if (res.status === 401) {
      clearGoogleAuthSession();
      throw createPrivateSheetError(
        'Sua sessão do Google expirou. Conecte sua conta Google novamente para carregar esta planilha privada.',
        'SESSION_EXPIRED'
      );
    }

    if (res.status === 403 || res.status === 404) {
      throw await parseDriveApiError(res);
    }

    if (!res.ok) {
      throw new Error(`Google Drive respondeu ${res.status} ao carregar ${contextLabel}.`);
    }

    return res.arrayBuffer();
  }

  let fetchUrl;
  if (idMatch) {
    const cleanId = idMatch[1].replace(/\s+/g, '');
    fetchUrl = `https://docs.google.com/spreadsheets/d/${cleanId}/export?format=xlsx`;
  } else {
    fetchUrl = cleanUrl;
  }

  // Envia a URL no corpo POST (evita exposição da URL da planilha em query strings/logs — LGPD)
  const res = fetchUrl.includes('/api/proxy?url=')
    ? await fetch(fetchUrl)
    : await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: fetchUrl }),
      });

  if (res.status === 401 || res.status === 403) {
    throw createPrivateSheetError();
  }

  if (!res.ok) {
    throw new Error(`Proxy respondeu ${res.status} ao carregar ${contextLabel}.`);
  }

  const contentType = res.headers?.get?.('content-type') || '';
  if (contentType.toLowerCase().includes('text/html')) {
    throw createPrivateSheetError();
  }

  const arrayBuffer = await res.arrayBuffer();
  if (isHtmlArrayBuffer(arrayBuffer)) {
    throw createPrivateSheetError();
  }

  return arrayBuffer;
};

// ─────────────────────────────────────────────────────────────────────────────────────
// Função central de fetch CSV: usa Google Drive API se conectado, ou proxy interno /api/proxy.
// ─────────────────────────────────────────────────────────────────────────────────────
const fetchAndParseCSV = async (url) => {
  if (!url) return [];

  const cleanUrl = url.trim();
  const idMatch = cleanUrl.match(/\/d\/([^/\s]+)/);
  const accessToken = getValidGoogleAccessToken();

  try {
    if (idMatch && accessToken) {
      const cleanId = idMatch[1].replace(/\s+/g, '');
      const driveCsvUrl = `https://www.googleapis.com/drive/v3/files/${cleanId}/export?mimeType=text%2Fcsv`;
      const res = await fetch(driveCsvUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.status === 401) {
        clearGoogleAuthSession();
        throw createPrivateSheetError(
          'Sua sessão do Google expirou. Conecte sua conta Google novamente para carregar esta planilha privada.',
          'SESSION_EXPIRED'
        );
      }
      if (res.status === 403 || res.status === 404) {
        throw await parseDriveApiError(res);
      }
      if (!res.ok) {
        throw new Error(`Google Drive respondeu ${res.status} ao carregar CSV.`);
      }
      const text = await res.text();
      const XLSX = await getXLSX();
      const wb = XLSX.read(text, { type: 'string' });
      return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
    }

    let fetchUrl;
    if (idMatch) {
      const cleanId = idMatch[1].replace(/\s+/g, '');
      let gidParam = '';
      const gidMatch = cleanUrl.match(/[#&?]gid=([0-9]+)/);
      if (gidMatch) {
        gidParam = `&gid=${gidMatch[1]}`;
      }
      fetchUrl = `https://docs.google.com/spreadsheets/d/${cleanId}/export?format=csv${gidParam}`;
    } else {
      fetchUrl = cleanUrl;
    }

    const res = fetchUrl.includes('/api/proxy?url=')
      ? await fetch(fetchUrl)
      : await fetch('/api/proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: fetchUrl }),
        });
    if (res.status === 401 || res.status === 403) {
      throw createPrivateSheetError();
    }
    if (!res.ok) {
      throw new Error(`Proxy respondeu com status ${res.status}.`);
    }
    const contentType = res.headers?.get?.('content-type') || '';
    if (contentType.toLowerCase().includes('text/html')) {
      throw createPrivateSheetError();
    }
    const text = await res.text();
    if (isHtmlText(text)) {
      throw createPrivateSheetError();
    }
    const XLSX = await getXLSX();
    const wb = XLSX.read(text, { type: 'string' });
    return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
  } catch (error) {
    if (error?.code === 'PRIVATE_SHEET') throw error;
    console.error('[fetchAndParseCSV] Falhou:', error.message);
    throw new Error(
      'Não foi possível carregar a planilha. Verifique se o link está correto ou conecte sua conta Google.'
    );
  }
};


const normalizeHeader = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();

const normalizeHeaderToken = (value) =>
  normalizeHeader(value).replace(/\s+/g, '');

const normalizeCompact = (value) =>
  normalizeHeader(value)
    .replace(/[\s():%._-]+/g, '')
    .trim();

const isAttendanceIndexHeader = (value) => {
  const compact = normalizeCompact(value);
  return compact === 'F' ||
    compact === 'AC' ||
    compact === 'FTAN' ||
    compact === 'FRE' ||
    compact === 'FREQ' ||
    compact === 'FREAN' ||
    compact === 'FREANPERCENT' ||
    compact === 'FREAN%' ||
    compact === 'FREQUENCIAANUAL' ||
    compact === 'FREQUENCIAAN' ||
    compact === 'FREQUENCIA' ||
    compact.startsWith('FRE') ||
    compact.startsWith('FREQ') ||
    compact.includes('FALTA') ||
    compact.includes('FREQUEN');
};

const isRefSpreadsheetError = (value) => {
  const normalized = normalizeHeaderToken(value).replace(/!/g, '');
  return normalized === '#REF';
};

const sanitizeCellText = (value) => {
  const text = String(value || '').trim();
  return isRefSpreadsheetError(text) ? '' : text;
};

// Converte serial numérico do Excel (ex: 46027.54268518519) ou texto de data para
// 'dd/mm/aaaa HH:MM' no padrão brasileiro.
// A parte inteira do serial = data; a parte fracionária = horário local (fuso da planilha).
const excelSerialToDate = (value) => {
  if (value === undefined || value === null || value === '') return 'S/ Data';
  const str = String(value).trim();
  if (!str) return 'S/ Data';

  const pad = (n) => String(n).padStart(2, '0');

  // ── Caso 1: texto dd/mm/aaaa (com ou sem horário HH:MM) ──
  const dmyMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (dmyMatch) {
    const datePart = `${pad(dmyMatch[1])}/${pad(dmyMatch[2])}/${dmyMatch[3]}`;
    if (dmyMatch[4] !== undefined) {
      return `${datePart} ${pad(dmyMatch[4])}:${pad(dmyMatch[5])}`;
    }
    return datePart;
  }

  // ── Caso 2: texto ISO aaaa-mm-dd (com ou sem horário T/espaço HH:MM) ──
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);
  if (isoMatch) {
    const datePart = `${pad(isoMatch[3])}/${pad(isoMatch[2])}/${isoMatch[1]}`;
    if (isoMatch[4] !== undefined) {
      return `${datePart} ${pad(isoMatch[4])}:${pad(isoMatch[5])}`;
    }
    return datePart;
  }

  // ── Caso 3: serial numérico do Excel ──
  // Parte inteira → data; parte fracionária → horário local da planilha (já em UTC-3).
  const serial = parseFloat(str);
  if (!isNaN(serial) && serial > 1000) {
    const intPart  = Math.floor(serial);
    const fracPart = serial - intPart;

    // Data via componentes UTC (a conversão intPart-25569 já mapeia para o calendário local)
    const utcMs = intPart * 86400 * 1000 - 25569 * 86400 * 1000;
    const date  = new Date(utcMs);
    if (isNaN(date.getTime())) return str;
    const datePart = `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`;

    // Horário: parte fracionária × minutos do dia, arredondado ao minuto
    if (fracPart > 0) {
      const totalMin = Math.round(fracPart * 1440); // 1440 = 24 × 60
      const hh = Math.floor(totalMin / 60) % 24;
      const mm = totalMin % 60;
      return `${datePart} ${pad(hh)}:${pad(mm)}`;
    }

    return datePart;
  }

  return str; // fallback: devolve como está
};




const isClassTabName = (sheetName) => /^\d+\s*[A-Za-z]$/.test(String(sheetName || '').trim());

const isResponsesTabName = (sheetName) =>
  /^RESPOSTAS\s*[-–]\s*\d+\s*[A-Z]$/.test(normalizeHeader(sheetName));

const isSystemTechnicalTabName = (sheetName) => {
  const token = normalizeHeaderToken(sheetName);
  return (
    token === '_CONFIG' ||
    token === 'CONFIG' ||
    token === 'LOG_EXCLUSOES' ||
    token === 'LOGEXCLUSOES' ||
    token === 'ANOTACOES' ||
    isResponsesTabName(sheetName)
  );
};

const isTutorColumnHeader = (token) =>
  token === 'TUTOR' ||
  token === 'TUTORA' ||
  token.includes('PROFESSOR') ||
  token.includes('DOCENTE') ||
  (token.includes('TUTOR') && !token.includes('TUTORAD'));

const isStudentColumnHeader = (token) =>
  token === 'ALUNO' ||
  token === 'ALUNOS' ||
  token === 'NOME' ||
  token === 'ESTUDANTE' ||
  token === 'TUTORADO' ||
  token.includes('NOMEDOALUNO') ||
  token.includes('ALUNO') ||
  token.includes('ESTUDANTE') ||
  (token.includes('TUTORADO') && !token.includes('QUANTIDADE'));

const isStatusColumnHeader = (token) =>
  token === 'STATUS' || token === 'SITUACAO' || token === 'CONDICAO';

const isTutoriaRosterSheet = (ws, XLSX) => {
  if (!ws) return false;
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
  if (!rows || rows.length <= 1) return false;

  for (let r = 0; r < Math.min(rows.length, 5); r++) {
    const tokens = (rows[r] || []).map(normalizeHeaderToken);
    const hasTurma = tokens.some(h => h.includes('TURMA') || h.includes('SERIE') || h.includes('CLASSE'));
    const hasTutor = tokens.some(isTutorColumnHeader);
    const hasStudent = tokens.some(isStudentColumnHeader);
    const looksLikeTutorSummary =
      tokens.some(h => h.includes('QUANTIDADE') || h === 'LIMITE' || h.includes('EMAIL')) &&
      !hasTurma &&
      !hasTutor;

    if (looksLikeTutorSummary) return false;
    if ((hasTurma && hasStudent) || (hasTurma && hasTutor) || (hasStudent && hasTutor)) {
      return true;
    }
  }
  return false;
};

const getInactiveTurmasFromConfig = (wb, XLSX) => {
  const inactive = new Set();
  const configName = (wb.SheetNames || []).find(sn => {
    const token = normalizeHeaderToken(sn);
    return token === '_CONFIG' || token === 'CONFIG';
  });
  if (!configName || !wb.Sheets?.[configName]) return inactive;

  const rows = XLSX.utils.sheet_to_json(wb.Sheets[configName], { header: 1 });
  if (!rows || rows.length <= 1) return inactive;

  const header = (rows[0] || []).map(normalizeHeaderToken);
  const turmaCol = header.findIndex(h => h === 'TURMA' || h.includes('TURMA'));
  const ativaCol = header.findIndex(h => h === 'ATIVA' || h === 'ATIVO' || h === 'STATUS');
  if (turmaCol === -1 || ativaCol === -1) return inactive;

  rows.slice(1).forEach(row => {
    const turmaVal = sanitizeCellText(row?.[turmaCol]);
    const ativaVal = normalizeHeaderToken(row?.[ativaCol]);
    if (!turmaVal) return;
    if (['NAO', 'N', 'FALSE', '0', 'INATIVA', 'INATIVO', 'NAOATIVO', 'NAOATIVA'].includes(ativaVal)) {
      inactive.add(formatTurma(turmaVal));
    }
  });
  return inactive;
};

// Cache em memória de sessão para anotações embutidas e detecção do formato unificado
// (ex: abas de turma "6A"/"6B" + abas "Respostas - 6A" ou "Anotações" na mesma planilha).
const embeddedNotesByUrl = new Map();
const unifiedWorkbookByUrl = new Map();

export const getEmbeddedNotesForUrl = (url) => {
  if (!url) return [];
  return embeddedNotesByUrl.get(String(url).trim()) || [];
};

export const isUnifiedStudentsUrl = (url) => {
  if (!url) return false;
  return unifiedWorkbookByUrl.get(String(url).trim()) === true;
};

export const clearApiMemoryCaches = () => {
  embeddedNotesByUrl.clear();
  unifiedWorkbookByUrl.clear();
};

export const isUnifiedTutoriaWorkbook = (wb, XLSX) => {
  if (!wb || !Array.isArray(wb.SheetNames)) return false;

  const hasClassTabs = wb.SheetNames.some(isClassTabName);
  if (!hasClassTabs) return false;

  const hasNoteTabs = wb.SheetNames.some(
    sn => isResponsesTabName(sn) || normalizeHeaderToken(sn) === 'ANOTACOES'
  );
  if (!hasNoteTabs) return false;

  const baseNames = ['tutoria', 'tutores', 'base'];
  const exactBaseSheet = wb.SheetNames.find(sn => baseNames.includes(sn.toLowerCase().trim()));
  const baseSheetIsRoster = exactBaseSheet ? isTutoriaRosterSheet(wb.Sheets[exactBaseSheet], XLSX) : false;

  return !baseSheetIsRoster;
};

export const inspectStudentsSpreadsheetFormat = async (url) => {
  if (!url) return false;
  const cleanUrl = String(url).trim();
  if (!cleanUrl) return false;

  if (unifiedWorkbookByUrl.has(cleanUrl)) {
    return unifiedWorkbookByUrl.get(cleanUrl);
  }

  const idMatch = cleanUrl.match(/\/d\/([^/\s]+)/);
  if (!idMatch) return false;

  try {
    const arrayBuffer = await fetchSpreadsheetBuffer(cleanUrl, 'formato da planilha');
    const XLSX = await getXLSX();
    const wb = XLSX.read(arrayBuffer, { type: 'array' });

    const isUnified = isUnifiedTutoriaWorkbook(wb, XLSX);
    unifiedWorkbookByUrl.set(cleanUrl, isUnified);

    if (isUnified) {
      const embeddedNotes = extractNotesFromWorkbook(wb, XLSX);
      if (embeddedNotes.length > 0) {
        embeddedNotesByUrl.set(cleanUrl, embeddedNotes);
      } else {
        embeddedNotesByUrl.delete(cleanUrl);
      }
    }

    return isUnified;
  } catch {
    return false;
  }
};

// Inspeciona o conteúdo (abas e cabeçalhos) de uma planilha para classificação automática
// quando o nome do arquivo no Google Drive for genérico.
export const inspectSpreadsheetType = async (url) => {
  if (!url) return null;
  const cleanUrl = String(url).trim();
  if (!cleanUrl) return null;

  try {
    const arrayBuffer = await fetchSpreadsheetBuffer(cleanUrl, 'classificação automática');
    const XLSX = await getXLSX();
    const wb = XLSX.read(arrayBuffer, { type: 'array' });
    const detected = detectBestWorkbookSlot(wb, XLSX);
    return detected?.fieldKey || classifyWorkbookContent(wb, XLSX);
  } catch {
    return null;
  }
};

// Executa o Raio-X Estrutural de uma planilha ou formulário para um card específico.
// Retorna o laudo completo ({ valid, expectedType, detectedType, matchedChecks, missingChecks, reasonCode, summary }).
export const validateDocumentForSlot = async (url, expectedKey, metadata = {}) => {
  const cleanUrl = String(url || '').trim();
  const cleanMime = String(metadata.mimeType || '').toLowerCase().trim();
  const slotInfo = DOCUMENT_SLOT_INFO[expectedKey] || { title: 'Documento' };

  if (!cleanUrl) {
    return {
      valid: false,
      expectedType: expectedKey,
      detectedType: null,
      confidence: 'none',
      isOfficialModel: false,
      matchedChecks: [],
      missingChecks: ['Nenhum arquivo ou link informado.'],
      reasonCode: 'INVALID_STRUCTURE',
      summary: `Nenhum documento informado para "${slotInfo.title}".`,
      fileName: metadata.name || '',
    };
  }

  // Card de Formulário de Anotações (Google Forms)
  if (expectedKey === 'formLink') {
    let resolvedName = metadata.name || '';
    let resolvedMime = metadata.mimeType || '';

    // Se o usuário colou manualmente o link do Forms e está conectado ao Drive,
    // tenta ler o título/MIME real via Drive API (sem exigir escopo extra)
    if (!resolvedName) {
      const formIdMatch = cleanUrl.match(/\/forms\/d\/(?:e\/)?([^/\s?#]+)/i);
      const accessToken = getValidGoogleAccessToken();
      if (formIdMatch && accessToken && !cleanUrl.includes('/forms/d/e/')) {
        try {
          const metaRes = await fetch(
            `https://www.googleapis.com/drive/v3/files/${formIdMatch[1]}?fields=name,mimeType&supportsAllDrives=true`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
          );
          if (metaRes.ok) {
            const metaJson = await metaRes.json();
            if (metaJson?.name) resolvedName = metaJson.name;
            if (metaJson?.mimeType) resolvedMime = metaJson.mimeType;
          }
        } catch {
          // Fallback silencioso para validação pela URL do Forms
        }
      }
    }

    return validateFormDocument({
      url: cleanUrl,
      name: resolvedName,
      mimeType: resolvedMime,
    });
  }

  // Cards de planilha: se o usuário inseriu um Google Forms, já sugere mover para o card de Formulário
  const lowerUrl = cleanUrl.toLowerCase();
  if (
    cleanMime === 'application/vnd.google-apps.form' ||
    lowerUrl.includes('docs.google.com/forms') ||
    lowerUrl.includes('forms.gle/') ||
    lowerUrl.includes('forms.google.com/')
  ) {
    const formCheck = validateFormDocument({ url: cleanUrl, name: metadata.name, mimeType: cleanMime });
    return {
      valid: false,
      expectedType: expectedKey,
      detectedType: formCheck.valid ? 'formLink' : null,
      confidence: 'high',
      isOfficialModel: false,
      matchedChecks: formCheck.valid ? ['Arquivo identificado como Formulário de Anotações (Google Forms)'] : [],
      missingChecks: [`Este arquivo é um Google Forms, não uma planilha de "${slotInfo.title}".`],
      reasonCode: formCheck.valid ? 'WRONG_DOCUMENT_TYPE' : 'WRONG_MIME_TYPE',
      summary: formCheck.valid
        ? `Este arquivo é um Google Forms, não uma planilha de ${slotInfo.title}. Deseja movê-lo para Formulário de Anotações?`
        : `Este arquivo é um Google Forms e não pode ser usado em "${slotInfo.title}".`,
      fileName: metadata.name || '',
    };
  }

  // Inspeciona o conteúdo real da planilha
  try {
    const arrayBuffer = await fetchSpreadsheetBuffer(cleanUrl, slotInfo.title.toLowerCase());
    const XLSX = await getXLSX();
    const wb = XLSX.read(arrayBuffer, { type: 'array' });
    const validation = validateWorkbookForSlot(wb, XLSX, expectedKey, metadata);

    // Aproveita a leitura já feita para preencher cache de planilha unificada de Tutoria
    if (expectedKey === 'studentsUrl' && validation.valid) {
      const isUnified = isUnifiedTutoriaWorkbook(wb, XLSX);
      unifiedWorkbookByUrl.set(cleanUrl, isUnified);
      if (isUnified) {
        const embeddedNotes = extractNotesFromWorkbook(wb, XLSX);
        if (embeddedNotes.length > 0) {
          embeddedNotesByUrl.set(cleanUrl, embeddedNotes);
        }
      }
    }

    return validation;
  } catch (error) {
    if (error?.code === 'PRIVATE_SHEET') {
      return {
        valid: false,
        expectedType: expectedKey,
        detectedType: null,
        confidence: 'none',
        isOfficialModel: false,
        matchedChecks: [],
        missingChecks: [error.message],
        reasonCode: 'PERMISSION_DENIED',
        permissionReason: error.reason || 'PERMISSION_DENIED',
        summary: error.message,
        fileName: metadata.name || '',
      };
    }

    return {
      valid: false,
      expectedType: expectedKey,
      detectedType: null,
      confidence: 'none',
      isOfficialModel: false,
      matchedChecks: [],
      missingChecks: [
        'Não foi possível ler a estrutura interna desta planilha. Verifique se o link está correto e acessível.',
      ],
      reasonCode: 'READ_ERROR',
      summary: `Não foi possível validar a planilha para "${slotInfo.title}".`,
      fileName: metadata.name || '',
    };
  }
};

// Inspeciona e valida uma planilha em lote para confirmar a qual card ela realmente pertence.
export const inspectSpreadsheetWithValidation = async (url, metadata = {}) => {
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl) return { fieldKey: null, validation: null };

  try {
    const arrayBuffer = await fetchSpreadsheetBuffer(cleanUrl, 'classificação estrutural');
    const XLSX = await getXLSX();
    const wb = XLSX.read(arrayBuffer, { type: 'array' });
    const detected = detectBestWorkbookSlot(wb, XLSX, metadata);
    if (detected?.fieldKey && detected.validation?.valid) {
      return detected;
    }

    return {
      fieldKey: null,
      validation: {
        valid: false,
        expectedType: null,
        detectedType: null,
        confidence: 'none',
        isOfficialModel: false,
        matchedChecks: [],
        missingChecks: [
          'A estrutura interna desta planilha não corresponde a nenhum modelo aceito pelo TutorDash (Tutoria, Conselho de Classe, Prova Paulista, Descritores ou Itinerário Digital).',
        ],
        reasonCode: 'INVALID_STRUCTURE',
        summary: `A planilha "${metadata.name || 'selecionada'}" não corresponde a nenhum modelo compatível do TutorDash.`,
        fileName: metadata.name || '',
      },
    };
  } catch (error) {
    if (error?.code === 'PRIVATE_SHEET') {
      return {
        fieldKey: null,
        validation: {
          valid: false,
          expectedType: null,
          detectedType: null,
          confidence: 'none',
          isOfficialModel: false,
          matchedChecks: [],
          missingChecks: [error.message],
          reasonCode: 'PERMISSION_DENIED',
          permissionReason: error.reason || 'PERMISSION_DENIED',
          summary: error.message,
          fileName: metadata.name || '',
        },
      };
    }

    return {
      fieldKey: null,
      validation: {
        valid: false,
        expectedType: null,
        detectedType: null,
        confidence: 'none',
        isOfficialModel: false,
        matchedChecks: [],
        missingChecks: ['Não foi possível ler a planilha para validar sua estrutura.'],
        reasonCode: 'READ_ERROR',
        summary: `Não foi possível ler "${metadata.name || 'a planilha selecionada'}".`,
        fileName: metadata.name || '',
      },
    };
  }
};

export const parsePlanilhaTurmaAba = (rows, sheetName) => {
  if (!Array.isArray(rows) || rows.length <= 1) return [];

  let headerRowIdx = 0;
  for (let r = 0; r < Math.min(rows.length, 6); r++) {
    const tokens = (rows[r] || []).map(normalizeHeaderToken);
    if (tokens.some(isStudentColumnHeader) && tokens.some(isTutorColumnHeader)) {
      headerRowIdx = r;
      break;
    }
  }

  const header = (rows[headerRowIdx] || []).map(normalizeHeaderToken);
  const alunoCol = header.findIndex(isStudentColumnHeader);
  const tutorCol = header.findIndex(isTutorColumnHeader);
  const statusCol = header.findIndex(isStatusColumnHeader);

  if (alunoCol === -1 || tutorCol === -1) return [];

  const turma = formatTurma(sheetName) || String(sheetName || '').trim() || 'Sem Turma';
  const grupos = new Map();

  rows.slice(headerRowIdx + 1).forEach((row) => {
    let aluno = sanitizeCellText(row?.[alunoCol]);

    // Se a coluna de aluno apontou para número (nº chamada) e a próxima coluna tem o nome
    if (/^\d+$/.test(aluno) && row?.[alunoCol + 1]) {
      const nextVal = sanitizeCellText(row[alunoCol + 1]);
      if (nextVal && !/^\d+$/.test(nextVal)) {
        aluno = nextVal;
      }
    }

    if (!aluno) return;
    const normUpper = aluno.toUpperCase();
    if (['ALUNO', 'ALUNOS', 'NOME', 'NOME DO ALUNO', 'TUTORADO', 'ESTUDANTE'].includes(normUpper)) return;

    const tutor = sanitizeCellText(row?.[tutorCol]) || 'Sem Tutor';
    const status = statusCol !== -1 ? sanitizeCellText(row?.[statusCol]) : '';

    const key = `${turma}__${tutor}`;
    if (!grupos.has(key)) {
      grupos.set(key, { turma, tutor, tutorados: [], studentStatuses: {} });
    }

    const grupo = grupos.get(key);
    if (!grupo.tutorados.includes(aluno)) {
      grupo.tutorados.push(aluno);
    }
    if (status) {
      grupo.studentStatuses[normalizeName(aluno)] = status;
    }
  });

  return Array.from(grupos.values()).map((item, idx) => ({
    id: idx,
    turma: item.turma,
    tutor: item.tutor,
    tutorados: item.tutorados,
    ...(Object.keys(item.studentStatuses).length > 0 ? { studentStatuses: item.studentStatuses } : {})
  }));
};

export const parsePlanilhaTutoriaMedio = (csvArray, colIndices = {}) => {
  const grupos = new Map();
  let lastTurma = '';

  let headerRowIdx = 0;
  for (let r = 0; r < Math.min(csvArray.length, 6); r++) {
    const rowHeaders = (csvArray[r] || []).map(normalizeHeaderToken);
    if (
      rowHeaders.some(h => h.includes('TURMA') || h.includes('SERIE') || h.includes('CLASSE')) &&
      rowHeaders.some(isStudentColumnHeader)
    ) {
      headerRowIdx = r;
      break;
    }
  }

  const header = (csvArray[headerRowIdx] || []).map(normalizeHeaderToken);
  let turmaCol = colIndices.turmaCol ?? header.findIndex(h => h.includes('TURMA') || h.includes('SERIE') || h.includes('CLASSE'));
  let tutorCol = colIndices.tutorCol ?? header.findIndex(isTutorColumnHeader);
  let alunoCol = colIndices.alunoCol ?? header.findIndex(isStudentColumnHeader);
  const statusCol = colIndices.statusCol ?? header.findIndex(isStatusColumnHeader);

  if (turmaCol === -1) turmaCol = 0;
  if (tutorCol === -1) tutorCol = 1;
  if (alunoCol === -1) alunoCol = 2;

  csvArray.slice(headerRowIdx + 1).forEach((row) => {
    const turmaSanitized = sanitizeCellText(row?.[turmaCol]);
    const turmaRaw = turmaSanitized ? formatTurma(turmaSanitized) : '';
    const tutorRaw = sanitizeCellText(row?.[tutorCol]);
    let tutorado = sanitizeCellText(row?.[alunoCol]);

    // Se a coluna de aluno apontou para número e a próxima coluna tem o nome
    if (/^\d+$/.test(tutorado) && row?.[alunoCol + 1]) {
      const nextVal = sanitizeCellText(row[alunoCol + 1]);
      if (nextVal && !/^\d+$/.test(nextVal)) {
        tutorado = nextVal;
      }
    }

    if (!tutorado) return;
    const normTut = tutorado.toUpperCase();
    if (normTut === 'ALUNO' || normTut === 'ALUNOS' || normTut.includes('NOME DO ALUNO') || normTut === 'TUTORADO') return;

    const turma = turmaRaw || lastTurma || 'Sem Turma';
    const tutor = tutorRaw || 'Sem Tutor';
    const status = statusCol !== -1 ? sanitizeCellText(row?.[statusCol]) : '';

    if (turmaRaw) lastTurma = turmaRaw;

    const key = `${formatTurma(turma)}__${tutor}`;
    if (!grupos.has(key)) {
      grupos.set(key, { turma: formatTurma(turma), tutor, tutorados: [], studentStatuses: {} });
    }

    const grupo = grupos.get(key);
    if (!grupo.tutorados.includes(tutorado)) {
      grupo.tutorados.push(tutorado);
    }
    if (status) {
      grupo.studentStatuses[normalizeName(tutorado)] = status;
    }
  });

  return Array.from(grupos.values()).map((item, idx) => ({
    id: idx,
    turma: item.turma,
    tutor: item.tutor,
    tutorados: item.tutorados,
    ...(Object.keys(item.studentStatuses).length > 0 ? { studentStatuses: item.studentStatuses } : {})
  }));
};

const parseNotesRows = (notesArray, sourceTag = '') => {
  if (!Array.isArray(notesArray) || notesArray.length <= 1) return [];

  const headers = notesArray[0] || [];
  const normalizedHeaders = headers.map(normalizeHeader);
  const headerTokens = headers.map(normalizeHeaderToken);

  const dateIdx = normalizedHeaders.findIndex(h => h.includes('CARIMBO') || h.includes('DATA'));
  const finalDateIdx = dateIdx !== -1 ? dateIdx : 0;

  // Encontra a coluna "Turma" para saber de onde os nomes começam no layout legado
  const turmaIdx = normalizedHeaders.findIndex(h => h.includes('TURMA'));
  const offset = (turmaIdx !== -1 && turmaIdx > 1) ? (turmaIdx - 1) : 0;

  let tipoIdx = normalizedHeaders.findIndex(h =>
    ['TIPO', 'SESSAO', 'MOTIVO', 'ASSUNTO'].some(kw => h.includes(kw))
  );
  if (tipoIdx === -1) tipoIdx = 19 + offset;

  let teacherIdx = normalizedHeaders.findIndex(h =>
    ['FEITA POR', 'FEITO POR', 'AUTOR', 'PROFESSOR', 'TUTOR', 'EDUCADOR', 'RESPONSAVEL'].some(kw => h.includes(kw))
  );
  if (teacherIdx === -1) teacherIdx = 18 + offset;

  // Ignora "Tipo de anotação", "Esta anotação foi feita por:" e colunas técnicas ao buscar o texto da anotação
  const noteIdx = normalizedHeaders.findIndex((h, idx) => {
    if (!h || idx === tipoIdx || idx === teacherIdx) return false;
    if (h.includes('TIPO') || h.includes('FEITA POR') || h.includes('FEITO POR') || h.includes('ID_RESPOSTA') || h.includes('HASH')) {
      return false;
    }
    return ['ESCREVA', 'ANOTACAO', 'OBS', 'TEXTO', 'OCORRENCIA', 'NOTA'].some(kw => h.includes(kw));
  });

  const idIdx = headerTokens.findIndex(t => t === '_ID_RESPOSTA' || t === 'ID_RESPOSTA' || t === 'IDRESPOSTA');

  // Layout novo: colunas explícitas "Aluno" ou "Nome - 6A", "Nome - 6B", etc.
  const explicitStudentCols = normalizedHeaders.reduce((acc, h, idx) => {
    if (
      h === 'ALUNO' ||
      h === 'ESTUDANTE' ||
      h === 'TUTORADO' ||
      /^NOME\s*[-–]/.test(h)
    ) {
      acc.push(idx);
    }
    return acc;
  }, []);

  // Fallback legado: nomes dos alunos entre Turma e a primeira coluna conhecida
  const nameStart = turmaIdx !== -1 ? turmaIdx + 1 : (2 + offset);
  const knownCols = [teacherIdx, tipoIdx, noteIdx].filter(idx => idx > nameStart);
  const nameEnd = knownCols.length > 0 ? Math.min(...knownCols) : (18 + offset);

  return notesArray.slice(1).map((row, rowIdx) => {
    const teacherRaw = row?.[teacherIdx] ? String(row[teacherIdx]).trim() : '';
    const tipoAnotacaoRaw = row?.[tipoIdx] ? String(row[tipoIdx]).trim() : '';
    const studentNameRaw = explicitStudentCols.length > 0
      ? (explicitStudentCols.map(c => row?.[c]).find(name => name && String(name).trim() !== '') || '')
      : (row?.slice(nameStart, nameEnd).find(name => name && String(name).trim() !== '') || '');
    const idRaw = idIdx !== -1 && row?.[idIdx] ? String(row[idIdx]).trim() : '';

    return {
      id: idRaw || `${sourceTag ? `${sourceTag}-` : ''}${rowIdx}-${Math.random()}`,
      displayDate: excelSerialToDate(row?.[finalDateIdx]),
      studentName: studentNameRaw ? String(studentNameRaw).trim() : '',
      normalizedName: normalizeName(studentNameRaw ? String(studentNameRaw).trim() : ''),
      teacher: teacherRaw || 'Prof Desconhecido',
      note: noteIdx !== -1 && row?.[noteIdx] ? String(row[noteIdx]) : '',
      tipoSessao: tipoAnotacaoRaw
    };
  }).filter(n => n.studentName);
};

export const extractNotesFromWorkbook = (wb, XLSX) => {
  if (!wb || !Array.isArray(wb.SheetNames)) return [];

  const responseSheets = wb.SheetNames.filter(isResponsesTabName);
  const anotacoesSheet = wb.SheetNames.find(sn => normalizeHeaderToken(sn) === 'ANOTACOES');

  const collected = [];
  const seenIds = new Set();

  const appendUnique = (items) => {
    items.forEach(item => {
      if (item.id && !item.id.includes('-0.')) {
        if (seenIds.has(item.id)) return;
        seenIds.add(item.id);
      }
      collected.push(item);
    });
  };

  if (responseSheets.length > 0) {
    responseSheets.forEach(sheetName => {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1 });
      appendUnique(parseNotesRows(rows, sheetName));
    });
  }

  if (collected.length === 0 && anotacoesSheet) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[anotacoesSheet], { header: 1 });
    appendUnique(parseNotesRows(rows, anotacoesSheet));
  }

  return collected.reverse();
};


export const fetchStudents = async (url, { validateStructure = false } = {}) => {
  if (!url) throw new Error("A URL de Tutores não foi configurada");
  try {
    const cleanUrl = url.trim();
    const arrayBuffer = await fetchSpreadsheetBuffer(cleanUrl, 'tutores');
    const XLSX = await getXLSX();
    const wb = XLSX.read(arrayBuffer, { type: 'array' });

    if (validateStructure) {
      const validation = validateWorkbookForSlot(wb, XLSX, 'studentsUrl');
      if (!validation.valid) {
        throw createInvalidDocumentError(validation);
      }
    }

    const isUnified = isUnifiedTutoriaWorkbook(wb, XLSX);
    unifiedWorkbookByUrl.set(cleanUrl, isUnified);

    // Extrai eventuais anotações embutidas (Respostas - <Turma> / Anotações) sem requisição extra
    const embeddedNotes = extractNotesFromWorkbook(wb, XLSX);
    if (embeddedNotes.length > 0) {
      embeddedNotesByUrl.set(cleanUrl, embeddedNotes);
    } else {
      embeddedNotesByUrl.delete(cleanUrl);
    }

    const inactiveTurmas = getInactiveTurmasFromConfig(wb, XLSX);
    const classTabSheets = wb.SheetNames.filter(
      sn => isClassTabName(sn) && !inactiveTurmas.has(formatTurma(sn))
    );

    const baseNames = ['tutoria', 'tutores', 'base'];
    const exactBaseSheet = wb.SheetNames.find(sn => baseNames.includes(sn.toLowerCase().trim()));
    const baseSheetIsRoster = exactBaseSheet ? isTutoriaRosterSheet(wb.Sheets[exactBaseSheet], XLSX) : false;

    let sheetsToProcess;
    if (classTabSheets.length > 0 && !baseSheetIsRoster) {
      // Modelo novo multi-abas: uma aba por turma (ex: 6A, 6B, 7A...) e aba Tutores como cadastro/resumo
      sheetsToProcess = classTabSheets;
    } else if (exactBaseSheet) {
      sheetsToProcess = [exactBaseSheet];
    } else {
      sheetsToProcess = wb.SheetNames.filter(sn => !isSystemTechnicalTabName(sn));
    }

    const allGruposMap = new Map(); // key: "turma__tutor"

    for (const sheetName of sheetsToProcess) {
      const ws = wb.Sheets[sheetName];
      const alunosArray = XLSX.utils.sheet_to_json(ws, { header: 1 });
      if (!alunosArray || alunosArray.length <= 1) continue;

      let headerIdx = 0;
      for (let r = 0; r < Math.min(alunosArray.length, 5); r++) {
        const rowTokens = (alunosArray[r] || []).map(normalizeHeaderToken);
        if (
          rowTokens.some(h => h.includes('TURMA') || h.includes('SERIE') || h.includes('CLASSE')) ||
          rowTokens.some(isTutorColumnHeader) ||
          rowTokens.some(isStudentColumnHeader)
        ) {
          headerIdx = r;
          break;
        }
      }

      const header = alunosArray[headerIdx] || [];
      const normalizedHeader = header.map(normalizeHeaderToken);
      const hasStudentCol = normalizedHeader.some(isStudentColumnHeader);
      const hasTurmaCol = normalizedHeader.some(h => h.includes('TURMA') || h.includes('SERIE') || h.includes('CLASSE'));
      const hasTutorCol = normalizedHeader.some(isTutorColumnHeader);

      const isFormatoMedio =
        (normalizedHeader.includes('TURMA') && hasTutorCol && normalizedHeader.includes('TUTORADO')) ||
        (hasTurmaCol && hasStudentCol);
      const isFormatoTurmaPorAba = !hasTurmaCol && hasStudentCol && hasTutorCol;

      let parsedSheetGrupos;
      if (isFormatoTurmaPorAba) {
        parsedSheetGrupos = parsePlanilhaTurmaAba(alunosArray.slice(headerIdx), sheetName);
      } else if (isFormatoMedio) {
        parsedSheetGrupos = parsePlanilhaTutoriaMedio(alunosArray.slice(headerIdx));
      } else {
        const tTurmaIdx = header.findIndex(h => h && String(h).toLowerCase().includes('turma'));
        const tTutorIdx = header.findIndex(h => h && ['tutor', 'professor'].some(kw => String(h).toLowerCase().includes(kw)));

        const colTurma = tTurmaIdx !== -1 ? tTurmaIdx : 1;
        const colTutor = tTutorIdx !== -1 ? tTutorIdx : 16;

        parsedSheetGrupos = alunosArray.slice(headerIdx + 1).map((row, idx) => {
          const startName = colTurma + 1;
          const endName = colTutor;
          const tutoradosRaw = row.slice(startName, endName) || [];
          const tutorados = tutoradosRaw
            .map(sanitizeCellText)
            .filter(t => t !== "" && !['ALUNO', 'NOME', 'SITUAÇÃO'].includes(t.toUpperCase()));

          const turmaSanitized = sanitizeCellText(row[colTurma]);
          const turmaRaw = turmaSanitized ? formatTurma(turmaSanitized) : formatTurma(sheetName);
          const tutorRaw = sanitizeCellText(row[colTutor]);

          return {
            id: idx,
            turma: turmaRaw || 'Sem Turma',
            tutorados,
            tutor: tutorRaw || 'Não Atribuído'
          };
        }).filter(item => item.tutorados.length > 0);
      }

      parsedSheetGrupos.forEach(g => {
        const key = `${formatTurma(g.turma)}__${g.tutor}`;
        if (!allGruposMap.has(key)) {
          allGruposMap.set(key, { turma: formatTurma(g.turma), tutor: g.tutor, tutorados: [], studentStatuses: {} });
        }
        const existing = allGruposMap.get(key);
        g.tutorados.forEach(nome => {
          if (!existing.tutorados.includes(nome)) {
            existing.tutorados.push(nome);
          }
        });
        if (g.studentStatuses) {
          Object.assign(existing.studentStatuses, g.studentStatuses);
        }
      });
    }

    const formattedAlunos = Array.from(allGruposMap.values()).map((g, idx) => ({
      id: idx,
      turma: g.turma,
      tutor: g.tutor,
      tutorados: g.tutorados,
      ...(Object.keys(g.studentStatuses).length > 0 ? { studentStatuses: g.studentStatuses } : {})
    }));

    if (formattedAlunos.length === 0) throw new Error("Nenhum dado válido de tutoria encontrado.");
    return formattedAlunos;
  } catch (error) {
    if (error?.code === 'PRIVATE_SHEET' || error?.code === 'INVALID_DOCUMENT_STRUCTURE') {
      throw error;
    }
    console.error('[fetchStudents] Falhou ao processar Tutoria:', error.message);
    throw new Error(
      'Não foi possível processar a planilha de Tutoria. Verifique o formato e os dados do arquivo.'
    );
  }
};

export const fetchNotes = async (url) => {
  if (!url) return [];

  const cleanUrl = url.trim();
  const idMatch = cleanUrl.match(/\/d\/([^/\s]+)/);
  const hasGid = /[#&?]gid=([0-9]+)/.test(cleanUrl);

  // Para URLs Google Sheets sem gid específico, baixa em XLSX para suportar
  // o modelo novo multi-abas ("Respostas - 6A", "Respostas - 6B", "Anotações")
  if (idMatch && !hasGid) {
    try {
      const arrayBuffer = await fetchSpreadsheetBuffer(cleanUrl, 'anotações');
      const XLSX = await getXLSX();
      const wb = XLSX.read(arrayBuffer, { type: 'array' });

      const hasStructuredNoteSheets = (wb.SheetNames || []).some(
        sn => isResponsesTabName(sn) || normalizeHeaderToken(sn) === 'ANOTACOES'
      );
      if (hasStructuredNoteSheets) {
        return extractNotesFromWorkbook(wb, XLSX);
      }

      const firstSheet = wb.SheetNames?.[0];
      if (!firstSheet) return [];
      const notesArray = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { header: 1 });
      return parseNotesRows(notesArray).reverse();
    } catch (error) {
      if (error?.code === 'PRIVATE_SHEET') throw error;
      console.error('[fetchNotes] Falhou:', error.message);
      throw new Error(
        'Não foi possível carregar a planilha. Verifique se o link está correto ou conecte sua conta Google.'
      );
    }
  }

  const notesArray = await fetchAndParseCSV(url);
  return parseNotesRows(notesArray).reverse();
};

export const fetchProvas = async (url, { validateStructure = false } = {}) => {
  if (!url) return [];

  // ── Busca o arquivo como XLSX para ler TODAS as abas ──────────────────────
  // CSV (export?format=csv) só exporta a primeira aba — por isso usamos xlsx.
  const arrayBuffer = await fetchSpreadsheetBuffer(url, 'provas');
  const XLSX = await getXLSX();
  const wb   = XLSX.read(arrayBuffer, { type: 'array' });

  if (validateStructure) {
    const validation = validateWorkbookForSlot(wb, XLSX, 'provaUrl');
    if (!validation.valid) {
      throw createInvalidDocumentError(validation);
    }
  }

  // Removido o filtro de hiddenSheets genérico para permitir a leitura de abas ocultas do Ensino Fundamental

  // ── Parseador reutilizável por aba ─────────────────────────────────────────
  const parseSheet = (sheetName) => {
    // Extrai a turma e o bimestre do nome da aba (ex: "8A-2Bim" → turma: "8A", bim: "2º Bimestre")
    const parts = sheetName.split('-');
    const turmaDaAba = formatTurma(parts[0].trim());
    const bimRaw = parts[1] ? parts[1].trim() : sheetName;
    const bimestre = formatBimestre(bimRaw);

    const ws       = wb.Sheets[sheetName];
    const jsonData = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
    if (jsonData.length <= 1) return [];

    const headers  = jsonData[0] || [];
    const dataRows = jsonData.slice(1);

    // Coluna do nome: busca 'aluno'/'nome'
    const studentIdx = headers.findIndex(
      h => h && ['aluno', 'nome', 'tutorado'].some(kw => String(h).toLowerCase().includes(kw))
    );
    
    // Se não encontrou coluna de aluno, e a primeira coluna não parece ser aluno (ex: "Turma" ou "Tutor"), ignora
    if (studentIdx === -1 && headers.length > 0 && ['turma', 'tutor'].includes(String(headers[0]).toLowerCase().trim())) {
        return [];
    }
    const finalStudentIdx = studentIdx !== -1 ? studentIdx : 0;

    const RESULT_IDX      = 3; // Coluna D → (%) de Acertos geral
    const SUBJECT_START   = 4; // Coluna E em diante → matérias

    // Matérias: todas as colunas a partir de SUBJECT_START que possuam um
    // cabeçalho não-vazio. Colunas sem cabeçalho encerram o intervalo, mas
    // colunas com cabeçalho e sem dados para uma turma específica são
    // mantidas (ex.: SOC/BIO/FIS vazios mas TEC preenchido).
    const ppSubjects = [];
    for (let col = SUBJECT_START; col < headers.length; col++) {
      const name = String(headers[col] || '').trim();
      if (!name) break; // cabeçalho vazio → fim real do bloco de matérias
      ppSubjects.push({ index: col, name: expandSiglaDisciplina(name) });
    }

    return dataRows
      .map(row => {
        const alunoNome = row[finalStudentIdx];
        if (!alunoNome || String(alunoNome).trim() === '') return null;

        const nomeStr = String(alunoNome).trim();
        const notas = {};
        ppSubjects.forEach(sub => {
          const raw = row[sub.index];
          notas[sub.name] = (raw !== undefined && raw !== null && String(raw).trim() !== '')
            ? String(raw).trim()
            : '-';
        });

        const resultadoRaw = row[RESULT_IDX];
        return {
          nomeOriginal:   nomeStr,
          normalizedName: normalizeName(nomeStr),
          resultado: (resultadoRaw !== undefined && resultadoRaw !== null && String(resultadoRaw).trim() !== '')
            ? String(resultadoRaw).trim()
            : 'S/N',
          notas,
          turmaPlanilha: turmaDaAba,
          bimestre,
        };
      })
      .filter(Boolean);
  };

  // ── Lê TODAS as abas e combina ────────────────────────────────────────────
  const allParsed = [];
  wb.SheetNames.forEach(sheetName => {
    // Ignora apenas se a aba se chamar EXATAMENTE "tutoria", "tutores", ou "base"
    const sn = sheetName.trim().toLowerCase();
    if (sn === 'tutoria' || sn === 'tutores' || sn === 'base') return;
    
    const rows = parseSheet(sheetName);
    allParsed.push(...rows);
  });

  return allParsed;
};



export const fetchConceitos = async (url, { validateStructure = false } = {}) => {
  if (!url) return [];
  
  const arrayBuffer = await fetchSpreadsheetBuffer(url, 'conceitos');
  const XLSX        = await getXLSX();
  const wb          = XLSX.read(arrayBuffer, { type: 'array' });

  if (validateStructure) {
    const validation = validateWorkbookForSlot(wb, XLSX, 'conceitoUrl');
    if (!validation.valid) {
      throw createInvalidDocumentError(validation);
    }
  }
  let todosConceitos = [];

  // Removido o filtro de hiddenSheets genérico para permitir a leitura de abas ocultas do Ensino Fundamental

  wb.SheetNames.forEach(nomeDaGuia => {
    // Ignora apenas se a aba se chamar EXATAMENTE "tutoria", "tutores", ou "base"
    const sn = nomeDaGuia.trim().toLowerCase();
    if (sn === 'tutoria' || sn === 'tutores' || sn === 'base') return;
    
    const ws       = wb.Sheets[nomeDaGuia];
    const jsonData = XLSX.utils.sheet_to_json(ws, { header: 1 });
    let turmaPlanilha = '';
    let bimestreRaw   = '';

    // Suporte ao padrão Turma-Bimestre / 5º Conceito (ex: "1A-1B", "3E-3B", "6A-5C", "6A - Conceito Final")
    const bimMatch = nomeDaGuia.match(/^(.+?)[-_\s]+((?:[1-5]\s*(?:º|o|ª|b\b|bim|bime|bimestre|c\b|conc|conceito)|quinto|conceito\s*final|fechamento\s*final|conselho\s*final|cf\b).*)$/i);
    if (bimMatch) {
      turmaPlanilha = formatTurma(bimMatch[1].trim());
      bimestreRaw = formatBimestre(bimMatch[2].trim());
    } else {
      turmaPlanilha = formatTurma(nomeDaGuia);
      bimestreRaw = formatBimestre(nomeDaGuia);
    }

    let headerRowIdx  = -1;
    let alunoColIdx   = -1;

    for (let i = 0; i < Math.min(jsonData.length, 35); i++) {
        const row = jsonData[i] || [];
        
        for (let c = 0; c < row.length; c++) {
          const val = String(row[c] || '').trim();
          const norm = val.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

          if (norm === 'TURMA' || norm === 'TURMA:' || norm.startsWith('TURMA:')) {
            const nextVal = row[c + 1] ? String(row[c + 1]).trim() : val.replace(/^TURMA\s*:?\s*/i, '').trim();
            if (nextVal) {
              const formatted = formatTurma(nextVal);
              if (formatted && formatted !== 'Desconhecida') {
                turmaPlanilha = formatted;
              }
            }
          }

          if (norm.startsWith('TIPO FECHAM') || norm.startsWith('TIPO DE FECHAM') || norm.includes('FECHAMENTO')) {
            const nextVal = row[c + 1] ? String(row[c + 1]).trim() : val;
            if (nextVal) {
              bimestreRaw = formatBimestre(nextVal);
            }
          }

          if (norm === 'ALUNO' || norm === 'ALUNOS' || norm === 'NOME' || norm === 'ESTUDANTE' || norm === 'TUTORADO' || norm.includes('NOME DO ALUNO') || norm.includes('NOMEDOALUNO')) {
            headerRowIdx = i;
            alunoColIdx = c;
            break;
          }
        }
        if (headerRowIdx !== -1) break;
    }

    // Aplica a formatação à turma
    turmaPlanilha = turmaPlanilha && turmaPlanilha !== 'Desconhecida' ? formatTurma(String(turmaPlanilha)) : 'Desconhecida';

    if (headerRowIdx !== -1) {
        if (alunoColIdx === -1) alunoColIdx = 0;
        let headers  = jsonData[headerRowIdx];
        
        const nextRow = jsonData[headerRowIdx + 1] || [];
        const isNextRowAStudent = nextRow[alunoColIdx] && 
          typeof nextRow[alunoColIdx] === 'string' && 
          String(nextRow[alunoColIdx]).trim().length > 3 &&
          !['DISCIPLINA', 'COMPONENTE', 'CH', 'AULAS'].some(w => String(nextRow[alunoColIdx]).toUpperCase().includes(w));

        if (!isNextRowAStudent && (!nextRow[0] || String(nextRow[0]).trim() === '' || (!nextRow[alunoColIdx] || String(nextRow[alunoColIdx]).trim() === ''))) {
          const maxLen = Math.max(headers.length, nextRow.length);
          headers = Array.from({ length: maxLen }).map((_, i) => {
              const h = headers[i];
              const subH = nextRow[i];
              if (h && subH) return `${h}\n${subH}`;
              return h || subH || '';
          });
          headerRowIdx++;
        }

        const rowsAfterHeader = jsonData.slice(headerRowIdx + 1);

        // A coluna de frequencia é a ultima coluna com dados da planilha do conselho de classe (mapão)
        let lastDataColIdx = -1;
        for (let i = headers.length - 1; i >= 0; i--) {
          if (headers[i] !== undefined && headers[i] !== null && String(headers[i]).trim() !== '') {
            lastDataColIdx = i;
            break;
          }
        }
        for (let r = 0; r < Math.min(rowsAfterHeader.length, 30); r++) {
          const row = rowsAfterHeader[r];
          if (!row || !row[0]) continue;
          const nomeTest = String(row[0]).trim().toUpperCase();
          if (nomeTest.includes('LEGENDA') || nomeTest.startsWith('C -')) break;
          for (let c = row.length - 1; c >= 0; c--) {
            if (row[c] !== undefined && row[c] !== null && String(row[c]).trim() !== '') {
              if (c > lastDataColIdx) {
                lastDataColIdx = c;
              }
              break;
            }
          }
        }

        const subjects = [];
        const attendanceIndexColumns = [];
        let tfIdx = -1;
        let freqIdx = lastDataColIdx;
        let situacaoIdx = -1;

        headers.forEach((h, idx) => {
          if (typeof h === 'string') {
            const upperH = normalizeHeader(h);
            const compact = upperH.replace(/\s+/g, '');

            const isTf = compact === 'TF' ||
                        compact === 'TOTALTF' ||
                        compact === 'TOTALFALTAS' ||
                        compact === 'TOTALFALTA' ||
                        compact.includes('TOTAL:TF') ||
                        compact.includes('TOTALDEFALTA') ||
                        (compact.includes('TOTAL') && compact.includes('FALTA'));

            if (tfIdx === -1 && isTf) {
              tfIdx = idx;
            }

            const isSituacaoH = compact === 'SITUACAO' || 
                               compact.includes('SITUACAO') || 
                               compact === 'CONDICAO' || 
                               compact.includes('CONDICAO') ||
                               compact === 'STATUS' || 
                               compact.includes('STATUS');
            if (situacaoIdx === -1 && isSituacaoH && idx !== alunoColIdx) {
              situacaoIdx = idx;
            }

            const nonSubjectKeywords = ['ALUNO', 'RA', 'NÚMERO', 'Nº', 'SITUAÇÃO', 'TOTAL', 'CH'];
            const excludeList = nonSubjectKeywords.map(w => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase());
            const subjectName = h.includes('\n') ? h.split('\n')[0].trim() : String(h).trim();
            const isAttendanceIndex = isAttendanceIndexHeader(subjectName) || isAttendanceIndexHeader(h);
            
            const isExcluded = excludeList.some(w => {
              if (w === 'Nº') return upperH.includes('Nº');
              return new RegExp(`\\b${w}\\b`).test(upperH);
            });

            if (isAttendanceIndex) {
              attendanceIndexColumns.push({ index: idx, name: subjectName || String(h).trim() });
            }

            // A última coluna com dados é a coluna de frequência (não deve ser matéria)
            if (idx !== freqIdx && !isTf && !isExcluded && !isAttendanceIndex) {
              if (subjectName) {
                subjects.push({ index: idx, name: expandSiglaDisciplina(subjectName) });
              }
            }
          }
        });

        if (tfIdx === -1) {
          tfIdx = headers.findIndex((h) => {
            const upperH = normalizeHeader(h);
            const compact = upperH.replace(/\s+/g, '');
            return compact === 'TF' || 
                    compact.includes('TOTAL:TF') || 
                    compact.includes('TOTALDEFALTA') || 
                    (compact.includes('TOTAL') && compact.includes('FALTA')) ||
                    ((compact.startsWith('TF') || compact.includes('TOTALFALTA')) && !compact.includes('AN'));
          });
        }

        // Se situacaoIdx não foi localizada pelo cabeçalho, procura na frente do nome nas primeiras linhas de dados
        if (situacaoIdx === -1) {
          for (let r = 0; r < Math.min(rowsAfterHeader.length, 15); r++) {
            const rData = rowsAfterHeader[r];
            if (!rData) continue;
            for (let c = 0; c < Math.min(rData.length, 8); c++) {
              if (c === alunoColIdx || c === tfIdx) continue;
              const val = String(rData[c] || '').trim();
              if (/^(ativo|ativa|n[aã]o\s*comparec.*|baixa.*|transfer.*|remanej.*|abandono|cessou.*|cancelad.*)$/i.test(val)) {
                situacaoIdx = c;
                break;
              }
            }
            if (situacaoIdx !== -1) break;
          }
        }

        const validSubjects = subjects.filter(sub => sub.index !== alunoColIdx && sub.index !== situacaoIdx && sub.index !== tfIdx && sub.index !== freqIdx);
        const dadosDaGuia = [];

        for (const row of rowsAfterHeader) {
          if (!row || !row.length) continue;

          let alunoNome = '';
          let actualAlunoCol = alunoColIdx;
          const candidate = row[alunoColIdx];
          if (candidate !== undefined && candidate !== null) {
            const strVal = String(candidate).trim();
            if (!/^\d+$/.test(strVal) && strVal.length >= 2 && !/^\d{6,}/.test(strVal)) {
              alunoNome = strVal;
            }
          }

          // Se a coluna alunoColIdx era um número (Nº chamada) ou RA ou vazia, busca a coluna com o nome do aluno
          if (!alunoNome) {
            for (let c = 0; c < Math.min(row.length, 6); c++) {
              if (c === situacaoIdx || c === tfIdx) continue;
              const cellVal = String(row[c] || '').trim();
              if (
                cellVal.length >= 3 &&
                /[a-zA-ZÀ-ÿ]{2,}/.test(cellVal) &&
                !/^\d+/.test(cellVal) &&
                !/^(aluno|alunos|nome|ra|numero|nº|situacao|total|legenda|ch|faltas|freq|frequencia)$/i.test(cellVal)
              ) {
                alunoNome = cellVal;
                actualAlunoCol = c;
                break;
              }
            }
          }

          const nomeNormalizado = String(alunoNome || '').trim().toUpperCase();

          if (!nomeNormalizado) continue;

          // Se for cabeçalho repetido ou indicador de aulas/situação, pula a linha sem abortar a leitura da turma
          if (
            nomeNormalizado === 'ALUNO' || 
            nomeNormalizado === 'ALUNOS' || 
            nomeNormalizado === 'SITUAÇÃO' || 
            nomeNormalizado.includes('NOME DO ALUNO') ||
            nomeNormalizado.includes('AULAS DADAS') ||
            nomeNormalizado.includes('CARGA HORARIA') ||
            nomeNormalizado.startsWith('C -') ||
            nomeNormalizado.startsWith('NC -')
          ) {
            continue; 
          }

          // Apenas encerra se for de fato o rodapé da folha
          if (
            nomeNormalizado.startsWith('LEGENDA') || 
            nomeNormalizado.startsWith('TOTAL GERAL') || 
            nomeNormalizado.startsWith('TOTAL DE ALUNOS') ||
            nomeNormalizado.startsWith('DIRETOR DE ESCOLA') ||
            nomeNormalizado.startsWith('COORDENADOR')
          ) {
            break; 
          }

          let notas = {};
          validSubjects.forEach(sub => {
              notas[sub.name] = row[sub.index] ? String(row[sub.index]).trim() : '-';
          });

          const attendanceIndexes = {};
          attendanceIndexColumns.forEach((col) => {
            attendanceIndexes[col.name] = row[col.index] ? String(row[col.index]).trim() : '-';
          });
          
          const tfBimestre = tfIdx !== -1 && row[tfIdx] !== undefined && row[tfIdx] !== null && String(row[tfIdx]).trim() !== ''
              ? String(row[tfIdx]).trim()
              : '-';
          
          // A coluna de frequência é a última coluna com dados da planilha do conselho de classe (mapão)
          let freqBimestre = '-';
          if (freqIdx !== -1 && row[freqIdx] !== undefined && row[freqIdx] !== null && String(row[freqIdx]).trim() !== '') {
            freqBimestre = String(row[freqIdx]).trim();
          } else {
            for (let c = row.length - 1; c >= 1; c--) {
              if (row[c] !== undefined && row[c] !== null && String(row[c]).trim() !== '') {
                freqBimestre = String(row[c]).trim();
                break;
              }
            }
          }
              
          let situacao = '';
          if (situacaoIdx !== -1 && situacaoIdx !== actualAlunoCol) {
            const situacaoRaw = row[situacaoIdx];
            if (situacaoRaw !== undefined && situacaoRaw !== null && String(situacaoRaw).trim() !== '') {
              situacao = String(situacaoRaw).trim();
            }
          }

          // Se não encontrou por situacaoIdx, verifica a célula imediatamente à frente do nome do aluno (actualAlunoCol + 1)
          if (!situacao && actualAlunoCol >= 0 && actualAlunoCol + 1 < row.length) {
            const nextCellVal = String(row[actualAlunoCol + 1] || '').trim();
            if (
              nextCellVal &&
              !/^\d+([.,]\d+)?$/.test(nextCellVal) &&
              !/^[MBRI]$/i.test(nextCellVal) &&
              nextCellVal !== '-'
            ) {
              situacao = nextCellVal;
            }
          }

          // Fallback: varre colunas adjacentes ao nome do aluno por termos conhecidos de status
          if (!situacao) {
            for (let c = 0; c < Math.min(row.length, 8); c++) {
              if (c === actualAlunoCol || c === tfIdx) continue;
              const cellVal = String(row[c] || '').trim();
              if (/^(ativo|ativa|n[aã]o\s*comparec.*|baixa.*|transfer.*|remanej.*|abandono|cessou.*|cancelad.*|desist.*|inativ.*)$/i.test(cellVal)) {
                situacao = cellVal;
                break;
              }
            }
          }

          if (!situacao) {
            situacao = 'Ativo';
          }

          dadosDaGuia.push({
              nomeOriginal: String(alunoNome).trim(),
              normalizedName: normalizeName(alunoNome),
              bimestre: formatBimestre(bimestreRaw),
              turmaPlanilha: turmaPlanilha,
              notas,
              attendanceIndexes,
              tfBimestre,
              freqBimestre,
              frequencia: freqBimestre,
              frequenciaGeral: freqBimestre,
              faltas: tfBimestre,
              situacao
          });
        }

        todosConceitos = [...todosConceitos, ...dadosDaGuia];
    }
  });
  return todosConceitos;
};

// ─────────────────────────────────────────────────────────────────────────────────────
// Lê e estrutura a planilha de acompanhamento por disciplinas
// Identifica Turma e Bimestre pelo nome da aba (ex: "6A-1B" -> Turma 6A, 1º Bimestre)
// e filtra os dados onde a Coluna D (índice 3) é a Disciplina.
// ─────────────────────────────────────────────────────────────────────────────────────
export const fetchDisciplinaSheet = async (url, { validateStructure = false } = {}) => {
  if (!url) return null;

  try {
    const arrayBuffer = await fetchSpreadsheetBuffer(url, 'planilha de disciplinas');
    const XLSX = await getXLSX();
    const wb = XLSX.read(arrayBuffer, { type: 'array' });

    if (validateStructure) {
      const validation = validateWorkbookForSlot(wb, XLSX, 'disciplinaUrl');
      if (!validation.valid) {
        throw createInvalidDocumentError(validation);
      }
    }

    const parsedRows = [];
    const headersBySheet = {};

    wb.SheetNames.forEach(sheetName => {
      const snLower = sheetName.trim().toLowerCase();
      if (snLower === 'tutoria' || snLower === 'tutores' || snLower === 'base') return;

      // Extrai Turma e Bimestre / 5º Conceito pelo nome da aba (ex: "6A-1B", "7B-2Bim", "6A-5C", "6A - Conceito Final")
      let turma = '';
      let bimestre = '';
      const sepMatch = sheetName.match(/^(.+?)[-_\s]+(.+)$/);
      if (sepMatch) {
        turma = formatTurma(sepMatch[1].trim());
        const bimRaw = sepMatch[2].trim();
        const digit = bimRaw.match(/[1-5]/);
        if (digit) {
          bimestre = digit[0] === '5' ? '5º Conceito' : `${digit[0]}º Bimestre`;
        } else {
          bimestre = formatBimestre(bimRaw);
        }
      } else {
        turma = formatTurma(sheetName);
        bimestre = formatBimestre(sheetName);
      }

      const ws = wb.Sheets[sheetName];
      const jsonData = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
      if (!jsonData || jsonData.length <= 1) return;

      // Identifica a linha de cabeçalho
      let headerIdx = 0;
      if (
        jsonData[0] &&
        jsonData[0].filter(c => c !== '').length <= 1 &&
        jsonData[1] &&
        jsonData[1].filter(c => c !== '').length > 1
      ) {
        headerIdx = 1;
      }

      const rawHeaders = jsonData[headerIdx] || [];
      const headers = rawHeaders.map((h, colIdx) => {
        const val = String(h || '').trim();
        if (val) return val;
        if (colIdx === 3) return 'Disciplina';
        return `Coluna ${String.fromCharCode(65 + (colIdx % 26))}`;
      });

      headersBySheet[sheetName] = headers;
      const dataRows = jsonData.slice(headerIdx + 1);

      dataRows.forEach((row, rIdx) => {
        if (!row || !row.some(c => c !== undefined && c !== null && String(c).trim() !== '')) {
          return;
        }

        // Coluna D é a disciplina (índice 3: A=0, B=1, C=2, D=3)
        const disciplinaRaw = row[3] !== undefined && row[3] !== null ? String(row[3]).trim() : '';
        if (!disciplinaRaw || isRefSpreadsheetError(disciplinaRaw)) return;

        // Remove o código numérico do final (ex: "CIÊNCIAS - 8468" → "CIÊNCIAS")
        // para unificar a mesma disciplina entre bimestres.
        const disciplina = formatDisciplina(disciplinaRaw.replace(/\s*-\s*\d+\s*$/, '').trim());

        const cells = headers.map((header, colIdx) => {
          const raw = row[colIdx];
          let value = raw !== undefined && raw !== null ? sanitizeCellText(raw) : '';
          // Colunas de porcentagem com valor decimal (0.1875 → 18.8%)
          if (header.includes('%') && typeof raw === 'number' && raw >= 0 && raw <= 1) {
            value = `${(raw * 100).toFixed(1).replace('.', ',')}%`;
          }
          return { header, value };
        });

        parsedRows.push({
          id: `${sheetName}_${rIdx}`,
          sheetName,
          turma: turma || 'Sem Turma',
          bimestre: bimestre || '1º Bimestre',
          disciplina,
          disciplinaRaw,
          cells,
          rawRow: row
        });
      });
    });

    return {
      rows: parsedRows,
      headersBySheet,
      turmas: Array.from(new Set(parsedRows.map(r => r.turma).filter(Boolean))),
      disciplinas: Array.from(new Set(parsedRows.map(r => r.disciplina).filter(Boolean))),
      bimestres: Array.from(new Set(parsedRows.map(r => r.bimestre).filter(Boolean))),
    };
  } catch (error) {
    if (error?.code === 'PRIVATE_SHEET' || error?.code === 'INVALID_DOCUMENT_STRUCTURE') throw error;
    console.error('[fetchDisciplinaSheet] Falhou:', error.message);
    throw new Error(
      'Não foi possível carregar a planilha de disciplinas. Verifique se o link está correto ou conecte sua conta Google.'
    );
  }
};

// ─────────────────────────────────────────────────────────────────────────────────────
// Lê e estrutura a planilha de Itinerário Formativo (multi-abas no formato <Turma>-<Bimestre>)
// Cada linha da planilha representa a avaliação de um aluno em um componente específico.
// ─────────────────────────────────────────────────────────────────────────────────────
export const fetchItinerario = async (url, { validateStructure = false } = {}) => {
  if (!url) return [];

  const arrayBuffer = await fetchSpreadsheetBuffer(url, 'itinerário formativo');
  const XLSX = await getXLSX();
  const wb = XLSX.read(arrayBuffer, { type: 'array' });

  if (validateStructure) {
    const validation = validateWorkbookForSlot(wb, XLSX, 'itinerarioUrl');
    if (!validation.valid) {
      throw createInvalidDocumentError(validation);
    }
  }

  const allParsed = [];

  wb.SheetNames.forEach(sheetName => {
    const sn = sheetName.trim().toLowerCase();
    if (sn === 'tutoria' || sn === 'tutores' || sn === 'base') return;

    const parts = sheetName.split('-');
    const turmaDaAba = formatTurma(parts[0].trim());
    const bimRaw = parts[1] ? parts[1].trim() : sheetName;
    const bimestre = formatBimestre(bimRaw);

    const ws = wb.Sheets[sheetName];
    const jsonData = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
    if (!jsonData || jsonData.length <= 1) return;

    // Detecta os índices das colunas
    let headerRowIdx = 0;
    let studentIdx = -1;
    let compIdx = -1;
    let raIdx = -1;
    let partIdx = -1;
    let acertosIdx = -1;

    for (let r = 0; r < Math.min(5, jsonData.length); r++) {
      const row = (jsonData[r] || []).map(cell => String(cell || '').toLowerCase().trim());
      const sIdx = row.findIndex(c => c.includes('aluno') || c.includes('nome') || c.includes('tutorado'));
      let cIdx = row.findIndex(c => c.includes('componente') || c.includes('disciplina'));
      if (cIdx === -1) {
        cIdx = row.findIndex(c => c === 'itinerario' || c.includes('itinerario'));
      }
      if (sIdx !== -1) {
        headerRowIdx = r;
        studentIdx = sIdx;
        compIdx = cIdx !== -1 ? cIdx : 2;
        raIdx = row.findIndex(c => c.includes('ra'));
        partIdx = row.findIndex(c => c.includes('participa'));
        acertosIdx = row.findIndex(c => c.includes('acerto') || c.includes('nota') || c.includes('resultado'));
        break;
      }
    }

    if (studentIdx === -1) studentIdx = 4;
    if (compIdx === -1) compIdx = 2;
    if (raIdx === -1) raIdx = 3;
    if (partIdx === -1) partIdx = 5;
    if (acertosIdx === -1) acertosIdx = 6;

    const studentsMap = new Map();
    const dataRows = jsonData.slice(headerRowIdx + 1);

    dataRows.forEach(row => {
      if (!row || row.length === 0) return;
      const alunoRaw = row[studentIdx];
      if (!alunoRaw) return;
      const nomeStr = String(alunoRaw).trim();
      const lowerNome = nomeStr.toLowerCase();
      if (!nomeStr || lowerNome.includes('total') || lowerNome.includes('escola') || lowerNome.startsWith('cd_escola')) {
        return;
      }

      const normName = normalizeName(nomeStr);
      if (!studentsMap.has(normName)) {
        studentsMap.set(normName, {
          nomeOriginal: nomeStr,
          normalizedName: normName,
          ra: row[raIdx] != null ? String(row[raIdx]).trim() : '',
          turmaPlanilha: turmaDaAba,
          bimestre,
          notas: {},
          notasNumericas: {},
          participacao: row[partIdx] != null ? row[partIdx] : null,
        });
      }

      const studentRec = studentsMap.get(normName);
      const compRaw = row[compIdx];
      if (compRaw) {
        const compStr = String(compRaw).trim();
        const acertosRaw = row[acertosIdx];
        const val10 = toScale10(acertosRaw);

        if (val10 !== null) {
          studentRec.notas[compStr] = val10.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
          studentRec.notasNumericas[compStr] = val10;
        } else {
          studentRec.notas[compStr] = '-';
        }
      }
    });

    studentsMap.forEach(studentRec => {
      const nums = Object.values(studentRec.notasNumericas);
      if (nums.length > 0) {
        const avg = nums.reduce((sum, n) => sum + n, 0) / nums.length;
        studentRec.media = avg.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        studentRec.mediaNum = avg;
      } else {
        studentRec.media = '-';
        studentRec.mediaNum = null;
      }
      allParsed.push(studentRec);
    });
  });

  return allParsed;
};

