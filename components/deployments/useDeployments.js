'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { checkedDeployment, checkedDeploymentEvents, checkedDeploymentHistory, checkedDeploymentStatus, deploymentMatchesIntent, deploymentPollDelay, deploymentReason, deploymentStorageKey, deploymentTerminal, deploymentUuid, readDeploymentState } from '@/lib/deployments';

const failure = code => Object.assign(new Error(), { code });
export default function useDeployments(actor) {
  const [status, setStatus] = useState(null), [statusFresh, setStatusFresh] = useState(false), [statusError, setStatusError] = useState(null);
  const [history, setHistory] = useState(null), [historyError, setHistoryError] = useState(null), [offset, setOffset] = useState(0);
  const [saved, setSaved] = useState({ actor, selectedId: null, intent: null }), [storageError, setStorageError] = useState(null), [ready, setReady] = useState(false);
  const [view, setView] = useState(null), [events, setEvents] = useState([]), [detailError, setDetailError] = useState(null), [eventsError, setEventsError] = useState(null), [moreEvents, setMoreEvents] = useState(false);
  const [draft, setDraft] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(false), [reading, setReading] = useState(false), [denied, setDenied] = useState(false), [message, setMessage] = useState(null), [writeError, setWriteError] = useState(null);
  const [hidden, setHidden] = useState(false), [unavailable, setUnavailable] = useState(false);
  const alive = useRef(true), deniedRef = useRef(false), current = useRef(saved), currentStatus = useRef(null), currentView = useRef(null), cursor = useRef('0');
  const storageBlocked = useRef(false);
  const conflicting = useRef(false);
  const selection = useRef(0), statusSequence = useRef(0), historySequence = useRef(0), readingLock = useRef(false), writingLock = useRef(false), stopMissing = useRef(false), historyOffset = useRef(0);
  const key = deploymentStorageKey(actor), limit = 20;
  const invalidateReads = useCallback(() => { selection.current++; statusSequence.current++; historySequence.current++; }, []);
  const persist = useCallback(next => {
    if (storageBlocked.current) throw failure('storageUnreadable');
    try { sessionStorage.setItem(key, JSON.stringify(next)); }
    catch { throw failure('storageError'); }
    current.current = next; setSaved(next); setStorageError(null);
  }, [key]);
  const deny = useCallback(problem => {
    if (![401, 403].includes(problem?.status)) return false;
    deniedRef.current = true; setDenied(true); setStatus(null); setHistory(null); setView(null); setEvents([]); setStatusFresh(false); return true;
  }, []);
  const readStatus = useCallback(async () => {
    if (!alive.current || deniedRef.current) return null;
    const request = ++statusSequence.current;
    try {
      const result = checkedDeploymentStatus(await api.deployments.status());
      if (!alive.current || deniedRef.current || request !== statusSequence.current) return null;
      currentStatus.current = result; setStatus(result); setStatusFresh(true); setStatusError(null); return result;
    } catch (problem) {
      if (alive.current && request === statusSequence.current) { deny(problem); setStatusFresh(false); setStatusError(problem); }
      return null;
    }
  }, [deny]);
  const readHistory = useCallback(async () => {
    if (!alive.current || !currentStatus.current?.enabled || deniedRef.current) return null;
    const request = ++historySequence.current, pageOffset = historyOffset.current;
    try {
      const result = checkedDeploymentHistory(await api.deployments.list({ limit, offset: pageOffset }), limit, pageOffset);
      if (!alive.current || deniedRef.current || request !== historySequence.current) return null;
      setHistory(result); setHistoryError(null); return result;
    } catch (problem) { if (alive.current && request === historySequence.current) { deny(problem); setHistoryError(problem); setHistory(null); } return null; }
  }, [deny]);
  const readSelected = useCallback(async id => {
    if (!alive.current || !id || deniedRef.current || readingLock.current) return null;
    readingLock.current = true; setReading(true);
    const ticket = selection.current;
    const active = () => alive.current && !deniedRef.current && selection.current === ticket && current.current.selectedId === id;
    let result;
    try {
      result = checkedDeployment(await api.deployments.get(id), id);
      if (!active()) return null;
      if (current.current.intent?.id === id) {
        if (!deploymentMatchesIntent(result, current.current.intent, actor)) { conflicting.current = true; throw Object.assign(failure('conflict'), { status: 409 }); }
        persist({ actor, selectedId: id, intent: null }); conflicting.current = false; setMessage('recovered'); setWriteError(null);
      }
      const wasTerminal = deploymentTerminal(currentView.current);
      currentView.current = result; setView(result); setDetailError(null); setUnavailable(false); stopMissing.current = false;
      setHistory(previous => previous ? { ...previous, items: previous.items.map(row => row.id === id ? result : row) } : previous);
      try {
        let backlog = false;
        for (let page = 0; page < 10; page++) {
          const batch = checkedDeploymentEvents(await api.deployments.events(id, cursor.current), cursor.current);
          if (!active()) return null;
          if (!batch.items.length) { backlog = false; break; }
          cursor.current = batch.cursor;
          setEvents(previous => [...previous, ...batch.items]); backlog = true;
        }
        setMoreEvents(backlog); setEventsError(null);
      } catch (problem) { if (active()) { deny(problem); setEventsError(problem); setMoreEvents(true); setUnavailable(true); } }
      if (active() && deploymentTerminal(result) && !wasTerminal) { await readStatus(); await readHistory(); }
      return result;
    } catch (problem) {
      if (active()) {
        deny(problem); setDetailError(problem?.status === 404 && current.current.intent ? failure('missing') : problem); setUnavailable(true);
        stopMissing.current = problem?.status === 404 && !current.current.intent;
      }
      return null;
    } finally { readingLock.current = false; if (alive.current) setReading(false); }
  }, [actor, deny, persist, readHistory, readStatus]);
  const select = useCallback(async (id, automatic = false) => {
    if (!alive.current || !deploymentUuid(id) || writingLock.current || current.current.intent && current.current.intent.id !== id || deniedRef.current) return;
    if (current.current.selectedId !== id || !currentView.current) {
      selection.current++; cursor.current = '0'; currentView.current = null; stopMissing.current = false;
      setView(null); setEvents([]); setMoreEvents(false); setEventsError(null); setDetailError(null);
      const next = { ...current.current, selectedId: id };
      try { persist(next); } catch (problem) { current.current = next; setSaved(next); setStorageError(problem); }
    }
    if (!automatic) setMessage(null);
    return readSelected(id);
  }, [persist, readSelected]);
  const refresh = useCallback(async () => {
    if (!alive.current || deniedRef.current || writingLock.current) return;
    setLoading(true);
    try {
      const result = await readStatus();
      if (!result?.enabled || deniedRef.current) return;
      const list = await readHistory();
      if (!alive.current || deniedRef.current) return;
      const id = current.current.intent?.id || current.current.selectedId || list?.items[0]?.id;
      if (id) await select(id, true);
    } finally { if (alive.current) setLoading(false); }
  }, [readHistory, readStatus, select]);
  useEffect(() => {
    alive.current = true;
    try {
      const next = readDeploymentState(sessionStorage.getItem(key), actor);
      const linked = new URLSearchParams(window.location.search).get('deploymentId');
      if (!next.intent && deploymentUuid(linked)) next.selectedId = linked;
      current.current = next; setSaved(next); if (next.intent) setDraft(next.intent.reason);
    } catch (problem) { storageBlocked.current = true; setStorageError(problem); }
    setReady(true); void refresh();
    return () => { alive.current = false; invalidateReads(); };
  }, [actor, key, refresh, invalidateReads]);
  useEffect(() => {
    const update = () => setHidden(Boolean(document.hidden));
    update(); document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  const shouldPoll = ready && !denied && !busy && !loading && !reading && (statusError || status?.enabled !== false && saved.selectedId && !stopMissing.current && (saved.intent || !deploymentTerminal(view) || moreEvents));
  const delay = deploymentPollDelay(hidden, unavailable || Boolean(statusError));
  useEffect(() => {
    if (!shouldPoll) return;
    const timer = setTimeout(async () => {
      const result = await readStatus();
      if (result?.enabled && alive.current && !deniedRef.current) {
        const list = statusError ? await readHistory() : null;
        const id = current.current.selectedId || list?.items[0]?.id;
        if (id) await select(id, true);
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [shouldPoll, delay, view, events, statusError, readStatus, readHistory, select]);
  const acceptRequest = async (result, intent) => {
    const value = checkedDeployment(result, intent.id);
    if (!deploymentMatchesIntent(value, intent, actor)) { conflicting.current = true; throw Object.assign(failure('conflict'), { status: 409 }); }
    if (!alive.current || deniedRef.current) return;
    persist({ actor, selectedId: intent.id, intent: null }); conflicting.current = false; currentView.current = value; setView(value); setMessage('queued'); setWriteError(null);
  };
  const postIntent = async intent => {
    try {
      const result = await api.deployments.trigger(intent.id, intent.reason);
      await acceptRequest(result, intent);
    } catch (problem) {
      if (!alive.current || deny(problem)) return;
      if (problem.status === 400) {
        try { persist({ actor, selectedId: intent.id, intent: null }); } catch (storageProblem) { setStorageError(storageProblem); }
        stopMissing.current = true; setWriteError(problem); return;
      }
      if (problem.status === 409) conflicting.current = true;
      setWriteError(problem.status === 409 ? failure('conflict') : failure('uncertain'));
      await readSelected(intent.id);
      return;
    }
    if (alive.current && !deniedRef.current) { await readHistory(); await readSelected(intent.id); }
  };
  const request = async () => {
    if (writingLock.current || deniedRef.current || !ready || storageError || !statusFresh || !status?.enabled || current.current.intent) return;
    writingLock.current = true; setBusy(true); setWriteError(null); setMessage(null);
    try {
      const intent = { id: crypto.randomUUID(), reason: deploymentReason(draft) };
      persist({ actor, selectedId: intent.id, intent });
      selection.current++; cursor.current = '0'; currentView.current = null; setView(null); setEvents([]); setEventsError(null); setDetailError(null); setMoreEvents(false); stopMissing.current = false;
      await postIntent(intent);
    } catch (problem) { if (alive.current) { setWriteError(problem); if (problem.code === 'storageError') setStorageError(problem); } }
    finally { writingLock.current = false; if (alive.current) setBusy(false); }
  };
  const retry = async () => {
    if (writingLock.current || readingLock.current || conflicting.current || deniedRef.current || !statusFresh || !status?.enabled || !current.current.intent) return;
    writingLock.current = true; setBusy(true);
    try {
      const intent = current.current.intent;
      await readSelected(intent.id);
      if (alive.current && !deniedRef.current && !conflicting.current && current.current.intent?.id === intent.id) await postIntent(intent);
    } finally { writingLock.current = false; if (alive.current) setBusy(false); }
  };
  const page = async next => {
    if (writingLock.current || loading || reading || deniedRef.current) return;
    historyOffset.current = Math.max(0, next); setOffset(historyOffset.current); setLoading(true);
    try { await readHistory(); } finally { if (alive.current) setLoading(false); }
  };
  return { status, statusFresh, statusError, history, historyError, offset, limit, saved, storageError, ready, view, events, detailError, eventsError, moreEvents, draft, setDraft, busy, loading, reading, denied, message, writeError, hidden, delay, conflict: conflicting.current, polling: Boolean(shouldPoll), refresh, select, page, request, retry, checkSaved: () => readSelected(current.current.intent?.id) };
}
