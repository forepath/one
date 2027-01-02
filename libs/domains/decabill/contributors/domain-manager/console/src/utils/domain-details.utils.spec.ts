import { CONTACT, DOMAIN } from '../testing/domain-manager.testing';
import type { RegisteredDomain } from '../types/domain-manager.types';

import {
  canUseDomainZone,
  domainProblemText,
  domainRenewalText,
  domainServiceLink,
  domainZoneLink,
  isDomainInProgress,
  listDomainContacts,
  listDomainDetails,
  listDomainDnsDetails,
  usesDomainZone,
} from './domain-details.utils';

describe('domain details', () => {
  const kept: RegisteredDomain = { ...DOMAIN, zone: { ...DOMAIN.zone, state: 'kept' } };
  const textOf = (items: Array<{ key?: string; value?: unknown }>, key: string): unknown =>
    items.find((item) => item.key === key)?.value;

  it('name the domain first, and its technical name if that differs', () => {
    expect(listDomainDetails(DOMAIN, false)[0]).toMatchObject({ value: 'example.com', hint: null });
    expect(
      listDomainDetails({ ...DOMAIN, name: 'xn--mller-kva.example', displayName: 'müller.example' }, false)[0],
    ).toMatchObject({ value: 'müller.example', hint: 'xn--mller-kva.example' });
  });

  it('name the customer only to staff', () => {
    const domain = { ...DOMAIN, ownerEmail: 'ada@example.com' };

    expect(textOf(listDomainDetails(domain, true), 'customer')).toBe('ada@example.com');
    expect(textOf(listDomainDetails(domain, false), 'customer')).toBeUndefined();
  });

  it('say when a domain is renewed, or that it is not', () => {
    expect(domainRenewalText(DOMAIN)).toBe('Dec 16, 2027');
    expect(domainRenewalText({ ...DOMAIN, renewsAt: null })).toBe('Not renewed');
    expect(domainRenewalText({ ...DOMAIN, renewsAt: null, expiresAt: null })).toBe('-');
  });

  it('tell the zone here from other nameservers', () => {
    expect([usesDomainZone(DOMAIN), canUseDomainZone(DOMAIN)]).toEqual([true, false]);
    expect([usesDomainZone(kept), canUseDomainZone(kept)]).toEqual([false, true]);
    expect(textOf(listDomainDnsDetails(kept), 'mode')).toBe('Other nameservers');
    expect(textOf(listDomainDnsDetails({ ...DOMAIN, nameservers: [] }), 'nameservers')).toBe('-');
  });

  it('lead to the zone and the service in the area of the person', () => {
    expect(domainZoneLink(DOMAIN, false)).toEqual(['/addons', 'domains', 'z1']);
    expect(domainZoneLink(DOMAIN, true)).toEqual(['/administration', 'dns-zones', 'z1']);
    expect(domainZoneLink({ ...DOMAIN, zone: { ...DOMAIN.zone, id: null } }, false)).toBeNull();
    expect(domainServiceLink(DOMAIN, false).join('/')).toBe('/subscriptions/s1/services/i1');
    expect(domainServiceLink(DOMAIN, true).join('/')).toBe('/administration/subscriptions/s1/services/i1');
  });

  it('name the nameservers a transfer waits for', () => {
    expect(domainProblemText(DOMAIN)).toBeNull();
    expect(domainProblemText({ ...DOMAIN, errorCode: 'nameservers_required' })).toContain(
      '(ns1.x.example, ns2.x.example)',
    );
  });

  it('use the owner for contacts that are not set', () => {
    const texts = (contacts: RegisteredDomain['contacts']): unknown[] =>
      listDomainContacts({ ...DOMAIN, contacts }, [CONTACT]).map(({ value }) => value);

    expect(texts({ owner: 'c1', admin: null, tech: 'c1', billing: null })).toEqual([
      'Ada Example',
      'Same as owner',
      'Ada Example',
      'Same as owner',
    ]);
    expect(texts({ owner: null, admin: null, tech: null, billing: null })).toEqual(['-', '-', '-', '-']);
  });

  it('know which domains still wait for something', () => {
    expect(isDomainInProgress(DOMAIN)).toBe(false);
    expect(isDomainInProgress({ ...DOMAIN, status: 'pending' })).toBe(true);
    expect(isDomainInProgress({ ...DOMAIN, zone: { ...DOMAIN.zone, state: 'pending' } })).toBe(true);
  });
});
