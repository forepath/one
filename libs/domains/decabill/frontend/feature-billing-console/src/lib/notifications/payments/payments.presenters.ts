import type { DecabillNotificationPresenters } from '../decabill-notification.types';
import type { NotificationLinks } from '../notification-links.types';
import { moneyOf, numberOf } from '../notification-texts.utils';

export const paymentsPresenters = (links: NotificationLinks): DecabillNotificationPresenters => ({
  'payment.succeeded': {
    title: $localize`:@@decabillNotifications-paymentSucceededTitle:Payment received`,
    message: (event, format) =>
      $localize`:@@decabillNotifications-paymentSucceededMessage:Invoice ${numberOf(event, 'invoiceNumber', 'invoiceId')}:invoice: over ${moneyOf(event, format)}:amount: was paid.`,
    link: links.invoice,
  },
  'payment.failed': {
    title: $localize`:@@decabillNotifications-paymentFailedTitle:Payment failed`,
    message: (event, format) =>
      $localize`:@@decabillNotifications-paymentFailedMessage:The payment of invoice ${numberOf(event, 'invoiceNumber', 'invoiceId')}:invoice: over ${moneyOf(event, format)}:amount: failed.`,
    link: links.invoice,
  },
});
