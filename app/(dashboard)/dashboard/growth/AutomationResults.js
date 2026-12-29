import { useCallback, useState } from 'react';
import { isPolicy, priority, resultFilters } from '@/lib/growth-automation';
import { validPeriod } from '@/lib/growth-diagnostics';
import { growth, ReadState, Table, useRead } from './shared';
import { ReportPickers } from './ReportPickers';
import { PolicyFacts, useAutomationLabels } from './AutomationFacts';
import s from './growth.module.css';

export function AutomationHistory() {
  const { t, date, onOff } = useAutomationLabels();
  const [pages, setPages] = useState([null]);
  const before = pages.at(-1);
  const load = useCallback(
    async (signal) => {
      const rows = await growth.automationHistory(before, signal);
      if (!Array.isArray(rows) || !rows.every((row) => isPolicy(row?.policy))) throw Error('Invalid policy history');
      return rows;
    },
    [before]
  );
  const query = useRead(load);
  const rows = query.data;
  return (
    <section className={s.card}>
      <div className={s.between}>
        <h2>{t('Saved policies', 'Paramètres enregistrés')}</h2>
        <button
          className="btn-neutral btn-sm"
          onClick={() => {
            setPages([null]);
            query.retry();
          }}
        >
          {t('Refresh', 'Actualiser')}
        </button>
      </div>
      {!rows ? (
        <ReadState query={query} />
      ) : rows.length ? (
        rows.map(({ policy, createdAt, adminId }) => (
          <details key={policy.version}>
            <summary>
              v{policy.version} · {onOff(policy.enabled)} · {date(createdAt)} · Admin #{adminId}
            </summary>
            <PolicyFacts policy={policy} />
          </details>
        ))
      ) : (
        <p>{t('No changes here.', 'Aucune modification ici.')}</p>
      )}
      <div className={s.row}>
        {before != null && (
          <button className="btn-neutral btn-sm" onClick={() => setPages(pages.slice(0, -1))}>
            {t('Newer', 'Plus récentes')}
          </button>
        )}
        {rows?.length === 25 && rows.at(-1).policy.version > 1 && (
          <button className="btn-neutral btn-sm" onClick={() => setPages([...pages, rows.at(-1).policy.version])}>
            {t('Older', 'Plus anciennes')}
          </button>
        )}
      </div>
    </section>
  );
}

function Comparison({ row, info }) {
  const { t, n, name, goal } = useAutomationLabels();
  const { strategy, evidence, treatment, control, liftPercentagePoints: lift, lower95Points: low, upper95Points: high } = row;
  const noControl = treatment.assigned > 0 && control.assigned === 0;
  const waiting = evidence === 'AWAITING_BOTH_GROUPS' || !treatment.mature || !control.mature;
  const sparse = evidence === 'INSUFFICIENT_SAMPLE';
  const signed = (value) => (value == null ? '—' : (value > 0 ? '+' : '') + n(value, 2));
  return (
    <article className={s.card}>
      <div className={s.between}>
        <h3>{name(strategy)}</h3>
        {info && <small>{goal(strategy, info)}</small>}
      </div>
      <div className={s.results}>
        <div className={s.stack}>
          {[
            [t('Treatment', 'Traitement'), treatment],
            [t('Silent holdout', 'Témoins sans envoi'), control]
          ].map(([label, arm]) => (
            <div key={label}>
              <div className={s.between}>
                <b>{label}</b>
                <b>{arm.conversionPercent == null ? '—' : n(arm.conversionPercent, 2) + '%'}</b>
              </div>
              <span className={s.track} aria-hidden="true">
                <i style={{ width: (arm.conversionPercent ?? 0) + '%' }} />
              </span>
              <small>
                {n(arm.converted)} {t('converted', 'conversions')} / {n(arm.mature)} {t('mature', 'à échéance')} ·{' '}
                {n(arm.assigned)} {t('assigned', 'attributions')}
              </small>
            </div>
          ))}
        </div>
        <div className={s.effect}>
          <b>{noControl ? t('No comparison group', 'Sans groupe témoin') : name(waiting ? 'AWAITING_BOTH_GROUPS' : evidence)}</b>
          {noControl ? (
            <small>{t(
              'Track conversions directly. The effect of the message cannot be isolated without a comparison group.',
              'Suivez les conversions. Sans groupe témoin, on ne peut pas isoler l’effet du message.'
            )}</small>
          ) : waiting ? (
            <small>
              {t(
                'Both groups need completed observation windows.',
                'Chaque groupe doit avoir des observations arrivées à échéance.'
              )}
            </small>
          ) : (
            <>
              <strong>
                {signed(lift)} {t('pp', 'pts')}
              </strong>
              <small>{t('Difference in percentage points', 'Écart en points de pourcentage')}</small>
              <b>
                {signed(row.estimatedAdditionalUsers)} {t('estimated additional users', 'utilisateurs supplémentaires estimés')}
              </b>
              {sparse ? (
                <small>{t('Too few observations for an interval.', 'Trop peu d’observations pour un intervalle.')}</small>
              ) : (
                low != null &&
                high != null && (
                  <small>
                    {t('Approx. 95% interval', 'Intervalle approximatif à 95 %')} · {signed(low)} {t('to', 'à')} {signed(high)}{' '}
                    {t('pp', 'pts')}
                  </small>
                )
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}

function Report({ data, summary }) {
  const { t, n, name, date } = useAutomationLabels();
  return (
    <>
      <section className={s.card}>
        <div>
          <h2>{t('Successful use', 'Utilisation réussie')}</h2>
          <small>
            {t('As of', 'Au')} {date(data.asOf)}
          </small>
          <small>
            {t('Assigned from', 'Attributions du')} {date(data.from)} · {t('Before', 'Avant le')} {date(data.before)}
          </small>
        </div>
        <p>
          {t(
            'First assignment per person for each strategy, including missed deliveries. Only closed windows count toward conversion.',
            'Première attribution par personne et par stratégie, envois manqués compris. Seules les périodes terminées comptent pour la conversion.'
          )}
        </p>
        <details>
          <summary>{t('How to read the estimates', 'Interpréter les estimations')}</summary>
          <p>
            {t(
              'Follow-up may extend beyond these dates. Completed, unrefunded transactions on the assigned account count by creation time, from assignment until the deadline.',
              'Le suivi peut dépasser ces dates. Les transactions réussies et non remboursées du compte attribué comptent selon leur création entre l’attribution et l’échéance.'
            )}
          </p>
          <p>
            {t(
              'Signals are exploratory. Set a review date in advance and assess each strategy separately. Estimates can overlap.',
              'Signaux exploratoires. Fixez la date de bilan à l’avance et évaluez chaque stratégie séparément. Les estimations peuvent se recouper.'
            )}
          </p>
        </details>
        {!data.outcomes.length && <p>{t('No matching assignments.', 'Aucune attribution correspondante.')}</p>}
      </section>
      {data.outcomes.map((row) => (
        <Comparison key={row.strategy} row={row} info={summary?.readiness[row.strategy]} />
      ))}
      {!!data.delivery.length && (
        <section className={s.card}>
          <h2>{t('Delivery · All assignments', 'Envois · Toutes les attributions')}</h2>
          <Table
            caption={t('Delivery states', 'États d’envoi')}
            headers={[
              t('Strategy', 'Stratégie'),
              t('Channel', 'Canal'),
              t('Group', 'Groupe'),
              t('State', 'État'),
              t('Assigned', 'Attributions'),
              t('Send attempts', 'Tentatives d’envoi'),
              t('Opt-outs', 'Désinscriptions')
            ]}
            rows={data.delivery.map((row) => [
              name(row.strategy),
              name(row.channel),
              row.is_control ? name('CONTROL') : t('Treatment', 'Traitement'),
              name(row.state),
              n(row.assignments),
              n(row.attempted),
              n(row.unsubscribed)
            ])}
          />
        </section>
      )}
    </>
  );
}

const defaults = { strategy: '', market: '', locale: '', from: '', through: '', version: '' };

export function AutomationResults({ summary }) {
  const { t, name } = useAutomationLabels();
  const [input, setInput] = useState(defaults);
  const [applied, setApplied] = useState(defaults);
  const [error, setError] = useState('');
  const today = new Date().toISOString().slice(0, 10);
  const load = useCallback(
    async (signal) => {
      const result = await growth.automationResults(applied.strategy, resultFilters(applied, t), signal);
      if (
        !Array.isArray(result?.outcomes) ||
        !Array.isArray(result.delivery) ||
        !result.outcomes.every((item) => item?.control && item.treatment)
      )
        throw Error('Invalid automation results');
      return result;
    },
    [applied, t]
  );
  const query = useRead(load);
  const change = (key, value) => {
    setInput({ ...input, [key]: value });
    setError('');
  };
  const field = (key) => ({ value: input[key], onChange: (event) => change(key, event.target.value) });
  function apply(event) {
    event.preventDefault();
    try {
      const filters = resultFilters(input, t);
      if (filters.from && !validPeriod(filters, today))
        throw Error(
          t('Choose up to 24 calendar months ending by today.', 'Choisissez au plus 24 mois calendaires jusqu’à aujourd’hui.')
        );
      setApplied(input);
      if (input === applied) query.retry();
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <div className={s.stack}>
      <form className={s.card} onSubmit={apply}>
        <div>
          <h2>{t('Assignment dates', 'Dates d’attribution')}</h2>
          <small>
            {t('Inclusive UTC dates · Last 90 days by default', 'Dates UTC incluses · 90 derniers jours par défaut')}
          </small>
        </div>
        <div className={s.fields}>
          <label>
            {t('Strategy', 'Stratégie')}
            <select {...field('strategy')}>
              <option value="">{t('All strategies', 'Toutes les stratégies')}</option>
              {priority.map((key) => (
                <option key={key} value={key}>
                  {name(key)}
                </option>
              ))}
            </select>
          </label>
          <ReportPickers country={input.market} change={({ country }) => change('market', country)} />
          <label>
            {t('Language', 'Langue')}
            <select {...field('locale')}>
              <option value="">{t('All languages', 'Toutes les langues')}</option>
              {['en', 'fr'].map((code) => (
                <option value={code} key={code}>
                  {name(code)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Policy version', 'Version des paramètres')}
            <input type="number" min="0" step="1" {...field('version')} />
          </label>
          <label>
            {t('From', 'Du')}
            <input type="date" max={today} {...field('from')} />
          </label>
          <label>
            {t('Through', 'Au')}
            <input type="date" min={input.from} max={today} {...field('through')} />
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className={s.row}>
          <button className="btn-primary" type="submit">
            {t('Apply filters', 'Appliquer les filtres')}
          </button>
          <button
            className="btn-neutral"
            type="button"
            onClick={() => {
              setError('');
              setInput(defaults);
              setApplied(defaults);
            }}
          >
            {t('Reset', 'Réinitialiser')}
          </button>
        </div>
      </form>
      {input === applied ? (
        query.data ? (
          <Report data={query.data} summary={summary} />
        ) : (
          <ReadState query={query} />
        )
      ) : (
        <small>{t('Apply filters to update results.', 'Appliquez les filtres pour actualiser les résultats.')}</small>
      )}
    </div>
  );
}
