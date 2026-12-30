import s from './notices.module.css';

const reasons = {
  EMAIL_DISABLED: ['Email is switched off', 'E-mail désactivé'],
  SES_DISABLED: ['SES sending is disabled', 'Envoi SES désactivé'],
  CHECK_FEEDBACK: ['Check the SES feedback queue', 'Vérifiez la file des retours SES'],
  QUOTA_EXHAUSTED: ['SES capacity exhausted', 'Capacité SES épuisée'],
  THROTTLED: ['SES temporarily limited', 'Envois SES temporairement limités'],
  SES_UNAVAILABLE: ['Cannot verify SES capacity', 'Impossible de vérifier la capacité SES']
};

export function DeliveryHealth({ health, labels }) {
  const { t, label, n, date } = labels;
  const email = health.data?.find(item => item.channel === 'EMAIL');
  const status = email?.ready ? t('Ready', 'Prêt') : t('Unavailable', 'Indisponible');
  return <section className={s.health} aria-live="polite">
    <strong>Amazon SES · {health.loading ? '…' : status}</strong>
    {email?.reason && <span>{reasons[email.reason] ? t(...reasons[email.reason]) : email.reason}</span>}
    <span>{n(email?.remaining)} {t('remaining in rolling 24 h', 'restants sur 24 h glissantes')}</span>
    <span>{n(email?.perSecond)} / s</span>
    <small>{date(email?.checkedAt)}</small>
    <details>
      <summary>{t('Channel readiness', 'Disponibilité des canaux')}</summary>
      <div className={s.row}>
        {['EMAIL', 'PUSH', 'ANNOUNCEMENT'].map(channel => {
          const item = health.data?.find(row => row.channel === channel);
          return <span key={channel}>{label(channel)} · {health.loading ? '…' : item?.ready
            ? t('Ready', 'Prêt') : t('Unavailable', 'Indisponible')}</span>;
        })}
      </div>
      <small>{t('All senders in this AWS account share the eu-west-1 rate and quota. Feedback issues can pause email while other channels continue.',
        'Les expéditeurs de ce compte AWS partagent le débit et le quota de la région eu-west-1. Un problème de retours peut suspendre les e-mails sans interrompre les autres canaux.')}</small>
    </details>
  </section>;
}

const colors = {
  DELIVERED: 'var(--accent)', ACCEPTED: '#5388ca', QUEUED: '#9299a8', SENDING: '#9372c8',
  CANCELED: '#9299a8', UNKNOWN: '#cd811a', SKIPPED: '#b98b51', EXPIRED: '#be796b'
};

export function DeliveryResults({ row, labels, download, busy }) {
  const { t, n, label } = labels;
  const counts = row.delivery || {};
  const channels = row.definition.channels;
  return <div className={s.card}>
    <div className={s.between}>
      <h2>{t('Delivery results', 'Résultats de diffusion')}</h2>
      <button type="button" className="btn-neutral" disabled={busy} onClick={download}>{t('Download CSV', 'Télécharger le CSV')}</button>
    </div>
    {channels.map(channel => {
      const entries = Object.entries(counts[channel] || {});
      return <div key={channel}>
        <strong>{label(channel)}</strong>
        {entries.length ? <>
          <div className={s.bar} aria-hidden="true">
            {entries.map(([status, count]) => <span key={status} style={{ flex: count, background: colors[status] || 'var(--danger)' }} />)}
          </div>
          <div className={s.row}>
            {entries.map(([status, count]) => <span className={s.stat} key={status}>
              <i aria-hidden="true" style={{ background: colors[status] || 'var(--danger)' }} />
              {channel === 'ANNOUNCEMENT' && status === 'DELIVERED' ? t('Published', 'Publié') : label(status)} <b>{n(count)}</b>
            </span>)}
          </div>
        </> : <small>{t('No results reported yet', 'Aucun résultat pour le moment')}</small>}
      </div>;
    })}
    {channels.some(channel => counts[channel]?.UNKNOWN > 0) && <div className={s.alert}>{t(
      'Some submissions are uncertain. Check the report and provider feedback before retrying to avoid duplicate notices.',
      'Certains envois restent incertains. Vérifiez le rapport et les retours du prestataire avant tout nouvel essai pour éviter les doublons.'
    )}</div>}
    <small>{t('Accepted means the provider accepted the request. Delivered email reached the receiving server. A published announcement still requires the customer to open Fondeka. Neither confirms a read.',
      'Accepté indique que le prestataire a accepté la demande. Un e-mail distribué a atteint le serveur destinataire. Une annonce publiée nécessite l’ouverture de Fondeka. Aucun de ces états ne confirme la lecture.')}</small>
    <small>{t('Processing can finish with failures. Refresh after feedback arrives. The CSV lists accounts and channel outcomes without addresses or tokens.',
      'Le traitement peut se terminer avec des échecs. Actualisez après réception des retours. Le CSV indique les résultats par compte et par canal, sans adresse ni jeton.')}</small>
  </div>;
}
