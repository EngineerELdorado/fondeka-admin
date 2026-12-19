'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { batchMaySubmit, batchNeedsPolling, checkedMaintenanceBatch, checkedMaintenanceCards, currentMaintenanceMonth, maintenancePollDelay, maintenancePreviewRequest, maintenanceRecoveryKey, readMaintenanceRecovery, validMaintenanceId } from '@/lib/anchor-maintenance';

const failure = code => Object.assign(new Error(code), { code });
const approved = view => ['SUBMITTED', 'QUEUED'].includes(view?.batch.status);

export default function useMaintenanceBatch({ actor, settings, onChargesChanged, visible = true }) {
  const [locator, setLocator] = useState(null), [view, setView] = useState(null), [rows, setRows] = useState(null);
  const [draft, setDraft] = useState(() => ({ month: currentMaintenanceMonth(), feeCode: 'MONTHLY_MAINTENANCE' }));
  const [offset, setOffset] = useState(0), [limit, setLimit] = useState(50), [loading, setLoading] = useState(false), [operation, setOperation] = useState(null);
  const [error, setError] = useState(null), [cardsError, setCardsError] = useState(null), [message, setMessage] = useState(null), [ready, setReady] = useState(false), [denied, setDenied] = useState(false);
  const [polls, setPolls] = useState(0), [now, setNow] = useState(Date.now), [nextCheckAt, setNextCheckAt] = useState(null), [foreground, setForeground] = useState(true);
  const alive = useRef(true), current = useRef(null), locked = useRef(false), reading = useRef(false), sequence = useRef(0);
  const storageKey = maintenanceRecoveryKey(actor);
  const persist = useCallback(next => {
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { throw failure('batchStorageError'); }
    current.current = next;setLocator(next);
  }, [storageKey]);
  const accept = useCallback((result, saved) => {
    const checked = checkedMaintenanceBatch(result, saved.batchId, saved.request);
    const next = { ...saved, batchId: checked.batch.id };
    if (approved(checked)) delete next.submissionVersion;
    if (JSON.stringify(next) !== JSON.stringify(current.current)) persist(next);
    setView(checked);
    return checked;
  }, [persist]);
  const load = useCallback(async (pageOffset = offset) => {
    const saved = current.current;
    if (!saved?.batchId || locked.current || reading.current || !alive.current) return null;
    reading.current = true;const id = ++sequence.current;setLoading(true);
    const [summary, cards] = await Promise.allSettled([api.anchorMaintenanceBatches.get(saved.batchId), api.anchorMaintenanceBatches.cards(saved.batchId, { limit, offset: pageOffset })]);
    let result = null;
    try {
      if (!alive.current || id !== sequence.current) return null;
      if (summary.status === 'fulfilled') {
        try { result = accept(summary.value, saved);setError(null);if (saved.submissionVersion != null && approved(result)) { setMessage('batchApproved');onChargesChanged?.(); } }
        catch (problem) { setError(problem); }
      } else { setError(summary.reason);if ([401, 403].includes(summary.reason?.status)) setDenied(true); }
      if (cards.status === 'fulfilled') {
        try { const items = checkedMaintenanceCards(cards.value, saved.batchId, limit);if (result && items.length !== Math.min(limit, Math.max(0, result.totals.cardsConsidered - pageOffset))) throw failure('invalidBatchResponse');setRows(items);setCardsError(null); }
        catch (problem) { setRows(null);setCardsError(problem); }
      } else { setRows(null);setCardsError(cards.reason);if ([401, 403].includes(cards.reason?.status)) setDenied(true); }
      return result;
    } finally { reading.current = false;if (alive.current && id === sequence.current) setLoading(false); }
  }, [accept, limit, offset, onChargesChanged]);

  useEffect(() => {
    alive.current = true;
    try {
      let saved = readMaintenanceRecovery(sessionStorage.getItem(storageKey), actor);
      const linked = new URLSearchParams(window.location.search).get('maintenanceBatchId');
      if (linked && validMaintenanceId(linked) && saved?.submissionVersion == null && !(saved?.request && !saved.batchId)) saved = { actor, batchId: linked };
      if (saved) { persist(saved);if (saved.request) setDraft({ month: saved.request.month, feeCode: saved.request.feeCode }); }
      setReady(true);
    } catch (problem) { setError(problem.code ? problem : failure('batchStorageError')); }
    return () => { alive.current = false; };
  }, [actor, persist, storageKey]);
  useEffect(() => { if (ready && locator?.batchId && !denied && visible) load(); }, [ready, locator?.batchId, load, settings?.version, denied, visible]);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const change = () => { setForeground(!document.hidden);setNow(Date.now()); };
    change();document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  useEffect(() => {
    if (!view || !foreground || !visible) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [view?.batch.id, foreground, visible]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ready || denied || operation || loading || error || cardsError || !foreground || !visible || polls >= 12 || !batchNeedsPolling(view)) { setNextCheckAt(null);return; }
    const delay = maintenancePollDelay(view);setNextCheckAt(Date.now() + delay);
    const timer = setTimeout(() => { setPolls(value => value + 1);load(); }, delay);
    return () => clearTimeout(timer);
  }, [ready, denied, operation, loading, error, cardsError, foreground, polls, view, load, visible]);

  const preview = async () => {
    if (!ready || denied || locked.current || reading.current || !current.current?.request && settings?.maintenanceMode !== 'MANUAL') return;
    const saved = current.current;
    if (saved?.batchId) return;
    locked.current = true;setOperation('preview');setError(null);setMessage(null);
    let obtained = false;
    try {
      const next = saved?.request ? saved : { actor, request: maintenancePreviewRequest(draft, crypto.randomUUID()) };
      if (!saved?.request) persist(next);
      const result = await api.anchorMaintenanceBatches.preview(next.request);
      if (!alive.current) return;
      accept(result, next);setPolls(0);setRows(null);setOffset(0);obtained = true;
    } catch (problem) { if (alive.current) { setError(problem);if ([401, 403].includes(problem.status)) setDenied(true); } }
    finally { locked.current = false;if (alive.current) { setOperation(null);if (obtained) await load(0); } }
  };
  const submit = async reviewedVersion => {
    const saved = current.current;
    if (!ready || denied || !saved?.batchId || locked.current || reading.current) return;
    if (saved.submissionVersion == null && (!batchMaySubmit(view, settings) || view.batch.version !== reviewedVersion || error || cardsError || !rows)) return;
    const version = saved.submissionVersion ?? reviewedVersion;
    if (!Number.isSafeInteger(version) || version < 0) return;
    locked.current = true;setOperation('submit');setError(null);setMessage(null);
    let problem = null;
    try {
      const next = { ...saved, submissionVersion: version };persist(next);
      const response = await api.anchorMaintenanceBatches.submit(saved.batchId, version);
      if (!alive.current) return;
      if (!approved(response)) throw failure('batchUnconfirmed');
      accept(response, next);setMessage('batchApproved');setPolls(0);onChargesChanged?.();
    } catch (caught) { problem = caught;if (alive.current) { setError(caught);if ([401, 403].includes(caught.status)) setDenied(true); } }
    finally {
      locked.current = false;
      if (alive.current) {
        setOperation(null);
        const result = await load();
        if (problem && !approved(result)) {
          if ([400, 409, 422].includes(problem.status) && result?.batch.status === 'READY') {
            try { const next = { ...current.current };delete next.submissionVersion;persist(next); } catch (storageProblem) { setError(storageProblem);return; }
          }
          setError(problem);
        }
      }
    }
  };
  const reset = () => {
    if (locked.current || reading.current || current.current?.submissionVersion != null) return;
    try { sessionStorage.removeItem(storageKey);current.current = null;setLocator(null);sequence.current++;setView(null);setRows(null);setError(null);setCardsError(null);setMessage(null);setOffset(0);setPolls(0); }
    catch { setError(failure('batchStorageError')); }
  };
  const open = async batchId => {
    if (!ready || denied || locked.current || reading.current || current.current?.submissionVersion != null || current.current?.request && !current.current.batchId) return;
    if (!validMaintenanceId(batchId)) { setError(failure('invalidBatchId'));return; }
    try { persist({ actor, batchId });sequence.current++;setView(null);setRows(null);setError(null);setCardsError(null);setMessage(null);setOffset(0);setPolls(0);await load(0); }
    catch (problem) { setError(problem); }
  };
  const discardRejectedPreview = () => { if ([400, 422].includes(error?.status) && !current.current?.batchId) reset(); };
  const refresh = async () => { setPolls(0);return load(); };
  return { locator, view, rows, draft, setDraft, offset, setOffset, limit, setLimit, loading, operation, error, cardsError, message, ready, denied, polls, now, nextCheckAt, foreground, preview, submit, reset, open, refresh, discardRejectedPreview };
}
