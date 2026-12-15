'use client';

import { CountrySelect } from '@/components/CountrySelect';
import { CatalogSelect } from '@/components/CatalogSelect';
import DateTimeFilter from '@/components/DateTimeFilter';
import { visibilityAudienceOptions } from '@/lib/customer-service-visibility';
import { RESELLER_SERVICES, resellerLabel } from '@/lib/resellers';
import { ANALYTICS_FILTER_GROUPS } from '@/lib/reseller-analytics';
import { Field } from './Common';
import styles from './analytics.module.css';

const options = {
  statuses: visibilityAudienceOptions.transactionStatuses, services: RESELLER_SERVICES, actions: visibilityAudienceOptions.transactionActions,
  kycStatuses: visibilityAudienceOptions.kycStatuses, origins: ['OWN_PURCHASE', 'INVITEE_PURCHASE'],
  rewardStatuses: ['PENDING', 'APPROVED', 'VOID', 'REVERSED'], rewardModes: ['RESELLER', 'REFERRAL', 'NONE'],
  paymentMethodTypes: ['MOBILE_MONEY', 'CRYPTO', 'BALANCE', 'CREDIT', 'AIRTIME', 'BANK']
};
export default function AnalyticsFilters({ draft, setDraft, onApply, onReset, options: server, disabled, error, dirty }) {
  const change = (key, value) => setDraft(previous => ({ ...previous, [key]: value }));
  const multi = (key, values) => <CatalogSelect multiple aria-label={key} value={String(draft[key] || '').split(',').filter(Boolean)} onChange={event => change(key, Array.from(event.target.selectedOptions, option => option.value).join(','))}>
    {values.map(value => <option key={value} value={value}>{resellerLabel(value)}</option>)}
  </CatalogSelect>;
  const field = ([key, label, type]) => <Field key={key} label={label} help={['ids', 'currencies'].includes(type) ? 'Comma-separated · up to 50' : undefined}>
    {type === 'countries' ? <CountrySelect multiple aria-label={label} value={String(draft[key] || '').split(',').filter(Boolean)} onChange={event => change(key, Array.from(event.target.selectedOptions, option => option.value).join(','))} />
      : options[key] ? multi(key, options[key])
      : type === 'boolean' ? <select aria-label={label} value={draft[key] ?? ''} onChange={event => change(key, event.target.value)}><option value="">Any</option><option value="true">Yes</option><option value="false">No</option></select>
      : type === 'start' || type === 'end' ? <DateTimeFilter aria-label={label} value={draft[key] || ''} timeZone="UTC" boundary={type === 'end' ? 'end' : 'start'} onChange={event => change(key, event.target.value)} />
      : <input aria-label={label} type="text" inputMode={['id', 'ids', 'count'].includes(type) ? 'numeric' : ['amount', 'signedAmount'].includes(type) ? 'decimal' : 'text'} value={draft[key] || ''} onChange={event => change(key, event.target.value)} />}
  </Field>;
  return <details className="card filter-section"><summary>Filters{dirty ? ' · Unapplied changes' : ''}</summary><form className={`${styles.workspace}`} onSubmit={event => { event.preventDefault(); onApply(); }}>
    <div className={styles.fields}>
      <div className={styles.search}><Field label="Find a reseller"><input aria-label="Find a reseller" type="search" maxLength={120} placeholder="Name, email, phone, account ID or reference" value={draft.query || ''} onChange={event => change('query', event.target.value)} /></Field></div>
      <Field label="From"><input aria-label="From" type="date" min="1970-01-01" value={draft.from} disabled={draft.allTime} onChange={event => change('from', event.target.value)} /></Field>
      <Field label="Through"><input aria-label="Through" type="date" min="1970-01-01" value={draft.to} disabled={draft.allTime} onChange={event => change('to', event.target.value)} /></Field>
      <Field label="Reporting timezone"><input aria-label="Reporting timezone" list="reseller-analytics-timezones" value={draft.timeZone} onChange={event => change('timeZone', event.target.value)} /><datalist id="reseller-analytics-timezones">{['UTC', 'Africa/Kinshasa', 'Africa/Lubumbashi', 'Africa/Kigali', 'Europe/Luxembourg'].map(zone => <option key={zone} value={zone} />)}</datalist></Field>
      <Field label="Reseller countries"><CountrySelect multiple aria-label="Reseller countries" value={String(draft.countryCodes || '').split(',').filter(Boolean)} onChange={event => change('countryCodes', Array.from(event.target.selectedOptions, option => option.value).join(','))} /></Field>
      <Field label="Enrollment state" help="Removed enrollments are excluded unless selected here. An empty selection uses Active and Suspended.">{multi('enrollmentStates', server.enrollmentStates)}</Field>
      <Field label="Activity in this period"><select aria-label="Activity in this period" value={draft.activity || ''} onChange={event => change('activity', event.target.value)}><option value="">All resellers</option>{server.activityPresence.map(value => <option key={value} value={value}>{resellerLabel(value)}</option>)}</select></Field>
      <label className={styles.check}><input type="checkbox" checked={draft.allTime === true} onChange={event => change('allTime', event.target.checked)} />All history through today</label>
      <label className={styles.check}><input type="checkbox" checked={draft.salesOnly !== false} onChange={event => change('salesOnly', event.target.checked)} />Reseller sale attempts only</label>
    </div>
    <details className={styles.advanced}><summary>More filters</summary>{ANALYTICS_FILTER_GROUPS.map(([title, fields]) => <div key={title}><h3>{title}</h3><div className={styles.fields}>{fields.map(field)}</div></div>)}</details>
    <small className={styles.muted}>Selected dates cover complete days, midnight through the end of the final day, in the reporting timezone. Profile information is current.</small>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {dirty && <small role="status" className={styles.muted}>Filter changes are not applied yet.</small>}
    <div className={styles.toolbar}><div className={styles.rankings}><button type="submit" className="btn-primary" disabled={disabled}>Apply filters</button><button type="button" className="btn-neutral" onClick={onReset} disabled={disabled}>Reset filters</button></div><small className={styles.muted}>Airtime and data are outside recognized reseller sales.</small></div>
  </form></details>;
}
