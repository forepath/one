import type { AddonNavigationEntryDefinition } from '@forepath/decabill/backend/util-contributor-host';

/** Rule presets of the Network add-on: firewall rules, and IDS / IPS settings. */
export const NETWORK_PRESET_KINDS = ['firewall', 'ips'] as const;

export type NetworkPresetKind = (typeof NETWORK_PRESET_KINDS)[number];

/** Sidebar pages of the module (customer and admin area). */
export const NETWORK_FIREWALL_PRESETS_PAGE_ID = 'firewall-presets';

export const NETWORK_IPS_PRESETS_PAGE_ID = 'ips-presets';

export const NETWORK_PRESET_ROLLOUT_JOB = 'preset-rollout';

export const MAX_NETWORK_PRESETS_PER_USER = 100;

export const MAX_NETWORK_PRESET_RULES = 100;

export const MAX_NETWORK_PRESET_NAME_LENGTH = 100;

export const MAX_NETWORK_PRESET_DESCRIPTION_LENGTH = 500;

/** Services assigned with one request. */
export const MAX_NETWORK_PRESET_ASSIGN = 100;

/**
 * `pending`: waits for its rollout; `sync`: the server has the preset's current version; `update_available`: the
 * preset changed, and the server needs a confirmation (it has overrides, or may only be changed by the provider);
 * `failed`: the last attempt failed (the rollout stops there for this customer).
 */
export const NETWORK_PRESET_STATES = ['pending', 'sync', 'update_available', 'failed'] as const;

export type NetworkPresetState = (typeof NETWORK_PRESET_STATES)[number];

/** Why a rule or protection of a preset has no effect on one server. */
export const NETWORK_PRESET_ISSUE_CODES = [
  'duplicate',
  'unsupported',
  'protected_port',
  'interface_missing',
  'service_missing',
  'limit',
] as const;

export type NetworkPresetIssueCode = (typeof NETWORK_PRESET_ISSUE_CODES)[number];

export interface NetworkPresetIssue {
  /** Rule id (firewall) or protection key (IDS / IPS). */
  ref: string;
  code: NetworkPresetIssueCode;
}

export const NETWORK_PRESET_IN_USE_CODE = 'NETWORK_PRESET_IN_USE';

export const NETWORK_PRESET_READ_ONLY_CODE = 'NETWORK_PRESET_READ_ONLY';

export const NETWORK_PRESET_NAME_CODE = 'NETWORK_PRESET_NAME_EXISTS';

export const NETWORK_PRESET_ASSIGNED_CODE = 'NETWORK_PRESET_ASSIGNED';

export const NETWORK_PRESET_COOLDOWN_CODE = 'NETWORK_PRESET_COOLDOWN';

/** Customers a preset is rolled out to at the same time (one server each). */
export const NETWORK_PRESET_PARALLEL_CUSTOMERS = 4;

/** Customers wait this long after a failure of a provided preset before they can queue a server for it again. */
export const NETWORK_PRESET_COOLDOWN_MS = 15 * 60_000;

/** Preset pages, for customers and administrators. */
export const NETWORK_PRESET_PAGES: readonly AddonNavigationEntryDefinition[] = (['customer', 'admin'] as const).flatMap(
  (area) => [
    { id: NETWORK_FIREWALL_PRESETS_PAGE_ID, area, label: 'Firewall presets', icon: 'bricks', order: 110 },
    { id: NETWORK_IPS_PRESETS_PAGE_ID, area, label: 'IDS / IPS presets', icon: 'shield-check', order: 111 },
  ],
);
