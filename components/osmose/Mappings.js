'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useLocale } from '@/contexts/LocaleContext';
import { osmoseMapping, osmoseError } from '@/lib/osmose';
import { useOsmoseMounted } from './Common';
import styles from './Osmose.module.css';

const empty = () => ({ kind: 'OFFER', localCode: '', providerIds: '', active: false, freeChoice: false });
export default function Mappings({ market, active }) {
  const { locale } = useLocale(), fr = String(locale).startsWith('fr'), t = (en, french) => fr ? french : en;
  const [rows, setRows] = useState(null), [error, setError] = useState(''), [info, setInfo] = useState(''), [busy, setBusy] = useState(false), [editing, setEditing] = useState(false), [identity, setIdentity] = useState(false), [draft, setDraft] = useState(empty), [search, setSearch] = useState(''), [reload, setReload] = useState(false), [denied, setDenied] = useState(false);
  const mounted = useOsmoseMounted(), lock = useRef(false);
  const read = async () => {
    const values = await api.osmose.mappings(market);
    if (!Array.isArray(values)) throw new Error(t('Unsupported catalogue translations response.', 'Réponse de correspondances incompatible.'));
    values.forEach(osmoseMapping);
    if (mounted.current) { setRows(values); setReload(false); }
  };
  const load = async () => {
    if (lock.current || denied || !active) return; lock.current = true; setBusy(true); setError('');
    try { await read(); } catch (err) { if (mounted.current) { setError(osmoseError(err)); setReload(true); if (err.status === 403) setDenied(true); } }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  useEffect(() => { if (active && rows === null && !reload) void load(); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit = row => {
    setDraft(row ? { ...row, providerIds: row.providerProductIds.join('\n'), freeChoice: false } : empty());
    setIdentity(Boolean(row)); setEditing(true); setError(''); setInfo('');
  };
  const save = async event => {
    event.preventDefault(); if (lock.current || denied || reload || !active) return;
    let body;
    try {
      body = osmoseMapping({ kind: draft.kind, localCode: draft.localCode, providerProductIds: draft.providerIds.split(/[\n,]/).map(s => s.trim()).filter(Boolean), active: draft.active });
      if (body.kind === 'OPTION' && !body.providerProductIds.length && !draft.freeChoice) throw new Error(t('Confirm that this is an explicit zero-price no-option catalogue choice.', 'Confirmez qu’il s’agit d’un choix explicite sans option, à prix nul dans le catalogue.'));
    } catch (err) { setError(osmoseError(err)); return; }
    lock.current = true; setBusy(true); setError(''); setInfo('');
    try {
      const saved = osmoseMapping(await api.osmose.saveMapping(market, body));
      if (saved.kind !== body.kind || saved.localCode !== body.localCode || JSON.stringify(saved.providerProductIds) !== JSON.stringify(body.providerProductIds) || saved.active !== body.active) throw new Error(t('The returned translation does not match this save. Reload before retrying.', 'La correspondance retournée ne correspond pas à cet enregistrement. Actualisez avant de réessayer.'));
      if (mounted.current) { setEditing(false); setDraft(empty()); setInfo(t('Translation saved.', 'Correspondance enregistrée.')); }
      await read();
    } catch (err) { if (mounted.current) { setError(osmoseError(err)); if (!err.status || err.status >= 500 || err.status === 409) setReload(true); if (err.status === 403) setDenied(true); } }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  const visible = rows?.filter(row => `${row.kind} ${row.localCode} ${row.providerProductIds.join(' ')}`.toLowerCase().includes(search.toLowerCase()));
  const frozen = busy || denied || !active;
  return <section id={`${market}-mappings`} className={`${styles.panel} ${styles.section} ${styles.stack}`}>
    <div className={styles.heading}><h2>{t('Catalogue translations', 'Correspondances du catalogue')} · {market}</h2><div className={styles.actions}><button type="button" className="btn-neutral" disabled={frozen} onClick={load}>{t('Refresh translations', 'Actualiser les correspondances')}</button><button type="button" className="btn-neutral" disabled={frozen || rows === null || editing} onClick={() => edit(null)}>{t('Add translation', 'Ajouter une correspondance')}</button></div></div>
    {error && <div className={styles.error} role="alert">{error}</div>}{info && <div className={styles.success} role="status">{info}</div>}
    {reload && <p className={styles.notice}>{t('Refresh translations before another save. Your unsaved editor is retained.', 'Actualisez les correspondances avant un nouvel enregistrement. Le brouillon est conservé.')}</p>}
    {rows === null ? <p role="status">{busy ? t('Loading translations…', 'Chargement des correspondances…') : t('Translations have not been loaded.', 'Les correspondances ne sont pas chargées.')}</p> : <>
      <details className="filter-section"><summary>{t('Filters', 'Filtres')}</summary><div className="filter-section__body"><label className={styles.field}>{t('Find a local code or provider ID', 'Rechercher un code local ou identifiant prestataire')}<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label></div></details>
      {visible.length ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t('Kind', 'Type')}</th><th>{t('Existing local code', 'Code local existant')}</th><th>{t('Provider product IDs', 'Identifiants produits prestataire')}</th><th>{t('Status', 'État')}</th><th>{t('Action', 'Action')}</th></tr></thead><tbody>{visible.map(row => <tr key={`${row.kind}:${row.localCode}`}><td>{row.kind === 'OFFER' ? t('Offer', 'Offre') : 'Option'}</td><td><code>{row.localCode}</code></td><td>{row.providerProductIds.length ? row.providerProductIds.map(id => <div key={id}><code>{id}</code></div>) : t('Explicit no option · []', 'Sans option explicite · []')}</td><td>{row.active ? t('Active', 'Active') : t('Inactive', 'Inactive')}</td><td><button type="button" className="btn-neutral" disabled={frozen || editing} onClick={() => edit(row)}>{t('Edit', 'Modifier')}</button></td></tr>)}</tbody></table></div> : <p className={styles.muted}>{rows.length ? t('No matching translations.', 'Aucune correspondance trouvée.') : t('No translations configured for this market. Missing mappings retain manual handling.', 'Aucune correspondance pour ce marché. Les choix sans correspondance restent manuels.')}</p>}
    </>}
    <details className={styles.help}><summary>{t('Mapping rules', 'Règles de correspondance')}</summary><p>{t('Connect existing local codes to provider products. Prices and market activation remain separate.', 'Reliez les codes locaux existants aux produits prestataire. Prix et activation du marché restent séparés.')}</p></details>
    {editing && <form onSubmit={save} className={`${styles.editor} ${styles.stack}`}><h3>{identity ? t('Edit translation', 'Modifier la correspondance') : t('New translation', 'Nouvelle correspondance')} · {market}</h3><fieldset disabled={frozen} className={styles.grid}>
      <label className={styles.field}>{t('Kind', 'Type')}<select aria-label="Mapping kind" disabled={identity} value={draft.kind} onChange={event => setDraft(previous => ({ ...previous, kind: event.target.value, freeChoice: false }))}><option value="OFFER">{t('Offer', 'Offre')}</option><option value="OPTION">Option</option></select></label>
      <label className={styles.field}>{t('Existing local code', 'Code local existant')}<input aria-label="Local code" value={draft.localCode} readOnly={identity} maxLength={255} onChange={event => setDraft(previous => ({ ...previous, localCode: event.target.value }))} /><small>{t('Preserve the full code, including prefixes and |.', 'Conservez le code complet, y compris les préfixes et |.')}</small></label>
      <label className={styles.field}>{t('Provider product IDs', 'Identifiants produits prestataire')}<textarea aria-label="Provider product IDs" rows={3} value={draft.providerIds} onChange={event => setDraft(previous => ({ ...previous, providerIds: event.target.value, freeChoice: false }))} /><small>{t('One ID for an offer. Zero to ten for an option. Separate IDs with newlines.', 'Un identifiant par offre. Zéro à dix par option. Séparez-les par des retours à la ligne.')}</small></label>
      <label className={styles.check}><input type="checkbox" aria-label="Mapping active" checked={draft.active} onChange={event => setDraft(previous => ({ ...previous, active: event.target.checked }))} />{t('Translation active', 'Correspondance active')}</label>
      {draft.kind === 'OPTION' && !draft.providerIds.trim() && <label className={styles.check}><input type="checkbox" aria-label="Confirmed zero-price no-option choice" checked={draft.freeChoice} onChange={event => setDraft(previous => ({ ...previous, freeChoice: event.target.checked }))} />{t('I verified this explicit no-option choice has catalogue price 0. An absent mapping is not a free option.', 'J’ai vérifié que ce choix explicite sans option a un prix catalogue de 0. Une correspondance absente n’est pas une option gratuite.')}</label>}
    </fieldset><div className={styles.actions}><button type="button" className="btn-neutral" disabled={frozen} onClick={() => { setEditing(false); setDraft(empty()); }}>{t('Cancel editing', 'Annuler la modification')}</button><button type="submit" className="btn-primary" disabled={frozen || reload}>{busy ? t('Saving…', 'Enregistrement…') : t('Save translation', 'Enregistrer la correspondance')}</button></div></form>}
  </section>;
}
