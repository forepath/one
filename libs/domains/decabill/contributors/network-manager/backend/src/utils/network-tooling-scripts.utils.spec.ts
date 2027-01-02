import { NETWORK_RECOVER_UNIT } from '../constants/network-scripts.constants';

import { parseRecoveredChangeIds } from './network-change-scripts.utils';
import { buildNetworkInstallScript, buildNetworkUninstallScript } from './network-tooling-scripts.utils';

jest.mock('../constants/network-manager.constants', () => {
  const actual = jest.requireActual('../constants/network-manager.constants');
  const decabill = `${jest.requireActual('path').join(jest.requireActual('os').tmpdir(), `decabill-nm-spec-${process.pid}`)}/etc`;
  const host = `${decabill}/network`;

  return {
    ...actual,
    NETWORK_MANAGER_DECABILL_DIR: decabill,
    NETWORK_MANAGER_HOST_DIR: host,
    NETWORK_MANAGER_FIREWALL_FILE: `${host}/firewall.nft`,
    NETWORK_MANAGER_STATE_FILE: `${host}/network.conf`,
    NETWORK_MANAGER_PENDING_DIR: `${host}/pending`,
    NETWORK_MANAGER_CHANGE_LOCK: `${host}/change.lock`,
  };
});

const CHANGE_ID = '1c7a7d4f-9a4f-4b63-8a4b-1e7d2c3b4d5e';

describe('scripts of the tooling', () => {
  it('installs without enabling a firewall and holds the package lock', () => {
    const script = buildNetworkInstallScript();

    expect(script).toContain('flock -w');
    expect(script).toContain('cloud-init status --wait');
    expect(script).toContain('systemctl disable --now firewalld');
    expect(script).toContain('decabill-network-recover.service');
    expect(script).toContain('>> /var/log/decabill-network-install.log');
    expect(script).not.toContain('/tmp/decabill-network-install.log');
    expect(NETWORK_RECOVER_UNIT).toMatch(/After=.*decabill-firewall\.service decabill-network\.service/);
    expect(script).not.toMatch(
      /ufw (--force )?enable|systemctl enable --now firewalld|systemctl enable decabill-firewall/,
    );
  });

  it('uninstalls without disabling a firewall or flushing rules', () => {
    const script = buildNetworkUninstallScript();

    expect(script).not.toMatch(
      /ufw (--force )?disable|systemctl (disable|stop) .*firewalld|nft (flush|delete)|ip (addr|route) (del|flush)/,
    );
    expect(script).toContain("grep -qE '^(bond|vlan|addr|route|forward|masq) '");
    expect(script).not.toContain('/tmp/decabill-network-install.log');
    expect(parseRecoveredChangeIds(`x\nNETWORK_RECOVERED ${CHANGE_ID}\nNETWORK_RECOVERED bad\n`)).toEqual([CHANGE_ID]);
  });
});
