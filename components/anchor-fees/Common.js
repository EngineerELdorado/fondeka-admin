'use client';

import { cloneElement, useId } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import { feeTransactionHref } from '@/lib/anchor-fee-collection';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import styles from './anchor-fees.module.css';

export const useFeeText = () => { const { t, locale } = useLocale(); return { locale, text: (key, vars) => t(`anchorFees.${key}`, vars) }; };
export const feeFailure = (error, text) => error?.status === 404 ? text('unavailable') : error?.code ? text(error.code) : error?.message || text('invalidResponse');
export const feeDate = (value, locale) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString(locale) : '—';
export function Field({ label, children, hint }) {
  const generated = useId(), id = children.props.id || generated, hintId = `${id}-hint`;
  return <div className={styles.field}><label htmlFor={id}>{label}</label>{cloneElement(children, { id, ...(hint ? { 'aria-describedby': hintId } : {}) })}{hint ? <small id={hintId}>{hint}</small> : null}</div>;
}
export function Notice({ children, error = false }) { return children ? <div className={error ? styles.error : styles.notice} role={error ? 'alert' : 'status'}>{children}</div> : null; }
export function FeeStatus({ status }) { const { text } = useFeeText(); return <span className={styles.badge} data-tone={status === 'COMPLETED' ? 'success' : ['FAILED', 'REVIEW_REQUIRED'].includes(status) ? 'warning' : 'neutral'}>{text(status)}</span>; }
export function TransactionLink({ id, label, timeline = false }) { const href = feeTransactionHref(id, timeline ? 'timeline' : 'details'); return href ? <Link className={styles.link} href={href}>{label} ↗</Link> : null; }
