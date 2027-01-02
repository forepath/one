import type { DecabillNotificationContext } from '@forepath/decabill/frontend/util-contributor-host';
import {
  type ContributorNotices,
  type NotificationLink,
  notificationParam,
  type ServerNotificationEvent,
} from '@forepath/shared/frontend/util-contributor-ui';

/** Number of the document or its short id. */
const documentNumberOf = (event: ServerNotificationEvent): string =>
  notificationParam(event, 'number') || notificationParam(event, 'documentId').slice(0, 8);

export function documentsNotices({ isStaff }: DecabillNotificationContext): ContributorNotices {
  /** Staff sign on a page of its own, customers on the page of the document. */
  const toDocument = (event: ServerNotificationEvent, staffPage: readonly string[]): NotificationLink => {
    const id = notificationParam(event, 'documentId');
    const list = isStaff() ? '/administration/documents' : '/documents';

    return { commands: id ? [list, id, ...(isStaff() ? staffPage : [])] : [list] };
  };

  return {
    events: {
      'document.party.invited': {
        title: $localize`:@@documents-notices-signatureRequestedTitle:Signature requested`,
        message: (event) =>
          $localize`:@@documents-notices-signatureRequestedMessage:Document ${documentNumberOf(event)}:document: is waiting for your signature.`,
        link: (event) => toDocument(event, ['sign']),
      },
      'document.completed': {
        title: $localize`:@@documents-notices-documentCompletedTitle:Document completed`,
        message: (event) =>
          $localize`:@@documents-notices-documentCompletedMessage:All parties have signed document ${documentNumberOf(event)}:document:.`,
        link: (event) => toDocument(event, []),
      },
    },
  };
}
