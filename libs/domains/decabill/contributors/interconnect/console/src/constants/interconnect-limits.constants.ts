/** Host names of the device endpoint (optional; most devices dial out and need none). */
export const ENDPOINT_HOST_PATTERN = /^[A-Za-z0-9.:-]+$/;

/** Name and description: letters, digits, space and a few punctuation marks (backend pattern). */
export const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _.,:()/+-]*$/u;

/** Single-use invitation tokens (shown once): letters, digits, `-` and `_`. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export const OSPF_AREA_PATTERN = /^(\d{1,10}|\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/;
export const PEER_ASN_MAX = 4_294_967_294;
export const TEXT_PATTERN = /^[\p{L}\p{N} _.,:;!?()/+&'"#@-]*$/u;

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
