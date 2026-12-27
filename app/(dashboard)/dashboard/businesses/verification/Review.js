import { useCallback, useRef, useState } from 'react';
import { CatalogPagination, ReviewBadge } from '@/components/commerce/Catalog';
import { outcomes, currentCase, reviewDecision } from '@/lib/business-verification';
import { Badge, Dialog, Read, Status, useCopy, verification } from './shared';
import styles from './verification.module.css';

const size = 25;

export function Queue({ revision, onOpen, onBusiness }) {
  const { t, label, date, locale, title } = useCopy();
  const [status, setStatus] = useState('PENDING');
  const [page, setPage] = useState(0);
  const load = useCallback(() => verification.queue(status, page, size), [status, page]);
  return (
    <section className={styles.stack}>
      <div className={styles.between}>
        <h2>{t('Submissions', 'Demandes')}</h2>
        <select
          aria-label={t('Submission status', 'État de la demande')}
          className={styles.filter}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(0);
          }}
        >
          {outcomes.map((code) => (
            <option key={code} value={code}>
              {label(code)}
            </option>
          ))}
        </select>
      </div>
      <Read key={revision} load={load}>
        {(items) => (
          <>
            {items.length ? (
              <div className={styles.table}>
                <div className={styles.columns} aria-hidden="true">
                  <span>{label('BUSINESS')}</span>
                  <span>{t('Documents', 'Documents')}</span>
                  <span>{t('Submitted', 'Envoi')}</span>
                  <span />
                </div>
                <ul>
                  {items.map((item) => (
                    <li className={styles.columns} key={item.id}>
                      <div>
                        <button type="button" className={styles.link} onClick={() => onBusiness(item.businessId)}>
                          {label('BUSINESS')} #{item.businessId}
                        </button>
                        <small>
                          {label('OWNER')} #{item.ownerId}
                        </small>
                      </div>
                      <div className={styles.documents}>
                        {item.documents.slice(0, 2).map((doc) => (
                          <span key={doc.code}>{title(doc)}</span>
                        ))}
                        {item.documents.length > 2 && (
                          <small>
                            +{item.documents.length - 2} {t('more', item.documents.length === 3 ? 'autre' : 'autres')}
                          </small>
                        )}
                      </div>
                      <time dateTime={item.submittedAt}>{date(item.submittedAt)}</time>
                      <button type="button" className="btn-neutral btn-sm" onClick={() => onOpen(item.id)}>
                        {item.status === 'PENDING' ? t('Review', 'Examiner') : t('View', 'Voir')} →
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className={styles.empty}>
                <svg
                  width="32"
                  height="32"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="4" y="4" width="16" height="17" rx="3" />
                  <rect x="9" y="2" width="6" height="4" rx="1" fill="var(--surface)" />
                  <path d="m8 13 3 3 5-6" />
                </svg>
                <strong>
                  {!page && status === 'PENDING'
                    ? t('No submissions waiting for review', 'Aucune demande en attente')
                    : t('No submissions on this page', 'Aucune demande sur cette page')}
                </strong>
              </div>
            )}
            {(page > 0 || items.length === size) && (
              <CatalogPagination locale={locale} page={page} size={size} rowCount={items.length} onPageChange={setPage} />
            )}
          </>
        )}
      </Read>
    </section>
  );
}

export function CaseDialog({ id, onClose, onChanged }) {
  const { t } = useCopy();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [revision, setRevision] = useState(0);
  const load = useCallback(async () => {
    const item = await verification.submission(id);
    const status = await verification.status(item.businessId);
    return { item, status };
  }, [id]);
  function reload(message) {
    setMessage(message);
    setRevision((n) => n + 1);
    onChanged();
  }
  return (
    <Dialog heading={t('Document review', 'Examen des documents')} busy={busy} onClose={onClose}>
      {message && (
        <p className={styles.note} role="status">
          {message}
        </p>
      )}
      <Read key={revision} load={load}>
        {(data) => <Review {...data} busy={busy} setBusy={setBusy} reload={reload} />}
      </Read>
    </Dialog>
  );
}

function Review({ item, status, busy, setBusy, reload }) {
  const { t, date, label, title } = useCopy();
  const [opened, setOpened] = useState([]);
  const [checks, setChecks] = useState({});
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const pending = currentCase(item, status);
  const { documents } = item;
  const rejected = documents.filter((doc) => checks[doc.code] === 'reject');
  const accepted = documents.filter((doc) => checks[doc.code] === 'accept');
  const complete = accepted.length + rejected.length === documents.length;
  const payload = reviewDecision(documents, checks, reason, confirmed);
  const conflict = () =>
    reload(
      t(
        'This case or its requirements changed. Check the latest details below.',
        'La demande ou les justificatifs requis ont changé. Vérifiez les détails actualisés ci-dessous.'
      )
    );

  async function openFile(code) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      // S3 sends an attachment. Pass the short-lived URL directly to the browser, outside React state.
      const { url } = await verification.document(item.id, code);
      const target = new URL(url);
      if (target.protocol !== 'https:' || target.username || target.password) throw Error();
      const link = document.createElement('a');
      link.href = target.href;
      link.rel = 'noreferrer noopener';
      link.referrerPolicy = 'no-referrer';
      link.download = '';
      link.click();
      setOpened((previous) => (previous.includes(code) ? previous : [...previous, code]));
    } catch (error) {
      if (error.status === 409) conflict();
      else setError(t('Couldn’t open this file. Try again.', 'Ouverture du fichier impossible. Réessayez.'));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function decide() {
    if (!pending || !payload || lock.current) return;
    setBusy(true);
    lock.current = true;
    setError('');
    try {
      await verification.review(item.id, payload);
      reload(t('Review saved. The queue has been refreshed.', 'Décision enregistrée. La liste a été actualisée.'));
    } catch (error) {
      if (error.status === 409) conflict();
      else if (!error.status || error.status >= 500)
        reload(
          t(
            'Decision unconfirmed. Check the latest status before retrying.',
            'Décision non confirmée. Vérifiez le statut avant de réessayer.'
          )
        );
      else
        setError(
          t(
            'Couldn’t save this decision. Check your permissions and try again.',
            'Décision non enregistrée. Vérifiez vos droits et réessayez.'
          )
        );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <div className={styles.between}>
        <div>
          <strong>
            {label('BUSINESS')} #{item.businessId} · {label('OWNER')} #{item.ownerId}
          </strong>
          <small>
            {t('Submitted', 'Envoi')} · {date(item.submittedAt)}
          </small>
        </div>
        <Badge value={item.status} />
      </div>
      {item.reviewedAt && (
        <p>
          {t('Reviewed by', 'Examiné par')} #{item.reviewedBy} · {date(item.reviewedAt)}
        </p>
      )}
      {item.rejectionReason && <p className={styles.note}>{item.rejectionReason}</p>}
      {item.status === 'PENDING' && !pending && (
        <p role="alert">
          {t(
            'This case no longer matches the current requirements.',
            'La demande ne correspond plus aux justificatifs requis.'
          )}
        </p>
      )}
      <details className={styles.history}>
        <summary>{t('Current business status', 'État actuel de l’entreprise')}</summary>
        <Status data={status} />
        <small>
          {t('Case', 'Dossier')} {item.id} · {t('Policy', 'Règle')} {item.policyVersion}
        </small>
      </details>
      <div>
        <div className={styles.between}>
          <h3>{t('Documents', 'Documents')}</h3>
          {pending && (
            <small>
              {accepted.length + rejected.length} / {documents.length} {t('checked', 'vérifiés')}
            </small>
          )}
        </div>
        <p>
          {t(
            'Open and check each file. Private download links expire in two minutes.',
            'Ouvrez et vérifiez chaque fichier. Les liens privés expirent après deux minutes.'
          )}
        </p>
      </div>
      <div>
        {documents.map((doc) => {
          const viewed = opened.includes(doc.code);
          const refused = item.status === 'REJECTED' && (!item.rejectedCodes?.length || item.rejectedCodes.includes(doc.code));
          return (
            <div key={doc.code} className={styles.file}>
              <div>
                <strong>{title(doc)}</strong>
                <small>
                  {label(doc.scope)} · {doc.code}
                </small>
              </div>
              <div className={styles.row}>
                <button className="btn-neutral btn-sm" disabled={busy} onClick={() => openFile(doc.code)}>
                  {viewed ? t('Reopen', 'Rouvrir') : t('Open', 'Ouvrir')}
                </button>
                {pending && (
                  <div role="group" aria-label={title(doc)} className={styles.choices}>
                    {['accept', 'reject'].map((choice) => (
                      <button
                        key={choice}
                        disabled={busy || !viewed}
                        aria-pressed={checks[doc.code] === choice}
                        onClick={() => {
                          setChecks({ ...checks, [doc.code]: choice });
                          setConfirmed(false);
                        }}
                      >
                        {choice === 'accept' ? t('Accept', 'Accepter') : t('Reject', 'Refuser')}
                      </button>
                    ))}
                  </div>
                )}
                {['APPROVED', 'REJECTED'].includes(item.status) && (
                  <ReviewBadge tone={refused ? 'danger' : 'success'}>{label(refused ? 'REJECTED' : 'APPROVED')}</ReviewBadge>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {pending && rejected.length > 0 && (
        <>
          <label>
            {t('Reason shown to the owner', 'Motif visible par le titulaire')}
            <textarea
              disabled={busy}
              maxLength={500}
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t('Explain what the owner needs to correct.', 'Expliquez ce que le titulaire doit corriger.')}
            />
            <small>
              {t(
                'Keep internal risk notes and suspicion reports private.',
                'Gardez les notes de risque et les signalements confidentiels.'
              )}
            </small>
          </label>
          {complete && accepted.length > 0 && (
            <label className={styles.check}>
              <input
                type="checkbox"
                disabled={busy}
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              {t('I confirm that I approve all remaining documents.', 'Je confirme que j’approuve tous les autres documents.')}
            </label>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {pending && (
        <div className={styles.end}>
          <button
            type="button"
            className={rejected.length ? 'btn-danger' : 'btn-primary'}
            disabled={busy || !payload}
            onClick={decide}
          >
            {rejected.length
              ? t(`Reject ${rejected.length} of ${documents.length}`, `Refuser ${rejected.length} sur ${documents.length}`)
              : t('Approve submission', 'Approuver la demande')}
          </button>
        </div>
      )}
    </>
  );
}
