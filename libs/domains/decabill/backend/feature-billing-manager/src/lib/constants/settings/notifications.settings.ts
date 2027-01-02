import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { tenantSetting } from '../../utils/setting-definitions.utils';

const COUNTRY = { maxLength: 2, pattern: '^[A-Za-z]{2}$' } as const;

export const NOTIFICATIONS_SETTINGS: readonly SettingDefinition[] = [
  // Email (SMTP and brand block)
  tenantSetting('email', 'SMTP_HOST', 'string', { maxLength: 253 }),
  tenantSetting('email', 'SMTP_PORT', 'integer', { min: 1, max: 65535, defaultValue: '1025' }),
  tenantSetting('email', 'SMTP_USER', 'string'),
  tenantSetting('email', 'SMTP_PASSWORD', 'secret'),
  tenantSetting('email', 'EMAIL_FROM', 'string', { defaultValue: 'noreply@localhost' }),
  tenantSetting('email', 'EMAIL_COMPANY_NAME', 'string'),
  tenantSetting('email', 'EMAIL_COMPANY_ADDRESS_LINE1', 'string'),
  tenantSetting('email', 'EMAIL_COMPANY_POSTAL_CODE', 'string', { maxLength: 32 }),
  tenantSetting('email', 'EMAIL_COMPANY_CITY', 'string'),
  tenantSetting('email', 'EMAIL_COMPANY_COUNTRY', 'string', COUNTRY),
  tenantSetting('email', 'EMAIL_COMPANY_VAT_ID', 'string', { maxLength: 32 }),
  tenantSetting('email', 'EMAIL_COMPANY_EMAIL', 'email'),
];
