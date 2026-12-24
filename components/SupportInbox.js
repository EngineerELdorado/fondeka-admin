'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { DashboardMenuButton } from '@/contexts/DashboardNavigationContext';
import { ContentModal } from '@/components/ContentModal';
import { useSupportComposer, useSupportViewport } from './useSupportViewport';
import { useSearchParams } from 'next/navigation';
import { SupportBell, useSupportAlerts } from './SupportAlerts';
import { supportPermissions, displayedCustomerId, supportId, supportPath, mergeSupportMessages, validSupportFile, uploadSupportFile } from '@/lib/support.mjs';
import styles from './SupportInbox.module.css';

const copy = {
  en: { title: 'Customer service', OPEN: 'Needs reply', PENDING: 'Waiting for customer', RESOLVED: 'Resolved', all: 'All conversations', mine: 'Assigned to me', unassigned: 'Unassigned', search: 'Search name, email, account or subject', country: 'Country code', empty: 'No conversations found.', select: 'Choose a conversation to read and reply.', reply: 'Reply to customer', note: 'Internal note', noteHint: 'Only admins can see this note and its files.', message: 'Write your message…', send: 'Send', retry: 'Retry the same message', sending: 'Sending…', attach: 'Attach media or PDF', uploading: 'Uploading…', unavailable: 'Attachments are not configured yet.', invalidFile: 'Choose a supported image, video, audio or PDF within the upload limit.', older: 'Load earlier messages', refresh: 'Refresh', assign: 'Assigned to', status: 'Status', history: 'Activity history', readOnly: 'You have read-only access.', denied: 'You do not have access to the support inbox.', previous: 'Previous', next: 'Next', customer: 'Customer', team: 'Fondeka team', saving: 'Saving…', loading: 'Loading…', remove: 'Remove', unread: 'Unread conversations', moreFiles: 'Attach up to five files.', frozen: 'Delivery could not be confirmed. Retry this same message to avoid sending it twice.', noMessages: 'No messages yet.', fileFailed: 'The file could not be uploaded. Please try again.', activityEmpty: 'No activity yet.', subject: 'Subject', oldest: 'Oldest first', latest: 'Latest first', close: 'Close', inbox: 'Inbox', filters: 'Filters', searchShort: 'Search conversations…', queues: 'Conversation queues', selectTitle: 'Select a conversation', selectHint: 'Select a customer from the inbox to see their messages and continue the conversation.', back: 'Back to inbox', conversation: 'Conversation', details: 'Conversation details', account: 'Account', email: 'Email', countryLabel: 'Country', replyHint: 'Visible to the customer', notePlaceholder: 'Write a private note…', sendReply: 'Send reply', addNote: 'Add note', page: 'Page', messages: 'Messages', emptyHint: 'Try a different search or adjust your filters.', clearFilters: 'Clear filters' },
  fr: { title: 'Service client', OPEN: 'À répondre', PENDING: 'En attente du client', RESOLVED: 'Résolue', all: 'Toutes les conversations', mine: 'Mes conversations', unassigned: 'Non attribuée', search: 'Rechercher nom, e-mail, compte ou sujet', country: 'Code pays', empty: 'Aucune conversation.', select: 'Choisissez une conversation pour lire et répondre.', reply: 'Répondre au client', note: 'Note interne', noteHint: 'Seuls les administrateurs voient cette note et ses fichiers.', message: 'Écrivez votre message…', send: 'Envoyer', retry: 'Réessayer le même message', sending: 'Envoi…', attach: 'Joindre un média ou PDF', uploading: 'Téléversement…', unavailable: 'Les pièces jointes ne sont pas encore configurées.', invalidFile: 'Choisissez une image, vidéo, un audio ou PDF pris en charge dans la limite autorisée.', older: 'Charger les messages précédents', refresh: 'Actualiser', assign: 'Attribuée à', status: 'Statut', history: 'Historique', readOnly: 'Vous avez un accès en lecture seule.', denied: 'Vous n’avez pas accès à la messagerie.', previous: 'Précédent', next: 'Suivant', customer: 'Client', team: 'Équipe Fondeka', saving: 'Enregistrement…', loading: 'Chargement…', remove: 'Retirer', unread: 'Conversations non lues', moreFiles: 'Joignez jusqu’à cinq fichiers.', frozen: 'L’envoi n’a pas pu être confirmé. Réessayez ce même message pour éviter un double envoi.', noMessages: 'Aucun message.', fileFailed: 'Le fichier n’a pas pu être envoyé. Veuillez réessayer.', activityEmpty: 'Aucune activité.', subject: 'Sujet', oldest: 'Les plus anciennes', latest: 'Les plus récentes', close: 'Fermer', inbox: 'Messagerie', filters: 'Filtres', searchShort: 'Rechercher une conversation…', queues: 'Files de conversations', selectTitle: 'Choisir une conversation', selectHint: 'Sélectionnez un client dans la messagerie pour lire ses messages et poursuivre la conversation.', back: 'Retour à la messagerie', conversation: 'Conversation', details: 'Détails de la conversation', account: 'Compte', email: 'E-mail', countryLabel: 'Pays', replyHint: 'Visible par le client', notePlaceholder: 'Rédigez une note privée…', sendReply: 'Envoyer la réponse', addNote: 'Ajouter la note', page: 'Page', messages: 'Messages', emptyHint: 'Essayez une autre recherche ou ajustez les filtres.', clearFilters: 'Effacer les filtres' }
};
copy.en = { ...copy.en, replyShort: 'Reply', noteShort: 'Note', private: 'Private · admins only', dashboardMenu: 'Dashboard menu', copyEmail: 'Copy email', copyingEmail: 'Copying…', copied: 'Copied', emailCopied: 'Email copied to clipboard.', copyEmailFailed: 'Could not copy automatically. Select the email and copy it.' };
copy.fr = { ...copy.fr, replyShort: 'Répondre', noteShort: 'Note', private: 'Privée · admins seuls', dashboardMenu: 'Menu du tableau de bord', copyEmail: 'Copier l’e-mail', copyingEmail: 'Copie…', copied: 'Copié', emailCopied: 'E-mail copié dans le presse-papiers.', copyEmailFailed: 'La copie automatique a échoué. Sélectionnez l’e-mail et copiez-le.' };
copy.en = { ...copy.en, desk: 'Support desk', resolve: 'Resolve conversation', reopen: 'Reopen conversation', resolvedSession: 'resolved this session', resolvedFeedback: 'Conversation resolved. Nice work.', replySent: 'Reply sent', noteAdded: 'Private note added', newMessages: 'New messages', latestMessages: 'Jump to latest messages', nextReply: 'Open needs reply', readyTitle: 'A little help goes a long way.', readyHint: 'Choose a customer on the left, or open the conversations that need a reply.', caughtUp: 'No conversations need a reply right now.', inboxReady: 'Your support space', sendShortcut: 'Ctrl / ⌘ + Enter to send', resolvedHint: 'This conversation is resolved. You can reopen it if the customer needs more help.', nextConversation: 'Next conversation', searchEmpty: 'Nothing here yet', synced: 'Updated', syncFailed: 'Refresh needed', justNow: 'just now' };
copy.fr = { ...copy.fr, desk: 'Espace assistance', resolve: 'Résoudre la conversation', reopen: 'Rouvrir la conversation', resolvedSession: 'résolues cette session', resolvedFeedback: 'Conversation résolue. Beau travail.', replySent: 'Réponse envoyée', noteAdded: 'Note privée ajoutée', newMessages: 'Nouveaux messages', latestMessages: 'Voir les derniers messages', nextReply: 'Ouvrir les conversations à répondre', readyTitle: 'Un peu d’aide fait toute la différence.', readyHint: 'Choisissez un client à gauche ou ouvrez les conversations qui attendent une réponse.', caughtUp: 'Aucune conversation n’attend de réponse pour le moment.', inboxReady: 'Votre espace assistance', sendShortcut: 'Ctrl / ⌘ + Entrée pour envoyer', resolvedHint: 'Cette conversation est résolue. Vous pouvez la rouvrir si le client a besoin d’aide.', nextConversation: 'Conversation suivante', searchEmpty: 'Rien ici pour le moment', synced: 'Actualisé', syncFailed: 'Actualisation nécessaire', justNow: 'à l’instant' };
export const supportCopy = copy;

function SupportIcon({ name, size = 18, ...props }) {
  const paths = {
    inbox: <><path d="M4 4h16v16H4z" /><path d="M4 13h5l2 3h2l2-3h5" /></>,
    chat: <path d="M20 11.5a8 8 0 0 1-8 8H5l-4 3v-11a9 9 0 0 1 19 0Z" transform="translate(1 -2) scale(.95)" />,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6 7a7 7 0 0 1 12-1l2 2M4 16l2 2a7 7 0 0 0 12-1" /></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
    filter: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2" /><circle cx="15" cy="17" r="2" /></>,
    chevron: <path d="m9 5 7 7-7 7" />,
    back: <path d="m14 5-7 7 7 7" />,
    reply: <><path d="m9 4-6 6 6 6" /><path d="M3 10h10a7 7 0 0 1 7 7v3" /></>,
    note: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h3" /></>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></>,
    history: <><path d="M3 4v5h5" /><path d="M4 9a9 9 0 1 1-1 6M12 7v5l3 2" /></>,
    attach: <path d="m8 13 6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l9-9" />,
    send: <><path d="m3 3 18 9-18 9 3-9-3-9Z" /><path d="M6 12h15" /></>,
    file: <><path d="M14 3H5v18h14V8l-5-5Z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    copy: <><rect x="8" y="8" width="12" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>;
}

function initials(name) {
  return String(name || '').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase();
}

function shortTime(value, locale) {
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}

function SupportEmpty({ title, children, loading = false }) {
  return <div className={styles.emptyState} role={loading ? 'status' : undefined}>
    <span className={`${styles.emptyIcon} ${loading ? styles.loadingIcon : ''}`}><SupportIcon name={loading ? 'refresh' : 'chat'} size={28} /></span>
    <strong>{title}</strong>{children && <p>{children}</p>}
  </div>;
}

function useVisiblePoll(load, interval = 10000, revision = 0) {
  useEffect(() => {
    let active = true, timer, busy = false;
    const tick = async () => {
      if (busy || document.hidden || !active) return;
      busy = true;
      try { await load(() => active); } finally { busy = false; }
    };
    tick(); timer = setInterval(tick, interval); document.addEventListener('visibilitychange', tick);
    return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, [load, interval, revision]);
}

export default function SupportInbox() {
  const { session, adminProfile } = useAuth();
  const alerts = useSupportAlerts();
  const selected = supportId(useSearchParams().get('conversationId'));
  const permissions = supportPermissions(session, adminProfile);
  // Remount the entire draft store on identity or authority changes. No note,
  // attachment or in-flight retry can cross that boundary.
  return <SupportInboxView key={`${adminProfile?.id}:${adminProfile?.role}:${permissions.canManage}:${alerts.allowed}`}
    permissions={permissions} selected={selected} alerts={alerts} />;
}

export function SupportInboxView({ permissions, selected, alerts }) {
  const { locale } = useLocale(); const text = String(locale).startsWith('fr') ? copy.fr : copy.en;
  const canRead = permissions.canRead && alerts.allowed;
  const setSelected = id => window.history.replaceState(null, '', supportPath(id));
  const [query, setQuery] = useState({ status: '', assignment: 'ALL', search: '', country: '', page: 0, size: 25, sort: 'LATEST' });
  const [search, setSearch] = useState(''); const [data, setData] = useState(null); const [counts, setCounts] = useState({});
  const [error, setError] = useState(''); const [refreshing, setRefreshing] = useState(false);
  const [portalTarget, setPortalTarget] = useState(null), [resolvedIds, setResolvedIds] = useState(() => new Set()), [syncedAt, setSyncedAt] = useState(null);
  const drafts = useRef(new Map());
  const viewport = useRef(null), rowRefs = useRef(new Map()), lastSelected = useRef(null);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) return;
    const media = window.matchMedia?.('(max-width: 860px)');
    const sync = () => setPortalTarget(media?.matches ? document.body : null);
    sync(); media?.addEventListener?.('change', sync);
    return () => media?.removeEventListener?.('change', sync);
  }, []);
  useSupportViewport(viewport, canRead && !alerts.suspended, portalTarget);
  useEffect(() => { if (!selected && lastSelected.current) rowRefs.current.get(lastSelected.current)?.focus({ preventScroll: true }); }, [selected]);
  const queues = useRef(null), filterDetails = useRef(null), inboxControls = useRef(null);
  useEffect(() => {
    const close = event => {
      if (event.type === 'keydown' && event.key !== 'Escape') return;
      if (event.type === 'pointerdown' && inboxControls.current?.contains(event.target)) return;
      const expanded = [queues.current, filterDetails.current].find(element => element?.open);
      if (event.type === 'keydown' && expanded?.contains(document.activeElement)) expanded.querySelector('summary')?.focus();
      if (queues.current) queues.current.open = false;
      if (filterDetails.current) filterDetails.current.open = false;
    };
    document.addEventListener('pointerdown', close);document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close);document.removeEventListener('keydown', close); };
  }, []);
  useEffect(() => { const timer = setTimeout(() => setQuery(q => ({ ...q, search, page: 0 })), 350); return () => clearTimeout(timer); }, [search]);
  const listRequest = useRef(0);
  const load = useCallback(async (alive = () => true) => {
    if (!canRead) return;
    const request = ++listRequest.current;
    const { status, ...listQuery } = query;
    try { const [page, totals] = await Promise.all([api.support.list({ ...listQuery, ...(status ? { status } : {}), country: query.country.length === 2 ? query.country : '' }), api.support.counts()]); if (alive() && request === listRequest.current) { setData(page); setCounts(totals); setSyncedAt(new Date().toISOString()); setError(''); } }
    catch (err) { if (alive() && request === listRequest.current) setError(err.message); }
  }, [query, canRead]);
  useVisiblePoll(load, 10000, alerts.revision);
  if (!canRead) return <div><DashboardMenuButton label={text.dashboardMenu} /><p role="alert">{text.denied}</p></div>;
  const filter = (key, value) => { setData(null); setQuery(q => ({ ...q, [key]: value, page: 0 })); };
  const activeFilters = Number(Boolean(query.status)) + Number(query.assignment !== 'ALL') + Number(Boolean(query.country)) + Number(query.sort !== 'LATEST');
  const statusCounts = [counts.open, counts.pending, counts.resolved];
  const allCount = statusCounts.every(Number.isFinite) ? statusCounts.reduce((sum, count) => sum + count, 0) : '—';
  const queueOptions = ['', 'OPEN', 'PENDING', 'RESOLVED'].map(status => ({ status, label: status ? text[status] : text.all, count: status ? counts[status.toLowerCase()] ?? '—' : allCount }));
  const unread = alerts.feed?.unreadConversations ?? counts.unread ?? '—';
  const currentQueue = queueOptions.find(option => option.status === query.status);
  const refresh = async () => { if (refreshing) return; setRefreshing(true); try { await alerts.refresh(); } finally { setRefreshing(false); } };
  const content = <section ref={viewport} style={alerts.suspended ? { visibility: 'hidden' } : undefined} inert={alerts.suspended ? '' : undefined} className={styles.inbox} data-view={selected ? 'conversation' : 'inbox'}>
    <h1 className="sr-only">{text.title}</h1>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <div className={styles.workspace} data-view={selected ? 'conversation' : 'inbox'}>
      <aside className={styles.sidebar} aria-label={text.inbox}>
        <div className={styles.sidebarToolbar}>
          <DashboardMenuButton className={styles.menuButton} label={text.dashboardMenu} />
          <div className={styles.deskIdentity}><span className={styles.deskIcon}><SupportIcon name="chat" size={20} /></span><div><strong>{text.desk}</strong><span className={styles.unreadTotal} aria-label={`${text.unread}: ${unread}`}>{unread} <span>{locale.startsWith('fr') ? 'non lues' : 'unread'}</span></span></div></div>
          <SupportBell />
          <button type="button" className={styles.iconButton} aria-label={text.refresh} title={text.refresh} disabled={refreshing} onClick={refresh}><SupportIcon name="refresh" className={refreshing ? styles.spinning : ''} size={16} /></button>
        </div>
        {resolvedIds.size > 0 && <div className={styles.sessionProgress} role="status"><SupportIcon name="check" size={14} /><strong>{resolvedIds.size}</strong> {text.resolvedSession}</div>}
        <div className={styles.sidebarTools}>
          <div className={styles.searchField}><SupportIcon name="search" /><input aria-label={text.search} placeholder={text.searchShort} value={search} onChange={event => setSearch(event.target.value)} /></div>
          <div className={styles.inboxControls} ref={inboxControls}>
          <details ref={queues} className={styles.queueBar} onToggle={event => { if (event.currentTarget.open && filterDetails.current) filterDetails.current.open = false; }}>
            <summary title={`${text.queues}: ${currentQueue.label}`}><span className={styles.queueLabel}>{currentQueue.label}</span><b>{currentQueue.count}</b><SupportIcon name="chevron" size={14} /></summary>
            <div className={styles.tabs} role="group" aria-label={text.queues}>{queueOptions.map(({ status, label, count }) => <button type="button" key={status || 'ALL'} aria-pressed={query.status === status} onClick={() => { filter('status', status); if (queues.current) queues.current.open = false; }}><span className={styles.queueMark}><SupportIcon name={!status ? 'chat' : status === 'OPEN' ? 'inbox' : status === 'PENDING' ? 'history' : 'check'} size={16} /></span><span className={styles.queueLabel}>{label}</span><b>{count}</b></button>)}</div>
          </details>
          <details ref={filterDetails} className={styles.filters} onToggle={event => { if (event.currentTarget.open && queues.current) queues.current.open = false; }}>
            <summary><SupportIcon name="filter" size={16} /><span>{text.filters}</span>{activeFilters > 0 && <b>{activeFilters}</b>}<SupportIcon name="chevron" size={14} /></summary>
            <div className={styles.filterFields}><label>{text.assign}<select aria-label={text.assign} value={query.assignment} onChange={e => filter('assignment', e.target.value)}><option value="ALL">{text.all}</option><option value="MINE">{text.mine}</option><option value="UNASSIGNED">{text.unassigned}</option></select></label>
              <div className={styles.filterRow}><label>{text.country}<input aria-label={text.country} placeholder="CD" maxLength={2} value={query.country} onChange={e => filter('country', e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} /></label><label>{locale.startsWith('fr') ? 'Ordre' : 'Order'}<select aria-label={locale.startsWith('fr') ? 'Ordre' : 'Order'} value={query.sort} onChange={e => filter('sort', e.target.value)}><option value="LATEST">{text.latest}</option><option value="OLDEST">{text.oldest}</option></select></label></div>
              {activeFilters > 0 && <button className={styles.textButton} type="button" onClick={() => { setData(null); setQuery(q => ({ ...q, status: '', assignment: 'ALL', country: '', sort: 'LATEST', page: 0 })); }}>{text.clearFilters}</button>}
            </div>
          </details>
          </div>
        </div>
        <div className={styles.conversations}>{!data ? <SupportEmpty title={text.loading} loading /> : !data.content.length ? <SupportEmpty title={text.empty}>{text.emptyHint}</SupportEmpty> : data.content.map(item => <button type="button" key={item.id} ref={element => { if (element) rowRefs.current.set(item.id, element); else rowRefs.current.delete(item.id); }} className={`${styles.conversationRow} ${selected === item.id ? styles.selected : ''} ${item.status === 'OPEN' || item.unreadCount > 0 ? styles.attentionRow : ''} ${item.unreadCount > 0 ? styles.unreadRow : ''}`} aria-current={selected === item.id ? 'true' : undefined} onClick={() => { lastSelected.current = item.id; setSelected(item.id); }}>
          <span className={styles.avatar}>{initials(item.customerName || text.customer)}</span>
          <span className={styles.conversationContent}>
            <span className={styles.conversationTop}><span className={styles.conversationName}><strong title={item.customerName || text.customer}>{item.customerName || text.customer}</strong>{item.countryCode && <span className={styles.country} aria-label={`${text.countryLabel}: ${item.countryCode}`}>{item.countryCode}</span>}</span><time dateTime={item.updatedAt} title={new Date(item.updatedAt).toLocaleString(locale)}>{shortTime(item.updatedAt, locale)}</time></span>
            <span className={styles.conversationBottom}><span className={styles.preview}>{item.preview}</span>{item.assignedAdminName && <span className={styles.assignee} title={`${text.assign}: ${item.assignedAdminName}`}>{item.assignedAdminName}</span>}{item.unreadCount > 0 && <b className={styles.badge} aria-label={`${item.unreadCount} ${text.unread}`}>{item.unreadCount}</b>}</span>
          </span>
        </button>)}</div>
        <div className={styles.syncState} data-error={Boolean(error)}><i /><span>{error ? text.syncFailed : refreshing || !syncedAt ? text.loading : text.synced}</span>{syncedAt && !error && <time dateTime={syncedAt}>{new Date(syncedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</time>}</div>
        {(query.page > 0 || data?.totalElements > query.size) && <div className={styles.pagination}><button type="button" aria-label={text.previous} title={text.previous} disabled={query.page === 0} onClick={() => { setData(null); setQuery(q => ({ ...q, page: q.page - 1 })); }}><SupportIcon name="back" size={16} /></button><span>{text.page} <strong>{query.page + 1}</strong>{data && ` / ${Math.max(1, Math.ceil(data.totalElements / query.size))}`}</span><button type="button" aria-label={text.next} title={text.next} disabled={!data || (query.page + 1) * query.size >= data.totalElements} onClick={() => { setData(null); setQuery(q => ({ ...q, page: q.page + 1 })); }}><SupportIcon name="chevron" size={16} /></button></div>}
      </aside>
      {selected ? <SupportThread key={selected} id={selected} drafts={drafts.current} canReply={permissions.canReply} canManage={permissions.canManage} staff={permissions.staff} revision={alerts.revision} obscured={alerts.suspended || alerts.dialogOpen} text={text} locale={locale} onChange={alerts.refresh} onResolved={() => setResolvedIds(previous => new Set([...previous, selected]))} onNext={() => { const next = data?.content.find(row => row.id !== selected && row.status === 'OPEN'); if (next) { lastSelected.current = next.id; setSelected(next.id); } else { setSelected(null); filter('status', 'OPEN'); } }} onBack={() => setSelected(null)} /> : <div className={styles.placeholder}><div className={styles.welcome}><span className={styles.welcomeArt} aria-hidden="true"><SupportIcon name="chat" size={44} /><span><SupportIcon name="check" size={17} /></span></span><span className={styles.welcomeEyebrow}>{error ? text.syncFailed : syncedAt ? text.inboxReady : text.loading}</span><h2>{text.readyTitle}</h2><p>{text.readyHint}</p><button type="button" className={styles.nextButton} onClick={() => filter('status', 'OPEN')}><SupportIcon name="inbox" size={18} />{text.nextReply}{Number.isFinite(counts.open) && <b>{counts.open}</b>}<SupportIcon name="chevron" size={15} /></button>{counts.open === 0 && <small>{text.caughtUp}</small>}{resolvedIds.size > 0 && <span className={styles.welcomeProgress}><SupportIcon name="check" size={17} />{resolvedIds.size} {text.resolvedSession}</span>}</div></div>}
    </div>
  </section>;
  return portalTarget ? createPortal(content, portalTarget) : content;
}

export function SupportThread({ id, drafts = new Map(), canReply, canManage, staff, revision, obscured, text, locale, onChange, onBack, onResolved, onNext }) {
  const [thread, setThread] = useState(null), [messages, setMessages] = useState([]), [config, setConfig] = useState(null), [agents, setAgents] = useState([]);
  const [hasMore, setHasMore] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), [uploading, setUploading] = useState(false);
  const draft = drafts.get(id);
  const saved = !canManage && (draft?.internalNote || draft?.retry?.internalNote) ? null : draft;
  const otherMode = useRef(canManage ? saved?.otherMode : undefined);
  const switchMode = note => {
    if (!canManage || note === internalNote || busy || uploading || retry) return;
    const previous = otherMode.current;
    otherMode.current = { body, files };
    setBody(previous?.body || ''); setFiles(previous?.files || []); setInternalNote(note);
  };
  const [body, setBody] = useState(saved?.body || ''), [files, setFiles] = useState(saved?.files || []), [internalNote, setInternalNote] = useState(saved?.internalNote || false), [retry, setRetry] = useState(saved?.retry || null);
  const [events, setEvents] = useState(null); const mounted = useRef(true), writeLock = useRef(false), scroll = useRef(null), nearBottom = useRef(true), lastRead = useRef(0);
  const [feedback, setFeedback] = useState(null), [newMessages, setNewMessages] = useState(0), [arrivalId, setArrivalId] = useState(null);
  const newestSeen = useRef(null), lastRendered = useRef(null), olderAnchor = useRef(null);
  useEffect(() => { if (!feedback) return; const timer = setTimeout(() => setFeedback(null), 4200); return () => clearTimeout(timer); }, [feedback]);
  const [mobilePanel, setMobilePanel] = useState(null), [historyLoading, setHistoryLoading] = useState(false);
  const composerInput = useRef(null), heading = useRef(null);
  useSupportComposer(composerInput, body, Boolean(thread), scroll, nearBottom);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia?.('(max-width: 860px)');
    const resize = () => { if (!media?.matches) setMobilePanel(null); };
    media?.addEventListener?.('change', resize);
    return () => media?.removeEventListener?.('change', resize);
  }, []);
  useEffect(() => { if (thread && typeof window !== 'undefined' && window.matchMedia?.('(max-width: 860px)').matches) heading.current?.focus({ preventScroll: true }); }, [Boolean(thread)]); // eslint-disable-line react-hooks/exhaustive-deps
  const initialized = useRef(false), threadRequest = useRef(0), reading = useRef(false);
  useEffect(() => { drafts.set(id, { body, files, internalNote, retry, otherMode: otherMode.current }); }, [drafts, id, body, files, internalNote, retry]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { Promise.all([api.support.configuration(), canManage ? api.support.agents() : []]).then(([a, b]) => { if (mounted.current) { setConfig(a); setAgents(b); } }).catch(e => { if (mounted.current) setError(e.message); }); }, [canManage]);
  const load = useCallback(async (alive = () => true) => {
    const request = ++threadRequest.current;
    try {
      const [current, page] = await Promise.all([api.support.get(id), api.support.messages(id)]);
      if (!alive() || !mounted.current || request !== threadRequest.current) return;
      const last = page.content.reduce((value, message) => Math.max(value, Number(message.id) || 0), 0) || null;
      if (newestSeen.current != null) {
        const incoming = page.content.filter(message => message.id > newestSeen.current);
        if (incoming.length) { setArrivalId(last); if (!nearBottom.current) setNewMessages(value => value + incoming.length); }
      }
      if (last != null) newestSeen.current = Math.max(newestSeen.current || 0, last);
      setThread(current); setMessages(previous => mergeSupportMessages(previous, page.content));
      if (!initialized.current) { initialized.current = true; setHasMore(page.hasMore); }
    } catch (e) { if (alive() && mounted.current && request === threadRequest.current) setError(e.message); }
  }, [id]);
  useVisiblePoll(load, Math.max(8, config?.pollIntervalSeconds || 10) * 1000, revision);
  useEffect(() => {
    const pane = scroll.current, last = messages.at(-1)?.id;
    if (!pane) return;
    if (olderAnchor.current) { pane.scrollTop = olderAnchor.current.top + pane.scrollHeight - olderAnchor.current.height; olderAnchor.current = null; }
    else if (nearBottom.current && last !== lastRendered.current) pane.scrollTo({ top: pane.scrollHeight, behavior: lastRendered.current != null && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'smooth' : 'auto' });
    lastRendered.current = last;
  }, [messages]);
  useEffect(() => {
    const pane = scroll.current;
    if (!pane || obscured || mobilePanel || events) return;
    const acknowledge = async () => {
      if (!nearBottom.current || reading.current || document.querySelector?.('[role="dialog"]')) return;
      const through = displayedCustomerId(messages, pane, document);
      if (!through || through <= lastRead.current) return;
      reading.current = true;
      try {
        await api.support.read(id, through);
        lastRead.current = through;
        if (mounted.current) onChange();
      } catch {
        // Keep the receipt retryable on focus, scroll or the next history refresh.
      } finally { reading.current = false; }
    };
    acknowledge();
    pane.addEventListener('scroll', acknowledge);
    window.addEventListener('focus', acknowledge);
    document.addEventListener('visibilitychange', acknowledge);
    return () => {
      pane.removeEventListener('scroll', acknowledge);
      window.removeEventListener('focus', acknowledge);
      document.removeEventListener('visibilitychange', acknowledge);
    };
  }, [messages, id, onChange, obscured, mobilePanel, events]);
  const older = async () => {
    if (!messages.length || busy) return; setBusy(true);
    try { const page = await api.support.messages(id, { before: messages[0].id }); if (mounted.current) { nearBottom.current = false; if (scroll.current) olderAnchor.current = { height: scroll.current.scrollHeight, top: scroll.current.scrollTop }; setMessages(previous => mergeSupportMessages(previous, page.content)); setHasMore(page.hasMore); } } catch (e) { if (mounted.current) setError(e.message); } finally { if (mounted.current) setBusy(false); }
  };
  const update = async (changes) => {
    if (writeLock.current || !thread || !canManage || retry) return; writeLock.current = true; setBusy(true); setError(''); setFeedback(null);
    try { const next = await api.support.update(id, { version: thread.version, status: thread.status, assignedAdminId: thread.assignedAdminId, ...changes }); if (mounted.current) { setThread(next); if (changes.status === 'RESOLVED' && next.status === 'RESOLVED' && thread.status !== 'RESOLVED') { setFeedback({ kind: 'resolved' }); onResolved?.(); } onChange(); } }
    catch (e) { if (mounted.current) { setError(e.message); await load(); } } finally { writeLock.current = false; if (mounted.current) setBusy(false); }
  };
  const showHistory = async (inSheet = false) => {
    if (historyLoading) return;
    if (inSheet) setMobilePanel('history');
    else if (events) { setEvents(null); return; }
    setHistoryLoading(true);
    try { const result = await api.support.events(id); if (mounted.current) setEvents(result); }
    catch (e) { if (mounted.current) setError(e.message); }
    finally { if (mounted.current) setHistoryLoading(false); }
  };
  const attach = async (event) => {
    const picked = [...event.target.files]; event.target.value = '';
    if (!canReply || (internalNote && !canManage) || !picked.length || uploading || busy || retry) return;
    if (files.length + picked.length > 5) { setError(text.moreFiles); return; }
    if (picked.some(file => !validSupportFile(file, config))) { setError(text.invalidFile); return; }
    setUploading(true); setError('');
    try { for (const file of picked) { if (!mounted.current) return; const ticket = await api.support.upload(id, { fileName: file.name, contentType: file.type, sizeBytes: file.size }); const attachmentId = await uploadSupportFile(ticket, file); if (mounted.current) setFiles(previous => [...previous, { id: attachmentId, name: file.name }]); } }
    catch (e) { if (mounted.current) setError(e?.status ? e.message : text.fileFailed); } finally { if (mounted.current) setUploading(false); }
  };
  const send = async (event) => {
    event.preventDefault();
    if (writeLock.current || uploading || !canReply || (!canManage && (internalNote || retry?.internalNote))) return;
    if (!retry && !body.trim() && !files.length) return;
    const payload = retry || { clientMessageId: crypto.randomUUID(), body: body.trim(), attachmentIds: files.map(f => f.id), internalNote };
    writeLock.current = true;
    setBusy(true);
    setError('');
    // The operator may open another thread before the response arrives.
    const pending = { body, files, internalNote, retry: payload, otherMode: otherMode.current };
    drafts.set(id, pending);
    try {
      const message = await api.support.send(id, payload);
      if (drafts.get(id) === pending) drafts.set(id, { internalNote, otherMode: otherMode.current });
      if (!mounted.current) return;
      if (!payload.internalNote) { nearBottom.current = true; setNewMessages(0); }
      setArrivalId(message.id);
      setMessages(previous => mergeSupportMessages(previous, [message]));
      setBody(''); setFiles([]); setRetry(null);
      setFeedback({ kind: payload.internalNote ? 'note' : 'reply' });
      onChange();
      composerInput.current?.focus({ preventScroll: true });
    } catch (e) {
      const uncertain = !e.status || e.status >= 500 || [408, 429].includes(e.status);
      if (!uncertain && drafts.get(id) === pending) drafts.set(id, { ...pending, retry: null });
      if (mounted.current) { setError(e.message); setRetry(uncertain ? payload : null); }
    } finally {
      writeLock.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  if (!thread) return <div className={styles.thread}><div className={styles.threadNavigation}><button type="button" className={styles.backButton} onClick={onBack}><SupportIcon name="back" />{text.back}</button><DashboardMenuButton className={`${styles.menuButton} ${styles.mobileMenu}`} label={text.dashboardMenu} /></div>{error ? <p className={styles.error} role="alert">{error}</p> : <SupportEmpty title={text.loading} loading />}</div>;
  return <article className={styles.thread} aria-label={`${text.conversation}: ${thread.customerName || text.customer}`} data-resolved={thread.status === 'RESOLVED'}>
    <header className={styles.threadHeader}>
      <div className={styles.threadIdentity}><button type="button" className={styles.threadBack} aria-label={text.back} title={text.back} onClick={onBack}><SupportIcon name="back" size={22} /></button><span className={`${styles.avatar} ${styles.threadAvatar}`}>{initials(thread.customerName || text.customer)}</span><div><div className={styles.identityLine}><h2 ref={heading} tabIndex={-1}>{thread.customerName || text.customer}</h2><span className={styles.statusBadge} data-status={thread.status}>{text[thread.status]}</span></div><p className={styles.threadSubject}>{thread.subject}</p></div>{canManage && <button type="button" className={`${styles.resolveButton} ${thread.status === 'RESOLVED' ? styles.isResolved : ''}`} aria-label={thread.status === 'RESOLVED' ? text.reopen : text.resolve} title={thread.status === 'RESOLVED' ? text.reopen : text.resolve} disabled={busy || Boolean(retry)} onClick={() => update({ status: thread.status === 'RESOLVED' ? 'OPEN' : 'RESOLVED' })}><SupportIcon name={busy ? 'refresh' : thread.status === 'RESOLVED' ? 'reply' : 'check'} size={18} className={busy ? styles.spinning : ''} /><span>{thread.status === 'RESOLVED' ? text.reopen : text.resolve}</span></button>}<button type="button" className={styles.detailsTrigger} aria-label={text.details} title={text.details} aria-haspopup="dialog" aria-expanded={Boolean(mobilePanel)} onClick={() => setMobilePanel('details')}><SupportIcon name="more" size={22} /></button><button type="button" className={`${styles.iconButton} ${styles.desktopHistory} ${events ? styles.activeButton : ''}`} aria-label={text.history} title={text.history} aria-expanded={Boolean(events)} disabled={historyLoading} onClick={() => showHistory()}><SupportIcon name={historyLoading ? 'refresh' : 'history'} className={historyLoading ? styles.spinning : ''} /></button></div>
      <details className={styles.threadDetails}>
        <summary>{text.details}<SupportIcon name="chevron" size={14} /></summary>
        <SupportThreadDetails thread={thread} id={id} text={text} agents={agents} canManage={canManage} staff={staff} busy={busy || Boolean(retry)} onUpdate={update} />
      </details>
    </header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {events && <SupportAudit events={events} text={text} locale={locale} onClose={() => setEvents(null)} />}
    <div className={styles.messageStage}><div className={styles.messages} aria-label={text.messages} ref={scroll} onScroll={e => { nearBottom.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 100; if (nearBottom.current) setNewMessages(0); }}>
      {hasMore && <button type="button" className={styles.olderButton} disabled={busy} onClick={older}><SupportIcon name="history" size={14} />{text.older}</button>}
      {!messages.length && <SupportEmpty title={text.noMessages} />}
      {messages.map((message, index) => <Fragment key={message.id}>
        {(index === 0 || new Date(message.createdAt).toDateString() !== new Date(messages[index - 1].createdAt).toDateString()) && <div className={styles.dateDivider}><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}</time></div>}
        <div className={`${styles.message} ${message.id === arrivalId ? styles.messageArrived : ''} ${message.visibility === 'INTERNAL' ? styles.internal : message.authorType === 'CUSTOMER' ? styles.customer : styles.outgoing}`}>
          <div className={styles.messageMeta}><strong>{message.visibility === 'INTERNAL' && <SupportIcon name="lock" size={12} />}{message.authorName || (message.authorType === 'CUSTOMER' ? text.customer : text.team)}{message.visibility === 'INTERNAL' && <span>{text.note}</span>}</strong></div>
          {message.body && <p>{message.body}</p>}{message.attachments?.length > 0 && <div className={styles.attachments}>{message.attachments.map(file => <SupportAttachment key={file.id} file={file} />)}</div>}
          <div className={styles.messageFooter}><time dateTime={message.createdAt} title={new Date(message.createdAt).toLocaleString(locale)}>{new Date(message.createdAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</time></div>
        </div>
      </Fragment>)}
    </div>
    {newMessages > 0 && <button type="button" className={styles.latestButton} aria-label={text.latestMessages} onClick={() => { nearBottom.current = true; setNewMessages(0); scroll.current?.scrollTo({ top: scroll.current.scrollHeight, behavior: 'auto' }); }}><SupportIcon name="chevron" size={15} />{text.newMessages}<b>{newMessages}</b></button>}
    </div>
    {!canReply ? <div className={styles.readOnly}><SupportIcon name="lock" size={16} />{text.readOnly}</div> : <div className={styles.composerWrap}>
      {feedback && <div key={feedback.kind} className={styles.actionFeedback} role="status" aria-live="polite"><span><SupportIcon name="check" size={14} /></span>{feedback.kind === 'resolved' ? text.resolvedFeedback : feedback.kind === 'note' ? text.noteAdded : text.replySent}</div>}
      {thread.status === 'RESOLVED' && onNext && <div className={styles.resolvedStrip}><span>{text.resolvedHint}</span><button type="button" disabled={busy || Boolean(retry)} onClick={onNext}>{text.nextConversation}<SupportIcon name="chevron" size={14} /></button></div>}
      <form onSubmit={send} className={`${styles.composer} ${internalNote ? styles.noteComposer : ''}`} data-retry={Boolean(retry)}>
      <div className={styles.composerHeader}><div className={styles.composerTabs}><button type="button" disabled={!canManage || busy || uploading || Boolean(retry)} aria-label={text.reply} aria-pressed={!internalNote} onClick={() => switchMode(false)}><SupportIcon name="reply" size={15} /><span className={styles.desktopLabel}>{text.reply}</span><span className={styles.mobileLabel}>{text.replyShort}</span></button>{canManage && <button type="button" disabled={busy || uploading || Boolean(retry)} aria-label={text.note} aria-pressed={internalNote} onClick={() => switchMode(true)}><SupportIcon name="note" size={15} /><span className={styles.desktopLabel}>{text.note}</span><span className={styles.mobileLabel}>{text.noteShort}</span></button>}</div><span className={styles.visibilityHint} title={internalNote ? text.noteHint : text.replyHint}><SupportIcon name={internalNote ? 'lock' : 'chat'} size={12} /><span className={styles.desktopLabel}>{internalNote ? text.noteHint : text.replyHint}</span><span className={styles.mobileLabel}>{internalNote ? text.private : text.replyHint}</span></span></div>
      {retry && <p role="status" className={styles.retryHint}>{text.frozen}</p>}
      <textarea ref={composerInput} aria-label={internalNote ? text.note : text.reply} placeholder={internalNote ? text.notePlaceholder : text.message} rows={1} maxLength={8000} value={body} readOnly={busy || Boolean(retry)} aria-busy={busy} onChange={e => { if (!busy && !retry) setBody(e.target.value); }} onKeyDown={event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent?.isComposing && !busy) send(event); }} />
      {files.length > 0 && <div className={styles.fileList}>{files.map(file => <span key={file.id}><SupportIcon name="file" size={14} />{file.name}<button type="button" aria-label={`${text.remove} ${file.name}`} disabled={busy || Boolean(retry)} onClick={() => setFiles(current => current.filter(f => f.id !== file.id))}><SupportIcon name="close" size={14} /></button></span>)}</div>}
      <div className={styles.composerActions}><label className={`${styles.filePicker} ${!config?.mediaEnabled || busy || uploading || retry ? styles.fileDisabled : ''}`} title={text.attach}><SupportIcon name={uploading ? 'refresh' : 'attach'} className={uploading ? styles.spinning : ''} size={18} /><span>{uploading ? text.uploading : text.attach}</span><input type="file" aria-label={text.attach} multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/x-m4v,audio/*,application/pdf" onChange={attach} disabled={!config?.mediaEnabled || busy || uploading || Boolean(retry)} /></label><small title={text.sendShortcut}>{config?.mediaEnabled ? `${Math.floor(config.maxAttachmentBytes / 1048576)} ${locale.startsWith('fr') ? 'Mo · 5 fichiers' : 'MB · 5 files'}` : text.unavailable}</small><button type="submit" className={styles.sendButton} onPointerDown={event => { if (document.activeElement === composerInput.current) event.preventDefault(); }} aria-label={busy ? text.sending : retry ? text.retry : internalNote ? text.addNote : text.sendReply} title={busy ? text.sending : retry ? text.retry : internalNote ? text.addNote : text.sendReply} disabled={busy || uploading || !retry && !body.trim() && !files.length}><span className={styles.sendLabel}>{busy ? text.sending : retry ? text.retry : internalNote ? text.addNote : text.sendReply}</span><SupportIcon name={busy || retry ? 'refresh' : internalNote ? 'note' : 'send'} className={busy ? styles.spinning : ''} size={18} /></button></div>
    </form></div>}
    {mobilePanel && <ContentModal title={mobilePanel === 'details' ? text.details : text.history} onClose={() => setMobilePanel(null)} closeLabel={text.close} closeActionLabel={text.close} className={styles.mobileSheet}>
      {mobilePanel === 'details' ? <><SupportThreadDetails thread={thread} id={id} text={text} agents={agents} canManage={canManage} staff={staff} busy={busy || Boolean(retry)} onUpdate={update} /><button type="button" className={styles.sheetAction} onClick={() => showHistory(true)}><SupportIcon name="history" />{text.history}<SupportIcon name="chevron" size={16} /></button><DashboardMenuButton className={styles.sheetAction} label={text.dashboardMenu} onNavigate={() => setMobilePanel(null)}>{text.dashboardMenu}</DashboardMenuButton></> : historyLoading ? <SupportEmpty title={text.loading} loading /> : <SupportAudit events={events || []} text={text} locale={locale} inSheet />}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </ContentModal>}
  </article>;
}

export function SupportThreadDetails({ thread, id, text, agents, canManage, staff, busy, onUpdate }) {
  const email = typeof thread.customerEmail === 'string' ? thread.customerEmail : '';
  const [emailCopy, setEmailCopy] = useState(null), copyRequest = useRef(0);
  const copyStatus = emailCopy?.email === email ? emailCopy.status : null;
  useEffect(() => () => { copyRequest.current++; }, [email]);
  const copyEmail = async () => {
    if (!email.trim() || copyStatus === 'copying') return;
    const request = ++copyRequest.current;
    setEmailCopy({ email, status: 'copying' });
    try {
      await navigator.clipboard.writeText(email);
      if (request === copyRequest.current) setEmailCopy({ email, status: 'copied' });
    } catch {
      if (request === copyRequest.current) setEmailCopy({ email, status: 'failed' });
    }
  };
  return <div className={styles.detailsBody}>
    <div className={styles.mobileSubject}><small>{text.subject}</small><p>{thread.subject}</p></div>
    <div className={styles.threadMeta}>{staff ? <span>{text.account} #{thread.customerAccountId}</span> : <Link href={`/dashboard/accounts/accounts/${thread.customerAccountId}`}>{text.account} #{thread.customerAccountId}<SupportIcon name="chevron" size={12} /></Link>}<span className={styles.metaDivider} /><span>{thread.countryCode}</span><span className={styles.metaDivider} /><div className={styles.customerEmail}><span className={styles.emailValue}>{email || '—'}</span>{email.trim() && <button type="button" className={styles.emailCopyButton} aria-label={text.copyEmail} title={text.copyEmail} disabled={copyStatus === 'copying'} data-copied={copyStatus === 'copied'} onClick={copyEmail}><SupportIcon name={copyStatus === 'copied' ? 'check' : 'copy'} size={15} /><span>{copyStatus === 'copied' ? text.copied : copyStatus === 'copying' ? text.copyingEmail : text.copyEmail}</span></button>}<span role="status" aria-live="polite" className={copyStatus === 'failed' ? styles.emailCopyError : styles.emailCopyAnnouncement}>{copyStatus === 'copied' ? text.emailCopied : copyStatus === 'failed' ? text.copyEmailFailed : ''}</span></div></div>
    <div className={styles.controls}>{canManage && <><label>{text.assign}<select aria-label={text.assign} value={thread.assignedAdminId || ''} disabled={busy} onChange={e => onUpdate({ assignedAdminId: e.target.value ? Number(e.target.value) : null })}><option value="">{text.unassigned}</option>{agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</select></label><label>{text.status}<select aria-label={text.status} value={thread.status} disabled={busy} onChange={e => onUpdate({ status: e.target.value })}>{['OPEN', 'PENDING', 'RESOLVED'].map(value => <option key={value} value={value}>{text[value]}</option>)}</select></label></>}<span className={styles.conversationReference}>#{id}</span></div>
  </div>;
}
function SupportAudit({ events, text, locale, onClose, inSheet = false }) {
  return <aside className={`${styles.audit} ${inSheet ? styles.sheetAudit : styles.desktopAudit}`}>
    {!inSheet && <div className={styles.auditHeading}><strong><SupportIcon name="history" size={16} />{text.history}</strong><button type="button" className={styles.iconButton} onClick={onClose} aria-label={text.close}><SupportIcon name="close" size={16} /></button></div>}
    {events.length ? events.map(event => <div className={styles.auditEvent} key={event.id}><i /><div><strong>{event.actorReference}</strong><span>{event.eventType}{event.eventType === 'UPDATED' ? ` · ${text[event.details.status]} · #${event.details.assignedAdminId || '—'}` : ''}</span></div><time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString(locale)}</time></div>) : <p>{text.activityEmpty}</p>}
  </aside>;
}

function SupportAttachment({ file }) {
  if (!file.url || !/^https:\/\//.test(file.url)) return <span className={styles.unavailableFile}><SupportIcon name="file" size={16} />{file.fileName}</span>;
  return <div className={styles.attachment}>{file.contentType.startsWith('image/') ? <a href={file.url} target="_blank" rel="noreferrer"><img src={file.url} alt={file.fileName} loading="lazy" /></a> : file.contentType.startsWith('video/') ? <video src={file.url} controls preload="none" /> : file.contentType.startsWith('audio/') ? <audio src={file.url} controls preload="none" /> : null}<a className={styles.attachmentLink} href={file.url} target="_blank" rel="noreferrer"><span className={styles.fileIcon}><SupportIcon name="file" size={20} /></span><span><strong>{file.fileName}</strong><small>{(file.sizeBytes / 1024).toFixed(0)} KB</small></span><SupportIcon name="chevron" size={16} /></a></div>;
}
