import { spawnSync } from 'child_process';

import {
  BREW_DETECT_SCRIPT,
  BREW_RUN_FUNCTION,
  parseAptUpgradable,
  parseBrewOutdated,
  parseDnfCheckUpdate,
  parseDnfSecurity,
  parseDnfVersionlock,
  parseFlatpakUpdates,
  parseSnapRefreshList,
  parseUpdateManagerHistory,
  parseUpdateManagerProbe,
  rpmNameFromNevra,
  splitSections,
  UPDATE_MANAGER_HISTORY_SCRIPT,
  UPDATE_MANAGER_OVERVIEW_SCRIPT,
} from './update-manager-host.utils';

function bashSyntaxError(script: string): string | null {
  const result = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' });

  if (result.error) return null;

  return result.status === 0 ? null : result.stderr;
}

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

describe('update-manager-host.utils', () => {
  it('builds syntactically valid probe and history scripts', () => {
    expect(bashSyntaxError(UPDATE_MANAGER_OVERVIEW_SCRIPT)).toBeNull();
    expect(bashSyntaxError(UPDATE_MANAGER_HISTORY_SCRIPT)).toBeNull();
    expect(UPDATE_MANAGER_OVERVIEW_SCRIPT).toContain('@@end');
    // Read-only: package lists come from the local caches.
    expect(UPDATE_MANAGER_OVERVIEW_SCRIPT).toContain(
      "dnf -q -C repoquery --upgrades --latest-limit 1 --qf '%{name}.%{arch} %{evr} %{repoid}'",
    );
    expect(UPDATE_MANAGER_OVERVIEW_SCRIPT).not.toMatch(/apt-get (update|upgrade|install)/);
  });

  it('splits sections and keeps marker arguments', () => {
    const sections = splitSections('x\n@@a\n1\n@@dnf-exit 100\n@@a\n2');

    expect(sections.get('a')).toEqual(['1', '2']);
    expect(sections.has('dnf-exit:100')).toBe(true);
    expect(sections.has('x')).toBe(false);
  });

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

  it('joins check-update rows that dnf wrapped (stdout not a terminal)', () => {
    const updates = parseDnfCheckUpdate(
      [
        'python3-dnf-plugin-versionlock.noarch',
        '                         4.3.0-27.el9                     baseos',
        'kernel-core.x86_64   5.14.0-570.el9   baseos',
        'NetworkManager-libnm-ovs-plugin-with-a-very-long-name.x86_64',
        '                         1:1.48.10-2.el9_5                 baseos',
      ],
      new Set(['kernel-core']),
      new Set(),
    );

    expect(updates.map((update) => [update.name, update.newVersion, update.source, update.security])).toEqual([
      ['python3-dnf-plugin-versionlock', '4.3.0-27.el9', 'baseos', false],
      ['kernel-core', '5.14.0-570.el9', 'baseos', true],
      ['NetworkManager-libnm-ovs-plugin-with-a-very-long-name', '1:1.48.10-2.el9_5', 'baseos', false],
    ]);
  });

  it('runs Homebrew as the prefix owner without root descriptors and with a clean environment', () => {
    expect(BREW_RUN_FUNCTION).toContain('runuser -u "$BREW_OWNER" -- env -i ');
    expect(BREW_RUN_FUNCTION).toContain('9>&- < /dev/null 2>&1 | cat');
    expect(BREW_DETECT_SCRIPT).toContain('[ "$P" = /home/linuxbrew/.linuxbrew ] || [ "$P" = "/home/$O/.linuxbrew" ]');
    expect(bashSyntaxError(`${BREW_DETECT_SCRIPT}\n${BREW_RUN_FUNCTION}`)).toBeNull();
  });

  it('flags a failed dnf listing (no metadata cache)', () => {
    const probe = parseUpdateManagerProbe('@@managers\ndnf\n@@dnf-updates\n@@dnf-exit 1\n@@end');

    expect(probe.managers[0].listingFailed).toBe(true);
  });

  it('extracts rpm names from NEVRAs', () => {
    expect(rpmNameFromNevra('openssl-libs-1:3.0.7-27.el9.x86_64')).toBe('openssl-libs');
    expect(rpmNameFromNevra('curl-minimal-0:7.76.1-43.el9.*')).toBe('curl-minimal');
    expect(rpmNameFromNevra('kernel-core-5.14.0-427.el9.x86_64')).toBe('kernel-core');
    expect(rpmNameFromNevra('bad')).toBeNull();
    expect(parseDnfSecurity(['RLSA-1 Important/Sec. a-b-1.0-1.el9.noarch'])).toEqual(new Set(['a-b']));
    expect(parseDnfVersionlock(['', '!x-1-1.el9.*', 'with space'])).toEqual(['x']);
    expect(parseDnfCheckUpdate(['pkg.noarch 1-1 repo', 'pkg.x86_64 1-1 repo'], new Set(), new Set())).toHaveLength(1);
  });

  it('ignores rows that do not look like packages', () => {
    expect(
      parseAptUpgradable(['Listing...', 'WARNING: apt does not have a stable CLI', '$(x)/y 1 amd64'], new Set()),
    ).toEqual([]);
    expect(parseSnapRefreshList(['All snaps up to date.', 'Name Version'])).toEqual([]);
    expect(
      parseFlatpakUpdates(['org.mozilla.firefox\t128.0\tstable\tflathub', 'not-an-id\t1\tstable\tflathub']),
    ).toEqual([expect.objectContaining({ name: 'org.mozilla.firefox', newVersion: '128.0', source: 'flathub' })]);
  });

  it('parses brew JSON defensively', () => {
    expect(parseBrewOutdated('')).toEqual({ updates: [], held: [], failed: false });
    expect(parseBrewOutdated('Error: oops')).toEqual({ updates: [], held: [], failed: true });
    expect(parseBrewOutdated('{broken').failed).toBe(true);
    expect(
      parseBrewOutdated(
        '{"formulae":[{"name":"$(rm)","current_version":"1"}],"casks":[{"name":"font-x","installed_versions":"1","current_version":"2"}]}',
      ).updates,
    ).toEqual([expect.objectContaining({ name: 'font-x', currentVersion: '1', newVersion: '2' })]);
  });

  it('parses the apt history log newest first', () => {
    const entries = parseUpdateManagerHistory(
      [
        '@@apt-history',
        '',
        'Start-Date: 2026-09-30  14:05:50',
        'Commandline: apt-get install curl',
        'Install: curl:amd64 (8.5.0), libcurl4:amd64 (8.5.0, automatic)',
        'End-Date: 2026-09-30  14:05:52',
        '',
        'Start-Date: 2026-10-01  10:00:00',
        'Commandline: apt-get upgrade',
        'Upgrade: openssl:amd64 (3.0.1, 3.0.2)',
        'Remove: foo:amd64 (1.0)',
        'End-Date: 2026-10-01  10:00:05',
        '@@end',
      ].join('\n'),
    );

    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual(
      expect.objectContaining({ id: 'apt-0', command: 'apt-get upgrade', upgraded: 1, removed: 1, installed: 0 }),
    );
    expect(entries[1]).toEqual(expect.objectContaining({ installed: 2, command: 'apt-get install curl' }));
    expect(entries[1].startedAt).toMatch(/^2026-09-30T/);
  });

  it('parses the dnf history table', () => {
    const entries = parseUpdateManagerHistory(
      [
        '@@dnf-history',
        'ID     | Command line             | Date and time    | Action(s)      | Altered',
        '-------------------------------------------------------------------------------',
        '     4 | -y remove --noautoremove | 2026-12-21 07:31 | Removed        |    3 EE',
        '     3 | -y upgrade --security -- | 2026-12-21 07:31 | Upgrade        |   21',
        '@@end',
      ].join('\n'),
    );

    expect(entries).toEqual([
      expect.objectContaining({ id: 'dnf-4', removed: 3, actions: 'Removed' }),
      expect.objectContaining({ id: 'dnf-3', upgraded: 21 }),
    ]);
    expect(parseUpdateManagerHistory('@@end')).toEqual([]);
  });
});
