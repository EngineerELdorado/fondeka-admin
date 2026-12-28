import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CatalogSelect } from '@/components/CatalogSelect';
import { channels, buildPlan, modeOptions, draftBlocker, messageLimit, externalChannels } from '@/lib/growth';
import { growth, useGrowth, useRead, ReadState, Table, FilterSummary, ActionField, Languages } from './shared';
import s from './growth.module.css';

import { ChannelStatus } from './Readiness';

export function useReach(selected, audience) {
  const load = useCallback(
    (signal) =>
      Promise.all(
        selected.map(async (channel) => {
          try {
            return { channel, ...(await growth.preview(channel, audience, signal)) };
          } catch {
            return { channel, failed: true };
          }
        })
      ),
    [selected, audience]
  );
  const result = useRead(selected.length && audience?.topic ? load : null);
  return {
    ...result,
    ready:
      !!selected.length &&
      result.data?.length === selected.length &&
      result.data.every((r) => !r.failed && [r.matching, r.consented, r.reachable].every(Number.isFinite))
  };
}

export function Reach({ selected, result, readiness, external }) {
  const { t, label, n } = useGrowth();
  if (!selected.length)
    return (
      <p>
        {t(
          'Select one or more channels to see who could receive your message.',
          'Sélectionnez un ou plusieurs canaux pour voir qui pourrait recevoir votre message.'
        )}
      </p>
    );
  const title = t('Channel preview', 'Aperçu par canal');
  return (
    <div className={s.stack} aria-live="polite">
      <Table
        caption={title}
        headers={[
          t('Channel', 'Canal'),
          t('Match filters', 'Selon les filtres'),
          t('Opted in', 'Ont donné leur accord'),
          t('Reachable', 'Joignables'),
          external ? t('Contact exports', 'Exports de contacts') : t('Sending', 'Envoi')
        ]}
        rows={selected.map((code) => {
          const item = result.data?.find((row) => row.channel === code);
          return [
            label(code),
            ...[item?.matching, item?.consented, item?.reachable].map((value) => (!item ? '…' : n(value))),
            <ChannelStatus key={code} channel={code} data={readiness?.data} external={external} />
          ];
        })}
      />
      {result.data && !result.ready && (
        <div role="alert" className={s.row}>
          {t('Preview incomplete.', 'Aperçu incomplet.')}
          <button className="btn-neutral btn-sm" type="button" onClick={result.retry}>
            {t('Retry preview', 'Réessayer')}
          </button>
        </div>
      )}
      <small>
        {t(
          'Reachable accounts gave permission and passed safety and frequency checks. The same account can appear on several channels. Sending can still be off.',
          'Les comptes joignables ont donné leur accord et passé les contrôles de sécurité et de fréquence. Un compte peut figurer sur plusieurs canaux. L’envoi peut rester désactivé.'
        )}
      </small>
    </div>
  );
}

export function Message({ channel, copy, locale, catalog }) {
  const { t, label } = useGrowth();
  const stop = locale === 'fr' ? 'Se désabonner' : 'Unsubscribe';
  const short = ['SMS', 'WHATSAPP'].includes(channel);
  return (
    <div className={s.message}>
      <small>
        {label(channel)} · {copy.route} {catalog?.routes?.[copy.route] && ' · ' + catalog.routes[copy.route]}
      </small>
      {!short && <strong>{copy.subject}</strong>}
      <div>
        {short ? 'Fondeka – ' : ''}
        {copy.body}
        {channel === 'WHATSAPP' ? '\n{{1}}\n' + stop + ' {{2}}.' : channel === 'SMS' ? ' [URL] ' + stop + ' [URL]' : ''}
      </div>
      {short && (
        <small>
          {t('Internal subject', 'Objet interne')} · {copy.subject}
        </small>
      )}
      {copy.template && <small>{copy.template} · MARKETING</small>}
    </div>
  );
}

function CopyFields({ channel, copy, change, catalog, locale, topic }) {
  const { t, label } = useGrowth();
  return (
    <div className={s.copy}>
      <h3>{label(channel)}</h3>
      {channel === 'WHATSAPP' && !!catalog.whatsappTemplates?.length && (
        <label>
          {t('Submitted WhatsApp templates', 'Modèles WhatsApp soumis')}
          <select
            value=""
            onChange={(event) => {
              const match = catalog.whatsappTemplates.find(
                (entry) => entry.locale === locale && entry.topic === topic && entry.copy.template === event.target.value
              );
              if (match) change({ ...match.copy });
            }}
          >
            <option value="">
              {t('Load a template for this language and topic', 'Charger un modèle pour cette langue et ce thème')}
            </option>
            {catalog.whatsappTemplates
              .filter((entry) => entry.locale === locale && entry.topic === topic)
              .map(({ copy }) => (
                <option value={copy.template} key={copy.template}>
                  {copy.subject} · {copy.template}
                </option>
              ))}
          </select>
          <small>
            {t(
              'Loading replaces this message. Check approval in the selected language before launch.',
              'Le modèle remplace ce message. Vérifiez son approbation dans la langue choisie avant le lancement.'
            )}
          </small>
        </label>
      )}
      <div className={s.fields}>
        <label>
          {['SMS', 'WHATSAPP'].includes(channel) ? t('Internal subject', 'Objet interne') : t('Subject', 'Objet')}
          <input required maxLength={150} value={copy.subject || ''} onChange={(e) => change({ subject: e.target.value })} />
        </label>
        <label>
          {t('Approved destination', 'Destination approuvée')}
          <select
            required
            disabled={!Object.keys(catalog.routes || {}).length}
            value={Object.hasOwn(catalog.routes || {}, copy.route) ? copy.route : ''}
            onChange={(e) => change({ route: e.target.value })}
          >
            <option value="">
              {Object.keys(catalog.routes || {}).length
                ? t('Where should the link open?', 'Où ouvrir le lien ?')
                : t('No destinations configured', 'Aucune destination configurée')}
            </option>
            {Object.keys(catalog.routes || {}).map((key) => (
              <option key={key} value={key}>
                {label(key)}
              </option>
            ))}
          </select>
        </label>
        {channel === 'WHATSAPP' && (
          <label>
            {t('Template name', 'Nom du modèle')}
            <input
              required
              placeholder="fondeka_growth_"
              maxLength={105}
              value={copy.template || ''}
              onChange={(e) => change({ template: e.target.value })}
            />
          </label>
        )}
      </div>
      <label>
        {t('Message', 'Message')} · {locale.toUpperCase()} · {copy.body?.length || 0}/{messageLimit(channel)}
        <textarea
          required
          rows={3}
          maxLength={messageLimit(channel)}
          value={copy.body || ''}
          onChange={(e) => change({ body: e.target.value })}
        />
      </label>
      {copy.body && copy.route && <Message {...{ channel, locale, catalog, copy }} />}
    </div>
  );
}

const empty = {
  name: '',
  messages: {},
  mode: 'INTERNAL',
  goal: '',
  recurring: false,
  maxPeople: 100,
  controlPercent: 20,
  windowDays: 14,
  endAt: ''
};

export function CountryField({ filter, catalog, report, apply, editFilter, writing }) {
  const { t, locale } = useGrowth();
  // Keep the other choices when a narrowed report returns only selected markets.
  const [known, setKnown] = useState([]);
  useEffect(() => {
    if (report) setKnown((previous) => [...new Set([...previous, ...report.markets.map((row) => row.country)])]);
  }, [report]);
  const codes = [...new Set([...(filter.countries || []), ...catalog.markets, ...known])].filter((code) =>
    /^[A-Z]{2}$/.test(code)
  );
  const names = new Intl.DisplayNames([locale], { type: 'region' });
  const title = t('Countries', 'Pays');
  return (
    <div className={s.field}>
      <span>
        {title}
        {writing && t(' (required)', ' (obligatoire)')}
      </span>
      {codes.length ? (
        <CatalogSelect
          kind="country"
          aria-label={title}
          multiple
          value={filter.countries || []}
          onChange={(event) => {
            const countries = Array.from(event.target.selectedOptions, (option) => option.value).filter(Boolean);
            const next = { ...filter, countries };
            if (!countries.length) delete next.countries;
            apply(next);
          }}
        >
          <option value="">{t('Choose countries', 'Choisir les pays')}</option>
          {codes.map((code) => (
            <option key={code} value={code}>
              {names.of(code)}
            </option>
          ))}
        </CatalogSelect>
      ) : (
        <button type="button" className="btn-neutral" onClick={editFilter}>
          {t('Enter country codes', 'Saisir les codes pays')}
        </button>
      )}
    </div>
  );
}

function saveGuidance(t, blocker) {
  const reasons = {
    loading: t('Refreshing campaign settings…', 'Actualisation des réglages…'),
    unavailable: t(
      'Campaign settings could not load. Retry to finish your draft.',
      'Impossible de charger les réglages. Réessayez pour terminer votre brouillon.'
    ),
    settings: t(
      'Channel, topic or goal settings are missing. Refresh the settings or contact an administrator.',
      'Il manque des canaux, des thèmes ou des objectifs. Actualisez les réglages ou contactez un administrateur.'
    ),
    country: t(
      'Choose at least one country in Audience to save your draft.',
      'Choisissez au moins un pays dans Audience pour enregistrer le brouillon.'
    ),
    channel: t('Select a channel to write its message.', 'Sélectionnez un canal pour rédiger son message.'),
    options: t(
      'The available options changed. Check the topic, language, channels and delivery type.',
      'Les options ont changé. Vérifiez le thème, la langue, les canaux et le mode de diffusion.'
    ),
    csv: t(
      'For CSV choose only Email, SMS or WhatsApp, or switch to Fondeka delivery.',
      'Pour un CSV, choisissez uniquement e-mail, SMS ou WhatsApp, ou utilisez la diffusion Fondeka.'
    ),
    destination: t(
      'An administrator must configure an approved destination before you can save.',
      'Un administrateur doit configurer une destination approuvée avant l’enregistrement.'
    ),
    failed: t(
      'Reach could not be calculated for every channel. Retry the preview.',
      'La portée de certains canaux est indisponible. Relancez l’aperçu.'
    ),
    preview: t('Checking reach for your selected channels…', 'Vérification de la portée des canaux choisis…')
  };
  return (
    reasons[blocker] ||
    t(
      'You can’t edit a saved draft. A different super admin must approve delivery or export.',
      'Une fois enregistré, le brouillon ne peut plus être modifié. Un autre super administrateur doit valider l’envoi ou l’export.'
    )
  );
}

const emptyCatalog = { topics: [], actions: [], channels: [], markets: [], routes: {} };

export function Audience({ filter, query, settings, editFilter, apply, onCreated, intent, back, startWriting, readiness }) {
  const { t, n, locale: ui, label } = useGrowth();
  const catalog = settings.data || emptyCatalog;
  const refreshing = !settings.data && !settings.error;
  const [locale, setLocale] = useState(ui === 'fr' ? 'fr' : 'en');
  const [chosenTopic, setTopic] = useState('');
  const topic = chosenTopic || catalog.topics[0] || '';
  const [selected, setSelected] = useState([]);
  const [writing, setWriting] = useState(startWriting);
  const [draft, setDraft] = useState(empty);
  const copies = useRef({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const nameInput = useRef();
  const audienceSection = useRef();
  const audience = useMemo(() => ({ filter, topic, locale }), [filter, topic, locale]);
  const reach = useReach(selected, settings.data ? audience : null);
  const external = draft.mode === 'CSV';
  const unavailable = (filter.countries || []).filter(
    (code) => readiness?.data?.markets && !readiness.data.markets.includes(code)
  );
  const change = (patch) => {
    setDraft((previous) => ({ ...previous, ...patch }));
    setError('');
  };
  const blocker = settings.error
    ? 'unavailable'
    : draftBlocker({ audience, selected, catalog, reach, mode: draft.mode, refreshing });
  const missingRoutes = settings.data && !Object.keys(catalog.routes || {}).length;
  useEffect(() => {
    if (writing) nameInput.current?.focus();
  }, [writing]);
  async function save(e) {
    e.preventDefault();
    if (lock.current || blocker || !writing) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const plan = buildPlan(draft, audience, selected, catalog, Date.now(), t);
      const run = await intent('create', plan, growth.create);
      onCreated(run.id);
    } catch (err) {
      setError(
        err.status === 409
          ? t(
              'Draft conflict. Check the campaign list before continuing.',
              'Conflit de brouillon. Vérifiez la liste des campagnes.'
            )
          : err.status >= 500 || err instanceof TypeError
            ? t(
                'Creation unconfirmed. Retry without editing to reuse the same request.',
                'Création non confirmée. Réessayez sans modifier la demande.'
              )
            : err.message
      );
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <div className={s.stack}>
      <section className={s.card}>
        <div className={s.between}>
          <div>
            <h2>{writing ? t('Campaign draft', 'Brouillon de campagne') : t('Audience preview', 'Aperçu de l’audience')}</h2>
            <p>
              {t('Nothing is sent while you write or save a draft.', 'Aucun envoi pendant la rédaction ou l’enregistrement.')}
            </p>
          </div>
          <button className="btn-neutral" disabled={busy} onClick={back}>
            {t('Campaign list', 'Liste des campagnes')}
          </button>
        </div>
        {writing && (
          <label>
            {t('Campaign name', 'Nom de la campagne')}
            <input
              ref={nameInput}
              form="growth-draft"
              required
              maxLength={120}
              value={draft.name}
              disabled={busy}
              placeholder={t('A name for your team', 'Un nom pour votre équipe')}
              onChange={(e) => change({ name: e.target.value })}
            />
          </label>
        )}
        {refreshing && <p role="status">{saveGuidance(t, blocker)}</p>}
        {settings.data && (
          <fieldset className={s.stack} disabled={busy}>
            <div className={s.between}>
              <div ref={audienceSection} tabIndex={-1}>
                <h3>{t('Audience', 'Audience')}</h3>
                {query.data ? (
                  <p>
                    {n(query.data.totals.accounts)} {t('accounts match your filters', 'comptes correspondent aux filtres')}
                  </p>
                ) : (
                  <ReadState query={query} />
                )}
              </div>
              <button type="button" className="btn-neutral btn-sm" onClick={editFilter}>
                {t('Edit filters', 'Modifier les filtres')}
              </button>
            </div>
            {(Object.keys(filter).some((key) => key !== 'countries') || filter.countries?.length > 1) && (
              <FilterSummary filter={filter} />
            )}
            <div className={s.fields}>
              <CountryField {...{ filter, catalog, apply, editFilter, writing }} report={query.data} />
              <label>
                {t('Topic', 'Thème')}
                <select value={topic} onChange={(e) => setTopic(e.target.value)}>
                  {!catalog.topics.includes(topic) && (
                    <option value={topic} disabled>
                      {t('Select a topic', 'Choisir un thème')}
                    </option>
                  )}
                  {catalog.topics.map((code) => (
                    <option key={code} value={code}>
                      {label(code)}
                    </option>
                  ))}
                </select>
              </label>
              <Languages
                catalog={catalog}
                value={locale}
                onChange={(next) => {
                  copies.current[locale] = draft.messages;
                  setLocale(next);
                  change({ messages: copies.current[next] || {} });
                }}
              />
            </div>
            <div>
              <h3>
                {writing
                  ? t('Choose channels to write your messages', 'Choisissez les canaux pour rédiger vos messages')
                  : t('How do you want to reach them?', 'Comment les contacter ?')}
              </h3>
              <div className={s.channels}>
                {channels
                  .filter((code) => catalog.channels.includes(code) || selected.includes(code))
                  .map((code) => (
                    <label key={code}>
                      <input
                        type="checkbox"
                        checked={selected.includes(code)}
                        onChange={(e) =>
                          setSelected(e.target.checked ? [...selected, code] : selected.filter((c) => c !== code))
                        }
                      />
                      {label(code)}
                      {!catalog.channels.includes(code) && t(' (unavailable)', ' (indisponible)')}
                    </label>
                  ))}
              </div>
            </div>
            <Reach selected={selected} result={reach} readiness={readiness} external={external} />
            {readiness?.error && (
              <div className={s.row} role="status">
                {t('Status unavailable. You can keep writing.', 'État indisponible. Vous pouvez continuer la rédaction.')}
                <button type="button" className={s.link} onClick={readiness.check}>
                  {t('Check status', 'Vérifier l’état')}
                </button>
              </div>
            )}
            {unavailable.length > 0 && (
              <p>
                {t(
                  'Sending is off in these countries. You can still prepare a draft.',
                  'Envoi désactivé dans ces pays. Vous pouvez préparer un brouillon.'
                )}{' '}
                · {unavailable.join(', ')}
              </p>
            )}
            {selected.includes('ANNOUNCEMENT') && (
              <small>
                {t(
                  'Announcements stay in the app for seven days. Select Push separately for a notification.',
                  'Les annonces restent sept jours dans l’application. Sélectionnez Push séparément pour une notification.'
                )}
              </small>
            )}
          </fieldset>
        )}
        {((writing && missingRoutes) || blocker === 'settings' || settings.error) && (
          <div className={s.note} role="status">
            <div className={s.between}>
              <div>
                <strong>
                  {missingRoutes
                    ? t('No approved destinations yet', 'Aucune destination approuvée')
                    : t('Check campaign settings', 'Vérifiez les réglages')}
                </strong>
                <p>
                  {missingRoutes
                    ? t(
                        'You can write now. To save, ask an administrator to configure a link in app.growth.links, then refresh settings here.',
                        'Vous pouvez rédiger. Pour enregistrer, demandez à un administrateur de configurer un lien dans app.growth.links, puis actualisez les réglages ici.'
                      )
                    : saveGuidance(t, blocker)}
                </p>
              </div>
              <button type="button" className="btn-neutral btn-sm" disabled={busy || refreshing} onClick={settings.retry}>
                {t('Refresh settings', 'Actualiser les réglages')}
              </button>
            </div>
          </div>
        )}
        {!writing && (
          <div className={s.between}>
            <small>
              {t('You can keep adjusting the audience while writing.', 'Vous pourrez ajuster l’audience pendant la rédaction.')}
            </small>
            <button className="btn-primary" type="button" onClick={() => setWriting(true)}>
              {t('Write draft', 'Rédiger')} →
            </button>
          </div>
        )}
      </section>
      {writing && (
        <form id="growth-draft" onSubmit={save}>
          <fieldset disabled={busy} className={s.stack}>
            {selected.length > 0 && (
              <section className={s.card}>
                <div>
                  <h2>{t('Messages', 'Messages')}</h2>
                  <p>
                    {t(
                      'Write one message per channel. Choose where the link should open and Fondeka will add it.',
                      'Rédigez un message par canal. Choisissez la destination et Fondeka ajoutera le lien.'
                    )}
                  </p>
                </div>
                {selected.map((channel) => {
                  const copy = draft.messages[channel] || {};
                  return (
                    <CopyFields
                      key={channel}
                      {...{ copy, channel, catalog, locale, topic }}
                      change={(patch) => change({ messages: { ...draft.messages, [channel]: { ...copy, ...patch } } })}
                    />
                  );
                })}
              </section>
            )}
            <section className={s.card}>
              <div>
                <h2>{t('Goal and timing', 'Objectif et durée')}</h2>
                <p>
                  {t(
                    'Choose the transaction you want to measure and an end date within 90 days.',
                    'Choisissez la transaction à mesurer et une date de fin dans les 90 jours.'
                  )}
                </p>
              </div>
              <div className={s.fields}>
                <ActionField
                  label={t('Goal · completed action', 'Objectif · action réussie')}
                  placeholder={t('Select goal', 'Choisir l’objectif')}
                  options={catalog.actions}
                  value={draft.goal}
                  onChange={(goal) => change({ goal })}
                />
                <label>
                  {t('Expires · local time', 'Expiration · heure locale')}
                  <input
                    type="datetime-local"
                    required
                    value={draft.endAt}
                    onChange={(e) => change({ endAt: e.target.value })}
                  />
                </label>
                <label>
                  {t('Delivery', 'Diffusion')}
                  <select value={draft.mode} onChange={(e) => change({ mode: e.target.value, recurring: false })}>
                    {!modeOptions(catalog).includes(draft.mode) && (
                      <option value={draft.mode} disabled>
                        {t('Choose delivery', 'Choisir la diffusion')}
                      </option>
                    )}
                    {modeOptions(catalog)
                      .filter((m) => ['INTERNAL', 'CSV'].includes(m))
                      .map((m) => (
                        <option
                          key={m}
                          value={m}
                          disabled={
                            m === 'CSV' && !external && (selected.length !== 1 || !externalChannels.includes(selected[0]))
                          }
                        >
                          {m === 'CSV' ? t('External CSV', 'CSV externe') : 'Fondeka'}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              <details>
                <summary>
                  {t('Audience limits', 'Limites de l’audience')} · {n(draft.maxPeople)} {t('accounts', 'comptes')} ·{' '}
                  {draft.controlPercent}% {t('holdout', 'témoins')} · {draft.windowDays} {t('days', 'jours')}
                </summary>
                <div className={s.fields}>
                  {[
                    [t('Maximum accounts', 'Comptes maximum'), 'maxPeople', 1, 50000],
                    [t('Holdout (%)', 'Groupe témoin (%)'), 'controlPercent', 0, 50],
                    [t('Observation days', 'Jours d’observation'), 'windowDays', 1, 30]
                  ].map(([name, key, min, max]) => (
                    <label key={key}>
                      {name}
                      <input
                        required
                        type="number"
                        step="1"
                        min={min}
                        max={max}
                        value={draft[key]}
                        onChange={(e) => change({ [key]: e.target.value })}
                      />
                    </label>
                  ))}
                </div>
                <small>
                  {t(
                    'Holdout accounts receive no campaign messages. Compare both groups after the observation period.',
                    'Les comptes témoins ne reçoivent aucun message. Comparez les deux groupes après la période d’observation.'
                  )}
                </small>
              </details>
              {!external ? (
                <label className={s.check}>
                  <input type="checkbox" checked={draft.recurring} onChange={(e) => change({ recurring: e.target.checked })} />
                  {t(
                    'Add newly eligible accounts every 15 minutes until the limit or end date.',
                    'Ajouter les nouveaux comptes éligibles toutes les 15 minutes jusqu’au plafond ou à la date de fin.'
                  )}
                </label>
              ) : (
                <p>
                  {t(
                    'One-time export for a single email, SMS or WhatsApp audience. Fondeka sends nothing.',
                    'Export unique pour un seul canal e-mail, SMS ou WhatsApp. Aucun envoi par Fondeka.'
                  )}
                </p>
              )}
              {error && <p role="alert">{error}</p>}
              <div className={s.saveRow}>
                <div id="save-requirement" role="status">
                  <p>{saveGuidance(t, blocker)}</p>
                  {['country', 'channel', 'options'].includes(blocker) && (
                    <button type="button" className={s.link} onClick={() => audienceSection.current?.focus()}>
                      {t('Go to audience', 'Voir l’audience')}
                    </button>
                  )}
                  {blocker === 'failed' && (
                    <button type="button" className={s.link} onClick={reach.retry}>
                      {t('Retry preview', 'Réessayer')}
                    </button>
                  )}
                  {['unavailable', 'settings', 'destination'].includes(blocker) && (
                    <button type="button" className={s.link} onClick={settings.retry}>
                      {t('Refresh settings', 'Actualiser les réglages')}
                    </button>
                  )}
                </div>
                <button type="submit" className="btn-primary" aria-describedby="save-requirement" disabled={!!blocker || busy}>
                  {busy ? t('Saving…', 'Enregistrement…') : t('Save draft', 'Enregistrer le brouillon')}
                </button>
              </div>
            </section>
          </fieldset>
        </form>
      )}
    </div>
  );
}
