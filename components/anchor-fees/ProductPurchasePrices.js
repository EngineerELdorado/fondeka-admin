'use client';

import { useState } from 'react';
import { feeMonthlyPrice, feePurchasePrice, formatFeeAmount } from '@/lib/anchor-fee-collection';
import { Field, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export function FeePricePreview({ product, source, showComponents = false }) {
  const { text, locale } = useFeeText(), [amount, setAmount] = useState('50.00');
  const monthly = source === 'CARD_PRODUCT_MONTHLY';
  let price, error;
  try { price = monthly ? feeMonthlyPrice(product) : feePurchasePrice(product, amount); } catch (failure) { error = failure; }
  return <div className={styles.pricePreview}>
    <strong>{text(monthly ? 'customerMonthlyFee' : 'purchasePreview')}</strong>
    {!monthly ? <Field label={text('previewAmount')}><input name="previewPurchaseAmount" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} /></Field> : null}
    {showComponents && !monthly ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['price', 'percentage', 'minimum', 'maximum'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>
      {[['fondekaRevenue', 'interchangeFeePercentage', 'minInterchangeFeeAmount', 'maxInterchangeFeeAmount'], ['providerCost', 'providerTransactionFeePercentage', 'minProviderTransactionFeeAmount', 'maxProviderTransactionFeeAmount']].map(([label, rate, min, max]) => <tr key={label}><td>{text(label)}</td><td>{product?.[rate] == null ? '—' : `${product[rate]}%`}</td><td>{formatFeeAmount(product?.[min], locale)}</td><td>{product?.[max] == null ? text('noCap') : formatFeeAmount(product[max], locale)}</td></tr>)}
    </tbody></table></div> : null}
    {price ? <dl className={styles.priceTotals} aria-live="polite">{[['totalDebit', price.total], ['providerCost', price.provider], ['fondekaRevenue', price.revenue]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{formatFeeAmount(value, locale)}</dd></div>)}</dl> : <p className={styles.hint} role="status">{text(error?.code || 'invalidPrice')}</p>}
    <p className={styles.hint}>{text(monthly ? 'monthlySchedule' : 'previewHelp')}</p>
  </div>;
}

export function ProductMonthlyPrices({ draft, onChange }) {
  const { text } = useFeeText();
  return <section id="monthly-fee-components" className={styles.evidence} style={{ gridColumn: '1 / -1' }}>
    <h3>{text('monthlyComponents')}</h3><p className={styles.hint}>{text('monthlyComponentHelp')}</p>
    <div className={styles.formGrid}>{[['monthlyMaintenanceCost', 'monthlyProviderCost'], ['monthlyMaintenanceFeeAmount', 'monthlyOwnFee']].map(([key, label]) => <Field key={key} label={text(label)}><input name={key} inputMode="decimal" value={draft[key] ?? ''} onChange={event => onChange(key, event.target.value)} /></Field>)}</div>
    <FeePricePreview product={draft} source="CARD_PRODUCT_MONTHLY" />
  </section>;
}

export default function ProductPurchasePrices({ draft, onChange }) {
  const { text } = useFeeText();
  const groups = [
    ['fondekaRevenue', ['interchangeFeePercentage', 'minInterchangeFeeAmount', 'maxInterchangeFeeAmount']],
    ['providerCost', ['providerTransactionFeePercentage', 'minProviderTransactionFeeAmount', 'maxProviderTransactionFeeAmount']]
  ];
  return <section id="purchase-fee-components" className={styles.evidence} style={{ gridColumn: '1 / -1' }}>
    <h3>{text('productComponents')}</h3><p className={styles.hint}>{text('productComponentHelp')}</p>
    {groups.map(([label, keys]) => <fieldset key={label} className={styles.fieldset}><legend>{text(label)}</legend><div className={styles.formGrid}>{keys.map((key, index) => <Field key={key} label={text(['percentage', 'minimum', 'maximum'][index])}><input name={key} inputMode="decimal" value={draft[key] ?? ''} onChange={event => onChange(key, event.target.value)} placeholder={index === 2 ? text('optionalCap') : undefined} /></Field>)}</div></fieldset>)}
    <FeePricePreview product={draft} source="CARD_PRODUCT_ONLINE" />
  </section>;
}
