'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import styles from './ExportProgress.module.css';

const finished = new Set(['COMPLETED', 'READY', 'FAILED', 'EXPIRED', 'CANCELED', 'CANCELLED']);
export const elapsedExportTime = milliseconds => {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000)), minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60);
  return hours ? `${hours}:${String(minutes % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}` : `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
};

// Presentation only: time is elapsed time, never an estimated completion
// percentage. Status, row counts and polling state come from the caller.
export default function ExportProgress({ status = 'REQUESTING', checking = false, paused = false, autoChecking = false, nextCheckDelayMs = null, readCount = 0, createdAt = null, rowCount = null, format = '', visible = true, runKey = '', destination = 'download' }) {
  const { locale } = useLocale(), fr = locale?.startsWith('fr'), text = (en, french) => fr ? french : en;
  const started = useRef(Date.now()), [now, setNow] = useState(Date.now), [nextCheckAt, setNextCheckAt] = useState(null), [foreground, setForeground] = useState(true);
  const active = !finished.has(status), immediate = status === 'REQUESTING', unconfirmed = status === 'UNCONFIRMED', submitting = status === 'SUBMITTING';
  const queued = status === 'QUEUED', generating = ['PROCESSING', 'RUNNING'].includes(status);
  useEffect(() => { started.current = Date.now(); setNow(Date.now()); }, [runKey]);
  useEffect(() => {
    const change = () => { setForeground(!document.hidden); setNow(Date.now()); };
    change(); document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  useEffect(() => {
    if (!active || !visible || !foreground) return;
    setNow(Date.now()); const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active, visible, foreground]);
  useEffect(() => {
    setNextCheckAt(active && autoChecking && !checking && !paused && Number.isFinite(nextCheckDelayMs) ? Date.now() + nextCheckDelayMs : null);
  }, [active, autoChecking, checking, paused, nextCheckDelayMs, readCount, status, visible]);
  if (!active || !visible) return null;
  const title = unconfirmed ? text('Submission awaiting confirmation', 'Confirmation de la demande en attente') : submitting ? text('Starting export', 'Démarrage de l’export') : queued ? text('Export queued', 'Export en attente') : generating ? text('Generating your file', 'Génération du fichier') : immediate ? destination === 'preview' ? text('Preparing document preview', 'Préparation de l’aperçu du document') : text('Preparing your download', 'Préparation du téléchargement') : text('Waiting for export status', 'En attente de l’état de l’export');
  const description = unconfirmed ? text('Retry the saved submission to confirm its outcome.', 'Réessayez la demande enregistrée pour confirmer son résultat.') : submitting ? text('Sending your export request.', 'Envoi de la demande d’export.') : queued ? text('Waiting for the export worker to begin.', 'En attente du démarrage par le serveur.') : generating ? text('The server is preparing your export.', 'Le serveur prépare votre export.') : immediate ? destination === 'preview' ? text('The preview will open when the document is prepared.', 'L’aperçu s’ouvrira lorsque le document sera prêt.') : text('The file will download when the server finishes preparing it.', 'Le fichier sera téléchargé dès que le serveur aura terminé sa préparation.') : text('Check the saved job to see its current status.', 'Vérifiez la tâche enregistrée pour consulter son état.');
  const steps = immediate ? [text('Preparing', 'Préparation'), destination === 'preview' ? text('Preview', 'Aperçu') : text('Download', 'Téléchargement')] : [text('Requested', 'Demandé'), text('Queued', 'En attente'), text('Generating', 'Génération'), text('Ready', 'Prêt')];
  const currentStep = immediate || submitting || unconfirmed ? 0 : queued ? 1 : generating ? 2 : 0;
  const beginning = Date.parse(createdAt), duration = now - (Number.isFinite(beginning) ? beginning : started.current);
  const waiting = nextCheckAt == null ? null : Math.max(0, Math.ceil((nextCheckAt - now) / 1000));
  const moving = !paused && !unconfirmed;
  return <section className={`${styles.progress} ${moving ? '' : styles.paused}`} aria-label={text('Export progress', 'Progression de l’export')}>
    <div className={styles.heading}><span className={styles.activity} aria-hidden="true">{moving ? <span className={styles.spinner} /> : <span className={styles.pauseIcon}>Ⅱ</span>}</span><div><strong role="status" aria-live="polite">{paused ? text('Last status: ', 'Dernier état : ') : ''}{title}{format ? <span className={styles.format}>{format}</span> : null}</strong><p>{description}</p></div></div>
    <div className={styles.track} role="progressbar" aria-label={title} aria-valuetext={paused ? text('Automatic checks paused', 'Vérifications automatiques en pause') : title}><span /></div>
    <ol className={styles.steps} aria-label={text('Export stages', 'Étapes de l’export')}>{steps.map((step, index) => <li key={step} aria-current={index === currentStep ? 'step' : undefined} className={index < currentStep ? styles.done : index === currentStep ? styles.current : ''}><span aria-hidden="true">{index < currentStep ? '✓' : index + 1}</span>{step}</li>)}</ol>
    <div className={styles.meta} aria-live="off"><span>{text('Elapsed', 'Durée écoulée')} <b>{elapsedExportTime(duration)}</b></span>{Number.isSafeInteger(rowCount) && rowCount >= 0 && <span>{rowCount.toLocaleString(locale)} {text('rows processed', 'lignes traitées')}</span>}<span className={styles.update}>{paused ? text('Automatic checks paused · check progress manually', 'Vérifications en pause · vérifiez manuellement') : checking ? text('Checking for updates…', 'Vérification des mises à jour…') : waiting != null ? waiting ? text(`Next check in ${waiting}s`, `Prochaine vérification dans ${waiting} s`) : text('Next check shortly', 'Prochaine vérification imminente') : immediate || submitting ? text('Please keep this window open', 'Gardez cette fenêtre ouverte') : unconfirmed ? text('Original request saved', 'Demande initiale conservée') : text('Check progress for an update', 'Vérifiez l’avancement pour une mise à jour')}</span></div>
  </section>;
}

export function ReportExportProgress({ intent, job, operation, error, autoPaused, reads, delay, visible = true, expired = false, format = 'PDF' }) {
  return <ExportProgress runKey={intent?.key || ''} status={expired ? 'EXPIRED' : job?.status || (operation === 'submit' ? 'SUBMITTING' : intent?.jobId ? 'WAITING' : 'UNCONFIRMED')} checking={operation === 'check'} paused={Boolean(intent?.jobId && (autoPaused || error) && operation !== 'check')} autoChecking={Boolean(intent?.jobId && !operation && !error && !autoPaused && reads < 12)} readCount={reads} nextCheckDelayMs={delay} createdAt={job?.createdAt} visible={visible} format={format} />;
}
