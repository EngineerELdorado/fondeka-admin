import { useCallback, useRef, useState } from 'react';
import { CountrySelect } from '@/components/CountrySelect';
import { pairReady } from '@/lib/growth';
import {
  checkedSimulation,
  checkedSummary,
  isPolicy,
  limits,
  limitMinimum,
  pairPush,
  limitValues,
  limitChanges,
  moveChannel,
  orderedRules,
  previewBody,
  ruleChanges
} from '@/lib/growth-automation';
import { Dialog, growth, ReadState, useRead } from './shared';
import { AutomationBudget, Channels, Differences, State, useAutomationLabels } from './AutomationFacts';
import { Simulation } from './AutomationPreview';
import a from './automation.module.css';
import s from './growth.module.css';

function LimitFields({ values, change }) {
  const { t, name } = useAutomationLabels();
  return (
    <div className={s.stack}>
      <div className={s.fields}>
        {Object.keys(values).map((key) => (
          <label key={key}>
            {name(key)}
            <input
              type="number"
              inputMode="numeric"
              min={limitMinimum(key)}
              max={limits[key]}
              required
              value={values[key]}
              onChange={(event) => change({ ...values, [key]: event.target.value })}
            />
            <small>
              {limitMinimum(key)} – {limits[key]}
            </small>
          </label>
        ))}
      </div>
      {values.emailDailyLimit != null && (
        <div className={s.note}>
          <b>{t('Manual and automated Growth email', 'E-mails Growth manuels et automatisés')}</b>
          <small>
            {t(
              'Manual and automated campaigns share one rolling 24-hour limit. Set it to zero to pause Growth email. Service email continues.',
              'Les campagnes manuelles et automatiques partagent un plafond sur 24 h glissantes. À zéro, les e-mails Growth sont suspendus. Les e-mails de service continuent.'
            )}
          </small>
          <small>
            {t(
              'The email gap applies to both the person and the address. Exports and unconfirmed sends count. After a TV, bill or referral reminder, the minimum contact gap also applies.',
              'Le délai entre e-mails s’applique à la personne et à son adresse. Les exports et les envois incertains comptent. Après un rappel TV, de facture ou de parrainage, le délai minimum entre contacts s’applique aussi.'
            )}
          </small>
        </div>
      )}
      <small>
        {t(
          'Shared across strategies. Growth contacts, exports and recorded bill reminders count. Service alerts and holdouts are excluded.',
          'Limites communes aux stratégies. Les contacts Growth, exports et rappels de facture enregistrés comptent. Les alertes de service et les témoins sont exclus.'
        )}
      </small>
      <details>
        <summary>{t('How cooldown works', 'Fonctionnement de la pause')}</summary>
        <p>
          {t(
            'A successful transaction resets unanswered attempts. The minimum gap and 30-day cap still apply. The cooldown starts at the last attempt reaching the threshold. Changing its length recalculates past contacts.',
            'Une transaction réussie remet les tentatives sans réussite à zéro. L’intervalle minimum et la limite sur 30 jours restent actifs. La pause commence à la tentative atteignant le seuil. Sa durée est recalculée sur les contacts passés.'
          )}
        </p>
        <p>
          {t(
            'A timeout counts as a contact. After cooldown the person still needs fresh permission activity or intent, current consent and a qualifying event.',
            'Une tentative sans réponse du fournisseur compte. Après la pause, il faut encore un consentement valide, un événement éligible et une mise à jour des préférences ou un signe d’intérêt récent.'
          )}
        </p>
      </details>
    </div>
  );
}

function StrategyFields({ strategy, rule, change, info, original, markets, recommendPair }) {
  const { t, name, audience, goal, locale } = useAutomationLabels();
  const [language, setLanguage] = useState(locale === 'fr' ? 'fr' : 'en');
  const copy = info.messages?.[language];
  const marketChanged = rule.markets.slice().sort().join() !== original.markets.slice().sort().join();
  const canPair = info.supported.includes('PUSH') && info.supported.includes('ANNOUNCEMENT');
  const available = [...rule.channels, ...info.supported.filter((channel) => !rule.channels.includes(channel))].filter(
    (code) => !rule.pushWithAnnouncement || code !== 'ANNOUNCEMENT'
  );
  const allowed = new Set(markets);
  const codes = [...new Set([...markets, ...original.markets])];
  const countries = new Intl.DisplayNames([locale], { type: 'region' });
  const records = codes
    .filter((code) => /^[A-Z]{2}$/.test(code))
    .map((alpha2Code) => ({ alpha2Code, name: countries.of(alpha2Code) }));
  return (
    <>
      <div>
        <p>{audience(strategy)}</p>
        <small>
          {name(info.topic)} · {goal(strategy, info)}
        </small>
        {['FUNDING_HELP', 'LONG_ABSENCE', 'MISSED_ROUTINE'].includes(strategy) && (
          <small>
            {t('Verify the trusted event source before enabling.', 'Vérifiez la source des événements avant activation.')}
          </small>
        )}
      </div>
      <div className={s.between}>
        <label className={a.check}>
          <input
            type="checkbox"
            checked={rule.enabled}
            onChange={(event) => change({ ...rule, enabled: event.target.checked })}
          />
          {t('Enable strategy', 'Activer la stratégie')}
        </label>
        <State enabled={rule.enabled} />
      </div>
      <div className={s.field}>
        <label htmlFor="automation-markets">{t('Countries', 'Pays')}</label>
        <CountrySelect
          id="automation-markets"
          aria-label={t('Countries', 'Pays')}
          multiple
          portal={false}
          records={records.length ? records : undefined}
          emptyLabel={t('Choose countries', 'Choisir les pays')}
          value={rule.markets}
          onChange={(event) => change({ ...rule, markets: Array.from(event.target.selectedOptions, (option) => option.value) })}
        />
        {rule.markets.some((code) => !allowed.has(code)) && (
          <small>
            {t('Check country availability in the dry run.', 'Vérifiez la disponibilité des pays dans la simulation.')}
          </small>
        )}
      </div>
      <div>
        <h3>{t('Channel priority', 'Ordre des canaux')}</h3>
        <small>
          {t(
            'The first eligible channel wins. No fallback after assignment.',
            'Le premier canal éligible est retenu. Aucun autre essai après attribution.'
          )}
        </small>
        {canPair && (
          <div className={s.note}>
            <label className={a.check}>
              <input
                type="checkbox"
                checked={!!rule.pushWithAnnouncement}
                onChange={(event) => change(pairPush(rule, event.target.checked))}
              />
              {name('PUSH_PAIR')}
              {recommendPair && <small>{t('Recommended', 'Recommandé')}</small>}
            </label>
            <small>
              {t(
                'Push takes priority. Each eligible recipient also gets a private copy in the app. It counts as one contact and needs no separate announcement opt-in.',
                'Le push passe en premier. Chaque destinataire éligible reçoit aussi une copie privée dans l’application. Cela compte pour un seul contact, sans accord supplémentaire pour l’annonce.'
              )}
            </small>
          </div>
        )}
        <div className={a.channels}>
          {available.map((channel, index) => {
            const selected = rule.channels.includes(channel);
            const stale =
              marketChanged || (channel === 'PUSH' && !!rule.pushWithAnnouncement !== !!original.pushWithAnnouncement);
            const status = !info.supported.includes(channel) ? 'UNSUPPORTED' : stale ? null : info.channels[channel];
            return (
              <div key={channel} data-chosen={selected}>
                <label className={a.check}>
                  <input
                    type="checkbox"
                    checked={selected}
                    aria-label={name(channel)}
                    onChange={(event) =>
                      change(channel === 'PUSH' && event.target.checked && canPair ? pairPush(rule, true) : {
                        ...rule,
                        ...(channel === 'PUSH' && !event.target.checked && { pushWithAnnouncement: false }),
                        channels: event.target.checked
                          ? [...rule.channels, channel]
                          : rule.channels.filter((item) => item !== channel)
                      })
                    }
                  />
                  {selected && <span className={a.rank}>{index + 1}</span>}
                  {name(channel)}
                </label>
                {selected && (
                  <div className={s.row}>
                    {[-1, 1].map((delta) => (
                      <button
                        type="button"
                        className="btn-neutral btn-sm"
                        key={delta}
                        disabled={index + delta < 0 || index + delta >= rule.channels.length}
                        aria-label={name(channel) + ' · ' + (delta < 0 ? t('Move up', 'Monter') : t('Move down', 'Descendre'))}
                        onClick={() => change({ ...rule, channels: moveChannel(rule.channels, index, delta) })}
                      >
                        {delta < 0 ? '↑' : '↓'}
                      </button>
                    ))}
                  </div>
                )}
                {selected && (
                  <small>
                    {status ? name(status) : t('Run a preview to check readiness', 'Simulez pour vérifier la disponibilité')}
                  </small>
                )}
              </div>
            );
          })}
        </div>
        {rule.channels.includes('SMS') && (
          <small>
            {t(
              'Use SMS only for explicitly requested airtime reminders.',
              'Réservez les SMS aux rappels de crédit demandés explicitement.'
            )}
          </small>
        )}
        {rule.channels.includes('WHATSAPP') && (
          <small>
            {t('WhatsApp requires Meta approval before sending.', 'WhatsApp exige la validation de Meta avant envoi.')}
          </small>
        )}
      </div>
      <details>
        <summary>{t('Message and destination', 'Message et destination')}</summary>
        <div className={s.segment}>
          {['en', 'fr'].map((code) => (
            <button type="button" key={code} aria-pressed={language === code} onClick={() => setLanguage(code)}>
              {name(code)}
            </button>
          ))}
        </div>
        {copy ? (
          <div className={s.note} lang={language}>
            <b>{copy.subject}</b>
            <p>{copy.body}</p>
            <small>
              {copy.route}
              {copy.template ? ' · ' + copy.template : ''}
            </small>
          </div>
        ) : (
          <small>{t('Message unavailable', 'Message indisponible')}</small>
        )}
      </details>
    </>
  );
}

function Confirmation({ summary, decision, save, back, busy, error }) {
  const { t, name, channelName } = useAutomationLabels();
  const { policy, readiness } = summary;
  const { key, patch } = decision;
  const master = !key && patch.enabled != null;
  const stopping = patch.enabled === false;
  const next = key
    ? { ...policy, strategies: { ...policy.strategies, [key]: { ...policy.strategies[key], ...patch } } }
    : { ...policy, ...patch };
  const active = orderedRules(policy.strategies).filter((strategy) => policy.strategies[strategy].enabled);
  const action = master
    ? stopping
      ? t('Stop automation', 'Arrêter l’automatisation')
      : t('Turn on automation', 'Activer l’automatisation')
    : key
      ? t('Save strategy', 'Enregistrer la stratégie')
      : t('Save limits', 'Enregistrer les limites');
  return (
    <div className={s.stack}>
      <h3>
        {t('Review changes', 'Vérifier les modifications')} · v{policy.version}
      </h3>
      <Differences before={policy} after={next} />
      {policy.version === 0 && (
        <small>
          {t(
            'This first save records the entire policy under your admin ID.',
            'Ce premier enregistrement associe toute la configuration à votre identifiant administrateur.'
          )}
        </small>
      )}
      {master && !stopping && (
        <>
          <b>
            <AutomationBudget settings={summary} />
          </b>
          {active.length ? (
            active.map((strategy) => (
              <div key={strategy}>
                <b>
                  {name(strategy)} · {policy.strategies[strategy].markets.join(', ')}
                </b>
                <Channels info={readiness[strategy]} rule={policy.strategies[strategy]} />
              </div>
            ))
          ) : (
            <p>{t('No strategies enabled yet.', 'Aucune stratégie activée pour le moment.')}</p>
          )}
          <p>
            {t(
              'The worker can enroll eligible people and send without another approval. Verify consent, links and service availability first.',
              'Le service peut inclure les personnes éligibles et envoyer sans nouvelle validation. Vérifiez le consentement, les liens et la disponibilité du service.'
            )}
          </p>
        </>
      )}
      {key && patch.enabled && (
        <small>
          {next.strategies[key].markets.join(', ')} ·{' '}
          {next.strategies[key].channels.map((code) => channelName(next.strategies[key], code)).join(' → ')}
        </small>
      )}
      {key && !policy.enabled && next.strategies[key].enabled && (
        <p>
          {t(
            'Automation stays off until you turn it on separately.',
            'L’automatisation reste désactivée jusqu’à son activation séparée.'
          )}
        </p>
      )}
      {key && policy.enabled && next.strategies[key].enabled && (
        <p>
          {t(
            'Automation is on. These rules can go live at the next run.',
            'Automatisation active. Ces règles peuvent s’appliquer dès la prochaine exécution.'
          )}
        </p>
      )}
      {patch.pushWithAnnouncement != null && (
        <p>
          {t(
            'Changing the pairing retires queued pushes for this strategy.',
            'Changer cette association retire les push en attente pour cette stratégie.'
          )}
        </p>
      )}
      {stopping ||
      (key &&
        ['channels', 'markets'].some(
          (field) => patch[field] && policy.strategies[key][field].some((value) => !patch[field].includes(value))
        )) ? (
        <p>
          {t(
            'Affected queued messages will be retired permanently. A delivery already in progress may finish. Manual campaigns and service alerts continue.',
            'Les envois concernés en attente seront retirés définitivement. Un envoi en cours peut aboutir. Les campagnes manuelles et alertes de service continuent.'
          )}
        </p>
      ) : null}
      {(patch.emailDailyLimit != null || patch.emailMinGapDays != null) && (
        <strong>
          {patch.emailDailyLimit === 0
            ? t(
                'This pauses all manual and automated Growth email.',
                'Tous les e-mails Growth manuels et automatisés seront suspendus.'
              )
            : t(
                'Email changes also apply to manual Growth campaigns.',
                'Ces limites s’appliquent aussi aux campagnes Growth manuelles.'
              )}
        </strong>
      )}
      {!master && !key && (
        <p>
          {t(
            'New limits apply to all strategies and existing contact history.',
            'Ces limites s’appliquent à toutes les stratégies et à l’historique des contacts.'
          )}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className={s.between}>
        <button type="button" className="btn-neutral" disabled={busy} onClick={back}>
          {t('Back', 'Retour')}
        </button>
        <button type="button" className={stopping ? 'btn-danger' : 'btn-primary'} disabled={busy} onClick={save}>
          {busy
            ? t('Saving…', 'Enregistrement…')
            : error
              ? t('Retry same change', 'Réessayer la même modification')
              : t('Confirm · ', 'Confirmer · ') + action}
        </button>
      </div>
    </div>
  );
}

async function latestSettings(signal) {
  return checkedSummary(await growth.automation(signal));
}

function Conflict({ policy, done }) {
  const { t } = useAutomationLabels();
  const current = useRead(latestSettings);
  return (
    <div className={s.stack}>
      <p role="alert">
        {t(
          'Settings changed. Review the saved policy before editing again.',
          'Les paramètres ont changé. Vérifiez la version enregistrée avant toute modification.'
        )}
      </p>
      {current.data ? (
        <>
          <h3>
            v{policy.version} → v{current.data.policy.version}
          </h3>
          <Differences before={policy} after={current.data.policy} />
          <button className="btn-primary" onClick={done}>
            {t('Return to saved settings', 'Revenir aux paramètres enregistrés')}
          </button>
        </>
      ) : (
        <ReadState query={current} />
      )}
    </div>
  );
}

export function AutomationEditor({ mode, initial, intent, progress, health, catalog, saved, reload, close }) {
  const { t, name } = useAutomationLabels();
  const [summary, setSummary] = useState(initial);
  const { policy, readiness } = summary;
  const strategy = Object.hasOwn(policy.strategies, mode) ? mode : null;
  const [rule, setRule] = useState(() => {
    const saved = strategy && policy.strategies[strategy];
    return saved && !saved.channels.length && catalog?.pushWithAnnouncementAvailable === true
      ? pairPush(saved, true)
      : saved;
  });
  const [values, setValues] = useState(() => limitValues(policy));
  const [proposal, setProposal] = useState(() => (mode === 'preview' ? {} : null));
  const [decision, setDecision] = useState(() =>
    mode === 'master' ? { key: null, patch: { expectedVersion: policy.version, enabled: !policy.enabled } } : null
  );
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const simulate = useCallback(async (signal) => checkedSimulation(await growth.automationPreview(proposal, signal)), [proposal]);
  const preview = useRead(proposal ? simulate : null);
  const outdated = conflict || preview.error?.status === 409;
  const changedLimits = Object.keys(values).some((k) => values[k] !== String(policy[k]));
  const original = policy.strategies[strategy];
  const changedRule =
    strategy &&
    (rule.enabled !== original.enabled ||
      !!rule.pushWithAnnouncement !== !!original.pushWithAnnouncement ||
      rule.channels.join() !== original.channels.join() ||
      rule.markets.slice().sort().join() !== original.markets.slice().sort().join());
  const reviewingLimits = decision && !decision.key && decision.patch.enabled == null;
  const title = mode === 'limits' || reviewingLimits
    ? t('Contact limits', 'Limites de contact')
    : strategy ? name(strategy) : t('Automation', 'Automatisation');
  function review(key) {
    setError('');
    try {
      const patch = key ? ruleChanges(policy, key, rule, readiness[key].supported, t) : limitChanges(policy, values, t);
      if (!patch) throw Error(t('No changes to save.', 'Aucune modification à enregistrer.'));
      setDecision({ key, patch });
    } catch (e) {
      setError(e.message);
    }
  }
  function run() {
    setError('');
    try {
      setProposal(previewBody(summary, strategy, rule, values, t));
    } catch (e) {
      setError(e.message);
    }
  }
  async function save() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    const { key, patch } = decision;
    try {
      const next = await intent('automation:' + (key || 'policy'), patch, async (body, id) => {
        const updated = await growth.updateAutomation(key, body, id);
        if (!isPolicy(updated) || updated.version !== body.expectedVersion + 1) throw Error('Invalid settings response');
        return updated;
      });
      saved(next);
      if (mode === 'master' || (key && !changedLimits)) {
        close();
        return;
      }
      // Keep the other draft. Only a successful PATCH can advance the saved version.
      setDecision(null);
      setSummary({
        ...summary,
        policy: next,
        readiness: key ? { ...readiness, [key]: { ...readiness[key], channels: {} } } : readiness
      });
      if (key) setRule(next.strategies[key]);
      else setValues(limitValues(next));
      setNotice(t('Saved version ', 'Version enregistrée ') + next.version);
      if (!key && !changedRule) setProposal({});
    } catch (e) {
      if (e.status === 409) setConflict(true);
      else
        setError(
          e.status >= 400 && e.status < 500
            ? t(
                'Change rejected. Check your settings and permissions.',
                'Modification refusée. Vérifiez les paramètres et vos droits.'
              )
            : t(
                'Save unconfirmed. Retry this same change to check it safely.',
                'Enregistrement incertain. Réessayez la même modification en toute sécurité.'
              )
        );
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  function dismiss() {
    if (outdated) reload();
    close();
  }
  const step = outdated ? 'conflict' : decision ? 'confirm' : proposal ? 'preview' : 'edit';
  return (
    <Dialog key={step} heading={proposal ? t('Dry run', 'Simulation') : title} close={dismiss} busy={busy} compact={!!decision}>
      {notice && <small role="status">{notice}</small>}
      {outdated ? (
        <Conflict policy={policy} done={dismiss} />
      ) : decision ? (
        <Confirmation
          summary={summary}
          decision={decision}
          busy={busy}
          save={save}
          error={error}
          back={() => {
            if (mode === 'master') close();
            else {
              setDecision(null);
              setError('');
            }
          }}
        />
      ) : proposal ? (
        <div className={s.stack}>
          {mode !== 'preview' && (
            <button className={s.link} onClick={() => setProposal(null)}>
              {t('← Back to settings', '← Retour aux paramètres')}
            </button>
          )}
          {preview.data ? (
            <Simulation data={preview.data} progress={progress} health={health} proposal={proposal} />
          ) : (
            <ReadState query={preview} />
          )}
          <div className={s.row}>
            {preview.data && changedRule && (
              <button
                className="btn-primary"
                onClick={() => {
                  setProposal(null);
                  review(strategy);
                }}
              >
                {t('Review strategy', 'Vérifier la stratégie')}
              </button>
            )}
            {preview.data && changedLimits && (
              <button
                className="btn-neutral"
                onClick={() => {
                  setProposal(null);
                  review(null);
                }}
              >
                {t('Review limits', 'Vérifier les limites')}
              </button>
            )}
            <button className="btn-neutral" onClick={close}>
              {t('Done', 'Terminer')}
            </button>
          </div>
        </div>
      ) : (
        <div className={s.stack}>
          {strategy ? (
            <>
              <StrategyFields
                strategy={strategy}
                rule={rule}
                original={original}
                info={readiness[strategy]}
                recommendPair={catalog?.pushWithAnnouncementAvailable === true && pairReady(health)}
                change={setRule}
                markets={health?.markets?.length ? health.markets : catalog?.markets || []}
              />
              <details>
                <summary>
                  {t('Shared contact limits', 'Limites de contact communes')}
                  {changedLimits ? ' •' : ''}
                </summary>
                <LimitFields values={values} change={setValues} />
              </details>
            </>
          ) : (
            <LimitFields values={values} change={setValues} />
          )}
          {error && <p role="alert">{error}</p>}
          {changedRule && changedLimits && (
            <small>
              {t(
                'Simulate together. Review and save each change separately.',
                'Simulez ensemble. Vérifiez et enregistrez chaque modification séparément.'
              )}
            </small>
          )}
          {notice && (
            <small>
              {t(
                'Review the remaining changes with a new dry run.',
                'Vérifiez les modifications restantes avec une nouvelle simulation.'
              )}
            </small>
          )}
          <div className={s.row}>
            <button className="btn-primary" onClick={run}>
              {t('Preview changes', 'Simuler')}
            </button>
            {changedRule && (
              <button className="btn-neutral" onClick={() => review(strategy)}>
                {t('Review strategy', 'Vérifier la stratégie')}
              </button>
            )}
            {changedLimits && (
              <button className="btn-neutral" onClick={() => review(null)}>
                {t('Review limits', 'Vérifier les limites')}
              </button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}
