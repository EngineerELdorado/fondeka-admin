'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import s from './notices.module.css';

const reasons = {
  DISPUTED_ACCOUNT: ['Recipient does not recognize the account', 'Le destinataire ne reconnaît pas le compte'],
  RECIPIENT_REQUEST: ['Recipient request', 'Demande du destinataire'],
  DELIVERY_ISSUE: ['Delivery problem', 'Problème de distribution'],
  OTHER: ['Other', 'Autre']
};

export default function EmailBlocks({ t, date }) {
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const address = email.trim();
  const blocked = status?.blocked;
  const action = blocked ? t('Unblock email', 'Débloquer les e-mails') : t('Block all email', 'Bloquer tous les e-mails');
  async function run(change) {
    if (busy || !address || (change && (!status || (blocked ? !status.blockId : !reason)))) return;
    if (change && !window.confirm(action + ' · ' + address + ' ?')) return;
    setBusy(true);
    setError(false);
    try {
      const notices = api.serviceNotices;
      const result = !change ? await notices.checkEmail(address) : blocked
        ? await notices.unblockEmail(address, status.blockId) : await notices.blockEmail(address, reason);
      if (typeof result?.blocked !== 'boolean') throw new Error();
      setStatus(result);
      setReason('');
    } catch {
      setStatus(null);
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return <section className={s.card}>
    <details>
      <summary>{t('Manage email blocks', 'Gérer les blocages d’e-mails')}</summary>
      <div className={s.stack}>
        <p>{t('A block stops all Fondeka emails to this address, including service notices, receipts and verification codes. It also works without an account. Push, SMS and account access stay unchanged.',
          'Le blocage arrête tous les e-mails de Fondeka à cette adresse, y compris les avis de service, les reçus et les codes de vérification. Il fonctionne aussi sans compte. Les notifications push, les SMS et l’accès au compte restent inchangés.')}</p>
        <form className={s.stack} onSubmit={event => { event.preventDefault(); return run(false); }}>
          <label>{t('Email address', 'Adresse e-mail')}
            <input type="email" required autoComplete="off" maxLength={254} disabled={busy} value={email}
              onChange={event => { setEmail(event.target.value); setStatus(null); setReason(''); setError(false); }} />
          </label>
          <div className={s.row}>
            <button type="submit" className="btn-neutral" disabled={!address || busy}>{t('Check address', 'Vérifier l’adresse')}</button>
            <span role="status">{busy ? t('Checking…','Vérification…') : status && (blocked
              ? t('Email blocked', 'E-mails bloqués') + ' · ' + date(status.blockedAt) + ' · ' + t(...(reasons[status.reason] || reasons.OTHER))
              : t('No email block', 'Aucun blocage des e-mails'))}</span>
          </div>
        </form>
        {error && <p role="alert" className={s.alert}>{t('Unable to confirm the block status. Check the address again.', 'Impossible de confirmer le blocage. Vérifiez à nouveau l’adresse.')}</p>}
        {status && !blocked && <label>{t('Reason', 'Motif')}
          <select value={reason} disabled={busy} onChange={event => setReason(event.target.value)}>
            <option value="">{t('Select a reason', 'Choisir un motif')}</option>
            {Object.entries(reasons).map(([key, labels]) => <option key={key} value={key}>{t(...labels)}</option>)}
          </select>
        </label>}
        {status && <div className={s.row}>
          <button type="button" className="btn-primary" disabled={busy || (blocked ? !status.blockId : !reason)}
            onClick={() => run(true)}>{action}</button>
        </div>}
      </div>
    </details>
  </section>;
}
