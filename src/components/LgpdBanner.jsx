import React, { useState, useEffect } from 'react';
import PrivacyPolicyModal from './PrivacyPolicyModal';
import { saveLgpdConsent } from '../utils/privacyStorage';

const LgpdBanner = ({ onAccept }) => {
  const [isVisible, setIsVisible] = useState(false);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [sharedMode, setSharedMode] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setIsVisible(true), 50);
    return () => clearTimeout(t);
  }, []);

  const handleAccept = () => {
    setIsFadingOut(true);
    try {
      saveLgpdConsent({ sharedMode });
    } catch (e) {
      console.warn('Falha ao salvar o consentimento da LGPD', e);
    }

    setTimeout(() => {
      onAccept({ sharedMode });
    }, 350);
  };

  return (
    <>
      <div
        className={`fixed bottom-0 left-0 right-0 z-[100] bg-white border-t border-slate-200 shadow-[0_-10px_40px_-10px_rgba(0,0,0,0.1)] transition-opacity duration-500 ease-in-out ${
          isVisible && !isFadingOut ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="w-full px-6 md:px-8 py-5 md:py-6 flex flex-col lg:flex-row items-start lg:items-center gap-4">
          <div className="flex-1 space-y-2.5">
            <p className="text-xs md:text-sm text-slate-600 font-medium leading-relaxed">
              O TutorDash processa planilhas escolares localmente no seu navegador, sem banco de dados próprio de estudantes, em conformidade com a LGPD (Lei nº 13.709/2018). Nenhum dado é gravado neste navegador antes da sua ciência.{' '}
              <button
                type="button"
                onClick={() => setShowPolicyModal(true)}
                className="text-blue-600 hover:text-blue-800 underline underline-offset-2 font-semibold transition-colors cursor-pointer"
              >
                Ver termos de uso e privacidade
              </button>
              .
            </p>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 font-semibold cursor-pointer select-none bg-slate-50 border border-slate-200/80 px-3 py-1.5 rounded-xl">
              <input
                type="checkbox"
                checked={sharedMode}
                onChange={(e) => setSharedMode(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                Estou em computador compartilhado (não salvar links em localStorage; encerrar ao fechar a aba)
              </span>
            </label>
          </div>
          <button
            type="button"
            onClick={handleAccept}
            className="shrink-0 w-full lg:w-auto bg-blue-600 hover:bg-blue-700 text-white px-7 py-3 rounded-2xl font-bold text-sm transition-all shadow-md active:scale-[0.98] cursor-pointer"
          >
            Ciente e Aceito
          </button>
        </div>
      </div>

      <PrivacyPolicyModal
        isOpen={showPolicyModal}
        onClose={() => setShowPolicyModal(false)}
      />
    </>
  );
};

export default LgpdBanner;
