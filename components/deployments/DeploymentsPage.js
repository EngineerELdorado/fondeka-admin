'use client';

import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { deploymentAccess, deploymentRunbook, deploymentStatuses, deploymentTerminal, deploymentTone, deploymentWorkflowUrl } from '@/lib/deployments';
import useDeployments from './useDeployments';
import styles from './deployments.module.css';

const useCopy = () => { const { t, locale } = useLocale(); return { locale, text: (key, vars) => t(`deployments.${key}`, vars) }; };
const date = (value, locale) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString(locale) : '—';
function Notice({ children, error = false }) { return children ? <div className={error ? styles.error : styles.notice} role={error ? 'alert' : 'status'}>{children}</div> : null; }
function Failure({ problem, fallback = 'unavailable' }) {
  const { text } = useCopy();
  if (!problem) return null;
  const known = ['invalidReason', 'invalidResponse', 'unconfirmed', 'storageError', 'storageUnreadable', 'missing', 'uncertain', 'conflict'];
  return <Notice error>{known.includes(problem.code) ? text(problem.code) : problem.name === 'AbortError' ? text(fallback) : problem.message || text(fallback)}</Notice>;
}
export function DeploymentStatus({ status }) {
  const { text } = useCopy();
  return <span className={styles.badge} data-tone={deploymentTone(status)}>{deploymentStatuses.includes(status) ? text(`status_${status}`) : status || '—'}</span>;
}
function Values({ rows }) {
  return <dl className={styles.values}>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}</dl>;
}
function WorkflowLink({ url }) {
  const { text } = useCopy(), href = deploymentWorkflowUrl(url);
  return href ? <a className={styles.link} href={href} target="_blank" rel="noreferrer">{text('workflow')} ↗</a> : null;
}
export default function DeploymentsPage() {
  const { adminProfile, session, adminProfileLoading } = useAuth(), { text } = useCopy();
  if (!deploymentAccess(adminProfile, session)) return <div className="card" role="status">{adminProfileLoading ? text('loading') : text('denied')}</div>;
  return <DeploymentsWorkspace key={adminProfile.id} actor={String(adminProfile.id)} />;
}
export function DeploymentsWorkspace({ actor }) {
  const { text, locale } = useCopy(), work = useDeployments(actor), { status, view, saved } = work;
  const working = work.busy || work.loading || work.reading;
  const triggerDisabled = !work.ready || working || work.denied || !work.statusFresh || !status?.enabled || Boolean(work.storageError);
  return <main className={styles.page}>
    <header className={styles.header}><div><span className={styles.eyebrow}>DIGITALOCEAN · SUPER_ADMIN</span><h1>{text('title')}</h1><p>{text('help')}</p></div><div className={styles.actions}><a className={styles.link} href={deploymentRunbook} target="_blank" rel="noreferrer">{text('runbook')} ↗</a><button type="button" className="btn-neutral" disabled={working || work.denied} onClick={work.refresh}>{text('refresh')}</button></div></header>
    {work.denied ? <Notice error>{text('accessDenied')}</Notice> : <>
      <Failure problem={work.statusError} /><Failure problem={work.storageError} />
      {!status && work.loading ? <p role="status">{text('loading')}</p> : null}
      {status?.enabled === false ? <Notice>{text('disabled')}</Notice> : null}
      {status ? <section className={`card ${styles.section}`} aria-label={text('serving')}><div className={styles.sectionHead}><h2>{text('serving')}</h2><span className={styles.fixedBranch}>main</span></div>
        <Values rows={[[text('revision'), <code key="revision">{status.active?.revision || '—'}</code>], [text('slot'), status.active?.candidateSlot], [text('image'), <code key="image">{status.active?.image || '—'}</code>], [text('pending'), status.pendingCount], [text('automatic'), status.automaticDeploymentConfigured == null ? text('unknown') : text(status.automaticDeploymentConfigured ? 'configured' : 'notConfigured')], [text('workers'), status.workerActivation === 'blocked' ? text('workersBlocked') : status.workerActivation || text('unknown')], [text('schema'), status.schemaReleaseOwner]]} />
      </section> : null}
      <section className={`card ${styles.section}`} aria-label={text('request')}><h2>{text(saved.intent ? 'saved' : 'request')}</h2>
        <form className={styles.form} onSubmit={event => { event.preventDefault(); if (!saved.intent) work.request(); }}>
          <label htmlFor="deployment-reason">{text('reason')}</label><textarea id="deployment-reason" name="reason" rows={3} minLength={1} maxLength={500} required value={saved.intent?.reason ?? work.draft} readOnly={Boolean(saved.intent) || work.busy} disabled={!work.ready || work.denied} aria-describedby="deployment-reason-help" onChange={event => work.setDraft(event.target.value)} />
          <p id="deployment-reason-help" className={styles.hint}>{text(saved.intent ? 'savedHelp' : 'reasonHelp')}</p>
          {saved.intent ? <><div className={styles.savedIntent}><span>{text('requestId')}</span><code>{saved.intent.id}</code></div><div className={styles.actions}><button type="button" className="btn-neutral" disabled={working || !status?.enabled || !work.statusFresh} onClick={work.checkSaved}>{text('checkSaved')}</button><button type="button" className="btn-primary" disabled={triggerDisabled || work.conflict} onClick={work.retry}>{text(work.busy ? 'queueing' : 'retry')}</button></div></> : <button type="submit" className="btn-primary" disabled={triggerDisabled || !work.draft.trim()}>{text(work.busy ? 'queueing' : 'queue')}</button>}
        </form>
        <Failure problem={work.writeError} />{work.message ? <Notice>{text(work.message)}</Notice> : null}
      </section>
      {status?.enabled ? <>
        <section className={`card ${styles.section}`} aria-label={text('history')}><div className={styles.sectionHead}><h2>{text('history')}</h2><span className={styles.hint}>{text('page', { page: work.offset / work.limit + 1 })}</span></div><Failure problem={work.historyError} />
          <div className={styles.history}>{work.history?.items.map(row => <button type="button" className={styles.historyRow} data-selected={saved.selectedId === row.id} disabled={working || Boolean(saved.intent)} key={row.id} onClick={() => work.select(row.id)}><div><DeploymentStatus status={row.status} /><strong><code>{row.revision?.slice(0, 12) || row.id}</code></strong><span>{row.actor || '—'} · {date(row.createdAt, locale)}</span></div><p>{row.reason || '—'}</p><small>{text(row.kind === 'PUSH' ? 'kind_PUSH' : row.kind === 'ADMIN' ? 'kind_ADMIN' : 'details')} →</small></button>)}</div>
          {work.history && !work.history.items.length ? <p className={styles.hint}>{text('empty')}</p> : null}
          <div className={styles.actions}><button type="button" className="btn-neutral btn-sm" disabled={working || !work.offset} onClick={() => work.page(work.offset - work.limit)}>{text('previous')}</button><button type="button" className="btn-neutral btn-sm" disabled={working || !work.history?.hasMore} onClick={() => work.page(work.offset + work.limit)}>{text('next')}</button><span className={styles.hint}>{text('historyHelp')}</span></div>
        </section>
        <Failure problem={work.detailError} />
        {view ? <DeploymentDetails work={work} /> : !work.reading ? <p className={styles.hint}>{text('pendingSelection')}</p> : null}
      </> : null}
    </>}
  </main>;
}
export function DeploymentDetails({ work }) {
  const { text, locale } = useCopy(), { view } = work;
  const workflow = deploymentWorkflowUrl(view.workflowUrl);
  return <section className={`card ${styles.section}`} aria-label={text('progress')}>
    <div className={styles.sectionHead}><h2>{text('progress')}</h2><DeploymentStatus status={view.status} /></div>
    <div className={styles.progress} data-tone={deploymentTone(view.status)}><div><span>{text('phase')}</span><strong>{view.progressPercent == null ? '—' : `${view.progressPercent}%`}</strong></div>{view.progressPercent != null ? <progress max={100} value={view.progressPercent} aria-label={text('progress')} /> : null}<p className={styles.hint}>{text('phaseHelp')}</p></div>
    {['MANUAL_INTERVENTION', 'DRAIN_BLOCKED'].includes(view.status) ? <Notice>{text('attention')} <a className={styles.link} href={deploymentRunbook} target="_blank" rel="noreferrer">{text('runbook')} ↗</a></Notice> : view.status === 'DISPATCH_UNCERTAIN' ? <Notice>{text('dispatchUncertain')}</Notice> : ['SUPERSEDED', 'CANCELLED'].includes(view.status) ? <Notice>{text('superseded')}</Notice> : null}
    <Values rows={[[text('requestId'), <code key="id">{view.id}</code>], [text('revision'), <code key="revision">{view.revision || '—'}</code>], [text('requestedBy'), view.actor], [text('reason'), view.reason], [text('created'), date(view.createdAt, locale)], [text('updated'), date(view.updatedAt, locale)], [text('slot'), view.activeSlot], [text('candidate'), view.candidateSlot], [text('image'), <code key="image">{view.image || '—'}</code>], [text('heroku'), view.herokuRelease ? `#${view.herokuRelease.version ?? '—'} · ${view.herokuRelease.id || '—'}` : '—'], [text('errorCode'), view.errorCode]]} />
    {workflow ? <WorkflowLink url={workflow} /> : null}
    {view.buildJobs?.length ? <div className={styles.section}><h3>{text('build')}</h3>{view.buildJobs.map((job, index) => <details className={styles.job} key={`${job.name}-${index}`}><summary><strong>{job.name || '—'}</strong><span>{job.status || '—'}{job.conclusion ? ` · ${job.conclusion}` : ''}</span></summary><Values rows={[[text('started'), date(job.started_at, locale)], [text('completed'), date(job.completed_at, locale)]]} /><ol className={styles.steps}>{Array.isArray(job.steps) ? job.steps.map((step, at) => <li key={`${step.number}-${at}`}><span>{step.name || '—'}</span><small>{step.status || '—'}{step.conclusion ? ` · ${step.conclusion}` : ''}</small></li>) : null}</ol></details>)}</div> : null}
    {view.capacity ? <details className={styles.job}><summary>{text('capacity')}</summary><p className={styles.hint}>{text('capacityHelp')}</p><Values rows={['availableMemoryMb', 'freeDiskMb', 'loadPerCpu', 'freeDatabaseConnections', 'requiredDatabaseConnections'].map(key => [text(key), view.capacity[key]])} /></details> : null}
    <div className={styles.sectionHead}><h3>{text('events')}</h3><span className={styles.hint} role="status">{work.reading ? text('checking') : work.polling ? text('polling', { seconds: work.delay / 1000 }) : deploymentTerminal(view) ? text('paused') : ''}</span></div>
    {work.eventsError ? <><Notice>{text('eventsError')}</Notice><Failure problem={work.eventsError} /></> : null}
    <ol className={styles.events}>{work.events.map(event => <li key={String(event.seq)}><span className={styles.eventDot} data-tone={deploymentTone(event.status)} /><div><DeploymentStatus status={event.status} /><code>{event.code || '—'}</code><small>{text('sequence')} {event.seq}</small></div><time dateTime={event.createdAt}>{date(event.createdAt, locale)}</time></li>)}</ol>
    {!work.events.length && !work.reading ? <p className={styles.hint}>{text('eventsEmpty')}</p> : null}{work.moreEvents && !work.eventsError ? <p className={styles.hint}>{text('moreEvents')}</p> : null}
  </section>;
}
