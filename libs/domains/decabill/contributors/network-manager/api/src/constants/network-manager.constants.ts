export const NETWORK_MANAGER_APPLY_BIN = '/usr/local/sbin/decabill-network-apply';

/** Re-run entry point for other modules (bonds and VLANs only, e.g. once their tunnel parents are up). */
export const NETWORK_APPLY_LINKS_COMMAND = `[ -x ${NETWORK_MANAGER_APPLY_BIN} ] && ${NETWORK_MANAGER_APPLY_BIN} --links || true`;
