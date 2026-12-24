'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { supportPath } from '@/lib/support.mjs';
import { watchSupportFeed } from '@/lib/support-feed.mjs';
import { startSupportPush, stopSupportPush } from '@/lib/support-push.mjs';
import { ContentModal } from './ContentModal';
import styles from './SupportAlerts.module.css';

const labels = {
  en: {
    title: 'Support notifications', conversations: 'Unread conversations', messages: 'Unread messages',
    empty: 'No unread messages.', open: 'Open inbox', more: 'Load more', close: 'Close',
    retry: 'Couldn’t refresh notifications. Retrying…', loading: 'Checking for messages…',
    enable: 'Enable browser notifications', disable: 'Turn off', pending: 'Checking browser notifications…',
    enabled: 'Browser notifications enabled', off: 'Get alerts even when the dashboard is closed.',
    unsupported: 'Browser notifications are unavailable on this device.',
    denied: 'Notifications are blocked. Allow them in browser settings to receive alerts.',
    disabled: 'Browser notifications are unavailable in this environment.',
    failed: 'Couldn’t set up notifications. Please try again.',
    limit: 'You’ve reached the limit of 10 browsers. Turn off alerts on another browser first.',
    invalid: 'This browser could not be registered. Please try again.',
    view: 'View conversation'
  },
  fr: {
    title: 'Notifications du service client', conversations: 'Conversations non lues', messages: 'Messages non lus',
    empty: 'Aucun message non lu.', open: 'Ouvrir la messagerie', more: 'Afficher plus', close: 'Fermer',
    retry: 'Actualisation impossible. Nouvelle tentative en cours…', loading: 'Recherche de messages…',
    enable: 'Activer les notifications du navigateur', disable: 'Désactiver', pending: 'Vérification des notifications…',
    enabled: 'Notifications du navigateur activées', off: 'Recevez des alertes même quand le tableau de bord est fermé.',
    unsupported: 'Les notifications du navigateur ne sont pas disponibles sur cet appareil.',
    denied: 'Notifications bloquées. Autorisez-les dans les paramètres du navigateur.',
    disabled: 'Les notifications du navigateur sont indisponibles dans cet environnement.',
    failed: 'Impossible d’activer les notifications. Veuillez réessayer.',
    limit: 'Limite de 10 navigateurs atteinte. Désactivez les alertes sur un autre navigateur.',
    invalid: 'Enregistrement du navigateur impossible. Veuillez réessayer.',
    view: 'Voir la conversation'
  }
};

const Alerts = createContext({ allowed: false });
export const useSupportAlerts = () => useContext(Alerts);

export function SupportAlertsProvider({ owner, enabled, suspended, locale, children }) {
  const [feed, setFeed] = useState(null);
  const [revision, setRevision] = useState(0);
  const [dialogOpen, setOpen] = useState(false);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState(false);
  const [status, setStatus] = useState('pending');
  const stream = useRef(null), push = useRef(null);
  const allowed = enabled && !denied;
  const text = locale?.startsWith('fr') ? labels.fr : labels.en;
  const unreadLabel = allowed && !suspended && feed?.unreadConversations
    ? `${text.conversations} ${feed.unreadConversations}` : '';
  const invalidate = useCallback(() => setRevision(n => n + 1), []);
  const refresh = useCallback(() => {
    invalidate();
    return stream.current?.refresh();
  }, [invalidate]);
  const deny = useCallback(() => setDenied(true), []);

  useEffect(() => {
    if (!allowed) {
      setFeed(null);
      setOpen(false);
      void stopSupportPush(api.support, owner);
      return;
    }
    const watcher = watchSupportFeed({
      fetchPage: api.support.notifications, denied: deny, onFocus: invalidate,
      failed: () => setError(true),
      publish: page => {
        setError(false);
        setFeed(page);
        push.current?.reconcile(page);
      }
    });
    stream.current = watcher;
    return () => { watcher.stop(); stream.current = null; };
  }, [owner, allowed, deny, invalidate]);

  useEffect(() => {
    if (!allowed) return;
    const controller = startSupportPush({ api: api.support, owner, locale, refresh, setStatus, deny });
    push.current = controller;
    return () => { controller.dispose(); push.current = null; };
  }, [allowed, owner, locale, refresh, deny]);

  const close = () => setOpen(false);
  return <Alerts.Provider value={{ allowed, suspended, feed, refresh, revision, text, unreadLabel, dialogOpen, open: () => setOpen(true) }}>
    {children}
    {allowed && !suspended && dialogOpen &&
      <ContentModal title={text.title} closeLabel={text.close} closeActionLabel={text.close}
        width="min(440px, 94vw)" onClose={close}>
        <div className={styles.settings}>
          <span role="status">{text[status]}</span>
          {['off', 'failed', 'limit', 'invalid'].includes(status) &&
            <button type="button" className="btn-primary btn-sm" onClick={() => push.current?.enable()}>{text.enable}</button>}
          {status === 'enabled' &&
            <button type="button" className="btn-neutral btn-sm" onClick={() => push.current?.disable()}>{text.disable}</button>}
        </div>
        {error && <span role="status">{text.retry}</span>}
        {feed ? <>
          <div className={styles.summary}>
            <span>{text.conversations} <b>{feed.unreadConversations}</b></span>
            <span>{text.messages} <b>{feed.unreadMessages}</b></span>
          </div>
          {feed.content.length === 0 ? <p>{text.empty}</p> :
            <ol className={styles.list}>{feed.content.map(item =>
              <li key={item.messageId}>
                <Link prefetch={false} href={supportPath(item.conversationId)} onClick={close}>
                  <span>{text.view} · #{item.messageId}</span>
                  <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}</time>
                </Link>
              </li>
            )}</ol>}
          {feed.hasMore && <button type="button" className="btn-neutral" onClick={() => stream.current?.more()}>{text.more}</button>}
        </> : !error && <span role="status">{text.loading}</span>}
        <Link prefetch={false} href="/dashboard/support" onClick={close} className={styles.inbox}>{text.open} →</Link>
      </ContentModal>}
  </Alerts.Provider>;
}

export function SupportBadge() {
  const { feed, unreadLabel } = useSupportAlerts();
  if (!unreadLabel) return null;
  return <span className={styles.badge} aria-label={unreadLabel}>{feed.unreadConversations}</span>;
}

export function SupportBell() {
  const { allowed, suspended, text, unreadLabel, open, dialogOpen } = useSupportAlerts();
  if (!allowed || suspended) return null;
  const label = unreadLabel ? `${text.title} · ${unreadLabel}` : text.title;
  return <button type="button" className={styles.bell} title={label} aria-label={label}
    aria-haspopup="dialog" aria-expanded={dialogOpen} onClick={open}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 9a6 6 0 0 0-12 0c0 6-2.5 6-2.5 8h17C20.5 15 18 15 18 9ZM10 20a2.3 2.3 0 0 0 4 0M12 2v1" />
    </svg>
    <SupportBadge />
  </button>;
}
