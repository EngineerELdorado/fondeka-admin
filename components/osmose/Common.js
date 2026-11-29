'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './Osmose.module.css';

export function useOsmoseMounted() {
  const ref = useRef(false);
  useEffect(() => { ref.current = true; return () => { ref.current = false; }; }, []);
  return ref;
}
export function useOsmoseClock(active = true) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const owner = typeof document === 'undefined' ? null : document;
    tick();
    const timer = setInterval(tick, 1000);
    owner?.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); owner?.removeEventListener('visibilitychange', tick); };
  }, [active]);
  return now;
}
export function OsmoseFacts({ rows }) {
  return <dl className={styles.facts}>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value == null || value === '' ? '—' : value}</dd></div>)}</dl>;
}
export function osmoseDate(value, locale, timeZone = 'UTC') {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium', ...(timeZone === 'local' ? {} : { timeZone }) });
  const zone = timeZone === 'local' ? ` · ${formatter.resolvedOptions().timeZone}` : ` ${timeZone}`;
  return formatter.format(new Date(value)) + zone;
}
