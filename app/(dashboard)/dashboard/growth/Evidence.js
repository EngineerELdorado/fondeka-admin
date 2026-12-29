import { reasons, routeValue, weekRanges } from '@/lib/growth-diagnostics';
import { percent } from '@/lib/growth';
import { useGrowth, Table, Dialog } from './shared';
import s from './growth.module.css';
import d from './diagnostics.module.css';

const titles = {
  country: ['Market', 'Marché'],
  action: ['Product', 'Produit'],
  biller: ['Biller', 'Facturier'],
  operator: ['Operator', 'Opérateur'],
  payment_provider: ['Payment provider', 'Prestataire de paiement'],
  bill_provider: ['Bill provider', 'Prestataire de facturation'],
  reason: ['Failure reason', 'Motif d’échec'],
  insufficient_funds: ['Insufficient funds', 'Fonds insuffisants'],
  not_approved: ['Not approved', 'Non approuvé'],
  account_or_meter: ['Account or meter', 'Compte ou compteur'],
  timeout: ['Timeout', 'Délai dépassé'],
  limit_exceeded: ['Limit exceeded', 'Plafond dépassé'],
  unavailable: ['Unavailable', 'Indisponible'],
  authentication: ['Authentication', 'Authentification'],
  unclassified: ['Unclassified', 'Non classé'],
  never_attempted: ['No transaction attempted', 'Aucune tentative de transaction'],
  unresolved_before_success: ['Pending transactions, none successful', 'Transactions en attente, aucune réussie'],
  failed_without_success: ['Failed transactions, none successful', 'Transactions échouées, aucune réussie'],
  other_without_success: ['Other transactions, none successful', 'Autres transactions, aucune réussie'],
  one_success: ['One successful transaction', 'Une transaction réussie'],
  multiple_on_one_day: ['Several successful transactions on one day', 'Plusieurs transactions réussies le même jour'],
  returned_another_day: ['Returned another day', 'Retour un autre jour'],
  repeat_timing_unknown: ['Repeat timing unknown', 'Dates de retour incertaines'],
  previously_regular_now_inactive: ['Regulars now inactive', 'Habitués désormais inactifs'],
  PRODUCT_OVERDUE: ['Past the product window', 'Délai de retour dépassé'],
  NO_BASELINE: ['No baseline', 'Aucune référence'],
  HIGHER_FAILURE_SHARE: ['Failure rate up', 'Taux d’échec en hausse'],
  LOWER_FAILURE_SHARE: ['Failure rate down', 'Taux d’échec en baisse'],
  SAME_FAILURE_SHARE: ['Failure rate unchanged', 'Taux d’échec stable'],
  SUPPORT: ['Support', 'Assistance'],
  OPERATIONS: ['Operations', 'Opérations'],
  PRODUCT: ['Product', 'Produit']
};

export function useEvidence() {
  const { t, n, rate, label, action } = useGrowth();
  function title(key) {
    const pair = titles[key] || titles[key.toLowerCase()];
    return pair ? t(...pair) : label(key);
  }
  function field(key, value) {
    const code = routeValue(value);
    if (code === 'UNKNOWN') return t('Unknown', 'Inconnu');
    return key === 'action' ? action(code) : code;
  }
  function ratio(value, base) {
    if (value == null || base == null) return '—';
    return base === 0 ? title('NO_BASELINE') : rate(value, base);
  }
  const fraction = (value, base) => n(value) + ' / ' + n(base);
  return { title, field, ratio, fraction };
}

export function Bar({ value, total, tone }) {
  return (
    <div aria-hidden="true" className={s.track} data-tone={tone}>
      <i style={{ width: Math.min(100, percent(value, total) ?? 0) + '%' }} />
    </div>
  );
}

export function RouteName({ row, habit = false }) {
  const { field } = useEvidence();
  const { t } = useGrowth();
  return (
    <div className={d.identity}>
      <b>
        {field('action', row.action)} · {field('country', row.country)}
      </b>
      <small>
        {habit
          ? t('Biller', 'Facturier') + ' · ' + field('biller', row.biller)
          : field('operator', row.operator) + ' / ' + field('payment_provider', row.payment_provider)}
      </small>
      {!habit && (
        <small>
          {!row.biller && !row.bill_provider
            ? t('Biller and bill provider unknown', 'Facturier et prestataire inconnus')
            : t('Bill', 'Facture') + ' · ' + field('biller', row.biller) + ' / ' + field('bill_provider', row.bill_provider)}
        </small>
      )}
    </div>
  );
}

export function Rate({ value, base, tone }) {
  const { ratio, fraction } = useEvidence();
  return (
    <div className={d.rate} data-tone={tone}>
      <b>{ratio(value, base)}</b>
      <small>{fraction(value, base)}</small>
    </div>
  );
}

function RouteEvidence({ row: r, weekEnd, period, complete }) {
  const { t, n, locale } = useGrowth();
  const { title, field } = useEvidence();
  const { latest, prior } = weekRanges(weekEnd, locale, period);
  const expected = r.prior_attempts > 0 && r.prior_failed != null ? (r.attempts * r.prior_failed) / r.prior_attempts : null;
  const delta = percent(r.failed, r.attempts) - percent(r.prior_failed, r.prior_attempts);
  return (
    <>
      <div className={s.tags}>
        {['country', 'biller', 'operator', 'payment_provider', 'bill_provider'].map((key) => (
          <span key={key}>
            {title(key)} · {field(key, r[key])}
          </span>
        ))}
      </div>
      <Table
        caption={t('First attempts by route', 'Premières tentatives par circuit')}
        headers={[t('First attempts', 'Premières tentatives'), latest, prior]}
        rows={[
          [
            t('Failed transactions', 'Transactions échouées'),
            <Rate key="now" value={r.failed} base={r.attempts} tone="failed" />,
            <Rate key="then" value={r.prior_failed} base={r.prior_attempts} />
          ],
          [
            t('Successful transactions', 'Transactions réussies'),
            <Rate key="now" value={r.completed} base={r.attempts} />,
            <Rate key="then" value={r.prior_completed} base={r.prior_attempts} />
          ],
          [
            t('Other routes · failed', 'Autres circuits · échecs'),
            <Rate key="now" value={r.other_failed} base={r.other_attempts} />,
            <Rate key="then" value={r.other_prior_failed} base={r.other_prior_attempts} />
          ]
        ]}
      />
      <small>
        {t(
          'Other routes share the same market, product and biller.',
          'Les autres circuits concernent le même marché, produit et facturier.'
        )}
      </small>
      {expected != null && r.attempts > 0 && (
        <div className={d.change}>
          <b data-negative={delta > 0}>
            {delta > 0 ? '+' : ''}
            {n(delta, 1)} {t('percentage points', 'points')}
          </b>{' '}
          · {t('Expected failures at the prior rate', 'Échecs attendus au taux précédent')} · {n(expected, 1)}
        </div>
      )}
      <div className={d.miniStats}>
        <div>
          <small>{t('Failed on first account action', 'Échec dès la première opération')}</small>
          <Rate value={r.first_on_account_failed} base={r.first_on_account} />
        </div>
        {[
          [t('Pending transactions', 'Transactions en attente'), r.pending],
          [t('Canceled transactions', 'Transactions annulées'), r.canceled],
          [t('Refunded transactions', 'Transactions remboursées'), r.refunded]
        ].map(([key, val]) => (
          <div key={key}>
            <small>{key}</small>
            <b>{n(val)}</b>
          </div>
        ))}
      </div>
      <div>
        <h3>
          {t('Failure reasons', 'Motifs d’échec')} · {latest}
        </h3>
        <div className={d.reasonList}>
          {reasons.map((key) => (
            <div key={key} className={s.between}>
              <span>{title(key)}</span>
              <b>{n(r[key])}</b>
            </div>
          ))}
        </div>
        <small>
          {t(
            'Categories match response text or codes. They cannot establish fault or whose balance was low.',
            'Ces catégories reposent sur des messages ou codes. Elles ne déterminent ni la responsabilité ni le compte à court de fonds.'
          )}
        </small>
      </div>
      <div className={d.recovery}>
        <div>
          <h3>
            {t('Recovered within 7 days', 'Rétablissement sous 7 jours')} · {prior}
          </h3>
          <small>{t('Same product, any route.', 'Même produit, tous circuits.')}</small>
          <small>
            {t('Unknown recovery', 'Rétablissement incertain')} · {n(r.prior_recovery_unknown)}
          </small>
        </div>
        {complete ? (
          <Rate value={r.prior_recovered_7d} base={r.prior_failed} />
        ) : (
          <b>{t('Still observing', 'Observation en cours')}</b>
        )}
      </div>
    </>
  );
}

export function HabitEvidence({ row: r, period }) {
  const { t, n } = useGrowth();
  return (
    <>
      <div className={d.miniStats}>
        <div>
          <small>{t('Window in days', 'Fenêtre en jours')}</small>
          <b>
            {n(r.from_day)}–{n(r.through_day)}
          </b>
        </div>
        <div>
          <small>{t('Median gap (days)', 'Délai médian (jours)')}</small>
          <b>{n(r.observed_median_gap_days, 1)}</b>
        </div>
        <div>
          <small>{t('Accounts', 'Comptes')}</small>
          <b>{n(r.accounts)}</b>
        </div>
        <div>
          <small>{t('Uncertain dates', 'Dates incertaines')}</small>
          <b>{n(r.uncertain_accounts)}</b>
        </div>
      </div>
      <div className={s.stack}>
        <h3>
          {t('Full observation window', 'Période d’observation complète')} · {n(r.mature)}
        </h3>
        {[
          [t('Returned early', 'Retour anticipé'), r.returned_early],
          [t('Within window', 'Dans la fenêtre'), r.returned_in_window],
          [t('By the end', 'Avant la fin incluse'), r.returned_by_end]
        ].map(([key, value]) => (
          <div className={d.habitRate} key={key}>
            <span>{key}</span>
            <Bar value={value} total={r.mature} />
            <Rate value={value} base={r.mature} />
          </div>
        ))}
        <small>
          {period
            ? t(
                'These return windows ended in the selected period. The median includes late returns.',
                'Ces fenêtres de retour se terminent pendant la période choisie. La médiane inclut les retours tardifs.'
              )
            : t(
                'The window starts from the first paid day in a 30-day group with full follow-up. The median includes observed late returns. Uncertain dates are excluded from timed measures.',
                'La fenêtre part du premier jour payé sur 30 jours avec suivi complet. La médiane inclut les retours tardifs observés. Les mesures de délai excluent les dates incertaines.'
              )}
        </small>
      </div>
      <div className={s.note}>
        <div className={s.between}>
          <b>{t('Overdue on this product', 'En retard sur ce produit')}</b>
          <b>{n(r.overdue)}</b>
        </div>
        <div className={s.between}>
          <span>{t('Previously paid on 3+ days', 'Paiements sur au moins 3 jours')}</span>
          <b>{n(r.overdue_after_three_days_of_use)}</b>
        </div>
        <div className={s.between}>
          <span>{t('Active elsewhere in 30 days', 'Actifs ailleurs sur 30 jours')}</span>
          <b>{n(r.overdue_active_elsewhere)}</b>
        </div>
        <small>
          {t(
            'These two groups can overlap. Activity for the rest may be unknown.',
            'Ces deux groupes peuvent se recouper. L’activité des autres comptes peut être inconnue.'
          )}
        </small>
      </div>
    </>
  );
}

export function Evidence({ selection, weekEnd, close, period, complete }) {
  const { t, n } = useGrowth();
  const { title, field } = useEvidence();
  const { row, type, item } = selection;
  const heading =
    type === 'situation'
      ? title(item.kind)
      : field('action', row.action) +
        ' · ' +
        field('country', row.country) +
        (type === 'habit' ? ' · ' + field('biller', row.biller) : '');
  return (
    <Dialog heading={heading} close={close}>
      {item && (
        <>
          <div className={s.between}>
            <strong>
              {title(item.owner)} · {title(item.kind)}
            </strong>
            <strong>
              {n(item.affectedAccounts)} {t('accounts', 'comptes')}
            </strong>
          </div>
          <p>{item.observation}</p>
          <div className={s.note}>
            <b>{item.nextStep}</b>
            <p>
              {t('Uncertainty', 'Incertitude')} · {item.unknown}
            </p>
            <p>
              {t('Measure', 'Indicateur')} · {item.measure}
            </p>
          </div>
        </>
      )}
      {type === 'route' ? (
        <RouteEvidence row={row} weekEnd={weekEnd} period={period} complete={complete} />
      ) : type === 'habit' ? (
        <HabitEvidence row={row} period={period} />
      ) : (
        <div className={s.between}>
          <span>{title(item.kind)}</span>
          <strong>
            {n(row)} {t('accounts', 'comptes')}
          </strong>
        </div>
      )}
    </Dialog>
  );
}
