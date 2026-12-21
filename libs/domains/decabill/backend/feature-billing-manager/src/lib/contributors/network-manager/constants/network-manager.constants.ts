/** Catalog addon key, module key and service tab id of the first-party Network Manager add-on. */
export const NETWORK_MANAGER_MODULE_KEY = 'network-manager';
export const NETWORK_MANAGER_ADDON_KEY = 'network-manager';
export const NETWORK_MANAGER_TAB_ID = 'network-manager';

/** Node-action purposes (history of the node agent / SSH executions). */
export const NETWORK_MANAGER_PURPOSE = 'network-manager';
export const NETWORK_MANAGER_SETUP_PURPOSE = 'network-manager-setup';

/** Catalog add-on config fields (admin defaults only; order-time values are never trusted). */
export const NETWORK_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION = 'NETWORK_UNINSTALL_ON_DEACTIVATION';
export const NETWORK_MANAGER_CONFIG_CUSTOMER_ACCESS = 'NETWORK_CUSTOMER_ACCESS';
export const NETWORK_MANAGER_CONFIG_ROLLBACK_SECONDS = 'NETWORK_ROLLBACK_SECONDS';

export const DEFAULT_NETWORK_ROLLBACK_SECONDS = 120;
export const MIN_NETWORK_ROLLBACK_SECONDS = 60;
export const MAX_NETWORK_ROLLBACK_SECONDS = 600;

/** Decabill's host configuration root and the Network Manager state below it (root only). */
export const NETWORK_MANAGER_DECABILL_DIR = '/etc/decabill';
export const NETWORK_MANAGER_HOST_DIR = `${NETWORK_MANAGER_DECABILL_DIR}/network`;
/** nftables rules of the Decabill firewall (nftables backend only). */
export const NETWORK_MANAGER_FIREWALL_FILE = `${NETWORK_MANAGER_HOST_DIR}/firewall.nft`;
/** Addresses, routes, forwarding and NAT applied at boot by `decabill-network.service`. */
export const NETWORK_MANAGER_STATE_FILE = `${NETWORK_MANAGER_HOST_DIR}/network.conf`;
/** Pending changes (rollback scripts and markers). */
export const NETWORK_MANAGER_PENDING_DIR = `${NETWORK_MANAGER_HOST_DIR}/pending`;
export const NETWORK_MANAGER_APPLY_BIN = '/usr/local/sbin/decabill-network-apply';
/** Rolls back unconfirmed changes (at boot, and when a rollback timer is gone). */
export const NETWORK_MANAGER_RECOVER_BIN = '/usr/local/sbin/decabill-network-recover';
export const NETWORK_MANAGER_RECOVER_UNIT = 'decabill-network-recover.service';
/** Host-wide lock of network changes (flock; on tmpfs, so a reboot always releases it). */
export const NETWORK_MANAGER_CHANGE_LOCK = '/run/decabill-network-change.lock';
/** Install / uninstall log (root-owned directory, not world-writable like /tmp). */
export const NETWORK_MANAGER_INSTALL_LOG = '/var/log/decabill-network-install.log';
export const NETWORK_MANAGER_NETWORK_UNIT = 'decabill-network.service';
export const NETWORK_MANAGER_FIREWALL_UNIT = 'decabill-firewall.service';
/** Decabill nftables tables (filter and NAT). */
export const NETWORK_MANAGER_NFT_TABLE = 'decabill';
export const NETWORK_MANAGER_NFT_NAT_TABLE = 'decabill_nat';

/** Firewall backends the Network Manager can manage. */
export const NETWORK_FIREWALL_BACKENDS = ['ufw', 'firewalld', 'nftables'] as const;
export type NetworkFirewallBackend = (typeof NETWORK_FIREWALL_BACKENDS)[number];

/** Upper bounds (rules and entries per service; comment length). */
export const MAX_NETWORK_RULES_PER_ITEM = 200;
export const MAX_NETWORK_ENTRIES_PER_ITEM = 200;
export const MAX_NETWORK_RULE_COMMENT_LENGTH = 64;

/** Linux interface names (IFNAMSIZ 15, no slashes or whitespace). */
export const NETWORK_INTERFACE_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,14}$/;

/** Rule comments: letters, digits, space and a few punctuation marks (end up quoted in shell commands). */
export const NETWORK_RULE_COMMENT_PATTERN = /^[\p{L}\p{N} _.,:()/+-]*$/u;

/** Error code of the overview when the host has no usable tooling (the console offers "Install"). */
export const NETWORK_TOOLING_MISSING_CODE = 'NETWORK_TOOLING_MISSING';
