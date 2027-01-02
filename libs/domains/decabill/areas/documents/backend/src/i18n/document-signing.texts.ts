import type { LanguageMessageCatalogs } from '@forepath/shared/backend/util-i18n';

/** Signing of documents: default consent text (setting `DOCUMENT_SIGNING_CONSENT_TEXT` overrides it). */
export const DOCUMENT_SIGNING_MESSAGES: LanguageMessageCatalogs = {
  en: {
    'documentSigning.consent.default':
      'I agree to sign this document electronically. My electronic signature is legally binding in the same way as my handwritten signature. I confirm that I have read the document and that the details I entered are correct.',
    'documentSigning.consent.paper':
      'I confirm that the uploaded scan shows this document signed by me by hand and that the details I entered are correct.',
    'documentSigning.consent.employeeUpload':
      'Paper signature uploaded by an employee on behalf of the signer; the signer did not confirm electronically.',
  },
  de: {
    'documentSigning.consent.default':
      'Ich bin damit einverstanden, dieses Dokument elektronisch zu unterschreiben. Meine elektronische Unterschrift ist ebenso rechtsverbindlich wie meine handschriftliche Unterschrift. Ich bestätige, dass ich das Dokument gelesen habe und meine Angaben richtig sind.',
    'documentSigning.consent.paper':
      'Ich bestätige, dass der hochgeladene Scan dieses von mir handschriftlich unterschriebene Dokument zeigt und meine Angaben richtig sind.',
    'documentSigning.consent.employeeUpload':
      'Papierunterschrift von einem Mitarbeiter im Namen der unterzeichnenden Person hochgeladen; die unterzeichnende Person hat nicht elektronisch bestätigt.',
  },
};
