'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import { useAdminResource } from '@/lib/use-admin-resource';
import { holdingsPage } from '@/lib/customer-holdings';
import { ContentModal } from '@/components/ContentModal';
import { DataTable } from '@/components/DataTable';
import styles from './holdings.module.css';

const useText = () => { const { locale } = useLocale();return (en, fr) => locale?.startsWith('fr') ? fr : en; };
const date = value => value ? new Date(value).toLocaleString() : '—';
const validKey = key => typeof key === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key);
const sendIntent = intent => ({ create: () => api.customerEmailCampaigns.create(intent.body, intent.key), send: () => api.customerEmailCampaigns.send(intent.id, intent.body, intent.key), cancel: () => api.customerEmailCampaigns.cancel(intent.id, intent.body, intent.key) })[intent.operation]();

function useCampaignWrite(actor, onSaved) {
  const storageKey = `fondeka:customer-email-campaign:${actor}`;
  const [intent, setIntent] = useState(null), [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const pending = useRef(null), lock = useRef(false), callback = useRef(onSaved);callback.current = onSaved;
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw);
        if (String(saved.actor) !== String(actor) || !validKey(saved.key) || !['create', 'send', 'cancel'].includes(saved.operation) || !saved.body || saved.operation !== 'create' && !validKey(saved.id)) throw new Error('The saved email request needs review before another request can be sent.');
        pending.current = saved;setIntent(saved);
      }
      setReady(true);
    } catch (failure) { setError(failure.message || 'Browser storage is required to recover interrupted email requests.'); }
  }, [actor, storageKey]);
  async function save(operation, id, body) {
    if (!ready || lock.current) return;
    lock.current = true;setBusy(true);setError('');
    try {
      const next = pending.current || { actor: String(actor), operation, id, body, key: crypto.randomUUID() };
      if (!pending.current) { sessionStorage.setItem(storageKey, JSON.stringify(next));pending.current = next;setIntent(next); }
      const result = await sendIntent(next);
      if (!validKey(result?.id) || !Number.isSafeInteger(result.version) || next.operation !== 'create' && (result.id !== next.id || result.version !== next.body.expectedVersion + 1)) throw new Error('The email request could not be confirmed. Retry the saved request.');
      sessionStorage.removeItem(storageKey);pending.current = null;setIntent(null);callback.current(result);
    } catch (failure) {
      setError(failure.message || 'The outcome is unconfirmed. Retry the saved request.');
      if ([400, 401, 403, 404, 409, 422].includes(failure.status)) {
        sessionStorage.removeItem(storageKey);pending.current = null;setIntent(null);
      }
    } finally { lock.current = false;setBusy(false); }
  }
  return { intent, ready, busy, error, frozen: !ready || busy || Boolean(intent), save };
}
function Status({ resource }) {
  const text = useText();
  return <>{resource.loading && <p role="status">{text('Loading…', 'Chargement…')}</p>}{resource.error && <p role="alert" className="alert alert-error">{resource.error} <button type="button" className="btn-neutral" onClick={resource.reload}>{text('Retry', 'Réessayer')}</button></p>}</>;
}
function WriteStatus({ write }) {
  const text = useText();
  return <>{write.busy && <p role="status">{text('Saving request…', 'Enregistrement de la demande…')}</p>}{write.error && <p role="alert" className="alert alert-error">{write.error}</p>}{write.intent && !write.busy && <section className="card"><p>{text('A saved email request is awaiting confirmation. Retry that exact request before making another change.', 'Une demande d’email enregistrée attend confirmation. Réessayez cette demande exacte avant une autre modification.')}</p><button type="button" className="btn-primary" onClick={() => write.save()}>{text('Retry saved email request', 'Réessayer la demande d’email enregistrée')}</button></section>}</>;
}
function Table({ resource, columns, setPage }) {
  return <><Status resource={resource} />{resource.data && <DataTable rows={resource.data.content} columns={columns} page={resource.data.page.number} pageSize={resource.data.page.size} totalElements={resource.data.page.totalElements} totalPages={resource.data.page.totalPages} onPageChange={setPage} showAccountQuickNav={false} showIndex={false} />}</>;
}

export default function CustomerEmailCampaignDialog({ audience, onClose }) {
  const { adminProfile } = useAuth(), text = useText();
  const [selected, setSelected] = useState(null), [revision, setRevision] = useState(0);
  const write = useCampaignWrite(adminProfile.id, result => { setSelected(result.id);setRevision(value => value + 1); });
  useEffect(() => { if (write.intent?.id) setSelected(write.intent.id); }, [write.intent]);
  const title = selected ? text('Email campaign delivery', 'Livraison de la campagne email') : audience || write.intent?.operation === 'create' ? text('Compose service notice', 'Rédiger un avis de service') : text('Email campaign history', 'Historique des campagnes email');
  return <ContentModal title={title} width="min(1200px, 96vw)" onClose={onClose} closeLabel={text('Close', 'Fermer')}>
    <WriteStatus write={write} />
    {selected ? <CustomerEmailCampaignDetail key={`${selected}:${revision}`} id={selected} write={write} onBack={() => setSelected(null)} /> : audience || write.intent?.operation === 'create' ? <CustomerEmailComposer audience={write.intent?.operation === 'create' ? write.intent.body : audience} write={write} /> : <CustomerEmailCampaignHistory onSelect={setSelected} />}
  </ContentModal>;
}

export function CustomerEmailComposer({ audience, write }) {
  const text = useText();
  const [subject, setSubject] = useState(audience.subject || ''), [message, setMessage] = useState(audience.message || '');
  useEffect(() => { if (write.intent?.operation === 'create') { setSubject(write.intent.body.subject);setMessage(write.intent.body.message); } }, [write.intent]);
  return <form className={styles.page} onSubmit={event => { event.preventDefault();write.save('create', null, { kind: audience.kind || 'ALL', search: audience.search || null, accountIds: audience.accountIds || [], subject, message }); }}>
    <p>{text('One message will go to each reviewed email address. Creating a preview saves a draft and does not send emails.', 'Un même message sera envoyé à chaque adresse email vérifiée. La création de l’aperçu enregistre un brouillon sans envoyer d’emails.')}</p>
    <div className="card">{text('Audience', 'Destinataires')}: {audience.kind || 'ALL'}{audience.search && ` · ${audience.search}`}{audience.accountIds?.length > 0 && ` · ${audience.accountIds.length} ${text('selected customers', 'clients sélectionnés')}`}</div>
    <label className={styles.field}>{text('Subject', 'Objet')}<input aria-label={text('Email subject', 'Objet de l’email')} required maxLength={200} disabled={write.frozen} value={subject} onChange={event => setSubject(event.target.value)} /></label>
    <label className={styles.field}>{text('Message', 'Message')}<textarea aria-label={text('Email message', 'Message de l’email')} required maxLength={20000} rows={12} disabled={write.frozen} value={message} onChange={event => setMessage(event.target.value)} placeholder={text('Explain the affected service, withdrawal deadline and withdrawal steps.', 'Expliquez le service concerné, la date limite et les étapes du retrait.')} /></label>
    <button className="btn-primary" disabled={write.frozen}>{text('Preview message and recipients', 'Prévisualiser le message et les destinataires')}</button>
  </form>;
}

export function CustomerEmailCampaignHistory({ onSelect }) {
  const text = useText(), [page, setPage] = useState(0);
  const load = useCallback(async signal => holdingsPage(await api.customerEmailCampaigns.list({ page, size: 20 }, { signal })), [page]);
  const resource = useAdminResource(page, load);
  const columns = [
    { key: 'subject', label: text('Subject', 'Objet'), priority: 0 }, { key: 'state', label: text('Status', 'Statut') },
    { key: 'recipientCount', label: text('Recipients', 'Destinataires') }, { key: 'deliveredCount', label: text('Delivered', 'Livrés') },
    { key: 'bouncedCount', label: text('Bounced', 'Rejets') }, { key: 'createdAt', label: text('Created', 'Créé le'), render: row => date(row.createdAt) },
    { key: 'actions', label: text('Details', 'Détails'), render: row => <button type="button" className="btn-neutral" onClick={() => onSelect(row.id)}>{text('View delivery', 'Voir la livraison')}</button> }
  ];
  return <section className={styles.page}><button type="button" className="btn-neutral" onClick={resource.reload}>{text('Refresh campaigns', 'Actualiser les campagnes')}</button><Table resource={resource} columns={columns} setPage={setPage} /></section>;
}

export function CustomerEmailCampaignDetail({ id, write, onBack }) {
  const text = useText(), [page, setPage] = useState(0), [status, setStatus] = useState(''), [confirmSend, setConfirmSend] = useState(false);
  const load = useCallback(signal => api.customerEmailCampaigns.get(id, { signal }), [id]);
  const recipientLoad = useCallback(async signal => holdingsPage(await api.customerEmailCampaigns.recipients(id, { page, size: 20, ...(status ? { status } : {}) }, { signal })), [id, page, status]);
  const campaign = useAdminResource(id, load), recipients = useAdminResource(JSON.stringify([id, page, status]), recipientLoad);
  useEffect(() => { const timer = setInterval(() => { campaign.reload();recipients.reload(); }, 10000);return () => clearInterval(timer); }, [campaign.reload, recipients.reload]);
  const value = campaign.data;
  const columns = [
    { key: 'name', label: text('Customer', 'Client'), render: row => <Link href={`/dashboard/accounts/accounts/${row.accountId}`}>{row.name || `#${row.accountId}`}</Link> },
    { key: 'email', label: text('Email', 'Email') }, { key: 'status', label: text('Delivery status', 'Statut de livraison') },
    { key: 'acceptedAt', label: text('Submitted', 'Soumis'), render: row => date(row.acceptedAt) },
    { key: 'deliveredAt', label: text('Delivered', 'Livré'), render: row => date(row.deliveredAt) },
    { key: 'errorCode', label: text('Detail', 'Détail') }
  ];
  const metrics = [['recipientCount', text('Recipients', 'Destinataires')], ['queuedCount', text('Queued', 'En attente')], ['dispatchingCount', text('Sending', 'Envoi en cours')], ['submittedCount', text('Submitted to Mailjet', 'Soumis à Mailjet')], ['deliveredCount', text('Delivered', 'Livrés')], ['bouncedCount', text('Bounced', 'Rejets')], ['blockedCount', text('Blocked', 'Bloqués')], ['unknownCount', text('Outcome unknown', 'Résultat inconnu')], ['failedCount', text('Failed', 'Échecs')], ['skippedCount', text('No longer eligible', 'Plus éligibles')], ['canceledCount', text('Canceled', 'Annulés')]];
  return <section className={styles.page}>
    <div className={styles.tabs}><button type="button" className="btn-neutral" disabled={write.frozen} onClick={onBack}>{text('Back', 'Retour')}</button><button type="button" className="btn-neutral" onClick={() => { campaign.reload();recipients.reload(); }}>{text('Refresh delivery', 'Actualiser la livraison')}</button></div>
    <Status resource={campaign} />
    {value && <><h3>{value.subject}</h3><span>{value.state} · {date(value.createdAt)}</span><article className={`card ${styles.message}`}>{value.message}</article>
      {value.state === 'DRAFT' && <div>
        <small>{text('From and reply address', 'Adresse d’envoi et de réponse')} · noreply@fondekamail.com</small>
        <p>{text('Please do not reply to this email. For help, contact support in the Fondeka app.', 'Merci de ne pas répondre à cet e-mail. Pour obtenir de l’aide, contactez l’assistance dans l’application Fondeka.')}</p>
        <a className="btn-primary" href="https://www.fondeka.com/HomeScreen" rel="noreferrer" target="_blank">Open Fondeka · Ouvrir Fondeka ↗</a>
      </div>}
      <p>{text('The audience and message are frozen for this campaign. Duplicate email addresses are included once.', 'Les destinataires et le message sont figés pour cette campagne. Chaque adresse email est incluse une seule fois.')}</p>
      <small>{value.eligibleCustomerCount} {text('eligible customers', 'clients éligibles')} · {value.skippedEmailCount} {text('missing, invalid or duplicate email addresses excluded', 'adresses absentes, invalides ou dupliquées exclues')}</small>
      <div className={styles.summary}>{metrics.map(([key, label]) => <div key={key}><strong>{label}</strong><span>{value[key]}</span></div>)}</div>
      <p>{text('Delivered means Mailjet confirmed acceptance by the recipient’s mail server. Submission alone is not delivery. Unknown outcomes are held for review and are not automatically resent.', 'Livré signifie que Mailjet a confirmé l’acceptation par le serveur email du destinataire. Une soumission seule n’est pas une livraison. Les résultats inconnus sont à examiner et ne sont pas renvoyés automatiquement.')}</p>
      {value.capability?.reason && <p role="status">{value.capability.reason}</p>}
      {value.state === 'DRAFT' && (!confirmSend ? <button type="button" className="btn-primary" disabled={write.frozen || !value.capability?.sendingAvailable} onClick={() => setConfirmSend(true)}>{text('Send reviewed campaign', 'Envoyer la campagne vérifiée')}</button> : <section className="card"><p>{text('Send this exact message to', 'Envoyer ce message exact à')} <strong>{value.recipientCount}</strong> {text('email addresses now?', 'adresses email maintenant ?')}</p><div className={styles.tabs}><button type="button" className="btn-primary" disabled={write.frozen || !value.capability?.sendingAvailable} onClick={() => write.save('send', id, { expectedVersion: value.version })}>{text('Confirm and send emails', 'Confirmer et envoyer les emails')}</button><button type="button" className="btn-neutral" disabled={write.frozen} onClick={() => setConfirmSend(false)}>{text('Keep reviewing', 'Continuer la vérification')}</button></div></section>)}
      {['DRAFT', 'SENDING', 'AWAITING_DELIVERY', 'NEEDS_REVIEW'].includes(value.state) && <button type="button" className="btn-neutral" disabled={write.frozen} onClick={() => write.save('cancel', id, { expectedVersion: value.version })}>{value.state === 'DRAFT' ? text('Discard draft', 'Abandonner le brouillon') : text('Stop remaining queued emails', 'Arrêter les emails encore en attente')}</button>}
      <label className={styles.field}>{text('Filter recipients by status', 'Filtrer les destinataires par statut')}<select aria-label={text('Recipient status', 'Statut du destinataire')} value={status} onChange={event => { setStatus(event.target.value);setPage(0); }}>{['', 'DRAFT', 'QUEUED', 'DISPATCHING', 'ACCEPTED', 'DELIVERED', 'DEFERRED', 'BOUNCED', 'BLOCKED', 'FAILED', 'UNKNOWN', 'SKIPPED', 'CANCELED'].map(item => <option key={item} value={item}>{item || text('All recipients', 'Tous les destinataires')}</option>)}</select></label>
      <Table resource={recipients} columns={columns} setPage={setPage} />
    </>}
  </section>;
}
