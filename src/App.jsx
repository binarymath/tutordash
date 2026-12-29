import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { AlertCircle, X, ShieldAlert, Lock, Settings, Loader2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';

import { normalizeName, parseGrade, formatDisciplina, toScale10, getSerieFromTurma, formatTurma, resolveStudentActiveTurma, isStudentActive, getBimestreNum, formatPeriodLongLabel } from './utils/helpers';
import {
  readLgpdConsent,
  readStoredConfigRaw,
  writeStoredConfig,
  isSharedComputerMode,
  setSharedComputerMode,
  readPrivacyMode,
  writePrivacyMode,
  readSignedOutState,
  writeSignedOutState,
  wipeAllClientData,
} from './utils/privacyStorage';
import { buildChartDataMapao, buildChartDataProva } from './utils/buildChartData';
import { ALL_SHEET_SOURCES, getFriendlyLinkedLabel } from './utils/sheetSources';
import { getEmbeddedNotesForUrl, clearApiMemoryCaches } from './services/api';
import {
  getGoogleAuthState,
  subscribeGoogleAuth,
  signInWithGoogle,
  signOutGoogle,
  clearAllGoogleAuthData,
  preloadGoogleIdentityScript,
} from './services/googleAuth';
import { useStudents } from './hooks/useStudents';
import { useNotes } from './hooks/useNotes';
import { useProvas } from './hooks/useProvas';
import { useConceitos } from './hooks/useConceitos';
import { useDisciplinaSheet } from './hooks/useDisciplinaSheet';
import { useItinerario } from './hooks/useItinerario';

import LinksModal     from './components/LinksModal';
import Header         from './components/Header';
import OnboardingLoginView from './components/OnboardingLoginView';
import Dashboard      from './components/Dashboard';
import StudentProfile from './components/StudentProfile';
import ClassProfile   from './components/ClassProfile';
import LgpdBanner     from './components/LgpdBanner';
import PrivacyPolicyModal from './components/PrivacyPolicyModal';
import LowGradesReportModal from './components/LowGradesReportModal';
import LaunchTraceabilityModal from './components/LaunchTraceabilityModal';
import PermissionDeniedModal from './components/PermissionDeniedModal';
import InvalidDocumentModal from './components/InvalidDocumentModal';

const SHARED_INACTIVITY_MS = 15 * 60 * 1000; // 15 min no Modo Computador Compartilhado
const OAUTH_INACTIVITY_MS = 30 * 60 * 1000;  // 30 min quando conectado via Google OAuth
const WARNING_BEFORE_LOGOUT_MS = 60 * 1000;  // aviso 60 s antes de encerrar

const SOURCE_TITLE_BY_KEY = ALL_SHEET_SOURCES.reduce(
  (acc, item) => {
    acc[item.key] = item.title;
    return acc;
  },
  { notesUrl: 'Planilha de Anotações' }
);

const isPermissionDeniedError = (err) => {
  if (!err) return false;
  if (err.code === 'PRIVATE_SHEET' && err.reason !== 'API_DISABLED') return true;
  const msg = String(err.message || '').toLowerCase();
  return (
    msg.includes('planilha é privada') ||
    msg.includes('não tem permissão') ||
    msg.includes('ainda não foi autorizada') ||
    msg.includes('não encontramos esta planilha') ||
    msg.includes('drive.file')
  );
};

const isInvalidDocumentError = (err) => Boolean(err && err.code === 'INVALID_DOCUMENT_STRUCTURE');

const TutorDashApp = () => {
  const queryClient = useQueryClient();

  const [hasLgpdConsent, setHasLgpdConsent] = useState(() => readLgpdConsent().accepted);
  const [sharedComputerMode, setSharedComputerModeState] = useState(() => isSharedComputerMode());
  const [privacyMode, setPrivacyMode] = useState(() => readPrivacyMode());
  const [inactivityWarningSec, setInactivityWarningSec] = useState(null);

  const [multiConfig, setMultiConfig] = useState(() => {
    const defaultProfileData = {
      studentsUrl: '', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '', disciplinaUrl: '', customLinks: []
    };
    const defaultData = {
      activeProfile: 'Principal',
      profiles: {
        'Principal': { ...defaultProfileData }
      }
    };

    try {
      const saved = readStoredConfigRaw();
      if (!saved) return defaultData;

      const parsed = JSON.parse(saved);
      
      // Migração: se for um objeto antigo que não tem activeProfile
      if (parsed && !parsed.activeProfile) {
        return {
          activeProfile: 'Principal',
          profiles: {
            'Principal': { ...defaultProfileData, ...parsed }
          }
        };
      }

      let loadedProfiles = (parsed.profiles && Object.keys(parsed.profiles).length > 0)
        ? { ...parsed.profiles }
        : { ...defaultData.profiles };

      // Se existem outros períodos e "Principal" está presente mas sem uso/migrado,
      // limpa "Principal" para honrar a substituição por "+ Novo Período"
      const profileKeys = Object.keys(loadedProfiles);
      if (profileKeys.length > 1 && loadedProfiles['Principal']) {
        const principalData = loadedProfiles['Principal'];
        const isPrincipalEmpty = !principalData.studentsUrl && !principalData.notesUrl && !principalData.provaUrl;
        if (isPrincipalEmpty || parsed.activeProfile !== 'Principal') {
          delete loadedProfiles['Principal'];
        }
      }

      const activeProfile = (parsed.activeProfile && loadedProfiles[parsed.activeProfile])
        ? parsed.activeProfile
        : Object.keys(loadedProfiles)[0] || 'Principal';

      return {
        ...defaultData,
        ...parsed,
        activeProfile,
        profiles: loadedProfiles
      };
    } catch {
      return defaultData;
    }
  });

  useEffect(() => {
    // LGPD: só grava configurações após o aceite explícito; em modo compartilhado usa apenas sessionStorage
    writeStoredConfig(multiConfig, { hasConsent: hasLgpdConsent, sharedMode: sharedComputerMode });
  }, [multiConfig, hasLgpdConsent, sharedComputerMode]);

  const changeProfile = (nome) => {
    if (nome === multiConfig.activeProfile) return;
    
    // Prevenção de contaminação entre sistemas: cancela requisições e limpa o cache
    queryClient.cancelQueries();
    queryClient.clear();

    // Isolamento completo de estado entre períodos
    setSelectedStudent(null);
    setSelectedTurma(null);
    setSearchTerm('');
    setSelectedValue('Todos');
    setFilterMode('tutor');
    setSelectedSessionFilters([]);
    setLowGradesInitialPeriod('Média Geral');
    setLowGradesInitialTurma('Todas');
    setTraceabilityTurma('Todas');
    setManualError(null);
    setPermissionModalDocs([]);
    setDismissedPermissionSignature('');
    setInvalidModalDocs([]);
    setDismissedInvalidSignature('');

    setMultiConfig(prev => {
      const profiles = { ...prev.profiles };
      if (!profiles[nome]) {
        profiles[nome] = {
          studentsUrl: '', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '', disciplinaUrl: '', customLinks: []
        };
      }
      return { ...prev, activeProfile: nome, profiles };
    });
  };

  const deleteProfile = (nome) => {
    setMultiConfig(prev => {
      const keys = Object.keys(prev.profiles).filter(k => k !== nome);
      if (keys.length === 0) return prev;

      const newProfiles = { ...prev.profiles };
      delete newProfiles[nome];

      const newActive = prev.activeProfile === nome ? keys[0] : prev.activeProfile;

      if (prev.activeProfile === nome) {
        queryClient.cancelQueries();
        queryClient.clear();
        setSelectedStudent(null);
        setSelectedTurma(null);
        setSearchTerm('');
        setSelectedValue('Todos');
        setFilterMode('tutor');
        setSelectedSessionFilters([]);
        setManualError(null);
        setPermissionModalDocs([]);
        setDismissedPermissionSignature('');
      }

      return {
        ...prev,
        activeProfile: newActive,
        profiles: newProfiles
      };
    });
  };

  const renameProfile = (oldName, newName) => {
    if (!oldName || !newName) return;
    const trimmed = newName.trim();
    if (!trimmed || trimmed === oldName) return;

    setMultiConfig(prev => {
      if (!prev.profiles[oldName]) return prev;
      if (prev.profiles[trimmed]) return prev;

      const newProfiles = {};
      Object.keys(prev.profiles).forEach(key => {
        if (key === oldName) {
          newProfiles[trimmed] = prev.profiles[oldName];
        } else {
          newProfiles[key] = prev.profiles[key];
        }
      });

      const newActive = prev.activeProfile === oldName ? trimmed : prev.activeProfile;

      return {
        ...prev,
        activeProfile: newActive,
        profiles: newProfiles
      };
    });
  };

  const saveProfile = (nome, configUrls) => {
    setMultiConfig(prev => {
      const defaultProfile = {
        studentsUrl: '', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '', disciplinaUrl: '', itinerarioUrl: '', customLinks: []
      };
      const existing = prev.profiles[nome] || defaultProfile;
      return {
        ...prev,
        profiles: {
          ...prev.profiles,
          [nome]: {
            ...existing,
            ...configUrls,
            customLinks: Array.isArray(configUrls?.customLinks)
              ? configUrls.customLinks
              : (existing.customLinks || [])
          }
        }
      };
    });
  };

  const activeProfile = multiConfig.activeProfile || Object.keys(multiConfig.profiles)[0] || 'Principal';
  const defaultProfileData = {
    studentsUrl: '', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '', disciplinaUrl: '', itinerarioUrl: '', customLinks: []
  };
  const config = {
    ...defaultProfileData,
    ...(multiConfig.profiles[activeProfile] || {})
  };

  const handleToggleSharedComputerMode = useCallback((nextEnabled) => {
    const enabled = setSharedComputerMode(nextEnabled, multiConfig);
    setSharedComputerModeState(enabled);
  }, [multiConfig]);

  const handleTogglePrivacyMode = useCallback(() => {
    setPrivacyMode((prev) => {
      const next = !prev;
      writePrivacyMode(next);
      return next;
    });
  }, []);

  const handleRevokeConsent = useCallback(() => {
    try {
      clearAllGoogleAuthData();
      clearApiMemoryCaches();
      queryClient.cancelQueries();
      queryClient.clear();
      wipeAllClientData();
    } catch (e) {
      console.warn('Erro ao limpar dados locais', e);
    }
    setHasLgpdConsent(false);
    setIsSetupOpen(false);
    setIsLaunchingSetup(false);
    setIsSignedOutLock(false);
    setSharedComputerModeState(false);
    setPrivacyMode(false);
    window.location.reload();
  }, [queryClient]);

  const [isSetupOpen,           setIsSetupOpen]           = useState(false);
  const [isLaunchingSetup,      setIsLaunchingSetup]      = useState(false);
  const [isSignedOutLock,       setIsSignedOutLock]       = useState(() => readSignedOutState());
  const [googleAuth,            setGoogleAuth]            = useState(() => getGoogleAuthState());
  const [showLinksModal,         setShowLinksModal]        = useState(false);

  const openCardsSetup = useCallback(() => {
    setIsLaunchingSetup(false);
    setIsSetupOpen(true);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);
  const [filterMode,            setFilterMode]            = useState('tutor');
  const [selectedValue,         setSelectedValue]         = useState('Todos');
  const [searchTerm,            setSearchTerm]            = useState('');
  const [selectedStudent,       setSelectedStudent]       = useState(null);
  const [selectedTurma,         setSelectedTurma]         = useState(null);
  const [selectedSessionFilters, setSelectedSessionFilters] = useState([]);
  const [sortConfig,            setSortConfig]            = useState({ key: 'turma', direction: 'asc' });
  const [showStickyName,        setShowStickyName]        = useState(false);
  const [showOnlyActive,        setShowOnlyActive]        = useState(true);
  const [showLowGradesModal,    setShowLowGradesModal]    = useState(false);
  const [lowGradesInitialPeriod, setLowGradesInitialPeriod] = useState('Média Geral');
  const [lowGradesInitialTurma,  setLowGradesInitialTurma]  = useState('Todas');
  const [lowGradesInitialTutor,  setLowGradesInitialTutor]  = useState('Todos');
  const [showTraceabilityModal, setShowTraceabilityModal] = useState(false);
  const [traceabilityPeriod,    setTraceabilityPeriod]    = useState('1');
  const [traceabilityTurma,     setTraceabilityTurma]     = useState('Todas');

  useEffect(() => { if (selectedStudent) setSelectedTurma(null); }, [selectedStudent]);
  useEffect(() => { if (selectedTurma) setSelectedStudent(null); }, [selectedTurma]);

  // Resetar filtro de sessão ao trocar de aluno
  useEffect(() => { setSelectedSessionFilters([]); }, [selectedStudent]);

  // Controle de nome flutuante no header ao rolar
  useEffect(() => {
    const handleScroll = () => setShowStickyName(window.scrollY > 200);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // ── Dados (TanStack Query) ─────────────────────────────────
  // Se o usuário saiu explicitamente da conta Google (isSignedOutLock) ou se o período
  // possui arquivos vinculados via Google Drive (sheetLabels) e o Drive está desconectado,
  // bloqueia completamente a visualização e o carregamento de dados até reconectar.
  const hasDriveLinkedFiles = Boolean(
    config.sheetLabels && Object.keys(config.sheetLabels).length > 0
  );
  const isDriveAuthRequired = !googleAuth.isConnected && (isSignedOutLock || hasDriveLinkedFiles);

  // Apenas passa as URLs para os hooks após o aceite LGPD, quando não há bloqueio
  // por desconexão do Google Drive e fora do modo de montagem de cards "+"
  // (só carrega/abre o painel quando ele apertar "Abrir Painel").
  const canLoadQueries    = hasLgpdConsent && !isDriveAuthRequired && (!isSetupOpen || isLaunchingSetup);
  const safeStudentsUrl   = canLoadQueries ? config.studentsUrl : '';
  const safeNotesUrl      = canLoadQueries ? config.notesUrl : '';
  const effectiveNotesUrl = (safeNotesUrl && safeNotesUrl.trim() !== safeStudentsUrl.trim())
    ? safeNotesUrl
    : '';
  const safeProvaUrl      = canLoadQueries ? config.provaUrl : '';
  const safeConceitoUrl   = canLoadQueries ? config.conceitoUrl : '';
  const safeDisciplinaUrl = canLoadQueries ? (config.disciplinaUrl || '') : '';
  const safeItinerarioUrl = canLoadQueries ? (config.itinerarioUrl || '') : '';

  const { data: dataRaw = [], isLoading: isLoadingStudents, isFetching: isFetchingStudents, error: errorStudents } = useStudents(safeStudentsUrl);
  const { data: annotationsFromUrl = [], isLoading: isLoadingNotes, isFetching: isFetchingNotes, error: errorNotes } = useNotes(effectiveNotesUrl);
  const { data: provaData = [], isLoading: isLoadingProvas, isFetching: isFetchingProvas, error: errorProvas } = useProvas(safeProvaUrl);
  const { data: conceitoData = [], isLoading: isLoadingConceitos, isFetching: isFetchingConceitos, error: errorConceitos } = useConceitos(safeConceitoUrl);
  const { data: disciplinaData = null, isLoading: isLoadingDisciplina, isFetching: isFetchingDisciplina, error: errorDisciplina } = useDisciplinaSheet(safeDisciplinaUrl);
  const { data: itinerarioData = [], isLoading: isLoadingItinerario, isFetching: isFetchingItinerario, error: errorItinerario } = useItinerario(safeItinerarioUrl);

  const annotations = useMemo(() => {
    if (effectiveNotesUrl) return annotationsFromUrl;
    if (!dataRaw.length) return [];
    return getEmbeddedNotesForUrl(safeStudentsUrl);
  }, [effectiveNotesUrl, annotationsFromUrl, safeStudentsUrl, dataRaw]);

  const tutoriaStatusByStudent = useMemo(() => {
    const map = new Map();
    (dataRaw || []).forEach(group => {
      if (group?.studentStatuses) {
        Object.entries(group.studentStatuses).forEach(([norm, status]) => {
          if (norm && status) map.set(norm, status);
        });
      }
    });
    return map;
  }, [dataRaw]);

  const data = useMemo(() => {
    // Coleta o conjunto de turmas válidas presentes no Mapão SED (se o Mapão estiver carregado)
    const validMapaoTurmas = new Set();
    if (conceitoData && conceitoData.length > 0) {
      conceitoData.forEach(c => {
        const t = formatTurma(c.turmaPlanilha);
        if (t && t !== 'Sem Turma' && !t.startsWith('405') && !t.startsWith('406')) {
          validMapaoTurmas.add(t);
        }
      });
    }
    const hasMapao = validMapaoTurmas.size > 0;

    // Fallback caso o Mapão SED não esteja carregado
    if (!hasMapao) {
      const resolvedDataRaw = [];
      const orphanStudentsToReassign = [];

      dataRaw.forEach(item => {
        const rawT = String(item.turma || '').trim();
        const cleanT = formatTurma(rawT) || rawT;
        if (rawT.startsWith('405') || rawT.startsWith('406')) {
          item.tutorados.forEach(nome => {
             orphanStudentsToReassign.push({ nome, tutor: item.tutor });
          });
        } else {
          resolvedDataRaw.push(item);
        }
      });

      const transferredStudents = [];
      const updatedResolvedData = resolvedDataRaw.map(group => {
        const remainingTutorados = [];
        group.tutorados.forEach(nome => {
          const { turmaAtiva, isTransferido } = resolveStudentActiveTurma(
            nome,
            group.turma,
            conceitoData,
            provaData
          );
          if (isTransferido && turmaAtiva && formatTurma(turmaAtiva) !== formatTurma(group.turma)) {
            transferredStudents.push({
              nomeOriginal: nome,
              turma: turmaAtiva,
              tutor: group.tutor || 'Sem Tutor'
            });
          } else {
            remainingTutorados.push(nome);
          }
        });
        return { ...group, tutorados: remainingTutorados };
      }).filter(group => group.tutorados.length > 0);

      const tutoredSet = new Set();
      updatedResolvedData.forEach(item =>
        item.tutorados.forEach(nome => tutoredSet.add(normalizeName(nome)))
      );
      transferredStudents.forEach(t => tutoredSet.add(normalizeName(t.nomeOriginal)));

      const orphanMap = new Map();
      const addOrphanFromRecord = (record) => {
        const norm = normalizeName(record.normalizedName || record.nomeOriginal);
        if (!norm || tutoredSet.has(norm) || orphanMap.has(norm)) return;
        const { turmaAtiva } = resolveStudentActiveTurma(norm, record.turmaPlanilha, conceitoData, provaData);
        const turma = formatTurma(turmaAtiva || record.turmaPlanilha) || 'Sem Turma';
        orphanMap.set(norm, {
          nomeOriginal: record.nomeOriginal || record.normalizedName,
          turma,
          tutor: 'Sem Tutor'
        });
      };

      provaData.forEach(addOrphanFromRecord);

      orphanStudentsToReassign.forEach(aluno => {
        const norm = normalizeName(aluno.nome);
        if (!tutoredSet.has(norm)) {
          const { turmaAtiva } = resolveStudentActiveTurma(norm, '', conceitoData, provaData);
          orphanMap.set(norm, {
            nomeOriginal: aluno.nome,
            turma: formatTurma(turmaAtiva) || 'Sem Turma',
            tutor: aluno.tutor
          });
          tutoredSet.add(norm);
        }
      });

      const byTurmaTutor = new Map();
      for (const { nomeOriginal, turma, tutor } of orphanMap.values()) {
        const key = `${turma}|${tutor}`;
        if (!byTurmaTutor.has(key)) byTurmaTutor.set(key, { turma, tutor, tutorados: [] });
        byTurmaTutor.get(key).tutorados.push(nomeOriginal);
      }
      for (const { nomeOriginal, turma, tutor } of transferredStudents) {
        const key = `${turma}|${tutor}`;
        if (!byTurmaTutor.has(key)) byTurmaTutor.set(key, { turma, tutor, tutorados: [] });
        if (!byTurmaTutor.get(key).tutorados.includes(nomeOriginal)) {
          byTurmaTutor.get(key).tutorados.push(nomeOriginal);
        }
      }

      const additionalGroups = [];
      let groupIdx = 0;
      for (const group of byTurmaTutor.values()) {
        additionalGroups.push({
          id: `reassigned-${groupIdx++}`,
          turma: group.turma,
          tutor: group.tutor,
          tutorados: group.tutorados,
        });
      }

      return [...updatedResolvedData, ...additionalGroups];
    }

    // ────────────────────────────────────────────────────────────────────────
    // Quando o Mapão SED está presente:
    // O ÚLTIMO REGISTRO DO MAPÃO SED É A FONTE OFICIAL DE ALUNOS MATRICULADOS E TURMAS.
    // Todos os alunos presentes no último registro de cada turma no Mapão aparecem
    // na respectiva turma, mesmo que não possuam notas nos bimestres anteriores.
    // ────────────────────────────────────────────────────────────────────────

    // 1. Mapeia os tutores definidos na planilha de tutoria (dataRaw) e turmas padrão
    const tutorByStudent = new Map();
    const rawTurmaByStudent = new Map();
    const allStudentsMap = new Map(); // norm -> nomeOriginal

    dataRaw.forEach(group => {
      const tutorName = group.tutor || 'Sem Tutor';
      const rawT = String(group.turma || '').trim();
      const cleanT = formatTurma(rawT) || rawT;
      (group.tutorados || []).forEach(nome => {
        const norm = normalizeName(nome);
        if (norm) {
          if (!allStudentsMap.has(norm)) allStudentsMap.set(norm, nome);
          if (!tutorByStudent.has(norm)) tutorByStudent.set(norm, tutorName);
          if (!rawTurmaByStudent.has(norm)) rawTurmaByStudent.set(norm, cleanT);
        }
      });
    });

    conceitoData.forEach(c => {
      const norm = normalizeName(c.normalizedName || c.nomeOriginal);
      if (norm && !allStudentsMap.has(norm)) {
        allStudentsMap.set(norm, c.nomeOriginal || c.normalizedName);
      }
    });

    // 2. Para cada aluno, resolve sua ÚNICA turma ativa mais recente
    // e o aloca exclusivamente nela, sem duplicar entre turmas
    const byTurmaTutor = new Map();

    allStudentsMap.forEach((nomeOriginal, norm) => {
      const defaultT = rawTurmaByStudent.get(norm) || '';
      const { turmaAtiva } = resolveStudentActiveTurma(norm, defaultT, conceitoData, provaData);
      const cleanTurma = formatTurma(turmaAtiva) || turmaAtiva || 'Sem Turma';

      if (!cleanTurma || cleanTurma === 'Sem Turma' || cleanTurma.startsWith('405') || cleanTurma.startsWith('406')) {
        return;
      }
      if (hasMapao && !validMapaoTurmas.has(cleanTurma)) {
        return;
      }

      const tutor = tutorByStudent.get(norm) || 'Sem Tutor';
      const key = `${cleanTurma}|${tutor}`;
      if (!byTurmaTutor.has(key)) {
        byTurmaTutor.set(key, { turma: cleanTurma, tutor, tutorados: [] });
      }
      if (!byTurmaTutor.get(key).tutorados.includes(nomeOriginal)) {
        byTurmaTutor.get(key).tutorados.push(nomeOriginal);
      }
    });

    let idCounter = 1;
    const finalData = [];
    byTurmaTutor.forEach(group => {
      finalData.push({
        id: `group-${idCounter++}`,
        turma: group.turma,
        tutor: group.tutor,
        tutorados: group.tutorados
      });
    });

    return finalData;
  }, [dataRaw, conceitoData, provaData]);

  const isLoading = hasLgpdConsent && (isLoadingStudents || isLoadingNotes || isLoadingProvas || isLoadingConceitos);
  const isSyncing = hasLgpdConsent && (isFetchingStudents || isFetchingNotes || isFetchingProvas || isFetchingConceitos);
  const isAnyConfiguredQueryLoading = Boolean(
    hasLgpdConsent && (
      isLoadingStudents || isFetchingStudents ||
      isLoadingNotes || isFetchingNotes ||
      isLoadingProvas || isFetchingProvas ||
      isLoadingConceitos || isFetchingConceitos ||
      isLoadingDisciplina || isFetchingDisciplina ||
      isLoadingItinerario || isFetchingItinerario
    )
  );
  
  const [manualError, setManualError] = useState(null);
  const [dismissedQueryErrorMsg, setDismissedQueryErrorMsg] = useState(null);
  const [isConnectingGoogleToast, setIsConnectingGoogleToast] = useState(false);
  const [permissionModalDocs, setPermissionModalDocs] = useState([]);
  const [dismissedPermissionSignature, setDismissedPermissionSignature] = useState('');
  const [invalidModalDocs, setInvalidModalDocs] = useState([]);
  const [dismissedInvalidSignature, setDismissedInvalidSignature] = useState('');

  const isSetupOpenRef = useRef(isSetupOpen);
  const isLaunchingSetupRef = useRef(isLaunchingSetup);
  const isSignedOutLockRef = useRef(isSignedOutLock);
  useEffect(() => {
    isSetupOpenRef.current = isSetupOpen;
    isLaunchingSetupRef.current = isLaunchingSetup;
    isSignedOutLockRef.current = isSignedOutLock;
  }, [isSetupOpen, isLaunchingSetup, isSignedOutLock]);

  const handleGoogleSignOut = useCallback(() => {
    signOutGoogle();
    writeSignedOutState(true, { sharedMode: sharedComputerMode });
    clearApiMemoryCaches();
    queryClient.cancelQueries();
    queryClient.removeQueries();
    queryClient.clear();
    setSelectedStudent(null);
    setSelectedTurma(null);
    setSearchTerm('');
    setSelectedValue('Todos');
    setSelectedSessionFilters([]);
    setShowLowGradesModal(false);
    setShowTraceabilityModal(false);
    setShowLinksModal(false);
    setManualError(null);
    setDismissedQueryErrorMsg(null);
    setPermissionModalDocs([]);
    setDismissedPermissionSignature('');
    setInvalidModalDocs([]);
    setDismissedInvalidSignature('');
    setIsLaunchingSetup(false);
    setIsSetupOpen(false);
    setIsSignedOutLock(true);
  }, [queryClient, sharedComputerMode]);

  useEffect(() => {
    // Carrega o SDK do Google Identity Services apenas após o aceite LGPD
    if (hasLgpdConsent) {
      preloadGoogleIdentityScript();
    }
    return subscribeGoogleAuth((nextState) => {
      setGoogleAuth(nextState);
      if (nextState.isConnected) {
        const wasSignedOut = isSignedOutLockRef.current;
        if (wasSignedOut) {
          writeSignedOutState(false);
          setIsSignedOutLock(false);
        }
        setManualError(null);
        setPermissionModalDocs([]);
        setDismissedPermissionSignature('');
        // Se o usuário está na tela de seleção de arquivos (cards "+") ou acabou de reconectar
        // após sair, não dispara carregamento automático nem abre o painel — aguarda o clique em "Abrir Painel".
        if (!wasSignedOut && (!isSetupOpenRef.current || isLaunchingSetupRef.current)) {
          queryClient.resetQueries();
          queryClient.refetchQueries({ type: 'active' });
        }
      }
    });
  }, [queryClient, hasLgpdConsent]);

  // ── Timeout automático por inatividade (LGPD — Art. 46 / PCs compartilhados) ──
  const lastActivityRef = useRef(Date.now());

  useEffect(() => {
    const shouldMonitor = hasLgpdConsent && (sharedComputerMode || googleAuth.isConnected);
    if (!shouldMonitor) {
      setInactivityWarningSec(null);
      return undefined;
    }

    const timeoutMs = sharedComputerMode ? SHARED_INACTIVITY_MS : OAUTH_INACTIVITY_MS;
    lastActivityRef.current = Date.now();

    const markActive = () => {
      lastActivityRef.current = Date.now();
      setInactivityWarningSec((prev) => (prev !== null ? null : prev));
    };

    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));

    const interval = setInterval(() => {
      const remaining = timeoutMs - (Date.now() - lastActivityRef.current);
      if (remaining <= 0) {
        setInactivityWarningSec(null);
        if (sharedComputerMode) {
          handleRevokeConsent();
        } else {
          handleGoogleSignOut();
          setManualError('Sessão Google encerrada automaticamente após 30 minutos de inatividade.');
        }
      } else if (remaining <= WARNING_BEFORE_LOGOUT_MS) {
        setInactivityWarningSec(Math.ceil(remaining / 1000));
      } else {
        setInactivityWarningSec((prev) => (prev !== null ? null : prev));
      }
    }, 1000);

    return () => {
      clearInterval(interval);
      events.forEach((ev) => window.removeEventListener(ev, markActive));
    };
  }, [hasLgpdConsent, sharedComputerMode, googleAuth.isConnected, handleRevokeConsent, handleGoogleSignOut, queryClient]);

  // Coleta TODOS os documentos configurados que retornaram erro de permissão/acesso restrito
  const livePermissionDeniedDocs = useMemo(() => {
    const entries = [
      { key: 'studentsUrl',   url: safeStudentsUrl,   err: errorStudents },
      { key: 'conceitoUrl',   url: safeConceitoUrl,   err: errorConceitos },
      { key: 'provaUrl',      url: safeProvaUrl,      err: errorProvas },
      { key: 'notesUrl',      url: effectiveNotesUrl, err: errorNotes },
      { key: 'disciplinaUrl', url: safeDisciplinaUrl, err: errorDisciplina },
      { key: 'itinerarioUrl', url: safeItinerarioUrl, err: errorItinerario },
    ];
    const labels = config.sheetLabels || {};
    return entries
      .filter((entry) => entry.url && isPermissionDeniedError(entry.err))
      .map((entry) => ({
        key: entry.key,
        sourceTitle: SOURCE_TITLE_BY_KEY[entry.key] || 'Documento',
        fileName: getFriendlyLinkedLabel(entry.url, labels[entry.key], 'sheet'),
        url: entry.url,
        reason: entry.err?.reason || 'PERMISSION_DENIED',
        errorMessage: entry.err?.message || '',
      }));
  }, [
    safeStudentsUrl, safeConceitoUrl, safeProvaUrl, effectiveNotesUrl, safeDisciplinaUrl, safeItinerarioUrl,
    errorStudents, errorConceitos, errorProvas, errorNotes, errorDisciplina, errorItinerario,
    config.sheetLabels,
  ]);

  // Mantém o snapshot dos documentos bloqueados mesmo depois que o launch volta para os cards "+"
  useEffect(() => {
    if (livePermissionDeniedDocs.length > 0) {
      setPermissionModalDocs(livePermissionDeniedDocs);
    } else if (canLoadQueries && !isAnyConfiguredQueryLoading) {
      setPermissionModalDocs([]);
    }
  }, [livePermissionDeniedDocs, canLoadQueries, isAnyConfiguredQueryLoading]);

  const permissionSignature = useMemo(
    () =>
      permissionModalDocs
        .map((doc) => `${doc.key}:${doc.url}:${doc.reason}`)
        .sort()
        .join('|'),
    [permissionModalDocs]
  );

  const showPermissionModal =
    permissionModalDocs.length > 0 &&
    permissionSignature !== dismissedPermissionSignature &&
    !(isLaunchingSetup && isAnyConfiguredQueryLoading);

  const handleClosePermissionModal = useCallback(() => {
    if (permissionSignature) {
      setDismissedPermissionSignature(permissionSignature);
    }
  }, [permissionSignature]);

  // Coleta TODOS os documentos configurados que falharam no Raio-X Estrutural (Camada 3 na leitura)
  const liveInvalidDocs = useMemo(() => {
    const entries = [
      { key: 'studentsUrl',   url: safeStudentsUrl,   err: errorStudents },
      { key: 'conceitoUrl',   url: safeConceitoUrl,   err: errorConceitos },
      { key: 'provaUrl',      url: safeProvaUrl,      err: errorProvas },
      { key: 'notesUrl',      url: effectiveNotesUrl, err: errorNotes },
      { key: 'disciplinaUrl', url: safeDisciplinaUrl, err: errorDisciplina },
      { key: 'itinerarioUrl', url: safeItinerarioUrl, err: errorItinerario },
    ];
    const labels = config.sheetLabels || {};
    return entries
      .filter((entry) => entry.url && isInvalidDocumentError(entry.err))
      .map((entry) => {
        const v = entry.err?.validation || {};
        return {
          ...v,
          expectedType: v.expectedType || entry.key,
          detectedType: v.detectedType || null,
          url: entry.url,
          fileName: getFriendlyLinkedLabel(entry.url, labels[entry.key], 'sheet'),
          reasonCode: v.reasonCode || 'INVALID_STRUCTURE',
          summary: v.summary || entry.err?.message || '',
          missingChecks: Array.isArray(v.missingChecks) ? v.missingChecks : [],
        };
      });
  }, [
    safeStudentsUrl, safeConceitoUrl, safeProvaUrl, effectiveNotesUrl, safeDisciplinaUrl, safeItinerarioUrl,
    errorStudents, errorConceitos, errorProvas, errorNotes, errorDisciplina, errorItinerario,
    config.sheetLabels,
  ]);

  useEffect(() => {
    if (liveInvalidDocs.length > 0) {
      setInvalidModalDocs(liveInvalidDocs);
    } else if (canLoadQueries && !isAnyConfiguredQueryLoading) {
      setInvalidModalDocs([]);
    }
  }, [liveInvalidDocs, canLoadQueries, isAnyConfiguredQueryLoading]);

  const invalidSignature = useMemo(
    () =>
      invalidModalDocs
        .map((doc) => `${doc.expectedType}:${doc.url}:${doc.reasonCode}`)
        .sort()
        .join('|'),
    [invalidModalDocs]
  );

  const showInvalidModal =
    !showPermissionModal &&
    invalidModalDocs.length > 0 &&
    invalidSignature !== dismissedInvalidSignature &&
    !(isLaunchingSetup && isAnyConfiguredQueryLoading);

  const handleCloseInvalidModal = useCallback(() => {
    if (invalidSignature) {
      setDismissedInvalidSignature(invalidSignature);
    }
  }, [invalidSignature]);

  const handleMoveInvalidDocFromApp = useCallback(
    (item) => {
      if (!item?.detectedType || !item?.url) return;
      const targetKey = item.detectedType;
      const sourceKey = item.expectedType;
      const currentProfile = multiConfig.profiles[activeProfile] || {};
      const nextLabels = { ...(currentProfile.sheetLabels || {}) };
      if (sourceKey && nextLabels[sourceKey]) {
        nextLabels[targetKey] = nextLabels[sourceKey];
        delete nextLabels[sourceKey];
      }
      const patch = {
        [targetKey]: item.url,
        ...(sourceKey && sourceKey !== targetKey ? { [sourceKey]: '' } : {}),
        sheetLabels: nextLabels,
      };
      saveProfile(activeProfile, patch);
      setInvalidModalDocs((prev) => prev.filter((d) => d !== item));
      queryClient.removeQueries({ predicate: (q) => q.state.status === 'error' });
    },
    [activeProfile, multiConfig.profiles, queryClient]
  );

  const allQueryErrors = [errorStudents, errorConceitos, errorProvas, errorNotes, errorDisciplina, errorItinerario].filter(Boolean);
  const queryError =
    allQueryErrors.find((err) => !isPermissionDeniedError(err) && !isInvalidDocumentError(err)) || null;
  const queryErrorMsg = queryError ? queryError.message : null;
  const activeQueryErrorMsg = queryErrorMsg && queryErrorMsg !== dismissedQueryErrorMsg ? queryErrorMsg : null;
  const isPrivateSheetError = Boolean(
    (!manualError && activeQueryErrorMsg && queryError?.code === 'PRIVATE_SHEET') ||
    String(manualError || activeQueryErrorMsg || '').toLowerCase().includes('planilha é privada') ||
    String(manualError || activeQueryErrorMsg || '').toLowerCase().includes('drive.file')
  );
  const isGenericPrivateSheetMsg =
    isPrivateSheetError &&
    String(manualError || activeQueryErrorMsg || '').toLowerCase().includes('esta planilha é privada');
  const error = manualError || activeQueryErrorMsg;
  const setError = setManualError;
  const handleDismissError = () => {
    setManualError(null);
    if (queryErrorMsg) {
      setDismissedQueryErrorMsg(queryErrorMsg);
    }
  };

  useEffect(() => {
    if (!queryErrorMsg) {
      setDismissedQueryErrorMsg(null);
    }
  }, [queryErrorMsg]);

  useEffect(() => {
    if (config.studentsUrl) {
      setManualError(null);
    }
  }, [config.studentsUrl]);

  // Se ocorrer erro ao carregar dados com tela ainda sem turmas, aguarda as consultas
  // finalizarem (para listar TODOS os documentos bloqueados ou incompatíveis) e abre os cards "+"
  useEffect(() => {
    if (
      hasLgpdConsent &&
      data.length === 0 &&
      !isAnyConfiguredQueryLoading &&
      (error || livePermissionDeniedDocs.length > 0 || liveInvalidDocs.length > 0)
    ) {
      setIsSetupOpen(true);
      setIsLaunchingSetup(false);
    }
  }, [
    hasLgpdConsent,
    data.length,
    isAnyConfiguredQueryLoading,
    error,
    livePermissionDeniedDocs.length,
    liveInvalidDocs.length,
  ]);

  // Só fecha a tela de seleção de cards ("+") e abre o Dashboard depois que o usuário
  // clicou explicitamente em "Abrir Painel" e a base foi carregada com sucesso.
  useEffect(() => {
    if (!isLaunchingSetup) return;
    if (data.length > 0 && !isLoadingStudents && !isFetchingStudents) {
      setIsSetupOpen(false);
      setIsLaunchingSetup(false);
    } else if (
      !isAnyConfiguredQueryLoading &&
      (error || livePermissionDeniedDocs.length > 0 || liveInvalidDocs.length > 0)
    ) {
      setIsLaunchingSetup(false);
    }
  }, [
    isLaunchingSetup,
    data.length,
    isLoadingStudents,
    isFetchingStudents,
    isAnyConfiguredQueryLoading,
    error,
    livePermissionDeniedDocs.length,
    liveInvalidDocs.length,
  ]);

  const loadAllData = async (silent = false, overrideConfig = null) => {
    const targetStudentsUrl = (overrideConfig?.studentsUrl ?? config.studentsUrl ?? '').trim();
    if (!targetStudentsUrl) {
      if (!silent) {
        setManualError("O URL da Planilha de Tutoria (Base) é obrigatória.");
        openCardsSetup();
      }
      return;
    }
    setManualError(null);
    setPermissionModalDocs([]);
    setDismissedPermissionSignature('');
    setInvalidModalDocs([]);
    setDismissedInvalidSignature('');
    // Limpa erros em cache de forma síncrona para garantir nova verificação real de permissão
    queryClient.removeQueries({ predicate: (q) => q.state.status === 'error' });
    if (overrideConfig) {
      setTimeout(() => {
        queryClient.invalidateQueries();
        queryClient.refetchQueries({ type: 'active' });
      }, 0);
      return;
    }
    await queryClient.invalidateQueries();
    await queryClient.refetchQueries({ type: 'active' });
  };

  // ── Derivações computadas ──────────────────────────────────
  const allStudents = useMemo(() => {
    const list = [];
    const seenStudentKeys = new Set();
    data.forEach(item => {
      item.tutorados.forEach(nomeOriginal => {
        const normName       = normalizeName(nomeOriginal);
        if (!normName || seenStudentKeys.has(normName)) return;
        seenStudentKeys.add(normName);

        const studentNotes   = annotations.filter(n => n.normalizedName === normName);
        let provasDoAlunoRaw = provaData.filter(p => p.normalizedName === normName);
        const provasMap = new Map();
        provasDoAlunoRaw.forEach(p => {
          if (p.bimestre) {
            const bNum = getBimestreNum(p.bimestre);
            if (bNum > 0 && !provasMap.has(bNum)) {
              provasMap.set(bNum, p);
            }
          }
        });
        let historicoProvas = Array.from(provasMap.values());
        historicoProvas.sort((a, b) => getBimestreNum(a.bimestre) - getBimestreNum(b.bimestre));
        const provaInfo = historicoProvas.length > 0 ? historicoProvas[historicoProvas.length - 1] : null;

        let itinerarioDoAlunoRaw = itinerarioData.filter(it => it.normalizedName === normName);
        const itinerarioMap = new Map();
        itinerarioDoAlunoRaw.forEach(it => {
          if (it.bimestre) {
            const bNum = getBimestreNum(it.bimestre);
            if (bNum > 0 && !itinerarioMap.has(bNum)) {
              itinerarioMap.set(bNum, it);
            }
          }
        });
        let historicoItinerario = Array.from(itinerarioMap.values());
        historicoItinerario.sort((a, b) => getBimestreNum(a.bimestre) - getBimestreNum(b.bimestre));
        const ultimoItinerario = historicoItinerario.length > 0 ? historicoItinerario[historicoItinerario.length - 1] : null;

        const itinerarioMediaGeral = (() => {
          const allNums = [];
          historicoItinerario.forEach(it => {
            if (it.mediaNum != null) allNums.push(it.mediaNum);
          });
          if (allNums.length === 0) return ultimoItinerario?.media || '-';
          const avg = allNums.reduce((a, b) => a + b, 0) / allNums.length;
          return avg.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        })();

        let conceitosDoAlunoRaw = conceitoData.filter(c => c.normalizedName === normName);
        
        const conceitosMap = new Map();
        conceitosDoAlunoRaw.forEach(c => {
          const bNum = getBimestreNum(c.bimestre);
          const current = conceitosMap.get(bNum);
          if (!current) {
            conceitosMap.set(bNum, c);
          } else {
            const curMatchesTurma = formatTurma(current.turmaPlanilha) === formatTurma(item.turma);
            const newMatchesTurma = formatTurma(c.turmaPlanilha) === formatTurma(item.turma);
            const curHasGrades = current.notas && Object.keys(current.notas).length > 0;
            const newHasGrades = c.notas && Object.keys(c.notas).length > 0;
            const curActive = isStudentActive(current.situacao);
            const newActive = isStudentActive(c.situacao);
            // Registro correspondente à turma atual do grupo prevalece; Ativo prevalece sobre Inativo/Transferido
            if (!curMatchesTurma && newMatchesTurma) {
              conceitosMap.set(bNum, c);
            } else if (curMatchesTurma === newMatchesTurma) {
              if (!curActive && newActive) {
                conceitosMap.set(bNum, c);
              } else if (curActive === newActive && !curHasGrades && newHasGrades) {
                conceitosMap.set(bNum, c);
              }
            }
          }
        });
        
        let conceitosDoAluno = Array.from(conceitosMap.values());
        conceitosDoAluno.sort((a, b) => getBimestreNum(a.bimestre) - getBimestreNum(b.bimestre));

        const { turmaAtiva, turmaOriginal, isTransferido, historicoTurmas } = resolveStudentActiveTurma(
          nomeOriginal,
          item.turma,
          conceitoData,
          provaData
        );

        const ultimoBimestre = conceitosDoAluno.length > 0 ? conceitosDoAluno[conceitosDoAluno.length - 1] : null;
        let quickMat = '-', quickPort = '-';
        // Calcula CC: média de todas as notas do último bimestre (Conselho Bimestral)
        let consilhoBimestral = 'S/D';
        if (ultimoBimestre?.notas) {
          const chaves  = Object.keys(ultimoBimestre.notas);
          const matKey = chaves.find(k => {
            const norm = k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s/g, '');
            return norm.includes('MATEM') || norm === 'MAT' || norm === 'MAT.';
          });
          const portKey = chaves.find(k => {
            const norm = k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s/g, '');
            return norm.includes('PORTUG') || norm.includes('LINGUAPORT') || norm === 'LP' || norm === 'PORT' || norm.includes('LINGUAG');
          });
          if (matKey)  quickMat  = ultimoBimestre.notas[matKey];
          if (portKey) quickPort = ultimoBimestre.notas[portKey];
          // Média geral de todas as notas válidas (igual ao Mapão no perfil)
          const notasValidas = chaves
            .map(k => parseGrade(ultimoBimestre.notas[k]))
            .filter(n => n > 0);
          if (notasValidas.length > 0) {
            const media = notasValidas.reduce((s, n) => s + n, 0) / notasValidas.length;
            consilhoBimestral = media.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          }
        }
          let ppMat = 'S/D', ppPort = 'S/D';
          if (provaInfo && provaInfo.notas) {
            const ppChaves = Object.keys(provaInfo.notas);
            const ppMatKey = ppChaves.find(k => {
              const norm = k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s/g, '');
              return norm.includes('MATEM') || norm === 'MAT' || norm === 'MAT.';
            });
            const ppPortKey = ppChaves.find(k => {
              const norm = k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s/g, '');
              return norm.includes('PORTUG') || norm.includes('LINGUAPORT') || norm === 'LP' || norm === 'PORT' || norm.includes('LINGUAG');
            });
            if (ppMatKey && provaInfo.notas[ppMatKey] !== 'S/D' && provaInfo.notas[ppMatKey] !== 'S/N') {
              const val = toScale10(provaInfo.notas[ppMatKey]);
              if (val != null) ppMat = val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            }
            if (ppPortKey && provaInfo.notas[ppPortKey] !== 'S/D' && provaInfo.notas[ppPortKey] !== 'S/N') {
              const val = toScale10(provaInfo.notas[ppPortKey]);
              if (val != null) ppPort = val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            }
          }

          // ── Faltas e Frequência Geral (vinda da última coluna do conselho de classe / mapão) ──
          const _parseNum = (v) => {
            if (v == null) return null;
            const n = parseFloat(String(v).replace('%','').replace(',','.'));
            return isNaN(n) ? null : n;
          };
          let _faltasTotal = 0;
          const _freqVals = [];
          conceitosDoAluno.forEach(bim => {
            const tf = _parseNum(bim.tfBimestre ?? bim.faltas);
            if (tf !== null) _faltasTotal += tf;
            const freqRaw = bim.freqBimestre ?? bim.frequencia ?? '-';
            const freqParsed = _parseNum(freqRaw);
            if (freqParsed !== null) {
              const freq = freqParsed <= 1 && !String(freqRaw).includes('%')
                ? Math.max(0, Math.min(100, freqParsed * 100))
                : Math.max(0, Math.min(100, freqParsed));
              _freqVals.push(freq);
            }
          });
          const totalFaltas = conceitosDoAluno.length > 0 ? _faltasTotal : null;

          // A Frequência Geral do aluno vem diretamente da última coluna com dados do conselho de classe (mapão)
          let frequenciaGeralRaw = ultimoBimestre?.freqBimestre || ultimoBimestre?.frequencia || null;
          if ((!frequenciaGeralRaw || frequenciaGeralRaw === '-' || frequenciaGeralRaw === 'S/D') && conceitosDoAluno.length > 0) {
            for (let i = conceitosDoAluno.length - 1; i >= 0; i--) {
              const f = conceitosDoAluno[i]?.freqBimestre || conceitosDoAluno[i]?.frequencia;
              if (f && f !== '-' && f !== 'S/D' && f !== 'S/N') {
                frequenciaGeralRaw = f;
                break;
              }
            }
          }
          const freqGeralParsed = _parseNum(frequenciaGeralRaw);
          const frequenciaGeralNum = freqGeralParsed !== null
            ? (freqGeralParsed <= 1 && !String(frequenciaGeralRaw).includes('%')
                ? Math.max(0, Math.min(100, freqGeralParsed * 100))
                : Math.max(0, Math.min(100, freqGeralParsed)))
            : (_freqVals.length > 0 ? _freqVals[_freqVals.length - 1] : null);

          const frequenciaMedia = frequenciaGeralNum;

          // ── Status: prioridade para o bimestre mais recente ──────────────────
          const hasMapaoLoaded = conceitoData && conceitoData.length > 0;
          const tutoriaStatus = tutoriaStatusByStudent.get(normName);
          const defaultStatus = tutoriaStatus || (hasMapaoLoaded ? 'Ativo (Recém-Matriculado)' : 'Ativo');
          const ultimoBimNome = ultimoBimestre ? ultimoBimestre.bimestre : null;
          const situacoesUltimoBim = ultimoBimNome
            ? conceitosDoAluno
                .filter(c => c.bimestre === ultimoBimNome)
                .map(c => c.situacao || 'Ativo')
            : (ultimoBimestre?.situacao ? [ultimoBimestre.situacao] : [defaultStatus]);

          // O status oficial no último bimestre define a situação atual do aluno
          const situacaoBaixa = situacoesUltimoBim.find(s => !isStudentActive(s));
          const situacaoAtual = situacaoBaixa || (situacoesUltimoBim.includes('Ativo') ? 'Ativo' : (situacoesUltimoBim[0] || defaultStatus));

          // Histórico: status únicos de todos os bimestres
          const todasSituacoes = Array.from(
            new Set(conceitosDoAluno.length > 0
              ? conceitosDoAluno.map(c => c.situacao || 'Ativo')
              : [defaultStatus]
            )
          ).sort((a, b) => {
            if (a.includes('Ativo')) return -1;
            if (b.includes('Ativo')) return 1;
            return a.localeCompare(b, 'pt-BR');
          });

          list.push({
            nome: nomeOriginal, normalizedName: normName,
            turma: (hasMapaoLoaded ? item.turma : turmaAtiva) || item.turma,
            turmaOriginal: turmaOriginal || item.turma,
            transferido: isTransferido,
            historicoTurmas,
            tutor: item.tutor,
            notes: studentNotes, noteCount: studentNotes.length,
            lastNoteDate: studentNotes.length > 0 ? studentNotes[0].displayDate : null,
            provaPaulista: (() => {
              const raw = provaInfo?.resultado;
              if (!raw || raw === 'S/D' || raw === 'S/N') return raw || 'S/D';
              const scaled = toScale10(raw);
              return scaled != null
                ? scaled.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                : raw;
            })(),
            provaPaulistaNotas: provaInfo ? provaInfo.notas : null,
            ppMat, ppPort,
            ccMat: quickMat, ccPort: quickPort,
            historicoConceitos: conceitosDoAluno,
            historicoProvas: historicoProvas,
            historicoItinerario: historicoItinerario,
            itinerarioMedia: itinerarioMediaGeral,
            itinerarioNotas: ultimoItinerario ? ultimoItinerario.notas : null,
            consilhoBimestral,
            ultimoBimNome: ultimoBimestre ? ultimoBimestre.bimestre : 'Sem Dados',
            situacao: situacaoAtual,
            todasSituacoes,
            totalFaltas,
            frequenciaMedia,
            frequenciaGeral: frequenciaGeralNum,
            frequenciaGeralRaw: frequenciaGeralRaw || '-',
          });
      });

    });
    return list.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [data, annotations, provaData, conceitoData, itinerarioData, tutoriaStatusByStudent]);

  const studentProfile = useMemo(() => {
    if (!selectedStudent) return null;
    return allStudents.find(s => s.nome === selectedStudent) || null;
  }, [selectedStudent, allStudents]);

  const chartDataMapao = useMemo(
    () => buildChartDataMapao(studentProfile, conceitoData, provaData, allStudents),
    [studentProfile, conceitoData, provaData, allStudents]
  );

  const chartDataProva = useMemo(
    () => buildChartDataProva(studentProfile, conceitoData, provaData, allStudents),
    [studentProfile, conceitoData, provaData, allStudents]
  );

  const optionsList = useMemo(() => {
    let baseData = data;
    if (showOnlyActive) {
      baseData = data.map(group => {
        const activeTutorados = group.tutorados.filter(nome => {
          const norm = normalizeName(nome);
          const studentInfo = allStudents.find(s => s.normalizedName === norm);
          if (!studentInfo) return false;
          return isStudentActive(studentInfo.situacao);
        });
        return { ...group, tutorados: activeTutorados };
      }).filter(group => group.tutorados.length > 0);
    }

    if (filterMode === 'serie') {
      const uniqueValues = [...new Set(baseData.map(item => getSerieFromTurma(item.turma)))];
      const sorted = uniqueValues.sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
      return ['Todos', ...sorted];
    }
    const field        = filterMode === 'tutor' ? 'tutor' : 'turma';
    const uniqueValues = filterMode === 'turma'
      ? [...new Set(baseData.map(item => formatTurma(item.turma)).filter(Boolean))]
      : [...new Set(baseData.map(item => item[field]))];
    const sorted = uniqueValues.sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
    
    if (field === 'tutor' && sorted.includes('Sem Tutor')) {
      return ['Todos', ...sorted.filter(t => t !== 'Sem Tutor'), 'Sem Tutor'];
    }
    
    return ['Todos', ...sorted];
  }, [data, allStudents, filterMode, showOnlyActive]);

  // Se a turma selecionada não existir mais nas opções disponíveis (ex: turma removida do Mapão), reseta para 'Todos'
  useEffect(() => {
    if (selectedValue !== 'Todos' && optionsList && optionsList.length > 0 && !optionsList.includes(selectedValue)) {
      setSelectedValue('Todos');
    }
  }, [optionsList, selectedValue]);

  const filteredData = useMemo(() => {
    let filteredGroups = data;
    if (selectedValue !== 'Todos') {
      if (filterMode === 'serie') {
        filteredGroups = data.filter(item => getSerieFromTurma(item.turma) === selectedValue);
      } else if (filterMode === 'turma') {
        filteredGroups = data.filter(item => formatTurma(item.turma) === formatTurma(selectedValue));
      } else {
        filteredGroups = data.filter(item => item.tutor === selectedValue);
      }
    }
    
    if (showOnlyActive) {
      filteredGroups = filteredGroups.map(group => {
        const filteredTutorados = group.tutorados.filter(nome => {
          const norm = normalizeName(nome);
          const studentInfo = allStudents.find(s => s.normalizedName === norm);
          if (!studentInfo) return false;
          return isStudentActive(studentInfo.situacao);
        });
        return { ...group, tutorados: filteredTutorados };
      }).filter(group => group.tutorados.length > 0);
    }
    
    return filteredGroups;
  }, [data, selectedValue, filterMode, allStudents, showOnlyActive]);

  const filteredStudents = useMemo(() => {
    const names = new Set();
    filteredData.forEach(item => item.tutorados.forEach(nome => names.add(normalizeName(nome))));
    return allStudents
      .filter(student => names.has(student.normalizedName) || names.has(normalizeName(student.nome)))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [filteredData, allStudents]);

  const handleSort = (key) => {
    setSortConfig(prev => ({ key, direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc' }));
  };

  const sortedData = useMemo(() => {
    const parseToFloat = (val) => {
      if (!val || val === 'S/D' || val === 'S/N' || val === '-') return -1;
      if (typeof val === 'number') return val;
      const str = String(val).toUpperCase().trim();
      if (str === 'MB') return 10;
      if (str === 'B') return 8;
      if (str === 'R') return 6;
      if (str === 'I') return 4;
      const parsed = parseFloat(str.replace(',', '.'));
      return isNaN(parsed) ? -1 : parsed;
    };

    return [...filteredStudents].sort((a, b) => {
      if (['pp', 'cc', 'pp_mat', 'pp_port', 'cc_mat', 'cc_port', 'faltas', 'frequencia'].includes(sortConfig.key)) {
        let aVal = -1, bVal = -1;
        if (sortConfig.key === 'pp') { aVal = parseToFloat(a.provaPaulista); bVal = parseToFloat(b.provaPaulista); }
        else if (sortConfig.key === 'cc') { aVal = parseToFloat(a.consilhoBimestral); bVal = parseToFloat(b.consilhoBimestral); }
        else if (sortConfig.key === 'pp_mat') { aVal = parseToFloat(a.ppMat); bVal = parseToFloat(b.ppMat); }
        else if (sortConfig.key === 'pp_port') { aVal = parseToFloat(a.ppPort); bVal = parseToFloat(b.ppPort); }
        else if (sortConfig.key === 'cc_mat') { aVal = parseToFloat(a.ccMat); bVal = parseToFloat(b.ccMat); }
        else if (sortConfig.key === 'cc_port') { aVal = parseToFloat(a.ccPort); bVal = parseToFloat(b.ccPort); }
        else if (sortConfig.key === 'faltas') { aVal = a.totalFaltas ?? -1; bVal = b.totalFaltas ?? -1; }
        else if (sortConfig.key === 'frequencia') { aVal = a.frequenciaMedia ?? -1; bVal = b.frequenciaMedia ?? -1; }

        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
      } else {
        const key = sortConfig.key === 'alunos' ? 'nome' : sortConfig.key;
        const aVal = String(a[key] || '').toLowerCase();
        const bVal = String(b[key] || '').toLowerCase();
        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
      }
      
      // Desempate por nome
      const aName = String(a.nome || '').toLowerCase();
      const bName = String(b.nome || '').toLowerCase();
      return aName < bName ? -1 : aName > bName ? 1 : 0;
    });
  }, [filteredStudents, sortConfig]);

  const stats = useMemo(() => {
    const totalStudents = filteredData.reduce((acc, curr) => acc + curr.tutorados.length, 0);
    const totalGroups = new Set(filteredData.map(d => d.turma)).size;

    let performanceStats = null;
    const parseToFloat = (val) => {
      if (!val || val === 'S/D' || val === 'S/N') return -1;
      if (typeof val === 'number') return val;
      return parseFloat(String(val).replace(',', '.'));
    };

    if (selectedValue === 'Todos') {
      let ppSum = 0, ppCount = 0;
      let ccSum = 0, ccCount = 0;

      filteredStudents.forEach(s => {
        const pp = parseToFloat(s.provaPaulista);
        if (pp >= 0) { ppSum += pp; ppCount++; }
        const cc = parseToFloat(s.consilhoBimestral);
        if (cc >= 0) { ccSum += cc; ccCount++; }
      });

      performanceStats = {
        titlePP: 'Média da Escola: Prova Paulista',
        titleCC: 'Média da Escola: Conselho (CC)',
        ppAvg: ppCount > 0 ? (ppSum / ppCount).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'S/D',
        ccAvg: ccCount > 0 ? (ccSum / ccCount).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'S/D',
        ppRank: null,
        ccRank: null
      };

    } else if (filterMode === 'turma') {
      const allTurmas = new Set(allStudents.map(s => s.turma));
      const turmaAverages = [];

      for (const t of allTurmas) {
        if (!t || t === 'Sem Turma') continue;

        const studentsInTurma = allStudents.filter(s => s.turma === t);
        let ppSum = 0, ppCount = 0;
        let ccSum = 0, ccCount = 0;

        studentsInTurma.forEach(s => {
          const pp = parseToFloat(s.provaPaulista);
          if (pp >= 0) { ppSum += pp; ppCount++; }
          const cc = parseToFloat(s.consilhoBimestral);
          if (cc >= 0) { ccSum += cc; ccCount++; }
        });

        turmaAverages.push({
          turma: t,
          ppAvg: ppCount > 0 ? ppSum / ppCount : -1,
          ccAvg: ccCount > 0 ? ccSum / ccCount : -1
        });
      }

      const sortedByPP = [...turmaAverages].filter(t => t.ppAvg >= 0).sort((a, b) => b.ppAvg - a.ppAvg);
      const sortedByCC = [...turmaAverages].filter(t => t.ccAvg >= 0).sort((a, b) => b.ccAvg - a.ccAvg);
      const myTurmaInfo = turmaAverages.find(t => t.turma === selectedValue);
      
      if (myTurmaInfo) {
        const ppRank = sortedByPP.findIndex(t => t.turma === selectedValue) + 1;
        const ccRank = sortedByCC.findIndex(t => t.turma === selectedValue) + 1;

        performanceStats = {
          titlePP: 'Média Turma: Prova Paulista',
          titleCC: 'Média Turma: Conselho (CC)',
          ppAvg: myTurmaInfo.ppAvg >= 0 ? myTurmaInfo.ppAvg.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'S/D',
          ccAvg: myTurmaInfo.ccAvg >= 0 ? myTurmaInfo.ccAvg.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'S/D',
          ppRank: ppRank > 0 ? `${ppRank}º lugar de ${sortedByPP.length}` : '-',
          ccRank: ccRank > 0 ? `${ccRank}º lugar de ${sortedByCC.length}` : '-'
        };
      }
    } else if (filterMode === 'tutor') {
      const allTutores = new Set(allStudents.map(s => s.tutor));
      const tutorAverages = [];

      for (const t of allTutores) {
        if (!t || t === 'Sem Tutor') continue;

        const studentsInTutor = allStudents.filter(s => s.tutor === t);
        let ppSum = 0, ppCount = 0;
        let ccSum = 0, ccCount = 0;

        studentsInTutor.forEach(s => {
          const pp = parseToFloat(s.provaPaulista);
          if (pp >= 0) { ppSum += pp; ppCount++; }
          const cc = parseToFloat(s.consilhoBimestral);
          if (cc >= 0) { ccSum += cc; ccCount++; }
        });

        tutorAverages.push({
          tutor: t,
          ppAvg: ppCount > 0 ? ppSum / ppCount : -1,
          ccAvg: ccCount > 0 ? ccSum / ccCount : -1
        });
      }

      const sortedByPP = [...tutorAverages].filter(t => t.ppAvg >= 0).sort((a, b) => b.ppAvg - a.ppAvg);
      const sortedByCC = [...tutorAverages].filter(t => t.ccAvg >= 0).sort((a, b) => b.ccAvg - a.ccAvg);
      const myTutorInfo = tutorAverages.find(t => t.tutor === selectedValue);
      
      if (myTutorInfo) {
        performanceStats = {
          titlePP: 'Média do Tutor: Prova Paulista',
          titleCC: 'Média do Tutor: Conselho (CC)',
          ppAvg: myTutorInfo.ppAvg >= 0 ? myTutorInfo.ppAvg.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'S/D',
          ccAvg: myTutorInfo.ccAvg >= 0 ? myTutorInfo.ccAvg.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'S/D',
          ppRank: null,
          ccRank: null
        };
      }
    } else if (filterMode === 'serie') {
      const allSeries = new Set(allStudents.map(s => getSerieFromTurma(s.turma)));
      const serieAverages = [];

      for (const serie of allSeries) {
        if (!serie || serie === 'Sem Série') continue;

        const studentsInSerie = allStudents.filter(s => getSerieFromTurma(s.turma) === serie);
        let ppSum = 0, ppCount = 0;
        let ccSum = 0, ccCount = 0;

        studentsInSerie.forEach(s => {
          const pp = parseToFloat(s.provaPaulista);
          if (pp >= 0) { ppSum += pp; ppCount++; }
          const cc = parseToFloat(s.consilhoBimestral);
          if (cc >= 0) { ccSum += cc; ccCount++; }
        });

        serieAverages.push({
          serie,
          ppAvg: ppCount > 0 ? ppSum / ppCount : -1,
          ccAvg: ccCount > 0 ? ccSum / ccCount : -1
        });
      }

      const sortedByPP = [...serieAverages].filter(s => s.ppAvg >= 0).sort((a, b) => b.ppAvg - a.ppAvg);
      const sortedByCC = [...serieAverages].filter(s => s.ccAvg >= 0).sort((a, b) => b.ccAvg - a.ccAvg);
      const mySerieInfo = serieAverages.find(s => s.serie === selectedValue);
      
      if (mySerieInfo) {
        const ppRank = sortedByPP.findIndex(s => s.serie === selectedValue) + 1;
        const ccRank = sortedByCC.findIndex(s => s.serie === selectedValue) + 1;

        performanceStats = {
          titlePP: 'Média do Nível: Prova Paulista',
          titleCC: 'Média do Nível: Conselho (CC)',
          ppAvg: mySerieInfo.ppAvg >= 0 ? mySerieInfo.ppAvg.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'S/D',
          ccAvg: mySerieInfo.ccAvg >= 0 ? mySerieInfo.ccAvg.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'S/D',
          ppRank: ppRank > 0 ? `${ppRank}º lugar de ${sortedByPP.length}` : '-',
          ccRank: ccRank > 0 ? `${ccRank}º lugar de ${sortedByCC.length}` : '-'
        };
      }
    }

    return {
      totalStudents,
      totalGroups,
      performanceStats
    };
  }, [filteredData, filterMode, selectedValue, allStudents, filteredStudents]);

  // Alunos visíveis no filtro atual, para o RankingPanel
  const rankingStudents = useMemo(() => {
    const names = new Set();
    filteredData.forEach(item => item.tutorados.forEach(n => names.add(n)));
    return allStudents.filter(s => names.has(s.nome));
  }, [filteredData, allStudents]);



  // Título contextual do ranking
  const filterLabel = useMemo(() => {
    if (selectedValue === 'Todos') return 'Ranking Geral';
    if (filterMode === 'tutor') return `Ranking — Tutor: ${selectedValue}`;
    return `Ranking — Turma: ${selectedValue}`;
  }, [filterMode, selectedValue]);

  const currentStudentList = useMemo(() => {
    if (searchTerm) {
      return allStudents.filter(s => s.nome.toLowerCase().includes(searchTerm.toLowerCase())).map(s => s.nome).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    }
    const list = [];
    filteredData.forEach(item => item.tutorados.forEach(nome => { if (!list.includes(nome)) list.push(nome); }));
    return list.sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [searchTerm, allStudents, filteredData]);

  const currentIndex = selectedStudent ? currentStudentList.indexOf(selectedStudent) : -1;
  const prevStudent  = currentIndex > 0 ? currentStudentList[currentIndex - 1] : null;
  const nextStudent  = currentIndex >= 0 && currentIndex < currentStudentList.length - 1 ? currentStudentList[currentIndex + 1] : null;

  const studentSessions = useMemo(() => {
    if (!studentProfile) return [];
    const sessions = new Set(
      studentProfile.notes.map(n => (n.tipoSessao && String(n.tipoSessao).trim() ? n.tipoSessao : 'Sem tipo'))
    );
    return Array.from(sessions).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [studentProfile]);

  const studentSessionCounts = useMemo(() => {
    if (!studentProfile) return {};
    return studentProfile.notes.reduce((acc, note) => {
      const tipo = note.tipoSessao && String(note.tipoSessao).trim() ? note.tipoSessao : 'Sem tipo';
      acc[tipo] = (acc[tipo] || 0) + 1;
      return acc;
    }, {});
  }, [studentProfile]);

  const filteredNotes = useMemo(() => {
    if (!studentProfile) return [];
    if (selectedSessionFilters.length === 0) return studentProfile.notes;
    return studentProfile.notes.filter(n => {
      const tipo = n.tipoSessao && String(n.tipoSessao).trim() ? n.tipoSessao : 'Sem tipo';
      return selectedSessionFilters.includes(tipo);
    });
  }, [studentProfile, selectedSessionFilters]);

  // ── Renderização ───────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 pb-20">

      {showLinksModal && (
        <LinksModal
          isOpen={showLinksModal}
          onClose={() => setShowLinksModal(false)}
          config={config}
          activeProfile={activeProfile}
          profiles={multiConfig.profiles}
          onChangeProfile={changeProfile}
          onSaveConfig={(updatedConfig) => {
            saveProfile(activeProfile, updatedConfig);
          }}
        />
      )}

      {showLowGradesModal && (
        <LowGradesReportModal
          allStudents={allStudents}
          initialPeriod={lowGradesInitialPeriod}
          initialTurma={lowGradesInitialTurma}
          initialTutor={lowGradesInitialTutor}
          privacyMode={privacyMode}
          onClose={() => setShowLowGradesModal(false)}
          onSelectStudent={(nome) => {
            setSelectedStudent(nome);
            setSelectedTurma(null);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {showTraceabilityModal && (
        <LaunchTraceabilityModal
          isOpen={showTraceabilityModal}
          onClose={() => setShowTraceabilityModal(false)}
          allStudents={allStudents}
          conceitoData={conceitoData}
          selectedBimestre={traceabilityPeriod}
          initialTurma={traceabilityTurma}
          privacyMode={privacyMode}
          onSelectStudent={(nome) => {
            setSelectedStudent(nome);
            setSelectedTurma(null);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      <Header
        selectedStudent={selectedStudent}
        studentProfile={studentProfile}
        prevStudent={prevStudent}
        nextStudent={nextStudent}
        setSelectedStudent={setSelectedStudent}
        isSyncing={isSyncing}
        onRefresh={!isSetupOpen && !isDriveAuthRequired && data.length > 0 ? () => loadAllData(true) : null}
        config={config}
        activeProfile={activeProfile}
        profiles={multiConfig.profiles}
        onChangeProfile={changeProfile}
        onRenameProfile={renameProfile}
        onCreateProfile={(novoNome) => {
          changeProfile(novoNome);
          openCardsSetup();
        }}
        onOpenSettings={openCardsSetup}
        onOpenLinksModal={() => setShowLinksModal(true)}
        showStickyName={showStickyName}
        showActions={hasLgpdConsent && !isSetupOpen && !isDriveAuthRequired && data.length > 0}
        showPeriodSelector={hasLgpdConsent && !isSetupOpen && !isDriveAuthRequired && data.length > 0}
        hasLgpdConsent={hasLgpdConsent}
        privacyMode={privacyMode}
        onTogglePrivacyMode={handleTogglePrivacyMode}
        sharedComputerMode={sharedComputerMode}
        onEndSharedSession={() => {
          if (window.confirm('Encerrar sessão compartilhada e limpar todos os dados e login Google desta aba?')) {
            handleRevokeConsent();
          }
        }}
        googleAuth={googleAuth}
        onGoogleSignOut={handleGoogleSignOut}
      />

      {inactivityWarningSec !== null && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 flex flex-wrap items-center justify-center gap-3 text-xs font-bold text-amber-900 sticky top-16 z-20">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Inatividade detectada: sua sessão será encerrada em {inactivityWarningSec}s.
          </span>
          <button
            type="button"
            onClick={() => {
              lastActivityRef.current = Date.now();
              setInactivityWarningSec(null);
            }}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
          >
            Continuar conectado
          </button>
        </div>
      )}

      <main className={`w-full ${selectedTurma ? 'px-2 sm:px-4 lg:px-6 py-4' : 'px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-12 py-6'}`}>
        {!hasLgpdConsent || isDriveAuthRequired || isSetupOpen || data.length === 0 ? (
          <OnboardingLoginView
            hasLgpdConsent={hasLgpdConsent}
            isSetupOpen={isSetupOpen}
            hasActiveDashboard={!isDriveAuthRequired && data.length > 0}
            isDriveAuthLocked={isDriveAuthRequired}
            hideConnectedAuthInBar={true}
            onEnterSetup={openCardsSetup}
            onBackToLogin={() => {
              setIsLaunchingSetup(false);
              setIsSetupOpen(false);
            }}
            onReturnToDashboard={() => {
              setIsLaunchingSetup(false);
              setIsSetupOpen(false);
            }}
            onGoogleSignOut={handleGoogleSignOut}
            onPermissionDenied={(docs) => {
              if (Array.isArray(docs) && docs.length > 0) {
                setDismissedPermissionSignature('');
                setPermissionModalDocs(docs);
              }
            }}
            onClearDriveLockAndLinks={() => {
              writeSignedOutState(false);
              setIsSignedOutLock(false);
              saveProfile(activeProfile, {
                studentsUrl: '',
                notesUrl: '',
                provaUrl: '',
                conceitoUrl: '',
                formLink: '',
                disciplinaUrl: '',
                itinerarioUrl: '',
                customLinks: [],
                sheetLabels: {},
              });
            }}
            activeProfile={activeProfile}
            profiles={multiConfig.profiles}
            changeProfile={changeProfile}
            saveProfile={saveProfile}
            deleteProfile={deleteProfile}
            renameProfile={renameProfile}
            onLoad={(savedConfig) => {
              if (isDriveAuthRequired) return;
              writeSignedOutState(false);
              setIsSignedOutLock(false);
              setIsLaunchingSetup(true);
              loadAllData(false, savedConfig);
            }}
            isLoading={isLoading || isLaunchingSetup}
            hasSavedStudentsUrl={Boolean(config.studentsUrl) && !isDriveAuthRequired}
            sharedComputerMode={sharedComputerMode}
            onToggleSharedComputerMode={handleToggleSharedComputerMode}
            onRevokeConsent={handleRevokeConsent}
          />
        ) : (
          <div className="space-y-6">
            {selectedTurma ? (
              <ClassProfile
                selectedTurma={selectedTurma}
                setSelectedTurma={setSelectedTurma}
                allStudents={allStudents}
                conceitoData={conceitoData}
                provaData={provaData}
                itinerarioData={itinerarioData}
                hasItinerarioUrl={!!config.itinerarioUrl}
                disciplinaData={disciplinaData}
                isLoadingDisciplina={isLoadingDisciplina}
                disciplinaError={errorDisciplina}
                hasDisciplinaUrl={!!config.disciplinaUrl}
                onOpenLinksModal={() => setShowLinksModal(true)}
                privacyMode={privacyMode}
                onSelectStudent={(nome) => {
                  setSelectedStudent(nome);
                  setSelectedTurma(null);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            ) : !selectedStudent ? (
              <Dashboard
                allStudents={allStudents}
                conceitoData={conceitoData}
                provaData={provaData}
                itinerarioData={itinerarioData}
                hasConceitoUrl={!!config.conceitoUrl}
                hasProvaUrl={!!config.provaUrl}
                hasItinerarioUrl={!!config.itinerarioUrl}
                onOpenSettings={openCardsSetup}
                privacyMode={privacyMode}
                sortedData={sortedData}
                filterMode={filterMode}
                setFilterMode={setFilterMode}
                selectedValue={selectedValue}
                setSelectedValue={setSelectedValue}
                optionsList={optionsList}
                stats={stats}
                searchTerm={searchTerm}
                setSearchTerm={setSearchTerm}
                setSelectedStudent={setSelectedStudent}
                setSelectedTurma={setSelectedTurma}
                sortConfig={sortConfig}
                handleSort={handleSort}
                showOnlyActive={showOnlyActive}
                setShowOnlyActive={setShowOnlyActive}
                rankingStudents={rankingStudents}
                filterLabel={filterLabel}
                onOpenLowGradesReport={(bim, turma, tutor) => {
                  const mapped = ['1', '2', '3', '4', '5'].includes(String(bim))
                    ? formatPeriodLongLabel(bim)
                    : 'Média Geral';
                  setLowGradesInitialPeriod(mapped);

                  let targetTurma = turma;
                  if (!targetTurma || targetTurma === 'Todas') {
                    if (filterMode === 'turma' && selectedValue && selectedValue !== 'Todos') {
                      targetTurma = selectedValue;
                    }
                  }
                  setLowGradesInitialTurma(targetTurma || 'Todas');

                  let targetTutor = tutor;
                  if (!targetTutor || targetTutor === 'Todos') {
                    if (filterMode === 'tutor' && selectedValue && selectedValue !== 'Todos') {
                      targetTutor = selectedValue;
                    }
                  }
                  setLowGradesInitialTutor(targetTutor || 'Todos');

                  setShowLowGradesModal(true);
                }}
                onOpenTraceability={(bim, turma) => {
                  setTraceabilityPeriod(bim || '1');
                  let targetTurma = turma;
                  if (!targetTurma || targetTurma === 'Todas') {
                    if (filterMode === 'turma' && selectedValue && selectedValue !== 'Todos') {
                      targetTurma = selectedValue;
                    }
                  }
                  setTraceabilityTurma(targetTurma || 'Todas');
                  setShowTraceabilityModal(true);
                }}
              />
            ) : (
              <StudentProfile
                studentProfile={studentProfile}
                filteredNotes={filteredNotes}
                studentSessions={studentSessions}
                studentSessionCounts={studentSessionCounts}
                selectedSessionFilters={selectedSessionFilters}
                setSelectedSessionFilters={setSelectedSessionFilters}
                prevStudent={prevStudent}
                nextStudent={nextStudent}
                setSelectedStudent={setSelectedStudent}
                chartDataMapao={chartDataMapao}
                chartDataProva={chartDataProva}
                filteredStudents={filteredStudents}
                conceitoData={conceitoData}
                provaData={provaData}
                itinerarioData={itinerarioData}
                hasItinerarioUrl={!!config.itinerarioUrl}
                allStudents={allStudents}
                privacyMode={privacyMode}
              />
            )}
          </div>
        )}

        <PermissionDeniedModal
          isOpen={showPermissionModal}
          documents={permissionModalDocs}
          connectedEmail={googleAuth.email}
          isConnected={googleAuth.isConnected}
          hasClientId={googleAuth.hasClientId}
          isSetupOpen={isSetupOpen}
          isConnecting={isConnectingGoogleToast}
          onClose={handleClosePermissionModal}
          onOpenSettings={openCardsSetup}
          onSwitchAccount={async () => {
            setIsConnectingGoogleToast(true);
            try {
              await signInWithGoogle(
                googleAuth.isConnected ? { prompt: 'consent select_account' } : undefined
              );
              setPermissionModalDocs([]);
              setDismissedPermissionSignature('');
            } catch (err) {
              setError(err?.message || 'Não foi possível conectar com o Google.');
            } finally {
              setIsConnectingGoogleToast(false);
            }
          }}
        />

        <InvalidDocumentModal
          isOpen={showInvalidModal}
          items={invalidModalDocs}
          isSetupOpen={isSetupOpen}
          onClose={handleCloseInvalidModal}
          onMoveToCard={handleMoveInvalidDocFromApp}
          onOpenSettings={openCardsSetup}
        />

        {error && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed bottom-5 right-5 z-50 w-[calc(100vw-2.5rem)] max-w-md rounded-2xl bg-white/95 backdrop-blur-xl shadow-[0_20px_50px_rgba(15,23,42,0.16)] border overflow-hidden animate-in fade-in slide-in-from-bottom-3 duration-200 ${
              isPrivateSheetError ? 'border-blue-200/80' : 'border-slate-200/90'
            }`}
          >
            {/* Barra superior de acento sutil */}
            <div
              className={`h-1 w-full ${
                isPrivateSheetError
                  ? 'bg-gradient-to-r from-blue-600 via-indigo-500 to-sky-400'
                  : 'bg-gradient-to-r from-rose-500 via-orange-400 to-amber-400'
              }`}
            />

            <div className="p-4 sm:p-5">
              <div className="flex items-start gap-3.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    isPrivateSheetError
                      ? 'bg-blue-50 text-blue-600 border-blue-100'
                      : 'bg-rose-50 text-rose-600 border-rose-100'
                  }`}
                >
                  {isPrivateSheetError ? (
                    <Lock className="w-5 h-5" />
                  ) : (
                    <AlertCircle className="w-5 h-5" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-black text-slate-900 tracking-tight">
                      {isPrivateSheetError
                        ? (googleAuth.isConnected ? 'Permissão da planilha' : 'Planilha protegida')
                        : 'Atenção ao carregar dados'}
                    </h4>
                    {isPrivateSheetError && (
                      <span className="text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-200/70 px-2 py-0.5 rounded-full">
                        {googleAuth.isConnected ? 'Google Drive' : 'Acesso privado'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 font-medium leading-relaxed mt-1">
                    {isGenericPrivateSheetMsg
                      ? 'Os dados dos estudantes estão protegidos! Entre com sua conta Google para abrir esta planilha com segurança, sem precisar deixá-la pública.'
                      : error}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDismissError}
                  aria-label="Fechar aviso"
                  className="p-1.5 -mt-1 -mr-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {isPrivateSheetError && (
              <div className="px-4 sm:px-5 py-3 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    handleDismissError();
                    openCardsSetup();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition-colors cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Configurações
                </button>

                {googleAuth.hasClientId ? (
                  <button
                    type="button"
                    disabled={isConnectingGoogleToast}
                    onClick={async () => {
                      setIsConnectingGoogleToast(true);
                      try {
                        await signInWithGoogle(
                          googleAuth.isConnected ? { prompt: 'consent select_account' } : undefined
                        );
                        handleDismissError();
                      } catch (err) {
                        setError(err?.message || 'Não foi possível conectar com o Google.');
                      } finally {
                        setIsConnectingGoogleToast(false);
                      }
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm shadow-blue-600/20 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    {isConnectingGoogleToast ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <span className="w-4 h-4 rounded-full bg-white flex items-center justify-center shrink-0">
                        <svg className="w-3 h-3" viewBox="0 0 24 24" aria-hidden="true">
                          <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
                          <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"/>
                          <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"/>
                          <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
                        </svg>
                      </span>
                    )}
                    {isConnectingGoogleToast
                      ? 'Conectando...'
                      : (googleAuth.isConnected ? 'Trocar conta / Autorizar' : 'Entrar com Google')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      handleDismissError();
                      openCardsSetup();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Configurar acesso privado
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {!hasLgpdConsent || isDriveAuthRequired || isSetupOpen || data.length === 0 ? (
          <footer className={`mt-10 border-t border-slate-200 pt-8 flex flex-col items-center text-center gap-4 ${!hasLgpdConsent ? 'pb-32' : 'pb-4'}`}>
            <p className="text-slate-500 font-medium max-w-md text-sm">
              Tem alguma dúvida ou encontrou um problema? Nossa equipe de desenvolvimento está pronta para ajudar.
            </p>
            <a
              href="https://wa.me/5515991497579"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 bg-sky-600 hover:bg-sky-700 text-white px-5 py-2.5 rounded-full font-semibold transition-all text-sm shadow-sm hover:shadow-md"
            >
              <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z"/>
              </svg>
              Suporte via WhatsApp
            </a>
            <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-slate-500 pt-2">
              <span className="font-bold text-slate-700">TutorDash</span>
              <span>•</span>
              <a href="/privacidade" className="text-blue-600 hover:text-blue-800 hover:underline">
                Política de Privacidade
              </a>
              <span>•</span>
              <a href="/termos" className="text-blue-600 hover:text-blue-800 hover:underline">
                Termos de Serviço
              </a>
            </div>
          </footer>
        ) : (
          <a
            href="https://wa.me/5515991497579"
            target="_blank"
            rel="noopener noreferrer"
            title="Suporte via WhatsApp"
            className="fixed bottom-6 left-6 z-50 flex items-center bg-white/90 backdrop-blur text-slate-500 hover:text-slate-800 border border-slate-200/70 rounded-full p-3 shadow-sm hover:shadow-md transition-all duration-300 hover:-translate-y-1 group"
          >
            <svg className="w-6 h-6 text-slate-400 group-hover:text-sky-600 transition-colors fill-current shrink-0" viewBox="0 0 24 24">
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z"/>
            </svg>
            <span className="text-sm font-medium max-w-0 opacity-0 overflow-hidden whitespace-nowrap transition-all duration-500 ease-in-out group-hover:max-w-xs group-hover:opacity-100 group-hover:ml-3">
              Precisa de ajuda ou encontrou um problema?
            </span>
          </a>
        )}

        {!hasLgpdConsent && (
          <LgpdBanner
            onAccept={({ sharedMode } = {}) => {
              setSharedComputerModeState(Boolean(sharedMode));
              setHasLgpdConsent(true);
            }}
          />
        )}
      </main>
    </div>
  );
};

const App = () => {
  const pathname = typeof window !== 'undefined' ? window.location.pathname.replace(/\/+$/, '') : '';
  const isPublicLegalRoute = pathname === '/privacidade' || pathname === '/termos';

  if (isPublicLegalRoute) {
    return (
      <PrivacyPolicyModal
        standalone
        onClose={() => {
          window.location.assign('/');
        }}
      />
    );
  }

  return <TutorDashApp />;
};

export default App;