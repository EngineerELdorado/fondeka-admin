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
  const [showConsents, setShowConsents] = useState(false);
  const [status, setStatus] = useState('loading');
  const busy = status === 'loading' || status === 'saving';

  const changes = {};
  if (saved && saved.forcePhoneVerificationBeforeNextStep !== verifyPhone) {
    changes.forcePhoneVerificationBeforeNextStep = verifyPhone;
  }
  if (typeof saved?.showSignupConsents === 'boolean' && saved.showSignupConsents !== showConsents) {
    changes.showSignupConsents = showConsents;
  }

  async function request(save = false) {
    setStatus(save ? 'saving' : 'loading');
    try {
      const config = await (save
        ? api.registrationPolicyConfig.update(changes)
        : api.registrationPolicyConfig.get());
      if (typeof config?.forcePhoneVerificationBeforeNextStep !== 'boolean') throw Error();
      if (save && Object.keys(changes).some(key => config[key] !== changes[key])) throw Error();
      setSaved(config);
      setVerifyPhone(config.forcePhoneVerificationBeforeNextStep);
      setShowConsents(config.showSignupConsents === true);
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
              <h2>{t('Signup settings', 'Paramètres d’inscription')}</h2>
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
              disabled={busy || !Object.keys(changes).length}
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
        <label className={s.phone}>
          <input
            type="checkbox"
            name="showSignupConsents"
            checked={showConsents}
            disabled={busy || typeof saved?.showSignupConsents !== 'boolean'}
            onChange={(event) => {
              setShowConsents(event.target.checked);
              setStatus('');
            }}
          />
          <span>
            {t('Show consent checkboxes at signup', 'Afficher les cases de consentement à l’inscription')}
            <br />
            <small>
              {t(
                'When shown, users must accept the Terms of Use. Marketing emails are optional.',
                'Si les cases sont affichées, l’acceptation des conditions d’utilisation est obligatoire. Les e-mails marketing restent facultatifs.'
              )}
            </small>
          </span>
        </label>
        {status === 'saved' && (
          <div role="status" className={s.success}>
            {t('Signup settings saved.', 'Paramètres d’inscription enregistrés.')}
          </div>
        )}
        {status === 'loadError' && (
          <div role="alert" className={s.error}>
            {t(
              'Could not load signup settings. Refresh to retry.',
              'Chargement impossible. Actualisez pour réessayer.'
            )}
          </div>
        )}
        {status === 'saveError' && (
          <div role="alert" className={s.error}>
            {t(
              'Could not save signup settings. Refresh to check the current settings.',
              'Enregistrement impossible. Actualisez pour vérifier les paramètres actuels.'
            )}
          </div>
        )}
      </section>
    </div>
  );
}
