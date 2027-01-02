import type { DecabillNotificationPresenters } from '../decabill-notification.types';
import type { NotificationLinks } from '../notification-links.types';
import { numberOf } from '../notification-texts.utils';

export const documentsPresenters = (links: NotificationLinks): DecabillNotificationPresenters => ({
  'document.party.invited': {
    title: $localize`:@@decabillNotifications-signatureRequestedTitle:Signature requested`,
    message: (event) =>
      $localize`:@@decabillNotifications-signatureRequestedMessage:Document ${numberOf(event, 'number', 'documentId')}:document: is waiting for your signature.`,
    link: links.signature,
  },
  'document.completed': {
    title: $localize`:@@decabillNotifications-documentCompletedTitle:Document completed`,
    message: (event) =>
      $localize`:@@decabillNotifications-documentCompletedMessage:All parties have signed document ${numberOf(event, 'number', 'documentId')}:document:.`,
    link: links.document,
  },
});
