import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { globalSetting, tenantSetting } from '../../utils/setting-definitions.utils';

export const VEHICLES_SETTINGS: readonly SettingDefinition[] = [
  // Fleet (vehicles, logbook, maps)
  tenantSetting('fleet', 'BILLING_VEHICLE_TRIP_EDIT_DAYS', 'integer', { min: 0, max: 365, defaultValue: '7' }),
  tenantSetting('fleet', 'BILLING_VEHICLE_POSITION_RETENTION_DAYS', 'integer', {
    min: 0,
    max: 3650,
    defaultValue: '30',
  }),
  tenantSetting('fleet', 'BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS', 'integer', {
    min: 1,
    max: 60,
    defaultValue: '6',
  }),
  tenantSetting('fleet', 'BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT', 'string', {
    maxLength: 16,
    pattern: '^[A-Za-z0-9._-]{1,16}$',
  }),
  globalSetting('fleet', 'BILLING_VEHICLE_ATTACHMENT_MAX_BYTES', 'integer', {
    min: 1024,
    max: 41943040,
    defaultValue: '20971520',
  }),
  globalSetting('fleet', 'BILLING_GEOCODING_ENABLED', 'boolean', { defaultValue: 'true' }),
  globalSetting('fleet', 'BILLING_GEOCODING_URL', 'url', { httpsOnly: true }),
  globalSetting('fleet', 'BILLING_GEOCODING_USER_AGENT', 'string', { maxLength: 200 }),
  globalSetting('fleet', 'BILLING_GEOCODING_EMAIL', 'string', { maxLength: 254 }),
  globalSetting('fleet', 'BILLING_MAP_TILE_URL', 'string', { maxLength: 300, pattern: '^https://[^\\s"\'<>]+$' }),
  globalSetting('fleet', 'BILLING_MAP_ATTRIBUTION', 'string', { maxLength: 300 }),
  globalSetting('fleet', 'BILLING_VEHICLE_REMINDERS_CRON', 'cron', {
    defaultValue: '15 6 * * *',
    restartRequired: true,
  }),
];
