import { notificationNumberParam, notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { DecabillNotificationPresenters } from '../decabill-notification.types';
import { periodOf, toLink } from '../notification-texts.utils';

export const accountingPresenters = (): DecabillNotificationPresenters => ({
  'datev_export.completed': {
    title: $localize`:@@decabillNotifications-datevExportCompletedTitle:DATEV export ready`,
    message: (event) =>
      $localize`:@@decabillNotifications-datevExportCompletedMessage:The DATEV export for ${periodOf(event)}:period: is ready (${notificationNumberParam(event, 'bookingCount')}:count: bookings).`,
    link: () => toLink(['/administration/datev-exports']),
  },
  'datev_export.failed': {
    title: $localize`:@@decabillNotifications-datevExportFailedTitle:DATEV export failed`,
    message: (event) =>
      $localize`:@@decabillNotifications-datevExportFailedMessage:The DATEV export for ${periodOf(event)}:period: failed.`,
    link: () => toLink(['/administration/datev-exports']),
  },
  'datev.debtor_range_exhausted': {
    title: $localize`:@@decabillNotifications-debtorRangeExhaustedTitle:DATEV debtor numbers used up`,
    message: (event) =>
      $localize`:@@decabillNotifications-debtorRangeExhaustedMessage:All debtor account numbers from ${notificationParam(event, 'rangeStart')}:start: to ${notificationParam(event, 'rangeEnd')}:end: are assigned. Extend the range in the settings.`,
    link: () => toLink(['/administration/settings']),
  },
  'datev.creditor_range_exhausted': {
    title: $localize`:@@decabillNotifications-creditorRangeExhaustedTitle:DATEV creditor numbers used up`,
    message: (event) =>
      $localize`:@@decabillNotifications-creditorRangeExhaustedMessage:All creditor account numbers from ${notificationParam(event, 'rangeStart')}:start: to ${notificationParam(event, 'rangeEnd')}:end: are assigned. Extend the range in the settings.`,
    link: () => toLink(['/administration/settings']),
  },
  'accounting.bank_import.failed': {
    title: $localize`:@@decabillNotifications-bankImportFailedTitle:Bank import failed`,
    message: $localize`:@@decabillNotifications-bankImportFailedMessage:A bank statement could not be imported.`,
    link: () => toLink(['/administration/accounting', 'banking']),
  },
  'accounting.financial_account.sync_failed': {
    title: $localize`:@@decabillNotifications-financialAccountSyncFailedTitle:Balance sync failed`,
    message: (event) =>
      $localize`:@@decabillNotifications-financialAccountSyncFailedMessage:The balance of the ${notificationParam(event, 'processor') || notificationParam(event, 'kind')}:account: account could not be synchronized.`,
    link: () => toLink(['/administration/accounting', 'banking']),
  },
});
