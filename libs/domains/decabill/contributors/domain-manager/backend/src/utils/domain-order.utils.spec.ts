import type { DomainEntity } from '../entities/domain.entity';
import type { DomainTldOffer } from '../types/domain-services.types';

import { actionOf, contactIdOf, isContinuation, isTrue, supportsAction, textOf } from './domain-order.utils';

const UUID = '11111111-1111-4111-8111-111111111111';

describe('configuration of a domain order', () => {
  it('reads texts, actions and switches', () => {
    expect(textOf({ domain: ' a.com ' }, 'domain')).toBe('a.com');
    expect(textOf({ domain: 5 }, 'domain')).toBe('');
    expect(actionOf({ domainAction: 'transfer' })).toBe('transfer');
    expect(actionOf({ domainAction: 'delete' })).toBe('register');
    expect([true, 'true', 'yes', undefined].map(isTrue)).toEqual([true, true, false, false]);
  });

  it('accepts only ids of contacts', () => {
    expect(contactIdOf({ owner: UUID }, 'owner')).toBe(UUID);
    expect(contactIdOf({}, 'owner')).toBeNull();
    expect(() => contactIdOf({ owner: 'x' }, 'owner')).toThrow('owner must be a UUID');
  });

  it('connects at every registrar and asks for the rest', () => {
    const offer = { capabilities: { register: true, transferIn: false } } as DomainTldOffer;

    expect((['connect', 'register', 'transfer'] as const).map((action) => supportsAction(offer, action))).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('continues only an own domain in the same account whose contract ended', () => {
    const domain = {
      userId: 'u1',
      providerId: 'opensrs',
      customerCloudAccountId: null,
      contractEndedAt: new Date(),
    } as DomainEntity;
    const order = { userId: 'u1', provider: 'opensrs', customerCloudAccountId: null };

    expect(isContinuation(domain, order)).toBe(true);
    expect(isContinuation({ ...domain, contractEndedAt: null }, order)).toBe(false);
    expect(isContinuation(domain, { ...order, userId: 'u2' })).toBe(false);
    expect(isContinuation(domain, { ...order, provider: 'other' })).toBe(false);
    expect(isContinuation(domain, { ...order, customerCloudAccountId: 'a1' })).toBe(false);
  });
});
