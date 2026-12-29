import { useCallback, useMemo, useEffect, useRef, useState } from 'react';
import {
  appReturnTotals,
  experimentSummary,
  percent,
  campaignActions,
  parseBatch,
  userExportPayload,
  planChannels
} from '@/lib/growth';
import {
  Dialog,
  downloadCsv,
  FilterSummary,
  growth,
  readAppReturn,
  ReadState,
  Table,
  useGrowth,
  useRead
} from './shared';
import { Filters } from './Filters';
import { DeliveryStatus } from './Readiness';
import { ExportPreview, useExportPreview } from './UserExport';
import { Message, Reach, useReach } from './Audience';
import { ConsentReport } from './ConsentReport';
import { EmailReach } from './EmailReach';
import s from './growth.module.css';

function Batch({ id }) {
  const { t, n } = useGrowth();
  const feedback = !id;
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function submit(event) {
    event.preventDefault();
    if (lock.current) return;
    let rows;
    try {
      rows = parseBatch(text, feedback, t);
    } catch (error) {
      setError(error.message);
      setResult(null);
      return;
    }
    lock.current = true;
    setError('');
    setBusy(true);
    setResult(null);
    try {
      const response = feedback ? await growth.feedback(rows) : await growth.preflight(id, rows);
      if (!feedback && (!Array.isArray(response.eligible) || response.eligible.some((ref) => !rows.includes(ref)))) throw Error();
      setResult(response);
      setText('');
    } catch (err) {
      setError(
        feedback
          ? t(
              'Import incomplete. Verify the input and replay the same event IDs.',
              'Import incomplet. Vérifiez les données et réutilisez les mêmes identifiants.'
            )
          : t(
              'Preflight failed. Stop dispatch and check the exported references.',
              'Contrôle impossible. Arrêtez l’envoi et vérifiez les références exportées.'
            )
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <form className={s.stack} onSubmit={submit} autoComplete="off">
      <p>
        {feedback
          ? t(
              'Import 1–500 provider outcomes. Set member to the channel’s contact_ref, email_ref or phone_ref and reuse event IDs on retry.',
              'Importez 1 à 500 résultats. Utilisez contact_ref, email_ref ou phone_ref pour member et réutilisez les identifiants en cas de nouvelle tentative.'
            )
          : t(
              'Immediately before external dispatch, check 1–500 exported references. Only returned references may proceed. Use a stable send ID per reference and enforce suppressions and quiet hours.',
              'Juste avant l’envoi externe, vérifiez 1 à 500 références. Utilisez uniquement celles renvoyées, avec un identifiant stable par envoi. Respectez les désinscriptions et horaires.'
            )}
      </p>
      <label>
        {feedback
          ? t('Feedback JSON', 'Résultats JSON')
          : t('Contact references · JSON array', 'Références de contact · tableau JSON')}
        <textarea
          disabled={busy}
          rows={4}
          spellCheck={false}
          required
          value={text}
          placeholder={
            feedback
              ? '[{"channel":"EMAIL","eventId":"platform.12345","member":"<contact_ref>","outcome":"OPT_OUT"}]'
              : '["<contact_ref>"]'
          }
          onChange={(e) => {
            setText(e.target.value);
            setResult(null);
            setError('');
          }}
        />
      </label>
      {feedback && <small>ACCEPTED · DELIVERED · FAILED · BOUNCED · COMPLAINT · OPT_OUT</small>}
      {error && <p role="alert">{error}</p>}
      <div>
        <button type="submit" className="btn-neutral" disabled={busy || !text.trim()}>
          {feedback ? t('Import feedback', 'Importer les résultats') : t('Check eligibility', 'Vérifier l’éligibilité')}
        </button>
      </div>
      {result && (
        <div role="status">
          {feedback ? (
            t(`${n(result.processed)} records processed.`, `${n(result.processed)} résultats traités.`)
          ) : (
            <label>
              {t('Eligible now', 'Éligibles maintenant')} · {result.eligible.length}
              <textarea readOnly value={JSON.stringify(result.eligible)} rows={4} />
            </label>
          )}
        </div>
      )}
    </form>
  );
}

export function Results({ details }) {
  const { t, label, n, rate, action } = useGrowth();
  const { run, deliveries, outcomes = [], definition, liftPercentagePoints } = details;
  const users = definition.mode === 'USER_CSV';
  const returning = definition.audience?.appReturn;
  const manual = !users && !details.automation;
  const summary = manual ? experimentSummary(outcomes) : null;
  const points = summary ? liftPercentagePoints ?? summary.points : null;
  const signed = (v, digits = 0) => (v > 0 ? '+' : '') + n(v, digits);
  return (
    <section className={s.stack}>
      <div className={s.between}>
        <h3>{t('Results', 'Résultats')}</h3>
        {manual && (
          <small>
            {returning ? t('New push registration', 'Nouvel enregistrement push') : action(definition.goal)} ·{' '}
            {definition.windowDays} {t('days', 'jours')} ·{' '}
            {returning
              ? t('From assignment', 'Depuis l’affectation')
              : t('Time basis · Transaction creation time', 'Base temporelle · Création des transactions')}
          </small>
        )}
      </div>
      {manual && (
        <div className={s.results}>
          <div className={s.stack}>
            {[false, true].map((control) => {
              const row = outcomes.find((r) => r.control === control);
              const value = percent(row?.converted, row?.mature);
              return (
                <div key={String(control)}>
                  <div className={s.between}>
                    <b>{control ? t('Control', 'Témoins') : t('Campaign', 'Campagne')}</b>
                    <strong>{rate(row?.converted, row?.mature)}</strong>
                  </div>
                  <div className={s.track} data-control={control}>
                    <i style={{ width: (value ?? 0) + '%' }} />
                  </div>
                  {returning && (
                    <small>
                      {t('Mobile activity so far', 'Activité mobile à ce jour')} · {n(row ? row.seen : 0)}
                      {' · '}
                      {t('New push registrations so far', 'Nouveaux enregistrements push à ce jour')} ·{' '}
                      {n(row ? row.registered : 0)}
                    </small>
                  )}
                  <small>
                    {returning
                      ? n(row?.converted ?? 0) +
                        ' / ' +
                        n(row?.mature ?? 0) +
                        ' ' +
                        t('registered in complete windows', 'enregistrements sur périodes terminées')
                      : row?.mature
                        ? n(row.converted) + ' / ' + n(row.mature) + ' ' + t('converted', 'conversions')
                        : t('No complete observations', 'Aucune observation complète')}{' '}
                    · {n(row?.assigned ?? 0)} {t('assigned', 'attribués')}
                  </small>
                </div>
              );
            })}
          </div>
          <div className={s.effect}>
            <small>{t('Observed difference', 'Écart observé')}</small>
            <strong data-negative={points < 0}>
              {points == null ? '—' : signed(points, 2) + ' ' + t('points', 'points')}
            </strong>
            <small>
              {summary?.additional != null
                ? signed(summary.additional) + ' ' + t('converting accounts (est.)', 'comptes convertis (est.)')
                : definition.controlPercent === 0
                  ? t('No control group', 'Sans groupe témoin')
                  : t('Waiting for full observation', 'Observation en cours')}
            </small>
          </div>
          <details>
            <summary>{t('How to read results', 'Interpréter les résultats')}</summary>
            <p>
              {returning &&
                t(
                  'Opening the app can leave push disabled. Activity and registrations include ongoing windows. Brief changes can go unobserved, and a return can happen without the invitation. ',
                  'Un client peut ouvrir l’appli sans activer les notifications. Les visites et enregistrements incluent les périodes en cours. Un changement bref peut passer inaperçu et le retour peut se faire sans invitation. '
                )}
              {t(
                'Conversion uses accounts with a full observation window, including missed deliveries. The difference in percentage points covers all channels together. The estimate applies the control rate to the campaign group. Small groups increase uncertainty.',
                'La conversion inclut les comptes suivis sur toute la période, même sans livraison. L’écart en points couvre tous les canaux. L’estimation applique le taux témoin au groupe campagne. Les petits groupes augmentent l’incertitude.'
              )}
            </p>
          </details>
        </div>
      )}
      <div className={s.row}>
        <b>
          {n(run.people)} {t('unique accounts', 'comptes uniques')}
        </b>
        {!users && (
          <small>
            · {n(run.controls)} {t('in control', 'témoins')}
          </small>
        )}
        <small>
          · {n(run.contacts)} {t('channel contacts', 'contacts par canal')}
        </small>
      </div>
      <Table
        caption={t('Channel results', 'Résultats par canal')}
        headers={[t('Channel', 'Canal'), t('State', 'État'), t('Members', 'Membres'), t('Unsubscribed', 'Désinscrits')]}
        rows={deliveries.map((row) => [label(row.channel), label(row.state), n(row.members), n(row.unsubscribed)])}
      />
      {definition.pushWithAnnouncement && (
        <div className={s.note}>
          <strong>{t('Private inbox copies', 'Copies privées dans l’application')}</strong>
          <div className={s.row}>
            <span>
              {t('Published', 'Publiées')} · {n(details.pairedAnnouncements?.published)}
            </span>
            <span>
              {t('Still active', 'Encore actives')} · {n(details.pairedAnnouncements?.active)}
            </span>
          </div>
          <small>
            {t(
              'These counts cannot verify views or push delivery. Each pair counts once under Push.',
              'Ces chiffres ne confirment ni les vues ni la livraison du push. Chaque paire compte une fois sous Push.'
            )}
          </small>
        </div>
      )}
      {deliveries.some((row) => row.state === 'UNKNOWN') && (
        <p className={s.note}>
          {t(
            'Unknown attempts are quarantined. Investigate before taking further action.',
            'Les tentatives incertaines sont isolées. Examinez-les avant toute action.'
          )}
        </p>
      )}
    </section>
  );
}

export function Decision({ details, actor, catalog, readiness, intent, reload, busy, setBusy, blocked }) {
  const { t, label, n, date } = useGrowth();
  const { run, definition: plan } = details;
  const users = plan.mode === 'USER_CSV';
  const selected = useMemo(() => planChannels(plan), [plan]);
  const returning = plan.audience.appReturn;
  const loadReturn = useCallback((signal) => readAppReturn(plan.audience, selected, signal), [plan.audience, selected]);
  const invitations = useRead(returning && run.state !== 'RUNNING' ? loadReturn : null);
  const totals = invitations.data && appReturnTotals(invitations.data.tiers, returning, selected);
  const preview = useReach(
    selected,
    run.state === 'RUNNING' || users || returning ? null : plan.audience,
    plan.pushWithAnnouncement
  );
  const pairUnavailable = plan.pushWithAnnouncement && catalog?.pushWithAnnouncementAvailable !== true;
  const payload = useMemo(() => (users ? userExportPayload(plan) : null), [users, plan]);
  const userPreview = useExportPreview(payload);
  const oneTimeStart = run.state === 'DRAFT' && !plan.recurring;
  const previewReady = users
    ? userPreview.data?.selected > 0
    : returning
      ? !!totals && (!oneTimeStart || totals.eligible > 0)
      : preview.ready;
  const [operation, setOperation] = useState('');
  const [error, setError] = useState('');
  const lock = useRef(false);
  const submitted = catalog?.whatsappTemplates?.some(
    (row) => row.locale === plan.audience.locale && row.copy.template === plan.messages?.WHATSAPP?.template
  );
  const actions = campaignActions(details, actor, readiness.data).filter(
    (action) =>
      !blocked.includes(action) &&
      !(pairUnavailable && ['START', 'RESUME'].includes(action)) &&
      !(action === 'TEMPLATE' && (submitted || !catalog || catalog.templateSubmissionEnabled === false))
  );
  const stillAvailable = actions.includes(operation);
  useEffect(() => {
    if (operation && !stillAvailable && !busy) setOperation('');
  }, [operation, stillAvailable, busy]);
  const requiresPreview = (action) => ['START', 'RESUME', 'EXPORT'].includes(action);
  const help = {
    START: t(
      'Enroll the eligible audience at approval and start delivery on the selected channels.',
      'Inclure l’audience éligible à l’approbation et lancer les envois.'
    ),
    RESUME: t('Resume delivery on the selected channels.', 'Reprendre les envois sur les canaux sélectionnés.'),
    PAUSE: t(
      'Pause future delivery. Published messages remain visible.',
      'Suspendre les prochains envois. Les messages publiés restent visibles.'
    ),
    CANCEL: t(
      'Stop this campaign permanently. Published messages remain visible.',
      'Arrêter définitivement cette campagne. Les messages publiés restent visibles.'
    ),
    TEMPLATE: t(
      'Submit the exact WhatsApp marketing template to Meta in production. Requires separate enablement. This will not launch the campaign.',
      'Soumettre le modèle marketing WhatsApp à Meta en production. Activation séparée requise. La campagne restera en brouillon.'
    ),
    EXPORT: t(
      'Download once. This counts as contact. Use a vetted platform with live suppression sync, preflight, unsubscribe and quiet hours. Keep phone numbers as text and restore the leading +. Never share, retain or reuse the file.',
      'Téléchargement unique comptabilisé comme contact. Utilisez une plateforme validée avec synchronisation, contrôle préalable, désabonnement et horaires. Conservez les numéros en texte et rétablissez le +. Ne partagez, conservez ou réutilisez jamais le fichier.'
    )
  };
  async function confirm() {
    if (lock.current || !actions.includes(operation) || (requiresPreview(operation) && !previewReady)) return;
    lock.current = true;
    setBusy(true);
    setError('');
    const { id, version } = run;
    try {
      if (requiresPreview(operation) || operation === 'TEMPLATE') {
        const current = await readiness.check();
        if (!campaignActions(details, actor, current).includes(operation)) {
          setOperation('');
          setError(
            t(
              'Readiness changed. Review the current status before proceeding.',
              'L’état a changé. Vérifiez-le avant de continuer.'
            )
          );
          return;
        }
      }
      if (operation === 'EXPORT') {
        const blob = await growth.exportContacts(id, version);
        downloadCsv(blob, 'growth-' + id + '.csv');
        reload(t('Single-use download requested.', 'Téléchargement unique demandé.'), operation);
      } else if (operation === 'TEMPLATE') {
        const result = await growth.submitTemplate(id, version);
        reload(
          (result.submitted
            ? t('Submitted for review', 'Soumis pour examen')
            : t('Submission unconfirmed', 'Soumission non confirmée')) +
            ' · ' +
            result.status,
          operation
        );
      } else {
        await intent('review:' + id, { version, operation }, (payload, key) => growth.review(id, payload, key));
        reload(t('Campaign updated.', 'Campagne actualisée.'));
      }
    } catch (err) {
      if (err.status === 409)
        reload(
          t(
            'Conflict. Check the latest campaign and channel settings before proceeding.',
            'Conflit. Vérifiez la campagne et les paramètres actualisés avant de continuer.'
          )
        );
      else if (err.status === 403) setError(t('Super admin access required.', 'Accès super administrateur requis.'));
      else if (!err.status || err.status >= 500) {
        const once = ['EXPORT', 'TEMPLATE'].includes(operation);
        reload(
          once
            ? t(
                'Outcome uncertain. Stop and investigate before requesting recovery.',
                'Résultat incertain. Vérifiez la situation avant toute récupération.'
              )
            : t(
                'Outcome uncertain. Check the current state before retrying the same decision.',
                'Résultat incertain. Vérifiez l’état avant de répéter la même décision.'
              ),
          once ? operation : null
        );
      } else
        setError(
          t(
            'Action unavailable. Verify the campaign, expiry and provider settings.',
            'Action indisponible. Vérifiez la campagne, l’expiration et les réglages du prestataire.'
          )
        );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className={s.stack}>
      {run.state !== 'RUNNING' && (
        <>
          {users ? (
            <>
              <ExportPreview preview={userPreview} />
              {userPreview.data?.selected === 0 && (
                <p>{t('No eligible contacts to download.', 'Aucun contact éligible au téléchargement.')}</p>
              )}
            </>
          ) : returning ? (
            totals ? (
              <div className={s.stack}>
                <div className={s.between}>
                  <h3>{t('Current app return audience', 'Audience de retour actuelle')}</h3>
                  <small>{date(invitations.data.asOf)}</small>
                </div>
                <div className={s.tags}>
                  {selected.map((channel) => (
                    <span key={channel}>
                      {label(channel)} · {n(totals.routes[channel])}
                    </span>
                  ))}
                </div>
                <p>
                  {t(
                    'Eligible people before the cap and control group',
                    'Personnes éligibles avant plafond et groupe témoin'
                  )}
                  {' · '}
                  <b>{n(totals.eligible)}</b>
                </p>
                {run.state === 'PAUSED' && (
                  <small>
                    {t(
                      'A fresh preview can differ from the pending queue.',
                      'Un nouvel aperçu peut différer des invitations en attente.'
                    )}
                  </small>
                )}
                {!totals.eligible && oneTimeStart && (
                  <small role="status">
                    {t(
                      'A one-time invitation needs at least one eligible person to start.',
                      'Un envoi unique nécessite au moins une personne éligible pour démarrer.'
                    )}
                  </small>
                )}
                {!totals.eligible && plan.recurring && (
                  <small>
                    {t(
                      'After approval, newly eligible people can join until expiry.',
                      'Après validation, les nouvelles personnes éligibles pourront rejoindre la campagne jusqu’à expiration.'
                    )}
                  </small>
                )}
              </div>
            ) : (
              <ReadState query={invitations} />
            )
          ) : (
            <>
              <h3>{t('Current audience preview', 'Aperçu de l’audience actuelle')}</h3>
              <Reach
                selected={selected}
                result={preview}
                readiness={readiness}
                external={plan.mode === 'CSV'}
                paired={plan.pushWithAnnouncement}
              />
              {pairUnavailable && (
                <p role="status">{t('Push + announcement is unavailable.', 'Push + annonce indisponible.')}</p>
              )}
              {plan.mode === 'INTERNAL' && plan.messages?.EMAIL && (
                <EmailReach audience={plan.audience} route={plan.messages.EMAIL.route} />
              )}
              <small>
                {t('These counts can change before approval.', 'Les effectifs peuvent évoluer avant validation.')}
              </small>
            </>
          )}
          <DeliveryStatus readiness={readiness} plan={plan} />
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {operation && actions.includes(operation) ? (
        <div className={s.confirm}>
          <strong>
            {label(operation)} · {plan.name}
          </strong>
          <p>{help[operation]}</p>
          <div className={s.row}>
            <button className="btn-neutral" disabled={busy} onClick={() => setOperation('')}>
              {t('Go back', 'Retour')}
            </button>
            <button
              className={operation === 'CANCEL' ? 'btn-danger' : 'btn-primary'}
              disabled={busy || (requiresPreview(operation) && !previewReady)}
              onClick={confirm}
            >
              {t('Confirm', 'Confirmer')} · {label(operation)}
            </button>
          </div>
        </div>
      ) : (
        <div className={s.row}>
          {actions.map((code) => (
            <button
              key={code}
              disabled={busy || (requiresPreview(code) && !previewReady)}
              className={requiresPreview(code) ? 'btn-primary' : code === 'CANCEL' ? 'btn-danger' : 'btn-neutral'}
              onClick={() => {
                setError('');
                if (returning && requiresPreview(code)) invitations.retry();
                setOperation(code);
              }}
            >
              {label(code)}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function Detail({ id, close, catalog, actor, intent, refresh, readiness, openAutomation }) {
  const { t, label, n, date, action } = useGrowth();
  const load = useCallback(() => growth.campaign(id), [id]);
  const query = useRead(load);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [blocked, setBlocked] = useState([]);
  function reload(message, block) {
    setNotice(message);
    if (block) setBlocked((current) => [...current, block]);
    query.retry();
    refresh();
  }
  const { definition: plan, run, author } = query.data || {};
  const users = plan?.mode === 'USER_CSV';
  return (
    <Dialog heading={t('Campaign details', 'Détails de la campagne')} close={close} busy={busy}>
      {notice && (
        <p className={s.note} role="status">
          {notice}
        </p>
      )}
      {!query.data ? (
        <ReadState query={query} />
      ) : (
        <>
          <div className={s.between}>
            <div>
              <h2>{plan.name}</h2>
              <small>
                {label(run.state)} · {t('Author', 'Auteur')} #{author} · v{run.version} · {id}
              </small>
            </div>
            <button className="btn-neutral btn-sm" disabled={busy} onClick={() => reload('')}>
              {t('Refresh', 'Actualiser')}
            </button>
          </div>
          {query.data.automation && (
            <div className={s.between}>
              <strong>{t('Automated run', 'Envoi automatisé')}</strong>
              <button type="button" className={s.link} onClick={openAutomation}>
                {t('Manage automation', 'Gérer l’automatisation')} →
              </button>
            </div>
          )}
          {run.state !== 'DRAFT' && <Results details={query.data} />}
          <FilterSummary filter={plan.audience.filter} />
          {plan.audience.appReturn && (
            <div className={s.note}>
              <b>
                {t(
                  'App return · no current or recovered token',
                  'Retour dans l’appli · aucun jeton actuel ou récupéré'
                )}
              </b>
              <p>
                {[...new Set([...(catalog?.appReturnPriorities || []), ...plan.audience.appReturn])]
                  .filter((priority) => plan.audience.appReturn.includes(priority))
                  .map(label)
                  .join(' · ')}
              </p>
              <small>
                {t(
                  'One invitation per person, first eligible channel only',
                  'Une invitation par personne, premier canal éligible uniquement'
                )}
                {' · '}
                {planChannels(plan).map(label).join(' → ')}
              </small>
            </div>
          )}
          <div className={s.tags}>
            <span>{label(plan.mode)}</span>
            <span>
              {label(plan.audience.topic)} · {plan.audience.locale.toUpperCase()}
            </span>
            <span>
              {t('Cap', 'Plafond')} · {n(plan.maxPeople)}
            </span>
            {users ? (
              <span>{planChannels(plan).map(label).join(', ')}</span>
            ) : (
              <>
                <span>
                  {plan.controlPercent}% {t('control', 'témoins')}
                </span>
                {!query.data.automation && (
                  <span>
                    {plan.audience.appReturn ? t('Push registration', 'Enregistrement push') : action(plan.goal)} ·{' '}
                    {plan.windowDays} {t('days', 'jours')}
                  </span>
                )}
              </>
            )}
            <span>
              {plan.recurring
                ? t('Newly eligible every 15 min', 'Nouveaux éligibles toutes les 15 min')
                : t('One-time', 'Unique')}
            </span>
            <span>
              {t('Expires', 'Expiration')} · {date(plan.endAt)}
            </span>
          </div>
          {users && (
            <div>
              <h3>{t('Columns in file order', 'Colonnes dans l’ordre du fichier')}</h3>
              <p>{plan.fields.map((field, i) => i + 1 + '. ' + label(field)).join(' · ')}</p>
              <small>
                {t(
                  'This export sends no messages. An external send requires each channel’s reference and unsubscribe link.',
                  'Cet export ne déclenche aucun envoi. Un envoi externe nécessite la référence et le lien de désinscription de chaque canal.'
                )}
              </small>
            </div>
          )}
          {Object.entries(plan.messages || {}).map(([channel, copy]) => (
            <Message
              key={channel}
              channel={channel}
              copy={copy}
              locale={plan.audience.locale}
              catalog={catalog}
              paired={plan.pushWithAnnouncement}
            />
          ))}

          {!query.data.automation && ['DRAFT', 'RUNNING', 'PAUSED'].includes(run.state) && (
            <Decision details={query.data} {...{ actor, catalog, intent, reload, busy, setBusy, blocked, readiness }} />
          )}
          {actor.review &&
            run.state === 'EXPORTED' &&
            (users && !plan.fields.some((field) => field === 'EMAIL_REF' || field === 'PHONE_REF') ? (
              <p className={s.note}>
                {t(
                  'This file has no contact references. External dispatch requires a reference and an unsubscribe link for each channel.',
                  'Ce fichier ne contient pas de référence de contact. Un envoi externe nécessite une référence et un lien de désinscription par canal.'
                )}
              </p>
            ) : (
              <Batch id={id} />
            ))}
        </>
      )}
    </Dialog>
  );
}

export function Campaigns({
  actor,
  catalog,
  intent,
  create,
  selected,
  setSelected,
  refreshCatalog,
  readiness,
  openExport,
  openAutomation
}) {
  const { t, date, label } = useGrowth();
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState({});
  const [editing, setEditing] = useState(false);
  const [search, setSearch] = useState('');
  function apply(next) {
    setPage(0);
    setFilter(next);
    setSearch(next.search || '');
    setEditing(false);
  }
  const load = useCallback((signal) => growth.campaignSearch(filter, page, 50, signal), [filter, page]);
  const query = useRead(load);
  const [feedback, setFeedback] = useState(false);
  return (
    <section className={s.card}>
      <div className={s.between}>
        <div>
          <h2>{t('Campaigns', 'Campagnes')}</h2>
          <p>{t('Drafts, reviews and results', 'Brouillons, validations et résultats')}</p>
        </div>
        <div className={s.row}>
          {actor.review && (
            <button className="btn-neutral" onClick={() => setFeedback(true)}>
              {t('Import feedback', 'Importer les résultats')}
            </button>
          )}
          <button
            className="btn-neutral"
            onClick={() => {
              query.retry();
              refreshCatalog();
              readiness.check();
            }}
          >
            {t('Refresh', 'Actualiser')}
          </button>
          {openExport && (
            <button className="btn-neutral" onClick={openExport}>
              {t('Export users', 'Exporter les utilisateurs')}
            </button>
          )}
          <button className="btn-primary" onClick={create}>
            {t('Write draft', 'Rédiger un brouillon')}
          </button>
        </div>
      </div>
      <DeliveryStatus readiness={readiness} />
      <ConsentReport />
      <EmailReach />
      {catalog?.campaignFilters && (
        <form
          className={s.row}
          onSubmit={(event) => {
            event.preventDefault();
            const next = { ...filter };
            delete next.search;
            if (search.trim()) next.search = search.trim();
            apply(next);
          }}
        >
          {catalog.campaignFilters.includes('search') && (
            <>
              <input
                className={s.search}
                type="search"
                aria-label={t('Search by name', 'Rechercher par nom')}
                placeholder={t('Campaign or export name', 'Nom de campagne ou d’export')}
                value={search}
                maxLength={120}
                onChange={(event) => setSearch(event.target.value)}
              />
              <button type="submit" className="btn-neutral">
                {t('Search', 'Rechercher')}
              </button>
            </>
          )}
          <button type="button" className="btn-neutral" onClick={() => setEditing(true)}>
            {t('Campaign filters', 'Filtres de campagne')}
          </button>
          {!!Object.keys(filter).length && (
            <button className={s.link} type="button" onClick={() => apply({})}>
              {t('Clear all', 'Tout effacer')}
            </button>
          )}
        </form>
      )}
      {!!Object.keys(filter).length && <FilterSummary filter={filter} />}
      {editing && catalog && (
        <Filters search catalog={catalog} filter={{ ...filter, search }} apply={apply} close={() => setEditing(false)} />
      )}
      {!query.data ? (
        <ReadState query={query} />
      ) : !page && !query.data.items.length ? (
        <p className={s.empty}>
          {t(
            Object.keys(filter).length
              ? 'No matching campaigns or exports.'
              : 'No campaigns yet. Saving your first draft won’t send any messages.',
            Object.keys(filter).length
              ? 'Aucun résultat pour cette recherche.'
              : 'Aucune campagne. Enregistrer un premier brouillon ne déclenche aucun envoi.'
          )}
        </p>
      ) : (
        <>
          <Table
            caption={t('Campaign history', 'Historique des campagnes')}
            headers={[
              t('Campaign', 'Campagne'),
              t('Status', 'État'),
              t('Created', 'Création'),
              t('Expires', 'Expiration'),
              t('Details', 'Détails')
            ]}
            rows={query.data.items.map((row) => [
              <span key={row.id}>
                {row.name}
                <small>
                  {label(row.mode)}
                  {row.push_with_announcement && ' · ' + label('PUSH_PAIR')}
                </small>
              </span>,
              <span className={s.state} key="state" data-state={row.state}>
                {label(row.state)}
              </span>,
              date(row.created_at),
              date(row.expires_at),
              <button key={row.id} className="btn-neutral btn-sm" onClick={() => setSelected(row.id)}>
                {['RUNNING', 'FINISHED', 'PAUSED'].includes(row.state) ? t('Results', 'Résultats') : t('Open', 'Ouvrir')} →
              </button>
            ])}
          />
          {(page > 0 || query.data.hasNext) && (
            <div className={s.between}>
              <span>Page {page + 1}</span>
              <div className={s.row}>
                <button className="btn-neutral" disabled={!page} onClick={() => setPage(page - 1)}>
                  {t('Previous', 'Précédent')}
                </button>
                <button className="btn-neutral" disabled={!query.data.hasNext} onClick={() => setPage(page + 1)}>
                  {t('Next', 'Suivant')}
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {selected && (
        <Detail
          id={selected}
          close={() => setSelected(null)}
          {...{ actor, catalog, intent, readiness, openAutomation }}
          refresh={() => {
            query.retry();
            refreshCatalog();
            readiness.check();
          }}
        />
      )}
      {feedback && (
        <Dialog heading={t('Provider feedback', 'Résultats du prestataire')} close={() => setFeedback(false)}>
          <Batch />
        </Dialog>
      )}
    </section>
  );
}
