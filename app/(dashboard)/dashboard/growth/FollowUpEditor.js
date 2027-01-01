import { useRef, useState } from 'react';
import { offers, billName, goalExplanation, goalLabel, templateSteps } from '@/lib/growth-follow-ups';
import { transactionActionOption } from '@/lib/transaction-actions';
import { CountrySelect } from '@/components/CountrySelect';
import { Dialog, useGrowth } from './shared';
import { MessagePreview } from './FollowUpMessages';
import s from './growth.module.css';

export const segments = {
  ALL: ['All unactivated accounts', 'Comptes non activés'],
  UNTRIED: ['Haven’t tried yet', 'Aucun essai'],
  TRIED: ['Tried without activating', 'Essai sans activation']
};

const actionName = (code, lang) => transactionActionOption(code, lang).name;
const blankMessage = (route) => ({ subject: '', body: '', route });
function newStep(day, previous, locale) {
  const route = Object.values(previous.messages)[0]?.route || 'HOME';
  return {
    day,
    automatic: previous.automatic,
    segment: 'ALL',
    channel: 'PUSH',
    topic: previous.topic,
    limit: 50000,
    messages: { [locale]: blankMessage(route) }
  };
}
const iso = (date) => date.toISOString().slice(0, 10);
const dayAt = (start, offset) => iso(new Date(Date.parse(start) + offset * 86400000));
export function initialPlan(catalog, locale, now = new Date()) {
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
  return {
    name: '',
    from: iso(now),
    through: iso(last),
    perSignup: true,
    productCadence: true,
    months: 6,
    markets: catalog.markets?.length === 1 ? [...catalog.markets] : [],
    goal: 'API_ACCESS',
    taggedOnly: false,
    steps: templateSteps(catalog, 'API_ACCESS', null, actionName)
  };
}

export function followUpDates(plan) {
  if (!plan.through || !Number.isInteger(plan.months) || plan.months < 1 || plan.months > 24) return null;
  const start = new Date(plan.through + 'T00:00:00Z');
  if (Number.isNaN(+start)) return null;
  if (plan.perSignup) {
    if (!plan.from || plan.from > plan.through || plan.through > dayAt(plan.from, 365)) return null;
    // Match LocalDate.plusMonths for every signup, including leap days and month ends.
    let days = Infinity;
    let through;
    for (let date = Date.parse(plan.from); date <= +start; date += 86400000) {
      const signup = new Date(date);
      const month = signup.getUTCMonth() + plan.months;
      const last = new Date(Date.UTC(signup.getUTCFullYear(), month + 1, 0)).getUTCDate();
      const end = Date.UTC(signup.getUTCFullYear(), month, Math.min(last, signup.getUTCDate()));
      days = Math.min(days, (end - date) / 86400000);
      through = iso(new Date(end));
    }
    return { start: plan.from, through, days };
  }
  start.setUTCDate(start.getUTCDate() + 1);
  const end = new Date(start);
  end.setUTCMonth(start.getUTCMonth() + Number(plan.months), 1);
  const days = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(start.getUTCDate(), days));
  return { start: iso(start), through: iso(new Date(+end - 1)), days: Math.round((end - start) / 86400000) };
}

export function planIssue(plan, t, today = iso(new Date())) {
  const dates = followUpDates(plan);
  if (!plan.name.trim() || plan.name.length > 100) return t('Name your plan.', 'Nommez votre plan.');
  if (
    !dates ||
    !plan.from ||
    plan.from < '2000-01-01' ||
    plan.through > '2100-12-31' ||
    plan.from > plan.through ||
    plan.through > dayAt(plan.from, 365)
  )
    return t(
      'Choose up to 366 signup days and 1 to 24 months of follow-up.',
      'Choisissez jusqu’à 366 jours d’inscription et 1 à 24 mois de relance.'
    );
  if (dates.through < today)
    return t(
      'This plan has already ended. Extend the follow-up period.',
      'Ce plan est terminé. Prolongez la période de relance.'
    );
  if (!plan.markets.length || plan.markets.length > 250)
    return t('Select 1 to 250 countries.', 'Choisissez de 1 à 250 pays.');
  if (plan.goal === 'BILL_PRODUCT' && !plan.billCode) return t('Choose a bill product.', 'Choisissez un fournisseur.');
  if (!plan.steps.length || plan.steps.length > 24) return t('Add 1 to 24 steps.', 'Ajoutez de 1 à 24 étapes.');
  for (const [i, item] of plan.steps.entries()) {
    const prefix = t('Step ', 'Étape ') + (i + 1) + ' · ';
    if (plan.perSignup && !item.automatic)
      return (
        prefix +
        t('Use automatic delivery for individual starts.', 'Envoi automatique requis pour les départs individuels.')
      );
    const first = i ? plan.steps[i - 1].day + 1 : 0;
    if (!Number.isInteger(item.day) || item.day < first || item.day >= dates.days)
      return prefix + t('Choose an increasing day within the plan.', 'Choisissez un jour ultérieur dans la période.');
    if (!Number.isInteger(item.limit) || item.limit < 1 || item.limit > 50000)
      return prefix + t('Choose 1 to 50,000 people.', 'Choisissez de 1 à 50 000 personnes.');
    if (!Object.keys(item.messages).length) return prefix + t('Select a language.', 'Sélectionnez une langue.');
    for (const [lang, { subject, body, route }] of Object.entries(item.messages)) {
      const field = prefix + lang.toUpperCase() + ' · ';
      if (!subject.trim() || !body.trim() || !route || subject.length > 150 || body.length > 3000)
        return (
          field + t('Complete the title, message and destination.', 'Complétez le titre, le message et la destination.')
        );
      if (/https?:\/\/|www\./i.test(subject + ' ' + body) || body.includes('{{'))
        return (
          field + t('Remove links and placeholders from your copy.', 'Retirez les liens et les variables du texte.')
        );
    }
  }
  return '';
}

export function FollowUpEditor({ catalog, save, busy, cancel, draft, paused = false, locked = 0 }) {
  const { t, label, action, locale } = useGrowth();
  const [plan, setPlan] = useState(() => draft || initialPlan(catalog, locale));
  const [custom, setCustom] = useState(!!draft);
  const [pending, setPending] = useState(null);
  const [expanded, expand] = useState(null);
  const removedCopy = useRef([]);
  const products = catalog.billProducts || [];
  const selected = plan.billCode ? 'BILL:' + plan.billCode : plan.goal;
  const patch = (fields) => {
    const next = { ...plan, ...fields };
    if (fields.steps) setCustom(true);
    if (
      !custom &&
      !fields.steps &&
      ['months', 'from', 'through', 'perSignup'].some((key) => key in fields) &&
      followUpDates(next)
    )
      next.steps = templateSteps(catalog, plan.goal, plan.billCode, actionName, followUpDates(next).days);
    setPlan(next);
  };
  function offer(value) {
    return value.startsWith('BILL:') ? { goal: 'BILL_PRODUCT', billCode: value.slice(5) } : { goal: value };
  }
  function applyTemplate(value) {
    const next = offer(value);
    const steps = templateSteps(catalog, next.goal, next.billCode, actionName, followUpDates(plan)?.days);
    removedCopy.current = [];
    setPlan({ ...plan, billCode: undefined, ...next, steps, productCadence: true });
    setPending(null);
    setCustom(false);
    expand(null);
  }
  function changeGoal(value) {
    if (custom) setPending(value);
    else applyTemplate(value);
  }
  function setDelivery(automatic) {
    patch({ steps: plan.steps.map((item, i) => (i < locked ? item : { ...item, automatic })) });
  }
  const dates = followUpDates(plan);
  const routes = [
    ...new Set([
      ...Object.keys(catalog.routes || {}),
      'BUSINESS',
      'RESELLER',
      'CARDS',
      'HOME',
      'AIRTIME',
      'BILLS',
      'ESIM',
      'STORE',
      'FUNDING',
      'FEEDBACK'
    ])
  ];
  const options = (items) =>
    items.map((k) => (
      <option key={k} value={k}>
        {label(k === 'PUSH' ? 'PUSH_PAIR' : k)}
      </option>
    ));
  const num = (value, min, max, change) => (
    <input
      required
      type='number'
      value={value}
      min={min}
      max={max}
      onChange={(e) => change(e.target.value === '' ? '' : Number(e.target.value))}
    />
  );
  const tomorrow = paused && dates ? Math.max(0, Math.floor((Date.now() - Date.parse(dates.start)) / 86400000) + 1) : 0;
  const starts = plan.steps.map(({ day }) =>
    dates && Number.isInteger(day) && day >= 0 && day < dates.days ? dayAt(dates.start, day) : null
  );
  const missingProduct = plan.goal === 'BILL_PRODUCT' && !products.some((item) => item.code === plan.billCode);
  const issue =
    planIssue(plan, t) ||
    (missingProduct &&
      t(
        'This bill product is unavailable. Check the catalog before saving.',
        'Ce produit est indisponible. Vérifiez le catalogue avant d’enregistrer.'
      )) ||
    (paused && plan.steps.slice(locked).some((item) => item.day < tomorrow)
      ? t(
          'New or revised steps must start after today UTC.',
          'Les étapes modifiées doivent commencer après aujourd’hui en UTC.'
        )
      : '');
  const gap = plan.productCadence ? 3 : 14;
  const monthly = plan.productCadence ? 4 : 2;
  const shortGap = plan.steps.some(
    (item, i) =>
      (i > 0 && item.day - plan.steps[i - 1].day < gap) || (i >= monthly && item.day - plan.steps[i - monthly].day < 30)
  );
  const channels = ['PUSH', 'ANNOUNCEMENT'];
  const used = new Set(plan.steps.map((item) => item.channel));
  const disabledChannels = channels.filter(
    (channel) =>
      catalog.enabled &&
      !catalog.enabled.includes(channel) &&
      (used.has(channel) || (channel === 'ANNOUNCEMENT' && used.has('PUSH')))
  );
  const countries = new Intl.DisplayNames([locale], { type: 'region' });
  const records = [...new Set([...(catalog.markets || []), ...plan.markets])].map((alpha2Code) => ({
    alpha2Code,
    name: countries.of(alpha2Code)
  }));
  const last = plan.steps.at(-1);
  const full =
    plan.steps.length >= 24 || !dates || !Number.isInteger(last.day) || Math.max(last.day + 1, tomorrow) >= dates.days;
  return (
    <form
      className={s.stack}
      onSubmit={(e) => {
        e.preventDefault();
        if (!issue && !busy && !pending) save(plan);
      }}
    >
      <fieldset disabled={busy} className={s.stack}>
        <section className={s.card}>
          <div className={s.between}>
            <h2>
              {paused
                ? t('Edit future steps', 'Modifier les prochaines étapes')
                : draft
                  ? t('Edit draft', 'Modifier le brouillon')
                  : t('New follow-up plan', 'Nouveau plan de relance')}
            </h2>
            <button className={s.link} type='button' onClick={cancel}>
              {t('Back', 'Retour')}
            </button>
          </div>
          <div className={s.equal}>
            <label>
              {t('Plan name', 'Nom du plan')}
              <input
                required
                maxLength={100}
                placeholder='Meta · Business API · Dec 2026'
                disabled={paused}
                value={plan.name}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <label>
              {t('Offer and activation goal', 'Offre et objectif d’activation')}
              <select disabled={paused} value={selected} onChange={(e) => changeGoal(e.target.value)}>
                <optgroup label={t('Featured offers', 'Offres principales')}>
                  {Object.entries(offers).map(([code, title]) => (
                    <option key={code} value={code}>
                      {t(...title)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={t('Individual bill products', 'Factures par fournisseur')}>
                  {plan.billCode && !products.some((item) => item.code === plan.billCode) && (
                    <option value={selected}>
                      {billName(plan.billCode)} · {t('Unavailable', 'Indisponible')}
                    </option>
                  )}
                  {products.map((item) => (
                    <option key={item.code} value={'BILL:' + item.code}>
                      {billName(item.code, products)} · {item.code}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={t('Other product actions', 'Autres opérations')}>
                  {catalog.actions
                    .filter((code) => !Object.hasOwn(offers, code))
                    .map((code) => (
                      <option key={code} value={code}>
                        {action(code)}
                      </option>
                    ))}
                </optgroup>
              </select>
            </label>
          </div>
          {pending && (
            <Dialog compact heading={t('Replace steps?', 'Remplacer les étapes ?')} close={() => setPending(null)}>
              <strong>{goalLabel(offer(pending), t, action, products)}</strong>
              <p>
                {t(
                  'The template will replace your schedule and both languages of your messages. Your signup dates and markets will stay the same.',
                  'Le modèle remplacera le calendrier et les messages dans les deux langues. Les dates d’inscription et les marchés seront conservés.'
                )}
              </p>
              <div className={s.between}>
                <button type='button' className='btn-neutral' onClick={() => setPending(null)}>
                  {t('Keep my edits', 'Garder mes modifications')}
                </button>
                <button type='button' className='btn-primary' onClick={() => applyTemplate(pending)}>
                  {t('Replace steps', 'Remplacer les étapes')}
                </button>
              </div>
            </Dialog>
          )}
          <small>{goalExplanation(plan.goal, t)}</small>
          {plan.productCadence &&
            (plan.goal.endsWith('_CRYPTO') ||
              [
                'PAY_REQUEST',
                'COMMERCE_CHECKOUT_PAYMENT',
                'WITHDRAW_FROM_CARD',
                'WITHDRAW_FROM_WALLET',
                'PERSONAL_SAVING_WITHDRAWAL'
              ].includes(plan.goal)) && (
              <p className={s.note}>
                {t(
                  'Requires an unexpired interest signal for this exact action. Without one, no reminder is sent.',
                  'Un signal d’intérêt valide pour cette action précise est requis. Sans ce signal, aucune relance ne sera envoyée.'
                )}
              </p>
            )}
          <div className={s.fields}>
            <label>
              {t('First signup date · UTC', 'Première inscription · UTC')}
              <input
                required
                type='date'
                disabled={!!draft}
                value={plan.from}
                min='2000-01-01'
                max={plan.through}
                onChange={(e) => patch({ from: e.target.value })}
              />
            </label>
            <label>
              {t('Last signup date · UTC, inclusive', 'Dernière inscription incluse · UTC')}
              <input
                required
                type='date'
                disabled={!!draft}
                value={plan.through}
                min={plan.from}
                max='2100-12-31'
                onChange={(e) => patch({ through: e.target.value })}
              />
            </label>
            <label>
              {t('Months of follow-up', 'Mois de relance')}
              {num(plan.months, 1, 24, (months) => patch({ months }))}
            </label>
            <label>
              {t('When does day 0 start?', 'Quand commence le jour 0 ?')}
              <select
                value={plan.perSignup ? 'SIGNUP' : 'FIXED'}
                disabled={paused}
                onChange={(e) => patch({ perSignup: e.target.value === 'SIGNUP' })}
              >
                <option value='SIGNUP'>{t('At each signup', 'À chaque inscription')}</option>
                <option value='FIXED'>{t('After signups close', 'Après la clôture des inscriptions')}</option>
              </select>
            </label>
          </div>
          <div className={s.equal}>
            <div className={s.field}>
              <label htmlFor='follow-markets'>{t('Markets', 'Marchés')}</label>
              <CountrySelect
                id='follow-markets'
                multiple
                records={records}
                disabled={paused || busy || !records.length}
                aria-label={t('Markets', 'Marchés')}
                emptyLabel={t('Choose countries', 'Choisir les pays')}
                value={plan.markets}
                onChange={(event) =>
                  patch({ markets: Array.from(event.target.selectedOptions, (option) => option.value) })
                }
              />
              {!catalog.markets?.length && (
                <p role='alert'>{t('Enable a Growth market first.', 'Activez d’abord un marché dans Croissance.')}</p>
              )}
            </div>
            <label>
              {t('Include signups in this date range', 'Inscriptions à inclure dans la période')}
              <select
                disabled={paused}
                value={String(plan.taggedOnly)}
                onChange={(e) => patch({ taggedOnly: e.target.value === 'true' })}
              >
                <option value='false'>
                  {t('All signups in selected markets', 'Toutes les inscriptions des marchés sélectionnés')}
                </option>
                <option value='true'>
                  {t(
                    'Only signups tagged with this Google Play link',
                    'Uniquement les inscriptions associées à ce lien Google Play'
                  )}
                </option>
              </select>
            </label>
          </div>
          <p>
            {plan.taggedOnly
              ? t(
                  'Save before launching the ad to get its link. Only measured Android signups using this link qualify.',
                  'Enregistrez avant la diffusion pour obtenir le lien. Seules les inscriptions Android mesurées via ce lien seront retenues.'
                )
              : t(
                  'Includes organic signups and other ads. Dates alone cannot identify an ad source.',
                  'Inclut les inscriptions spontanées et les autres publicités. Les dates seules ne permettent pas d’identifier la source.'
                )}
          </p>
          {plan.taggedOnly && !draft && plan.through && plan.through < iso(new Date()) && (
            <p role='alert'>
              {t(
                'These signup dates have passed. A new Play link cannot tag earlier signups. Choose all signups or change the dates.',
                'Ces dates sont passées. Un nouveau lien Play ne peut pas attribuer les anciennes inscriptions. Incluez toutes les inscriptions ou changez les dates.'
              )}
            </p>
          )}
          {dates && (
            <p className={s.note}>
              <strong>
                {plan.perSignup
                  ? t('Day 0 is each person’s signup', 'Jour 0 à chaque inscription')
                  : t('Day 0', 'Jour 0') + ' · ' + dates.start + ' UTC'}
              </strong>{' '}
              · {t('Ends', 'Fin')} {dayAt(dates.through, 1)} 00:00 UTC.{' '}
              {plan.perSignup &&
                t(
                  'Step dates show the earliest start. Each person follows their own schedule automatically.',
                  'Les dates indiquent le premier départ possible. Chaque personne suit son propre calendrier automatique.'
                )}
            </p>
          )}
        </section>
        <section className={s.card}>
          <div className={s.between}>
            <div>
              <h3>{t('Follow-up schedule', 'Calendrier des relances')}</h3>
              <small>
                {plan.steps.length} {t('steps', 'étapes')}
                {channels
                  .filter((code) => used.has(code))
                  .map((code) => (
                    <span key={code}>
                      {' '}
                      · {label(code === 'PUSH' ? 'PUSH_PAIR' : code)}{' '}
                      {plan.steps.filter((step) => step.channel === code).length}
                    </span>
                  ))}
              </small>
            </div>
            <div className={s.row}>
              <button
                type='button'
                className='btn-neutral btn-sm'
                disabled={!!plan.perSignup || plan.steps.length === locked}
                onClick={() => setDelivery(false)}
              >
                {paused
                  ? t('Future steps to manual', 'Étapes à venir en manuel')
                  : t('Set all to manual', 'Tout en manuel')}
              </button>
              <button
                type='button'
                className='btn-neutral btn-sm'
                disabled={plan.steps.length === locked}
                onClick={() => setDelivery(true)}
              >
                {paused
                  ? t('Future steps to automatic', 'Étapes à venir en automatique')
                  : t('Set all to automatic', 'Tout en automatique')}
              </button>
              {!paused && custom && (
                <button type='button' className={s.link} onClick={() => setPending(selected)}>
                  {t('Restore template', 'Rétablir le modèle')}
                </button>
              )}
              <MessagePreview plan={plan} starts={starts} />
            </div>
          </div>
          <small>
            {t(
              'Open a step to edit it. Automatic delivery requires a running plan and the Automation master switch.',
              'Ouvrez une étape pour la modifier. L’envoi automatique exige un plan en cours et l’automatisation générale active.'
            )}
          </small>
          {disabledChannels.length > 0 && (
            <small role='status'>
              {t('Delivery disabled', 'Envoi désactivé')} · {disabledChannels.map(label).join(', ')}
            </small>
          )}
          {shortGap && (
            <p className={s.note}>
              {t(
                'These steps are close together. Recent recipients will have to wait and may miss a step.',
                'Ces étapes sont rapprochées. Les destinataires récemment contactés devront attendre et pourront manquer une étape.'
              )}
            </p>
          )}
          {paused && (
            <p className={s.note}>
              {t(
                'Only future steps can change. Saving keeps this plan paused.',
                'Seules les étapes à venir sont modifiables. Le plan restera en pause après enregistrement.'
              )}
            </p>
          )}
          <details>
            <summary>{t('Consent and contact limits', 'Consentement et limites de contact')}</summary>
            <p>
              {t(
                'A push and its private copy count once. In a product plan that starts with push, silent reminders require an earlier accepted push.',
                'Un push et sa copie privée comptent une seule fois. Si le plan produit commence par un push, les rappels silencieux exigent un push déjà accepté.'
              )}
            </p>
            <p>
              {plan.productCadence
                ? t(
                    'At least 72 hours between contacts, up to 4 in 30 days across plans. After 3 unanswered pushes, wait at least 30 days and for fresh interest. Private copies last up to 72 hours.',
                    'Au moins 72 h entre contacts, 4 maximum sur 30 jours tous plans confondus. Après 3 push sans réponse, pause de 30 jours minimum et nouvel intérêt requis. Les annonces restent visibles jusqu’à 72 h.'
                  )
                : t(
                    'Across plans, allow at least 14 days between contacts and at most two contacts per 30 days, including manual batches. After two unanswered attempts, the default policy requires a cooldown and renewed interest.',
                    'Tous plans et lots manuels confondus, au moins 14 jours entre les contacts et deux contacts maximum sur 30 jours. Après deux tentatives sans réponse, une pause et un nouvel intérêt sont nécessaires.'
                  )}
            </p>
            <p>
              {t(
                'A step closes when the next opens or the plan ends. Missed steps expire. Stricter limits can further reduce delivery.',
                'Une étape se termine à la suivante ou à la fin du plan. Les étapes passées expirent. Des limites plus strictes peuvent réduire les envois.'
              )}
            </p>
          </details>
          <div className={s.schedule}>
            {plan.steps.map((item, i) => {
              const update = (fields) =>
                patch({ steps: plan.steps.map((v, j) => (i === j ? { ...v, ...fields } : v)) });
              const message = (lang, fields) =>
                update({ messages: { ...item.messages, [lang]: { ...item.messages[lang], ...fields } } });
              return (
                <details
                  className={s.scheduleStep}
                  key={i}
                  open={expanded === i}
                  onToggle={(e) => {
                    if (e.currentTarget.open) expand(i);
                    else if (expanded === i) expand(null);
                  }}
                >
                  <summary>
                    <span>
                      {t('Day', 'Jour')} {item.day}
                      <small>{starts[i] || '—'}</small>
                    </span>
                    <span className={s.planChannel} data-channel={item.channel}>
                      {label(item.channel === 'PUSH' ? 'PUSH_PAIR' : item.channel)}
                    </span>
                    <span>
                      {item.messages[locale]?.subject ||
                        Object.values(item.messages)[0]?.subject ||
                        t('Add a message', 'Ajouter un message')}
                      <small>
                        {t('Step', 'Étape')} {i + 1} · {Object.keys(item.messages).join(' / ').toUpperCase()} ·{' '}
                        {t('Max', 'Max.')} {item.limit}
                      </small>
                    </span>
                    <span>
                      {i < locked
                        ? t('Locked', 'Verrouillée')
                        : item.automatic
                          ? t('Automatic', 'Automatique')
                          : t('Manual', 'Manuelle')}
                    </span>
                  </summary>
                  <fieldset disabled={i < locked} className={s.stack}>
                    <div className={s.row}>
                      {i >= locked && plan.steps.length > 1 && (
                        <button
                          className={s.link}
                          type='button'
                          onClick={() => {
                            removedCopy.current.splice(i, 1);
                            patch({ steps: plan.steps.filter((_, j) => i !== j) });
                            expand(null);
                          }}
                        >
                          {t('Remove', 'Retirer')}
                        </button>
                      )}
                    </div>
                    <div className={s.planGrid}>
                      <label>
                        {t('Start on day', 'Début au jour')}
                        {num(
                          item.day,
                          Math.max(tomorrow, i === 0 ? 0 : Number(plan.steps[i - 1].day) + 1),
                          (dates?.days || 732) - 1,
                          (day) => update({ day })
                        )}
                      </label>
                      <label>
                        {t('Delivery', 'Envoi')}
                        <select
                          value={String(item.automatic)}
                          disabled={!!plan.perSignup}
                          onChange={(e) => update({ automatic: e.target.value === 'true' })}
                        >
                          <option value='false'>{t('Manual approval', 'Validation manuelle')}</option>
                          <option value='true'>{t('Automatic', 'Automatique')}</option>
                        </select>
                      </label>
                      <label>
                        {t('Who to contact', 'Personnes à contacter')}
                        <select value={item.segment} onChange={(e) => update({ segment: e.target.value })}>
                          {Object.entries(segments).map(([id, text]) => (
                            <option key={id} value={id}>
                              {t(...text)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        {t('Channel', 'Canal')}
                        <select value={item.channel} onChange={(e) => update({ channel: e.target.value })}>
                          {options(channels)}
                        </select>
                      </label>
                      <label>
                        {t('Message topic', 'Thème du message')}
                        <select value={item.topic} onChange={(e) => update({ topic: e.target.value })}>
                          {options(catalog.topics)}
                        </select>
                      </label>
                      <label>
                        {t('Maximum people this step', 'Personnes max. pour cette étape')}
                        {num(item.limit, 1, 50000, (limit) => update({ limit }))}
                      </label>
                    </div>
                    <small>
                      {item.automatic
                        ? t(
                            'Requires a running plan and the Automation master switch.',
                            'Le plan et l’automatisation générale doivent être actifs.'
                          )
                        : t('Confirm each batch separately.', 'Confirmez chaque lot séparément.')}{' '}
                      {t(
                        'One limit covers every language and batch in this step.',
                        'La limite couvre toutes les langues et tous les lots de cette étape.'
                      )}
                    </small>
                    <div className={s.row}>
                      <strong>{t('Message languages', 'Langues du message')}</strong>
                      {['fr', 'en'].map((lang) => (
                        <label key={lang} className={s.check}>
                          <input
                            type='checkbox'
                            checked={!!item.messages[lang]}
                            onChange={(e) => {
                              const messages = { ...item.messages };
                              const cache = (removedCopy.current[i] ??= {});
                              if (e.target.checked) {
                                messages[lang] =
                                  cache[lang] || blankMessage(Object.values(messages)[0]?.route || 'HOME');
                              } else {
                                cache[lang] = messages[lang];
                                delete messages[lang];
                              }
                              update({ messages });
                            }}
                          />
                          {label(lang)}
                        </label>
                      ))}
                    </div>
                    {!Object.keys(item.messages).length && (
                      <small>{t('Select a language.', 'Sélectionnez une langue.')}</small>
                    )}
                    <div className={s.fields}>
                      {Object.entries(item.messages).map(([lang, copy]) => (
                        <div key={lang} className={s.stack}>
                          <label>
                            {label(lang)} · {t('Title', 'Titre')}
                            <input
                              required
                              maxLength={150}
                              value={copy.subject}
                              onChange={(e) => message(lang, { subject: e.target.value })}
                            />
                          </label>
                          <label>
                            {t('Message without links', 'Message sans lien')}
                            <textarea
                              required
                              rows={4}
                              maxLength={3000}
                              value={copy.body}
                              onChange={(e) => message(lang, { body: e.target.value })}
                            />
                          </label>
                          <label>
                            {t('Destination', 'Destination')}
                            <select value={copy.route} onChange={(e) => message(lang, { route: e.target.value })}>
                              {options(routes)}
                            </select>
                            <small>
                              {catalog.routes?.[copy.route] ||
                                t('Link must be configured before delivery.', 'Configurez le lien avant l’envoi.')}
                            </small>
                          </label>
                        </div>
                      ))}
                    </div>
                  </fieldset>
                </details>
              );
            })}
          </div>
          <div className={s.between}>
            <button
              type='button'
              className='btn-neutral'
              disabled={full}
              onClick={() => {
                expand(plan.steps.length);
                patch({
                  steps: [
                    ...plan.steps,
                    newStep(Math.min(Math.max(tomorrow, last.day + gap), dates.days - 1), last, locale)
                  ]
                });
              }}
            >
              {t('Add step', 'Ajouter une étape')}
            </button>
            <div className={s.row}>
              <button type='button' className='btn-neutral' onClick={cancel}>
                {t('Discard', 'Abandonner')}
              </button>
              <button
                type='submit'
                className='btn-primary'
                disabled={!!issue || busy || !!pending}
                aria-describedby={issue ? 'follow-issue' : undefined}
              >
                {paused
                  ? t('Save future steps', 'Enregistrer les étapes à venir')
                  : t('Save draft and preview', 'Enregistrer et prévisualiser')}
              </button>
            </div>
          </div>
          {issue && (
            <small id='follow-issue' role='status'>
              {issue}
            </small>
          )}
          {!paused && (
            <small>
              {t(
                'Saving sends nothing. Signup dates stay tied to the link. Pause a running plan to revise future steps.',
                'Aucun envoi à l’enregistrement. Les dates restent liées au lien. Suspendez le plan pour modifier les prochaines étapes.'
              )}
            </small>
          )}
        </section>
      </fieldset>
    </form>
  );
}
