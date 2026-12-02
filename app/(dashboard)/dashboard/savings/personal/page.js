'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { DataTable } from '@/components/DataTable';
import { useLocale } from '@/contexts/LocaleContext';
import {
  AdminModal,
  DetailGrid,
  MetricStrip,
  SavingsPageHeader,
  SavingsSubnav,
  SectionCard,
  StatusBadge,
  formatDate,
  formatDateTime,
  formatLocalAndReferenceMoney,
  formatMoney,
  pickFirst
} from '@/components/SavingsAdmin';
import { api } from '@/lib/api';
import { paymentMethodAdminLabel } from '@/lib/payment-method-labels';

const emptyFilters = {
  reference: '',
  accountReference: '',
  savingProductCode: '',
  status: '',
  email: ''
};

const emptyEditDraft = {
  name: '',
  description: '',
  internalReference: '',
  startsAt: '',
  endsAt: '',
  accountId: '',
  savingProductId: '',
  balance: '',
  status: ''
};
const emptyInterventionDraft = {
  reason: '',
  note: '',
  withdrawnAt: ''
};

const SAVING_PRODUCT_CODE_LOCKED = 'LOCKED_SAVING';

const getSavingId = (row) => pickFirst(row?.id, row?.savingId);
const getReference = (row) => pickFirst(row?.internalReference, row?.reference, row?.savingReference);
const getAccountReference = (row) => pickFirst(row?.accountReference, row?.account?.reference, row?.account?.accountReference, row?.accountId);
const getProductTitle = (row) => pickFirst(row?.savingProductTitle, row?.savingProductName, row?.savingProduct?.title, row?.savingProduct?.name);
const getProductCode = (row) => pickFirst(row?.savingProductCode, row?.savingProduct?.code, row?.productCode);
const getCreatedByAccountId = (row) => pickFirst(row?.createdByAccountId, row?.createdByAccount?.id);
const getCreatedByName = (row) => pickFirst(row?.createdByName, row?.createdByAccount?.name, row?.createdBy?.name);
const getCreatedByEmail = (row) => pickFirst(row?.createdByEmail, row?.createdByAccount?.email, row?.createdBy?.email);
const getStatus = (row) => pickFirst(row?.status, row?.savingStatus, 'UNKNOWN');
const getDeletedAt = (row) => pickFirst(row?.deletedAt);
const isDeletedSaving = (row) => Boolean(getDeletedAt(row));
const getPrincipalBalance = (row) => pickFirst(row?.principalBalance, row?.currentPrincipalBalance, row?.balance);
const getUsdPrincipalBalance = (row) => pickFirst(row?.usdPrincipalBalance, row?.usdCurrentPrincipalBalance);
const getEstimatedInterest = (row) => pickFirst(row?.estimatedInterestAmount, row?.estimatedInterest, row?.interestEstimate);
const getUsdEstimatedInterest = (row) => pickFirst(row?.usdEstimatedInterestAmount, row?.usdEstimatedInterest);
const getPayableInterest = (row) => pickFirst(row?.payableInterestAmount, row?.payableInterest);
const getUsdPayableInterest = (row) => pickFirst(row?.usdPayableInterestAmount, row?.usdPayableInterest);
const getForfeitableInterest = (row) => pickFirst(row?.forfeitableInterestAmount, row?.forfeitableInterest);
const getUsdForfeitableInterest = (row) => pickFirst(row?.usdForfeitableInterestAmount, row?.usdForfeitableInterest);
const getProjectedTotal = (row) => pickFirst(row?.totalEstimatedValue, row?.projectedTotalValue, row?.estimatedTotalValue);
const getUsdProjectedTotal = (row) => pickFirst(row?.usdTotalEstimatedValue, row?.usdProjectedTotalValue, row?.usdEstimatedTotalValue);
const getWithdrawableAmount = (row) => pickFirst(row?.withdrawableAmount, row?.availableWithdrawalAmount);
const getUsdWithdrawableAmount = (row) => pickFirst(row?.usdWithdrawableAmount, row?.usdAvailableWithdrawalAmount);
const getWithdrawablePrincipalAmount = (row) => pickFirst(row?.withdrawablePrincipalAmount, row?.withdrawablePrincipal, row?.availablePrincipalAmount);
const getUsdWithdrawablePrincipalAmount = (row) => pickFirst(row?.usdWithdrawablePrincipalAmount, row?.usdWithdrawablePrincipal, row?.usdAvailablePrincipalAmount);
const getAppliedInterestPercentage = (row) => pickFirst(row?.interestPercentage, row?.appliedInterestPercentage, row?.savingInterestPercentage);
const getAppliedInterestType = (row) => pickFirst(row?.interestType, row?.appliedInterestType, row?.savingInterestType);
const getAppliedLockDurationDays = (row) => pickFirst(row?.appliedLockDurationDays, row?.lockDurationDays);
const getAppliedInterestTierId = (row) => pickFirst(row?.appliedInterestTierId, row?.interestTierId);
const getAppliedAt = (row) => pickFirst(row?.appliedAt, row?.termsAppliedAt);
const getEarlyWithdrawalApprovedAt = (row) => pickFirst(row?.earlyWithdrawalApprovedAt);
const getStartDate = (row) => pickFirst(row?.startsAt, row?.startDate, row?.createdAt, row?.createdDate);
const getEndDate = (row) => pickFirst(row?.endsAt, row?.endDate, row?.lockedUntil, row?.maturityDate);
const isInterestInformationalOnly = (row) => Boolean(pickFirst(row?.interestInformationalOnly, row?.estimatedInterestInformationalOnly, false));
const getProductType = (row) => {
  const raw = String(pickFirst(row?.savingType, row?.productType, row?.savingProductType, '')).toUpperCase();
  if (raw.includes('LOCK')) return 'Locked';
  if (raw.includes('OPEN')) return 'Open';
  return raw ? raw : '—';
};
const getProductBehaviorSummary = (row) => {
  const code = String(getProductCode(row) || '').toUpperCase();
  if (code === SAVING_PRODUCT_CODE_LOCKED) {
    return 'Locked savings accrue daily interest. It becomes payable only at maturity, and an early full break forfeits accrued interest.';
  }
  if (code === 'OPEN_SAVING') {
    return 'Open savings is flexible and normally non-interest-bearing. Admin can still configure a non-zero rate as a negotiated exception.';
  }
  return 'Review the product configuration to confirm the current commercial rule.';
};
const getActivityType = (row) => pickFirst(row?.activityType, row?.type, row?.action);
const getActivityAmount = (row) => pickFirst(row?.amount, row?.principalAmount, row?.value);
const getActivityCurrency = (row) => pickFirst(row?.currency, row?.savingCurrency, row?.transaction?.currency);
const getActivitySavingId = (row) => pickFirst(row?.savingId, row?.saving?.id, row?.personalSavingId);
const getActivityTransactionId = (row) => pickFirst(row?.transactionId, row?.transaction?.transactionId, row?.transaction?.id);
const getActivityPaymentMethod = (row) =>
  paymentMethodAdminLabel(
    {
      paymentMethodName: pickFirst(row?.paymentMethodName, row?.paymentMethod?.name, row?.transaction?.paymentMethodName, row?.transaction?.paymentMethod?.name),
      paymentMethodId: pickFirst(row?.paymentMethodId, row?.paymentMethod?.id, row?.transaction?.paymentMethodId, row?.transaction?.paymentMethod?.id),
      paymentMethodCountryCode: pickFirst(row?.paymentMethodCountryCode, row?.paymentMethod?.countryCode, row?.transaction?.paymentMethodCountryCode, row?.transaction?.paymentMethod?.countryCode),
      paymentMethodCountryName: pickFirst(row?.paymentMethodCountryName, row?.paymentMethod?.countryName, row?.transaction?.paymentMethodCountryName, row?.transaction?.paymentMethod?.countryName),
      paymentMethodCurrency: pickFirst(row?.paymentMethodCurrency, row?.paymentMethod?.currency, row?.transaction?.paymentMethodCurrency, row?.transaction?.paymentMethod?.currency)
    },
    '—'
  );
const formatDisplayName = (value) => {
  const text = String(value || '').trim();
  if (!text) return '—';
  return text
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};
const formatCryptoAmount = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  const num = Number(value);
  if (!Number.isFinite(num)) return value;
  return num.toFixed(8).replace(/\.?0+$/, '');
};
const formatMoneyAmount = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  return num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
};
const formatMoneyWithCurrency = (amount, currency) => {
  if (amount === null || amount === undefined || amount === '') return '—';
  return `${formatMoneyAmount(amount)} ${String(currency || '').trim().toUpperCase()}`.trim();
};
const formatTransactionLocalAndUsd = (row, localField, usdField) => {
  const local = formatMoneyWithCurrency(row?.[localField], row?.currency);
  const localCurrency = String(row?.currency || '').trim().toUpperCase();
  const usdValue = row?.[usdField];
  const localNumber = Number(row?.[localField]);
  const usdNumber = Number(usdValue);
  const hasUsableUsd = usdValue !== null && usdValue !== undefined && usdValue !== '' && !(usdNumber === 0 && localCurrency !== 'USD' && Number.isFinite(localNumber) && localNumber !== 0);
  if (local === '—' || localCurrency === 'USD' || !hasUsableUsd) return local;
  return (
    <span>
      <span>{local}</span>
      <span style={{ color: 'var(--muted)' }}> ({formatMoneyWithCurrency(usdValue, row?.referenceCurrency || 'USD')})</span>
    </span>
  );
};
const formatFxMargin = (row) => {
  const local = formatMoneyWithCurrency(row?.fxMarginAmount, row?.fxMarginCurrency);
  const localCurrency = String(row?.fxMarginCurrency || '').trim().toUpperCase();
  const usdValue = row?.usdFxMarginAmount;
  if (local === '—' || localCurrency === 'USD' || usdValue === null || usdValue === undefined || usdValue === '') return local;
  return (
    <span>
      <span>{local}</span>
      <span style={{ color: 'var(--muted)' }}> ({formatMoneyWithCurrency(usdValue, 'USD')})</span>
    </span>
  );
};
const hasAnyValue = (...values) => values.some((value) => value !== null && value !== undefined && value !== '');
const pickLatestAdminMessage = (txn) => {
  if (!txn) return null;
  const found = [
    txn.latestAdminMessage,
    txn.latestAdminNote,
    txn.adminMessage,
    txn.adminNote,
    txn.message,
    txn.note
  ].find((value) => typeof value === 'string' && value.trim());
  return found ? found.trim() : null;
};
const getMinimumLockDurationDays = (product) =>
  Number(product?.minimumLockDurationDays ?? product?.minimum_lock_duration_days ?? 0);
const isLockedSavingProduct = (value) => String(value || '').trim().toUpperCase() === SAVING_PRODUCT_CODE_LOCKED;
const isMaturedSaving = (row) => {
  const endDate = getEndDate(row);
  if (!endDate) return false;
  const date = new Date(endDate);
  if (Number.isNaN(date.getTime())) return false;
  return date.getTime() <= Date.now();
};
const formatProductLabel = (product) => {
  if (!product) return '—';
  const name = product.title || product.name || product.code || `Product ${product.id}`;
  const code = product.code ? ` (${product.code})` : '';
  return `${name}${code}`;
};
const toInputDateTime = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const toIsoString = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
};
const filterActivitiesForSaving = (activityRes, savingId) => {
  const rows = Array.isArray(activityRes) ? activityRes : activityRes?.content || [];
  if (savingId === null || savingId === undefined) return rows;
  return rows.filter((row) => String(getActivitySavingId(row)) === String(savingId));
};

const BottomSheetNotice = ({ title, message, onClose }) => (
  <div
    style={{
      position: 'fixed',
      inset: 'auto 0 0 0',
      display: 'flex',
      justifyContent: 'center',
      padding: '0 1rem 1rem',
      zIndex: 1200,
      pointerEvents: 'none'
    }}
  >
    <div
      style={{
        width: 'min(680px, 100%)',
        display: 'grid',
        gap: '0.45rem',
        padding: '0.95rem 1rem 1rem',
        borderRadius: '18px 18px 0 0',
        border: '1px solid rgba(239, 68, 68, 0.22)',
        background: '#fff7f7',
        color: '#7f1d1d',
        boxShadow: '0 -18px 48px rgba(15, 23, 42, 0.18)',
        pointerEvents: 'auto'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', alignItems: 'flex-start' }}>
        <div style={{ display: 'grid', gap: '0.15rem' }}>
          <div style={{ fontWeight: 800 }}>{title}</div>
          <div style={{ fontSize: '13px', color: '#991b1b' }}>{message}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{ border: 'none', background: 'transparent', color: '#991b1b', fontSize: '20px', cursor: 'pointer', lineHeight: 1 }}
          aria-label="Close personal saving edit error"
        >
          ×
        </button>
      </div>
    </div>
  </div>
);

export default function PersonalSavingsPage() {
  const { t } = useLocale();
  const [filters, setFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyFilters);
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activities, setActivities] = useState([]);
  const [activityTransactionId, setActivityTransactionId] = useState(null);
  const [activityTransactionDetail, setActivityTransactionDetail] = useState(null);
  const [activityTransactionLoading, setActivityTransactionLoading] = useState(false);
  const [activityTransactionError, setActivityTransactionError] = useState(null);
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [editDraft, setEditDraft] = useState(emptyEditDraft);
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [approvalSaving, setApprovalSaving] = useState(false);
  const [editError, setEditError] = useState(null);
  const [interventionDraft, setInterventionDraft] = useState(emptyInterventionDraft);
  const [interventionConfig, setInterventionConfig] = useState(null);
  const [interventionSaving, setInterventionSaving] = useState(false);

  const selectedProduct = useMemo(
    () => products.find((product) => String(product?.id) === String(editDraft.savingProductId)),
    [products, editDraft.savingProductId]
  );
  const isLockedSavingDraft = isLockedSavingProduct(selectedProduct?.code);
  const minimumLockDurationDays = getMinimumLockDurationDays(selectedProduct);
  const detailProduct = useMemo(
    () => products.find((product) => String(product?.id) === String(pickFirst(detail?.savingProductId, detail?.savingProduct?.id))),
    [products, detail]
  );
  const earlyWithdrawalAllowedByProduct = Boolean(
    pickFirst(detail?.allowEarlyWithdrawalWithoutApproval, detail?.savingProduct?.allowEarlyWithdrawalWithoutApproval, detailProduct?.allowEarlyWithdrawalWithoutApproval, false)
  );

  const fetchRows = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        size: String(size)
      });
      Object.entries(appliedFilters).forEach(([key, value]) => {
        if (String(value || '').trim()) params.set(key, String(value).trim());
      });
      const res = await api.savings.list(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      setRows(list);
      setTotalPages(Math.max(1, Number(res?.totalPages) || 1));
      setTotalElements(Number(res?.totalElements) || list.length);
    } catch (err) {
      setError(err?.message || 'Failed to load personal savings');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRows();
  }, [page, size, appliedFilters]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const fetchProducts = async () => {
      setProductsLoading(true);
      try {
        const res = await api.savingProducts.list(new URLSearchParams({ page: '0', size: '100' }));
        const list = Array.isArray(res) ? res : res?.content || [];
        setProducts(list);
      } catch (err) {
        setError((prev) => prev || err?.message || 'Failed to load saving products');
      } finally {
        setProductsLoading(false);
      }
    };
    fetchProducts();
  }, []);

  useEffect(() => {
    if (!isLockedSavingDraft && editDraft.endsAt !== '') {
      setEditDraft((prev) => ({ ...prev, endsAt: '' }));
    }
  }, [isLockedSavingDraft, editDraft.endsAt]);

  const reloadSavingDetail = async (savingId, fallbackRow = null) => {
    const [savingRes, activityRes] = await Promise.all([
      api.savings.get(savingId),
      api.savingActivities.list(new URLSearchParams({ page: '0', size: '100', savingId: String(savingId) }))
    ]);
    setDetail(savingRes || fallbackRow);
    setActivities(filterActivitiesForSaving(activityRes, savingId));
  };

  const refreshSavingDetail = async () => {
    const savingId = selectedId ?? getSavingId(detail);
    if (!savingId) return;
    setDetailLoading(true);
    setError(null);
    try {
      await reloadSavingDetail(savingId, detail);
    } catch (err) {
      setError(err?.message || 'Failed to refresh saving detail');
    } finally {
      setDetailLoading(false);
    }
  };

  const openActivityTransactionDetail = async (activity) => {
    const transactionId = getActivityTransactionId(activity);
    if (!transactionId) {
      setActivityTransactionError('No transaction ID available for this activity.');
      return;
    }
    setActivityTransactionId(transactionId);
    setActivityTransactionDetail(null);
    setActivityTransactionError(null);
    setActivityTransactionLoading(true);
    try {
      const res = await api.transactions.get(transactionId);
      setActivityTransactionDetail(res || { transactionId });
    } catch (err) {
      setActivityTransactionError(err?.message || 'Failed to load transaction details');
    } finally {
      setActivityTransactionLoading(false);
    }
  };

  const openDetail = async (row) => {
    const id = getSavingId(row);
    if (!id) return;
    setSelectedId(id);
    setDetailLoading(true);
    setError(null);
    try {
      const [savingRes, activityRes] = await Promise.all([
        api.savings.get(id),
        api.savingActivities.list(new URLSearchParams({ page: '0', size: '100', savingId: String(id) }))
      ]);
      setDetail(savingRes || row);
      setActivities(filterActivitiesForSaving(activityRes, id));
    } catch (err) {
      setError(err?.message || 'Failed to load saving detail');
      setDetail(row);
      setActivities([]);
    } finally {
      setDetailLoading(false);
    }
  };

  const openEdit = (saving) => {
    setEditDraft({
      name: saving?.name ?? '',
      description: saving?.description ?? '',
      internalReference: saving?.internalReference ?? getReference(saving) ?? '',
      startsAt: toInputDateTime(pickFirst(saving?.startsAt, saving?.startDate, saving?.createdAt, saving?.createdDate)),
      endsAt: toInputDateTime(pickFirst(saving?.endsAt, saving?.endDate, saving?.lockedUntil, saving?.maturityDate)),
      accountId: pickFirst(saving?.accountId, '') ?? '',
      savingProductId: pickFirst(saving?.savingProductId, saving?.savingProduct?.id, '') ?? '',
      balance: pickFirst(saving?.balance, saving?.principalBalance, '') ?? '',
      status: saving?.status ?? ''
    });
    setEditError(null);
    setEditing(true);
  };

  const openInterventionModal = (config) => {
    setInterventionDraft({
      reason: '',
      note: '',
      withdrawnAt: config?.type === 'force-close' ? toInputDateTime(new Date()) : ''
    });
    setInterventionConfig(config);
    setError(null);
  };

  const validateEditDraft = () => {
    const startsAt = new Date(editDraft.startsAt);
    if (!editDraft.startsAt || Number.isNaN(startsAt.getTime())) return 'Start date is required.';
    if (!editDraft.savingProductId) return 'Saving product is required.';
    if (isLockedSavingDraft) {
      const endsAt = new Date(editDraft.endsAt);
      if (!editDraft.endsAt || Number.isNaN(endsAt.getTime())) return 'Locked savings require an end date.';
      if (endsAt <= new Date()) return 'Locked savings require a future maturity date.';
      const durationDays = (endsAt.getTime() - startsAt.getTime()) / (1000 * 60 * 60 * 24);
      if (durationDays < minimumLockDurationDays) {
        return `Locked savings must respect the product minimum lock duration of ${minimumLockDurationDays} day${minimumLockDurationDays === 1 ? '' : 's'}.`;
      }
    }
    return null;
  };

  const handleSaveEdit = async () => {
    if (!detail?.id && !detail?.savingId) return;
    const validationError = validateEditDraft();
    if (validationError) {
      setEditError(validationError);
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    setError(null);
    try {
      const savingId = getSavingId(detail);
      await api.savings.update(savingId, {
        name: editDraft.name.trim() || null,
        description: editDraft.description.trim() || null,
        internalReference: editDraft.internalReference.trim() || null,
        startsAt: toIsoString(editDraft.startsAt),
        endsAt: isLockedSavingDraft ? toIsoString(editDraft.endsAt) : null,
        accountId: Number(editDraft.accountId) || 0,
        savingProductId: Number(editDraft.savingProductId) || 0,
        balance: editDraft.balance === '' ? null : Number(editDraft.balance),
        status: editDraft.status || null
      });
      await reloadSavingDetail(savingId, detail);
      setEditing(false);
      setEditError(null);
      await fetchRows();
    } catch (err) {
      setEditError(err?.message || 'Failed to update saving');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRunIntervention = async () => {
    if (!interventionConfig?.saving) return;
    const reason = interventionDraft.reason.trim();
    if (!reason) {
      setError('Reason is required.');
      return;
    }
    const saving = interventionConfig.saving;
    const savingId = getSavingId(saving);
    if (!savingId) return;
    const payload = {
      reason,
      ...(interventionDraft.note.trim() ? { note: interventionDraft.note.trim() } : {}),
      ...(interventionConfig.type === 'force-close' && interventionDraft.withdrawnAt ? { withdrawnAt: new Date(interventionDraft.withdrawnAt).toISOString() } : {})
    };
    setInterventionSaving(true);
    setError(null);
    try {
      if (interventionConfig.type === 'force-close') {
        await api.savings.forceClose(savingId, payload);
      } else if (interventionConfig.type === 'reopen') {
        await api.savings.reopen(savingId, payload);
      } else if (interventionConfig.type === 'approve-early-withdrawal') {
        setApprovalSaving(true);
        await api.savings.approveEarlyWithdrawal(savingId, payload);
      } else if (interventionConfig.type === 'revoke-early-withdrawal') {
        setApprovalSaving(true);
        await api.savings.revokeEarlyWithdrawal(savingId, payload);
      }
      await reloadSavingDetail(savingId, saving);
      await fetchRows();
      setInterventionConfig(null);
      setInterventionDraft(emptyInterventionDraft);
    } catch (err) {
      setError(err?.message || 'Failed to run saving intervention');
    } finally {
      setInterventionSaving(false);
      setApprovalSaving(false);
    }
  };

  const savingColumns = useMemo(
    () => [
      {
        key: 'reference',
        label: 'Saving',
        render: (row) => (
          <div style={{ display: 'grid', gap: '0.2rem' }}>
            <div style={{ fontWeight: 700 }}>{getReference(row) || `Saving ${getSavingId(row)}`}</div>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>ID {getSavingId(row) ?? '—'}</div>
          </div>
        )
      },
      {
        key: 'creator',
        label: 'Creator',
        render: (row) => {
          const accountId = getCreatedByAccountId(row);
          return (
            <div style={{ display: 'grid', gap: '0.2rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <span>{getCreatedByName(row) || '—'}</span>
                {accountId !== null && accountId !== undefined && accountId !== '' ? (
                  <Link
                    href={`/dashboard/accounts/accounts/${encodeURIComponent(String(accountId))}`}
                    aria-label={`Open account ${accountId}`}
                    title="Open account details"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '28px',
                      height: '28px',
                      borderRadius: '999px',
                      border: '1px solid var(--border)',
                      color: 'var(--text)',
                      textDecoration: 'none'
                    }}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 21a8 8 0 1 0-16 0" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                  </Link>
                ) : null}
              </div>
              <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{getCreatedByEmail(row) || '—'}</div>
            </div>
          );
        }
      },
      {
        key: 'product',
        label: 'Product',
        render: (row) => (
          <div style={{ display: 'grid', gap: '0.2rem' }}>
            <div>{getProductTitle(row) || '—'}</div>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{getProductCode(row) || '—'}</div>
          </div>
        )
      },
      {
        key: 'status',
        label: t('common.status'),
        render: (row) => (
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            <StatusBadge value={getStatus(row)} />
            {isDeletedSaving(row) ? <StatusBadge value="DELETED" /> : null}
          </div>
        )
      },
      { key: 'principalBalance', label: 'Principal', render: (row) => formatLocalAndReferenceMoney(getPrincipalBalance(row), row?.currency, getUsdPrincipalBalance(row), row?.referenceCurrency) },
      { key: 'estimatedInterest', label: 'Estimated Interest', render: (row) => formatLocalAndReferenceMoney(getEstimatedInterest(row), row?.currency, getUsdEstimatedInterest(row), row?.referenceCurrency) },
      { key: 'projectedTotal', label: 'Projected Total', render: (row) => formatLocalAndReferenceMoney(getProjectedTotal(row), row?.currency, getUsdProjectedTotal(row), row?.referenceCurrency) },
      { key: 'createdAt', label: 'Created / Start', render: (row) => formatDate(getStartDate(row)) },
      { key: 'deletedAt', label: t('savings.personal.deletedAt'), render: (row) => formatDateTime(getDeletedAt(row)) },
      {
        key: 'actions',
        label: 'Actions',
        render: (row) => (
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => openDetail(row)} className="btn-neutral">
              Inspect
            </button>
            {isDeletedSaving(row) ? (
              <button
                type="button"
                onClick={async () => {
                  const id = getSavingId(row);
                  if (!id) return;
                  try {
                    const full = await api.savings.get(id);
                    openInterventionModal({ type: 'reopen', saving: full || row, title: 'Restore saving' });
                  } catch {
                    openInterventionModal({ type: 'reopen', saving: row, title: 'Restore saving' });
                  }
                }}
                className="btn-success"
                disabled={interventionSaving}
              >
                {interventionSaving ? 'Restoring…' : 'Restore'}
              </button>
            ) : null}
          </div>
        )
      }
    ],
    [t] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const activityTransactionReceiptPayload =
    activityTransactionDetail?.receipt?.payload && typeof activityTransactionDetail.receipt.payload === 'object'
      ? activityTransactionDetail.receipt.payload
      : activityTransactionDetail?.receiptPayload && typeof activityTransactionDetail.receiptPayload === 'object'
        ? activityTransactionDetail.receiptPayload
        : activityTransactionDetail?.payload && typeof activityTransactionDetail.payload === 'object'
          ? activityTransactionDetail.payload
          : null;
  const activityTransactionCryptoOperationDetails =
    activityTransactionDetail?.cryptoOperationDetails && typeof activityTransactionDetail.cryptoOperationDetails === 'object'
      ? activityTransactionDetail.cryptoOperationDetails
      : activityTransactionReceiptPayload?.cryptoOperationDetails && typeof activityTransactionReceiptPayload.cryptoOperationDetails === 'object'
        ? activityTransactionReceiptPayload.cryptoOperationDetails
        : null;
  const activityTransactionNormalizedAction = String(activityTransactionDetail?.action || '').trim().replace(/\s+/g, '_').toUpperCase();
  const activityTransactionBankRef = activityTransactionReceiptPayload?.bankRef || activityTransactionDetail?.externalReference || null;
  const activityTransactionFundFinalDestination = activityTransactionDetail?.fundFinalDestination || activityTransactionDetail?.transactionRecipient || null;
  const activityTransactionCryptoAddress =
    activityTransactionDetail?.recipient ||
    activityTransactionCryptoOperationDetails?.address ||
    activityTransactionFundFinalDestination ||
    null;
  const activityTransactionLatestAdminMessage = pickLatestAdminMessage(activityTransactionDetail);
  const activityTransactionNoteFromSender =
    activityTransactionReceiptPayload?.adminNote ||
    activityTransactionReceiptPayload?.noteFromSender ||
    activityTransactionReceiptPayload?.note ||
    null;
  const activityTransactionShowErrorMessage = ['FAILED', 'CANCELED', 'CANCELLED'].includes(String(activityTransactionDetail?.status || '').toUpperCase());
  const activityTransactionHasLoanEligibilitySnapshot = hasAnyValue(
    activityTransactionDetail?.loanEligibilityRecorded,
    activityTransactionDetail?.loanEligibilityRevenueAmount,
    activityTransactionDetail?.loanEligibilityRevenueCurrency,
    activityTransactionDetail?.loanEligibilitySourceRevenueAmount,
    activityTransactionDetail?.loanEligibilitySourceRevenueCurrency,
    activityTransactionDetail?.loanEligibilityPercentOfRevenue,
    activityTransactionDetail?.loanEligibilityAmount,
    activityTransactionDetail?.loanEligibilityReversalAmount,
    activityTransactionDetail?.loanEligibilityNetAmount,
    activityTransactionDetail?.loanEligibilityRuleSource,
    activityTransactionDetail?.loanEligibilityRuleConfigId,
    activityTransactionDetail?.loanEligibilityCalculatedAt,
    activityTransactionDetail?.loanEligibilityReversedAt
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <SavingsSubnav />
      <SavingsPageHeader
        title={t('savings.personal.title')}
        description={t('savings.personal.description')}
        actions={
          <button type="button" className="btn-primary" onClick={fetchRows} disabled={loading}>
            {loading ? t('common.refreshing') : t('common.refresh')}
          </button>
        }
      />

      <SectionCard collapsible title={t('savings.groups.searchTitle')} description={t('savings.personal.searchDescription')}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <label htmlFor="personal-reference">{t('savings.groups.reference')}</label>
            <input id="personal-reference" value={filters.reference} onChange={(e) => setFilters((prev) => ({ ...prev, reference: e.target.value }))} />
          </div>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <label htmlFor="personal-account-reference">{t('savings.personal.accountReference')}</label>
            <input id="personal-account-reference" value={filters.accountReference} onChange={(e) => setFilters((prev) => ({ ...prev, accountReference: e.target.value }))} />
          </div>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <label htmlFor="personal-product-code">{t('savings.personal.productCode')}</label>
            <input id="personal-product-code" value={filters.savingProductCode} onChange={(e) => setFilters((prev) => ({ ...prev, savingProductCode: e.target.value }))} />
          </div>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <label htmlFor="personal-status">{t('common.status')}</label>
            <input id="personal-status" value={filters.status} onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value }))} />
          </div>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <label htmlFor="personal-creator-email">Creator Email</label>
            <input
              id="personal-creator-email"
              type="email"
              value={filters.email}
              onChange={(e) => setFilters((prev) => ({ ...prev, email: e.target.value }))}
              placeholder="user@example.com"
            />
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn-primary" onClick={() => { setPage(0); setAppliedFilters(filters); }} disabled={loading}>
            {loading ? t('common.refreshing') : t('savings.groups.search')}
          </button>
          <button type="button" className="btn-neutral" onClick={() => { setFilters(emptyFilters); setAppliedFilters(emptyFilters); setPage(0); }} disabled={loading}>
            {t('savings.groups.reset')}
          </button>
        </div>
      </SectionCard>

      {error ? <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>{error}</div> : null}

      <DataTable
        columns={savingColumns}
        rows={rows}
        page={page}
        pageSize={size}
        totalPages={totalPages}
        totalElements={totalElements}
        canPrev={page > 0}
        canNext={page + 1 < totalPages}
        onPageChange={setPage}
        emptyLabel={t('savings.personal.noSavings')}
        showAccountQuickNav={false}
      />

      {selectedId !== null && (
        <AdminModal title={`Personal Saving ${getReference(detail) || selectedId}`} onClose={() => { setSelectedId(null); setDetail(null); setActivities([]); }}>
          {detailLoading ? (
            <div style={{ padding: '1rem 0' }}>{t('savings.personal.loadingDetail')}</div>
          ) : (
            <div style={{ display: 'grid', gap: '1rem' }}>
              <SectionCard
                title={t('savings.personal.header')}
                description={t('savings.personal.headerDescription')}
                actions={
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <StatusBadge value={getStatus(detail)} />
                    {isDeletedSaving(detail) ? <StatusBadge value="DELETED" /> : null}
                    {String(getProductCode(detail) || '').toUpperCase() === SAVING_PRODUCT_CODE_LOCKED ? (
                      <StatusBadge
                        value={
                          getEarlyWithdrawalApprovedAt(detail)
                            ? 'EARLY_WITHDRAWAL_APPROVED'
                            : earlyWithdrawalAllowedByProduct
                              ? 'EARLY_WITHDRAWAL_ALLOWED'
                              : 'EARLY_WITHDRAWAL_BLOCKED'
                        }
                      />
                    ) : null}
                    <StatusBadge value={isMaturedSaving(detail) ? 'MATURED' : 'PRE_MATURITY'} />
                    <button type="button" className="btn-neutral" onClick={refreshSavingDetail} disabled={detailLoading}>
                      {detailLoading ? 'Refreshing…' : t('common.refresh')}
                    </button>
                    {isDeletedSaving(detail) ? (
                      <button
                        type="button"
                        className="btn-success"
                        onClick={() => openInterventionModal({ type: 'reopen', saving: detail, title: 'Restore saving' })}
                        disabled={interventionSaving}
                      >
                        {interventionSaving ? 'Restoring…' : t('savings.personal.restoreSaving')}
                      </button>
                    ) : null}
                    {String(getProductCode(detail) || '').toUpperCase() === SAVING_PRODUCT_CODE_LOCKED && !earlyWithdrawalAllowedByProduct && !getEarlyWithdrawalApprovedAt(detail) ? (
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => openInterventionModal({ type: 'approve-early-withdrawal', saving: detail, title: 'Approve early withdrawal' })}
                        disabled={approvalSaving || interventionSaving}
                      >
                        {approvalSaving ? 'Saving…' : t('savings.personal.approveEarlyWithdrawal')}
                      </button>
                    ) : null}
                    {String(getProductCode(detail) || '').toUpperCase() === SAVING_PRODUCT_CODE_LOCKED && getEarlyWithdrawalApprovedAt(detail) ? (
                      <button
                        type="button"
                        className="btn-neutral"
                        onClick={() => openInterventionModal({ type: 'revoke-early-withdrawal', saving: detail, title: 'Revoke early withdrawal approval' })}
                        disabled={approvalSaving || interventionSaving}
                      >
                        {approvalSaving ? 'Saving…' : t('savings.personal.revokeApproval')}
                      </button>
                    ) : null}
                    {!isDeletedSaving(detail) ? (
                      <button
                        type="button"
                        className="btn-danger"
                        onClick={() => openInterventionModal({ type: 'force-close', saving: detail, title: 'Force close saving' })}
                        disabled={interventionSaving}
                      >
                        Force Close
                      </button>
                    ) : null}
                    {!isDeletedSaving(detail) && String(getStatus(detail)).toUpperCase() === 'COMPLETED' ? (
                      <button
                        type="button"
                        className="btn-success"
                        onClick={() => openInterventionModal({ type: 'reopen', saving: detail, title: 'Reopen saving' })}
                        disabled={interventionSaving}
                      >
                        Reopen
                      </button>
                    ) : null}
                    <button type="button" className="btn-primary" onClick={() => openEdit(detail)}>
                      {t('savings.personal.changeProduct')}
                    </button>
                  </div>
                }
              >
                <DetailGrid
                  rows={[
                    { label: 'Saving name', value: getProductTitle(detail) || '—' },
                    { label: 'End Date', value: formatDate(getEndDate(detail)) },
                    { label: 'Created By Name', value: getCreatedByName(detail) || '—' },
                    { label: 'Created By Email', value: getCreatedByEmail(detail) || '—' }
                  ]}
                />
              </SectionCard>

              <SectionCard title={t('savings.personal.activityHistory')} description={t('savings.personal.activityHistoryDescription')}>
                <DataTable
                  showIndex={false}
                  showAccountQuickNav={false}
                  pageSize={100}
                  columns={[
                    { key: 'activityType', label: 'Type', render: (row) => getActivityType(row) || '—' },
                    { key: 'amount', label: 'Amount', render: (row) => formatMoney(getActivityAmount(row), getActivityCurrency(row)) },
                    {
                      key: 'estimatedInterest',
                      label: 'Estimated Interest',
                      render: (row) => formatMoney(pickFirst(row?.estimatedInterestAmount, row?.estimatedInterest), getActivityCurrency(row))
                    },
                    {
                      key: 'paymentMethod',
                      label: 'Payment Method',
                      render: (row) => formatDisplayName(getActivityPaymentMethod(row))
                    },
                    { key: 'createdAt', label: 'Timestamp', render: (row) => formatDateTime(pickFirst(row?.createdAt, row?.timestamp, row?.activityDate)) },
                    {
                      key: 'actions',
                      label: 'Actions',
                      render: (row) => (
                        <button
                          type="button"
                          className="btn-neutral btn-sm"
                          onClick={() => openActivityTransactionDetail(row)}
                          disabled={!getActivityTransactionId(row) || activityTransactionLoading}
                        >
                          View details
                        </button>
                      )
                    }
                  ]}
                  rows={activities}
                  emptyLabel={t('savings.personal.noActivities')}
                />
              </SectionCard>

              <SectionCard title={t('savings.personal.productInfo')} description={t('savings.personal.productInfoDescription')}>
                <DetailGrid
                  rows={[
                    { label: 'Saving Product Code', value: getProductCode(detail) || '—' },
                    { label: 'Saving Product Title', value: getProductTitle(detail) || '—' },
                    {
                      label: 'Early Withdrawal Product Policy',
                      value: String(getProductCode(detail) || '').toUpperCase() === SAVING_PRODUCT_CODE_LOCKED
                        ? earlyWithdrawalAllowedByProduct
                          ? 'Allowed without support approval'
                          : 'Support approval required'
                        : 'Not applicable'
                    },
                    {
                      label: 'Support Rule',
                      value: String(getProductCode(detail) || '').toUpperCase() === SAVING_PRODUCT_CODE_LOCKED
                        ? 'Locked savings rate depends on chosen lock duration.'
                        : 'Open savings is normally non-interest-bearing.'
                    }
                  ]}
                />
              </SectionCard>

              <SectionCard title={t('savings.personal.appliedTerms')} description={t('savings.personal.appliedTermsDescription')}>
                <DetailGrid
                  rows={[
                    { label: 'Applied Interest %', value: getAppliedInterestPercentage(detail) !== undefined ? `${getAppliedInterestPercentage(detail)}%` : '—' },
                    { label: 'Applied Interest Type', value: getAppliedInterestType(detail) || '—' },
                    { label: 'Applied Lock Duration Days', value: getAppliedLockDurationDays(detail) ?? '—' },
                    { label: 'Applied Tier ID', value: getAppliedInterestTierId(detail) ?? '—' },
                    { label: 'Applied At', value: formatDateTime(getAppliedAt(detail)) },
                    { label: 'Early Withdrawal Approved At', value: formatDateTime(getEarlyWithdrawalApprovedAt(detail)) },
                    {
                      label: 'Contract Rule',
                      value: String(getProductCode(detail) || '').toUpperCase() === SAVING_PRODUCT_CODE_LOCKED
                        ? 'Rate is fixed at creation. Early withdrawal forfeits accrued interest.'
                        : 'Open savings may still carry interest if that product was configured as an exception.'
                    }
                  ]}
                />
              </SectionCard>

              <SectionCard title={t('savings.personal.valueState')} description={t('savings.personal.valueStateDescription')}>
                <MetricStrip
                  items={[
                    {
                      label: 'Principal Balance',
                      value: formatLocalAndReferenceMoney(getPrincipalBalance(detail), detail?.currency, getUsdPrincipalBalance(detail), detail?.referenceCurrency),
                      hint: 'Tracked principal value'
                    },
                    {
                      label: 'Withdrawable Amount',
                      value: formatLocalAndReferenceMoney(getWithdrawableAmount(detail), detail?.currency, getUsdWithdrawableAmount(detail), detail?.referenceCurrency),
                      hint: 'Actual amount available to withdraw',
                      valueTone: '#15803d'
                    },
                    {
                      label: 'Estimated Interest',
                      value: formatLocalAndReferenceMoney(getEstimatedInterest(detail), detail?.currency, getUsdEstimatedInterest(detail), detail?.referenceCurrency),
                      hint: 'Accrued or projected interest so far',
                      valueTone: '#92400e'
                    },
                    {
                      label: 'Payable Interest Now',
                      value: formatLocalAndReferenceMoney(getPayableInterest(detail), detail?.currency, getUsdPayableInterest(detail), detail?.referenceCurrency),
                      hint: 'Interest actually payable at this moment',
                      valueTone: '#15803d'
                    },
                    {
                      label: 'Forfeitable Interest',
                      value: formatLocalAndReferenceMoney(getForfeitableInterest(detail), detail?.currency, getUsdForfeitableInterest(detail), detail?.referenceCurrency),
                      hint: 'Interest lost on an early locked-saving break before maturity',
                      valueTone: '#b45309'
                    },
                    {
                      label: 'Projected Total Value',
                      value: formatLocalAndReferenceMoney(getProjectedTotal(detail), detail?.currency, getUsdProjectedTotal(detail), detail?.referenceCurrency),
                      hint: 'Projected, not wallet-available value',
                      valueTone: '#475569'
                    }
                  ]}
                />
              </SectionCard>

              <SectionCard title={t('savings.personal.operationalRules')} description={t('savings.personal.operationalRulesDescription')}>
                <DetailGrid
                  rows={[
                    { label: 'Start Date', value: formatDateTime(getStartDate(detail)) },
                    { label: 'End Date', value: formatDateTime(getEndDate(detail)) },
                    { label: 'Current Maturity Status', value: isMaturedSaving(detail) ? 'Matured' : 'Pre-maturity' },
                    {
                      label: 'Interest Policy',
                      value: isInterestInformationalOnly(detail) ? 'Informational only' : 'Payable amount controlled by product state',
                      hint: getProductBehaviorSummary(detail)
                    },
                    { label: 'Withdrawable Principal', value: formatLocalAndReferenceMoney(getWithdrawablePrincipalAmount(detail), detail?.currency, getUsdWithdrawablePrincipalAmount(detail), detail?.referenceCurrency) },
                    {
                      label: 'Early Withdrawal Status',
                      value: String(getProductCode(detail) || '').toUpperCase() === SAVING_PRODUCT_CODE_LOCKED
                        ? getEarlyWithdrawalApprovedAt(detail)
                          ? 'Approved for this saving'
                          : earlyWithdrawalAllowedByProduct
                            ? 'Allowed by product policy'
                            : 'Blocked until support approval'
                        : 'Flexible by product design'
                    },
                    {
                      label: 'Support Note',
                      value: String(getProductCode(detail) || '').toUpperCase() === SAVING_PRODUCT_CODE_LOCKED
                        ? 'Early withdrawal is full-break only in v1.'
                        : 'Open savings withdrawals remain flexible.'
                    }
                  ]}
                />
              </SectionCard>

            </div>
          )}
        </AdminModal>
      )}

      {activityTransactionId !== null && (
        <AdminModal
          title={`Transaction ${activityTransactionDetail?.reference || activityTransactionId}`}
          onClose={() => {
            setActivityTransactionId(null);
            setActivityTransactionDetail(null);
            setActivityTransactionError(null);
          }}
        >
          <div style={{ display: 'grid', gap: '1rem' }}>
            {activityTransactionLoading ? (
              <div style={{ color: 'var(--muted)', fontSize: '13px' }}>Loading transaction details…</div>
            ) : null}
            {activityTransactionError ? (
              <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>{activityTransactionError}</div>
            ) : null}
            <DetailGrid
              rows={[
                { label: 'Transaction ID', value: activityTransactionDetail?.transactionId || activityTransactionDetail?.id || activityTransactionId },
                { label: 'Created', value: formatDateTime(activityTransactionDetail?.createdAt) },
                { label: 'Reference', value: activityTransactionDetail?.reference || '—' },
                { label: 'External ref', value: activityTransactionDetail?.externalReference || '—' },
                { label: 'Bank ref', value: activityTransactionBankRef || '—' },
                { label: 'Operator ref', value: activityTransactionDetail?.operatorReference || '—' },
                { label: 'Internal ref', value: activityTransactionDetail?.internalReference || '—' },
                { label: 'Device ID', value: activityTransactionDetail?.deviceId || '—' },
                { label: 'Service', value: formatDisplayName(activityTransactionDetail?.service) },
                { label: 'Action', value: formatDisplayName(activityTransactionDetail?.action) },
                { label: 'Effect', value: activityTransactionDetail?.balanceEffect || '—' },
                { label: 'Status', value: activityTransactionDetail?.status || '—' },
                { label: 'Updated at', value: formatDateTime(activityTransactionDetail?.updatedAt) },
                { label: 'Amount', value: formatTransactionLocalAndUsd(activityTransactionDetail, 'amount', 'usdAmount') },
                { label: 'USD FX rate', value: activityTransactionDetail?.usdFxRate ?? '—' },
                { label: 'Account ref', value: activityTransactionDetail?.accountReference || '—' },
                { label: 'Gross amount', value: formatTransactionLocalAndUsd(activityTransactionDetail, 'grossAmount', 'usdGrossAmount') },
                { label: 'External fee', value: formatTransactionLocalAndUsd(activityTransactionDetail, 'externalFeeAmount', 'usdExternalFeeAmount') },
                { label: 'Internal fee', value: formatTransactionLocalAndUsd(activityTransactionDetail, 'internalFeeAmount', 'usdInternalFeeAmount') },
                { label: 'Other fees', value: formatMoneyWithCurrency(activityTransactionDetail?.otherFeesAmount, activityTransactionDetail?.currency) },
                { label: 'All fees', value: formatTransactionLocalAndUsd(activityTransactionDetail, 'allFees', 'usdAllFees') },
                { label: 'Commission amount', value: formatTransactionLocalAndUsd(activityTransactionDetail, 'commissionAmount', 'usdCommissionAmount') },
                { label: 'FX margin', value: formatFxMargin(activityTransactionDetail) },
                { label: 'FX raw rate', value: activityTransactionDetail?.fxRawRate ?? '—' },
                { label: 'FX effective rate', value: activityTransactionDetail?.fxEffectiveRate ?? '—' },
                { label: 'FX margin percent', value: hasAnyValue(activityTransactionDetail?.fxMarginPercent) ? `${formatMoneyAmount(activityTransactionDetail.fxMarginPercent)}%` : '—' },
                { label: 'FX margin flow', value: formatDisplayName(activityTransactionDetail?.fxMarginFlow) },
                { label: 'FX margin provider', value: formatDisplayName(activityTransactionDetail?.fxMarginProvider) },
                {
                  label: 'Referral cost',
                  value:
                    activityTransactionDetail?.referralCostAmount === null || activityTransactionDetail?.referralCostAmount === undefined
                      ? '—'
                      : `${activityTransactionDetail.referralCostAmount} ${activityTransactionDetail?.currency || ''}`.trim()
                },
                { label: 'Customer', value: activityTransactionDetail?.customer || activityTransactionDetail?.username || '—' },
                { label: 'Username', value: activityTransactionDetail?.username || '—' },
                { label: 'Customer Email', value: activityTransactionDetail?.customerEmail || '—' },
                { label: 'Customer phone', value: activityTransactionDetail?.customerPhone || '—' },
                { label: 'Recipient', value: activityTransactionDetail?.recipient || '—' },
                ...(activityTransactionFundFinalDestination
                  ? [{ label: 'Fund final destination', value: activityTransactionFundFinalDestination }]
                  : []),
                ...(activityTransactionNormalizedAction === 'SEND_CRYPTO'
                  ? [
                      { label: 'Crypto destination address', value: activityTransactionCryptoAddress || '—' },
                      {
                        label: 'Crypto amount',
                        value:
                          activityTransactionCryptoOperationDetails?.cryptoAmount !== null &&
                          activityTransactionCryptoOperationDetails?.cryptoAmount !== undefined
                            ? formatCryptoAmount(activityTransactionCryptoOperationDetails.cryptoAmount)
                            : '—'
                      },
                      { label: 'Crypto asset', value: activityTransactionCryptoOperationDetails?.cryptoCurrency || '—' },
                      { label: 'Crypto network', value: activityTransactionCryptoOperationDetails?.network || '—' },
                      { label: 'Crypto tx hash', value: activityTransactionCryptoOperationDetails?.trxHash || '—' },
                      { label: 'Crypto explorer URL', value: activityTransactionCryptoOperationDetails?.explorerUrl || '—' }
                    ]
                  : []),
                {
                  label: 'Payment method',
                  value: paymentMethodAdminLabel({
                    paymentMethodName: pickFirst(activityTransactionDetail?.paymentMethodName, activityTransactionDetail?.paymentMethod?.name),
                    paymentMethodId: pickFirst(activityTransactionDetail?.paymentMethodId, activityTransactionDetail?.paymentMethod?.id),
                    paymentMethodCountryCode: pickFirst(activityTransactionDetail?.paymentMethodCountryCode, activityTransactionDetail?.paymentMethod?.countryCode),
                    paymentMethodCountryName: pickFirst(activityTransactionDetail?.paymentMethodCountryName, activityTransactionDetail?.paymentMethod?.countryName),
                    paymentMethodCurrency: pickFirst(activityTransactionDetail?.paymentMethodCurrency, activityTransactionDetail?.paymentMethod?.currency)
                  })
                },
                ...(activityTransactionDetail?.paymentMethodType ? [{ label: 'Payment method type', value: activityTransactionDetail.paymentMethodType }] : []),
                { label: 'Payment provider', value: activityTransactionDetail?.paymentProviderName || activityTransactionDetail?.paymentProviderId || '—' },
                { label: 'Refunded', value: activityTransactionDetail?.refunded || activityTransactionDetail?.refundedAt ? 'Yes' : 'No' },
                { label: 'Refunded at', value: formatDateTime(activityTransactionDetail?.refundedAt) },
                { label: 'Latest admin note', value: activityTransactionLatestAdminMessage || '—' },
                { label: 'Needs manual refund', value: activityTransactionDetail?.needsManualRefund ? 'Yes' : 'No' },
                { label: 'Refund ref', value: activityTransactionDetail?.refundReference || '—' },
                { label: 'Refund txn ID', value: activityTransactionDetail?.refundTransactionId || '—' },
                ...(activityTransactionNoteFromSender ? [{ label: 'Note from sender', value: activityTransactionNoteFromSender }] : []),
                ...(activityTransactionShowErrorMessage ? [{ label: 'Error message', value: activityTransactionDetail?.errorMessage || '—' }] : [])
              ]}
            />
            {activityTransactionHasLoanEligibilitySnapshot ? (
              <div className="card" style={{ padding: '1rem' }}>
                <div style={{ display: 'grid', gap: '0.15rem' }}>
                  <div style={{ fontWeight: 800 }}>Loan eligibility snapshot</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                    Original earned contribution for this transaction and the current net effect after later reversal or refund.
                  </div>
                </div>
                <div style={{ marginTop: '0.75rem' }}>
                  <DetailGrid
                    rows={[
                      { label: 'Recorded', value: activityTransactionDetail?.loanEligibilityRecorded === true ? 'Yes' : activityTransactionDetail?.loanEligibilityRecorded === false ? 'No' : '—' },
                      {
                        label: 'Source revenue',
                        value: formatMoneyWithCurrency(
                          activityTransactionDetail?.loanEligibilitySourceRevenueAmount ?? activityTransactionDetail?.sourceRevenueAmount,
                          activityTransactionDetail?.loanEligibilitySourceRevenueCurrency ?? activityTransactionDetail?.sourceRevenueCurrency
                        )
                      },
                      {
                        label: 'Revenue amount',
                        value: formatMoneyWithCurrency(
                          activityTransactionDetail?.loanEligibilityRevenueAmount ?? activityTransactionDetail?.revenueAmount,
                          activityTransactionDetail?.loanEligibilityRevenueCurrency ?? activityTransactionDetail?.revenueCurrency ?? 'USD'
                        )
                      },
                      {
                        label: 'Eligibility % of revenue',
                        value:
                          activityTransactionDetail?.loanEligibilityPercentOfRevenue === null ||
                          activityTransactionDetail?.loanEligibilityPercentOfRevenue === undefined
                            ? '—'
                            : `${formatMoneyAmount(activityTransactionDetail.loanEligibilityPercentOfRevenue)}%`
                      },
                      { label: 'Eligibility amount', value: formatMoneyWithCurrency(activityTransactionDetail?.loanEligibilityAmount, activityTransactionDetail?.loanEligibilityCurrency ?? 'USD') },
                      { label: 'Reversal amount', value: formatMoneyWithCurrency(activityTransactionDetail?.loanEligibilityReversalAmount, activityTransactionDetail?.loanEligibilityCurrency ?? 'USD') },
                      { label: 'Net amount', value: formatMoneyWithCurrency(activityTransactionDetail?.loanEligibilityNetAmount, activityTransactionDetail?.loanEligibilityCurrency ?? 'USD') },
                      { label: 'Rule source', value: activityTransactionDetail?.loanEligibilityRuleSource || '—' },
                      { label: 'Rule config ID', value: activityTransactionDetail?.loanEligibilityRuleConfigId ?? '—' },
                      {
                        label: 'Untrusted borrower at calculation',
                        value:
                          activityTransactionDetail?.loanEligibilityUntrustedBorrowerAtCalculation === true
                            ? 'Yes'
                            : activityTransactionDetail?.loanEligibilityUntrustedBorrowerAtCalculation === false
                              ? 'No'
                              : '—'
                      },
                      { label: 'Calculated at', value: formatDateTime(activityTransactionDetail?.loanEligibilityCalculatedAt) },
                      { label: 'Reversed at', value: formatDateTime(activityTransactionDetail?.loanEligibilityReversedAt) }
                    ]}
                  />
                </div>
              </div>
            ) : null}
          </div>
        </AdminModal>
      )}

      {editing && (
        <AdminModal
          title={`${t('savings.personal.editSaving')} ${getReference(detail) || getSavingId(detail)}`}
          onClose={() => {
            setEditing(false);
            setEditError(null);
          }}
        >
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Changing the saving product changes the saving mode. Switching to <strong>LOCKED_SAVING</strong> requires a future end date that respects the product minimum lock duration. Locked savings accrue daily interest, but it is payable only at maturity. Early withdrawal is full-break only in v1 and forfeits accrued interest. Switching to <strong>OPEN_SAVING</strong> clears the end date.
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="edit-name">Name</label>
                <input id="edit-name" value={editDraft.name} onChange={(e) => setEditDraft((prev) => ({ ...prev, name: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="edit-internal-reference">Internal reference</label>
                <input id="edit-internal-reference" value={editDraft.internalReference} onChange={(e) => setEditDraft((prev) => ({ ...prev, internalReference: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="edit-account-id">Account ID</label>
                <input id="edit-account-id" type="number" value={editDraft.accountId} onChange={(e) => setEditDraft((prev) => ({ ...prev, accountId: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="edit-saving-product-id">Saving product</label>
                <select
                  id="edit-saving-product-id"
                  value={editDraft.savingProductId}
                  onChange={(e) => setEditDraft((prev) => ({ ...prev, savingProductId: e.target.value }))}
                  disabled={productsLoading}
                >
                  <option value="">Select product</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {formatProductLabel(product)}
                    </option>
                  ))}
                </select>
                {selectedProduct ? (
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                    {isLockedSavingDraft
                      ? `Minimum lock duration: ${minimumLockDurationDays} day${minimumLockDurationDays === 1 ? '' : 's'}. Early breaks pay principal only.`
                      : 'Open savings do not keep an end date and are normally non-interest-bearing.'}
                  </div>
                ) : null}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="edit-starts-at">Start date</label>
                <input id="edit-starts-at" type="datetime-local" value={editDraft.startsAt} onChange={(e) => setEditDraft((prev) => ({ ...prev, startsAt: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="edit-ends-at">End date</label>
                <input
                  id="edit-ends-at"
                  type="datetime-local"
                  value={editDraft.endsAt}
                  onChange={(e) => setEditDraft((prev) => ({ ...prev, endsAt: e.target.value }))}
                  disabled={!isLockedSavingDraft}
                />
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  {isLockedSavingDraft ? 'Required for locked savings. Early withdrawal before maturity is full-break only.' : 'Disabled for open savings. It will be cleared on save.'}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="edit-balance">Balance</label>
                <input id="edit-balance" type="number" value={editDraft.balance} onChange={(e) => setEditDraft((prev) => ({ ...prev, balance: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="edit-status">Status</label>
                <input id="edit-status" value={editDraft.status} onChange={(e) => setEditDraft((prev) => ({ ...prev, status: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', gridColumn: '1 / -1' }}>
                <label htmlFor="edit-description">Description</label>
                <textarea id="edit-description" rows={4} value={editDraft.description} onChange={(e) => setEditDraft((prev) => ({ ...prev, description: e.target.value }))} />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  setEditing(false);
                  setEditError(null);
                }}
              >
                {t('featureFlags.cancel')}
              </button>
              <button type="button" className="btn-primary" onClick={handleSaveEdit} disabled={savingEdit}>
                {savingEdit ? 'Saving…' : t('savings.personal.save')}
              </button>
            </div>
          </div>
        </AdminModal>
      )}

      {editing && editError ? <BottomSheetNotice title={t('savings.personal.couldNotUpdate')} message={editError} onClose={() => setEditError(null)} /> : null}

      {interventionConfig ? (
        <AdminModal
          title={interventionConfig.title || 'Saving intervention'}
          onClose={() => {
            if (interventionSaving) return;
            setInterventionConfig(null);
            setInterventionDraft(emptyInterventionDraft);
          }}
          width={720}
        >
          <div style={{ display: 'grid', gap: '0.85rem' }}>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Reason is required for audit. Add a note when this override depends on provider reconciliation or manual support handling.
            </div>
            <div style={{ display: 'grid', gap: '0.25rem' }}>
              <label htmlFor="savingInterventionReason">Reason</label>
              <input
                id="savingInterventionReason"
                value={interventionDraft.reason}
                onChange={(e) => setInterventionDraft((prev) => ({ ...prev, reason: e.target.value }))}
                placeholder="Manual reconciliation"
              />
            </div>
            <div style={{ display: 'grid', gap: '0.25rem' }}>
              <label htmlFor="savingInterventionNote">Note</label>
              <textarea
                id="savingInterventionNote"
                rows={3}
                value={interventionDraft.note}
                onChange={(e) => setInterventionDraft((prev) => ({ ...prev, note: e.target.value }))}
                placeholder="Provider callback was missed"
              />
            </div>
            {interventionConfig.type === 'force-close' ? (
              <div style={{ display: 'grid', gap: '0.25rem' }}>
                <label htmlFor="savingInterventionWithdrawnAt">Withdrawn at</label>
                <input
                  id="savingInterventionWithdrawnAt"
                  type="datetime-local"
                  value={interventionDraft.withdrawnAt}
                  onChange={(e) => setInterventionDraft((prev) => ({ ...prev, withdrawnAt: e.target.value }))}
                />
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  Leave empty to let the backend use the current time.
                </div>
              </div>
            ) : null}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="btn-neutral" onClick={() => setInterventionConfig(null)} disabled={interventionSaving}>
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={handleRunIntervention} disabled={interventionSaving}>
                {interventionSaving ? 'Saving…' : 'Confirm'}
              </button>
            </div>
          </div>
        </AdminModal>
      ) : null}
    </div>
  );
}
