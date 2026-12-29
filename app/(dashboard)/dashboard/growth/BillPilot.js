import { checkPeriod, weekRanges } from '@/lib/growth-diagnostics';
import { useCallback, useState } from 'react';
import { isPilotPreview, pilotChannels, pilotRequest } from '@/lib/growth-diagnostics';
import { growth, useGrowth, useRead } from './shared';
import { SocodeeHold } from './SocodeeHold';
import { ChannelStatus } from './Readiness';
import { ReportPickers } from './ReportPickers';
import { ReportFacts } from './ReportFacts';
import { Bar, Rate } from './Evidence';
import s from './growth.module.css';
import d from './diagnostics.module.css';

const reviewLabels = {
  BILLER_UNAVAILABLE: ['Biller unavailable', 'Facturier indisponible'],
  MARKET_DISABLED: ['Market disabled', 'Marché désactivé'],
  CHANNEL_DISABLED: ['Channel disabled', 'Canal désactivé'],
  BILLS_LINK_MISSING: ['Missing approved bills link', 'Lien approuvé vers les factures manquant'],
  NO_REACHABLE_ACCOUNTS: ['No reachable accounts', 'Aucun compte joignable'],
  SET_BASELINE_AND_MINIMUM_LIFT: ['Set a baseline and minimum lift', 'Définir un taux initial et un gain minimal'],
  INSUFFICIENT_SAMPLE: ['Insufficient reach for this sample', 'Portée insuffisante pour cet échantillon'],
  VERIFY_BILLER_JOURNEY: ['Test the biller link and signed-out fallback', 'Tester le lien du facturier avec et sans connexion'],
  REVIEW_SERVICE_HEALTH: ['Check incidents and the payment flow', 'Vérifier les incidents et le parcours de paiement'],
  COORDINATE_LEGACY_REMINDERS: ['Exclude both groups from other reminders', 'Exclure les deux groupes des autres rappels'],
  REQUIRE_SAME_BILLER_CYCLE_MEASUREMENT: [
    'Measure a completed payment for the same biller and meter by cycle end',
    'Mesurer le paiement réussi auprès du même facturier pour le même compteur avant la fin du cycle'
  ]
};

function PilotResults({ preview, readiness }) {
  const { t, n, label, locale } = useGrowth();
  const dates = preview.period && weekRanges(null, locale, preview.period);
  const { counts: c, request: r, minGapDays, maxGapDays, sizing, reviewRequired } = preview;
  const steps = [
    ['repeat_accounts', t('Paid at least twice', 'Au moins deux paiements')],
    ['usable_history', t('Usable history', 'Historique exploitable')],
    ['in_cadence', t('Within interval', 'Dans l’intervalle')],
    ['approaching', t('Expected in 1–3 days', 'Attendus dans 1 à 3 jours')],
    ['recent_reminder', t('Already reminded in 45 days', 'Déjà relancés sur 45 jours')],
    ['before_permissions', t('Before permission checks', 'Avant consentement')],
    ['reachable', t('Reachable', 'Joignables')]
  ];
  return (
    <section className={s.stack} aria-live="polite">
      <div className={s.card}>
        <div className={s.between}>
          <h2>
            {r.biller} · {r.country} · {label(r.channel)} · {r.locale.toUpperCase()}
          </h2>
          <span className={d.team}>{t('Preview only', 'Aperçu uniquement')}</span>
        </div>
        <ReportFacts
          asOf={preview.asOf}
          basis={t('Attempt creation and receipt dates (UTC)', 'Tentatives et dates des reçus (UTC)')}
          observation={
            dates
              ? t('Selected dates · Current reach', 'Période choisie · Portée actuelle')
              : t('Two full weeks · Current reach', 'Deux semaines complètes · Portée actuelle')
          }
        />
        <small>
          {label('REMINDERS')} · {minGapDays}–{maxGapDays} {t('days', 'jours')}
        </small>
        <div className={d.pilotGrid}>
          <div className={s.stack}>
            <div className={s.between}>
              <h3>{t('Accounts', 'Comptes')}</h3>
              <small>
                {t('Median interval (days)', 'Intervalle médian (jours)')} · {n(c.median_typical_days, 1)}
              </small>
            </div>
            {steps.map(([key, title]) => (
              <div className={d.funnelStep} key={key} data-excluded={key === 'recent_reminder'}>
                <span>{title}</span>
                <Bar value={c[key]} total={c.repeat_accounts} tone={key === 'recent_reminder' ? 'pending' : null} />
                <b>
                  {key === 'recent_reminder' && c[key] > 0 ? '−' : ''}
                  {n(c[key])}
                </b>
              </div>
            ))}
            <details>
              <summary>{t('How timing is estimated', 'Calcul de l’intervalle')}</summary>
              <p>
                {t(
                  'Two or more unrefunded payments, one consistent bill account, known dates and a successful latest attempt. The median of up to three recent gaps estimates the next visit. It cannot confirm a due date or balance.',
                  'Au moins deux paiements non remboursés, le même compte de facturation, des dates connues et un dernier essai réussi. La médiane de trois intervalles récents au plus estime le retour. Elle ne confirme ni échéance ni solde.'
                )}
              </p>
            </details>
          </div>
          <div className={s.stack}>
            <div className={d.service}>
              <div className={s.between}>
                <h3>{t('Biller service', 'Service du facturier')}</h3>
                <b data-negative={!c.available}>
                  {c.available ? t('Available', 'Disponible') : t('Unavailable', 'Indisponible')}
                </b>
              </div>
              <small>{t('All attempts, including retries', 'Toutes les tentatives, nouveaux essais inclus')}</small>
              <div className={s.between}>
                <span>
                  {dates
                    ? t('Completed', 'Réussites') + ' · ' + dates.latest
                    : t('Completed · last full week', 'Réussites · dernière semaine complète')}
                </span>
                <Rate value={c.completed} base={c.attempts} />
              </div>
              <div className={s.between}>
                <span>
                  {dates
                    ? t('Completed', 'Réussites') + ' · ' + dates.prior
                    : t('Completed · prior week', 'Réussites · semaine précédente')}
                </span>
                <Rate value={c.prior_completed} base={c.prior_attempts} />
              </div>
              <div className={s.between}>
                <span>
                  {dates
                    ? t('Pending · both periods', 'En attente · deux périodes')
                    : t('Pending · both weeks', 'En attente · deux semaines')}
                </span>
                <b>{n(c.pending)}</b>
              </div>
              <div className={s.between}>
                <span>{label(r.channel)}</span>
                <b>
                  <ChannelStatus data={readiness.data} channel={r.channel} />
                </b>
              </div>
            </div>
            <div className={s.note}>
              <h3>{t('Sample size', 'Taille d’échantillon')}</h3>
              {sizing ? (
                <>
                  <div className={s.between}>
                    <strong>
                      {n(sizing.total)} {t('needed', 'nécessaires')}
                    </strong>
                    <b>
                      {n(sizing.perArm)} {t('per group', 'par groupe')}
                    </b>
                  </div>
                  <b data-negative={!sizing.enoughReachable}>
                    {sizing.enoughReachable
                      ? t('Enough reach in this preview', 'Portée suffisante dans cet aperçu')
                      : t('Below sample size', 'Échantillon insuffisant')}
                  </b>
                  <small>
                    {n(100 * r.baselineRate, 4)}% · +{n(100 * r.minimumLift, 4)}{' '}
                    {t('points · 80% power · 5% two-sided', 'points · puissance de 80 % · seuil bilatéral de 5 %')}
                  </small>
                </>
              ) : (
                <p>
                  {t(
                    'Add a baseline and lift to estimate group size.',
                    'Ajoutez le taux initial et le gain pour estimer la taille des groupes.'
                  )}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className={s.card}>
        <h2>
          {t('Still to review', 'Points à vérifier')} · {reviewRequired.length}
        </h2>
        <ul className={d.review}>
          {reviewRequired.map((code) => (
            <li key={code}>{reviewLabels[code] ? t(...reviewLabels[code]) : label(code)}</li>
          ))}
        </ul>
        <small>
          {t(
            'A standard campaign goal cannot track this biller and meter through cycle end.',
            'Un objectif de campagne standard ne peut pas suivre ce facturier et ce compteur sur le cycle.'
          )}
        </small>
      </div>
    </section>
  );
}

export function BillPilot({ catalog, markets, readiness, showReport, period }) {
  const { t, label, locale } = useGrowth();
  const [values, setValues] = useState({
    country: '',
    biller: '',
    channel: 'PUSH',
    locale: locale === 'fr' ? 'fr' : 'en',
    minGapDays: 21,
    maxGapDays: 45,
    baselinePercent: '',
    liftPoints: ''
  });
  const [error, setError] = useState('');
  const [request, setRequest] = useState(null);
  const load = useCallback(
    async (signal) => {
      const preview = await growth.previewBillReminders(request, signal, period);
      if (!isPilotPreview(preview, request)) throw Error('Invalid bill reminder preview');
      return checkPeriod(preview, period);
    },
    [request, period]
  );
  const query = useRead(request ? load : null);
  const busy = request && !query.data && !query.error;
  const change = (patch) => {
    setRequest(null);
    setError('');
    setValues({ ...values, ...patch });
  };
  const bind = (key) => ({
    value: values[key],
    onChange: (e) => change({ [key]: e.target.value })
  });
  const submit = (e) => {
    e.preventDefault();
    if (busy) return;
    try {
      setRequest(pilotRequest(values, t));
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className={s.stack}>
      <form className={s.card} onSubmit={submit}>
        <div className={s.between}>
          <div>
            <h2>{t('Bill reminder preview', 'Simulation de rappel de facture')}</h2>
            {period && (
              <small>
                {t(
                  'Dates apply to service history. Reach uses current permissions.',
                  'Les dates filtrent l’historique du service. La portée utilise les consentements actuels.'
                )}
              </small>
            )}
            <small>
              {t(
                'Estimate reach in one market. No enrollment, export or sending.',
                'Estimez la portée sur un marché. Aucun ajout, export ni envoi.'
              )}
            </small>
          </div>
          <span className={d.team}>
            {t('Preview only', 'Aperçu uniquement')} · {label('REMINDERS')}
          </span>
        </div>
        <div className={s.fields}>
          <ReportPickers country={values.country} biller={values.biller} {...{ catalog, markets, change }} />
          <label>
            {t('Direct channel', 'Canal direct')}
            <select {...bind('channel')}>
              {pilotChannels.map((code) => (
                <option value={code} key={code}>
                  {label(code)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Reminder language', 'Langue du rappel')}
            <select {...bind('locale')}>
              {['fr', 'en'].map((code) => (
                <option key={code} value={code}>
                  {label(code)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className={s.fields}>
          <label>
            {t('Shortest gap (days)', 'Délai min. (jours)')}
            <input type="number" min="7" max="60" required {...bind('minGapDays')} />
          </label>
          <label>
            {t('Longest gap (days)', 'Délai max. (jours)')}
            <input type="number" min="7" max="60" required {...bind('maxGapDays')} />
          </label>
          <label>
            {t('Baseline (%)', 'Taux initial (%)')}
            <input
              type="number"
              step="any"
              min="0"
              max="100"
              placeholder={t('Optional', 'Facultatif')}
              {...bind('baselinePercent')}
            />
          </label>
          <label>
            {t('Minimum lift (points)', 'Gain minimal (points)')}
            <input
              type="number"
              step="any"
              min="0.01"
              max="100"
              placeholder={t('Optional', 'Facultatif')}
              {...bind('liftPoints')}
            />
          </label>
        </div>
        <div className={s.between}>
          <small>
            {t(
              'For sample size, enter both values. 30% + 5 points = 35%.',
              'Pour estimer la taille, entrez les deux valeurs. 30 % + 5 points = 35 %.'
            )}
          </small>
          <button type="submit" className="btn-primary" disabled={!!busy || !values.biller}>
            {busy ? t('Calculating…', 'Calcul…') : t('Preview pilot', 'Simuler')}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {query.error && (
          <div role="alert" className={s.between}>
            <span>
              {query.error.code === 'PERIOD_UNSUPPORTED'
                ? t(
                    'Custom dates unavailable. Choose default dates.',
                    'Dates personnalisées indisponibles. Choisissez les dates par défaut.'
                  )
                : [400, 422].includes(query.error.status)
                  ? t('Check the biller, market and interval.', 'Vérifiez le facturier, le marché et l’intervalle.')
                  : t(
                      'Bill reminder preview unavailable. Other Growth tools are still available.',
                      'Simulation indisponible. Les autres outils restent accessibles.'
                    )}
            </span>
            <div className={s.row}>
              <button type="button" className={s.link} onClick={showReport}>
                {t('Company report', 'Rapport de l’entreprise')} →
              </button>
              <button type="button" className="btn-neutral btn-sm" onClick={query.retry}>
                {t('Retry', 'Réessayer')}
              </button>
            </div>
          </div>
        )}
      </form>
      {query.data && <PilotResults preview={query.data} readiness={readiness} />}
      <section className={s.card}>
        <details open={query.data?.request?.country === 'CD' && query.data?.request?.biller === 'SOCODEE'}>
          <summary>{t('Completed evaluations', 'Évaluations terminées')}</summary>
          <div className={s.between}>
            <strong>{t('Bill reminders · DR Congo · SOCODEE', 'Rappels de facture · RD Congo · SOCODEE')}</strong>
            <small>{t('Evaluated · never launched', 'Évalué · jamais lancé')}</small>
          </div>
          <SocodeeHold country="CD" biller="SOCODEE" />
        </details>
      </section>
    </div>
  );
}
