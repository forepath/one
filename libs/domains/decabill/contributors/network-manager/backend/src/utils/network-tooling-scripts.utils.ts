import { NETWORK_MANAGER_APPLY_BIN, type NetworkChangeFile } from '@decabill/network-manager-api';
import {
  buildHostPackageLockScript,
  buildHostPackageManagerScript,
  shellSingleQuote,
} from '@forepath/decabill/backend/util-contributor-host';

import { NETWORK_APPLY_PROGRAM } from '../constants/network-apply-program.constants';
import {
  NETWORK_MANAGER_DECABILL_DIR,
  NETWORK_MANAGER_FIREWALL_FILE,
  NETWORK_MANAGER_FIREWALL_UNIT,
  NETWORK_MANAGER_HOST_DIR,
  NETWORK_MANAGER_INSTALL_LOG,
  NETWORK_MANAGER_LINKS_FILE,
  NETWORK_MANAGER_NETWORK_UNIT,
  NETWORK_MANAGER_PENDING_DIR,
  NETWORK_MANAGER_RECOVER_BIN,
  NETWORK_MANAGER_RECOVER_UNIT,
  NETWORK_MANAGER_STATE_FILE,
} from '../constants/network-manager.constants';
import {
  FIREWALL_SERVICE_UNIT,
  NETWORK_RECOVER_PROGRAM,
  NETWORK_RECOVER_UNIT,
  NETWORK_SERVICE_UNIT,
  NETWORK_TOOLING_READY_MARKER,
  NETWORK_TOOLING_REMOVED_MARKER,
} from '../constants/network-scripts.constants';

/** Packages Decabill installed itself (removed again by the uninstall script while their firewall is inactive). */
const INSTALLED_PACKAGES_FILE = `${NETWORK_MANAGER_HOST_DIR}/installed-packages`;

/** Creates missing directories of written files (root only) outside the Network Manager's own directory. */
export function fileDirectoryCommands(files: readonly NetworkChangeFile[]): string[] {
  const directories = new Set<string>();

  for (const file of files) {
    const directory = file.path.slice(0, file.path.lastIndexOf('/'));

    if (file.content !== null && directory && directory !== NETWORK_MANAGER_HOST_DIR) {
      directories.add(directory);
    }
  }

  return [...directories].map((directory) => `[ -d ${directory} ] || mkdir -p -m 700 ${directory}`);
}

export function writeFileCommand(path: string, content: string, mode = '600'): string {
  const encoded = Buffer.from(content, 'utf-8').toString('base64');

  return `printf '%s' ${shellSingleQuote(encoded)} | base64 -d > ${path}.tmp && chmod ${mode} ${path}.tmp && mv -f ${path}.tmp ${path}`;
}

/**
 * Installs the tooling (idempotent): nftables and iproute, the distribution's firewall front end when missing (ufw on
 * Ubuntu, firewalld on Enterprise Linux; installed but NEVER enabled: a newly installed firewalld is disabled again,
 * its preset would start it on the next boot), the apply program and the units. Waits for cloud-init, holds the host
 * package lock. Prints {@link NETWORK_TOOLING_READY_MARKER}.
 */
export function buildNetworkInstallScript(): string {
  return [
    'set -e',
    'if command -v cloud-init > /dev/null 2>&1; then cloud-init status --wait > /dev/null 2>&1 || true; fi',
    'log() { echo "[$(date +\'%Y-%m-%d %H:%M:%S\')] $*"; }',
    '{',
    buildHostPackageLockScript(),
    buildHostPackageManagerScript(),
    `mkdir -p ${NETWORK_MANAGER_PENDING_DIR}`,
    `chmod 700 ${NETWORK_MANAGER_DECABILL_DIR} ${NETWORK_MANAGER_HOST_DIR} ${NETWORK_MANAGER_PENDING_DIR}`,
    `touch ${INSTALLED_PACKAGES_FILE} && chmod 600 ${INSTALLED_PACKAGES_FILE}`,
    'NEW_PKGS=""',
    'need() { command -v "$1" > /dev/null 2>&1 || NEW_PKGS="$NEW_PKGS $2"; }',
    'if [ $HOST_PKG = apt ]; then',
    '  need nft nftables; need ip iproute2; need ss iproute2',
    '  [ "$HOST_OS_ID" = ubuntu ] && need ufw ufw',
    'else',
    '  need nft nftables; need ip iproute; need ss iproute',
    '  need firewall-cmd firewalld',
    'fi',
    'NEW_PKGS="$(echo $NEW_PKGS | tr " " "\\n" | sort -u | tr "\\n" " ")"',
    'if [ -n "${NEW_PKGS// /}" ]; then',
    '  log "Installing:$NEW_PKGS"',
    '  pkg_update',
    '  pkg_install $NEW_PKGS',
    `  for p in $NEW_PKGS; do grep -qx "$p" ${INSTALLED_PACKAGES_FILE} || echo "$p" >> ${INSTALLED_PACKAGES_FILE}; done`,
    '  case " $NEW_PKGS " in *" firewalld "*) systemctl disable --now firewalld > /dev/null 2>&1 || true ;; esac',
    'fi',
    writeFileCommand(NETWORK_MANAGER_APPLY_BIN, NETWORK_APPLY_PROGRAM, '700'),
    writeFileCommand(`/etc/systemd/system/${NETWORK_MANAGER_NETWORK_UNIT}`, NETWORK_SERVICE_UNIT, '644'),
    writeFileCommand(`/etc/systemd/system/${NETWORK_MANAGER_FIREWALL_UNIT}`, FIREWALL_SERVICE_UNIT, '644'),
    writeFileCommand(NETWORK_MANAGER_RECOVER_BIN, NETWORK_RECOVER_PROGRAM, '700'),
    writeFileCommand(`/etc/systemd/system/${NETWORK_MANAGER_RECOVER_UNIT}`, NETWORK_RECOVER_UNIT, '644'),
    `command -v restorecon > /dev/null 2>&1 && restorecon -R /etc/systemd/system /usr/local/sbin ${NETWORK_MANAGER_DECABILL_DIR} || true`,
    'systemctl daemon-reload',
    `systemctl enable ${NETWORK_MANAGER_NETWORK_UNIT} ${NETWORK_MANAGER_RECOVER_UNIT} > /dev/null 2>&1 || true`,
    `} >> ${NETWORK_MANAGER_INSTALL_LOG} 2>&1`,
    `echo ${NETWORK_TOOLING_READY_MARKER}`,
  ].join('\n');
}

/**
 * Removes the tooling without touching what is in effect: the firewall stays as it is (never disabled or flushed),
 * routes and addresses stay. The apply program and its unit stay as long as network.conf has entries (they keep them
 * after a reboot), the firewall unit as long as firewall.nft exists. Packages Decabill installed are removed only when
 * their firewall is inactive. Pending rollbacks are left to run. Prints {@link NETWORK_TOOLING_REMOVED_MARKER}.
 */
export function buildNetworkUninstallScript(): string {
  return [
    'set -e',
    'log() { echo "[$(date +\'%Y-%m-%d %H:%M:%S\')] $*"; }',
    '{',
    `if [ -s ${INSTALLED_PACKAGES_FILE} ]; then`,
    buildHostPackageLockScript(),
    buildHostPackageManagerScript(),
    '  REMOVE=""',
    `  for p in $(cat ${INSTALLED_PACKAGES_FILE}); do`,
    '    case "$p" in',
    '      ufw) ufw status 2> /dev/null | head -n 1 | grep -q "Status: active" || REMOVE="$REMOVE ufw" ;;',
    '      firewalld) systemctl is-active --quiet firewalld || REMOVE="$REMOVE firewalld" ;;',
    '    esac',
    '  done',
    '  [ -n "${REMOVE// /}" ] && pkg_remove $REMOVE',
    `  rm -f ${INSTALLED_PACKAGES_FILE}`,
    'fi',
    `if ! grep -qE '^(bond|vlan|addr|route|forward|masq) ' ${NETWORK_MANAGER_STATE_FILE} 2> /dev/null; then`,
    `  systemctl disable ${NETWORK_MANAGER_NETWORK_UNIT} > /dev/null 2>&1 || true`,
    `  rm -f /etc/systemd/system/${NETWORK_MANAGER_NETWORK_UNIT} ${NETWORK_MANAGER_APPLY_BIN} ${NETWORK_MANAGER_STATE_FILE} ${NETWORK_MANAGER_LINKS_FILE}`,
    'fi',
    `if [ ! -f ${NETWORK_MANAGER_FIREWALL_FILE} ]; then`,
    `  systemctl disable ${NETWORK_MANAGER_FIREWALL_UNIT} > /dev/null 2>&1 || true`,
    `  rm -f /etc/systemd/system/${NETWORK_MANAGER_FIREWALL_UNIT}`,
    'fi',
    // The recover step stays while a change waits for its rollback (it must survive a reboot).
    `if ! ls ${NETWORK_MANAGER_PENDING_DIR}/*.pending > /dev/null 2>&1; then`,
    `  systemctl disable ${NETWORK_MANAGER_RECOVER_UNIT} > /dev/null 2>&1 || true`,
    `  rm -f /etc/systemd/system/${NETWORK_MANAGER_RECOVER_UNIT} ${NETWORK_MANAGER_RECOVER_BIN}`,
    `  rm -f ${NETWORK_MANAGER_PENDING_DIR}/*.rolledback ${NETWORK_MANAGER_PENDING_DIR}/*.confirmed`,
    'fi',
    'systemctl daemon-reload || true',
    `rmdir ${NETWORK_MANAGER_PENDING_DIR} 2> /dev/null || true`,
    `rmdir ${NETWORK_MANAGER_HOST_DIR} 2> /dev/null || true`,
    `} >> ${NETWORK_MANAGER_INSTALL_LOG} 2>&1`,
    `echo ${NETWORK_TOOLING_REMOVED_MARKER}`,
  ].join('\n');
}

/**
 * Writes the current apply program before a bond / VLAN change (hosts installed before bonds and VLANs existed). Part
 * of the apply commands, not of the change files: a rollback keeps the new program, which handles every older
 * network.conf too and removes the bonds and VLANs the rolled back change created.
 */
export function applyProgramUpgradeCommand(): string {
  return writeFileCommand(NETWORK_MANAGER_APPLY_BIN, NETWORK_APPLY_PROGRAM, '700');
}

export function isMarkerPresent(stdout: string | undefined, marker: string): boolean {
  return (stdout ?? '').split('\n').some((line) => line.trim() === marker);
}
