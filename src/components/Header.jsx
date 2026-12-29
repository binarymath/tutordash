// ─────────────────────────────────────────────────────────────
// components/Header.jsx — Header sticky com navegação flutuante
// ─────────────────────────────────────────────────────────────
import React, { useState } from 'react';
import {
  LayoutDashboard, ChevronLeft, ChevronRight,
  RefreshCw, ExternalLink, Settings, Plus, Pencil,
  Eye, EyeOff, LogOut
} from 'lucide-react';
import PromptModal from './PromptModal';
import { sanitizeExternalUrl, formatStudentDisplayName } from '../utils/helpers';

const Header = ({
  selectedStudent, studentProfile, prevStudent, nextStudent,
  setSelectedStudent, isSyncing, onRefresh, config,
  activeProfile, profiles, onChangeProfile, onCreateProfile,
  onOpenSettings, onOpenLinksModal, showStickyName,
  hasLgpdConsent = true,
  showActions = true,
  showPeriodSelector = true,
  privacyMode = false,
  onTogglePrivacyMode,
  sharedComputerMode = false,
  onEndSharedSession,
  googleAuth = null,
  onGoogleSignOut,
}) => {
  const [isCreatingProfile, setIsCreatingProfile] = useState(false);

  const profileKeys = Object.keys(profiles || {});
  // Quando há períodos customizados e o perfil "Principal" não é o ativo,
  // substitui "Principal" por "+ Novo Período" para manter a navegação limpa.
  const visibleProfiles = profileKeys.filter(
    nome => nome !== 'Principal' || activeProfile === 'Principal' || profileKeys.length === 1
  );

  return (
    <header className="bg-white/90 backdrop-blur-md border-b border-slate-200/80 sticky top-0 z-30 shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
      <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-12 relative">
        <div className="h-16 flex items-center justify-between">

          {/* Logo e Marca + Seletor de Períodos Isolados */}
          <div className="flex items-center gap-3">
            <div className="bg-gradient-to-tr from-blue-600 to-indigo-600 p-2.5 rounded-2xl shadow-md shadow-blue-600/20 flex items-center justify-center">
              <LayoutDashboard className="text-white w-5 h-5" />
            </div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black tracking-tight text-slate-900">TutorDash</h1>
            </div>

            {/* Seletor de Períodos / Ambientes Isolados */}
            {hasLgpdConsent && showPeriodSelector && profiles && (visibleProfiles.length > 0 || profileKeys.length > 0) && (
              <div className="flex items-center bg-slate-100 p-1 rounded-2xl gap-1 border border-slate-200/80 shadow-sm ml-1 sm:ml-2">
                {visibleProfiles.map(nome => {
                  const isActive = activeProfile === nome;
                  return (
                    <div key={nome} className="flex items-center group relative">
                      <button
                        key={nome}
                        onClick={() => {
                          if (isActive) {
                            if (onOpenSettings) onOpenSettings();
                          } else if (onChangeProfile) {
                            onChangeProfile(nome);
                          }
                        }}
                        className={`px-3 py-1 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer ${
                          isActive
                            ? 'bg-white text-blue-700 shadow-sm border border-slate-200/90 font-black'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                        }`}
                        title={isActive ? `Abrir configurações do período "${nome}"` : `Alternar para o período ${nome}`}
                      >
                        {nome}
                      </button>
                      {isActive && onOpenSettings && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenSettings();
                          }}
                          className="p-1 -ml-1 text-slate-400 hover:text-blue-600 hover:bg-white/80 rounded-lg transition-all cursor-pointer"
                          title={`Configurar "${nome}"`}
                          aria-label={`Editar configurações de ${nome}`}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setIsCreatingProfile(true)}
                  className="px-2.5 py-1 rounded-xl text-xs font-bold text-blue-600 hover:text-blue-700 hover:bg-white/80 transition-all duration-150 flex items-center gap-1 cursor-pointer"
                  title="Novo Período"
                  aria-label="+ Novo Período"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Novo Período</span>
                </button>
              </div>
            )}
          </div>

        {/* Navegação flutuante centrada (visível ao rolar ficha de aluno) */}
        {selectedStudent && showStickyName && (
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-3 bg-white/90 backdrop-blur-md px-4 py-1.5 rounded-full border border-slate-200 shadow-lg animate-in fade-in slide-in-from-top-2 duration-300">
            <button
              onClick={() => prevStudent && setSelectedStudent(prevStudent)}
              disabled={!prevStudent}
              className={`p-1.5 rounded-full transition-colors ${!prevStudent ? 'text-slate-300 cursor-not-allowed' : 'text-slate-600 hover:bg-slate-100 hover:text-blue-600 hover:shadow-sm'}`}
              title="Aluno Anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-[14px] font-black text-slate-800 whitespace-nowrap max-w-[130px] sm:max-w-[300px] truncate">
              {formatStudentDisplayName(studentProfile?.nome, privacyMode)}
            </span>
            <button
              onClick={() => nextStudent && setSelectedStudent(nextStudent)}
              disabled={!nextStudent}
              className={`p-1.5 rounded-full transition-colors ${!nextStudent ? 'text-slate-300 cursor-not-allowed' : 'text-slate-600 hover:bg-slate-100 hover:text-blue-600 hover:shadow-sm'}`}
              title="Próximo Aluno"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Ações à direita */}
        <div className="flex gap-2.5 items-center">
          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={isSyncing}
              className="flex items-center justify-center p-2 text-slate-500 hover:text-blue-600 hover:bg-slate-100/80 rounded-xl transition-all disabled:opacity-50"
              title="Atualizar dados em segundo plano"
            >
              <RefreshCw className={`w-5 h-5 ${isSyncing ? 'animate-spin text-blue-600' : ''}`} />
            </button>
          )}
          {hasLgpdConsent && showActions && (
            <>
              {/* Botão Modo Privacidade / Apresentação (mascara nomes de estudantes — LGPD) */}
              {onTogglePrivacyMode && (
                <button
                  type="button"
                  onClick={onTogglePrivacyMode}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    privacyMode
                      ? 'bg-amber-50 text-amber-800 border-amber-300 shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                  title={
                    privacyMode
                      ? 'Modo Privacidade ativo (nomes dos estudantes mascarados para apresentações). Clique para desativar.'
                      : 'Ativar Modo Privacidade (mascarar nomes de estudantes em projeções/reuniões)'
                  }
                  aria-label="Alternar Modo Privacidade"
                  aria-pressed={privacyMode}
                >
                  {privacyMode ? <EyeOff className="w-3.5 h-3.5 text-amber-700" /> : <Eye className="w-3.5 h-3.5 text-slate-500" />}
                  <span className="hidden md:inline">{privacyMode ? 'Privacidade ON' : 'Privacidade'}</span>
                </button>
              )}

              {/* Encerramento rápido no Modo Computador Compartilhado */}
              {sharedComputerMode && onEndSharedSession && (
                <button
                  type="button"
                  onClick={onEndSharedSession}
                  className="flex items-center gap-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 py-1.5 rounded-xl text-xs font-bold border border-rose-200 transition-all cursor-pointer"
                  title="Modo Computador Compartilhado ativo — clique para encerrar sessão e limpar tudo agora"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Encerrar Sessão</span>
                </button>
              )}

              {/* Links adicionais rápidos para este período */}
              {config?.customLinks && config.customLinks.length > 0 && (
                <div className="hidden xl:flex items-center gap-1.5">
                  {config.customLinks.slice(0, 2).map(link => {
                    const safeHref = sanitizeExternalUrl(link.url);
                    if (!safeHref) return null;
                    return (
                      <a
                        key={link.id}
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 bg-slate-50 hover:bg-slate-100 text-slate-700 px-2.5 py-1.5 rounded-xl text-xs font-bold border border-slate-200 shadow-sm transition-all max-w-[130px] truncate"
                        title={`${link.title} (${safeHref})`}
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span className="truncate">{link.title}</span>
                      </a>
                    );
                  })}
                </div>
              )}

              {/* Botão Adicionar ao lado esquerdo do botão Anotações */}
              <button
                onClick={onOpenLinksModal}
                className="flex items-center gap-1.5 bg-gradient-to-b from-slate-50 to-slate-100 hover:from-slate-100 hover:to-slate-200 text-slate-700 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold border border-slate-300 border-b-[3px] border-b-slate-400 shadow-sm hover:shadow active:border-b active:translate-y-[2px] transition-all cursor-pointer"
                title="Adicionar links e planilhas importantes"
              >
                <Plus className="w-4 h-4 text-blue-600" /> Adicionar
              </button>
              {sanitizeExternalUrl(config?.formLink) && (
                <a
                  href={sanitizeExternalUrl(config.formLink)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 bg-gradient-to-b from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold border border-blue-600 border-b-[3px] border-b-blue-800 shadow-sm hover:shadow active:border-b active:translate-y-[2px] transition-all cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" /> Anotações
                </a>
              )}
              <button 
                onClick={onOpenSettings} 
                className="p-2 text-slate-500 hover:text-blue-600 hover:bg-slate-100/80 rounded-xl transition-all"
                aria-label="Configurações"
              >
                <Settings className="w-5 h-5" />
              </button>
            </>
          )}

          {/* Conta Google Drive conectada (discreta à direita) + botão Sair */}
          {hasLgpdConsent && googleAuth?.isConnected && (
            <div
              className={`flex items-center gap-1.5 ${
                showActions ? 'pl-2 ml-0.5 border-l border-slate-200/80' : ''
              }`}
            >
              <div className="inline-flex items-center gap-1.5 bg-sky-50/80 border border-sky-200/80 rounded-full pl-2.5 pr-1 py-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                <span
                  className="hidden sm:inline text-[11px] font-semibold text-sky-900 max-w-[140px] lg:max-w-[180px] truncate"
                  title={googleAuth.email || 'Google Drive conectado'}
                >
                  {googleAuth.email || 'Google Drive'}
                </span>
                {onGoogleSignOut && (
                  <button
                    type="button"
                    onClick={onGoogleSignOut}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-rose-600 bg-white hover:bg-rose-50 px-2 py-0.5 rounded-full border border-slate-200/90 hover:border-rose-200 transition-colors cursor-pointer"
                    title="Sair do Google Drive e ocultar os dados do sistema"
                    aria-label="Sair do Google Drive"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>Sair</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>

    {/* Modal para Criar Novo Período */}
    <PromptModal
      isOpen={isCreatingProfile}
      title="Novo Período"
      label="Nome do Período"
      initialValue=""
      placeholder="Ex: Ensino Fundamental, Noturno..."
      validator={(val) => {
        if (!val || !val.trim()) {
          return 'O nome do período não pode ser vazio.';
        }
        if (profiles && profiles[val.trim()]) {
          return `Já existe um período com o nome "${val.trim()}".`;
        }
        return null;
      }}
      onConfirm={(novoNome) => {
        const trimmed = novoNome.trim();
        if (onCreateProfile) {
          onCreateProfile(trimmed);
        } else if (onChangeProfile) {
          onChangeProfile(trimmed);
        }
        setIsCreatingProfile(false);
      }}
      onClose={() => setIsCreatingProfile(false)}
    />
  </header>
  );
};

export default Header;
