import type { RegistrarDomain } from '@forepath/decabill/backend/util-contributor-host';

import type { DomainEntity } from '../entities/domain.entity';

import { renewsItself, required, stateOf } from './domain-state.utils';

describe('state of a domain at the registrar', () => {
  const remote = { name: 'example.org', status: 'active' } as RegistrarDomain;
  const domain = {
    expiresAt: new Date('2028-01-01T00:00:00Z'),
    nameservers: ['ns1.example'],
    autoRenew: true,
    transferLock: true,
    privacy: false,
    dsRecords: [],
    ownerVerificationPending: true,
  } as unknown as DomainEntity;

  it('keeps what the registrar does not report', () => {
    const { nameservers, ...rest } = domain;

    expect(stateOf(domain, { ...remote, nameservers: [] })).toEqual(rest);
    expect(nameservers).toEqual(['ns1.example']);
  });

  it('takes over what it reports', () => {
    expect(stateOf(domain, { ...remote, locked: false, nameservers: ['ns2.example'] })).toMatchObject({
      transferLock: false,
      nameservers: ['ns2.example'],
    });
  });

  it('knows registrars that renew by themselves', () => {
    const access = { api: { renew: jest.fn() }, credentials: {} } as never;

    expect(renewsItself(access, remote)).toBe(false);
    expect(renewsItself(access, { ...remote, renewal: 'automatic' } as RegistrarDomain)).toBe(true);
    expect(renewsItself({ api: {}, credentials: {} } as never, remote)).toBe(true);
  });

  it('refuses what the registrar cannot do', () => {
    const method = jest.fn();

    expect(required(method)).toBe(method);
    expect(() => required(undefined)).toThrow('Not supported by the registrar');
  });
});
