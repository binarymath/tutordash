import React from 'react';
import {
  X, ShieldCheck, Database, Lock, EyeOff, UserCheck, RefreshCw,
  Globe, FileWarning, Building2, Mail, ArrowLeft
} from 'lucide-react';
import { LGPD_POLICY_VERSION, LGPD_POLICY_UPDATED_AT } from '../utils/privacyStorage';

const getLgpdContactEmail = () => {
  try {
    const envEmail = import.meta.env?.VITE_LGPD_CONTACT_EMAIL;
    if (envEmail && String(envEmail).trim()) return String(envEmail).trim();
  } catch {
    // ignora
  }
  return 'arthguins@gmail.com';
};

export const PrivacyPolicyContent = () => {
  const contactEmail = getLgpdContactEmail();

  return (
    <div className="space-y-5 text-sm text-slate-600 leading-relaxed">
      <div className="flex items-start gap-3.5 p-3.5 bg-blue-50/50 rounded-2xl border border-blue-100/70">
        <EyeOff className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider">
              Processamento Local em Memória (Sem Banco de Dados Próprio)
            </h4>
            <span className="text-[10px] font-bold bg-white text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full">
              Versão {LGPD_POLICY_VERSION} • {LGPD_POLICY_UPDATED_AT}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            O TutorDash é uma aplicação de análise pedagógica que processa planilhas escolares diretamente na memória do seu navegador. Não mantemos banco de dados próprio de estudantes, notas, faltas ou anotações em nossos servidores.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <h4 className="font-bold text-slate-800 text-sm mb-1.5 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-700" />
            1. Papéis na LGPD (Controlador vs. Ferramenta)
          </h4>
          <p className="text-xs text-slate-600">
            A <strong>instituição de ensino ou secretaria de educação</strong> que mantém as planilhas (Mapão SED, Tutoria, Prova Paulista e Anotações) é a <strong>Controladora</strong> dos dados pessoais dos estudantes (Art. 5º, VI). O TutorDash atua exclusivamente como ferramenta técnica de visualização sob comando do educador autorizado.
          </p>
        </div>

        <div>
          <h4 className="font-bold text-slate-800 text-sm mb-1.5 flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-blue-600" />
            2. Bases Legais, Menores (Art. 14) e Dados Sensíveis (Art. 11)
          </h4>
          <p className="text-xs text-slate-600">
            O tratamento de dados acadêmicos de crianças e adolescentes (nome, RA, turma, notas, frequência e acompanhamento pedagógico) fundamenta-se no <strong>cumprimento de obrigação legal/regulatória</strong> (LDB/ECA — Art. 7º, II), na <strong>execução de políticas públicas educacionais</strong> (Art. 7º, III e Art. 23) ou na <strong>execução de contrato educacional</strong> (Art. 7º, V), sempre no <strong>melhor interesse do estudante (Art. 14)</strong>.
          </p>
          <p className="text-xs text-amber-800 bg-amber-50/80 border border-amber-200/80 rounded-xl p-2.5 mt-2">
            <strong>Atenção a dados sensíveis (Art. 5º, II e Art. 11):</strong> evite inserir diagnósticos clínicos, CIDs, laudos médicos ou informações familiares sensíveis em campos de texto livre das anotações. Registre apenas informações pedagógicas estritamente necessárias.
          </p>
        </div>

        <div>
          <h4 className="font-bold text-slate-800 text-sm mb-1.5 flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-600" />
            3. Google OAuth 2.0, Escopo Mínimo e Proxy sem Cache
          </h4>
          <ul className="text-xs text-slate-600 list-disc pl-4 space-y-1.5">
            <li>
              <strong>Acesso mínimo via Google Picker (recomendado — Art. 6º, III):</strong> no modo padrão (<code className="bg-slate-100 px-1 py-0.5 rounded text-[11px] text-slate-700">drive.file</code>), o TutorDash acessa <em>exclusivamente</em> as planilhas selecionadas por você no seletor oficial do Google Drive, mantendo-as 100% privadas. O escopo <code className="bg-slate-100 px-1 py-0.5 rounded text-[11px] text-slate-700">userinfo.email</code> é usado apenas para exibir qual conta está conectada.
            </li>
            <li>
              <strong>Token em sessão temporária:</strong> o token OAuth nunca é gravado em <code className="bg-slate-100 px-1 py-0.5 rounded text-[11px] text-slate-700">localStorage</code>; permanece apenas em <code className="bg-slate-100 px-1 py-0.5 rounded text-[11px] text-slate-700">sessionStorage</code> enquanto a aba está aberta e é revogado automaticamente ao sair, por inatividade ou ao limpar dados locais.
            </li>
            <li>
              <strong>Uso Limitado das APIs do Google (Google API Services User Data Policy):</strong> o uso e a transferência pelo TutorDash de informações recebidas das APIs do Google obedecem integralmente à Google API Services User Data Policy, incluindo os requisitos de Uso Limitado (Limited Use). Os dados nunca são vendidos, usados para publicidade ou treinamento de IA/ML.
            </li>
            <li>
              <strong>Proxy seguro sem retenção:</strong> caso uma planilha pública seja usada sem login Google, a requisição passa por <code className="bg-slate-100 px-1 py-0.5 rounded text-[11px] text-slate-700">/api/proxy</code> via <code className="bg-slate-100 px-1 py-0.5 rounded text-[11px] text-slate-700">POST</code> (sem URL na query string), com <code className="bg-slate-100 px-1 py-0.5 rounded text-[11px] text-slate-700">credentials: omit</code>, restrição de domínios Google e <code className="bg-slate-100 px-1 py-0.5 rounded text-[11px] text-slate-700">Cache-Control: no-store, private</code> (sem cache em CDN). <strong>Recomendamos fortemente não usar planilhas com "Qualquer pessoa com o link" para dados de estudantes.</strong>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="font-bold text-slate-800 text-sm mb-1.5 flex items-center gap-2">
            <Database className="w-4 h-4 text-indigo-600" />
            4. Armazenamento no Navegador e Computadores Compartilhados
          </h4>
          <p className="text-xs text-slate-600">
            Nenhum dado é salvo no navegador antes do seu aceite. Após a confirmação, salvamos apenas os links configurados, nomes de períodos e o registro versionado do aceite. No <strong>Modo Computador Compartilhado</strong>, nada é salvo em <code className="bg-slate-100 px-1 py-0.5 rounded text-[11px] text-slate-700">localStorage</code> (apenas <code className="bg-slate-100 px-1 py-0.5 rounded text-[11px] text-slate-700">sessionStorage</code>, apagado ao fechar a aba ou por inatividade). Não utilizamos cookies de publicidade ou rastreamento de terceiros.
          </p>
        </div>

        <div>
          <h4 className="font-bold text-slate-800 text-sm mb-1.5 flex items-center gap-2">
            <FileWarning className="w-4 h-4 text-amber-600" />
            5. Exportações (PDF, DOCX, Excel) e Modo Privacidade
          </h4>
          <p className="text-xs text-slate-600">
            Relatórios exportados (PDF, DOCX, XLSX ou impressões) são gerados localmente no seu dispositivo e passam à guarda da escola/educador. Em computadores compartilhados, exclua os arquivos da pasta de Downloads após o uso. Para projeções em reuniões ou conselhos, ative o <strong>Modo Privacidade</strong> no topo do painel para mascarar os nomes dos estudantes.
          </p>
        </div>

        <div>
          <h4 className="font-bold text-slate-800 text-sm mb-1.5 flex items-center gap-2">
            <Globe className="w-4 h-4 text-sky-600" />
            6. Transferência Internacional de Dados (Art. 33)
          </h4>
          <p className="text-xs text-slate-600">
            A interface web e o proxy transitório são hospedados na infraestrutura da <strong>Vercel Inc.</strong> e a leitura autenticada utiliza APIs do <strong>Google LLC</strong>, ambos com servidores localizados nos Estados Unidos e cláusulas contratuais padrão de proteção de dados. Nenhuma cópia persistente dos dados escolares é mantida pela plataforma TutorDash.
          </p>
        </div>

        <div>
          <h4 className="font-bold text-slate-800 text-sm mb-1.5 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-rose-600" />
            7. Direitos dos Titulares (Art. 18) e Revogação
          </h4>
          <p className="text-xs text-slate-600">
            Estudantes e responsáveis legais podem exercer seus direitos de confirmação, acesso, correção ou eliminação diretamente junto à <strong>unidade escolar / secretaria controladora</strong> (origem oficial das planilhas). O usuário docente pode revogar este aceite, encerrar o login Google e limpar 100% dos dados locais/sessão a qualquer momento em <em>Configurações → Limpar dados locais</em>.
          </p>
        </div>

        <div className="p-3.5 bg-blue-50/60 rounded-2xl border border-blue-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider mb-0.5">
              Canal de Atendimento LGPD e Suporte Técnico (Art. 41)
            </h4>
            <p className="text-xs text-slate-600">
              Para solicitações de privacidade, segurança ou dúvidas técnicas sobre a ferramenta:
            </p>
            {contactEmail && (
              <p className="text-xs font-bold text-blue-700 mt-1 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" />
                <a href={`mailto:${contactEmail}`} className="underline underline-offset-2">
                  {contactEmail}
                </a>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {contactEmail && (
              <a
                href={`mailto:${contactEmail}?subject=LGPD%20-%20TutorDash`}
                className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 rounded-xl font-bold text-xs transition-all shadow-xs cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                E-mail LGPD
              </a>
            )}
            <a
              href="https://wa.me/5515991497579"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 bg-[#25D366] hover:bg-[#20bd5a] text-white px-3.5 py-1.5 rounded-xl font-bold text-xs transition-all shadow-xs cursor-pointer"
            >
              Suporte via WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

const PrivacyPolicyModal = ({ isOpen, onClose, standalone = false }) => {
  if (standalone) {
    return (
      <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-slate-900">
                  Termos de Uso e Política de Privacidade — TutorDash
                </h1>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Conformidade com a LGPD (Lei nº 13.709/2018) • Política Pública Oficial
                </p>
              </div>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Voltar ao App
              </button>
            )}
          </div>
          <div className="p-6 sm:p-8">
            <PrivacyPolicyContent />
          </div>
        </div>
      </div>
    );
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-[110] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-100 flex flex-col max-h-[88vh] overflow-hidden">
        {/* Top header */}
        <div className="p-6 pb-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-800">Termos de Uso e Privacidade</h3>
              <p className="text-xs text-slate-500 font-medium">Conformidade com a LGPD (Lei nº 13.709/2018)</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto">
          <PrivacyPolicyContent />
        </div>

        {/* Footer */}
        <div className="p-4 sm:px-6 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
          <a
            href="/privacidade"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-blue-600 hover:text-blue-800 underline underline-offset-2"
          >
            Abrir página pública (/privacidade)
          </a>
          <button
            onClick={onClose}
            className="px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-xl transition-all shadow-sm cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};

export default PrivacyPolicyModal;
