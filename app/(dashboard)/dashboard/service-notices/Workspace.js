'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import { useAdminResource } from '@/lib/use-admin-resource';
import { growthAccess } from '@/lib/growth';
import { initialForm, kinds, products, activities } from '@/lib/service-notices';
import { Compose, Messages } from './Compose';
import s from './notices.module.css';

const notices = api.serviceNotices;
const channels = { EMAIL: ['Email', 'E-mail'], PUSH: ['Push', 'Push'], ANNOUNCEMENT: ['Private announcement', 'Annonce privée'] };
const states = {
  DRAFT: ['Draft', 'Brouillon'], SCHEDULED: ['Scheduled', 'Programmé'], RUNNING: ['In progress', 'En cours'],
  PROCESSED: ['Processed', 'Traité'], CANCELED: ['Canceled', 'Annulé'], EXPIRED: ['Expired', 'Expiré'],
  QUEUED: ['Queued', 'En attente'], SENDING: ['Sending', 'Envoi en cours'], ACCEPTED: ['Accepted', 'Accepté'],
  DELIVERED: ['Delivered', 'Distribué'], BOUNCED: ['Bounced', 'Rejeté'], BLOCKED: ['Blocked', 'Bloqué'],
  COMPLAINT: ['Complaint', 'Plainte'], SKIPPED: ['Skipped', 'Ignoré'], FAILED: ['Failed', 'Échec'], UNKNOWN: ['Unknown', 'Inconnu']
};

function useLabels() {
  const { locale } = useLocale();
  const t = (en, fr) => locale === 'fr' ? fr : en;
  const n = value => value == null ? '—' : Number(value).toLocaleString(locale);
  const date = value => value ? new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const label = key => t(...(states[key] || kinds[key] || channels[key] || products[key] || activities[key] || [key,key]));
  return { t, n, date, label, locale };
}

function audienceText(filter, label, t) {
  if (filter.everyone) return t('All customers', 'Tous les clients');
  if (filter.previous) return t('Original incident', 'Incident initial') + ' · ' + filter.previous;
  return [
    filter.countries?.join(', '), filter.product && label(filter.product),
    filter.activity && filter.activity !== 'ANY' && label(filter.activity),
    filter.inactiveSince && t('Since ', 'Depuis le ') + filter.inactiveSince,
    filter.from && t('Joined from ', 'Inscription dès le ') + filter.from,
    filter.through && t('Joined through ', 'Inscription jusqu’au ') + filter.through
  ].filter(Boolean).join(' · ');
}

export function Review({ row, health, busy, perform, restore, revise }) {
  const { t, n, label, date } = useLabels();
  const [checked, setChecked] = useState(false);
  const { definition: draft, reach, state, id, version } = row;
  const email = health.find(item => item.channel === 'EMAIL');
  const draftOnly = state === 'DRAFT';
  const inactive = ['ACCOUNT_CLOSURE','CARD_CLOSURE'].includes(draft.kind);
  const unavailable = draft.channels.filter(channel => {
    if (channel === 'EMAIL' && !reach.email || channel === 'PUSH' && !reach.push) return false;
    return !health.some(item => item.channel === channel && item.ready);
  });
  const enableSend = checked && !busy && unavailable.length === 0 && reach.accounts > reach.uncovered;
  const send = () => {
    if (!enableSend) return;
    const prompt = t('Approve delivery to ', 'Confirmer l’envoi à ') + n(reach.accounts) + t(' accounts?', ' comptes ?');
    if (window.confirm(prompt)) perform('send', id, { version, recipients: reach.accounts, serviceOnly: true });
  };
  const cancel = () => {
    if (window.confirm(t('Cancel this notice and hide its announcements? In-flight messages may still arrive.', 'Annuler cet avis et retirer ses annonces ? Les envois en cours peuvent encore arriver.')))
      perform('cancel', id, { version });
  };
  return <section className={s.stack}>
    <div className={s.card}>
      <div className={s.between}><h2>{label(draft.kind)}</h2><strong className={s.badge}>{label(state)}</strong></div>
      <p>{audienceText(draft.filter, label, t)}</p>
      <div className={s.metrics}>
        {[[t('Accounts', 'Comptes'), reach.accounts],[t('Unique verified emails', 'E-mails uniques vérifiés'), reach.email],
          [t('Registered phones', 'Téléphones enregistrés'), reach.push],[t('No selected channel', 'Aucun canal sélectionné'), reach.uncovered]]
          .map(([title,count]) => <div key={title}><b>{n(count)}</b><small>{title}</small></div>)}
      </div>
      <div className={s.row}>
        <strong>{draft.channels.map(label).join(' + ')}</strong>
        <span>FR {n(reach.french)} · EN {n(reach.english)}</span>
      </div>
      <small>{row.startsAt || draft.startsAt ? date(row.startsAt || draft.startsAt) : t('On approval', 'Dès approbation')} → {date(row.expiresAt)}</small>
      <small>{t('Saved', 'Enregistré')} {date(row.createdAt)} · #{row.author}
        {row.approvedAt && <> · {t('Approved', 'Approuvé')} {date(row.approvedAt)} · #{row.approvedBy}</>}</small>
      {draftOnly && email?.remaining != null && reach.email > email.remaining && <p className={s.alert}>
        {t('The remaining SES quota will not cover this audience in one pass. Unsent email waits for capacity until expiry.',
          'Le quota SES restant ne couvre pas tous ces destinataires. Les envois attendront le renouvellement du quota jusqu’à expiration.')}
      </p>}
      {inactive && <p>{t('This notice changes no account or card. The link opens Fondeka and does not guarantee continued access.',
        'Cet avis ne modifie aucun compte ni aucune carte. Le lien ouvre Fondeka sans garantir le maintien de l’accès.')}</p>}
      <Messages value={draft} t={t} />
    </div>
    {row.approvedAt && <div className={s.card}>
      <div className={s.between}><h2>{t('Delivery results', 'Résultats de diffusion')}</h2>
        <button type="button" className="btn-neutral" disabled={busy} onClick={() => perform('report', id)}>{t('Download CSV', 'Télécharger le CSV')}</button></div>
      {draft.channels.map(channel => <div className={s.row} key={channel}>
        <strong>{label(channel)}</strong>
        {Object.entries(row.delivery?.[channel] || {}).map(([status,count]) => <span key={status}>{label(status)} {n(count)}</span>)}
      </div>)}
      <small>{t('Accepted means the provider accepted the request. Delivery does not confirm that the customer read the notice.',
        'Accepté signifie que le prestataire a reçu la demande. La distribution ne confirme pas la lecture par le client.')}</small>
      {['MAINTENANCE','OUTAGE'].includes(draft.kind) && new Date(row.startsAt) <= new Date() &&
        <button className="btn-neutral" disabled={busy} onClick={() => restore(id)}>{t('Draft restoration for this audience', 'Préparer un avis de rétablissement pour ces comptes')}</button>}
    </div>}
    <div className={s.card}>
      {draftOnly && <>
        {!!unavailable.length && <div className={s.alert}>{t('Unavailable', 'Indisponible')} · {unavailable.map(label).join(', ')}</div>}
        <label className={s.check}><input type="checkbox" checked={checked} disabled={busy} onChange={e => setChecked(e.target.checked)} />
          {t('I verified the recipients, timing and both messages. This is an essential service notice without promotional content.',
            'J’ai vérifié les destinataires, les dates et les deux messages. Cet avis de service essentiel ne contient aucune promotion.')}</label>
      </>}
      <div className={s.row}>
        {draftOnly && <button className="btn-primary" disabled={!enableSend} onClick={send}>
          {draft.startsAt ? t('Schedule', 'Programmer') : t('Approve and send', 'Approuver et envoyer')} · {n(reach.accounts)}
        </button>}
        {draftOnly && <button className="btn-neutral" disabled={busy} onClick={revise}>{t('Edit as new draft', 'Modifier dans un nouveau brouillon')}</button>}
        {!['EXPIRED','CANCELED'].includes(state) && <button className="btn-danger" disabled={busy} onClick={cancel}>
          {draftOnly ? t('Discard draft','Supprimer le brouillon') : t('Stop notice','Arrêter la diffusion')}
        </button>}
      </div>
    </div>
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
    ...initialForm(draft.kind), en: draft.en, fr: draft.fr, product: filter.product || '', countries: filter.countries?.join(', ') || '',
    from: filter.from || '', through: filter.through || '', activity: filter.activity || 'ANY', everyone: !!filter.everyone,
    inactiveSince: filter.inactiveSince || '', previous: filter.previous, push: draft.channels.includes('PUSH'),
    announcement: draft.channels.includes('ANNOUNCEMENT'), startsAt: local(draft.startsAt), expiresAt: local(draft.expiresAt)
  };
}

function Workspace() {
  const { t, label, n, date, locale } = useLabels();
  const [page, setPage] = useState(0);
  const [id, open] = useState(null);
  const [form, edit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const attempt = useRef(null);
  const health = useAdminResource('notice-health', notices.health);
  const resource = useAdminResource([id,page], useCallback(signal => id ? notices.get(id, signal) : notices.list(page, signal), [id,page]));
  const refresh = () => { health.reload(); resource.reload(); fail(''); };
  const reload = health.reload;
  useEffect(() => {
    const timer = setInterval(reload, 45000);
    return () => clearInterval(timer);
  }, [reload]);
  const live = health.data || [];
  const email = live.find(item => item.channel === 'EMAIL');
  function select(next, draft = null) {
    open(next);
    edit(draft);
    fail('');
    window.scrollTo({ top: 0 });
  }
  async function perform(action, target, payload) {
    if (busy) return;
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
    } catch (issue) { fail(issue.message || t('Unable to confirm this operation.', 'Impossible de confirmer cette opération.')); }
    finally { setBusy(false); }
  }
  const problem = health.error || (!form && resource.error);
  return <main className={s.stack}>
    <header className={s.between}>
      <div><h1>{t('Service notices', 'Avis de service')}</h1>
        <p>{t('Essential updates for customers, independent of marketing preferences.', 'Informations essentielles pour les clients, indépendantes des préférences marketing.')}</p></div>
      <div className={s.row}>
        <button className="btn-neutral" disabled={busy} onClick={refresh}>{t('Refresh', 'Actualiser')}</button>
        {!form && !id ? <button className="btn-primary" disabled={busy} onClick={() => select(null, initialForm())}>{t('New notice', 'Nouvel avis')}</button>
          : <button className="btn-neutral" disabled={busy} onClick={() => select(null)}>{t('All notices', 'Tous les avis')}</button>}
      </div>
    </header>
    <div className={s.health} aria-live="polite">
      <strong>Amazon SES · {health.loading ? '…' : email?.ready ? t('Ready', 'Prêt') : t('Unavailable', 'Indisponible')}</strong>
      {email?.reason && <span>{email.reason}</span>}
      <span>{n(email?.remaining)} {t('remaining in rolling 24 h', 'restants sur 24 h glissantes')}</span>
      <span>{n(email?.perSecond)} / s</span>
      <small>{date(email?.checkedAt)}</small>
    </div>
    {problem && <div role="alert" className={s.alert}>{problem}</div>}
    {form ? <Compose t={t} initial={form} busy={busy} review={payload => perform('draft', null, payload)} back={() => select(id)} /> :
      resource.loading ? <p>{t('Loading notices…','Chargement des avis…')}</p> : id && resource.data ?
        <Review key={id} row={resource.data} health={live} busy={busy} perform={perform}
          restore={previous => select(id, initialForm('RESTORED', previous))} revise={() => select(id, copyForm(resource.data))} /> :
        !id && resource.data && <section className={s.card}>
          <div className={s.between}><h2>{t('Notice history', 'Historique des avis')}</h2><small>{t('Page', 'Page')} {page + 1}</small></div>
          {!resource.data.length && <p>{t('No notices on this page. Start a draft to preview who will receive it.', 'Aucun avis sur cette page. Créez un brouillon pour vérifier les destinataires.')}</p>}
          {resource.data.map(row => <button key={row.id} type="button" className={s.entry} onClick={() => select(row.id)}>
            <span><strong>{row.definition[locale === 'fr' ? 'fr' : 'en'].subject}</strong><small>{label(row.definition.kind)} · {date(row.createdAt)}</small></span>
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
  </main>;
}

export default function ServiceNoticesPage() {
  const { session, adminProfile } = useAuth();
  const { t } = useLabels();
  const actor = growthAccess(session, adminProfile);
  if (!actor.read) return <p role="alert">{t('Super Admin access required.', 'Accès réservé aux super administrateurs.')}</p>;
  return <Workspace key={actor.id} />;
}
