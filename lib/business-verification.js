export const documentLimit = 16;
export const globalModes = ['OFF', 'NEW_OWNERS', 'ALL'];
export const ownerModes = ['INHERIT', 'OFF', 'ALL'];
export const outcomes = ['PENDING', 'APPROVED', 'REJECTED', 'SUPERSEDED'];
export const validId = (value) => /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value));

export function verificationPermissions(session, profile) {
  const token = session?.tokens?.accessToken?.payload;
  const raw = token?.['cognito:groups'] ?? token?.groups;
  const roles = (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []).map((value) =>
    String(value).trim().toUpperCase()
  );
  const admin = ['ADMIN', 'SUPER_ADMIN'];
  const review =
    admin.includes(profile?.role) && roles.some((role) => admin.includes(role)) && profile.reportAccess?.restricted === false;
  return { review, edit: review && profile.role === 'SUPER_ADMIN' && roles.includes('SUPER_ADMIN') };
}

export function fixedDocumentScope(code) {
  if (code === 'BUSINESS_REGISTRATION') return 'BUSINESS';
  if (['ID_DOCUMENT_BACK', 'ID_DOCUMENT_FRONT', 'SELFIE'].includes(code)) return 'OWNER';
  return null;
}

export function policyChange(policy, draft, t = (en) => en) {
  const { mode, rules } = draft;
  const reason = draft.reason.trim();
  if (
    !Number.isSafeInteger(policy.revision) ||
    policy.revision < 0 ||
    !(policy.ownerId === 0 ? globalModes : ownerModes).includes(mode)
  ) {
    throw Error(t('Reload this policy before editing.', 'Actualisez cette règle avant de la modifier.'));
  }
  if (!reason || reason.length > 500)
    throw Error(t('Enter a reason (up to 500 characters).', 'Indiquez un motif (500 caractères maximum).'));
  const graceTransactions = Number(rules.graceTransactions);
  if (!/^\d+$/.test(String(rules.graceTransactions)) || graceTransactions > 1000000) {
    throw Error(t('Enter a whole number from 0 to 1,000,000.', 'Saisissez un entier entre 0 et 1 000 000.'));
  }
  if (
    typeof rules.requireIdentity !== 'boolean' ||
    typeof rules.requireKyb !== 'boolean' ||
    !['PAYOUTS', 'ALL_PAYMENTS'].includes(rules.count) ||
    !['SINCE_ACTIVATION', 'LIFETIME'].includes(rules.period)
  ) {
    throw Error(t('Check the verification and grace settings.', 'Vérifiez les contrôles et les paramètres de franchise.'));
  }
  if (['ALL', 'NEW_OWNERS'].includes(mode) && !rules.requireIdentity && !rules.requireKyb && !rules.documents.length) {
    throw Error(t('Choose at least one check.', 'Sélectionnez au moins un contrôle.'));
  }
  if (rules.documents.length > documentLimit) throw Error(t('Add up to 16 documents.', 'Ajoutez 16 documents au maximum.'));
  const seen = new Set();
  const documents = rules.documents.map((item, index) => {
    const code = item.code.trim();
    const titleEn = item.titleEn.trim();
    const titleFr = item.titleFr.trim();
    const { scope } = item;
    if (!/^[A-Z][A-Z0-9_]{1,63}$/.test(code) || seen.has(code)) {
      throw Error(
        t(
          `Document ${index + 1} needs a unique code starting with a letter. Use 2–64 uppercase letters, digits or underscores.`,
          `Le document ${index + 1} doit avoir un code unique commençant par une lettre. Utilisez 2 à 64 majuscules, chiffres ou traits de soulignement.`
        )
      );
    }
    seen.add(code);
    if (!titleEn || !titleFr || titleEn.length > 120 || titleFr.length > 120) {
      throw Error(
        t(
          `Enter both titles for ${code} (120 characters each at most).`,
          `Saisissez les deux titres pour ${code} (120 caractères maximum par titre).`
        )
      );
    }
    const fixed = fixedDocumentScope(code);
    if (!['OWNER', 'BUSINESS'].includes(scope) || (fixed && scope !== fixed)) {
      throw Error(t(`Check who must provide ${code}.`, `Vérifiez qui doit fournir ${code}.`));
    }
    return { code, scope, titleEn, titleFr };
  });
  return { expectedRevision: policy.revision, mode, reason, rules: { ...rules, graceTransactions, documents } };
}

export function currentCase(item, status) {
  return (
    item.status === 'PENDING' &&
    status.status === 'PENDING' &&
    item.id === status.submissionId &&
    item.businessId === status.businessId &&
    item.ownerId === status.ownerId &&
    item.policyVersion === status.policyVersion
  );
}

// A reviewer must explicitly classify every file, including the ones a partial rejection would approve.
export function reviewDecision(documents, checks, reason, confirmed) {
  if (!documents.length || documents.some(({ code }) => !['accept', 'reject'].includes(checks[code]))) return null;
  const rejectedCodes = documents.filter(({ code }) => checks[code] === 'reject').map(({ code }) => code);
  if (!rejectedCodes.length) return { decision: 'APPROVED' };
  const rejectionReason = reason.trim();
  const partial = rejectedCodes.length < documents.length;
  if (!rejectionReason || rejectionReason.length > 500 || (partial && !confirmed)) return null;
  return { decision: 'REJECTED', ...(partial && { rejectedCodes }), rejectionReason };
}
