// ─────────────────────────────────────────────────────────────────────────────
// components/PermissionDeniedModal.jsx — Modal estilizado de acesso negado
//
// Exibido quando a conta atual (ou acesso anônimo) não tem permissão para abrir
// um ou mais documentos vinculados ao período, listando claramente cada arquivo
// bloqueado e oferecendo ações rápidas (solicitar acesso, trocar conta, ajustar).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect } from 'react';
import {
  X,
  Lock,
  ShieldAlert,
  FileSpreadsheet,
  ExternalLink,
  Settings,
  Loader2,
  Mail,
} from 'lucide-react';
import { sanitizeExternalUrl } from '../utils/helpers';

const REASON_LABELS = {
  PERMISSION_DENIED: 'Sem permissão nesta conta',
  NOT_FOUND: 'Não compartilhado com esta conta',
  APP_NOT_AUTHORIZED: 'Não autorizado no seletor do Drive',
  INSUFFICIENT_SCOPE: 'Permissão do Drive pendente',
  SESSION_EXPIRED: 'Sessão Google expirada',
  PRIVATE_UNAUTHENTICATED: 'Arquivo privado (faça login)',
};

const getReasonBadge = (reason) => {
  const label = REASON_LABELS[reason] || 'Acesso restrito';
  if (reason === 'APP_NOT_AUTHORIZED' || reason === 'INSUFFICIENT_SCOPE' || reason === 'SESSION_EXPIRED') {
    return {
      label,
      className: 'bg-blue-50 text-blue-700 border-blue-200/80',
    };
  }
  return {
    label,
    className: 'bg-rose-50 text-rose-700 border-rose-200/80',
  };
};

const PermissionDeniedModal = ({
  isOpen = false,
  documents = [],
  connectedEmail = '',
  isConnected = false,
  hasClientId = false,
  isSetupOpen = false,
  isConnecting = false,
  onClose,
  onOpenSettings,
  onSwitchAccount,
}) => {
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !Array.isArray(documents) || documents.length === 0) return null;

  const count = documents.length;
  const allNeedPickerAuth = documents.every((d) => d.reason === 'APP_NOT_AUTHORIZED');
  const allExpired = documents.every((d) => d.reason === 'SESSION_EXPIRED');

  const subtitle = isConnected
    ? count === 1
      ? 'Sua conta Google não possui permissão para abrir o documento listado abaixo.'
      : `Sua conta Google não possui permissão para abrir os ${count} documentos listados abaixo.`
    : count === 1
      ? 'O documento abaixo é privado ou restrito. Entre com uma conta Google autorizada para visualizá-lo.'
      : `Os ${count} documentos abaixo são privados ou restritos. Entre com uma conta Google autorizada para visualizá-los.`;

  const guidanceText = allNeedPickerAuth
    ? 'Por segurança (LGPD), estes arquivos precisam ser liberados pelo seletor do Google Drive. Clique em "Ajustar arquivos" e selecione-os novamente.'
    : allExpired
      ? 'Sua sessão do Google expirou por segurança. Entre novamente com sua conta Google para restaurar o acesso aos arquivos.'
      : 'Peça ao proprietário para compartilhar estes documentos com o seu e-mail, ou troque para uma conta Google que já tenha permissão de leitura.';

  return (
    <div
      className="fixed inset-0 bg-slate-950/60 backdrop-blur-md z-[130] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="permission-denied-modal-title"
    >
      <div
        className="bg-white rounded-3xl max-w-lg w-full shadow-[0_25px_70px_rgba(15,23,42,0.28)] border border-slate-200/80 relative max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Barra superior de acento */}
        <div className="h-1.5 w-full bg-gradient-to-r from-rose-500 via-indigo-500 to-blue-600 shrink-0" />

        {/* Cabeçalho */}
        <div className="px-5 sm:px-7 pt-6 pb-4 border-b border-slate-100 bg-gradient-to-b from-slate-50/80 to-white shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-50 to-blue-50 border border-rose-200/70 flex items-center justify-center text-rose-600 shadow-sm shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h2
                  id="permission-denied-modal-title"
                  className="text-lg sm:text-xl font-black text-slate-900 tracking-tight leading-snug"
                >
                  Você não tem permissão para acessar
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 font-medium leading-relaxed mt-1">
                  {subtitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar aviso de permissão"
              className="p-2 -mt-1 -mr-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {isConnected && connectedEmail && (
            <div className="mt-3.5 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100/90 border border-slate-200/80 text-xs font-semibold text-slate-700 max-w-full">
              <Mail className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate">Conta atual: {connectedEmail}</span>
            </div>
          )}
        </div>

        {/* Lista de documentos sem permissão */}
        <div className="px-5 sm:px-7 py-5 overflow-y-auto space-y-4 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              {count === 1 ? 'Documento sem acesso' : 'Documentos sem acesso'}
            </span>
            <span className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200/80 px-2.5 py-0.5 rounded-full">
              {count} {count === 1 ? 'arquivo' : 'arquivos'}
            </span>
          </div>

          <ul className="space-y-2.5" aria-label="Lista de documentos sem permissão">
            {documents.map((doc) => {
              const badge = getReasonBadge(doc.reason);
              const safeUrl = sanitizeExternalUrl(doc.url);
              const showFileName =
                doc.fileName &&
                doc.fileName.trim().toLowerCase() !== String(doc.sourceTitle || '').trim().toLowerCase();

              return (
                <li
                  key={doc.key}
                  className="rounded-2xl border border-slate-200/90 bg-slate-50/70 hover:bg-white hover:border-slate-300/90 p-3.5 transition-all flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-500 shrink-0 mt-0.5 relative shadow-2xs">
                      <FileSpreadsheet className="w-4 h-4 text-blue-600" />
                      <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center ring-2 ring-white">
                        <Lock className="w-2.5 h-2.5" />
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900 leading-tight truncate">
                        {doc.sourceTitle}
                      </p>
                      {showFileName && (
                        <p
                          className="text-xs font-semibold text-blue-700/90 truncate mt-0.5"
                          title={doc.fileName}
                        >
                          {doc.fileName}
                        </p>
                      )}
                      <span
                        className={`inline-flex items-center mt-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full border ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                  </div>

                  {safeUrl && (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-blue-50 text-blue-700 border border-slate-200 hover:border-blue-200 text-[11px] font-bold transition-colors shrink-0 self-center"
                      title={`Abrir ${doc.sourceTitle} no Google Drive para solicitar acesso`}
                    >
                      <span>Solicitar</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </li>
              );
            })}
          </ul>

          {/* Dica de resolução */}
          <div className="rounded-2xl bg-blue-50/70 border border-blue-200/70 px-4 py-3 text-xs text-blue-900/90 font-medium leading-relaxed">
            {guidanceText}
          </div>
        </div>

        {/* Rodapé de ações */}
        <div className="px-5 sm:px-7 py-4 bg-slate-50/90 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          {!isSetupOpen && onOpenSettings ? (
            <button
              type="button"
              onClick={() => {
                if (onClose) onClose();
                onOpenSettings();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              Ajustar arquivos
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              Entendi
            </button>
          )}

          {hasClientId && onSwitchAccount ? (
            <button
              type="button"
              disabled={isConnecting}
              onClick={onSwitchAccount}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold shadow-sm shadow-blue-600/20 active:scale-[0.98] transition-all cursor-pointer"
            >
              {isConnecting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <span className="w-4 h-4 rounded-full bg-white flex items-center justify-center shrink-0">
                  <svg className="w-3 h-3" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                    <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z" />
                    <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z" />
                    <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
                  </svg>
                </span>
              )}
              {isConnecting
                ? 'Conectando...'
                : isConnected
                  ? 'Trocar conta Google'
                  : 'Entrar com Google'}
            </button>
          ) : (
            !isSetupOpen && (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold shadow-sm transition-all cursor-pointer"
              >
                Fechar
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
};

export default PermissionDeniedModal;
