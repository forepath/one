/** Key of the add-on, the same as in the backend. */
export const NETWORK_MANAGER_KEY = 'network-manager';
export const NETWORK_MANAGER_TAB_ID = 'network-manager';

/** NgRx feature keys: the server, its IDS / IPS, its presets, the preset pages and the services of one preset. */
export const NETWORK_MANAGER_FEATURE_KEY = NETWORK_MANAGER_KEY;
export const NETWORK_IPS_FEATURE_KEY = `${NETWORK_MANAGER_KEY}.ips`;
export const NETWORK_SERVICE_PRESETS_FEATURE_KEY = `${NETWORK_MANAGER_KEY}.service-presets`;
export const NETWORK_PRESETS_FEATURE_KEY = `${NETWORK_MANAGER_KEY}.presets`;
export const NETWORK_PRESET_SERVICES_FEATURE_KEY = `${NETWORK_MANAGER_KEY}.preset-services`;

/** Navigation entry ids of the preset pages (customer and admin area). */
export const NETWORK_FIREWALL_PRESETS_PAGE_ID = 'firewall-presets';
export const NETWORK_IPS_PRESETS_PAGE_ID = 'ips-presets';

/** Route data of the preset pages: the admin area, and the kind of the presets. */
export const NETWORK_ADMIN_ROUTE_DATA_KEY = 'networkAdmin';
export const NETWORK_PRESET_KIND_ROUTE_DATA_KEY = 'networkPresetKind';

/** A running install and pending rollbacks: reload until they finished. */
export const NETWORK_MANAGER_POLL_MS = 15_000;

/** Reload interval while IDS / IPS is set up or removed, or a preset waits for its rollout. */
export const NETWORK_PRESETS_POLL_MS = 5_000;
