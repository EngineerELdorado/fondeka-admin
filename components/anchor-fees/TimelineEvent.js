'use client';

import { feeChargeSplit, feeErrorKey, formatFeeAmount } from '@/lib/anchor-fee-collection';
import { cardRecoveryTransactionId, cardTimelineOrigin } from '@/lib/card-fee-reporting';
import { FeeStatus, TransactionLink, useFeeText } from './Common';

export default function AnchorFeeTimelineEvent({ event }) {
  const { text, locale } = useFeeText();
  if (event?.type === 'RELATED_CARD_TRANSACTION' || event?.operation === 'RELATED_CARD_TRANSACTION') return <div style={{ display: 'grid', gap: '.5rem', fontSize: '.85rem' }}>
    <strong>{text('reportOriginal')}</strong><span>{text('reportProviderOnOriginal')}</span><TransactionLink id={cardTimelineOrigin(event)} timeline label={text('reportOriginalTimeline')} />
  </div>;
  if (event?.providerName === 'FONDEKA' && event.operation === 'CARD_FEE_COMPLETED_BY_RECOVERY' && event.status === 'COMPLETED') {
    const proof = event.payload || {};
    return <div style={{ display: 'grid', gap: '.5rem', fontSize: '.85rem' }}>
      <strong>{text('paidThroughRecovery')}</strong><span>{text('recoveryAccountingHelp')}</span>
      <TransactionLink id={cardRecoveryTransactionId(proof.recoveryTransactionId)} label={proof.recoveryTransactionReference || text('recoveryCollectingPayment')} />
      {proof.recoveryPaymentId ? <span>{text('customerRecoveryPaymentId')}: {proof.recoveryPaymentId}</span> : null}
      {proof.providerOutcomePending === true ? <span>{text('recoveryProviderStillPending')}</span> : null}
    </div>;
  }
  const walletRepayment = event?.providerName === 'FONDEKA' && event.operation === 'CARD_FEE_WALLET_REPAID';
  if (event?.providerName !== 'ANCHOR' && !walletRepayment) return null;
  const payload = event.payload && typeof event.payload === 'object' ? event.payload : {};
  if (!walletRepayment && !['CARD_FEE_LINKED', 'CARD_FEE_STATUS', 'CREATE_CHARGE', 'GET_CHARGE', 'GET_CHARGE_DISCOVERY', 'CHARGE_WEBHOOK'].includes(event.operation)) return null;
  let split;
  try { if (payload.currency === 'USD') split = feeChargeSplit(payload); } catch { /* Raw timeline evidence remains available when the split is incomplete. */ }
  return <div style={{ display: 'grid', gap: '.35rem', fontSize: '.8rem', overflowWrap: 'anywhere' }}>
    {walletRepayment ? <><strong>{text('riskWalletPaid')} · {formatFeeAmount(payload.amountMinor, locale, true)}</strong><TransactionLink id={payload.feeTransactionId} label={text('feeEntry')} /></> : null}
    {event.operation === 'CARD_FEE_LINKED' ? <><strong>{text('feeLinked')} · {payload.currency === 'USD' ? formatFeeAmount(payload.amountMinor, locale, true) : '—'}</strong><span>{text('reportLinkedOnly')}</span><span>{payload.feeReference}</span><TransactionLink id={payload.feeTransactionId} label={text('feeEntry')} /></> : null}
    {event.operation === 'CARD_FEE_STATUS' ? <><strong>{text('reportFeeStatus')} · {payload.currency === 'USD' ? formatFeeAmount(payload.amountMinor, locale, true) : '—'}</strong><FeeStatus status={event.status} /><span>{payload.feeReference}</span><TransactionLink id={payload.feeTransactionId} label={text('feeEntry')} />{payload.errorCode ? <span>{payload.errorCode} · {text(feeErrorKey(payload.errorCode))}</span> : null}</> : null}
    {split?.provider != null ? <span>{text(walletRepayment ? 'providerCost' : 'reportCostAllocation')}: {formatFeeAmount(split.provider, locale, true)} · {text(walletRepayment ? 'fondekaRevenue' : 'reportOwnAllocation')}: {formatFeeAmount(split.revenue, locale, true)}</span> : null}
    {payload.captureSource ? <span>{text('capture')}: {payload.captureSource}</span> : null}
    {payload.webhookEventId ? <span>{text('webhook')}: {payload.webhookEventId}</span> : null}
  </div>;
}
