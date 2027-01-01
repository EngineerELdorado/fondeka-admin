'use client';

import DateTimeFilter from '@/components/DateTimeFilter';
import { dateFilterMillis, assertDateFilterRange } from '@/lib/date-filters';

import ResponsiveTable from '@/components/ResponsiveTable';
import TransactionStatusBadge from '@/components/TransactionStatusBadge';
import ProviderEndpoint from '@/components/transactions/ProviderEndpoint';
import AnchorFeeTimelineEvent from '@/components/anchor-fees/TimelineEvent';
import CardFeeRecovery from '@/components/anchor-fees/CardFeeRecovery';
import WithdrawalDispatchCheck from '@/components/cards/WithdrawalDispatchCheck';
import TransactionFees, { CardPaymentDetails, CardFeeAmount, CardFeeSummary, OriginalCardTransaction } from '@/components/anchor-fees/TransactionFees';
import { feeAmountFields, feeTransactionTarget } from '@/lib/anchor-fee-collection';
import { cardFeeTransactionRevenue, cardMoney } from '@/lib/card-fee-reporting';
import { useFeeText } from '@/components/anchor-fees/Common';

import { CatalogSelect } from '@/components/CatalogSelect';
import { RegulatorRecord, PresentationSelect, NonRegulatorContent, PresentationLink as Link, RegulatorField } from '@/components/RegulatorPresentation';

import { isRegulatorRestrictedRecord, regulatorVisibleFields } from '@/lib/regulator-presentation';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { regulatorTransactionFilterOptions, regulatorTransactionFilters, isReviewTransactionRow, reviewTransactionPage } from '@/lib/regulator-dashboard';
import { useRouter, useSearchParams } from 'next/navigation';
import { DataTable } from '@/components/DataTable';
import TableText, { TableCellLines } from '@/components/TableCell';
import ResellerTransactionPanel from '@/components/resellers/TransactionInspector';
import OsmoseTransactionPanel from '@/components/osmose/TransactionPanel';
import RegidesoPaymentCheck from '@/components/regideso/PaymentCheck';
import CardFundingCheck from '@/components/cards/CardFundingCheck';
import { isRegidesoPayment } from '@/lib/regideso';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { paymentMethodAdminLabel, paymentMethodRouteAdminLabel } from '@/lib/payment-method-labels';
import { payoutCapabilities } from '@/lib/payout-failover';
import { manualRetryCandidate, manualRetryHref } from '@/lib/payout-manual-retry';
import { tvCompletionExpiration } from '@/lib/manual-tv';

const serviceOptions = ['WALLET', 'BILL_PAYMENTS', 'LENDING', 'CARD', 'CRYPTO', 'COMMERCE', 'PAYMENT_REQUEST', 'BUSINESS_TOOLS', 'BUSINESS_API', 'E_SIM', 'AIRTIME_AND_DATA', 'OTHER'];
const actionOptions = [
  'FUND_WALLET',
  'WITHDRAW_FROM_WALLET',
  'PERSONAL_SAVING_DEPOSIT',
  'PERSONAL_SAVING_WITHDRAWAL',
  'PERSONAL_SAVING_INTEREST_PAYOUT',
  'GROUP_SAVING_CONTRIBUTION',
  'GROUP_SAVING_PAYOUT',
  'GROUP_SAVING_ROUND_DISTRIBUTION',
  'GROUP_SAVING_TREASURY_WITHDRAWAL',
  'REFUND_TO_WALLET',
  'BONUS',
  'MANUAL_ADJUSTMENT',
  'PAY_INTERNET_BILL',
  'PAY_TV_SUBSCRIPTION',
  'PAY_ELECTRICITY_BILL',
  'PAY_WATER_BILL',
  'LOAN_REQUEST',
  'LOAN_DISBURSEMENT',
  'REPAY_LOAN',
  'FUND_CARD',
  'WITHDRAW_FROM_CARD',
  'BUY_CARD',
  'CARD_ONLINE_PAYMENT',
  'CARD_PAYMENT_REVERSAL',
  'CARD_SERVICE_FEE',
  'BUY_CRYPTO',
  'CONVERT_FIAT',
  'SELL_CRYPTO',
  'RECEIVE_CRYPTO',
  'SEND_CRYPTO',
  'SWAP_CRYPTO',
  'REQUEST_PAYMENT',
  'PAY_REQUEST',
  'COMMERCE_CHECKOUT_PAYMENT',
  'CREATE_COMMERCE_STORE',
  'BUSINESS_TOOLS_ACCESS',
  'BUSINESS_TOOLS_PAYMENT_REQUESTS_ACCESS',
  'BUSINESS_TOOLS_ONLINE_STORES_ACCESS',
  'BUSINESS_TOOLS_POS_ACCESS',
  'BUSINESS_TOOLS_API_ACCESS',
  'BUSINESS_API_COLLECTION',
  'BUSINESS_API_PAYOUT',
  'E_SIM_PURCHASE',
  'E_SIM_TOPUP',
  'SEND_AIRTIME',
  'SEND_DATA_BUNDLES',
  'BUY_GIFT_CARD',
  'PAY_NETFLIX',
  'INTER_TRANSFER',
  'OTHER'
].sort();
const balanceEffectOptions = ['CREDIT', 'DEBIT', 'NONE'];
const statusOptions = [
  'COMPLETED',
  'PROCESSING',
  'FAILED',
  'INITIATED',
  'PENDING',
  'CANCELED',
  'REFUNDED',
  'REVERSED',
  'FUNDED',
  'EXECUTING',
  'SUBMITTED',
  'UNKNOWN',
  'MANUAL_INTERVENTION_REQUIRED'
];
const receiptTypes = [
  'GENERIC',
  'BILL_PAYMENT',
  'GIFT_CARD',
  'CARD_PURCHASE',
  'CRYPTO_PAYOUT',
  'CRYPTO_COLLECTION',
  'LOAN_DISBURSEMENT',
  'LOAN_REPAYMENT',
  'WALLET_TRANSFER',
  'AIRTIME',
  'ESIM',
  'COMMERCE_CHECKOUT',
  'PAYMENT_REQUEST'
];
const receiptStatusOptions = ['PROCESSING', 'COMPLETED', 'FAILED'];
const receiptPayloadTemplates = {
  BILL_PAYMENT: { providerReference: '', token: '', meterNumber: '', billerName: '', senderMsisdn: '', recipientMsisdn: '', valueReceived: '', metadata: {} },
  GIFT_CARD: {
    giftCard: { cardNumber: '', pinCode: '', shortInstructions: '', longInstructions: '' },
    providerReference: '',
    value: ''
  },
  CARD_PURCHASE: { last4: '', cardholderName: '', providerCardRef: '', activationStatus: '', deliveryInfo: '' },
  CRYPTO_PAYOUT: { txHash: '', network: '', explorerUrl: '', amount: '', address: '' },
  CRYPTO_COLLECTION: { invoiceUrl: '', address: '', network: '', amountRequested: '', amountReceived: '', txHash: '' },
  LOAN_REPAYMENT: { amountApplied: '', remainingDue: '', nextDueDate: '', loanRef: '' },
  LOAN_DISBURSEMENT: { disbursedAmount: '', destination: '', dueDate: '', loanRef: '' },
  WALLET_TRANSFER: { destination: '', providerReference: '', fees: '', netAmount: '' },
  AIRTIME: { providerReference: '', token: '', destination: '', valueReceived: '' },
  ESIM: { providerReference: '', qr: '', pin: '', puk: '', instructions: '' },
  COMMERCE_CHECKOUT: { orderId: '', storeId: '', checkoutReference: '', settlementAmount: '', settlementCurrency: '' },
  PAYMENT_REQUEST: { payer: '', requestReference: '', providerReference: '', note: '' },
  GENERIC: { reference: '', note: '' }
};

const serviceLabels = {
  WALLET: 'Wallet',
  BILL_PAYMENTS: 'Bill payments',
  LENDING: 'Lending',
  CARD: 'Card',
  CRYPTO: 'Crypto',
  COMMERCE: 'Commerce',
  PAYMENT_REQUEST: 'Payment request',
  BUSINESS_TOOLS: 'Business Tools',
  BUSINESS_API: 'Business API',
  E_SIM: 'eSIM',
  AIRTIME_AND_DATA: 'Airtime & data',
  OTHER: 'Other'
};

const actionLabels = {
  FUND_WALLET: 'Fund wallet',
  WITHDRAW_FROM_WALLET: 'Withdraw from wallet',
  PERSONAL_SAVING_DEPOSIT: 'Personal saving deposit',
  PERSONAL_SAVING_WITHDRAWAL: 'Personal saving withdrawal',
  PERSONAL_SAVING_INTEREST_PAYOUT: 'Personal saving interest payout',
  GROUP_SAVING_CONTRIBUTION: 'Group saving contribution',
  GROUP_SAVING_PAYOUT: 'Group saving payout',
  GROUP_SAVING_ROUND_DISTRIBUTION: 'Group saving round distribution',
  GROUP_SAVING_TREASURY_WITHDRAWAL: 'Group saving treasury withdrawal',
  REFUND_TO_WALLET: 'Refund to wallet',
  BONUS: 'Bonus',
  PAY_INTERNET_BILL: 'Pay internet bill',
  PAY_TV_SUBSCRIPTION: 'TV subscription',
  PAY_ELECTRICITY_BILL: 'Electricity payment',
  PAY_WATER_BILL: 'Pay water bill',
  LOAN_REQUEST: 'Loan request',
  LOAN_DISBURSEMENT: 'Loan disbursement',
  REPAY_LOAN: 'Repay loan',
  FUND_CARD: 'Fund card',
  WITHDRAW_FROM_CARD: 'Withdraw from card',
  BUY_CARD: 'Buy card',
  CARD_ONLINE_PAYMENT: 'Card online payment',
  CARD_PAYMENT_REVERSAL: 'Card payment reversal',
  CARD_SERVICE_FEE: 'Card service fee',
  BUY_CRYPTO: 'Buy crypto',
  SELL_CRYPTO: 'Sell crypto',
  RECEIVE_CRYPTO: 'Receive crypto',
  SEND_CRYPTO: 'Send crypto',
  SWAP_CRYPTO: 'Swap crypto',
  REQUEST_PAYMENT: 'Request payment',
  PAY_REQUEST: 'Pay request',
  COMMERCE_CHECKOUT_PAYMENT: 'Checkout payment',
  CREATE_COMMERCE_STORE: 'Create commerce store',
  BUSINESS_TOOLS_ACCESS: 'Business Tools access',
  BUSINESS_TOOLS_PAYMENT_REQUESTS_ACCESS: 'Business Tools — Payment Requests access',
  BUSINESS_TOOLS_ONLINE_STORES_ACCESS: 'Business Tools — Online Stores access',
  BUSINESS_TOOLS_POS_ACCESS: 'Business Tools — POS access',
  BUSINESS_TOOLS_API_ACCESS: 'Business Tools — API access',
  BUSINESS_API_COLLECTION: 'Business API collection',
  BUSINESS_API_PAYOUT: 'Business API payout',

  E_SIM_PURCHASE: 'eSIM purchase',
  E_SIM_TOPUP: 'eSIM top up',
  SEND_AIRTIME: 'Send airtime',
  SEND_DATA_BUNDLES: 'Send data bundles',
  BUY_GIFT_CARD: 'Buy gift card',
  PAY_NETFLIX: 'Pay Netflix',
  INTER_TRANSFER: 'Inter transfer',
  OTHER: 'Other'
};

const initialFilters = {
  transactionId: '',
  reference: '',
  externalReference: '',
  operatorReference: '',
  action: '',
  service: '',
  balanceEffect: '',
  status: '',
  paymentMethodName: '',
  paymentMethodId: '',
  paymentProviderId: '',
  paymentMethodPaymentProviderId: '',
  billProductId: '',
  billProviderId: '',
  userNameContains: '',
  refunded: '',
  needsManualRefund: '',
  startDate: '',
  endDate: ''
};

const Modal = ({ title, onClose, children, className = '' }) => (
  <div className="modal-backdrop">
    <div className={`modal-surface ${className}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
        <div style={{ fontWeight: 800, minWidth: 0, overflowWrap: 'anywhere' }}>{title}</div>
        <button type="button" aria-label="Close" onClick={onClose} style={{ border: 'none', background: 'transparent', fontSize: '18px', cursor: 'pointer', color: 'var(--text)', flexShrink: 0 }}>
          ×
        </button>
      </div>
      {children}
    </div>
  </div>
);

const DetailGrid = ({ rows }) => { const { enableRegulatorMode } = useAuth(); return (<div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.6rem' }}>
    {regulatorVisibleFields(rows, enableRegulatorMode).map((row) => (
      <div key={row.label} style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', padding: '0.6rem', border: `1px solid var(--border)`, borderRadius: '10px', minWidth: 0 }}>
        <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{row.label}</div>
        <div style={{ fontWeight: 700, minWidth: 0, overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{row.value ?? '—'}</div>
      </div>
    ))}
  </div>); };

const commerceIdentityAccountId = (identity) => identity?.accountId ?? identity?.id ?? identity?.account?.id ?? null;

const CommerceIdentity = ({ title, identity }) => {
  if (!identity) return <div style={{ color: 'var(--muted)' }}>{title}: —</div>;
  const accountId = commerceIdentityAccountId(identity);
  const name = identity.name || [identity.firstName, identity.lastName].filter(Boolean).join(' ') || identity.username || identity.accountReference || '—';
  return (
    <div style={{ padding: '0.65rem', border: '1px solid var(--border)', borderRadius: '10px', minWidth: 0 }}>
      <div style={{ color: 'var(--muted)', fontSize: '12px', textTransform: 'uppercase', letterSpacing: 0.4 }}>{title}</div>
      <div style={{ fontWeight: 800, overflowWrap: 'anywhere' }}>{name}</div>
      <div style={{ fontSize: '12px', overflowWrap: 'anywhere' }}>{identity.accountReference || identity.userReference || identity.username || '—'}</div>
      <div style={{ fontSize: '12px', overflowWrap: 'anywhere' }}>{identity.email || identity.contactEmail || identity.phoneNumber || identity.phone || '—'}</div>
      {accountId !== null && accountId !== undefined ? <Link href={`/dashboard/accounts/accounts/${encodeURIComponent(accountId)}`} style={{ display: 'inline-block', marginTop: '0.3rem', fontSize: '12px' }}>Open account {accountId}</Link> : null}
    </div>
  );
};

const CommerceContextPanel = ({ commerce, formatDate, formatMoney }) => {
  if (!commerce) return null;
  const store = commerce.store || {};
  const buyer = commerce.buyer || {};
  const order = commerce.order || null;
  const orderItems = Array.isArray(order?.items) ? order.items : Array.isArray(order?.orderItems) ? order.orderItems : [];
  const fulfillment = Array.isArray(commerce.fulfillment) ? commerce.fulfillment : [];
  const orderCurrency = order?.totalCurrency || order?.paymentCurrency || order?.currency;

  return (
    <div className="card" style={{ display: 'grid', gap: '0.85rem', padding: '1rem' }}>
      <div>
        <div style={{ fontWeight: 900 }}>Commerce order context</div>
        <div style={{ color: 'var(--muted)', fontSize: '13px' }}>Current store ownership, recorded merchant identity and captured buyer details are shown separately. Transaction account fields are not used to infer store ownership.</div>
      </div>
      <DetailGrid rows={[
        { label: 'Order', value: commerce.orderReference || commerce.orderId || '—' },
        { label: 'Order ID', value: commerce.orderId ?? order?.id ?? '—' },
        { label: 'Checkout ID', value: commerce.checkoutId ?? order?.checkoutId ?? '—' },
        { label: 'Order status', value: formatEnumLabel(commerce.orderStatus || order?.status) },
        { label: 'Sales channel', value: formatEnumLabel(commerce.channel || order?.channel || order?.salesChannel) },
        { label: 'Store', value: store.name || store.slug || store.id || '—' },
        { label: 'Store ID', value: store.id ?? commerce.storeId ?? '—' },
        { label: 'Business ID', value: store.businessId ?? commerce.businessId ?? '—' },
        { label: 'Store status', value: formatEnumLabel(store.status) },
        { label: 'Visibility', value: formatEnumLabel(store.visibility) },
        { label: 'Verification', value: formatEnumLabel(store.verificationStatus || store.verification) },
        { label: 'Store deleted', value: store.deletedAt ? formatDate(store.deletedAt) : 'No' }
      ]} />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '0.6rem' }}>
        <CommerceIdentity title="Current store owner" identity={commerce.storeOwnerAccount} />
        <CommerceIdentity title="Recorded merchant / recipient" identity={commerce.merchantAccount} />
        <CommerceIdentity title="Order creator / POS staff" identity={commerce.createdByAccount} />
        <div style={{ padding: '0.65rem', border: '1px solid var(--border)', borderRadius: '10px', minWidth: 0 }}>
          <div style={{ color: 'var(--muted)', fontSize: '12px', textTransform: 'uppercase', letterSpacing: 0.4 }}>Captured buyer</div>
          <div style={{ fontWeight: 800, overflowWrap: 'anywhere' }}>{buyer.name || '—'}</div>
          <div style={{ fontSize: '12px', overflowWrap: 'anywhere' }}>{buyer.email || '—'}</div>
          <div style={{ fontSize: '12px', overflowWrap: 'anywhere' }}>{buyer.phoneNumber || buyer.phone || '—'}</div>
          <div style={{ fontSize: '12px', marginTop: '0.25rem' }}>{buyer.guest ? 'Guest order' : 'Linked account order'}</div>
          {commerceIdentityAccountId(buyer.account) !== null ? <Link href={`/dashboard/accounts/accounts/${encodeURIComponent(commerceIdentityAccountId(buyer.account))}`} style={{ display: 'inline-block', marginTop: '0.3rem', fontSize: '12px' }}>Open buyer account {commerceIdentityAccountId(buyer.account)}</Link> : null}
          {buyer.customer ? <div style={{ fontSize: '12px', marginTop: '0.25rem' }}>Store customer: {buyer.customer.name || buyer.customer.id || 'Linked'}</div> : null}
        </div>
      </div>

      {order ? (
        <details>
          <summary style={{ cursor: 'pointer', fontWeight: 800 }}>Complete order snapshot</summary>
          <div style={{ display: 'grid', gap: '0.75rem', marginTop: '0.75rem' }}>
            <DetailGrid rows={[
              { label: 'Reference', value: order.reference || order.orderReference || commerce.orderReference || '—' },
              { label: 'Checkout reference', value: order.checkoutReference || order.checkout?.reference || '—' },
              { label: 'Payment status', value: formatEnumLabel(order.paymentStatus) },
              { label: 'Payment transaction', value: order.paymentTransactionId || order.transactionId || '—' },
              { label: 'Total', value: formatMoney(order.totalAmount, orderCurrency) },
              { label: 'Amount paid', value: formatMoney(order.amountPaid, order.amountPaidCurrency || orderCurrency) },
              { label: 'Outstanding', value: formatMoney(order.outstandingAmount ?? order.balanceDue, order.outstandingCurrency || order.balanceDueCurrency || orderCurrency) },
              { label: 'Fees', value: formatMoney(order.feeAmount ?? order.allFees, order.feeCurrency || order.allFeesCurrency || orderCurrency) },
              { label: 'Merchant proceeds', value: formatMoney(order.merchantProceedsAmount ?? order.merchantAmount, order.merchantProceedsCurrency || order.merchantCurrency || orderCurrency) },
              { label: 'Settlement status', value: formatEnumLabel(order.settlementStatus) },
              { label: 'Available at', value: formatDate(order.proceedsAvailableAt || order.availableAt) },
              { label: 'Settled at', value: formatDate(order.settledAt || order.settlementDate) },
              { label: 'Due date', value: formatDate(order.paymentDueDate || order.dueDate) },
              { label: 'Created', value: formatDate(order.createdAt) },
              { label: 'Updated', value: formatDate(order.updatedAt) }
            ]} />
            <div style={{ overflowX: 'auto' }}>
              <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '920px' }}>
                <thead><tr>{['Item', 'Type', 'Quantity', 'Original price', 'Normalized price', 'Description'].map((label) => <RegulatorField field={label} key={label}><th key={label} style={{ textAlign: 'left', padding: '0.45rem', borderBottom: '1px solid var(--border)' }}>{label}</th></RegulatorField>)}</tr></thead>
                <tbody>{orderItems.length ? orderItems.map((item, index) => (
                  <RegulatorRecord record={item} key={item.id || item.orderItemId || index}><tr key={item.id || item.orderItemId || index} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '0.45rem' }}><strong>{item.productName || item.name || `Item ${item.id || index + 1}`}</strong><div style={{ fontSize: '11px', color: 'var(--muted)' }}>Item {item.id || item.orderItemId || '—'} · Product {item.productId || '—'}</div></td>
                    <td style={{ padding: '0.45rem' }}>{formatEnumLabel(item.productType || item.type)}</td>
                    <td style={{ padding: '0.45rem' }}>{item.quantity ?? 1}</td>
                    <td style={{ padding: '0.45rem' }}>{formatMoney(item.originalPriceAmount ?? item.unitPriceAmount ?? item.priceAmount, item.originalPriceCurrency || item.unitPriceCurrency || item.priceCurrency || orderCurrency)}</td>
                    <td style={{ padding: '0.45rem' }}>{formatMoney(item.normalizedPriceAmount ?? item.normalizedUnitPriceAmount, item.normalizedPriceCurrency || orderCurrency)}</td>
                    <td style={{ padding: '0.45rem', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.productDescription || item.description || '—'}</td>
                  </tr></RegulatorRecord>
                )) : <tr><td colSpan={6} style={{ padding: '0.75rem', color: 'var(--muted)' }}>No order items returned.</td></tr>}</tbody>
              </ResponsiveTable>
            </div>
          </div>
        </details>
      ) : null}

      {fulfillment.length ? (
        <details open>
          <summary style={{ cursor: 'pointer', fontWeight: 800 }}>Recorded fulfillment ({fulfillment.length})</summary>
          <div style={{ display: 'grid', gap: '0.7rem', marginTop: '0.75rem' }}>
            <div style={{ color: '#92400e', background: '#FFF7ED', borderRadius: '10px', padding: '0.65rem', fontSize: '13px' }}>Payment/content eligibility is not delivery proof. Delivery evidence marked NOT_TRACKED means no shipping receipt, email confirmation, download or view event was recorded.</div>
            {fulfillment.map((entry, index) => {
              const training = entry.training || null;
              const modules = Array.isArray(training?.modules) ? training.modules : [];
              return <div key={entry.orderItemId || index} style={{ border: '1px solid var(--border)', borderRadius: '10px', padding: '0.75rem', display: 'grid', gap: '0.6rem' }}>
                <DetailGrid rows={[
                  { label: 'Order item', value: entry.orderItemId ?? '—' },
                  { label: 'Product', value: entry.productId ?? '—' },
                  { label: 'Product type', value: formatEnumLabel(entry.productType) },
                  { label: 'Delivery type', value: formatEnumLabel(entry.deliveryType) },
                  { label: 'Access available', value: entry.accessAvailable === true ? 'Yes' : entry.accessAvailable === false ? 'No' : 'Not applicable' },
                  { label: 'Delivery evidence', value: formatEnumLabel(entry.deliveryEvidence) },
                  { label: 'Digital file', value: entry.digitalFileAttached ? entry.digitalFileName || 'Attached' : 'Not attached' },
                  { label: 'Fulfillment link', value: entry.fulfillmentLinkAttached ? <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{entry.fulfillmentUrl || 'Attached'}</span> : 'Not attached' }
                ]} />
                {entry.instructions ? <div><div style={{ color: 'var(--muted)', fontSize: '12px', textTransform: 'uppercase' }}>Seller instructions</div><NonRegulatorContent><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: '0.25rem 0 0', fontFamily: 'inherit' }}>{String(entry.instructions)}</pre></NonRegulatorContent></div> : null}
                {training ? <details><summary style={{ cursor: 'pointer', fontWeight: 800 }}>Training curriculum ({training.publishedModuleCount ?? modules.length} modules, {training.publishedMaterialCount ?? modules.reduce((sum, module) => sum + (Array.isArray(module.materials) ? module.materials.length : 0), 0)} materials)</summary><div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.55rem' }}><div style={{ color: 'var(--muted)', fontSize: '12px' }}>Curriculum source: {training.curriculumSource || 'CURRENT'} · Access account: {training.accessAccountId || '—'}. Current published curriculum is not a purchase-time version snapshot.</div>{modules.length ? modules.map((module, moduleIndex) => <div key={module.id || moduleIndex} style={{ padding: '0.6rem', border: '1px solid var(--border)', borderRadius: '8px' }}><strong>{module.title || `Module ${moduleIndex + 1}`}</strong>{module.description ? <div style={{ whiteSpace: 'pre-wrap', marginTop: '0.2rem' }}>{module.description}</div> : null}<div style={{ display: 'grid', gap: '0.35rem', marginTop: '0.4rem' }}>{(Array.isArray(module.materials) ? module.materials : []).map((material, materialIndex) => <div key={material.id || materialIndex} style={{ padding: '0.45rem', background: 'var(--accent-soft)', borderRadius: '8px' }}><strong>{material.title || `Material ${materialIndex + 1}`}</strong> · {formatEnumLabel(material.type || material.materialType)}{material.description ? <div style={{ whiteSpace: 'pre-wrap' }}>{material.description}</div> : null}{material.linkUrl || material.url ? <div style={{ overflowWrap: 'anywhere' }}>Recorded link: {material.linkUrl || material.url}</div> : null}{material.fileName ? <div>File: {material.fileName}</div> : null}</div>)}</div></div>) : <div style={{ color: 'var(--muted)' }}>No published curriculum currently returned.</div>}</div></details> : null}
              </div>;
            })}
          </div>
        </details>
      ) : null}
    </div>
  );
};

const CopyableValue = ({ value, label, onCopy }) => {
  const text = value === null || value === undefined || value === '' ? '' : String(value);
  if (!text) return '—';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'flex-start', gap: '0.4rem', flexWrap: 'wrap', minWidth: 0 }}>
      <span style={{ minWidth: 0, overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{text}</span>
      <button
        type="button"
        className="btn-neutral btn-sm"
        onClick={() => onCopy(text, label)}
        style={{ padding: '0.1rem 0.45rem', flexShrink: 0 }}
      >
        Copy
      </button>
    </span>
  );
};

const FilterChip = ({ label, onClear }) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: '0.35rem',
      padding: '0.35rem 0.6rem',
      background: 'var(--muted-bg, #f3f4f6)',
      borderRadius: '999px',
      fontSize: '13px',
      color: 'var(--text)'
    }}
  >
    {label}
    <button
      type="button"
      onClick={onClear}
      style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--muted)' }}
      aria-label={`Clear ${label}`}
    >
      ×
    </button>
  </span>
);

const normalizeEnumKey = (value) => String(value || '').trim().replace(/\s+/g, '_').toUpperCase();

const formatEnumLabel = (value, overrides = {}) => {
  const normalized = normalizeEnumKey(value);
  if (!normalized) return '—';
  if (overrides[normalized]) return overrides[normalized];
  const words = normalized
    .split('_')
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (lower === 'id') return 'ID';
      if (!lower) return '';
      if (index === 0) return lower.charAt(0).toUpperCase() + lower.slice(1);
      return lower;
    })
    .filter(Boolean)
    .join(' ');
  return words || '—';
};

const transactionPaymentMethodLabel = (method, fallback = '—') => {
  if (!method || typeof method !== 'object') return fallback;
  const { paymentMethodCurrency, currency, ...methodWithoutCurrency } = method;
  return paymentMethodAdminLabel(methodWithoutCurrency, fallback);
};

const getPawapayDepositId = (transaction, receiptPayload) =>
  transaction?.externalReference ||
  transaction?.providerReference ||
  transaction?.providerTransactionId ||
  transaction?.depositId ||
  receiptPayload?.depositId ||
  receiptPayload?.pawapayDepositId ||
  receiptPayload?.externalReference ||
  null;

const cardProviderLabel = (row) => {
  const name = row?.cardProviderName || row?.providerName || row?.cardProvider?.cardProviderName || row?.cardProvider?.name;
  const id = row?.cardProviderId ?? row?.providerId ?? row?.cardProvider?.id;
  if (name && id !== null && id !== undefined && String(id).trim() !== '') return `${name} (#${id})`;
  if (name) return name;
  if (id !== null && id !== undefined && String(id).trim() !== '') return `Provider #${id}`;
  return '—';
};

const hasCardMetadata = (row) => {
  const cardId = row?.cardId ?? row?.card?.id;
  const providerId = row?.cardProviderId ?? row?.providerId ?? row?.cardProvider?.id;
  return Boolean(
    (cardId !== null && cardId !== undefined && String(cardId).trim() !== '') ||
      row?.cardProviderName ||
      row?.providerName ||
      (providerId !== null && providerId !== undefined && String(providerId).trim() !== '')
  );
};

const formatWebhookPayload = (payload) => {
  if (payload === null || payload === undefined) return '';
  if (typeof payload === 'string') return payload;
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return String(payload);
  }
};

const formatProviderName = (value) => {
  if (!value) return '—';
  return String(value).toUpperCase() === 'NO_EXTERNAL_PROVIDER' ? 'No external provider' : String(value);
};

const investigationEventTone = (item) => {
  const type = normalizeEnumKey(item?.type);
  const status = normalizeEnumKey(item?.status);
  const hasError = item?.error || item?.lastError;
  if (type === 'PROVIDER_ERROR' || hasError) return { bg: '#FEF2F2', fg: '#B91C1C', border: '#FECACA' };
  if (type === 'WEBHOOK_RECEIVED' || type === 'WEBHOOK_PROCESSED') return { bg: '#EEF2FF', fg: '#4338CA', border: '#C7D2FE' };
  if (type === 'PROVIDER_REQUEST') return { bg: '#EFF6FF', fg: '#1D4ED8', border: '#BFDBFE' };
  if (type === 'PROVIDER_RESPONSE') {
    if (['COMPLETED', 'SUCCESS', 'SUCCESSFUL', 'DELIVERED', 'PAID'].includes(status)) return { bg: '#ECFDF3', fg: '#15803D', border: '#BBF7D0' };
    return { bg: '#FFFBEB', fg: '#B45309', border: '#FDE68A' };
  }
  if (type === 'NO_EXTERNAL_PROVIDER') return { bg: '#F8FAFC', fg: '#475569', border: '#CBD5E1' };
  if (type === 'RECEIPT_CREATED' || type === 'RECEIPT_UPDATED') return { bg: '#F0FDFA', fg: '#0F766E', border: '#99F6E4' };
  return { bg: '#F3F4F6', fg: '#374151', border: '#D1D5DB' };
};

const investigationPayloadSections = (item) => {
  const type = normalizeEnumKey(item?.type);
  if (item?.payload === null || item?.payload === undefined) return [];
  if (type === 'PROVIDER_REQUEST') {
    return [{ label: 'Submitted to provider', value: item.payload }];
  }
  if (type === 'PROVIDER_RESPONSE') {
    return [{ label: 'Provider immediate response', value: item.payload }];
  }
  if (type === 'WEBHOOK_RECEIVED') {
    const providerPayload =
      item.payload && typeof item.payload === 'object' && item.payload.payload !== undefined
        ? item.payload.payload
        : item.payload;
    return [{ label: 'Provider webhook payload', value: providerPayload }];
  }
  if (type === 'RECEIPT_CREATED' || type === 'RECEIPT_UPDATED') {
    return [{ label: 'Final receipt state', value: item.payload }];
  }
  return [{ label: 'Payload', value: item.payload }];
};

const ProviderBadge = ({ children, tone }) => (
  <span
    className="transaction-provider-badge"
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      borderRadius: '999px',
      border: `1px solid ${tone?.border || '#D1D5DB'}`,
      background: tone?.bg || '#F3F4F6',
      color: tone?.fg || '#374151',
      padding: '0.16rem 0.5rem',
      fontSize: '12px',
      fontWeight: 800,
      whiteSpace: 'nowrap'
    }}
  >
    {children || '—'}
  </span>
);

const RECENT_BILL_MSISDN_STORAGE_KEY = 'fondeka-admin:recent-bill-msisdn';
const MAX_RECENT_MSISDN = 5;

const getBillProductMsisdnKey = (txn) => {
  const raw = txn?.billProductName || txn?.billProductDisplayName || txn?.billProductCode || txn?.billProductId;
  return String(raw || '').trim().toUpperCase();
};

const readRecentBillMsisdnStore = () => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(RECENT_BILL_MSISDN_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const writeRecentBillMsisdnStore = (value) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RECENT_BILL_MSISDN_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // ignore storage failures
  }
};

const mergeRecentMsisdnValues = (existing, nextValue) => {
  const trimmed = String(nextValue || '').trim();
  if (!trimmed) return existing || [];
  return [trimmed, ...(existing || []).filter((item) => item !== trimmed)].slice(0, MAX_RECENT_MSISDN);
};

const formatDateTimeLocalInput = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${date.getMilliseconds() ? `.${String(date.getMilliseconds()).padStart(3, '0')}` : ''}`;
};

const normalizeErrorMessage = (err, action) => {
  if (err?.status === 400) {
    return 'Manual reconciliation is available for non-terminal statuses only (not COMPLETED, FAILED, or CANCELED).';
  }
  if (err?.status === 404) return 'Transaction not found.';
  return 'Something went wrong. Please retry.';
};

const pickLatestAdminMessage = (txn) => {
  if (!txn) return null;
  const candidates = [
    txn.latestAdminMessage,
    txn.latestAdminNote,
    txn.adminMessage,
    txn.adminNote,
    txn.message,
    txn.note
  ];
  const found = candidates.find((value) => typeof value === 'string' && value.trim());
  return found ? found.trim() : null;
};

const getAdminRoles = (session) => {
  const accessTokenPayload = session?.tokens?.accessToken?.payload || null;
  const idTokenPayload = session?.tokens?.idToken?.payload || null;
  const roles = new Set();
  [accessTokenPayload, idTokenPayload].forEach((payload) => {
    if (!payload) return;
    [payload.role, payload.adminRole, payload['custom:role']].forEach((role) => {
      if (role) roles.add(String(role).trim().toUpperCase());
    });
    const rawGroups = payload['cognito:groups'] || payload.groups;
    if (Array.isArray(rawGroups)) {
      rawGroups.forEach((group) => roles.add(String(group).trim().toUpperCase()));
    } else if (typeof rawGroups === 'string') {
      rawGroups.split(',').forEach((group) => roles.add(String(group).trim().toUpperCase()));
    }
  });
  return roles;
};

const toBoolean = (value) => value === true || String(value).toLowerCase() === 'true';

const collectProviderProfiles = (txn) => {
  const candidates = [
    txn?.providerProfiles,
    txn?.cardHolderProviderProfiles,
    txn?.cardholderProviderProfiles,
    txn?.cardHolder?.providerProfiles,
    txn?.cardholder?.providerProfiles,
    txn?.cardHolderResponse?.providerProfiles,
    txn?.cardHolderProfile?.providerProfiles
  ];
  return candidates.find((candidate) => Array.isArray(candidate)) || [];
};

const hasVerifiedCardHolderProviderProfile = (txn) => {
  if (!txn) return false;
  const directValues = [
    txn.cardHolderVerified,
    txn.cardholderVerified,
    txn.cardHolderProviderProfileVerified,
    txn.providerProfileVerified,
    txn.cardProviderProfileVerified,
    txn.cardHolder?.verified,
    txn.cardholder?.verified,
    txn.providerProfile?.verified,
    txn.cardHolderProviderProfile?.verified,
    txn.cardProviderProfile?.verified
  ];
  return directValues.some(toBoolean) || collectProviderProfiles(txn).some((profile) => toBoolean(profile?.verified));
};

const forceCardOrderResponseMessage = (result) =>
  result?.message ||
  result?.orderMessage ||
  result?.orderStatus ||
  result?.status ||
  result?.state ||
  'Force card order retry requested.';

const emptyCardHolderVerification = {
  checked: false,
  loading: false,
  verified: false,
  holder: null,
  profile: null,
  error: null
};

const cardHolderProviderProfileName = (profile) =>
  String(profile?.cardProviderName || profile?.providerName || profile?.cardProvider?.cardProviderName || profile?.cardProvider?.name || '')
    .trim()
    .toUpperCase();

const providerProfileMatchesTransaction = (profile, txn) => {
  const transactionProviderId = txn?.cardProviderId ?? txn?.providerId;
  const profileProviderId = profile?.cardProviderId ?? profile?.providerId;
  if (transactionProviderId !== null && transactionProviderId !== undefined && transactionProviderId !== '') {
    return String(profileProviderId) === String(transactionProviderId);
  }
  const transactionProviderName = String(txn?.cardProviderName || txn?.providerName || '').trim().toUpperCase();
  if (transactionProviderName) {
    return cardHolderProviderProfileName(profile) === transactionProviderName;
  }
  return true;
};

const resolvePageContent = (res) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.content)) return res.content;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.items)) return res.items;
  return [];
};

export default function TransactionsPage() {
  const { text: feeText, locale: feeLocale } = useFeeText();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, enableRegulatorMode } = useAuth();
  const { pushToast } = useToast();
  const adminRoles = useMemo(() => getAdminRoles(session), [session]);
  const isSuperAdmin = adminRoles.has('SUPER_ADMIN');
  const canInspectPayoutRetry = enableRegulatorMode === false && (isSuperAdmin || adminRoles.has('ADMIN'));
  const [manualRetrySupported, setManualRetrySupported] = useState(false);
  useEffect(() => {
    let active = true;
    setManualRetrySupported(false);
    if (canInspectPayoutRetry) Promise.resolve().then(() => api.payoutFailover.capabilities()).then((value) => {
      const supported = payoutCapabilities(value).allowsManualResubmit === true;
      if (active) setManualRetrySupported(supported);
    }).catch(() => { if (active) setManualRetrySupported(false); });
    return () => { active = false; };
  }, [canInspectPayoutRetry, session]);
  const queryFilters = useMemo(() => {
    const transactionId = searchParams.get('transactionId');
    const referenceParam = searchParams.get('reference');
    const statusParam = searchParams.get('status');
    const actionParam = searchParams.get('action');
    const endDateParam = searchParams.get('endDate');
    const next = {};
    if (transactionId) next.transactionId = transactionId;
    if (referenceParam) next.reference = referenceParam;
    if (statusParam) {
      const normalized = normalizeEnumKey(statusParam);
      if (statusOptions.includes(normalized)) next.status = normalized;
    }
    if (actionParam) {
      const normalized = normalizeEnumKey(actionParam);
      if (actionOptions.includes(normalized)) next.action = normalized;
    }
    if (endDateParam) {
      const asNumber = Number(endDateParam);
      const parsedDate = Number.isNaN(asNumber) ? new Date(endDateParam) : new Date(asNumber);
      const formatted = formatDateTimeLocalInput(parsedDate);
      if (formatted) next.endDate = formatted;
    }
    return next;
  }, [searchParams]);
  const hasQueryFilters = Object.keys(queryFilters).length > 0;
  const linkedTarget = useMemo(() => feeTransactionTarget(searchParams), [searchParams]);
  const linkedTimeline = useRef(null), linkedRequest = useRef(0);
  const [linkedReady, setLinkedReady] = useState(null);
  const [listData, setListData] = useState(null);
  const listRequest = useRef(0);
  const reviewMode = enableRegulatorMode === true;
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [filters, setFilters] = useState(() => ({ ...initialFilters, ...queryFilters }));
  const [appliedFilters, setAppliedFilters] = useState(() => ({ ...initialFilters, ...queryFilters }));
  const [showFilters, setShowFilters] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [paymentProviders, setPaymentProviders] = useState([]);
  const [pmps, setPmps] = useState([]);
  const [billProducts, setBillProducts] = useState([]);
  const [billProviders, setBillProviders] = useState([]);
  const [countries, setCountries] = useState([]);
  const filterOptions = useMemo(() => {
    const options = { services: serviceOptions, actions: actionOptions, paymentMethods, paymentProviders, pmps, billProducts, billProviders, countries };
    return reviewMode ? regulatorTransactionFilterOptions(options) : options;
  }, [reviewMode, paymentMethods, paymentProviders, pmps, billProducts, billProviders, countries]);
  const displayedFilters = reviewMode ? regulatorTransactionFilters(filters, filterOptions) : filters;
  const effectiveAppliedFilters = reviewMode ? regulatorTransactionFilters(appliedFilters, filterOptions) : appliedFilters;
  const listKey = JSON.stringify([enableRegulatorMode, page, size, effectiveAppliedFilters]);
  const rows = listData?.key === listKey ? listData.rows : [];
  const pageMeta = listData?.key === listKey ? listData.meta : { totalPages: null, totalElements: null };

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [showDetail, setShowDetail] = useState(false);
  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [showInvestigation, setShowInvestigation] = useState(false);
  const [investigation, setInvestigation] = useState(null);
  const [investigationLoading, setInvestigationLoading] = useState(false);
  const [investigationError, setInvestigationError] = useState(null);
  const fundingSelection = useRef(null);
  const detailRequest = useRef(0), investigationRequest = useRef(0);
  fundingSelection.current = { id: selected?.transactionId || selected?.id, open: showDetail, timeline: showInvestigation, review: enableRegulatorMode };
  const [accountSummary, setAccountSummary] = useState(null);
  const [accountLoading, setAccountLoading] = useState(false);

  const [receipt, setReceipt] = useState(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState(null);
  const [showReceiptForm, setShowReceiptForm] = useState(false);
  const [receiptSaving, setReceiptSaving] = useState(false);
  const [receiptDeleteLoading, setReceiptDeleteLoading] = useState(false);
  const [showReceiptDelete, setShowReceiptDelete] = useState(false);
  const [receiptType, setReceiptType] = useState('');
  const [receiptStatus, setReceiptStatus] = useState('');
  const [receiptHumanMessage, setReceiptHumanMessage] = useState('');
  const [receiptPayload, setReceiptPayload] = useState('{}');
  const [receiptTemplateKey, setReceiptTemplateKey] = useState('');
  const [billSenderMsisdn, setBillSenderMsisdn] = useState('');
  const [billRecipientMsisdn, setBillRecipientMsisdn] = useState('');
  const [recentBillMsisdn, setRecentBillMsisdn] = useState({ sender: [], recipient: [] });
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState(null);
  const [billStatusAuditLogs, setBillStatusAuditLogs] = useState([]);
  const [billStatusAuditLoading, setBillStatusAuditLoading] = useState(false);
  const [billStatusAuditError, setBillStatusAuditError] = useState(null);

  const [showRefund, setShowRefund] = useState(false);
  const [refundNote, setRefundNote] = useState('');
  const [refundError, setRefundError] = useState(null);
  const [refundLoading, setRefundLoading] = useState(false);
  const [refundLookupInternalRef, setRefundLookupInternalRef] = useState('');
  const [refundLookupTransactionId, setRefundLookupTransactionId] = useState('');
  const [refundLookupResult, setRefundLookupResult] = useState(null);
  const [refundLookupError, setRefundLookupError] = useState(null);
  const [refundLookupLoading, setRefundLookupLoading] = useState(null);
  const [showPawapayDepositRefund, setShowPawapayDepositRefund] = useState(false);
  const [pawapayDepositRefundNote, setPawapayDepositRefundNote] = useState('');
  const [pawapayDepositRefundError, setPawapayDepositRefundError] = useState(null);
  const [pawapayDepositRefundLoading, setPawapayDepositRefundLoading] = useState(false);
  const [showPostWebhookRetry, setShowPostWebhookRetry] = useState(false);
  const [postWebhookLoading, setPostWebhookLoading] = useState(false);
  const [postWebhookError, setPostWebhookError] = useState(null);
  const [postWebhookRailLabel, setPostWebhookRailLabel] = useState('');
  const [postWebhookExternalReference, setPostWebhookExternalReference] = useState('');
  const [postWebhookForce, setPostWebhookForce] = useState(false);
  const isBillReceiptContext =
    receiptType === 'BILL_PAYMENT' ||
    receiptTemplateKey === 'BILL_PAYMENT' ||
    selected?.service === 'BILL_PAYMENTS';
  const [refetchBillStatusLoading, setRefetchBillStatusLoading] = useState(false);
  const [momoStatusLoading, setMomoStatusLoading] = useState(false);
  const [momoStatusResult, setMomoStatusResult] = useState(null);
  const [momoStatusError, setMomoStatusError] = useState(null);
  const [forceCardOrderLoading, setForceCardOrderLoading] = useState(false);
  const [forceCardOrderResult, setForceCardOrderResult] = useState(null);
  const [forceCardOrderError, setForceCardOrderError] = useState(null);
  const [cardHolderVerification, setCardHolderVerification] = useState(emptyCardHolderVerification);
  const [showBankPayoutComplete, setShowBankPayoutComplete] = useState(false);
  const [bankPayoutMessage, setBankPayoutMessage] = useState('');
  const [bankPayoutError, setBankPayoutError] = useState(null);
  const [bankPayoutLoading, setBankPayoutLoading] = useState(false);
  const [showPublishHashConfirm, setShowPublishHashConfirm] = useState(false);
  const [publishHashValue, setPublishHashValue] = useState('');
  const [publishHashError, setPublishHashError] = useState(null);
  const [publishHashLoading, setPublishHashLoading] = useState(false);
  const [showManualReconciliationConfirm, setShowManualReconciliationConfirm] = useState(false);
  const [manualReconciliationAction, setManualReconciliationAction] = useState(null);
  const [manualReconciliationMessage, setManualReconciliationMessage] = useState('');
  const [manualReconciliationNextExpirationDate, setManualReconciliationNextExpirationDate] = useState('');
  const [manualReconciliationSubmitError, setManualReconciliationSubmitError] = useState(null);
  const [manualReconciliationSubmitLoading, setManualReconciliationSubmitLoading] = useState(false);
  const [showStatusChange, setShowStatusChange] = useState(false);
  const [statusChangeValue, setStatusChangeValue] = useState('');
  const [statusChangeNextExpirationDate, setStatusChangeNextExpirationDate] = useState('');
  const [statusChangeError, setStatusChangeError] = useState(null);
  const [statusChangeLoading, setStatusChangeLoading] = useState(false);
  const webhookEvents = Array.isArray(selected?.webhookEvents) ? selected.webhookEvents : [];
  const normalizedStatus = selected?.status?.toUpperCase?.() || '';
  const normalizedSelectedAction = normalizeEnumKey(selected?.action);
  const normalizedSelectedService = normalizeEnumKey(selected?.service);
  const isSelectedLoanTransaction =
    normalizedSelectedService === 'LENDING' ||
    ['LOAN_REQUEST', 'LOAN_DISBURSEMENT', 'REPAY_LOAN'].includes(normalizedSelectedAction);
  const isTerminalForManualReconciliation = ['COMPLETED', 'FAILED', 'CANCELED', 'CANCELLED'].includes(normalizedStatus);
  const showErrorMessage = ['FAILED', 'CANCELED', 'CANCELLED'].includes(normalizedStatus);
  const canCompleteOrFailSelected = !isTerminalForManualReconciliation;
  const canCancelSelected = !isTerminalForManualReconciliation;
  const selectedReceiptPayloadData = selected?.receipt?.payload && typeof selected.receipt.payload === 'object' ? selected.receipt.payload : null;
  const receiptPayloadData = receipt?.payload && typeof receipt.payload === 'object' ? receipt.payload : selectedReceiptPayloadData;
  const sendCryptoPublishedHash =
    receiptPayloadData?.trxHash ||
    receiptPayloadData?.txHash ||
    receiptPayloadData?.cryptoOperationDetails?.trxHash ||
    null;
  const sendCryptoExplorerUrl =
    receiptPayloadData?.explorerUrl ||
    receiptPayloadData?.cryptoOperationDetails?.explorerUrl ||
    null;
  const bankRefValue = receiptPayloadData?.bankRef || selected?.externalReference || null;
  const fundFinalDestinationValue = selected?.fundFinalDestination || selected?.transactionRecipient || null;
  const cryptoOperationDetails = selected?.cryptoOperationDetails && typeof selected.cryptoOperationDetails === 'object'
    ? selected.cryptoOperationDetails
    : null;
  const sendCryptoAddressValue =
    selected?.recipient ||
    cryptoOperationDetails?.address ||
    fundFinalDestinationValue ||
    null;
  const latestAdminMessage = pickLatestAdminMessage(selected);
  const noteFromSender =
    receiptPayloadData?.adminNote || receiptPayloadData?.noteFromSender || receiptPayloadData?.note || null;
  const canPublishSendCryptoHash = normalizedSelectedAction === 'SEND_CRYPTO' && !isTerminalForManualReconciliation;

  const formatDateTime = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  };

  const formatCryptoAmount = (value) => {
    if (value === null || value === undefined || value === '') return '—';
    const num = Number(value);
    if (!Number.isFinite(num)) return value;
    return num.toFixed(8).replace(/\.?0+$/, '');
  };

  const formatMoneyAmount = useCallback((value) => {
    if (value === null || value === undefined || value === '') return '—';
    const num = Number(value);
    if (!Number.isFinite(num)) return String(value);
    return num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  }, []);

  const hasValue = (value) => value !== null && value !== undefined && value !== '';

  const normalizeCurrency = (value) => String(value || '').trim().toUpperCase();

  const formatMoneyWithCurrency = useCallback((amount, currency) => {
    if (!hasValue(amount)) return '—';
    return `${formatMoneyAmount(amount)} ${normalizeCurrency(currency)}`.trim();
  }, [formatMoneyAmount]);

  const formatUsdAmount = useCallback((amount) => formatMoneyWithCurrency(amount, 'USD'), [formatMoneyWithCurrency]);

  const formatSettlementMoneyWithCurrency = useCallback((amount, currency) => {
    if (!hasValue(amount)) return '—';
    const number = Number(amount);
    const displayAmount = Number.isFinite(number) ? Math.abs(number) : amount;
    return formatMoneyWithCurrency(displayAmount, currency);
  }, [formatMoneyWithCurrency]);

  const formatLocalAndUsd = useCallback((row, localField, localCurrencyField = 'currency', usdField = `usd${localField.charAt(0).toUpperCase()}${localField.slice(1)}`, stacked = false) => {
    const local = formatMoneyWithCurrency(row?.[localField], row?.[localCurrencyField]);
    const usd = row?.[usdField];
    const localCurrency = normalizeCurrency(row?.[localCurrencyField]);
    const usdNumber = Number(usd);
    const localNumber = Number(row?.[localField]);
    const hasUsableUsd = hasValue(usd) && !(usdNumber === 0 && localCurrency !== 'USD' && Number.isFinite(localNumber) && localNumber !== 0);
    if (!hasUsableUsd || localCurrency === 'USD') return local;
    if (stacked) return <TableCellLines primary={<span>{local}</span>} secondary={<span>({formatUsdAmount(usd)})</span>} />;
    return (
      <span>
        <span>{local}</span>
        <span style={{ color: 'var(--muted)' }}> ({formatUsdAmount(usd)})</span>
      </span>
    );
  }, [formatMoneyWithCurrency, formatUsdAmount]);

  const formatFxMargin = useCallback((row) => {
    const local = formatMoneyWithCurrency(row?.fxMarginAmount, row?.fxMarginCurrency);
    const localCurrency = normalizeCurrency(row?.fxMarginCurrency);
    const usd = row?.usdFxMarginAmount;
    if (localCurrency === 'USD' || !hasValue(usd)) return local;
    return (
      <span>
        <span>{local}</span>
        <span style={{ color: 'var(--muted)' }}> ({formatUsdAmount(usd)})</span>
      </span>
    );
  }, [formatMoneyWithCurrency, formatUsdAmount]);

  const getFxMarginBreakdown = useCallback((row) => {
    const breakdown = row?.fxMarginBreakdown;
    if (!breakdown || typeof breakdown !== 'object') return null;
    return breakdown;
  }, []);

  const getFxRevenueUsd = useCallback((row) => {
    const breakdown = getFxMarginBreakdown(row);
    if (hasValue(breakdown?.consolidatedUsdMarginAmount)) {
      return Number(breakdown.consolidatedUsdMarginAmount) || 0;
    }
    return Number(row?.usdFxMarginAmount ?? 0) || 0;
  }, [getFxMarginBreakdown]);

  const getRevenueBreakdownUsd = useCallback((row) => {
    const recognized = cardFeeTransactionRevenue(row);
    if (recognized) return recognized;
    const internalFeeRevenueUsd = Number(row?.usdInternalFeeAmount ?? 0) || 0;
    const commissionRevenueUsd = Number(row?.usdCommissionAmount ?? 0) || 0;
    const fxRevenueUsd = getFxRevenueUsd(row);
    const loanInterestRevenueUsd = Number(row?.usdLoanInterestRevenueAmount ?? 0) || 0;
    return {
      internalFeeRevenueUsd,
      commissionRevenueUsd,
      fxRevenueUsd,
      loanInterestRevenueUsd,
      totalRevenueUsd: internalFeeRevenueUsd + commissionRevenueUsd + fxRevenueUsd + loanInterestRevenueUsd
    };
  }, [getFxRevenueUsd]);

  const hasPositiveUsdFxMargin = useCallback((row) => (
    getFxRevenueUsd(row) > 0
  ), [getFxRevenueUsd]);

  const shouldShowFxSourceLegNote = useCallback((row) => (
    normalizeEnumKey(row?.action) === 'CONVERT_FIAT' &&
    normalizeEnumKey(row?.balanceEffect) === 'CREDIT' &&
    !hasPositiveUsdFxMargin(row)
  ), [hasPositiveUsdFxMargin]);

  const formatSettlementLocalAndUsd = useCallback((row, localField, localCurrencyField = 'currency', usdField) => {
    const usd = row?.[usdField];
    const localValue = row?.[localField];
    const localCurrency = normalizeCurrency(row?.[localCurrencyField]);
    const local = formatSettlementMoneyWithCurrency(localValue, row?.[localCurrencyField]);
    const usdNumber = Number(usd);
    const localNumber = Number(localValue);
    const hasUsableUsd = hasValue(usd) && !(usdNumber === 0 && localCurrency !== 'USD' && Number.isFinite(localNumber) && localNumber !== 0);
    if (!hasValue(localValue) && hasUsableUsd) return formatSettlementMoneyWithCurrency(usd, 'USD');
    if (!hasUsableUsd || localCurrency === 'USD') return local;
    return (
      <span>
        <span>{local}</span>
        <span style={{ color: 'var(--muted)' }}> ({formatSettlementMoneyWithCurrency(usd, 'USD')})</span>
      </span>
    );
  }, [formatSettlementMoneyWithCurrency]);

  const hasLoanEligibilitySnapshot = Boolean(
    selected?.loanEligibilityRecorded ||
    hasValue(selected?.loanEligibilityRevenueAmount) ||
    hasValue(selected?.loanEligibilityRevenueCurrency) ||
    hasValue(selected?.revenueAmount) ||
    hasValue(selected?.loanEligibilitySourceRevenueAmount) ||
    hasValue(selected?.loanEligibilitySourceRevenueCurrency) ||
    hasValue(selected?.sourceRevenueAmount) ||
    hasValue(selected?.loanEligibilityAmount) ||
    hasValue(selected?.loanEligibilityReversalAmount) ||
    hasValue(selected?.loanEligibilityNetAmount) ||
    selected?.loanEligibilityRuleSource ||
    selected?.loanEligibilityRuleConfigId
  );

  const copyToClipboard = async (value, label = 'Value') => {
    const text = value === null || value === undefined ? '' : String(value);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      pushToast({ tone: 'success', message: `${label} copied.` });
    } catch {
      pushToast({ tone: 'error', message: `Failed to copy ${label.toLowerCase()}.` });
    }
  };

  const fetchRowsFor = async ({ targetPage, targetSize, targetFilters }) => {
    if (typeof enableRegulatorMode !== 'boolean') return null;
    targetFilters = reviewMode ? regulatorTransactionFilters(targetFilters, filterOptions) : targetFilters;
    const key = JSON.stringify([enableRegulatorMode, targetPage, targetSize, targetFilters]);
    const request = ++listRequest.current;
    setLoading(true);
    setError(null);
    try {
      assertDateFilterRange(targetFilters.startDate, targetFilters.endDate);
      const params = new URLSearchParams({ page: String(targetPage), size: String(targetSize) });
      if (reviewMode) params.set('reviewMode', 'true');
      const addIf = (key, value) => {
        if (value !== '' && value !== null && value !== undefined) params.set(key, String(value));
      };
      Object.entries(targetFilters).forEach(([key, value]) => {
        if (value === '' || value === null || value === undefined) return;
        if (['paymentMethodId', 'paymentProviderId', 'paymentMethodPaymentProviderId', 'billProductId', 'billProviderId'].includes(key)) {
          const num = Number(value);
          if (!Number.isNaN(num)) addIf(key, num);
        } else if (key === 'transactionId') {
          addIf(key, value);
        } else if (['startDate', 'endDate'].includes(key)) {
          const ts = dateFilterMillis(value, { boundary: /(?:endDate|toDate|Before)$/.test(key) ? 'end' : 'start' });
          if (!Number.isNaN(ts)) addIf(key, ts);
        } else if (key === 'refunded') {
          addIf(key, value);
        } else {
          addIf(key, value);
        }
      });
      const res = await api.transactions.list(params);
      if (request !== listRequest.current) return null;
      if (reviewMode) reviewTransactionPage(res);
      const list = Array.isArray(res) ? res : res?.content || [];
      const metadata = res?.page || res;
      setListData({ key, rows: list, meta: {
        totalPages: Number.isFinite(metadata?.totalPages) ? metadata.totalPages : null,
        totalElements: Number.isFinite(metadata?.totalElements) ? metadata.totalElements : null
      } });
      return list;
    } catch (err) {
      if (request === listRequest.current) { setError(err.message); setListData(null); }
      return null;
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  };

  const fetchRows = async () => fetchRowsFor({ targetPage: page, targetSize: size, targetFilters: appliedFilters });

  const manualRefundViewActive = appliedFilters.needsManualRefund === 'true';
  const equityMethod = useMemo(
    () =>
      paymentMethods.find((pm) => {
        const name = normalizeEnumKey(pm?.name || pm?.displayName);
        return name === 'EQUITY_DRC';
      }),
    [paymentMethods]
  );
  const bankPayoutViewActive = useMemo(() => {
    const status = normalizeEnumKey(appliedFilters.status);
    const action = normalizeEnumKey(appliedFilters.action);
    const name = normalizeEnumKey(appliedFilters.paymentMethodName);
    const idMatch = equityMethod?.id && String(appliedFilters.paymentMethodId) === String(equityMethod.id);
    return status === 'FUNDED' && action === 'WITHDRAW_FROM_WALLET' && (name === 'EQUITY_DRC' || idMatch);
  }, [appliedFilters, equityMethod]);
  const showAllTransactions = () => {
    setPage(0);
    setFilters(initialFilters);
    setAppliedFilters(initialFilters);
  };
  const showManualRefunds = () => {
    const next = { ...initialFilters, needsManualRefund: 'true' };
    setPage(0);
    setFilters(next);
    setAppliedFilters(next);
  };
  const showBankPayouts = () => {
    const next = {
      ...initialFilters,
      status: 'FUNDED',
      action: 'WITHDRAW_FROM_WALLET',
      paymentMethodName: 'EQUITY_DRC'
    };
    if (equityMethod?.id) {
      next.paymentMethodId = String(equityMethod.id);
    }
    setPage(0);
    setFilters(next);
    setAppliedFilters(next);
  };

  const renderStatusBadge = (value) => <TransactionStatusBadge value={value} />;

  const loadReceipt = async (transactionId) => {
    if (!transactionId) return;
    const current = () => fundingSelection.current?.open && String(fundingSelection.current.id) === String(transactionId);
    setReceiptLoading(true);
    setReceiptError(null);
    try {
      const res = await api.transactions.getReceipt(transactionId);
      if (current()) setReceipt(res || null);
    } catch (err) {
      if (!current()) return;
      setReceipt(null);
      if (err?.status !== 404) {
        const message = err?.message || 'Failed to load receipt';
        setReceiptError(message);
        pushToast({ tone: 'error', message });
      }
    } finally {
      if (current()) setReceiptLoading(false);
    }
  };

  const loadReceiptAuditLogs = async (transactionId) => {
    if (!transactionId) return;
    setAuditLoading(true);
    setAuditError(null);
    try {
      const params = new URLSearchParams({
        action: 'RECEIPT_BACKFILL',
        targetType: 'transaction',
        targetId: String(transactionId),
        page: '0',
        size: '20'
      });
      const res = await api.auditLogs.list(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      setAuditLogs(list || []);
    } catch (err) {
      setAuditLogs([]);
      setAuditError(err?.message || 'Failed to load audit logs');
    } finally {
      setAuditLoading(false);
    }
  };

  const loadBillStatusAuditLogs = async (transactionId) => {
    if (!transactionId) return;
    setBillStatusAuditLoading(true);
    setBillStatusAuditError(null);
    try {
      const params = new URLSearchParams({
        action: 'BILL_STATUS_REFETCH',
        targetType: 'transaction',
        targetId: String(transactionId),
        page: '0',
        size: '20'
      });
      const res = await api.auditLogs.list(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      setBillStatusAuditLogs(list || []);
    } catch (err) {
      setBillStatusAuditLogs([]);
      setBillStatusAuditError(err?.message || 'Failed to load audit logs');
    } finally {
      setBillStatusAuditLoading(false);
    }
  };

  useEffect(() => {
    setPage(0); setShowDetail(false); setSelected(null); setShowInvestigation(false);
  }, [reviewMode]);

  useEffect(() => {
    fetchRows();
    const requests = listRequest;
    return () => { requests.current++; };
  }, [listKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!hasQueryFilters) return;
    setPage(0);
    setFilters((prev) => ({ ...prev, ...queryFilters }));
    setAppliedFilters((prev) => ({ ...prev, ...queryFilters }));
  }, [hasQueryFilters, queryFilters]);

  useEffect(() => {
    let active = true;
    const fetchOptions = async () => {
      try {
        const [pmRes, provRes, pmpRes, billProductsRes, billProvidersRes, countriesRes] = await Promise.all([
          api.paymentMethods.options(new URLSearchParams({ page: '0', size: '200' })),
          api.paymentProviders.list(new URLSearchParams({ page: '0', size: '200' })),
          api.paymentMethodPaymentProviders.options(new URLSearchParams({ page: '0', size: '200' })),
          api.billProducts.options(new URLSearchParams({ page: '0', size: '200' })),
          api.billProviders.list(new URLSearchParams({ page: '0', size: '200' })),
          reviewMode ? api.countries.options() : []
        ]);
        if (!active) return;
        const toList = (res) => (Array.isArray(res) ? res : res?.content || []);
        setPaymentMethods(toList(pmRes));
        setPaymentProviders(toList(provRes));
        setPmps(toList(pmpRes));
        setBillProducts(toList(billProductsRes));
        setBillProviders(toList(billProvidersRes));
        setCountries(toList(countriesRes));
      } catch {
        // soft fail on options fetch
      }
    };
    fetchOptions();
    return () => { active = false; };
  }, [reviewMode]);

  const applyFilters = () => {
    setPage(0);
    setAppliedFilters(displayedFilters);
  };

  const resetFilters = () => {
    setFilters(initialFilters);
    setAppliedFilters(initialFilters);
    setPage(0);
  };

  const clearQueryFilters = () => {
    router.replace('/dashboard/transactions');
    resetFilters();
  };

  const canGoPrevious = page > 0;
  const canGoNext = pageMeta.totalPages === null ? rows.length === size && rows.length > 0 : page + 1 < pageMeta.totalPages;

  const activeFilterChips = useMemo(() => {
    const entries = [];
    const add = (label, key) => {
      entries.push({
        label,
        key
      });
    };
    Object.entries(effectiveAppliedFilters).forEach(([key, value]) => {
      if (value === '' || value === null || value === undefined) return;
        switch (key) {
        case 'transactionId':
          add(`Transaction ID: ${value}`, key);
          break;
        case 'reference':
          add(`Reference: ${value}`, key);
          break;
        case 'externalReference':
          add(`External: ${value}`, key);
          break;
        case 'operatorReference':
          add(`Operator ref: ${value}`, key);
          break;
        case 'action':
          add(`Action: ${formatEnumLabel(value, actionLabels)}`, key);
          break;
        case 'service':
          add(`Service: ${formatEnumLabel(value, serviceLabels)}`, key);
          break;
        case 'balanceEffect':
          add(`Effect: ${value}`, key);
          break;
        case 'status':
          add(`Status: ${formatEnumLabel(value, { CANCELLED: 'Canceled' })}`, key);
          break;
        case 'paymentMethodId':
          add(`Payment method #${value}`, key);
          break;
        case 'paymentMethodName':
          add(`Payment method: ${value}`, key);
          break;
        case 'paymentProviderId':
          add(`Payment provider: ${paymentProviders.find((item) => String(item.id) === String(value))?.name || paymentProviders.find((item) => String(item.id) === String(value))?.displayName || `#${value}`}`, key);
          break;
        case 'paymentMethodPaymentProviderId':
          add(`PMPP #${value}`, key);
          break;
        case 'billProductId':
          add(`Bill product: ${billProducts.find((item) => String(item.id) === String(value))?.name || billProducts.find((item) => String(item.id) === String(value))?.displayName || billProducts.find((item) => String(item.id) === String(value))?.code || `#${value}`}`, key);
          break;
        case 'billProviderId':
          add(`Bill provider: ${billProviders.find((item) => String(item.id) === String(value))?.name || billProviders.find((item) => String(item.id) === String(value))?.displayName || `#${value}`}`, key);
          break;
        case 'userNameContains':
          add(`Username contains: ${value}`, key);
          break;
        case 'refunded':
          add(`Refunded: ${value}`, key);
          break;
        case 'needsManualRefund':
          add(`Needs manual refund: ${value}`, key);
          break;
        case 'startDate':
          add(`From: ${value}`, key);
          break;
        case 'endDate':
          add(`To: ${value}`, key);
          break;
        default:
          break;
      }
    });
    return entries;
  }, [effectiveAppliedFilters, billProducts, billProviders, paymentProviders]);

  const openTransactionOwnerAccount = useCallback(async (row) => {
    const directAccountId = row?.accountId ?? row?.account?.id;
    if (directAccountId !== null && directAccountId !== undefined && String(directAccountId).trim() !== '') {
      router.push(`/dashboard/accounts/accounts/${encodeURIComponent(String(directAccountId).trim())}`);
      return;
    }
    const accountReference = String(row?.accountReference || '').trim();
    if (!accountReference) {
      pushToast({ tone: 'error', message: 'No account info available for this transaction.' });
      return;
    }
    try {
      const params = new URLSearchParams({ page: '0', size: '1', accountReference });
      const res = await api.accounts.list(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      const match = list?.[0];
      const resolvedAccountId = match?.accountId ?? match?.id;
      if (resolvedAccountId === null || resolvedAccountId === undefined || String(resolvedAccountId).trim() === '') {
        pushToast({ tone: 'error', message: `Could not resolve account for ${accountReference}.` });
        return;
      }
      router.push(`/dashboard/accounts/accounts/${encodeURIComponent(String(resolvedAccountId).trim())}`);
    } catch (err) {
      pushToast({ tone: 'error', message: err?.message || 'Failed to resolve account.' });
    }
  }, [pushToast, router]);

  const openDetail = useCallback((row) => {
    if (enableRegulatorMode !== false && !isReviewTransactionRow(row)) { setError('This transaction is unavailable in the current dashboard presentation.'); return; }
    setSelected(row);
    setShowDetail(true);
    setInfo(null);
    setError(null);
    setShowRefund(false);
    setRefundNote('');
    setRefundError(null);
    setRefundLookupResult(null);
    setRefundLookupError(null);
    setRefundLookupLoading(null);
    setRefundLookupInternalRef(row?.internalReference || row?.reference || '');
    setRefundLookupTransactionId(String(row?.transactionId || row?.id || ''));
    setShowPawapayDepositRefund(false);
    setPawapayDepositRefundNote('');
    setPawapayDepositRefundError(null);
    setAccountSummary(null);
    setReceipt(null);
    setReceiptError(null);
    setShowPostWebhookRetry(false);
    setPostWebhookError(null);
    setPostWebhookRailLabel('');
    setPostWebhookExternalReference(row?.externalReference || '');
    setPostWebhookForce(false);
    setShowReceiptForm(false);
    setReceiptPayload('{}');
    setShowReceiptDelete(false);
    setReceiptTemplateKey('');
    setBillStatusAuditLogs([]);
    setBillStatusAuditError(null);
    setMomoStatusResult(null);
    setMomoStatusError(null);
    setForceCardOrderResult(null);
    setForceCardOrderError(null);
    setCardHolderVerification(emptyCardHolderVerification);
    setShowBankPayoutComplete(false);
    setBankPayoutMessage('');
    setBankPayoutError(null);
    setShowPublishHashConfirm(false);
    setPublishHashValue('');
    setPublishHashError(null);
    setShowManualReconciliationConfirm(false);
    setManualReconciliationAction(null);
    setManualReconciliationMessage('');
    setManualReconciliationNextExpirationDate('');
    setManualReconciliationSubmitError(null);
    setShowStatusChange(false);
    setStatusChangeValue('');
    setStatusChangeNextExpirationDate('');
    setStatusChangeError(null);
    setShowInvestigation(false);
    setInvestigation(null);
    setInvestigationError(null);
  }, [enableRegulatorMode]);

  const statusLength = rows.reduce((longest, row) => Math.max(longest, String(row.status || '').length), 0);
  const statusColumnWidth = statusLength > 20 ? '19rem' : statusLength > 12 ? '14rem' : '10rem';
  const columns = useMemo(
    () => [
      {
        key: 'id',
        label: 'ID',
        render: (row) => row.transactionId || row.id
      },
      {
        key: 'createdAt',
        label: 'Created',
        render: (row) => formatDateTime(row.createdAt)
      },
      { key: 'reference', label: 'Reference', priority: 0 },
      {
        key: 'action',
        label: 'Action',
        priority: 1,
        render: (row) => {
          const actionLabel = formatEnumLabel(row.action, actionLabels);
          const service = normalizeEnumKey(row.service);
          if (service !== 'BILL_PAYMENTS') return actionLabel;
          const rawBillProductName = row.billProductName || row.billProductDisplayName || row.billProductCode;
          if (!rawBillProductName) return actionLabel;
          const normalizedBillProductName = String(rawBillProductName)
            .trim()
            .replace(/[_\s]+/g, ' ')
            .toUpperCase();
          const productKey = [row.billProductCode, row.billProductDisplayName, rawBillProductName]
            .map((name) => String(name || '').toUpperCase().replace(/\+/g, 'PLUS').replace(/[^A-Z0-9]/g, ''))
            .find((name) => name && name !== 'CANALPLUS');
          const shortProductName = {
            CANALPLUSRWANDA: 'Canal+ RW',
            CANALPLUSRW: 'Canal+ RW',
            CANALPLUSDRC: 'Canal+ RDC',
            CANALPLUSRDC: 'Canal+ RDC',
            CANALPLUSCD: 'Canal+ RDC',
            CANALPLUSDRCONGO: 'Canal+ RDC'
          }[productKey];
          if (normalizeEnumKey(row.action) === 'PAY_TV_SUBSCRIPTION' && shortProductName) {
            return <span title={`${actionLabel} (${normalizedBillProductName})`}>Pay {shortProductName}</span>;
          }
          return <TableCellLines primary={actionLabel} secondary={<strong><TableText value={normalizedBillProductName} label="Bill product" lines={1} /></strong>} label="Action" />;
        }
      },
      {
        key: 'status',
        label: 'Status',
        priority: 0,
        width: statusColumnWidth,
        render: (row) => renderStatusBadge(row.status)
      },
      {
        key: 'amount',
        label: 'Amount',
        priority: 1,
        render: (row) => <div>{row.action === 'CARD_SERVICE_FEE' ? <CardFeeAmount transaction={row} /> : formatLocalAndUsd(row, 'amount', 'currency', 'usdAmount', true)}<NonRegulatorContent><CardFeeSummary transaction={row} compact /></NonRegulatorContent></div>
      },
      {
        key: 'paymentMethodName',
        label: 'Method',
        render: (row) => transactionPaymentMethodLabel(row)
      },
      {
        key: 'customer',
        label: 'Customer',
        render: (row) => {
          const accountId = row?.accountId ?? row?.account?.id ?? null;
          const accountReference = String(row?.accountReference || '').trim();
          const customerLabel = row.customer || '—';
          const hasDirectAccountId = accountId !== null && accountId !== undefined && String(accountId).trim() !== '';
          if (!hasDirectAccountId && !accountReference) return customerLabel;
          const accountHint = hasDirectAccountId ? String(accountId).trim() : accountReference;
          return (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
              <TableText value={customerLabel} label="Customer" />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openTransactionOwnerAccount(row);
                }}
                aria-label={`Open account ${accountHint}`}
                title={`Open account ${accountHint}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '24px',
                  height: '24px',
                  borderRadius: '999px',
                  border: '1px solid var(--border)',
                  background: 'transparent',
                  color: 'var(--text)',
                  cursor: 'pointer'
                }}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21a8 8 0 1 0-16 0" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              </button>
            </span>
          );
        }
      },
      {
        key: 'actions',
        label: 'Actions',
        width: '6rem',
        render: (row) => (
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => openDetail(row)} className="btn-neutral">
              View
            </button>
            {canInspectPayoutRetry && manualRetrySupported && manualRetryCandidate(row) ? <Link className="btn-neutral" href={manualRetryHref(row)}>Retry payout</Link> : null}
          </div>
        )
      }
    ],
    [formatLocalAndUsd, openTransactionOwnerAccount, openDetail, statusColumnWidth, canInspectPayoutRetry, manualRetrySupported]
  );



  const loadInvestigationTimeline = async (transaction = selected) => {
    const transactionId = transaction?.transactionId || transaction?.id;
    if (!transactionId) {
      setInvestigationError('No transaction selected');
      return;
    }
    setShowInvestigation(true);
    setInvestigationLoading(true);
    setInvestigationError(null);
    const request = ++investigationRequest.current;
    const current = () => request === investigationRequest.current && fundingSelection.current?.open && String(fundingSelection.current.id) === String(transactionId);
    try {
      const res = await api.transactions.timeline(transactionId);
      if (current()) {
        if (res?.transactionId != null && String(res.transactionId) !== String(transactionId)) throw new Error(feeText('reportWrongTransaction'));
        setInvestigation(res || null);
      }
    } catch (err) {
      if (current()) setInvestigationError(err?.message || 'Failed to load transaction investigation timeline.');
    } finally {
      if (current()) setInvestigationLoading(false);
    }
  };

  const showRefundTransaction = async ({ refundReference, refundTransactionId }) => {
    if (!refundReference && !refundTransactionId) return;

    const next = { ...initialFilters, reference: refundReference ? String(refundReference) : '' };
    setPage(0);
    setFilters(next);
    setAppliedFilters(next);
    setShowRefund(false);
    setShowDetail(false);

    if (refundReference) {
      pushToast({ tone: 'success', message: `Showing refund transaction: ${refundReference}` });
    }

    const list = await fetchRowsFor({ targetPage: 0, targetSize: size, targetFilters: next });
    if (!list || list.length === 0) return;

    const match = refundTransactionId
      ? list.find((t) => String(t.transactionId || t.id) === String(refundTransactionId)) || list[0]
      : list[0];
    if (match) openDetail(match);
  };

  const loadAccountSummary = async (txn) => {
    if (!txn) return;
    setAccountLoading(true);
    try {
      if (txn.accountId !== undefined && txn.accountId !== null && txn.accountId !== '') {
        const acc = await api.accounts.get(txn.accountId);
        setAccountSummary(acc || null);
        return;
      }
      if (txn.accountReference) {
        const params = new URLSearchParams({ page: '0', size: '1', accountReference: String(txn.accountReference) });
        const res = await api.accounts.list(params);
        const list = Array.isArray(res) ? res : res?.content || [];
        setAccountSummary(list?.[0] || null);
      }
    } catch (err) {
      setAccountSummary(null);
      pushToast({ tone: 'error', message: err.message || 'Failed to load account balance' });
    } finally {
      setAccountLoading(false);
    }
  };

  const loadTransactionDetails = async (transactionId) => {
    if (!transactionId) return;
    const request = ++detailRequest.current;
    const current = () => request === detailRequest.current && String(fundingSelection.current?.id) === String(transactionId) && fundingSelection.current?.open;
    setDetailLoading(true);
    try {
      const res = await api.transactions.get(transactionId);
      if (res && current()) {
        if (res.transactionId != null && String(res.transactionId) !== String(transactionId) || res.transactionId == null && res.id != null && String(res.id) !== String(transactionId)) throw new Error(feeText('reportWrongTransaction'));
        setSelected(previous => String(previous?.transactionId || previous?.id) === String(transactionId) ? { ...previous, ...res } : previous);
      }
    } catch (err) {
      if (current()) pushToast({ tone: 'error', message: err?.message || 'Failed to load transaction details' });
    } finally {
      if (current()) setDetailLoading(false);
    }
  };

  const refreshFundingTransaction = async resource => {
    const id = resource.transactionId || resource.id;
    const current = () => fundingSelection.current?.open && fundingSelection.current.review === false && String(fundingSelection.current.id) === String(id);
    if (!current()) return;
    setSelected(previous => String(previous?.transactionId || previous?.id) === String(id) ? { ...previous, ...resource } : previous);
    setReceiptLoading(true);setReceiptError(null);
    const [receiptResult] = await Promise.allSettled([api.transactions.getReceipt(id), fetchRows()]);
    if (!current()) return;
    if (receiptResult.status === 'fulfilled') setReceipt(receiptResult.value || null);
    else { setReceipt(null);if (receiptResult.reason?.status !== 404) setReceiptError(receiptResult.reason?.message || 'Failed to load receipt'); }
    setReceiptLoading(false);
  };
  const refreshFundingInvestigation = async transactionId => {
    const current = () => fundingSelection.current?.open && fundingSelection.current.review === false && fundingSelection.current.timeline && String(fundingSelection.current.id) === String(transactionId);
    if (!current()) return;
    setInvestigationLoading(true);setInvestigationError(null);
    try { const result = await api.transactions.timeline(transactionId);if (current()) setInvestigation(result || null); }
    catch (problem) { if (current()) setInvestigationError(problem.message || 'Failed to load transaction investigation timeline.'); }
    finally { if (current()) setInvestigationLoading(false); }
  };

  useEffect(() => {
    if (!showDetail || !selected) return;
    loadAccountSummary(selected);
    const transactionId = selected?.transactionId || selected?.id;
    loadTransactionDetails(transactionId);
    loadReceipt(transactionId);
    loadReceiptAuditLogs(transactionId);
    const service = String(selected?.service || '').toUpperCase();
    if (service === 'BILL_PAYMENTS') {
      loadBillStatusAuditLogs(transactionId);
    }
  }, [showDetail, selected?.transactionId, selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!linkedTarget || enableRegulatorMode !== false) return;
    let active = true; const request = ++linkedRequest.current;
    linkedTimeline.current = null; setLinkedReady(null);
    api.transactions.get(linkedTarget.id).then(row => {
      if (!active) return;
      if (!row || String(row.transactionId || row.id) !== String(linkedTarget.id)) throw new Error(feeText('reportWrongTransaction'));
      openDetail(row);
      setLinkedReady({ id: linkedTarget.id, request });
    }).catch(problem => { if (active) setError(problem.message); });
    return () => { active = false; };
  }, [linkedTarget, enableRegulatorMode, openDetail]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (linkedTarget?.view !== 'timeline' || linkedReady?.request !== linkedRequest.current || linkedReady.id !== linkedTarget.id || !showDetail || enableRegulatorMode !== false || String(selected?.transactionId || selected?.id) !== String(linkedTarget.id)) return;
    const key = `${linkedReady.request}:${linkedTarget.id}:timeline`;
    if (linkedTimeline.current === key) return;
    linkedTimeline.current = key; loadInvestigationTimeline(selected);
  }, [linkedTarget, linkedReady, showDetail, selected?.transactionId, selected?.id, enableRegulatorMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const canRefundSelected = useMemo(() => {
    if (!selected) return false;
    const effect = String(selected.balanceEffect || '').toUpperCase();
    const status = String(selected.status || '').toUpperCase();
    const refunded = Boolean(selected.refunded) || Boolean(selected.refundedAt);
    return effect === 'DEBIT' && (status === 'FAILED' || status === 'PROCESSING' || status === 'MANUAL_INTERVENTION_REQUIRED') && !refunded;
  }, [selected]);

  const selectedPawapayDepositId = useMemo(
    () => getPawapayDepositId(selected, receiptPayloadData),
    [receiptPayloadData, selected]
  );

  const canRefundPawapayDeposit = useMemo(() => {
    if (!selected || !isSuperAdmin) return false;
    const providerName = normalizeEnumKey(
      selected?.paymentProviderName ||
      selected?.providerName ||
      selected?.paymentProvider ||
      selected?.provider ||
      selected?.paymentProviderCode ||
      selected?.providerCode
    );
    const status = normalizeEnumKey(selected?.status);
    const effect = normalizeEnumKey(selected?.balanceEffect);
    const flow = normalizeEnumKey(
      selected?.feeContext ||
      selected?.routeContext ||
      selected?.paymentFlow ||
      selected?.direction ||
      selected?.context
    );
    const refunded = Boolean(selected?.refunded) || Boolean(selected?.refundedAt);
    const isPawapay = providerName === 'PAWAPAY' || providerName === 'PAWA_PAY' || providerName.includes('PAWAPAY');
    const isBlockedStatus = ['CANCELED', 'CANCELLED', 'FAILED'].includes(status);
    const isExplicitPayout = flow.includes('PAYOUT');
    return isPawapay && effect === 'CREDIT' && !isExplicitPayout && !isBlockedStatus && !refunded && Boolean(selectedPawapayDepositId);
  }, [isSuperAdmin, selected, selectedPawapayDepositId]);

  const canRefetchBillStatus = useMemo(() => {
    if (!selected || isRegidesoPayment(selected)) return false;
    const service = String(selected.service || '').toUpperCase();
    const status = String(selected.status || '').toUpperCase();
    if (service !== 'BILL_PAYMENTS') return false;
    return status !== 'FAILED' && status !== 'CANCELED' && status !== 'CANCELLED';
  }, [selected]);

  const canRetryPostWebhook = useMemo(() => {
    if (!selected || isRegidesoPayment(selected)) return false;
    const status = normalizeEnumKey(selected.status);
    return ['FUNDED', 'PROCESSING', 'EXECUTING', 'UNKNOWN', 'UNKOWN', 'MANUAL_INTERVENTION_REQUIRED'].includes(status);
  }, [selected]);

  const canCheckMomoStatus = useMemo(() => {
    if (!selected) return false;
    const status = normalizeEnumKey(selected?.status);
    const terminal = ['COMPLETED', 'FAILED', 'CANCELED', 'CANCELLED', 'REFUNDED', 'REVERSED'].includes(status);
    if (terminal) return false;
    const methodType = normalizeEnumKey(selected?.paymentMethodType);
    const methodName = normalizeEnumKey(selected?.paymentMethodName);
    const providerName = normalizeEnumKey(selected?.paymentProviderName);
    const action = normalizeEnumKey(selected?.action);
    const service = normalizeEnumKey(selected?.service);
    const knownMomoNames = ['MPESA', 'M_PESA', 'AIRTEL_MONEY', 'ORANGE_MONEY', 'VODACOM_MPESA'];
    return (
      methodType === 'MOBILE_MONEY' ||
      providerName === 'AVADAPAY' ||
      providerName === 'ARAKAPAY' ||
      knownMomoNames.some((name) => methodName.includes(name)) ||
      (service === 'WALLET' && action === 'FUND_WALLET' && methodName && methodType !== 'BANK')
    );
  }, [selected]);

  const isForceResumeCardOrderCandidate = useMemo(() => {
    if (!selected || !isSuperAdmin) return false;
    return (
      normalizeEnumKey(selected?.action) === 'BUY_CARD' &&
      normalizeEnumKey(selected?.status) === 'MANUAL_INTERVENTION_REQUIRED'
    );
  }, [isSuperAdmin, selected]);
  const canForceResumeVerifiedCardOrder = isForceResumeCardOrderCandidate && cardHolderVerification.verified;

  useEffect(() => {
    let cancelled = false;
    const loadCardHolderVerification = async () => {
      if (!isForceResumeCardOrderCandidate) {
        setCardHolderVerification(emptyCardHolderVerification);
        return;
      }

      const accountReference = String(selected?.accountReference || '').trim();
      const email = String(selected?.customerEmail || '').trim();
      const query = accountReference ? { accountReference } : email ? { email } : null;
      if (!query) {
        setCardHolderVerification({
          ...emptyCardHolderVerification,
          checked: true,
          error: 'Card holder lookup needs an account reference or customer email.'
        });
        return;
      }

      setCardHolderVerification((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const res = await api.cardHolders.list({ page: 0, size: 20, ...query });
        if (cancelled) return;
        const holders = resolvePageContent(res);
        let matchedHolder = null;
        let matchedProfile = null;
        for (const holder of holders) {
          const profiles = collectProviderProfiles(holder);
          const profile = profiles.find((candidate) => providerProfileMatchesTransaction(candidate, selected) && toBoolean(candidate?.verified));
          if (profile) {
            matchedHolder = holder;
            matchedProfile = profile;
            break;
          }
        }
        setCardHolderVerification({
          checked: true,
          loading: false,
          verified: Boolean(matchedProfile),
          holder: matchedHolder,
          profile: matchedProfile,
          error: null
        });
      } catch (err) {
        if (cancelled) return;
        setCardHolderVerification({
          ...emptyCardHolderVerification,
          checked: true,
          error: err?.message || 'Failed to check card holder provider profile.'
        });
      }
    };

    loadCardHolderVerification();
    return () => {
      cancelled = true;
    };
  }, [
    isForceResumeCardOrderCandidate,
    selected
  ]);

  const bankPayoutMeta = useMemo(() => {
    if (!selected) {
      return { eligible: false, methodName: '', methodType: '', status: '', action: '' };
    }
    const status = normalizeEnumKey(selected?.status);
    const action = normalizeEnumKey(selected?.action);
    const selectedMethodName = normalizeEnumKey(selected?.paymentMethodName);
    const selectedMethodId = selected?.paymentMethodId;
    const methodMatch = paymentMethods.find((pm) => {
      if (selectedMethodId && String(pm.id) === String(selectedMethodId)) return true;
      const name = normalizeEnumKey(pm?.name || pm?.displayName);
      return name && name === selectedMethodName;
    });
    const methodName = normalizeEnumKey(selected?.paymentMethodName || methodMatch?.name || methodMatch?.displayName);
    const methodType = normalizeEnumKey(selected?.paymentMethodType || methodMatch?.type);
    const meetsName = methodName === 'EQUITY_DRC';
    const meetsType = !methodType || methodType === 'BANK';
    const eligible = status === 'FUNDED' && action === 'WITHDRAW_FROM_WALLET' && meetsName && meetsType;
    return { eligible, methodName, methodType, status, action };
  }, [paymentMethods, selected]);
  const isSelectedCompleted = useMemo(() => normalizeEnumKey(selected?.status) === 'COMPLETED', [selected?.status]);

  const handleCompleteBankPayout = async () => {
    const transactionId = selected?.transactionId || selected?.id;
    if (!transactionId) {
      setBankPayoutError('Missing transaction id');
      return;
    }
    setBankPayoutLoading(true);
    setBankPayoutError(null);
    try {
      const payload = bankPayoutMessage?.trim() ? { message: bankPayoutMessage.trim() } : undefined;
      const res = await api.transactions.completeBankPayout(transactionId, payload);
      pushToast({ tone: 'success', message: 'Bank payout marked as completed.' });
      setShowBankPayoutComplete(false);
      setBankPayoutMessage('');
      setSelected((prev) => ({ ...(prev || {}), ...(res || {}), status: res?.status || 'COMPLETED' }));
      await fetchRows();
      await loadReceipt(transactionId);
    } catch (err) {
      const message = err?.message || 'Failed to complete bank payout';
      setBankPayoutError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setBankPayoutLoading(false);
    }
  };

  const openManualReconciliationConfirm = (action) => {
    const eligible =
      action === 'cancel'
        ? canCancelSelected
        : canCompleteOrFailSelected;
    if (!eligible) {
      const message = 'Manual reconciliation is available for non-terminal statuses only (not COMPLETED, FAILED, or CANCELED).';
      setManualReconciliationSubmitError(message);
      return;
    }
    setManualReconciliationSubmitError(null);
    setManualReconciliationMessage('');
    setManualReconciliationNextExpirationDate('');
    setManualReconciliationAction(action);
    setShowManualReconciliationConfirm(true);
  };

  const openPublishHashConfirm = () => {
    if (!canPublishSendCryptoHash) {
      setPublishHashError('Hash publishing is only available for non-terminal SEND_CRYPTO transactions.');
      return;
    }
    setPublishHashError(null);
    setPublishHashValue(sendCryptoPublishedHash || '');
    setShowPublishHashConfirm(true);
  };

  const refreshSelectedTransaction = async (transactionId) => {
    await fetchRows();
    const latest = await api.transactions.get(transactionId);
    if (latest) setSelected(latest);
  };

  const openStatusChange = () => {
    setStatusChangeValue(normalizeEnumKey(selected?.status));
    setStatusChangeNextExpirationDate(
      selected?.nextExpirationDate ? String(selected.nextExpirationDate).slice(0, 10) : ''
    );
    setStatusChangeError(null);
    setShowStatusChange(true);
  };

  const submitStatusChange = async () => {
    const transactionId = selected?.transactionId || selected?.id;
    const nextStatus = normalizeEnumKey(statusChangeValue);
    if (!transactionId) {
      setStatusChangeError('Missing transaction id');
      return;
    }
    if (!nextStatus) {
      setStatusChangeError('Select a status.');
      return;
    }
    setStatusChangeLoading(true);
    setStatusChangeError(null);
    try {
      const nextExpirationDate = statusChangeNextExpirationDate.trim();
      const shouldSendNextExpirationDate =
        normalizedSelectedAction === 'PAY_TV_SUBSCRIPTION' && nextStatus === 'COMPLETED' && Boolean(nextExpirationDate);
      const payload = {
        status: nextStatus,
        ...(shouldSendNextExpirationDate ? { nextExpirationDate } : {})
      };
      await api.transactions.updateStatus(transactionId, payload);
      const message = nextStatus === 'COMPLETED'
        ? shouldSendNextExpirationDate
          ? 'Transaction completed and the next expiration date was saved.'
          : 'Transaction completed.'
        : `Transaction status changed to ${nextStatus}.`;
      pushToast({ tone: 'success', message });
      setShowStatusChange(false);
      await refreshSelectedTransaction(transactionId);
    } catch (err) {
      const message = err?.message || (err?.status === 403
        ? 'Only SUPER_ADMIN can change transaction status.'
        : 'Failed to change transaction status');
      setStatusChangeError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setStatusChangeLoading(false);
    }
  };

  const handleForceResumeVerifiedCardOrder = async () => {
    const transactionId = selected?.transactionId || selected?.id;
    if (!transactionId) {
      setForceCardOrderError('Missing transaction id');
      return;
    }
    if (!canForceResumeVerifiedCardOrder) {
      setForceCardOrderError('Verified card holder provider profile was not found for this transaction.');
      return;
    }
    const confirmed = window.confirm(
      'Force card order retry for this verified card purchase? This may trigger provider card ordering.'
    );
    if (!confirmed) return;

    setForceCardOrderLoading(true);
    setForceCardOrderError(null);
    setForceCardOrderResult(null);
    try {
      const res = await api.cardOrderRetries.forceResumeVerifiedOrder(transactionId);
      setForceCardOrderResult(res || {});
      pushToast({ tone: 'success', message: forceCardOrderResponseMessage(res) });
      await refreshSelectedTransaction(transactionId);
      await loadReceipt(transactionId);
    } catch (err) {
      const message = err?.message || 'Failed to force card order retry';
      setForceCardOrderError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setForceCardOrderLoading(false);
    }
  };

  const submitManualReconciliation = async () => {
    const transactionId = selected?.transactionId || selected?.id;
    if (!transactionId) {
      setManualReconciliationSubmitError('Missing transaction id');
      return;
    }
    if (!manualReconciliationAction) {
      setManualReconciliationSubmitError('Select an action first.');
      return;
    }
    setManualReconciliationSubmitLoading(true);
    setManualReconciliationSubmitError(null);
    try {
      const message = manualReconciliationMessage.trim();
      const payload = {
        ...(message ? { message } : {}),
        ...tvCompletionExpiration(manualReconciliationAction, normalizedSelectedAction, manualReconciliationNextExpirationDate)
      };
      const requestPayload = Object.keys(payload).length ? payload : undefined;
      if (manualReconciliationAction === 'complete') {
        if (payload.nextExpirationDate) {
          const eligibility = await api.transactions.manualReconciliationEligibility(transactionId);
          if (eligibility?.nextExpirationDateSupported !== true) throw new Error('The connected backend must be updated before saving a TV expiration date through reconciliation.');
          if (String(eligibility.transactionId) !== String(transactionId) || eligibility.action !== 'PAY_TV_SUBSCRIPTION' || eligibility.completable !== true) throw new Error(eligibility.reason || 'The TV payment cannot be completed. Refresh its current state before retrying.');
        }
        await api.transactions.completeManualReconciliation(transactionId, requestPayload);
      } else if (manualReconciliationAction === 'cancel') {
        await api.transactions.cancelManualReconciliation(transactionId, requestPayload);
      } else {
        await api.transactions.failManualReconciliation(transactionId, requestPayload);
      }
      const successMessage =
        manualReconciliationAction === 'complete'
          ? 'Transaction completed.'
          : manualReconciliationAction === 'cancel'
            ? 'Transaction canceled.'
            : 'Transaction marked as failed.';
      pushToast({ tone: 'success', message: successMessage });
      setShowManualReconciliationConfirm(false);
      setManualReconciliationAction(null);
      setManualReconciliationMessage('');
      setManualReconciliationNextExpirationDate('');
      await refreshSelectedTransaction(transactionId);
      await loadReceipt(transactionId);
    } catch (err) {
      const message = err?.message || normalizeErrorMessage(err, manualReconciliationAction);
      setManualReconciliationSubmitError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setManualReconciliationSubmitLoading(false);
    }
  };

  const submitPublishHash = async () => {
    const transactionId = selected?.transactionId || selected?.id;
    if (!transactionId) {
      setPublishHashError('Missing transaction id');
      return;
    }
    const trxHash = publishHashValue.trim();
    if (!trxHash) {
      setPublishHashError('Transaction hash is required.');
      return;
    }
    setPublishHashLoading(true);
    setPublishHashError(null);
    try {
      await api.transactions.publishManualReconciliationHash(transactionId, { trxHash });
      pushToast({ tone: 'success', message: 'On-chain hash published.' });
      setShowPublishHashConfirm(false);
      await refreshSelectedTransaction(transactionId);
      await loadReceipt(transactionId);
    } catch (err) {
      const message = err?.status === 400
        ? 'Hash publishing is only available for non-terminal SEND_CRYPTO transactions.'
        : err?.status === 404
          ? 'Transaction not found.'
          : 'Something went wrong. Please retry.';
      setPublishHashError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setPublishHashLoading(false);
    }
  };

  const openPostWebhookRetry = () => {
    setPostWebhookError(null);
    setPostWebhookRailLabel('');
    setPostWebhookExternalReference(selected?.externalReference || '');
    setPostWebhookForce(false);
    setShowPostWebhookRetry(true);
  };

  const handlePostWebhookRetry = async () => {
    const transactionId = selected?.transactionId || selected?.id;
    if (!transactionId) {
      setPostWebhookError('Missing transaction id');
      return;
    }
    setPostWebhookLoading(true);
    setPostWebhookError(null);
    try {
      const payload = {};
      const railLabel = postWebhookRailLabel?.trim();
      const externalReference = postWebhookExternalReference?.trim();
      if (railLabel) payload.railLabel = railLabel;
      if (externalReference) payload.externalReference = externalReference;
      if (postWebhookForce) payload.force = true;
      const res = await api.transactions.retryPostWebhook(transactionId, Object.keys(payload).length ? payload : undefined);
      pushToast({ tone: 'success', message: res?.message || 'Retry accepted.' });
      setShowPostWebhookRetry(false);
      setSelected((prev) => ({ ...(prev || {}), ...(res || {}) }));
      await fetchRows();
      await loadReceipt(transactionId);
    } catch (err) {
      const message = err?.message || 'Failed to retry post-webhook fulfillment';
      setPostWebhookError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setPostWebhookLoading(false);
    }
  };

  const handleRefetchBillStatus = async () => {
    const transactionId = selected?.transactionId || selected?.id;
    if (!transactionId) {
      pushToast({ tone: 'error', message: 'Missing transaction id' });
      return;
    }
    setRefetchBillStatusLoading(true);
    try {
      await api.transactions.refetchBillStatus(transactionId);
      pushToast({ tone: 'success', message: 'Bill status refetch requested.' });
      await loadBillStatusAuditLogs(transactionId);
    } catch (err) {
      const message = err?.message || 'Failed to refetch bill status';
      pushToast({ tone: 'error', message });
    } finally {
      setRefetchBillStatusLoading(false);
    }
  };

  const providerStatusValue = (result) =>
    result?.providerStatus ||
    result?.status ||
    result?.transactionStatus ||
    result?.paymentStatus ||
    result?.data?.providerStatus ||
    result?.data?.status ||
    'Unknown';

  const handleCheckMomoStatus = async () => {
    const transactionId = selected?.transactionId || selected?.id;
    if (!transactionId) {
      setMomoStatusError('Missing transaction id');
      return;
    }
    setMomoStatusLoading(true);
    setMomoStatusError(null);
    setMomoStatusResult(null);
    try {
      const res = await api.transactions.momoStatus(transactionId);
      setMomoStatusResult(res || {});
      if (res?.fulfillmentTriggered === true) {
        pushToast({ tone: 'success', message: 'Provider confirmed payment. Fulfillment has been triggered.' });
      } else {
        pushToast({ tone: 'info', message: `Provider status: ${providerStatusValue(res)}.` });
      }
      await refreshSelectedTransaction(transactionId);
      await loadReceipt(transactionId);
      const service = String(selected?.service || '').toUpperCase();
      if (service === 'BILL_PAYMENTS') {
        await loadBillStatusAuditLogs(transactionId);
      }
    } catch (err) {
      const message = err?.message || 'Failed to check MoMo status';
      setMomoStatusError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setMomoStatusLoading(false);
    }
  };

  const openReceiptForm = () => {
    setReceiptError(null);
    setReceiptSaving(false);
    setReceiptDeleteLoading(false);
    setShowReceiptForm(true);
    setReceiptType(receipt?.type || selected?.service || '');
    setReceiptStatus(receipt?.status || selected?.status || '');
    setReceiptHumanMessage(receipt?.humanMessage || '');
    const payload = receipt?.payload && typeof receipt.payload === 'object' ? receipt.payload : {};
    const payloadText = receipt?.payload ? JSON.stringify(receipt.payload, null, 2) : '{}';
    const billProductKey = getBillProductMsisdnKey(selected);
    const recentStore = readRecentBillMsisdnStore();
    const recentEntry = billProductKey ? recentStore?.[billProductKey] || {} : {};
    setReceiptPayload(payloadText);
    setReceiptTemplateKey('');
    setBillSenderMsisdn(String(payload?.senderMsisdn || ''));
    setBillRecipientMsisdn(String(payload?.recipientMsisdn || ''));
    setRecentBillMsisdn({
      sender: Array.isArray(recentEntry?.sender) ? recentEntry.sender : [],
      recipient: Array.isArray(recentEntry?.recipient) ? recentEntry.recipient : []
    });
  };

  const submitReceipt = async () => {
    setReceiptError(null);
    const transactionId = selected?.transactionId || selected?.id;
    if (!transactionId) {
      setReceiptError('Missing transaction id');
      return;
    }

    let parsedPayload = undefined;
    if (receiptPayload && receiptPayload.trim()) {
      try {
        parsedPayload = JSON.parse(receiptPayload);
      } catch (err) {
        setReceiptError(`Payload must be valid JSON: ${err.message}`);
        return;
      }
    }

    const nextSenderMsisdn = billSenderMsisdn.trim();
    const nextRecipientMsisdn = billRecipientMsisdn.trim();
    if (isBillReceiptContext || nextSenderMsisdn || nextRecipientMsisdn) {
      const payloadObject =
        parsedPayload && typeof parsedPayload === 'object' && !Array.isArray(parsedPayload) ? parsedPayload : {};
      if (nextSenderMsisdn) payloadObject.senderMsisdn = nextSenderMsisdn;
      else delete payloadObject.senderMsisdn;
      if (nextRecipientMsisdn) payloadObject.recipientMsisdn = nextRecipientMsisdn;
      else delete payloadObject.recipientMsisdn;
      parsedPayload = Object.keys(payloadObject).length > 0 ? payloadObject : undefined;
    }

    const body = {
      ...(receiptType ? { type: receiptType } : {}),
      ...(receiptStatus ? { status: receiptStatus } : {}),
      ...(receiptHumanMessage?.trim() ? { humanMessage: receiptHumanMessage.trim() } : {}),
      ...(parsedPayload !== undefined ? { payload: parsedPayload } : {})
    };

    setReceiptSaving(true);
    try {
      const res = await api.transactions.upsertReceipt(transactionId, body);
      const billProductKey = getBillProductMsisdnKey(selected);
      if (billProductKey && (nextSenderMsisdn || nextRecipientMsisdn)) {
        const recentStore = readRecentBillMsisdnStore();
        const existingEntry = recentStore?.[billProductKey] || {};
        const updatedStore = {
          ...recentStore,
          [billProductKey]: {
            sender: mergeRecentMsisdnValues(existingEntry?.sender, nextSenderMsisdn),
            recipient: mergeRecentMsisdnValues(existingEntry?.recipient, nextRecipientMsisdn)
          }
        };
        writeRecentBillMsisdnStore(updatedStore);
        setRecentBillMsisdn(updatedStore[billProductKey]);
      }
      setReceipt(res || body || {});
      setShowReceiptForm(false);
      pushToast({ tone: 'success', message: 'Receipt saved' });
      await loadReceipt(transactionId);
    } catch (err) {
      const message = err?.message || 'Failed to save receipt';
      setReceiptError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setReceiptSaving(false);
    }
  };

  const applyReceiptTemplate = (key) => {
    setReceiptTemplateKey(key);
    if (!key) return;
    const template = receiptPayloadTemplates[key];
    if (!template) return;
    setReceiptPayload(JSON.stringify(template, null, 2));
    if (!receiptType) setReceiptType(key);
  };

  const deleteReceipt = async () => {
    setReceiptError(null);
    const transactionId = selected?.transactionId || selected?.id;
    if (!transactionId) {
      setReceiptError('Missing transaction id');
      return;
    }
    setReceiptDeleteLoading(true);
    try {
      await api.transactions.deleteReceipt(transactionId);
      setReceipt(null);
      setShowReceiptForm(false);
      setShowReceiptDelete(false);
      pushToast({ tone: 'success', message: 'Receipt removed' });
    } catch (err) {
      const message = err?.message || 'Failed to delete receipt';
      setReceiptError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setReceiptDeleteLoading(false);
    }
  };

  const submitRefund = async () => {
    setRefundError(null);
    const transactionId = selected?.transactionId || selected?.id;
    if (!transactionId) {
      setRefundError('Missing transaction id');
      return;
    }

    setRefundLoading(true);
    try {
      const payload = refundNote?.trim() ? { note: refundNote.trim() } : undefined;
      const res = await api.transactions.refundToWallet(transactionId, payload);
      pushToast({ tone: 'success', message: `Refund created: ${res?.refundReference || '—'}` });
      setShowRefund(false);
      setRefundNote('');

      setSelected((prev) => ({
        ...(prev || {}),
        refunded: true,
        refundedAt: res?.refundedAt || prev?.refundedAt,
        refundReference: res?.refundReference,
        refundTransactionId: res?.refundTransactionId,
        needsManualRefund: false
      }));

      await fetchRows();
      await loadAccountSummary(selected);
      await showRefundTransaction({ refundReference: res?.refundReference, refundTransactionId: res?.refundTransactionId });
    } catch (err) {
      const message = err?.message || 'Refund failed';
      setRefundError(message);
      pushToast({ tone: 'error', message });
      if (String(message).toLowerCase().includes('already refunded')) {
        setSelected((prev) => ({ ...(prev || {}), refunded: true }));
      }
    } finally {
      setRefundLoading(false);
    }
  };

  const openPawapayDepositRefund = () => {
    setPawapayDepositRefundNote('');
    setPawapayDepositRefundError(null);
    setShowPawapayDepositRefund(true);
  };

  const submitPawapayDepositRefund = async () => {
    setPawapayDepositRefundError(null);
    const transactionId = selected?.transactionId || selected?.id;
    if (!transactionId) {
      setPawapayDepositRefundError('Missing transaction id');
      return;
    }
    if (!canRefundPawapayDeposit) {
      setPawapayDepositRefundError('This transaction is not eligible for a provider-side PawaPay deposit refund.');
      return;
    }

    setPawapayDepositRefundLoading(true);
    try {
      const payload = pawapayDepositRefundNote?.trim() ? { note: pawapayDepositRefundNote.trim() } : undefined;
      const res = await api.transactions.refundPawapayDeposit(transactionId, payload);
      pushToast({ tone: 'success', message: `Provider refund ${res?.refundStatus || 'submitted'}.` });
      setShowPawapayDepositRefund(false);
      setPawapayDepositRefundNote('');
      setSelected((prev) => ({
        ...(prev || {}),
        status: res?.status || 'CANCELED',
        refunded: true,
        refundedAt: res?.refundedAt || prev?.refundedAt,
        pawapayRefundId: res?.refundId,
        pawapayRefundStatus: res?.refundStatus
      }));
      await fetchRows();
      await loadTransactionDetails(transactionId);
      await loadReceipt(transactionId);
      if (showInvestigation) {
        await loadInvestigationTimeline({ ...(selected || {}), transactionId });
      }
    } catch (err) {
      const message = err?.status === 403 ? 'Only SUPER_ADMIN can refund via payment provider.' : err?.message || 'Provider refund failed';
      setPawapayDepositRefundError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setPawapayDepositRefundLoading(false);
    }
  };

  const lookupRefundByInternalReference = async () => {
    const trimmed = refundLookupInternalRef.trim();
    if (!trimmed) {
      setRefundLookupError('Enter an internal reference to look up.');
      return;
    }
    setRefundLookupError(null);
    setRefundLookupResult(null);
    setRefundLookupLoading('internal');
    try {
      const res = await api.transactions.refundLookupByInternalReference(trimmed);
      setRefundLookupResult(res);
    } catch (err) {
      setRefundLookupError(err?.message || 'Refund lookup failed.');
    } finally {
      setRefundLookupLoading(null);
    }
  };

  const lookupRefundByTransactionId = async () => {
    const trimmed = String(refundLookupTransactionId || '').trim();
    if (!trimmed) {
      setRefundLookupError('Enter a transaction id to look up.');
      return;
    }
    setRefundLookupError(null);
    setRefundLookupResult(null);
    setRefundLookupLoading('transaction');
    try {
      const res = await api.transactions.refundLookupByTransactionId(trimmed);
      setRefundLookupResult(res);
    } catch (err) {
      setRefundLookupError(err?.message || 'Refund lookup failed.');
    } finally {
      setRefundLookupLoading(null);
    }
  };

  const selectedRevenueBreakdown = getRevenueBreakdownUsd(selected);
  const formatRevenueUsd = value => (selectedRevenueBreakdown.cardFee || selectedRevenueBreakdown.cardPurchase) ? cardMoney(value, 'USD', feeLocale) : formatUsdAmount(value);
  const selectedFxMarginBreakdown = getFxMarginBreakdown(selected);
  const selectedFxMarginLegs = Array.isArray(selectedFxMarginBreakdown?.legs) ? selectedFxMarginBreakdown.legs : [];
  const selectedShowsFxMargin = hasPositiveUsdFxMargin(selected);
  const selectedShowsFxSourceLegNote = shouldShowFxSourceLegNote(selected);
  const groupSavingsReporting = useMemo(() => {
    const payload = receiptPayloadData && typeof receiptPayloadData === 'object' ? receiptPayloadData : {};
    if (normalizedSelectedAction === 'GROUP_SAVING_ROUND_DISTRIBUTION') {
      const currency = payload.groupSavingDistributionCurrency || payload.amountCreditedCurrency || selected?.currency;
      const contribution = payload.groupSavingDistributionContributionAmount;
      const profit = payload.groupSavingDistributionProfitAmount;
      const shortfall = payload.groupSavingDistributionShortfallAmount;
      const contributionNumber = Number(contribution || 0);
      const profitNumber = Number(profit || 0);
      const shortfallNumber = Number(shortfall || 0);
      const computedPayout =
        (hasValue(contribution) || hasValue(profit) || hasValue(shortfall)) &&
        Number.isFinite(contributionNumber) &&
        Number.isFinite(profitNumber) &&
        Number.isFinite(shortfallNumber)
          ? contributionNumber + profitNumber - shortfallNumber
          : null;
      return {
        title: 'Group savings reporting',
        description: 'Member payout. Shortfall is a member deficit, not platform fee, margin, profit, or revenue. Contribution capital is returned member capital, not new inflow.',
        rows: [
          { label: 'Group saving ID', value: payload.groupSavingId ?? '—' },
          { label: 'Round', value: payload.roundNumber ?? '—' },
          { label: 'Member ID', value: payload.memberId ?? '—' },
          { label: 'Actual payout', value: formatMoneyWithCurrency(payload.groupSavingDistributionAmount, currency) },
          { label: 'Contribution capital', value: formatMoneyWithCurrency(contribution, currency) },
          { label: 'Profit paid', value: formatMoneyWithCurrency(profit, currency) },
          { label: 'Shortfall absorbed by member', value: formatMoneyWithCurrency(shortfall, currency) },
          { label: 'Formula payout', value: formatMoneyWithCurrency(computedPayout, currency) },
          { label: 'Wallet credit', value: formatMoneyWithCurrency(payload.amountCredited, payload.amountCreditedCurrency || currency) }
        ]
      };
    }
    if (normalizedSelectedAction === 'GROUP_SAVING_TREASURY_WITHDRAWAL') {
      const currency = payload.groupSavingTreasuryWithdrawalCurrency || payload.amountCreditedCurrency || selected?.currency;
      return {
        title: 'Group savings reporting',
        description: 'Group treasury outflow. Use transaction fee and margin fields for platform revenue reporting.',
        rows: [
          { label: 'Group saving ID', value: payload.groupSavingId ?? '—' },
          { label: 'Treasury withdrawal ID', value: payload.treasuryWithdrawalId ?? '—' },
          { label: 'Requester member ID', value: payload.requesterMemberId ?? '—' },
          { label: 'Treasury outflow', value: formatMoneyWithCurrency(payload.groupSavingTreasuryWithdrawalAmount, currency) },
          { label: 'Wallet credit', value: formatMoneyWithCurrency(payload.amountCredited, payload.amountCreditedCurrency || currency) }
        ]
      };
    }
    return null;
  }, [formatMoneyWithCurrency, normalizedSelectedAction, receiptPayloadData, selected?.currency]);
  const commerceCheckoutReporting = useMemo(() => {
    if (normalizedSelectedAction !== 'COMMERCE_CHECKOUT_PAYMENT') return null;
    const currency = selected?.currency || selected?.amountCurrency || selected?.grossAmountCurrency || selected?.billingCurrency;
    return {
      title: 'Commerce checkout reporting',
      description: 'Commerce order payment for Store, Marketplace, or POS checkout. This is not wallet funding and is separate from payment request links.',
      rows: [
        { label: 'Checkout net payment amount', value: formatMoneyWithCurrency(selected?.amount, selected?.currency || selected?.amountCurrency || currency) },
        { label: 'Buyer gross charge', value: formatMoneyWithCurrency(selected?.grossAmount, selected?.grossCurrency || selected?.grossAmountCurrency || currency) },
        { label: 'All fees', value: formatMoneyWithCurrency(selected?.allFees, selected?.allFeesCurrency || currency) },
        { label: 'Store settlement amount', value: formatMoneyWithCurrency(selected?.billingAmount, selected?.billingCurrency || currency) },
        { label: 'Service', value: formatEnumLabel(selected?.service, serviceLabels) },
        { label: 'Action', value: formatEnumLabel(selected?.action, actionLabels) }
      ]
    };
  }, [formatMoneyWithCurrency, normalizedSelectedAction, selected?.action, selected?.allFees, selected?.allFeesCurrency, selected?.amount, selected?.amountCurrency, selected?.billingAmount, selected?.billingCurrency, selected?.currency, selected?.grossAmount, selected?.grossAmountCurrency, selected?.grossCurrency, selected?.service]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ fontWeight: 800, fontSize: '20px' }}>Transactions</div>
          {reviewMode && <span style={{ color: 'var(--muted)', fontSize: '13px' }}>Review view · filtered transaction history · DR Congo payment methods only.</span>}
        </div>
        <Link href="/dashboard" style={{ padding: '0.55rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border)', textDecoration: 'none', color: 'var(--text)' }}>
          ← Dashboard
        </Link>
      </div>

      <div className="card" style={{ display: 'grid', gap: '0.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ fontWeight: 700 }}>Filters</div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => setShowFilters((prev) => !prev)}>
              {showFilters ? 'Hide filters' : 'Show filters'}
            </button>
            <button type="button" onClick={fetchRows} disabled={loading} className="btn-neutral btn-sm">
              {loading ? 'Refreshing…' : 'Refresh data'}
            </button>
          </div>
        </div>
        {showFilters && (
          <>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '13px', color: 'var(--muted)' }}>View</span>
              <button type="button" onClick={showAllTransactions} className={manualRefundViewActive || bankPayoutViewActive ? 'btn-neutral btn-sm' : 'btn-primary btn-sm'}>
                {reviewMode ? 'Included transactions' : 'All transactions'}
              </button>
              <button type="button" onClick={showManualRefunds} className={manualRefundViewActive ? 'btn-primary btn-sm' : 'btn-neutral btn-sm'}>
                Manual refunds
              </button>
              {!reviewMode && <button type="button" onClick={showBankPayouts} className={bankPayoutViewActive ? 'btn-primary btn-sm' : 'btn-neutral btn-sm'}>
                Bank payouts (Equity DRC)
              </button>}
              {manualRefundViewActive && <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Showing needsManualRefund=true</span>}
              {bankPayoutViewActive && <NonRegulatorContent><span style={{ fontSize: '12px', color: 'var(--muted)' }}>Showing FUNDED + WITHDRAW_FROM_WALLET + EQUITY_DRC</span></NonRegulatorContent>}
            </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="transactionId">Transaction ID</label>
            <input id="transactionId" value={displayedFilters.transactionId} onChange={(e) => setFilters((p) => ({ ...p, transactionId: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="reference">Reference</label>
            <input id="reference" value={displayedFilters.reference} onChange={(e) => setFilters((p) => ({ ...p, reference: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="externalReference">External ref</label>
            <input id="externalReference" value={displayedFilters.externalReference} onChange={(e) => setFilters((p) => ({ ...p, externalReference: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="operatorReference">Operator ref</label>
            <input id="operatorReference" value={displayedFilters.operatorReference} onChange={(e) => setFilters((p) => ({ ...p, operatorReference: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="userNameContains">Email or Phone</label>
            <input id="userNameContains" value={displayedFilters.userNameContains} onChange={(e) => setFilters((p) => ({ ...p, userNameContains: e.target.value }))} />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="service">Service</label>
            <PresentationSelect id="service" value={displayedFilters.service} onChange={(e) => setFilters((p) => ({ ...p, service: e.target.value }))}>
              <option value="">All</option>
              {filterOptions.services.map((svc) => (
                <option data-regulator-restricted={isRegulatorRestrictedRecord(svc)} key={svc} value={svc}>
                  {formatEnumLabel(svc, serviceLabels)}
                </option>
              ))}
            </PresentationSelect>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="action">Action</label>
            <PresentationSelect id="action" value={displayedFilters.action} onChange={(e) => setFilters((p) => ({ ...p, action: e.target.value }))}>
              <option value="">All</option>
              {filterOptions.actions.map((act) => (
                <option data-regulator-restricted={isRegulatorRestrictedRecord(act)} key={act} value={act}>
                  {formatEnumLabel(act, actionLabels)}
                </option>
              ))}
            </PresentationSelect>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="balanceEffect">Effect</label>
            <PresentationSelect id="balanceEffect" value={displayedFilters.balanceEffect} onChange={(e) => setFilters((p) => ({ ...p, balanceEffect: e.target.value }))}>
              <option value="">Any</option>
              {balanceEffectOptions.map((be) => (
                <option data-regulator-restricted={isRegulatorRestrictedRecord(be)} key={be} value={be}>
                  {be}
                </option>
              ))}
            </PresentationSelect>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="status">Status</label>
            <PresentationSelect id="status" value={displayedFilters.status} onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}>
              <option value="">Any</option>
              {statusOptions.map((st) => (
                <option data-regulator-restricted={isRegulatorRestrictedRecord(st)} key={st} value={st}>
                  {st}
                </option>
              ))}
            </PresentationSelect>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
          {!reviewMode && <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="paymentMethodName">Payment method name</label>
            <input
              id="paymentMethodName"
              value={displayedFilters.paymentMethodName}
              onChange={(e) => setFilters((p) => ({ ...p, paymentMethodName: e.target.value }))}
              placeholder="EQUITY_DRC"
            />
          </div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="paymentMethodId">Payment method</label>
            <CatalogSelect kind="payment-method" records={filterOptions.paymentMethods} id="paymentMethodId" value={displayedFilters.paymentMethodId} onChange={(e) => setFilters((p) => ({ ...p, paymentMethodId: e.target.value }))}>
              <option value="">Any</option>
              {filterOptions.paymentMethods.map((pm) => (
                <option data-regulator-restricted={isRegulatorRestrictedRecord(pm)} key={pm.id} value={pm.id}>
                  {transactionPaymentMethodLabel(pm)}
                </option>
              ))}
            </CatalogSelect>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="paymentProviderId">Payment provider</label>
            <PresentationSelect id="paymentProviderId" value={displayedFilters.paymentProviderId} onChange={(e) => setFilters((p) => ({ ...p, paymentProviderId: e.target.value }))}>
              <option value="">Any</option>
              {filterOptions.paymentProviders.map((prov) => (
                <option data-regulator-restricted={isRegulatorRestrictedRecord(prov)} key={prov.id} value={prov.id}>
                  {prov.name || prov.displayName || prov.id}
                </option>
              ))}
            </PresentationSelect>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="paymentMethodPaymentProviderId">PMPP</label>
            <CatalogSelect kind="payment-route" records={filterOptions.pmps}
              id="paymentMethodPaymentProviderId"
              value={displayedFilters.paymentMethodPaymentProviderId}
              onChange={(e) => setFilters((p) => ({ ...p, paymentMethodPaymentProviderId: e.target.value }))}
            >
              <option value="">Any</option>
              {filterOptions.pmps.map((pmp) => (
                <option data-regulator-restricted={isRegulatorRestrictedRecord(pmp)} key={pmp.id} value={pmp.id}>
                  {paymentMethodRouteAdminLabel(pmp) + ' → ' + (pmp.paymentProviderName || 'Provider')}
                </option>
              ))}
            </CatalogSelect>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="billProductId">Bill product</label>
            <CatalogSelect kind="bill-product" records={filterOptions.billProducts} id="billProductId" value={displayedFilters.billProductId} onChange={(e) => setFilters((p) => ({ ...p, billProductId: e.target.value }))}>
              <option value="">Any</option>
              {filterOptions.billProducts.map((product) => (
                <option data-regulator-restricted={isRegulatorRestrictedRecord(product)} key={product.id} value={product.id}>
                  {product.name || product.displayName || product.code || product.id}
                </option>
              ))}
            </CatalogSelect>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="billProviderId">Bill provider</label>
            <PresentationSelect id="billProviderId" value={displayedFilters.billProviderId} onChange={(e) => setFilters((p) => ({ ...p, billProviderId: e.target.value }))}>
              <option value="">Any</option>
              {filterOptions.billProviders.map((provider) => (
                <option data-regulator-restricted={isRegulatorRestrictedRecord(provider)} key={provider.id} value={provider.id}>
                  {provider.name || provider.displayName || provider.id}
                </option>
              ))}
            </PresentationSelect>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="refunded">Refunded</label>
            <PresentationSelect id="refunded" value={displayedFilters.refunded} onChange={(e) => setFilters((p) => ({ ...p, refunded: e.target.value }))}>
              <option value="">Any</option>
              <option value="true">Yes</option>
              <option value="false">No</option>
            </PresentationSelect>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="needsManualRefund">Needs manual refund</label>
            <PresentationSelect
              id="needsManualRefund"
              value={displayedFilters.needsManualRefund}
              onChange={(e) => setFilters((p) => ({ ...p, needsManualRefund: e.target.value }))}
            >
              <option value="">Any</option>
              <option value="true">Yes</option>
              <option value="false">No</option>
            </PresentationSelect>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="startDate">Start date</label>
            <DateTimeFilter max={displayedFilters.endDate || undefined} boundary="start" id="startDate" value={displayedFilters.startDate} onChange={(e) => setFilters((p) => ({ ...p, startDate: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="endDate">End date</label>
            <DateTimeFilter min={displayedFilters.startDate || undefined} boundary="end" id="endDate" value={displayedFilters.endDate} onChange={(e) => setFilters((p) => ({ ...p, endDate: e.target.value }))} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.5rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="page">Page</label>
              <input id="page" type="number" min={0} value={page} onChange={(e) => setPage(Number(e.target.value))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="size">Size</label>
              <input id="size" type="number" min={1} value={size} onChange={(e) => setSize(Number(e.target.value))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label>Navigate</label>
              <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                <button type="button" className="btn-neutral" disabled={loading || !canGoPrevious} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                  ←
                </button>
                <button type="button" className="btn-neutral" disabled={loading || !canGoNext} onClick={() => setPage((p) => p + 1)}>
                  →
                </button>
                <span style={{ color: 'var(--muted)', fontSize: '13px' }}>Page {page + 1}</span>
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" onClick={applyFilters} disabled={loading} className="btn-primary">
            {loading ? 'Applying…' : 'Apply filters'}
          </button>
          <button type="button" onClick={resetFilters} disabled={loading} className="btn-neutral">
            Reset
          </button>
          {hasQueryFilters && (
            <button type="button" onClick={clearQueryFilters} disabled={loading} className="btn-neutral">
              Clear query filters
            </button>
          )}
          <span style={{ color: 'var(--muted)', fontSize: '13px' }}>Set filters then apply to query.</span>
        </div>
          </>
        )}

        {activeFilterChips.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            {activeFilterChips.map((chip) => (
              <FilterChip
                key={chip.key}
                label={chip.label}
                onClear={() => {
                  const next = { ...appliedFilters, [chip.key]: '' };
                  setAppliedFilters(next);
                  setFilters((p) => ({ ...p, [chip.key]: '' }));
                }}
              />
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>
          {error}
        </div>
      )}
      {info && (
        <div className="card" style={{ color: '#15803d', fontWeight: 700 }}>
          {info}
        </div>
      )}

      <DataTable
        columns={columns}
        rows={rows}
        emptyLabel="No transactions found"
        showAccountQuickNav={false}
        page={page}
        pageSize={size}
        totalPages={pageMeta.totalPages}
        totalElements={pageMeta.totalElements}
        onPageChange={setPage}
        canPrev={canGoPrevious}
        canNext={canGoNext}
      />

      {showDetail && (enableRegulatorMode === false || isReviewTransactionRow(selected)) && (
        <Modal title={`Transaction ${selected?.reference || selected?.id}`} onClose={() => setShowDetail(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {detailLoading ? (
              <div style={{ color: 'var(--muted)', fontSize: '13px' }}>Refreshing transaction details…</div>
            ) : null}
            {canInspectPayoutRetry && manualRetryCandidate(selected) ? <div className="card" style={{ display: 'grid', gap: '.6rem' }}>
              <strong>Payout retry and provider selection</strong>
              {manualRetrySupported ? <><span>Review this payout, then choose the original provider or an eligible alternate before approving one attempt.</span><div><Link className="btn-primary" href={manualRetryHref(selected)}>Retry payout</Link></div></> : <><span>Manual retry support has not been confirmed for this backend.</span><Link href="/dashboard/payout-failover?tab=operations">Check retry availability</Link></>}
            </div> : null}
            <ResellerTransactionPanel key={selected?.id} transaction={selected} />
            <OsmoseTransactionPanel transaction={selected} onTransaction={resource => setSelected(previous => String(previous?.transactionId || previous?.id) === String(resource.transactionId || resource.id) ? { ...previous, ...resource } : previous)} />
            <RegidesoPaymentCheck transaction={selected} onTransaction={resource => {
              setSelected(previous => String(previous?.transactionId || previous?.id) === String(resource.transactionId || resource.id) ? { ...previous, ...resource } : previous);
              if (resource.status !== selected?.status) { void fetchRows(); void loadReceipt(resource.transactionId || resource.id); }
              if (showInvestigation) void loadInvestigationTimeline(resource);
            }} />
            <CardFundingCheck transaction={selected} receipt={receipt || selected?.receipt} onTransaction={refreshFundingTransaction} onInvestigated={() => refreshFundingInvestigation(selected?.transactionId || selected?.id)} />
            <WithdrawalDispatchCheck transaction={selected} onChanged={async () => {
              const id = selected?.transactionId || selected?.id, resource = await api.transactions.get(id);
              if (String(resource?.transactionId || resource?.id) !== String(id) || resource.action !== 'WITHDRAW_FROM_CARD') throw new Error(feeText('reportWrongTransaction'));
              setSelected(previous => String(previous?.transactionId || previous?.id) === String(id) ? resource : previous);
              if (showInvestigation) await loadInvestigationTimeline(resource);
            }} />
            <NonRegulatorContent><CardPaymentDetails transaction={selected} payload={receiptPayloadData} /></NonRegulatorContent>
            <NonRegulatorContent><CardFeeRecovery transaction={selected} /></NonRegulatorContent>
            <NonRegulatorContent><TransactionFees transaction={selected} payload={receiptPayloadData} /></NonRegulatorContent>
            <DetailGrid
              rows={[
                { label: 'Transaction ID', value: selected?.transactionId || selected?.id },
                { label: 'Created', value: formatDateTime(selected?.createdAt) },
                { label: 'Reference', value: <CopyableValue value={selected?.reference} label="Reference" onCopy={copyToClipboard} /> },
                { label: 'External ref', value: <CopyableValue value={selected?.externalReference} label="External ref" onCopy={copyToClipboard} /> },
                { label: 'Bank ref', value: <CopyableValue value={bankRefValue} label="Bank ref" onCopy={copyToClipboard} /> },
                { label: 'Operator ref', value: <CopyableValue value={selected?.operatorReference} label="Operator ref" onCopy={copyToClipboard} /> },
                { label: 'Internal ref', value: <CopyableValue value={selected?.internalReference} label="Internal ref" onCopy={copyToClipboard} /> },
                { label: 'Device ID', value: selected?.deviceId || '—' },
                { label: 'Service', value: formatEnumLabel(selected?.service, serviceLabels) },
                { label: 'Action', value: formatEnumLabel(selected?.action, actionLabels) },
                { label: 'Effect', value: selected?.balanceEffect },
                { label: 'Status', value: selected?.status },
                { label: 'Updated at', value: formatDateTime(selected?.updatedAt) },
                { label: selected?.action === 'CARD_SERVICE_FEE' ? 'Fee amount' : 'Amount', value: formatLocalAndUsd(feeAmountFields(selected), 'amount', 'currency', 'usdAmount') },
                { label: 'USD FX rate', value: selected?.usdFxRate ?? '—' },
                ...(isSelectedLoanTransaction
                  ? [
                      ...(Number(selected?.expectedInterestAmount ?? 0) > 0
                        ? [
                            {
                              label: 'Expected interest',
                              value: formatMoneyWithCurrency(selected.expectedInterestAmount, selected?.currency)
                            }
                          ]
                        : [])
                    ]
                  : []),
                { label: 'Account ref', value: <CopyableValue value={selected?.accountReference} label="Account ref" onCopy={copyToClipboard} /> },
                { label: 'Account balance', value: accountLoading ? 'Loading…' : accountSummary?.balance ?? '—' },
                { label: 'Gross amount', value: formatLocalAndUsd(selected, 'grossAmount', 'currency', 'usdGrossAmount') },
                { label: 'External fee', value: formatLocalAndUsd(selected, 'externalFeeAmount', 'currency', 'usdExternalFeeAmount') },
                { label: selectedRevenueBreakdown.cardFee ? feeText('quotedInternalFee') : 'Internal fee', value: formatLocalAndUsd(selected, 'internalFeeAmount', 'currency', 'usdInternalFeeAmount') },
                { label: 'Other fees', value: formatMoneyWithCurrency(selected?.otherFeesAmount, selected?.currency) },
                { label: 'Tax fee', value: formatMoneyWithCurrency(selected?.taxFeeAmount, selected?.currency) },
                { label: 'All fees', value: formatLocalAndUsd(selected, 'allFees', 'currency', 'usdAllFees') },
                { label: selectedRevenueBreakdown.cardFee ? feeText('quotedCommission') : 'Commission amount', value: formatLocalAndUsd(selected, 'commissionAmount', 'currency', 'usdCommissionAmount') },
                { label: 'FX margin', value: formatFxMargin(selected) },
                { label: 'Loan interest revenue', value: formatLocalAndUsd(selected, 'loanInterestRevenueAmount', 'loanInterestRevenueCurrency', 'usdLoanInterestRevenueAmount') },
                { label: 'Loan interest revenue source', value: selected?.loanInterestRevenueSource || '—' },
                { label: 'Provider amount', value: formatMoneyWithCurrency(selected?.providerAmount, selected?.providerCurrency) },
                { label: 'Source amount', value: formatMoneyWithCurrency(selected?.sourceAmount, selected?.sourceCurrency) },
                { label: 'Settlement amount', value: formatSettlementLocalAndUsd(selected, 'settlementAmount', 'currency', 'usdSettlementAmount') },
                { label: 'Settlement fees', value: formatSettlementLocalAndUsd(selected, 'settlementAllFees', 'currency', 'usdSettlementAllFees') },
                { label: 'Settlement net', value: formatSettlementLocalAndUsd(selected, 'settlementNet', 'currency', 'usdSettlementNet') },
                { label: 'Request amount', value: formatMoneyWithCurrency(selected?.requestAmount, selected?.requestCurrency) },
                { label: 'Billing amount', value: formatMoneyWithCurrency(selected?.billingAmount, selected?.billingCurrency) },
                { label: 'Billing FX rate', value: selected?.billingFxRate ?? '—' },
                { label: 'Customer', value: selected?.customer || '—' },
                { label: 'Username', value: selected?.username || '—' },
                { label: 'Customer email', value: <CopyableValue value={selected?.customerEmail} label="Customer email" onCopy={copyToClipboard} /> },
                { label: 'Customer phone', value: selected?.customerPhone || '—' },
                { label: 'Recipient', value: <CopyableValue value={selected?.recipient} label="Recipient" onCopy={copyToClipboard} /> },
                ...(fundFinalDestinationValue
                  ? [{ label: 'Fund final destination', value: <CopyableValue value={fundFinalDestinationValue} label="Fund final destination" onCopy={copyToClipboard} /> }]
                  : []),
                ...(normalizedSelectedAction === 'SEND_CRYPTO'
                  ? [
                      {
                        label: 'Crypto destination address',
                        value: <NonRegulatorContent><CopyableValue value={sendCryptoAddressValue} label="Crypto destination address" onCopy={copyToClipboard} /></NonRegulatorContent>
                      },
                      {
                        label: 'Crypto amount',
                        value: (
                          <NonRegulatorContent><CopyableValue
                            value={cryptoOperationDetails?.cryptoAmount !== null && cryptoOperationDetails?.cryptoAmount !== undefined ? formatCryptoAmount(cryptoOperationDetails?.cryptoAmount) : ''}
                            label="Crypto amount"
                            onCopy={copyToClipboard}
                          /></NonRegulatorContent>
                        )
                      },
                      { label: 'Crypto asset', value: cryptoOperationDetails?.cryptoCurrency || '—' },
                      { label: 'Crypto network', value: cryptoOperationDetails?.network || '—' },
                      {
                        label: 'Crypto tx hash',
                        value: <NonRegulatorContent><CopyableValue value={cryptoOperationDetails?.trxHash} label="Crypto tx hash" onCopy={copyToClipboard} /></NonRegulatorContent>
                      }
                    ]
                  : []),
                { label: 'Payment method', value: transactionPaymentMethodLabel(selected) },
                ...(selected?.paymentMethodType ? [{ label: 'Payment method type', value: selected?.paymentMethodType }] : []),
                { label: 'Payment provider', value: selected?.paymentProviderName || selected?.paymentProviderId },
                ...(hasCardMetadata(selected)
                  ? [
                      { label: 'Card ID', value: selected?.cardId ?? selected?.card?.id ?? '—' },
                      { label: 'Card provider', value: cardProviderLabel(selected) },
                      { label: 'Card provider ID', value: selected?.cardProviderId ?? selected?.providerId ?? selected?.cardProvider?.id ?? '—' }
                    ]
                  : []),
                { label: 'Refunded', value: selected?.refunded || selected?.refundedAt ? 'Yes' : 'No' },
                { label: 'Refunded at', value: formatDateTime(selected?.refundedAt) },
                { label: 'Latest admin note', value: latestAdminMessage || '—' },
                { label: 'Needs manual refund', value: selected?.needsManualRefund ? 'Yes' : 'No' },
                { label: 'Refund ref', value: selected?.refundReference || '—' },
                { label: 'Refund txn ID', value: selected?.refundTransactionId || '—' },
                ...(noteFromSender ? [{ label: 'Note from sender', value: noteFromSender }] : []),
                ...(showErrorMessage ? [{ label: 'Error message', value: selected?.errorMessage || '—' }] : [])
              ]}
            />

            {groupSavingsReporting && (
              <div className="card" style={{ padding: '1rem', display: 'grid', gap: '0.75rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <div style={{ fontWeight: 800 }}>{groupSavingsReporting.title}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                    {groupSavingsReporting.description}
                  </div>
                </div>
                <DetailGrid rows={groupSavingsReporting.rows} />
              </div>
            )}

            {commerceCheckoutReporting && (
              <div className="card" style={{ padding: '1rem', display: 'grid', gap: '0.75rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <div style={{ fontWeight: 800 }}>{commerceCheckoutReporting.title}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                    {commerceCheckoutReporting.description}
                  </div>
                </div>
                <DetailGrid rows={commerceCheckoutReporting.rows} />
              </div>
            )}

            <CommerceContextPanel commerce={selected?.commerce} formatDate={formatDateTime} formatMoney={formatMoneyWithCurrency} />

            <div className="card" style={{ padding: '1rem', display: 'grid', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                <div style={{ fontWeight: 800 }}>Revenue</div>
                <NonRegulatorContent><div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                  {selectedRevenueBreakdown.cardPurchase ? feeText('cardPurchaseRevenueHelp')
                    : selectedRevenueBreakdown.cardFee ? feeText('cardFeeRevenueBreakdownHelp') : 'Uses top-level USD fields only: usdInternalFeeAmount + usdCommissionAmount + usdFxMarginAmount + usdLoanInterestRevenueAmount. The dashboard does not calculate loan interest locally.'}
                </div></NonRegulatorContent>
              </div>
              <DetailGrid
                rows={[
                  { label: selectedRevenueBreakdown.cardPurchase ? feeText('cardPurchaseFeeRevenue') : selected?.action === 'CARD_SERVICE_FEE' ? feeText('recognizedCardFeeRevenue') : selected?.action === 'CARD_FEE_RECOVERY' ? feeText('collectionProcessingRevenue') : 'Internal fee revenue', value: formatRevenueUsd(selectedRevenueBreakdown.internalFeeRevenueUsd) },
                  { label: selected?.action === 'CARD_FEE_RECOVERY' ? feeText('recognizedCardFeeRevenue') : 'Commission revenue', value: formatRevenueUsd(selectedRevenueBreakdown.commissionRevenueUsd) },
                  { label: 'FX margin revenue', value: formatRevenueUsd(selectedRevenueBreakdown.fxRevenueUsd) },
                  { label: 'Loan interest revenue', value: formatRevenueUsd(selectedRevenueBreakdown.loanInterestRevenueUsd) },
                  { label: 'Total revenue', value: formatRevenueUsd(selectedRevenueBreakdown.totalRevenueUsd) }
                ]}
              />
              {selectedShowsFxMargin ? (
                <div style={{ display: 'grid', gap: '0.5rem' }}>
                  <div style={{ fontWeight: 800 }}>FX details</div>
                  {selectedFxMarginLegs.length > 0 ? (
                    <>
                      <DetailGrid
                        rows={[
                          {
                            label: 'Consolidated FX revenue',
                            value: formatMoneyWithCurrency(
                              selectedFxMarginBreakdown?.consolidatedAmount ?? selectedFxMarginBreakdown?.consolidatedUsdMarginAmount,
                              selectedFxMarginBreakdown?.consolidatedCurrency || 'USD'
                            )
                          },
                          { label: 'Consolidated USD revenue', value: formatUsdAmount(selectedFxMarginBreakdown?.consolidatedUsdMarginAmount) },
                          { label: 'Breakdown source', value: selectedFxMarginBreakdown?.source || '—' }
                        ]}
                      />
                      <div style={{ overflowX: 'auto' }}>
                        <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '980px' }}>
                          <thead>
                            <tr style={{ color: 'var(--muted)', fontSize: '12px', textAlign: 'left' }}>
                              {['Leg', 'Flow', 'Provider', 'Source', 'Target', 'Raw rate', 'Applied rate', 'Margin', 'USD margin'].map((heading) => (
                                <RegulatorField field={heading} key={heading}><th key={heading} style={{ padding: '0.45rem', borderBottom: '1px solid var(--border)' }}>{heading}</th></RegulatorField>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {selectedFxMarginLegs.map((leg, index) => (
                              <RegulatorRecord record={leg} key={`${leg?.leg || 'leg'}-${index}`}><tr key={`${leg?.leg || 'leg'}-${index}`} style={{ borderBottom: '1px solid var(--border)' }}>
                                <td style={{ padding: '0.45rem', fontWeight: 700 }}>{formatEnumLabel(leg?.leg)}</td>
                                <td style={{ padding: '0.45rem' }}>{formatEnumLabel(leg?.flow)}</td>
                                <td style={{ padding: '0.45rem' }}>{formatEnumLabel(leg?.provider)}</td>
                                <td style={{ padding: '0.45rem' }}>{formatMoneyWithCurrency(leg?.sourceAmount, leg?.sourceCurrency)}</td>
                                <td style={{ padding: '0.45rem' }}>{formatMoneyWithCurrency(leg?.targetAmount, leg?.targetCurrency)}</td>
                                <td style={{ padding: '0.45rem' }}>{leg?.rawRate ?? '—'}</td>
                                <td style={{ padding: '0.45rem' }}>{leg?.effectiveRate ?? '—'}</td>
                                <td style={{ padding: '0.45rem' }}>{formatMoneyWithCurrency(leg?.marginAmount, leg?.marginCurrency)}</td>
                                <td style={{ padding: '0.45rem', fontWeight: 800 }}>{formatUsdAmount(leg?.usdMarginAmount)}</td>
                              </tr></RegulatorRecord>
                            ))}
                          </tbody>
                        </ResponsiveTable>
                      </div>
                    </>
                  ) : (
                    <DetailGrid
                      rows={[
                        { label: 'Flow', value: formatEnumLabel(selected?.fxMarginFlow) },
                        { label: 'Provider', value: formatEnumLabel(selected?.fxMarginProvider) },
                        { label: 'Raw rate', value: selected?.fxRawRate ?? '—' },
                        { label: 'Applied rate', value: selected?.fxEffectiveRate ?? '—' },
                        { label: 'Margin', value: formatFxMargin(selected) }
                      ]}
                    />
                  )}
                </div>
              ) : selectedShowsFxSourceLegNote ? (
                <div style={{ padding: '0.75rem', border: '1px solid var(--border)', borderRadius: '10px', color: 'var(--muted)', fontSize: '13px' }}>
                  FX revenue is recorded on the source debit transaction.
                </div>
              ) : null}
            </div>

            {hasLoanEligibilitySnapshot && (
              <NonRegulatorContent><div className="card" style={{ padding: '1rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <div style={{ fontWeight: 800 }}>Loan eligibility snapshot</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                    Shows the original earned contribution for this transaction and the current net effect after any later reversal or refund.
                  </div>
                </div>

                <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.6rem' }}>
                  <DetailGrid
                    rows={[
                      { label: 'Recorded', value: selected?.loanEligibilityRecorded === true ? 'Yes' : selected?.loanEligibilityRecorded === false ? 'No' : '—' },
                      {
                        label: 'Source revenue',
                        value: formatMoneyWithCurrency(
                          selected?.loanEligibilitySourceRevenueAmount ?? selected?.sourceRevenueAmount,
                          selected?.loanEligibilitySourceRevenueCurrency ?? selected?.sourceRevenueCurrency
                        )
                      },
                      {
                        label: 'Revenue amount',
                        value: formatMoneyWithCurrency(
                          selected?.loanEligibilityRevenueAmount ?? selected?.revenueAmount,
                          selected?.loanEligibilityRevenueCurrency ?? selected?.revenueCurrency ?? 'USD'
                        )
                      },
                      {
                        label: 'Eligibility % of revenue',
                        value:
                          selected?.loanEligibilityPercentOfRevenue === null || selected?.loanEligibilityPercentOfRevenue === undefined
                            ? '—'
                            : `${formatMoneyAmount(selected?.loanEligibilityPercentOfRevenue)}%`
                      },
                      { label: 'Eligibility amount', value: formatMoneyWithCurrency(selected?.loanEligibilityAmount, selected?.loanEligibilityCurrency || 'USD') },
                      { label: 'Reversal amount', value: formatMoneyWithCurrency(selected?.loanEligibilityReversalAmount, selected?.loanEligibilityCurrency || 'USD') },
                      { label: 'Net amount', value: formatMoneyWithCurrency(selected?.loanEligibilityNetAmount, selected?.loanEligibilityCurrency || 'USD') },
                      { label: 'Rule source', value: selected?.loanEligibilityRuleSource || '—' },
                      { label: 'Rule config ID', value: selected?.loanEligibilityRuleConfigId ?? '—' },
                      {
                        label: 'Untrusted borrower at calculation',
                        value:
                          selected?.loanEligibilityUntrustedBorrowerAtCalculation === true
                            ? 'Yes'
                            : selected?.loanEligibilityUntrustedBorrowerAtCalculation === false
                              ? 'No'
                              : '—'
                      },
                      { label: 'Calculated at', value: formatDateTime(selected?.loanEligibilityCalculatedAt) },
                      { label: 'Reversed at', value: formatDateTime(selected?.loanEligibilityReversedAt) }
                    ]}
                  />
                </div>
              </div></NonRegulatorContent>
            )}

            {normalizeEnumKey(selected?.action) === 'WITHDRAW_FROM_WALLET' && (
              <div className="card" style={{ padding: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                    <div style={{ fontWeight: 800 }}>Bank payout completion</div>
                    <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                      Mark FUNDED Equity DRC bank payouts as completed after manual transfer.
                    </div>
                  </div>
                  {!isSelectedCompleted && (
                    <button
                      type="button"
                      className="btn-success btn-sm"
                      onClick={() => {
                        setBankPayoutError(null);
                        setShowBankPayoutComplete(true);
                      }}
                      disabled={!bankPayoutMeta.eligible}
                    >
                      Complete payout
                    </button>
                  )}
                </div>
                <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.6rem' }}>
                  <DetailGrid
                    rows={[
                      { label: 'Status', value: selected?.status || '—' },
                      { label: 'Action', value: formatEnumLabel(selected?.action, actionLabels) },
                      { label: 'Method name', value: transactionPaymentMethodLabel(selected) },
                      { label: 'Method type', value: selected?.paymentMethodType || '—' }
                    ]}
                  />
                  {!bankPayoutMeta.eligible && (
                    <NonRegulatorContent><div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                      Requires status FUNDED, action WITHDRAW_FROM_WALLET, and payment method EQUITY_DRC (BANK).
                    </div></NonRegulatorContent>
                  )}
                </div>
              </div>
            )}

            {isForceResumeCardOrderCandidate && (
              <div className="card" style={{ padding: '1rem', borderColor: '#f59e0b', background: '#fffbeb' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                    <div style={{ fontWeight: 800 }}>Verified card order retry</div>
                    <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                      Resume a stuck verified BUY_CARD transaction and trigger provider card ordering.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-danger btn-sm"
                    onClick={handleForceResumeVerifiedCardOrder}
                    disabled={forceCardOrderLoading || cardHolderVerification.loading || !canForceResumeVerifiedCardOrder}
                  >
                    {forceCardOrderLoading ? 'Retrying…' : cardHolderVerification.loading ? 'Checking profile…' : 'Force card order retry'}
                  </button>
                </div>

                <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.6rem' }}>
                  <DetailGrid
                    rows={[
                      { label: 'Current status', value: selected?.status || '—' },
                      { label: 'Action', value: formatEnumLabel(selected?.action, actionLabels) },
                      { label: 'Provider', value: selected?.cardProviderName || selected?.cardProviderId || '—' },
                      {
                        label: 'Provider profile verified',
                        value: cardHolderVerification.loading ? 'Checking…' : cardHolderVerification.verified ? 'Yes' : 'No'
                      },
                      {
                        label: 'Matched profile',
                        value: cardHolderVerification.profile
                          ? `${cardHolderProviderProfileName(cardHolderVerification.profile) || cardHolderVerification.profile.cardProviderId || 'Provider'} • ${cardHolderVerification.profile.status || '—'}`
                          : '—'
                      }
                    ]}
                  />
                  {cardHolderVerification.error && (
                    <div style={{ color: '#b45309', fontWeight: 700 }}>{cardHolderVerification.error}</div>
                  )}
                  {cardHolderVerification.checked && !cardHolderVerification.loading && !cardHolderVerification.verified && !cardHolderVerification.error && (
                    <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                      No verified provider profile was found for this transaction’s card holder/provider.
                    </div>
                  )}
                  {forceCardOrderError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{forceCardOrderError}</div>}
                  {forceCardOrderResult && (
                    <div style={{ display: 'grid', gap: '0.5rem' }}>
                      <div style={{ color: '#15803d', fontWeight: 700 }}>{forceCardOrderResponseMessage(forceCardOrderResult)}</div>
                      <NonRegulatorContent><pre style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: '12px', color: 'var(--muted)' }}>
                        {formatWebhookPayload(forceCardOrderResult)}
                      </pre></NonRegulatorContent>
                    </div>
                  )}
                </div>
              </div>
            )}

            {canCheckMomoStatus && (
              <div className="card" style={{ padding: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                    <div style={{ fontWeight: 800 }}>MoMo provider status</div>
                    <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                      Ask the mobile-money provider for the latest payment status when the webhook is delayed.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={handleCheckMomoStatus}
                    disabled={momoStatusLoading}
                  >
                    {momoStatusLoading ? 'Checking…' : 'Check MoMo Status'}
                  </button>
                </div>

                <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.6rem' }}>
                  <DetailGrid
                    rows={[
                      { label: 'Current status', value: selected?.status || '—' },
                      { label: 'Method', value: transactionPaymentMethodLabel(selected) },
                      { label: 'Provider', value: selected?.paymentProviderName || selected?.paymentProviderId || '—' },
                      { label: 'External ref', value: <CopyableValue value={selected?.externalReference} label="External ref" onCopy={copyToClipboard} /> }
                    ]}
                  />
                  {momoStatusError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{momoStatusError}</div>}
                  {momoStatusResult && (
                    <div style={{ display: 'grid', gap: '0.5rem' }}>
                      <div style={{ color: momoStatusResult.fulfillmentTriggered === true ? '#15803d' : 'var(--muted)', fontWeight: 700 }}>
                        {momoStatusResult.fulfillmentTriggered === true
                          ? 'Provider confirmed payment. Fulfillment has been triggered.'
                          : `Provider status: ${providerStatusValue(momoStatusResult)}.`}
                      </div>
                      <NonRegulatorContent><pre style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: '12px', color: 'var(--muted)' }}>
                        {formatWebhookPayload(momoStatusResult)}
                      </pre></NonRegulatorContent>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="card" style={{ padding: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <div style={{ fontWeight: 800 }}>Manual reconciliation</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                    Available for all non-terminal statuses. Not available for COMPLETED, FAILED, or CANCELED transactions.
                  </div>
                </div>
                {(canCompleteOrFailSelected || canCancelSelected) && (
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {canCompleteOrFailSelected && (
                      <>
                        <button
                          type="button"
                          className="btn-success btn-sm"
                          onClick={() => openManualReconciliationConfirm('complete')}
                          disabled={manualReconciliationSubmitLoading}
                        >
                          Mark as Completed
                        </button>
                        <button
                          type="button"
                          className="btn-danger btn-sm"
                          onClick={() => openManualReconciliationConfirm('fail')}
                          disabled={manualReconciliationSubmitLoading}
                        >
                          Mark as Failed
                        </button>
                      </>
                    )}
                    {canCancelSelected && (
                      <button
                        type="button"
                        className="btn-neutral btn-sm"
                        onClick={() => openManualReconciliationConfirm('cancel')}
                        disabled={manualReconciliationSubmitLoading}
                      >
                        Cancel Transaction
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.6rem' }}>
                <DetailGrid
                  rows={[
                    { label: 'Current status', value: selected?.status || '—' },
                    { label: 'Updated at', value: formatDateTime(selected?.updatedAt) },
                    { label: 'Refunded at', value: formatDateTime(selected?.refundedAt) },
                    { label: 'Latest admin note', value: latestAdminMessage || '—' }
                  ]}
                />
              </div>
            </div>

            {normalizedSelectedAction === 'SEND_CRYPTO' && (
              <div className="card" style={{ padding: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                    <div style={{ fontWeight: 800 }}>On-chain hash</div>
                    <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                      Publish the blockchain hash before manual completion so the user can be notified immediately.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-neutral btn-sm"
                    onClick={openPublishHashConfirm}
                    disabled={!canPublishSendCryptoHash || publishHashLoading}
                  >
                    {sendCryptoPublishedHash ? 'Update hash' : 'Publish hash'}
                  </button>
                </div>

                <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.6rem' }}>
                  <DetailGrid
                    rows={[
                      { label: 'Published hash', value: sendCryptoPublishedHash || '—' },
                      { label: 'Explorer URL', value: sendCryptoExplorerUrl || '—' }
                    ]}
                  />
                  {!canPublishSendCryptoHash && (
                    <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                      Hash publishing is available only before the transaction reaches a terminal status.
                    </div>
                  )}
                  {publishHashError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{publishHashError}</div>}
                </div>
              </div>
            )}

            <div className="card" style={{ padding: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <div style={{ fontWeight: 800 }}>Refund lookup</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>Verify whether a refund transaction exists.</div>
                </div>
              </div>

              <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.75rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem', alignItems: 'end' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <label htmlFor="refundLookupInternal">Internal reference</label>
                    <input
                      id="refundLookupInternal"
                      value={refundLookupInternalRef}
                      onChange={(e) => setRefundLookupInternalRef(e.target.value)}
                      placeholder="TX915714962162"
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button type="button" className="btn-neutral btn-sm" onClick={lookupRefundByInternalReference} disabled={refundLookupLoading === 'internal'}>
                      {refundLookupLoading === 'internal' ? 'Looking up...' : 'Lookup by reference'}
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem', alignItems: 'end' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <label htmlFor="refundLookupTransaction">Transaction id</label>
                    <input
                      id="refundLookupTransaction"
                      value={refundLookupTransactionId}
                      onChange={(e) => setRefundLookupTransactionId(e.target.value)}
                      placeholder="12345"
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button type="button" className="btn-neutral btn-sm" onClick={lookupRefundByTransactionId} disabled={refundLookupLoading === 'transaction'}>
                      {refundLookupLoading === 'transaction' ? 'Looking up...' : 'Lookup by transaction'}
                    </button>
                  </div>
                </div>

                {refundLookupError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{refundLookupError}</div>}
                {!refundLookupError && refundLookupResult && (
                  <DetailGrid
                    rows={[
                      { label: 'Refund exists', value: refundLookupResult.refundExists ? 'Yes' : 'No' },
                      { label: 'Internal ref', value: refundLookupResult.internalReference || '-' },
                      { label: 'Original txn ID', value: refundLookupResult.originalTransactionId || '-' },
                      { label: 'Refund txn ID', value: refundLookupResult.refundTransactionId || '-' },
                      { label: 'Refund ref', value: refundLookupResult.refundReference || '-' },
                      { label: 'Refunded at', value: formatDateTime(refundLookupResult.refundedAt) }
                    ]}
                  />
                )}
              </div>
            </div>

            <div className="card" style={{ padding: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <div style={{ fontWeight: 800 }}>Webhook events</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                    {webhookEvents.length > 0 ? `${webhookEvents.length} event${webhookEvents.length === 1 ? '' : 's'} linked.` : 'No webhook events linked.'}
                  </div>
                </div>
              </div>

              {webhookEvents.length > 0 && (
                <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.75rem' }}>
                  {webhookEvents.map((event) => (
                    <div key={event.id ?? `${event.provider}-${event.createdAt}`} style={{ border: '1px solid var(--border)', borderRadius: '10px', padding: '0.75rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <div style={{ fontWeight: 700 }}>Event {event.id ?? '—'}</div>
                        <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{formatDateTime(event.createdAt)}</div>
                      </div>
                      <div style={{ marginTop: '0.6rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.6rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                          <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Provider</div>
                          <div style={{ fontWeight: 700 }}>{event.provider ?? '—'}</div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                          <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Event type</div>
                          <div style={{ fontWeight: 700 }}>{event.eventType ?? '—'}</div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                          <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Transaction ID</div>
                          <div style={{ fontWeight: 700 }}>{event.transactionId ?? '—'}</div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                          <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Retries</div>
                          <div style={{ fontWeight: 700 }}>{event.retries ?? 0}</div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                          <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Processed at</div>
                          <div style={{ fontWeight: 700 }}>{formatDateTime(event.processedAt)}</div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                          <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Last error</div>
                          <div style={{ fontWeight: 700, color: event.lastError ? '#b91c1c' : 'inherit' }}>{event.lastError || '—'}</div>
                        </div>
                      </div>
                      <details style={{ marginTop: '0.6rem' }}>
                        <summary style={{ cursor: 'pointer', color: 'var(--primary)', fontWeight: 600 }}>Payload</summary>
                        <NonRegulatorContent><pre
                          style={{
                            marginTop: '0.5rem',
                            background: 'var(--surface)',
                            border: '1px solid var(--border)',
                            borderRadius: '8px',
                            padding: '0.75rem',
                            fontSize: '12px',
                            overflowX: 'auto'
                          }}
                        >
                          {formatWebhookPayload(event.payload) || 'No payload.'}
                        </pre></NonRegulatorContent>
                      </details>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card" style={{ padding: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <div style={{ fontWeight: 800 }}>Receipt</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>View or edit transaction receipt details.</div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button type="button" className="btn-neutral btn-sm" onClick={() => loadReceipt(selected?.transactionId || selected?.id)} disabled={receiptLoading}>
                    {receiptLoading ? 'Loading…' : 'Reload'}
                  </button>
                  <button type="button" className="btn-primary btn-sm" onClick={openReceiptForm} disabled={receiptLoading}>
                    {receipt ? 'Edit receipt' : 'Add receipt'}
                  </button>
                  {receipt && (
                    <button type="button" className="btn-danger btn-sm" onClick={() => setShowReceiptDelete(true)} disabled={receiptDeleteLoading}>
                      Delete
                    </button>
                  )}
                </div>
              </div>

              <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.6rem' }}>
                {receiptError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{receiptError}</div>}
                {receiptLoading && <div style={{ color: 'var(--muted)' }}>Loading receipt…</div>}
                {!receiptLoading && !receipt && <div style={{ color: 'var(--muted)' }}>No receipt on file.</div>}
                {!receiptLoading && receipt && (
                  <>
                    <DetailGrid
                      rows={[
                        { label: 'Type', value: receipt.type || '—' },
                        { label: 'Status', value: receipt.status || '—' },
                        { label: 'Message', value: receipt.humanMessage || '—' },
                        { label: 'Updated', value: formatDateTime(receipt.updatedAt) }
                      ]}
                    />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <div style={{ fontWeight: 700 }}>Payload</div>
                      {receipt.payload ? (
                        <NonRegulatorContent><pre
                          style={{
                            background: '#f8fafc',
                            border: '1px solid var(--border)',
                            borderRadius: '8px',
                            padding: '0.75rem',
                            fontSize: '12px',
                            overflowX: 'auto'
                          }}
                        >
                          {JSON.stringify(receipt.payload, null, 2)}
                        </pre></NonRegulatorContent>
                      ) : (
                        <div style={{ color: 'var(--muted)' }}>No payload</div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="card" style={{ padding: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <div style={{ fontWeight: 800 }}>Receipt backfill audit</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                    Receipt backfill activity for this transaction.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-neutral btn-sm"
                  onClick={() => loadReceiptAuditLogs(selected?.transactionId || selected?.id)}
                  disabled={auditLoading}
                >
                  {auditLoading ? 'Loading…' : 'Refresh'}
                </button>
              </div>

              <div style={{ marginTop: '0.75rem' }}>
                {auditError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{auditError}</div>}
                <div style={{ overflowX: 'auto' }}>
                  <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        {['Time', 'Action', 'Admin', 'Target'].map((label) => (
                          <RegulatorField field={label} key={label}><th key={label} style={{ textAlign: 'left', padding: '0.5rem', borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                            {label}
                          </th></RegulatorField>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(!auditLogs || auditLogs.length === 0) && (
                        <tr>
                          <td colSpan={4} style={{ padding: '0.75rem', color: 'var(--muted)' }}>
                            {auditLoading ? 'Loading…' : 'No audit logs found.'}
                          </td>
                        </tr>
                      )}
                      {auditLogs.map((row, idx) => {
                        const targetType = row.targetType || row.target_type;
                        const targetId = row.targetId || row.target_id;
                        return (
                          <RegulatorRecord record={row} key={row.id || idx}><tr key={row.id || idx} style={{ borderTop: '1px solid var(--border)' }}>
                            <td style={{ padding: '0.5rem' }}>{formatDateTime(row.createdAt || row.timestamp || row.time || row.loggedAt || row.updatedAt)}</td>
                            <td style={{ padding: '0.5rem', fontWeight: 600 }}>{row.action || '—'}</td>
                            <td style={{ padding: '0.5rem' }}>
                              {row.adminEmail ? (
                                <CopyableValue value={row.adminEmail} label="Admin email" onCopy={copyToClipboard} />
                              ) : (
                                row.adminName || row.adminId || row.actor || '—'
                              )}
                            </td>
                            <td style={{ padding: '0.5rem' }}>
                              {targetType || targetId ? `${targetType || 'target'} ${targetId ?? ''}`.trim() : '—'}
                            </td>
                          </tr></RegulatorRecord>
                        );
                      })}
                    </tbody>
                  </ResponsiveTable>
                </div>
              </div>
            </div>

            {String(selected?.service || '').toUpperCase() === 'BILL_PAYMENTS' && (
              <div className="card" style={{ padding: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                    <div style={{ fontWeight: 800 }}>Bill status refetch audit</div>
                    <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                      Refetch activity for this bill payment transaction.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-neutral btn-sm"
                    onClick={() => loadBillStatusAuditLogs(selected?.transactionId || selected?.id)}
                    disabled={billStatusAuditLoading}
                  >
                    {billStatusAuditLoading ? 'Loading…' : 'Refresh'}
                  </button>
                </div>

                <div style={{ marginTop: '0.75rem' }}>
                  {billStatusAuditError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{billStatusAuditError}</div>}
                  <div style={{ overflowX: 'auto' }}>
                    <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr>
                          {['Time', 'Action', 'Admin', 'Target'].map((label) => (
                            <RegulatorField field={label} key={label}><th key={label} style={{ textAlign: 'left', padding: '0.5rem', borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                              {label}
                            </th></RegulatorField>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(!billStatusAuditLogs || billStatusAuditLogs.length === 0) && (
                          <tr>
                            <td colSpan={4} style={{ padding: '0.75rem', color: 'var(--muted)' }}>
                              {billStatusAuditLoading ? 'Loading…' : 'No audit logs found.'}
                            </td>
                          </tr>
                        )}
                        {billStatusAuditLogs.map((row, idx) => {
                          const targetType = row.targetType || row.target_type;
                          const targetId = row.targetId || row.target_id;
                          return (
                            <RegulatorRecord record={row} key={row.id || idx}><tr key={row.id || idx} style={{ borderTop: '1px solid var(--border)' }}>
                              <td style={{ padding: '0.5rem' }}>{formatDateTime(row.createdAt || row.timestamp || row.time || row.loggedAt || row.updatedAt)}</td>
                              <td style={{ padding: '0.5rem', fontWeight: 600 }}>{row.action || '—'}</td>
                              <td style={{ padding: '0.5rem' }}>
                                {row.adminEmail ? (
                                  <CopyableValue value={row.adminEmail} label="Admin email" onCopy={copyToClipboard} />
                                ) : (
                                  row.adminName || row.adminId || row.actor || '—'
                                )}
                              </td>
                              <td style={{ padding: '0.5rem' }}>
                                {targetType || targetId ? `${targetType || 'target'} ${targetId ?? ''}`.trim() : '—'}
                              </td>
                            </tr></RegulatorRecord>
                          );
                        })}
                      </tbody>
                    </ResponsiveTable>
                  </div>
                </div>
              </div>
            )}

            <div className="modal-actions">
              <button type="button" onClick={() => loadInvestigationTimeline(selected)} className="btn-neutral" disabled={investigationLoading}>
                {investigationLoading ? 'Loading timeline…' : 'Investigation'}
              </button>
              <button type="button" onClick={() => loadAccountSummary(selected)} className="btn-neutral hide-on-small" disabled={accountLoading}>
                {accountLoading ? 'Refreshing…' : 'Refresh balance'}
              </button>
              {canRefetchBillStatus && (
                <button type="button" onClick={handleRefetchBillStatus} className="btn-primary hide-on-small" disabled={refetchBillStatusLoading}>
                  {refetchBillStatusLoading ? 'Refetching…' : 'Refetch bill status'}
                </button>
              )}
              {canRetryPostWebhook && (
                <button type="button" onClick={openPostWebhookRetry} className="btn-primary">
                  Retry
                </button>
              )}
              {isSuperAdmin && (
                <button type="button" onClick={openStatusChange} className="btn-neutral">
                  Change status
                </button>
              )}
              {canRefundPawapayDeposit && (
                <button type="button" onClick={openPawapayDepositRefund} className="btn-danger" disabled={pawapayDepositRefundLoading}>
                  Refund via payment provider
                </button>
              )}
              {canRefundSelected && (
                <NonRegulatorContent><button type="button" onClick={() => setShowRefund(true)} className="btn-danger">
                  Refund to wallet
                </button></NonRegulatorContent>
              )}
            </div>
          </div>
        </Modal>
      )}

      {showInvestigation && (
        <Modal
          className="transaction-investigation-modal"
          title={`Investigation ${investigation?.reference || selected?.reference || selected?.transactionId || selected?.id || ''}`}
          onClose={() => (!investigationLoading ? setShowInvestigation(false) : null)}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {investigationLoading && <div style={{ color: 'var(--muted)' }}>Loading transaction investigation timeline…</div>}
            {investigationError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{investigationError}</div>}

            <DetailGrid
              rows={[
                { label: 'Transaction ID', value: investigation?.transactionId ?? selected?.transactionId ?? selected?.id },
                { label: 'Reference', value: <CopyableValue value={investigation?.reference || selected?.reference} label="Timeline reference" onCopy={copyToClipboard} /> },
                { label: 'External ref', value: <CopyableValue value={investigation?.externalReference || selected?.externalReference} label="Timeline external ref" onCopy={copyToClipboard} /> },
                { label: 'Operator ref', value: <CopyableValue value={investigation?.operatorReference || selected?.operatorReference} label="Timeline operator ref" onCopy={copyToClipboard} /> },
                { label: 'Status', value: investigation?.status || selected?.status },
                { label: 'Service', value: formatEnumLabel(investigation?.service || selected?.service, serviceLabels) },
                { label: 'Action', value: formatEnumLabel(investigation?.action || selected?.action, actionLabels) },
                { label: 'Created', value: formatDateTime(investigation?.createdAt || selected?.createdAt) },
                { label: 'Updated', value: formatDateTime(investigation?.updatedAt || selected?.updatedAt) },
                { label: 'External provider', value: investigation?.hasExternalProvider === false ? 'No' : investigation?.hasExternalProvider === true ? 'Yes' : '—' },
                { label: 'Provider events', value: investigation?.providerEventCount ?? (Array.isArray(investigation?.providerEvents) ? investigation.providerEvents.length : '—') },
                { label: 'Webhook events', value: investigation?.webhookEventCount ?? (Array.isArray(investigation?.webhookEvents) ? investigation.webhookEvents.length : '—') }
              ]}
            />

            <CommerceContextPanel commerce={investigation?.transaction?.commerce} formatDate={formatDateTime} formatMoney={formatMoneyWithCurrency} />
            <NonRegulatorContent><OriginalCardTransaction transaction={investigation} /></NonRegulatorContent>

            <div className="card transaction-timeline-panel">
              {investigation?.providerEventCount > 0 && !(Array.isArray(investigation?.timeline) && investigation.timeline.some((event) => normalizeEnumKey(event?.type) === 'PROVIDER_REQUEST')) && (
                <div style={{ marginBottom: '0.85rem', padding: '0.75rem', border: '1px solid #FDE68A', borderRadius: '8px', background: '#FFFBEB', color: '#92400E', fontWeight: 700 }}>
                  Provider trace incomplete. Provider events exist, but this flow has not yet been instrumented for exact provider request/response capture.
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'grid', gap: '0.15rem' }}>
                  <div style={{ fontWeight: 800 }}>Timeline</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                    Normalized transaction journey across transaction, receipt, provider events, and webhooks.
                  </div>
                </div>
                <ProviderBadge tone={{ bg: '#F8FAFC', fg: '#475569', border: '#CBD5E1' }}>
                  {Array.isArray(investigation?.timeline) ? investigation.timeline.length : 0} events
                </ProviderBadge>
              </div>

              {!investigationLoading && (!Array.isArray(investigation?.timeline) || investigation.timeline.length === 0) ? (
                <div style={{ marginTop: '0.75rem', color: 'var(--muted)' }}>No timeline events returned.</div>
              ) : (
                <div style={{ marginTop: '1rem', display: 'grid', gap: 0 }}>
                  {[...(Array.isArray(investigation?.timeline) ? investigation.timeline : [])]
                    .sort((a, b) => {
                      const left = new Date(a?.occurredAt || 0).getTime();
                      const right = new Date(b?.occurredAt || 0).getTime();
                      return (Number.isFinite(left) ? left : 0) - (Number.isFinite(right) ? right : 0);
                    })
                    .map((item, index) => {
                      const tone = investigationEventTone(item);
                      const hasPayload = item?.payload !== null && item?.payload !== undefined;
                      const payloadSections = investigationPayloadSections(item);
                      const hasError = item?.error !== null && item?.error !== undefined;
                      const hasLastError = item?.lastError !== null && item?.lastError !== undefined;
                      const hasAnyError = hasError || hasLastError;
                      const timelineItems = Array.isArray(investigation?.timeline) ? investigation.timeline : [];
                      const isLast = index === timelineItems.length - 1;
                      const isNoExternalProvider =
                        normalizeEnumKey(item?.type) === 'NO_EXTERNAL_PROVIDER' ||
                        normalizeEnumKey(item?.providerName) === 'NO_EXTERNAL_PROVIDER' ||
                        normalizeEnumKey(item?.title) === 'NO_EXTERNAL_PROVIDER';
                      if (isNoExternalProvider) {
                        return (
                          <div
                            key={`${item?.sourceType || 'timeline'}-${item?.sourceId ?? index}-${item?.type || 'event'}`}
                            className="transaction-timeline-event"
                          >
                            <div className="transaction-timeline-event-time">
                              <div style={{ fontWeight: 800, color: 'var(--text)' }}>{formatDateTime(item?.occurredAt)}</div>
                            </div>
                            <div className="transaction-timeline-rail">
                              <div
                                style={{
                                  width: 14,
                                  height: 14,
                                  borderRadius: '999px',
                                  border: '3px solid #CBD5E1',
                                  background: '#64748B',
                                  boxShadow: '0 0 0 4px var(--surface)'
                                }}
                              />
                              {!isLast && <div style={{ width: 2, flex: 1, minHeight: 42, background: '#CBD5E1', marginTop: 4 }} />}
                            </div>
                            <div className="transaction-timeline-content" style={{ padding: '0 0 1rem', minWidth: 0 }}>
                              <div
                                style={{
                                  padding: '0.65rem 0.8rem',
                                  border: '1px solid #CBD5E1',
                                  borderRadius: '8px',
                                  background: '#F8FAFC',
                                  color: '#475569',
                                  fontWeight: 800
                                }}
                              >
                                No External Provider
                              </div>
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div
                          key={`${item?.sourceType || 'timeline'}-${item?.sourceId ?? index}-${item?.type || 'event'}`}
                          className="transaction-timeline-event"
                        >
                          <div className="transaction-timeline-event-time">
                            <div style={{ fontWeight: 800, color: 'var(--text)' }}>{formatDateTime(item?.occurredAt)}</div>
                            <div>Event {index + 1}</div>
                            {item?.sequenceNumber !== null && item?.sequenceNumber !== undefined ? <div>Provider #{item.sequenceNumber}</div> : null}
                          </div>
                          <div className="transaction-timeline-rail">
                            <div
                              style={{
                                width: 14,
                                height: 14,
                                borderRadius: '999px',
                                border: `3px solid ${tone.border}`,
                                background: tone.fg,
                                boxShadow: hasAnyError ? '0 0 0 4px #FEE2E2' : '0 0 0 4px var(--surface)'
                              }}
                            />
                            {!isLast && <div style={{ width: 2, flex: 1, minHeight: 86, background: tone.border, marginTop: 4 }} />}
                          </div>
                          <div
                            className="transaction-timeline-content"
                            style={{
                              display: 'grid',
                              gap: '0.6rem',
                              padding: '0 0 1rem',
                              minWidth: 0
                            }}
                          >
                            <div
                              className="transaction-timeline-event-card"
                              style={{
                                display: 'grid',
                                gap: '0.55rem',
                                border: `1px solid ${tone.border}`,
                                borderRadius: '8px',
                                background: hasAnyError ? '#FEF2F2' : 'var(--surface)',
                                minWidth: 0
                              }}
                            >
                              <div style={{ display: 'grid', gap: '0.2rem' }}>
                                <div style={{ fontWeight: 900, fontSize: 'var(--font-body)', overflowWrap: 'anywhere' }}>
                                  {item?.title || formatEnumLabel(item?.type)}
                                </div>
                                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                                  {item?.sourceType || 'Timeline event'}{item?.sourceId !== null && item?.sourceId !== undefined ? ` #${item.sourceId}` : ''}
                                </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                <ProviderBadge tone={tone}>{item?.type || 'EVENT'}</ProviderBadge>
                                {item?.providerName ? <ProviderBadge tone={tone}>{formatProviderName(item.providerName)}</ProviderBadge> : null}
                                {item?.operation ? <ProviderBadge tone={tone}>{item.operation}</ProviderBadge> : null}
                                {item?.status ? <ProviderBadge tone={tone}>{item.status}</ProviderBadge> : null}
                                {item?.sourceType ? <ProviderBadge tone={{ bg: '#F8FAFC', fg: '#475569', border: '#CBD5E1' }}>{item.sourceType}</ProviderBadge> : null}
                              </div>
                              {(item?.providerReference || item?.sourceId !== null && item?.sourceId !== undefined) && (
                                <DetailGrid
                                  rows={[
                                    { label: 'Provider reference', value: <CopyableValue value={item?.providerReference} label="Provider reference" onCopy={copyToClipboard} /> },
                                    { label: 'Source ID', value: item?.sourceId ?? '—' }
                                  ]}
                                />
                              )}
                              <NonRegulatorContent><ProviderEndpoint event={item} onCopy={copyToClipboard} /></NonRegulatorContent>
                              <NonRegulatorContent><AnchorFeeTimelineEvent event={item} /></NonRegulatorContent>
                              {hasPayload || hasError || hasLastError ? (
                                <details className="transaction-timeline-payload">
                                  <summary style={{ cursor: 'pointer', fontWeight: 800 }}>Payload</summary>
                                  <div style={{ marginTop: '0.6rem', display: 'grid', gap: '0.6rem' }}>
                                    {payloadSections.map((section) => (
                                      <div key={section.label}>
                                        <div style={{ color: 'var(--muted)', fontSize: '12px', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: '0.25rem' }}>{section.label}</div>
                                        <NonRegulatorContent><pre style={{ margin: 0, whiteSpace: 'pre-wrap', overflow: 'auto', border: '1px solid var(--border)', borderRadius: '8px', padding: '0.7rem' }}>
                                          {formatWebhookPayload(section.value)}
                                        </pre></NonRegulatorContent>
                                      </div>
                                    ))}
                                    {hasError ? (
                                      <div>
                                        <div style={{ color: '#b91c1c', fontSize: '12px', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: '0.25rem' }}>Error</div>
                                        <NonRegulatorContent><pre style={{ margin: 0, whiteSpace: 'pre-wrap', overflow: 'auto', border: '1px solid #fecaca', borderRadius: '8px', padding: '0.7rem' }}>
                                          {formatWebhookPayload(item.error)}
                                        </pre></NonRegulatorContent>
                                      </div>
                                    ) : null}
                                    {hasLastError ? (
                                      <div>
                                        <div style={{ color: '#b91c1c', fontSize: '12px', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: '0.25rem' }}>Last error</div>
                                        <NonRegulatorContent><pre style={{ margin: 0, whiteSpace: 'pre-wrap', overflow: 'auto', border: '1px solid #fecaca', borderRadius: '8px', padding: '0.7rem' }}>
                                          {formatWebhookPayload(item.lastError)}
                                        </pre></NonRegulatorContent>
                                      </div>
                                    ) : null}
                                  </div>
                                </details>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            <details className="card" style={{ padding: '1rem' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 800 }}>Raw investigation data</summary>
              <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.75rem' }}>
                {[
                  ['Transaction snapshot', investigation?.transaction],
                  ['Receipt', investigation?.receipt],
                  ['Provider events', investigation?.providerEvents],
                  ['Webhook events', investigation?.webhookEvents]
                ].map(([label, value]) => (
                  <details key={label} style={{ border: '1px solid var(--border)', borderRadius: '8px', padding: '0.7rem' }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 700 }}>{label}</summary>
                    <NonRegulatorContent><pre style={{ margin: '0.6rem 0 0', whiteSpace: 'pre-wrap', overflow: 'auto', border: '1px solid var(--border)', borderRadius: '8px', padding: '0.7rem' }}>
                      {formatWebhookPayload(value || {})}
                    </pre></NonRegulatorContent>
                  </details>
                ))}
              </div>
            </details>

            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => loadInvestigationTimeline(selected)} disabled={investigationLoading}>
                {investigationLoading ? 'Reloading…' : 'Reload timeline'}
              </button>
              <button type="button" className="btn-neutral" onClick={() => setShowInvestigation(false)} disabled={investigationLoading}>
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showPostWebhookRetry && (
        <Modal title="Retry post-webhook fulfillment" onClose={() => (!postWebhookLoading ? setShowPostWebhookRetry(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <NonRegulatorContent><div style={{ color: 'var(--muted)' }}>
              Reruns post-funding fulfillment without re-charging or re-debiting the user. Supports external rails and internal balance/crypto funding for FUNDED, PROCESSING, EXECUTING, or MANUAL_INTERVENTION_REQUIRED transactions.
            </div></NonRegulatorContent>
            {!selected?.needsManualRefund && normalizeEnumKey(selected?.status) !== 'MANUAL_INTERVENTION_REQUIRED' && (
              <div style={{ color: '#b45309', fontWeight: 700 }}>
                This transaction is not flagged for manual intervention. Backend may require force=true for this status.
              </div>
            )}
            {postWebhookError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{postWebhookError}</div>}
            <DetailGrid
              rows={[
                { label: 'Transaction ID', value: selected?.transactionId || selected?.id },
                { label: 'Reference', value: selected?.reference },
                { label: 'Status', value: selected?.status },
                { label: 'Needs manual refund', value: selected?.needsManualRefund ? 'Yes' : 'No' }
              ]}
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="postWebhookRailLabel">Rail label (optional)</label>
                <input
                  id="postWebhookRailLabel"
                  value={postWebhookRailLabel}
                  onChange={(e) => setPostWebhookRailLabel(e.target.value)}
                  placeholder="Admin replay"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="postWebhookExternalReference">External reference (optional)</label>
                <input
                  id="postWebhookExternalReference"
                  value={postWebhookExternalReference}
                  onChange={(e) => setPostWebhookExternalReference(e.target.value)}
                  placeholder="PROVIDER_REF_123"
                />
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input type="checkbox" checked={postWebhookForce} onChange={(e) => setPostWebhookForce(e.target.checked)} />
              Force retry even when needsManualRefund is false
            </label>
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setShowPostWebhookRetry(false)} disabled={postWebhookLoading}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={handlePostWebhookRetry}
                disabled={postWebhookLoading}
              >
                {postWebhookLoading ? 'Retrying…' : 'Confirm retry'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showStatusChange && (
        <Modal title="Change transaction status" onClose={() => (!statusChangeLoading ? setShowStatusChange(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)' }}>
              This updates the transaction status and, for completed TV subscriptions, can save the next expiration date. It does not notify, fulfill, refund, update receipts, or trigger provider logic.
            </div>
            {statusChangeError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{statusChangeError}</div>}
            <DetailGrid
              rows={[
                { label: 'Transaction ID', value: selected?.transactionId || selected?.id },
                { label: 'Reference', value: selected?.reference },
                { label: 'Current status', value: selected?.status },
                { label: 'Action', value: formatEnumLabel(selected?.action, actionLabels) }
              ]}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="statusChangeValue">New status</label>
              <PresentationSelect id="statusChangeValue" value={statusChangeValue} onChange={(e) => setStatusChangeValue(e.target.value)}>
                <option value="">Select status</option>
                {statusOptions.map((status) => (
                  <option data-regulator-restricted={isRegulatorRestrictedRecord(status)} key={status} value={status}>
                    {status}
                  </option>
                ))}
              </PresentationSelect>
            </div>
            {normalizedSelectedAction === 'PAY_TV_SUBSCRIPTION' && normalizeEnumKey(statusChangeValue) === 'COMPLETED' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="statusChangeNextExpirationDate">Next expiration date (optional)</label>
                <input
                  id="statusChangeNextExpirationDate"
                  type="date"
                  value={statusChangeNextExpirationDate}
                  onChange={(e) => setStatusChangeNextExpirationDate(e.target.value)}
                />
                <div style={{ color: 'var(--muted)', fontSize: '0.875rem' }}>
                  Set this when known so Fondeka can send subscription renewal reminders.
                </div>
              </div>
            )}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setShowStatusChange(false)} disabled={statusChangeLoading}>
                Cancel
              </button>
              <button type="button" className="btn-danger" onClick={submitStatusChange} disabled={statusChangeLoading || !statusChangeValue}>
                {statusChangeLoading ? 'Changing…' : 'Change status'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showBankPayoutComplete && (
        <Modal title="Complete bank payout" onClose={() => (!bankPayoutLoading ? setShowBankPayoutComplete(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)' }}>
              Confirm that the manual bank transfer is done. This will mark the payout as completed and notify the user.
            </div>
            <DetailGrid
              rows={[
                { label: 'Transaction ID', value: selected?.transactionId || selected?.id },
                { label: 'Reference', value: selected?.reference },
                { label: 'Status', value: selected?.status },
                { label: 'Amount', value: formatLocalAndUsd(selected, 'amount', 'currency', 'usdAmount') },
                { label: 'Method', value: transactionPaymentMethodLabel(selected) }
              ]}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="bankPayoutMessage">Message (optional)</label>
              <input
                id="bankPayoutMessage"
                value={bankPayoutMessage}
                onChange={(e) => setBankPayoutMessage(e.target.value)}
                placeholder="Transfer completed via Equity Bank DRC"
              />
            </div>
            {bankPayoutError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{bankPayoutError}</div>}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setShowBankPayoutComplete(false)} disabled={bankPayoutLoading}>
                Cancel
              </button>
              <button type="button" className="btn-success" onClick={handleCompleteBankPayout} disabled={bankPayoutLoading}>
                {bankPayoutLoading ? 'Completing…' : 'Confirm completion'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showManualReconciliationConfirm && (
        <Modal
          title={
            manualReconciliationAction === 'fail'
              ? 'Mark as failed'
              : manualReconciliationAction === 'cancel'
                ? 'Cancel transaction'
                : 'Mark as completed'
          }
          onClose={() => {
            if (manualReconciliationSubmitLoading) return;
            setShowManualReconciliationConfirm(false);
            setManualReconciliationAction(null);
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)' }}>
              {manualReconciliationAction === 'fail'
                ? 'This will mark the transaction as failed. If customer balance was already debited, refund will be processed automatically.'
                : manualReconciliationAction === 'cancel'
                  ? 'This will mark the transaction as CANCELED (final). Canceled transactions are not retried or lookup-processed, and no user notification is sent.'
                  : 'This will mark the transaction as successful.'}
            </div>
            <DetailGrid
              rows={[
                { label: 'Transaction ID', value: selected?.transactionId || selected?.id },
                { label: 'Reference', value: selected?.reference || '—' },
                { label: 'Status', value: selected?.status || '—' },
                { label: 'Action', value: formatEnumLabel(selected?.action, actionLabels) }
              ]}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="manualReconciliationMessage">Note (optional)</label>
              <textarea
                id="manualReconciliationMessage"
                value={manualReconciliationMessage}
                onChange={(e) => setManualReconciliationMessage(e.target.value)}
                placeholder={
                  manualReconciliationAction === 'fail'
                    ? 'Provider confirmed failure manually'
                    : manualReconciliationAction === 'cancel'
                      ? 'Canceled by admin'
                      : 'Provider confirmed success manually'
                }
                rows={4}
              />
            </div>
            {manualReconciliationAction === 'complete' && normalizedSelectedAction === 'PAY_TV_SUBSCRIPTION' ? <div style={{ display: 'grid', gap: '.25rem' }}>
              <label htmlFor="manualReconciliationNextExpirationDate">Next expiration date (optional)</label>
              <input id="manualReconciliationNextExpirationDate" type="date" value={manualReconciliationNextExpirationDate} onChange={(event) => setManualReconciliationNextExpirationDate(event.target.value)} disabled={manualReconciliationSubmitLoading} />
              <small>Enter the confirmed new subscription expiration date. Leave blank if unknown.</small>
            </div> : null}
            {manualReconciliationSubmitError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{manualReconciliationSubmitError}</div>}
            <div className="modal-actions">
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  setShowManualReconciliationConfirm(false);
                  setManualReconciliationAction(null);
                }}
                disabled={manualReconciliationSubmitLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                className={manualReconciliationAction === 'complete' ? 'btn-success' : 'btn-danger'}
                onClick={submitManualReconciliation}
                disabled={manualReconciliationSubmitLoading}
              >
                {manualReconciliationSubmitLoading
                  ? 'Submitting…'
                  : manualReconciliationAction === 'fail'
                    ? 'Confirm failure'
                    : manualReconciliationAction === 'cancel'
                      ? 'Confirm cancel'
                      : 'Confirm completion'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showPublishHashConfirm && (
        <Modal
          title="Publish on-chain hash"
          onClose={() => {
            if (publishHashLoading) return;
            setShowPublishHashConfirm(false);
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <NonRegulatorContent><div style={{ color: 'var(--muted)' }}>
              This stores the hash on the SEND_CRYPTO receipt and notifies the user that the transfer is already on-chain.
            </div></NonRegulatorContent>
            <DetailGrid
              rows={[
                { label: 'Transaction ID', value: selected?.transactionId || selected?.id },
                { label: 'Reference', value: selected?.reference || '—' },
                { label: 'Status', value: selected?.status || '—' },
                { label: 'Action', value: formatEnumLabel(selected?.action, actionLabels) }
              ]}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="publishHashValue">Transaction hash</label>
              <input
                id="publishHashValue"
                value={publishHashValue}
                onChange={(e) => setPublishHashValue(e.target.value)}
                placeholder="0xabc123"
              />
            </div>
            {publishHashError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{publishHashError}</div>}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" disabled={publishHashLoading} onClick={() => setShowPublishHashConfirm(false)}>
                Cancel
              </button>
              <button type="button" className="btn-primary" disabled={publishHashLoading} onClick={submitPublishHash}>
                {publishHashLoading ? 'Publishing…' : 'Publish hash'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showReceiptForm && (
        <Modal title={`${receipt ? 'Edit' : 'Add'} receipt`} onClose={() => (!receiptSaving ? setShowReceiptForm(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="receiptType">Type</label>
                <PresentationSelect id="receiptType" value={receiptType} onChange={(e) => setReceiptType(e.target.value)}>
                  <option value="">Infer from transaction</option>
                  {receiptTypes.map((type) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(type)} key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="receiptStatus">Status</label>
                <PresentationSelect id="receiptStatus" value={receiptStatus} onChange={(e) => setReceiptStatus(e.target.value)}>
                  <option value="">Use transaction status</option>
                  {receiptStatusOptions.map((st) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(st)} key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="receiptMessage">Message</label>
              <input
                id="receiptMessage"
                value={receiptHumanMessage}
                onChange={(e) => setReceiptHumanMessage(e.target.value)}
                placeholder="e.g. Token delivered to email"
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="receiptTemplate">Payload template (optional)</label>
              <PresentationSelect id="receiptTemplate" value={receiptTemplateKey} onChange={(e) => applyReceiptTemplate(e.target.value)}>
                <option value="">Choose a template</option>
                {Object.keys(receiptPayloadTemplates).map((key) => (
                  <option data-regulator-restricted={isRegulatorRestrictedRecord(key)} key={key} value={key}>
                    {key}
                  </option>
                ))}
              </PresentationSelect>
              <NonRegulatorContent><div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                Prefill common payload shapes (gift card codes, bill tokens, crypto hashes, loan data, etc.).
              </div></NonRegulatorContent>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="receiptPayload">Payload (JSON)</label>
              <textarea
                id="receiptPayload"
                value={receiptPayload}
                onChange={(e) => setReceiptPayload(e.target.value)}
                rows={8}
                spellCheck="false"
                style={{ fontFamily: 'monospace' }}
              />
              <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                Include keys like codes, tokens, hashes, last4, receipt numbers, or instructions. Leave empty to keep existing payload.
              </div>
            </div>

            {isBillReceiptContext && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <label htmlFor="billSenderMsisdn">Sender MSISDN</label>
                  <input
                    id="billSenderMsisdn"
                    value={billSenderMsisdn}
                    onChange={(e) => setBillSenderMsisdn(e.target.value)}
                    placeholder="e.g. 2567..."
                  />
                  {recentBillMsisdn.sender.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                      {recentBillMsisdn.sender.map((value) => (
                        <button
                          key={`sender-${value}`}
                          type="button"
                          className="btn-neutral"
                          onClick={() => setBillSenderMsisdn(value)}
                          style={{ padding: '0.3rem 0.55rem' }}
                        >
                          {value}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <label htmlFor="billRecipientMsisdn">Recipient MSISDN</label>
                  <input
                    id="billRecipientMsisdn"
                    value={billRecipientMsisdn}
                    onChange={(e) => setBillRecipientMsisdn(e.target.value)}
                    placeholder="e.g. 2567..."
                  />
                  {recentBillMsisdn.recipient.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                      {recentBillMsisdn.recipient.map((value) => (
                        <button
                          key={`recipient-${value}`}
                          type="button"
                          className="btn-neutral"
                          onClick={() => setBillRecipientMsisdn(value)}
                          style={{ padding: '0.3rem 0.55rem' }}
                        >
                          {value}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {receiptError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{receiptError}</div>}

            <div className="modal-actions">
              <button type="button" className="btn-neutral" disabled={receiptSaving} onClick={() => setShowReceiptForm(false)}>
                Cancel
              </button>
              <button type="button" className="btn-primary" disabled={receiptSaving} onClick={submitReceipt}>
                {receiptSaving ? 'Saving…' : 'Save receipt'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showReceiptDelete && (
        <Modal title="Delete receipt" onClose={() => (!receiptDeleteLoading ? setShowReceiptDelete(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ fontWeight: 700 }}>
              Remove the receipt for <span style={{ fontWeight: 900 }}>{selected?.reference || selected?.transactionId || selected?.id}</span>?
            </div>
            <div style={{ color: 'var(--muted)' }}>This will delete receipt metadata and payload.</div>
            {receiptError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{receiptError}</div>}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" disabled={receiptDeleteLoading} onClick={() => setShowReceiptDelete(false)}>
                Cancel
              </button>
              <button type="button" className="btn-danger" disabled={receiptDeleteLoading} onClick={deleteReceipt}>
                {receiptDeleteLoading ? 'Deleting…' : 'Confirm delete'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showPawapayDepositRefund && (
        <Modal title="Refund via payment provider" onClose={() => (!pawapayDepositRefundLoading ? setShowPawapayDepositRefund(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <NonRegulatorContent><div style={{ color: 'var(--muted)' }}>
              This refunds the original collected mobile money payment through the payment provider. It cancels the original transaction and does not create a wallet refund transaction.
            </div></NonRegulatorContent>

            <DetailGrid
              rows={[
                { label: 'Transaction ID', value: selected?.transactionId || selected?.id },
                { label: 'Reference', value: selected?.reference || '—' },
                { label: 'Provider', value: selected?.paymentProviderName || selected?.paymentProviderId || '—' },
                { label: 'Deposit ID', value: <CopyableValue value={selectedPawapayDepositId} label="Deposit ID" onCopy={copyToClipboard} /> },
                { label: 'Status', value: selected?.status || '—' },
                { label: 'Amount', value: formatLocalAndUsd(selected, 'amount', 'currency', 'usdAmount') }
              ]}
            />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="pawapayDepositRefundNote">Note (optional)</label>
              <input
                id="pawapayDepositRefundNote"
                value={pawapayDepositRefundNote}
                onChange={(e) => setPawapayDepositRefundNote(e.target.value)}
                placeholder="Customer requested refund"
              />
            </div>

            {pawapayDepositRefundError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{pawapayDepositRefundError}</div>}

            <div className="modal-actions">
              <button type="button" onClick={() => setShowPawapayDepositRefund(false)} className="btn-neutral" disabled={pawapayDepositRefundLoading}>
                Cancel
              </button>
              <button type="button" onClick={submitPawapayDepositRefund} className="btn-danger" disabled={pawapayDepositRefundLoading || !canRefundPawapayDeposit}>
                {pawapayDepositRefundLoading ? 'Refunding…' : 'Confirm provider refund'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showRefund && (
        <NonRegulatorContent><Modal title="Refund to wallet" onClose={() => (!refundLoading ? setShowRefund(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'grid', gap: '0.35rem' }}>
              <div>
                <span style={{ color: 'var(--muted)' }}>Original:</span>{' '}
                <span style={{ fontWeight: 800 }}>{selected?.reference || selected?.transactionId || selected?.id}</span>
              </div>
              <div>
                <span style={{ color: 'var(--muted)' }}>Amount:</span>{' '}
                <span style={{ fontWeight: 800 }}>{formatLocalAndUsd(selected, 'amount', 'currency', 'usdAmount')}</span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="refundNote">Note (optional)</label>
              <input id="refundNote" value={refundNote} onChange={(e) => setRefundNote(e.target.value)} placeholder="Provider failed, refunding customer" />
            </div>

            {refundError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{refundError}</div>}

            <div className="modal-actions">
              <button type="button" onClick={() => setShowRefund(false)} className="btn-neutral" disabled={refundLoading}>
                Cancel
              </button>
              <button type="button" onClick={submitRefund} className="btn-danger" disabled={refundLoading}>
                {refundLoading ? 'Creating refund…' : 'Confirm refund'}
              </button>
            </div>
          </div>
        </Modal></NonRegulatorContent>
      )}
    </div>
  );
}
