/** Catalog addon key, module key and service tab id of the first-party Interconnect add-on. */
export const INTERCONNECT_MODULE_KEY = 'interconnect';
export const INTERCONNECT_ADDON_KEY = 'interconnect';
export const INTERCONNECT_TAB_ID = 'interconnect';
/** Navigation entry id of the customer and admin "Networks" areas. */
export const INTERCONNECT_NAVIGATION_ENTRY_ID = 'networks';
export const INTERCONNECT_NAVIGATION_ICON = 'diagram-3';
export const INTERCONNECT_DISPLAY_NAME = 'Interconnect';

/** Interconnect depends on the Network Manager (firewall openings, forwarding, change pipeline). */
export const INTERCONNECT_REQUIRED_MODULE_KEY = 'network-manager';

/** Node-action purposes (history of the node agent / SSH executions). */
export const INTERCONNECT_PURPOSE = 'interconnect';
export const INTERCONNECT_SETUP_PURPOSE = 'interconnect-setup';

/** Contributor jobs. */
export const INTERCONNECT_RECONCILE_JOB = 'reconcile-interconnect';
export const INTERCONNECT_COLLECT_JOB = 'collect-interconnect';

/** Catalog add-on config fields (admin defaults only; order-time values are never trusted). */
export const INTERCONNECT_CONFIG_CUSTOMER_ACCESS = 'INTERCONNECT_CUSTOMER_ACCESS';
export const INTERCONNECT_CONFIG_UNINSTALL_ON_DEACTIVATION = 'INTERCONNECT_UNINSTALL_ON_DEACTIVATION';
export const INTERCONNECT_CUSTOMER_ACCESS_VALUES = ['write', 'read'] as const;
export type InterconnectCustomerAccess = (typeof INTERCONNECT_CUSTOMER_ACCESS_VALUES)[number];
export const DEFAULT_INTERCONNECT_CUSTOMER_ACCESS: InterconnectCustomerAccess = 'write';

/** Owner module of the Network Manager rows Interconnect creates (owned openings, forwarding). */
export const INTERCONNECT_NM_OWNER_MODULE = INTERCONNECT_MODULE_KEY;

// ---- host layout ----

/** Decabill's host configuration root and the Interconnect state below it (root only, 700). */
export const INTERCONNECT_DECABILL_DIR = '/etc/decabill';
export const INTERCONNECT_HOST_DIR = `${INTERCONNECT_DECABILL_DIR}/interconnect`;
/** WireGuard private key of the host (generated on the host, never leaves it). */
export const INTERCONNECT_PRIVATE_KEY_FILE = `${INTERCONNECT_HOST_DIR}/private.key`;
/** Links, addresses and routes applied by `decabill-interconnect-apply`. */
export const INTERCONNECT_CONF_FILE = `${INTERCONNECT_HOST_DIR}/interconnect.conf`;
/** Mesh traffic policy (`table inet decabill_ic`). */
export const INTERCONNECT_POLICY_FILE = `${INTERCONNECT_HOST_DIR}/policy.nft`;
/** Pre-shared keys per link (`psk/<interface>.key`, 600; transit-only in the backend, persisted on the host). */
export const INTERCONNECT_PSK_DIR = `${INTERCONNECT_HOST_DIR}/psk`;
/** BGP passwords per neighbor (`secrets/bgp-<id>.pw`, 600; transit-only in the backend, persisted on the host). */
export const INTERCONNECT_SECRETS_DIR = `${INTERCONNECT_HOST_DIR}/secrets`;
/** Runtime state of the apply program (link signatures, WireGuard probe; tmpfs, gone after a reboot like the links). */
export const INTERCONNECT_RUN_DIR = '/run/decabill-interconnect';
/** Generated FRR configuration (copied to /etc/frr/frr.conf when dynamic routing is on). */
export const INTERCONNECT_FRR_DIR = `${INTERCONNECT_HOST_DIR}/frr`;
export const INTERCONNECT_FRR_FILE = `${INTERCONNECT_FRR_DIR}/frr.conf`;
/** Marks which tooling packages Decabill installed (removed again by the uninstall script). */
export const INTERCONNECT_INSTALLED_PACKAGES_FILE = `${INTERCONNECT_HOST_DIR}/installed-packages`;
export const INTERCONNECT_APPLY_BIN = '/usr/local/sbin/decabill-interconnect-apply';
export const INTERCONNECT_UNIT = 'decabill-interconnect.service';
/** Install / uninstall log (root-owned directory, not world-writable like /tmp). */
export const INTERCONNECT_INSTALL_LOG = '/var/log/decabill-interconnect-install.log';
/** FRR files of the distribution package. */
export const INTERCONNECT_SYSTEM_FRR_CONF = '/etc/frr/frr.conf';
export const INTERCONNECT_SYSTEM_FRR_DAEMONS = '/etc/frr/daemons';
/** First line of every FRR configuration Decabill writes (dynamic mode is refused for other frr.conf files). */
export const INTERCONNECT_FRR_MANAGED_MARKER = '! managed by decabill interconnect';
/** Network Manager unit that has to be up before the mesh is applied at boot. */
export const INTERCONNECT_NM_NETWORK_UNIT = 'decabill-network.service';

/** nftables table of the mesh traffic policy (filters only `dic-*` interfaces). */
export const INTERCONNECT_NFT_TABLE = 'decabill_ic';

/** Every mesh interface is `dic-<8 hex>` (IFNAMSIZ 15). */
export const INTERCONNECT_INTERFACE_PREFIX = 'dic-';
/** nftables / ufw wildcard of the mesh interfaces. */
export const INTERCONNECT_INTERFACE_WILDCARD = 'dic-*';
export const INTERCONNECT_INTERFACE_NAME_PATTERN = /^dic-[0-9a-f]{8}$/;

// ---- model ----

export const INTERCONNECT_TRANSPORTS = ['wireguard', 'gre', 'gretap', 'vxlan'] as const;
export type InterconnectTransport = (typeof INTERCONNECT_TRANSPORTS)[number];
/** Transports without encryption (allowed on every underlay, flagged with a warning). */
export const INTERCONNECT_UNENCRYPTED_TRANSPORTS: readonly InterconnectTransport[] = ['gre', 'gretap', 'vxlan'];

export const INTERCONNECT_NETWORK_MODES = ['static', 'dynamic'] as const;
export type InterconnectNetworkMode = (typeof INTERCONNECT_NETWORK_MODES)[number];

export const INTERCONNECT_POLICY_DEFAULTS = ['allow', 'deny'] as const;
export type InterconnectPolicyDefault = (typeof INTERCONNECT_POLICY_DEFAULTS)[number];

export const INTERCONNECT_MEMBER_KINDS = ['server', 'external'] as const;
export type InterconnectMemberKind = (typeof INTERCONNECT_MEMBER_KINDS)[number];

export const INTERCONNECT_MEMBER_ROLES = ['member', 'hub', 'gateway'] as const;
export type InterconnectMemberRole = (typeof INTERCONNECT_MEMBER_ROLES)[number];

export const INTERCONNECT_MEMBER_STATUSES = [
  'waiting',
  'joining',
  'active',
  'failed',
  'leaving',
  'unreachable',
] as const;
export type InterconnectMemberStatus = (typeof INTERCONNECT_MEMBER_STATUSES)[number];

export const INTERCONNECT_SYNC_STATUSES = ['in_sync', 'pending', 'failed'] as const;
export type InterconnectSyncStatus = (typeof INTERCONNECT_SYNC_STATUSES)[number];

export const INTERCONNECT_UNDERLAYS = ['private', 'public'] as const;
export type InterconnectUnderlay = (typeof INTERCONNECT_UNDERLAYS)[number];

export const INTERCONNECT_LINK_STATUSES = ['pending', 'up', 'down', 'unknown'] as const;
export type InterconnectLinkStatus = (typeof INTERCONNECT_LINK_STATUSES)[number];

export const INTERCONNECT_SUBNET_SOURCES = ['manual', 'detected'] as const;
export type InterconnectSubnetSource = (typeof INTERCONNECT_SUBNET_SOURCES)[number];

export const INTERCONNECT_POLICY_ACTIONS = ['allow', 'deny'] as const;
export type InterconnectPolicyAction = (typeof INTERCONNECT_POLICY_ACTIONS)[number];

export const INTERCONNECT_POLICY_PROTOCOLS = ['any', 'tcp', 'udp', 'icmp'] as const;
export type InterconnectPolicyProtocol = (typeof INTERCONNECT_POLICY_PROTOCOLS)[number];

export const INTERCONNECT_POLICY_ENDPOINT_KINDS = ['any', 'member', 'subnet', 'cidr'] as const;
export type InterconnectPolicyEndpointKind = (typeof INTERCONNECT_POLICY_ENDPOINT_KINDS)[number];

export const INTERCONNECT_PEERING_STATUSES = ['pending', 'active', 'revoked', 'expired'] as const;
export type InterconnectPeeringStatus = (typeof INTERCONNECT_PEERING_STATUSES)[number];

export const INTERCONNECT_CHANGE_STATUSES = ['pending', 'applied', 'failed', 'rolled_back'] as const;
export type InterconnectChangeStatus = (typeof INTERCONNECT_CHANGE_STATUSES)[number];

// ---- MTU, keepalive, ranges ----

export const INTERCONNECT_DEFAULT_MTU: Readonly<Record<InterconnectTransport, number>> = {
  wireguard: 1420,
  gre: 1476,
  gretap: 1462,
  vxlan: 1450,
};
export const INTERCONNECT_MIN_MTU = 1280;
export const INTERCONNECT_MAX_MTU = 9000;
/** PersistentKeepalive of every WireGuard peer (keeps NAT mappings of external members open). */
export const INTERCONNECT_WIREGUARD_KEEPALIVE_SECONDS = 25;
/** VXLAN network identifiers (24 bit, 0 reserved). */
export const INTERCONNECT_VNI_MIN = 1;
export const INTERCONNECT_VNI_MAX = 16_777_215;
/** GRE keys (32 bit, 0 = no key). */
export const INTERCONNECT_GRE_KEY_MIN = 1;
export const INTERCONNECT_GRE_KEY_MAX = 4_294_967_295;
/** Private 4-byte ASNs (RFC 6996). */
export const INTERCONNECT_ASN_MIN = 4_200_000_000;
export const INTERCONNECT_ASN_MAX = 4_294_967_294;
/** Public / 2-byte ASNs accepted for external BGP peers. */
export const INTERCONNECT_PEER_ASN_MIN = 1;
export const INTERCONNECT_PEER_ASN_MAX = 4_294_967_294;
/** Default OSPF area. */
export const INTERCONNECT_DEFAULT_OSPF_AREA = '0.0.0.0';
/** Default route metric of announced subnets. */
export const INTERCONNECT_DEFAULT_SUBNET_METRIC = 100;
export const INTERCONNECT_MAX_METRIC = 65_535;

// ---- limits ----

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

// ---- markers, notices, error codes ----

export const INTERCONNECT_NOTICE_JOIN_FAILED = 'interconnect.join_failed';
export const INTERCONNECT_NOTICE_LINK_DOWN = 'interconnect.link_down';
export const INTERCONNECT_NOTICE_WIREGUARD_UNAVAILABLE = 'interconnect.wireguard_unavailable';

/** Recovery notices (`<code>.resolved`) sent when an open notice of the service resolves (plain-text fallbacks). */
export const INTERCONNECT_RECOVERY_JOINED = {
  defaultMessage: {
    en: 'The server joined its Interconnect network.',
    de: 'Der Server ist seinem Interconnect-Netzwerk beigetreten.',
  },
} as const;
export const INTERCONNECT_RECOVERY_LINKS_UP = {
  defaultMessage: {
    en: 'All Interconnect links of this server are up again.',
    de: 'Alle Interconnect-Verbindungen dieses Servers sind wieder aktiv.',
  },
} as const;
export const INTERCONNECT_RECOVERY_WIREGUARD_AVAILABLE = {
  defaultMessage: {
    en: 'WireGuard is available on this server again.',
    de: 'WireGuard ist auf diesem Server wieder verfügbar.',
  },
} as const;

/** Overview error code when the host has no usable tooling (the console offers "Install"). */
export const INTERCONNECT_TOOLING_MISSING_CODE = 'INTERCONNECT_TOOLING_MISSING';
/** The required Network Manager is not ready yet (member status `waiting`). */
export const INTERCONNECT_WAITING_FOR_NETWORK_MANAGER_CODE = 'INTERCONNECT_WAITING_FOR_NETWORK_MANAGER';
/** EL10 RHEL-84185: the kernel / userspace cannot create WireGuard links. */
export const INTERCONNECT_WIREGUARD_UNAVAILABLE_CODE = 'INTERCONNECT_WIREGUARD_UNAVAILABLE';
export const INTERCONNECT_LIMIT_REACHED_CODE = 'INTERCONNECT_LIMIT_REACHED';
export const INTERCONNECT_ADDRESS_CONFLICT_CODE = 'INTERCONNECT_ADDRESS_CONFLICT';
export const INTERCONNECT_POOL_EXHAUSTED_CODE = 'INTERCONNECT_POOL_EXHAUSTED';
/** The network or member is used by another add-on (e.g. a Docker swarm). */
export const INTERCONNECT_IN_USE_CODE = 'INTERCONNECT_IN_USE';
export const INTERCONNECT_HUB_REQUIRED_CODE = 'INTERCONNECT_HUB_REQUIRED';
export const INTERCONNECT_READ_ONLY_CODE = 'INTERCONNECT_READ_ONLY';
export const INTERCONNECT_PEERING_DISABLED_CODE = 'INTERCONNECT_PEERING_DISABLED';
export const INTERCONNECT_PEERING_INVALID_CODE = 'INTERCONNECT_PEERING_INVALID';
/** The accepting side of a peering cannot change the peering link (the inviting side manages it). */
export const INTERCONNECT_PEERING_LINK_READ_ONLY_CODE = 'INTERCONNECT_PEERING_LINK_READ_ONLY';
/** No prefix proposal of the other side is open (confirm / reject). */
export const INTERCONNECT_PEERING_NO_PROPOSAL_CODE = 'INTERCONNECT_PEERING_NO_PROPOSAL';
export const INTERCONNECT_DYNAMIC_ROUTING_DISABLED_CODE = 'INTERCONNECT_DYNAMIC_ROUTING_DISABLED';
/** A server can be in only one network with dynamic routing (one FRR configuration per host). */
export const INTERCONNECT_DYNAMIC_NETWORK_CONFLICT_CODE = 'INTERCONNECT_DYNAMIC_NETWORK_CONFLICT';
/** Dynamic mode refused: the host has an frr.conf that Decabill did not write. */
export const INTERCONNECT_FOREIGN_FRR_CONFIG_CODE = 'INTERCONNECT_FOREIGN_FRR_CONFIG';
/** 400: a pinned underlay endpoint is not an address of that server end (or the end is an external device). */
export const INTERCONNECT_ENDPOINT_INVALID_CODE = 'INTERCONNECT_ENDPOINT_INVALID';
/** 409: the pinned underlay endpoints cannot reach each other (family mismatch, no address in the same network). */
export const INTERCONNECT_ENDPOINT_UNREACHABLE_CODE = 'INTERCONNECT_ENDPOINT_UNREACHABLE';
/** Maximum length of a pinned underlay endpoint (an IPv4 / IPv6 address). */
export const MAX_INTERCONNECT_ENDPOINT_PIN_LENGTH = 64;
