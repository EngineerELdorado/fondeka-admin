import { useGrowth } from './shared';
import s from './growth.module.css';

export function ReportFacts({ asOf, basis, observation, days, start, end, exclusive = false }) {
  const { t, date, locale } = useGrowth();
  const day = (value) =>
    new Date(value).toLocaleDateString(locale, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const labels = [
    [t('As of', 'Données au'), asOf ? date(asOf) : '—'],
    [t('Time basis', 'Base temporelle'), basis],
    [
      t('Observation window complete?', 'Observation terminée ?'),
      [days && days + ' ' + t('days', 'jours'), observation].filter(Boolean).join(' · ') || '—'
    ]
  ];
  if (start && end) {
    labels.push(
      [t('Cohort start', 'Début de cohorte'), day(start)],
      [exclusive ? t('Cohort end (exclusive)', 'Fin de cohorte (exclue)') : t('Cohort end', 'Fin de cohorte'), day(end)]
    );
  }
  return (
    <dl className={s.reportFacts}>
      {labels.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
