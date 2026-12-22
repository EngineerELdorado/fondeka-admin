'use client';

import { feeAmountFields } from '@/lib/anchor-fee-collection';
import { cardFeeHasAmount, cardFeeRecoveryPayment, cardFeeRevenueReporting, cardMoney, cardPaymentReporting, hasCardFeeSummary } from '@/lib/card-fee-reporting';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { Notice, TransactionLink, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export function CardFeeAccountingStatus({ status }) {
  const { text } = useFeeText();
  const known = ['INITIATED', 'PROCESSING', 'MANUAL_INTERVENTION_REQUIRED', 'COMPLETED', 'FAILED', 'CANCELED', 'CANCELLED', 'QUEUED', 'SUBMITTING', 'PENDING', 'REVIEW_REQUIRED', 'AUTHORIZED'];
  return <span className={styles.badge} data-tone={status === 'COMPLETED' ? 'success' : ['MANUAL_INTERVENTION_REQUIRED', 'REVIEW_REQUIRED', 'FAILED'].includes(status) ? 'warning' : 'neutral'}>{known.includes(status) ? text(`reportStatus_${status}`) : status || '—'}</span>;
}
export function CardFeeAmount({ transaction }) {
  const { locale } = useFeeText(), row = feeAmountFields(transaction);
  return <span className={styles.money}>{cardMoney(row?.amount, row?.currency, locale)}</span>;
}
export function CardFeeRevenue({ transaction }) {
  const { text, locale } = useFeeText(), recognition = cardFeeRevenueReporting(transaction);
  if (!recognition) return null;
  return <div className={styles.evidence}>
    <h3>{text('recognizedCardFeeRevenue')}</h3>
    <dl className={styles.detailGrid}>{[['revenueUsd', 'recognizedCardFeeRevenue'], ['persistedAmountUsd', 'cardFeeRecognizedAmount'], ['persistedRevenueUsd', 'cardFeeRecognizedRevenue']].map(([key, label]) => <div key={key}><dt>{text(label)}</dt><dd>{cardMoney(recognition[key], 'USD', locale)}</dd></div>)}</dl>
    <p className={styles.hint}>{text('cardFeeRecognitionHelp')}</p>
    {recognition.persistedAmountUsd == null || recognition.persistedRevenueUsd == null ? <p className={styles.hint}>{text('cardFeeRecognitionSnapshotMissing')}</p> : null}
  </div>;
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
export function CardFeeRecoveryPayment({ fee, payload, compact = false }) {
  const { text } = useFeeText(), proof = cardFeeRecoveryPayment(fee, payload);
  if (!proof) return null;
  const link = <TransactionLink id={proof.transactionId} label={proof.reference || text('recoveryCollectingPayment')} />;
  if (compact) return <span className={styles.sub}><strong>{text('paidThroughRecovery')}</strong><span className={styles.sub}>{link}</span></span>;
  return <div className={styles.evidence}>
    <h3>{text('paidThroughRecovery')}</h3>{link}<p className={styles.hint}>{text('recoveryAccountingHelp')}</p>
    <dl className={styles.detailGrid}>
      {proof.paymentId ? <div><dt>{text('customerRecoveryPaymentId')}</dt><dd>{proof.paymentId}</dd></div> : null}
      {proof.accountingTransactionId ? <div><dt>{text('recoveryAccountingEntry')}</dt><dd><TransactionLink id={proof.accountingTransactionId} label={`#${proof.accountingTransactionId}`} /></dd></div> : null}
      {proof.providerStatus ? <div><dt>{text('recoveryNativeAttemptStatus')}</dt><dd>{proof.providerStatus}</dd></div> : null}
    </dl>
    {proof.providerOutcomePending ? <Notice>{text('recoveryProviderStillPending')}</Notice> : null}
    {proof.additionalProviderCollectionRequiresReview ? <Notice error><strong>{text('recoveryAdditionalCollection')}</strong><p>{text('recoveryAdditionalCollectionHelp')}</p><Link className={styles.link} href="/dashboard/cards/fee-recoveries?tab=reimbursements">{text('recoveryOpenExcess')} ↗</Link></Notice> : null}
  </div>;
}
export function CardFeeCustomerPaymentPreview({ fee, compact = false }) {
  const { text, locale } = useFeeText(), preview = fee?.customerPaymentRecoveryPreview;
  if (fee?.action != null && fee.action !== 'CARD_SERVICE_FEE' || preview?.hypothetical !== true || typeof preview.feeItem?.explanation !== 'string' || !preview.feeItem.explanation.trim()) return null;
  const language = typeof preview.locale === 'string' && preview.locale.trim() ? preview.locale : undefined;
  const subject = typeof preview.notificationSubject === 'string' && preview.notificationSubject.trim() ? preview.notificationSubject : null;
  const message = typeof preview.notificationMessage === 'string' && preview.notificationMessage.trim() ? preview.notificationMessage : null;
  const content = <>
    <p className={styles.hint}>{text('customerPaymentPreviewHelp')}</p>
    <dl className={styles.feeSummaryGrid}>
      <div><dt>{text('customerPaymentPreviewLanguage')}</dt><dd>{language || '—'}</dd></div>
      <div><dt>{text('customerPaymentPreviewAmount')}</dt><dd>{cardMoney(preview.feeItem.amount, preview.feeItem.currency, locale)}</dd></div>
    </dl>
    <div className={styles.customerMessage}><h4>{text('customerPaymentPreviewExplanation')}</h4><p lang={language}>{preview.feeItem.explanation}</p></div>
    <div className={styles.customerMessage}>
      <h4>{text('customerPaymentPreviewNotification')}</h4>
      {subject ? <p lang={language}><strong>{subject}</strong></p> : null}
      {message ? <p lang={language}>{message}</p> : <p className={styles.hint}>{text('customerPaymentPreviewNotificationUnavailable')}</p>}
    </div>
  </>;
  if (compact) return <details className={styles.customerPaymentPreview}>
    <summary>{text('customerPaymentPreviewTitle')}{fee.reference ? ` · ${fee.reference}` : null}</summary>{content}
  </details>;
  return <section className={styles.evidence} aria-label={text('customerPaymentPreviewTitle')}><h3>{text('customerPaymentPreviewTitle')}</h3>{content}</section>;
}
export default function TransactionFees({ transaction, payload }) {
  const { text, locale } = useFeeText(), fee = transaction?.action === 'CARD_SERVICE_FEE', related = Array.isArray(transaction?.cardFees) ? transaction.cardFees : [];
  if (!fee && !hasCardFeeSummary(transaction) && !related.length && !cardFeeRevenueReporting(transaction)) return null;
  return <section className={`card ${styles.section}`} aria-label={text('reportCardFees')}>
    {fee ? <>
      <div className={styles.sectionHead}><div><h2>{text('reportFeeDebit')}</h2><strong className={styles.chargeAmount}><CardFeeAmount transaction={transaction} /></strong></div><CardFeeAccountingStatus status={transaction.status} /></div>
      <CardFeeRecoveryPayment fee={transaction} payload={payload} />
      <CardFeeCustomerPaymentPreview fee={transaction} />
      <dl className={styles.detailGrid}>{[['externalFeeAmount', 'reportCostAllocation'], ['internalFeeAmount', 'reportOwnAllocation']].map(([key, label]) => <div key={key}><dt>{text(label)}</dt><dd>{cardMoney(transaction[key], transaction.currency, locale)}</dd></div>)}</dl>
      <p className={styles.hint}>{text('reportAllocationHelp')}</p><OriginalCardTransaction transaction={transaction} />
    </> : <CardFeeSummary transaction={transaction} />}
    <CardFeeRevenue transaction={transaction} />
    {related.length ? <div className={styles.editor}><h3>{text('reportRelated')}</h3><p className={styles.hint}>{text('reportRelatedHelp')}</p>
      <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['reportReference', 'reportFeeDebit', 'reportCostAllocation', 'reportOwnAllocation', 'reportRecognized', 'reportStatus'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>
        {related.map((row, index) => <tr key={row.transactionId || row.reference || index}>
          <td>{row.transactionId ? <TransactionLink id={row.transactionId} label={row.reference || `#${row.transactionId}`} /> : <strong>{row.reference || '—'}</strong>}<span className={styles.sub}>{row.reason}</span><span className={styles.sub}>{row.transactionId ? <TransactionLink id={row.transactionId} timeline label={text('reportTimeline')} /> : text('reportNotAccounted')}</span></td>
          {['amount', 'providerCostAmount', 'fondekaFeeAmount', 'recognizedRevenueAmount'].map(key => <td key={key} className={styles.money}>{cardMoney(row[key], row.currency, locale)}</td>)}
          <td><CardFeeAccountingStatus status={row.status} /><CardFeeRecoveryPayment fee={row} compact /></td>
        </tr>)}
      </tbody></table></div>
      {related.map((row, index) => <CardFeeCustomerPaymentPreview key={row.transactionId || row.reference || index} fee={row} compact />)}
    </div> : null}
    <p className={styles.hint}>{text('reportSeparate')}</p>
  </section>;
}
