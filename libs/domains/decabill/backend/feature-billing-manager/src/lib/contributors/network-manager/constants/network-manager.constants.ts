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
/**
 * Bonds and VLANs the apply program created (one name per line): only these are ever changed or removed by it, so
 * interfaces of the system or of other tools are never touched.
 */
export const NETWORK_MANAGER_LINKS_FILE = `${NETWORK_MANAGER_HOST_DIR}/links`;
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
/**
 * firewalld has no interface wildcards and no interface matches in rich rules: interfaces of owned link rules are
 * bound to this Decabill zone (target ACCEPT), forward rules go to the two Decabill policies (traffic leaving the
 * zone, traffic entering it).
 */
export const NETWORK_MANAGER_FIREWALLD_ZONE = 'decabill-ic';
export const NETWORK_MANAGER_FIREWALLD_FORWARD_POLICY = 'decabill-ic-fwd';
export const NETWORK_MANAGER_FIREWALLD_REVERSE_POLICY = 'decabill-ic-rev';

/** Firewall backends the Network Manager can manage. */
export const NETWORK_FIREWALL_BACKENDS = ['ufw', 'firewalld', 'nftables'] as const;
export type NetworkFirewallBackend = (typeof NETWORK_FIREWALL_BACKENDS)[number];

/** Upper bounds (rules and entries per service; comment length). */
export const MAX_NETWORK_RULES_PER_ITEM = 200;
export const MAX_NETWORK_ENTRIES_PER_ITEM = 200;
export const MAX_NETWORK_RULE_COMMENT_LENGTH = 64;

/** Linux interface names (IFNAMSIZ 15, no slashes or whitespace). */
export const NETWORK_INTERFACE_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,14}$/;

/** Linux bonding modes (kernel names). */
export const NETWORK_BOND_MODES = [
  'balance-rr',
  'active-backup',
  'balance-xor',
  'broadcast',
  '802.3ad',
  'balance-tlb',
  'balance-alb',
] as const;
export type NetworkBondMode = (typeof NETWORK_BOND_MODES)[number];
/** Modes with a preferred (primary) member. */
export const NETWORK_BOND_PRIMARY_MODES: readonly NetworkBondMode[] = ['active-backup', 'balance-tlb', 'balance-alb'];
/** Modes with a transmit hash policy. */
export const NETWORK_BOND_HASH_MODES: readonly NetworkBondMode[] = ['balance-xor', '802.3ad', 'balance-tlb'];
export const NETWORK_BOND_LACP_RATES = ['slow', 'fast'] as const;
export const NETWORK_BOND_HASH_POLICIES = ['layer2', 'layer2+3', 'layer3+4', 'encap2+3', 'encap3+4'] as const;
export const DEFAULT_NETWORK_BOND_MODE: NetworkBondMode = 'active-backup';
export const DEFAULT_NETWORK_BOND_MIIMON = 100;
export const MAX_NETWORK_BOND_MEMBERS = 8;
export const MIN_NETWORK_MTU = 576;
export const MAX_NETWORK_MTU = 9216;
/** Names of bonds created by Decabill (no dots: those are VLAN names by convention). */
export const NETWORK_BOND_NAME_PATTERN = /^[a-z][a-z0-9_-]{0,14}$/;
/** Names of VLANs created by Decabill (default `<parent>.<id>`). */
export const NETWORK_VLAN_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,14}$/;

/** Rule comments: letters, digits, space and a few punctuation marks (end up quoted in shell commands). */
export const NETWORK_RULE_COMMENT_PATTERN = /^[\p{L}\p{N} _.,:()/+-]*$/u;

/** Error code of the overview when the host has no usable tooling (the console offers "Install"). */
export const NETWORK_TOOLING_MISSING_CODE = 'NETWORK_TOOLING_MISSING';
/** Another change runs on the server, or a previous one still waits for its rollback. */
export const NETWORK_CHANGE_RUNNING_CODE = 'NETWORK_CHANGE_RUNNING';
