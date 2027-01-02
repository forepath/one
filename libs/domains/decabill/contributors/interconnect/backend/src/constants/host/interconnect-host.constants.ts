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

export const DETECT_TIMEOUT_MS = 60_000;

export const INSTALL_TIMEOUT_MS = 20 * 60_000;

export const REACHABLE_TIMEOUT_MS = 10 * 60_000;

export const SSH_WAIT_MS = 60_000;
