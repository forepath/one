/** Catalog key, module key and service tab id of the first-party Network Manager add-on. */
export const NETWORK_MANAGER_MODULE_KEY = 'network-manager';
export const NETWORK_MANAGER_TAB_ID = 'network-manager';

/** NgRx feature key of the Network Manager slice (registered by the contributor UI module). */
export const NETWORK_MANAGER_FEATURE_KEY = 'networkManager';

/** API error code of a host without the Network Manager tooling (the tab offers "Install"). */
export const NETWORK_TOOLING_MISSING_CODE = 'NETWORK_TOOLING_MISSING';

/** Navigation entry ids of the preset pages (customer and admin area). */
export const NETWORK_FIREWALL_PRESETS_PAGE_ID = 'firewall-presets';
export const NETWORK_IPS_PRESETS_PAGE_ID = 'ips-presets';

/** Route data of the preset pages: the admin area, and the kind of the presets. */
export const NETWORK_ADMIN_ROUTE_DATA_KEY = 'networkAdmin';
export const NETWORK_PRESET_KIND_ROUTE_DATA_KEY = 'networkPresetKind';

/** Reload interval while IDS / IPS is set up or removed, or a preset waits for its rollout. */
export const NETWORK_PRESETS_POLL_MS = 5_000;
