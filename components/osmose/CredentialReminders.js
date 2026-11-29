'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useLocale } from '@/contexts/LocaleContext';
import { osmoseEqual, osmoseError, osmoseReminderPolicy, osmoseReminderPayload } from '@/lib/osmose';
import { useOsmoseMounted } from './Common';
import styles from './Osmose.module.css';

const formValues = policy => ({ enabled: policy.enabled, leadTimeMinutes: String(policy.leadTimeMinutes), emails: [...policy.emails] });

export default function CredentialReminders({ market, active }) {
  const { locale } = useLocale(), fr = String(locale).startsWith('fr'), t = (en, french) => fr ? french : en;
  const [policy, setPolicy] = useState(null), [draft, setDraft] = useState(null), [version, setVersion] = useState(null);
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [info, setInfo] = useState(''), [reload, setReload] = useState(false), [review, setReview] = useState(false), [denied, setDenied] = useState(false);
  const mounted = useOsmoseMounted(), lock = useRef(false), attempted = useRef(false);
  const dirty = Boolean(policy && draft && !osmoseEqual(formValues(policy), draft));
  const frozen = Boolean(busy) || denied || !active;
  const reset = next => { setDraft(formValues(next)); setVersion(next.version); setReview(false); setReload(false); };
  const receive = (value, replace = false) => {
    const next = osmoseReminderPolicy(value, market); setPolicy(next); setReload(false);
    if (replace || !dirty) reset(next); else if (next.version !== version || review) setReview(true);
    return next;
  };
  const load = async () => {
    if (lock.current || denied || !active) return;
    attempted.current = true; lock.current = true; setBusy('load'); setError(''); setInfo('');
    try { const value = await api.osmose.credentialReminders(market); if (mounted.current) receive(value); }
    catch (err) {
      if (mounted.current) {
        setReload(true);
        setError(err.status === 404 ? t('Expiry reminders are unavailable on this backend. Deploy reminder support and its migration first.', 'Les rappels d’expiration sont indisponibles sur ce backend. Déployez leur prise en charge et la migration.') : osmoseError(err));
        if (err.status === 401 || err.status === 403) setDenied(true);
      }
    } finally { lock.current = false; if (mounted.current) setBusy(''); }
  };
  useEffect(() => { if (active && !attempted.current) void load(); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit = (key, value) => { if (frozen) return; setDraft(previous => ({ ...previous, [key]: value })); setInfo(''); };
  const save = async event => {
    event.preventDefault(); if (lock.current || denied || !active || !policy || !dirty || reload || review) return;
    let body; try { body = osmoseReminderPayload(version, draft); } catch (err) { setError(osmoseError(err)); return; }
    lock.current = true; setBusy('save'); setError(''); setInfo('');
    try {
      const value = osmoseReminderPolicy(await api.osmose.updateCredentialReminders(market, body), market);
      if (value.version <= version || value.enabled !== body.enabled || value.leadTimeMinutes !== body.leadTimeMinutes || !osmoseEqual(value.emails, body.emails)) throw new Error(t('The reminder save could not be verified. Reload before retrying.', 'L’enregistrement des rappels n’a pas pu être vérifié. Actualisez avant de réessayer.'));
      if (mounted.current) { receive(value, true); setInfo(t('Expiry reminders saved.', 'Rappels d’expiration enregistrés.')); }
    } catch (err) {
      if (mounted.current) {
        setError(osmoseError(err));
        if (err.status === 401 || err.status === 403) setDenied(true);
        if (!err.status || err.status === 409 || err.status >= 500) { setReview(true); setReload(true); }
      }
    } finally { lock.current = false; if (mounted.current) setBusy(''); }
  };
  const summary = !policy ? busy ? t('Loading…', 'Chargement…') : t('Unavailable', 'Indisponible') : !policy.enabled ? t('Off', 'Désactivés') : !policy.emails.length ? t('No recipients', 'Aucun destinataire') : `${policy.emails.length} ${t('recipient(s)', 'destinataire(s)')} · ${policy.leadTimeMinutes} min`;
  const differences = policy && draft ? ['enabled', 'leadTimeMinutes', 'emails'].filter(key => !osmoseEqual(formValues(policy)[key], draft[key])) : [];
  const show = value => Array.isArray(value) ? value.join('\n') || '[]' : String(value);
  return <details className={styles.reminders}>
    <summary className={styles.reminderSummary}><strong>{t('Expiry reminders', 'Rappels d’expiration')}</strong><span>{summary}{dirty ? ` · ${t('Unsaved', 'Non enregistré')}` : ''}</span></summary>
    <div className={styles.stack}>
      <div className={styles.heading}><span className={styles.profileMeta}>{market}{policy ? ` · ${t('Reminder revision', 'Révision des rappels')} ${policy.version}` : ''}</span><button type="button" className="btn-neutral btn-sm" disabled={frozen} onClick={load}>{busy === 'load' ? t('Refreshing…', 'Actualisation…') : t('Refresh reminders', 'Actualiser les rappels')}</button></div>
      {error && <p className={styles.error} role="alert">{error}</p>}{info && <p className={styles.success} role="status">{info}</p>}
      {denied && <p className={styles.notice}>{t('Refresh your admin session before managing reminders.', 'Actualisez votre session administrateur avant de gérer les rappels.')}</p>}
      {!policy && <p className={styles.muted}>{busy ? t('Loading saved reminder settings…', 'Chargement des rappels enregistrés…') : t('No reminder settings have been loaded. Refresh to retry.', 'Aucun réglage de rappel chargé. Actualisez pour réessayer.')}</p>}
      {policy && draft && <>
        {(review || reload) && <div className={styles.stack}><p className={styles.notice}>{t('Your reminder draft is retained. Reload the latest reminder settings and review them before saving again.', 'Votre brouillon de rappels est conservé. Chargez et vérifiez les réglages récents avant de réenregistrer.')}</p>
          {!reload && <><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t('Field', 'Champ')}</th><th>{t('Latest saved', 'Dernière valeur enregistrée')}</th><th>{t('Your draft', 'Votre brouillon')}</th></tr></thead><tbody>{differences.map(key => <tr key={key}><td>{key === 'enabled' ? t('Enabled', 'Activés') : key === 'emails' ? t('Recipients', 'Destinataires') : t('Lead time in minutes', 'Délai en minutes')}</td><td>{show(formValues(policy)[key])}</td><td>{show(draft[key])}</td></tr>)}</tbody></table></div><div className={styles.actions}><button type="button" className="btn-neutral" disabled={frozen} onClick={() => { if (!lock.current) reset(policy); }}>{t('Use saved reminders', 'Utiliser les rappels enregistrés')}</button><button type="button" className="btn-neutral" disabled={frozen} onClick={() => { if (lock.current) return; setVersion(policy.version); setReview(false); }}>{t('Reviewed · keep reminder draft', 'Vérifié · conserver le brouillon de rappels')}</button></div></>}
        </div>}
        <form onSubmit={save} className={styles.stack}>
          <fieldset disabled={frozen} className={styles.stack}>
            <div className={styles.reminderControls}><label className={styles.check}><input type="checkbox" role="switch" aria-label="Expiry reminders enabled" aria-checked={draft.enabled} checked={draft.enabled} onChange={event => edit('enabled', event.target.checked)} />{t('Email reminders', 'Rappels par e-mail')}</label><label className={styles.field}>{t('Minutes before expiry', 'Minutes avant expiration')}<input type="number" aria-label="Reminder lead time in minutes" min="1" max="2147483647" step="1" value={draft.leadTimeMinutes} onChange={event => edit('leadTimeMinutes', event.target.value)} /></label></div>
            <div className={styles.stack}><div className={styles.heading}><strong>{t('Recipients', 'Destinataires')}</strong><span className={styles.profileMeta}>{draft.emails.length} / 50</span></div>
              {draft.emails.map((email, index) => <div className={styles.recipientRow} key={index}><label className={styles.field}>{t('Email', 'E-mail')} {index + 1}<input type="email" aria-label={`Reminder recipient ${index + 1}`} required maxLength={254} value={email} onChange={event => edit('emails', draft.emails.map((value, at) => at === index ? event.target.value : value))} /></label><button type="button" className="btn-neutral" onClick={() => edit('emails', draft.emails.filter((_, at) => at !== index))}>{t('Remove recipient', 'Retirer le destinataire')}</button></div>)}
              {!draft.emails.length && <p className={styles.muted}>{t('No recipients. Reminders will not be sent.', 'Aucun destinataire. Aucun rappel ne sera envoyé.')}</p>}
              <div><button type="button" className="btn-neutral" disabled={draft.emails.length >= 50} onClick={() => edit('emails', [...draft.emails, ''])}>{t('Add recipient', 'Ajouter un destinataire')}</button></div>
            </div>
          </fieldset>
          <div className={styles.actions}><button type="button" className="btn-neutral" disabled={frozen || reload || !dirty} onClick={() => { if (!lock.current) { reset(policy); setError(''); setInfo(''); } }}>{t('Discard reminder draft', 'Annuler le brouillon de rappels')}</button><button type="submit" className="btn-primary" disabled={frozen || reload || review || !dirty}>{busy === 'save' ? t('Saving reminders…', 'Enregistrement des rappels…') : t('Save expiry reminders', 'Enregistrer les rappels')}</button></div>
        </form>
        <details className={styles.help}><summary>{t('Reminder delivery', 'Envoi des rappels')}</summary><p>{t('The worker checks once per minute; queue delivery can be later. Turning reminders off or removing every recipient stops reminders for this market. This does not renew the JWT or change purchase automation.', 'Le worker vérifie chaque minute ; la livraison peut être différée. Désactiver les rappels ou retirer tous les destinataires arrête les rappels de ce marché. Le JWT et l’automatisation des achats ne sont pas modifiés.')}</p></details>
      </>}
    </div>
  </details>;
}
