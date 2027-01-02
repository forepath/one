import { IPS_STATE } from '../testing/network-presets.testing';

import { allowedAddresses, blockedEmptyText, ipsFacts, ipsNotice } from './network-ips-view.utils';

describe('IDS / IPS of a service', () => {
  it('says why the setup failed and when Fail2Ban does not run', () => {
    expect(ipsNotice({ ...IPS_STATE, status: 'failed', error: 'No package source.', live: null })).toEqual({
      id: 'failed',
      variant: 'danger',
      message: 'IDS / IPS could not be set up. No package source.',
    });
    expect(ipsNotice({ ...IPS_STATE, live: { ...IPS_STATE.live!, running: false } })?.id).toBe('stopped');
    expect(ipsNotice({ ...IPS_STATE, status: 'removing' })?.id).toBe('removing');
    expect(ipsNotice(IPS_STATE)).toBeNull();
  });

  it('shows live figures only when the server answered', () => {
    expect(ipsFacts(IPS_STATE).map((fact) => fact.key)).toEqual(['status', 'mode', 'blocked', 'version']);
    expect(ipsFacts({ ...IPS_STATE, live: null }).map((fact) => fact.key)).toEqual(['status', 'mode']);
  });

  it('lists own, preset and built-in allowed addresses', () => {
    const preset = { assignmentId: 'a', presetId: 'p', name: 'Standard' };

    expect(allowedAddresses({ ...IPS_STATE, preset, presetAllowlist: ['192.0.2.1'] })).toEqual([
      { value: '203.0.113.0/24', origin: 'Own entry', own: true },
      { value: '192.0.2.1', origin: 'Standard', own: false },
      { value: '127.0.0.0/8', origin: 'The server itself', own: false },
    ]);
  });

  it('explains an empty list of blocked addresses', () => {
    expect(blockedEmptyText(IPS_STATE)).toBe('No address is blocked.');
    expect(blockedEmptyText({ ...IPS_STATE, live: null })).toContain('cannot be read');
    expect(blockedEmptyText({ ...IPS_STATE, status: 'off' })).toContain('is off');
  });
});
