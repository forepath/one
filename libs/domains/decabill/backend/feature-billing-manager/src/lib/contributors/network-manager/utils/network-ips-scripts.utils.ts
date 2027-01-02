import { createHash } from 'node:crypto';
import { isIP } from 'node:net';

import {
  buildHostPackageLockScript,
  buildHostPackageManagerScript,
} from '@forepath/decabill/backend/util-contributor-host';

import {
  MAX_NETWORK_IPS_BLOCKED_ROWS,
  NETWORK_IPS_ACTION_FILE,
  NETWORK_IPS_APPLY_BIN,
  NETWORK_IPS_HOST_DIR,
  NETWORK_IPS_JAIL_FILE,
  NETWORK_IPS_JAIL_PREFIX,
  NETWORK_IPS_LOG,
  NETWORK_IPS_MANUAL_FILTER_FILE,
  NETWORK_IPS_MANUAL_KEY,
  NETWORK_IPS_NFT_TABLE,
  NETWORK_IPS_PACKAGES_FILE,
  NETWORK_IPS_PROTECTION_KEYS,
  NETWORK_IPS_SOURCES_FILE,
  NETWORK_IPS_STARTED_FILE,
  NETWORK_IPS_TABLE_FILE,
  NETWORK_IPS_UNIT,
  type NetworkIpsProtectionKey,
} from '../constants/network-ips.constants';
import { NETWORK_MANAGER_DECABILL_DIR } from '../constants/network-manager.constants';

import type { NetworkIpsConfig, NetworkIpsProtection } from './network-ips-config.utils';
import { writeFileCommand, type NetworkChangeFile } from './network-manager-scripts.utils';
import { tunnelMatches, type HostTunnel } from './network-manager-tunnels.utils';

export const NETWORK_IPS_READY_MARKER = 'DECABILL_IPS_READY';
export const NETWORK_IPS_REMOVED_MARKER = 'DECABILL_IPS_REMOVED';
export const NETWORK_IPS_ACTION_MARKER = 'DECABILL_IPS_OK';

/** Fail2Ban's own log and block database (default paths of every supported distribution). */
const FAIL2BAN_LOG = '/var/log/fail2ban.log';
const FAIL2BAN_STATE_DIR = '/var/lib/fail2ban';

interface ProtectionSource {
  /** Fail2Ban filter shipped with the distribution package (no own patterns). */
  filter: string;
  /** Journal matches (systemd backend), or log files on the host (first existing pattern wins). */
  journal?: string;
  logs?: readonly string[];
  /** Host check: a systemd unit of the server exists. */
  units?: readonly string[];
}

/**
 * What each protection reads. Services in the journal use the systemd backend; web servers, Exim and the FTP servers
 * that write their own log files are followed there. Only servers installed on the host itself, never containers.
 */
const PROTECTION_SOURCES: Readonly<Record<NetworkIpsProtectionKey, ProtectionSource>> = {
  // OpenSSH 9.8 logs failures from `sshd-session`; the unit is `ssh` on Debian and Ubuntu, `sshd` elsewhere.
  sshd: {
    filter: 'sshd',
    journal: '_COMM=sshd + _COMM=sshd-session + _SYSTEMD_UNIT=ssh.service + _SYSTEMD_UNIT=sshd.service',
    units: ['ssh.service', 'sshd.service'],
  },
  recidive: { filter: `recidive[_jailname=${NETWORK_IPS_JAIL_PREFIX}recidive]`, logs: [FAIL2BAN_LOG] },
  postfix: {
    filter: 'postfix[mode=extra]',
    journal: '_SYSTEMD_UNIT=postfix.service + _SYSTEMD_UNIT=postfix@-.service',
    units: ['postfix.service'],
  },
  dovecot: { filter: 'dovecot', journal: '_SYSTEMD_UNIT=dovecot.service', units: ['dovecot.service'] },
  exim: {
    filter: 'exim',
    logs: ['/var/log/exim4/mainlog', '/var/log/exim/main.log'],
    units: ['exim4.service', 'exim.service'],
  },
  'nginx-auth': { filter: 'nginx-http-auth', logs: ['/var/log/nginx/*error.log'], units: ['nginx.service'] },
  'nginx-scan': { filter: 'nginx-botsearch', logs: ['/var/log/nginx/*access.log'], units: ['nginx.service'] },
  'apache-auth': {
    filter: 'apache-auth',
    logs: ['/var/log/apache2/*error.log', '/var/log/httpd/*error_log'],
    units: ['apache2.service', 'httpd.service'],
  },
  'apache-scan': {
    filter: 'apache-botsearch',
    logs: ['/var/log/apache2/*error.log', '/var/log/httpd/*error_log'],
    units: ['apache2.service', 'httpd.service'],
  },
  vsftpd: { filter: 'vsftpd', logs: ['/var/log/vsftpd.log'], units: ['vsftpd.service'] },
  proftpd: { filter: 'proftpd', logs: ['/var/log/proftpd/proftpd.log'], units: ['proftpd.service'] },
  'pure-ftpd': { filter: 'pure-ftpd', journal: '_SYSTEMD_UNIT=pure-ftpd.service', units: ['pure-ftpd.service'] },
};

export function ipsJailName(key: string): string {
  return `${NETWORK_IPS_JAIL_PREFIX}${key}`;
}

/** nftables set of one protection and address family (`sshd4`, `nginx_auth6`). */
export function ipsSetName(key: string, family: 4 | 6): string {
  return `${key.replace(/-/g, '_')}${family}`;
}

const SET_KEYS: readonly string[] = [...NETWORK_IPS_PROTECTION_KEYS, NETWORK_IPS_MANUAL_KEY];

/**
 * The table: one address set per protection (an address blocked by two of them stays blocked until both let go) and one
 * chain at prerouting after connection tracking (-150, before destination NAT, so published container ports are covered).
 * Only packets in the original direction are dropped: answers to connections the server opened itself (node agent,
 * updates) always pass, and so do the tunnels to the customer's other servers: a failed login from one of them must not
 * cut their network. Loading it again keeps the blocked addresses.
 */
export function buildIpsTable(ignoreRanges: readonly string[], tunnels: readonly HostTunnel[] = []): string {
  const table = `inet ${NETWORK_IPS_NFT_TABLE}`;
  const ignore = {
    4: ignoreRanges.filter((range) => !range.includes(':')),
    6: ignoreRanges.filter((range) => range.includes(':')),
  };
  const families = [4, 6] as const;
  const type = (family: 4 | 6) => (family === 4 ? 'ipv4_addr' : 'ipv6_addr');
  const saddr = (family: 4 | 6) => (family === 4 ? 'ip saddr' : 'ip6 saddr');

  return [
    '# Managed by Decabill (IDS / IPS). Changes are overwritten.',
    `add table ${table}`,
    ...families.flatMap((family) => [
      `add set ${table} ignore${family} { type ${type(family)}; flags interval; auto-merge; }`,
      `flush set ${table} ignore${family}`,
      ...(ignore[family].length > 0 ? [`add element ${table} ignore${family} { ${ignore[family].join(', ')} }`] : []),
    ]),
    ...SET_KEYS.flatMap((key) =>
      families.map((family) => `add set ${table} ${ipsSetName(key, family)} { type ${type(family)}; }`),
    ),
    `add chain ${table} prerouting { type filter hook prerouting priority -150; policy accept; }`,
    `flush chain ${table} prerouting`,
    `add rule ${table} prerouting iifname "lo" accept`,
    `add rule ${table} prerouting ct direction reply accept`,
    ...families.map((family) => `add rule ${table} prerouting ${saddr(family)} @ignore${family} accept`),
    ...tunnelMatches(tunnels).map((match) => `add rule ${table} prerouting ${match} accept`),
    ...SET_KEYS.flatMap((key) =>
      families.map(
        (family) =>
          `add rule ${table} prerouting ct direction original ${saddr(family)} @${ipsSetName(key, family)} counter drop`,
      ),
    ),
    '',
  ].join('\n');
}

/**
 * Fail2Ban action that only touches Decabill's table. No `actioncheck`: Fail2Ban would restore a removed table with the
 * newest address only; the collect job sees the missing table and applies everything again.
 */
export function buildIpsActionFile(): string {
  const set = `inet ${NETWORK_IPS_NFT_TABLE} <set><family>`;

  return [
    '# Managed by Decabill (IDS / IPS). Changes are overwritten.',
    '[Definition]',
    `actionstart = nft -f ${NETWORK_IPS_TABLE_FILE}`,
    `actionflush = nft flush set inet ${NETWORK_IPS_NFT_TABLE} <set>4 2> /dev/null; nft flush set inet ${NETWORK_IPS_NFT_TABLE} <set>6 2> /dev/null; true`,
    'actionstop = <actionflush>',
    `actionban = nft add element ${set} { <ip> }`,
    `actionunban = nft delete element ${set} { <ip> } 2> /dev/null || true`,
    '',
    '[Init]',
    'set = manual',
    'family = 4',
    '',
    '[Init?family=inet6]',
    'family = 6',
    '',
  ].join('\n');
}

/** Filter of the jail for manual blocks: never matches anything (Fail2Ban needs one). */
export function buildIpsManualFilterFile(): string {
  return [
    '# Managed by Decabill (IDS / IPS). Changes are overwritten.',
    '[Definition]',
    'failregex = ^decabill-manual-never-logged <HOST>$',
    'ignoreregex =',
    '',
  ].join('\n');
}

/** Protections of the host: which servers are installed and whether their log source exists. */
export interface IpsHostService {
  key: NetworkIpsProtectionKey;
  present: boolean;
  /** Log file pattern that exists on the host (file based protections). */
  logPath: string | null;
}

export function ipsProtectionAvailable(key: NetworkIpsProtectionKey, services: readonly IpsHostService[]): boolean {
  const service = services.find((candidate) => candidate.key === key);

  return !!service?.present && (!PROTECTION_SOURCES[key].logs || !!service.logPath);
}

export function buildIpsJailFile(params: {
  config: NetworkIpsConfig;
  ignoreRanges: readonly string[];
  services: readonly IpsHostService[];
  /** Fail2Ban was installed by Decabill: the distribution's own SSH jail stays off (Decabill's replaces it). */
  ownInstall: boolean;
}): string {
  const block = params.config.mode === 'block';
  const jails = activeIpsProtections(params.config, params.services).map((protection) =>
    jailSection(protection, block, params.services),
  );
  const manual = [
    `[${ipsJailName(NETWORK_IPS_MANUAL_KEY)}]`,
    'enabled = true',
    'filter = decabill-manual',
    'backend = systemd',
    'journalmatch = _SYSTEMD_UNIT=decabill-manual-never.service',
    'maxretry = 1000',
    'findtime = 60',
    'bantime = -1',
    ...COMMON_JAIL,
    actionLine(NETWORK_IPS_MANUAL_KEY, true),
  ].join('\n');

  return [
    '# Managed by Decabill (IDS / IPS). Changes are overwritten.',
    ...(params.ownInstall ? ['[sshd]\nenabled = false\n'] : []),
    ...[...jails, manual].map((jail) => jail.replace('@IGNORE@', params.ignoreRanges.join(' '))),
  ]
    .join('\n\n')
    .concat('\n');
}

/** Enabled protections whose server is installed on the host. */
export function activeIpsProtections(
  config: NetworkIpsConfig,
  services: readonly IpsHostService[],
): NetworkIpsProtection[] {
  return config.protections.filter(
    (protection) => protection.enabled && ipsProtectionAvailable(protection.key, services),
  );
}

const COMMON_JAIL = [
  'ignoreip = @IGNORE@',
  'ignoreself = true',
  'ignorecommand =',
  'usedns = no',
  'bantime.increment = false',
];

function actionLine(key: string, block: boolean): string {
  return block ? `action = decabill-ips[name=%(__name__)s, set="${key.replace(/-/g, '_')}"]` : 'action =';
}

function jailSection(protection: NetworkIpsProtection, block: boolean, services: readonly IpsHostService[]): string {
  const source = PROTECTION_SOURCES[protection.key];
  const logPath = services.find((service) => service.key === protection.key)?.logPath;

  return [
    `[${ipsJailName(protection.key)}]`,
    'enabled = true',
    `filter = ${source.filter}`,
    ...(source.journal
      ? ['backend = systemd', `journalmatch = ${source.journal}`]
      : ['backend = auto', `logpath = ${logPath ?? ''}`]),
    `maxretry = ${protection.maxRetries}`,
    `findtime = ${protection.findTime}`,
    `bantime = ${protection.banTime}`,
    ...COMMON_JAIL,
    actionLine(protection.key, block),
  ].join('\n');
}

const IPS_UNIT = `[Unit]
Description=Decabill IDS / IPS table
DefaultDependencies=no
After=local-fs.target
Before=network-pre.target fail2ban.service
Wants=network-pre.target
ConditionPathExists=${NETWORK_IPS_TABLE_FILE}

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c 'nft -f ${NETWORK_IPS_TABLE_FILE}'

[Install]
WantedBy=multi-user.target
`;
/**
 * Brings Fail2Ban and the table in line with the files: loads both when the jail file exists, removes Decabill's jails
 * and table when it does not. Run by every change and by its rollback. Decabill's jails are stopped first (their blocks
 * are kept in Fail2Ban's database and come back), so a changed mode or ban time applies to them too; other jails are
 * only reloaded.
 */
const IPS_APPLY_PROGRAM = `#!/bin/bash
set -e
export LC_ALL=C
own_jails() { fail2ban-client status 2> /dev/null | sed -n 's/.*Jail list:[[:space:]]*//p' | tr -d ' ' | tr ',' '\\n' | grep '^${NETWORK_IPS_JAIL_PREFIX}' || true; }
stop_own() { for jail in $(own_jails); do fail2ban-client stop "$jail" > /dev/null || true; done; }
if [ ! -f ${NETWORK_IPS_JAIL_FILE} ]; then
  if systemctl is-active --quiet fail2ban; then stop_own; fi
  systemctl disable ${NETWORK_IPS_UNIT} > /dev/null 2>&1 || true
  nft delete table inet ${NETWORK_IPS_NFT_TABLE} 2> /dev/null || true
  if [ -s ${NETWORK_IPS_PACKAGES_FILE} ] || [ -f ${NETWORK_IPS_STARTED_FILE} ]; then
    systemctl disable --now fail2ban > /dev/null 2>&1 || true
    rm -f ${NETWORK_IPS_STARTED_FILE}
  fi
  exit 0
fi
nft -f ${NETWORK_IPS_TABLE_FILE}
systemctl enable ${NETWORK_IPS_UNIT} > /dev/null 2>&1 || true
command -v restorecon > /dev/null 2>&1 && restorecon -R /etc/fail2ban ${NETWORK_IPS_HOST_DIR} > /dev/null 2>&1 || true
fail2ban-client -t > /dev/null || { echo "ERROR: the Fail2Ban configuration of this server is not valid" >&2; fail2ban-client -t >&2 || true; exit 1; }
if systemctl is-active --quiet fail2ban && fail2ban-client ping > /dev/null 2>&1; then
  stop_own
  fail2ban-client reload > /dev/null
else
  systemctl is-enabled --quiet fail2ban 2> /dev/null || touch ${NETWORK_IPS_STARTED_FILE}
  systemctl enable fail2ban > /dev/null 2>&1 || true
  systemctl restart fail2ban
fi
for i in $(seq 1 30); do fail2ban-client ping > /dev/null 2>&1 && break; sleep 1; done
for jail in $(sed -n 's/^\\[\\(${NETWORK_IPS_JAIL_PREFIX}[a-z-]*\\)\\]$/\\1/p' ${NETWORK_IPS_JAIL_FILE}); do
  for i in $(seq 1 10); do fail2ban-client status "$jail" > /dev/null 2>&1 && continue 2; sleep 1; done
  echo "ERROR: the protection $jail did not start" >&2
  exit 1
done
`;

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

export interface IpsRenderInput {
  config: NetworkIpsConfig;
  ignoreRanges: readonly string[];
  sources: readonly string[];
  services: readonly IpsHostService[];
  ownInstall: boolean;
  /** Tunnels to the customer's other servers. */
  tunnels?: readonly HostTunnel[];
}

/** Every file of the configuration (backed up and restored by the change pipeline). */
export function buildIpsFiles(input: IpsRenderInput): NetworkChangeFile[] {
  const files: NetworkChangeFile[] = [
    { path: NETWORK_IPS_TABLE_FILE, content: buildIpsTable(input.ignoreRanges, input.tunnels) },
    { path: NETWORK_IPS_SOURCES_FILE, content: input.sources.map((source) => `${source}\n`).join('') },
    { path: NETWORK_IPS_ACTION_FILE, content: buildIpsActionFile(), mode: '644' },
    { path: NETWORK_IPS_MANUAL_FILTER_FILE, content: buildIpsManualFilterFile(), mode: '644' },
  ];
  const jail = buildIpsJailFile(input);
  const hash = createHash('sha256')
    .update([...files.map((file) => file.content), jail].join('\0'))
    .digest('hex')
    .slice(0, 32);

  return [...files, { path: NETWORK_IPS_JAIL_FILE, content: `# decabill-hash ${hash}\n${jail}`, mode: '644' }];
}

/** Hash of the rendered configuration (first line of the jail file), compared with the one on the host. */
export function ipsFilesHash(files: readonly NetworkChangeFile[]): string | null {
  return parseIpsHash(files.find((file) => file.path === NETWORK_IPS_JAIL_FILE)?.content ?? '');
}

export function parseIpsHash(text: string): string | null {
  return /^# decabill-hash ([a-f0-9]{32})$/m.exec(text)?.[1] ?? null;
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

const SERVICE_CHECKS = NETWORK_IPS_PROTECTION_KEYS.map((key) => {
  const source = PROTECTION_SOURCES[key];
  const units = source.units ? `unit ${source.units.join(' ')}` : 'true';
  const logs = source.logs ? `"$(firstlog ${source.logs.map((log) => `'${log}'`).join(' ')})"` : '-';

  return `if ${units}; then echo "${key} yes" ${logs}; else echo "${key} no -"; fi`;
});

/** Read-only state of IDS / IPS: Fail2Ban, Decabill's files and jails, servers on the host, blocked addresses. */
export const NETWORK_IPS_DETECT_SCRIPT = [
  'export LC_ALL=C',
  'unit() { for u in "$@"; do systemctl cat "$u" > /dev/null 2>&1 && return 0; done; return 1; }',
  'firstlog() { for p in "$@"; do for f in $p; do [ -f "$f" ] && { echo "$p"; return; }; done; done; echo -; }',
  'echo @@installed; command -v fail2ban-client > /dev/null 2>&1 && echo yes || echo no',
  `echo @@own; [ -s ${NETWORK_IPS_PACKAGES_FILE} ] && echo yes || echo no`,
  'echo @@version; fail2ban-client -V 2> /dev/null | head -n 1 || true',
  'echo @@active; if systemctl is-active --quiet fail2ban && fail2ban-client ping > /dev/null 2>&1; then echo yes; else echo no; fi',
  'echo @@epoch; systemctl show -p ActiveEnterTimestampMonotonic --value fail2ban 2> /dev/null || true',
  `echo @@hash; head -n 1 ${NETWORK_IPS_JAIL_FILE} 2> /dev/null || true`,
  `echo @@table; nft list chain inet ${NETWORK_IPS_NFT_TABLE} prerouting > /dev/null 2>&1 && echo yes || echo no`,
  'echo @@source; echo "${SSH_CONNECTION%% *}"',
  `echo @@sources; cat ${NETWORK_IPS_SOURCES_FILE} 2> /dev/null || true`,
  "echo @@jails; fail2ban-client status 2> /dev/null | sed -n 's/.*Jail list:[[:space:]]*//p' || true",
  'echo @@services',
  ...SERVICE_CHECKS,
  'echo @@offset; date +%z',
  'echo @@blocked',
  `for jail in $(fail2ban-client status 2> /dev/null | sed -n 's/.*Jail list:[[:space:]]*//p' | tr -d ' ' | tr ',' '\\n' | grep '^${NETWORK_IPS_JAIL_PREFIX}'); do`,
  "  echo \"jail $jail $(fail2ban-client status \"$jail\" 2> /dev/null | sed -n 's/.*\\(Total failed\\|Currently banned\\|Total banned\\):[[:space:]]*\\([0-9]*\\)$/\\2/p' | tr '\\n' ' ')\"",
  `  fail2ban-client get "$jail" banip --with-time 2> /dev/null | head -n ${MAX_NETWORK_IPS_BLOCKED_ROWS} | tr '\\t' ' '`,
  'done',
  'echo @@end',
].join('\n');

export interface IpsBlockedAddress {
  address: string;
  /** Protection key or `manual`. */
  protection: string;
  since: string | null;
  /** Null = until it is unblocked. */
  until: string | null;
}

export interface IpsJailState {
  key: string;
  /** Counters since the jail started. */
  totalFailed: number;
  currentlyBlocked: number;
  totalBlocked: number;
}

export interface IpsHostState {
  installed: boolean;
  /** Fail2Ban was installed by Decabill. */
  ownInstall: boolean;
  version: string | null;
  active: boolean;
  /** Changes with every start of Fail2Ban (its counters start again). */
  epoch: string | null;
  hash: string | null;
  tableLoaded: boolean;
  /** Address Decabill is connected from right now (SSH only). */
  source: string | null;
  sources: string[];
  /** Jails that are not Decabill's. */
  foreignJails: string[];
  services: IpsHostService[];
  jails: IpsJailState[];
  blocked: IpsBlockedAddress[];
}

export function parseIpsHostState(stdout: string): IpsHostState {
  const sections = new Map<string, string[]>();
  let current: string[] | null = null;

  for (const line of stdout.split('\n')) {
    const name = /^@@([a-z]+)$/.exec(line.trim())?.[1];

    if (name) {
      current = [];
      sections.set(name, current);
    } else if (line.trim()) {
      current?.push(line.trim());
    }
  }

  const first = (name: string) => sections.get(name)?.[0] ?? '';
  const jailNames = first('jails')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  const { jails, blocked } = parseBlocked(sections.get('blocked') ?? [], first('offset'));

  return {
    installed: first('installed') === 'yes',
    ownInstall: first('own') === 'yes',
    version: /(\d+\.\d+(?:\.\d+)*)/.exec(first('version'))?.[1] ?? null,
    active: first('active') === 'yes',
    epoch: /^\d+$/.test(first('epoch')) ? first('epoch') : null,
    hash: parseIpsHash(first('hash')),
    tableLoaded: first('table') === 'yes',
    source: validSource(first('source')),
    sources: (sections.get('sources') ?? []).flatMap((line) => validSource(line) ?? []),
    foreignJails: jailNames.filter((name) => !name.startsWith(NETWORK_IPS_JAIL_PREFIX)).slice(0, 100),
    services: (sections.get('services') ?? []).flatMap((line) => {
      const [key, present, ...log] = line.split(' ');

      if (!(NETWORK_IPS_PROTECTION_KEYS as readonly string[]).includes(key)) return [];

      const logPath = log.join(' ');

      return [
        {
          key: key as NetworkIpsProtectionKey,
          present: present === 'yes',
          // Only patterns of the table above come back: the value ends up in the jail file.
          logPath: PROTECTION_SOURCES[key as NetworkIpsProtectionKey].logs?.includes(logPath) ? logPath : null,
        },
      ];
    }),
    jails,
    blocked,
  };
}

function parseBlocked(
  lines: readonly string[],
  offset: string,
): { jails: IpsJailState[]; blocked: IpsBlockedAddress[] } {
  const jails: IpsJailState[] = [];
  const blocked: IpsBlockedAddress[] = [];
  const zone = /^[+-]\d{4}$/.test(offset) ? `${offset.slice(0, 3)}:${offset.slice(3)}` : 'Z';
  const time = (value: string) => {
    const date = new Date(`${value.replace(' ', 'T')}${zone}`);

    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  };

  for (const line of lines) {
    const jail = /^jail decabill-([a-z-]+)([ \d]*)$/.exec(line);

    if (jail) {
      const [totalFailed = 0, currentlyBlocked = 0, totalBlocked = 0] = jail[2].trim().split(' ').map(Number);

      jails.push({ key: jail[1], totalFailed, currentlyBlocked, totalBlocked });
      continue;
    }

    const row =
      /^([0-9a-fA-F.:]+)\s+(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) \+ (-?\d+) = (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)$/.exec(line);
    const owner = jails.at(-1);

    if (!row || !owner) continue;

    blocked.push({
      address: row[1].toLowerCase(),
      protection: owner.key,
      since: time(row[2]),
      until: Number(row[3]) < 0 ? null : time(row[4]),
    });
  }

  return { jails, blocked };
}

function validSource(value: string): string | null {
  return isIP(value) === 0 ? null : value.toLowerCase();
}
