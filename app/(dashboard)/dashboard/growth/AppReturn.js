import { useState, useCallback, useRef } from 'react';
import { appReturnChannels as channels, appReturnTotals, buildPlan } from '@/lib/growth';
import { useGrowth, useRead, growth, readAppReturn, ReadState, ActionField } from './shared';
import { CopyFields, CountryField } from './Audience';
import { ChannelStatus } from './Readiness';
import { GrowthInfo } from './GrowthInfo';
import s from './growth.module.css';
import styles from './return.module.css';

const toggle = (items, code) => (items.includes(code) ? items.filter((v) => v !== code) : [...items, code]);

const themes = {
  wallet: {
    en: [
      'Explore your wallet options',
      'Open Fondeka and go to Wallet to see the ways to add or withdraw money. Check the available methods before you choose.'
    ],
    fr: [
      'Découvrez les options de votre portefeuille',
      'Ouvrez Fondeka et consultez votre portefeuille pour découvrir les moyens de dépôt et de retrait disponibles avant de choisir.'
    ]
  },
  cards: {
    en: [
      'Explore virtual cards',
      'Planning an online purchase? Open Fondeka and go to Cards to explore the virtual card options available to you.'
    ],
    fr: [
      'Découvrez les cartes virtuelles',
      'Un achat en ligne en vue ? Ouvrez Fondeka et consultez les cartes virtuelles disponibles dans la rubrique Cartes.'
    ]
  },
  bills: {
    en: [
      'Find a biller',
      'Have a bill coming up? Open Fondeka and check the available TV, electricity and water providers before your next payment.'
    ],
    fr: [
      'Retrouvez votre fournisseur',
      'Une facture à régler bientôt ? Ouvrez Fondeka pour consulter les fournisseurs de télévision, d’électricité et d’eau disponibles.'
    ]
  }
};

export function invitations(locale, theme = 'everyday') {
  if (themes[theme]) {
    const [subject, body] = themes[theme][locale];
    const message = { subject, body, route: 'HOME' };
    return {
      SMS: { ...message },
      WHATSAPP: { ...message, template: 'fondeka_growth_return_' + theme + '_v1' }
    };
  }
  const fr = locale === 'fr';
  const subject = fr ? 'Vos services du quotidien dans Fondeka' : 'Everyday services in Fondeka';
  const message = (body) => ({ subject, route: 'HOME', body });
  return {
    WHATSAPP: {
      ...message(
        fr
          ? 'Quel forfait Internet choisir ? Ouvrez Fondeka pour comparer les forfaits disponibles sur votre réseau avant de décider.'
          : 'Which data bundle works for you? Open Fondeka to compare the bundles available on your network before you decide.'
      ),
      template: 'fondeka_growth_app_return_v1'
    },
    SMS: message(
      fr
        ? 'Ouvrez Fondeka pour comparer les forfaits Internet de votre réseau avant de choisir.'
        : 'Open Fondeka to compare data bundles on your network before you choose.'
    )
  };
}

function PublicInvitation({ locale, theme, home }) {
  const { t } = useGrowth();
  const [copied, setCopied] = useState(false);
  const field = useRef(null);
  // Only the generic preset and catalog link belong in a public post.
  const text = invitations(locale, theme).SMS.body + ' ' + home;
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      field.current?.select();
    }
  }
  return (
    <div className={styles.public}>
      <div className={s.between}>
        <b>{t('Public invitation for a post or story', 'Invitation publique pour une publication ou une story')}</b>
        <button type="button" className="btn-neutral btn-sm" onClick={copy}>
          {copied ? t('Copied', 'Copié') : t('Copy invitation', 'Copier l’invitation')}
        </button>
      </div>
      <textarea
        ref={field}
        readOnly
        lang={locale}
        rows={3}
        onFocus={(event) => event.target.select()}
        aria-label={t('Public invitation', 'Invitation publique')}
        value={text}
      />
    </div>
  );
}

export function AppReturn({ canWrite, catalog, readiness, intent, onCreated }) {
  const { t, n, label, date, locale: ui } = useGrowth();
  const levels = catalog.appReturnPriorities;
  const [filter, setFilter] = useState({});
  const [priorities, setPriorities] = useState(levels.slice(0, 2));
  const [selected, setSelected] = useState(() => {
    const enabled = channels.filter((c) => catalog.enabled?.includes(c));
    return enabled.length ? enabled : channels;
  });
  const [locale, setLocale] = useState(ui === 'fr' ? 'fr' : 'en');
  const [theme, setTheme] = useState('wallet');
  const [edits, setEdits] = useState({});
  const copyKey = locale + '-' + theme;
  const copies = edits[copyKey] || invitations(locale, theme);
  const [name, setName] = useState(t('Return to Fondeka', 'Retour sur Fondeka'));
  const [cap, setCap] = useState('100');
  const [holdout, setHoldout] = useState('10');
  const [days, setDays] = useState('14');
  const [recurring, setRecurring] = useState(false);
  const [expiry, setExpiry] = useState(() => new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const load = useCallback(
    (signal) => readAppReturn({ filter, topic: 'TIPS', locale, appReturn: levels }, selected, signal),
    [filter, locale, selected, levels]
  );
  const query = useRead(selected.length ? load : null);
  const rows = query.data?.tiers || [];
  const totals = appReturnTotals(rows, priorities, selected);
  const noReach = query.data && priorities.length > 0 && totals.eligible === 0;
  const home = catalog.routes?.HOME;
  const publicHome = home && !/[?#]/.test(home) && readiness?.data?.approvedRoutes?.includes('HOME') ? home : null;
  const enabled = (code) =>
    readiness?.data?.channels.find((row) => row.channel === code)?.enabled ?? catalog.enabled?.includes(code);
  const deliveryOff = !channels.some(enabled);
  const headings = [
    t('Accounts', 'Comptes'),
    t('Verified phones', 'Tél. vérifiés'),
    t('Eligible people', 'Personnes éligibles')
  ];
  const ready =
    !!query.data && priorities.length && selected.length && filter.countries?.length && catalog.routes?.HOME;

  async function save(event) {
    event.preventDefault();
    if (!canWrite || lock.current || !ready) return;
    lock.current = true;
    setBusy(true);
    setError('');
    let plan;
    try {
      plan = buildPlan(
        {
          name,
          messages: copies,
          maxPeople: cap,
          mode: 'INTERNAL',
          goal: null,
          recurring,
          windowDays: days,
          controlPercent: holdout,
          endAt: expiry + 'T23:59:59Z'
        },
        { filter, topic: 'TIPS', locale, appReturn: levels.filter((p) => priorities.includes(p)) },
        selected,
        catalog,
        Date.now(),
        t
      );
      const run = await intent('create', plan, async (payload, key) => {
        const saved = await growth.create(payload, key);
        if (!saved?.id) throw new TypeError('Missing draft identifier');
        return saved;
      });
      onCreated(run.id);
    } catch (err) {
      setError(
        !plan
          ? err.message
          : err.status && err.status < 500
            ? t('Check the draft and refresh campaign settings.', 'Vérifiez le brouillon et actualisez les réglages.')
            : t(
                'Could not confirm the draft. Check Campaigns before retrying.',
                'Brouillon non confirmé. Vérifiez les campagnes avant de réessayer.'
              )
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save}>
      <fieldset disabled={busy} className={s.stack}>
        <section className={s.card}>
          <div className={s.between}>
            <div>
              <h2>{t('Bring customers back to the app', 'Inviter les clients à rouvrir l’appli')}</h2>
              <p>
                {t(
                  'Track new push registrations separately from app visits.',
                  'Suivez séparément les nouveaux enregistrements push et les visites.'
                )}
              </p>
            </div>
            <div className={s.row}>
              {query.data && <small>{date(query.data.asOf)}</small>}
              <button type="button" className="btn-neutral btn-sm" onClick={query.retry}>
                {t('Refresh', 'Actualiser')}
              </button>
            </div>
          </div>
          <div className={s.fields}>
            {catalog.markets?.length ? (
              <CountryField
                filter={filter}
                catalog={catalog}
                apply={setFilter}
                placeholder={t('All markets', 'Tous les pays')}
              />
            ) : (
              <p>
                {t('No markets enabled. Preview covers all countries.', 'Aucun pays activé. Aperçu de tous les pays.')}
              </p>
            )}
            <ActionField
              options={catalog.actions}
              value={filter.lastSuccess}
              label={t('Last successful product', 'Dernier produit utilisé avec succès')}
              onChange={(lastSuccess) => {
                const next = { ...filter };
                if (lastSuccess) next.lastSuccess = lastSuccess;
                else delete next.lastSuccess;
                setFilter(next);
              }}
            />
            <label>
              {t('Message language', 'Langue du message')}
              <select value={locale} onChange={(e) => setLocale(e.target.value)}>
                <option value="fr">Français</option>
                <option value="en">English</option>
              </select>
            </label>
          </div>
          <div className={s.channels}>
            {channels.map((code) => (
              <label key={code}>
                <input
                  type="checkbox"
                  checked={selected.includes(code)}
                  disabled={selected.length === 1 && selected.includes(code)}
                  onChange={() => {
                    const next = toggle(selected, code);
                    setSelected(channels.filter((channel) => next.includes(channel)));
                  }}
                />
                <span>
                  {label(code)}
                  <small>
                    <ChannelStatus data={readiness?.data} channel={code} />
                  </small>
                </span>
              </label>
            ))}
          </div>
          <div className={s.between}>
            <small>
              {t('One invitation per person', 'Une invitation par personne')} · {selected.map(label).join(' → ')}
              {' · '}
              {t('First eligible channel only', 'Premier canal éligible uniquement')}
            </small>
            {deliveryOff && (
              <b role="status">{canWrite ? t('Delivery off · Drafts only', 'Envoi désactivé · Brouillons uniquement') : t('Delivery off', 'Envoi désactivé')}</b>
            )}
          </div>
        </section>

        <section className={s.card}>
          <div className={s.between}>
            <h3>{t('Choose priorities', 'Choisir les priorités')}</h3>
            <button type="button" className={s.link} onClick={() => setPriorities(levels)}>
              {t('Select all', 'Tout sélectionner')}
            </button>
          </div>
          {!query.data ? (
            <ReadState query={query} />
          ) : (
            <>
              <div className={styles.numbers} aria-live="polite">
                <div>
                  <small>
                    {t('Missing push', 'Sans push')}
                    <GrowthInfo term="missingPush" label={t('Missing push', 'Sans push')} />
                  </small>
                  <strong>{n(totals.missing)}</strong>
                </div>
                <div>
                  <small>{t('Selected accounts', 'Comptes sélectionnés')}</small>
                  <strong>{n(totals.accounts)}</strong>
                </div>
                <div>
                  <small>
                    {t('Eligible people', 'Personnes éligibles')}
                    <GrowthInfo term="returnEligible" label={t('Eligible people', 'Personnes éligibles')} />
                  </small>
                  <strong>{n(totals.eligible)}</strong>
                </div>
              </div>
              {totals.failedRetiredPush !== undefined && (
                <small>
                  {t(
                    'Accounts without push after a failed push to a retired token',
                    'Comptes sans push après un échec sur un jeton désactivé'
                  )}{' '}
                  · {n(totals.failedRetiredPush)}
                </small>
              )}
              <table className={styles.priorities} aria-label={t('Return priorities', 'Priorités de retour')}>
                <thead>
                  <tr>
                    <th scope="col">{t('Priority', 'Priorité')}</th>
                    {headings.map((title) => (
                      <th scope="col" key={title}>
                        {title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={row.priority} data-selected={priorities.includes(row.priority)}>
                      <th scope="row">
                        <label className={s.check}>
                          <input
                            type="checkbox"
                            checked={priorities.includes(row.priority)}
                            onChange={() => setPriorities(toggle(priorities, row.priority))}
                          />
                          <span className={styles.rank}>{i + 1}</span>
                          {label(row.priority)}
                        </label>
                      </th>
                      {[row.accounts, row.verifiedPhones, row.eligible].map((value, index) => (
                        <td key={headings[index]}>
                          <small aria-hidden="true">{headings[index]}</small>
                          {index === 0 && totals.missing > 0 && (
                            <span className={styles.share} aria-hidden="true">
                              <i style={{ width: (100 * row.accounts) / totals.missing + '%' }} />
                            </span>
                          )}
                          {n(value)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className={s.between}>
                <div className={s.tags}>
                  {selected.map((code) => (
                    <span key={code}>
                      {label(code)} · {n(totals.routes[code])}
                    </span>
                  ))}
                </div>
                <small>{t('Before the cap and control group', 'Avant plafond et groupe témoin')}</small>
              </div>
              {noReach && (
                <div className={s.note}>
                  <p role="status">
                    {!canWrite || !publicHome
                      ? t('No eligible invitations yet.', 'Aucune invitation éligible pour le moment.')
                      : t(
                          'No eligible invitations yet. Save a draft for later or use the public invitation below.',
                          'Aucune invitation éligible pour le moment. Enregistrez un brouillon ou utilisez l’invitation publique ci-dessous.'
                        )}
                  </p>
                  {canWrite && publicHome && <PublicInvitation key={copyKey} locale={locale} theme={theme} home={publicHome} />}
                </div>
              )}
              <details>
                <summary>{t('How accounts qualify', 'Critères d’éligibilité')}</summary>
                <p>
                  {t(
                    'None of the person’s accounts has a current or recovered push token. Eligibility requires Tips permission for the channel and language. Verified contacts can overlap and do not imply consent.',
                    'Aucun compte de la personne ne possède de jeton push actuel ou récupéré. Il faut un consentement aux conseils pour ce canal et cette langue. Les coordonnées vérifiées peuvent se chevaucher et ne valent pas consentement.'
                  )}
                </p>
                <p>
                  {t(
                    'An account joins this group when its last push token is retired. A failed push can still leave a private announcement. Contact limits and observation windows still apply, including 30 days for long absences.',
                    'Le total inclut les comptes dont le dernier jeton a été désactivé. Une annonce privée peut rester visible après un échec du push. Les limites de contact et les périodes d’observation restent en vigueur, dont 30 jours pour les absences prolongées.'
                  )}
                </p>
                <p>
                  {t(
                    'Completed customer transactions count on distinct UTC dates, excluding refunds. Within a priority, we rank by successful days, recent activity and number of successes.',
                    'Les transactions client réussies comptent par date UTC distincte, hors remboursements. Pour chaque priorité, le classement tient compte des jours de réussite, de la récence et du nombre de réussites.'
                  )}
                </p>
                <p>
                  {t(
                    'We skip the first 72 hours after signup, mobile activity in the last 7 days and pending or attempted invitations in the last 30 days. A return or a new push registration can stop a queued invitation.',
                    'Sont exclus les comptes de moins de 72 h, l’activité mobile des 7 derniers jours et les invitations en attente ou tentées dans les 30 derniers jours. Un retour ou un nouveau jeton push peut arrêter un envoi en attente.'
                  )}
                </p>
              </details>
            </>
          )}
        </section>

        {canWrite && (<section className={s.card}>
          <div className={s.between}>
            <h3>{t('Prepare invitations', 'Préparer les invitations')}</h3>
            <label>
              {t('Message idea', 'Idée de message')}
              <select value={theme} onChange={(e) => setTheme(e.target.value)}>
                <option value="wallet">{t('Wallet options', 'Portefeuille')}</option>
                <option value="cards">{t('Virtual cards', 'Cartes virtuelles')}</option>
                <option value="bills">{t('Bill payments', 'Factures')}</option>
                <option value="everyday">{t('Everyday services', 'Services du quotidien')}</option>
              </select>
            </label>
          </div>
          <small>
            {t(
              'Changing the message idea does not change the audience.',
              'Le choix du message ne modifie pas l’audience.'
            )}
          </small>
          <div className={s.fields + ' ' + styles.settings}>
            <label>
              {t('Campaign name', 'Nom de campagne')}
              <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              {t('Maximum people, including control', 'Plafond, témoins inclus')}
              <input type="number" min="1" max="50000" required value={cap} onChange={(e) => setCap(e.target.value)} />
            </label>
            <label>
              {t('Control group (%)', 'Groupe témoin (%)')}
              <input
                type="number"
                min="0"
                max="50"
                required
                value={holdout}
                onChange={(e) => setHoldout(e.target.value)}
              />
            </label>
            <label>
              {t('Measure results for (days)', 'Durée du suivi (jours)')}
              <input type="number" min="1" max="30" required value={days} onChange={(e) => setDays(e.target.value)} />
            </label>
            <label>
              {t('Campaign ends (UTC)', 'Fin de campagne (UTC)')}
              <input type="date" required value={expiry} onChange={(e) => setExpiry(e.target.value)} />
            </label>
          </div>
          <label className={s.check}>
            <input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} />
            {t(
              'Include newly eligible people until expiry, within this cap',
              'Inclure les nouvelles personnes éligibles jusqu’à expiration, dans cette limite'
            )}
          </label>
          {channels
            .filter((c) => selected.includes(c))
            .map((channel) => (
              <details key={channel}>
                <summary>
                  {label(channel)} · {copies[channel].subject}
                </summary>
                <CopyFields
                  channel={channel}
                  copy={copies[channel]}
                  catalog={catalog}
                  locale={locale}
                  topic="TIPS"
                  homeOnly
                  change={(patch) =>
                    setEdits((old) => ({
                      ...old,
                      [copyKey]: { ...copies, [channel]: { ...copies[channel], ...patch } }
                    }))
                  }
                />
              </details>
            ))}
          {!deliveryOff && selected.some((c) => !enabled(c)) && (
            <small className={s.note}>
              {t(
                'A selected channel is disabled. Save a draft now, or deselect disabled channels before saving to use only active ones.',
                'Un canal sélectionné est désactivé. Enregistrez un brouillon ou décochez les canaux désactivés avant d’enregistrer pour utiliser les canaux actifs.'
              )}
            </small>
          )}
          {selected.includes('WHATSAPP') && (
            <small>
              {t(
                'WhatsApp needs an approved marketing template for this text and language. Submit it from the saved draft.',
                'WhatsApp exige un modèle marketing approuvé pour ce texte et cette langue. Soumettez-le depuis le brouillon.'
              )}
            </small>
          )}
          {error && <p role="alert">{error}</p>}
          <div className={s.between}>
            <small>
              {!catalog.routes?.HOME
                ? t('Configure the Home link first.', 'Configurez le lien d’accueil.')
                : !filter.countries?.length || !priorities.length
                  ? t('Choose a country and priority to save.', 'Choisissez un pays et une priorité.')
                  : t(
                      'Saving sends nothing. A Super Admin reviews launch.',
                      'Aucun envoi à l’enregistrement. Un super admin valide le lancement.'
                    )}
            </small>
            <button className="btn-primary" type="submit" disabled={!ready || busy}>
              {t('Save draft', 'Enregistrer le brouillon')}
            </button>
          </div>
        </section>)}
        {canWrite && !noReach && publicHome && (
          <details className={s.card}>
            <summary>
              {t('Public invitation for social channels', 'Invitation publique pour les réseaux sociaux')}
            </summary>
            <PublicInvitation key={copyKey} locale={locale} theme={theme} home={publicHome} />
          </details>
        )}
      </fieldset>
    </form>
  );
}
