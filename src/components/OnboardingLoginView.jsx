// ─────────────────────────────────────────────────────────────────────────────
// components/OnboardingLoginView.jsx — Tela Unificada de Login e Inserção de
// Arquivos por Cards ("+")
//
// Funde os 3 momentos iniciais em uma única experiência contínua:
//   Estágio 1 (!hasLgpdConsent)               → Tela de login + aviso LGPD
//   Estágio 2 (hasLgpdConsent && !isSetupOpen) → Mesma tela + botão "Entrar"
//   Estágio 3 (hasLgpdConsent && isSetupOpen)  → Cards "+" no topo da tela
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  LayoutDashboard,
  Users,
  BookOpen,
  BarChart3,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Loader2,
  Lock,
  LogOut,
  FolderOpen,
  CheckCircle2,
  AlertCircle,
  X,
  Plus,
  Pencil,
  Trash2,
  ChevronDown,
  ChevronUp,
  MonitorOff,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import FileSourceCard from './FileSourceCard';
import PrivacyPolicyModal from './PrivacyPolicyModal';
import PromptModal from './PromptModal';
import InvalidDocumentModal from './InvalidDocumentModal';
import {
  validateUrl,
  CORE_SHEET_SOURCES,
  EXTRA_SHEET_SOURCES,
  ALL_SHEET_SOURCES,
  getFriendlyLinkedLabel,
} from '../utils/sheetSources';
import { DOCUMENT_SLOT_INFO } from '../utils/documentValidator';
import { sanitizeExternalUrl } from '../utils/helpers';
import { classifySelectedFiles } from '../utils/fileClassifier';
import {
  isUnifiedStudentsUrl,
  inspectStudentsSpreadsheetFormat,
  validateDocumentForSlot,
  inspectSpreadsheetWithValidation,
} from '../services/api';
import {
  getGoogleAuthState,
  subscribeGoogleAuth,
  signInWithGoogle,
  signOutGoogle,
  setCustomGoogleClientId,
  setCustomGoogleApiKey,
  setGoogleScopeMode,
  openGoogleDrivePicker,
} from '../services/googleAuth';

const CUSTOM_LINKS_SOURCE = {
  key: 'customLinks',
  title: 'Links Rápidos',
  shortTitle: 'Atalhos',
  badge: '',
  required: false,
  type: 'custom',
  accent: 'indigo',
  description: 'Atalhos externos no cabeçalho',
  helperText: 'Adicione links úteis para este período (ex.: pasta do Drive da turma, SED, calendário escolar).',
};

const DEFAULT_PROFILE_DATA = {
  studentsUrl: '',
  notesUrl: '',
  provaUrl: '',
  conceitoUrl: '',
  formLink: '',
  disciplinaUrl: '',
  itinerarioUrl: '',
  customLinks: [],
};

const OnboardingLoginView = ({
  hasLgpdConsent = false,
  isSetupOpen = false,
  hasActiveDashboard = false,
  isDriveAuthLocked = false,
  hideConnectedAuthInBar = false,
  onEnterSetup,
  onBackToLogin,
  onReturnToDashboard,
  onGoogleSignOut,
  onClearDriveLockAndLinks,
  onPermissionDenied,
  activeProfile = 'Principal',
  profiles = {},
  changeProfile,
  saveProfile,
  deleteProfile,
  renameProfile,
  onLoad,
  isLoading = false,
  hasSavedStudentsUrl = false,
  sharedComputerMode = false,
  onToggleSharedComputerMode,
  onRevokeConsent,
}) => {
  const [localConfig, setLocalConfig] = useState(
    () => profiles[activeProfile] || { ...DEFAULT_PROFILE_DATA }
  );
  const [selectedField, setSelectedField] = useState(null);
  const [showExtras, setShowExtras] = useState(() => {
    const initial = profiles[activeProfile] || DEFAULT_PROFILE_DATA;
    return Boolean(
      hasActiveDashboard &&
        (initial.disciplinaUrl || initial.itinerarioUrl || (initial.customLinks || []).length > 0)
    );
  });
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [promptModal, setPromptModal] = useState(null);
  const [unifiedStatusByUrl, setUnifiedStatusByUrl] = useState({});

  // Google OAuth, Picker e Raio-X Estrutural
  const [googleAuth, setGoogleAuth] = useState(() => getGoogleAuthState());
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [pickingField, setPickingField] = useState(null);
  const [validatingField, setValidatingField] = useState(null);
  const [verifiedDocs, setVerifiedDocs] = useState({});
  const [invalidDocItems, setInvalidDocItems] = useState([]);
  const [isPickingBatch, setIsPickingBatch] = useState(false);
  const [batchSummary, setBatchSummary] = useState('');
  const [unmatchedFiles, setUnmatchedFiles] = useState([]);
  const [googleError, setGoogleError] = useState('');
  const [showOAuthSetup, setShowOAuthSetup] = useState(false);
  const [clientIdInput, setClientIdInput] = useState(() => getGoogleAuthState().clientId || '');
  const [apiKeyInput, setApiKeyInput] = useState(() => getGoogleAuthState().apiKey || '');

  // Custom links form state
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [customLinkError, setCustomLinkError] = useState('');

  const inputRef = useRef(null);

  useEffect(() => {
    setLocalConfig(profiles[activeProfile] || { ...DEFAULT_PROFILE_DATA });
  }, [activeProfile, profiles]);

  useEffect(() => {
    return subscribeGoogleAuth((nextState) => {
      setGoogleAuth(nextState);
      if (nextState.isConnected) {
        setUnifiedStatusByUrl({});
        setGoogleError('');
      }
    });
  }, []);

  useEffect(() => {
    if (selectedField && selectedField !== 'customLinks' && inputRef.current) {
      inputRef.current.focus();
    }
  }, [selectedField]);

  // Validações em tempo real (estritas por tipo: planilhas só aceitam Sheets/.xlsx/.csv; Forms só aceita Google Forms)
  const validations = useMemo(
    () => ({
      studentsUrl: validateUrl(localConfig.studentsUrl, 'sheet', { strict: true }),
      conceitoUrl: validateUrl(localConfig.conceitoUrl, 'sheet', { strict: true }),
      provaUrl: validateUrl(localConfig.provaUrl, 'sheet', { strict: true }),
      notesUrl: validateUrl(localConfig.notesUrl, 'sheet', { strict: true }),
      formLink: validateUrl(localConfig.formLink, 'form', { strict: true }),
      disciplinaUrl: validateUrl(localConfig.disciplinaUrl, 'sheet', { strict: true }),
      itinerarioUrl: validateUrl(localConfig.itinerarioUrl, 'sheet', { strict: true }),
    }),
    [localConfig]
  );

  const trimmedStudentsUrl = (localConfig.studentsUrl || '').trim();
  const isUnifiedSheet = Boolean(
    trimmedStudentsUrl &&
      (unifiedStatusByUrl[trimmedStudentsUrl] ?? isUnifiedStudentsUrl(trimmedStudentsUrl))
  );

  // Detecção automática de planilha unificada (somente após consentimento LGPD)
  useEffect(() => {
    if (!hasLgpdConsent) return;
    if (validations.studentsUrl.status !== 'valid') return;
    if (!trimmedStudentsUrl.includes('docs.google.com/spreadsheets')) return;
    if (
      isUnifiedStudentsUrl(trimmedStudentsUrl) ||
      Object.prototype.hasOwnProperty.call(unifiedStatusByUrl, trimmedStudentsUrl)
    ) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      const detected = await inspectStudentsSpreadsheetFormat(trimmedStudentsUrl);
      if (!cancelled) {
        setUnifiedStatusByUrl((prev) => ({ ...prev, [trimmedStudentsUrl]: detected }));
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [hasLgpdConsent, trimmedStudentsUrl, validations.studentsUrl.status, unifiedStatusByUrl]);

  // Fecha editor de notesUrl se detectou planilha unificada
  useEffect(() => {
    if (isUnifiedSheet && selectedField === 'notesUrl') {
      setSelectedField(null);
    }
  }, [isUnifiedSheet, selectedField]);

  const visibleCoreSources = useMemo(
    () => CORE_SHEET_SOURCES.filter((s) => !(s.hideWhenUnified && isUnifiedSheet)),
    [isUnifiedSheet]
  );

  const validCoreCount = visibleCoreSources.filter(
    (s) => validations[s.key]?.status === 'valid'
  ).length;
  const totalCoreCount = visibleCoreSources.length;
  const isCoreReady = validations.studentsUrl.status === 'valid';

  const extrasConfiguredCount =
    (validations.disciplinaUrl.status === 'valid' ? 1 : 0) +
    (validations.itinerarioUrl.status === 'valid' ? 1 : 0) +
    ((localConfig.customLinks || []).length > 0 ? 1 : 0);

  const persistConfig = (nextConfig) => {
    setLocalConfig(nextConfig);
    if (saveProfile && hasLgpdConsent) {
      saveProfile(activeProfile, nextConfig);
    }
  };

  const updateSheetUrl = (fieldKey, nextValue) => {
    setLocalConfig((prev) => {
      const next = { ...prev, [fieldKey]: nextValue };
      if (prev.sheetLabels?.[fieldKey]) {
        const updatedLabels = { ...prev.sheetLabels };
        delete updatedLabels[fieldKey];
        next.sheetLabels = updatedLabels;
      }
      return next;
    });
  };

  const handleClearField = (fieldKey) => {
    const next = { ...localConfig, [fieldKey]: '' };
    if (localConfig.sheetLabels?.[fieldKey]) {
      const updatedLabels = { ...localConfig.sheetLabels };
      delete updatedLabels[fieldKey];
      next.sheetLabels = updatedLabels;
    }
    setVerifiedDocs((prev) => {
      if (!prev[fieldKey]) return prev;
      const copy = { ...prev };
      delete copy[fieldKey];
      return copy;
    });
    persistConfig(next);
  };

  const handleMoveInvalidItemToCard = (item) => {
    if (!item?.detectedType || !item?.url) return;
    const targetKey = item.detectedType;
    const nextConfig = {
      ...localConfig,
      [targetKey]: item.url,
      sheetLabels: {
        ...(localConfig.sheetLabels || {}),
        ...(item.fileName ? { [targetKey]: item.fileName } : {}),
      },
    };
    if (item.expectedType && item.expectedType !== targetKey && selectedField === item.expectedType) {
      nextConfig[item.expectedType] = profiles[activeProfile]?.[item.expectedType] || '';
    }
    persistConfig(nextConfig);
    setVerifiedDocs((prev) => ({
      ...prev,
      [targetKey]: {
        ...item,
        valid: true,
        expectedType: targetKey,
        reasonCode: 'OK',
      },
    }));
    if (targetKey === 'disciplinaUrl' || targetKey === 'itinerarioUrl') {
      setShowExtras(true);
    }
    setSelectedField(null);
    setInvalidDocItems((prev) => prev.filter((x) => x !== item));
  };

  const handleConfirmField = async (e) => {
    if (e) e.preventDefault();
    if (!selectedField || selectedField === 'customLinks' || validatingField) return;
    const fieldKey = selectedField;
    const trimmed = String(localConfig[fieldKey] || '').trim();
    const sourceMeta = ALL_SHEET_SOURCES.find((s) => s.key === fieldKey);
    const check = validateUrl(trimmed, sourceMeta?.type || 'sheet', { strict: true });

    if (check.status === 'empty') {
      handleClearField(fieldKey);
      setSelectedField(null);
      return;
    }
    if (check.status === 'invalid') {
      return;
    }

    setGoogleError('');
    setValidatingField(fieldKey);
    try {
      const existingLabel = localConfig.sheetLabels?.[fieldKey] || '';
      const result = await validateDocumentForSlot(trimmed, fieldKey, { name: existingLabel });

      if (result?.valid) {
        const next = {
          ...localConfig,
          [fieldKey]: trimmed,
          ...(result.fileName
            ? { sheetLabels: { ...(localConfig.sheetLabels || {}), [fieldKey]: result.fileName } }
            : {}),
        };
        persistConfig(next);
        setVerifiedDocs((prev) => ({ ...prev, [fieldKey]: result }));
        setSelectedField(null);
        return;
      }

      // Reverte rascunho para o valor anteriormente salvo para impedir vínculo inválido
      const savedFallback = profiles[activeProfile]?.[fieldKey] || '';
      setLocalConfig((prev) => ({ ...prev, [fieldKey]: savedFallback }));

      if (result?.reasonCode === 'PERMISSION_DENIED') {
        if (onPermissionDenied) {
          onPermissionDenied([
            {
              key: fieldKey,
              sourceTitle: DOCUMENT_SLOT_INFO[fieldKey]?.title || sourceMeta?.title || 'Documento',
              fileName: getFriendlyLinkedLabel(trimmed, existingLabel, sourceMeta?.type || 'sheet'),
              url: trimmed,
              reason: result.permissionReason || 'PERMISSION_DENIED',
              errorMessage: result.summary || '',
            },
          ]);
        } else {
          setGoogleError(result.summary || 'Você não tem permissão para acessar este documento.');
        }
        return;
      }

      setInvalidDocItems([
        {
          ...result,
          expectedType: fieldKey,
          url: trimmed,
          fileName:
            result?.fileName ||
            getFriendlyLinkedLabel(trimmed, existingLabel, sourceMeta?.type || 'sheet'),
        },
      ]);
    } finally {
      setValidatingField(null);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleError('');
    setIsConnectingGoogle(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setGoogleError(err?.message || 'Não foi possível conectar com o Google.');
    } finally {
      setIsConnectingGoogle(false);
    }
  };

  const handleSaveOAuthCredentials = () => {
    setCustomGoogleClientId(clientIdInput);
    setCustomGoogleApiKey(apiKeyInput);
    setGoogleError('');
    if (clientIdInput.trim()) {
      setShowOAuthSetup(false);
    }
  };

  const handlePickFromDrive = async (fieldKey, label, fileType = 'sheet') => {
    setGoogleError('');
    setPickingField(fieldKey);
    try {
      const currentVal = String(localConfig[fieldKey] || '').trim();
      const fieldLooksLikeSearchName =
        currentVal &&
        !currentVal.includes('http://') &&
        !currentVal.includes('https://') &&
        !currentVal.includes('docs.google.com') &&
        !currentVal.includes('drive.google.com');
      const effectiveQuery = fieldLooksLikeSearchName ? currentVal : '';

      const picked = await openGoogleDrivePicker({
        title: `Selecionar ${label}`,
        query: effectiveQuery,
        fileType,
      });

      if (picked?.url) {
        setPickingField(null);
        setValidatingField(fieldKey);
        const result = await validateDocumentForSlot(picked.url, fieldKey, {
          name: picked.name || '',
          mimeType: picked.mimeType || '',
        });

        if (result?.valid) {
          const next = {
            ...localConfig,
            [fieldKey]: picked.url,
            ...(picked.name || result.fileName
              ? {
                  sheetLabels: {
                    ...(localConfig.sheetLabels || {}),
                    [fieldKey]: picked.name || result.fileName,
                  },
                }
              : {}),
          };
          persistConfig(next);
          setVerifiedDocs((prev) => ({ ...prev, [fieldKey]: result }));
          setSelectedField(null);
        } else if (result?.reasonCode === 'PERMISSION_DENIED') {
          if (onPermissionDenied) {
            onPermissionDenied([
              {
                key: fieldKey,
                sourceTitle: DOCUMENT_SLOT_INFO[fieldKey]?.title || label || 'Documento',
                fileName: picked.name || getFriendlyLinkedLabel(picked.url, '', fileType),
                url: picked.url,
                reason: result.permissionReason || 'PERMISSION_DENIED',
                errorMessage: result.summary || '',
              },
            ]);
          } else {
            setGoogleError(result.summary || 'Você não tem permissão para acessar este documento.');
          }
        } else {
          setInvalidDocItems([
            {
              ...result,
              expectedType: fieldKey,
              url: picked.url,
              fileName: picked.name || result?.fileName || getFriendlyLinkedLabel(picked.url, '', fileType),
            },
          ]);
        }
      }
    } catch (err) {
      setGoogleError(
        err?.message ||
          (fileType === 'form'
            ? 'Não foi possível selecionar o formulário no Google Drive.'
            : 'Não foi possível selecionar a planilha no Google Drive.')
      );
    } finally {
      setPickingField(null);
      setValidatingField(null);
    }
  };

  const handlePickMultipleFromDrive = async () => {
    setGoogleError('');
    setBatchSummary('');
    setUnmatchedFiles([]);
    setIsPickingBatch(true);
    try {
      const pickedFiles = await openGoogleDrivePicker({
        title: 'Selecionar arquivos do período',
        fileType: 'any',
        multiSelect: true,
      });

      if (!Array.isArray(pickedFiles) || pickedFiles.length === 0) {
        return;
      }

      const { matched, unmatched, rejected = [], validations: batchValidations = {} } =
        await classifySelectedFiles(pickedFiles, {
          validateFile: (file, candidateKey) =>
            validateDocumentForSlot(file.url, candidateKey, {
              name: file.name || '',
              mimeType: file.mimeType || '',
            }),
          inspectWithValidation: (url, file) =>
            inspectSpreadsheetWithValidation(url, {
              name: file?.name || '',
              mimeType: file?.mimeType || '',
            }),
        });

      const matchedEntries = Object.entries(matched);
      if (matchedEntries.length > 0) {
        const nextConfig = {
          ...localConfig,
          sheetLabels: { ...(localConfig.sheetLabels || {}) },
        };

        let touchedExtras = false;
        for (const [fieldKey, file] of matchedEntries) {
          nextConfig[fieldKey] = file.url;
          if (file.name) {
            nextConfig.sheetLabels[fieldKey] = file.name;
          }
          if (fieldKey === 'disciplinaUrl' || fieldKey === 'itinerarioUrl') {
            touchedExtras = true;
          }
        }

        persistConfig(nextConfig);
        setVerifiedDocs((prev) => ({ ...prev, ...batchValidations }));
        setSelectedField(null);
        if (touchedExtras) {
          setShowExtras(true);
        }

        setBatchSummary(
          matchedEntries.length === 1
            ? '1 arquivo identificado e validado automaticamente no card.'
            : `${matchedEntries.length} arquivos identificados e validados automaticamente nos cards.`
        );
      }

      if (unmatched.length > 0) {
        setUnmatchedFiles(unmatched);
      }

      if (rejected.length > 0) {
        const permissionRejected = rejected
          .filter((item) => item.validation?.reasonCode === 'PERMISSION_DENIED')
          .map((item, idx) => ({
            key: item.expectedType || `batch-${idx}`,
            sourceTitle:
              (item.expectedType && DOCUMENT_SLOT_INFO[item.expectedType]?.title) || 'Documento do Drive',
            fileName: item.file?.name || getFriendlyLinkedLabel(item.file?.url, '', 'sheet'),
            url: item.file?.url || '',
            reason: item.validation?.permissionReason || 'PERMISSION_DENIED',
            errorMessage: item.validation?.summary || '',
          }));

        const structureRejected = rejected
          .filter((item) => item.validation?.reasonCode !== 'PERMISSION_DENIED')
          .map((item) => ({
            ...item.validation,
            expectedType: item.expectedType || item.validation?.expectedType || null,
            url: item.file?.url || '',
            fileName: item.file?.name || item.validation?.fileName || 'Arquivo selecionado',
          }));

        if (permissionRejected.length > 0 && onPermissionDenied) {
          onPermissionDenied(permissionRejected);
        }
        if (structureRejected.length > 0) {
          setInvalidDocItems(structureRejected);
        }
      }
    } catch (err) {
      setGoogleError(err?.message || 'Não foi possível selecionar os arquivos no Google Drive.');
    } finally {
      setIsPickingBatch(false);
    }
  };

  const handleAssignUnmatchedFile = async (index, fieldKey) => {
    if (!fieldKey) return;
    const target = unmatchedFiles[index];
    if (!target?.file?.url) return;

    setValidatingField(fieldKey);
    try {
      const result = await validateDocumentForSlot(target.file.url, fieldKey, {
        name: target.file.name || '',
        mimeType: target.file.mimeType || '',
      });

      if (!result?.valid) {
        setInvalidDocItems([
          {
            ...result,
            expectedType: fieldKey,
            url: target.file.url,
            fileName: target.file.name || result?.fileName || 'Arquivo selecionado',
          },
        ]);
        return;
      }

      const nextConfig = {
        ...localConfig,
        [fieldKey]: target.file.url,
        sheetLabels: {
          ...(localConfig.sheetLabels || {}),
          ...(target.file.name ? { [fieldKey]: target.file.name } : {}),
        },
      };
      persistConfig(nextConfig);
      setVerifiedDocs((prev) => ({ ...prev, [fieldKey]: result }));
      if (fieldKey === 'disciplinaUrl' || fieldKey === 'itinerarioUrl') {
        setShowExtras(true);
      }
      setUnmatchedFiles((prev) => prev.filter((_, i) => i !== index));
    } finally {
      setValidatingField(null);
    }
  };

  const handleDismissUnmatchedFile = (index) => {
    setUnmatchedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAddCustomLink = (e) => {
    e.preventDefault();
    setCustomLinkError('');
    if (!newLinkTitle.trim()) {
      setCustomLinkError('Digite um título para o link.');
      return;
    }
    const trimmedUrl = newLinkUrl.trim();
    if (!trimmedUrl) {
      setCustomLinkError('Digite uma URL válida.');
      return;
    }
    const validUrl = sanitizeExternalUrl(trimmedUrl);
    if (!validUrl) {
      setCustomLinkError('Informe uma URL válida iniciada por https:// ou http://.');
      return;
    }
    const nextLinks = [
      ...(localConfig.customLinks || []),
      { id: Date.now().toString(), title: newLinkTitle.trim(), url: validUrl },
    ];
    persistConfig({ ...localConfig, customLinks: nextLinks });
    setNewLinkTitle('');
    setNewLinkUrl('');
  };

  const handleRemoveCustomLink = (id) => {
    const nextLinks = (localConfig.customLinks || []).filter((item) => item.id !== id);
    persistConfig({ ...localConfig, customLinks: nextLinks });
  };

  const handleTabChange = (nome) => {
    if (nome === activeProfile) return;
    if (saveProfile) saveProfile(activeProfile, localConfig);
    setSelectedField(null);
    setBatchSummary('');
    setUnmatchedFiles([]);
    if (changeProfile) changeProfile(nome);
  };

  const handleDeleteProfile = (nome, e) => {
    e.stopPropagation();
    if (Object.keys(profiles).length <= 1) {
      window.alert('É necessário manter pelo menos um período no sistema.');
      return;
    }
    if (window.confirm(`Deseja excluir o período "${nome}" e todas as suas configurações isoladas?`)) {
      if (deleteProfile) deleteProfile(nome);
    }
  };

  const handleLaunchDashboard = () => {
    if (!isCoreReady || isLoading || isDriveAuthLocked) return;
    const configToSave = isUnifiedSheet
      ? { ...localConfig, notesUrl: '' }
      : localConfig;
    if (saveProfile) saveProfile(activeProfile, configToSave);
    if (onLoad) onLoad(configToSave);
  };

  const selectedSourceMeta =
    selectedField === 'customLinks'
      ? CUSTOM_LINKS_SOURCE
      : ALL_SHEET_SOURCES.find((s) => s.key === selectedField) || null;

  const isExtraSelected = Boolean(
    selectedField &&
      (selectedField === 'customLinks' || EXTRA_SHEET_SOURCES.some((s) => s.key === selectedField))
  );
  const isCoreSelected = Boolean(selectedSourceMeta && !isExtraSelected);

  const selectedValidation =
    selectedField && selectedField !== 'customLinks'
      ? validations[selectedField] || { status: 'empty', message: '' }
      : { status: 'empty', message: '' };

  // ───────────────────────────────────────────────────────────────────────────
  // ESTÁGIO 1 (Pré-consentimento) & ESTÁGIO 2 (Pós-consentimento → "Entrar")
  // Mesma aparência de tela de login; ao aceitar o LGPD, o botão "Entrar" surge
  // suavemente dentro do card principal sem mudar de tela.
  // ───────────────────────────────────────────────────────────────────────────
  if (!hasLgpdConsent || !isSetupOpen) {
    const isReturningAutoSync = hasLgpdConsent && hasSavedStudentsUrl && isLoading;

    return (
      <section
        aria-label="Acesso ao TutorDash"
        className={`relative max-w-4xl mx-auto pt-4 sm:pt-8 space-y-8 ${
          !hasLgpdConsent ? 'pb-24' : 'pb-6'
        }`}
      >
        {/* Brilho ambiental suave estilo tela de login */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 w-[560px] max-w-full h-56 rounded-full bg-gradient-to-r from-blue-400/15 via-indigo-400/15 to-sky-400/15 blur-3xl -z-10"
        />

        {/* Card Principal (Aparência de Tela de Login) */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-[0_14px_45px_-18px_rgba(15,23,42,0.14)] overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-400" />

          <div className="p-6 sm:p-10 text-center space-y-5">
            {/* Emblema central */}
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 shadow-lg shadow-blue-600/25 flex items-center justify-center mx-auto">
              <LayoutDashboard className="w-7 h-7 text-white" />
            </div>

            <div className="space-y-2">
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900">
                TutorDash
              </h2>
              <p className="text-base sm:text-lg font-semibold text-slate-700 max-w-2xl mx-auto">
                Painel pedagógico de acompanhamento escolar
              </p>
              <p className="text-sm text-slate-600 leading-relaxed max-w-xl mx-auto">
                O TutorDash ajuda educadores, professores tutores e gestores escolares a consolidarem o desenvolvimento de suas turmas.
              </p>
            </div>

            {/* Zona de Ação (transição suave Estágio 1 → Estágio 2) */}
            <div className="pt-2">
              {!hasLgpdConsent ? (
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-50 border border-slate-200/90 text-xs font-semibold text-slate-500">
                  <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Confirme o aviso de privacidade abaixo para entrar no painel</span>
                </div>
              ) : isReturningAutoSync ? (
                <div className="max-w-sm mx-auto space-y-3 animate-fade-in-up">
                  <button
                    type="button"
                    disabled
                    className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-3.5 px-7 rounded-2xl font-bold text-base shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2.5 opacity-90 cursor-wait"
                  >
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Carregando suas turmas...</span>
                  </button>
                  <button
                    type="button"
                    onClick={onEnterSetup}
                    className="text-xs font-bold text-slate-500 hover:text-blue-600 transition-colors cursor-pointer"
                  >
                    Gerenciar arquivos do período
                  </button>
                </div>
              ) : (
                <div className="max-w-sm mx-auto space-y-3.5 animate-fade-in-up">
                  <button
                    type="button"
                    onClick={onEnterSetup}
                    className="w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-700 text-white py-3.5 px-8 rounded-2xl font-bold text-base shadow-lg shadow-blue-600/25 hover:shadow-xl hover:shadow-blue-600/30 flex items-center justify-center gap-2.5 transition-all hover:scale-[1.01] active:scale-[0.99] cursor-pointer"
                  >
                    <span>Entrar</span>
                    <ArrowRight className="w-5 h-5" />
                  </button>

                  {hasSavedStudentsUrl && onLoad && (
                    <button
                      type="button"
                      onClick={() => onLoad(localConfig)}
                      className="text-xs font-bold text-blue-600 hover:text-blue-800 hover:underline transition-colors cursor-pointer"
                    >
                      Carregar planilhas já salvas diretamente
                    </button>
                  )}

                  {onToggleSharedComputerMode && (
                    <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100/80 border border-slate-200/80 text-xs font-medium text-slate-600 cursor-pointer transition-colors">
                      <input
                        type="checkbox"
                        checked={sharedComputerMode}
                        onChange={(e) => onToggleSharedComputerMode(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                      <span>Estou em computador compartilhado</span>
                    </label>
                  )}
                </div>
              )}
            </div>

            {/* Links legais sempre visíveis (conformidade Google OAuth e LGPD) */}
            <div className="pt-2 flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-slate-500">
              <a href="/privacidade" className="text-blue-600 hover:text-blue-800 hover:underline">
                Política de Privacidade
              </a>
              <span>•</span>
              <a href="/termos" className="text-blue-600 hover:text-blue-800 hover:underline">
                Termos de Serviço
              </a>
            </div>
          </div>
        </div>

        {/* 3 Cards Pedagógicos */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:shadow-sm transition-shadow space-y-2">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-black text-slate-900">Acompanhamento de Turmas</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Visualize o panorama das turmas ao longo do ano letivo e identifique prioridades pedagógicas com clareza.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:shadow-sm transition-shadow space-y-2">
            <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 text-sky-600 flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-black text-slate-900">Apoio à Tutoria</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Centralize o acompanhamento dos estudantes para apoiar reuniões de orientação, conselhos e planos de ação.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:shadow-sm transition-shadow space-y-2">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center">
              <BarChart3 className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-black text-slate-900">Relatórios e Análises</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Transforme planilhas escolares do Google Drive e Google Sheets em painéis visuais intuitivos e relatórios práticos para a equipe docente.
            </p>
          </div>
        </div>
      </section>
    );
  }

  // ───────────────────────────────────────────────────────────────────────────
  // ESTÁGIO 3 (Pós-"Entrar") — Cards com "+" na Parte Superior da Tela
  // ───────────────────────────────────────────────────────────────────────────
  const inlineEditorPanel = selectedSourceMeta ? (
    <div
      role="region"
      aria-label={`Configurar ${selectedSourceMeta.title}`}
      className="bg-white rounded-3xl border-2 border-blue-200/90 shadow-lg shadow-blue-900/5 overflow-hidden animate-fade-in-up"
    >
      <div className="px-5 py-3.5 bg-gradient-to-r from-blue-50/70 via-slate-50/70 to-white border-b border-slate-100 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Plus className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-black text-slate-900 truncate">
              {selectedSourceMeta.title}
            </h3>
            <p className="text-[11px] text-slate-500 font-medium truncate">
              {selectedSourceMeta.helperText}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSelectedField(null)}
          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
          aria-label="Fechar painel de edição"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {selectedSourceMeta.key === 'customLinks' ? (
        /* Editor Inline de Links Rápidos / Atalhos */
        <div className="p-5 space-y-4">
          <form onSubmit={handleAddCustomLink} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-4">
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                Título do Atalho
              </label>
              <input
                type="text"
                value={newLinkTitle}
                onChange={(e) => setNewLinkTitle(e.target.value)}
                placeholder="Ex: Drive 6º Ano, SED..."
                className="w-full bg-slate-50/70 border border-slate-200 rounded-xl py-2.5 px-3 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/10 font-medium"
              />
            </div>
            <div className="sm:col-span-6">
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                URL de Destino
              </label>
              <input
                type="text"
                value={newLinkUrl}
                onChange={(e) => setNewLinkUrl(e.target.value)}
                placeholder="https://..."
                className="w-full bg-slate-50/70 border border-slate-200 rounded-xl py-2.5 px-3 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/10 font-medium"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-2.5 px-3 rounded-xl shadow-xs transition-all cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar
              </button>
            </div>
          </form>

          {customLinkError && (
            <p className="text-xs text-rose-600 font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{customLinkError}</span>
            </p>
          )}

          {(localConfig.customLinks || []).length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {(localConfig.customLinks || []).map((link) => (
                <div
                  key={link.id}
                  className="flex items-center justify-between p-3 bg-slate-50/70 border border-slate-200 rounded-xl"
                >
                  <div className="min-w-0 flex-1 pr-2">
                    <p className="text-xs font-bold text-slate-800 truncate">{link.title}</p>
                    <p className="text-[10px] text-slate-400 truncate">{link.url}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {sanitizeExternalUrl(link.url) && (
                      <a
                        href={sanitizeExternalUrl(link.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Abrir em nova aba"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomLink(link.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      title="Remover atalho"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 text-center py-3 bg-slate-50/60 rounded-xl border border-dashed border-slate-200">
              Nenhum atalho adicional cadastrado neste período.
            </p>
          )}
        </div>
      ) : (
        /* Editor Inline de Planilha / Formulário */
        <form onSubmit={handleConfirmField} className="p-5 space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {selectedSourceMeta.pickerLabel && googleAuth.canUsePicker && (
              <button
                type="button"
                onClick={() =>
                  handlePickFromDrive(
                    selectedSourceMeta.key,
                    selectedSourceMeta.pickerLabel,
                    selectedSourceMeta.type
                  )
                }
                disabled={pickingField === selectedSourceMeta.key}
                className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-bold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 hover:border-sky-300 shadow-2xs transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {pickingField === selectedSourceMeta.key ? (
                  <Loader2 className="w-4 h-4 animate-spin text-sky-700" />
                ) : (
                  <FolderOpen className="w-4 h-4 text-sky-700" />
                )}
                <span>
                  {pickingField === selectedSourceMeta.key
                    ? 'Abrindo Drive...'
                    : 'Selecionar do Google Drive'}
                </span>
              </button>
            )}

            {selectedSourceMeta.pickerLabel && !googleAuth.isConnected && googleAuth.hasClientId && (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isConnectingGoogle}
                className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-all cursor-pointer whitespace-nowrap"
              >
                {isConnectingGoogle ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FolderOpen className="w-4 h-4" />
                )}
                <span>Conectar Google Drive</span>
              </button>
            )}

            <div className="relative flex-1 min-w-0">
              <input
                ref={inputRef}
                type="text"
                value={localConfig[selectedSourceMeta.key] || ''}
                onChange={(e) => updateSheetUrl(selectedSourceMeta.key, e.target.value)}
                placeholder={selectedSourceMeta.placeholder}
                aria-label={`Link para ${selectedSourceMeta.title}`}
                className={`w-full bg-white border rounded-xl py-3 pl-4 pr-11 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none transition-all font-medium ${
                  selectedValidation.status === 'valid'
                    ? 'border-blue-300 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
                    : selectedValidation.status === 'invalid'
                    ? 'border-rose-300 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10'
                    : 'border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
                }`}
              />
              {selectedValidation.status === 'valid' && (
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-blue-50 text-blue-600">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              )}
              {selectedValidation.status === 'invalid' && (
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-rose-50 text-rose-600">
                  <AlertCircle className="w-4 h-4" />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={validatingField === selectedSourceMeta.key}
              className="shrink-0 inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold shadow-sm transition-all cursor-pointer"
            >
              {validatingField === selectedSourceMeta.key ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verificando...</span>
                </>
              ) : (
                <span>Confirmar</span>
              )}
            </button>
          </div>

          {/* Feedback de validação / nome do arquivo */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              {localConfig.sheetLabels?.[selectedSourceMeta.key] && (
                <p className="text-[11px] text-sky-700 font-semibold flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 shrink-0 text-sky-600" />
                  <span className="truncate">
                    {selectedSourceMeta.type === 'form' ? 'Formulário vinculado' : 'Planilha vinculada'}:{' '}
                    {localConfig.sheetLabels[selectedSourceMeta.key]}
                  </span>
                </p>
              )}
              {selectedValidation.status === 'valid' && !localConfig.sheetLabels?.[selectedSourceMeta.key] && (
                <p className="text-[11px] text-blue-700 font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-blue-600" />
                  <span>{selectedValidation.message}</span>
                </p>
              )}
              {selectedValidation.status === 'invalid' && (
                <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                  <span>{selectedValidation.message}</span>
                </p>
              )}
              {selectedValidation.status === 'valid' &&
                !localConfig.sheetLabels?.[selectedSourceMeta.key] &&
                googleAuth.canUsePicker &&
                googleAuth.isMinimalScope &&
                String(localConfig[selectedSourceMeta.key] || '').includes('docs.google.com/spreadsheets') && (
                  <p className="text-[11px] text-amber-700 font-medium mt-1">
                    Link colado manualmente: se a planilha for privada, clique em{' '}
                    <strong>Selecionar do Google Drive</strong> para liberar o acesso seguro.
                  </p>
                )}
            </div>

            {localConfig[selectedSourceMeta.key] && (
              <button
                type="button"
                onClick={() => handleClearField(selectedSourceMeta.key)}
                className="text-xs font-bold text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
              >
                Remover link
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  ) : null;

  return (
    <section
      aria-label="Conexão de arquivos do período"
      className="max-w-6xl mx-auto pt-1 sm:pt-3 pb-8 space-y-5 animate-fade-in-up"
    >
      {/* Barra Superior de Contexto, Progresso e Google Drive */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="h-1 w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-400" />

        <div className="p-4 sm:px-6 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            {hasActiveDashboard && onReturnToDashboard ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedField(null);
                  onReturnToDashboard();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-600 hover:text-blue-700 bg-slate-50 hover:bg-blue-50 border border-slate-200/90 hover:border-blue-200 transition-colors cursor-pointer shrink-0"
                title="Voltar ao painel sem alterar os dados atuais"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Voltar ao Painel</span>
              </button>
            ) : (
              onBackToLogin && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedField(null);
                    onBackToLogin();
                  }}
                  className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 border border-slate-200/80 transition-colors cursor-pointer shrink-0"
                  title="Voltar para a tela inicial"
                  aria-label="Voltar para a tela inicial"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )
            )}
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
                  {isDriveAuthLocked
                    ? 'Acesso protegido pelo Google Drive'
                    : hasActiveDashboard
                    ? 'Arquivos ativos do período'
                    : 'Conecte os arquivos do período'}
                </h2>
                {isDriveAuthLocked ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-sky-50 text-sky-800 border-sky-200">
                    <Lock className="w-3 h-3 text-sky-600" />
                    Drive desconectado
                  </span>
                ) : (
                  <>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        isCoreReady
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isCoreReady ? 'bg-blue-600' : 'bg-amber-500'
                        }`}
                      />
                      {isCoreReady ? (hasActiveDashboard ? 'Base ativa' : 'Base pronta') : 'Base obrigatória pendente'}
                    </span>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                      {validCoreCount}/{totalCoreCount} {hasActiveDashboard ? 'ativos' : 'conectados'}
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                {isDriveAuthLocked
                  ? 'Os arquivos e dados do painel permanecem ocultos enquanto o Google Drive estiver desconectado.'
                  : hasActiveDashboard
                  ? 'Visualize as planilhas e formulários ativos neste período, adicione novos arquivos nos cards + ou selecione vários de uma vez.'
                  : <>Selecione todos os arquivos de uma vez no Drive ou clique nos cards com <strong>+</strong> abaixo.</>}
              </p>
            </div>
          </div>

          {/* Ação Compacta do Google Drive (Planilhas Privadas + Seleção Múltipla) */}
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {googleAuth.isConnected ? (
              <>
                {googleAuth.canUsePicker && !isDriveAuthLocked && (
                  <button
                    type="button"
                    onClick={handlePickMultipleFromDrive}
                    disabled={isPickingBatch || Boolean(pickingField)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60 shadow-sm shadow-blue-600/20 transition-all cursor-pointer"
                    title="Selecionar várias planilhas e formulários de uma só vez no Google Drive"
                  >
                    {isPickingBatch ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FolderOpen className="w-3.5 h-3.5" />
                    )}
                    <span>{isPickingBatch ? 'Identificando arquivos...' : 'Selecionar Arquivos do Drive'}</span>
                  </button>
                )}

                {!hideConnectedAuthInBar && (
                  <div className="inline-flex items-center gap-2 bg-sky-50 border border-sky-200 rounded-xl px-3 py-1.5">
                    <span className="w-2 h-2 rounded-full bg-sky-500 shrink-0" />
                    <span className="text-xs font-bold text-sky-900 max-w-[200px] truncate">
                      {googleAuth.email || 'Google Drive conectado'}
                    </span>
                    <button
                      type="button"
                      onClick={() => (onGoogleSignOut ? onGoogleSignOut() : signOutGoogle())}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-rose-600 bg-white hover:bg-rose-50 px-2 py-0.5 rounded-lg border border-slate-200 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3 h-3" />
                      Sair
                    </button>
                  </div>
                )}

                {hideConnectedAuthInBar && !googleAuth.canUsePicker && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50/80 border border-sky-200/80 text-xs font-bold text-sky-800">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                    <span>Google Drive pronto</span>
                  </span>
                )}
              </>
            ) : googleAuth.hasClientId ? (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isConnectingGoogle}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 shadow-sm shadow-blue-600/20 transition-all cursor-pointer"
              >
                {isConnectingGoogle ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                <span>{isConnectingGoogle ? 'Conectando...' : 'Conectar Google Drive'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowOAuthSetup((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Configurar Google Drive</span>
              </button>
            )}
          </div>
        </div>

        {/* Configuração opcional de Client ID / API Key (quando não configurados via env) */}
        {!googleAuth.isConnected && showOAuthSetup && (!googleAuth.hasEnvClientId || !googleAuth.hasEnvApiKey) && (
          <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-100 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-600 font-medium">
                Informe o <strong>OAuth 2.0 Client ID</strong> e a <strong>Picker API Key</strong> para acessar planilhas privadas do Google Drive:
              </p>
              {googleAuth.hasClientId && !googleAuth.hasEnvApiKey && (
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    disabled={!googleAuth.hasApiKey}
                    onClick={() => setGoogleScopeMode('drive.file')}
                    className={`px-2 py-0.5 rounded-lg font-bold border ${
                      !googleAuth.hasApiKey
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : googleAuth.scopeMode === 'drive.file'
                        ? 'bg-sky-100 text-sky-800 border-sky-300'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    drive.file + Picker
                  </button>
                  <button
                    type="button"
                    onClick={() => setGoogleScopeMode('drive.readonly')}
                    className={`px-2 py-0.5 rounded-lg font-bold border cursor-pointer ${
                      googleAuth.scopeMode === 'drive.readonly'
                        ? 'bg-amber-100 text-amber-800 border-amber-300'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    drive.readonly
                  </button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {!googleAuth.hasEnvClientId && (
                <input
                  type="text"
                  value={clientIdInput}
                  onChange={(e) => setClientIdInput(e.target.value)}
                  placeholder="Client ID: 1234567890-abc.apps.googleusercontent.com"
                  className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />
              )}
              {!googleAuth.hasEnvApiKey && (
                <input
                  type="text"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="Google Picker API Key (opcional para drive.file)"
                  className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowOAuthSetup(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200/70 transition-colors cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={handleSaveOAuthCredentials}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-900 text-white transition-colors cursor-pointer"
              >
                Salvar Credenciais
              </button>
            </div>
          </div>
        )}

        {googleError && (
          <div className="px-4 sm:px-6 py-2.5 bg-rose-50 border-t border-rose-100 text-xs text-rose-700 font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{googleError}</span>
          </div>
        )}

        {/* Faixa de Períodos / Ambientes Isolados */}
        <div className="px-4 sm:px-6 py-2.5 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between gap-3 overflow-x-auto">
          <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 shrink-0">
            Período:
          </span>
          <div className="flex items-center gap-1.5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
            {Object.keys(profiles || {}).map((nome) => {
              const isActive = activeProfile === nome;
              return (
                <div key={nome} className="flex items-center shrink-0">
                  <button
                    type="button"
                    onClick={() => handleTabChange(nome)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                      isActive
                        ? 'bg-white text-blue-700 shadow-xs border border-slate-200 font-black'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                    }`}
                  >
                    <span>{nome}</span>
                    {renameProfile && (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPromptModal({ type: 'rename', targetName: nome, initialValue: nome });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            setPromptModal({ type: 'rename', targetName: nome, initialValue: nome });
                          }
                        }}
                        className="opacity-50 hover:opacity-100 p-0.5 hover:text-blue-600 hover:bg-blue-50 rounded transition-all cursor-pointer"
                        title={`Renomear período "${nome}"`}
                      >
                        <Pencil className="w-3 h-3" />
                      </span>
                    )}
                    {Object.keys(profiles || {}).length > 1 && deleteProfile && (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => handleDeleteProfile(nome, e)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleDeleteProfile(nome, e);
                          }
                        }}
                        className="opacity-50 hover:opacity-100 p-0.5 hover:text-rose-600 hover:bg-rose-50 rounded transition-all cursor-pointer"
                        title={`Excluir período "${nome}"`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => setPromptModal({ type: 'create', initialValue: '' })}
              className="px-2.5 py-1 rounded-xl text-xs font-bold text-blue-600 hover:text-blue-700 hover:bg-white border border-transparent hover:border-slate-200 transition-all flex items-center gap-1 shrink-0 cursor-pointer"
              title="Criar novo período"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo Período</span>
            </button>
          </div>
        </div>
      </div>

      {/* GRADE PRINCIPAL DE CARDS COM "+" NO TOPO DA TELA (ou aviso de bloqueio quando Drive desconectado) */}
      {isDriveAuthLocked ? (
        <div className="bg-white rounded-3xl border-2 border-dashed border-sky-200 p-8 sm:p-10 text-center space-y-4 shadow-xs animate-fade-in-up">
          <div className="w-14 h-14 rounded-2xl bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-1.5 max-w-lg mx-auto">
            <h3 className="text-lg font-black text-slate-900">
              Google Drive desconectado
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Para proteger as informações escolares, as planilhas vinculadas e os dados dos estudantes ficam ocultos até que você conecte novamente sua conta Google.
            </p>
          </div>
          <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-3">
            {googleAuth.hasClientId ? (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isConnectingGoogle}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60 shadow-md shadow-blue-600/20 transition-all cursor-pointer"
              >
                {isConnectingGoogle ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Lock className="w-4 h-4" />
                )}
                <span>{isConnectingGoogle ? 'Conectando...' : 'Conectar Google Drive'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowOAuthSetup(true)}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-md transition-all cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>Configurar Google Drive</span>
              </button>
            )}

            {onClearDriveLockAndLinks && (
              <button
                type="button"
                onClick={() => {
                  setSelectedField(null);
                  onClearDriveLockAndLinks();
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl text-xs font-bold text-slate-600 hover:text-blue-700 bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 transition-colors cursor-pointer"
              >
                <span>Começar com novos arquivos</span>
              </button>
            )}
          </div>
        </div>
      ) : (
      <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {visibleCoreSources.map((source) => (
          <FileSourceCard
            key={source.key}
            source={source}
            value={localConfig[source.key] || ''}
            fileName={localConfig.sheetLabels?.[source.key] || ''}
            validation={validations[source.key]}
            isSelected={selectedField === source.key}
            isUnifiedBadge={source.key === 'studentsUrl' && isUnifiedSheet}
            canUseDrivePicker={Boolean(source.pickerLabel && googleAuth.isConnected && googleAuth.canUsePicker)}
            isPickingDrive={pickingField === source.key}
            isValidating={validatingField === source.key}
            verifiedInfo={verifiedDocs[source.key] || null}
            onPickDrive={() =>
              handlePickFromDrive(source.key, source.pickerLabel, source.type)
            }
            onSelect={() =>
              setSelectedField((prev) => (prev === source.key ? null : source.key))
            }
            onClear={() => handleClearField(source.key)}
          />
        ))}
      </div>

      {/* Resumo breve da identificação automática em lote */}
      {batchSummary && (
        <div className="rounded-2xl bg-blue-50/80 border border-blue-200 px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-semibold text-blue-900 animate-fade-in-up">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
            <span>{batchSummary}</span>
          </div>
          <button
            type="button"
            onClick={() => setBatchSummary('')}
            className="p-1 text-blue-500 hover:text-blue-800 rounded-lg transition-colors cursor-pointer"
            aria-label="Fechar resumo da seleção"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Revisão manual apenas se algum arquivo selecionado em lote não foi identificado ou duplicou */}
      {unmatchedFiles.length > 0 && (
        <div
          role="region"
          aria-label="Atribuir arquivos não identificados"
          className="bg-white rounded-2xl border border-amber-200 shadow-xs p-4 space-y-3 animate-fade-in-up"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                {unmatchedFiles.length === 1
                  ? '1 arquivo precisa de confirmação manual do card:'
                  : `${unmatchedFiles.length} arquivos precisam de confirmação manual do card:`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setUnmatchedFiles([])}
              className="text-[11px] font-bold text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              Ignorar todos
            </button>
          </div>
          <div className="space-y-2">
            {unmatchedFiles.map((item, idx) => (
              <div
                key={`${item.file.id || item.file.url}-${idx}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800 truncate">
                    {item.file.name || item.file.url}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {item.reason === 'duplicate'
                      ? 'Outro arquivo do mesmo tipo já foi alocado nesta seleção.'
                      : 'Nome genérico não reconhecido automaticamente.'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    aria-label={`Escolher card para ${item.file.name || 'arquivo'}`}
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        handleAssignUnmatchedFile(idx, e.target.value);
                      }
                    }}
                    className="bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer"
                  >
                    <option value="" disabled>
                      Escolher card...
                    </option>
                    {ALL_SHEET_SOURCES.filter(
                      (src) => !item.duplicateOfField || src.key === item.duplicateOfField
                    ).map((src) => (
                      <option key={src.key} value={src.key}>
                        {src.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleDismissUnmatchedFile(idx)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                    aria-label={`Ignorar ${item.file.name || 'arquivo'}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Aviso de planilha unificada (quando detectada automaticamente) */}
      {isUnifiedSheet && (
        <div className="rounded-2xl bg-sky-50/80 border border-sky-200 px-4 py-2.5 flex items-center gap-2.5 text-xs font-semibold text-sky-900 animate-fade-in-up">
          <Sparkles className="w-4 h-4 text-sky-600 shrink-0" />
          <span>
            Planilha unificada detectada em Acompanhamento Tutoria: turmas, tutores e anotações já estão integrados em um único arquivo.
          </span>
        </div>
      )}

      {/* PAINEL INLINE FOCADO DOS CARDS PRINCIPAIS (abre abaixo da grade principal) */}
      {isCoreSelected && inlineEditorPanel}

      {/* SEÇÃO EXPANSÍVEL: PLANILHAS COMPLEMENTARES E ATALHOS (+) */}
      <div className="bg-white/80 rounded-2xl border border-slate-200/80 overflow-hidden">
        <button
          type="button"
          onClick={() => {
            setShowExtras((prev) => {
              const next = !prev;
              if (!next && isExtraSelected) setSelectedField(null);
              return next;
            });
          }}
          aria-expanded={showExtras}
          className="w-full px-5 py-3 flex items-center justify-between text-left hover:bg-slate-50/90 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center">
              <Plus className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs sm:text-sm font-bold text-slate-700">
              Planilhas complementares e atalhos rápidos
            </span>
            <span className="text-[11px] text-slate-400 hidden sm:inline">
              (Descritores, Itinerário Digital e Links Rápidos)
            </span>
            {extrasConfiguredCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-100 text-indigo-700">
                {extrasConfiguredCount} {extrasConfiguredCount === 1 ? 'ativo' : 'ativos'}
              </span>
            )}
          </div>
          {showExtras ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        {showExtras && (
          <div className="p-4 pt-1 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-3 animate-fade-in-up">
            {EXTRA_SHEET_SOURCES.map((source) => (
              <FileSourceCard
                key={source.key}
                source={source}
                compact
                value={localConfig[source.key] || ''}
                fileName={localConfig.sheetLabels?.[source.key] || ''}
                validation={validations[source.key]}
                isSelected={selectedField === source.key}
                isValidating={validatingField === source.key}
                verifiedInfo={verifiedDocs[source.key] || null}
                onSelect={() =>
                  setSelectedField((prev) => (prev === source.key ? null : source.key))
                }
                onClear={() => handleClearField(source.key)}
              />
            ))}
            <FileSourceCard
              source={CUSTOM_LINKS_SOURCE}
              compact
              customCount={(localConfig.customLinks || []).length}
              isSelected={selectedField === 'customLinks'}
              onSelect={() =>
                setSelectedField((prev) => (prev === 'customLinks' ? null : 'customLinks'))
              }
            />
          </div>
        )}
      </div>

      {/* PAINEL INLINE FOCADO DOS CARDS COMPLEMENTARES (abre abaixo dos cards adicionais) */}
      {showExtras && isExtraSelected && inlineEditorPanel}
      </>
      )}

      {/* BARRA DE AÇÃO FINAL (Sincronizar e Abrir Painel) */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-4 sm:px-6 sm:py-4 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 text-xs text-slate-600">
          {onToggleSharedComputerMode && (
            <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-600 hover:text-slate-800">
              <MonitorOff
                className={`w-4 h-4 ${sharedComputerMode ? 'text-amber-600' : 'text-slate-400'}`}
              />
              <span>Computador compartilhado</span>
              <button
                type="button"
                role="switch"
                aria-checked={sharedComputerMode}
                aria-label="Modo Computador Compartilhado"
                onClick={() => onToggleSharedComputerMode(!sharedComputerMode)}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  sharedComputerMode ? 'bg-amber-500' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                    sharedComputerMode ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </label>
          )}

          <button
            type="button"
            onClick={() => setShowPolicyModal(true)}
            className="inline-flex items-center gap-1.5 text-slate-500 hover:text-blue-600 font-semibold transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <span>Privacidade e LGPD</span>
          </button>

          {onRevokeConsent && (
            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    'Deseja realmente revogar o consentimento e limpar as configurações locais salvas neste navegador?'
                  )
                ) {
                  onRevokeConsent();
                }
              }}
              className="inline-flex items-center gap-1.5 text-slate-400 hover:text-rose-600 font-semibold transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpar dados locais</span>
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
          {isDriveAuthLocked ? (
            <span className="text-[11px] font-semibold text-sky-700 text-center sm:text-right">
              Conecte o <strong>Google Drive</strong> para abrir o painel
            </span>
          ) : !isCoreReady ? (
            <span className="text-[11px] font-semibold text-amber-700 text-center sm:text-right">
              Adicione <strong>Acompanhamento Tutoria</strong> para continuar
            </span>
          ) : null}
          <button
            type="button"
            onClick={handleLaunchDashboard}
            disabled={!isCoreReady || isLoading || isDriveAuthLocked || Boolean(validatingField) || isPickingBatch}
            className="w-full sm:w-auto min-w-[230px] bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 disabled:bg-none disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white py-3.5 px-7 rounded-2xl font-bold text-sm shadow-md shadow-blue-600/20 hover:shadow-lg flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Sincronizando turmas...</span>
              </>
            ) : (
              <>
                <span>{hasActiveDashboard ? 'Atualizar Painel' : 'Abrir Painel'}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Modais auxiliares */}
      <InvalidDocumentModal
        isOpen={invalidDocItems.length > 0}
        items={invalidDocItems}
        isSetupOpen={true}
        onClose={() => setInvalidDocItems([])}
        onMoveToCard={handleMoveInvalidItemToCard}
      />

      <PrivacyPolicyModal
        isOpen={showPolicyModal}
        onClose={() => setShowPolicyModal(false)}
      />

      {promptModal && (
        <PromptModal
          isOpen={Boolean(promptModal)}
          title={promptModal.type === 'create' ? 'Novo Período' : 'Renomear Período'}
          label="Nome do Período"
          initialValue={promptModal.initialValue || ''}
          placeholder="Ex: Ensino Médio"
          validator={(val) => {
            if (
              profiles &&
              profiles[val] &&
              (promptModal.type === 'create' || val !== promptModal.targetName)
            ) {
              return `Já existe um período com o nome "${val}".`;
            }
            return null;
          }}
          onConfirm={(trimmed) => {
            if (promptModal.type === 'create') {
              if (saveProfile) saveProfile(activeProfile, localConfig);
              if (changeProfile) changeProfile(trimmed);
            } else if (promptModal.type === 'rename') {
              if (saveProfile) saveProfile(activeProfile, localConfig);
              if (renameProfile) renameProfile(promptModal.targetName, trimmed);
            }
          }}
          onClose={() => setPromptModal(null)}
        />
      )}
    </section>
  );
};

export default OnboardingLoginView;
