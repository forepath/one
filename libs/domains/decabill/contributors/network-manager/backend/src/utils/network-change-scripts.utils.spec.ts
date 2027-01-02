import { CHANGE_ID } from '../testing/network-detect.testing';

import { buildNetworkChangeScript, validateOwnedChangeFile } from './network-change-scripts.utils';

describe('scripts of changes', () => {
  it('accepts owner files below /etc/decabill and /etc/frr only, never Network Manager files', () => {
    expect(validateOwnedChangeFile({ path: '/etc/decabill/interconnect/interconnect.conf', content: 'x' })).toBeNull();
    expect(validateOwnedChangeFile({ path: '/etc/frr/frr.conf', content: 'x', mode: '640' })).toBeNull();
    expect(validateOwnedChangeFile({ path: '/etc/decabill/interconnect/psk/dic-1.key', content: null })).toBeNull();
    expect(validateOwnedChangeFile({ path: '/etc/decabill/network/network.conf', content: 'x' })).toContain(
      'Network Manager',
    );
    expect(validateOwnedChangeFile({ path: '/etc/decabill/network', content: 'x' })).toContain('Network Manager');
    expect(validateOwnedChangeFile({ path: '/etc/decabill/../shadow', content: 'x' })).toBe('Invalid file path');
    expect(validateOwnedChangeFile({ path: '/etc/passwd', content: 'x' })).toBe('Invalid file path');
    expect(validateOwnedChangeFile({ path: '/etc/decabill/a b', content: 'x' })).toBe('Invalid file path');
    expect(validateOwnedChangeFile({ path: '/etc/decabill/x;reboot', content: 'x' })).toBe('Invalid file path');
    expect(validateOwnedChangeFile({ path: '/etc/decabill/x', content: 'x', mode: '6;0' })).toBe('Invalid file mode');
  });

  it('creates missing directories of owner files and backs them up with the change', () => {
    const script = buildNetworkChangeScript({
      changeId: CHANGE_ID,
      rollbackSeconds: 120,
      files: [{ path: '/etc/decabill/interconnect/interconnect.conf', content: 'wg dic-1 51820 1420\n' }],
      apply: 'true',
      rollback: 'true',
    });

    expect(script).toContain('[ -d /etc/decabill/interconnect ] || mkdir -p -m 700 /etc/decabill/interconnect');
    expect(script).toContain(
      `if [ -f /etc/decabill/interconnect/interconnect.conf ]; then cp -p /etc/decabill/interconnect/interconnect.conf /etc/decabill/network/pending/${CHANGE_ID}.0.bak; fi`,
    );
    expect(script.indexOf('flock -n 8')).toBeLessThan(script.indexOf('mkdir -p -m 700'));
  });
});
