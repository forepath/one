/** Decabill-owned files on the host. */
export const UPDATE_MANAGER_HOST_DIR = '/etc/decabill/update-manager';

export const UPDATE_MANAGER_APT_AUTO_FILE = '/etc/apt/apt.conf.d/21decabill-auto-upgrades';

export const UPDATE_MANAGER_APT_ORIGINS_FILE = '/etc/apt/apt.conf.d/52decabill-unattended-upgrades';

/**
 * Pending Network Manager changes on the host (`<changeId>.pending`, waiting for confirmation or rollback). A reboot now
 * would lose the change or its rollback, so the reboot is refused. Kept here (no import from the other contributor).
 */
export const UPDATE_MANAGER_NETWORK_PENDING_GLOB = '/etc/decabill/network/pending/*.pending';
