import { shellSingleQuote } from '../../../utils/scripts/env.utils';
import { buildHostPackageLockScript, buildHostPackageManagerScript } from '../../../utils/scripts/host-bootstrap.utils';
import {
  NETWORK_MANAGER_APPLY_BIN,
  NETWORK_MANAGER_CHANGE_LOCK,
  NETWORK_MANAGER_DECABILL_DIR,
  NETWORK_MANAGER_INSTALL_LOG,
  NETWORK_MANAGER_FIREWALL_FILE,
  NETWORK_MANAGER_FIREWALL_UNIT,
  NETWORK_MANAGER_HOST_DIR,
  NETWORK_MANAGER_NETWORK_UNIT,
  NETWORK_MANAGER_NFT_NAT_TABLE,
  NETWORK_MANAGER_PENDING_DIR,
  NETWORK_MANAGER_RECOVER_BIN,
  NETWORK_MANAGER_RECOVER_UNIT,
  NETWORK_MANAGER_STATE_FILE,
} from '../constants/network-manager.constants';

import type { NetworkAddressSpec, NetworkMasqueradeSpec, NetworkRouteSpec } from './network-manager-validation.utils';

/**
 * Host scripts of the Network Manager (pure builders, exported for tests). Everything Decabill keeps on the host lives
 * in /etc/decabill/network (root only), /usr/local/sbin/decabill-network-apply and two units:
 * - decabill-network.service applies addresses, routes, forwarding and NAT of network.conf after boot,
 * - decabill-firewall.service loads firewall.nft (only when the nftables backend is in use).
 */

export const NETWORK_TOOLING_READY_MARKER = 'NETWORK_TOOLING_READY';
export const NETWORK_TOOLING_REMOVED_MARKER = 'NETWORK_TOOLING_REMOVED';
export const NETWORK_CHANGE_APPLIED_MARKER = 'NETWORK_CHANGE_APPLIED';
export const NETWORK_CHANGE_FAILED_MARKER = 'NETWORK_CHANGE_FAILED';
export const NETWORK_CHANGE_CONFIRMED_MARKER = 'NETWORK_CHANGE_CONFIRMED';
export const NETWORK_CHANGE_ROLLED_BACK_MARKER = 'NETWORK_CHANGE_ROLLED_BACK';
export const NETWORK_CHANGE_BUSY_MARKER = 'NETWORK_CHANGE_BUSY';
/** Printed by the recover script per change it rolled back (`NETWORK_RECOVERED <changeId>`). */
export const NETWORK_RECOVERED_MARKER = 'NETWORK_RECOVERED';

/** Packages Decabill installed itself (removed again by the uninstall script while their firewall is inactive). */
const INSTALLED_PACKAGES_FILE = `${NETWORK_MANAGER_HOST_DIR}/installed-packages`;

/** Entries of network.conf (applied in this order). */
export interface NetworkStateEntries {
  addresses: readonly NetworkAddressSpec[];
  routes: readonly NetworkRouteSpec[];
  forwarding: { ipv4: boolean; ipv6: boolean };
  masquerades: readonly NetworkMasqueradeSpec[];
}

/** network.conf: one validated entry per line (`addr`, `route`, `forward`, `masq`). */
export function renderNetworkStateFile(entries: NetworkStateEntries): string {
  const lines = ['# Managed by Decabill (Network Manager). Changes made here are overwritten.'];

  for (const address of entries.addresses) {
    lines.push(`addr ${address.interface} ${address.address}`);
  }

  for (const route of entries.routes) {
    lines.push(`route ${route.destination} ${route.gateway ?? '-'} ${route.interface ?? '-'} ${route.metric ?? '-'}`);
  }

  if (entries.forwarding.ipv4) lines.push('forward ipv4');

  if (entries.forwarding.ipv6) lines.push('forward ipv6');

  for (const masquerade of entries.masquerades) {
    lines.push(`masq ${masquerade.family} ${masquerade.interface} ${masquerade.source}`);
  }

  return `${lines.join('\n')}\n`;
}

/**
 * decabill-network-apply: idempotent (`replace`), rebuilds the Decabill NAT table from scratch. Reads only the
 * Decabill state file, whose entries the backend validated; values are still passed as separate arguments.
 */
export const NETWORK_APPLY_PROGRAM = `#!/bin/bash
# Managed by Decabill (Network Manager): applies ${NETWORK_MANAGER_STATE_FILE}.
CONF=${NETWORK_MANAGER_STATE_FILE}
NAT=""
STATUS=0
if [ -f "$CONF" ]; then
  while read -r kind a b c d; do
    case "$kind" in
      addr) ip addr replace "$b" dev "$a" || STATUS=1 ;;
      route)
        args=("$a")
        [ "$b" != "-" ] && args+=(via "$b")
        [ "$c" != "-" ] && args+=(dev "$c")
        [ "$d" != "-" ] && args+=(metric "$d")
        ip route replace "\${args[@]}" || STATUS=1 ;;
      forward)
        if [ "$a" = ipv4 ]; then sysctl -qw net.ipv4.ip_forward=1 || STATUS=1; fi
        if [ "$a" = ipv6 ]; then sysctl -qw net.ipv6.conf.all.forwarding=1 || STATUS=1; fi ;;
      masq)
        if [ "$a" = ipv6 ]; then MATCH="ip6 saddr"; else MATCH="ip saddr"; fi
        NAT="$NAT    $MATCH $c oifname \\"$b\\" masquerade
" ;;
    esac
  done < "$CONF"
fi
if command -v nft > /dev/null 2>&1; then
  if [ -n "$NAT" ]; then
    printf 'table inet ${NETWORK_MANAGER_NFT_NAT_TABLE} {}\\ndelete table inet ${NETWORK_MANAGER_NFT_NAT_TABLE}\\ntable inet ${NETWORK_MANAGER_NFT_NAT_TABLE} {\\n  chain postrouting {\\n    type nat hook postrouting priority 100; policy accept;\\n%s  }\\n}\\n' "$NAT" | nft -f - || STATUS=1
  else
    nft delete table inet ${NETWORK_MANAGER_NFT_NAT_TABLE} 2> /dev/null || true
  fi
fi
exit $STATUS
`;

export const NETWORK_SERVICE_UNIT = `[Unit]
Description=Decabill network configuration (addresses, routes, forwarding, NAT)
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=${NETWORK_MANAGER_APPLY_BIN}

[Install]
WantedBy=multi-user.target
`;

export const FIREWALL_SERVICE_UNIT = `[Unit]
Description=Decabill firewall (nftables)
DefaultDependencies=no
Wants=network-pre.target
Before=network-pre.target
After=local-fs.target
ConditionPathExists=${NETWORK_MANAGER_FIREWALL_FILE}

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/sbin/nft -f ${NETWORK_MANAGER_FIREWALL_FILE}

[Install]
WantedBy=sysinit.target
`;

/**
 * Rolls back every unconfirmed change (`<changeId>.pending`) whose rollback timer is gone: after a reboot (transient
 * timers do not survive it) and when the backend finds a stale marker. Waits for the change lock (a running change is
 * never touched), skips changes whose timer or rollback still runs, prints `NETWORK_RECOVERED <changeId>` per change.
 */
export const NETWORK_RECOVER_SCRIPT = `D=${NETWORK_MANAGER_PENDING_DIR}
[ -d "$D" ] || exit 0
exec 8> ${NETWORK_MANAGER_CHANGE_LOCK}
flock -w 120 8 || exit 0
for f in "$D"/*.pending; do
  [ -e "$f" ] || continue
  id="$(basename "$f" .pending)"
  [[ "$id" =~ ^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$ ]] || continue
  systemctl is-active --quiet "decabill-network-rollback-$id.timer" 2> /dev/null && continue
  systemctl is-active --quiet "decabill-network-rollback-$id.service" 2> /dev/null && continue
  if [ -f "$D/$id.rollback.sh" ]; then bash "$D/$id.rollback.sh" > /dev/null 2>&1; else rm -f "$f"; touch "$D/$id.rolledback"; fi
  echo "${NETWORK_RECOVERED_MARKER} $id"
done
exit 0
`;

/** Recover run from the backend: never waits for the change lock (a running change is left alone). */
export const NETWORK_RECOVER_NOW_SCRIPT = NETWORK_RECOVER_SCRIPT.replace(
  'flock -w 120 8 || exit 0',
  'flock -n 8 || exit 0',
);

/** Change ids the recover script rolled back. */
export function parseRecoveredChangeIds(stdout: string | undefined): string[] {
  return [...(stdout ?? '').matchAll(new RegExp(`^${NETWORK_RECOVERED_MARKER} ([a-f0-9-]{36})$`, 'gm'))].map(
    (match) => match[1],
  );
}

export const NETWORK_RECOVER_PROGRAM = `#!/bin/bash
# Managed by Decabill (Network Manager): rolls back changes that were never confirmed.
${NETWORK_RECOVER_SCRIPT}`;

/** Boot step: after the firewalls and the network state are up again, roll back what was never confirmed. */
export const NETWORK_RECOVER_UNIT = `[Unit]
Description=Decabill network configuration: roll back unconfirmed changes
After=network.target ufw.service firewalld.service nftables.service ${NETWORK_MANAGER_FIREWALL_UNIT} ${NETWORK_MANAGER_NETWORK_UNIT}
ConditionDirectoryNotEmpty=${NETWORK_MANAGER_PENDING_DIR}

[Service]
Type=oneshot
ExecStart=${NETWORK_MANAGER_RECOVER_BIN}

[Install]
WantedBy=multi-user.target
`;

function writeFileCommand(path: string, content: string, mode = '600'): string {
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
    `if ! grep -qE '^(addr|route|forward|masq) ' ${NETWORK_MANAGER_STATE_FILE} 2> /dev/null; then`,
    `  systemctl disable ${NETWORK_MANAGER_NETWORK_UNIT} > /dev/null 2>&1 || true`,
    `  rm -f /etc/systemd/system/${NETWORK_MANAGER_NETWORK_UNIT} ${NETWORK_MANAGER_APPLY_BIN} ${NETWORK_MANAGER_STATE_FILE}`,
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

export interface NetworkChangeFile {
  path: string;
  /** New content; null deletes the file. */
  content: string | null;
  mode?: string;
}

/** Change ids are UUIDs: they end up in paths and unit names. */
const CHANGE_ID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export function networkRollbackUnit(changeId: string): string {
  assertChangeId(changeId);

  return `decabill-network-rollback-${changeId}`;
}

/**
 * One change with automatic rollback (commit-confirm):
 * 1. back up the files the change rewrites, write the rollback script (restores them, then runs `rollback`),
 * 2. schedule it with `systemd-run --on-active=<seconds>`,
 * 3. write the new files and run `apply` (a failing apply rolls back at once and prints the failure marker).
 * The backend then confirms through a new connection ({@link buildNetworkConfirmScript}); without the confirmation
 * the host rolls back by itself and leaves `<changeId>.rolledback`. The timer does not survive a reboot: the recover
 * step ({@link NETWORK_RECOVER_UNIT}) rolls back every `.pending` change at boot. A second change while one runs
 * (another API replica) prints {@link NETWORK_CHANGE_BUSY_MARKER} and exits 4 without touching anything.
 */
export function buildNetworkChangeScript(params: {
  changeId: string;
  rollbackSeconds: number;
  files: readonly NetworkChangeFile[];
  apply: string;
  rollback: string;
}): string {
  const unit = networkRollbackUnit(params.changeId);
  const base = `${NETWORK_MANAGER_PENDING_DIR}/${params.changeId}`;
  const seconds = Math.max(30, Math.min(3600, Math.floor(params.rollbackSeconds)));
  const restore = params.files.map(
    (file, index) =>
      `if [ -f ${base}.${index}.bak ]; then cp -p ${base}.${index}.bak ${file.path}; else rm -f ${file.path}; fi`,
  );
  const rollbackScript = [
    'set +e',
    // Runs once: by the timer, at boot (recover step) or right after a failed apply, never after a confirmation.
    `[ -f ${base}.pending ] || exit 0`,
    ...restore,
    params.rollback,
    `rm -f ${base}.pending`,
    `touch ${base}.rolledback`,
  ].join('\n');

  return [
    'set -e',
    // Host-wide: one change at a time, also across API replicas (released when the script ends, whatever happens).
    `exec 8> ${NETWORK_MANAGER_CHANGE_LOCK}`,
    `flock -n 8 || { echo ${NETWORK_CHANGE_BUSY_MARKER}; exit 4; }`,
    `mkdir -p ${NETWORK_MANAGER_PENDING_DIR}`,
    `chmod 700 ${NETWORK_MANAGER_DECABILL_DIR} ${NETWORK_MANAGER_HOST_DIR} ${NETWORK_MANAGER_PENDING_DIR}`,
    `rm -f ${base}.rolledback ${base}.confirmed`,
    ...params.files.map((file, index) => `if [ -f ${file.path} ]; then cp -p ${file.path} ${base}.${index}.bak; fi`),
    writeFileCommand(`${base}.rollback.sh`, `${rollbackScript}\n`),
    `touch ${base}.pending`,
    `systemd-run --quiet --collect --unit=${unit} --on-active=${seconds}s /bin/bash ${base}.rollback.sh`,
    ...params.files.map((file) =>
      file.content === null ? `rm -f ${file.path}` : writeFileCommand(file.path, file.content, file.mode ?? '600'),
    ),
    writeFileCommand(`${base}.apply.sh`, `${params.apply}\n`),
    // Own process: errexit is ignored inside an `if` condition, a separate `bash -e` stops at the first failure.
    `if ! bash -e ${base}.apply.sh > ${base}.apply.log 2>&1; then`,
    `  systemctl stop ${unit}.timer 2> /dev/null || true`,
    `  bash ${base}.rollback.sh > /dev/null 2>&1 || true`,
    `  tail -c 2000 ${base}.apply.log >&2 || true`,
    `  rm -f ${base}.apply.sh ${base}.apply.log`,
    `  echo ${NETWORK_CHANGE_FAILED_MARKER}`,
    '  exit 3',
    'fi',
    `rm -f ${base}.apply.sh ${base}.apply.log`,
    `echo ${NETWORK_CHANGE_APPLIED_MARKER}`,
  ].join('\n');
}

/**
 * A change without effect on connectivity (rules of a firewall that is off): no rollback timer and no confirmation,
 * but the same host lock. Writes the files, runs `apply` in its own `bash -e` and prints the applied or failed marker
 * ({@link NETWORK_CHANGE_BUSY_MARKER} while another change runs).
 */
export function buildNetworkDirectChangeScript(params: { files: readonly NetworkChangeFile[]; apply: string }): string {
  const script = `${NETWORK_MANAGER_HOST_DIR}/direct.sh`;

  return [
    'set -e',
    `exec 8> ${NETWORK_MANAGER_CHANGE_LOCK}`,
    `flock -n 8 || { echo ${NETWORK_CHANGE_BUSY_MARKER}; exit 4; }`,
    `mkdir -p ${NETWORK_MANAGER_HOST_DIR}`,
    `chmod 700 ${NETWORK_MANAGER_DECABILL_DIR} ${NETWORK_MANAGER_HOST_DIR}`,
    ...params.files.map((file) =>
      file.content === null ? `rm -f ${file.path}` : writeFileCommand(file.path, file.content, file.mode ?? '600'),
    ),
    writeFileCommand(script, `${params.apply.trim() || ':'}\n`),
    `if ! bash -e ${script} > ${script}.log 2>&1; then`,
    `  tail -c 2000 ${script}.log >&2 || true`,
    `  rm -f ${script} ${script}.log`,
    `  echo ${NETWORK_CHANGE_FAILED_MARKER}`,
    '  exit 3',
    'fi',
    `rm -f ${script} ${script}.log`,
    `echo ${NETWORK_CHANGE_APPLIED_MARKER}`,
  ].join('\n');
}

/**
 * Confirmation of a change (run through a NEW connection, proving the host is still reachable): cancels the rollback
 * timer, waits for a rollback that already started, and prints whether the change stays or was rolled back (no
 * `.pending` marker any more also means rolled back). A confirmed change leaves `<changeId>.confirmed`.
 */
export function buildNetworkConfirmScript(changeId: string): string {
  const unit = networkRollbackUnit(changeId);
  const base = `${NETWORK_MANAGER_PENDING_DIR}/${changeId}`;

  return [
    `systemctl stop ${unit}.timer 2> /dev/null || true`,
    `for i in $(seq 1 60); do systemctl is-active --quiet ${unit}.service 2> /dev/null || break; sleep 1; done`,
    `if [ -f ${base}.rolledback ]; then echo ${NETWORK_CHANGE_ROLLED_BACK_MARKER}; exit 0; fi`,
    `if [ ! -f ${base}.pending ]; then echo ${NETWORK_CHANGE_ROLLED_BACK_MARKER}; exit 0; fi`,
    // `.confirmed` tells a later reconciliation (backend restarted before it recorded the outcome) what happened.
    `rm -f ${base}.pending ${base}.rollback.sh ${base}.*.bak`,
    `touch ${base}.confirmed`,
    `echo ${NETWORK_CHANGE_CONFIRMED_MARKER}`,
  ].join('\n');
}

/** Removes the markers of finished changes (after the backend recorded their outcome). */
export function buildNetworkMarkerCleanupScript(changeIds: readonly string[]): string {
  return changeIds
    .map((changeId) => {
      assertChangeId(changeId);

      return `rm -f ${NETWORK_MANAGER_PENDING_DIR}/${changeId}.*`;
    })
    .join('\n');
}

/** Network state file entry of a change, plus the apply program run. */
export function networkStateFile(entries: NetworkStateEntries): NetworkChangeFile {
  return { path: NETWORK_MANAGER_STATE_FILE, content: renderNetworkStateFile(entries) };
}

export function firewallFile(content: string | null): NetworkChangeFile {
  return { path: NETWORK_MANAGER_FIREWALL_FILE, content };
}

export const NETWORK_APPLY_COMMAND = NETWORK_MANAGER_APPLY_BIN;

export function addressDeleteCommand(address: NetworkAddressSpec): string {
  return `ip addr del ${address.address} dev ${address.interface} 2> /dev/null || true`;
}

export function routeDeleteCommand(route: NetworkRouteSpec): string {
  const parts = ['ip', 'route', 'del', route.destination];

  if (route.gateway) parts.push('via', route.gateway);

  if (route.interface) parts.push('dev', route.interface);

  if (route.metric !== null) parts.push('metric', String(route.metric));

  return `${parts.join(' ')} 2> /dev/null || true`;
}

export function forwardingCommand(family: 'ipv4' | 'ipv6', enabled: boolean): string {
  return family === 'ipv4'
    ? `sysctl -qw net.ipv4.ip_forward=${enabled ? 1 : 0}`
    : `sysctl -qw net.ipv6.conf.all.forwarding=${enabled ? 1 : 0}`;
}

export function linkStateCommand(iface: string, state: 'up' | 'down'): string {
  return `ip link set dev ${iface} ${state}`;
}

// ---- firewall enable / disable per backend ----

export function buildFirewallEnableCommands(params: {
  backend: 'ufw' | 'firewalld' | 'nftables';
  /** Native add commands of the initial allow rules (ufw / firewalld). */
  ruleCommands: readonly string[];
}): { apply: string; rollback: string } {
  switch (params.backend) {
    case 'ufw':
      return {
        apply: [
          'ufw default deny incoming',
          'ufw default allow outgoing',
          ...params.ruleCommands,
          'ufw --force enable',
        ].join('\n'),
        rollback: 'ufw --force disable',
      };
    case 'firewalld':
      return {
        apply: ['systemctl enable --now firewalld', 'firewall-cmd --state', ...params.ruleCommands].join('\n'),
        rollback: 'systemctl disable --now firewalld',
      };
    case 'nftables':
      return {
        apply: [
          `nft -f ${NETWORK_MANAGER_FIREWALL_FILE}`,
          `systemctl enable ${NETWORK_MANAGER_FIREWALL_UNIT} > /dev/null 2>&1 || true`,
        ].join('\n'),
        rollback: [
          'nft delete table inet decabill 2> /dev/null || true',
          `systemctl disable ${NETWORK_MANAGER_FIREWALL_UNIT} > /dev/null 2>&1 || true`,
        ].join('\n'),
      };
  }
}

export function buildFirewallDisableCommands(backend: 'ufw' | 'firewalld' | 'nftables'): {
  apply: string;
  rollback: string;
} {
  switch (backend) {
    case 'ufw':
      return { apply: 'ufw --force disable', rollback: 'ufw --force enable' };
    case 'firewalld':
      return { apply: 'systemctl disable --now firewalld', rollback: 'systemctl enable --now firewalld' };
    case 'nftables':
      return {
        apply: [
          'nft delete table inet decabill 2> /dev/null || true',
          `systemctl disable ${NETWORK_MANAGER_FIREWALL_UNIT} > /dev/null 2>&1 || true`,
        ].join('\n'),
        rollback: [
          `nft -f ${NETWORK_MANAGER_FIREWALL_FILE}`,
          `systemctl enable ${NETWORK_MANAGER_FIREWALL_UNIT} > /dev/null 2>&1 || true`,
        ].join('\n'),
      };
  }
}

/** Re-loads the nftables firewall file (rollback of a rule change restores the file first). */
export const NFT_RELOAD_COMMAND = `if nft list table inet decabill > /dev/null 2>&1 && [ -f ${NETWORK_MANAGER_FIREWALL_FILE} ]; then nft -f ${NETWORK_MANAGER_FIREWALL_FILE}; fi`;

export function isMarkerPresent(stdout: string | undefined, marker: string): boolean {
  return (stdout ?? '').split('\n').some((line) => line.trim() === marker);
}

function assertChangeId(changeId: string): void {
  if (!CHANGE_ID_PATTERN.test(changeId)) {
    throw new Error('Invalid change id');
  }
}
