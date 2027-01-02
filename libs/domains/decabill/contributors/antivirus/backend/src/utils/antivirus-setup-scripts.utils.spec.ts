import { ANTIVIRUS_READY_MARKER } from '../constants/antivirus-setup-scripts.constants';

import { buildAntivirusInstallScript, buildAntivirusUninstallScript } from './antivirus-setup-scripts.utils';

describe('antivirus-setup-scripts.utils', () => {
  it('installs per package manager with the package lock, the private mirror and the ready marker', () => {
    const script = buildAntivirusInstallScript({ scannerMode: 'auto', mirrorUrl: 'https://mirror.example.com' });

    expect(script).toContain('flock -w');
    expect(script).toContain('pkg_install clamav clamav-daemon clamav-freshclam');
    expect(script).toContain('pkg_install clamav clamd clamav-update');
    expect(script).toContain('epel-release');
    expect(script).toContain('antivirus_can_scan_system');
    expect(script).toContain("MIRROR='https://mirror.example.com'");
    expect(script).toContain('cloud-init status --wait');
    expect(script).toContain(ANTIVIRUS_READY_MARKER);
    expect(script).toContain(`[ "\${MEM_KB:-0}" -ge 3145728 ] && MODE=daemon`);
    expect(buildAntivirusInstallScript({ scannerMode: 'auto' })).toContain("MIRROR=''");
  });

  it('always keeps the quarantine on uninstall', () => {
    const script = buildAntivirusUninstallScript();

    expect(script).not.toContain('rm -rf /var/lib/decabill/antivirus\n');
    expect(script).toContain('rmdir /var/lib/decabill/antivirus/quarantine');
  });
});
