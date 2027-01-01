/** Catalog key, module key and service tab id of the first-party Interconnect add-on. */
export const INTERCONNECT_MODULE_KEY = 'interconnect';
export const INTERCONNECT_TAB_ID = 'interconnect';

/** Navigation entry id of the customer and admin "Networks" pages (`/addons/networks`, `/administration/extensions/networks`). */
export const INTERCONNECT_NETWORKS_PAGE_ID = 'networks';

/** NgRx feature key of the Interconnect slice (registered by the contributor UI module). */
export const INTERCONNECT_FEATURE_KEY = 'interconnect';

/** Route data flag of the admin pages (same components, admin endpoints). */
export const INTERCONNECT_ADMIN_ROUTE_DATA_KEY = 'interconnectAdmin';

/** API error codes of the Interconnect endpoints (localized in `interconnect.errors.ts`). */
export const INTERCONNECT_ERROR_CODES = [
  'INTERCONNECT_READ_ONLY',
  'INTERCONNECT_LIMIT_REACHED',
  'INTERCONNECT_ADDRESS_CONFLICT',
  'INTERCONNECT_POOL_EXHAUSTED',
  'INTERCONNECT_HUB_REQUIRED',
  'INTERCONNECT_DYNAMIC_ROUTING_DISABLED',
  'INTERCONNECT_FOREIGN_FRR_CONFIG',
  'INTERCONNECT_DYNAMIC_NETWORK_CONFLICT',
  'INTERCONNECT_PEERING_DISABLED',
  'INTERCONNECT_PEERING_INVALID',
  'INTERCONNECT_PEERING_LINK_READ_ONLY',
  'INTERCONNECT_PEERING_NO_PROPOSAL',
  'INTERCONNECT_TOOLING_MISSING',
  'INTERCONNECT_WAITING_FOR_NETWORK_MANAGER',
  'INTERCONNECT_WIREGUARD_UNAVAILABLE',
  'INTERCONNECT_ENDPOINT_INVALID',
  'INTERCONNECT_ENDPOINT_UNREACHABLE',
  'INTERCONNECT_IN_USE',
] as const;
export type InterconnectErrorCode = (typeof INTERCONNECT_ERROR_CODES)[number];

/** Default MTU per transport (matches the backend). */
export const INTERCONNECT_DEFAULT_MTU: Readonly<Record<string, number>> = {
  wireguard: 1420,
  gre: 1476,
  gretap: 1462,
  vxlan: 1450,
};

/** Input limits (mirroring the backend validation). */
export const INTERCONNECT_MAX_NAME_LENGTH = 64;
export const INTERCONNECT_MAX_DESCRIPTION_LENGTH = 500;
export const INTERCONNECT_MAX_COMMENT_LENGTH = 64;
export const INTERCONNECT_MAX_POLICY_RULES = 200;
export const INTERCONNECT_MAX_PEERING_PREFIXES = 32;
/** Private address space peering prefixes must lie in (RFC 1918, RFC 6598, ULA), mirroring the backend. */
export const INTERCONNECT_PEERING_PRIVATE_RANGES: readonly string[] = [
  '10.0.0.0/8',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '100.64.0.0/10',
  'fc00::/7',
];
/** Shortest peering prefix per family. */
export const INTERCONNECT_PEERING_MIN_PREFIX_V4 = 8;
export const INTERCONNECT_PEERING_MIN_PREFIX_V6 = 32;
export const INTERCONNECT_MAX_ENDPOINT_HOST_LENGTH = 253;
export const INTERCONNECT_MAX_BGP_PASSWORD_LENGTH = 80;
export const INTERCONNECT_MIN_MTU = 1280;
export const INTERCONNECT_MAX_MTU = 9000;
export const INTERCONNECT_MAX_METRIC = 65_535;
