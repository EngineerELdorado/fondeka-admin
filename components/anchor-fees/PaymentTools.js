'use client';

import { useEffect, useRef, useState } from 'react';
import Payments from './Payments';
import PurchaseRecovery from './PurchaseRecovery';
import { useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export default function PaymentTools({ visible, onChargesChanged, onViewCharges }) {
  const { text } = useFeeText(), [active, setActive] = useState('activity'), [attention, setAttention] = useState(false);
  const refs = useRef({});
  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash;
      setActive(hash === '#purchase-fee-recovery' || !hash && new URLSearchParams(window.location.search).has('purchaseRecoveryBatchId') ? 'recovery' : 'activity');
    };
    sync(); window.addEventListener?.('hashchange', sync);
    return () => window.removeEventListener?.('hashchange', sync);
  }, []);
  const select = tool => {
    setActive(tool); refs.current[tool]?.focus({ preventScroll: true });
    window.history?.replaceState(null, '', `${window.location.pathname}${window.location.search || ''}#${tool === 'recovery' ? 'purchase-fee-recovery' : 'card-payments'}`);
  };
  return <div className={styles.taskPanel}>
    <div className={styles.taskTabs} role="tablist" aria-label={text('recoveryPaymentTools')}>{['activity', 'recovery'].map(tool => <button key={tool} id={`payment-tool-${tool}`} type="button" role="tab" ref={element => { refs.current[tool] = element; }} aria-selected={active === tool} aria-controls={`payment-tool-panel-${tool}`} tabIndex={active === tool ? 0 : -1} onClick={() => select(tool)} onKeyDown={event => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) { event.preventDefault(); select(event.key === 'Home' ? 'activity' : event.key === 'End' ? 'recovery' : tool === 'activity' ? 'recovery' : 'activity'); } }}>{text(tool === 'activity' ? 'recoveryActivityTab' : 'recoveryTab')}</button>)}</div>
    {attention && active !== 'recovery' ? <div className={styles.nextStep}><span>{text('recoveryPendingAttention')}</span><button className="btn-neutral btn-sm" onClick={() => select('recovery')}>{text('recoveryTab')}</button></div> : null}
    <div id="payment-tool-panel-activity" className={styles.taskPanel} role="tabpanel" aria-labelledby="payment-tool-activity" hidden={active !== 'activity'}><Payments visible={visible && active === 'activity'} onChargesChanged={onChargesChanged} onViewCharges={onViewCharges} /></div>
    <div id="payment-tool-panel-recovery" className={styles.taskPanel} role="tabpanel" aria-labelledby="payment-tool-recovery" hidden={active !== 'recovery'}><PurchaseRecovery visible={visible && active === 'recovery'} onChargesChanged={onChargesChanged} onAttention={setAttention} /></div>
  </div>;
}
