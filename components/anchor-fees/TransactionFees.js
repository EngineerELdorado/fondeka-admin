'use client';

import { feeAmountFields } from '@/lib/anchor-fee-collection';
import { cardFeeHasAmount, cardMoney, cardPaymentReporting, hasCardFeeSummary } from '@/lib/card-fee-reporting';
import { TransactionLink, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export function CardFeeAccountingStatus({ status }) {
  const { text } = useFeeText();
  const known = ['PROCESSING', 'MANUAL_INTERVENTION_REQUIRED', 'COMPLETED', 'FAILED', 'CANCELED', 'CANCELLED', 'QUEUED', 'SUBMITTING', 'PENDING', 'REVIEW_REQUIRED', 'AUTHORIZED'];
  return <span className={styles.badge} data-tone={status === 'COMPLETED' ? 'success' : ['MANUAL_INTERVENTION_REQUIRED', 'REVIEW_REQUIRED', 'FAILED'].includes(status) ? 'warning' : 'neutral'}>{known.includes(status) ? text(`reportStatus_${status}`) : status || '—'}</span>;
}
export function CardFeeAmount({ transaction }) {
  const { locale } = useFeeText(), row = feeAmountFields(transaction);
  return <span className={styles.money}>{cardMoney(row?.amount, row?.currency, locale)}</span>;
}
export function CardPaymentDetails({ transaction, payload }) {
  const { text, locale } = useFeeText(), report = cardPaymentReporting(transaction, payload);
  if (!report) return null;
  return <section className={styles.evidence} aria-label={text('paymentsReporting')}>
    <div className={styles.sectionHead}><h3>{text(report.completed ? 'paymentsPurchaseComplete' : 'paymentsReporting')}</h3><CardFeeAccountingStatus status={transaction.status} /></div>
    <p>{text(report.completed ? 'paymentsCompletedHelp' : 'paymentsLocalStatusHelp')}</p>
    <dl className={styles.detailGrid}>
      <div><dt>{text('paymentsAuthorized')}</dt><dd>{cardMoney(report.authorizedAmount, 'USD', locale)}</dd></div>
      <div><dt>{text('paymentsReportedSettlement')}</dt><dd>{cardMoney(report.settledAmount, 'USD', locale)}</dd></div>
      <div><dt>{text('paymentsProviderState')}</dt><dd>{report.providerStatus || '—'}</dd></div>
      <div><dt>{text('paymentsAmountBasis')}</dt><dd>{report.amountBasis ? text(`paymentsBasis_${report.amountBasis}`) : '—'}</dd></div>
      <div><dt>{text('paymentsPosting')}</dt><dd>{report.reportingOnly == null ? '—' : text(report.reportingOnly ? 'paymentsNotPosted' : 'paymentsPosted')}</dd></div>
    </dl>
    {report.reportingOnly ? <p className={styles.hint}>{text('paymentsReportingOnlyHelp')}</p> : null}
    <details className={styles.advanced}><summary>{text('paymentsProviderReportedFees')}</summary><p className={styles.hint}>{text('paymentsProviderFeesHelp')}</p>{report.providerReportedFees == null ? <p>—</p> : <pre className={styles.snapshot}>{JSON.stringify(report.providerReportedFees, null, 2)}</pre>}</details>
    <p className={styles.hint}>{text('paymentsSeparateStatus')}</p>
  </section>;
}
export function CardFeeSummary({ transaction, compact = false }) {
  const { text, locale } = useFeeText();
  if (!hasCardFeeSummary(transaction)) return null;
  const summary = transaction.cardFeeSummary, money = value => cardMoney(value, summary.currency, locale);
  if (compact) return <span className={styles.feeSummaryCompact}>
    <span>{text('reportCollected')}: <strong>{money(summary.collectedAmount)}</strong></span>
    {cardFeeHasAmount(summary.pendingAmount) ? <span>{text('reportPending')}: {money(summary.pendingAmount)}</span> : null}
    {cardFeeHasAmount(summary.reviewAmount) ? <span className={styles.paymentReview}>{text('reportReview')}: {money(summary.reviewAmount)}</span> : null}
  </span>;
  return <div className={styles.editor}><h3>{text('reportCardFees')}</h3>
    <dl className={styles.feeSummaryGrid}>{[['collectedAmount', 'reportCollected'], ['providerCostAmount', 'reportCost'], ['fondekaRevenueAmount', 'reportRevenue'], ['pendingAmount', 'reportPending'], ['reviewAmount', 'reportReview']].map(([key, label]) => <div key={key}><dt>{text(label)}</dt><dd>{money(summary[key])}</dd></div>)}</dl>
    <p className={styles.hint}>{text('reportSummaryHelp')}</p>
  </div>;
}
export function OriginalCardTransaction({ transaction }) {
  const { text } = useFeeText();
  if (!transaction?.originTransactionId) return null;
  return <div className={styles.inquiry}><strong>{text('reportOriginal')}</strong>
    <div className={styles.actions}><TransactionLink id={transaction.originTransactionId} label={`#${transaction.originTransactionId}`} /><TransactionLink id={transaction.originTransactionId} timeline label={text('reportOriginalTimeline')} /></div>
    <p className={styles.hint}>{text('reportProviderOnOriginal')}</p>
  </div>;
}
export default function TransactionFees({ transaction }) {
  const { text, locale } = useFeeText(), fee = transaction?.action === 'CARD_SERVICE_FEE', related = Array.isArray(transaction?.cardFees) ? transaction.cardFees : [];
  if (!fee && !hasCardFeeSummary(transaction) && !related.length) return null;
  return <section className={`card ${styles.section}`} aria-label={text('reportCardFees')}>
    {fee ? <>
      <div className={styles.sectionHead}><div><h2>{text('reportFeeDebit')}</h2><strong className={styles.chargeAmount}><CardFeeAmount transaction={transaction} /></strong></div><CardFeeAccountingStatus status={transaction.status} /></div>
      <dl className={styles.detailGrid}>{[['externalFeeAmount', 'reportCostAllocation'], ['internalFeeAmount', 'reportOwnAllocation']].map(([key, label]) => <div key={key}><dt>{text(label)}</dt><dd>{cardMoney(transaction[key], transaction.currency, locale)}</dd></div>)}</dl>
      <p className={styles.hint}>{text('reportAllocationHelp')}</p><OriginalCardTransaction transaction={transaction} />
    </> : <CardFeeSummary transaction={transaction} />}
    {related.length ? <div className={styles.editor}><h3>{text('reportRelated')}</h3><p className={styles.hint}>{text('reportRelatedHelp')}</p>
      <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['reportReference', 'reportFeeDebit', 'reportCostAllocation', 'reportOwnAllocation', 'reportRecognized', 'reportStatus'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>
        {related.map((row, index) => <tr key={row.transactionId || row.reference || index}>
          <td>{row.transactionId ? <TransactionLink id={row.transactionId} label={row.reference || `#${row.transactionId}`} /> : <strong>{row.reference || '—'}</strong>}<span className={styles.sub}>{row.reason}</span><span className={styles.sub}>{row.transactionId ? <TransactionLink id={row.transactionId} timeline label={text('reportTimeline')} /> : text('reportNotAccounted')}</span></td>
          {['amount', 'providerCostAmount', 'fondekaFeeAmount', 'recognizedRevenueAmount'].map(key => <td key={key} className={styles.money}>{cardMoney(row[key], row.currency, locale)}</td>)}
          <td><CardFeeAccountingStatus status={row.status} /></td>
        </tr>)}
      </tbody></table></div>
    </div> : null}
    <p className={styles.hint}>{text('reportSeparate')}</p>
  </section>;
}
