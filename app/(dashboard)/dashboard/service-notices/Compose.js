import { useState } from 'react';
import { activities, products, kinds, inactivity, initialForm, toDraft, homeLink } from '@/lib/service-notices';
import s from './notices.module.css';

export function Messages({ t, value, edit }) {
  return <div className={s.grid}>
    {['en', 'fr'].map(language => {
      const copy = value[language];
      const field = key => ({ value: copy[key], required: true,
        onChange: e => edit({ [language]: { ...copy, [key]: e.target.value } }) });
      return <div className={s.message} key={language}>
        <strong>{language === 'fr' ? 'Français' : 'English'}</strong>
        {edit ? <>
          <label>{t('Subject', 'Objet')}<input maxLength={150} {...field('subject')} /></label>
          <label>{t('Message', 'Message')}<textarea rows={9} maxLength={5000} {...field('body')} /></label>
        </> : <div lang={language}><h3>{copy.subject}</h3><div className={s.body}>{copy.body}</div></div>}
        {inactivity[value.kind] && <a className={s.link} href={homeLink} rel="noreferrer" target="_blank">
          {language === 'fr' ? 'Ouvrir Fondeka' : 'Open Fondeka'} ↗
        </a>}
        <small>{language === 'fr' ? 'Besoin d’aide ? Contactez-nous à info@fondeka.com.' : 'Need help? Contact us at info@fondeka.com.'}</small>
      </div>;
    })}
  </div>;
}

export function Compose({ t, initial, review, busy, back }) {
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
            <p>{t('Customers must match all selected filters. Dates use UTC.', 'Les clients doivent remplir tous les critères choisis. Les dates sont en UTC.')}</p>
            <div className={s.grid}>
              <label>{t('Country codes', 'Codes pays')}<input {...field('countries')} placeholder="CD, RW" required={form.kind === 'REGION_EXIT'} /></label>
              <label>{t('Product', 'Produit')}<select {...field('product')}><option value="">{t('Any product', 'Tous les produits')}</option>{options(products)}</select></label>
              <label>{t('Registered from', 'Inscription à partir du')}<input type="date" {...field('from')} /></label>
              <label>{t('Registered through', 'Inscription jusqu’au')}<input type="date" {...field('through')} /></label>
              <label>{t('Activity', 'Activité')}<select {...field('activity')} disabled={!!inactivity[form.kind]}>{options(activities)}</select></label>
              {idle && <label>{t('Inactive since', 'Inactif depuis le')}<input type="date" {...field('inactiveSince')} required /></label>}
            </div>
            {idle && <p>{form.activity === 'INACTIVE_ACCOUNT'
              ? t('Accounts created before the cutoff with no recorded app or customer transaction activity since.', 'Comptes créés avant cette date sans activité enregistrée dans l’application ni transaction du client depuis.')
              : t('At least one active card issued before the cutoff with no completed transaction since.', 'Au moins une carte active émise avant cette date sans transaction réussie depuis.')}</p>}
          </>}
        </>}
    </fieldset>
    <fieldset disabled={busy} className={s.card}>
      <h2>{t('Customer messages', 'Messages aux clients')}</h2>
      <p>{t('Replace all text in brackets. Each customer receives one language. Email includes the support address and, for closure notices, the app link.', 'Remplacez les passages entre crochets. Chaque client reçoit une seule langue. Le bouton éventuel et l’adresse d’assistance sont ajoutés automatiquement aux e-mails.')}</p>
      <Messages t={t} value={form} edit={update} />
    </fieldset>
    <fieldset disabled={busy} className={s.card}>
      <h2>{t('Delivery', 'Diffusion')}</h2>
      <div className={s.row}>
        <label className={s.check}><input type="checkbox" disabled checked readOnly />Email · Amazon SES</label>
        <label className={s.check}><input type="checkbox" {...toggle('push')} />Push</label>
        <label className={s.check}><input type="checkbox" {...toggle('announcement')} />{t('Private announcement', 'Annonce privée')}</label>
      </div>
      <div className={s.grid}>
        <label>{t('Start after approval or schedule', 'Dès approbation ou à la date choisie')}<input type="datetime-local" {...field('startsAt')} /></label>
        <label>{t('Stop sending and hide announcements', 'Fin des envois et retrait des annonces')}<input type="datetime-local" required {...field('expiresAt')} /></label>
      </div>
      <small>{t('Local time', 'Heure locale')} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
    </fieldset>
    {error && <div role="alert" className={s.alert}>{error}</div>}
    <div className={s.row}>
      <button type="submit" className="btn-primary" disabled={busy}>{t('Save draft and review audience', 'Enregistrer et vérifier les destinataires')}</button>
      <button type="button" className="btn-neutral" disabled={busy} onClick={back}>{t('Back', 'Retour')}</button>
    </div>
  </form>;
}
