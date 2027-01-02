import { isValidationError } from '@decabill/network-manager-api';

import { normalizeAddress, normalizeMasquerade, normalizeRoute } from './network-entry-validation.utils';

function value<T>(result: { value: T } | { error: string }): T {
  if (isValidationError(result)) throw new Error(result.error);

  return result.value;
}

describe('validation of entries', () => {
  it('normalizes routes', () => {
    expect(value(normalizeRoute({ destination: '10.10.0.0/16', gateway: '10.0.0.1', metric: 100 }))).toEqual({
      destination: '10.10.0.0/16',
      gateway: '10.0.0.1',
      interface: null,
      metric: 100,
      family: 'ipv4',
    });
    expect(isValidationError(normalizeRoute({ destination: '0.0.0.0/0', gateway: '10.0.0.1' }))).toBe(true);
    expect(isValidationError(normalizeRoute({ destination: '10.10.0.0/16' }))).toBe(true);
    expect(isValidationError(normalizeRoute({ destination: '10.10.0.0/16', gateway: '2001:db8::1' }))).toBe(true);
    expect(isValidationError(normalizeRoute({ destination: '10.10.0.0/16', interface: 'eth0 && id' }))).toBe(true);
    expect(isValidationError(normalizeRoute({ destination: '10.10.0.0/16', gateway: '10.0.0.1', metric: -1 }))).toBe(
      true,
    );
  });

  it('normalizes addresses and NAT rules', () => {
    expect(value(normalizeAddress({ interface: 'eth0', address: '203.0.113.10' }))).toEqual({
      interface: 'eth0',
      address: '203.0.113.10/32',
      family: 'ipv4',
    });
    expect(value(normalizeAddress({ interface: 'eth0', address: '10.0.0.5/24' })).address).toBe('10.0.0.5/24');
    expect(isValidationError(normalizeAddress({ interface: 'lo', address: '10.0.0.5' }))).toBe(true);
    expect(isValidationError(normalizeAddress({ interface: 'eth0', address: '0.0.0.0' }))).toBe(true);
    expect(value(normalizeMasquerade({ interface: 'eth0', source: '10.0.0.0/16' }))).toEqual({
      interface: 'eth0',
      source: '10.0.0.0/16',
      family: 'ipv4',
    });
    expect(isValidationError(normalizeMasquerade({ interface: 'eth0', source: '10.0.0.1/16' }))).toBe(true);
  });
});
