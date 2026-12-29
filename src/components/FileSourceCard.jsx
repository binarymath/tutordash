// ─────────────────────────────────────────────────────────────────────────────
// components/FileSourceCard.jsx — Card interativo com sinal "+" para inserção
// de planilhas/fontes no topo da tela unificada de entrada.
// ─────────────────────────────────────────────────────────────────────────────
import React from 'react';
import { Plus, CheckCircle2, AlertCircle, Pencil, X, FolderOpen, Loader2 } from 'lucide-react';
import { getFriendlyLinkedLabel } from '../utils/sheetSources';

const ACCENT_STYLES = {
  blue: {
    emptyBorder: 'border-blue-300/80 hover:border-blue-500 hover:bg-blue-50/40',
    plusBg: 'bg-blue-50 text-blue-600 border-blue-200/80 group-hover:bg-blue-600 group-hover:text-white group-hover:border-blue-600',
    badge: 'bg-blue-100/80 text-blue-700 border-blue-200',
    connectedBorder: 'border-blue-300 bg-gradient-to-b from-blue-50/50 via-white to-white',
    connectedIcon: 'bg-blue-100 text-blue-600 border-blue-200',
    selectedRing: 'ring-2 ring-blue-500 border-blue-500 shadow-md',
  },
  amber: {
    emptyBorder: 'border-slate-300/90 hover:border-amber-400 hover:bg-amber-50/30',
    plusBg: 'bg-amber-50 text-amber-600 border-amber-200/80 group-hover:bg-amber-500 group-hover:text-white group-hover:border-amber-500',
    badge: 'bg-amber-100/80 text-amber-800 border-amber-200',
    connectedBorder: 'border-blue-300 bg-gradient-to-b from-blue-50/40 via-white to-white',
    connectedIcon: 'bg-blue-100 text-blue-600 border-blue-200',
    selectedRing: 'ring-2 ring-amber-500 border-amber-500 shadow-md',
  },
  indigo: {
    emptyBorder: 'border-slate-300/90 hover:border-indigo-400 hover:bg-indigo-50/30',
    plusBg: 'bg-indigo-50 text-indigo-600 border-indigo-200/80 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-600',
    badge: 'bg-indigo-100/80 text-indigo-700 border-indigo-200',
    connectedBorder: 'border-indigo-300 bg-gradient-to-b from-indigo-50/40 via-white to-white',
    connectedIcon: 'bg-indigo-100 text-indigo-600 border-indigo-200',
    selectedRing: 'ring-2 ring-indigo-500 border-indigo-500 shadow-md',
  },
  navy: {
    emptyBorder: 'border-slate-300/90 hover:border-blue-700 hover:bg-blue-50/40',
    plusBg: 'bg-blue-100/70 text-blue-800 border-blue-200 group-hover:bg-blue-800 group-hover:text-white group-hover:border-blue-800',
    badge: 'bg-blue-100/70 text-blue-800 border-blue-200',
    connectedBorder: 'border-blue-300 bg-gradient-to-b from-blue-50/50 via-white to-white',
    connectedIcon: 'bg-blue-100 text-blue-700 border-blue-200',
    selectedRing: 'ring-2 ring-blue-700 border-blue-700 shadow-md',
  },
  sky: {
    emptyBorder: 'border-slate-300/90 hover:border-sky-400 hover:bg-sky-50/30',
    plusBg: 'bg-sky-50 text-sky-600 border-sky-200/80 group-hover:bg-sky-600 group-hover:text-white group-hover:border-sky-600',
    badge: 'bg-sky-100/80 text-sky-700 border-sky-200',
    connectedBorder: 'border-sky-300 bg-gradient-to-b from-sky-50/50 via-white to-white',
    connectedIcon: 'bg-sky-100 text-sky-600 border-sky-200',
    selectedRing: 'ring-2 ring-sky-500 border-sky-500 shadow-md',
  },
  violet: {
    emptyBorder: 'border-slate-300/90 hover:border-violet-400 hover:bg-violet-50/30',
    plusBg: 'bg-violet-50 text-violet-600 border-violet-200/80 group-hover:bg-violet-600 group-hover:text-white group-hover:border-violet-600',
    badge: 'bg-violet-100/80 text-violet-700 border-violet-200',
    connectedBorder: 'border-indigo-300 bg-gradient-to-b from-indigo-50/40 via-white to-white',
    connectedIcon: 'bg-indigo-100 text-indigo-600 border-indigo-200',
    selectedRing: 'ring-2 ring-violet-500 border-violet-500 shadow-md',
  },
};

const FileSourceCard = ({
  source,
  value = '',
  fileName = '',
  validation = { status: 'empty', message: '' },
  isSelected = false,
  compact = false,
  customCount = null,
  isUnifiedBadge = false,
  canUseDrivePicker = false,
  isPickingDrive = false,
  isValidating = false,
  verifiedInfo = null,
  onPickDrive,
  onSelect,
  onClear,
}) => {
  const accent = ACCENT_STYLES[source.accent] || ACCENT_STYLES.blue;
  const isCustomLinksCard = customCount !== null;
  const isValid = isCustomLinksCard ? customCount > 0 : validation.status === 'valid';
  const isInvalid = !isCustomLinksCard && validation.status === 'invalid';

  const friendlyLabel = isCustomLinksCard
    ? `${customCount} ${customCount === 1 ? 'atalho salvo' : 'atalhos salvos'}`
    : getFriendlyLinkedLabel(value, fileName, source.type);

  const borderClass = isSelected
    ? `border-2 border-solid bg-white ${accent.selectedRing}`
    : isInvalid
    ? 'border-2 border-solid border-rose-300 bg-rose-50/30 hover:border-rose-400'
    : isValid
    ? `border-2 border-solid ${accent.connectedBorder} hover:shadow-md`
    : `border-2 border-dashed bg-white ${accent.emptyBorder} hover:shadow-md`;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      aria-pressed={isSelected}
      aria-label={`${isValid ? 'Editar' : 'Adicionar'} ${source.title}`}
      className={`group relative rounded-2xl transition-all duration-200 cursor-pointer select-none flex flex-col justify-between text-left ${
        compact ? 'p-3.5 min-h-[112px]' : 'p-4 min-h-[164px]'
      } ${borderClass} ${!isSelected ? 'hover:-translate-y-0.5' : ''}`}
    >
      {/* Topo do Card: Badge (quando aplicável) + Ações rápidas (quando conectado) */}
      <div className="flex items-center justify-between gap-2 mb-2.5 min-h-[22px]">
        {isValidating ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border bg-sky-100/90 text-sky-800 border-sky-200">
            <Loader2 className="w-2.5 h-2.5 animate-spin shrink-0" />
            Verificando
          </span>
        ) : isInvalid || isValid || source.badge ? (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
              isInvalid
                ? 'bg-rose-100 text-rose-700 border-rose-200'
                : isValid
                ? 'bg-blue-100/90 text-blue-700 border-blue-200'
                : accent.badge
            }`}
          >
            {isValid && <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />}
            {isInvalid ? 'Revisar' : isValid ? 'Ativo' : source.badge}
          </span>
        ) : (
          <span aria-hidden="true" />
        )}

        {isValid && !isCustomLinksCard && onClear && (
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect();
              }}
              className="p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
              title={`Alterar ${source.title}`}
              aria-label={`Alterar ${source.title}`}
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClear();
              }}
              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
              title={`Remover ${source.title}`}
              aria-label={`Remover ${source.title}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Centro: Ícone "+" ou Estado de Verificação */}
      <div className={`flex ${compact ? 'items-center gap-3' : 'flex-col items-center text-center gap-2.5 my-1'}`}>
        <div
          className={`${compact ? 'w-9 h-9 rounded-xl' : 'w-11 h-11 rounded-2xl'} border flex items-center justify-center shrink-0 transition-all duration-200 ${
            isInvalid
              ? 'bg-rose-100 text-rose-600 border-rose-200'
              : isValid
              ? accent.connectedIcon
              : accent.plusBg
          }`}
        >
          {isValidating ? (
            <Loader2 className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} animate-spin`} />
          ) : isInvalid ? (
            <AlertCircle className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
          ) : isValid ? (
            <CheckCircle2 className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
          ) : (
            <Plus className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} transition-transform duration-200 group-hover:scale-110`} />
          )}
        </div>

        <div className={compact ? 'min-w-0 flex-1' : 'w-full'}>
          <h4 className={`${compact ? 'text-xs' : 'text-sm'} font-black text-slate-900 leading-snug truncate`}>
            {source.title}
          </h4>
          {isValidating ? (
            <p className="text-[11px] font-semibold text-sky-700 mt-0.5">
              Verificando estrutura do arquivo...
            </p>
          ) : isValid ? (
            <div className="mt-0.5 space-y-0.5">
              <p
                className="text-[11px] font-semibold text-blue-700 truncate"
                title={fileName ? `${fileName} (${value})` : value || friendlyLabel}
              >
                {friendlyLabel}
              </p>
              {!compact && (
                <p className="text-[10px] font-medium text-slate-500 truncate">
                  {isUnifiedBadge
                    ? 'Planilha unificada (inclui anotações)'
                    : verifiedInfo?.isOfficialModel
                    ? 'Modelo oficial verificado'
                    : verifiedInfo?.valid
                    ? 'Estrutura verificada'
                    : fileName
                    ? 'Vinculado via Google Drive'
                    : source.type === 'form'
                    ? 'Atalho ativo no cabeçalho'
                    : 'Fonte ativa no painel'}
                </p>
              )}
            </div>
          ) : isInvalid ? (
            <p className="text-[11px] font-semibold text-rose-600 line-clamp-2 mt-0.5">
              Link inválido — clique para corrigir
            </p>
          ) : (
            <p className="text-[11px] text-slate-500 font-medium line-clamp-2 mt-0.5 leading-relaxed">
              {source.description}
            </p>
          )}
        </div>
      </div>

      {/* Rodapé de ação (atalho direto para o Google Drive Picker quando conectado) */}
      {!compact && (
        <div className="mt-3 pt-2 border-t border-slate-100/90 text-center">
          {canUseDrivePicker && onPickDrive && !isCustomLinksCard ? (
            <button
              type="button"
              disabled={isPickingDrive || isValidating}
              onClick={(e) => {
                e.stopPropagation();
                onPickDrive();
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200/90 transition-colors cursor-pointer disabled:opacity-60"
            >
              {isPickingDrive || isValidating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-700" />
              ) : (
                <FolderOpen className="w-3.5 h-3.5 text-sky-700" />
              )}
              <span>
                {isValidating
                  ? 'Verificando...'
                  : isPickingDrive
                  ? 'Abrindo Drive...'
                  : isValid
                  ? 'Trocar no Drive'
                  : 'Escolher no Drive'}
              </span>
            </button>
          ) : (
            <span
              className={`text-[11px] font-bold transition-colors ${
                isSelected
                  ? 'text-blue-600'
                  : isValid
                  ? 'text-slate-400 group-hover:text-blue-600'
                  : 'text-slate-400 group-hover:text-slate-700'
              }`}
            >
              {isSelected ? 'Editando abaixo...' : isValid ? 'Clique para alterar' : 'Adicionar arquivo'}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default FileSourceCard;
