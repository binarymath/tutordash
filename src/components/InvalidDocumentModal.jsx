// ─────────────────────────────────────────────────────────────────────────────
// components/InvalidDocumentModal.jsx — Modal estilizado de documento incompatível
//
// Exibido quando o usuário tenta inserir (ou o painel tenta ler) uma planilha
// ou formulário que não corresponde à estrutura esperada pelo card.
// Quando o arquivo é válido para OUTRO card do TutorDash, oferece o botão
// inteligente de 1 clique "Mover para <Card Correto>".
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect } from 'react';
import {
  X,
  FileWarning,
  FileSpreadsheet,
  ArrowRightLeft,
  AlertCircle,
  CheckCircle2,
  Settings,
  Sparkles,
} from 'lucide-react';
import { DOCUMENT_SLOT_INFO } from '../utils/documentValidator';

const REASON_BADGES = {
  WRONG_DOCUMENT_TYPE: {
    label: 'Card incorreto',
    className: 'bg-blue-50 text-blue-700 border-blue-200/80',
  },
  WRONG_MIME_TYPE: {
    label: 'Tipo de arquivo incompatível',
    className: 'bg-rose-50 text-rose-700 border-rose-200/80',
  },
  INVALID_FORM_TITLE: {
    label: 'Formulário não compatível',
    className: 'bg-rose-50 text-rose-700 border-rose-200/80',
  },
  EMPTY_SPREADSHEET: {
    label: 'Planilha vazia',
    className: 'bg-amber-50 text-amber-800 border-amber-200/80',
  },
  INVALID_STRUCTURE: {
    label: 'Estrutura incompatível',
    className: 'bg-rose-50 text-rose-700 border-rose-200/80',
  },
  READ_ERROR: {
    label: 'Erro ao inspecionar',
    className: 'bg-slate-100 text-slate-700 border-slate-200/80',
  },
};

const InvalidDocumentModal = ({
  isOpen = false,
  items = [],
  isSetupOpen = true,
  onClose,
  onMoveToCard,
  onOpenSettings,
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

  if (!isOpen || !Array.isArray(items) || items.length === 0) return null;

  const count = items.length;
  const singleMoveItem =
    count === 1 && items[0]?.detectedType && typeof onMoveToCard === 'function' ? items[0] : null;
  const singleDetectedTitle = singleMoveItem
    ? DOCUMENT_SLOT_INFO[singleMoveItem.detectedType]?.title || singleMoveItem.detectedType
    : '';

  const headline = singleMoveItem
    ? 'Arquivo pertence a outro card'
    : count === 1
      ? 'Documento incompatível com este card'
      : `${count} documentos incompatíveis bloqueados`;

  const subtitle = singleMoveItem
    ? `Este arquivo não corresponde a ${DOCUMENT_SLOT_INFO[singleMoveItem.expectedType]?.title || 'este card'}, mas é compatível com ${singleDetectedTitle}.`
    : count === 1
      ? 'Para evitar leituras incorretas no painel, o sistema aceita apenas planilhas e formulários com a estrutura esperada.'
      : 'Os arquivos abaixo não possuem a estrutura esperada pelo TutorDash e não foram vinculados aos cards.';

  return (
    <div
      className="fixed inset-0 bg-slate-950/60 backdrop-blur-md z-[135] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="invalid-document-modal-title"
    >
      <div
        className="bg-white rounded-3xl max-w-lg w-full shadow-[0_25px_70px_rgba(15,23,42,0.28)] border border-slate-200/80 relative max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Barra superior de acento */}
        <div
          className={`h-1.5 w-full shrink-0 ${
            singleMoveItem
              ? 'bg-gradient-to-r from-blue-600 via-indigo-500 to-sky-400'
              : 'bg-gradient-to-r from-rose-500 via-indigo-500 to-blue-600'
          }`}
        />

        {/* Cabeçalho */}
        <div className="px-5 sm:px-7 pt-6 pb-4 border-b border-slate-100 bg-gradient-to-b from-slate-50/80 to-white shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5 min-w-0">
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center shadow-sm shrink-0 ${
                  singleMoveItem
                    ? 'bg-gradient-to-br from-blue-50 to-indigo-50 border-blue-200/80 text-blue-600'
                    : 'bg-gradient-to-br from-rose-50 to-blue-50 border-rose-200/70 text-rose-600'
                }`}
              >
                {singleMoveItem ? (
                  <ArrowRightLeft className="w-6 h-6" />
                ) : (
                  <FileWarning className="w-6 h-6" />
                )}
              </div>
              <div className="min-w-0">
                <h2
                  id="invalid-document-modal-title"
                  className="text-lg sm:text-xl font-black text-slate-900 tracking-tight leading-snug"
                >
                  {headline}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 font-medium leading-relaxed mt-1">
                  {subtitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar aviso de documento incompatível"
              className="p-2 -mt-1 -mr-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Lista de documentos analisados */}
        <div className="px-5 sm:px-7 py-5 overflow-y-auto space-y-4 flex-1">
          <ul className="space-y-3" aria-label="Lista de documentos incompatíveis">
            {items.map((item, idx) => {
              const expectedTitle = item.expectedType
                ? DOCUMENT_SLOT_INFO[item.expectedType]?.title || item.expectedType
                : 'Arquivos do período';
              const detectedTitle = item.detectedType
                ? DOCUMENT_SLOT_INFO[item.detectedType]?.title || item.detectedType
                : '';
              const badge = REASON_BADGES[item.reasonCode] || REASON_BADGES.INVALID_STRUCTURE;
              const expectedItems = item.expectedType
                ? DOCUMENT_SLOT_INFO[item.expectedType]?.expectedItems || []
                : [];

              return (
                <li
                  key={`${item.expectedType || 'batch'}-${item.url || item.fileName || idx}`}
                  className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-blue-600 shrink-0 mt-0.5 shadow-2xs">
                      <FileSpreadsheet className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center flex-wrap gap-2">
                        <p className="text-sm font-bold text-slate-900 leading-tight truncate">
                          {item.fileName || expectedTitle}
                        </p>
                        <span
                          className={`inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full border ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      {item.expectedType && (
                        <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                          Card selecionado: <span className="text-slate-700 font-bold">{expectedTitle}</span>
                        </p>
                      )}

                      {item.summary && (
                        <p className="text-xs text-slate-600 font-medium leading-relaxed mt-1.5">
                          {item.summary}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Checklist do que faltou */}
                  {Array.isArray(item.missingChecks) && item.missingChecks.length > 0 && (
                    <div className="rounded-xl bg-white border border-rose-100 px-3 py-2.5 space-y-1.5">
                      {item.missingChecks.map((reason, rIdx) => (
                        <p
                          key={rIdx}
                          className="text-[11px] font-semibold text-rose-700 flex items-start gap-1.5 leading-snug"
                        >
                          <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                          <span>{reason}</span>
                        </p>
                      ))}
                    </div>
                  )}

                  {/* Sinais detectados quando pertence a outro card */}
                  {detectedTitle && (
                    <div className="rounded-xl bg-blue-50/80 border border-blue-200/80 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-blue-900">
                        <Sparkles className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span>Compatível com: {detectedTitle}</span>
                      </div>
                      {!singleMoveItem && typeof onMoveToCard === 'function' && (
                        <button
                          type="button"
                          onClick={() => onMoveToCard(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3 h-3" />
                          Mover para {detectedTitle}
                        </button>
                      )}
                    </div>
                  )}

                  {/* O que o card espera (quando não for apenas troca de card) */}
                  {!detectedTitle && expectedItems.length > 0 && count === 1 && (
                    <div className="rounded-xl bg-blue-50/60 border border-blue-100 px-3 py-2.5 space-y-1">
                      <p className="text-[10px] font-black uppercase tracking-wider text-blue-800">
                        O que o card {expectedTitle} espera:
                      </p>
                      {expectedItems.map((req, qIdx) => (
                        <p
                          key={qIdx}
                          className="text-[11px] font-medium text-blue-900/90 flex items-start gap-1.5 leading-snug"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                          <span>{req}</span>
                        </p>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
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
              {singleMoveItem ? 'Escolher outro arquivo' : 'Entendi'}
            </button>
          )}

          {singleMoveItem ? (
            <button
              type="button"
              onClick={() => onMoveToCard(singleMoveItem)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold shadow-sm shadow-blue-600/20 active:scale-[0.98] transition-all cursor-pointer"
            >
              <ArrowRightLeft className="w-4 h-4" />
              Mover para {singleDetectedTitle}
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

export default InvalidDocumentModal;
