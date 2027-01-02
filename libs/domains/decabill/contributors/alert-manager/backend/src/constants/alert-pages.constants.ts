import type { AddonNavigationEntryDefinition } from '@forepath/decabill/backend/util-contributor-host';

/** Pages of the add-on, also for the quick search. */
export const ALERT_CHANNELS_ENTRY_ID = 'alert-channels';
export const ALERT_PRESETS_ENTRY_ID = 'alert-presets';

const CHANNELS = { id: ALERT_CHANNELS_ENTRY_ID, label: 'Alert channels', icon: 'bell', order: 80 } as const;
const PRESETS = { id: ALERT_PRESETS_ENTRY_ID, label: 'Alert presets', icon: 'ui-checks', order: 81 } as const;

/** Channels and presets of a customer, and those of all customers for administrators. */
export const ALERT_PAGES: readonly AddonNavigationEntryDefinition[] = [
  { ...CHANNELS, area: 'customer' },
  { ...PRESETS, area: 'customer' },
  { ...CHANNELS, area: 'admin' },
  { ...PRESETS, area: 'admin' },
];
