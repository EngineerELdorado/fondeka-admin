'use client';

import { useEffect, useId, useState } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import { changeFilterDate, changeFilterTime, dateBoundaryTime, dateFilterMillis, dateFilterParts } from '@/lib/date-filters';
import styles from './DateTimeFilter.module.css';

export default function DateTimeFilter({ id, value = '', onChange, boundary = 'start', timeZone = 'local', label, disabled = false, min, max, step = '1', required = false, 'aria-label': ariaLabel, ...props }) {
  const uid = useId(), { locale } = useLocale();
  const french = String(locale).startsWith('fr');
  const [zoneName, setZoneName] = useState('');
  useEffect(() => { if (timeZone === 'local') setZoneName(Intl.DateTimeFormat().resolvedOptions().timeZone || ''); }, [timeZone]);
  const inputId = id || `date-filter-${uid}`, helpId = `${inputId}-help`;
  const name = ariaLabel || label || (id ? id.replace(/^f-/, '').replace(/([a-z])([A-Z])/g, '$1 $2') : '') || (boundary === 'end' ? french ? 'Fin' : 'End' : french ? 'Début' : 'Start');
  const { date, time } = dateFilterParts(value, boundary);
  const lower = dateFilterParts(min, 'start'), upper = dateFilterParts(max, 'end');
  const emit = (next) => onChange?.({ target: { value: next, id: inputId, name: props.name }, currentTarget: { value: next, id: inputId } });
  let invalid = '';
  if (value) {
    try {
      const timestamp = dateFilterMillis(value, { boundary, timeZone });
      if (min && timestamp < dateFilterMillis(min, { boundary: 'start', timeZone }) || max && timestamp > dateFilterMillis(max, { boundary: 'end', timeZone })) invalid = french ? 'Vérifiez l’ordre des dates et des heures.' : 'Check the order of the dates and times.';
    } catch { invalid = french ? 'Cette date ou heure n’existe pas dans ce fuseau horaire.' : 'This date or time does not exist in this timezone.'; }
  }
  return <span className={styles.field} role="group" aria-label={name}>
    {label ? <label htmlFor={inputId}>{label}</label> : null}
    <span className={styles.inputs}>
      <input {...props} id={inputId} type="date" aria-label={`${name} · date`} aria-describedby={helpId} aria-invalid={Boolean(invalid)} value={date} min={lower.date || undefined} max={upper.date || undefined} disabled={disabled} required={required} onChange={(event) => emit(changeFilterDate(value, event.target.value, boundary))} />
      <input id={`${inputId}-time`} type="time" aria-label={`${name} · ${french ? 'heure' : 'time'}`} aria-describedby={helpId} aria-invalid={Boolean(invalid)} value={time} step={time.includes('.') && step === '1' ? '0.001' : step} disabled={disabled || !date} required={required && Boolean(date)} min={date && date === lower.date ? lower.time : undefined} max={date && date === upper.date ? upper.time : undefined} onChange={(event) => emit(changeFilterTime(value, event.target.value, boundary))} />
    </span>
    <span id={helpId} className={styles.help}>{invalid ? <span role="alert" className={styles.error}>{invalid}</span> : <><span>{timeZone === 'UTC' ? 'UTC' : `${french ? 'Heure locale' : 'Local time'}${zoneName ? ` · ${zoneName}` : ''}`}</span>{date ? <button type="button" className={styles.reset} disabled={disabled} onClick={() => emit(changeFilterTime(value, dateBoundaryTime(boundary), boundary))}>{boundary === 'end' ? french ? 'Fin de journée' : 'End of day' : french ? 'Minuit' : 'Midnight'}</button> : null}</>}</span>
  </span>;
}
