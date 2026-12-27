'use client';

import { Suspense, useCallback, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { commerceTabKey } from '@/lib/commerce-review';
import { validId, verificationPermissions } from '@/lib/business-verification';
import catalog from '@/components/commerce/CommerceWorkspace.module.css';
import { History, Read, Status, useCopy, verification } from './shared';
import { Policy } from './Policy';
import { CaseDialog, Queue } from './Review';
import styles from './verification.module.css';

function Business({ businessId, canEdit, onChanged, onOpen, showDefault }) {
  const { t, date, label } = useCopy();
  const load = useCallback(async () => {
    const status = await verification.status(businessId);
    if (!validId(status.ownerId) || String(status.businessId) !== String(businessId)) throw Error();
    const [owner, global] = await Promise.all([verification.policy(status.ownerId), verification.policy()]);
    if (owner.ownerId !== status.ownerId || global.ownerId !== 0) throw Error();
    return { status, owner, global };
  }, [businessId]);
  const events = useCallback(() => verification.events(businessId), [businessId]);
  return (
    <Read load={load}>
      {({ status, owner, global }) => (
        <>
          <section className={styles.stack}>
            <div className={styles.between}>
              <div>
                <h2>
                  <Link href={`/dashboard/businesses/${status.businessId}`}>
                    {label('BUSINESS')} #{status.businessId} ↗
                  </Link>
                </h2>
                <small>
                  {label('OWNER')} #{status.ownerId} ·{' '}
                  {owner.mode === 'INHERIT'
                    ? t('Uses default', 'Règle par défaut')
                    : t('Owner override', 'Dérogation du titulaire')}
                </small>
              </div>
              {status.submissionId && (
                <button className="btn-neutral" onClick={() => onOpen(status.submissionId)}>
                  {status.status === 'PENDING'
                    ? t('Review submission', 'Examiner la demande')
                    : t('View submission', 'Voir la demande')}
                </button>
              )}
            </div>
            <Status data={status} />
            <History load={events} heading={t('Verification history', 'Historique de vérification')}>
              {(entry) => (
                <div key={entry.id} className={styles.between}>
                  <div>
                    <strong>{label(entry.event)}</strong>
                    <small>
                      {date(entry.createdAt)} · {t('Policy', 'Règle')} {entry.policyVersion}
                    </small>
                  </div>
                  {entry.submissionId && (
                    <button className={styles.link} onClick={() => onOpen(entry.submissionId)}>
                      {t('View case', 'Voir le dossier')}
                    </button>
                  )}
                </div>
              )}
            </History>
          </section>
          <div className={styles.divider}>
            <Policy policy={owner} businessId={status.businessId} canEdit={canEdit} onChanged={onChanged} />
            <button className={styles.link} onClick={showDefault}>
              {t('Default policy', 'Règle par défaut')} · {label(global.mode)} →
            </button>
          </div>
        </>
      )}
    </Read>
  );
}

const sections = ['queue', 'business', 'policy'];

function Workspace({ initialBusiness, canEdit }) {
  const { t } = useCopy();
  const [section, setSection] = useState(initialBusiness ? 'business' : 'queue');
  const [businessId, setBusinessId] = useState(initialBusiness);
  const [input, setInput] = useState(initialBusiness);
  const [caseId, setCaseId] = useState(null);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState('');
  function refresh(notice = '') {
    setMessage(notice);
    setRevision((n) => n + 1);
  }
  function select(key) {
    setMessage('');
    setSection(key);
    setInput(businessId);
  }
  function lookup(id) {
    setSection('business');
    setBusinessId(String(id));
    setInput(String(id));
    refresh();
  }
  const heading = t('Payment API verification', 'Vérification de l’API de paiement');
  const labels = {
    queue: t('Review queue', 'Demandes'),
    business: t('Business status', 'Entreprise'),
    policy: t('Default policy', 'Règle par défaut')
  };
  return (
    <div className={styles.workspace}>
      <header className={styles.between}>
        <div>
          <h1>{heading}</h1>
          <p>
            {t(
              'Verification applies to new LIVE payouts. Collections, paid access and the LIVE switch stay separate.',
              'La vérification concerne les nouveaux décaissements LIVE. Les encaissements, l’accès payant et l’activation LIVE restent indépendants.'
            )}
          </p>
        </div>
        <button type="button" className="btn-neutral" onClick={() => refresh()}>
          {t('Refresh', 'Actualiser')}
        </button>
      </header>
      <div className={`card ${styles.panel}`}>
        <nav role="tablist" aria-label={heading} className={`${catalog.tabs} ${styles.tabs}`}>
          {sections.map((key) => (
            <button
              type="button"
              key={key}
              role="tab"
              id={`verification-${key}`}
              aria-controls="verification-content"
              aria-selected={section === key}
              tabIndex={section === key ? 0 : -1}
              onClick={() => select(key)}
              onKeyDown={(event) => commerceTabKey(event, sections, section, select)}
            >
              {labels[key]}
            </button>
          ))}
        </nav>
        <div role="tabpanel" id="verification-content" aria-labelledby={`verification-${section}`} className={styles.stack}>
          {message && (
            <p role="status" className={styles.note}>
              {message}
            </p>
          )}
          {section === 'queue' && <Queue revision={revision} onOpen={setCaseId} onBusiness={lookup} />}
          {section === 'business' && (
            <>
              <form
                className={styles.lookup}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (validId(input)) lookup(input);
                }}
              >
                <label>
                  {t('Business ID', 'Identifiant d’entreprise')}
                  <input
                    inputMode="numeric"
                    pattern="[1-9][0-9]*"
                    required
                    value={input}
                    placeholder={t('Enter business ID', 'Identifiant d’entreprise')}
                    onChange={(event) => setInput(event.target.value.trim())}
                  />
                </label>
                <button type="submit" className="btn-primary" disabled={!validId(input)}>
                  {t('Look up', 'Rechercher')}
                </button>
              </form>
              {businessId && businessId === input ? (
                <Business
                  key={revision}
                  businessId={businessId}
                  canEdit={canEdit}
                  onOpen={setCaseId}
                  onChanged={refresh}
                  showDefault={() => select('policy')}
                />
              ) : (
                <p>
                  {t(
                    'Look up a business to see its outstanding documents, grace allowance and owner policy.',
                    'Recherchez une entreprise pour voir les documents manquants, la franchise et la règle du titulaire.'
                  )}
                </p>
              )}
            </>
          )}
          {section === 'policy' && (
            <Read key={revision} load={verification.policy}>
              {(policy) => <Policy policy={policy} previewBusinessId={businessId} canEdit={canEdit} onChanged={refresh} />}
            </Read>
          )}
        </div>
      </div>
      {caseId && <CaseDialog id={caseId} onClose={() => setCaseId(null)} onChanged={refresh} />}
    </div>
  );
}

function AuthorizedWorkspace({ canEdit }) {
  const business = useSearchParams().get('businessId');
  const initialBusiness = validId(business) ? business : '';
  return <Workspace key={initialBusiness} initialBusiness={initialBusiness} canEdit={canEdit} />;
}

export default function VerificationPage() {
  const { session, adminProfile } = useAuth();
  const { t } = useCopy();
  const permissions = verificationPermissions(session, adminProfile);
  if (!permissions.review) return <p role="alert">{t('Administrator access required.', 'Accès administrateur requis.')}</p>;
  return (
    <Suspense fallback={<p role="status">{t('Loading…', 'Chargement…')}</p>}>
      <AuthorizedWorkspace key={adminProfile.id} canEdit={permissions.edit} />
    </Suspense>
  );
}
