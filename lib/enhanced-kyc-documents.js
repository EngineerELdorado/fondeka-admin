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

export const enhancedKycRequirementCodeOptions = Object.keys(documentText);

export function enhancedKycDocumentText(code) {
  return Object.hasOwn(documentText, code)
    ? { ...documentText[code] }
    : { titleEn: '', titleFr: '', descriptionEn: '', descriptionFr: '' };
}
