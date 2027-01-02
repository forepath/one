import type { ProtectionSource } from '../types/network-ips.types';

import {
  MAX_NETWORK_IPS_BLOCKED_ROWS,
  NETWORK_IPS_HOST_DIR,
  NETWORK_IPS_JAIL_FILE,
  NETWORK_IPS_JAIL_PREFIX,
  NETWORK_IPS_NFT_TABLE,
  NETWORK_IPS_PACKAGES_FILE,
  NETWORK_IPS_PROTECTION_KEYS,
  NETWORK_IPS_SOURCES_FILE,
  NETWORK_IPS_STARTED_FILE,
  NETWORK_IPS_TABLE_FILE,
  NETWORK_IPS_UNIT,
  type NetworkIpsProtectionKey,
} from './network-ips.constants';

export const NETWORK_IPS_READY_MARKER = 'DECABILL_IPS_READY';

export const NETWORK_IPS_REMOVED_MARKER = 'DECABILL_IPS_REMOVED';

export const NETWORK_IPS_ACTION_MARKER = 'DECABILL_IPS_OK';

/** Fail2Ban's own log and block database (default paths of every supported distribution). */
export const FAIL2BAN_LOG = '/var/log/fail2ban.log';

export const FAIL2BAN_STATE_DIR = '/var/lib/fail2ban';

/**
 * What each protection reads. Services in the journal use the systemd backend; web servers, Exim and the FTP servers
 * that write their own log files are followed there. Only servers installed on the host itself, never containers.
 */
export const PROTECTION_SOURCES: Readonly<Record<NetworkIpsProtectionKey, ProtectionSource>> = {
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

export const IPS_UNIT = `[Unit]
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
export const IPS_APPLY_PROGRAM = `#!/bin/bash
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
