'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { checkedProviderFeeSources, checkedRecoveryItems, checkedRecoveryView, defaultRecoveryDraft, legacyPriorFeeReview, readRecoveryIntent, recoveryApproved, recoveryConfirmation, recoveryDateBasis, recoveryMaySubmit, recoveryNeedsPolling, recoveryPollDelay, recoveryPreviewRequest, recoveryReviewKey, recoveryStorageKey, validRecoveryId } from '@/lib/anchor-purchase-recovery';

const failure = code => Object.assign(new Error(), { code });
export default function usePurchaseRecovery({ actor, visible, onChargesChanged }) {
  const [locator, setLocator] = useState(null), [view, setView] = useState(null), [rows, setRows] = useState(null);
  const [draft, setDraft] = useState(defaultRecoveryDraft), [offset, setOffset] = useState(0), [limit, setLimit] = useState(50);
  const [sources, setSources] = useState(null), [sourcesError, setSourcesError] = useState(null), [sourceOffset, setSourceOffset] = useState(0), [sourceLimit, setSourceLimit] = useState(50);
  const [ready, setReady] = useState(false), [fresh, setFresh] = useState(false), [loading, setLoading] = useState(false), [operation, setOperation] = useState(null);
  const [error, setError] = useState(null), [rowsError, setRowsError] = useState(null), [message, setMessage] = useState(null), [denied, setDenied] = useState(false), [rejected, setRejected] = useState(false);
  const [polls, setPolls] = useState(0), [now, setNow] = useState(Date.now), [nextCheckAt, setNextCheckAt] = useState(null), [foreground, setForeground] = useState(true);
  const alive = useRef(true), current = useRef(null), locked = useRef(false), reading = useRef(false);
  const evidence = useRef({ view: null, ready: false });
  const storageKey = recoveryStorageKey(actor);
  const persist = useCallback(next => {
    try { if (next) sessionStorage.setItem(storageKey, JSON.stringify(next)); else sessionStorage.removeItem(storageKey); }
    catch { throw failure('recoveryStorageError'); }
    current.current = next; setLocator(next);
  }, [storageKey]);
  const accept = useCallback((response, saved) => {
    const result = checkedRecoveryView(response, saved.batchId, saved.request);
    const dateBasis = recoveryDateBasis(result.batch.dateBasis);
    if (saved.dateBasis != null && recoveryDateBasis(saved.dateBasis) !== dateBasis) throw failure('recoveryInvalidResponse');
    const next = { actor: saved.actor, batchId: result.batch.id, dateBasis, ...(saved.submissionVersion != null && !recoveryApproved(result) ? { submissionVersion: saved.submissionVersion } : {}) };
    if (JSON.stringify(current.current) !== JSON.stringify(next)) persist(next);
    evidence.current.view = result; setView(result); setFresh(true); setRejected(false);
    return result;
  }, [persist]);
  const load = useCallback(async (pageOffset = offset, billOffset = sourceOffset) => {
    const saved = current.current;
    if (!saved || locked.current || reading.current || !alive.current) return null;
    reading.current = true; evidence.current.ready = false; setLoading(true); setFresh(false);
    let result = null;
    try {
      const [summary, page] = await Promise.allSettled([api.anchorPurchaseRecovery.get(saved.batchId), api.anchorPurchaseRecovery.payments(saved.batchId, { limit, offset: pageOffset })]);
      if (!alive.current || current.current?.batchId !== saved.batchId) return null;
      if (summary.status === 'fulfilled') {
        try {
          result = accept(summary.value, saved); setError(null);
          if (saved.submissionVersion != null && recoveryApproved(result)) { setMessage('recoveryApproved'); onChargesChanged?.(); }
        } catch (problem) { setError(problem); setFresh(false); }
      } else { setError(summary.reason); if ([401, 403].includes(summary.reason?.status)) setDenied(true); }
      let itemsValid = false;
      if (page.status === 'fulfilled') {
        try {
          const items = checkedRecoveryItems(page.value, saved.batchId, limit);
          if (result && items.length !== Math.min(limit, Math.max(0, result.totals.considered - pageOffset))) throw failure('recoveryInvalidResponse');
          setRows(items); setRowsError(null); itemsValid = true;
        } catch (problem) { setRows(null); setRowsError(problem); }
      } else { setRows(null); setRowsError(page.reason); if ([401, 403].includes(page.reason?.status)) setDenied(true); }
      let sourcesValid = recoveryDateBasis(result?.batch.dateBasis) !== 'PROVIDER_FEE_DATE';
      if (result && !sourcesValid) {
        try {
          const bills = checkedProviderFeeSources(await api.anchorPurchaseRecovery.providerFees(saved.batchId, { limit: sourceLimit, offset: billOffset }), sourceLimit);
          if (!alive.current || current.current?.batchId !== saved.batchId) return null;
          if (bills.length !== Math.min(sourceLimit, Math.max(0, result.providerFeeScope.debits - billOffset))) throw failure('recoveryInvalidResponse');
          setSources(bills); setSourcesError(null); sourcesValid = true;
        } catch (problem) { setSources(null); setSourcesError(problem); if ([401, 403].includes(problem.status)) setDenied(true); }
      } else { setSources(null); setSourcesError(null); }
      evidence.current.ready = Boolean(result && itemsValid && sourcesValid);
      return result;
    } finally { reading.current = false; if (alive.current) setLoading(false); }
  }, [accept, limit, offset, sourceLimit, sourceOffset, onChargesChanged]);
  useEffect(() => {
    alive.current = true;
    try {
      let saved = readRecoveryIntent(sessionStorage.getItem(storageKey), actor);
      if (saved && !saved.request && saved.dateBasis == null) saved = { ...saved, dateBasis: 'PURCHASE_DATE' };
      const linked = new URLSearchParams(window.location.search).get('purchaseRecoveryBatchId');
      if (validRecoveryId(linked) && !saved?.request && saved?.submissionVersion == null) saved = { actor: String(actor), batchId: linked };
      if (saved) { persist(saved); if (saved.request) setDraft({ from: saved.request.from.replace(/Z$/, ''), to: saved.request.to.replace(/Z$/, ''), feeCode: saved.request.feeCode, dateBasis: recoveryDateBasis(saved.request.dateBasis) }); }
      setReady(true);
    } catch (problem) { setError(problem.code ? problem : failure('recoveryStorageError')); }
    return () => { alive.current = false; };
  }, [actor, persist, storageKey]);
  useEffect(() => { if (ready && visible && locator?.batchId && !denied) load(); }, [ready, visible, locator?.batchId, load, denied]);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const change = () => { setForeground(!document.hidden); setNow(Date.now()); };
    change(); document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  useEffect(() => {
    if (!view || !visible || !foreground) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [view?.batch.id, visible, foreground]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ready || !visible || !foreground || denied || operation || loading || error || rowsError || sourcesError || polls >= 12 || !recoveryNeedsPolling(view)) { setNextCheckAt(null); return; }
    const delay = recoveryPollDelay(view); setNextCheckAt(Date.now() + delay);
    const timer = setTimeout(() => { setPolls(value => value + 1); load(); }, delay);
    return () => clearTimeout(timer);
  }, [ready, visible, foreground, denied, operation, loading, error, rowsError, sourcesError, polls, view, load]);

  const act = async (type, argument) => {
    if (!ready || denied || locked.current || reading.current) return;
    let saved = current.current, body;
    try {
      if (type === 'preview') {
        if (saved && !saved.request) return;
        if (!saved) saved = { actor: String(actor), request: recoveryPreviewRequest(draft, crypto.randomUUID()) };
        saved = { ...saved, batchId: saved.request.requestId }; body = saved.request;
      } else {
        if (!saved || saved.request || !fresh || !view || !rows || rowsError || sourcesError || loading || !evidence.current.ready) return;
        if (type === 'submit') {
          if (saved.submissionVersion == null && (!recoveryMaySubmit(evidence.current.view) || recoveryReviewKey(evidence.current.view) !== argument)) return;
          body = { version: saved.submissionVersion ?? evidence.current.view.batch.version }; saved = { ...saved, submissionVersion: body.version };
        } else {
          if (saved.submissionVersion != null) return;
          if (type === 'confirm') body = recoveryConfirmation(view.batch.version, argument);
          if (type === 'legacy') {
            const item = rows.find(row => row.item.paymentId === argument.paymentId)?.item;
            if (recoveryDateBasis(view.batch.dateBasis) !== 'PROVIDER_FEE_DATE' || view.batch.status !== 'READY' || view.batch.version !== argument.version || !item?.providerFeeProof || item.state !== 'REVIEW' || item.reason !== 'LEGACY_PRIOR_FEE_REVIEW_REQUIRED') return;
            body = legacyPriorFeeReview(view.batch.version, argument.evidenceReference, argument.confirmed);
          }
        }
      }
    } catch (problem) { setError(problem); return; }
    locked.current = true; evidence.current.ready = false; setOperation(type); setError(null); setMessage(null); setFresh(false);
    let caught = null, accepted = null;
    try {
      persist(saved);
      const resource = api.anchorPurchaseRecovery;
      const response = type === 'preview' ? await resource.preview(body) : type === 'submit' ? await resource.submit(saved.batchId, body.version) : type === 'confirm' ? await resource.confirmAccess(saved.batchId, body) : type === 'legacy' ? await resource.confirmNoPriorFee(saved.batchId, argument.paymentId, body) : await resource.checkAccess(saved.batchId);
      if (!alive.current) return;
      accepted = accept(response, saved);
      if (type === 'submit' && !recoveryApproved(accepted) || type === 'confirm' && (accepted.batch.accessConfirmationReference !== body.confirmationReference || accepted.batch.version <= body.version)) throw failure('recoveryUnconfirmed');
      if (type === 'legacy' && accepted.batch.version <= body.version) throw failure('recoveryUnconfirmed');
      setMessage(type === 'submit' ? 'recoveryApproved' : type === 'legacy' ? 'recoveryLegacySaved' : type === 'confirm' ? 'recoveryConfirmationSaved' : type === 'probe' ? 'recoveryProbeDone' : 'recoveryPreviewSaved'); setPolls(0);
    } catch (problem) {
      caught = problem;
      if (alive.current) { setError(problem); setFresh(false); if ([401, 403].includes(problem.status)) setDenied(true); if (type === 'preview' && [400, 422].includes(problem.status)) setRejected(true); }
    } finally {
      locked.current = false;
      if (alive.current) {
        setOperation(null);
        const latest = await load(type === 'preview' ? 0 : offset);
        if (type !== 'preview') onChargesChanged?.();
        if (caught && !(type === 'submit' && recoveryApproved(latest)) && !(type === 'preview' && latest)) {
          if (type === 'submit' && [400, 409, 422].includes(caught.status) && latest?.batch.status === 'READY') {
            try { persist({ actor: String(actor), batchId: saved.batchId, dateBasis: recoveryDateBasis(latest.batch.dateBasis) }); } catch (problem) { setError(problem); return; }
          }
          setError(caught); setMessage('recoveryRefreshBeforeAction');
        }
      }
    }
  };
  const reset = (rejectedOnly = false) => {
    if (locked.current || reading.current || current.current?.submissionVersion != null || current.current?.request && !(rejectedOnly && rejected)) return;
    try { persist(null); evidence.current = { view: null, ready: false }; setView(null); setRows(null); setSources(null); setSourcesError(null); setSourceOffset(0); setFresh(false); setError(null); setRowsError(null); setMessage(null); setOffset(0); setPolls(0); setRejected(false); }
    catch (problem) { setError(problem); }
  };
  const open = batchId => {
    if (!ready || denied || locked.current || reading.current || current.current?.request || current.current?.submissionVersion != null) return;
    if (!validRecoveryId(batchId)) { setError(failure('recoveryInvalidId')); return; }
    try { persist({ actor: String(actor), batchId }); evidence.current = { view: null, ready: false }; setOffset(0); setSourceOffset(0); setSources(null); setSourcesError(null); setView(null); setRows(null); setFresh(false); setError(null); setRowsError(null); setMessage(null); setPolls(0); load(0, 0); }
    catch (problem) { setError(problem); }
  };
  const refresh = () => { setPolls(0); return load(); };
  return { locator, view, rows, sources, sourcesError, sourceOffset, setSourceOffset, sourceLimit, setSourceLimit, draft, setDraft, offset, setOffset, limit, setLimit, ready, fresh, loading, operation, error, rowsError, message, rejected, denied, polls, now, nextCheckAt, foreground, preview: () => act('preview'), submit: key => act('submit', key), checkAccess: () => act('probe'), confirmAccess: reference => act('confirm', reference), confirmNoPriorFee: argument => act('legacy', argument), reset, open, refresh };
}
