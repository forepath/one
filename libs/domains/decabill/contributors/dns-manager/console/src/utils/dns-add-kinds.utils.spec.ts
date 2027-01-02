import {
  areAccountDomainsAllowed,
  areOperatorDomainsAllowed,
  canAddOwnDomain,
  dnsAddKinds,
} from './dns-add-kinds.utils';

const overview = (patch: object): never =>
  ({ grants: [], offers: [], limits: { allowCustomerZones: false }, dnsAccountMode: 'prohibited', ...patch }) as never;

describe('kinds of domains that can be added', () => {
  it('offers one add flow with the kinds the user may add', () => {
    const everything = overview({ offers: [{ canClaim: true }], limits: { allowCustomerZones: true } });

    expect(dnsAddKinds(everything, false)).toEqual(['subdomain', 'own']);
    expect(dnsAddKinds(overview({ offers: [{ canClaim: false }] }), false)).toEqual([]);
    expect(dnsAddKinds(everything, true)).toEqual(['own', 'grant']);
    expect(dnsAddKinds(null, false)).toEqual([]);
  });

  it('follows the plan for own domains: account mode and the add-on option are independent', () => {
    const own = (allowCustomerZones: boolean, dnsAccountMode: string): boolean[] => {
      const value = overview({ limits: { allowCustomerZones }, dnsAccountMode });

      return [areOperatorDomainsAllowed(value, false), areAccountDomainsAllowed(value, false)];
    };

    expect(canAddOwnDomain(overview({}), false)).toBe(false);
    expect(canAddOwnDomain(overview({ availableDomains: [{ id: 'z', name: 'a.example' }] }), false)).toBe(true);
    expect(own(true, 'required')).toEqual([false, true]);
    expect(own(true, 'optional')).toEqual([true, true]);
  });

  it('never offers admins the accounts of the customer', () => {
    expect(areAccountDomainsAllowed(overview({ dnsAccountMode: 'required' }), true)).toBe(false);
    expect(areOperatorDomainsAllowed(overview({}), true)).toBe(true);
  });
});
