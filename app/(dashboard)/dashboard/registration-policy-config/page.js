'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import TermsEditor from './TermsEditor';
import s from './policy.module.css';

export default function RegistrationPolicyConfigPage() {
  const { adminProfile } = useAuth();
  const { locale } = useLocale();
  const t = (en, fr) => (locale === 'fr' ? fr : en);
  const [saved, setSaved] = useState(null);
  const [verifyPhone, setVerifyPhone] = useState(false);
  const [status, setStatus] = useState('loading');
  const busy = status === 'loading' || status === 'saving';

  async function request(save = false) {
    setStatus(save ? 'saving' : 'loading');
    try {
      const config = await (save
        ? api.registrationPolicyConfig.update({ forcePhoneVerificationBeforeNextStep: verifyPhone })
        : api.registrationPolicyConfig.get());
      const value = config?.forcePhoneVerificationBeforeNextStep;
      if (typeof value !== 'boolean') throw Error();
      setSaved(value);
      setVerifyPhone(value);
      setStatus(save ? 'saved' : '');
    } catch {
      setStatus(save ? 'saveError' : 'loadError');
    }
  }

  useEffect(() => {
    request();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={s.page}>
      <h1>{t('Registration Policy Config', 'Politique d’inscription')}</h1>
      <TermsEditor key={adminProfile?.id} />
      <section className={'card ' + s.panel}>
        <div className={s.line}>
          <div className={s.heading}>
            <div className={s.icon} aria-hidden="true">
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              >
                <rect x="6" y="2" width="12" height="20" rx="3" />
                <path d="M10 5h4M11 19h2" />
              </svg>
            </div>
            <div>
              <h2>{t('Phone verification', 'Vérification du téléphone')}</h2>
              <p>{t('Applies to all new signups.', 'S’applique à toutes les nouvelles inscriptions.')}</p>
            </div>
          </div>
          <div className={s.actions}>
            <button type="button" className="btn-neutral" onClick={() => request()} disabled={busy}>
              {status === 'loading' ? t('Refreshing…', 'Actualisation…') : t('Refresh', 'Actualiser')}
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => request(true)}
              disabled={busy || saved === null || saved === verifyPhone}
            >
              {status === 'saving' ? t('Saving…', 'Enregistrement…') : t('Save', 'Enregistrer')}
            </button>
          </div>
        </div>
        <label className={s.phone}>
          <input
            type="checkbox"
            checked={verifyPhone}
            disabled={busy || saved === null}
            onChange={(event) => {
              setVerifyPhone(event.target.checked);
              setStatus('');
            }}
          />
          {t(
            'Require phone verification before registration continues',
            'Exiger la vérification du téléphone avant de poursuivre l’inscription'
          )}
        </label>
        {status === 'saved' && (
          <div role="status" className={s.success}>
            {t('Phone verification saved.', 'Vérification du téléphone enregistrée.')}
          </div>
        )}
        {status === 'loadError' && (
          <div role="alert" className={s.error}>
            {t(
              'Could not load phone verification. Refresh to retry.',
              'Chargement impossible. Actualisez pour réessayer.'
            )}
          </div>
        )}
        {status === 'saveError' && (
          <div role="alert" className={s.error}>
            {t(
              'Could not save phone verification. Refresh to check the current setting.',
              'Enregistrement impossible. Actualisez pour vérifier le réglage actuel.'
            )}
          </div>
        )}
      </section>
    </div>
  );
}
