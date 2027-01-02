export const MAX_INTERCONNECT_NETWORK_NAME_LENGTH = 64;
export const MAX_INTERCONNECT_DESCRIPTION_LENGTH = 500;
export const MAX_INTERCONNECT_MEMBER_NAME_LENGTH = 64;
export const MAX_INTERCONNECT_POLICY_RULES = 200;
export const MAX_INTERCONNECT_POLICY_COMMENT_LENGTH = 64;
export const MAX_INTERCONNECT_BGP_PEERS_PER_MEMBER = 16;
export const MAX_INTERCONNECT_PEERING_PREFIXES = 32;
export const MAX_INTERCONNECT_ENDPOINT_HOST_LENGTH = 253;
export const MAX_INTERCONNECT_BGP_PASSWORD_LENGTH = 80;
export const MAX_INTERCONNECT_ERROR_LENGTH = 300;

/** Names, descriptions and comments: letters, digits, space and a few punctuation marks. */
export const INTERCONNECT_NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _.,:()/+-]*$/u;
export const INTERCONNECT_TEXT_PATTERN = /^[\p{L}\p{N} _.,:;!?()/+&'"#@-]*$/u;

/** Maximum length of a pinned underlay endpoint (an IPv4 / IPv6 address). */
export const MAX_INTERCONNECT_ENDPOINT_PIN_LENGTH = 64;
