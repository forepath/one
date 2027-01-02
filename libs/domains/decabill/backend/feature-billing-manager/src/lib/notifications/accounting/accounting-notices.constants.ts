import type { EventNotice } from '@forepath/shared/backend/util-contributors';

import type { BillingNotificationEventType } from '../billing-notification.events';

const DATEV_EXPORT: EventNotice['params'] = [
  ['exportId', 'id'],
  'scope',
  'periodYear',
  'periodMonth',
  'bookingCount',
  'invoiceCount',
];
const DATEV_RANGE: EventNotice['params'] = ['rangeStart', 'rangeEnd', 'allocationScope'];

/** Messages in the consoles. Events that are not listed only go to webhooks. */
export const ACCOUNTING_NOTICES = {
  'datev_export.completed': { audience: 'staff', severity: 'success', params: DATEV_EXPORT },
  'datev_export.failed': { audience: 'staff', severity: 'danger', params: DATEV_EXPORT },
  'accounting.bank_import.failed': {
    audience: 'staff',
    severity: 'danger',
    params: ['importId', 'financialAccountId', 'format'],
  },
  'accounting.financial_account.sync_failed': {
    audience: 'staff',
    severity: 'warning',
    params: ['financialAccountId', 'kind', 'processor', 'currency', 'errorCode'],
  },
  'datev.debtor_range_exhausted': { audience: 'staff', severity: 'danger', params: DATEV_RANGE },
  'datev.creditor_range_exhausted': { audience: 'staff', severity: 'danger', params: DATEV_RANGE },
} satisfies Partial<Record<BillingNotificationEventType, EventNotice>>;
