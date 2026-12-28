import { useState } from 'react';
import { buildFilter, buildSearch, reportEvents, withoutCriterion, hasValue } from '@/lib/growth';
import { Dialog, ActionField, useGrowth, FilterSummary } from './shared';
import { GrowthInfo } from './GrowthInfo';
import s from './growth.module.css';

function localInput(value) {
  if (!value || !value.endsWith('Z')) return value || '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function Filters({ filter, catalog, markets = [], apply, close, search = false, example }) {
  const { t, label, locale } = useGrowth();
  const [values, set] = useState({ ...filter, countries: filter.countries?.join(', ') || '' });
  const active = Object.fromEntries(
    Object.entries(values).filter(([key, value]) =>
      key === 'activity' ? Object.values(value).some(hasValue) : hasValue(value)
    )
  );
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
            <div className={s.filterOption} key={code}>
              <label>
                <input
                  type="checkbox"
                  checked={items.includes(code)}
                  onChange={(event) => change(key, event.target.checked ? [...items, code] : items.filter((v) => v !== code))}
                />
                {label(code)}
              </label>
              {['signals', 'anySignals', 'excludeSignals', 'stages'].includes(key) && (
                <GrowthInfo term={code} label={label(code)} />
              )}
            </div>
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
        <summary>
          {title}
          {keys.some((key) => hasValue(values[key])) && (
            <span className={s.tally}>{keys.filter((key) => hasValue(values[key])).length}</span>
          )}
        </summary>
        {hint && <small>{hint}</small>}
        <div className={s.fields}>{fields(keys)}</div>
      </details>
    );
  }
  const countryNames = new Intl.DisplayNames([locale], { type: 'region' });
  const moreKeys = [
    'owns',
    'excludes',
    'permissionChannels',
    'locales',
    'platforms',
    'contactedBy',
    'excludeContactedBy',
    'anySignals',
    'excludeSignals',
    'event',
    'excludeEvent',
    'product'
  ];
  const moreCount = moreKeys.filter((key) => hasValue(values[key])).length;
  const codes = [
    ...new Set([...(catalog.markets || []), ...markets.map((row) => row.country)].filter((code) => /^[A-Z]{2}$/.test(code)))
  ].slice(0, 8);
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
        {!search && <small>{t('Time basis · Transaction creation time', 'Base temporelle · Création des transactions')}</small>}
        {example && (
          <div className={s.between}>
            <h3>{example}</h3>
            <small>{t('Applying replaces the current filters.', 'Les filtres actuels seront remplacés.')}</small>
          </div>
        )}
        {!search && Object.keys(active).length > 0 && (
          <FilterSummary
            filter={active}
            remove={(key) => {
              set(withoutCriterion(values, key));
              setError('');
            }}
          />
        )}
        {search && fields(['search'])}
        {supports('countries') && (
          <div className={s.countries}>
            <div className={s.between}>
              <b>{label('countries')}</b>
              <small>{!selected.length && t('All countries', 'Tous les pays')}</small>
            </div>
            {codes.length > 0 && (
              <div className={s.tags}>
                {codes.map((code) => {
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
                      {countryNames.of(code)} · {code}
                    </button>
                  );
                })}
              </div>
            )}
            <details open={!codes.length || filter.countries?.some((code) => !codes.includes(code))}>
              <summary>{t('Enter country codes', 'Saisir les codes pays')}</summary>
              <label>
                {t('Separate codes with commas', 'Séparez les codes par des virgules')}
                <input
                  value={values.countries || ''}
                  placeholder="CD, KE"
                  onChange={(e) => change('countries', e.target.value.toUpperCase())}
                />
              </label>
            </details>
          </div>
        )}
        <div className={s.filterGrid}>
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
                  <summary>
                    {t('Activity in a period', 'Activité sur une période')}
                    {active.activity && <span className={s.tally}>{Object.values(activity).filter(hasValue).length}</span>}
                  </summary>
                  <small>
                    {t(
                      'Rolling days or dates. Leave both blank for lifetime. Add a count.',
                      'Jours glissants ou dates. Laissez vide pour tout l’historique. Ajoutez un seuil.'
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
              {section(
                t('Verified contacts and permissions', 'Contacts vérifiés et consentements'),
                ['emailVerified', 'phoneVerified', 'permissionTopic'],
                t(
                  'Verification and consent are separate. Channel, language and topic must match one permission.',
                  'Vérification et consentement sont distincts. Canal, langue et thème doivent correspondre à un même consentement.'
                )
              )}
              {moreKeys.some(supports) && (
                <details className={s.moreFilters} open={moreKeys.some((key) => hasValue(filter[key]))}>
                  <summary>
                    {t('More filters', 'Plus de filtres')}
                    {moreCount > 0 && <span className={s.tally}>{moreCount}</span>}
                  </summary>
                  <div className={s.filterGrid}>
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
                  </div>
                </details>
              )}
            </>
          )}
        </div>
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
