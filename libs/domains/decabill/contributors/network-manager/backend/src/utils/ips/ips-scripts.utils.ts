import {
  buildHostPackageLockScript,
  buildHostPackageManagerScript,
} from '@forepath/decabill/backend/util-contributor-host';

import { SET_KEYS } from '../../constants/ips-table.constants';
import {
  FAIL2BAN_LOG,
  FAIL2BAN_STATE_DIR,
  IPS_APPLY_PROGRAM,
  IPS_UNIT,
  NETWORK_IPS_ACTION_MARKER,
  NETWORK_IPS_READY_MARKER,
  NETWORK_IPS_REMOVED_MARKER,
} from '../../constants/network-ips-scripts.constants';
import {
  NETWORK_IPS_ACTION_FILE,
  NETWORK_IPS_APPLY_BIN,
  NETWORK_IPS_HOST_DIR,
  NETWORK_IPS_JAIL_FILE,
  NETWORK_IPS_LOG,
  NETWORK_IPS_MANUAL_FILTER_FILE,
  NETWORK_IPS_MANUAL_KEY,
  NETWORK_IPS_NFT_TABLE,
  NETWORK_IPS_PACKAGES_FILE,
  NETWORK_IPS_SOURCES_FILE,
  NETWORK_IPS_TABLE_FILE,
  NETWORK_IPS_UNIT,
} from '../../constants/network-ips.constants';
import { NETWORK_MANAGER_DECABILL_DIR } from '../../constants/network-manager.constants';
import { writeFileCommand } from '../network-tooling-scripts.utils';

import { ipsJailName } from './ips-files.utils';
import { ipsSetName } from './ips-table.utils';

/** Apply program and unit are rewritten with every change (services set up by an older version). */
function programCommands(): string[] {
  return [
    writeFileCommand(NETWORK_IPS_APPLY_BIN, IPS_APPLY_PROGRAM, '700'),
    writeFileCommand(`/etc/systemd/system/${NETWORK_IPS_UNIT}`, IPS_UNIT, '644'),
    'systemctl daemon-reload',
  ];
}

/**
 * Installs Fail2Ban when it is missing (apt, or dnf with EPEL) and records what was installed; an existing one is used
 * as it is. The service of a new install stays stopped until Decabill's configuration is written. Prints
 * {@link NETWORK_IPS_READY_MARKER}.
 */
export function buildIpsInstallScript(): string {
  return [
    'set -e',
    'if command -v cloud-init > /dev/null 2>&1; then cloud-init status --wait > /dev/null 2>&1 || true; fi',
    'log() { echo "[$(date +\'%Y-%m-%d %H:%M:%S\')] $*"; }',
    '{',
    buildHostPackageLockScript(),
    buildHostPackageManagerScript(),
    `mkdir -p ${NETWORK_IPS_HOST_DIR}`,
    `chmod 700 ${NETWORK_MANAGER_DECABILL_DIR} ${NETWORK_IPS_HOST_DIR}`,
    `touch ${NETWORK_IPS_PACKAGES_FILE} && chmod 600 ${NETWORK_IPS_PACKAGES_FILE}`,
    'present() { if [ $HOST_PKG = apt ]; then dpkg-query -W -f \'${Status}\' "$1" 2> /dev/null | grep -q "ok installed"; else rpm -q "$1" > /dev/null 2>&1; fi; }',
    'NEW_PKGS=""',
    'need_pkg() { present "$1" || NEW_PKGS="$NEW_PKGS $1"; }',
    'FRESH=0',
    'if ! command -v fail2ban-client > /dev/null 2>&1; then',
    '  FRESH=1',
    '  if [ $HOST_PKG = apt ]; then',
    '    NEW_PKGS="fail2ban"',
    '  else',
    '    if ! present epel-release && ! dnf -q repolist --enabled 2> /dev/null | grep -qi "^epel"; then',
    '      log "Adding the EPEL repository"',
    '      dnf -y -q install epel-release || dnf -y -q install "oracle-epel-release-el$(rpm -E %rhel)" || dnf -y -q install "https://dl.fedoraproject.org/pub/epel/epel-release-latest-$(rpm -E %rhel).noarch.rpm"',
    '    fi',
    '    NEW_PKGS="fail2ban-server"',
    '    command -v selinuxenabled > /dev/null 2>&1 && need_pkg fail2ban-selinux',
    '  fi',
    'fi',
    // The systemd backend reads the journal through this module (only recommended by the packages).
    'need_pkg python3-systemd',
    'command -v nft > /dev/null 2>&1 || need_pkg nftables',
    'if [ -n "${NEW_PKGS// /}" ]; then',
    '  log "Installing: $NEW_PKGS"',
    '  pkg_update',
    '  pkg_install $NEW_PKGS',
    `  for p in $NEW_PKGS; do case "$p" in fail2ban*) grep -qx "$p" ${NETWORK_IPS_PACKAGES_FILE} || echo "$p" >> ${NETWORK_IPS_PACKAGES_FILE} ;; esac; done`,
    'fi',
    '[ $FRESH = 0 ] || systemctl stop fail2ban > /dev/null 2>&1 || true',
    // The repeat offender protection reads this log; without it (dnf does not start the service) it would be left out.
    `if [ $FRESH = 1 ] && [ ! -e ${FAIL2BAN_LOG} ]; then touch ${FAIL2BAN_LOG}; chmod 600 ${FAIL2BAN_LOG}; if command -v restorecon > /dev/null 2>&1; then restorecon ${FAIL2BAN_LOG} || true; fi; fi`,
    ...programCommands(),
    'command -v fail2ban-client > /dev/null',
    `} >> ${NETWORK_IPS_LOG} 2>&1`,
    `echo ${NETWORK_IPS_READY_MARKER}`,
  ].join('\n');
}

const IPS_FILES = [
  NETWORK_IPS_JAIL_FILE,
  NETWORK_IPS_ACTION_FILE,
  NETWORK_IPS_MANUAL_FILTER_FILE,
  NETWORK_IPS_TABLE_FILE,
  NETWORK_IPS_SOURCES_FILE,
] as const;

/**
 * Removes Decabill's jails, files and table, and the packages Decabill installed with their configuration, log and
 * block database (EPEL and dependencies stay: other software may use them by now). Prints {@link NETWORK_IPS_REMOVED_MARKER}.
 */
export function buildIpsUninstallScript(): string {
  return [
    'set -e',
    'log() { echo "[$(date +\'%Y-%m-%d %H:%M:%S\')] $*"; }',
    '{',
    // Never together with an installation that is still running on the server.
    buildHostPackageLockScript(),
    ...programCommands(),
    `rm -f ${IPS_FILES.join(' ')}`,
    NETWORK_IPS_APPLY_BIN,
    `if [ -s ${NETWORK_IPS_PACKAGES_FILE} ]; then`,
    buildHostPackageManagerScript(),
    `  IPS_PKGS="$(grep -E '^fail2ban[a-z0-9-]*$' ${NETWORK_IPS_PACKAGES_FILE} | tr '\\n' ' ' || true)"`,
    '  pkg_remove $IPS_PKGS',
    // Configuration, log and block database go too: old blocks would come back with the next installation. Files the
    // customer added to /etc/fail2ban belong to no package and stay.
    '  if [ $HOST_PKG = apt ]; then $APT_GET purge $IPS_PKGS || true; fi',
    `  if ! command -v fail2ban-client > /dev/null 2>&1; then rm -rf ${FAIL2BAN_STATE_DIR}; rm -f ${FAIL2BAN_LOG}*; fi`,
    'fi',
    `systemctl disable ${NETWORK_IPS_UNIT} > /dev/null 2>&1 || true`,
    `rm -f /etc/systemd/system/${NETWORK_IPS_UNIT} ${NETWORK_IPS_APPLY_BIN} ${NETWORK_IPS_PACKAGES_FILE}`,
    'systemctl daemon-reload || true',
    `rmdir ${NETWORK_IPS_HOST_DIR} 2> /dev/null || true`,
    `} >> ${NETWORK_IPS_LOG} 2>&1`,
    `echo ${NETWORK_IPS_REMOVED_MARKER}`,
  ].join('\n');
}

export function ipsApplyCommands(): { apply: string; rollback: string } {
  return {
    apply: [...programCommands(), NETWORK_IPS_APPLY_BIN].join('\n'),
    rollback: `${NETWORK_IPS_APPLY_BIN} || true`,
  };
}

/** Blocks one validated address by hand. */
export function buildIpsBlockScript(address: string): string {
  return [
    'set -e',
    `fail2ban-client set ${ipsJailName(NETWORK_IPS_MANUAL_KEY)} banip ${address} > /dev/null`,
    `echo ${NETWORK_IPS_ACTION_MARKER}`,
  ].join('\n');
}

/** Unblocks one validated address in every Decabill jail (other jails keep theirs). */
export function buildIpsUnblockScript(address: string): string {
  const family = address.includes(':') ? 6 : 4;

  return [
    `for jail in ${SET_KEYS.map(ipsJailName).join(' ')}; do fail2ban-client set "$jail" unbanip ${address} > /dev/null 2>&1 || true; done`,
    // An element Fail2Ban no longer knows (its database was reset) would otherwise stay blocked.
    `for set in ${SET_KEYS.map((key) => ipsSetName(key, family)).join(' ')}; do nft delete element inet ${NETWORK_IPS_NFT_TABLE} "$set" "{ ${address} }" 2> /dev/null || true; done`,
    `echo ${NETWORK_IPS_ACTION_MARKER}`,
  ].join('\n');
}
