'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { messageLabel } from '@/lib/card-status-messages';
import styles from './editor.module.css';

const languages = ['en', 'fr'];
const names = { en: 'English', fr: 'Français' };

export function History({ locale, tr }) {
  const [rows, setRows] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [state, setState] = useState('loading');
  async function load(before) {
    setState('loading');
    try {
      const result = await api.cardStatusMessages.history(before);
      setRows(previous => before ? [...previous, ...result.entries] : result.entries);
      setCursor(result.nextBefore);
      setState('ready');
    } catch {
      setState('failed');
    }
  }
  useEffect(() => { load(); }, []);
  return <section className={'card ' + styles.stack}>
    <h2>{tr('Change history', 'Historique des modifications')}</h2>
    {!rows.length && state === 'ready' && <p>{tr('All messages still use the original wording.', 'Tous les textes sont encore ceux d’origine.')}</p>}
    {rows.map(entry => <details className={styles.log} key={entry.version}>
      <summary>v{entry.version} · {entry.author} · {new Date(entry.createdAt).toLocaleString(locale)} · {entry.changes.length} {tr('edited', 'modification(s)')}</summary>
      {entry.changes.map(change => <div key={change.key} className={styles.diff}>
        <strong>{messageLabel(change.key, locale)}</strong>
        <Comparison before={change.before} after={change.after} tr={tr} />
      </div>)}
    </details>)}
    {state === 'loading' && <p role="status">{tr('Loading…', 'Chargement…')}</p>}
    {state === 'failed' && <p role="alert">{tr('Could not load history.', 'Historique indisponible.')}</p>}
    {(cursor || state === 'failed') && <button className="btn-ghost" disabled={state === 'loading'} onClick={() => load(cursor)}>
      {state === 'failed' ? tr('Retry', 'Réessayer') : tr('Older changes', 'Modifications précédentes')}
    </button>}
  </section>;
}

export function Comparison({ before, after, tr }) {
  return languages.filter(lang => before[lang] !== after[lang]).map(lang =>
    <div key={lang} lang={lang} className={styles.comparison}>
      <span>{names[lang]}</span>
      <div><small>{tr('Before', 'Avant')}</small><p>{before[lang]}</p></div>
      <div><small>{tr('After', 'Après')}</small><p>{after[lang]}</p></div>
    </div>);
}
