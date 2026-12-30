import { useMemo, useState } from 'react';
import { CountrySelect } from '@/components/CountrySelect';
import COUNTRIES from '@/data/countries';
import { activities, products, kinds, inactivity, initialForm, toDraft, homeLink } from '@/lib/service-notices';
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
  const generic = announcement || inactivity[value.kind];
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

export function Messages({ t, value, edit, preview = true }) {
  return <>
    {preview && <small>{t('From and reply address', 'Adresse d’envoi et de réponse')} · noreply@fondekamail.com</small>}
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
          {preview && <small>{language === 'fr'
            ? 'Merci de ne pas répondre à cet e-mail. Pour obtenir de l’aide, contactez l’assistance dans l’application Fondeka.'
            : 'Please do not reply to this email. For help, contact support in the Fondeka app.'}</small>}
        </div>;
      })}
    </div>
    {preview && <small>{t('Plain-text email link', 'Lien en texte brut')} · {homeLink}</small>}
  </>;
}

export function Compose({ t, initial, review, busy, back, revising }) {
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
    update({ kind, en: preset.en, fr: preset.fr, activity: preset.activity, everyone: false, inactiveSince: '', previous: null });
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
      {form.previous ? <p>{t('Same customer accounts as the original incident', 'Mêmes comptes clients que lors de l’incident')} · {form.previous}</p> :
        <>
          {!inactivity[form.kind] && form.kind !== 'REGION_EXIT' && <label className={s.check}>
            <input type="checkbox" {...toggle('everyone')} />{t('All customer accounts in every country', 'Tous les comptes clients dans tous les pays')}
          </label>}
          {!form.everyone && <>
            <small>{t('Accounts must match every filter. Both registration dates are inclusive in UTC.', 'Les comptes doivent remplir tous les critères. Les deux dates d’inscription sont incluses, en UTC.')}</small>
            <div className={s.grid}>
              <Countries t={t} value={form.countries} onChange={countries => update({ countries })} required={form.kind === 'REGION_EXIT'} disabled={busy} />
              <label>{t('Product', 'Produit')}<select {...field('product')}><option value="">{t('Any product', 'Tous les produits')}</option>{options(products)}</select>
                {form.product && <small>{form.product === 'BILL_PAYMENT'
                  ? t('Completed TV, water, electricity or internet bill payment.', 'Paiement réussi d’une facture de télévision, d’eau, d’électricité ou d’internet.')
                  : t('Current product ownership', 'Détention actuelle du produit')}</small>}
              </label>
              <label>{t('Registered from', 'Inscription à partir du')}<input type="date" {...field('from')} /></label>
              <label>{t('Registered through', 'Inscription jusqu’au')}<input type="date" {...field('through')} /></label>
              <label>{t('Activity', 'Activité')}<select {...field('activity')} disabled={!!inactivity[form.kind]}>{options(activities)}</select></label>
              {idle && <label>{t('Inactive since', 'Inactif depuis le')}<input type="date" min="2000-01-01" max={new Date().toISOString().slice(0,10)} {...field('inactiveSince')} required /></label>}
            </div>
            {idle && <p>{form.activity === 'INACTIVE_ACCOUNT'
              ? t('Accounts created before midnight UTC on this date with no app version observation, device activity, authenticated installation activity or customer transaction since.', 'Comptes créés avant minuit UTC à cette date, sans version de l’application observée, activité de l’appareil ou de l’installation authentifiée ni transaction client depuis.')
              : t('At least one active card issued before midnight UTC on this date with no completed transaction on that card since. Other cards may still be in use.', 'Au moins une carte active émise avant minuit UTC à cette date, sans transaction réussie sur cette carte depuis. D’autres cartes peuvent encore être utilisées.')}</p>}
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
      <Messages t={t} value={form} edit={update} />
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
        <label>{t('Stop sending and hide announcements', 'Fin des envois et retrait des annonces')}<input type="datetime-local" required {...field('expiresAt')} /></label>
      </div>
      <small>{t('Local time', 'Heure locale')} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
    </fieldset>
    {error && <div role="alert" className={s.alert}>{error}</div>}
    <small>{t('Saving freezes the audience for review. Delivery requires a separate confirmation.', 'L’enregistrement fixe les destinataires pour vérification. La diffusion nécessite une confirmation distincte.')}</small>
    <div className={s.row}>
      <button type="submit" className="btn-primary" disabled={busy}>{t('Save draft and review audience', 'Enregistrer et vérifier les destinataires')}</button>
      <button type="button" className="btn-neutral" disabled={busy} onClick={back}>{t('Back', 'Retour')}</button>
    </div>
  </form>;
}
