import { OVERVIEW } from '../testing/network-manager.testing';

import { buildEnablePortOptions } from './network-firewall.utils';

describe('buildEnablePortOptions', () => {
  it('preselects public listening ports and locks the protected ones', () => {
    expect(buildEnablePortOptions(OVERVIEW)).toEqual([
      { port: 22, protocol: 'tcp', process: 'sshd', locked: true, checked: true },
      { port: 443, protocol: 'tcp', process: 'nginx', locked: false, checked: true },
      { port: 17443, protocol: 'tcp', process: null, locked: true, checked: true },
      { port: 51820, protocol: 'udp', process: null, locked: false, checked: true },
    ]);
  });
});
