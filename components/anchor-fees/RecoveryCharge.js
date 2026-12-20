'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { checkedFeeCharges, checkedFeeSettings, checkedFeeRules } from '@/lib/anchor-fee-collection';
import { ChargeDetails } from './Charges';
import { ContentModal } from '@/components/ContentModal';
import { Notice, feeFailure, useFeeText } from './Common';

export default function RecoveryCharge({ reference, onClose, onChanged, onDenied }) {
  const { text } = useFeeText(), [charge, setCharge] = useState(null), [settings, setSettings] = useState(null), [rules, setRules] = useState([]), [error, setError] = useState(null);
  const alive = useRef(true);
  const load = useCallback(async () => {
    setError(null);
    const results = await Promise.allSettled([api.anchorCharges.get(reference), api.anchorCharges.settings(), api.anchorCharges.rules()]);
    if (!alive.current) return;
    const denied = results.find(result => result.status === 'rejected' && [401, 403].includes(result.reason?.status));
    if (denied) { setCharge(null); onDenied(denied.reason); return; }
    try { if (results[0].status === 'rejected') throw results[0].reason; const row = checkedFeeCharges([results[0].value])[0]; if (row.reference !== reference) throw new Error(text('invalidResponse')); setCharge(row); }
    catch (failure) { setCharge(null); setError(failure); }
    try { if (results[1].status === 'fulfilled') setSettings(checkedFeeSettings(results[1].value)); } catch { setSettings(null); }
    try { if (results[2].status === 'fulfilled') setRules(checkedFeeRules(results[2].value)); } catch { setRules([]); }
  }, [reference, onDenied]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { alive.current = true; void load(); return () => { alive.current = false; }; }, [load]);
  return charge ? <ChargeDetails charge={charge} rules={rules} settings={settings} onClose={onClose} onRefresh={async () => { await load(); await onChanged(); }} /> : <ContentModal title={reference} onClose={onClose} closeLabel={text('close')} closeActionLabel={text('close')}><Notice error>{error ? feeFailure(error, text) : null}</Notice>{error ? <button className="btn-neutral" type="button" onClick={load}>{text('refresh')}</button> : <p role="status">{text('loading')}</p>}</ContentModal>;
}
