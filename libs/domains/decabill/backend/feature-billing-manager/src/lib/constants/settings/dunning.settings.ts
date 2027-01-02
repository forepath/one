import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { DEFAULT_COLLECTION_PROVIDER } from '../../dunning/constants/collection.constants';
import {
  COLLECTION_MODES,
  DUNNING_INTEREST_RULES,
  DUNNING_MODES,
  DUNNING_THRESHOLD_PATTERN,
} from '../../dunning/constants/dunning.constants';
import { jobBatchSize, jobInterval, tenantSetting } from '../../utils/setting-definitions.utils';

export const DUNNING_SETTINGS: readonly SettingDefinition[] = [
  // Dunning (levels themselves: Administration → Dunning)
  tenantSetting('dunning', 'DUNNING_MODE', 'enum', { options: DUNNING_MODES, defaultValue: 'proposal' }),
  tenantSetting('dunning', 'DUNNING_MIN_AMOUNT', 'number', { min: 0, defaultValue: '0' }),
  tenantSetting('dunning', 'DUNNING_INTEREST_RULE', 'enum', { options: DUNNING_INTEREST_RULES, defaultValue: 'off' }),
  tenantSetting('dunning', 'DUNNING_INTEREST_FIXED_RATE_PERCENT', 'number', { min: 0, max: 100 }),
  tenantSetting('dunning', 'DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT', 'number', { min: -10, max: 50 }),
  tenantSetting('dunning', 'DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM', 'string', {
    maxLength: 10,
    pattern: '^\\d{4}-(01|07)-01$',
  }),
  tenantSetting('dunning', 'DUNNING_FLAT_FEE_BUSINESS', 'boolean', { defaultValue: 'false' }),
  tenantSetting('dunning', 'DUNNING_ORDER_BLOCK_THRESHOLD', 'string', {
    maxLength: 10,
    pattern: DUNNING_THRESHOLD_PATTERN,
    defaultValue: 'off',
  }),
  tenantSetting('dunning', 'DUNNING_SUSPENSION_THRESHOLD', 'string', {
    maxLength: 10,
    pattern: DUNNING_THRESHOLD_PATTERN,
    defaultValue: 'off',
  }),
  // Collection handover
  tenantSetting('collection', 'COLLECTION_MODE', 'enum', { options: COLLECTION_MODES, defaultValue: 'manual' }),
  tenantSetting('collection', 'COLLECTION_HANDOVER_GRACE_DAYS', 'integer', { min: 0, max: 365, defaultValue: '0' }),
  tenantSetting('collection', 'BILLING_DEFAULT_COLLECTION_PROVIDER', 'string', {
    maxLength: 64,
    defaultValue: DEFAULT_COLLECTION_PROVIDER,
  }),
  tenantSetting('collection', 'COLLECTION_AGENCY_NAME', 'string', { maxLength: 255 }),
  tenantSetting('collection', 'COLLECTION_AGENCY_EMAIL', 'email'),
  jobInterval('DUNNING_SCHEDULER_INTERVAL', '3600000'),
  jobBatchSize('DUNNING_SCHEDULER_BATCH_SIZE'),
];
