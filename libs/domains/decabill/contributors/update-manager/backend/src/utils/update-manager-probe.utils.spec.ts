import { parseUpdateManagerProbe } from './update-manager-probe.utils';

const APT_PROBE = [
  'noise before',
  '@@os',
  'ubuntu\t24.04\tUbuntu 24.04.3 LTS',
  '@@tooling',
  'installed',
  '@@managers',
  'apt',
  'snap',
  'brew\tlinuxbrew',
  'zypper',
  '@@apt-upgradable',
  'Listing...',
  'openssl/noble-updates,noble-security 3.0.13-0ubuntu3.4 amd64 [upgradable from: 3.0.13-0ubuntu3.1]',
  'curl/noble-updates 8.5.0-2ubuntu10.6 amd64 [upgradable from: 8.5.0-2ubuntu10.5]',
  '@@apt-held',
  'curl',
  '@@snap-updates',
  'Name  Version  Rev   Size   Publisher   Notes',
  'lxd   5.21.2   31333 97MB   canonical✓  -',
  '@@snap-installed',
  'core22',
  'lxd',
  'snapd',
  '@@brew-outdated',
  '{"formulae":[{"name":"jq","installed_versions":["1.7"],"current_version":"1.7.1","pinned":true}],"casks":[]}',
  '@@reboot',
  'yes',
  'linux-image-6.8.0-50-generic',
  '@@auto',
  'all',
  '@@end',
].join('\n');

describe('parseUpdateManagerProbe', () => {
  it('parses an apt host probe', () => {
    const probe = parseUpdateManagerProbe(APT_PROBE);

    expect(probe.os).toEqual({ id: 'ubuntu', versionId: '24.04', prettyName: 'Ubuntu 24.04.3 LTS' });
    expect(probe.toolingInstalled).toBe(true);
    expect(probe.unsupportedManagers).toEqual(['zypper']);
    expect(probe.reboot).toEqual({ required: true, packages: ['linux-image-6.8.0-50-generic'] });
    expect(probe.automaticUpdates).toBe('all');
    expect(probe.managers.map((entry) => entry.manager)).toEqual(['apt', 'snap', 'brew']);

    const apt = probe.managers[0];

    expect(apt.updates).toEqual([
      {
        name: 'openssl',
        newVersion: '3.0.13-0ubuntu3.4',
        currentVersion: '3.0.13-0ubuntu3.1',
        source: 'noble-updates,noble-security',
        security: true,
        held: false,
      },
      expect.objectContaining({ name: 'curl', security: false, held: true }),
    ]);
    expect(apt.held).toEqual(['curl']);
    expect(probe.managers[1]).toEqual(
      expect.objectContaining({
        installed: ['core22', 'lxd', 'snapd'],
        updates: [expect.objectContaining({ name: 'lxd' })],
      }),
    );
    expect(probe.managers[2]).toEqual(
      expect.objectContaining({ owner: 'linuxbrew', held: ['jq'], updates: [expect.objectContaining({ name: 'jq' })] }),
    );
  });

  it('treats unknown automatic modes and missing sections as unavailable', () => {
    const probe = parseUpdateManagerProbe('@@os\n\t\t\n@@tooling\nmissing\n@@auto\nunavailable\n@@end');

    expect(probe.automaticUpdates).toBeNull();
    expect(probe.toolingInstalled).toBe(false);
    expect(probe.managers).toEqual([]);
    expect(probe.os).toEqual({ id: null, versionId: null, prettyName: null });
  });

  it('parses a dnf probe with security advisories, version locks and the check-update exit code', () => {
    const probe = parseUpdateManagerProbe(
      [
        '@@managers',
        'dnf',
        '@@dnf-updates',
        '',
        'curl-minimal.x86_64                    7.76.1-44.el9_9.1                  baseos',
        'expat.x86_64                           2.5.0-9.el9_9.11                   baseos',
        'Obsoleting Packages',
        'grub2-tools.x86_64   1:2.06-80.el9   baseos',
        '@@dnf-exit 100',
        '@@dnf-security',
        'RLSA-2026:100686 Important/Sec. curl-minimal-7.76.1-44.el9_9.1.x86_64',
        'RLSA-2026:1 Moderate/Bugfix glib2-2.68.4-29.el9.x86_64',
        '@@dnf-held',
        '# Added lock on Mon',
        'curl-minimal-0:7.76.1-43.el9.*',
        '@@end',
      ].join('\n'),
    );
    const dnf = probe.managers[0];

    expect(dnf.listingFailed).toBe(false);
    expect(dnf.held).toEqual(['curl-minimal']);
    expect(dnf.updates).toEqual([
      expect.objectContaining({ name: 'curl-minimal', security: true, held: true, source: 'baseos' }),
      expect.objectContaining({ name: 'expat', security: false, held: false }),
    ]);
  });

  it('flags a failed dnf listing (no metadata cache)', () => {
    const probe = parseUpdateManagerProbe('@@managers\ndnf\n@@dnf-updates\n@@dnf-exit 1\n@@end');

    expect(probe.managers[0].listingFailed).toBe(true);
  });
});
