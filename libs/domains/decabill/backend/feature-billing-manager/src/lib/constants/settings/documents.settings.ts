import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { localizedSettings, tenantSetting } from '../../utils/setting-definitions.utils';

export const DOCUMENTS_SETTINGS: readonly SettingDefinition[] = [
  // Signable documents and e-signatures
  tenantSetting('documents', 'DOCUMENT_DEFAULT_EXPIRY_DAYS', 'integer', { min: 1, max: 365, defaultValue: '30' }),
  tenantSetting('documents', 'DOCUMENT_REMINDER_FIRST_DAYS', 'integer', { min: 1, max: 90, defaultValue: '3' }),
  tenantSetting('documents', 'DOCUMENT_REMINDER_INTERVAL_DAYS', 'integer', { min: 1, max: 90, defaultValue: '5' }),
  tenantSetting('documents', 'DOCUMENT_ALLOW_PAPER_DEFAULT', 'boolean', { defaultValue: 'false' }),
  tenantSetting('documents', 'DOCUMENT_SIGNING_CONSENT_TEXT', 'text', { maxLength: 4000 }),
  ...localizedSettings('documents', 'DOCUMENT_SIGNING_CONSENT_TEXT', 'text', { maxLength: 4000 }),
  tenantSetting('documents', 'DOCUMENT_SIGNING_CODE_TTL_MINUTES', 'integer', { min: 5, max: 60, defaultValue: '15' }),
];
