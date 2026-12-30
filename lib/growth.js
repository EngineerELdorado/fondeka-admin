export const channels = ['ANNOUNCEMENT', 'PUSH', 'SMS', 'WHATSAPP'];
export const externalChannels = ['SMS', 'WHATSAPP'];
// The worker chooses one destination in this order, independent of checkbox or JSON key order.
export const appReturnChannels = ['SMS', 'WHATSAPP'];
export const hasAppReturn = (catalog) =>
  Array.isArray(catalog?.appReturnPriorities) && catalog.appReturnPriorities.length > 0;
export const messageLimit = (channel) => ({ SMS: 320, WHATSAPP: 900 })[channel] || 3000;
export const cohortWindows = [
  ['activated_7', 'mature_7'],
  ['active_days_30_59', 'mature_60'],
  ['active_days_60_89', 'mature_90']
];
export const percent = (part, total) => (total > 0 && part != null ? (100 * part) / total : null);
export const withSignal = (filter, signal) => ({ ...filter, signals: [...new Set([...(filter.signals || []), signal])] });
const english = (en) => en;
const allowedEvents = (code) => !['UNSAFE', 'REQUESTED_HELP'].includes(code);
export const reportEvents = (catalog) => catalog.events.filter(allowedEvents);
export const reportMonths = (value) => Number.isInteger(value) && value >= 1 && value <= 24;

export function growthAccess(session, profile) {
  const token = session?.tokens?.accessToken?.payload;
  const raw = token?.['cognito:groups'] ?? token?.groups;
  const roles = (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []).map((value) =>
    String(value).trim().toUpperCase()
  );
  const read =
    profile?.role === 'SUPER_ADMIN' &&
    roles.includes('SUPER_ADMIN') &&
    Number.isSafeInteger(profile.id) &&
    profile.id > 0 &&
    profile.reportAccess?.restricted === false;
  return { read, id: profile?.id, review: read };
}

function whole(value, min, max, t) {
  if (!/^\d+$/.test(String(value)) || Number(value) < min || Number(value) > max) {
    throw Error(t(`Use a whole number from ${min} to ${max}.`, `Saisissez un entier entre ${min} et ${max}.`));
  }
  return Number(value);
}

export const hasValue = (value) => value != null && value !== '' && (!Array.isArray(value) || value.length > 0);
export const localeOptions = (catalog) => catalog.locales ?? ['fr', 'en'];
export const modeOptions = (catalog) => catalog.modes ?? ['INTERNAL', 'CSV'];
const splitList = (value) => [
  ...new Set(
    (Array.isArray(value)
      ? value
      : String(value || '')
          .trim()
          .split(/[\s,]+/)
    ).filter(Boolean)
  )
];

function assertSupported(filter, keys, t) {
  if (keys && Object.keys(filter).some((key) => !keys.includes(key)))
    throw Error(
      t('A filter is no longer available. Review your selection.', 'Un filtre est indisponible. Vérifiez la sélection.')
    );
}
function lists(input, catalog, sources, t) {
  const result = {};
  for (const [key, source] of Object.entries(sources)) {
    const values = [...new Set(input[key] || [])];
    if (values.some((value) => !catalog[source]?.includes(value)))
      throw Error(
        t('Check the selected filters against the current catalog.', 'Vérifiez les filtres dans le catalogue actuel.')
      );
    if (values.length) result[key] = values;
  }
  return result;
}
function countries(input, t) {
  const codes = [...new Set(splitList(input).map((code) => code.trim().toUpperCase()))];
  if (codes.length > 250 || codes.some((code) => !/^[A-Z]{2}$/.test(code)))
    throw Error(
      t('Use two-letter country codes, for example CD or KE.', 'Utilisez des codes pays à deux lettres comme CD ou KE.')
    );
  return codes.length ? { countries: codes } : {};
}
function ranges(values, fields, t) {
  const obj = {};
  for (const suffix of fields) {
    const min = 'min' + suffix,
      max = 'max' + suffix;
    for (const key of [min, max]) if (hasValue(values[key])) obj[key] = whole(values[key], 0, 1000000, t);
    if (obj[min] > obj[max])
      throw Error(t('The minimum cannot exceed the maximum.', 'Le minimum ne peut pas dépasser le maximum.'));
  }
  return obj;
}
function dates(values, from, before, t) {
  const result = {};
  for (const key of [from, before]) {
    if (!values[key]) continue;
    const date = new Date(values[key]);
    if (!Number.isFinite(date.getTime())) throw Error(t('Invalid date.', 'Date invalide.'));
    result[key] = date.toISOString();
  }
  if (result[from] && result[before] && result[from] >= result[before])
    throw Error(t('The start must be before the end.', 'Le début doit précéder la fin.'));
  return result;
}
function booleans(input, keys, t) {
  const result = {};
  for (const key of keys) {
    if (!hasValue(input[key])) continue;
    if (typeof input[key] !== 'boolean') throw Error(t('Select yes or no.', 'Sélectionnez oui ou non.'));
    result[key] = input[key];
  }
  return result;
}

export function buildFilter(input, catalog, t = english) {
  const filter = {
    ...countries(input.countries, t),
    ...lists(
      input,
      catalog,
      {
        stages: 'stages',
        signals: 'signals',
        anySignals: 'signals',
        excludeSignals: 'signals',
        owns: 'ownership',
        excludes: 'ownership',
        usedAny: 'actions',
        usedAll: 'actions',
        usedNone: 'actions',
        platforms: 'platforms',
        permissionChannels: 'channels',
        locales: 'locales'
      },
      t
    ),
    ...ranges(input, ['AgeDays', 'Successes', 'DaysSinceSuccess'], t),
    ...dates(input, 'registeredFrom', 'registeredBefore', t),
    ...booleans(input, ['emailVerified', 'phoneVerified'], t)
  };
  if (filter.owns?.some((code) => filter.excludes?.includes(code)))
    throw Error(t('A product cannot be both required and excluded.', 'Un produit ne peut pas être à la fois requis et exclu.'));
  if (
    filter.signals?.some((code) => filter.excludeSignals?.includes(code)) ||
    filter.anySignals?.every((code) => filter.excludeSignals?.includes(code))
  )
    throw Error(t('Review the conflicting signals.', 'Vérifiez les signaux contradictoires.'));
  for (const key of ['used', 'neverUsed', 'lastSuccess', 'lastFailure', 'event', 'excludeEvent', 'permissionTopic']) {
    if (!input[key]) continue;
    const options =
      key === 'permissionTopic'
        ? catalog.topics
        : ['event', 'excludeEvent'].includes(key)
          ? reportEvents(catalog)
          : catalog.actions;
    if (!options.includes(input[key])) throw Error(t('Review the selected filters.', 'Vérifiez les filtres sélectionnés.'));
    filter[key] = input[key];
  }
  const forbidden = new Set([...(filter.usedNone || []), filter.neverUsed].filter(Boolean));
  if (
    [...(filter.usedAll || []), filter.used, filter.lastSuccess].some((code) => forbidden.has(code)) ||
    filter.usedAny?.every((code) => forbidden.has(code))
  )
    throw Error(t('Review the conflicting product filters.', 'Vérifiez les filtres de produits contradictoires.'));
  if (input.product?.trim()) {
    const product = input.product.trim().toUpperCase();
    if (!(filter.event || filter.excludeEvent) || !/^[A-Z0-9_]{1,60}$/.test(product))
      throw Error(
        t(
          'Select an event and use a product key of up to 60 letters, digits or underscores.',
          'Sélectionnez un événement et une clé produit de 60 lettres, chiffres ou traits de soulignement au maximum.'
        )
      );
    filter.product = product;
  }
  for (const key of ['contactedBy', 'excludeContactedBy']) {
    const ids = splitList(input[key]);
    if (ids.length > 100 || !ids.every(uuid))
      throw Error(t('Enter up to 100 campaign IDs (UUIDs).', 'Saisissez au plus 100 identifiants de campagne (UUID).'));
    if (ids.length) filter[key] = ids;
  }
  const a = input.activity;
  if (a && Object.values(a).some(hasValue)) {
    const limits = ranges(a, ['Successes', 'Failures', 'ActiveDays'], t);
    if (!Object.keys(limits).length)
      throw Error(t('Specify at least one activity count.', 'Précisez au moins un seuil d’activité.'));
    const activity = { ...limits, ...lists(a, catalog, { actions: 'actions' }, t), ...dates(a, 'from', 'before', t) };
    if (hasValue(a.days)) {
      if (a.from || a.before)
        throw Error(t('Choose rolling days or fixed dates.', 'Choisissez des jours glissants ou des dates fixes.'));
      activity.days = whole(a.days, 1, 3650, t);
    }
    assertSupported(activity, catalog.activityFilters, t);
    filter.activity = activity;
  }
  assertSupported(filter, catalog.filters, t);
  return filter;
}

export function buildSearch(input, catalog, t = english) {
  const result = {
    ...countries(input.countries, t),
    ...lists(
      input,
      catalog,
      {
        states: 'campaignStates',
        modes: 'modes',
        channels: 'channels',
        topics: 'topics',
        locales: 'locales',
        goals: 'actions'
      },
      t
    ),
    ...dates(input, 'createdFrom', 'createdBefore', t),
    ...booleans(input, ['recurring'], t)
  };
  if (input.search?.trim()) {
    if (input.search.trim().length > 120) throw Error(t('Use up to 120 characters.', 'Utilisez 120 caractères au maximum.'));
    result.search = input.search.trim();
  }
  if (hasValue(input.authorId)) result.authorId = whole(input.authorId, 1, Number.MAX_SAFE_INTEGER, t);
  assertSupported(result, catalog.campaignFilters, t);
  return result;
}

export function buildUserExport(input, catalog, now = Date.now(), t = english) {
  const { fields, audience } = input;
  const name = input.name.trim();
  const filter = buildFilter(audience.filter, catalog, t);
  if (!filter.countries?.length) throw Error(t('Choose a country.', 'Choisissez un pays.'));
  if (
    !name ||
    name.length > 120 ||
    !catalog.topics.includes(audience.topic) ||
    !localeOptions(catalog).includes(audience.locale) ||
    !modeOptions(catalog).includes('USER_CSV')
  )
    throw Error(t('Check the export name, topic and language.', 'Vérifiez le nom de l’export, le thème et la langue.'));
  const end = new Date(input.endAt);
  if (!(end.getTime() > now && end.getTime() <= now + 90 * 86400000))
    throw Error(t('Choose a future expiry within 90 days.', 'Choisissez une date d’expiration dans les 90 prochains jours.'));
  if (
    !fields?.includes('PHONE') || fields.some((code) => code.startsWith('EMAIL')) ||
    new Set(fields).size !== fields.length ||
    fields.some((code) => !catalog.exportFields?.includes(code))
  )
    throw Error(
      t(
        'Include the phone number and use each column once.',
        'Incluez le numéro de téléphone et utilisez chaque colonne une seule fois.'
      )
    );
  const phoneChannel = input.phoneChannel || 'SMS';
  if (fields.includes('PHONE') && !(catalog.phoneChannels ?? ['SMS', 'WHATSAPP']).includes(phoneChannel))
    throw Error(t('Choose a phone permission channel.', 'Choisissez un canal de consentement téléphonique.'));
  return {
    name,
    audience: { filter, topic: audience.topic, locale: audience.locale },
    fields: [...fields],
    ...(fields.includes('PHONE') && { phoneChannel }),
    maxPeople: whole(input.maxPeople, 1, 50000, t),
    endAt: end.toISOString()
  };
}

export function userExportPayload(plan) {
  const { name, audience, fields, phoneChannel, maxPeople, endAt } = plan;
  return {
    name,
    audience,
    fields,
    ...(fields?.includes('PHONE') && { phoneChannel: phoneChannel || 'SMS' }),
    maxPeople,
    endAt
  };
}

// Staff can compose while reach or delivery settings load. Gate the immutable save separately.
export function draftBlocker({ audience, selected, catalog, reach, mode, refreshing, pushWithAnnouncement }) {
  if (refreshing) return 'loading';
  if (!catalog.channels?.length || !catalog.topics?.length || !catalog.actions?.length) return 'settings';
  if (!audience.filter.countries?.length) return 'country';
  if (!selected.length) return 'channel';
  if (pushWithAnnouncement && !validPair(mode, selected, catalog)) return 'pair';
  if (
    !modeOptions(catalog).includes(mode) ||
    !localeOptions(catalog).includes(audience.locale) ||
    !catalog.topics.includes(audience.topic) ||
    selected.some((code) => !channels.includes(code) || !catalog.channels.includes(code))
  )
    return 'options';
  if (mode === 'CSV' && (selected.length !== 1 || !externalChannels.includes(selected[0]))) return 'csv';
  if (!Object.keys(catalog.routes || {}).length) return 'destination';
  if (!reach.ready) return reach.data || reach.error ? 'failed' : 'preview';
  return null;
}

function validPair(mode, selected, catalog) {
  return (
    mode === 'INTERNAL' &&
    catalog.pushWithAnnouncementAvailable === true &&
    selected.includes('PUSH') &&
    !selected.includes('ANNOUNCEMENT')
  );
}

export function pairReady(status, now = Date.now()) {
  return ['PUSH', 'ANNOUNCEMENT'].every((code) => {
    const row = status?.channels?.find((item) => item.channel === code);
    return row?.enabled === true && row.paused_reason == null && workerReady(row, now);
  });
}

// Never turn a partial or mismatched preview into a zero-reach audience.
export function appReturnPreview(data, priorities, selected) {
  const count = (value) => Number.isSafeInteger(value) && value >= 0;
  if (!Number.isFinite(Date.parse(data?.asOf)) || !Array.isArray(data.tiers) || data.tiers.length !== priorities.length)
    throw Error('Incomplete app return preview');
  const tiers = priorities.map((priority) => {
    const row = data.tiers.find((item) => item?.priority === priority);
    if (
      !row ||
      ![row.accounts, row.verifiedEmails, row.verifiedPhones, row.eligible].every(count) ||
      (row.failedRetiredPush !== undefined && (!count(row.failedRetiredPush) || row.failedRetiredPush > row.accounts)) ||
      !row.routes ||
      Object.entries(row.routes).some(([code, value]) => !count(value) || (value && !selected.includes(code))) ||
      Object.values(row.routes).reduce((sum, value) => sum + value, 0) !== row.eligible
    )
      throw Error('Invalid app return priority');
    return row;
  });
  return { asOf: data.asOf, tiers };
}

export function appReturnTotals(tiers, priorities, selected) {
  const totals = { missing: 0, accounts: 0, eligible: 0, routes: {} };
  // Older backends omit this subset. Never present incomplete data as a zero count.
  if (tiers.length && tiers.every((row) => Number.isSafeInteger(row.failedRetiredPush)))
    totals.failedRetiredPush = tiers.reduce((sum, row) => sum + row.failedRetiredPush, 0);
  for (const code of selected) totals.routes[code] = 0;
  for (const row of tiers) {
    totals.missing += row.accounts;
    if (!priorities.includes(row.priority)) continue;
    totals.accounts += row.accounts;
    totals.eligible += row.eligible;
    for (const code of selected) totals.routes[code] += row.routes[code] ?? 0;
  }
  return totals;
}

export function buildPlan(draft, audience, selected, catalog, now = Date.now(), t = english) {
  const { mode, goal, recurring } = draft;
  const name = draft.name.trim();
  const end = new Date(draft.endAt);
  const filter = buildFilter(audience.filter, catalog, t);
  if (!filter.countries?.length) throw Error(t('Choose a country before saving.', 'Choisissez un pays avant d’enregistrer.'));
  const returning = audience.appReturn != null;
  if (
    returning &&
    (!hasAppReturn(catalog) ||
      !Array.isArray(audience.appReturn) ||
      !audience.appReturn.length ||
      new Set(audience.appReturn).size !== audience.appReturn.length ||
      audience.appReturn.some((priority) => !catalog.appReturnPriorities.includes(priority)) ||
      mode !== 'INTERNAL' ||
      audience.topic !== 'TIPS' ||
      !['en', 'fr'].includes(audience.locale) ||
      goal !== null ||
      !catalog.routes?.HOME ||
      selected.some((code) => !appReturnChannels.includes(code) || draft.messages[code]?.route !== 'HOME'))
  )
    throw Error(t('Review the app return audience and channels.', 'Vérifiez les priorités et les canaux de retour.'));
  if (!returning && !catalog.actions.includes(goal))
    throw Error(
      t('Choose a completed action as your campaign goal.', 'Choisissez une action réussie comme objectif de la campagne.')
    );
  if (
    !name ||
    name.length > 120 ||
    !catalog.topics.includes(audience.topic) ||
    !localeOptions(catalog).includes(audience.locale)
  )
    throw Error(t('Choose a name, topic and language.', 'Choisissez un nom, un thème et une langue.'));
  if (
    !modeOptions(catalog).includes(mode) ||
    !['INTERNAL', 'CSV'].includes(mode) ||
    !selected.length ||
    selected.some((code) => !channels.includes(code) || !catalog.channels.includes(code))
  )
    throw Error(t('Select an available channel.', 'Sélectionnez un canal proposé.'));
  if (mode === 'CSV' && (recurring || selected.length !== 1 || !externalChannels.includes(selected[0])))
    throw Error(
      t(
        'For CSV choose one of SMS or WhatsApp and turn off recurrence.',
        'Pour le CSV, choisissez un seul canal parmi SMS ou WhatsApp et désactivez la récurrence.'
      )
    );
  if (!(end.getTime() > now && end.getTime() <= now + 90 * 86400000))
    throw Error(t('Choose a future expiry within 90 days.', 'Choisissez une date d’expiration dans les 90 prochains jours.'));
  if (draft.pushWithAnnouncement && !validPair(mode, selected, catalog))
    throw Error(t('Choose a valid push and announcement pair.', 'Vérifiez la combinaison push et annonce.'));
  const messages = {};
  for (const channel of selected) {
    const copy = draft.messages[channel] || {};
    const subject = copy.subject?.trim(),
      body = copy.body?.trim(),
      route = copy.route;
    if (
      !subject ||
      subject.length > 150 ||
      /[\r\n\t]/.test(subject) ||
      !body ||
      body.length > messageLimit(channel) ||
      body.includes('{{') ||
      (returning && (
        /[\r\n\t]/.test(copy.subject) ||
        /[{}]|:\/\/|\b[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/i.test(subject + ' ' + body)
      )) ||
      /https?:\/\/|www\./i.test(subject + ' ' + body) ||
      !Object.hasOwn(catalog.routes, route)
    ) {
      throw Error(
        t(
          `Check ${channel} copy and destination. Use plain text without links or variables.`,
          `Vérifiez le texte et la destination de ${channel}. Utilisez du texte sans lien ni variable.`
        )
      );
    }
    messages[channel] = { subject, body, route };
    if (channel === 'WHATSAPP') {
      const template = copy.template?.trim();
      if (!template || !/^fondeka_growth_[a-z0-9_]{1,90}$/.test(template) || body.includes('}}'))
        throw Error(
          t(
            'Use a unique WhatsApp template starting with fondeka_growth_.',
            'Utilisez un modèle WhatsApp unique commençant par fondeka_growth_.'
          )
        );
      const submitted = catalog.whatsappTemplates?.find(
        (entry) => entry.locale === audience.locale && entry.copy.template === template
      );
      if (submitted && (submitted.topic !== audience.topic || submitted.copy.body !== body || submitted.copy.route !== route))
        throw Error(
          t(
            'Use the submitted WhatsApp text, topic and destination or choose a new template name.',
            'Utilisez le texte, le thème et la destination soumis pour WhatsApp ou choisissez un nouveau nom de modèle.'
          )
        );
      messages[channel].template = template;
    }
  }
  return {
    name,
    audience: { filter, topic: audience.topic, locale: audience.locale, ...(returning && { appReturn: audience.appReturn }) },
    messages,
    ...(draft.pushWithAnnouncement && { pushWithAnnouncement: true }),
    mode,
    maxPeople: whole(draft.maxPeople, 1, 50000, t),
    controlPercent: whole(draft.controlPercent, 0, 50, t),
    windowDays: whole(draft.windowDays, 1, 30, t),
    goal,
    recurring: Boolean(recurring),
    endAt: end.toISOString()
  };
}

export function planChannels(plan) {
  if (plan.audience?.appReturn)
    return Object.keys(plan.messages || {}).sort((a, b) => appReturnChannels.indexOf(a) - appReturnChannels.indexOf(b));
  if (plan.mode !== 'USER_CSV') return Object.keys(plan.messages || {});
  const fields = plan.fields || [];
  return [...(fields.includes('EMAIL') ? ['EMAIL'] : []), ...(fields.includes('PHONE') ? [plan.phoneChannel || 'SMS'] : [])];
}

export function workerReady(row, now = Date.now()) {
  const age = now - new Date(row?.last_ready_at).getTime();
  return row?.worker_ready === true && row.last_ready_at != null && age >= -45000 && age < 45000;
}

// Shared by the review UI and the check immediately before a decision.
// A contact download uses the permission and pause checks without a delivery worker.
export function newCampaignLimits(selected, status) {
  const allUncapped = selected.length > 0 && selected.every((channel) =>
    ['PUSH', 'ANNOUNCEMENT'].includes(channel) && status?.uncappedChannels?.includes(channel)
  );
  return allUncapped ? { maxPeople: 50000, controlPercent: 0 } : { maxPeople: 100, controlPercent: 20 };
}

export function readinessIssues(plan, status, now = Date.now(), t = english) {
  if (!Array.isArray(status?.channels))
    return [t('Check delivery and export status.', 'Vérifiez l’état des envois et des exports.')];
  const issues = [];
  const selected = planChannels(plan);
  const markets = plan.audience?.filter?.countries;
  if (!(Date.parse(plan.endAt) > now)) issues.push(t('This draft has expired.', 'Ce brouillon a expiré.'));
  if (!markets?.length || !Array.isArray(status.markets) || !markets.every((code) => status.markets.includes(code)))
    issues.push(t('All selected countries need approval.', 'Tous les pays sélectionnés doivent être approuvés.'));
  if (!selected.length || selected.some((code) => !channels.includes(code)))
    issues.push(t('Check the selected channels.', 'Vérifiez les canaux sélectionnés.'));
  const internal = plan.mode === 'INTERNAL';
  if (plan.audience?.appReturn && (!internal || selected.some((c) => !appReturnChannels.includes(c) || plan.messages[c]?.route !== 'HOME')))
    issues.push(t('Check the invitation channels and Home link.', 'Vérifiez les canaux et le lien d’accueil.'));
  if (plan.pushWithAnnouncement && (!internal || !selected.includes('PUSH') || selected.includes('ANNOUNCEMENT')))
    issues.push(t('Invalid push and announcement pair.', 'Combinaison push et annonce invalide.'));
  if (internal) {
    if (selected.some((code) => !status.uncappedChannels?.includes(code)) &&
        (!Number.isFinite(status.dailyLimit) || status.dailyLimit <= 0))
      issues.push(t('The daily sending limit must be positive.', 'La limite quotidienne doit être positive.'));
    if (!Array.isArray(status.approvedRoutes) || selected.some((c) => !status.approvedRoutes.includes(plan.messages[c]?.route)))
      issues.push(t('A destination needs approval.', 'Une destination doit être approuvée.'));
  } else {
    if (status.exportsEnabled !== true)
      issues.push(t('Contact downloads are off.', 'Le téléchargement des contacts est désactivé.'));
    if (
      !['USER_CSV', 'CSV'].includes(plan.mode) ||
      selected.some((c) => !externalChannels.includes(c)) ||
      (plan.mode === 'CSV' && selected.length !== 1) ||
      (plan.mode === 'USER_CSV' && plan.fields?.includes('PHONE') && !['SMS', 'WHATSAPP'].includes(plan.phoneChannel || 'SMS'))
    )
      issues.push(t('Invalid export channels.', 'Canaux d’export invalides.'));
  }
  if (selected.some((c) => c !== 'ANNOUNCEMENT') && status.unsubscribeConfigured !== true)
    issues.push(t('The unsubscribe address needs configuration.', 'L’adresse de désinscription doit être configurée.'));
  // The announcement shares the push copy, destination and assignment, but needs its own live transport.
  for (const code of plan.pushWithAnnouncement ? [...selected, 'ANNOUNCEMENT'] : selected) {
    const row = status.channels.find((r) => r.channel === code);
    if (!row) issues.push(code + ' · ' + t('Status unavailable', 'État indisponible'));
    else if (row.paused_reason != null) issues.push(code + ' · ' + t('Paused', 'Suspendu') + ' · ' + row.paused_reason);
    else if (internal && row.enabled !== true) issues.push(code + ' · ' + t('Sending off', 'Envoi désactivé'));
    else if (internal && !workerReady(row, now))
      issues.push(code + ' · ' + t('Waiting for a recent worker check', 'En attente d’un contrôle récent du service'));
  }
  return issues;
}

export function campaignActions(details, actor, status, now = Date.now()) {
  const { run, definition: plan } = details;
  if (
    details.automation ||
    !actor.review ||
    !['DRAFT', 'RUNNING', 'PAUSED'].includes(run.state) ||
    !Number.isSafeInteger(run.version)
  )
    return [];
  const actions = [];
  if (!readinessIssues(plan, status, now).length) {
    if (plan.mode === 'INTERNAL') {
      if (run.state === 'DRAFT') actions.push('START');
      if (run.state === 'PAUSED') actions.push('RESUME');
    } else if (run.state === 'DRAFT') actions.push('EXPORT');
  }
  if (run.state === 'DRAFT' && plan.messages?.WHATSAPP && status?.templateSubmissionEnabled === true) actions.push('TEMPLATE');
  if (run.state === 'RUNNING') actions.push('PAUSE');
  return [...actions, 'CANCEL'];
}

// In-memory only. Retry an uncertain operation with the exact request and key. Never reuse a successful intent.
export function intentStore(
  newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
) {
  const pending = new Map();
  return async (scope, payload, send) => {
    const fingerprint = JSON.stringify([scope, payload]);
    const key = pending.get(fingerprint) || newKey();
    pending.set(fingerprint, key);
    const result = await send(payload, key);
    pending.delete(fingerprint);
    return result;
  };
}

const uuid = (value) => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
export function parseBatch(text, feedback, t = english) {
  let rows;
  try {
    rows = JSON.parse(text);
  } catch {
    throw Error(t('Use a JSON array.', 'Utilisez un tableau JSON.'));
  }
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 500)
    throw Error(t('Provide 1 to 500 entries.', 'Indiquez entre 1 et 500 éléments.'));
  if (!feedback) {
    if (!rows.every(uuid))
      throw Error(t('Use exported contact references only.', 'Utilisez uniquement les références de contact exportées.'));
    return [...new Set(rows)];
  }
  return rows.map((row) => {
    const { channel, member, eventId, outcome, providerId } = row || {};
    if (
      !uuid(member) ||
      !channels.includes(channel) ||
      !['ACCEPTED', 'DELIVERED', 'FAILED', 'BOUNCED', 'COMPLAINT', 'OPT_OUT'].includes(outcome) ||
      typeof eventId !== 'string' ||
      !/^[A-Za-z0-9._:-]{1,200}$/.test(eventId) ||
      (providerId != null && (typeof providerId !== 'string' || providerId.length > 255))
    )
      throw Error(
        t(
          'Check each channel, member, event ID and outcome.',
          'Vérifiez le canal, la référence, l’identifiant et le résultat de chaque événement.'
        )
      );
    return { channel, member, eventId, outcome, ...(providerId != null && { providerId }) };
  });
}

// These are starting points for the filter editor. They never supply counts or start a campaign.
export function audienceExamples(catalog, t = english) {
  if (!catalog?.filters) return [];
  const examples = [
    [
      'activation',
      t('Activation', 'Activation'),
      t('New, no success', 'Inscrits sans réussite'),
      { maxAgeDays: 7, maxSuccesses: 0 }
    ],
    [
      'retention',
      t('Retention', 'Fidélisation'),
      t('Ready for a second visit', 'Deuxième visite attendue'),
      { signals: ['SECOND_DAY_DUE'] }
    ],
    [
      'reactivation',
      t('Reactivation', 'Réactivation'),
      t('Inactive for 30–59 days', 'Inactifs depuis 30 à 59 jours'),
      { stages: ['LAPSED_30'] }
    ],
    [
      'expansion',
      t('Expansion', 'Expansion'),
      t('Airtime to data', 'Du crédit aux forfaits'),
      {
        countries: ['CD'],
        emailVerified: true,
        minDaysSinceSuccess: 21,
        usedNone: ['SEND_DATA_BUNDLES'],
        activity: { days: 90, minSuccesses: 3, actions: ['SEND_AIRTIME'] }
      }
    ]
  ];
  return examples.flatMap(([id, title, description, filter]) => {
    if (filter.activity && !catalog.activityFilters) return [];
    try {
      return [{ id, title, description, filter: buildFilter(filter, catalog, t) }];
    } catch {
      return [];
    }
  });
}

export function experimentSummary(rows) {
  const campaign = rows.find((row) => row.control === false),
    control = rows.find((row) => row.control === true);
  const valid = (row) =>
    row &&
    Number.isInteger(row.assigned) &&
    Number.isInteger(row.mature) &&
    Number.isInteger(row.converted) &&
    row.mature > 0 &&
    row.assigned >= row.mature &&
    row.converted >= 0 &&
    row.converted <= row.mature;
  if (!valid(campaign) || !valid(control)) return null;
  const complete = campaign.mature === campaign.assigned && control.mature === control.assigned;
  const difference = campaign.converted / campaign.mature - control.converted / control.mature;
  return {
    points: Math.round(difference * 10000) / 100,
    additional: complete ? Math.round(difference * campaign.mature) : null
  };
}
export function withoutCriterion(filter, key) {
  const next = { ...filter };
  delete next[key];
  if (!next.event && !next.excludeEvent) delete next.product;
  return next;
}
