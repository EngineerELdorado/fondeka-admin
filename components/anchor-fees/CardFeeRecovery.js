'use client';

import { useAuth } from '@/contexts/AuthContext';
import { anchorFeeAccess, formatFeeAmount } from '@/lib/anchor-fee-collection';
import { riskHref, riskId } from '@/lib/anchor-card-risk';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { useFeeText } from './Common';
import { RiskState } from './RiskDebtReview';
import styles from './anchor-fees.module.css';

export function CardRiskLink({ accountId, enrollment = false }) {
  const { adminProfile } = useAuth(), { text } = useFeeText();
  return anchorFeeAccess(adminProfile) ? <Link className="btn-neutral btn-sm" href={`${riskHref(accountId)}${enrollment ? '#product-enrollment' : ''}`}>{text(enrollment ? 'riskPolicies' : 'riskViewAccount')}</Link> : null;
}
export function CardFeeBalance({ card, compact = false }) {
  const { adminProfile } = useAuth(), { text, locale } = useFeeText();
  if (!anchorFeeAccess(adminProfile) || card?.outstandingCardFees == null && card?.blockReason !== 'CARD_FEE_ARREARS') return null;
  if (compact) return <span className={styles.hint}>{text('riskCardOutstanding')}: {formatFeeAmount(card.outstandingCardFees, locale)}</span>;
  return <div className={styles.inquiry}><strong>{text('riskCardOutstanding')}: {formatFeeAmount(card.outstandingCardFees, locale)}</strong><p className={styles.hint}>{text('riskAfterPayment')}</p><CardRiskLink accountId={card.accountId} /></div>;
}
export default function CardFeeRecovery({ transaction }) {
  const { adminProfile } = useAuth(), { text, locale } = useFeeText();
  if (!anchorFeeAccess(adminProfile) || !Array.isArray(transaction?.cardFeeRecovery) || !transaction.cardFeeRecovery.length) return null;
  return <section className={`card ${styles.section}`}>
    <div className={styles.sectionHead}><h2>{text('riskRecoveryTitle')}</h2>{riskId(transaction.accountId) ? <CardRiskLink accountId={transaction.accountId} /> : null}</div>
    <p className={styles.hint}>{text('riskMerchantFailed')}</p>
    {transaction.cardFeeRecovery.map(debt => <div key={debt.id} className={styles.inquiry}><div className={styles.sectionHead}><strong>{text('riskCustomerFee')}: {debt.currency === 'USD' ? formatFeeAmount(debt.amount, locale) : '—'}</strong><RiskState status={debt.status} /></div><span className={styles.hint}>{text('riskCardOutstanding')}: {debt.currency === 'USD' ? formatFeeAmount(debt.outstandingAmount, locale) : '—'}</span><span className={styles.sub}>{debt.id}</span></div>)}
  </section>;
}
