import '@angular/localize/init';
import type { DomainTld } from '../domain-manager.types';
import {
  domainContactValid,
  domainProblemLabel,
  emptyDomainContact,
  isDomainPhone,
  parseNameservers,
} from '../registered-domains.util';

import {
  domainCheckNames,
  domainOrderConfig,
  domainOrderFromConfig,
  domainOrderNameserversValid,
  domainTldOf,
  emptyDomainOrder,
  isDomainOrderable,
  missingContactFields,
} from './domain-order.util';

const tlds = ['uk', 'com', 'co.uk'].map((tld) => ({ tld, registrars: [] })) as unknown as DomainTld[];

describe('domain order', () => {
  it('looks up a full name, or one name with the endings of the plan', () => {
    expect(domainCheckNames(' https://www.Example.com/path ', tlds)).toEqual(['example.com']);
    expect(domainCheckNames('example', tlds)).toEqual(['example.uk', 'example.com', 'example.co.uk']);
    expect(domainCheckNames('  ', tlds)).toEqual([]);
    expect(domainTldOf('shop.co.uk', tlds)?.tld).toBe('co.uk');
    expect(domainTldOf('shop.dev', tlds)).toBeNull();
  });

  it('registers only free domains and transfers only registered ones', () => {
    expect(isDomainOrderable('register', 'available')).toBe(true);
    expect(isDomainOrderable('register', 'premium')).toBe(false);
    expect(isDomainOrderable('register', 'unknown')).toBe(false);
    expect(isDomainOrderable('transfer', 'available')).toBe(false);
    expect(isDomainOrderable('transfer', 'taken')).toBe(true);
    expect(isDomainOrderable('transfer', 'unsupported')).toBe(false);
  });

  it('sends only what belongs to the kind of order', () => {
    const form = {
      ...emptyDomainOrder(),
      name: ' Example.com ',
      owner: 'c1',
      nameservers: 'ns1.x.example ns2.x.example',
      dnsAccountId: 'd1',
      authCode: ' code ',
    };

    expect(domainOrderConfig(form, true)).toEqual({
      domain: 'example.com',
      domainAction: 'register',
      domainOwnerContactId: 'c1',
      domainDnsAccountId: 'd1',
      domainPrivacy: true,
    });

    const transfer = domainOrderConfig({ ...form, action: 'transfer', nameserverMode: 'external' }, false);

    expect(transfer).toEqual({
      domain: 'example.com',
      domainAction: 'transfer',
      domainOwnerContactId: 'c1',
      domainNameservers: ['ns1.x.example', 'ns2.x.example'],
      domainAuthCode: 'code',
    });
    expect(domainOrderConfig(domainOrderFromConfig(transfer), false)).toEqual(transfer);
  });

  it('needs two to eight valid nameservers when they are given', () => {
    const valid = (nameservers: string) => domainOrderNameserversValid({ nameserverMode: 'external', nameservers });

    expect(domainOrderNameserversValid({ nameserverMode: 'zone', nameservers: '' })).toBe(true);
    expect(valid('ns1.x.example')).toBe(false);
    expect(valid('ns1.x.example, ns2.x.example.')).toBe(true);
    expect(valid('ns1.x.example, <b>')).toBe(false);
    expect(parseNameservers('A.example, a.example.')).toEqual(['a.example']);
  });

  it('checks contacts', () => {
    const contact = {
      ...emptyDomainContact(),
      firstName: 'A',
      lastName: 'B',
      street: 'S 1',
      postalCode: '1',
      city: 'C',
      phone: '0049 (30) 123-456',
      email: 'a@b.example',
    };

    expect(domainContactValid(contact)).toBe(true);
    expect(domainContactValid({ ...contact, type: 'organization' })).toBe(false);
    expect(isDomainPhone('030 123456')).toBe(false);

    const fields = [
      { key: 'vat', required: true },
      { key: 'note', required: false },
    ] as never;

    expect(missingContactFields({ extra: { vat: ' ' } } as never, fields)).toHaveLength(1);
    expect(missingContactFields(undefined, fields)).toEqual([]);
  });

  it('names every problem, also unknown ones', () => {
    expect(domainProblemLabel(null)).toBeNull();
    expect(domainProblemLabel('delayed')).toContain('longer than usual');
    expect(domainProblemLabel('something_new')).toBeTruthy();
  });
});
