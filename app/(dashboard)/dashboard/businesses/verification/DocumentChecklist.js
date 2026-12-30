import { useRef } from 'react';
import { enhancedKycDocumentText, enhancedKycRequirementCodeOptions } from '@/lib/enhanced-kyc-documents';
import { documentLimit, fixedDocumentScope } from '@/lib/business-verification';
import { useCopy } from './shared';
import styles from './verification.module.css';

function preset(code) {
  const { titleEn, titleFr } = enhancedKycDocumentText(code);
  const scope = ['BUSINESS_PERMIT', 'TAX_CERTIFICATE'].includes(code) ? 'BUSINESS' : 'OWNER';
  return { code, scope, titleEn, titleFr };
}

// Preserve saved order, titles and scopes. Unchecked presets keep their edits until the editor closes.
export function initialChoices(documents) {
  const choices = documents.map((doc, index) => ({
    key: enhancedKycRequirementCodeOptions.includes(doc.code) ? doc.code : 'saved-' + index,
    selected: true,
    doc
  }));
  for (const code of enhancedKycRequirementCodeOptions) {
    if (!choices.some((item) => item.key === code)) choices.push({ key: code, selected: false, doc: preset(code) });
  }
  return choices;
}

function includedInIdentity(item, rules) {
  // An existing explicit requirement can override the standard identity title.
  return (
    rules.requireIdentity &&
    ['ID_DOCUMENT_FRONT', 'SELFIE'].includes(item.key) &&
    !(item.selected && rules.documents.some((doc) => doc.code === item.key))
  );
}

function selectedChoices(choices, rules) {
  return choices.filter((item) => item.selected && !includedInIdentity(item, rules));
}

export function selectedDocuments(choices, rules) {
  return selectedChoices(choices, rules).map((item) => item.doc);
}

export function DocumentChecklist({ rules, change, choices, onChange }) {
  const { t, label, title } = useCopy();
  const focusKey = useRef(null);
  const selected = selectedChoices(choices, rules);
  const full = selected.length >= documentLimit;
  const patch = (item, values) => onChange(choices.map((row) => (row === item ? { ...row, ...values } : row)));
  const addCustom = () => {
    if (full) return;
    const key = 'custom-' + crypto.randomUUID();
    focusKey.current = key;
    onChange([
      ...choices,
      {
        key,
        selected: true,
        doc: { code: '', scope: 'OWNER', titleEn: '', titleFr: '' }
      }
    ]);
  };

  return (
    <div className={styles.stack}>
      <fieldset className={styles.checklist}>
        <legend>{t('Required checks', 'Contrôles requis')}</legend>
        <div className={styles.options}>
          <label className={styles.option}>
            <input
              type="checkbox"
              checked={rules.requireIdentity}
              onChange={(e) => change({ requireIdentity: e.target.checked })}
            />
            <span>
              {t('Owner identity', 'Identité du titulaire')}
              <small>{t('ID front and selfie', 'Pièce d’identité recto et selfie')}</small>
            </span>
          </label>
          <label className={styles.option}>
            <input type="checkbox" checked={rules.requireKyb} onChange={(e) => change({ requireKyb: e.target.checked })} />
            <span>
              {t('Company registration', 'Immatriculation de l’entreprise')}
              <small>{t('Registration certificate', 'Certificat d’immatriculation')}</small>
            </span>
          </label>
        </div>
        <small>
          {t(
            'Approved KYC or KYB satisfies the corresponding check. This review leaves both records unchanged.',
            'Les validations KYC et KYB satisfont les contrôles correspondants. Cet examen ne les modifie pas.'
          )}
        </small>
      </fieldset>
      <fieldset className={styles.checklist}>
        <legend>{t('Additional documents', 'Documents supplémentaires')}</legend>
        <div className={styles.options}>
          {enhancedKycRequirementCodeOptions.map((code) => {
            const item = choices.find((row) => row.key === code);
            const included = includedInIdentity(item, rules);
            return (
              <label key={code} className={styles.option}>
                <input
                  type="checkbox"
                  value={code}
                  checked={included || item.selected}
                  disabled={included || (full && !item.selected)}
                  onChange={(e) => patch(item, { selected: e.target.checked })}
                />
                <span>
                  {title(enhancedKycDocumentText(code))}
                  <small>
                    {included ? t('Included in owner identity', 'Inclus dans l’identité du titulaire') : label(item.doc.scope)}
                  </small>
                </span>
              </label>
            );
          })}
        </div>
        <div className={styles.between}>
          <button type="button" className="btn-neutral btn-sm" disabled={full} onClick={addCustom}>
            + {t('Add custom document', 'Ajouter un document personnalisé')}
          </button>
          <small role="status">
            {t('Additional documents selected', 'Documents supplémentaires sélectionnés')} · {selected.length}/{documentLimit}
          </small>
        </div>
      </fieldset>
      {selected.length > 0 && (
        <div className={styles.documentDetails}>
          <small>
            {t(
              'Edit the titles or choose who provides each document. Approved evidence is reused for the same code and scope. Use a new code for fresh evidence.',
              'Modifiez les titres ou choisissez qui fournit chaque document. Les justificatifs validés sont réutilisés pour le même code et la même portée. Utilisez un nouveau code pour en exiger de nouveaux.'
            )}
          </small>
          {selected.map((item, index) => {
            const { key, doc } = item;
            const update = (values) => patch(item, { doc: { ...doc, ...values } });
            const standard = enhancedKycRequirementCodeOptions.includes(key);
            return (
              <details key={key} className={styles.document} open={key.startsWith('custom-')}>
                <summary>
                  {title(doc) || t('Custom document', 'Document personnalisé') + ' ' + (index + 1)}
                  <span>
                    {label(doc.scope)} · {t('Edit details', 'Modifier')}
                  </span>
                </summary>
                <div
                  className={styles.pair}
                  onInvalid={(e) => {
                    e.currentTarget.closest('details').open = true;
                  }}
                >
                  <label>
                    {t('Document code', 'Code du document')}
                    <input
                      required
                      readOnly={standard}
                      ref={(node) => {
                        if (node && focusKey.current === key) {
                          focusKey.current = null;
                          node.focus();
                        }
                      }}
                      maxLength={64}
                      placeholder="CUSTOM_DOCUMENT_CODE"
                      value={doc.code}
                      onChange={(event) => update({ code: event.target.value.toUpperCase() })}
                    />
                  </label>
                  <label>
                    {t('Required from', 'À fournir par')}
                    <select
                      value={doc.scope}
                      disabled={standard && !!fixedDocumentScope(doc.code)}
                      onChange={(event) => update({ scope: event.target.value })}
                    >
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
                      onChange={(event) => update({ titleEn: event.target.value })}
                    />
                  </label>
                  <label>
                    {t('French title', 'Titre français')}
                    <input
                      required
                      maxLength={120}
                      value={doc.titleFr}
                      onChange={(event) => update({ titleFr: event.target.value })}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className={styles.link}
                  onClick={() => (standard ? patch(item, { selected: false }) : onChange(choices.filter((row) => row !== item)))}
                >
                  {t('Remove', 'Retirer')}
                </button>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
