import type { ProviderSettingDefinition } from '@forepath/decabill/backend/util-contributor-host';

/** Console settings of the Alerts add-on (Administration → Settings → Add-ons → Alerts). */
export const ALERT_SETTINGS: readonly ProviderSettingDefinition[] = [
  {
    key: 'BILLING_ALERTS_MAX_CHANNELS',
    type: 'integer',
    min: 1,
    max: 200,
    defaultValue: '20',
    title: 'Channels per customer',
    description: 'How many notification channels a customer can add besides the login email.',
  },
  {
    key: 'BILLING_ALERTS_MAX_PRESETS',
    type: 'integer',
    min: 0,
    max: 200,
    defaultValue: '20',
    title: 'Presets per customer',
    description: 'How many alert presets a customer can create.',
  },
  {
    key: 'BILLING_ALERTS_MAX_RULES',
    type: 'integer',
    min: 1,
    max: 200,
    defaultValue: '50',
    title: 'Alerts per service',
    description: 'How many own alerts and alerts of presets a service can have.',
  },
  {
    key: 'BILLING_ALERTS_MESSAGES_PER_HOUR',
    type: 'integer',
    min: 1,
    max: 1000,
    defaultValue: '60',
    title: 'Messages per channel and hour',
    description: 'More messages to the same channel are left out and listed as not sent.',
  },
  {
    key: 'BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR',
    type: 'integer',
    min: 1,
    max: 10000,
    defaultValue: '200',
    title: 'Messages per customer and hour',
    description: 'Applies to all channels of a customer together. Further messages are listed as not sent.',
  },
  {
    key: 'BILLING_ALERTS_HISTORY_DAYS',
    type: 'integer',
    min: 7,
    max: 730,
    defaultValue: '90',
    title: 'History: retention (days)',
    description: 'Resolved alerts and sent messages older than this are deleted.',
  },
  {
    key: 'BILLING_ALERTS_CONCURRENCY',
    type: 'integer',
    min: 1,
    max: 32,
    defaultValue: '4',
    title: 'Services checked in parallel',
    description: 'Applies to checking alerts and to collecting server metrics.',
  },
  {
    key: 'BILLING_ALERTS_PROVIDER_CALLS',
    type: 'integer',
    min: 1,
    max: 1000,
    defaultValue: '30',
    title: 'Provider requests per minute',
    description:
      'Requests to providers for metrics in one minute; every period that is read counts. Services over the limit wait for the next one.',
  },
];

function integer(key: string): number {
  const definition = ALERT_SETTINGS.find((setting) => setting.key === key);
  const fallback = Number(definition?.defaultValue ?? 1);
  const parsed = Number.parseInt(process.env[key]?.trim() ?? '', 10);

  return Number.isFinite(parsed)
    ? Math.min(definition?.max ?? parsed, Math.max(definition?.min ?? parsed, parsed))
    : fallback;
}

export const alertMaxChannels = () => integer('BILLING_ALERTS_MAX_CHANNELS');
export const alertMaxPresets = () => integer('BILLING_ALERTS_MAX_PRESETS');
export const alertMaxRules = () => integer('BILLING_ALERTS_MAX_RULES');
export const alertMessagesPerHour = () => integer('BILLING_ALERTS_MESSAGES_PER_HOUR');
export const alertCustomerMessagesPerHour = () => integer('BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR');
export const alertHistoryDays = () => integer('BILLING_ALERTS_HISTORY_DAYS');
export const alertConcurrency = () => integer('BILLING_ALERTS_CONCURRENCY');
export const alertProviderCalls = () => integer('BILLING_ALERTS_PROVIDER_CALLS');
