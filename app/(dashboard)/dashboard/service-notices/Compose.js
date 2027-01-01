import { useMemo, useState } from 'react';
import { CountrySelect } from '@/components/CountrySelect';
import COUNTRIES from '@/data/countries';
import Targeting from './Targeting';
import { activities, privatePush, kinds, inactivity, initialForm, toDraft, homeLink, defaultSender, primarySender, senderDetails } from '@/lib/service-notices';
import s from './notices.module.css';

function Countries({ t, value, onChange, required, disabled }) {
  const locale = t('en', 'fr');
  const choices = useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: 'region' });
    return [...new Set(COUNTRIES.map(country => country.cca2))].map(cca2 => ({ cca2, name: names.of(cca2) }));
  }, [locale]);
  return <div className={s.field}>
    <label htmlFor="notice-countries">{t('Account countries', 'Pays des comptes')}</label>
    <CountrySelect multiple id="notice-countries" aria-label={t('Account countries', 'Pays des comptes')}
      records={choices} value={value.split(', ').filter(Boolean)}
      onChange={event => onChange(Array.from(event.target.selectedOptions, option => option.value).join(', '))}
      emptyLabel={required ? t('Choose countries', 'Choisir les pays') : t('All countries', 'Tous les pays')}
      required={required} disabled={disabled} />
    {value.includes(',') && <small>{value}</small>}
  </div>;
}

// Match the worker's lock-screen text. Only the email and private announcement use the full body.
export function PushPreview({ t, value }) {
  const announcement = value.channels ? value.channels.includes('ANNOUNCEMENT') : value.announcement;
  const generic = announcement || privatePush.includes(value.kind);
  return <div className={s.stack}>
    <strong>{t('Lock screen preview', 'Aperçu sur écran verrouillé')}</strong>
    {!generic && <small className={s.alert}>{t(
      'Without a private announcement, the subject can appear on a locked screen. Keep sensitive details in the message body.',
      'Sans annonce privée, l’objet peut apparaître sur l’écran verrouillé. Réservez les détails sensibles au corps du message.'
    )}</small>}
    <div className={s.grid}>
      {['en', 'fr'].map(language => {
        const fr = language === 'fr';
        const subject = fr ? 'Fondeka · Avis important' : 'Fondeka · Important notice';
        const body = announcement
          ? (fr ? 'Consultez l’avis de service dans Fondeka.' : 'Check the service notice in Fondeka.')
          : (fr ? 'Consultez votre e-mail pour les détails.' : 'Check your email for details.');
        return <div key={language} lang={language} className={s.push}>
          <strong>{generic ? subject : value[language].subject}</strong>
          <div>{body}</div>
        </div>;
      })}
    </div>
  </div>;
}

export function Messages({ t, value, edit, preview = true, primaryReady = false, textOnly = false }) {
  const sender = senderDetails(value);
  return <>
    {edit && !textOnly && <div className={s.grid}>
      <label>{t('Sender domain', 'Domaine d’envoi')}
        <select value={sender.domain} onChange={event => edit({ senderDomain: event.target.value })}>
          <option value={defaultSender}>{defaultSender} · {t('Default', 'Par défaut')}</option>
          <option value={primarySender} disabled={!primaryReady}>{primarySender} · {primaryReady
            ? t('Primary', 'Principal') : t('Unavailable', 'Indisponible')}</option>
        </select>
      </label>
      <label>{t('Customer replies', 'Réponses des clients')}
        <select value={sender.noReply ? 'off' : 'support'} onChange={event => edit({ noReply: event.target.value === 'off' })}>
          <option value="off">{t('No reply · in-app support', 'Sans réponse · assistance dans l’application')}</option>
          <option value="support">{t('Allow replies', 'Autoriser les réponses')} · info@fondeka.com</option>
        </select>
      </label>
    </div>}
    {preview && <div className={s.sender} aria-live="polite">
      <span>{t('From', 'De')} · <b>Fondeka &lt;{sender.from}&gt;</b></span>
      <span>{t('Reply-To', 'Répondre à')} · {sender.replyTo}</span>
      <small>{sender.noReply ? t('Nobody monitors this inbox. The email directs customers to in-app support.',
        'Les réponses ne sont pas lues. L’e-mail oriente les clients vers l’assistance dans l’application.')
        : t('Replies go to the support inbox, regardless of the sender domain.',
          'Les réponses arrivent dans la boîte de l’assistance, quel que soit le domaine d’envoi.')}</small>
      {sender.domain === primarySender && <small>{t(
        'Use the primary domain for important service notices. Both domains share the same SES quota.',
        'Réservez le domaine principal aux avis importants. Les deux domaines partagent le même quota SES.'
      )}</small>}
    </div>}
    <div className={s.grid}>
      {['en', 'fr'].map(language => {
        const copy = value[language];
        const field = key => ({ value: copy[key], required: true,
          onChange: e => edit({ [language]: { ...copy, [key]: e.target.value } }) });
        return <div className={s.message} key={language} role="group" aria-label={language === 'fr' ? 'Français' : 'English'}>
          <strong>{language === 'fr' ? 'Français' : 'English'}</strong>
          {edit ? <>
            <label>{t('Subject', 'Objet')}<input lang={language} maxLength={150} {...field('subject')} /></label>
            <label>{t('Message', 'Message')}<textarea lang={language} rows={9} maxLength={5000} {...field('body')} /></label>
          </> : <div lang={language}><h3>{copy.subject}</h3><div className={s.body}>{copy.body}</div></div>}
          {preview && <a className={s.link} href={homeLink} rel="noreferrer" target="_blank">
            {language === 'fr' ? 'Ouvrir Fondeka' : 'Open Fondeka'} ↗
          </a>}
          {preview && <small>{sender.noReply
            ? (language === 'fr' ? 'Merci de ne pas répondre à cet e-mail. Pour obtenir de l’aide, contactez l’assistance dans l’application Fondeka.'
              : 'Please do not reply to this email. For help, contact support in the Fondeka app.')
            : (language === 'fr' ? 'Pour toute question, répondez à cet e-mail ou contactez-nous dans l’application Fondeka.'
              : 'For help, reply to this email or contact support in the Fondeka app.')}</small>}
        </div>;
      })}
    </div>
    {preview && <small>{t('Plain-text email link', 'Lien en texte brut')} · {homeLink}<br/>{t(
      'Opens the app home screen or the website. Opening the link does not authorize an account action.',
      'Ouvre l’accueil de l’application ou le site web. Ouvrir ce lien n’autorise aucune opération sur le compte.'
    )}</small>}
  </>;
}

export function Compose({ t, initial, review, busy, back, revising, original, primaryReady }) {
  const [form, set] = useState(initial);
  const [error, fail] = useState('');
  const update = patch => { fail(''); set({ ...form, ...patch }); };
  const field = name => ({ value: form[name], onChange: e => update({ [name]: e.target.value }) });
  const toggle = name => ({ checked: form[name], onChange: e => update({ [name]: e.target.checked }) });
  const options = choices => Object.entries(choices).map(([id, names]) => <option key={id} value={id}>{t(...names)}</option>);
  function changeKind(kind) {
    const defaults = initialForm(form.kind);
    const changed = ['en','fr'].some(key => JSON.stringify(form[key]) !== JSON.stringify(defaults[key]));
    if (changed && !window.confirm(t('Replace both messages with this template?', 'Remplacer les deux messages par ce modèle ?'))) return;
    const preset = initialForm(kind);
    const expiresAt = kind === 'PRICE_CHANGE' ? '' : form.expiresAt || preset.expiresAt;
    update({ kind, en: preset.en, fr: preset.fr, activity: preset.activity, everyone: false, inactiveSince: '', previous: null, expiresAt });
  }
  const idle = ['INACTIVE_ACCOUNT','INACTIVE_CARD'].includes(form.activity);
  function submit(e) {
    e.preventDefault();
    try { review(toDraft(form, t)); } catch (issue) { fail(issue.message); }
  }
  return <form onSubmit={submit} className={s.stack}>
    {revising && <div className={s.alert}>{t('This creates a separate draft with a fresh audience preview. Discard the original if it is no longer needed.',
      'Un brouillon distinct sera créé avec un nouvel aperçu des destinataires. Supprimez le premier si vous n’en avez plus besoin.')}</div>}
    <fieldset disabled={busy} className={s.card}>
      <h2>{t('Notice and audience', 'Avis et destinataires')}</h2>
      <label>{t('Notice type', 'Type d’avis')}
        <select value={form.kind} onChange={event => changeKind(event.target.value)} disabled={!!form.previous}>{options(kinds)}</select>
      </label>
      {form.previous ? <div className={s.push}>
        <strong>{t('Saved audience of the original notice', 'Destinataires enregistrés de l’avis initial')}</strong>
        {original && <p>{original.definition[t('en','fr')].subject} · {new Date(original.startsAt).toLocaleString(t('en','fr'))}</p>}
        <small>{form.previous}</small>
        <p>{t(
          'This includes accounts whose first delivery failed or was skipped. New accounts cannot join. Check current destinations and channels in the new preview.',
          'Les comptes pour lesquels l’envoi initial a échoué ou a été ignoré restent inclus. Aucun nouveau compte ne sera ajouté. Vérifiez les coordonnées et canaux actuels dans le nouvel aperçu.'
        )}</p>
      </div> :
        <>
          {!inactivity[form.kind] && form.kind !== 'REGION_EXIT' && <label className={s.check}>
            <input type="checkbox" {...toggle('everyone')} />{t('All customer accounts in every country', 'Tous les comptes clients dans tous les pays')}
          </label>}
          {!form.everyone && <>
            <small>{t('Accounts must match every filter. Both registration dates are inclusive in UTC.', 'Les comptes doivent remplir tous les critères. Les deux dates d’inscription sont incluses, en UTC.')}</small>
            <div className={s.grid}>
              <Countries t={t} value={form.countries} onChange={countries => update({ countries })} required={form.kind === 'REGION_EXIT'} disabled={busy} />
              <label>{t('Registered from', 'Inscription à partir du')}<input type="date" {...field('from')} /></label>
              <label>{t('Registered through', 'Inscription jusqu’au')}<input type="date" {...field('through')} /></label>
              <label>{t('Activity', 'Activité')}<select {...field('activity')} disabled={!!inactivity[form.kind]}>{options(activities)}</select></label>
              {idle && <label>{t('Inactive since', 'Inactif depuis le')}<input type="date" min="2000-01-01" max={new Date().toISOString().slice(0,10)} {...field('inactiveSince')} required /></label>}
            </div>
            <Targeting {...{ t, form, update, busy }} />
            {idle && <p>{form.activity === 'INACTIVE_ACCOUNT'
              ? t('Accounts created before midnight UTC on this date with no app version observation, device activity, authenticated installation activity or customer transaction since.', 'Comptes créés avant minuit UTC à cette date, sans version de l’application observée, activité de l’appareil ou de l’installation authentifiée ni transaction client depuis.')
              : t('The matching card must predate midnight UTC on this date and have no completed transaction since. Without a card filter, only active cards qualify.', 'La carte concernée doit avoir été émise avant minuit UTC à cette date et ne présenter aucune opération réussie depuis. Sans filtre de carte, seules les cartes actives sont retenues.')}</p>}
            {inactivity[form.kind] && <div className={s.alert}>{t(
              'Use only for a confirmed closure. Check the cutoff, deadline, balance handling and support process. This notice cannot close or reopen anything.',
              'Utilisez cet avis uniquement pour une clôture confirmée. Vérifiez la date limite d’inactivité, l’échéance, le traitement du solde et l’assistance. Cet avis ne ferme ni ne réactive aucun compte ou carte.'
            )}</div>}
          </>}
        </>}
    </fieldset>
    <fieldset disabled={busy} className={s.card}>
      <h2>{t('Customer messages', 'Messages aux clients')}</h2>
      <p>{t('Replace the bracketed details. Include affected services, deadlines, time zones and next steps. Never ask for a password, PIN or one-time code.', 'Remplacez les passages entre crochets. Précisez les services concernés, les échéances, les fuseaux horaires et les démarches. Ne demandez jamais de mot de passe, de code PIN ou de code à usage unique.')}</p>
      {form.kind==='PRICE_CHANGE' && <p className={s.alert}>{t(
        'Enter the effective date and time zone in both messages. Use the same currency for both prices. Include the fee frequency, separate charges, an example total and the impact on existing subscriptions and pending payments.',
        'Indiquez la date d’effet et le fuseau horaire dans les deux messages. Utilisez la même devise pour les deux tarifs. Précisez la fréquence, les frais distincts, un exemple de coût total et les conséquences pour les abonnements et paiements en cours.'
      )}</p>}
      <Messages t={t} value={form} edit={update} primaryReady={primaryReady} />
    </fieldset>
    <fieldset disabled={busy} className={s.card}>
      <h2>{t('Delivery', 'Diffusion')}</h2>
      <div className={s.row}>
        <label className={s.check}><input type="checkbox" disabled checked readOnly />{t('Email (required)', 'E-mail (obligatoire)')} · Amazon SES</label>
        <label className={s.check}><input type="checkbox" {...toggle('push')} />Push</label>
        <label className={s.check}><input type="checkbox" {...toggle('announcement')} />{t('Private announcement', 'Annonce privée')}</label>
      </div>
      {form.push && <PushPreview t={t} value={form} />}
      <div className={s.grid}>
        <label>{t('Start after approval or schedule', 'Dès approbation ou à la date choisie')}<input type="datetime-local" {...field('startsAt')} /></label>
        <label>{form.kind==='PRICE_CHANGE' ? t('Stop sending notifications on', 'Arrêter l’envoi des notifications le') : t('Stop sending and hide announcements', 'Fin des envois et retrait des annonces')}<input type="datetime-local" required {...field('expiresAt')} /></label>
      </div>
      <small>{t('Local time', 'Heure locale')} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
      {form.kind==='PRICE_CHANGE' && <p className={s.alert}>{t(
        'Choose a time before the new prices take effect and allow enough time for delivery. At that time, queued sends stop and private notices disappear. This schedule never changes prices.',
        'Choisissez une date et une heure avant l’entrée en vigueur des nouveaux tarifs et prévoyez un délai suffisant pour la diffusion. À cette échéance, les envois en attente cessent et les annonces privées sont masquées. La programmation ne modifie aucun tarif.'
      )}</p>}
    </fieldset>
    {error && <div role="alert" className={s.alert}>{error}</div>}
    <small>{t('Saving freezes the audience for review. Delivery requires a separate confirmation.', 'L’enregistrement fixe les destinataires pour vérification. La diffusion nécessite une confirmation distincte.')}</small>
    <div className={s.row}>
      <button type="submit" className="btn-primary" disabled={busy}>{t('Save draft and review audience', 'Enregistrer et vérifier les destinataires')}</button>
      <button type="button" className="btn-neutral" disabled={busy} onClick={back}>{t('Back', 'Retour')}</button>
    </div>
  </form>;
}
