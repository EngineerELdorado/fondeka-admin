import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CatalogSelect } from '@/components/CatalogSelect';
import {
  channels,
  buildPlan,
  percent,
  withoutCriterion,
  modeOptions,
  draftBlocker,
  newCampaignLimits,
  pairReady,
  messageLimit,
  externalChannels
} from '@/lib/growth';
import { growth, useGrowth, useRead, ReadState, FilterSummary, ActionField, Languages } from './shared';
import s from './growth.module.css';

import { ChannelStatus } from './Readiness';
import { EmailReach } from './EmailReach';

export function useReach(selected, audience, paired = false) {
  const load = useCallback(
    (signal) =>
      Promise.all(
        selected.map(async (channel) => {
          try {
            return { channel, ...(await growth.preview(channel, audience, signal, paired && channel === 'PUSH')) };
          } catch {
            return { channel, failed: true };
          }
        })
      ),
    [selected, audience, paired]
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

export function Reach({ selected, result, readiness, external, paired }) {
  const { t, label, n } = useGrowth();
  if (!selected.length)
    return <small>{t('Select channels to preview reach.', 'Choisissez les canaux pour voir la portée.')}</small>;
  const stages = [
    ['matching', t('Matching', 'Ciblés')],
    ['consented', t('Consented', 'Consentants')],
    ['reachable', t('Reachable', 'Joignables')]
  ];
  return (
    <div className={s.stack} aria-live="polite">
      <div className={s.reach}>
        {selected.map((code) => {
          const item = result.data?.find((row) => row.channel === code);
          const pair = paired && code === 'PUSH';
          const title = label(pair ? 'PUSH_PAIR' : code);
          return (
            <section key={code} aria-label={t('Reach', 'Portée') + ' · ' + title} className={s.reachRow}>
              <div>
                <h3>{title}</h3>
                <small>
                  {pair ? label(code) : external ? t('Export', 'Export') : t('Delivery', 'Diffusion')} ·{' '}
                  <ChannelStatus data={readiness?.data} channel={code} external={external} />
                </small>
                {pair && (
                  <small>
                    {label('ANNOUNCEMENT')} · <ChannelStatus data={readiness?.data} channel="ANNOUNCEMENT" />
                  </small>
                )}
              </div>
              <div className={s.funnel}>
                {stages.filter(([key]) => code !== 'ANNOUNCEMENT' || key !== 'consented').map(([key, title]) => (
                  <div key={key}>
                    <small>{title}</small>
                    <strong>{item ? n(item[key]) : '…'}</strong>
                    <div className={s.track}>
                      <i style={{ width: Math.min(100, percent(item?.[key], item?.matching) ?? 0) + '%' }} />
                    </div>
                  </div>
                ))}
              </div>
              {code === 'PUSH' && item?.recoveredReachable > 0 && (
                <small className={s.note}>
                  <strong>{n(item.recoveredReachable)} {t('recovered accounts included in reach', 'comptes récupérés inclus dans la portée')}</strong>
                  {' · '}{t(
                    'Recovered phones receive one generic welcome instead of your campaign text. No private details or tracking links are sent.',
                    'Les téléphones récupérés reçoivent un seul message de bienvenue à la place du texte de la campagne, sans données personnelles ni lien de suivi.'
                  )}
                </small>
              )}
            </section>
          );
        })}
      </div>
      {paired && (
        <small>
          {t(
            'One contact includes a push and a private inbox copy. The copy needs no separate opt-in and can appear even if the push fails.',
            'Un seul contact inclut le push et une copie privée dans l’application. La copie ne nécessite aucun accord supplémentaire et peut apparaître même si le push échoue.'
          )}
        </small>
      )}
      {result.data && !result.ready && (
        <div role="alert" className={s.row}>
          {t('Preview incomplete.', 'Aperçu incomplet.')}
          <button className="btn-neutral btn-sm" type="button" onClick={result.retry}>
            {t('Retry preview', 'Réessayer')}
          </button>
        </div>
      )}
      <div className={s.between}>
        <small>
          {selected.length > 1
            ? t('Channels overlap. Count each account once.', 'Les canaux se recoupent. Comptez chaque compte une fois.')
            : selected.includes('ANNOUNCEMENT')
              ? t('Private announcements need no separate opt-in.', 'Les annonces privées ne nécessitent aucun accord supplémentaire.')
              : selected.includes('PUSH')
                ? t('Reach includes eligible phones without a recorded preference.', 'La portée inclut les téléphones éligibles sans préférence enregistrée.')
                : t('Verified contacts still need permission.', 'Un contact vérifié doit aussi consentir.')}
        </small>
        <details>
          <summary>{t('How reach works', 'Calcul de la portée')}</summary>
          <p>
            {t(
              'Matching accounts fit the filters. Consented counts recorded preferences for the destination, topic and language. Reach includes eligible recovered phones for Push tips and applies safety and frequency limits.',
              'Les filtres déterminent la cible. Les consentements enregistrés correspondent à la destination, au thème et à la langue. Pour les conseils par push, la portée inclut les téléphones récupérés éligibles et respecte les limites de sécurité et de fréquence.'
            )}
          </p>
        </details>
      </div>
    </div>
  );
}

export function Message({ channel, copy, locale, catalog, paired }) {
  const { t, label } = useGrowth();
  const stop = locale === 'fr' ? 'Se désabonner' : 'Unsubscribe';
  const short = ['SMS', 'WHATSAPP'].includes(channel);
  return (
    <div className={s.message}>
      <small>
        {label(paired && channel === 'PUSH' ? 'PUSH_PAIR' : channel)} · {copy.route}{' '}
        {catalog?.routes?.[copy.route] && ' · ' + catalog.routes[copy.route]}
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

export function CopyFields({ channel, copy, change, catalog, locale, topic, paired, homeOnly }) {
  const { t, label } = useGrowth();
  const templates = catalog.whatsappTemplates?.filter(
    (entry) => entry.locale === locale && entry.topic === topic && (!homeOnly || entry.copy.route === 'HOME')
  );
  return (
    <div className={s.copy}>
      <h3>{label(paired && channel === 'PUSH' ? 'PUSH_PAIR' : channel)}</h3>
      {channel === 'WHATSAPP' && !!templates?.length && (
        <label>
          {t('Submitted WhatsApp templates', 'Modèles WhatsApp soumis')}
          <select
            value=""
            onChange={(event) => {
              const match = templates.find((entry) => entry.copy.template === event.target.value);
              if (match) change({ ...match.copy });
            }}
          >
            <option value="">
              {t('Load a template for this language and topic', 'Charger un modèle pour cette langue et ce thème')}
            </option>
            {templates.map(({ copy }) => (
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
            disabled={homeOnly || !Object.keys(catalog.routes || {}).length}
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
      {copy.body && copy.route && <Message {...{ channel, locale, catalog, copy, paired }} />}
    </div>
  );
}

const empty = {
  name: '',
  messages: {},
  mode: 'INTERNAL',
  goal: '',
  recurring: false,
  windowDays: 14,
  endAt: ''
};

export function CountryField({ filter, catalog, report, apply, editFilter, writing, placeholder }) {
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
          <option value="">{placeholder || t('Choose countries', 'Choisir les pays')}</option>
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
    pair: t(
      'Push + announcement is unavailable. Choose a different option.',
      'Push + annonce indisponible. Choisissez une autre option.'
    ),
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
  return reasons[blocker] || t('You can’t edit a saved draft.', 'Une fois enregistré, le brouillon ne peut plus être modifié.');
}

const emptyCatalog = { topics: [], actions: [], channels: [], markets: [], routes: {} };

export function Audience({
  filter,
  query,
  settings,
  editFilter,
  apply,
  onCreated,
  intent,
  back,
  writing,
  write,
  readiness,
  investigate,
  openExport
}) {
  const { t, n, locale: ui, label } = useGrowth();
  const catalog = settings.data || emptyCatalog;
  const refreshing = !settings.data && !settings.error;
  const [locale, setLocale] = useState(ui === 'fr' ? 'fr' : 'en');
  const [chosenTopic, setTopic] = useState('');
  const topic = chosenTopic || catalog.topics[0] || '';
  const [selection, setSelected] = useState(null);
  const defaultPair = selection === null && catalog.pushWithAnnouncementAvailable === true;
  const selected = useMemo(() => selection ?? (defaultPair ? ['PUSH'] : []), [selection, defaultPair]);
  const [edits, setDraft] = useState(empty);
  const draft = { ...newCampaignLimits(selected, readiness?.data), pushWithAnnouncement: selected.includes('PUSH') && catalog.pushWithAnnouncementAvailable === true, ...edits };
  const copies = useRef({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const nameInput = useRef();
  const audienceSection = useRef();
  const audience = useMemo(() => ({ filter, topic, locale }), [filter, topic, locale]);
  const paired = !!draft.pushWithAnnouncement;
  const pairAvailable = catalog.pushWithAnnouncementAvailable === true;
  const reach = useReach(selected, settings.data && (!paired || pairAvailable) ? audience : null, paired);
  const control = Number(draft.controlPercent);
  const external = draft.mode === 'CSV';
  const singleExternalChannel = selected.length === 1 && externalChannels.includes(selected[0]);
  const unavailable = (filter.countries || []).filter(
    (code) => readiness?.data?.markets && !readiness.data.markets.includes(code)
  );
  const change = (patch) => {
    setDraft((previous) => ({ ...previous, ...patch }));
    setError('');
  };
  const blocker = settings.error
    ? 'unavailable'
    : draftBlocker({ audience, selected, catalog, reach, mode: draft.mode, refreshing, pushWithAnnouncement: paired });
  function chooseChannel(code, checked) {
    if (['PUSH_PAIR', 'PUSH', 'ANNOUNCEMENT'].includes(code)) {
      const rest = selected.filter((item) => item !== 'PUSH' && item !== 'ANNOUNCEMENT');
      change({ pushWithAnnouncement: checked && code === 'PUSH_PAIR' });
      setSelected(checked ? [...rest, code === 'PUSH_PAIR' ? 'PUSH' : code] : rest);
    } else {
      setSelected(checked ? [...selected, code] : selected.filter((item) => item !== code));
    }
  }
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
            <p>{t('No messages sent', 'Aucun envoi')}</p>
          </div>
          {writing ? (
            <button type="button" className="btn-neutral" disabled={busy} onClick={back}>
              {t('Campaign list', 'Liste des campagnes')}
            </button>
          ) : (
            <div className={s.nextActions}>
              <button type="button" className={s.choice} onClick={investigate}>
                <b>
                  {t('Investigate', 'Examiner')} <span aria-hidden>→</span>
                </b>
                <small>{t('Products & markets', 'Produits et marchés')}</small>
              </button>
              <button type="button" className={s.choice} onClick={write}>
                <b>
                  {t('Write draft', 'Rédiger')} <span aria-hidden>→</span>
                </b>
                <small>{t('Campaign for review', 'Campagne à valider')}</small>
              </button>
              {openExport && (
                <button type="button" className={s.choice} onClick={() => openExport({ topic, locale })}>
                  <b>
                    {t('Export users', 'Exporter les utilisateurs')} <span aria-hidden>→</span>
                  </b>
                  <small>{t('Choose CSV columns', 'Choisir les colonnes CSV')}</small>
                </button>
              )}
            </div>
          )}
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
                {query.data ? (
                  <p>
                    <strong className={s.matches}>{n(query.data.totals.accounts)}</strong>{' '}
                    {t('matching accounts', 'comptes ciblés')}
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
              <FilterSummary filter={filter} remove={(key) => apply(withoutCriterion(filter, key))} />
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
              <h3>{t('Channels', 'Canaux')}</h3>
              <div className={s.channels}>
                {!external && (
                  <label>
                    <input
                      type="checkbox"
                      checked={paired}
                      disabled={!paired && !pairAvailable}
                      onChange={(event) => chooseChannel('PUSH_PAIR', event.target.checked)}
                    />
                    <span>
                      {label('PUSH_PAIR')}
                      {!pairAvailable ? (
                        <small>{t('Unavailable', 'Indisponible')}</small>
                      ) : (
                        pairReady(readiness?.data) && <small>{t('Recommended', 'Recommandé')}</small>
                      )}
                    </span>
                  </label>
                )}
                {(external ? externalChannels : channels)
                  .filter((code) => catalog.channels.includes(code) || selected.includes(code))
                  .map((code) => (
                    <label key={code}>
                      <input
                        type="checkbox"
                        checked={selected.includes(code) && !(paired && code === 'PUSH')}
                        onChange={(e) => chooseChannel(code, e.target.checked)}
                      />
                      {code === 'PUSH'
                        ? t('Push only', 'Push seul')
                        : code === 'ANNOUNCEMENT'
                          ? t('Announcement only', 'Annonce seule')
                          : label(code)}
                      {!catalog.channels.includes(code) && t(' (unavailable)', ' (indisponible)')}
                    </label>
                  ))}
              </div>
            </div>
            {paired && !pairAvailable ? (
              <small role="alert">{saveGuidance(t, 'pair')}</small>
            ) : (
              <Reach selected={selected} result={reach} readiness={readiness} external={external} paired={paired} />
            )}
            {!external && selected.includes('EMAIL') && topic && (
              <EmailReach audience={audience} route={draft.messages.EMAIL?.route || 'HOME'} />
            )}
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
                  'In the app for 7 days. Choose Push + announcement to also send a notification.',
                  'Dans l’application pendant 7 jours. Choisissez Push + annonce pour envoyer aussi une notification.'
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
      </section>
      {writing && (
        <form id="growth-draft" onSubmit={save}>
          <fieldset disabled={busy} className={s.stack}>
            {selected.length > 0 && (
              <section className={s.card}>
                <div>
                  <h2>{t('Messages', 'Messages')}</h2>
                  <p>{t('One per channel. Fondeka adds the links.', 'Un par canal. Fondeka ajoute les liens.')}</p>
                </div>
                {selected.map((channel) => {
                  const copy = draft.messages[channel] || {};
                  return (
                    <CopyFields
                      key={channel}
                      {...{ copy, channel, catalog, locale, topic, paired }}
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
                    'Choose a completed action and expire within 90 days.',
                    'Choisissez une action et une expiration sous 90 jours.'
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
                  <input type="datetime-local" required value={draft.endAt} onChange={(e) => change({ endAt: e.target.value })} />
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
                        <option key={m} value={m} disabled={m === 'CSV' && !external && !singleExternalChannel}>
                          {m === 'CSV' ? t('External CSV', 'CSV externe') : 'Fondeka'}
                        </option>
                      ))}
                  </select>
                  {!external && modeOptions(catalog).includes('CSV') && !singleExternalChannel && (
                    <small>
                      {t(
                        'For CSV, select just Email, SMS or WhatsApp.',
                        'Pour un CSV, choisissez un seul canal parmi e-mail, SMS ou WhatsApp.'
                      )}
                    </small>
                  )}
                </label>
              </div>
              <div className={s.fields}>
                {[
                  [t('Maximum accounts', 'Comptes maximum'), 'maxPeople', 1, 50000],
                  [t('Control group (%)', 'Groupe témoin (%)'), 'controlPercent', 0, 50],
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
              {draft.controlPercent !== '' && Number.isInteger(control) && control >= 0 && control <= 50 && (
                <div className={s.allocation}>
                  <div className={s.between}>
                    <b>
                      {t('Campaign', 'Campagne')} · {100 - control}%
                    </b>
                    <b>
                      {t('Control', 'Témoins')} · {control}%
                    </b>
                  </div>
                  <div className={s.track}>
                    <i style={{ width: 100 - control + '%' }} />
                  </div>
                  <small>
                    {control === 0
                      ? t('No control group for comparison.', 'Pas de groupe témoin pour comparer.')
                      : t(
                          'Random assignment. The control group receives no messages.',
                          'Répartition aléatoire. Le groupe témoin ne reçoit aucun message.'
                        )}
                  </small>
                </div>
              )}
              {!external ? (
                <label className={s.check}>
                  <input type="checkbox" checked={draft.recurring} onChange={(e) => change({ recurring: e.target.checked })} />
                  {t(
                    'Check every 15 minutes. Enroll each eligible account once.',
                    'Vérifier toutes les 15 minutes. Inscrire chaque compte éligible une seule fois.'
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
