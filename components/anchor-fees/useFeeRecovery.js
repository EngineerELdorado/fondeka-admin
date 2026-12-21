'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { automaticFeeRecovery, defaultRecoveryStrategy, recoveryTotals, checkedFeeRecovery, checkedFeeRecoveryList, checkedRecoveryEvents, checkedReimbursements, checkedRecoveryIntent, recoveryPending, recoveryPreviewBody, recoveryStorageKey, recoverySubmitBody, recoveryUuid } from '@/lib/admin-card-fee-recovery';

export function useFeeRecovery(adminId) {
  const { refreshAdminProfile } = useAuth();
  const [tab, setTab] = useState('prepare'), [selectedId, setSelectedId] = useState(null), [view, setView] = useState(null), [fresh, setFresh] = useState(false);
  const [draft, setDraft] = useState({ strategy: defaultRecoveryStrategy, allCards: false, cardIds: '', includeRejected: false, forceUnknown: false, reason: '' });
  const [reviewed, setReviewed] = useState(false), [acknowledged, setAcknowledged] = useState(false), [offset, setOffset] = useState(0);
  const [history, setHistory] = useState(null), [historyOffset, setHistoryOffset] = useState(0), [reimbursements, setReimbursements] = useState(null), [refundOffset, setRefundOffset] = useState(0);
  const [eventsOpen, setEventsOpen] = useState(false), [events, setEvents] = useState(null), [eventOffset, setEventOffset] = useState(0);
  const [loading, setLoading] = useState(false), [listLoading, setListLoading] = useState(false), [operation, setOperation] = useState(null), [error, setError] = useState(null), [listError, setListError] = useState(null), [eventError, setEventError] = useState(null), [message, setMessage] = useState(null);
  const [denied, setDenied] = useState(false), [storageReady, setStorageReady] = useState(false), [previewUnknown, setPreviewUnknown] = useState(false), [intent, setIntent] = useState(null), [conflictId, setConflictId] = useState(null), [foreground, setForeground] = useState(true), [now, setNow] = useState(Date.now);
  const alive = useRef(true), lock = useRef(false), stopped = useRef(false), detailSequence = useRef(0), listSequence = useRef(0), saved = useRef({}), lastProof = useRef(null);
  const storageKey = recoveryStorageKey(adminId);
  useEffect(() => { const details = detailSequence, lists = listSequence; alive.current = true; return () => { alive.current = false; details.current++; lists.current++; }; }, []);
  const save = useCallback(patch => {
    const next = { ...saved.current, ...patch };
    try { window.sessionStorage.setItem(storageKey, JSON.stringify(next)); saved.current = next; return true; }
    catch { setError({ code: 'storage' }); setStorageReady(false); return false; }
  }, [storageKey]);
  const handleError = useCallback(failure => {
    if ([401, 403].includes(failure?.status) && !stopped.current) { stopped.current = true; setDenied(true); setView(null); setHistory(null); setReimbursements(null); setEvents(null); setFresh(false); void refreshAdminProfile?.(); }
  }, [refreshAdminProfile]);
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(storageKey), stored = raw ? JSON.parse(raw) : {};
      if (!stored || typeof stored !== 'object' || Array.isArray(stored) || stored.selectedId && !recoveryUuid(stored.selectedId)) throw new Error();
      if (stored.intent) checkedRecoveryIntent(stored.intent);
      if (stored.conflictId && !recoveryUuid(stored.conflictId)) throw new Error();
      setConflictId(stored.conflictId || null);
      saved.current = stored; setIntent(stored.intent || null); setPreviewUnknown(stored.previewUnknown === true);
      const id = stored.intent?.id || new URLSearchParams(window.location.search).get('recoveryId') || stored.selectedId;
      if (recoveryUuid(id)) { saved.current = { ...stored, selectedId: id }; setSelectedId(id); }
      if (new URLSearchParams(window.location.search).get('tab') === 'reimbursements') setTab('reimbursements');
      setStorageReady(true);
    } catch { setError({ code: 'storage' }); }
    const visibility = () => setForeground(!document.hidden);
    visibility(); document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [storageKey]);
  const select = useCallback(id => {
    if (!alive.current || lock.current || stopped.current || !recoveryUuid(id)) return;
    if (saved.current.intent && saved.current.intent.id !== id) { setError({ code: 'pendingApproval' }); return; }
    if (!save({ selectedId: id, previewUnknown: false })) return;
    setSelectedId(id); setTab('prepare'); setOffset(0); setView(null); setFresh(false); setReviewed(false); setAcknowledged(false); setPreviewUnknown(false); setEventsOpen(false); setEvents(null); setEventOffset(0); setError(null); setMessage(null);
    const query = new URLSearchParams(window.location.search); query.set('recoveryId', id);
    window.history?.replaceState(null, '', `${window.location.pathname}?${query}`);
  }, [save]);
  const load = useCallback(async () => {
    if (!alive.current || !selectedId || stopped.current) return false;
    const sequence = ++detailSequence.current; setLoading(true); setFresh(false); setError(null); setEventError(null);
    const results = await Promise.allSettled([
      api.cardFeeRecoveries.get(selectedId, { limit: 50, offset }).then(value => checkedFeeRecovery(value, selectedId)),
      eventsOpen ? api.cardFeeRecoveries.events(selectedId, { limit: 50, offset: eventOffset }).then(checkedRecoveryEvents) : Promise.resolve(null)
    ]);
    if (!alive.current || sequence !== detailSequence.current || stopped.current) return false;
    if (results.some(result => result.status === 'rejected' && [401, 403].includes(result.reason?.status))) {
      results.forEach(result => { if (result.status === 'rejected') handleError(result.reason); }); setLoading(false); return false;
    }
    if (results[0].status === 'fulfilled') {
      const next = results[0].value, proof = `${next.id}:${next.preview_hash}:${next.status}:${automaticFeeRecovery(next)}`;
      if (lastProof.current !== proof) { setReviewed(false); setAcknowledged(false); lastProof.current = proof; }
      if (saved.current.intent && (saved.current.intent.id !== next.id || saved.current.intent.body.previewHash !== next.preview_hash)) { setError({ code: 'conflict' }); setConflictId(next.id); }
      else { setFresh(true); if (next.status !== 'PREVIEW' && saved.current.intent) { if (save({ intent: null })) setIntent(null); setMessage('submitted'); } }
      setView(next); setNow(Date.now());
    } else { setError(results[0].reason); setReviewed(false); setAcknowledged(false); }
    if (results[1].status === 'fulfilled') {
      if (results[1].value?.some(row => row.recovery_id !== selectedId)) { setEvents(null); setEventError({ code: 'invalid' }); }
      else setEvents(results[1].value);
    } else { setEvents(null); setEventError(results[1].reason); }
    setLoading(false); return results[0].status === 'fulfilled';
  }, [selectedId, offset, eventsOpen, eventOffset, handleError, save]);
  useEffect(() => { const requests = detailSequence; if (storageReady && tab === 'prepare') void load(); return () => { requests.current++; }; }, [storageReady, tab, load]);
  const loadList = useCallback(async (kind = tab) => {
    if (!alive.current || stopped.current || !['history', 'reimbursements'].includes(kind)) return;
    const sequence = ++listSequence.current; setListLoading(true); setListError(null);
    try {
      const result = kind === 'history' ? checkedFeeRecoveryList(await api.cardFeeRecoveries.list({ limit: 50, offset: historyOffset })) : checkedReimbursements(await api.cardFeeRecoveries.reimbursements({ limit: 50, offset: refundOffset }));
      if (alive.current && sequence === listSequence.current && !stopped.current) { if (kind === 'history') setHistory(result); else setReimbursements(result); }
    } catch (failure) { if (alive.current && sequence === listSequence.current) { handleError(failure); setListError(failure); if (kind === 'history') setHistory(null); else setReimbursements(null); } }
    finally { if (alive.current && sequence === listSequence.current) setListLoading(false); }
  }, [tab, historyOffset, refundOffset, handleError]);
  useEffect(() => { const requests = listSequence; if (storageReady) void loadList(); return () => { requests.current++; }; }, [storageReady, loadList]);
  useEffect(() => {
    if (!foreground || denied || operation) return;
    if (tab === 'prepare' && recoveryPending(view)) { const timer = setTimeout(() => void load(), 10000); return () => clearTimeout(timer); }
    if (tab === 'reimbursements') { const timer = setTimeout(() => void loadList(), 30000); return () => clearTimeout(timer); }
  }, [foreground, denied, operation, tab, view, reimbursements, load, loadList]);
  useEffect(() => {
    if (view?.status !== 'PREVIEW') return;
    const timer = setInterval(() => setNow(Date.now()), 10000); return () => clearInterval(timer);
  }, [view?.status]);
  const preview = async event => {
    event?.preventDefault(); if (!alive.current || !storageReady || lock.current || stopped.current || saved.current.intent || previewUnknown) return;
    let body; try { body = recoveryPreviewBody(draft); } catch (failure) { setError(failure); return; }
    if (!save({ previewUnknown: true })) return;
    lock.current = true; setOperation('preview'); setError(null); setMessage(null); setReviewed(false); setAcknowledged(false);
    try {
      const next = checkedFeeRecovery(await api.cardFeeRecoveries.preview(body));
      if (automaticFeeRecovery(next) || next.strategy !== body.strategy || next.force_unknown !== body.forceUnknownOutcomes || next.reason !== body.reason || next.status !== 'PREVIEW' || next.include_rejected != null && next.include_rejected !== body.includeRejectedCharges || body.cardIds && (recoveryTotals(next).cards > body.cardIds.length || next.cards.some(card => !body.cardIds.includes(Number(card.card_id))))) throw Object.assign(new Error(), { code: 'invalid' });
      if (alive.current && !stopped.current) { lock.current = false; select(next.id); setView(next); setFresh(false); }
    } catch (failure) { if (alive.current) { handleError(failure); setError(failure); const unknown = !failure.status || failure.status >= 500 || failure.status === 408; setPreviewUnknown(unknown); if (!unknown && !stopped.current) save({ previewUnknown: false }); } }
    finally { lock.current = false; if (alive.current) setOperation(null); }
  };
  const submit = async event => {
    event?.preventDefault(); if (!alive.current || !fresh || loading || lock.current || stopped.current || conflictId === selectedId || !storageReady) return;
    let body;
    try {
      body = recoverySubmitBody(view, reviewed, acknowledged, Date.now(), saved.current.intent || null);
      if (saved.current.intent && (saved.current.intent.id !== selectedId || JSON.stringify(body) !== JSON.stringify(saved.current.intent.body))) throw Object.assign(new Error(), { code: 'conflict' });
    } catch (failure) { setError(failure); return; }
    const pending = { id: selectedId, body }; if (!save({ intent: pending })) return;
    setIntent(pending); lock.current = true; setOperation('submit'); setFresh(false); setError(null); setReviewed(false); setAcknowledged(false);
    try {
      const result = checkedFeeRecovery(await api.cardFeeRecoveries.submit(selectedId, body), selectedId);
      if (result.preview_hash !== body.previewHash || result.status === 'PREVIEW') throw Object.assign(new Error(), { code: 'unconfirmed' });
      if (alive.current) { setView(result); setMessage('submitted'); if (save({ intent: null })) setIntent(null); }
    } catch (failure) {
      if (alive.current) { handleError(failure); setError(failure); if (failure.status === 409) { setConflictId(selectedId); if (save({ intent: null, conflictId: selectedId })) setIntent(null); } }
    } finally { lock.current = false; if (alive.current) { setOperation(null); if (!stopped.current) await load(); } }
  };
  const inspectedHistory = () => { if (!listLoading && history && !saved.current.intent && save({ previewUnknown: false })) { setPreviewUnknown(false); setTab('prepare'); setError(null); } };
  const startNew = () => {
    if (!alive.current || lock.current || stopped.current || !storageReady || previewUnknown || saved.current.intent) return;
    if (!save({ selectedId: null })) return;
    detailSequence.current++; setSelectedId(null); setView(null); setFresh(false); setLoading(false); setReviewed(false); setAcknowledged(false); setError(null); setMessage(null); setEventsOpen(false); setEvents(null); setOffset(0); setEventOffset(0); setTab('prepare');
    const query = new URLSearchParams(window.location.search); query.delete('recoveryId');
    window.history?.replaceState(null, '', `${window.location.pathname}${query.size ? `?${query}` : ''}`);
  };
  return { tab, setTab, draft, setDraft, view, selectedId, select, startNew, fresh, loading, operation, error, listError, eventError, message, denied, storageReady, previewUnknown, intent, conflict: conflictId === selectedId, foreground, now, reviewed, setReviewed, acknowledged, setAcknowledged, offset, setOffset, history, historyOffset, setHistoryOffset, reimbursements, refundOffset, setRefundOffset, listLoading, eventsOpen, setEventsOpen, events, eventOffset, setEventOffset, preview, submit, load, loadList, inspectedHistory, handleError };
}
