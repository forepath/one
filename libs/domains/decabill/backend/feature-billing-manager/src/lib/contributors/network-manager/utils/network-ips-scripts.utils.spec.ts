import { spawnSync } from 'node:child_process';

import { NETWORK_IPS_JAIL_FILE } from '../constants/network-ips.constants';

import { defaultIpsConfig, type NetworkIpsConfig } from './network-ips-config.utils';
import {
  buildIpsActionFile,
  buildIpsBlockScript,
  buildIpsFiles,
  buildIpsInstallScript,
  buildIpsJailFile,
  buildIpsTable,
  buildIpsUnblockScript,
  buildIpsUninstallScript,
  ipsApplyCommands,
  ipsFilesHash,
  NETWORK_IPS_DETECT_SCRIPT,
  parseIpsHostState,
  type IpsHostService,
} from './network-ips-scripts.utils';

const services: IpsHostService[] = [
  { key: 'sshd', present: true, logPath: null },
  { key: 'recidive', present: true, logPath: '/var/log/fail2ban.log' },
  { key: 'nginx-auth', present: true, logPath: '/var/log/nginx/*error.log' },
  { key: 'nginx-scan', present: true, logPath: null },
  { key: 'postfix', present: false, logPath: null },
];
const all = (mode: 'detect' | 'block'): NetworkIpsConfig => ({
  ...defaultIpsConfig(),
  mode,
  protections: defaultIpsConfig().protections.map((protection) => ({ ...protection, enabled: true })),
});
const render = (config: NetworkIpsConfig) => ({
  config,
  ignoreRanges: ['127.0.0.0/8', '::1/128', '198.51.100.7/32'],
  sources: ['198.51.100.7'],
  services,
  ownInstall: false,
});

describe('IDS / IPS files', () => {
  it('blocks after connection tracking, only in the original direction, after the allowlist', () => {
    const lines = buildIpsTable(['198.51.100.7/32', '::1/128']).split('\n');
    const at = (text: string) => lines.findIndex((line) => line.includes(text));

    expect(at('hook prerouting priority -150; policy accept')).toBeGreaterThan(0);
    expect(at('ct direction reply accept')).toBeGreaterThan(at('flush chain'));
    expect(at('ip saddr @ignore4 accept')).toBeLessThan(at('@sshd4 counter drop'));
    expect(at('ip6 saddr @ignore6 accept')).toBeLessThan(at('@sshd4 counter drop'));
    expect(lines.filter((line) => line.endsWith('drop')).every((line) => line.includes('ct direction original'))).toBe(
      true,
    );
    expect(lines).toContain('add element inet decabill_ips ignore4 { 198.51.100.7/32 }');
    // Loading the file again must not lose blocked addresses.
    expect(lines.filter((line) => /flush set|delete/.test(line)).every((line) => line.includes('ignore'))).toBe(true);
  });

  it('never blocks the tunnels to the other servers of the customer', () => {
    const table = buildIpsTable(
      [],
      [
        { protocol: 'udp', port: 51820, peer: null },
        { protocol: 'udp', port: 4789, peer: '203.0.113.2' },
        { protocol: 'gre', peer: '2001:db8::2' },
        { protocol: 'gre', peer: '2001:db8::2' },
        { protocol: 'gre', peer: '203.0.113.9 accept; flush ruleset' },
        { protocol: 'udp', port: 0, peer: null },
      ],
    );
    const lines = table.split('\n');
    const accepted = lines.filter((line) => /udp dport|gre/.test(line));

    expect(accepted).toEqual([
      'add rule inet decabill_ips prerouting ip saddr 203.0.113.2 udp dport 4789 accept',
      'add rule inet decabill_ips prerouting ip6 saddr 2001:db8::2 meta l4proto gre accept',
      'add rule inet decabill_ips prerouting udp dport 51820 accept',
    ]);
    expect(lines.indexOf(accepted[2])).toBeLessThan(lines.findIndex((line) => line.includes('@sshd4 counter drop')));
    expect(lines.indexOf(accepted[0])).toBeGreaterThan(lines.findIndex((line) => line.includes('flush chain')));
    expect(buildIpsTable([])).not.toMatch(/udp dport|gre/);
  });

  it('writes a jail per protection whose server and log exist', () => {
    const file = buildIpsJailFile(render(all('block')));

    expect(file.match(/^\[.*\]$/gm)).toEqual([
      '[decabill-sshd]',
      '[decabill-recidive]',
      '[decabill-nginx-auth]',
      '[decabill-manual]',
    ]);
    expect(file).toContain('_COMM=sshd-session');
    expect(file).toContain('backend = systemd');
    expect(file).toContain('logpath = /var/log/nginx/*error.log');
    expect(file.match(/ignoreip = 127\.0\.0\.0\/8 ::1\/128 198\.51\.100\.7\/32/g)).toHaveLength(4);
    expect(file).toContain('set="nginx_auth"');
    expect(file).not.toContain('@IGNORE@');
  });

  it('only reports in detection mode, except for manual blocks', () => {
    const file = buildIpsJailFile(render(all('detect')));

    expect(file.match(/^action =$/gm)).toHaveLength(3);
    expect(file.match(/^action = decabill-ips.*set="manual"\]$/gm)).toHaveLength(1);
  });

  it('switches the SSH jail of the distribution off only in an own installation', () => {
    expect(buildIpsJailFile(render(all('block')))).not.toContain('[sshd]');
    expect(buildIpsJailFile({ ...render(all('block')), ownInstall: true })).toContain('[sshd]\nenabled = false');
  });

  it('the hash follows every part of the configuration', () => {
    const hash = ipsFilesHash(buildIpsFiles(render(all('block'))));

    expect(hash).toMatch(/^[a-f0-9]{32}$/);
    expect(ipsFilesHash(buildIpsFiles(render(all('block'))))).toBe(hash);
    expect(ipsFilesHash(buildIpsFiles(render(all('detect'))))).not.toBe(hash);
    expect(ipsFilesHash(buildIpsFiles({ ...render(all('block')), ignoreRanges: ['127.0.0.0/8'] }))).not.toBe(hash);
  });

  it('touches only files of Decabill', () => {
    const paths = buildIpsFiles(render(all('block'))).map((file) => file.path);

    expect(paths).toContain(NETWORK_IPS_JAIL_FILE);
    expect(paths.every((path) => path.includes('decabill'))).toBe(true);
    expect(buildIpsActionFile()).not.toContain('decabill_ic');
  });

  it('removes only packages it installed', () => {
    const script = buildIpsUninstallScript();

    expect(script).toContain('if [ -s /etc/decabill/ips/installed-packages ]');
    expect(script).toContain("grep -E '^fail2ban[a-z0-9-]*$' /etc/decabill/ips/installed-packages");
  });

  it('starts the repeat offender protection with the first installation (dnf leaves no Fail2Ban log behind)', () => {
    const script = buildIpsInstallScript();

    expect(script).toContain('[ $FRESH = 1 ] && [ ! -e /var/log/fail2ban.log ]; then touch /var/log/fail2ban.log');
    expect(script.indexOf('touch /var/log/fail2ban.log')).toBeGreaterThan(script.indexOf('pkg_install $NEW_PKGS'));
  });

  it('removes configuration, log and old blocks only together with the packages Decabill installed', () => {
    const lines = buildIpsUninstallScript().split('\n');
    const start = lines.indexOf('if [ -s /etc/decabill/ips/installed-packages ]; then');
    const own = lines.slice(start, lines.lastIndexOf('fi') + 1).join('\n');

    expect(own).toContain('$APT_GET purge $IPS_PKGS');
    expect(own).toContain(
      'if ! command -v fail2ban-client > /dev/null 2>&1; then rm -rf /var/lib/fail2ban; rm -f /var/log/fail2ban.log*; fi',
    );
    expect(lines.slice(0, start).join('\n')).not.toContain('/var/lib/fail2ban');
  });

  it.each([
    ['install', buildIpsInstallScript()],
    ['uninstall', buildIpsUninstallScript()],
    ['detect', NETWORK_IPS_DETECT_SCRIPT],
    ['apply', ipsApplyCommands().apply],
    ['block', buildIpsBlockScript('192.0.2.1')],
    ['unblock', buildIpsUnblockScript('2001:db8::1')],
  ])('%s is valid bash', (_name, script) => {
    const result = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});

describe('parseIpsHostState', () => {
  const output = [
    '@@installed\nyes\n@@own\nno\n@@version\n1.0.2\n@@active\nyes\n@@epoch\n1234',
    `@@hash\n# decabill-hash ${'a'.repeat(32)}\n@@table\nyes\n@@source\n198.51.100.7\n@@sources\n198.51.100.8\nnonsense`,
    '@@jails\nsshd, decabill-manual, decabill-sshd',
    '@@services\nsshd yes -\nnginx-auth yes /var/log/nginx/*error.log\nvsftpd yes /etc/passwd\nother yes -',
    '@@offset\n+0200\n@@blocked',
    'jail decabill-manual 0 1 1 ',
    '2001:db8::9  2026-12-31 11:25:26 + -1 = 9999-12-31 23:59:59',
    'jail decabill-sshd 9 1 4 ',
    '203.0.113.50  2026-12-31 11:25:21 + 3600 = 2026-12-31 12:25:21',
    '@@end',
  ].join('\n');

  it('reads service, jails and blocked addresses in UTC', () => {
    expect(parseIpsHostState(output)).toEqual({
      installed: true,
      ownInstall: false,
      version: '1.0.2',
      active: true,
      epoch: '1234',
      hash: 'a'.repeat(32),
      tableLoaded: true,
      source: '198.51.100.7',
      sources: ['198.51.100.8'],
      foreignJails: ['sshd'],
      services: [
        { key: 'sshd', present: true, logPath: null },
        { key: 'nginx-auth', present: true, logPath: '/var/log/nginx/*error.log' },
        // A path the host made up never reaches the jail file.
        { key: 'vsftpd', present: true, logPath: null },
      ],
      jails: [
        { key: 'manual', totalFailed: 0, currentlyBlocked: 1, totalBlocked: 1 },
        { key: 'sshd', totalFailed: 9, currentlyBlocked: 1, totalBlocked: 4 },
      ],
      blocked: [
        { address: '2001:db8::9', protection: 'manual', since: '2026-12-31T09:25:26.000Z', until: null },
        {
          address: '203.0.113.50',
          protection: 'sshd',
          since: '2026-12-31T09:25:21.000Z',
          until: '2026-12-31T10:25:21.000Z',
        },
      ],
    });
  });

  it('is empty for a server without Fail2Ban', () => {
    expect(parseIpsHostState('@@installed\nno\n@@active\nno\n@@end')).toEqual(
      expect.objectContaining({ installed: false, active: false, tableLoaded: false, blocked: [], jails: [] }),
    );
  });
});

describe('scripts that change packages', () => {
  it.each([
    ['install', buildIpsInstallScript(), 'NEW_PKGS='],
    ['uninstall', buildIpsUninstallScript(), 'rm -f '],
  ])('%s waits for a run that is still going on the server before it changes anything', (_name, script, first) => {
    expect(script.match(/flock -w/g)).toHaveLength(1);
    expect(script.indexOf('flock -w')).toBeLessThan(script.indexOf(first));
  });
});
