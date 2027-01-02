'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { anchorFeeAccess, checkedFeeSettings, formatFeeAmount } from '@/lib/anchor-fee-collection';
import { checkedRiskDebts, checkedRiskExposure, riskHref, riskId, riskInactivity, riskMinor } from '@/lib/anchor-card-risk';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { Field, Notice, TransactionLink, feeDate, feeFailure, useFeeText } from './Common';
import RiskPolicies from './RiskPolicies';
import RiskDebtReview, { RiskState, RiskProtection } from './RiskDebtReview';
import RiskWalletRepayment from './RiskWalletRepayment';
import { HistoricalDeclineAssessment, ProviderDeclineEvidence } from './DeclineFeeEvidence';
import styles from './anchor-fees.module.css';

export default function CardRiskPage() {
  const { adminProfile, initialized } = useAuth(), { text } = useFeeText();
  if (!anchorFeeAccess(adminProfile)) return <div className="card">{text(!initialized && !adminProfile ? 'loading' : 'riskDenied')}</div>;
  return <CardRiskWorkspace key={adminProfile.id} adminId={adminProfile.id} />;
}
export function CardRiskWorkspace({ adminId }) {
  const { text, locale } = useFeeText(), [active, setActive] = useState('debts'), [account, setAccount] = useState(''), [filter, setFilter] = useState('');
  const [offset, setOffset] = useState(0), [rows, setRows] = useState(null), [exposure, setExposure] = useState(null), [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(null), [overviewError, setOverviewError] = useState(null), [selected, setSelected] = useState(null);
  const alive = useRef(true), sequence = useRef(0);
  const [assessmentIds, setAssessmentIds] = useState([]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search), value = params.get('accountId');
    if (riskId(value)) { setAccount(value); setFilter(value); }
    if (window.location.hash === '#product-enrollment') setActive('policies');
    if (window.location.hash === '#fee-evidence') setActive('evidence');
    if (window.location.hash === '#decline-assessment' || params.has('declineAssessmentId')) setActive('assessments');
  }, []);
  const refresh = useCallback(async () => {
    const id = ++sequence.current; setLoading(true); setError(null); setOverviewError(null);
    const results = await Promise.allSettled([api.anchorCardRisk.debts({ ...(filter ? { accountId: filter } : {}), limit: 50, offset }), api.anchorCardRisk.exposure(), api.anchorCharges.settings()]);
    if (!alive.current || id !== sequence.current) return;
    try { if (results[0].status === 'rejected') throw results[0].reason; const fresh = checkedRiskDebts(results[0].value); setRows(fresh); setSelected(previous => previous ? fresh.find(row => row.id === previous.id) || previous : null); } catch (failure) { setRows(null); setError(failure); }
    try { if (results[1].status === 'rejected') throw results[1].reason; setExposure(checkedRiskExposure(results[1].value)); } catch (failure) { setExposure(null); setOverviewError(failure); }
    try { if (results[2].status === 'rejected') throw results[2].reason; setSettings(checkedFeeSettings(results[2].value)); } catch { setSettings(null); }
    setLoading(false);
  }, [filter, offset]);
  useEffect(() => { alive.current = true; refresh(); return () => { alive.current = false; }; }, [refresh]);
  const applyFilter = event => {
    event.preventDefault(); const value = account.trim();
    if (value && !riskId(value)) { setError({ code: 'riskAccountRequired' }); return; }
    setSelected(null); setFilter(value); setOffset(0);
    window.history?.replaceState(null, '', `${riskHref(value)}${active === 'policies' ? '#product-enrollment' : ''}`);
  };
  return <div className={styles.page}>
    <header className={styles.header}><div><h1>{text('riskTitle')}</h1><p>{text('riskHelp')}</p></div><div className={styles.actions}><Link className="btn-neutral btn-sm" href="/dashboard/cards/fee-recoveries">{text('recoverUnpaidFees')}</Link><Link className="btn-neutral btn-sm" href="/dashboard/cards/anchor-fees">← {text('riskBack')}</Link></div></header>
    <Notice error>{overviewError ? feeFailure(overviewError, text) : null}</Notice>
    <section className={styles.riskOverview} aria-label={text('riskTitle')}>
      {[['outstanding_minor', 'riskOutstanding'], ['unrecovered_cost_minor', 'riskUnrecovered'], ['waived_provider_cost_minor', 'riskWaived'], ['collected_fondeka_fee_minor', 'riskCollected']].map(([key, label]) => <div key={key} className="card"><span>{text(label)}</span><strong>{exposure ? formatFeeAmount(exposure[key], locale, true) : '—'}</strong></div>)}
    </section>
    <div className={styles.riskCaption}><span>{text('riskExposureHelp')}</span>{exposure ? <strong>{text('riskCounts', { fees: String(exposure.outstanding_fees), freezes: String(exposure.unconfirmed_freezes) })}</strong> : null}</div>
    <div className={styles.actions}>{['debts', 'policies', 'evidence', 'assessments'].map(value => <button type="button" className={active === value ? 'btn-primary' : 'btn-neutral'} aria-pressed={active === value} key={value} onClick={() => { setActive(value); window.history?.replaceState(null, '', `${riskHref(filter)}${({ policies: '#product-enrollment', evidence: '#fee-evidence', assessments: '#decline-assessment' })[value] || ''}`); }}>{text(({ debts: 'riskDebts', policies: 'riskPolicies', evidence: 'evidenceTitle', assessments: 'assessmentTitle' })[value])}</button>)}</div>
    {active === 'evidence' ? <ProviderDeclineEvidence onAssess={ids => { setAssessmentIds(ids); setActive('assessments'); window.history?.replaceState(null, '', `${riskHref(filter)}#decline-assessment`); }} /> : active === 'assessments' ? <HistoricalDeclineAssessment adminId={adminId} initialIds={assessmentIds} /> : active === 'policies' ? <RiskPolicies settings={settings} onSettingsChanged={refresh} /> : <>
      <section className={`card ${styles.section}`} aria-busy={loading}>
        <div className={styles.sectionHead}><div><h2>{text('riskDebts')}</h2><p>{text('riskPageHelp')}</p></div><button className="btn-neutral btn-sm" type="button" disabled={loading} onClick={refresh}>{text(loading ? 'loading' : 'riskRefresh')}</button></div>
        <form className={styles.actions} onSubmit={applyFilter}><Field label={text('riskAccount')}><input name="riskAccountFilter" inputMode="numeric" placeholder={text('riskAllAccounts')} value={account} onChange={event => setAccount(event.target.value)} /></Field><button type="submit" className="btn-neutral" disabled={loading}>{text('riskFilter')}</button></form>
        <Notice error>{error ? feeFailure(error, text) : null}</Notice>
        <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['riskDebt', 'riskCustomerFee', 'status', 'riskProtection', 'riskActions'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>
          {rows?.map(debt => <tr key={debt.id}><td><Link className={styles.link} href={`/dashboard/accounts/accounts/${encodeURIComponent(debt.account_id)}`}>{text('riskAccount')} #{debt.account_id} ↗</Link><span className={styles.sub}><Link className={styles.link} href={`/dashboard/cards/cards?cardId=${encodeURIComponent(debt.card_id)}`}>{text('card')} #{debt.card_id} ↗</Link> · {feeDate(debt.created_at, locale)}</span>{riskInactivity(debt) ? <span className={styles.sub}>{text('riskInactivity')}</span> : <TransactionLink id={debt.origin_transaction_id} label={text('originalTransaction')} />}</td><td><strong className={styles.money}>{formatFeeAmount(debt.amount_minor, locale, true)}</strong><span className={styles.sub}>{text('riskCost')}: {formatFeeAmount(debt.provider_cost_minor, locale, true)}</span><span className={styles.sub}>{text('riskOwn')}: {formatFeeAmount((riskMinor(debt.amount_minor) - riskMinor(debt.provider_cost_minor)).toString(), locale, true)}</span></td><td><RiskState status={debt.status} /></td><td>{riskInactivity(debt) ? text('riskCardClosed') : <RiskProtection state={debt.provider_freeze_state} />}{debt.provider_freeze_error ? <span className={styles.sub}>{debt.provider_freeze_error}</span> : null}</td><td><button className="btn-neutral btn-sm" type="button" onClick={() => setSelected(debt)}>{text('riskReview')}</button></td></tr>)}
          {!rows?.length && !loading ? <tr><td colSpan={5}>{text('riskNoDebts')}</td></tr> : null}
        </tbody></table></div>
        <div className={styles.actions}><button type="button" className="btn-neutral btn-sm" disabled={loading || offset === 0} onClick={() => setOffset(value => Math.max(0, value - 50))}>{text('previous')}</button><span>{text('page', { page: offset / 50 + 1 })}</span><button type="button" className="btn-neutral btn-sm" disabled={loading || !rows || rows.length < 50} onClick={() => setOffset(value => value + 50)}>{text('next')}</button></div>
      </section>
    </>}
    <RiskWalletRepayment adminId={adminId} accountId={filter} onChanged={refresh} />
    <p className={styles.hint}>{text('riskTechnical')}</p>
    {selected ? <RiskDebtReview debt={selected} settings={settings} onChanged={refresh} onClose={() => setSelected(null)} /> : null}
  </div>;
}
