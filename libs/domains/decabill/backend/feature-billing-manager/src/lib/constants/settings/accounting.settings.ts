import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';
import { DEFAULT_CURRENCY, KNOWN_CURRENCY_CODES } from '@forepath/shared/shared/util-currency';

import { globalSetting, tenantSetting } from '../../utils/setting-definitions.utils';

const COUNTRY = { maxLength: 2, pattern: '^[A-Za-z]{2}$' } as const;
/** Known ISO 4217 codes only (case-insensitive input, stored upper-case); EUR when not set. */
const CURRENCY = { options: KNOWN_CURRENCY_CODES, defaultValue: DEFAULT_CURRENCY } as const;

export const ACCOUNTING_SETTINGS: readonly SettingDefinition[] = [
  // Accounting
  globalSetting('accounting', 'BILLING_ACCOUNTING_ENABLED', 'boolean', {
    defaultValue: 'false',
    restartRequired: true,
  }),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_COUNTRY', 'string', COUNTRY),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_CHART_TEMPLATE', 'string', { maxLength: 64 }),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_METHOD', 'enum', {
    options: ['accrual', 'cash'],
    defaultValue: 'accrual',
  }),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_VAT_BASIS', 'enum', {
    options: ['invoice', 'payment'],
    defaultValue: 'invoice',
  }),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_FISCAL_YEAR_START_MONTH', 'integer', { min: 1, max: 12 }),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_START_DATE', 'string', {
    maxLength: 10,
    pattern: '^\\d{4}-\\d{2}-\\d{2}$',
  }),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY', 'enum', CURRENCY),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_TIMEZONE', 'timezone'),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_VAT_RETURN_PERIOD', 'enum', {
    options: ['month', 'quarter', 'year'],
    defaultValue: 'month',
  }),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_AUTO_MATCH_THRESHOLD', 'number', {
    min: 0,
    max: 1,
    defaultValue: '0.9',
  }),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_ASSET_GWG_LIMIT', 'number', { min: 0, defaultValue: '800' }),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_ASSET_POOL_ENABLED', 'boolean', { defaultValue: 'false' }),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_ASSET_POOL_LOWER', 'number', { min: 0, defaultValue: '250' }),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_ASSET_POOL_UPPER', 'number', { min: 0, defaultValue: '1000' }),
  tenantSetting('accounting', 'BILLING_ACCOUNTING_BANK_IMPORT_MAX_BYTES', 'integer', {
    min: 1024,
    max: 209715200,
    defaultValue: '52428800',
  }),
  globalSetting('accounting', 'BILLING_ACCOUNTING_PROCESSOR_SYNC_CRON', 'cron', {
    defaultValue: '15 * * * *',
    restartRequired: true,
  }),
  globalSetting('accounting', 'BILLING_ACCOUNTING_CATCH_UP_INTERVAL_MS', 'duration', {
    defaultValue: '900000',
    restartRequired: true,
  }),
];
