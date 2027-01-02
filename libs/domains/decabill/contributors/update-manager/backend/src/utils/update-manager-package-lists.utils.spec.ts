import {
  parseAptUpgradable,
  parseBrewOutdated,
  parseDnfCheckUpdate,
  parseDnfSecurity,
  parseDnfVersionlock,
  parseFlatpakUpdates,
  parseSnapRefreshList,
  rpmNameFromNevra,
} from './update-manager-package-lists.utils';

describe('package lists of the managers', () => {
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
});
