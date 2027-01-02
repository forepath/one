import { event } from '@forepath/shared/backend/util-contributors';

import { OssThresholdExceededPayload, VatIdCheckedPayload } from '../dto/tax-currency-events.dto';

export const VAT_ID_EVENTS = {
  succeeded: 'vat_id.validation_succeeded',
  failed: 'vat_id.validation_failed',
  pending: 'vat_id.validation_pending',
  unavailable: 'vat_id.validation_unavailable',
} as const;
export const OSS_THRESHOLD_EXCEEDED_EVENT = 'oss.threshold_exceeded';

export const TAX_CURRENCY_EVENTS = [
  ...Object.values(VAT_ID_EVENTS).map((type) =>
    event(type, { payload: VatIdCheckedPayload, scope: 'customer_profile:read', webhook: true }),
  ),
  event(OSS_THRESHOLD_EXCEEDED_EVENT, {
    payload: OssThresholdExceededPayload,
    scope: 'billing:admin',
    webhook: true,
    notice: {
      audience: 'staff',
      severity: 'warning',
      params: ['calendarYear', 'crossBorderB2cNetTotal', 'thresholdEur'],
    },
  }),
];
