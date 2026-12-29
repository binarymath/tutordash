import React, { useState, useEffect } from 'react';
import PrivacyPolicyModal from './PrivacyPolicyModal';
import { saveLgpdConsent } from '../utils/privacyStorage';

const LgpdBanner = ({ onAccept }) => {
  const [isVisible, setIsVisible] = useState(false);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setIsVisible(true), 50);
    return () => clearTimeout(t);
  }, []);

  const handleAccept = () => {
    setIsFadingOut(true);
    try {
      saveLgpdConsent({ sharedMode: false });
    } catch (e) {
      console.warn('Falha ao salvar o consentimento da LGPD', e);
    }

    setTimeout(() => {
      onAccept({ sharedMode: false });
    }, 350);
  };

  return (
    <>
      <div
        className={`fixed bottom-0 left-0 right-0 z-[100] bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-10px_40px_-10px_rgba(0,0,0,0.1)] transition-all duration-300 ease-out ${
          isVisible && !isFadingOut
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
      >
        <div className="w-full px-6 md:px-8 py-5 md:py-6 flex flex-col md:flex-row items-center gap-5">
          <p className="flex-1 text-xs md:text-sm text-slate-600 font-medium leading-relaxed">
            Ao utilizar o TutorDash, você declara estar ciente de que os dados tratados nesta plataforma destinam-se exclusivamente à finalidade pedagógica e ao acompanhamento escolar, em respeito à LGPD.{' '}
            <button
              type="button"
              onClick={() => setShowPolicyModal(true)}
              className="text-blue-600 hover:text-blue-800 underline underline-offset-2 font-semibold transition-colors cursor-pointer"
            >
              Ver termos de uso e privacidade
            </button>
            .
          </p>
          <button
            type="button"
            onClick={handleAccept}
            className="shrink-0 w-full md:w-auto bg-blue-600 hover:bg-blue-700 text-white px-7 py-3 rounded-2xl font-bold text-sm transition-all shadow-md active:scale-[0.98] cursor-pointer"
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
