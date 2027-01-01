import { useState } from 'react';
import { exampleHtml } from '@/lib/growth-follow-up-examples';
import { Dialog, useGrowth } from './shared';
import s from './growth.module.css';

export function DownloadExamples() {
  const { t } = useGrowth();
  function download() {
    const link = document.createElement('a');
    link.download = 'follow-up-messages.html';
    link.href = URL.createObjectURL(new Blob([exampleHtml()], { type: 'text/html;charset=utf-8' }));
    try {
      link.click();
    } finally {
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
  }
  return (
    <button className='btn-neutral' type='button' onClick={download}>
      {t('Download message examples', 'Télécharger les exemples')} · HTML
    </button>
  );
}

// Always use the actual plan copy, including partial edits and locked steps.
export function MessagePreview({ plan, starts }) {
  const { locale, t, label } = useGrowth();
  const [language, setLanguage] = useState(null);
  const title = t('Preview messages', 'Aperçu des messages');
  const languages = ['en', 'fr'].filter((key) => plan.steps.some((step) => step.messages[key]));
  return (
    <>
      <button
        className='btn-neutral btn-sm'
        type='button'
        disabled={!languages.length}
        onClick={() => setLanguage(languages.includes(locale) ? locale : languages[0])}
      >
        {title}
      </button>
      {language && (
        <Dialog heading={title} close={() => setLanguage(null)}>
          <div className={s.between}>
            <strong>{plan.name || t('New plan', 'Nouveau plan')}</strong>
            <div className={s.segment}>
              {languages.map((key) => (
                <button
                  key={key}
                  type='button'
                  lang={key}
                  onClick={() => setLanguage(key)}
                  aria-pressed={key === language}
                >
                  {label(key)}
                </button>
              ))}
            </div>
          </div>
          <small>
            {plan.perSignup
              ? t(
                  'Each day is relative to signup. Dates show the earliest opening in UTC.',
                  'Jours depuis l’inscription. Les dates indiquent la première ouverture possible en UTC.'
                )
              : t('Dates show when steps open in UTC.', 'Dates d’ouverture en UTC.')}
          </small>
          {plan.steps.map(({ day, messages, channel }, index) => {
            const copy = messages[language];
            return (
              <article className={s.planMessage} key={index}>
                <div>
                  <strong>
                    {t('Day', 'Jour')} {day}
                  </strong>
                  {starts[index] && (
                    <small>
                      {new Date(starts[index]).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' })}
                    </small>
                  )}
                  <span className={s.planChannel} data-channel={channel}>
                    {label(channel === 'PUSH' ? 'PUSH_PAIR' : channel)}
                  </span>
                </div>
                {copy ? (
                  <div>
                    <h3 lang={language}>{copy.subject || '—'}</h3>
                    <p lang={language}>{copy.body || '—'}</p>
                    <small>
                      {t('Destination', 'Destination')} · {label(copy.route)}
                    </small>
                  </div>
                ) : (
                  <small>
                    {t('This language is off for this step.', 'Cette langue est désactivée pour cette étape.')}
                  </small>
                )}
              </article>
            );
          })}
        </Dialog>
      )}
    </>
  );
}
