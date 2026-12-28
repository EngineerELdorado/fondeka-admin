import { useState } from 'react';
import { shiftDay } from '@/lib/growth-journeys';
import { validPeriod, weekRanges } from '@/lib/growth-diagnostics';
import { Dialog, useGrowth } from './shared';
import s from './growth.module.css';

export function ReportDates({ period, apply }) {
  const { t, locale } = useGrowth();
  const today = new Date().toISOString().slice(0, 10);
  const recent = (days) => ({ from: shiftDay(today, -days), through: shiftDay(today, -1) });
  const [draft, setDraft] = useState(null);
  const valid = draft && validPeriod(draft, today);
  const title = t('Date range', 'Période');
  const label = period && weekRanges(null, locale, period).latest;
  function save(dates) {
    apply(dates);
    setDraft(null);
  }
  return (
    <>
      <button
        type="button"
        className={period ? 'btn-primary btn-sm' : 'btn-neutral btn-sm'}
        aria-haspopup="dialog"
        aria-label={label ? title + ' · ' + label : title}
        onClick={() => setDraft(period || recent(30))}
      >
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M7 3v4m10-4v4M3 11h18" />
        </svg>
        {label || title}
      </button>
      {draft && (
        <Dialog heading={title} close={() => setDraft(null)} compact>
          <form
            className={s.stack}
            onSubmit={(event) => {
              event.preventDefault();
              if (valid) save(draft);
            }}
          >
            <div className={s.row}>
              {[7, 30, 90].map((days) => (
                <button type="button" className="btn-neutral btn-sm" key={days} onClick={() => setDraft(recent(days))}>
                  {t('Last ' + days + ' days', days + ' derniers jours')}
                </button>
              ))}
            </div>
            <div className={s.fields}>
              {['from', 'through'].map((key) => (
                <label key={key}>
                  {key === 'from' ? t('From', 'Du') : t('Through', 'Au')}
                  <input
                    type="date"
                    required
                    max={today}
                    value={draft[key]}
                    onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                  />
                </label>
              ))}
            </div>
            <small>
              {t('Both dates included · UTC · Up to 24 calendar months', 'Dates incluses · UTC · 24 mois civils maximum')}
            </small>
            <div aria-live="polite">
              {valid ? (
                <small>
                  {t('Compared with', 'Comparaison avec')} {weekRanges(null, locale, draft).prior}
                </small>
              ) : (
                <p role="alert">
                  {t(
                    'Choose a valid range ending today or earlier.',
                    'Choisissez une période valide se terminant au plus tard aujourd’hui.'
                  )}
                </p>
              )}
            </div>
            <div className={s.between}>
              <button type="button" className={s.link} onClick={() => save(null)}>
                {t('Default dates', 'Dates par défaut')}
              </button>
              <button className="btn-primary" type="submit" disabled={!valid}>
                {t('Apply dates', 'Appliquer les dates')}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
