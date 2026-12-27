import { useCallback, useRef, useState } from 'react';
import { globalModes, ownerModes, policyChange, validId } from '@/lib/business-verification';
import { Dialog, History, Status, useCopy, verification } from './shared';
import styles from './verification.module.css';

function Rules({ rules }) {
  const { t, label, locale } = useCopy();
  return (
    <div className={styles.stack}>
      <dl className={styles.facts}>
        <div>
          <dt>{t('Owner identity', 'Identité du titulaire')}</dt>
          <dd>{rules.requireIdentity ? t('Required', 'Requise') : t('Optional', 'Facultative')}</dd>
        </div>
        <div>
          <dt>{t('Company registration', 'Immatriculation')}</dt>
          <dd>{rules.requireKyb ? t('Required', 'Requise') : t('Optional', 'Facultative')}</dd>
        </div>
        <div>
          <dt>{t('Grace allowance', 'Franchise')}</dt>
          <dd>{rules.graceTransactions.toLocaleString(locale)}</dd>
          <small>
            {label(rules.count)} · {label(rules.period)}
          </small>
        </div>
      </dl>
      {rules.documents.length > 0 && (
        <ul className={styles.list}>
          {rules.documents.map((doc) => (
            <li key={doc.code}>
              {doc.titleEn} / {doc.titleFr}
              <small>
                {label(doc.scope)} · {doc.code}
              </small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Policy({ policy, businessId, previewBusinessId, canEdit, onChanged }) {
  const { t, date, label } = useCopy();
  const [editing, setEditing] = useState(false);
  const ownerId = businessId ? policy.ownerId : undefined;
  const audience = (mode) =>
    businessId && mode === 'ALL' ? t('All businesses of this owner', 'Toutes les entreprises du titulaire') : label(mode);
  const history = useCallback(() => verification.history(ownerId), [ownerId]);
  const heading = businessId
    ? t(`Owner #${ownerId} policy`, `Règle du titulaire n° ${ownerId}`)
    : t('Default policy', 'Règle par défaut');
  if (businessId ? !validId(ownerId) : policy.ownerId !== 0)
    return <p role="alert">{t('Invalid policy scope.', 'Périmètre incorrect.')}</p>;
  return (
    <section className={styles.stack}>
      <div className={styles.between}>
        <div>
          <h2>{heading}</h2>
          <small>
            {t('Revision', 'Révision')} {policy.revision}
            {policy.activatedAt && ` · ${t('Active since', 'Active depuis le')} ${date(policy.activatedAt)}`}
          </small>
        </div>
        {canEdit && (
          <button className="btn-neutral" onClick={() => setEditing(true)}>
            {businessId ? t('Edit owner policy', 'Modifier pour le titulaire') : t('Edit default', 'Modifier la règle')}
          </button>
        )}
      </div>
      <div>
        <strong>{audience(policy.mode)}</strong>
        <p>
          {businessId
            ? t(
                'An override replaces the entire default for every business on this account.',
                'Une dérogation remplace la règle complète pour toutes les entreprises de ce compte.'
              )
            : t(
                'Applies to owners without an override. Switching off leaves explicit overrides in place.',
                'S’applique aux titulaires sans dérogation. Les dérogations restent en vigueur après la désactivation.'
              )}
        </p>
      </div>
      {policy.mode !== 'INHERIT' &&
        (policy.mode === 'OFF' ? (
          <details className={styles.history}>
            <summary>{t('Saved checks', 'Contrôles enregistrés')}</summary>
            <Rules rules={policy.rules} />
          </details>
        ) : (
          <Rules rules={policy.rules} />
        ))}
      <History heading={t('Policy history', 'Historique des règles')} load={history}>
        {(entry) => (
          <details key={entry.policy.revision} className={styles.history}>
            <summary>
              {t('Revision', 'Révision')} {entry.policy.revision} · {audience(entry.policy.mode)} · {date(entry.changedAt)}
            </summary>
            <p>
              {t('Admin', 'Administrateur')} #{entry.changedBy} · {entry.reason}
            </p>
            {entry.policy.activatedAt && (
              <small>
                {t('Activated', 'Activation')} · {date(entry.policy.activatedAt)}
              </small>
            )}
            <Rules rules={entry.policy.rules} />
          </details>
        )}
      </History>
      {editing && canEdit && (
        <Editor
          heading={heading}
          policy={policy}
          audience={audience}
          initialTarget={businessId || previewBusinessId}
          onClose={() => setEditing(false)}
          onChanged={onChanged}
        />
      )}
    </section>
  );
}

function Checklist({ rules, change }) {
  const { t, label } = useCopy();
  const { documents } = rules;
  const update = (index, patch) => change({ documents: documents.map((doc, i) => (index === i ? { ...doc, ...patch } : doc)) });
  return (
    <>
      <div className={styles.stack}>
        <h3>{t('Required checks', 'Contrôles requis')}</h3>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={rules.requireIdentity}
            onChange={(event) => change({ requireIdentity: event.target.checked })}
          />
          {t('Owner identity · ID front and selfie', 'Identité du titulaire · pièce recto et selfie')}
        </label>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={rules.requireKyb}
            onChange={(event) => change({ requireKyb: event.target.checked })}
          />
          {t('Company registration', 'Immatriculation de l’entreprise')}
        </label>
        <small>
          {t(
            'Approved KYC or KYB counts toward the matching check. This review leaves both records unchanged.',
            'Les validations KYC et KYB satisfont les contrôles correspondants. Cet examen ne les modifie pas.'
          )}
        </small>
        {documents.map((doc, index) => (
          <div key={index} className={styles.extra}>
            <div className={styles.between}>
              <strong>
                {t('Extra document', 'Document supplémentaire')} {index + 1}
              </strong>
              <button
                type="button"
                className={styles.link}
                onClick={() => change({ documents: documents.filter((_, i) => i !== index) })}
              >
                {t('Remove', 'Retirer')}
              </button>
            </div>
            <div className={styles.pair}>
              <label>
                Code
                <input
                  required
                  maxLength={64}
                  placeholder="SOURCE_OF_FUNDS"
                  value={doc.code}
                  onChange={(event) => update(index, { code: event.target.value.toUpperCase() })}
                />
              </label>
              <label>
                {t('Scope', 'Portée')}
                <select value={doc.scope} onChange={(event) => update(index, { scope: event.target.value })}>
                  <option value="OWNER">{label('OWNER')}</option>
                  <option value="BUSINESS">{label('BUSINESS')}</option>
                </select>
              </label>
              <label>
                {t('English title', 'Titre anglais')}
                <input
                  required
                  maxLength={120}
                  value={doc.titleEn}
                  onChange={(event) => update(index, { titleEn: event.target.value })}
                />
              </label>
              <label>
                {t('French title', 'Titre français')}
                <input
                  required
                  maxLength={120}
                  value={doc.titleFr}
                  onChange={(event) => update(index, { titleFr: event.target.value })}
                />
              </label>
            </div>
          </div>
        ))}
        <div>
          <button
            type="button"
            className="btn-neutral btn-sm"
            disabled={documents.length >= 16}
            onClick={() => change({ documents: [...documents, { code: '', scope: 'OWNER', titleEn: '', titleFr: '' }] })}
          >
            + {t('Add document', 'Ajouter un document')} · {documents.length}/16
          </button>
          {documents.length > 0 && (
            <small>
              {t(
                'Matching codes and scopes reuse approved evidence. Use a new code to request fresh evidence.',
                'Les justificatifs validés sont réutilisés pour le même code et la même portée. Utilisez un nouveau code pour en exiger de nouveaux.'
              )}
            </small>
          )}
        </div>
      </div>
      <div className={styles.stack}>
        <h3>{t('Grace period', 'Délai de grâce')}</h3>
        <label>
          {t('Transactions allowed before verification', 'Transactions autorisées avant vérification')}
          <input
            type="number"
            min="0"
            max="1000000"
            step="1"
            required
            value={rules.graceTransactions}
            onChange={(event) => change({ graceTransactions: event.target.value })}
          />
        </label>
        {Number(rules.graceTransactions) > 0 ? (
          <>
            <div className={styles.pair}>
              <label>
                {t('Count', 'Transactions comptées')}
                <select value={rules.count} onChange={(event) => change({ count: event.target.value })}>
                  {['PAYOUTS', 'ALL_PAYMENTS'].map((opt) => (
                    <option key={opt} value={opt}>
                      {label(opt)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('Period', 'Période')}
                <select value={rules.period} onChange={(event) => change({ period: event.target.value })}>
                  {['SINCE_ACTIVATION', 'LIFETIME'].map((opt) => (
                    <option key={opt} value={opt}>
                      {label(opt)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <small>
              {t(
                'All keys and businesses of the owner share this allowance. Changing checks keeps the activation date.',
                'Toutes les clés et entreprises du titulaire partagent cette franchise. Les changements de contrôles conservent la date d’activation.'
              )}
            </small>
          </>
        ) : (
          <small>
            {t(
              'Zero requires verification before the next payout.',
              'Zéro impose la vérification avant le prochain décaissement.'
            )}
          </small>
        )}
      </div>
    </>
  );
}

function focusPreview(element) {
  if (!element) return;
  element.focus({ preventScroll: true });
  element.closest('dialog').scrollTop = 0;
}

function Editor({ heading, policy, initialTarget, audience, onClose, onChanged }) {
  const { t, label } = useCopy();
  const [target, setTarget] = useState(initialTarget || '');
  const [draft, setDraft] = useState({ mode: policy.mode, rules: policy.rules, reason: '' });
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const override = policy.ownerId !== 0;
  const enabled = ['ALL', 'NEW_OWNERS'].includes(draft.mode);
  const change = (patch) => {
    setDraft({ ...draft, ...patch });
    setError('');
  };

  async function submit(event) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (!preview) {
        const payload = policyChange(policy, enabled ? draft : { ...draft, rules: policy.rules }, t);
        if (!validId(target)) throw Error(t('Enter a valid business ID.', 'Indiquez un identifiant d’entreprise valide.'));
        const impact = await verification.preview(target, payload, override);
        if (
          ![impact.current, impact.proposed].every(
            (view) => String(view?.businessId) === String(target) && (!override || view.ownerId === policy.ownerId)
          )
        ) {
          onChanged(
            t('The business changed. Review the refreshed policy.', 'L’entreprise a changé. Vérifiez la règle actualisée.')
          );
          return;
        }
        setPreview({ ...impact, payload });
      } else {
        await verification.update(preview.payload, override ? policy.ownerId : undefined);
        onChanged(t('Policy saved.', 'Règle enregistrée.'));
      }
    } catch (error) {
      if (error.status === 409)
        onChanged(
          t(
            'The policy changed. Review the latest revision before editing again.',
            'La règle a changé. Vérifiez la dernière révision avant de la modifier.'
          )
        );
      else if (preview && (!error.status || error.status >= 500))
        onChanged(
          t(
            'Save unconfirmed. Verify the current revision before retrying.',
            'Enregistrement non confirmé. Vérifiez la révision actuelle avant de réessayer.'
          )
        );
      else
        setError(
          error.status === 403
            ? t('Only a super admin can change policy.', 'Seul un super administrateur peut modifier la règle.')
            : error.status === 404
              ? t('Business not found. Check the ID.', 'Entreprise introuvable. Vérifiez l’identifiant.')
              : error.message || t('Please try again.', 'Veuillez réessayer.')
        );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog heading={heading} busy={busy} onClose={onClose}>
      <form onSubmit={submit}>
        <fieldset disabled={busy} className={styles.stack}>
          <small>
            {t('Current revision', 'Révision actuelle')} {policy.revision} · {audience(policy.mode)}
          </small>
          {preview ? (
            <div className={styles.stack}>
              <h3 tabIndex={-1} ref={focusPreview}>
                {t('Preview', 'Aperçu')} · {label('BUSINESS')} #{target}
              </h3>
              <p className={styles.note}>
                {override
                  ? t(
                      `This changes every business of owner #${policy.ownerId}. An override replaces the complete default policy.`,
                      `Ce changement concerne toutes les entreprises du titulaire n° ${policy.ownerId}. Une dérogation remplace la règle complète.`
                    )
                  : t(
                      'This changes the default for all owners without an override. The preview shows one business only.',
                      'La règle par défaut change pour tous les titulaires sans dérogation. L’aperçu concerne une seule entreprise.'
                    )}
              </p>
              <div className={styles.pair}>
                {['current', 'proposed'].map((key) => (
                  <div key={key} className={styles.extra}>
                    <h3>{key === 'current' ? t('Now', 'Maintenant') : t('After saving', 'Après modification')}</h3>
                    <Status data={preview[key]} compact />
                  </div>
                ))}
              </div>
              <strong>
                {t('New audience', 'Nouveau périmètre')} · {audience(draft.mode)}
              </strong>
              {enabled && <Rules rules={preview.payload.rules} />}
              <p>
                {t('Reason', 'Motif')} · {preview.payload.reason}
              </p>
            </div>
          ) : (
            <>
              <div>
                <label>
                  {t('Audience', 'Périmètre')}
                  <select value={draft.mode} onChange={(event) => change({ mode: event.target.value })}>
                    {(override ? ownerModes : globalModes).map((mode) => (
                      <option key={mode} value={mode}>
                        {audience(mode)}
                      </option>
                    ))}
                  </select>
                </label>
                <small>
                  {override
                    ? draft.mode === 'INHERIT'
                      ? t(
                          'Remove the override and follow the default.',
                          'Supprimer la dérogation et suivre la règle par défaut.'
                        )
                      : t(
                          'Replaces all default checks for every business on this account.',
                          'Remplace tous les contrôles par défaut pour toutes les entreprises du compte.'
                        )
                    : draft.mode === 'NEW_OWNERS'
                      ? t(
                          'When enabled, owners with a LIVE key enabled or qualifying active API access are exempt. A sandbox key alone does not qualify.',
                          'À l’activation, les titulaires ayant une clé LIVE active ou un accès API éligible sont exemptés. Une clé de test seule ne suffit pas.'
                        )
                      : t('Owner overrides stay in effect.', 'Les dérogations restent en vigueur.')}
                </small>
              </div>
              {enabled && <Checklist rules={draft.rules} change={(patch) => change({ rules: { ...draft.rules, ...patch } })} />}
              {!override && (
                <label>
                  {t('Business ID for preview', 'Identifiant d’entreprise pour l’aperçu')}
                  <input
                    inputMode="numeric"
                    required
                    pattern="[1-9][0-9]*"
                    value={target}
                    onChange={(event) => setTarget(event.target.value.trim())}
                  />
                </label>
              )}
              <label>
                {t('Reason for change', 'Motif de la modification')}
                <textarea
                  required
                  maxLength={500}
                  rows={2}
                  value={draft.reason}
                  onChange={(event) => change({ reason: event.target.value })}
                />
              </label>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <div className={styles.end}>
            {preview && (
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  setPreview(null);
                  setError('');
                }}
              >
                {t('Back to edit', 'Modifier')}
              </button>
            )}
            <button className="btn-primary" type="submit" key={preview ? 'save' : 'preview'}>
              {busy
                ? t('Please wait…', 'Veuillez patienter…')
                : !preview
                  ? t('Preview impact', 'Prévisualiser')
                  : override
                    ? t('Save owner policy', 'Enregistrer pour le titulaire')
                    : t('Save default policy', 'Enregistrer la règle par défaut')}
            </button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}
