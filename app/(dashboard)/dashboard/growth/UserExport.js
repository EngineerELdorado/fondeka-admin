import { useState, useMemo, useRef, useCallback } from 'react';
import { buildUserExport, planChannels } from '@/lib/growth';
import { growth, useGrowth, useRead, ReadState, FilterSummary, Languages } from './shared';
import { CountryField } from './Audience';
import { DeliveryStatus } from './Readiness';
import s from './growth.module.css';

export function useExportPreview(payload) {
  const load = useCallback(
    async (signal) => {
      const result = await growth.previewUsers(payload, signal);
      if (
        ![result.matching, result.reachable, result.selected].every(Number.isFinite) ||
        !Array.isArray(result.columns) ||
        result.columns.length !== payload.fields.length ||
        result.columns.some((column, i) => column !== payload.fields[i]) ||
        !planChannels({ ...payload, mode: 'USER_CSV' }).every((c) => Number.isFinite(result.fields?.[c]))
      )
        throw Error();
      return result;
    },
    [payload]
  );
  return useRead(payload ? load : null);
}

export function ExportPreview({ preview }) {
  const { t, n, label } = useGrowth();
  if (!preview.data) return <ReadState query={preview} />;
  const { matching, reachable, selected, columns, fields } = preview.data;
  return (
    <section className={s.stack} aria-live="polite">
      <h3>{t('Contact preview', 'Aperçu des contacts')}</h3>
      <div className={s.stats}>
        {[
          [t('Match filters', 'Selon les filtres'), matching],
          [t('Reachable', 'Joignables'), reachable],
          [t('After limit', 'Après plafond'), selected]
        ].map(([name, value]) => (
          <div key={name}>
            <span>{name}</span>
            <strong>{n(value)}</strong>
          </div>
        ))}
      </div>
      <div className={s.tags}>
        {Object.entries(fields).map(([code, count]) => (
          <span key={code}>
            {label(code)} · {n(count)}
          </span>
        ))}
      </div>
      <small>
        {t(
          'An account may qualify for both email and phone. Ineligible fields stay blank. Counts can change before approval.',
          'Un compte peut être joignable par e-mail et téléphone. Les champs non autorisés restent vides. Les nombres peuvent évoluer avant validation.'
        )}
      </small>
      <p>
        {t('CSV headers', 'En-têtes CSV')} · {columns.map((code) => code.toLowerCase()).join(', ')}
      </p>
    </section>
  );
}

function ColumnPicker({ catalog, fields, change }) {
  const { t, label } = useGrowth();
  const [adding, setAdding] = useState('');
  function move(index, by) {
    const next = fields.slice();
    next.splice(index + by, 0, ...next.splice(index, 1));
    change(next);
  }
  return (
    <div className={s.stack}>
      <h3>{t('Columns in file order', 'Colonnes dans l’ordre du fichier')}</h3>
      <ol className={s.columns}>
        {fields.map((code, i) => (
          <li className={s.between} key={code}>
            <span>
              {i + 1}. {label(code)}
            </span>
            <div className={s.row}>
              {[-1, 1].map((by) => (
                <button
                  key={by}
                  type="button"
                  className="btn-neutral btn-sm"
                  aria-label={(by === -1 ? t('Move up', 'Monter') : t('Move down', 'Descendre')) + ' · ' + label(code)}
                  disabled={!fields[i + by]}
                  onClick={() => move(i, by)}
                >
                  {by === -1 ? '↑' : '↓'}
                </button>
              ))}
              <button
                type="button"
                className={s.link}
                aria-label={t('Remove', 'Retirer') + ' · ' + label(code)}
                onClick={() => change(fields.filter((item) => item !== code))}
              >
                {t('Remove', 'Retirer')}
              </button>
            </div>
          </li>
        ))}
      </ol>
      <div className={s.row}>
        <select
          className={s.inline}
          aria-label={t('Column', 'Colonne')}
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
        >
          <option value="">{t('Choose a column', 'Choisir une colonne')}</option>
          {catalog.exportFields
            .filter((field) => !fields.includes(field))
            .map((field) => (
              <option key={field} value={field}>
                {label(field)}
              </option>
            ))}
        </select>
        <button
          className="btn-neutral"
          type="button"
          disabled={!adding}
          onClick={() => {
            change([...fields, adding]);
            setAdding('');
          }}
        >
          {t('Add column', 'Ajouter la colonne')}
        </button>
      </div>
      <small>
        {t(
          'Include email or phone. For external sending, add the reference and unsubscribe link for each channel. Import phone numbers as text. Dates use UTC.',
          'Incluez l’e-mail ou le téléphone. Pour les envois externes, ajoutez la référence et le lien de désinscription de chaque canal. Importez les téléphones en texte. Les dates sont en UTC.'
        )}
      </small>
    </div>
  );
}

export function UserExport({ filter, query, apply, editFilter, catalog, readiness, intent, onCreated, back }) {
  const { t, label, locale } = useGrowth();
  const [draft, setDraft] = useState(() => ({
    name: '',
    fields: catalog.defaultExportFields.slice(),
    phoneChannel: catalog.phoneChannels?.includes('SMS') ? 'SMS' : catalog.phoneChannels?.[0] || 'SMS',
    maxPeople: 100,
    endAt: '',
    topic: catalog.topics[0],
    locale: catalog.locales.includes(locale) ? locale : catalog.locales[0]
  }));
  const [previewing, setPreviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locked = useRef(false);
  function change(patch) {
    setDraft((prev) => ({ ...prev, ...patch }));
    setPreviewing(false);
    setError('');
  }
  const input = useMemo(() => ({ ...draft, audience: { filter, topic: draft.topic, locale: draft.locale } }), [filter, draft]);
  const result = useMemo(() => {
    try {
      return { payload: buildUserExport(input, catalog, Date.now(), t) };
    } catch (err) {
      return { error: err.message };
    }
  }, [input, catalog, t]);
  const payload = previewing ? result.payload : null;
  const preview = useExportPreview(payload);
  function requestPreview(event) {
    event.preventDefault();
    setError('');
    if (previewing && payload) preview.retry();
    setPreviewing(true);
  }
  async function save() {
    if (locked.current || !preview.data || !payload) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      if (!(Date.parse(payload.endAt) > Date.now())) {
        setError(t('Choose a future expiry.', 'Choisissez une expiration future.'));
        return;
      }
      const run = await intent('user-export', payload, growth.createUserExport);
      onCreated(run.id);
    } catch (err) {
      setError(
        err.status === 409
          ? t(
              'Conflict. Check the campaign list before continuing.',
              'Conflit. Vérifiez la liste des campagnes avant de continuer.'
            )
          : t(
              'Could not confirm creation. Retry unchanged to reuse this request.',
              'Création non confirmée. Réessayez sans modification pour réutiliser cette demande.'
            )
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <form className={s.stack} onSubmit={requestPreview}>
      <fieldset className={s.stack} disabled={busy}>
        <section className={s.card}>
          <div className={s.between}>
            <h2>{t('Export users', 'Exporter les utilisateurs')}</h2>
            <button type="button" className="btn-neutral" onClick={back}>
              {t('Campaign list', 'Liste des campagnes')}
            </button>
          </div>
          <p>
            {t(
              'Preview counts only. A different super admin reviews the draft and downloads the contacts once. No messages are sent.',
              'L’aperçu affiche uniquement des nombres. Un autre super administrateur valide le brouillon et télécharge les contacts une seule fois. Aucun message envoyé.'
            )}
          </p>
          <label>
            {t('Export name', 'Nom de l’export')}
            <input required maxLength={120} value={draft.name} onChange={(e) => change({ name: e.target.value })} />
          </label>
          <div className={s.between}>
            <FilterSummary filter={filter} />
            <button type="button" className="btn-neutral btn-sm" onClick={editFilter}>
              {t('Edit filters', 'Modifier les filtres')}
            </button>
          </div>
          <div className={s.fields}>
            <CountryField {...{ filter, catalog, apply, editFilter }} report={query.data} writing />
            <label>
              {t('Topic', 'Thème')}
              <select required value={draft.topic} onChange={(e) => change({ topic: e.target.value })}>
                {catalog.topics.map((code) => (
                  <option key={code} value={code}>
                    {label(code)}
                  </option>
                ))}
              </select>
            </label>
            <Languages catalog={catalog} value={draft.locale} onChange={(value) => change({ locale: value })} />
          </div>
          <div className={s.fields}>
            <label>
              {t('Maximum accounts', 'Comptes maximum')}
              <input
                required
                type="number"
                min={1}
                max={50000}
                value={draft.maxPeople}
                onChange={(e) => change({ maxPeople: e.target.value })}
              />
            </label>
            <label>
              {t('Expires within 90 days · local time', 'Expiration sous 90 jours · heure locale')}
              <input type="datetime-local" required value={draft.endAt} onChange={(e) => change({ endAt: e.target.value })} />
            </label>
            {draft.fields.includes('PHONE') && (
              <label>
                {t('Phone permission', 'Consentement téléphone')}
                <select value={draft.phoneChannel} onChange={(e) => change({ phoneChannel: e.target.value })}>
                  {(catalog.phoneChannels || ['SMS', 'WHATSAPP']).map((code) => (
                    <option key={code} value={code}>
                      {label(code)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </section>
        <section className={s.card}>
          <ColumnPicker fields={draft.fields} catalog={catalog} change={(fields) => change({ fields })} />
          <div>
            <button className="btn-neutral" type="submit">
              {t('Preview export', 'Prévisualiser l’export')}
            </button>
          </div>
          {previewing && result.error && <p role="alert">{result.error}</p>}
          {payload && <ExportPreview preview={preview} />}
          <DeliveryStatus readiness={readiness} plan={payload ? { ...payload, mode: 'USER_CSV' } : null} />
          {error && <p role="alert">{error}</p>}
          {preview.data && (
            <div className={s.saveRow}>
              <p>
                {t(
                  'Saving creates a fixed draft for review. Downloads count towards contact limits.',
                  'Le brouillon enregistré est définitif. Les téléchargements sont comptés dans les limites de contact.'
                )}
              </p>
              <button className="btn-primary" type="button" onClick={save}>
                {busy ? t('Saving…', 'Enregistrement…') : t('Save export draft', 'Enregistrer le brouillon d’export')}
              </button>
            </div>
          )}
        </section>
      </fieldset>
    </form>
  );
}
