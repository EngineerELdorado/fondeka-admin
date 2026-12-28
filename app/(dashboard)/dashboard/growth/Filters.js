import { useState } from 'react';
import { buildFilter, buildSearch, reportEvents } from '@/lib/growth';
import { Dialog, ActionField, useGrowth } from './shared';
import s from './growth.module.css';

function localInput(value) {
  if (!value || !value.endsWith('Z')) return value || '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function Filters({ filter, catalog, markets = [], apply, close, search = false }) {
  const { t, label } = useGrowth();
  const [values, set] = useState({ ...filter, countries: filter.countries?.join(', ') || '' });
  const [error, setError] = useState('');
  const supports = (key) => (search ? catalog.campaignFilters : catalog.filters)?.includes(key) ?? true;
  const activity = values.activity || {};
  const inActivity = (key) => catalog.activityFilters?.includes(key);
  function change(key, value, window = false) {
    set((prev) => (window ? { ...prev, activity: { ...prev.activity, [key]: value } } : { ...prev, [key]: value }));
    setError('');
  }
  function group(key, options, help) {
    if (!supports(key) || !options?.length) return null;
    const items = values[key] || [];
    return (
      <details key={key}>
        <summary>
          {label(key)} · {items.length || t('Any', 'Tous')}
        </summary>
        {help && <small>{help}</small>}
        <div className={s.checks}>
          {options.map((code) => (
            <label key={code}>
              <input
                type="checkbox"
                checked={items.includes(code)}
                onChange={(event) => change(key, event.target.checked ? [...items, code] : items.filter((v) => v !== code))}
              />
              {label(code)}
            </label>
          ))}
        </div>
      </details>
    );
  }
  function fields(keys, nested = false) {
    const data = nested ? activity : values;
    return keys.filter(nested ? inActivity : supports).map((key) => {
      const value = data[key] ?? '';
      const update = (v) => change(key, v, nested);
      if (
        ['used', 'neverUsed', 'lastSuccess', 'lastFailure', 'usedAny', 'usedNone', 'usedAll', 'actions', 'goals'].includes(key)
      ) {
        return (
          <ActionField
            key={key}
            portal={false}
            label={label(key)}
            options={catalog.actions}
            multiple={['usedAny', 'usedAll', 'usedNone', 'actions', 'goals'].includes(key)}
            value={value}
            onChange={update}
          />
        );
      }
      let control;
      if (['emailVerified', 'phoneVerified', 'recurring'].includes(key)) {
        control = (
          <select value={String(value)} onChange={(e) => update(e.target.value === '' ? '' : e.target.value === 'true')}>
            <option value="">{t('Either', 'Indifférent')}</option>
            <option value="true">{t('Yes', 'Oui')}</option>
            <option value="false">{t('No', 'Non')}</option>
          </select>
        );
      } else if (['event', 'excludeEvent', 'permissionTopic'].includes(key)) {
        control = (
          <select value={value} onChange={(e) => update(e.target.value)}>
            <option value="">{t('Any', 'Tous')}</option>
            {(key === 'permissionTopic' ? catalog.topics : reportEvents(catalog)).map((code) => (
              <option key={code} value={code}>
                {label(code)}
              </option>
            ))}
          </select>
        );
      } else if (['registeredFrom', 'registeredBefore', 'createdFrom', 'createdBefore', 'from', 'before'].includes(key)) {
        control = <input type="datetime-local" value={localInput(value)} onChange={(e) => update(e.target.value)} />;
      } else if (['contactedBy', 'excludeContactedBy'].includes(key)) {
        control = (
          <textarea
            rows={2}
            placeholder={t('Campaign IDs (UUIDs)', 'Identifiants de campagne (UUID)')}
            value={Array.isArray(value) ? value.join(', ') : value}
            onChange={(e) => update(e.target.value)}
          />
        );
      } else if (key === 'search' || key === 'product') {
        control = (
          <input
            value={value}
            maxLength={key === 'search' ? 120 : 60}
            onChange={(e) => update(key === 'search' ? e.target.value : e.target.value.toUpperCase())}
          />
        );
      } else {
        control = (
          <input
            type="number"
            step={1}
            min={['authorId', 'days'].includes(key) ? 1 : 0}
            max={key === 'days' ? 3650 : key === 'authorId' ? Number.MAX_SAFE_INTEGER : 1000000}
            value={value}
            onChange={(e) => update(e.target.value)}
          />
        );
      }
      return (
        <label key={key}>
          {label(key)}
          {control}
        </label>
      );
    });
  }
  function section(title, keys, hint) {
    if (!keys.some(supports)) return null;
    return (
      <details>
        <summary>{title}</summary>
        {hint && <small>{hint}</small>}
        <div className={s.fields}>{fields(keys)}</div>
      </details>
    );
  }
  const codes = [
    ...new Set([...(catalog.markets || []), ...markets.map((row) => row.country)].filter((code) => /^[A-Z]{2}$/.test(code)))
  ].sort();
  const selected = values.countries?.split(/[,\s]+/).filter(Boolean) || [];
  const dateHelp = t(
    'Local time. The start is included and the end is excluded.',
    'Heure locale. Le début est inclus et la fin est exclue.'
  );
  function submit(e) {
    e.preventDefault();
    try {
      apply((search ? buildSearch : buildFilter)(values, catalog, t));
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <Dialog
      heading={search ? t('Campaign filters', 'Filtres de campagne') : t('Audience filters', 'Filtres de l’audience')}
      close={close}
    >
      <form className={s.stack} onSubmit={submit}>
        {search && fields(['search'])}
        {supports('countries') && (
          <div>
            <label>
              {label('countries')}
              <input
                value={values.countries || ''}
                placeholder="CD, KE"
                onChange={(e) => change('countries', e.target.value.toUpperCase())}
              />
            </label>
            <small>
              {t(
                'Comma-separated codes. Leave blank for all countries.',
                'Codes séparés par des virgules. Laissez vide pour tous les pays.'
              )}
            </small>
            <div className={s.tags}>
              {codes.slice(0, 12).map((code) => {
                const checked = selected.includes(code);
                return (
                  <button
                    type="button"
                    key={code}
                    aria-pressed={checked}
                    onClick={() =>
                      change('countries', (checked ? selected.filter((v) => v !== code) : [...selected, code]).join(', '))
                    }
                  >
                    {code}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {search ? (
          <>
            {group('states', catalog.campaignStates)}
            {group('modes', catalog.modes)}
            {group('channels', catalog.channels)}
            {group('topics', catalog.topics)}
            {group('locales', catalog.locales)}
            <div className={s.fields}>{fields(['goals', 'authorId', 'recurring'])}</div>
            {section(t('Creation date', 'Date de création'), ['createdFrom', 'createdBefore'], dateHelp)}
          </>
        ) : (
          <>
            {group(
              'stages',
              catalog.stages,
              t(
                'Match any selected stage. Day ranges refer to the last success.',
                'Une étape suffit. Les jours sont comptés depuis la dernière réussite.'
              )
            )}
            {group(
              'signals',
              catalog.signals,
              t('Every selected signal must match.', 'Tous les signaux doivent correspondre.')
            )}
            {section(
              t('Signup and lifetime activity', 'Inscription et activité totale'),
              [
                'registeredFrom',
                'registeredBefore',
                'minAgeDays',
                'maxAgeDays',
                'minSuccesses',
                'maxSuccesses',
                'minDaysSinceSuccess',
                'maxDaysSinceSuccess'
              ],
              dateHelp
            )}
            {supports('activity') && catalog.activityFilters?.length > 0 && (
              <details>
                <summary>{t('Activity in a period', 'Activité sur une période')}</summary>
                <small>
                  {t(
                    'Choose rolling days, fixed dates or leave both blank for lifetime. Add at least one count. Active days use UTC. This changes the audience only.',
                    'Choisissez des jours glissants, des dates fixes ou laissez les deux vides pour tout l’historique. Ajoutez au moins un seuil. Les jours actifs sont en UTC. Seule l’audience change.'
                  )}{' '}
                  {dateHelp}
                </small>
                <div className={s.fields}>{fields(['days', 'from', 'before'], true)}</div>
                {fields(['actions'], true)}
                <div className={s.fields}>
                  {fields(
                    ['minSuccesses', 'maxSuccesses', 'minFailures', 'maxFailures', 'minActiveDays', 'maxActiveDays'],
                    true
                  )}
                </div>
                <button type="button" className={s.link} onClick={() => change('activity', {})}>
                  {t('Clear activity', 'Effacer l’activité')}
                </button>
              </details>
            )}
            {section(
              t('Product use', 'Utilisation des produits'),
              ['used', 'neverUsed', 'lastSuccess', 'lastFailure', 'usedAny', 'usedAll', 'usedNone'],
              t('A failure can precede a later success.', 'Une réussite peut suivre le dernier échec.')
            )}
            {group(
              'owns',
              catalog.ownership,
              t('Must own all selected products.', 'Doit posséder tous les produits sélectionnés.')
            )}
            {group(
              'excludes',
              catalog.ownership,
              t('Must own none of these products.', 'Ne doit posséder aucun de ces produits.')
            )}
            {section(
              t('Verified contacts and permissions', 'Contacts vérifiés et consentements'),
              ['emailVerified', 'phoneVerified', 'permissionTopic'],
              t(
                'Verification and consent are separate. Channel, language and topic must match one permission.',
                'Vérification et consentement sont distincts. Canal, langue et thème doivent correspondre à un même consentement.'
              )
            )}
            {group('permissionChannels', catalog.channels)}
            {group('locales', catalog.locales)}
            {group('platforms', catalog.platforms)}
            {section(
              t('Previous campaigns', 'Campagnes précédentes'),
              ['contactedBy', 'excludeContactedBy'],
              t(
                'Up to 100 campaign IDs per list, separated by commas. Only attempts or exports count.',
                'Jusqu’à 100 identifiants par liste séparés par des virgules. Seuls les tentatives et les exports comptent.'
              )
            )}
            {group('anySignals', catalog.signals)}
            {group('excludeSignals', catalog.signals)}
            {section(t('Trusted events', 'Événements vérifiés'), ['event', 'excludeEvent', 'product'])}
          </>
        )}
        <div className={s.filterActions}>
          {error && <p role="alert">{error}</p>}
          <div className={s.between}>
            <button
              className="btn-neutral"
              type="button"
              onClick={() => {
                set({});
                setError('');
              }}
            >
              {t('Reset', 'Réinitialiser')}
            </button>
            <button className="btn-primary" type="submit">
              {t('Apply filters', 'Appliquer les filtres')}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
