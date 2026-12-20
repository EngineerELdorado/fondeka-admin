export const feeTasks = ['monthly', 'single', 'payments', 'history', 'setup'];
export const feeTaskAnchors = { monthly: 'maintenance-batches', single: 'manual-card-fee', payments: 'card-payments', history: 'fee-charges', setup: 'collection-settings' };
export function feeTaskFromLocation(search = '', hash = '') {
  const anchor = hash.replace(/^#/, '');
  const direct = Object.entries(feeTaskAnchors).find(([, value]) => value === anchor)?.[0];
  if (direct) return direct;
  if (anchor === 'purchase-fee-recovery') return 'payments';
  if (anchor === 'fee-rules') return 'setup';
  const params = new URLSearchParams(search);
  if (params.get('purchaseRecoveryBatchId')) return 'payments';
  if (params.get('maintenanceBatchId')) return 'monthly';
  if (params.get('cardId')) return 'single';
  return 'monthly';
}
