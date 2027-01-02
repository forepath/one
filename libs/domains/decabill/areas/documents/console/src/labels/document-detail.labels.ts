import type { AdminDocumentAction } from '../state/admin-documents/admin-documents.actions';
import type { DocumentDetailTexts } from '../types/document-detail-texts.types';

/** What the page of a document says. A function, so that the translations are loaded before `$localize` runs. */
export function documentDetailTexts(): DocumentDetailTexts {
  return {
    voidReasonLabel: $localize`:@@documents-admin-voidReason:Reason`,
    backLabel: $localize`:@@documents-create-back:Back to documents`,
    saveLabel: $localize`:@@documents-authoring-save:Save`,
    unsavedLabel: $localize`:@@documents-authoring-unsaved:Unsaved changes`,
    sendLabel: $localize`:@@documents-admin-send:Send for signature`,
    sendTitle: $localize`:@@documents-admin-sendTitle:Send for signature?`,
    sendMessage: $localize`:@@documents-admin-sendMessage:The content is frozen and the first signers are invited. The document cannot be changed afterwards.`,
    voidLabel: $localize`:@@documents-dataList-void:Void`,
    voidTitle: $localize`:@@documents-admin-voidTitle:Void document?`,
    voidMessage: $localize`:@@documents-admin-voidMessage:The signing links stop working and every party is told. This cannot be undone.`,
    deleteLabel: $localize`:@@documents-dataList-delete:Delete`,
    deleteTitle: $localize`:@@documents-admin-deleteTitle:Delete draft?`,
    deleteMessage: $localize`:@@documents-admin-deleteMessage:The draft and its links are removed.`,
    contentPdfLabel: $localize`:@@documents-admin-downloadContent:Download content PDF`,
    signedPdfLabel: $localize`:@@documents-admin-downloadSigned:Download signed PDF`,
    emailCopyLabel: $localize`:@@documents-admin-deliverEmail:Send the signed copy by email`,
    letterCopyLabel: $localize`:@@documents-admin-deliverLetter:Send the signed copy by letter`,
    printLabel: $localize`:@@documents-admin-print:Print the signed PDF (spooler)`,
    printQueuedText: $localize`:@@documents-admin-printQueued:The printout is queued in the spooler.`,
    signLabel: $localize`:@@documents-admin-signNow:Sign now`,
    signHint: $localize`:@@documents-admin-signHint:You are asked to sign this document.`,
    suggestCustomerText: $localize`:@@documents-admin-suggestCustomer:The linked customer is not a party yet.`,
    addCustomerLabel: $localize`:@@documents-admin-addCustomer:Add as signer`,
    problemsTitle: $localize`:@@documents-admin-problemsTitle:Before sending`,
    tabsLabel: $localize`:@@documents-admin-tabs:Document sections`,
    contentTab: $localize`:@@documents-admin-tabContent:Content`,
    partiesTab: $localize`:@@documents-admin-parties:Parties`,
    linksTab: $localize`:@@documents-admin-links:Links`,
    settingsTab: $localize`:@@documents-admin-settings:Settings`,
    activityTab: $localize`:@@documents-admin-activity:Activity`,
    downloadFailedText: $localize`:@@documents-admin-downloadFailed:The PDF could not be downloaded.`,
    splitLabel: $localize`:@@documents-editor-resizePreview:Resize preview`,
  };
}

/** Success toast of a document action (send, void, resend, replace, deliver). */
export function documentActionFeedback(action: AdminDocumentAction | null): string | null {
  switch (action) {
    case 'send':
      return $localize`:@@documents-admin-feedbackSent:The document was sent for signature.`;
    case 'void':
      return $localize`:@@documents-admin-feedbackVoided:The document was voided.`;
    case 'resend':
      return $localize`:@@documents-admin-feedbackResent:The invitation was sent again.`;
    case 'replace':
      return $localize`:@@documents-admin-feedbackReplaced:The party was replaced.`;
    case 'deliver':
      return $localize`:@@documents-admin-feedbackDelivered:The signed copy is queued in the spooler.`;
    default:
      return null;
  }
}
