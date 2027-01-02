import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import {
  OFFER_INVOICE_DELAY_DAYS_FALLBACK,
  OFFER_INVOICE_DELAY_DAYS_MAX,
  OFFER_INVOICE_DELAY_DAYS_MIN,
  OFFER_INVOICING_MODES,
  OFFER_INVOICING_MODE_FALLBACK,
} from '../../offers/constants/offer-invoicing.constants';
import { jobInterval, tenantSetting } from '../../utils/setting-definitions.utils';

export const OFFERS_SETTINGS: readonly SettingDefinition[] = [
  tenantSetting('documents', 'BILLING_OFFER_INVOICING_MODE', 'enum', {
    options: OFFER_INVOICING_MODES,
    defaultValue: OFFER_INVOICING_MODE_FALLBACK,
  }),
  tenantSetting('documents', 'BILLING_OFFER_INVOICE_DELAY_DAYS', 'integer', {
    min: OFFER_INVOICE_DELAY_DAYS_MIN,
    max: OFFER_INVOICE_DELAY_DAYS_MAX,
    defaultValue: String(OFFER_INVOICE_DELAY_DAYS_FALLBACK),
  }),
  jobInterval('OFFER_EXPIRATION_SCHEDULER_INTERVAL', '3600000'),
  jobInterval('OFFER_FULFILLMENT_SCHEDULER_INTERVAL', '60000'),
  jobInterval('OFFER_INVOICE_RELEASE_SCHEDULER_INTERVAL', '300000'),
];
