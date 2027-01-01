'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { canReconcileFee, checkedFeeCharges, feeChargeSplit, feeErrorKey, feePaidThroughRecovery, feePrimaryTransaction, feeRecoveryPaymentId, feeStatuses, formatFeeAmount } from '@/lib/anchor-fee-collection';
import { ContentModal } from '@/components/ContentModal';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { Field, Notice, FeeStatus, TransactionLink, feeDate, feeFailure, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export function ChargeDetails({ charge, rules, settings, onRefresh, onClose }) {
  const { text, locale } = useFeeText(), [chargeId, setChargeId] = useState(charge.chargeId || ''), [busy, setBusy] = useState(false), [submitted, setSubmitted] = useState(false), [error, setError] = useState(null), [message, setMessage] = useState(null);
  const lock = useRef(false), attempted = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const check = async event => {
    event?.preventDefault(); if (lock.current || attempted.current || !canReconcileFee(charge)) return;
    if (!chargeId.trim()) { setError(Object.assign(new Error(), { code: 'invalidChargeId' })); return; }
    lock.current = true; attempted.current = true; setBusy(true); setError(null); setMessage(null);
    try { await api.anchorCharges.reconcile(charge.reference, chargeId.trim()); if (alive.current) { setSubmitted(true); setMessage('queued'); } }
    catch (failure) { if (alive.current) { setError(failure); setSubmitted(true); if (!failure.status || failure.status >= 500 || failure.status === 408) setMessage('checkUnknown'); } }
    finally { if (alive.current) { await onRefresh(); if (alive.current) setBusy(false); } lock.current = false; }
  };
  const rule = rules.find(row => row.id === charge.ruleId), primary = feePrimaryTransaction(charge, rules), split = feeChargeSplit(charge), recovered = feePaidThroughRecovery(charge), recoveryPayment = feeRecoveryPaymentId(charge);
  const rows = [
    [text('code'), charge.manualRequest ? text('manual') : rule?.code || charge.ruleId], [text('trigger'), rule ? text(rule.trigger) : '—'], [text('description'), charge.description],
    [text('reportCostAllocation'), formatFeeAmount(split.provider, locale, true)], [text('reportOwnAllocation'), formatFeeAmount(split.revenue, locale, true)],
    ...(charge.manualRequest ? [[text('requestId'), charge.manualRequest.requestId], [text('manual'), `#${charge.manualRequest.adminId}`]] : []),
    [text('created'), feeDate(charge.createdAt, locale)], [text('card'), charge.cardId ? <Link className={styles.link} href={`/dashboard/cards/cards?cardId=${encodeURIComponent(charge.cardId)}`}>#{charge.cardId} ↗</Link> : null],
    [text('sourceCard'), charge.sourceId], [text('origin'), charge.originReference], [text('chargeId'), charge.chargeId],
    ...(recoveryPayment ? [[text('customerRecoveryPaymentId'), recoveryPayment]] : []),
    [text('destination'), charge.revenueAccountId], [text('currentDestination'), settings?.revenueAccountId || text('notSet')],
    ...(charge.maintenanceBatchId ? [[text('batchApproval'), <Link key="batch" className={styles.link} href={`/dashboard/cards/anchor-fees?maintenanceBatchId=${encodeURIComponent(charge.maintenanceBatchId)}#maintenance-batches`}>{charge.maintenanceBatchId} ↗</Link>]] : []),
    [text('originalTransaction'), <TransactionLink key="origin" id={charge.originTransactionId} label={charge.originTransactionId ? `#${charge.originTransactionId}` : ''} />],
    [text('feeEntry'), <TransactionLink key="fee" id={charge.transactionId} label={charge.transactionId ? `#${charge.transactionId}` : ''} />]
  ];
  return <ContentModal title={charge.reference} closeLabel={text('close')} closeActionLabel={text('close')} onClose={() => { if (!busy) onClose(); }}>
    <div className={styles.editor}>
      <div className={styles.sectionHead}><strong className={styles.chargeAmount}>{formatFeeAmount(charge.amountMinor, locale, true)}</strong><FeeStatus status={charge.status} /></div>
      <p className={styles.hint}>{text('separateStatus')}</p>
      {recovered ? <Notice><strong>{text('paidThroughRecovery')}</strong><p>{text('paidThroughRecoveryHelp')}</p><Link className={styles.link} href="/dashboard/cards/fee-recoveries">{text('recoverUnpaidFees')} ↗</Link></Notice> : null}
      {primary ? <TransactionLink id={primary.id} timeline label={text(primary.kind === 'originalTransaction' ? 'reportOriginalTimeline' : 'reportTimeline')} /> : null}
      <dl className={styles.detailGrid}>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
      {settings && charge.revenueAccountId !== settings.revenueAccountId ? <Notice>{text('destinationChanged')}</Notice> : null}
      {charge.errorCode ? <Notice error={!recovered}><strong>{text('diagnostic')}: {charge.errorCode}</strong>{!recovered ? <div>{text(feeErrorKey(charge.errorCode))}</div> : null}</Notice> : null}
      <Notice error>{error ? feeFailure(error, text) : null}</Notice><Notice>{message ? <>{text(message)}{message === 'queued' ? <div>{text('checkQueuedHelp')}</div> : null}</> : null}</Notice>
      {canReconcileFee(charge) ? <form onSubmit={check} className={styles.inquiry}>
        <h3>{text('check')}</h3><p className={styles.hint}>{text('checkHelp')}</p>
        <Field label={text('chargeId')}><input name="chargeId" value={chargeId} disabled={busy || submitted} autoComplete="off" required onChange={event => setChargeId(event.target.value)} /></Field>
        <button type="submit" className="btn-primary" disabled={busy || submitted}>{text(busy ? 'checking' : 'check')}</button>
      </form> : null}
      <button type="button" className="btn-neutral" disabled={busy} onClick={onRefresh}>{text('refresh')}</button>
    </div>
  </ContentModal>;
}

export default function Charges({ rules, settings, refreshVersion = 0, children }) {
  const { text, locale } = useFeeText(), [rows, setRows] = useState(null), [status, setStatus] = useState(''), [limit, setLimit] = useState(50), [offset, setOffset] = useState(0), [loading, setLoading] = useState(true), [error, setError] = useState(null), [selected, setSelected] = useState(null), [copied, setCopied] = useState(null);
  const alive = useRef(true), sequence = useRef(0);
  const load = useCallback(async (reference = null) => {
    const id = ++sequence.current; setLoading(true); setError(null);
    try {
      const result = checkedFeeCharges(await api.anchorCharges.list({ ...(status ? { status } : {}), limit, offset }));
      // Reconciliation can move a charge out of the selected status or page.
      let updated = reference && result.find(row => row.reference === reference);
      if (reference && !updated) {
        [updated] = checkedFeeCharges([await api.anchorCharges.get(reference)]);
        if (updated.reference !== reference) throw Object.assign(new Error(), { code: 'invalidResponse' });
      }
      if (alive.current && id === sequence.current) {
        setRows(result);
        setSelected(previous => previous && (previous.reference === reference ? updated : result.find(row => row.reference === previous.reference) || null));
      }
    } catch (failure) { if (alive.current && id === sequence.current) { setError(failure); setRows(null); setSelected(null); } }
    finally { if (alive.current && id === sequence.current) setLoading(false); }
  }, [status, limit, offset, refreshVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { alive.current = true; load(); return () => { alive.current = false; }; }, [load]);
  const copy = async reference => { try { await navigator.clipboard.writeText(reference); if (alive.current) setCopied('copied'); } catch { if (alive.current) setCopied('copyFailed'); } };
  return <section id="fee-charges" className={`card ${styles.section}`} aria-busy={loading}>
    <div className={styles.sectionHead}><div><h2>{text('taskHistory')}</h2><p>{text('historyHelp')}</p></div><button className="btn-neutral" disabled={loading} onClick={() => load()}>{text('refresh')}</button></div>
    <details className={styles.advanced}><summary>{text('filters')}{status ? ` · ${text(status)}` : ''}</summary><div className={styles.formGrid}>
      <Field label={text('status')}><select name="status" value={status} disabled={loading} onChange={event => { setStatus(event.target.value); setOffset(0); setRows(null); }}><option value="">{text('allStatuses')}</option>{feeStatuses.map(value => <option key={value} value={value}>{text(value)}</option>)}</select></Field>
      <Field label={text('pageSize')}><select name="limit" value={limit} disabled={loading} onChange={event => { setLimit(Number(event.target.value)); setOffset(0); setRows(null); }}>{[25, 50, 100, 200].map(value => <option key={value} value={value}>{value}</option>)}</select></Field>
    </div></details>
    <Notice error>{error ? feeFailure(error, text) : null}</Notice><Notice>{copied ? text(copied) : null}</Notice>
    {loading && !rows ? <p role="status">{text('loading')}</p> : rows?.length ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['reference', 'rules', 'amount', 'status', 'created', 'transaction'].map(key => <th key={key}>{text(key)}</th>)}<th><span className={styles.srOnly}>{text('details')}</span></th></tr></thead><tbody>
      {rows.map(charge => { const rule = rules.find(item => item.id === charge.ruleId), primary = feePrimaryTransaction(charge, rules); return <tr key={charge.reference}>
        <td><button className={styles.referenceButton} onClick={() => setSelected(charge)}>{charge.reference}</button><button className={styles.copy} aria-label={`${text('copy')} ${charge.reference}`} title={text('copy')} onClick={() => copy(charge.reference)}>⧉</button><small className={styles.sub}>{charge.description}</small></td>
        <td><strong>{charge.manualRequest ? text('manual') : rule ? text(rule.trigger) : charge.ruleId}</strong>{rule ? <small className={`${styles.sub} ${styles.code}`}>{rule.code}</small> : null}
          {charge.cardId && <Link className={`${styles.link} ${styles.sub}`} href={`/dashboard/cards/cards?cardId=${encodeURIComponent(charge.cardId)}`}>{text('card')} #{charge.cardId} ↗</Link>}
        </td>
        <td className={styles.money}>{formatFeeAmount(charge.amountMinor, locale, true)}</td><td><FeeStatus status={charge.status} />{feePaidThroughRecovery(charge) ? <span className={styles.sub}>{text('paidThroughRecovery')}</span> : null}</td><td>{feeDate(charge.createdAt, locale)}</td>
        <td>{primary ? <TransactionLink id={primary.id} label={text(primary.kind)} /> : <small className={styles.hint}>{text('missingOrigin')}</small>}
          {charge.originReference && <small className={`${styles.sub} ${styles.code}`}>{charge.originReference}</small>}
          {charge.chargeId && <small className={`${styles.sub} ${styles.code}`}>{text('chargeId')} · {charge.chargeId}</small>}
        </td>
        <td><button className="btn-neutral btn-sm" onClick={() => setSelected(charge)}>{text('details')}</button></td>
      </tr>; })}
    </tbody></table></div> : rows ? <div className={styles.emptyState}><strong>{text('noCharges')}</strong><p>{text('chargeEmptyHelp')}</p></div> : <button className="btn-neutral" onClick={() => load()}>{text('retry')}</button>}
    <div className={styles.actions}><button className="btn-neutral btn-sm" disabled={loading || offset === 0} onClick={() => { setOffset(Math.max(0, offset - limit)); setRows(null); }}>{text('previous')}</button><span>{text('page', { page: offset / limit + 1 })}</span><button className="btn-neutral btn-sm" disabled={loading || !rows || rows.length < limit} onClick={() => { setOffset(offset + limit); setRows(null); }}>{text('next')}</button></div>
    <details className={styles.advanced}><summary>{text('aboutCharges')}</summary><p className={styles.hint}>{text('separateStatus')}</p><p className={styles.hint}>{text('pageNote')}</p></details>
    {children}
    {selected ? <ChargeDetails key={selected.reference} charge={selected} rules={rules} settings={settings} onRefresh={() => load(selected.reference)} onClose={() => setSelected(null)} /> : null}
  </section>;
}
