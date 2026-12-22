'use client';

import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { anchorFeeAccess, formatFeeAmount } from '@/lib/anchor-fee-collection';
import { automaticFeeRecovery, defaultRecoveryStrategy, recoveryApprovalBlockers, recoveryDiagnostic, recoveryPending, recoveryStrategies, recoveryTotals } from '@/lib/admin-card-fee-recovery';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { Field, Notice, TransactionLink, feeDate } from './Common';
import { useFeeRecovery } from './useFeeRecovery';
import FeeRecoveryReimbursements from './FeeRecoveryReimbursements';
import RecoveryCharge from './RecoveryCharge';
import styles from './anchor-fees.module.css';

export const useRecoveryText = () => { const { t, locale } = useLocale(); return { locale, text: (key, vars) => t(`feeRecovery.${key}`, vars) }; };
export const recoveryFailure = (failure, text) => failure?.status === 404 ? text('unavailable') : failure?.status === 409 ? `${text('conflict')} ${failure.message || ''}` : failure?.code && ['automaticReadOnly', 'invalid', 'storage', 'reasonRequired', 'cardsRequired', 'freshPreview', 'riskRequired', 'pendingApproval', 'unconfirmed', 'conflict'].includes(failure.code) ? text(failure.code) : failure?.message || text('invalid');

export default function FeeRecoveriesPage() {
  const { adminProfile, initialized, enableRegulatorMode } = useAuth(), { text } = useRecoveryText();
  if (!anchorFeeAccess(adminProfile) || enableRegulatorMode !== false) return <div className="card">{text(!initialized && !adminProfile ? 'loading' : 'denied')}</div>;
  return <FeeRecoveryWorkspace key={adminProfile.id} adminId={adminProfile.id} />;
}
export function RecoveryPager({ offset, setOffset, loading, hasMore, text }) {
  return <div className={styles.actions}><button type="button" className="btn-neutral btn-sm" disabled={loading || offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>{text('previous')}</button><span>{text('page', { page: offset / 50 + 1 })}</span><button type="button" className="btn-neutral btn-sm" disabled={loading || !hasMore} onClick={() => setOffset(offset + 50)}>{text('next')}</button></div>;
}
export function FeeRecoveryWorkspace({ adminId }) {
  const work = useFeeRecovery(adminId), { text, locale } = useRecoveryText(), [charge, setCharge] = useState(null);
  const busy = Boolean(work.operation) || work.denied;
  if (work.denied) return <div className="card" role="alert">{text('denied')}</div>;
  return <div className={styles.page}>
    <header className={styles.header}><div><h1>{text('title')}</h1><p>{text('help')}</p></div><Link className="btn-neutral btn-sm" href="/dashboard/cards/anchor-fees">← {text('back')}</Link></header>
    <p className={styles.hint}>{text('scope')}</p>
    <p className={styles.hint}>{text('automaticFallback')}</p>
    <details className={styles.advanced}><summary>{text('reactivationHelp')}</summary><p>{text('customerRepaymentHelp')}</p><p>{text('historicalMarkerHelp')}</p><p>{text('independentRestrictionsHelp')}</p></details>
    <div className={styles.actions}>{['prepare', 'history', 'reimbursements'].map(tab => <button type="button" className={work.tab === tab ? 'btn-primary' : 'btn-neutral'} aria-pressed={work.tab === tab} disabled={busy} key={tab} onClick={() => work.setTab(tab)}>{text(tab)}</button>)}</div>
    <Notice error>{work.error ? recoveryFailure(work.error, text) : null}</Notice><Notice>{work.message ? text(work.message) : null}</Notice>
    {work.intent ? <Notice><p>{text('pendingApproval')}</p><button type="button" className="btn-neutral" disabled={busy} onClick={() => work.select(work.intent.id)}>{work.intent.id}</button></Notice> : null}
    {work.previewUnknown ? <Notice error><p>{text('previewUnknown')}</p><button type="button" className="btn-neutral" disabled={busy} onClick={() => work.setTab('history')}>{text('history')}</button></Notice> : null}
    {work.tab === 'prepare' ? <>
      <section className={`card ${styles.section}`}>
        <p className={styles.hint}>{text('unassessedHelp')} <Link className={styles.link} href="/dashboard/cards/fee-protection#fee-evidence">{text('assessConfirmedFees')} ↗</Link></p>
        <details className={styles.advanced} open={!work.selectedId}><summary>{text('prepare')}</summary>
        <form className={styles.editor} onSubmit={work.preview}>
          <fieldset className={styles.fieldset} disabled={busy || !work.storageReady || Boolean(work.intent) || work.previewUnknown}>
            <Field label={text('strategy')} hint={text(`help${work.draft.strategy}`)}><select name="recoveryStrategy" value={work.draft.strategy} onChange={event => work.setDraft(previous => ({ ...previous, strategy: event.target.value }))}>{recoveryStrategies.map(strategy => <option value={strategy} key={strategy}>{strategy === defaultRecoveryStrategy ? text('defaultStrategy', { strategy: text(strategy) }) : text(strategy)}</option>)}</select></Field>
            <label className={styles.switchRow}><input name="recoveryAllCards" type="checkbox" checked={work.draft.allCards} onChange={event => work.setDraft(previous => ({ ...previous, allCards: event.target.checked }))} /><span>{text('allCards')}</span></label>
            {!work.draft.allCards ? <Field label={text('cards')} hint={text('cardsHint')}><textarea name="recoveryCardIds" rows={2} value={work.draft.cardIds} required onChange={event => work.setDraft(previous => ({ ...previous, cardIds: event.target.value }))} /></Field> : null}
            <label className={styles.switchRow}><input name="recoveryRejected" type="checkbox" checked={work.draft.includeRejected} onChange={event => work.setDraft(previous => ({ ...previous, includeRejected: event.target.checked }))} /><span>{text('rejected')}<small>{text('rejectedHelp')}</small></span></label>
            <details className={styles.advanced}><summary>{text('force')}</summary><label className={styles.switchRow}><input name="recoveryForce" type="checkbox" checked={work.draft.forceUnknown} onChange={event => work.setDraft(previous => ({ ...previous, forceUnknown: event.target.checked }))} /><span>{text('forceHelp')}</span></label>{work.draft.forceUnknown ? <Notice error>{text('riskWarning')}</Notice> : null}</details>
            <Field label={text('reason')} hint={text('reasonHelp')}><textarea name="recoveryReason" value={work.draft.reason} required rows={2} maxLength={500} onChange={event => work.setDraft(previous => ({ ...previous, reason: event.target.value }))} /></Field>
            <button type="submit" className="btn-neutral" disabled={!work.draft.reason.trim() || !work.draft.allCards && !work.draft.cardIds.trim()}>{text(work.operation === 'preview' ? 'loading' : 'preview')}</button>
          </fieldset><p className={styles.hint}>{text('previewHelp')}</p>
        </form></details>
      </section>
      {work.loading && !work.view ? <p role="status">{text('loading')}</p> : null}
      {work.view ? <FeeRecoveryReview work={work} text={text} locale={locale} onCharge={setCharge} /> : null}
    </> : work.tab === 'history' ? <section className={`card ${styles.section}`} aria-busy={work.listLoading}>
      <div className={styles.sectionHead}><h2>{text('history')}</h2><button className="btn-neutral" type="button" disabled={work.listLoading || busy} onClick={() => work.loadList()}>{text('refresh')}</button></div>
      <Notice error>{work.listError ? recoveryFailure(work.listError, text) : null}</Notice>
      <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['batch', 'origin', 'strategy', 'status', 'reason', 'time'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>{work.history?.map(row => <tr key={row.id}><td><button type="button" className={styles.referenceButton} onClick={() => work.select(row.id)}>{row.id}</button></td><td><strong>{text(automaticFeeRecovery(row) ? 'automatic' : 'adminCreated')}</strong><small className={styles.sub}>{automaticFeeRecovery(row) ? text('automaticActor') : row.created_by != null ? text('adminActor', { id: row.created_by }) : '—'}</small></td><td>{text(row.strategy)}</td><td>{text(row.status)}</td><td>{row.reason}</td><td>{feeDate(row.created_at, locale)}</td></tr>)}{work.history?.length === 0 ? <tr><td colSpan={6}>{text('empty')}</td></tr> : null}</tbody></table></div>
      <RecoveryPager offset={work.historyOffset} setOffset={work.setHistoryOffset} loading={work.listLoading || busy} hasMore={work.history?.length === 50} text={text} /><p className={styles.hint}>{text('pageOnly')}</p>
      {work.previewUnknown && work.history ? <button type="button" className="btn-neutral" disabled={work.listLoading || busy} onClick={work.inspectedHistory}>{text('inspectedHistory')}</button> : null}
    </section> : <FeeRecoveryReimbursements work={work} text={text} locale={locale} />}
    {charge ? <RecoveryCharge key={charge} reference={charge} onClose={() => setCharge(null)} onChanged={work.load} onDenied={work.handleError} /> : null}
  </div>;
}
export function FeeRecoveryReview({ work, text, locale, onCharge }) {
  const view = work.view, automatic = automaticFeeRecovery(view), totals = recoveryTotals(view), eligible = recoveryTotals(view, 'ELIGIBLE'), expired = Date.parse(view.expires_at) <= work.now, busy = Boolean(work.operation) || work.loading;
  const blockers = recoveryApprovalBlockers(work), maySubmit = blockers.length === 0;
  const money = value => formatFeeAmount(value, locale, true);
  return <section className={`card ${styles.section}`} aria-busy={busy}>
    <div className={styles.sectionHead}><div><h2>{text(automatic ? 'automatic' : 'batch')}</h2><code className={styles.code}>{view.id}</code></div><div className={styles.actions}><span className={styles.badge}>{text(view.status)}</span><button className="btn-neutral" type="button" disabled={busy} onClick={work.load}>{text('refresh')}</button></div></div>
    {automatic ? <Notice>{text('automaticHelp')}</Notice> : null}
    <dl className={styles.detailGrid}>{[[text('origin'), text(automatic ? 'automatic' : 'adminCreated')], [text('createdBy'), automatic ? text('automaticActor') : view.created_by != null ? text('adminActor', { id: view.created_by }) : '—'], [text('submittedBy'), automatic ? text('automaticApproval') : view.submitted_by != null ? text('adminActor', { id: view.submitted_by }) : '—'], [text('strategy'), text(view.strategy)], [text('savedReason'), view.reason], ...(!automatic && view.status === 'PREVIEW' ? [[text('expires'), feeDate(view.expires_at, locale)]] : []), [text('cardsConsidered'), totals.cards], [text('eligible'), eligible.cards]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <dl className={styles.batchMoney}>{[['original', totals.amount_minor], ['outstanding', totals.outstanding_minor], ['plannedCost', totals.provider_cost_minor], ['plannedRevenue', totals.expected_fondeka_revenue_minor], ['collected', totals.collected_minor], ['recoveredCost', totals.recovered_provider_cost_minor], ['realized', totals.realized_fondeka_revenue_minor], ['excess', totals.excess_collected_minor], ['liability', view.reimbursementLiability.amount_minor]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{money(value)}</dd></div>)}</dl>
    <p className={styles.hint}>{text('amountHelp')}</p><p className={styles.hint}>{text(`help${view.strategy}`)}</p>
    <dl className={styles.batchCounts}>{view.summary.map(row => <div key={row.state}><dt>{text(row.state)}</dt><dd>{row.cards}</dd></div>)}</dl>
    {view.force_unknown ? <div className={styles.error} role="alert"><strong>{text('riskAmount', { amount: money(view.status === 'PREVIEW' ? eligible.unknown_outcome_minor : totals.unknown_outcome_minor) })}</strong><p>{text('riskWarning')}</p></div> : null}
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['card', 'original', 'outstanding', 'status', 'details'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>{view.cards.map(card => <tr key={card.id}>
      <td><Link className={styles.link} href={`/dashboard/cards/cards?cardId=${encodeURIComponent(card.card_id)}`}>{text('card')} #{card.card_id} ↗</Link><span className={styles.sub}><Link className={styles.link} href={`/dashboard/accounts/accounts/${encodeURIComponent(card.account_id)}`}>{text('account')} #{card.account_id} ↗</Link></span><code className={styles.sub}>{card.card_reference}</code><small className={styles.sub}>{text('savedCardStatus')}: {card.card_status}</small></td>
      <td><strong>{money(card.amount_minor)}</strong><small className={styles.sub}>{text('cost')}: {money(card.provider_cost_minor)}</small><small className={styles.sub}>{text('revenue')}: {money(card.expected_fondeka_revenue_minor)}</small></td><td>{money(card.outstanding_minor)}<small className={styles.sub}>{text('collected')}: {money(card.collected_minor)}</small></td>
      <td><span className={styles.badge} data-tone={['REVIEW_REQUIRED', 'CHARGE_FAILED', 'FREEZING'].includes(card.state) ? 'warning' : card.state === 'COLLECTED' ? 'success' : 'neutral'}>{text(card.state)}</span>{card.freeze_confirmed || ['FREEZING', 'CUSTOMER_PAYMENT_REQUIRED'].includes(card.state) ? <small className={styles.sub}>{text(card.freeze_confirmed ? 'freezeConfirmed' : 'freezePending')}</small> : null}{card.last_error ? <small className={styles.paymentReview}>{text('error')}: <code>{card.last_error}</code>{recoveryDiagnostic(card.last_error, text) ? <span className={styles.sub}>{recoveryDiagnostic(card.last_error, text)}</span> : null}</small> : null}</td>
      <td><details className={styles.advanced}><summary>{text('details')}</summary><div className={styles.editor}>{card.active_reference ? <button type="button" className={styles.referenceButton} onClick={() => onCharge(card.active_reference)}>{text('activeCharge')}: {card.active_reference}</button> : null}{card.fees.map(fee => <div key={fee.key} className={styles.paymentSync}><strong className={styles.code}>{fee.key}</strong><p>{fee.kind} · {money(fee.amount)} · {text('cost')}: {money(fee.cost)}</p>{fee.held ? <p>{text('held')}</p> : null}{fee.origin ? <TransactionLink id={fee.origin} label={text('originalTransaction')} /> : null}{fee.chargeReference ? <button type="button" className={styles.referenceButton} onClick={() => onCharge(fee.chargeReference)}>{text('activeCharge')}: {fee.chargeReference}</button> : null}</div>)}</div></details></td>
    </tr>)}{!view.cards.length ? <tr><td colSpan={5}>{text('empty')}</td></tr> : null}</tbody></table></div>
    <RecoveryPager offset={work.offset} setOffset={work.setOffset} loading={busy} hasMore={work.offset + view.cards.length < totals.cards} text={text} />
    {view.status === 'PREVIEW' && !automatic ? <form className={styles.editor} onSubmit={work.submit}>
      <p className={styles.notice}>{text('submissionPlan', { cards: eligible.cards, total: money(eligible.amount_minor), cost: money(eligible.provider_cost_minor), revenue: money(eligible.expected_fondeka_revenue_minor) })}</p>
      {expired ? <Notice error>{text(work.intent ? 'expiredApproval' : 'expired')}</Notice> : null}{work.conflict ? <Notice error>{text('conflict')}</Notice> : null}{eligible.cards === 0 ? <Notice>{text('noEligible')}</Notice> : null}
      <Notice error>{work.error ? recoveryFailure(work.error, text) : null}</Notice>
      {blockers.length ? <div className={styles.evidence} role="status"><strong>{text('approvalUnavailable')}</strong><ul>{blockers.map(code => <li key={code}>{text(code)}</li>)}</ul><div className={styles.actions}>
        {!busy ? <button type="button" className="btn-neutral" onClick={work.load}>{text('refresh')}</button> : null}
        {!work.intent && !work.previewUnknown && work.storageReady && (expired || work.conflict || eligible.cards === 0) ? <button type="button" className="btn-neutral" disabled={busy} onClick={work.startNew}>{text('prepareFresh')}</button> : null}
      </div></div> : null}
      <label className={styles.switchRow}><input name="recoveryReviewed" type="checkbox" checked={work.reviewed} disabled={busy || !work.storageReady || expired && !work.intent || work.conflict} onChange={event => work.setReviewed(event.target.checked)} /><span>{text('reviewed')}</span></label>
      {view.force_unknown ? <label className={styles.switchRow}><input name="recoveryRiskAcknowledged" type="checkbox" checked={work.acknowledged} disabled={busy || !work.storageReady || expired && !work.intent || work.conflict} onChange={event => work.setAcknowledged(event.target.checked)} /><span>{text('riskConfirm')}</span></label> : null}
      <button type="submit" className="btn-primary" disabled={!maySubmit}>{text(work.intent ? 'retryApproval' : 'submit')}</button>
    </form> : <p className={styles.hint}>{text(view.status === 'FINISHED' ? 'finishedHelp' : work.fresh && recoveryPending(view) ? 'wait' : 'paused')}</p>}
    <details className={styles.advanced} open={work.eventsOpen} onToggle={event => { if (event.currentTarget.open !== work.eventsOpen) work.setEventsOpen(event.currentTarget.open); }}><summary>{text('events')}</summary><Notice error>{work.eventError ? recoveryFailure(work.eventError, text) : null}</Notice>{work.eventsOpen ? <><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{text('time')}</th><th>{text('event')}</th><th>{text('eventDetails')}</th></tr></thead><tbody>{work.events?.map(event => <tr key={event.id}><td>{feeDate(event.created_at, locale)}</td><td>{event.event === 'AUTOMATIC_CUSTOMER_RECOVERY_STARTED' ? <strong className={styles.sub}>{text('automaticStarted')}</strong> : null}<code>{event.event}</code></td><td><pre className={styles.code}>{JSON.stringify(event.details, null, 2)}</pre></td></tr>)}</tbody></table></div><RecoveryPager offset={work.eventOffset} setOffset={work.setEventOffset} loading={busy} hasMore={work.events?.length === 50} text={text} /></> : null}</details>
  </section>;
}
