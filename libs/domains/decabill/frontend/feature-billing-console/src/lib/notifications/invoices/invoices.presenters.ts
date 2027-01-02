import type { DecabillNotificationPresenters } from '../decabill-notification.types';
import type { NotificationLinks } from '../notification-links.types';
import { moneyOf, numberOf } from '../notification-texts.utils';

export const invoicesPresenters = (links: NotificationLinks): DecabillNotificationPresenters => ({
  'invoice.issued': {
    title: $localize`:@@decabillNotifications-invoiceIssuedTitle:New invoice`,
    message: (event, format) =>
      $localize`:@@decabillNotifications-invoiceIssuedMessage:Invoice ${numberOf(event, 'invoiceNumber', 'invoiceId')}:invoice: over ${moneyOf(event, format)}:amount: was issued.`,
    link: links.invoice,
  },
});
