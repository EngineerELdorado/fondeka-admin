'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { ContentModal } from '@/components/ContentModal';
import { supportBranding, supportTranslation, supportBrandingPatch, confirmedSupportBranding } from '@/lib/support-branding.mjs';

const copy = {
  en: {
    title: 'Messenger labels', description: 'Edit the customer-facing support labels. Customers receive saved changes when their support configuration refreshes.',
    language: 'Language', messengerTitle: 'Messenger title', teamName: 'Support team name', english: 'English', french: 'French',
    loading: 'Loading saved labels…', loadError: 'The saved labels could not be loaded. Try again.', unavailable: 'Deploy the support settings backend and migration 20270187 before editing these labels.',
    invalidLabel: 'Each label must contain 1 to 160 characters on one line.', invalidResponse: 'The backend returned unsupported support settings.',
    save: 'Save labels', saving: 'Saving…', saved: 'Labels saved. Customers will receive them on their next support configuration refresh.',
    reload: 'Reload saved labels', discardReload: 'Reload saved labels and discard draft', readOnly: 'Read only', denied: 'Your access changed. Reopen this editor after signing in again.',
    conflict: 'These labels changed or the save could not be confirmed. Your draft is retained. Reload the saved labels before saving again.',
    failed: 'The labels could not be saved.', lastSaved: 'Last saved', version: 'Version', preview: 'Preview', hint: 'Plain text, up to 160 characters per label.',
    unsaved: 'Save or discard this draft before switching languages.', close: 'Close', closeAction: 'Close messenger labels',
    discardQuestion: 'Discard these unsaved changes?', keep: 'Keep editing', discardClose: 'Discard draft and close', scope: 'Changes apply to this language only. Admin replies retain their original sender identity in the inbox.'
  },
  fr: {
    title: 'Libellés du chat', description: 'Modifiez les libellés de l’assistance affichés aux clients. Les changements sont reçus à la prochaine actualisation de leur configuration d’assistance.',
    language: 'Langue', messengerTitle: 'Titre du chat', teamName: 'Nom de l’équipe d’assistance', english: 'Anglais', french: 'Français',
    loading: 'Chargement des libellés enregistrés…', loadError: 'Impossible de charger les libellés enregistrés. Réessayez.', unavailable: 'Déployez le backend des paramètres d’assistance et la migration 20270187 avant de modifier ces libellés.',
    invalidLabel: 'Chaque libellé doit contenir entre 1 et 160 caractères sur une seule ligne.', invalidResponse: 'Le backend a renvoyé des paramètres d’assistance non pris en charge.',
    save: 'Enregistrer les libellés', saving: 'Enregistrement…', saved: 'Libellés enregistrés. Les clients les recevront à la prochaine actualisation de leur configuration d’assistance.',
    reload: 'Recharger les libellés enregistrés', discardReload: 'Recharger les libellés enregistrés et abandonner le brouillon', readOnly: 'Lecture seule', denied: 'Vos droits ont changé. Rouvrez cet éditeur après vous être reconnecté.',
    conflict: 'Ces libellés ont changé ou l’enregistrement n’a pas pu être confirmé. Votre brouillon est conservé. Rechargez les libellés avant de réessayer.',
    failed: 'Impossible d’enregistrer les libellés.', lastSaved: 'Dernier enregistrement', version: 'Version', preview: 'Aperçu', hint: 'Texte brut, 160 caractères maximum par libellé.',
    unsaved: 'Enregistrez ou abandonnez ce brouillon avant de changer de langue.', close: 'Fermer', closeAction: 'Fermer les libellés du chat',
    discardQuestion: 'Abandonner les modifications non enregistrées ?', keep: 'Continuer à modifier', discardClose: 'Abandonner le brouillon et fermer', scope: 'Les modifications concernent uniquement cette langue. L’identité de l’auteur des réponses reste visible dans la boîte de réception admin.'
  }
};
const actions = { display: 'flex', flexWrap: 'wrap', gap: '.6rem', alignItems: 'center', marginTop: '1rem' };

export default function SupportBrandingSettings({ canWrite, locale, onClose }) {
  const text = String(locale).startsWith('fr') ? copy.fr : copy.en;
  const [language, setLanguage] = useState(String(locale).startsWith('fr') ? 'fr' : 'en');
  const [settings, setSettings] = useState(null), [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [stale, setStale] = useState(false), [denied, setDenied] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [confirmClose, setConfirmClose] = useState(false);
  const mounted = useRef(false), lock = useRef(false), generation = useRef(0);
  const saved = settings?.[language];
  const dirty = Boolean(draft && saved && Object.keys(saved.content).some(field => draft[field] !== saved.content[field]));
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; generation.current++; }; }, []);
  const reload = useCallback(async () => {
    if (lock.current) return;
    lock.current = true; setLoading(true); setError(''); setNotice(''); const request = ++generation.current;
    try {
      const value = supportBranding(await api.support.branding());
      if (mounted.current && request === generation.current) { setSettings(value); setDraft({ ...value[language].content }); setStale(false); setConfirmClose(false); }
    } catch (failure) {
      if (mounted.current && request === generation.current) {
        setError(failure.status === 404 || failure.status === 503 ? 'unavailable' : 'loadError');
        if (failure.status === 401 || failure.status === 403) { setDenied(true); setError('denied'); }
        if (settings) setStale(true);
      }
    } finally { if (mounted.current && request === generation.current) { lock.current = false; setLoading(false); } }
  }, [language, settings]);
  // Read once on opening; language switches use the same validated snapshot.
  useEffect(() => { reload(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { if (!lock.current) { if (dirty || stale) setConfirmClose(true); else onClose(); } };
  const change = (field, value) => { if (canWrite && !denied && !stale && !lock.current) { setDraft(current => ({ ...current, [field]: value })); setError(''); setNotice(''); } };
  const selectLanguage = value => { if (dirty || stale || lock.current) return; setLanguage(value); setDraft({ ...settings[value].content }); setError(''); setNotice(''); };
  const save = async () => {
    if (!canWrite || denied || stale || !saved || !draft || lock.current) return;
    let payload;
    try { payload = supportBrandingPatch(saved, draft); } catch { setError('invalidLabel'); return; }
    if (!payload) { setDraft({ ...saved.content }); return; }
    lock.current = true; setBusy(true); setError(''); setNotice(''); const request = ++generation.current;
    try {
      const result = supportTranslation(await api.support.updateBranding(language, payload));
      if (!confirmedSupportBranding(saved, result, payload)) throw new Error('invalidResponse');
      if (mounted.current && request === generation.current) { setSettings(current => ({ ...current, [language]: result })); setDraft({ ...result.content }); setNotice('saved'); setConfirmClose(false); }
    } catch (failure) {
      if (mounted.current && request === generation.current) {
        if (failure.status === 401 || failure.status === 403) { setDenied(true); setError('denied'); }
        else if (failure.status === 409 || !Number.isInteger(failure.status) || failure.status >= 500 || failure.status === 408) { setStale(true); setError('conflict'); }
        else setError(failure.status === 400 ? 'invalidLabel' : 'failed');
      }
    } finally { if (mounted.current && request === generation.current) { lock.current = false; setBusy(false); } }
  };
  const locked = !canWrite || denied || stale || busy || loading;
  return <ContentModal title={text.title} onClose={close} closeLabel={text.close} closeActionLabel={text.closeAction}>
    <p>{text.description}</p>
    {loading && <p role="status">{text.loading}</p>}
    {settings && draft && <>
      <label style={{ display: 'grid', gap: '.35rem' }}>{text.language}<select aria-label={text.language} value={language} disabled={loading || busy || dirty || stale || denied} onChange={event => selectLanguage(event.target.value)}><option value="en">{text.english}</option><option value="fr">{text.french}</option></select></label>
      {dirty && <small>{text.unsaved}</small>}
      {['messengerTitle', 'teamName'].map(field => <label key={field} style={{ display: 'grid', gap: '.35rem', marginTop: '1rem' }}>{text[field]}<input aria-label={text[field]} maxLength={160} value={draft[field]} disabled={locked} onChange={event => change(field, event.target.value)}/></label>)}
      <small>{text.hint}</small>
      <div style={{ padding: '1rem', marginTop: '1rem', border: '1px solid var(--border)', borderRadius: '.75rem', overflowWrap: 'anywhere' }} aria-label={text.preview}><small>{text.preview}</small><strong style={{ display: 'block' }}>{draft.messengerTitle}</strong><span>{draft.teamName}</span></div>
      <p>{text.scope}</p>
      <small>{text.lastSaved}: {new Date(saved.updatedAt).toLocaleString(locale)} · {text.version} {saved.version} · {saved.updatedBy}</small>
    </>}
    {error && <p role="alert">{text[error] || text.failed}</p>}
    {notice && <p role="status">{text[notice]}</p>}
    <div style={actions}>
      {canWrite && !denied ? <button type="button" className="btn-primary" disabled={locked || !dirty} onClick={save}>{busy ? text.saving : text.save}</button> : <span>{text.readOnly}</span>}
      <button type="button" className="btn-neutral" disabled={busy || loading || denied} onClick={reload}>{dirty || stale ? text.discardReload : text.reload}</button>
    </div>
    {confirmClose && <div role="alert"><p>{text.discardQuestion}</p><div style={actions}><button type="button" className="btn-neutral" onClick={() => setConfirmClose(false)}>{text.keep}</button><button type="button" className="btn-neutral" disabled={busy || loading} onClick={() => { if (!lock.current) onClose(); }}>{text.discardClose}</button></div></div>}
  </ContentModal>;
}
