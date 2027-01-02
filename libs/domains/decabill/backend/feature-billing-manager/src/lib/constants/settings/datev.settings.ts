import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { globalSetting, tenantSetting } from '../../utils/setting-definitions.utils';

const DATEV_ACCOUNT = { maxLength: 9 } as const;
const DATEV_BU_KEY = { maxLength: 4 } as const;

export const DATEV_SETTINGS: readonly SettingDefinition[] = [
  // DATEV export
  globalSetting('datev', 'BILLING_DATEV_EXPORT_ENABLED', 'boolean', { defaultValue: 'true', restartRequired: true }),
  globalSetting('datev', 'BILLING_DATEV_EXPORT_CRON', 'cron', { defaultValue: '0 0 1 * *', restartRequired: true }),
  globalSetting('datev', 'BILLING_DATEV_EXPORT_TIMEZONE', 'timezone', {
    defaultValue: 'Europe/Berlin',
    restartRequired: true,
  }),
  globalSetting('datev', 'BILLING_DATEV_UNIFIED_EXPORT_ENABLED', 'boolean', { defaultValue: 'false' }),
  globalSetting('datev', 'BILLING_DATEV_TENANT_CONFIG', 'text', { maxLength: 65536, restartRequired: true }),
  tenantSetting('datev', 'BILLING_SHIPPING_REVENUE_ACCOUNT', 'string', {
    maxLength: 16,
    pattern: '^[A-Za-z0-9._-]{1,16}$',
  }),
  tenantSetting('datev', 'BILLING_DATEV_CONSULTANT_NUMBER', 'string', { maxLength: 16 }),
  tenantSetting('datev', 'BILLING_DATEV_CLIENT_NUMBER', 'string', { maxLength: 16 }),
  tenantSetting('datev', 'BILLING_DATEV_CHART_OF_ACCOUNTS', 'enum', {
    options: ['SKR03', 'SKR04'],
    defaultValue: 'SKR03',
  }),
  tenantSetting('datev', 'BILLING_DATEV_ACCOUNT_LENGTH', 'integer', { min: 4, max: 8, defaultValue: '4' }),
  tenantSetting('datev', 'BILLING_DATEV_FISCAL_YEAR_START_MONTH', 'integer', { min: 1, max: 12, defaultValue: '1' }),
  tenantSetting('datev', 'BILLING_DATEV_EXPORT_DICTATION_ABBR', 'string', { maxLength: 2, defaultValue: 'DEC' }),
  tenantSetting('datev', 'BILLING_DATEV_EXPORT_INCLUDE_DOCUMENTS', 'boolean', { defaultValue: 'true' }),
  tenantSetting('datev', 'BILLING_DATEV_EXPORT_INCLUDE_BANK_POSTINGS', 'boolean', { defaultValue: 'true' }),
  tenantSetting('datev', 'BILLING_DATEV_REVENUE_ACCOUNT_STANDARD', 'string', DATEV_ACCOUNT),
  tenantSetting('datev', 'BILLING_DATEV_REVENUE_ACCOUNT_REDUCED', 'string', DATEV_ACCOUNT),
  tenantSetting('datev', 'BILLING_DATEV_REVENUE_ACCOUNT_REVERSE_CHARGE', 'string', DATEV_ACCOUNT),
  tenantSetting('datev', 'BILLING_DATEV_REVENUE_ACCOUNT_OSS', 'string', DATEV_ACCOUNT),
  tenantSetting('datev', 'BILLING_DATEV_REVENUE_ACCOUNT_THIRD_COUNTRY', 'string', DATEV_ACCOUNT),
  globalSetting('datev', 'BILLING_DATEV_DEBTOR_ACCOUNT_START', 'integer', {
    min: 1,
    max: 999999999,
    defaultValue: '10000',
  }),
  globalSetting('datev', 'BILLING_DATEV_DEBTOR_ACCOUNT_END', 'integer', {
    min: 1,
    max: 999999999,
    defaultValue: '69999',
  }),
  globalSetting('datev', 'BILLING_DATEV_CREDITOR_ACCOUNT_START', 'integer', {
    min: 1,
    max: 999999999,
    defaultValue: '70000',
  }),
  globalSetting('datev', 'BILLING_DATEV_CREDITOR_ACCOUNT_END', 'integer', {
    min: 1,
    max: 999999999,
    defaultValue: '99999',
  }),
  tenantSetting('datev', 'BILLING_DATEV_EXPENSE_ACCOUNT_STANDARD', 'string', DATEV_ACCOUNT),
  tenantSetting('datev', 'BILLING_DATEV_EXPENSE_ACCOUNT_REDUCED', 'string', DATEV_ACCOUNT),
  tenantSetting('datev', 'BILLING_DATEV_EXPENSE_ACCOUNT_REVERSE_CHARGE', 'string', DATEV_ACCOUNT),
  tenantSetting('datev', 'BILLING_DATEV_EXPENSE_ACCOUNT_OSS', 'string', DATEV_ACCOUNT),
  tenantSetting('datev', 'BILLING_DATEV_EXPENSE_ACCOUNT_THIRD_COUNTRY', 'string', DATEV_ACCOUNT),
  tenantSetting('datev', 'BILLING_DATEV_BU_KEY_STANDARD', 'string', DATEV_BU_KEY),
  tenantSetting('datev', 'BILLING_DATEV_BU_KEY_REDUCED', 'string', DATEV_BU_KEY),
  tenantSetting('datev', 'BILLING_DATEV_BU_KEY_REVERSE_CHARGE', 'string', DATEV_BU_KEY),
  tenantSetting('datev', 'BILLING_DATEV_BU_KEY_OSS', 'string', DATEV_BU_KEY),
  tenantSetting('datev', 'BILLING_DATEV_BU_KEY_THIRD_COUNTRY', 'string', DATEV_BU_KEY),
  tenantSetting('datev', 'BILLING_DATEV_EXPENSE_BU_KEY_STANDARD', 'string', DATEV_BU_KEY),
  tenantSetting('datev', 'BILLING_DATEV_EXPENSE_BU_KEY_REDUCED', 'string', DATEV_BU_KEY),
];
