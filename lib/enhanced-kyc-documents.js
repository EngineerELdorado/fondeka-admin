const documentText = {
  PROOF_OF_ADDRESS: {
    titleEn: 'Proof of address', titleFr: 'Justificatif de domicile',
    descriptionEn: 'Upload a recent document showing your residential address.',
    descriptionFr: 'Ajoutez un document récent indiquant votre adresse de résidence.'
  },
  SOURCE_OF_FUNDS: {
    titleEn: 'Source of funds', titleFr: 'Origine des fonds',
    descriptionEn: 'Upload a document showing the source of your funds.',
    descriptionFr: 'Ajoutez un document justifiant l’origine de vos fonds.'
  },
  ID_DOCUMENT_FRONT: {
    titleEn: 'Identity document (front)', titleFr: 'Pièce d’identité (recto)',
    descriptionEn: 'Upload a clear image of the front of your identity document.',
    descriptionFr: 'Ajoutez une image lisible du recto de votre pièce d’identité.'
  },
  ID_DOCUMENT_BACK: {
    titleEn: 'Identity document (back)', titleFr: 'Pièce d’identité (verso)',
    descriptionEn: 'Upload a clear image of the back of your identity document.',
    descriptionFr: 'Ajoutez une image lisible du verso de votre pièce d’identité.'
  },
  SELFIE: {
    titleEn: 'Selfie', titleFr: 'Selfie',
    descriptionEn: 'Upload a clear photo of your face.',
    descriptionFr: 'Ajoutez une photo nette de votre visage.'
  },
  POLICE_RECORD: {
    titleEn: 'Police record', titleFr: 'Casier judiciaire',
    descriptionEn: 'Upload a recent police record or certificate of good conduct.',
    descriptionFr: 'Ajoutez un casier judiciaire récent ou un certificat de bonne conduite.'
  },
  BUSINESS_PERMIT: {
    titleEn: 'Business permit', titleFr: 'Autorisation d’activité',
    descriptionEn: 'Upload your business permit or business licence.',
    descriptionFr: 'Ajoutez votre autorisation ou licence d’activité.'
  },
  TAX_CERTIFICATE: {
    titleEn: 'Tax certificate', titleFr: 'Attestation fiscale',
    descriptionEn: 'Upload your tax certificate.',
    descriptionFr: 'Ajoutez votre attestation fiscale.'
  },
  BANK_STATEMENT: {
    titleEn: 'Bank statement', titleFr: 'Relevé bancaire',
    descriptionEn: 'Upload a recent bank statement.',
    descriptionFr: 'Ajoutez un relevé bancaire récent.'
  },
  PAYSLIP: {
    titleEn: 'Payslip', titleFr: 'Bulletin de salaire',
    descriptionEn: 'Upload a recent payslip.',
    descriptionFr: 'Ajoutez un bulletin de salaire récent.'
  }
};

export const enhancedKycRequirementCodeOptions = [
  'ID_DOCUMENT_FRONT',
  'ID_DOCUMENT_BACK',
  'SELFIE',
  'PROOF_OF_ADDRESS',
  'SOURCE_OF_FUNDS',
  'BANK_STATEMENT',
  'PAYSLIP',
  'BUSINESS_PERMIT',
  'TAX_CERTIFICATE',
  'POLICE_RECORD'
];

export function enhancedKycDocumentRank(code) {
  const index = enhancedKycRequirementCodeOptions.indexOf(code);
  return (index < 0 ? enhancedKycRequirementCodeOptions.length + 1 : index + 1) * 10;
}

export function enhancedKycDocumentText(code) {
  return Object.hasOwn(documentText, code)
    ? { ...documentText[code] }
    : { titleEn: '', titleFr: '', descriptionEn: '', descriptionFr: '' };
}

// Used after a lost response and before a retry: an existing code alone does not
// confirm that this account has the active requirement the operator requested.
export function matchesEnhancedKycRequirement(record, payload) {
  if (!record?.id || Number(record.accountId) !== payload.accountId) return false;
  const nullableText = value => String(value ?? '').trim();
  const textFields = ['purpose', 'code', 'titleEn', 'titleFr', 'descriptionEn', 'descriptionFr', 'groupCode', 'groupTitleEn', 'groupTitleFr'];
  if (!textFields.every(key => nullableText(record[key]) === nullableText(payload[key]))) return false;
  if (nullableText(record.countryCode) !== nullableText(payload.countryCode)
    || Boolean(record.required) !== payload.required || record.active !== true
    || Number(record.rank) !== payload.rank
    || (record.minRequiredInGroup ?? null) !== payload.minRequiredInGroup) return false;
  const list = value => Array.isArray(value) ? [...new Set(value.map(item => String(item).trim().toLowerCase()))].sort() : [];
  return ['supportedFormats', 'supportedContentTypes', 'allowedSources'].every(key => JSON.stringify(list(record[key])) === JSON.stringify(list(payload[key])));
}
