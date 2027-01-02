import { UPDATE_MANAGER_TOOLING_READY } from '../constants/update-manager-run-scripts.constants';

import { buildUpdateManagerRunScript } from './update-manager-run.utils';

describe('scripts of the tooling', () => {
  it('installs the tooling, records new packages and applies the default mode once', () => {
    const script = buildUpdateManagerRunScript({ action: 'install-tooling', defaultAutomaticMode: 'off' });

    expect(script).toContain('cloud-init status --wait');
    expect(script).toContain('installed-packages');
    expect(script).toContain("if [ ! -f /etc/decabill/update-manager/automatic-updates ]; then um_set_auto 'off'; fi");
    expect(script).toContain(UPDATE_MANAGER_TOOLING_READY);
  });

  it('removes only recorded packages and Decabill files on uninstall', () => {
    const script = buildUpdateManagerRunScript({ action: 'uninstall-tooling' });

    expect(script).toContain('/etc/decabill/update-manager/installed-packages');
    expect(script).toContain('rm -rf /etc/decabill/update-manager');
    expect(script).not.toMatch(/remove (apt|dnf)\b/);
  });
});
