import { CHANGE_ID } from './__fixtures__/network-detect.fixtures';
import {
  clearNetworkInterfaceOwners,
  registerNetworkInterfaceOwner,
  resolveNetworkInterfaceOwner,
} from './network-manager-interface-owners.utils';
import { buildNetworkChangeScript, validateOwnedChangeFile } from './network-manager-scripts.utils';

describe('owned changes (files, interface owners)', () => {
  afterEach(() => clearNetworkInterfaceOwners());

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

  it('resolves interface owners by the longest registered prefix (first registration wins)', () => {
    registerNetworkInterfaceOwner('dic-', 'interconnect', 'Interconnect');
    registerNetworkInterfaceOwner('dic-', 'other', 'Other');
    registerNetworkInterfaceOwner('dic-x', 'special', 'Special');

    expect(resolveNetworkInterfaceOwner('dic-0a1b2c3d')).toEqual({ module: 'interconnect', label: 'Interconnect' });
    expect(resolveNetworkInterfaceOwner('dic-x1')).toEqual({ module: 'special', label: 'Special' });
    expect(resolveNetworkInterfaceOwner('eth0')).toBeNull();
    expect(() => registerNetworkInterfaceOwner('Bad Prefix', 'x', 'X')).toThrow();
    expect(() => registerNetworkInterfaceOwner('ok-', 'Bad Module', 'X')).toThrow();
  });
});
