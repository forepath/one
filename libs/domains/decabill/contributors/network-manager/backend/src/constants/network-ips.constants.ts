import { NETWORK_MANAGER_DECABILL_DIR } from './network-manager.constants';

/**
 * IDS / IPS of the Network add-on: Fail2Ban with Decabill's own jails, blocking in Decabill's own nftables table. Off
 * until it is enabled for a service. Every file below is Decabill's; an existing Fail2Ban setup keeps its own jails.
 */
export const NETWORK_IPS_HOST_DIR = `${NETWORK_MANAGER_DECABILL_DIR}/ips`;

/** Own table: independent of ufw, firewalld and the Decabill firewall table, so it survives a firewall switch. */
export const NETWORK_IPS_NFT_TABLE = 'decabill_ips';

export const NETWORK_IPS_TABLE_FILE = `${NETWORK_IPS_HOST_DIR}/table.nft`;

/** Addresses Decabill connected from over SSH (one per line): never blocked, also while the node agent is used. */
export const NETWORK_IPS_SOURCES_FILE = `${NETWORK_IPS_HOST_DIR}/sources`;

/** Packages Decabill installed: only these are ever removed. */
export const NETWORK_IPS_PACKAGES_FILE = `${NETWORK_IPS_HOST_DIR}/installed-packages`;

/** Set when Decabill started a Fail2Ban that was installed but not running. */
export const NETWORK_IPS_STARTED_FILE = `${NETWORK_IPS_HOST_DIR}/started-service`;

export const NETWORK_IPS_APPLY_BIN = '/usr/local/sbin/decabill-ips-apply';

/** Loads the table at boot, before Fail2Ban restores its blocks. */
export const NETWORK_IPS_UNIT = 'decabill-ips.service';

export const NETWORK_IPS_LOG = '/var/log/decabill-ips-install.log';

export const NETWORK_IPS_JAIL_FILE = '/etc/fail2ban/jail.d/decabill.local';

export const NETWORK_IPS_ACTION_FILE = '/etc/fail2ban/action.d/decabill-ips.conf';

export const NETWORK_IPS_MANUAL_FILTER_FILE = '/etc/fail2ban/filter.d/decabill-manual.conf';

/** Prefix of Decabill's jails. */
export const NETWORK_IPS_JAIL_PREFIX = 'decabill-';

/** Jail that holds addresses blocked by hand (no log source; blocked until they are unblocked). */
export const NETWORK_IPS_MANUAL_KEY = 'manual';

export const NETWORK_IPS_MODES = ['detect', 'block'] as const;

export type NetworkIpsMode = (typeof NETWORK_IPS_MODES)[number];

/** Structured protections. The keys are stored and part of jail and set names on the host: never rename one. */
export const NETWORK_IPS_PROTECTION_KEYS = [
  'sshd',
  'recidive',
  'postfix',
  'dovecot',
  'exim',
  'nginx-auth',
  'nginx-scan',
  'apache-auth',
  'apache-scan',
  'vsftpd',
  'proftpd',
  'pure-ftpd',
] as const;

export type NetworkIpsProtectionKey = (typeof NETWORK_IPS_PROTECTION_KEYS)[number];

export const MIN_NETWORK_IPS_RETRIES = 1;

export const MAX_NETWORK_IPS_RETRIES = 1000;

/** Find and ban time in seconds. */
export const MIN_NETWORK_IPS_SECONDS = 60;

export const MAX_NETWORK_IPS_SECONDS = 31_536_000;

export const MAX_NETWORK_IPS_ALLOWLIST = 100;

/** Blocked addresses read from the host per protection (the count is always complete). */
export const MAX_NETWORK_IPS_BLOCKED_ROWS = 500;

/** Stable error codes of the IDS / IPS API (the console localizes them). */
export const NETWORK_IPS_NOT_ENABLED_CODE = 'NETWORK_IPS_NOT_ENABLED';

export const NETWORK_IPS_BUSY_CODE = 'NETWORK_IPS_BUSY';

export const NETWORK_IPS_PRESET_CODE = 'NETWORK_IPS_MANAGED_BY_PRESET';

export const NETWORK_IPS_PROTECTED_ADDRESS_CODE = 'NETWORK_IPS_PROTECTED_ADDRESS';

/** Charts of the service's Monitoring section (counts only, never addresses). */
export const NETWORK_IPS_CHART_BLOCKED = 'network_ips_blocked';

export const NETWORK_IPS_CHART_EVENTS = 'network_ips_events';

/** Notice codes (`addon.notice`) of the module. */
export const NETWORK_NOTICE_IPS_INACTIVE = 'network_manager.ips_inactive';

export const NETWORK_NOTICE_IPS_FAILED = 'network_manager.ips_setup_failed';

export const NETWORK_NOTICE_PRESET_FAILED = 'network_manager.preset_failed';
