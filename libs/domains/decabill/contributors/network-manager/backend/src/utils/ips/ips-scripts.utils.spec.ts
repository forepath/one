import { buildIpsInstallScript, buildIpsUninstallScript } from './ips-scripts.utils';

describe('scripts of IDS / IPS', () => {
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
    ['install', buildIpsInstallScript(), 'NEW_PKGS='],
    ['uninstall', buildIpsUninstallScript(), 'rm -f '],
  ])('%s waits for a run that is still going on the server before it changes anything', (_name, script, first) => {
    expect(script.match(/flock -w/g)).toHaveLength(1);
    expect(script.indexOf('flock -w')).toBeLessThan(script.indexOf(first));
  });
});
