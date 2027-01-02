import { isValidationError } from '@decabill/network-manager-api';
import {
  buildHostPackageLockScript,
  buildHostPackageManagerScript,
  shellSingleQuote,
} from '@forepath/decabill/backend/util-contributor-host';

import {
  INTERCONNECT_APPLY_PROGRAM,
  INTERCONNECT_SERVICE_UNIT,
  INTERCONNECT_WG_APPARMOR_ENSURE,
  INTERCONNECT_WG_APPARMOR_REMOVE,
} from '../../constants/host/interconnect-apply-program.constants';
import {
  INTERCONNECT_APPLY_BIN,
  INTERCONNECT_DECABILL_DIR,
  INTERCONNECT_FRR_DIR,
  INTERCONNECT_FRR_MANAGED_MARKER,
  INTERCONNECT_HOST_DIR,
  INTERCONNECT_INSTALL_LOG,
  INTERCONNECT_INSTALLED_PACKAGES_FILE,
  INTERCONNECT_NFT_TABLE,
  INTERCONNECT_PRIVATE_KEY_FILE,
  INTERCONNECT_PSK_DIR,
  INTERCONNECT_RUN_DIR,
  INTERCONNECT_SECRETS_DIR,
  INTERCONNECT_SYSTEM_FRR_CONF,
  INTERCONNECT_SYSTEM_FRR_DAEMONS,
  INTERCONNECT_UNIT,
} from '../../constants/host/interconnect-host.constants';
import {
  INTERCONNECT_FRR_FOREIGN_MARKER,
  INTERCONNECT_FRR_READY_MARKER,
  INTERCONNECT_FRR_UNAVAILABLE_MARKER,
  INTERCONNECT_PUBLIC_KEY_MARKER,
  INTERCONNECT_TOOLING_READY_MARKER,
  INTERCONNECT_TOOLING_REMOVED_MARKER,
  INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER,
  WIREGUARD_PROBE_FILE,
  WIREGUARD_PROBE_INTERFACE,
} from '../../constants/host/interconnect-scripts.constants';
import { validateWireguardKey } from '../validation/interconnect-peers.utils';

export function writeFileCommand(path: string, content: string, mode = '600'): string {
  const encoded = Buffer.from(content, 'utf-8').toString('base64');

  return `printf '%s' ${shellSingleQuote(encoded)} | base64 -d > ${path}.tmp && chmod ${mode} ${path}.tmp && mv -f ${path}.tmp ${path}`;
}

/**
 * WireGuard probe (EL10, RHEL-84185): creating a WireGuard link fails on kernels without a working module. The result
 * is cached in /run (gone after a reboot, e.g. after a kernel update). Prints
 * {@link INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER} when WireGuard cannot be used.
 */
export function buildWireguardProbeScript(options: { force?: boolean } = {}): string {
  return [
    `mkdir -p ${INTERCONNECT_RUN_DIR} && chmod 700 ${INTERCONNECT_RUN_DIR}`,
    ...(options.force ? [`rm -f ${WIREGUARD_PROBE_FILE}`] : []),
    `if [ ! -f ${WIREGUARD_PROBE_FILE} ]; then`,
    '  modprobe wireguard > /dev/null 2>&1 || true',
    `  if command -v wg > /dev/null 2>&1 && ip link add dev ${WIREGUARD_PROBE_INTERFACE} type wireguard > /dev/null 2>&1; then`,
    `    ip link del dev ${WIREGUARD_PROBE_INTERFACE} > /dev/null 2>&1 || true`,
    `    echo ok > ${WIREGUARD_PROBE_FILE}`,
    '  else',
    `    ip link del dev ${WIREGUARD_PROBE_INTERFACE} > /dev/null 2>&1 || true`,
    `    echo unavailable > ${WIREGUARD_PROBE_FILE}`,
    '  fi',
    'fi',
    `if [ "$(cat ${WIREGUARD_PROBE_FILE} 2> /dev/null)" != ok ]; then echo ${INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER}; fi`,
  ].join('\n');
}

/**
 * Installs the tooling (idempotent): wireguard-tools, iproute and nftables (a missing WireGuard package is no failure:
 * GRE / VXLAN still work, the probe reports it), the apply program and the unit; generates the host key pair once
 * (`wg genkey`, 600) and prints the public key. Waits for cloud-init, holds the host package lock. Prints
 * {@link INTERCONNECT_PUBLIC_KEY_MARKER}, {@link INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER} (if so) and
 * {@link INTERCONNECT_TOOLING_READY_MARKER}.
 */
export function buildInterconnectInstallScript(): string {
  return [
    'set -e',
    'if command -v cloud-init > /dev/null 2>&1; then cloud-init status --wait > /dev/null 2>&1 || true; fi',
    'log() { echo "[$(date +\'%Y-%m-%d %H:%M:%S\')] $*"; }',
    '{',
    buildHostPackageLockScript(),
    buildHostPackageManagerScript(),
    `mkdir -p ${INTERCONNECT_PSK_DIR} ${INTERCONNECT_SECRETS_DIR} ${INTERCONNECT_FRR_DIR}`,
    `chmod 700 ${INTERCONNECT_DECABILL_DIR} ${INTERCONNECT_HOST_DIR} ${INTERCONNECT_PSK_DIR} ${INTERCONNECT_SECRETS_DIR} ${INTERCONNECT_FRR_DIR}`,
    `touch ${INTERCONNECT_INSTALLED_PACKAGES_FILE} && chmod 600 ${INTERCONNECT_INSTALLED_PACKAGES_FILE}`,
    'NEW_PKGS=""',
    'need() { command -v "$1" > /dev/null 2>&1 || NEW_PKGS="$NEW_PKGS $2"; }',
    'if [ $HOST_PKG = apt ]; then need nft nftables; need ip iproute2; else need nft nftables; need ip iproute; fi',
    'NEW_PKGS="$(echo $NEW_PKGS | tr " " "\\n" | sort -u | tr "\\n" " ")"',
    'if [ -n "${NEW_PKGS// /}" ] || ! command -v wg > /dev/null 2>&1; then pkg_update; fi',
    'if [ -n "${NEW_PKGS// /}" ]; then',
    '  log "Installing:$NEW_PKGS"',
    '  pkg_install $NEW_PKGS',
    `  for p in $NEW_PKGS; do grep -qx "$p" ${INTERCONNECT_INSTALLED_PACKAGES_FILE} || echo "$p" >> ${INTERCONNECT_INSTALLED_PACKAGES_FILE}; done`,
    'fi',
    'if ! command -v wg > /dev/null 2>&1; then',
    '  if pkg_install wireguard-tools; then',
    `    grep -qx wireguard-tools ${INTERCONNECT_INSTALLED_PACKAGES_FILE} || echo wireguard-tools >> ${INTERCONNECT_INSTALLED_PACKAGES_FILE}`,
    '  else',
    '    log "wireguard-tools is not available on this system"',
    '  fi',
    'fi',
    `if command -v wg > /dev/null 2>&1 && [ ! -s ${INTERCONNECT_PRIVATE_KEY_FILE} ]; then`,
    `  ( umask 077; wg genkey > ${INTERCONNECT_PRIVATE_KEY_FILE}.tmp && mv -f ${INTERCONNECT_PRIVATE_KEY_FILE}.tmp ${INTERCONNECT_PRIVATE_KEY_FILE} )`,
    'fi',
    `[ -f ${INTERCONNECT_PRIVATE_KEY_FILE} ] && chmod 600 ${INTERCONNECT_PRIVATE_KEY_FILE}`,
    INTERCONNECT_WG_APPARMOR_ENSURE,
    writeFileCommand(INTERCONNECT_APPLY_BIN, INTERCONNECT_APPLY_PROGRAM, '700'),
    writeFileCommand(`/etc/systemd/system/${INTERCONNECT_UNIT}`, INTERCONNECT_SERVICE_UNIT, '644'),
    `command -v restorecon > /dev/null 2>&1 && restorecon -R /etc/systemd/system /usr/local/sbin ${INTERCONNECT_DECABILL_DIR} || true`,
    'systemctl daemon-reload',
    `systemctl enable ${INTERCONNECT_UNIT} > /dev/null 2>&1 || true`,
    `} >> ${INTERCONNECT_INSTALL_LOG} 2>&1`,
    buildWireguardProbeScript({ force: true }),
    `if command -v wg > /dev/null 2>&1 && [ -s ${INTERCONNECT_PRIVATE_KEY_FILE} ]; then echo "${INTERCONNECT_PUBLIC_KEY_MARKER} $(wg pubkey < ${INTERCONNECT_PRIVATE_KEY_FILE})"; fi`,
    `echo ${INTERCONNECT_TOOLING_READY_MARKER}`,
  ].join('\n');
}

/**
 * Installs FRR on demand (dynamic mode) from the distribution repositories and enables ospfd, bgpd and bfdd. Never
 * touches an existing frr.conf (the apply program refuses foreign configurations). Prints
 * {@link INTERCONNECT_FRR_FOREIGN_MARKER} when a configuration not written by Decabill exists,
 * {@link INTERCONNECT_FRR_UNAVAILABLE_MARKER} when FRR cannot be installed, else {@link INTERCONNECT_FRR_READY_MARKER}.
 */
export function buildFrrInstallScript(): string {
  return [
    'set -e',
    'log() { echo "[$(date +\'%Y-%m-%d %H:%M:%S\')] $*"; }',
    'FRR_OK=1',
    '{',
    buildHostPackageLockScript(),
    buildHostPackageManagerScript(),
    'if ! command -v vtysh > /dev/null 2>&1; then',
    '  pkg_update',
    '  if pkg_install frr; then',
    `    grep -qx frr ${INTERCONNECT_INSTALLED_PACKAGES_FILE} 2> /dev/null || echo frr >> ${INTERCONNECT_INSTALLED_PACKAGES_FILE}`,
    '  else',
    '    FRR_OK=0; log "frr is not available on this system"',
    '  fi',
    'fi',
    `if [ $FRR_OK = 1 ] && [ -f ${INTERCONNECT_SYSTEM_FRR_DAEMONS} ]; then`,
    '  for d in ospfd bgpd bfdd; do',
    `    if grep -qE "^$d=" ${INTERCONNECT_SYSTEM_FRR_DAEMONS}; then sed -i -E "s/^$d=.*/$d=yes/" ${INTERCONNECT_SYSTEM_FRR_DAEMONS}; else echo "$d=yes" >> ${INTERCONNECT_SYSTEM_FRR_DAEMONS}; fi`,
    '  done',
    '  systemctl enable frr > /dev/null 2>&1 || true',
    '  timeout 60 systemctl stop frr || true',
    '  timeout 60 systemctl start frr || FRR_OK=0',
    'fi',
    `} >> ${INTERCONNECT_INSTALL_LOG} 2>&1`,
    `if [ $FRR_OK != 1 ]; then echo ${INTERCONNECT_FRR_UNAVAILABLE_MARKER}; exit 0; fi`,
    `if [ -f ${INTERCONNECT_SYSTEM_FRR_CONF} ] && ! grep -qxF '${INTERCONNECT_FRR_MANAGED_MARKER}' ${INTERCONNECT_SYSTEM_FRR_CONF} && grep -qE '^[[:space:]]*(router|interface|ip route|ipv6 route)[[:space:]]' ${INTERCONNECT_SYSTEM_FRR_CONF}; then echo ${INTERCONNECT_FRR_FOREIGN_MARKER}; exit 0; fi`,
    `echo ${INTERCONNECT_FRR_READY_MARKER}`,
  ].join('\n');
}

/**
 * Removes the tooling (uninstall flag): every `dic-*` link, the policy table, the FRR configuration Decabill wrote,
 * the unit, the apply program and the state directory (with the host key). Packages Decabill installed are removed
 * (FRR only while its configuration is Decabill's). Prints {@link INTERCONNECT_TOOLING_REMOVED_MARKER}.
 */
export function buildInterconnectUninstallScript(): string {
  return [
    'set -e',
    'log() { echo "[$(date +\'%Y-%m-%d %H:%M:%S\')] $*"; }',
    '{',
    'for D in /sys/class/net/dic-*; do',
    '  [ -e "$D" ] || continue',
    '  IF="${D##*/}"',
    '  [[ "$IF" =~ ^dic-[0-9a-f]{8}$ ]] || continue',
    '  ip link del dev "$IF" 2> /dev/null || true',
    'done',
    `nft delete table inet ${INTERCONNECT_NFT_TABLE} 2> /dev/null || true`,
    INTERCONNECT_WG_APPARMOR_REMOVE,
    'for IPT in iptables ip6tables; do',
    '  command -v "$IPT" > /dev/null 2>&1 || continue',
    '  for DIR in -i -o; do N=0; while [ $N -lt 16 ] && "$IPT" -w -D DOCKER-USER "$DIR" dic-+ -j ACCEPT 2> /dev/null; do N=$((N + 1)); done; done',
    'done',
    'FRR_OURS=0',
    `if grep -qxF '${INTERCONNECT_FRR_MANAGED_MARKER}' ${INTERCONNECT_SYSTEM_FRR_CONF} 2> /dev/null; then`,
    '  FRR_OURS=1',
    `  printf '%s\\nfrr defaults traditional\\n' '${INTERCONNECT_FRR_MANAGED_MARKER}' > ${INTERCONNECT_SYSTEM_FRR_CONF}`,
    '  timeout 60 systemctl stop frr 2> /dev/null || true',
    '  systemctl disable frr > /dev/null 2>&1 || true',
    'fi',
    `if [ -s ${INTERCONNECT_INSTALLED_PACKAGES_FILE} ]; then`,
    buildHostPackageLockScript(),
    buildHostPackageManagerScript(),
    '  REMOVE=""',
    `  for p in $(cat ${INTERCONNECT_INSTALLED_PACKAGES_FILE}); do`,
    '    case "$p" in',
    '      frr) [ $FRR_OURS = 1 ] && REMOVE="$REMOVE frr" ;;',
    '      wireguard-tools) REMOVE="$REMOVE wireguard-tools" ;;',
    '    esac',
    '  done',
    '  [ -n "${REMOVE// /}" ] && pkg_remove $REMOVE',
    'fi',
    `systemctl disable ${INTERCONNECT_UNIT} > /dev/null 2>&1 || true`,
    `rm -f /etc/systemd/system/${INTERCONNECT_UNIT} ${INTERCONNECT_APPLY_BIN}`,
    'systemctl daemon-reload || true',
    `rm -rf ${INTERCONNECT_HOST_DIR} ${INTERCONNECT_RUN_DIR}`,
    `} >> ${INTERCONNECT_INSTALL_LOG} 2>&1`,
    `echo ${INTERCONNECT_TOOLING_REMOVED_MARKER}`,
  ].join('\n');
}

/** Public key printed by the install or detect script (validated), else null. */
export function parseInterconnectPublicKey(stdout: string | undefined): string | null {
  const match = new RegExp(`^${INTERCONNECT_PUBLIC_KEY_MARKER} (\\S+)$`, 'm').exec(stdout ?? '');

  if (!match) return null;

  const key = validateWireguardKey(match[1]);

  return isValidationError(key) ? null : key.value;
}
