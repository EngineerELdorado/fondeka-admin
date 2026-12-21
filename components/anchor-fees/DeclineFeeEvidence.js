'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { formatFeeAmount } from '@/lib/anchor-fee-collection';
import { assessmentCanSubmit, assessmentEligibilityText, assessmentReviewKey, checkedDeclineAssessment, checkedEvidenceImport, checkedEvidencePass, checkedEvidenceSync, checkedProviderEvidence, declinePreviewBody, evidenceUuid, selectedEvidenceIds } from '@/lib/anchor-fee-evidence';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { Field, Notice, TransactionLink, feeDate, feeFailure, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export function ProviderDeclineEvidence({ onAssess }) {
  const { text, locale } = useFeeText(), [rows, setRows] = useState(null), [sync, setSync] = useState(null), [offset, setOffset] = useState(0), [selected, setSelected] = useState([]);
  const [webhooks, setWebhooks] = useState(''), [consent, setConsent] = useState(false), [result, setResult] = useState(null), [imported, setImported] = useState(null), [growth, setGrowth] = useState(null);
  const [loading, setLoading] = useState(false), [operation, setOperation] = useState(null), [error, setError] = useState(null), [denied, setDenied] = useState(false);
  const alive = useRef(true), sequence = useRef(0), lock = useRef(false), previousIssues = useRef(null), forbidden = useRef(false);
  useEffect(() => { const requests = sequence; alive.current = true; return () => { alive.current = false; requests.current++; }; }, []);
  const load = useCallback(async () => {
    if (forbidden.current) return;
    const request = ++sequence.current; setLoading(true); setError(null);
    const results = await Promise.allSettled([api.anchorCardRisk.providerFees({ limit: 50, offset }).then(checkedProviderEvidence), api.anchorCardRisk.providerFeeSync().then(checkedEvidenceSync)]);
    if (!alive.current || sequence.current !== request) return;
    if (results.some(row => row.status === 'rejected')) {
      const problem = results.find(row => row.status === 'rejected').reason; setError(problem); setRows(null); setSync(null);
      if (results.some(row => row.status === 'rejected' && [401, 403].includes(row.reason.status))) { forbidden.current = true; setDenied(true); }
    } else {
      setRows(results[0].value); setSync(results[1].value);
      const count = results[1].value.issues.reduce((total, row) => total + row.count, 0);
      setGrowth(previousIssues.current != null && count > previousIssues.current ? { before: previousIssues.current, after: count } : null); previousIssues.current = count;
    }
    setLoading(false);
  }, [offset]);
  useEffect(() => { load(); }, [load]);
  const run = async kind => {
    if (lock.current || loading || denied || kind === 'sync' && !consent) return;
    let ids; try { if (kind === 'import') ids = selectedEvidenceIds(webhooks, 50, true); } catch (problem) { setError(problem); return; }
    let caught; lock.current = true; setOperation(kind); setError(null); setConsent(false);
    try {
      if (kind === 'sync') { const value = checkedEvidencePass(await api.anchorCardRisk.syncProviderFees()); if (alive.current) setResult(value); }
      else { const value = checkedEvidenceImport(await api.anchorCardRisk.importProviderFees(ids), ids); if (alive.current) setImported(value); }
    } catch (problem) { caught = problem; if (alive.current) { setError(problem); if ([401, 403].includes(problem.status)) { forbidden.current = true; setDenied(true); } } }
    finally { lock.current = false; if (alive.current) { setOperation(null); await load(); if (caught) setError(caught); } }
  };
  const busy = loading || Boolean(operation) || denied;
  return <section className={`card ${styles.section}`}>
    <div className={styles.sectionHead}><h2>{text('evidenceTitle')}</h2><button className="btn-neutral" disabled={busy} onClick={load}>{text('refresh')}</button></div>
    <Notice>{text('evidenceBillingRule')}</Notice><Notice error>{error ? feeFailure(error, text) : null}</Notice>
    {growth ? <Notice error>{text('evidenceGrowing', growth)}</Notice> : null}
    {sync ? <>
      <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['evidenceWallet', 'evidenceCursor', 'evidenceLastRun', 'evidenceFullScan', 'evidenceError'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>{sync.walletScans.map(row => <tr key={row.account_id}><td>{row.account_id}</td><td>{row.next_page}<small className={styles.sub}>{text('evidenceLease')}: {feeDate(row.lease_until, locale)}</small></td><td>{feeDate(row.last_run_at, locale)}{!row.last_run_at || Date.parse(row.last_run_at) < Date.now() - 300000 ? <small className={styles.paymentReview}>{text('evidenceStale')}</small> : null}</td><td>{feeDate(row.completed_scan_at, locale)}</td><td>{row.last_error || '—'}</td></tr>)}</tbody></table></div>
      <p className={styles.hint}>{text('evidenceScanMeaning')}</p>
      <details className={styles.advanced}><summary>{text('evidenceIssues')}</summary><ul>{sync.issues.map(row => <li key={row.reason}>{row.reason}: {row.count}</li>)}</ul>{sync.recentIssues.map(row => <p key={row.provider_transaction_id}><code>{row.provider_transaction_id}</code> · {row.reason} · {row.account_id}</p>)}{sync.assessmentIssues.map(row => <p key={row.fee_id}><code>{row.fee_id}</code> · {row.payment_id} · {row.assessment_last_error}</p>)}</details>
    </> : null}
    <details className={styles.advanced}><summary>{text('evidenceSync')}</summary><p>{text('evidenceSyncWarning')}</p><label className={styles.switchRow}><input name="evidenceSyncConsent" type="checkbox" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)} /><span>{text('evidenceSyncConsent')}</span></label><button className="btn-neutral" disabled={busy || !consent} onClick={() => run('sync')}>{text('evidenceRunSync')}</button>{result ? <Notice>{text('evidencePassResult', result)}</Notice> : null}</details>
    <details className={styles.advanced}><summary>{text('evidenceImport')}</summary><p>{text('evidenceImportHelp')}</p><form className={styles.fieldset} onSubmit={event => { event.preventDefault(); run('import'); }}><Field label={text('evidenceWebhookIds')}><textarea name="evidenceWebhookIds" value={webhooks} disabled={busy} onChange={event => setWebhooks(event.target.value)} required rows={2} /></Field><button className="btn-neutral" disabled={busy || !webhooks.trim()}>{text('evidenceImport')}</button></form>{imported ? <ul>{imported.map(row => <li key={row.webhookId}>#{row.webhookId}: {text(row.imported ? 'evidenceImported' : 'evidenceImportFailed')} {row.errorCode}</li>)}</ul> : null}</details>
    <div className={styles.sectionHead}><h3>{text('evidenceRows')}</h3><button className="btn-primary" disabled={busy || !selected.length} onClick={() => onAssess(selected)}>{text('evidencePrepareSelected', { count: selected.length })}</button></div>
    <p className={styles.hint}>{text('evidenceNoTotals')}</p>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['evidenceSelect', 'evidenceSource', 'evidenceIdentity', 'amount', 'status', 'evidenceDebt'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>{rows?.map(row => <tr key={row.fee_id}>
      <td><input aria-label={`${text('evidenceSelect')} ${row.fee_id}`} type="checkbox" checked={selected.includes(row.fee_id)} disabled={busy || !selected.includes(row.fee_id) && selected.length >= 200} onChange={event => setSelected(value => event.target.checked ? [...value, row.fee_id] : value.filter(id => id !== row.fee_id))} /></td>
      <td><strong>{text(row.source_kind === 'NATIVE_FEE' ? 'evidenceNative' : 'evidenceWalletDebit')}</strong><code className={styles.sub}>{row.fee_id}</code><small className={styles.sub}>{text('evidenceProviderId')}: {row.source_kind === 'NATIVE_FEE' ? row.fee_id : row.provider_transaction_id}</small><button className="btn-neutral btn-sm" disabled={busy} onClick={async () => { try { await navigator.clipboard.writeText(row.source_kind === 'NATIVE_FEE' ? row.fee_id : row.provider_transaction_id); } catch { setError({ code: 'copyFailed' }); } }}>{text('copy')}</button></td>
      <td><code>{row.payment_id}</code><small className={styles.sub}>{row.native_card_id}</small><Link className={styles.link} href={`/dashboard/cards/cards?cardId=${encodeURIComponent(row.card_id)}`}>{text('card')} #{row.card_id} ↗</Link><small className={styles.sub}><Link className={styles.link} href={`/dashboard/accounts/accounts/${encodeURIComponent(row.account_id)}`}>{text('riskAccount')} #{row.account_id} ↗</Link></small></td>
      <td>{formatFeeAmount(row.amount_minor, locale, true)}<small className={styles.sub}>{feeDate(row.provider_created_at, locale)}</small></td><td>{row.status}<small className={styles.sub}>{row.provider_status} · {row.review_reason}</small>{row.assessment_last_error ? <small className={styles.paymentReview}>{row.assessment_last_error}</small> : null}</td>
      <td>{row.debt_id ? <Link className={styles.link} href={`/dashboard/cards/fee-protection?accountId=${encodeURIComponent(row.account_id)}`}>{row.debt_status} · {row.debt_id} ↗</Link> : text('evidenceNoDebt')}</td>
    </tr>)}</tbody></table></div>
    <div className={styles.actions}><button className="btn-neutral" disabled={busy || !offset} onClick={() => setOffset(Math.max(0, offset - 50))}>{text('previous')}</button><span>{text('page', { page: offset / 50 + 1 })}</span><button className="btn-neutral" disabled={busy || !rows || rows.length < 50} onClick={() => setOffset(offset + 50)}>{text('next')}</button></div>
  </section>;
}

export function HistoricalDeclineAssessment({ adminId, initialIds = [] }) {
  const { text, locale } = useFeeText(), [ids, setIds] = useState(initialIds.join('\n')), [own, setOwn] = useState(''), [reason, setReason] = useState(''), [openId, setOpenId] = useState('');
  const [locator, setLocator] = useState(null), [view, setView] = useState(null), [reviewed, setReviewed] = useState(''), [operation, setOperation] = useState(null), [fresh, setFresh] = useState(false), [error, setError] = useState(null), [denied, setDenied] = useState(false), [unknown, setUnknown] = useState(false), [polls, setPolls] = useState(0), [now, setNow] = useState(Date.now), [foreground, setForeground] = useState(true);
  const alive = useRef(true), lock = useRef(false), saved = useRef(null), forbidden = useRef(false), reads = useRef(0), storage = `anchor-decline-assessment:${adminId}`;
  const persist = useCallback(next => { sessionStorage.setItem(storage, JSON.stringify(next)); saved.current = next; setLocator(next); }, [storage]);
  const receive = useCallback((response, target) => {
    const next = checkedDeclineAssessment(response, target.id, target.hash);
    persist({ id: next.id, hash: next.previewHash, pending: target.pending && next.status !== 'SUBMITTED' }); setView(next); setFresh(true); setUnknown(false); return next;
  }, [persist]);
  const load = useCallback(async () => {
    const target = saved.current; if (!target || forbidden.current || lock.current) return;
    const request = ++reads.current; setOperation('read'); setFresh(false);
    try { const response = await api.anchorCardRisk.declineAssessment(target.id); if (alive.current && reads.current === request && saved.current?.id === target.id) { const next = receive(response, target); setError(null); return next; } }
    catch (problem) { if (alive.current && reads.current === request && saved.current?.id === target.id) { setError(problem); if ([401, 403].includes(problem.status)) { forbidden.current = true; setDenied(true); } } }
    finally { if (alive.current && reads.current === request) setOperation(null); }
  }, [receive]);
  useEffect(() => {
    alive.current = true;
    try {
      const raw = sessionStorage.getItem(storage), stored = raw ? JSON.parse(raw) : null, linked = new URLSearchParams(window.location.search).get('declineAssessmentId');
      if (stored && (!evidenceUuid(stored.id) || stored.hash != null && !/^[a-f\d]{64}$/i.test(stored.hash) || stored.pending && !stored.hash || typeof stored.pending !== 'boolean')) throw Object.assign(new Error(), { code: 'evidenceStorage' });
      if (stored) persist(stored); else if (evidenceUuid(linked)) persist({ id: linked, hash: null, pending: false });
    } catch { setError({ code: 'evidenceStorage' }); setDenied(true); }
    return () => { alive.current = false; };
  }, [persist, storage]);
  useEffect(() => { if (locator?.id) load(); }, [locator?.id, load]);
  useEffect(() => { if (typeof document === 'undefined') return; const change = () => setForeground(!document.hidden); change(); document.addEventListener('visibilitychange', change); return () => document.removeEventListener('visibilitychange', change); }, []);
  useEffect(() => { if (!view?.id) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [view?.id]);
  useEffect(() => {
    if (!foreground || !view || view.status !== 'SUBMITTED' || operation || denied || error || polls >= 12 || !view.debts.some(row => ['OUTSTANDING', 'VERIFYING_COLLECTION'].includes(row.status))) return;
    const timer = setTimeout(() => { if (typeof document === 'undefined' || !document.hidden) { setPolls(value => value + 1); load(); } }, 10000); return () => clearTimeout(timer);
  }, [foreground, view, operation, denied, error, polls, load]);
  const preview = async event => {
    event.preventDefault(); if (lock.current || operation || denied || saved.current?.pending) return;
    let body; try { body = declinePreviewBody(ids, own, reason); } catch (problem) { setError(problem); return; }
    let caught; lock.current = true; setOperation('preview'); setReviewed(''); setError(null);
    try {
      const result = checkedDeclineAssessment(await api.anchorCardRisk.previewDeclines(body));
      if (result.status !== 'PREVIEW' || result.items.length !== body.feeIds.length || result.items.some(item => !body.feeIds.includes(item.feeId) || String(item.fondekaFeeMinor) !== String(body.ownDeclineFeeMinor))) throw Object.assign(new Error(), { code: 'evidenceInvalid' });
      if (alive.current) receive(result, { id: result.id, hash: result.previewHash, pending: false });
    } catch (problem) { caught = problem; if (alive.current) { setError(problem); setUnknown(!problem.status || problem.status >= 500); if ([401, 403].includes(problem.status)) { forbidden.current = true; setDenied(true); } } }
    finally { lock.current = false; if (alive.current) { setOperation(null); const latest = await load(); if (caught && !latest) setError(caught); } }
  };
  const submit = async event => {
    event.preventDefault(); if (lock.current || operation || denied || !view || !fresh || !locator?.pending && (!assessmentCanSubmit(view) || reviewed !== assessmentReviewKey(view))) return;
    let caught; lock.current = true; setOperation('submit'); setError(null); setFresh(false); setReviewed('');
    const target = { id: view.id, hash: view.previewHash, pending: true };
    try {
      const latest = checkedDeclineAssessment(await api.anchorCardRisk.declineAssessment(target.id), target.id, target.hash);
      if (latest.status === 'SUBMITTED') { if (alive.current) receive(latest, target); return; }
      if (!locator?.pending && assessmentReviewKey(latest) !== assessmentReviewKey(view)) { if (alive.current) receive(latest, { ...target, pending: false }); throw Object.assign(new Error(), { code: 'evidenceChanged' }); }
      persist(target);
      const result = checkedDeclineAssessment(await api.anchorCardRisk.submitDeclines(target.id, target.hash), target.id, target.hash);
      if (result.status !== 'SUBMITTED') throw Object.assign(new Error(), { code: 'evidenceUnconfirmed' });
      if (alive.current) receive(result, target);
    } catch (problem) { caught = problem; if (alive.current) { setError(problem); if ([400, 409, 422].includes(problem.status)) persist({ ...target, pending: false }); if ([401, 403].includes(problem.status)) { forbidden.current = true; setDenied(true); } } }
    finally { lock.current = false; if (alive.current) { setOperation(null); const latest = await load(); if (caught && latest?.status !== 'SUBMITTED') setError(caught); } }
  };
  const busy = Boolean(operation) || denied, approved = view?.status === 'SUBMITTED';
  return <section className={`card ${styles.section}`}><div className={styles.sectionHead}><h2>{text('assessmentTitle')}</h2>{view ? <button className="btn-neutral" disabled={busy} onClick={() => { setPolls(0); load(); }}>{text('refresh')}</button> : null}</div>
    <Notice>{text('assessmentHelp')}</Notice><Notice error>{error ? feeFailure(error, text) : null}</Notice>{unknown ? <Notice>{text('assessmentUnknownPreview')}</Notice> : null}
    {!view ? <form className={styles.fieldset} onSubmit={preview}><Field label={text('evidenceFeeIds')}><textarea name="assessmentFeeIds" rows={3} value={ids} disabled={busy} onChange={event => setIds(event.target.value)} required /></Field><Field label={text('riskOwnAmount')}><input name="assessmentOwnFee" inputMode="decimal" placeholder="0.50" value={own} disabled={busy} onChange={event => setOwn(event.target.value)} required /></Field><Field label={text('riskReason')}><textarea name="assessmentReason" rows={2} maxLength={500} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} required /></Field><button className="btn-primary" disabled={busy}>{text('assessmentPreview')}</button></form> : null}
    <form className={styles.actions} onSubmit={event => { event.preventDefault(); if (!busy && !locator?.pending && evidenceUuid(openId)) { persist({ id: openId, hash: null, pending: false }); setView(null); setReviewed(''); load(); } }}><Field label={text('assessmentSavedId')}><input name="assessmentSavedId" value={openId} disabled={busy || locator?.pending} onChange={event => setOpenId(event.target.value)} /></Field><button className="btn-neutral" disabled={busy || locator?.pending || !evidenceUuid(openId)}>{text('recoveryOpen')}</button></form>
    {view ? <><div className={styles.batchMeta}><code>{view.id}</code><strong>{view.status}</strong><span>{text('batchExpires')}: {feeDate(view.expiresAt, locale)}</span></div>
      <dl className={styles.batchMoney}>{[['customerAmountMinor', 'recoveryCustomerFee'], ['providerCostMinor', 'providerCost'], ['expectedFondekaRevenueMinor', 'batchPlannedFee']].map(([key, label]) => <div key={key}><dt>{text(label)}</dt><dd>{formatFeeAmount(view.summary[key], locale, true)}</dd></div>)}</dl><p>{text('assessmentCounts', { eligible: view.summary.eligibleFees, held: view.summary.heldFees })}</p>
      <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['evidenceSource', 'evidenceIdentity', 'providerCost', 'riskOwnAmount', 'status'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>{view.items.map(item => <tr key={item.feeId}><td>{item.feeId}</td><td>{item.paymentId}<small className={styles.sub}>{text('card')} #{item.cardId} · {text('riskAccount')} #{item.accountId}</small><TransactionLink id={item.origin} label={text('originalTransaction')} /></td><td>{formatFeeAmount(item.providerCostMinor, locale, true)}</td><td>{formatFeeAmount(item.fondekaFeeMinor, locale, true)}</td><td>{assessmentEligibilityText(item.eligibility, text)}</td></tr>)}</tbody></table></div>
      {!approved ? <form className={styles.fieldset} onSubmit={submit}><p>{text('assessmentApprovalHelp')}</p>{!assessmentCanSubmit(view, now) && !locator?.pending ? <Notice error>{text('assessmentBlocked')}</Notice> : null}<label className={styles.switchRow}><input name="assessmentReviewed" type="checkbox" checked={reviewed === assessmentReviewKey(view)} disabled={busy || !fresh || !assessmentCanSubmit(view, now)} onChange={event => setReviewed(event.target.checked ? assessmentReviewKey(view) : '')} /><span>{text('assessmentConsent')}</span></label><button className="btn-primary" disabled={busy || !fresh || !locator?.pending && (!assessmentCanSubmit(view, now) || reviewed !== assessmentReviewKey(view))}>{text(locator?.pending ? 'assessmentRetry' : 'assessmentSubmit')}</button></form> : <Notice>{text('assessmentSubmitted')}</Notice>}
      {view.debts.map(debt => <p key={debt.id}><Link className={styles.link} href={`/dashboard/cards/fee-protection?accountId=${encodeURIComponent(view.items.find(item => String(item.cardId) === String(debt.card_id))?.accountId || '')}`}>{text('riskDebtId')}: {debt.id} · {debt.status} ↗</Link></p>)}
      <Link className={styles.link} href="/dashboard/cards/fee-recoveries">{text('recoverUnpaidFees')} ↗</Link>
      {!locator?.pending ? <button className="btn-neutral" disabled={busy} onClick={() => { sessionStorage.removeItem(storage); saved.current = null; setLocator(null); setView(null); setReviewed(''); setError(null); }}>{text('recoveryNew')}</button> : null}
    </> : null}
  </section>;
}
