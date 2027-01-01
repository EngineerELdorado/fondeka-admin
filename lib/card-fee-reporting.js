const plainDecimal = value => {
  if (!['string', 'number', 'bigint'].includes(typeof value) || value === '' || typeof value === 'number' && (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)) return null;
  const match = String(value).match(/^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
  if (!match) return null;
  const exponent = Number(match[4] || 0); if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 40) return null;
  const digits = match[2] + (match[3] || ''), point = match[2].length + exponent;
  const plain = point <= 0 ? `0.${'0'.repeat(-point)}${digits}` : point >= digits.length ? digits + '0'.repeat(point - digits.length) : `${digits.slice(0, point)}.${digits.slice(point)}`;
  return match[1] + plain;
};
// Admin summaries are server-owned rollups. Never add child fee rows to them.
export function cardMoney(value, currency, locale = 'en') {
  const plain = plainDecimal(value);
  if (plain == null || !/^[A-Z]{3}$/.test(currency || '')) return '—';
  const [whole, fraction = ''] = plain.replace(/^-/, '').split('.'), significant = fraction.replace(/0+$/, '');
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(BigInt(whole));
  const decimal = new Intl.NumberFormat(locale).formatToParts(1.1).find(part => part.type === 'decimal').value;
  return `${plain.startsWith('-') ? '-' : ''}${number}${decimal}${significant.padEnd(2, '0')} ${currency}`;
}
const recognizedUsd = value => { const plain = plainDecimal(value); return plain != null && !plain.startsWith('-') ? plain : null; };
export function cardFeeRevenueReporting(row) {
  if (!['CARD_SERVICE_FEE', 'CARD_FEE_RECOVERY'].includes(row?.action)) return null;
  return {
    revenueUsd: recognizedUsd(row.recognizedCardFeeRevenueUsd),
    persistedAmountUsd: recognizedUsd(row.cardFeeRecognizedAmountUsd),
    persistedRevenueUsd: recognizedUsd(row.cardFeeRecognizedRevenueUsd)
  };
}
const sumUsd = values => {
  const parts = values.map(plainDecimal);
  if (parts.some(value => value == null)) return null;
  const scale = Math.max(2, ...parts.map(value => value.split('.')[1]?.length || 0));
  const units = parts.reduce((total, value) => {
    const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
    return total + BigInt(whole + fraction.padEnd(scale, '0')) * (value.startsWith('-') ? -1n : 1n);
  }, 0n);
  const digits = (units < 0n ? -units : units).toString().padStart(scale + 1, '0');
  return `${units < 0n ? '-' : ''}${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
};
export function cardFeeTransactionRevenue(row) {
  const recognition = cardFeeRevenueReporting(row);
  const cardPurchase = row?.action === 'CARD_ONLINE_PAYMENT' && row.status === 'COMPLETED'
    && row.currency === 'USD' && hasCardFeeSummary(row);
  if (!recognition && !cardPurchase) return null;
  // This includes any original internal fee plus direct and recovered fee income.
  // Never sum the linked fee rows or add the original fee a second time.
  const internalFeeRevenueUsd = cardPurchase ? recognizedUsd(row.cardFeeSummary.fondekaRevenueAmount)
    : row.action === 'CARD_SERVICE_FEE' ? recognition.revenueUsd : plainDecimal(row.usdInternalFeeAmount ?? 0);
  const commissionRevenueUsd = row.action === 'CARD_FEE_RECOVERY' ? recognition.revenueUsd : plainDecimal(row.usdCommissionAmount ?? 0);
  const fxRevenueUsd = plainDecimal(row.fxMarginBreakdown?.consolidatedUsdMarginAmount ?? row.usdFxMarginAmount ?? 0);
  const loanInterestRevenueUsd = plainDecimal(row.usdLoanInterestRevenueAmount ?? 0);
  return { cardFee: !cardPurchase, cardPurchase, internalFeeRevenueUsd, commissionRevenueUsd, fxRevenueUsd, loanInterestRevenueUsd,
    totalRevenueUsd: sumUsd([internalFeeRevenueUsd, commissionRevenueUsd, fxRevenueUsd, loanInterestRevenueUsd]) };
}
export const hasCardFeeSummary = row => row?.action !== 'CARD_SERVICE_FEE' && row?.cardFeeSummary && typeof row.cardFeeSummary === 'object' && row.cardFeeSummary.currency === 'USD';
export const cardFeeHasAmount = value => value != null && value !== '' && /[1-9]/.test(String(value).split(/[eE]/)[0]);
export const cardRecoveryTransactionId = value => ['number', 'string'].includes(typeof value) && /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value)) ? value : null;
export function cardFeeRecoveryPayment(row, payload = row?.receipt?.payload) {
  if (row?.status !== 'COMPLETED' || row.currency !== 'USD' || row.action != null && row.action !== 'CARD_SERVICE_FEE') return null;
  const receipt = payload?.collectionMethod === 'CUSTOMER_RECOVERY' ? payload : null;
  const directId = cardRecoveryTransactionId(row.recoveryTransactionId), receiptId = cardRecoveryTransactionId(receipt?.recoveryTransactionId);
  if (!directId && !receipt || directId && receiptId && String(directId) !== String(receiptId)) return null;
  return {
    transactionId: directId || receiptId,
    reference: typeof receipt?.recoveryTransactionReference === 'string' ? receipt.recoveryTransactionReference : null,
    paymentId: typeof receipt?.recoveryPaymentId === 'string' ? receipt.recoveryPaymentId : null,
    accountingTransactionId: cardRecoveryTransactionId(receipt?.accountingTransactionId),
    providerOutcomePending: receipt?.providerOutcomePending === true,
    additionalProviderCollectionRequiresReview: receipt?.additionalProviderCollectionRequiresReview === true,
    providerStatus: typeof receipt?.providerChargeStatus === 'string' ? receipt.providerChargeStatus : null
  };
}
export function cardPaymentReporting(transaction, payload = transaction?.receipt?.payload) {
  if (transaction?.action !== 'CARD_ONLINE_PAYMENT' || transaction.currency !== 'USD' || !payload || payload.provider !== 'ANCHOR') return null;
  const valid = value => ['string', 'number'].includes(typeof value) && !String(value).startsWith('-') && cardMoney(value, 'USD') !== '—';
  return {
    completed: transaction.status === 'COMPLETED',
    authorizedAmount: valid(payload.authorizedAmount) ? payload.authorizedAmount : null,
    settledAmount: valid(payload.settledAmount) ? payload.settledAmount : null,
    providerStatus: typeof payload.providerPaymentStatus === 'string' ? payload.providerPaymentStatus : null,
    amountBasis: ['AUTHORIZED', 'PROVIDER_REPORTED'].includes(payload.paymentAmountBasis) ? payload.paymentAmountBasis : null,
    reportingOnly: typeof payload.reportingOnly === 'boolean' ? payload.reportingOnly : null,
    providerReportedFees: payload.providerReportedFees ?? null
  };
}
export function cardTimelineOrigin(event) {
  if (event?.type !== 'RELATED_CARD_TRANSACTION' && event?.operation !== 'RELATED_CARD_TRANSACTION') return null;
  const id = event.payload?.originTransactionId ?? event.originTransactionId;
  return /^[1-9]\d*$/.test(String(id ?? '')) && Number.isSafeInteger(Number(id)) ? id : null;
}
