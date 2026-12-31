import { useId, useState } from 'react';
import { useGrowth } from './shared';
import { useEvidence } from './Evidence';
import c from './charts.module.css';

const paths = {
  phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm4 16h2',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2',
  signup: 'M15 20v-1a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v1M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0Zm6 0v7m-3.5-3.5h7',
  wallet: 'M20 9V7H5a2 2 0 0 1 0-4h13v4M3 5v13a2 2 0 0 0 2 2h15v-4m1-5h-5a2.5 2.5 0 1 0 0 5h5zM16 13.5h.2',
  attempts: 'M2 12h5l3-9 4 18 3-9h5',
  reasons: 'M5 17v-6m7 6V4m7 13V8M2 21h20',
  down: 'm6 9 6 6 6-6',
  arrow: 'M4 12h15m-6-6 6 6-6 6'
};

export function ChartIcon({ kind }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[kind]} />
    </svg>
  );
}

export function ChartTitle({ kind, children }) {
  return (
    <h3 className={c.title}>
      <span data-kind={kind}>
        <ChartIcon kind={kind} />
      </span>
      {children}
    </h3>
  );
}

// Heights share the signup denominator. Conversion labels use the preceding step.
export function SignupFlow({ summary, complete = true, signupLabel }) {
  const { t, n } = useGrowth();
  const { ratio } = useEvidence();
  const { signups, attempted, activated } = summary;
  const stages = [
    [signupLabel || t('Signups', 'Inscriptions'), signups],
    [t('Attempted transactions', 'Tentatives de transaction'), attempted],
    [t('Successful transactions', 'Transactions réussies'), activated]
  ];
  const id = useId();
  const valid = signups > 0 && attempted != null && activated != null && signups >= attempted && attempted >= activated;
  const y1 = valid ? 100 - (100 * attempted) / signups : 0;
  const y2 = valid ? 100 - (100 * activated) / signups : 0;
  return (
    <div className={c.flow}>
      <div className={c.stages}>
        {stages.map(([label, count], index) => (
          <div key={label}>
            <span>{label}</span>
            <div className={c.accountCount}>
              <b>{n(count)}</b>
              {count != null && (count === 1 ? t('account', 'compte') : t('accounts', 'comptes'))}
            </div>
            {index > 0 && complete && (
              <small>
                {ratio(count, stages[index - 1][1])}{' '}
                {stages[index - 1][1] > 0 &&
                  count != null &&
                  (index === 1 ? t('of signups', 'des inscrits') : t('of those who tried', 'des inscrits ayant essayé'))}
              </small>
            )}
          </div>
        ))}
      </div>
      {valid && (
        <svg aria-hidden="true" viewBox="0 0 600 100" preserveAspectRatio="none">
          <defs>
            <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor="var(--sea-light)" />
              <stop offset="50%" stopColor="var(--sea)" />
              <stop offset="100%" stopColor="var(--pine)" />
            </linearGradient>
          </defs>
          <path
            d={
              'M0 0 H106 C190 0 202 ' + y1 + ' 290 ' + y1 + ' H310 C395 ' + y1 + ' 403 ' + y2 + ' 495 ' + y2 + ' H600 V100 H0 Z'
            }
            fill={'url(#' + id + ')'}
          />
          {[200, 400].map((x) => (
            <line key={x} x1={x} x2={x} y1="0" y2="100" stroke="var(--surface)" strokeWidth="3" />
          ))}
        </svg>
      )}
    </div>
  );
}

function isPartition(items, total) {
  return (
    total > 0 &&
    items.every((item) => Number.isSafeInteger(item.value) && item.value >= 0) &&
    items.reduce((sum, item) => sum + item.value, 0) === total
  );
}

// Keep zero and unknown counts in the legend. Draw a ring only for a complete partition.
export function BreakdownRing({ items, total, center, caption }) {
  const { n, rate } = useGrowth();
  const [focus, setFocus] = useState(null);
  const complete = isPartition(items, total);
  const active = complete && items.find((item) => item.key === focus);
  let offset = 0;
  return (
    <div className={c.breakdown}>
      <div className={c.donut}>
        <svg aria-hidden="true" viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="50" fill="none" stroke="var(--border)" strokeWidth="15" />
          {complete &&
            items.map(({ key, value, tone }) => {
              const portion = (value * 100) / total;
              const start = offset;
              offset += portion;
              if (!value) return null;
              const gap = portion === 100 ? 0 : Math.min(0.62, portion * 0.16);
              return (
                <circle
                  key={key}
                  pathLength="100"
                  cx="60"
                  cy="60"
                  r="50"
                  fill="none"
                  transform="rotate(-90 60 60)"
                  stroke={'var(--' + tone + ')'}
                  opacity={!active || active.key === key ? 1 : 0.4}
                  strokeWidth={active?.key === key ? 18 : 15}
                  strokeDasharray={portion - gap + ' ' + (100 - portion + gap)}
                  strokeDashoffset={-start - gap / 2}
                />
              );
            })}
        </svg>
        <div aria-live="polite">
          <b>{active ? rate(active.value, total) : center}</b>
          <small>{active ? active.label : caption}</small>
        </div>
      </div>
      <div className={c.legend} onMouseLeave={() => setFocus(null)}>
        {items.map(({ key, label, tone, value }) => (
          <button
            type="button"
            key={key}
            disabled={!complete}
            aria-label={label + ' · ' + n(value) + (complete ? ' · ' + rate(value, total) : '')}
            aria-pressed={active?.key === key}
            onMouseEnter={() => setFocus(key)}
            onFocus={() => setFocus(key)}
            onClick={() => setFocus(key)}
            onBlur={() => setFocus(null)}
          >
            <i style={{ background: 'var(--' + tone + ')' }} />
            {label}
            <b>{n(value)}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Measure({ value, total, tone = 'sea' }) {
  const width = total > 0 && value != null ? Math.min(100, (100 * value) / total) : 0;
  return (
    <span aria-hidden="true" className={c.measure}>
      <i style={{ width: width + '%', background: 'var(--' + tone + ')' }} />
    </span>
  );
}

// Keep partial months outside this series. Never bridge a missing monthly count.
export function MonthlyChart({ data, metric, title }) {
  const { t, n, month } = useGrowth();
  const id = useId();
  const [chosen, setChosen] = useState(null);
  const last = data.length - 1;
  const index = chosen == null ? last : Math.min(chosen, last);
  const current = data[index];
  const highest = Math.max(1, ...data.map((row) => row[metric] ?? 0));
  const step = Math.pow(10, Math.floor(Math.log10(highest)));
  const top = Math.ceil(highest / Math.max(2, step)) * Math.max(2, step);
  const x = (i) => (last > 0 ? (100 * i) / last : 50);
  const y = (row) => 100 - (100 * row[metric]) / top;
  const groups = [];
  data.forEach((row, i) => {
    if (row[metric] == null) return;
    if (!i || data[i - 1][metric] == null) groups.push([]);
    groups.at(-1).push([x(i), y(row)]);
  });
  const tickEvery = Math.ceil(data.length / 6);
  return (
    <div className={c.months}>
      <div className={c.readout} aria-live="polite">
        <span>{month(current.month)}</span>
        <b>{n(current[metric])}</b> {title}
      </div>
      <div className={c.axis}>
        <div aria-hidden="true">
          {[top, top / 2, 0].map((value) => (
            <span key={value}>{n(value)}</span>
          ))}
        </div>
        <div className={c.plot}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--sea)" stopOpacity=".33" />
                <stop offset="1" stopColor="var(--sea)" stopOpacity=".025" />
              </linearGradient>
            </defs>
            {groups.map((points) => {
              const path = 'M' + points.map((pair) => pair.join(' ')).join(' L');
              return (
                <g key={points[0][0]}>
                  <path d={path + ' V100 H' + points[0][0] + ' Z'} fill={'url(#' + id + ')'} />
                  <path
                    d={path}
                    fill="none"
                    stroke="var(--sea)"
                    vectorEffect="non-scaling-stroke"
                    strokeWidth="3"
                    strokeLinejoin="round"
                  />
                </g>
              );
            })}
          </svg>
          <div className={c.cursor} style={{ left: x(index) + '%' }} />
          {data.map((row, i) => (
            <div key={row.month} className={c.point} style={{ left: x(i) + '%' }} data-active={index === i}>
              {row[metric] != null && <i style={{ top: y(row) + '%' }} />}
              {(i === last || (i % tickEvery === 0 && last - i >= tickEvery)) && (
                <span data-compact={i === 0 || i === last || i === Math.floor(last / 2)}>{month(row.month)}</span>
              )}
            </div>
          ))}
          <input
            type="range"
            min="0"
            max={last}
            value={index}
            aria-label={t('Inspect a month', 'Examiner un mois')}
            aria-valuetext={month(current.month) + ' · ' + n(current[metric]) + ' ' + title}
            onChange={(event) => setChosen(Number(event.target.value))}
            onPointerMove={(event) => {
              if (event.pointerType !== 'mouse') return;
              const bounds = event.currentTarget.getBoundingClientRect();
              setChosen(Math.min(last, Math.max(0, Math.round((last * (event.clientX - bounds.left)) / bounds.width))));
            }}
          />
        </div>
      </div>
    </div>
  );
}

export function Rankings({ rows, labels }) {
  const { t, n } = useGrowth();
  const [all, setAll] = useState(false);
  const sorted = rows.slice().sort((a, b) => (b.values[0] ?? -1) - (a.values[0] ?? -1));
  const highest = Math.max(0, ...sorted.flatMap((row) => row.values.map((v) => v ?? 0)));
  if (!rows.length) return null;
  return (
    <div className={c.ranking}>
      <div className={c.keys}>
        {labels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      {sorted.slice(0, all ? sorted.length : 6).map(({ label, values }, i) => (
        <div key={i} className={c.pair}>
          <b>{label}</b>
          {values.map((value, k) => (
            <div key={k}>
              <Measure value={value} total={highest} tone={k === 0 ? 'sea' : 'slate'} />
              <strong>
                <span className={c.sr}>{labels[k]} </span>
                {n(value)}
              </strong>
            </div>
          ))}
        </div>
      ))}
      {rows.length > 6 && (
        <button className={c.action} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t('Show top 6', 'Voir les 6 premiers') : t('Show all', 'Tout afficher') + ' (' + n(rows.length) + ')'}
        </button>
      )}
    </div>
  );
}

export function StackedCounts({ items, total, formatValue }) {
  const { n } = useGrowth();
  const format = formatValue ?? n;
  return (
    <div className={c.stackChart}>
      {isPartition(items, total) && (
        <div aria-hidden="true" className={c.segments}>
          {items.map(({ key, tone, value }) =>
            value > 0 ? <span key={key} style={{ flex: value, background: 'var(--' + tone + ')' }} /> : null
          )}
        </div>
      )}
      <div className={c.segmentKey}>
        {items.map(({ key, tone, label, value }) => (
          <div key={key}>
            <span style={{ background: 'var(--' + tone + ')' }} />
            {label}
            <b>{format(value)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

// Separate the contributions to net growth from the two absolute totals.
export function ActivityChange({ totals }) {
  const { t, n } = useGrowth();
  const { previous_active: previous, first_success: first, returned, lapsed, active } = totals;
  const peak = previous + first + returned;
  if (![previous, first, returned, lapsed, active].every(Number.isFinite) || peak - lapsed !== active || !peak)
    return <small>{t('No comparable activity', 'Aucune activité comparable')}</small>;
  const bars = [
    [t('Previous', 'Avant'), 0, previous, 'slate', ''],
    [t('First use', 'Premiers succès'), previous, first, 'sea', '+'],
    [t('Returned', 'Retours'), previous + first, returned, 'sky', '+'],
    [t('Lapsed', 'Inactifs'), active, lapsed, 'coral', '−'],
    [t('Current', 'Après'), 0, active, 'pine', '']
  ];
  return (
    <div className={c.waterfall}>
      {bars.map(([label, base, count, tone, sign], index) => (
        <div key={label}>
          <b>
            {count ? sign : ''}
            {n(count)}
          </b>
          <div>
            <i
              style={{
                bottom: (base * 100) / peak + '%',
                height: (count * 100) / peak + '%',
                background: 'var(--' + tone + ')'
              }}
            />
            {index < bars.length - 1 && <span style={{ bottom: ((base + (sign === '−' ? 0 : count)) * 100) / peak + '%' }} />}
          </div>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}
