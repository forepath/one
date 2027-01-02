import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { globalSetting, jobBatchSize, jobInterval, tenantSetting } from '../../utils/setting-definitions.utils';

export const PAYMENTS_SETTINGS: readonly SettingDefinition[] = [
  // Payments
  globalSetting('payments', 'BILLING_DEFAULT_PAYMENT_PROCESSOR', 'string', { maxLength: 64, defaultValue: 'stripe' }),
  tenantSetting('payments', 'BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT', 'number', { min: 0, defaultValue: '1' }),
  globalSetting('payments', 'BILLING_AUTO_PAYMENT_RETRY_DELAY_1_MS', 'integer', { min: 0, defaultValue: '86400000' }),
  globalSetting('payments', 'BILLING_AUTO_PAYMENT_RETRY_DELAY_2_MS', 'integer', { min: 0, defaultValue: '259200000' }),
  globalSetting('payments', 'BILLING_AUTO_PAYMENT_PENDING_SAFETY_DELAY_MS', 'integer', {
    min: 0,
    defaultValue: '900000',
  }),
  globalSetting('providers_payment', 'STRIPE_CHECKOUT_SUCCESS_URL', 'url', { group: 'Stripe' }),
  globalSetting('providers_payment', 'STRIPE_CHECKOUT_CANCEL_URL', 'url', { group: 'Stripe' }),
  jobInterval('INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL', '60000'),
  jobBatchSize('INVOICE_AUTO_PAYMENT_SCHEDULER_BATCH_SIZE'),
];
