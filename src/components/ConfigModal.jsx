// ─────────────────────────────────────────────────────────────
// components/ConfigModal.jsx — Centro de Controle 360° do Sistema
// ─────────────────────────────────────────────────────────────
import React, { useState, useEffect } from 'react';
import { X, Settings, BookMarked, Loader2, Plus, CheckCircle2, AlertCircle, ShieldCheck, Trash2, Pencil, Lock, LogOut, FolderOpen, MonitorOff, Search } from 'lucide-react';
import PrivacyPolicyModal from './PrivacyPolicyModal';
import PromptModal from './PromptModal';
import { isUnifiedStudentsUrl, inspectStudentsSpreadsheetFormat } from '../services/api';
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

// Função de validação inteligente de links em tempo real
const validateUrl = (url, type = 'sheet') => {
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
    if (str.includes('drive.google.com/drive/folders') || (str.includes('drive.google.com/drive/u/') && str.includes('/folders/'))) {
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

const ConfigModal = ({
  activeProfile,
  profiles,
  changeProfile,
  saveProfile,
  deleteProfile,
  renameProfile,
  onOpenLinksModal,
  onClose,
  onLoad,
  isLoading,
  onRevokeConsent,
  sharedComputerMode = false,
  onToggleSharedComputerMode,
}) => {
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [promptModal, setPromptModal] = useState(null);
  const [unifiedStatusByUrl, setUnifiedStatusByUrl] = useState({});
  const [googleAuth, setGoogleAuth] = useState(() => getGoogleAuthState());
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [pickingField, setPickingField] = useState(null);
  const [driveSearchQuery, setDriveSearchQuery] = useState('');
  const [googleError, setGoogleError] = useState('');
  const [showClientIdSetup, setShowClientIdSetup] = useState(false);
  const [clientIdInput, setClientIdInput] = useState(() => getGoogleAuthState().clientId || '');
  const [apiKeyInput, setApiKeyInput] = useState(() => getGoogleAuthState().apiKey || '');
  // Local state para editar as urls da aba atual antes de salvar
  const [localConfig, setLocalConfig] = useState(profiles[activeProfile] || { studentsUrl: '', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '', disciplinaUrl: '', itinerarioUrl: '', customLinks: [] });

  useEffect(() => {
    return subscribeGoogleAuth((nextState) => {
      setGoogleAuth(nextState);
      if (nextState.isConnected) {
        setUnifiedStatusByUrl({});
      }
    });
  }, []);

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

  const handleSaveClientId = () => {
    setCustomGoogleClientId(clientIdInput);
    setCustomGoogleApiKey(apiKeyInput);
    setGoogleError('');
    if (clientIdInput.trim()) {
      setShowClientIdSetup(false);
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

  const handlePickFromDrive = async (fieldKey, label) => {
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
      const effectiveQuery = driveSearchQuery.trim() || (fieldLooksLikeSearchName ? currentVal : '');

      const picked = await openGoogleDrivePicker({
        title: `Selecionar ${label} (Compartilhados comigo)`,
        query: effectiveQuery,
      });
      if (picked?.url) {
        setLocalConfig((prev) => ({
          ...prev,
          [fieldKey]: picked.url,
          ...(picked.name
            ? { sheetLabels: { ...(prev.sheetLabels || {}), [fieldKey]: picked.name } }
            : {}),
        }));
      }
    } catch (err) {
      setGoogleError(err?.message || 'Não foi possível selecionar a planilha no Google Drive.');
    } finally {
      setPickingField(null);
    }
  };

  const renderDrivePickerButton = (fieldKey, label) => {
    if (!googleAuth.canUsePicker) return null;
    const isPicking = pickingField === fieldKey;
    return (
      <button
        type="button"
        onClick={() => handlePickFromDrive(fieldKey, label)}
        disabled={isPicking}
        className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/90 hover:border-emerald-300 shadow-2xs transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap"
        title={`Abrir Google Drive para escolher ${label} desta escola`}
      >
        {isPicking ? <Loader2 className="w-4 h-4 animate-spin text-emerald-700" /> : <FolderOpen className="w-4 h-4 text-emerald-700" />}
        <span>{isPicking ? 'Abrindo Drive...' : 'Selecionar do Drive'}</span>
      </button>
    );
  };

  const renderSheetFileHint = (fieldKey, validationStatus) => {
    const fileName = localConfig.sheetLabels?.[fieldKey];
    if (fileName) {
      return (
        <p className="text-[11px] text-emerald-700 mt-1.5 font-semibold flex items-center gap-1.5 animate-in fade-in">
          <FolderOpen className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
          <span className="truncate">Planilha vinculada: {fileName}</span>
        </p>
      );
    }
    if (
      validationStatus === 'valid' &&
      googleAuth.canUsePicker &&
      googleAuth.isMinimalScope &&
      String(localConfig[fieldKey] || '').includes('docs.google.com/spreadsheets')
    ) {
      return (
        <p className="text-[11px] text-amber-700 mt-1.5 font-medium">
          Link colado manualmente: se a planilha for privada, clique em <strong>Selecionar do Drive</strong> ao lado (aba <em>Compartilhados</em> ou <em>Recentes</em>) para liberar o acesso.
        </p>
      );
    }
    return null;
  };

  // Quando o profile selecionado via props muda, atualiza o localConfig imediatamente
  useEffect(() => {
    setLocalConfig(profiles[activeProfile] || { studentsUrl: '', notesUrl: '', provaUrl: '', conceitoUrl: '', formLink: '', disciplinaUrl: '', itinerarioUrl: '', customLinks: [] });
  }, [activeProfile, profiles]);

  // Validações em tempo real de cada campo
  const valStudents = validateUrl(localConfig.studentsUrl, 'sheet');
  const valNotes = validateUrl(localConfig.notesUrl, 'sheet');
  const valProva = validateUrl(localConfig.provaUrl, 'sheet');
  const valConceito = validateUrl(localConfig.conceitoUrl, 'sheet');
  const valForm = validateUrl(localConfig.formLink, 'form');

  const trimmedStudentsUrl = (localConfig.studentsUrl || '').trim();
  const isUnifiedSheet = Boolean(
    trimmedStudentsUrl &&
    (unifiedStatusByUrl[trimmedStudentsUrl] ?? isUnifiedStudentsUrl(trimmedStudentsUrl))
  );

  // Detecta automaticamente se o link de Tutoria usa o novo formato unificado (Turmas + Anotações)
  useEffect(() => {
    if (valStudents.status !== 'valid') return;
    if (!trimmedStudentsUrl.includes('docs.google.com/spreadsheets')) return;
    if (isUnifiedStudentsUrl(trimmedStudentsUrl) || Object.prototype.hasOwnProperty.call(unifiedStatusByUrl, trimmedStudentsUrl)) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      const detected = await inspectStudentsSpreadsheetFormat(trimmedStudentsUrl);
      if (!cancelled) {
        setUnifiedStatusByUrl(prev => ({ ...prev, [trimmedStudentsUrl]: detected }));
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmedStudentsUrl, valStudents.status, unifiedStatusByUrl]);

  const handleTabChange = (nome) => {
    if (nome === activeProfile) return;
    if (saveProfile) {
      saveProfile(activeProfile, localConfig);
    }
    changeProfile(nome);
  };

  const handleCreateProfile = () => {
    setPromptModal({ type: 'create', initialValue: '' });
  };

  const handleRenameProfile = (nome, e) => {
    e.stopPropagation();
    setPromptModal({ type: 'rename', targetName: nome, initialValue: nome });
  };

  const handleDeleteProfile = (nome, e) => {
    e.stopPropagation();
    if (Object.keys(profiles).length <= 1) {
      alert('É necessário manter pelo menos um período no sistema.');
      return;
    }
    if (window.confirm(`Deseja excluir o período "${nome}" e todas as suas configurações isoladas?`)) {
      if (deleteProfile) {
        deleteProfile(nome);
      }
    }
  };

  const handleSave = () => {
    const configToSave = isUnifiedSheet
      ? { ...localConfig, notesUrl: '' }
      : localConfig;
    saveProfile(activeProfile, configToSave);
    onLoad(configToSave);
    onClose();
  };

  const activeSourceChecks = isUnifiedSheet
    ? [valStudents, valProva, valConceito, valForm]
    : [valStudents, valNotes, valProva, valConceito, valForm];
  const validSourcesCount = activeSourceChecks.filter(v => v.status === 'valid').length;
  const totalSourcesCount = activeSourceChecks.length;
  const isCoreConnected = valStudents.status === 'valid';

  return (
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-md z-[100] flex items-center justify-center p-3 sm:p-6 transition-all duration-300">
      <div className="bg-white rounded-3xl max-w-3xl w-full shadow-[0_25px_70px_rgba(0,0,0,0.25)] border border-slate-100 relative max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Barra superior de acento com gradiente de alta precisão */}
        <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-400 shrink-0" />

        {/* --- Cabeçalho do Centro de Controle --- */}
        <div className="p-6 pb-4 sm:px-8 sm:pt-6 sm:pb-5 border-b border-slate-100 flex items-start justify-between shrink-0 bg-gradient-to-b from-slate-50/70 to-transparent">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/25 shrink-0">
              <Settings className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900">
                  Configuração 360º
                </h3>
              </div>
              <p className="text-xs font-medium text-slate-500 mt-0.5">
                Painel unificado de fontes de dados, integrações e sincronização analítica
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Telemetria de conexão e verificação em tempo real */}
            <div className="hidden sm:flex items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                isCoreConnected 
                  ? 'bg-blue-50 text-blue-700 border-blue-200/80' 
                  : 'bg-amber-50 text-amber-700 border-amber-200/80'
              }`}>
                <span className={`w-2 h-2 rounded-full ${isCoreConnected ? 'bg-blue-500 animate-pulse' : 'bg-amber-500'}`} />
                {isCoreConnected ? 'Base Operacional' : 'Base Pendente'}
              </span>
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
                {validSourcesCount}/{totalSourcesCount} Links OK
              </span>
            </div>

            <button 
              onClick={onClose} 
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors"
              aria-label="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* --- Dock de Perfis / Workspaces Isolados --- */}
        <div className="px-6 sm:px-8 py-3 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0 overflow-x-auto">
          <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-slate-400 shrink-0">
            <span>Ambientes / Períodos:</span>
          </div>

          <div className="flex items-center bg-slate-200/60 p-1 rounded-2xl gap-1.5 overflow-x-auto border border-slate-300/40" style={{ scrollbarWidth: 'none' }}>
            {Object.keys(profiles).map(nome => (
              <div key={nome} className="flex items-center group relative">
                <button
                  key={nome}
                  onClick={() => handleTabChange(nome)}
                  className={`px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all duration-150 flex items-center gap-1.5 ${
                    activeProfile === nome 
                      ? 'bg-white text-blue-700 shadow-sm border border-slate-200/70 font-black' 
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <span>{nome}</span>
                  {renameProfile && (
                    <span
                      onClick={(e) => handleRenameProfile(nome, e)}
                      className="opacity-50 hover:opacity-100 p-0.5 hover:text-blue-600 hover:bg-blue-50 rounded transition-all ml-0.5 cursor-pointer"
                      title={`Renomear período "${nome}"`}
                      role="button"
                      tabIndex={0}
                    >
                      <Pencil className="w-3 h-3" />
                    </span>
                  )}
                  {Object.keys(profiles).length > 1 && (
                    <span
                      onClick={(e) => handleDeleteProfile(nome, e)}
                      className="opacity-50 hover:opacity-100 p-0.5 hover:text-rose-600 hover:bg-rose-50 rounded transition-all ml-0.5 cursor-pointer"
                      title={`Excluir período "${nome}"`}
                      role="button"
                      tabIndex={0}
                    >
                      <Trash2 className="w-3 h-3" />
                    </span>
                  )}
                </button>
              </div>
            ))}
            <button
              onClick={handleCreateProfile}
              className="px-2.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all text-slate-400 hover:text-blue-600 hover:bg-white border border-transparent hover:border-slate-200/60 flex items-center justify-center gap-1"
              title="Novo Perfil"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* --- Lista de Fontes de Dados (1 Card por Linha) --- */}
        <div className="px-6 sm:px-8 py-6 overflow-y-auto flex-1 space-y-5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-slate-200 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-slate-300">

          {/* Acesso Seguro a Planilhas Privadas (Google OAuth 2.0) */}
          <div className={`rounded-2xl border p-4 transition-all ${
            googleAuth.isConnected
              ? 'border-emerald-200 bg-emerald-50/40'
              : 'border-slate-200/90 bg-slate-50/60'
          }`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                  googleAuth.isConnected
                    ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}>
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-black text-slate-800 uppercase tracking-wider">
                      Acesso a Planilhas Privadas (Google)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {googleAuth.isConnected
                      ? googleAuth.isMinimalScope
                        ? `Conectado${googleAuth.email ? ` como ${googleAuth.email}` : ''} em modo mínimo LGPD (drive.file). Use "Selecionar do Drive" nos campos abaixo para autorizar apenas as planilhas escolhidas.`
                        : `Conectado${googleAuth.email ? ` como ${googleAuth.email}` : ''} (somente leitura). Planilhas privadas do seu Drive serão carregadas sem torná-las públicas.`
                      : 'Conecte sua conta Google para carregar planilhas privadas sem torná-las públicas (padrão recomendado pela LGPD — Art. 6º, III e Art. 46).'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {googleAuth.isConnected ? (
                  <button
                    type="button"
                    onClick={() => signOutGoogle()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-600 hover:text-rose-600 bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 transition-all cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Desconectar
                  </button>
                ) : googleAuth.hasClientId ? (
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={isConnectingGoogle}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 shadow-sm transition-all cursor-pointer"
                  >
                    {isConnectingGoogle ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                    {isConnectingGoogle ? 'Conectando...' : 'Conectar com Google'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowClientIdSetup(v => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 transition-all cursor-pointer"
                  >
                    Configurar Google OAuth
                  </button>
                )}
              </div>
            </div>

            {!googleAuth.isConnected && googleAuth.hasClientId && !googleAuth.hasEnvApiKey && (
              <div className="mt-3 pt-2.5 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] text-slate-600">
                  <span className="font-bold text-slate-700">Escopo de acesso:</span>
                  <button
                    type="button"
                    disabled={!googleAuth.hasApiKey}
                    onClick={() => setGoogleScopeMode('drive.file')}
                    title={
                      googleAuth.hasApiKey
                        ? 'Acesso mínimo LGPD: autoriza apenas planilhas escolhidas via Google Picker'
                        : 'Configure uma Google Picker API Key abaixo para ativar o modo mínimo (drive.file)'
                    }
                    className={`px-2.5 py-1 rounded-lg font-bold transition-colors ${
                      !googleAuth.hasApiKey
                        ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                        : googleAuth.scopeMode === 'drive.file'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 cursor-pointer'
                          : 'bg-white text-slate-500 border border-slate-200 hover:bg-slate-100 cursor-pointer'
                    }`}
                  >
                    Mínimo LGPD (drive.file + Picker){!googleAuth.hasApiKey ? ' • requer API Key' : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGoogleScopeMode('drive.readonly')}
                    className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                      googleAuth.scopeMode === 'drive.readonly'
                        ? 'bg-amber-100 text-amber-800 border border-amber-300'
                        : 'bg-white text-slate-500 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Leitura por link (legado)
                  </button>
                </div>
                {!googleAuth.hasEnvApiKey && (
                  <button
                    type="button"
                    onClick={() => setShowClientIdSetup((v) => !v)}
                    className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    {showClientIdSetup ? 'Ocultar chaves Google' : 'Configurar Picker API Key'}
                  </button>
                )}
              </div>
            )}

            {!googleAuth.isConnected && showClientIdSetup && (!googleAuth.hasEnvClientId || !googleAuth.hasEnvApiKey) && (
              <div className="mt-3 pt-3 border-t border-slate-200/80 space-y-2.5">
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Configure seu <strong>OAuth 2.0 Client ID (Web)</strong> e a <strong>Google Picker API Key</strong> (ou defina <code className="px-1 py-0.5 rounded bg-slate-200/70 text-[10px]">VITE_GOOGLE_CLIENT_ID</code> e <code className="px-1 py-0.5 rounded bg-slate-200/70 text-[10px]">VITE_GOOGLE_API_KEY</code> na Vercel com Drive API e Picker API ativas):
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {!googleAuth.hasEnvClientId && (
                    <input
                      type="text"
                      value={clientIdInput}
                      onChange={e => setClientIdInput(e.target.value)}
                      placeholder="Client ID: 1234567890-abc.apps.googleusercontent.com"
                      className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                    />
                  )}
                  {!googleAuth.hasEnvApiKey && (
                    <input
                      type="text"
                      value={apiKeyInput}
                      onChange={e => setApiKeyInput(e.target.value)}
                      placeholder="Google Picker API Key (opcional para drive.file)"
                      className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                    />
                  )}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveClientId}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-900 text-white transition-all cursor-pointer shrink-0"
                  >
                    Salvar Credenciais Google
                  </button>
                </div>
              </div>
            )}

            {googleAuth.canUsePicker && (
              <div className="mt-3 pt-3 border-t border-emerald-200/70 space-y-1.5">
                <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-emerald-700" />
                  Busca rápida em &quot;Compartilhados comigo&quot; (pasta ou arquivo da escola)
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={driveSearchQuery}
                    onChange={(e) => setDriveSearchQuery(e.target.value)}
                    placeholder="Digite o nome da pasta ou planilha compartilhada (ex: E.E. Modelo, Mapão 2026)..."
                    className="w-full bg-white border border-emerald-200 rounded-xl py-2 pl-9 pr-9 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 font-medium"
                  />
                  {driveSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setDriveSearchQuery('')}
                      aria-label="Limpar busca do Drive"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-[10.5px] text-slate-500">
                  Ao clicar em <strong>Selecionar do Drive</strong> em qualquer campo abaixo, o seletor abrirá direto em <em>Compartilhados comigo</em> já pesquisando esse nome (você também pode buscar direto dentro da janela do Google).
                </p>
              </div>
            )}

            {googleError && (
              <p className="text-[11px] text-rose-600 mt-2 font-medium flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{googleError}</span>
              </p>
            )}

            {!googleAuth.isConnected && Boolean(localConfig.studentsUrl || localConfig.conceitoUrl || localConfig.notesUrl) && (
              <div className="mt-3 pt-2.5 border-t border-amber-200/70 flex items-start gap-2 text-[11px] text-amber-800 bg-amber-50/70 rounded-xl p-2.5">
                <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Recomendação LGPD (Art. 14 e Art. 46):</strong> evite deixar planilhas com dados de estudantes em modo público (<em>"Qualquer pessoa com o link"</em>). Conecte sua conta Google acima para manter as planilhas restritas à equipe escolar.
                </span>
              </div>
            )}
          </div>

          {/* Modo Computador Compartilhado */}
          {onToggleSharedComputerMode && (
            <div className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 transition-all ${
              sharedComputerMode
                ? 'border-amber-200 bg-amber-50/50'
                : 'border-slate-200/80 bg-white'
            }`}>
              <div className="flex items-start gap-2.5">
                <MonitorOff className={`w-4 h-4 shrink-0 mt-0.5 ${sharedComputerMode ? 'text-amber-700' : 'text-slate-500'}`} />
                <div>
                  <p className="text-xs font-bold text-slate-800">Modo Computador Compartilhado</p>
                  <p className="text-[11px] text-slate-500">
                    Salva configurações apenas na aba atual (<code>sessionStorage</code>) e encerra automaticamente após 15 min de inatividade.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={sharedComputerMode}
                onClick={() => onToggleSharedComputerMode(!sharedComputerMode)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  sharedComputerMode ? 'bg-amber-500' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    sharedComputerMode ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          )}

          {/* 1. Tutoria (Base Principal) */}
          <div className={`rounded-2xl border-2 p-5 shadow-sm transition-all bg-gradient-to-b from-blue-50/40 via-white to-white ${
            valStudents.status === 'valid'
              ? 'border-blue-300/80 focus-within:border-blue-500'
              : valStudents.status === 'invalid'
              ? 'border-rose-300 focus-within:border-rose-500'
              : 'border-blue-500/20 focus-within:border-blue-500/50'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-black text-blue-950 uppercase tracking-wider flex items-center gap-2">
                1. Tutoria (Base Obrigatória)
              </label>
              <div className="flex items-center gap-2">
                {valStudents.status === 'valid' && (
                  <span className="text-[10px] font-black text-blue-700 bg-blue-100/90 border border-blue-300 px-2 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1 animate-in fade-in">
                    <CheckCircle2 className="w-3 h-3 text-blue-600" /> OK
                  </span>
                )}
                <span className="text-[10px] font-black text-blue-700 bg-blue-100/80 border border-blue-200 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                  Obrigatória
                </span>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  className={`w-full bg-white border rounded-xl py-3 pl-4 pr-11 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none transition-all shadow-sm font-medium ${
                    valStudents.status === 'valid'
                      ? 'border-blue-300 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
                      : valStudents.status === 'invalid'
                      ? 'border-rose-300 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10'
                      : 'border-blue-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
                  }`}
                  value={localConfig.studentsUrl || ''}
                  onChange={e => updateSheetUrl('studentsUrl', e.target.value)}
                  placeholder="Link (Qualquer Ficheiro Sheets)..."
                />
                {valStudents.status === 'valid' && (
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-blue-50 text-blue-600 animate-in zoom-in-75 duration-150">
                    <CheckCircle2 className="w-4 h-4 text-blue-600" />
                  </div>
                )}
                {valStudents.status === 'invalid' && (
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-rose-50 text-rose-600 animate-in zoom-in-75 duration-150">
                    <AlertCircle className="w-4 h-4 text-rose-600" />
                  </div>
                )}
              </div>
              {renderDrivePickerButton('studentsUrl', 'Planilha de Tutoria')}
            </div>
            {renderSheetFileHint('studentsUrl', valStudents.status)}
            {valStudents.status === 'valid' && (
              <p className={`text-[11px] mt-2 font-medium flex items-center gap-1.5 animate-in fade-in ${isUnifiedSheet ? 'text-emerald-700' : 'text-blue-600'}`}>
                <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${isUnifiedSheet ? 'text-emerald-600' : 'text-blue-500'}`} />
                <span>
                  {isUnifiedSheet
                    ? 'Planilha unificada detectada: turmas, tutores e anotações já integrados neste link.'
                    : valStudents.message}
                </span>
              </p>
            )}
            {valStudents.status === 'invalid' && (
              <p className="text-[11px] text-rose-600 mt-2 font-medium flex items-center gap-1.5 animate-in fade-in">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                <span>{valStudents.message}</span>
              </p>
            )}
          </div>

          {/* 2. Planilha de Anotações (oculta automaticamente quando a planilha de Tutoria já é unificada) */}
          {!isUnifiedSheet && (
          <div className={`rounded-2xl border p-5 shadow-sm transition-all bg-slate-50/50 hover:bg-slate-50/80 ${
            valNotes.status === 'valid'
              ? 'border-blue-300/80 focus-within:border-blue-500'
              : valNotes.status === 'invalid'
              ? 'border-rose-300 focus-within:border-rose-500'
              : 'border-slate-200/90 focus-within:border-slate-300'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
                2. Planilha de Anotações
              </label>
              <div className="flex items-center gap-2">
                {valNotes.status === 'valid' && (
                  <span className="text-[10px] font-black text-blue-700 bg-blue-100/90 border border-blue-300 px-2 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1 animate-in fade-in">
                    <CheckCircle2 className="w-3 h-3 text-blue-600" /> OK
                  </span>
                )}
                <span className="text-[10px] font-bold text-slate-500 bg-slate-200/60 px-2 py-0.5 rounded-full uppercase tracking-wider">
                  Diário
                </span>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  className={`w-full bg-white border rounded-xl py-3 pl-4 pr-11 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none transition-all shadow-sm font-medium ${
                    valNotes.status === 'valid'
                      ? 'border-blue-300 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
                      : valNotes.status === 'invalid'
                      ? 'border-rose-300 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10'
                      : 'border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
                  }`}
                  value={localConfig.notesUrl || ''}
                  onChange={e => updateSheetUrl('notesUrl', e.target.value)}
                  placeholder="Link..."
                />
                {valNotes.status === 'valid' && (
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-blue-50 text-blue-600 animate-in zoom-in-75 duration-150">
                    <CheckCircle2 className="w-4 h-4 text-blue-600" />
                  </div>
                )}
                {valNotes.status === 'invalid' && (
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-rose-50 text-rose-600 animate-in zoom-in-75 duration-150">
                    <AlertCircle className="w-4 h-4 text-rose-600" />
                  </div>
                )}
              </div>
              {renderDrivePickerButton('notesUrl', 'Planilha de Anotações')}
            </div>
            {renderSheetFileHint('notesUrl', valNotes.status)}
            {valNotes.status === 'valid' && (
              <p className="text-[11px] text-blue-600 mt-2 font-medium flex items-center gap-1.5 animate-in fade-in">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-blue-500" />
                <span>{valNotes.message}</span>
              </p>
            )}
            {valNotes.status === 'invalid' && (
              <p className="text-[11px] text-rose-600 mt-2 font-medium flex items-center gap-1.5 animate-in fade-in">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                <span>{valNotes.message}</span>
              </p>
            )}
          </div>
          )}

          {/* Prova Paulista */}
          <div className={`rounded-2xl border p-5 shadow-sm transition-all bg-slate-50/50 hover:bg-slate-50/80 ${
            valProva.status === 'valid'
              ? 'border-blue-300/80 focus-within:border-blue-500'
              : valProva.status === 'invalid'
              ? 'border-rose-300 focus-within:border-rose-500'
              : 'border-slate-200/90 focus-within:border-slate-300'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
                {isUnifiedSheet ? '2' : '3'}. Prova Paulista
              </label>
              <div className="flex items-center gap-2">
                {valProva.status === 'valid' && (
                  <span className="text-[10px] font-black text-blue-700 bg-blue-100/90 border border-blue-300 px-2 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1 animate-in fade-in">
                    <CheckCircle2 className="w-3 h-3 text-blue-600" /> OK
                  </span>
                )}
                <span className="text-[10px] font-bold text-slate-500 bg-slate-200/60 px-2 py-0.5 rounded-full uppercase tracking-wider">
                  Avaliação
                </span>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  className={`w-full bg-white border rounded-xl py-3 pl-4 pr-11 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none transition-all shadow-sm font-medium ${
                    valProva.status === 'valid'
                      ? 'border-blue-300 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
                      : valProva.status === 'invalid'
                      ? 'border-rose-300 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10'
                      : 'border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
                  }`}
                  value={localConfig.provaUrl || ''}
                  onChange={e => updateSheetUrl('provaUrl', e.target.value)}
                  placeholder="Link..."
                />
                {valProva.status === 'valid' && (
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-blue-50 text-blue-600 animate-in zoom-in-75 duration-150">
                    <CheckCircle2 className="w-4 h-4 text-blue-600" />
                  </div>
                )}
                {valProva.status === 'invalid' && (
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-rose-50 text-rose-600 animate-in zoom-in-75 duration-150">
                    <AlertCircle className="w-4 h-4 text-rose-600" />
                  </div>
                )}
              </div>
              {renderDrivePickerButton('provaUrl', 'Planilha Prova Paulista')}
            </div>
            {renderSheetFileHint('provaUrl', valProva.status)}
            {valProva.status === 'valid' && (
              <p className="text-[11px] text-blue-600 mt-2 font-medium flex items-center gap-1.5 animate-in fade-in">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-blue-500" />
                <span>{valProva.message}</span>
              </p>
            )}
            {valProva.status === 'invalid' && (
              <p className="text-[11px] text-rose-600 mt-2 font-medium flex items-center gap-1.5 animate-in fade-in">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                <span>{valProva.message}</span>
              </p>
            )}
          </div>

          {/* Histórico Bimestral */}
          <div className={`rounded-2xl border p-5 shadow-sm transition-all bg-gradient-to-b from-amber-50/30 via-white to-white ${
            valConceito.status === 'valid'
              ? 'border-blue-300/80 focus-within:border-blue-500'
              : valConceito.status === 'invalid'
              ? 'border-rose-300 focus-within:border-rose-500'
              : 'border-amber-200/80 focus-within:border-amber-300'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-black text-amber-900 uppercase tracking-wider">
                {isUnifiedSheet ? '3' : '4'}. Histórico Bimestral
              </label>
              <div className="flex items-center gap-2">
                {valConceito.status === 'valid' && (
                  <span className="text-[10px] font-black text-blue-700 bg-blue-100/90 border border-blue-300 px-2 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1 animate-in fade-in">
                    <CheckCircle2 className="w-3 h-3 text-blue-600" /> OK
                  </span>
                )}
                <span className="bg-amber-100 text-amber-800 text-[10px] font-black px-2.5 py-1 rounded-lg uppercase tracking-wider flex items-center gap-1.5 border border-amber-200/80">
                  <BookMarked className="w-3.5 h-3.5 text-amber-700" /> Mapão da SED
                </span>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  className={`w-full bg-white border rounded-xl py-3 pl-4 pr-11 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none transition-all shadow-sm font-medium ${
                    valConceito.status === 'valid'
                      ? 'border-blue-300 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
                      : valConceito.status === 'invalid'
                      ? 'border-rose-300 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10'
                      : 'border-amber-200 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10'
                  }`}
                  value={localConfig.conceitoUrl || ''}
                  onChange={e => updateSheetUrl('conceitoUrl', e.target.value)}
                  placeholder="Link da Folha de Cálculo com os Mapões..."
                />
                {valConceito.status === 'valid' && (
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-blue-50 text-blue-600 animate-in zoom-in-75 duration-150">
                    <CheckCircle2 className="w-4 h-4 text-blue-600" />
                  </div>
                )}
                {valConceito.status === 'invalid' && (
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-rose-50 text-rose-600 animate-in zoom-in-75 duration-150">
                    <AlertCircle className="w-4 h-4 text-rose-600" />
                  </div>
                )}
              </div>
              {renderDrivePickerButton('conceitoUrl', 'Planilha Mapão SED')}
            </div>
            {renderSheetFileHint('conceitoUrl', valConceito.status)}
            {valConceito.status === 'valid' && (
              <p className="text-[11px] text-blue-600 mt-2 font-medium flex items-center gap-1.5 animate-in fade-in">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-blue-500" />
                <span>{valConceito.message}</span>
              </p>
            )}
            {valConceito.status === 'invalid' && (
              <p className="text-[11px] text-rose-600 mt-2 font-medium flex items-center gap-1.5 animate-in fade-in">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                <span>{valConceito.message}</span>
              </p>
            )}
          </div>

          {/* Acesso Rápido a Formulário Externo */}
          <div className={`rounded-2xl border p-5 shadow-sm transition-all bg-gradient-to-b from-sky-50/30 via-white to-white ${
            valForm.status === 'valid'
              ? 'border-blue-300/80 focus-within:border-blue-500'
              : valForm.status === 'invalid'
              ? 'border-rose-300 focus-within:border-rose-500'
              : 'border-sky-200/80 focus-within:border-sky-300'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-black text-sky-950 uppercase tracking-wider block">
                {isUnifiedSheet ? '4' : '5'}. Acesso Rápido a Formulário Externo
              </label>
              <div className="flex items-center gap-2">
                {valForm.status === 'valid' && (
                  <span className="text-[10px] font-black text-blue-700 bg-blue-100/90 border border-blue-300 px-2 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1 animate-in fade-in">
                    <CheckCircle2 className="w-3 h-3 text-blue-600" /> OK
                  </span>
                )}
                <span className="text-[10px] font-bold text-sky-700 bg-sky-100/80 border border-sky-200 px-2 py-0.5 rounded-full uppercase tracking-wider">
                  Forms
                </span>
              </div>
            </div>
            <div className="relative">
              <input
                type="text"
                className={`w-full bg-white border rounded-xl py-3 pl-4 pr-11 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none transition-all shadow-sm font-medium ${
                  valForm.status === 'valid'
                    ? 'border-blue-300 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
                    : valForm.status === 'invalid'
                    ? 'border-rose-300 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10'
                    : 'border-sky-200 focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10'
                }`}
                value={localConfig.formLink || ''}
                onChange={e => setLocalConfig({ ...localConfig, formLink: e.target.value })}
                placeholder="Cole o link do seu Google Forms aqui..."
              />
              {valForm.status === 'valid' && (
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-blue-50 text-blue-600 animate-in zoom-in-75 duration-150">
                  <CheckCircle2 className="w-4 h-4 text-blue-600" />
                </div>
              )}
              {valForm.status === 'invalid' && (
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-rose-50 text-rose-600 animate-in zoom-in-75 duration-150">
                  <AlertCircle className="w-4 h-4 text-rose-600" />
                </div>
              )}
            </div>
            {valForm.status === 'valid' && (
              <p className="text-[11px] text-blue-600 mt-2 font-medium flex items-center gap-1.5 animate-in fade-in">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-blue-500" />
                <span>{valForm.message}</span>
              </p>
            )}
            {valForm.status === 'invalid' && (
              <p className="text-[11px] text-rose-600 mt-2 font-medium flex items-center gap-1.5 animate-in fade-in">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                <span>{valForm.message}</span>
              </p>
            )}
          </div>

          {/* Links Adicionais & Planilha de Disciplinas do Período */}
          <div className="rounded-2xl border border-indigo-100 bg-gradient-to-b from-indigo-50/40 via-white to-white p-5 shadow-sm transition-all focus-within:border-indigo-400">
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-black text-indigo-950 uppercase tracking-wider flex items-center gap-2">
                <BookMarked className="w-4 h-4 text-indigo-600" />
                {isUnifiedSheet ? '5' : '6'}. Links Adicionais e Disciplinas
              </label>
              <span className="text-[10px] font-black text-indigo-700 bg-indigo-100/80 border border-indigo-200 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                Isolado por Período
              </span>
            </div>
            <p className="text-xs text-slate-500 mb-3 leading-relaxed">
              Planilha de disciplinas e links rápidos salvos exclusivamente para o período selecionado.
            </p>
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    className="w-full bg-white border border-indigo-200 rounded-xl py-2.5 pl-3.5 pr-10 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 font-medium transition-all shadow-sm"
                    value={localConfig.disciplinaUrl || ''}
                    onChange={e => updateSheetUrl('disciplinaUrl', e.target.value)}
                    placeholder="Link Planilha Disciplinas (Google Sheets)..."
                  />
                  {localConfig.disciplinaUrl && (
                    <button
                      type="button"
                      onClick={() => updateSheetUrl('disciplinaUrl', '')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                      title="Limpar link de disciplinas"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {renderDrivePickerButton('disciplinaUrl', 'Planilha de Disciplinas')}
              </div>
              {renderSheetFileHint('disciplinaUrl', validateUrl(localConfig.disciplinaUrl, 'sheet').status)}
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-semibold text-slate-600">
                  Atalhos Adicionais: <strong className="text-indigo-700">{(localConfig.customLinks || []).length}</strong> {(localConfig.customLinks || []).length === 1 ? 'link' : 'links'}
                </span>
                {onOpenLinksModal && (
                  <button
                    type="button"
                    onClick={() => {
                      if (saveProfile) saveProfile(activeProfile, localConfig);
                      onOpenLinksModal();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Gerenciar Links Adicionais
                  </button>
                )}
              </div>
            </div>
          </div>

        </div>

        {/* --- Console de Comando Inferior (Action Footer) --- */}
        <div className="p-5 sm:px-8 sm:py-5 border-t border-slate-100 shrink-0 bg-slate-50/70 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 text-sm text-slate-600 w-full sm:w-auto">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
              <span className="font-semibold text-slate-800">
                Perfil: {activeProfile}
              </span>
            </div>

            <div className="flex items-center gap-4 pt-1 sm:pt-0 sm:border-l sm:border-slate-200 sm:pl-5">
              <button
                type="button"
                onClick={() => setShowPolicyModal(true)}
                className="text-sm text-slate-600 hover:text-blue-600 flex items-center gap-1.5 transition-colors font-medium cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                Privacidade e LGPD
              </button>

              {onRevokeConsent && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('Deseja realmente revogar o consentimento e limpar as configurações locais salvas neste navegador?')) {
                      onRevokeConsent();
                    }
                  }}
                  className="text-sm text-slate-500 hover:text-rose-600 flex items-center gap-1.5 transition-colors font-medium cursor-pointer"
                  title="Limpar preferências locais e revogar consentimento LGPD"
                >
                  <Trash2 className="w-4 h-4" />
                  Limpar dados locais
                </button>
              )}
            </div>
          </div>

          <button
            onClick={handleSave}
            disabled={isLoading || !localConfig.studentsUrl}
            className="w-full sm:w-auto min-w-[220px] bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 active:scale-[0.99] disabled:bg-none disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed disabled:transform-none text-white py-3 px-7 rounded-2xl font-bold text-sm tracking-wide transition-all shadow-md shadow-blue-600/20 hover:shadow-lg flex items-center justify-center gap-2.5 cursor-pointer"
          >
            {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Salvar e Sincronizar'}
          </button>
        </div>
      </div>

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
            if (profiles && profiles[val] && (promptModal.type === 'create' || val !== promptModal.targetName)) {
              return `Já existe um período com o nome "${val}".`;
            }
            return null;
          }}
          onConfirm={(trimmed) => {
            if (promptModal.type === 'create') {
              if (saveProfile) {
                saveProfile(activeProfile, localConfig);
              }
              changeProfile(trimmed);
            } else if (promptModal.type === 'rename') {
              if (saveProfile) {
                saveProfile(activeProfile, localConfig);
              }
              if (renameProfile) {
                renameProfile(promptModal.targetName, trimmed);
              }
            }
          }}
          onClose={() => setPromptModal(null)}
        />
      )}
    </div>
  );
};

export default ConfigModal;
