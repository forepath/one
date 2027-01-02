import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { jobBatchSize, jobInterval, localizedSettings, tenantSetting } from '../../utils/setting-definitions.utils';
import { EINVOICE_FORMAT_VALUES } from '../e-invoice-format.constants';

const DELIVERY_TERMS_CODES = [
  '',
  'EXW',
  'FCA',
  'CPT',
  'CIP',
  'DAP',
  'DPU',
  'DDP',
  'FAS',
  'FOB',
  'CFR',
  'CIF',
  'CUSTOM',
];

export const INVOICES_SETTINGS: readonly SettingDefinition[] = [
  // Documents (terms and formats)
  tenantSetting('documents', 'BILLING_DEFAULT_PAYMENT_DUE_DAYS', 'integer', { min: 0, max: 365, defaultValue: '14' }),
  tenantSetting('documents', 'BILLING_DEFAULT_DELIVERY_TERMS_CODE', 'enum', { options: DELIVERY_TERMS_CODES }),
  tenantSetting('documents', 'BILLING_DEFAULT_DELIVERY_TERMS_PLACE', 'string'),
  tenantSetting('documents', 'BILLING_DEFAULT_DELIVERY_TERMS_TEXT', 'text', { maxLength: 2000 }),
  ...localizedSettings('documents', 'BILLING_DEFAULT_DELIVERY_TERMS_TEXT', 'text', { maxLength: 2000 }),
  tenantSetting('documents', 'BILLING_EINVOICE_FORMAT', 'enum', { options: ['', ...EINVOICE_FORMAT_VALUES] }),
  jobInterval('INVOICE_OVERDUE_SCHEDULER_INTERVAL', '86400000'),
  jobBatchSize('INVOICE_OVERDUE_SCHEDULER_BATCH_SIZE'),
  jobInterval('OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL', '86400000'),
];
