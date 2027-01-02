import type { DecabillNotificationPresenters } from '../decabill-notification.types';
import type { NotificationLinks } from '../notification-links.types';
import { numberOf } from '../notification-texts.utils';

export const offersPresenters = (links: NotificationLinks): DecabillNotificationPresenters => ({
  'offer.sent': {
    title: $localize`:@@decabillNotifications-offerSentTitle:New offer`,
    message: (event) =>
      $localize`:@@decabillNotifications-offerSentMessage:Offer ${numberOf(event, 'offerNumber', 'offerId')}:offer: was sent.`,
    link: links.offer,
  },
});
