import { Fragment, useState } from 'react';
import { cohortWindows, percent } from '@/lib/growth';
import { useGrowth } from './shared';
import { GrowthInfo } from './GrowthInfo';
import { StackedCounts } from './GrowthCharts';
import s from './growth.module.css';
import r from './retention.module.css';

const shades = [0, 5, 10, 20, 40, 100];

function Breakdown({ row, period, month }) {
  const { t, n } = useGrowth();
  const { active, base, days, label, description } = period;
  const waiting = row.signups - base;
  const items = [
    { key: 'active', label: t('Successful transaction', 'Transaction réussie'), value: active, tone: 'sea' },
    {
      key: 'other',
      label: t('No successful transaction', 'Aucune transaction réussie'),
      value: base - active,
      tone: 'slate'
    }
  ];
  const counted = t('Accounts counted', 'Comptes pris en compte');
  return (
    <div className={r.detail} aria-live="polite" aria-atomic="true">
      <h3>
        {month} · <span>{label}</span>
      </h3>
      <strong>{period.value}</strong>
      <p>
        {t(
          `${n(active)} of ${n(base)} ${base === 1 ? 'account' : 'accounts'} completed a transaction ${description}.`,
          `${n(active)} ${active > 1 ? 'comptes' : 'compte'} sur ${n(base)} ${active > 1 ? 'ont' : 'a'} réussi une transaction ${description}.`
        )}
      </p>
      <StackedCounts total={base} items={items} />
      <div className={r.counts}>
        <div>
          {t('Signups', 'Inscriptions')} <b>{n(row.signups)}</b>
        </div>
        <div>
          {t(`Under ${days} days old`, `Moins de ${days} jours`)}{' '}
          <b>
            {waiting > 0 && '−'}
            {n(waiting)}
          </b>
        </div>
        <div>
          <span>
            {counted}
            <GrowthInfo term="retentionBase" label={counted} />
          </span>{' '}
          <b>{n(base)}</b>
        </div>
      </div>
    </div>
  );
}

export function Retention({ cohorts, monthly = [], compact }) {
  const { t, n, month, locale, rate } = useGrowth();
  const [selection, setSelection] = useState(null);
  const title = t(
    'How many accounts were active after signup?',
    'Combien de comptes ont été actifs après l’inscription ?'
  );
  const mapTitle = t('Activity by signup month', 'Activité par mois d’inscription');
  const signupLabel = t('Signups', 'Inscrits');
  const waiting = t('Still observing', 'Observation en cours');
  const windows = [
    {
      days: 7,
      label: t('First 7 days', '7 premiers jours'),
      description: t('within 7 days of signup', 'dans les 7 jours suivant l’inscription')
    },
    {
      days: 60,
      label: t('Days 30–59', 'Jours 30–59'),
      description: t('between days 30 and 59 after signup', 'entre les jours 30 et 59 après l’inscription')
    },
    {
      days: 90,
      label: t('Days 60–89', 'Jours 60–89'),
      description: t('between days 60 and 89 after signup', 'entre les jours 60 et 89 après l’inscription')
    }
  ];
  const periods = cohortWindows.map(([term, denominator], index) => ({
    term,
    denominator,
    ...windows[index]
  }));
  function observation(period, active, base) {
    const pct = percent(active, base);
    // Keep a small number of observed successes distinct from a measured zero.
    const value = pct > 0 && pct < 0.1 ? '<' + n(0.1, 1) + '%' : rate(active, base);
    return { ...period, active: Number(active), base: Number(base), pct, value };
  }
  const monthFormat = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const rows = cohorts.map((row) => ({
    ...row,
    title: monthFormat.format(new Date(row.cohort + '-01T00:00:00Z')),
    partial: monthly.some((m) => m.month === row.cohort && m.partial),
    cells: periods.map((period) => observation(period, row[period.term], row[period.denominator]))
  }));
  if (!rows.length)
    return (
      <section className={s.card}>
        <h2>{mapTitle}</h2>
        <p>
          {t('No signups match these dates and filters.', 'Aucune inscription ne correspond à ces dates et filtres.')}
        </p>
      </section>
    );

  // Pool the account counts in each window. Signup months can have very different sizes.
  const totals = periods.map((period, index) => {
    let active = 0;
    let base = 0;
    for (const row of rows) {
      const cell = row.cells[index];
      if (cell.pct == null) continue;
      active += cell.active;
      base += cell.base;
    }
    return observation(period, active, base);
  });
  const selected = rows.find((row) => row.cohort === selection?.cohort && row.cells[selection.index].pct != null);
  // Start with a recent example of later activity, or the first week for newer populations.
  const example = rows.findLast((row) => row.cells[1].pct != null);
  const firstWeek = rows.findLast((row) => row.cells[0].pct != null);
  const current = selected ?? (compact ? null : example ?? firstWeek);
  const index = selected ? selection.index : example ? 1 : 0;
  const detail = current && <Breakdown row={current} period={current.cells[index]} month={current.title} />;

  return (
    <div className={r.retention}>
      <section className={s.card}>
        <div>
          <h2>
            {title}
            <GrowthInfo term="retention" label={title} />
          </h2>
          <p>
            {t(
              'Active means at least one successful transaction in a period. Each rate combines accounts across signup months once they’ve had the full period.',
              'Une transaction réussie suffit pour être actif. Chaque taux regroupe les comptes ayant atteint la fin de la période, tous mois d’inscription confondus.'
            )}
          </p>
        </div>
        <div className={r.summary}>
          {totals.map(({ term, label, active, base, pct, value }) => (
            <div key={term} className={r.stat}>
              <span
                className={r.ring}
                aria-hidden="true"
                data-empty={pct == null}
                style={{ '--share': (pct ?? 0) + '%' }}
              />
              <div>
                <b>
                  {label}
                  <GrowthInfo term={term} label={label} />
                </b>
                <strong>{value}</strong>
                <small>
                  {pct == null
                    ? waiting
                    : t(
                        `${n(active)} of ${n(base)} ${base === 1 ? 'account' : 'accounts'}`,
                        `${n(active)} sur ${n(base)} ${base === 1 ? 'compte' : 'comptes'}`
                      )}
                </small>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className={s.card}>
        <div className={s.between}>
          <div>
            <h2>
              {mapTitle}
              <GrowthInfo term="retentionMap" label={mapTitle} />
            </h2>
            <p>
              {firstWeek
                ? t(
                    'Select a percentage to see how it was calculated.',
                    'Sélectionnez un pourcentage pour voir son calcul.'
                  )
                : t('No account has reached 7 days yet.', 'Aucun compte n’a encore atteint 7 jours.')}
            </p>
          </div>
          <div className={r.legend}>
            <span>
              {t('Lower', 'Faible')}{' '}
              {shades.map((v, i) => (
                <i key={v} data-level={i} />
              ))}{' '}
              {t('Higher', 'Élevé')}
            </span>
            <span>
              <i className={r.blank} />
              {waiting}
            </span>
          </div>
        </div>
        <div className={r.layout}>
          <table className={r.map} aria-label={mapTitle}>
            <thead>
              <tr>
                <th scope="col">
                  {signupLabel}
                  <GrowthInfo term="signupMonth" label={signupLabel} />
                </th>
                {periods.map(({ term, label }) => (
                  <th scope="col" key={term}>
                    {label}
                    <GrowthInfo term={term} label={label} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <Fragment key={row.cohort}>
                  <tr>
                    <th scope="row">
                      <span className={r.long}>{row.title}</span>
                      <span className={r.short}>{month(row.cohort)}</span>
                      <small>
                        {n(row.signups)}
                        {row.partial && t(' · Partial', ' · Partiel')}
                      </small>
                    </th>
                    {row.cells.map(({ term, label, pct, active, base, value }, i) => {
                      if (pct == null) return <td key={term} className={r.blank} aria-label={waiting} />;
                      const amount = n(active) + ' / ' + n(base);
                      const chosen = current === row && index === i;
                      return (
                        <td key={term}>
                          <button
                            type="button"
                            className={r.cell}
                            data-level={shades.findIndex((limit) => pct <= limit)}
                            aria-label={[row.title, label, value, amount].join(', ')}
                            aria-pressed={chosen}
                            onClick={() => setSelection(compact && chosen ? null : { cohort: row.cohort, index: i })}
                          >
                            <b>{value}</b>
                            <small>{amount}</small>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                  {compact && current === row && (
                    <tr className={r.inline}>
                      <td colSpan={4}>{detail}</td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          {!compact && detail && <div className={r.side}>{detail}</div>}
        </div>
      </section>
    </div>
  );
}
