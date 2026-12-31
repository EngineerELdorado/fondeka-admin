'use client';

import { useEffect, useState } from 'react';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import {
  canEditCardMessages, isValid, messageLabel, pendingEdits, previewFor, relatedMessages, sections, slots, whatsappMode
} from '@/lib/card-status-messages';
import { Comparison, History } from './History';
import styles from './editor.module.css';

const languages = ['en', 'fr'];
const names = { en: 'English', fr: 'Français' };

function Preview({ item, all, drafts, locale, tr }) {
  const [lang, setLang] = useState(locale);
  const [channel, setChannel] = useState('push');
  const { subject, body } = previewFor(item, all, drafts, lang);
  const notification = item.section === 'notification';
  const whatsapp = notification && channel === 'whatsapp';
  const mode = whatsappMode(item.key);
  const fixed = whatsapp && mode === 'label';
  return <section className={styles.preview}>
    <div className={styles.row}>
      <h3>{tr('Customer preview', 'Aperçu client')}</h3>
      <div className={styles.actions}>
        {notification && <select aria-label={tr('Channel', 'Canal')} value={channel} onChange={e => setChannel(e.target.value)}>
          <option value="push">Push</option><option value="email">Email</option><option value="whatsapp">WhatsApp</option>
        </select>}
        <select aria-label={tr('Preview language', 'Langue de l’aperçu')} value={lang} onChange={e => setLang(e.target.value)}>
          {languages.map(code => <option value={code} key={code}>{names[code]}</option>)}
        </select>
      </div>
    </div>
    {fixed ? <p>{tr('The approved WhatsApp template takes only the card label. Its wording stays fixed.', 'Le modèle WhatsApp approuvé accepte uniquement le libellé de la carte. Son texte reste fixe.')}</p> :
      <div lang={lang} className={styles.bubble}>
        {notification && !whatsapp && subject && <strong>{subject}</strong>}
        <p>{body}</p>
      </div>}
    {notification && !whatsapp && mode === 'label' && <small>{tr(
      'WhatsApp uses an approved template with a card label only. These edits apply to push and email where enabled.',
      'WhatsApp utilise un modèle approuvé avec le seul libellé de la carte. Ces modifications concernent les notifications push et les e-mails activés.'
    )}</small>}
    {whatsapp && <small>
      {mode === 'message' && tr('The provider template uses this message with its approved heading and footer. ', 'Le modèle du prestataire reprend le message avec son en-tête et son pied de page approuvés. ')}
      {mode === 'policy' && tr('Sample body only. The delivery rules and selected WhatsApp template determine which fields are used. ', 'Exemple de message. Les règles d’envoi et le modèle WhatsApp choisi déterminent les champs utilisés. ')}
      <Link href="/dashboard/whatsapp-template-catalog">{tr('WhatsApp templates', 'Modèles WhatsApp')}</Link>
    </small>}
    <small>{notification ? tr('Sample content only. Existing delivery rules still apply.', 'Exemple fictif. Les règles d’envoi restent inchangées.') :
      tr('Example in the customer app', 'Exemple dans l’application du client')}</small>
  </section>;
}

export default function CardStatusMessagesPage() {
  const { adminProfile } = useAuth();
  const { locale, t } = useLocale();
  const tr = (en, fr) => locale === 'fr' ? fr : en;
  const allowed = canEditCardMessages(adminProfile);
  const [catalog, setCatalog] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [selected, setSelected] = useState('');
  const [section, setSection] = useState('');
  const [query, setQuery] = useState('');
  const [view, setView] = useState('editor');
  const [state, setState] = useState('loading');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    setState('loading');
    api.cardStatusMessages.get().then(data => {
      if (!data?.items?.length) throw new Error();
      if (!active) return;
      setCatalog(data);
      setSelected(data.items[0].key);
      setDrafts({});
      setSection('');
      setQuery('');
      setView('editor');
      setState('ready');
    }).catch(() => { if (active) setState('failed'); });
    return () => { active = false; };
  }, [allowed, retry]);

  const items = catalog?.items || [];
  const all = Object.fromEntries(items.map(item => [item.key, item]));
  const edits = pendingEdits(items, drafts);
  const changed = new Set(edits.map(edit => edit.key));
  const dirty = edits.length > 0;
  const saving = state === 'saving';
  const stale = state === 'stale';
  const invalid = edits.filter(({ key }) => languages.some(lang =>
    !isValid(drafts[key][lang], all[key].defaults[lang], all[key].limit, all[key].section)));
  const canPublish = dirty && !saving && !invalid.length && !stale;
  const discardPrompt = tr('Discard unpublished edits?', 'Abandonner les modifications non publiées ?');

  useEffect(() => {
    if (!dirty || typeof window === 'undefined') return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    const guard = event => {
      const link = event.target.closest?.('a[href]');
      if (link && !event.metaKey && !event.ctrlKey && link.target !== '_blank' && !window.confirm(discardPrompt)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', guard, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', guard, true);
    };
  }, [dirty, discardPrompt]);

  if (!allowed) return <p>{tr('Admin or Super Admin access required.', 'Accès Admin ou Super Admin requis.')}</p>;
  if (state === 'loading') return <p role="status">{tr('Loading messages…', 'Chargement des messages…')}</p>;
  if (state === 'failed') return <div className="card" role="alert">
    <p>{tr('Could not load messages.', 'Chargement impossible.')}</p>
    <button className="btn-ghost" onClick={() => setRetry(retry + 1)}>{tr('Retry', 'Réessayer')}</button>
  </div>;

  const item = all[selected];
  const text = drafts[selected] || item.text;
  const related = relatedMessages(item.key, all);
  const filtered = items.filter(row => (!section || row.section === section || (section === 'drafts' && changed.has(row.key))) &&
    [row.key, messageLabel(row.key, 'en'), messageLabel(row.key, 'fr'), ...Object.values(drafts[row.key] || row.text)]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  function edit(lang, value) {
    setDrafts(previous => ({ ...previous, [selected]: { ...text, [lang]: value } }));
    if (!stale) setState('ready');
  }
  async function publish() {
    if (!canPublish || view !== 'review') return;
    setState('saving');
    try {
      const data = await api.cardStatusMessages.publish({ version: catalog.version, changes: edits });
      if (!data?.items?.length) throw new Error();
      setCatalog(data);
      setDrafts({});
      setSection('');
      setQuery('');
      setState('published');
      setView('editor');
    } catch (error) {
      setState(error.status === 409 ? 'stale' : 'error');
    }
  }

  return <div className={styles.page}>
    <header className={styles.row}>
      <div>
        <Link className={styles.back} href="/dashboard/cards">← {tr('Cards', 'Cartes')}</Link>
        <h1>{t('layout.nav.cardStatusMessages')} <small>v{catalog.version}</small></h1>
        <p>{tr('The backend chooses which message applies. Publishing updates the wording only.',
          'Le serveur choisit le message adapté. La publication modifie uniquement le texte.')}</p>
      </div>
      <div className={styles.actions}>
        <button className="btn-ghost" disabled={saving} onClick={() => setView(view === 'editor' ? 'history' : 'editor')}>
          {view === 'editor' ? tr('Change history', 'Historique') : tr('Back to editor', 'Retour à l’éditeur')}
        </button>
        {view === 'editor' && <button className="btn-primary" disabled={!canPublish} onClick={() => setView('review')}>
          {tr('Review edits', 'Vérifier les modifications')}{dirty ? ' (' + edits.length + ')' : ''}
        </button>}
      </div>
    </header>

    {state === 'published' && <p className={styles.success} role="status">{tr('Published. New requests and notifications use the updated wording.', 'Publication réussie. Les nouvelles requêtes et notifications utilisent les textes mis à jour.')}</p>}
    {state === 'error' && <p className={styles.error} role="alert">{tr('Publication could not be confirmed. Your edits are still here. Check history before retrying.', 'Publication non confirmée. Vos modifications sont conservées. Consultez l’historique avant de réessayer.')}</p>}
    {stale && <div role="alert" className={styles.error}>
      <p>{tr('A newer version is live. Copy any edits you want to keep before reloading.', 'Une version plus récente est en ligne. Copiez les modifications à conserver avant de recharger.')}</p>
      <button className="btn-ghost" onClick={() => { if (window.confirm(discardPrompt)) setRetry(retry + 1); }}>
        {tr('Reload latest version', 'Recharger la dernière version')}
      </button>
    </div>}
    {view === 'history' && <History locale={locale} tr={tr} />}
    {view === 'review' && <section className={'card ' + styles.stack}>
      <h2>{tr('Review before publishing', 'Vérifier avant de publier')}</h2>
      <p>{tr('These edits take effect immediately for newly generated messages. Publishing does not send notifications.',
        'Les textes s’appliqueront immédiatement aux nouveaux messages. La publication ne déclenche aucun envoi.')}</p>
      {edits.map(change => <div key={change.key} className={styles.diff}>
        <strong>{messageLabel(change.key, locale)}</strong>
        <Comparison before={all[change.key].text} after={change.text} tr={tr} />
      </div>)}
      <div className={styles.actions}>
        <button className="btn-ghost" disabled={saving} onClick={() => setView('editor')}>{tr('Keep editing', 'Continuer la modification')}</button>
        <button className="btn-primary" disabled={!canPublish} onClick={publish}>
          {saving ? tr('Publishing…', 'Publication…') : tr('Publish now', 'Publier maintenant')}
        </button>
      </div>
    </section>}

    {view === 'editor' && <div className={styles.columns}>
      <aside className={'card ' + styles.library}>
        <input type="search" aria-label={tr('Search messages', 'Rechercher des messages')} value={query} onChange={event => setQuery(event.target.value)}
          placeholder={tr('Search in English or French', 'Rechercher en anglais ou en français')} />
        <select aria-label={tr('Filter messages', 'Filtrer les messages')} value={section} onChange={event => setSection(event.target.value)}>
          <option value="">{tr('All messages', 'Tous les messages')} ({items.length})</option>
          {Object.entries(sections).map(([id, names]) => <option value={id} key={id}>{tr(...names)}</option>)}
          <option value="drafts">{tr('Drafts', 'Brouillons')} ({edits.length})</option>
        </select>
        <div className={styles.list}>
          {!filtered.length && <p>{tr('No matching messages', 'Aucun message trouvé')}</p>}
          {Object.entries(sections).map(([id, names]) => {
            const rows = filtered.filter(row => row.section === id);
            return rows.length > 0 && <div key={id}>
              <h3>{tr(...names)}</h3>
              {rows.map(row => <button key={row.key} aria-pressed={selected === row.key} onClick={() => setSelected(row.key)}>
                {messageLabel(row.key, locale)}
                {changed.has(row.key) ? <span>{tr('Draft', 'Brouillon')}</span> :
                  languages.some(lang => row.text[lang] !== row.defaults[lang]) && <span>{tr('Custom', 'Modifié')}</span>}
              </button>)}
            </div>;
          })}
        </div>
      </aside>

      <section className={'card ' + styles.stack}>
        <div className={styles.row}>
          <div>
            <small>{tr(...sections[item.section])}</small>
            <h2>{messageLabel(item.key, locale)}</h2>
          </div>
          {changed.has(item.key) && <button className="btn-ghost" onClick={() => setDrafts({ ...drafts, [selected]: item.text })}>
            {tr('Undo edits', 'Annuler les modifications')}
          </button>}
        </div>
        {related.length > 0 && <div className={styles.actions}>
          <small>{tr('Related wording', 'Textes associés')}</small>
          {related.map(id => <button key={id} className="btn-ghost btn-sm" onClick={() => {
            setSection('');
            setQuery('');
            setSelected(id);
          }}>{messageLabel(id, locale)}</button>)}
        </div>}
        {invalid.length > 0 && <button className={styles.error} onClick={() => setSelected(invalid[0].key)}>
          {tr('Check this draft before publishing', 'Vérifiez ce brouillon avant publication')} · {messageLabel(invalid[0].key, locale)}
        </button>}
        {languages.map(lang => {
          const value = text[lang];
          const original = item.defaults[lang];
          const valid = isValid(value, original, item.limit, item.section);
          const tokens = [...new Set(slots(original))];
          const args = previewFor(item, all, drafts, lang).args;
          return <div key={lang} className={styles.field}>
            <div className={styles.row}>
              <label htmlFor={'message-' + lang}>{names[lang]}</label>
              <button className={styles.reset} disabled={value === original} onClick={() => edit(lang, original)}>
                {tr('Restore default', 'Rétablir le texte par défaut')}
              </button>
            </div>
            <textarea id={'message-' + lang} lang={lang} value={value} aria-invalid={!valid}
              rows={item.limit === 120 ? 2 : 4} maxLength={item.limit} onChange={event => edit(lang, event.target.value)} />
            <div className={styles.row}>
              <div className={styles.tokens}>
                {tokens.length > 0 && <small>{tr('Keep', 'Conserver')}</small>}
                {tokens.map(token => <code key={token}>{token} · {args[Number(token.slice(1, -1))]}</code>)}
              </div>
              <small>{value.length}/{item.limit}</small>
            </div>
            {!valid && <small role="alert" className={styles.warning}>
              {tr('Enter plain text, keep each placeholder exactly as supplied and remove any markup.',
                'Saisissez du texte brut, conservez chaque variable à l’identique et retirez les balises.')}
              {item.section === 'notification' && tr(' Use one line.', ' Utilisez une seule ligne.')}
            </small>}
          </div>;
        })}
        <Preview item={item} all={all} drafts={drafts} locale={locale} tr={tr} />
      </section>
    </div>}
  </div>;
}
