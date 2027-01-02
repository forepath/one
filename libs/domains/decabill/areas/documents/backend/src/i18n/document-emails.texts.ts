import type { LanguageMessageCatalogs } from '@forepath/shared/backend/util-i18n';

/** Emails about documents, in the language of the document. */
export const DOCUMENT_EMAIL_MESSAGES: LanguageMessageCatalogs = {
  en: {
    'email.documentSignatureRequested.subject': 'Please sign: {documentTitle} ({documentNumber})',
    'documents.email.signatureRequested.title': 'Your signature is requested',
    'documents.email.signatureRequested.intro':
      '{senderName} asks you to sign the document "{documentTitle}" ({documentNumber}).',
    'email.documentSignatureReminder.subject': 'Reminder: please sign {documentTitle} ({documentNumber})',
    'documents.email.signatureReminder.title': 'Your signature is still missing',
    'documents.email.signatureReminder.intro':
      'The document "{documentTitle}" ({documentNumber}) from {senderName} is still waiting for your signature.',
    'documents.email.common.message': 'Message from the sender:',
    'documents.email.common.action': 'Review and sign the document',
    'documents.email.common.accountHint': 'Sign in to your account to review and sign the document.',
    'documents.email.common.linkHint':
      'This link is personal, please do not forward it. You confirm your signature with a code we send to this email address.',
    'documents.email.common.signBy': 'Please sign by {date}.',
    'email.documentSigningCode.subject': 'Your signing code for {documentNumber}',
    'documents.email.signingCode.title': 'Your signing code',
    'documents.email.signingCode.intro':
      'Use this code to confirm your signature on the document "{documentTitle}" ({documentNumber}):',
    'documents.email.signingCode.hint':
      'The code is valid for {minutes} minutes. If you did not request it, you can ignore this email.',
    'email.documentCompleted.subject': 'Signed by all parties: {documentTitle} ({documentNumber})',
    'documents.email.completed.title': 'Document signed',
    'documents.email.completed.intro': 'All parties signed the document "{documentTitle}" ({documentNumber}).',
    'documents.email.completed.attached': 'The signed document with its signature protocol is attached.',
    'documents.email.completed.verify':
      'You can verify the file at any time on {verifyUrl} with the Document ID {documentId}.',
    'email.documentDeclined.subject': 'Signature declined: {documentTitle} ({documentNumber})',
    'documents.email.declined.title': 'Signature declined',
    'documents.email.declined.intro':
      'A signer declined the document "{documentTitle}" ({documentNumber}); it will not be completed.',
    'email.documentVoided.subject': 'Document withdrawn: {documentTitle} ({documentNumber})',
    'documents.email.voided.title': 'Document withdrawn',
    'documents.email.voided.intro':
      'The sender withdrew the document "{documentTitle}" ({documentNumber}). Its signing links are no longer valid.',
    'email.documentExpired.subject': 'Document expired: {documentTitle} ({documentNumber})',
    'documents.email.expired.title': 'Document expired',
    'documents.email.expired.intro':
      'The document "{documentTitle}" ({documentNumber}) was not signed by all parties in time and has expired.',
    'documents.email.common.reason': 'Reason:',
  },
  de: {
    'email.documentSignatureRequested.subject': 'Bitte unterschreiben: {documentTitle} ({documentNumber})',
    'documents.email.signatureRequested.title': 'Ihre Unterschrift wird benötigt',
    'documents.email.signatureRequested.intro':
      '{senderName} bittet Sie, das Dokument „{documentTitle}“ ({documentNumber}) zu unterschreiben.',
    'email.documentSignatureReminder.subject':
      'Erinnerung: bitte unterschreiben Sie {documentTitle} ({documentNumber})',
    'documents.email.signatureReminder.title': 'Ihre Unterschrift fehlt noch',
    'documents.email.signatureReminder.intro':
      'Das Dokument „{documentTitle}“ ({documentNumber}) von {senderName} wartet noch auf Ihre Unterschrift.',
    'documents.email.common.message': 'Nachricht des Absenders:',
    'documents.email.common.action': 'Dokument prüfen und unterschreiben',
    'documents.email.common.accountHint':
      'Melden Sie sich in Ihrem Konto an, um das Dokument zu prüfen und zu unterschreiben.',
    'documents.email.common.linkHint':
      'Dieser Link ist persönlich, bitte leiten Sie ihn nicht weiter. Sie bestätigen Ihre Unterschrift mit einem Code, den wir an diese E-Mail-Adresse senden.',
    'documents.email.common.signBy': 'Bitte unterschreiben Sie bis zum {date}.',
    'email.documentSigningCode.subject': 'Ihr Bestätigungscode für {documentNumber}',
    'documents.email.signingCode.title': 'Ihr Bestätigungscode',
    'documents.email.signingCode.intro':
      'Mit diesem Code bestätigen Sie Ihre Unterschrift auf dem Dokument „{documentTitle}“ ({documentNumber}):',
    'documents.email.signingCode.hint':
      'Der Code ist {minutes} Minuten gültig. Falls Sie ihn nicht angefordert haben, können Sie diese E-Mail ignorieren.',
    'email.documentCompleted.subject': 'Von allen Parteien unterschrieben: {documentTitle} ({documentNumber})',
    'documents.email.completed.title': 'Dokument unterschrieben',
    'documents.email.completed.intro':
      'Alle Parteien haben das Dokument „{documentTitle}“ ({documentNumber}) unterschrieben.',
    'documents.email.completed.attached': 'Im Anhang finden Sie das unterschriebene Dokument mit Signaturprotokoll.',
    'documents.email.completed.verify':
      'Sie können die Datei jederzeit unter {verifyUrl} mit der Dokument-ID {documentId} prüfen.',
    'email.documentDeclined.subject': 'Unterschrift abgelehnt: {documentTitle} ({documentNumber})',
    'documents.email.declined.title': 'Unterschrift abgelehnt',
    'documents.email.declined.intro':
      'Ein Unterzeichner hat das Dokument „{documentTitle}“ ({documentNumber}) abgelehnt; es wird nicht abgeschlossen.',
    'email.documentVoided.subject': 'Dokument zurückgezogen: {documentTitle} ({documentNumber})',
    'documents.email.voided.title': 'Dokument zurückgezogen',
    'documents.email.voided.intro':
      'Der Absender hat das Dokument „{documentTitle}“ ({documentNumber}) zurückgezogen. Die Links zum Unterschreiben sind nicht mehr gültig.',
    'email.documentExpired.subject': 'Dokument abgelaufen: {documentTitle} ({documentNumber})',
    'documents.email.expired.title': 'Dokument abgelaufen',
    'documents.email.expired.intro':
      'Das Dokument „{documentTitle}“ ({documentNumber}) wurde nicht rechtzeitig von allen Parteien unterschrieben und ist abgelaufen.',
    'documents.email.common.reason': 'Begründung:',
  },
};
