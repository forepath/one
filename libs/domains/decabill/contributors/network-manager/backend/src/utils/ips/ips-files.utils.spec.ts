import { NETWORK_IPS_JAIL_FILE } from '../../constants/network-ips.constants';
import type { IpsHostService, NetworkIpsConfig } from '../../types/network-ips.types';

import { defaultIpsConfig } from './ips-config.utils';
import { buildIpsActionFile, buildIpsFiles, buildIpsJailFile, ipsFilesHash } from './ips-files.utils';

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

describe('files of IDS / IPS', () => {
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
});
