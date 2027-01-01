import { goalLabel, goalExplanation } from '@/lib/growth-follow-ups';
import { useState, useCallback, useRef } from 'react';
import { Dialog, growth, useRead, ReadState, useGrowth } from './shared';
import { useAutomationLabels } from './AutomationFacts';
import { FollowUpEditor, segments } from './FollowUpEditor';
import { DownloadExamples, MessagePreview } from './FollowUpMessages';
import { StackedCounts } from './GrowthCharts';
import s from './growth.module.css';

export function playLink(id) {
  return (
    'https://play.google.com/store/apps/details?id=com.fondeka.app&referrer=' + encodeURIComponent('fd_campaign=' + id)
  );
}

const operations = {
  START: ['Start plan', 'Démarrer le plan'],
  PAUSE: ['Pause', 'Suspendre'],
  RESUME: ['Resume', 'Reprendre'],
  CANCEL: ['End plan', 'Clôturer le plan'],
  QUEUE: ['Queue manual follow-up', 'Mettre la relance manuelle en file']
};

// A preview is tied to a single immutable version and its current manual step.
export function manualCapacity(data) {
  const { row, currentStep, readiness, available, eligible } = data;
  const step = row.plan.steps[currentStep];
  if (
    row.state !== 'RUNNING' ||
    step?.automatic !== false ||
    readiness !== 'READY' ||
    !Number.isSafeInteger(available) ||
    available < 1 ||
    available > 50000 ||
    !Number.isSafeInteger(eligible) ||
    available > eligible ||
    available > step.limit
  )
    return 0;
  return available;
}

export function BatchPreview({ data, busy, decide, close, refresh, error }) {
  const { t, n, label, date } = useGrowth();
  const { row, currentStep } = data;
  const [limit, setLimit] = useState(null);
  const load = useCallback((signal) => growth.followUp(row.id, signal), [row.id]);
  const preview = useRead(load);
  if (!preview.data) return <ReadState query={preview} />;
  const latest = preview.data;
  const step = latest.row.plan.steps[currentStep];
  const same = latest.row.id === row.id && latest.row.version === row.version && latest.currentStep === currentStep;
  const capacity = same ? manualCapacity(latest) : 0;
  if (!capacity)
    return (
      <div className={s.stack}>
        <p role='status'>
          {t(
            'The plan, step or capacity changed. Check the latest preview.',
            'Le plan, l’étape ou la capacité a changé. Vérifiez le dernier aperçu.'
          )}
        </p>
        <button type='button' className='btn-neutral' onClick={refresh}>
          {t('Refresh', 'Actualiser')}
        </button>
      </div>
    );
  const count = limit === null ? capacity : Number(limit);
  const valid = Number.isSafeInteger(count) && count >= 1 && count <= capacity;
  return (
    <>
      <strong>
        {row.plan.name} · {t('Step', 'Étape')} {currentStep + 1}
      </strong>
      <p>
        {label(step.channel === 'PUSH' ? 'PUSH_PAIR' : step.channel)} · {label(step.topic)} ·{' '}
        {t(...segments[step.segment])}
      </p>
      <div className={s.stats}>
        <div>
          <span>{t('Available now', 'Disponibles maintenant')}</span>
          <strong>{n(capacity)}</strong>
        </div>
        <div>
          <span>{t('Eligible people', 'Personnes éligibles')}</span>
          <strong>{n(latest.eligible)}</strong>
        </div>
      </div>
      <label>
        {t('Maximum people in this batch', 'Personnes max. pour ce lot')}
        <input
          type='number'
          disabled={busy}
          min={1}
          max={capacity}
          step={1}
          required
          value={limit ?? capacity}
          onChange={(event) => setLimit(event.target.value)}
        />
      </label>
      <small>
        {t(
          'Eligibility is checked again before sending. Queued work expires within 24 hours or when this step closes at',
          'Nouvelle vérification avant envoi. Le lot expire sous 24 h ou à la fin de cette étape le'
        )}{' '}
        {date(latest.stages[currentStep].closes)}.
      </small>
      {error && <p role='alert'>{error}</p>}
      <div className={s.between}>
        <button type='button' className='btn-neutral' disabled={busy} onClick={close}>
          {t('Back', 'Retour')}
        </button>
        <button
          type='button'
          className='btn-primary'
          disabled={busy || !valid}
          onClick={() =>
            valid && !busy && decide({ version: row.version, operation: 'QUEUE', step: currentStep, maxPeople: count })
          }
        >
          {t('Confirm batch', 'Confirmer le lot')}
          {valid && ' · ' + n(count)}
        </button>
      </div>
    </>
  );
}

export function breakEvenCustomers(spend, contribution) {
  const cents = (value) => Math.round(Number(value) * 100);
  const budget = cents(spend),
    margin = cents(contribution);
  return Number.isSafeInteger(budget) && Number.isSafeInteger(margin) && budget > 0 && margin > 0
    ? Math.ceil(budget / margin)
    : null;
}

export function FollowUpResults({ outcomes, comparing }) {
  const { t, n, rate } = useAutomationLabels();
  const [spend, setSpend] = useState('');
  const [contribution, setContribution] = useState('');
  const needed = breakEvenCustomers(spend, contribution);
  const metric = (count, total) => (total ? n(count) + ' · ' + rate(count, total) : '—');
  return (
    <section className={s.card}>
      <h3>
        {comparing
          ? t('Schedule comparison · 50/50', 'Comparaison des calendriers · 50/50')
          : t('Activation after 7 and 30 days', 'Activation à 7 et 30 jours')}
      </h3>
      <p>
        {t(
          'Each person counts once, including people who received no message. Rates use only people who reached the full observation period without having activated before day 0.',
          'Chaque personne compte une fois, même sans message reçu. Seules les personnes non activées avant le jour 0 et ayant atteint la durée indiquée entrent dans les taux.'
        )}
      </p>
      <div className={s.scroll}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>{t('Schedule', 'Calendrier')}</th>
              <th>{t('Observed / total', 'Observés / total')}</th>
              <th>{t('Contact attempted', 'Tentative de contact')}</th>
              <th>{t('Activated', 'Activés')}</th>
              <th>{t('Transacted', 'Transaction réussie')}</th>
              <th>{t('Opted out', 'Désabonnés')}</th>
            </tr>
          </thead>
          <tbody>
            {outcomes.map((item) => (
              <tr key={item.arm + item.days}>
                <th scope='row'>
                  {t('Day', 'Jour')} {item.days} ·{' '}
                  {item.arm === 'REFERENCE' ? t('Original', 'Initial') : t('Product', 'Produit')}
                </th>
                <td>
                  {n(item.mature)} / {n(item.users)}
                </td>
                <td>{metric(item.attempted, item.mature)}</td>
                <td>
                  <strong>{metric(item.activated, item.mature)}</strong>
                </td>
                <td>{metric(item.active, item.mature)}</td>
                <td>{metric(item.optedOut, item.mature)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small>
        {t(
          'A dash means no complete window yet. Transactions cover all tracked products. Opt-outs include unsubscribing and disabling a plan topic. Check both rates before increasing frequency.',
          'Un tiret indique une période encore incomplète. Les transactions couvrent tous les produits suivis. Les désabonnements incluent la désactivation d’un thème du plan. Comparez les deux taux avant d’accélérer.'
        )}
      </small>
      <details>
        <summary>
          {t(
            'How many new paying customers cover ad spend?',
            'Combien de nouveaux clients payants pour couvrir la publicité ?'
          )}
        </summary>
        <p>
          {t(
            'Use one acquisition period and the contribution per new customer after variable costs. This estimate stays on this page. Signups can also come from unpaid sources.',
            'Choisissez une période d’acquisition et la marge par nouveau client après coûts variables. Cette estimation reste sur cette page. Des inscriptions peuvent aussi venir de sources gratuites.'
          )}
        </p>
        <div className={s.fields}>
          <label>
            {t('Ad spend · USD', 'Budget publicitaire · USD')}
            <input
              type='number'
              step='0.01'
              min='0.01'
              placeholder='50'
              value={spend}
              onChange={(e) => setSpend(e.target.value)}
            />
          </label>
          <label>
            {t('Contribution per customer · USD', 'Marge par client · USD')}
            <input
              type='number'
              step='0.01'
              min='0.01'
              value={contribution}
              onChange={(e) => setContribution(e.target.value)}
            />
          </label>
        </div>
        <p aria-live='polite'>
          {t('Additional customers needed', 'Clients supplémentaires nécessaires')} ·{' '}
          <strong>{needed ? n(needed) : '—'}</strong>
        </p>
      </details>
    </section>
  );
}

export function FollowUpReview({ data, decide, busy, refresh, error, clearError, products }) {
  const { t, n, rate, label, name, action, date } = useAutomationLabels();
  const { row, progress: p, stages, currentStep, eligible, available, readiness } = data;
  const { plan, id, state } = row;
  const [confirm, setConfirm] = useState(null);
  const [copied, setCopied] = useState(false);
  function close() {
    setConfirm(null);
    clearError?.();
    if (confirm === 'QUEUE') refresh();
  }
  const step = plan.steps[currentStep];
  const closed = ['FINISHED', 'CANCELED'].includes(state);
  const status =
    readiness === 'PRODUCT_UNAVAILABLE'
      ? t('Offer unavailable', 'Offre indisponible')
      : readiness === 'AUTOMATION_OFF'
        ? t(
            'Enable the master switch under Automation for automatic steps.',
            'Activez le réglage général dans Automatisation pour les étapes automatiques.'
          )
        : readiness === 'STEP_LIMIT'
          ? t('Step limit reached', 'Limite de l’étape atteinte')
          : name(readiness);
  const decisions =
    { DRAFT: ['START', 'CANCEL'], PAUSED: ['RESUME', 'CANCEL'], RUNNING: ['PAUSE', 'CANCEL'] }[state] || [];
  const breakdown = [
    { key: 'activated', tone: 'sea', label: t('Activated', 'Activés'), value: p.activated },
    { key: 'tried', tone: 'sky', label: t('Tried without activating', 'Essai sans activation'), value: p.triedUnpaid },
    {
      key: 'untried',
      tone: 'slate',
      label: t('Haven’t tried yet', 'Aucun essai'),
      value: p.included - p.activated - p.triedUnpaid
    }
  ];
  return (
    <div className={s.stack}>
      <section className={s.card}>
        <div className={s.between}>
          <div>
            <h2>
              {plan.name}{' '}
              <span className={s.state} data-state={state}>
                {label(state)}
              </span>
            </h2>
            <p>
              {t('Signups', 'Inscriptions')} · {plan.from} – {plan.through} UTC · {plan.markets.join(', ')} ·{' '}
              {goalLabel(plan, t, action, products)}
              {' · '}
              {plan.perSignup
                ? t('Starts at each signup', 'Départ à chaque inscription')
                : t('Starts after signups close', 'Départ après les inscriptions')}
            </p>
          </div>
          <div className={s.row}>
            <MessagePreview plan={plan} starts={stages.map((stage) => stage.opens)} />
            {decide &&
              decisions.map((key) => (
                <button
                  key={key}
                  type='button'
                  className={key === 'START' ? 'btn-primary' : 'btn-neutral'}
                  disabled={busy}
                  onClick={() => setConfirm(key)}
                >
                  {t(...operations[key])}
                </button>
              ))}
          </div>
        </div>
        {!closed && !step && stages[0] && (
          <div className={s.note}>
            {t('First step opens', 'Ouverture de la première étape')} · {date(stages[0].opens)}
          </div>
        )}
        {step && !closed && (
          <div className={s.note}>
            {plan.perSignup && (
              <p>
                {t(
                  'Preview for the latest step to open. Newer signups start on their own day 0.',
                  'Aperçu de la dernière étape ouverte. Les nouveaux inscrits commencent à leur propre jour 0.'
                )}
              </p>
            )}
            {plan.referenceSteps && (
              <p>
                {t(
                  'Eligibility preview for the product schedule. Step counts include both groups.',
                  'Éligibilité du calendrier produit. Les totaux par étape incluent les deux groupes.'
                )}
              </p>
            )}
            <div className={s.between}>
              <div>
                <strong>
                  {t('Step', 'Étape')} {currentStep + 1} · {label(step.channel === 'PUSH' ? 'PUSH_PAIR' : step.channel)}{' '}
                  · {step.automatic ? t('Automatic', 'Automatique') : t('Manual', 'Manuelle')} · {status}
                </strong>
                <p>
                  {n(eligible)}{' '}
                  {t(
                    'eligible now after channel and safety checks',
                    'éligibles après vérification du canal et de la sécurité'
                  )}{' '}
                  · {n(available)} {t('within limits', 'dans les limites')}
                </p>
              </div>
              {readiness === 'DAILY_LIMIT' && (
                <small>{t('Refresh the preview another day.', 'Actualisez l’aperçu un autre jour.')}</small>
              )}
              {decide && state === 'RUNNING' && !step.automatic && (
                <button
                  className='btn-primary'
                  type='button'
                  disabled={!manualCapacity(data) || busy}
                  onClick={() => setConfirm('QUEUE')}
                >
                  {t(...operations.QUEUE)}
                </button>
              )}
            </div>
          </div>
        )}
        <p>
          {n(p.registrations)} {t('signups in the date range', 'inscriptions sur la période')} · {n(p.tagged)}{' '}
          {t('tagged with this link', 'associées à ce lien')}.{' '}
          {plan.taggedOnly
            ? t('Only tagged accounts included.', 'Seuls les comptes associés au lien sont inclus.')
            : t(
                'All signups included, regardless of source.',
                'Toutes les inscriptions sont incluses, quelle que soit leur origine.'
              )}
        </p>
        <div className={s.results}>
          <div className={s.stack}>
            <div className={s.between}>
              <strong>
                {t('Accounts included', 'Comptes inclus')} · {n(p.included)}
              </strong>
              <span className={s.delta}>
                {t('Activated', 'Activés')} · {p.included ? rate(p.activated, p.included) : '—'}
              </span>
            </div>
            <StackedCounts items={breakdown} total={p.included} />
          </div>
          <div className={s.comparison}>
            <div>
              <span>{t('Contact attempted', 'Tentative de contact')}</span>
              <b>{n(p.contacted)}</b>
            </div>
            <div>
              <span>{t('Activated after an attempt', 'Activés après une tentative')}</span>
              <b>{n(p.activatedAfterContact)}</b>
            </div>
          </div>
        </div>
        <details>
          <summary>{t('How to read these counts', 'Comprendre ces chiffres')}</summary>
          <p>
            {t(
              'Accounts can appear in several plans. Both included and activated counts include people who never opted in.',
              'Les comptes peuvent figurer dans plusieurs plans. Les comptes inclus et activés comprennent aussi les personnes sans consentement.'
            )}
          </p>
          <p>{goalExplanation(plan.goal, t)}</p>
          <p>
            {t(
              'We compare activation time with the first send attempt, even if it failed. These counts cannot establish ad return or follow-up impact.',
              'On compare l’heure d’activation à la première tentative d’envoi, même en cas d’échec. Ces chiffres ne prouvent pas l’effet de la publicité ou des relances.'
            )}
          </p>
        </details>
        {!closed && (
          <details open={(plan.taggedOnly && state === 'DRAFT') || undefined}>
            <summary>{t('Google Play campaign link', 'Lien de campagne Google Play')}</summary>
            <p>
              {t(
                'Use this link in an external ad that opens Google Play. A tag is recorded only for eligible new Android signups that allow campaign measurement. Links may be shared.',
                'Utilisez ce lien pour une publicité externe vers Google Play. Seules les nouvelles inscriptions Android éligibles qui autorisent la mesure peuvent être associées au lien. Le lien peut être partagé.'
              )}
            </p>
            <label>
              {t('Ad destination', 'Destination de la publicité')}
              <input value={playLink(id)} readOnly onFocus={(e) => e.target.select()} />
            </label>
            <button
              type='button'
              className='btn-neutral btn-sm'
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(playLink(id));
                  setCopied(true);
                } catch {
                  setCopied('manual');
                }
              }}
            >
              {copied === true ? t('Copied', 'Copié') : t('Copy link', 'Copier le lien')}
            </button>
            {copied === 'manual' && (
              <small>{t('Select and copy the link above.', 'Sélectionnez et copiez le lien ci-dessus.')}</small>
            )}
          </details>
        )}
        {decide && confirm && (
          <Dialog compact busy={busy} close={close} heading={t(...operations[confirm])}>
            {confirm === 'QUEUE' ? (
              <BatchPreview {...{ data, busy, decide, close, refresh, error }} />
            ) : (
              <>
                <strong>
                  {plan.name} · {label(state)}
                </strong>
                <p>
                  {confirm === 'START' || confirm === 'RESUME'
                    ? t(
                        'The audience and goal stay fixed. Only the current step can run. Automatic steps require Automation to be on. Manual batches require confirmation. Missed or discarded messages never repeat.',
                        'L’audience et l’objectif restent fixes. Seule l’étape en cours peut être exécutée. Les étapes automatiques exigent l’automatisation active. Chaque lot manuel doit être confirmé. Les messages expirés ou supprimés ne seront pas renvoyés.'
                      )
                    : t(
                        'This discards queued messages. Submissions in progress may finish. Discarded assignments will not repeat.',
                        'Les messages en file seront supprimés. Les envois en cours peuvent aboutir. Les attributions supprimées ne seront pas répétées.'
                      )}
                </p>
                {confirm === 'CANCEL' && (
                  <strong>{t('This plan cannot be resumed.', 'Ce plan ne pourra plus reprendre.')}</strong>
                )}
                {error && <p role='alert'>{error}</p>}
                <div className={s.between}>
                  <button type='button' className='btn-neutral' disabled={busy} onClick={close}>
                    {t('Back', 'Retour')}
                  </button>
                  <button
                    type='button'
                    className='btn-primary'
                    disabled={busy}
                    onClick={() => decide({ version: row.version, operation: confirm })}
                  >
                    {t('Confirm', 'Confirmer')}
                  </button>
                </div>
              </>
            )}
          </Dialog>
        )}
      </section>
      {!!data.outcomes?.length && <FollowUpResults outcomes={data.outcomes} comparing={!!plan.referenceSteps} />}
      {plan.steps.map((item, i) => {
        const stage = stages[i];
        return (
          <section className={s.card} key={i}>
            <div className={s.between}>
              <h3>
                {t('Step', 'Étape')} {i + 1} ·{' '}
                {item.automatic ? t('Automatic', 'Automatique') : t('Manual', 'Manuelle')} ·{' '}
                {label(item.channel === 'PUSH' ? 'PUSH_PAIR' : item.channel)} · {label(item.topic)}
              </h3>
              <strong>
                {t(...segments[item.segment])} · {t('Max', 'Max.')} {n(item.limit)}
              </strong>
            </div>
            <p>
              {t('Day', 'Jour')} {item.day} · {date(stage.opens)} → {date(stage.closes)}{' '}
              {t('(end excluded)', '(fin exclue)')}
            </p>
            <div className={s.tags}>
              {[
                ['assigned', t('People assigned', 'Personnes sélectionnées')],
                ['queued', t('Queued', 'En attente')],
                ['attempted', t('Send attempts', 'Tentatives d’envoi')],
                ['accepted', t('Accepted or delivered', 'Acceptés ou livrés')],
                ['skipped', t('Skipped', 'Ignorés')]
              ].map(([key, title]) => (
                <span key={key}>
                  {title} · {n(stage[key])}
                </span>
              ))}
            </div>
            {plan.referenceSteps && (
              <details>
                <summary>
                  {t('Original schedule', 'Calendrier initial')} · {t('Day', 'Jour')} {plan.referenceSteps[i].day}
                  {' · '}
                  {label(plan.referenceSteps[i].channel === 'PUSH' ? 'PUSH_PAIR' : plan.referenceSteps[i].channel)}
                </summary>
                {Object.entries(plan.referenceSteps[i].messages).map(([lang, copy]) => (
                  <div className={s.message} key={lang} lang={lang}>
                    <small>
                      {label(lang)} · {label(copy.route)}
                    </small>
                    <strong>{copy.subject}</strong>
                    <p>{copy.body}</p>
                  </div>
                ))}
              </details>
            )}
            <details>
              <summary>
                {t('Review messages', 'Voir les messages')} · {Object.keys(item.messages).map(label).join(', ')}
              </summary>
              <div className={s.fields}>
                {Object.entries(item.messages).map(([lang, copy]) => (
                  <div key={lang} className={s.message}>
                    <small>
                      {label(lang)} · {label(copy.route)}
                    </small>
                    <strong>{copy.subject}</strong>
                    <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{copy.body}</p>
                  </div>
                ))}
              </div>
            </details>
          </section>
        );
      })}
    </div>
  );
}

export function FollowUps({ canWrite, intent, catalog }) {
  const { t, label, n, action } = useGrowth();
  const [page, setPage] = useState(0);
  const [selected, select] = useState(null);
  const [editing, edit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pending = useRef(false);
  const list = useRead(useCallback((signal) => growth.followUps(page, signal), [page]));
  const unavailable = [404, 405, 501].includes(list.error?.status);
  const load = useCallback((signal) => growth.followUp(selected, signal), [selected]);
  const details = useRead(selected && !editing ? load : null);
  function open(id, create = false) {
    select(id);
    edit(create);
    setError('');
    setNotice('');
  }
  async function submit(input) {
    if (!canWrite || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result =
        editing && selected
          ? await intent('revise-' + selected, { version: editing.version, plan: input }, (body, key) =>
              growth.reviseFollowUp(selected, body, key)
            )
          : editing
            ? await intent('follow-draft', input, growth.createFollowUp)
            : await intent('follow-' + selected, input, (body, key) => growth.decideFollowUp(selected, body, key));
      if (editing && !selected) setPage(0);
      open(result.id);
      list.retry();
      details.retry();
      if (editing)
        setNotice(
          editing.state === 'PAUSED'
            ? t('Changes saved. The plan is still paused.', 'Modifications enregistrées. Le plan reste en pause.')
            : t('Draft saved. No messages sent.', 'Brouillon enregistré. Aucun envoi.')
        );
      if (result.queued) setNotice(n(result.queued) + ' ' + t('queued', 'en attente'));
    } catch (e) {
      if (e.status === 409 && selected) {
        open(selected);
        details.retry();
        list.retry();
        setError(
          t(
            'The plan or its availability changed. Review the refreshed preview.',
            'Le plan ou sa disponibilité a changé. Vérifiez l’aperçu actualisé.'
          )
        );
      } else {
        setError(
          e.status && e.status < 500
            ? e.message
            : t(
                'No confirmation received. Retry the same request or refresh the plan to check its status.',
                'Aucune confirmation reçue. Réessayez la même demande ou actualisez le plan pour vérifier son état.'
              )
        );
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <div className={s.stack}>
      {!editing && (
        <section className={s.card}>
          <div className={s.between}>
            {selected ? (
              <button type='button' className={s.link} disabled={busy} onClick={() => open(null)}>
                ← {t('All plans', 'Tous les plans')}
              </button>
            ) : (
              <div>
                <h2>{t('Follow-ups after external ads', 'Relances après une publicité externe')}</h2>
                <p>
                  {t(
                    'Reach opted-in signups until they activate a product.',
                    'Relancez les inscrits ayant donné leur accord jusqu’à l’activation du produit.'
                  )}
                </p>
              </div>
            )}
            <div className={s.row}>
              {!selected && <DownloadExamples />}
              {canWrite &&
                selected &&
                !details.data?.row.plan?.referenceSteps &&
                ['DRAFT', 'PAUSED'].includes(details.data?.row.state) && (
                  <button
                    type='button'
                    className='btn-neutral'
                    disabled={busy || !catalog.data}
                    onClick={() => open(selected, { ...details.data.row, currentStep: details.data.currentStep })}
                  >
                    {details.data.row.state === 'PAUSED'
                      ? t('Edit future steps', 'Modifier les prochaines étapes')
                      : t('Edit draft', 'Modifier le brouillon')}
                  </button>
                )}
              {selected && (
                <button
                  type='button'
                  className='btn-neutral'
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    setNotice('');
                    details.retry();
                    list.retry();
                  }}
                >
                  {t('Refresh', 'Actualiser')}
                </button>
              )}
              {canWrite && (
                <button
                  type='button'
                  className='btn-primary'
                  disabled={busy || !catalog.data || !list.data}
                  onClick={() => open(null, true)}
                >
                  {t('New plan', 'Nouveau plan')}
                </button>
              )}
            </div>
          </div>
          {catalog.error && <ReadState query={catalog} />}
          {!selected &&
            (list.data ? (
              <>
                {list.data.length > 0 && (
                  <div className={s.planGrid}>
                    {list.data.map(({ id, plan, state }) => (
                      <button
                        key={id}
                        type='button'
                        className={s.choice}
                        onClick={() => open(id)}
                        aria-label={plan.name}
                      >
                        <span className={s.state} data-state={state}>
                          {label(state)}
                        </span>
                        <b>{plan.name}</b>
                        <span>{goalLabel(plan, t, action, catalog.data?.billProducts)}</span>
                        <small>
                          {t('Signups', 'Inscriptions')} · {plan.from} – {plan.through} UTC
                        </small>
                      </button>
                    ))}
                  </div>
                )}
                {(list.data.length === 0 || page > 0 || list.data.length === 25) && (
                  <div className={s.row}>
                    {(page > 0 || list.data.length === 25) && (
                      <>
                        <button
                          className='btn-neutral btn-sm'
                          disabled={busy || page === 0}
                          onClick={() => {
                            open(null);
                            setPage(page - 1);
                          }}
                        >
                          {t('Previous', 'Précédent')}
                        </button>
                        <button
                          className='btn-neutral btn-sm'
                          disabled={busy || list.data.length < 25}
                          onClick={() => {
                            open(null);
                            setPage(page + 1);
                          }}
                        >
                          {t('Next', 'Suivant')}
                        </button>
                      </>
                    )}
                    {!list.data.length && <small>{t('No plans here yet.', 'Aucun plan ici.')}</small>}
                  </div>
                )}
              </>
            ) : unavailable ? (
              <div className={s.row} role='status'>
                {t('Follow-ups are unavailable on this server.', 'Les relances sont indisponibles sur ce serveur.')}
                <button type='button' className={s.link} onClick={list.retry}>
                  {t('Retry', 'Réessayer')}
                </button>
              </div>
            ) : (
              <ReadState query={list} />
            ))}
          {notice && <p role='status'>{notice}</p>}
          {error && <p role='alert'>{error}</p>}
        </section>
      )}
      {canWrite && editing && catalog.data && (
        <FollowUpEditor
          catalog={catalog.data}
          draft={editing.plan}
          paused={editing.state === 'PAUSED'}
          locked={editing.state === 'PAUSED' ? editing.currentStep + 1 : 0}
          busy={busy}
          cancel={() => {
            open(selected);
            details.retry();
          }}
          save={submit}
        />
      )}
      {!editing &&
        selected &&
        (details.data ? (
          <FollowUpReview
            key={selected}
            products={catalog.data?.billProducts}
            data={details.data}
            decide={canWrite ? submit : null}
            busy={busy}
            refresh={details.retry}
            error={error}
            clearError={() => setError('')}
          />
        ) : (
          <ReadState query={details} />
        ))}
      {editing && error && <p role='alert'>{error}</p>}
    </div>
  );
}
