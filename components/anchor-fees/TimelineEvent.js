'use client';

import { feeChargeSplit, formatFeeAmount } from '@/lib/anchor-fee-collection';
import { TransactionLink, useFeeText } from './Common';

export default function AnchorFeeTimelineEvent({ event }) {
  const { text, locale } = useFeeText();
  const walletRepayment = event?.providerName === 'FONDEKA' && event.operation === 'CARD_FEE_WALLET_REPAID';
  if (event?.providerName !== 'ANCHOR' && !walletRepayment) return null;
  const payload = event.payload && typeof event.payload === 'object' ? event.payload : {};
  if (!walletRepayment && !['CARD_FEE_LINKED', 'CREATE_CHARGE', 'GET_CHARGE', 'GET_CHARGE_DISCOVERY', 'CHARGE_WEBHOOK'].includes(event.operation)) return null;
  let split;
  try { if (payload.currency === 'USD') split = feeChargeSplit(payload); } catch { /* Raw timeline evidence remains available when the split is incomplete. */ }
  return <div style={{ display: 'grid', gap: '.35rem', fontSize: '.8rem', overflowWrap: 'anywhere' }}>
    {walletRepayment ? <><strong>{text('riskWalletPaid')} · {formatFeeAmount(payload.amountMinor, locale, true)}</strong><TransactionLink id={payload.feeTransactionId} label={text('feeEntry')} /></> : null}
    {event.operation === 'CARD_FEE_LINKED' ? <><strong>{text('feeLinked')} · {payload.currency === 'USD' ? formatFeeAmount(payload.amountMinor, locale, true) : '—'}</strong><span>{payload.feeReference}</span><TransactionLink id={payload.feeTransactionId} label={text('feeEntry')} /></> : null}
    {split?.provider != null ? <span>{text('providerCost')}: {formatFeeAmount(split.provider, locale, true)} · {text('fondekaRevenue')}: {formatFeeAmount(split.revenue, locale, true)}</span> : null}
    {payload.captureSource ? <span>{text('capture')}: {payload.captureSource}</span> : null}
    {payload.webhookEventId ? <span>{text('webhook')}: {payload.webhookEventId}</span> : null}
  </div>;
}
