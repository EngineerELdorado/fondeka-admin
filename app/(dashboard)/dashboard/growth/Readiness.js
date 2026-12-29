import { useState, useEffect, useCallback, useRef } from 'react';
import { workerReady, readinessIssues } from '@/lib/growth';
import { growth, useGrowth, Table } from './shared';
import s from './growth.module.css';

// Reporting never waits for readiness. Only poll while a campaign tool is visible.
export function useReadiness(active) {
  const [snapshot, setSnapshot] = useState({});
  const current = useRef();
  const check = useCallback(async () => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const data = await growth.readiness(controller.signal);
      if (!Array.isArray(data?.channels) || controller.signal.aborted) throw Error();
      if (current.current !== controller) return;
      setSnapshot({ data, checked: Date.now() });
      return data;
    } catch {
      if (current.current === controller) setSnapshot({ error: true });
    } finally {
      clearTimeout(timeout);
      if (current.current === controller) current.current = null;
    }
  }, []);
  useEffect(() => {
    function stop() {
      current.current?.abort();
      current.current = null;
    }
    function refresh() {
      stop();
      setSnapshot({});
      if (!document.hidden) check();
    }
    refresh();
    const timer = active
      ? setInterval(() => {
          if (!document.hidden && !current.current) check();
        }, 15000)
      : null;
    document.addEventListener('visibilitychange', refresh);
    return () => {
      stop();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [active, check]);
  // Expire a heartbeat between polls, including while a network request is outstanding.
  useEffect(() => {
    if (!active || !snapshot.data) return;
    const now = Date.now();
    const deadlines = snapshot.data.channels.map((row) => new Date(row.last_ready_at).getTime() + 45000).filter((at) => at > now);
    const expiry = snapshot.checked + 45000;
    const timer = setTimeout(
      () => setSnapshot((prev) => (prev !== snapshot ? prev : Date.now() >= expiry ? { error: true } : { ...prev })),
      Math.min(expiry, ...deadlines) - now
    );
    return () => clearTimeout(timer);
  }, [active, snapshot]);
  return { ...snapshot, check };
}

export function ChannelStatus({ data, channel, external }) {
  const { t } = useGrowth();
  const row = data?.channels.find((r) => r.channel === channel);
  if (!row) return t('Unknown', 'Inconnu');
  if (row.paused_reason != null)
    return (
      <span className={s.negative}>
        {t('Paused', 'Suspendu')} · {row.paused_reason}
      </span>
    );
  if (external)
    return data.exportsEnabled === true && data.unsubscribeConfigured === true ? t('Enabled', 'Activé') : t('Off', 'Désactivé');
  if (!row.enabled) return t('Off', 'Désactivé');
  return workerReady(row) ? t('Worker ready', 'Service prêt') : t('Waiting for worker', 'Service en attente');
}

export function DeliveryStatus({ readiness, plan }) {
  const { t, label, n, date } = useGrowth();
  const { data, error, check } = readiness;
  const problems = plan && data ? readinessIssues(plan, data, Date.now(), t) : [];
  const yes = (value) => (value ? t('On', 'Activé') : t('Off', 'Désactivé'));
  const available =
    plan?.mode === 'INTERNAL'
      ? t('Delivery settings are ready.', 'Les envois sont configurés.')
      : t('Download settings are ready.', 'Le téléchargement est configuré.');
  const title = t('Delivery and exports', 'Envois et exports');
  return (
    <section className={s.stack}>
      <div className={s.between}>
        <strong>{title}</strong>
        <button className="btn-neutral btn-sm" type="button" onClick={check}>
          {t('Check status', 'Vérifier l’état')}
        </button>
      </div>
      {!data ? (
        <p role="status">
          {error
            ? t(
                'Status unavailable. You can still view reports and prepare drafts.',
                'État indisponible. Les rapports et la rédaction restent accessibles.'
              )
            : t('Checking status…', 'Vérification en cours…')}
        </p>
      ) : (
        <>
          {plan && (
            <div role="status" className={s.note}>
              {problems.length ? problems.map((issue) => <p key={issue}>{issue}</p>) : available}
            </div>
          )}
          <details>
            <summary>
              {t('Channel status', 'État des canaux')} · {data.uncappedChannels?.length
                ? t('Daily limit for email, SMS and WhatsApp', 'Limite quotidienne pour les e-mails, SMS et WhatsApp')
                : t('Daily limit', 'Limite quotidienne')} {n(data.dailyLimit)} ·{' '}
              {t('Contact exports', 'Exports de contacts')} {yes(data.exportsEnabled)}
            </summary>
            <p>
              {t('Approved countries', 'Pays approuvés')} · {data.markets?.join(', ') || '—'}
            </p>
            <p>
              {t('Approved destinations', 'Destinations approuvées')} · {data.approvedRoutes?.map(label).join(', ') || '—'}
            </p>
            <p>
              {t('Public unsubscribe link', 'Lien public de désinscription')} · {yes(data.unsubscribeConfigured)}
            </p>
            <p>
              {t('WhatsApp template submission', 'Soumission de modèles WhatsApp')} ·{' '}
              {yes(data.templateSubmissionEnabled === true)}
            </p>
            <Table
              caption={title}
              headers={[
                t('Channel', 'Canal'),
                t('Opted in', 'Ont consenti'),
                t('Enabled', 'Activé'),
                t('Worker', 'Service'),
                t('Last ready (UTC)', 'Dernier contrôle (UTC)'),
                t('Pause reason', 'Motif de suspension')
              ]}
              rows={data.channels.map((row) => [
                label(row.channel),
                row.channel === 'ANNOUNCEMENT' && data.uncappedChannels?.includes(row.channel) ? '—' : n(row.opted_in),
                yes(row.enabled),
                workerReady(row) ? t('Ready', 'Prêt') : t('Waiting', 'En attente'),
                date(row.last_ready_at),
                row.paused_reason || '—'
              ])}
            />
            <small>
              {t(
                'Opt-ins cover all topics and countries. Preview the audience for current reach. Worker checks expire after 45 seconds. Contact downloads do not need a sending worker.',
                'Les consentements couvrent tous les thèmes et pays. Consultez l’aperçu pour la portée actuelle. Le contrôle du service expire après 45 secondes. Le téléchargement est indépendant du service d’envoi.'
              )}
            </small>
            <small>
              {t(
                'Delivery uses local hours from 09:00 to 18:59, with at most one campaign per seven days and three per rolling 30 days. Additional safety checks apply.',
                'Les envois ont lieu de 9 h à 18 h 59, heure locale, avec au plus une campagne par semaine et trois sur 30 jours glissants. Des contrôles supplémentaires s’appliquent.'
              )}
            </small>
          </details>
        </>
      )}
    </section>
  );
}
