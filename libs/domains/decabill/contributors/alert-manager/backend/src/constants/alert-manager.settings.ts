import { addonSettingsCategory } from '@forepath/decabill/backend/util-contributor-host';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { ALERT_DISPLAY_NAME, ALERT_MODULE_KEY } from './alert-manager.constants';

const TENANT = {
  category: addonSettingsCategory(ALERT_MODULE_KEY),
  group: ALERT_DISPLAY_NAME,
  scope: 'tenant',
} as const;

/** A whole number. Values beyond the limits count as the limit, everything else as the default. */
function within(
  min: number,
  max: number,
  value: number,
): { type: 'integer'; min: number; max: number; default: string; parse: (raw: string | undefined) => number } {
  return {
    type: 'integer',
    min,
    max,
    default: String(value),
    parse: (raw): number => {
      const number = Number.parseInt(raw ?? '', 10);

      return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : value;
    },
  };
}

export const ALERT_SETTINGS = defineSettings(ALERT_MODULE_KEY, {
  maxChannels: {
    ...TENANT,
    ...within(1, 200, 20),
    env: 'BILLING_ALERTS_MAX_CHANNELS',
    title: 'Channels per customer',
    description: 'How many notification channels a customer can add besides the login email.',
  },
  maxPresets: {
    ...TENANT,
    ...within(0, 200, 20),
    env: 'BILLING_ALERTS_MAX_PRESETS',
    title: 'Presets per customer',
    description: 'How many alert presets a customer can create.',
  },
  maxRules: {
    ...TENANT,
    ...within(1, 200, 50),
    env: 'BILLING_ALERTS_MAX_RULES',
    title: 'Alerts per service',
    description: 'How many own alerts and alerts of presets a service can have.',
  },
  messagesPerHour: {
    ...TENANT,
    ...within(1, 1000, 60),
    env: 'BILLING_ALERTS_MESSAGES_PER_HOUR',
    title: 'Messages per channel and hour',
    description: 'More messages to the same channel are left out and listed as not sent.',
  },
  customerMessagesPerHour: {
    ...TENANT,
    ...within(1, 10_000, 200),
    env: 'BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR',
    title: 'Messages per customer and hour',
    description: 'Applies to all channels of a customer together. Further messages are listed as not sent.',
  },
  historyDays: {
    ...TENANT,
    ...within(7, 730, 90),
    env: 'BILLING_ALERTS_HISTORY_DAYS',
    title: 'History: retention (days)',
    description: 'Resolved alerts and sent messages older than this are deleted.',
  },
  concurrency: {
    ...TENANT,
    ...within(1, 32, 4),
    env: 'BILLING_ALERTS_CONCURRENCY',
    title: 'Services checked in parallel',
    description: 'Applies to checking alerts and to collecting server metrics.',
  },
  providerCalls: {
    ...TENANT,
    ...within(1, 1000, 30),
    env: 'BILLING_ALERTS_PROVIDER_CALLS',
    title: 'Provider requests per minute',
    description:
      'Requests to providers for metrics in one minute; every period that is read counts. Services over the limit wait for the next one.',
  },
});
