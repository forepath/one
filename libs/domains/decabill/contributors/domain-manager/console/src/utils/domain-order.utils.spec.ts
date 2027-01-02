import { CONTACT, TLD } from '../testing/domain-manager.testing';
import type { DomainTld } from '../types/domain-manager.types';

import {
  areOrderNameserversValid,
  createDomainOrder,
  domainOrderConfig,
  domainOrderFromConfig,
  findDomainTld,
  isDomainOrderable,
  listDomainCheckNames,
  listDomainOrderActions,
  listDomainOrderSummary,
  listMissingContactFields,
} from './domain-order.utils';

const tlds = ['uk', 'com', 'co.uk'].map((tld) => ({ tld, registrars: [] })) as unknown as DomainTld[];

describe('domain order', () => {
  it('looks up a full name, or one name with the endings of the plan', () => {
    expect(listDomainCheckNames(' https://www.Example.com/path ', tlds)).toEqual(['example.com']);
    expect(listDomainCheckNames('example', tlds)).toEqual(['example.uk', 'example.com', 'example.co.uk']);
    expect(listDomainCheckNames('  ', tlds)).toEqual([]);
    expect(findDomainTld('shop.co.uk', tlds)?.tld).toBe('co.uk');
    expect(findDomainTld('shop.dev', tlds)).toBeNull();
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
      ...createDomainOrder(),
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
    const valid = (nameservers: string) => areOrderNameserversValid({ nameserverMode: 'external', nameservers });

    expect(areOrderNameserversValid({ nameserverMode: 'zone', nameservers: '' })).toBe(true);
    expect(valid('ns1.x.example')).toBe(false);
    expect(valid('ns1.x.example, ns2.x.example.')).toBe(true);
    expect(valid('ns1.x.example, <b>')).toBe(false);
  });

  it('names the details of the owner that the ending asks for', () => {
    const fields = [
      { key: 'vat', label: 'VAT id', required: true },
      { key: 'note', label: 'Note', required: false },
    ];

    expect(listMissingContactFields({ ...CONTACT, extra: { vat: ' ' } }, fields)).toHaveLength(1);
    expect(listMissingContactFields(undefined, fields)).toEqual([]);
  });

  it('only connects domains from an own account', () => {
    expect(listDomainOrderActions([TLD], false)).toEqual(['register', 'transfer']);
    expect(listDomainOrderActions([TLD], true)).toEqual(['register', 'transfer', 'connect']);
    expect(listDomainOrderActions([], false)).toEqual([]);
  });

  it('sums up what is ordered', () => {
    const form = { ...createDomainOrder(), name: 'a.com', owner: 'c1' };
    const accounts = [{ id: 'a1', name: 'Mine', providerId: 'opensrs' }];
    const texts = (...args: Parameters<typeof listDomainOrderSummary>): string[] =>
      listDomainOrderSummary(...args).map(({ value }) => value);

    expect(texts(form, [], [CONTACT])).toEqual(['a.com', 'Register a new domain', 'Demo', 'Manage DNS here']);
    expect(texts(form, accounts, [])).toEqual(['a.com', 'Register a new domain', 'Our registrar', 'Manage DNS here']);
    expect(
      texts(
        { ...form, action: 'connect', accountId: 'a1', nameserverMode: 'external', nameservers: 'ns1.x ns2.x' },
        accounts,
        [CONTACT],
      ),
    ).toEqual(['a.com', 'Connect a domain from your account', 'Mine', 'ns1.x, ns2.x']);
  });
});
