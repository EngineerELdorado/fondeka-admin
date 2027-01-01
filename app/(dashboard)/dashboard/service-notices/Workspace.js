'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import { useAdminResource } from '@/lib/use-admin-resource';
import { dashboardAccess } from '@/lib/dashboard-access.mjs';
import { initialForm, kinds, products, activities, savedRules, targetingSummary, primarySender, senderDetails } from '@/lib/service-notices';
import { Compose, Messages, PushPreview } from './Compose';
import { useReviewCatalogs } from './Targeting';
import EmailBlocks from './EmailBlocks';
import { DeliveryHealth, DeliveryResults } from './Delivery';
import s from './notices.module.css';

const notices = api.serviceNotices;
const channels = { EMAIL: ['Email', 'E-mail'], PUSH: ['Push', 'Push'], ANNOUNCEMENT: ['Private announcement', 'Annonce privée'] };
const states = {
  DRAFT: ['Draft', 'Brouillon'], SCHEDULED: ['Scheduled', 'Programmé'], RUNNING: ['In progress', 'En cours'],
  PROCESSED: ['Processed', 'Traité'], CANCELED: ['Canceled', 'Annulé'], EXPIRED: ['Expired', 'Expiré'],
  QUEUED: ['Queued', 'En attente'], SENDING: ['Sending', 'Envoi en cours'], ACCEPTED: ['Accepted', 'Accepté'],
  DELIVERED: ['Delivered', 'Distribué'], BOUNCED: ['Bounced', 'Rejeté'], BLOCKED: ['Blocked', 'Bloqué'],
  COMPLAINT: ['Complaint', 'Plainte'], SKIPPED: ['Skipped', 'Ignoré'], FAILED: ['Failed', 'Échec'], UNKNOWN: ['Uncertain', 'Incertain']
};

function useLabels() {
  const { locale } = useLocale();
  const t = (en, fr) => locale === 'fr' ? fr : en;
  const n = value => value == null ? '—' : Number(value).toLocaleString(locale);
  const date = value => value ? new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const label = key => t(...(states[key] || kinds[key] || channels[key] || products[key] || activities[key] || [key,key]));
  return { t, n, date, label, locale };
}

function audienceLines(filter, label, t, catalog) {
  if (filter.everyone) return [t('All customers in every country', 'Tous les clients dans tous les pays')];
  if (filter.previous) return [t('Saved audience of notice', 'Destinataires de l’avis') + ' · ' + filter.previous];
  return [
    filter.countries?.length > 0 && t('Account countries', 'Pays des comptes') + ' — ' + filter.countries.join(', '),
    ...targetingSummary(filter,t,catalog),
    filter.activity && filter.activity !== 'ANY' && label(filter.activity),
    filter.inactiveSince && t('Since ', 'Depuis le ') + filter.inactiveSince + ' UTC',
    filter.from && t('Joined from ', 'Inscription dès le ') + filter.from + ' UTC',
    filter.through && t('Joined through ', 'Inscription jusqu’au ') + filter.through + ' UTC'
  ].filter(Boolean);
}

export function Review({ row, health, busy, perform, restore, revise }) {
  const labels = useLabels();
  const { t, n, label, date } = labels;
  const [checked, setChecked] = useState(false);
  const { definition: draft, reach, state, id, version } = row;
  const email = health.find(item => item.channel === 'EMAIL');
  const draftOnly = state === 'DRAFT';
  const sender = senderDetails(draft);
  const primaryUnavailable = sender.domain === primarySender && reach.email > 0 && !email?.primarySenderReady;
  const inactive = ['ACCOUNT_CLOSURE','CARD_CLOSURE'].includes(draft.kind);
  const started = row.approvedAt && Date.parse(row.startsAt) <= Date.now();
  const canRestore = started && ['MAINTENANCE','OUTAGE'].includes(draft.kind);
  const catalog = useReviewCatalogs(draft.filter);
  const audience = audienceLines(draft.filter, label, t, catalog);
  const expiry = row.expiresAt || draft.expiresAt;
  const start = row.startsAt || draft.startsAt;
  const [revision, setRevision] = useState(null);
  const [cutoff, setCutoff] = useState(false);
  const scheduled = state === 'SCHEDULED' && Date.parse(start) > Date.now() && !cutoff;
  useEffect(() => {
    if (state !== 'SCHEDULED' || !start) return;
    let timer;
    function checkTime() {
      const remaining = Date.parse(start) - Date.now();
      if (remaining > 0) timer = setTimeout(checkTime, Math.min(remaining, 2147483647));
      else setCutoff(true);
    }
    checkTime();
    return () => clearTimeout(timer);
  }, [state, start]);
  const updateText = patch => {
    setChecked(false);
    setRevision(current => ({ ...current, ...patch }));
  };
  const changed = revision && ['en','fr'].some(lang =>
    ['subject','body'].some(field => revision[lang][field] !== draft[lang][field]));
  const complete = revision && ['en','fr'].every(lang =>
    ['subject','body'].every(field => revision[lang][field].trim() && !/\[[^\]]+\]/.test(revision[lang][field])));
  const saveText = () => {
    if (!scheduled || !checked || !complete || !changed || busy) return;
    if (Date.parse(start) <= Date.now()) return setCutoff(true);
    perform('scheduledCopy', id, {
      approval: { version, recipients: reach.accounts, serviceOnly: true, senderDomain: sender.domain, noReply: sender.noReply },
      en: revision.en, fr: revision.fr
    });
  };
  const schedule = (start ? date(start) : t('On approval', 'Dès approbation')) + ' → ' + date(expiry)
    + ' · ' + Intl.DateTimeFormat().resolvedOptions().timeZone;
  // Match the server's one-minute grace period when approval crosses the scheduled start.
  const outdated = () => Date.parse(expiry) <= Date.now() || Date.parse(start) < Date.now() - 60000;
  const [missed, setMissed] = useState(false);
  const needsRevision = draftOnly && (missed || outdated());
  const unavailable = draft.channels.filter(channel => {
    if (channel === 'EMAIL' && !reach.email || channel === 'PUSH' && !reach.push) return false;
    return !health.some(item => item.channel === channel && item.ready);
  });
  const enableSend = draftOnly && checked && !busy && !needsRevision && !primaryUnavailable && unavailable.length === 0 && reach.accounts > reach.uncovered;
  const send = () => {
    if (!enableSend) return;
    const prompt = [
      t('Approve delivery to ', 'Confirmer l’envoi à ') + n(reach.accounts) + t(' accounts?', ' comptes ?'),
      label(draft.kind) + ' · ' + audience.join(' · '), draft.channels.map(label).join(' + '), schedule,
      t('From', 'De') + ' · ' + sender.from, t('Reply-To', 'Répondre à') + ' · ' + sender.replyTo
    ].join('\n');
    if (!window.confirm(prompt)) return;
    if (outdated()) return setMissed(true);
    perform('send', id, { version, recipients: reach.accounts, serviceOnly: true,
      senderDomain: sender.domain, noReply: sender.noReply });
  };
  const cancel = () => {
    const question = draftOnly ? t('Discard this unsent draft?', 'Supprimer ce brouillon non envoyé ?')
      : t('Cancel this notice and hide its announcements? In-flight messages may still arrive.', 'Annuler cet avis et retirer ses annonces ? Les envois en cours peuvent encore arriver.');
    if (window.confirm(question)) perform('cancel', id, { version });
  };
  return <section className={s.stack}>
    <div className={s.card}>
      <div className={s.between}><h2>{label(draft.kind)}</h2><strong className={s.badge}>{label(state)}</strong></div>
      <div className={s.push}>
        <strong>{t('Saved audience', 'Destinataires enregistrés')}</strong>
        <ul className={s.filters}>{audience.map(item => <li key={item}>{item}</li>)}</ul>
        {draft.filter.previous && <small>{t(
          'Includes the original audience even when delivery failed or was skipped. No new accounts are added.',
          'Les destinataires initiaux restent inclus même en cas d’échec ou d’envoi ignoré. Aucun nouveau compte n’est ajouté.'
        )}</small>}
      </div>
      <div className={s.metrics}>
        {[[t('Accounts', 'Comptes'), reach.accounts],[t('Unique verified emails', 'E-mails uniques vérifiés'), reach.email],
          [t('Trusted push registrations', 'Inscriptions push fiables'), reach.push],[t('Unreachable on selected channels', 'Injoignables sur les canaux choisis'), reach.uncovered]]
          .map(([title,count]) => <div key={title}><b>{n(count)}</b><small>{title}</small></div>)}
      </div>
      <div className={s.row}>
        <strong>{draft.channels.map(label).join(' + ')}</strong>
        <span>FR {n(reach.french)} · EN {n(reach.english)}</span>
      </div>
      <details>
        <summary>{t('How recipients are counted', 'Calcul des destinataires')}</summary>
        <p>{t('The saved audience is fixed. Email and push counts can overlap. Each verified address counts once. Blacklisted accounts are excluded from every channel. Blocked addresses are excluded from email. The worker rechecks eligibility and matching destinations before sending. Language follows the latest device preference, then the account country.',
          'Les destinataires sont fixés à l’enregistrement. Les comptes avec e-mail et push peuvent se recouper. Chaque adresse vérifiée compte une fois. Les comptes sur liste noire sont exclus de tous les canaux. Les adresses bloquées sont exclues des envois par e-mail. Le service revérifie les critères et les coordonnées avant l’envoi. La langue dépend de la dernière préférence de l’appareil, puis du pays du compte.')}</p>
      </details>
      <strong>{schedule}</strong>
      <small>{t('Saved', 'Enregistré')} {date(row.createdAt)} · #{row.author}
        {row.approvedAt && <> · {t('Approved', 'Approuvé')} {date(row.approvedAt)} · #{row.approvedBy}</>}</small>
      {draftOnly && email?.remaining != null && reach.email > email.remaining && <p className={s.alert}>
        {t('The remaining SES quota will not cover this audience in one pass. Unsent email waits for capacity until expiry.',
          'Le quota SES restant ne couvre pas tous ces destinataires. Les envois attendront le renouvellement du quota jusqu’à expiration.')}
      </p>}
      {inactive && <p className={s.alert}>{t('This notice cannot close or reopen an account or card. Opening the link takes the customer to the app or website and does not cancel a closure.',
        'Cet avis ne ferme ni ne réactive aucun compte ou carte. Le lien ouvre l’application ou le site sans annuler une clôture.')}</p>}
      {!draftOnly && draft.senderDomain && <div className={s.sender}>
        <span>{t('From', 'De')} · {sender.from}</span>
        <span>{t('Reply-To', 'Répondre à')} · {sender.replyTo}</span>
      </div>}
      {scheduled && !revision && <div className={s.row}>
        <button type="button" className="btn-neutral" disabled={busy} onClick={() => updateText({ en: draft.en, fr: draft.fr })}>
          {t('Edit scheduled text', 'Modifier le texte programmé')}
        </button>
        <small>{t('Available until delivery starts', 'Disponible jusqu’au début de la diffusion')} · {date(start)}</small>
      </div>}
      {revision ? <>
        <p>{t('Only the subjects and messages change. The saved audience, channels, sender and schedule stay the same. The last saved text will be sent automatically.',
          'Seuls les objets et les messages changent. Les destinataires, les canaux, l’expéditeur et la date restent identiques. Le dernier texte enregistré sera envoyé automatiquement.')}</p>
        <fieldset className={s.stack} disabled={busy || !scheduled}>
          <Messages value={{...draft,...revision}} t={t} edit={updateText} textOnly preview={false} />
          {draft.channels.includes('PUSH') && <PushPreview t={t} value={{...draft,...revision}} />}
          {!complete && <p role="alert" className={s.alert}>{t('Complete both translations.', 'Complétez les deux traductions.')}</p>}
          <label className={s.check}><input type="checkbox" checked={checked} disabled={!changed || !complete}
            onChange={event => setChecked(event.target.checked)} />
            {t('I approve both messages for the scheduled audience. This notice contains no promotion.',
              'J’approuve les deux messages pour les destinataires prévus. Cet avis ne contient aucune promotion.')}</label>
        </fieldset>
        <div className={s.row}>
          <button type="button" className="btn-primary" disabled={busy || !scheduled || !changed || !complete || !checked} onClick={saveText}>
            {t('Save and keep schedule', 'Enregistrer et garder la programmation')}
          </button>
          <button type="button" className="btn-neutral" disabled={busy} onClick={() => { setRevision(null); setChecked(false); }}>
            {t('Discard edits', 'Abandonner les modifications')}
          </button>
        </div>
      </> : <>
        <Messages value={draft} t={t} preview={draftOnly || scheduled} />
        {draft.channels.includes('PUSH') && <PushPreview t={t} value={draft} />}
      </>}
      {state === 'SCHEDULED' && !scheduled && <p role="alert" className={s.alert}>{t(
        'The send time has arrived. Edits are locked. Refresh to see delivery progress.',
        'L’heure d’envoi est arrivée. Le texte est verrouillé. Actualisez pour suivre la diffusion.'
      )}</p>}
    </div>
    {row.approvedAt && <DeliveryResults labels={labels} row={row} busy={busy} download={() => perform('report', id)} />}
    {!revision && (state !== 'CANCELED' || started) && <div className={s.card}>
      {draftOnly && <>
        {needsRevision && <div className={s.alert} role="alert">{t('This schedule has passed. Set new dates in a new draft and review its audience.', 'Cette période est dépassée. Modifiez les dates dans un nouveau brouillon et vérifiez les destinataires.')}</div>}
        {reach.accounts <= reach.uncovered && <div className={s.alert}>{t('No accounts are reachable on these channels.', 'Aucun compte joignable sur ces canaux.')}</div>}
        {primaryUnavailable && <div role="alert" className={s.alert}>{t(
          'The fondeka.com sender is unavailable. Wait for it to recover or revise the draft to use fondekamail.com.',
          'Le domaine fondeka.com est indisponible. Attendez son rétablissement ou modifiez le brouillon pour utiliser fondekamail.com.'
        )}</div>}
        {!!unavailable.length && <div className={s.alert}>{t('Unavailable', 'Indisponible')} · {unavailable.map(label).join(', ')}</div>}
        <label className={s.check}><input type="checkbox" checked={checked} disabled={busy || needsRevision} onChange={e => setChecked(e.target.checked)} />
          <span>{t('I verified the sender, reply settings, recipients, timing and both messages. This is an essential service notice without promotional content.',
            'J’ai vérifié l’expéditeur, les réponses, les destinataires, les dates et les deux messages. Cet avis de service essentiel ne contient aucune promotion.')}
          {draft.kind==='PRICE_CHANGE' && t(' I checked the old and new fees, the effective date and the delivery window before the change.',
            ' J’ai vérifié les anciens et nouveaux frais, la date d’effet et la période de diffusion avant le changement.')}
          {inactive && t(' I confirmed the closure decision, cutoff, deadline, balance handling and support process.',
            ' J’ai confirmé la décision de clôture, la date limite d’inactivité, l’échéance, le traitement du solde et l’assistance.')}</span></label>
      </>}
      <div className={s.row}>
        {draftOnly && <button className="btn-primary" disabled={!enableSend} onClick={send}>
          {draft.startsAt ? t('Schedule', 'Programmer') : t('Approve and send', 'Approuver et envoyer')} · {n(reach.accounts)}
        </button>}
        {started && <button className="btn-neutral" disabled={busy} onClick={() => restore(id,'CORRECTION')}>
          {t('Draft correction for this audience','Préparer un rectificatif pour ces comptes')}
        </button>}
        {canRestore &&
          <button className="btn-neutral" disabled={busy} onClick={() => restore(id)}>{t('Draft restoration for this audience', 'Préparer un avis de rétablissement pour ces comptes')}</button>}
        {(draftOnly || state === 'EXPIRED') && <button className="btn-neutral" disabled={busy} onClick={revise}>{t('Edit as new draft', 'Modifier dans un nouveau brouillon')}</button>}
        {!['EXPIRED','CANCELED'].includes(state) && <button className="btn-danger" disabled={busy} onClick={cancel}>
          {draftOnly ? t('Discard draft','Supprimer le brouillon') : t('Stop notice','Arrêter la diffusion')}
        </button>}
      </div>
    </div>}
  </section>;
}

function copyForm({ definition: draft }) {
  const filter = draft.filter;
  function local(value) {
    if (!value) return '';
    const when = new Date(value);
    return new Date(when.getTime() - when.getTimezoneOffset() * 60000).toISOString().slice(0,16);
  }
  return {
    ...initialForm(draft.kind), senderDomain: senderDetails(draft).domain, noReply: draft.noReply !== false,
    en: draft.en, fr: draft.fr, products: savedRules(filter), criteria: filter.criteria || {}, countries: filter.countries?.join(', ') || '',
    from: filter.from || '', through: filter.through || '', activity: filter.activity || 'ANY', everyone: !!filter.everyone,
    inactiveSince: filter.inactiveSince || '', previous: filter.previous, push: draft.channels.includes('PUSH'),
    announcement: draft.channels.includes('ANNOUNCEMENT'), startsAt: local(draft.startsAt), expiresAt: local(draft.expiresAt)
  };
}

export function Workspace() {
  const labels = useLabels();
  const { t, label, n, date, locale } = labels;
  const [page, setPage] = useState(0);
  const [id, open] = useState(null);
  useEffect(() => {
    const ref = new URLSearchParams(window?.location?.search || '').get('notice');
    if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(ref || '')) {
      open(ref);
    }
  }, []);
  const [form, edit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const attempt = useRef(null);
  const pending = useRef(false);
  const health = useAdminResource('notice-health', notices.health);
  const resource = useAdminResource([id,page], useCallback(signal => id ? notices.get(id, signal) : notices.list(page, signal), [id,page]));
  const refresh = () => { health.reload(); resource.reload(); fail(''); };
  const reload = health.reload;
  useEffect(() => {
    const timer = setInterval(reload, 45000);
    return () => clearInterval(timer);
  }, [reload]);
  const live = health.data || [];
  function select(next, draft = null) {
    open(next);
    edit(draft);
    fail('');
    window.scrollTo({ top: 0 });
  }
  async function perform(action, target, payload) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    fail('');
    try {
      if (action === 'report') {
        const url = URL.createObjectURL(await notices.report(target));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'service-notice-' + target + '.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        return;
      }
      const intent = JSON.stringify([action,target,payload]);
      if (attempt.current?.intent !== intent) attempt.current = { intent, key: crypto.randomUUID() };
      const key = attempt.current.key;
      const result = action === 'draft' ? await notices.draft(payload, key) : await notices[action](target, payload, key);
      attempt.current = null;
      select(result.id);
      resource.reload();
      reload();
    } catch (issue) {
      if (issue.status === 409 && (action === 'send' || action === 'cancel')) {
        resource.reload();
        reload();
      }
      fail(issue.message || t('Unable to confirm this operation.', 'Impossible de confirmer cette opération.'));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const problem = health.error || (!form && resource.error);
  return <div className={s.stack}>
    <header className={s.between}>
      <div><h1>{t('Service notices', 'Avis de service')}</h1>
        <p>{t('Service updates only. Marketing preferences stay unchanged. Use Growth for offers.', 'Informations de service uniquement. Les préférences marketing restent inchangées. Utilisez Croissance pour les offres.')}</p></div>
      <div className={s.row}>
        <button className="btn-neutral" disabled={busy} onClick={refresh}>{t('Refresh', 'Actualiser')}</button>
        {!form && !id ? <button className="btn-primary" disabled={busy} onClick={() => select(null, initialForm())}>{t('New notice', 'Nouvel avis')}</button>
          : <button className="btn-neutral" disabled={busy} onClick={() => select(null)}>{t('All notices', 'Tous les avis')}</button>}
      </div>
    </header>
    <DeliveryHealth labels={labels} health={health} />
    {!form && !id && <EmailBlocks t={t} date={date} />}
    {problem && <div role="alert" className={s.alert}>{problem}</div>}
    {form ? <Compose t={t} initial={form} primaryReady={live.some(h => h.channel === 'EMAIL' && h.primarySenderReady)} revising={!!id && resource.data?.state === 'DRAFT'} busy={busy}
      original={form.previous && form.previous === resource.data?.id ? resource.data : null}
      review={payload => perform('draft', null, payload)} back={() => select(id)} /> :
      resource.loading ? <p>{t('Loading notices…','Chargement des avis…')}</p> : id && resource.data ?
        <Review key={id + ':' + resource.data.version} row={resource.data} health={live} busy={busy} perform={perform}
          restore={(previous,kind='RESTORED') => select(id, initialForm(kind, previous))} revise={() => select(id, copyForm(resource.data))} /> :
        !id && resource.data && <section className={s.card}>
          <div className={s.between}><h2>{t('Notice history', 'Historique des avis')}</h2><small>{t('Page', 'Page')} {page + 1}</small></div>
          {!resource.data.length && <p>{t('No notices on this page. Start a draft to preview who will receive it.', 'Aucun avis sur cette page. Créez un brouillon pour vérifier les destinataires.')}</p>}
          {resource.data.map(row => <button key={row.id} type="button" className={s.entry} onClick={() => select(row.id)}>
            <span><strong>{row.definition[locale === 'fr' ? 'fr' : 'en'].subject}</strong><small>{label(row.definition.kind)} · {row.state === 'SCHEDULED' ? t('Sends ', 'Envoi le ') + date(row.startsAt) : date(row.createdAt)}{row.definition.senderDomain && ' · ' + row.definition.senderDomain}</small></span>
            <span>{n(row.reach.accounts)} {t('accounts','comptes')}</span>
            <span className={s.badge}>{label(row.state)}</span>
          </button>)}
          <div className={s.row}>
            <button className="btn-neutral" disabled={!page} onClick={() => setPage(page - 1)}>{t('Previous','Précédent')}</button>
            <button className="btn-neutral" disabled={resource.data.length < 10} onClick={() => setPage(page + 1)}>{t('Next','Suivant')}</button>
          </div>
        </section>}
    {busy && <p role="status">{t('Working…','En cours…')}</p>}
    {error && <div role="alert" className={s.alert}>{error}</div>}
  </div>;
}

export default function ServiceNoticesPage() {
  const { session, adminProfile } = useAuth();
  const { t } = useLabels();
  const actor = dashboardAccess({ session, adminProfile });
  if (!actor.write) return <p role="alert">{t('Super Admin access required.', 'Accès réservé aux super administrateurs.')}</p>;
  return <Workspace key={actor.id} />;
}
