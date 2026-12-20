'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { checkedReimbursements } from '@/lib/admin-card-fee-recovery';
import { formatFeeAmount } from '@/lib/anchor-fee-collection';
import { ContentModal } from '@/components/ContentModal';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { Field, Notice, TransactionLink } from './Common';
import styles from './anchor-fees.module.css';

export const reimbursementFingerprint = row => JSON.stringify([row.recovery_item_id, row.item_key, String(row.card_id), String(row.account_id), row.status, String(row.amount_minor), String(row.provider_cost_minor), String(row.reimbursed_minor), String(row.outstanding_reimbursement_minor), row.evidence]);
export default function FeeRecoveryReimbursements({ work, text, locale }) {
  const [selected, setSelected] = useState(null);
  return <section className={`card ${styles.section}`} aria-busy={work.listLoading}>
    <div className={styles.sectionHead}><h2>{text('reimbursements')}</h2><button className="btn-neutral" type="button" disabled={work.listLoading} onClick={() => work.loadList()}>{text('refresh')}</button></div>
    <p className={styles.hint}>{text('recordHelp')}</p><p className={styles.hint}>{text('amountHelp')}</p><Notice error>{work.listError ? work.listError.message || text('invalid') : null}</Notice>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['fee', 'card', 'excess', 'remainingRefund', 'details'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>{work.reimbursements?.map(row => <tr key={row.item_key}><td><code>{row.item_key}</code></td><td><Link className={styles.link} href={`/dashboard/cards/cards?cardId=${encodeURIComponent(row.card_id)}`}>#{row.card_id} ↗</Link><small className={styles.sub}><Link className={styles.link} href={`/dashboard/accounts/accounts/${encodeURIComponent(row.account_id)}`}>{text('account')} #{row.account_id} ↗</Link></small></td><td>{formatFeeAmount(row.amount_minor, locale, true)}<small className={styles.sub}>{text('cost')}: {formatFeeAmount(row.provider_cost_minor, locale, true)}</small><small className={styles.sub}>{text('revenueAdjustment')}: {formatFeeAmount(row.fondeka_revenue_adjustment_minor, locale, true)}</small></td><td>{formatFeeAmount(row.outstanding_reimbursement_minor, locale, true)}<small className={styles.sub}>{text('refunded')}: {formatFeeAmount(row.reimbursed_minor, locale, true)}</small></td><td><button className="btn-neutral btn-sm" type="button" disabled={work.listLoading} onClick={() => setSelected(row)}>{text('record')}</button></td></tr>)}{work.reimbursements?.length === 0 ? <tr><td colSpan={5}>{text('empty')}</td></tr> : null}</tbody></table></div>
    <div className={styles.actions}><button type="button" className="btn-neutral btn-sm" disabled={work.listLoading || work.refundOffset === 0} onClick={() => work.setRefundOffset(Math.max(0, work.refundOffset - 50))}>{text('previous')}</button><span>{text('page', { page: work.refundOffset / 50 + 1 })}</span><button type="button" className="btn-neutral btn-sm" disabled={work.listLoading || work.reimbursements?.length !== 50} onClick={() => work.setRefundOffset(work.refundOffset + 50)}>{text('next')}</button></div><p className={styles.hint}>{text('pageOnly')}</p>
    {selected ? <ReimbursementRecord key={`${selected.recovery_item_id}:${selected.item_key}`} row={selected} offset={work.refundOffset} text={text} locale={locale} onClose={() => setSelected(null)} onChanged={work.loadList} onDenied={work.handleError} /> : null}
  </section>;
}
export function ReimbursementRecord({ row, offset, text, locale, onClose, onChanged, onDenied }) {
  const [reference, setReference] = useState(''), [confirmed, setConfirmed] = useState(false), [busy, setBusy] = useState(false), [attempted, setAttempted] = useState(false), [message, setMessage] = useState(null), [error, setError] = useState(null);
  const lock = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const record = async event => {
    event.preventDefault(); if (lock.current || attempted || !confirmed || !reference.trim() || reference.trim().length > 500) return;
    lock.current = true; setBusy(true); setError(null);
    let dispatched = false;
    try {
      const current = checkedReimbursements(await api.cardFeeRecoveries.reimbursements({ limit: 50, offset })).find(item => item.recovery_item_id === row.recovery_item_id && item.item_key === row.item_key);
      if (!current || reimbursementFingerprint(current) !== reimbursementFingerprint(row)) throw Object.assign(new Error(), { code: 'reimbursementChanged' });
      if (!alive.current) return;
      dispatched = true; setAttempted(true); setConfirmed(false);
      await api.cardFeeRecoveries.recordReimbursement({ recoveryItemId: row.recovery_item_id, itemKey: row.item_key, reimbursementReference: reference.trim() });
      if (alive.current) setMessage('recordSaved');
    } catch (failure) { if (alive.current) { onDenied(failure); setError(failure.code === 'reimbursementChanged' ? text('reimbursementChanged') : dispatched ? text('recordUnknown') : failure.message || text('invalid')); setConfirmed(false); } }
    finally { lock.current = false; if (alive.current) { setBusy(false); await onChanged('reimbursements'); } }
  };
  return <ContentModal title={text('record')} onClose={() => { if (!lock.current) onClose(); }} closeLabel={text('close')} closeActionLabel={text('close')}><div className={styles.editor} aria-busy={busy}>
    <p>{text('recordHelp')}</p><strong className={styles.chargeAmount}>{formatFeeAmount(row.outstanding_reimbursement_minor, locale, true)}</strong><code>{row.item_key}</code>
    <h3>{text('evidence')}</h3>{row.evidence.map((proof, index) => <div key={index} className={styles.paymentSync}><strong>{proof.source} · {formatFeeAmount(proof.amount_minor, locale, true)}</strong><code className={styles.sub}>{proof.reference}</code>{proof.transaction_id ? <TransactionLink id={proof.transaction_id} label={text('originalTransaction')} /> : null}</div>)}
    <Notice error>{error}</Notice><Notice>{message ? text(message) : null}</Notice>
    <form className={styles.editor} onSubmit={record}><Field label={text('refundReference')}><input name="reimbursementReference" value={reference} required maxLength={500} disabled={busy || attempted} onChange={event => setReference(event.target.value)} /></Field><label className={styles.switchRow}><input name="reimbursementConfirmed" type="checkbox" checked={confirmed} disabled={busy || attempted} onChange={event => setConfirmed(event.target.checked)} /><span>{text('refundConfirm')}</span></label><button className="btn-primary" type="submit" disabled={busy || attempted || !confirmed || !reference.trim()}>{text('recordButton')}</button></form>
  </div></ContentModal>;
}
