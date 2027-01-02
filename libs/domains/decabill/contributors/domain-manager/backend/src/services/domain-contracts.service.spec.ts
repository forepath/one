import { SubscriptionStatus } from '@forepath/decabill/backend/util-contributor-host';

import type { DomainEntity } from '../entities/domain.entity';

import { DomainContractsService } from './domain-contracts.service';

describe('DomainContractsService', () => {
  const subscriptions = { findById: jest.fn() };
  const items = { findByIdWithRelations: jest.fn() };
  const service = new DomainContractsService(subscriptions as never, items as never);
  const domain = { subscriptionId: 's1', subscriptionItemId: 'i1', contractEndedAt: null } as DomainEntity;

  beforeEach(() => items.findByIdWithRelations.mockResolvedValue({ suspendedAt: null }));

  it.each([
    [SubscriptionStatus.ACTIVE, true, false],
    [SubscriptionStatus.PENDING_CONFIRMATION, false, true],
    [SubscriptionStatus.PENDING_WITHDRAWAL, false, false],
    [SubscriptionStatus.PENDING_INSTANT_CANCEL, false, false],
    [SubscriptionStatus.CANCELED, false, false],
  ])('a subscription that is %s', async (status, running, unconfirmed) => {
    subscriptions.findById.mockResolvedValue({ status });

    await expect(service.contractOf(domain)).resolves.toMatchObject({ running, unconfirmed, endsAt: null });
  });

  it('knows suspended services and contracts that are over', async () => {
    const endsAt = new Date();

    subscriptions.findById.mockResolvedValue({ status: SubscriptionStatus.ACTIVE, cancelEffectiveAt: endsAt });
    items.findByIdWithRelations.mockResolvedValue({ suspendedAt: new Date() });
    const over = { ...domain, contractEndedAt: new Date() };

    await expect(service.contractOf(over)).resolves.toEqual({
      running: false,
      endsAt,
      suspended: true,
      unconfirmed: false,
    });
  });
});
