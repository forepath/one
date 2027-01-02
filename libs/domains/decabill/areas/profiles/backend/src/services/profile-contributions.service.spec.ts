import type { ProfileContribution } from '@decabill/profiles-api';
import { BadRequestException } from '@nestjs/common';

import { ProfileContributionsService } from './profile-contributions.service';

describe('ProfileContributionsService', () => {
  const serviceWith = (
    application: ProfileContribution[],
    registered: ProfileContribution[] = [],
  ): ProfileContributionsService =>
    new ProfileContributionsService({ listContributions: () => application }, {
      contributions: () => registered.map((value) => ({ value })),
    } as never);

  it('puts the counts of all areas together', async () => {
    const countForSupplier = jest.fn().mockResolvedValue({ contracts: 1 });
    const service = serviceWith(
      [{ countForCustomer: async () => ({ totalInvoices: 2 }), countForSupplier }, {}],
      [{ countForCustomer: async () => ({ projects: 1 }), countForEmployee: async () => ({}) }],
    );

    await expect(service.countForCustomer({ userId: 'u1', profileId: 'p1' })).resolves.toEqual({
      totalInvoices: 2,
      projects: 1,
    });
    await expect(service.countForSupplier('s1')).resolves.toEqual({ contracts: 1 });
    await expect(service.countForEmployee({ userId: 'u1', profileId: 'e1' })).resolves.toEqual({});
    expect(countForSupplier).toHaveBeenCalledWith('s1');
  });

  it('collects the factors of the trust score', async () => {
    const factor = (id: string) => ({ id, label: id, description: id, points: 1, source: 'x' });
    const service = serviceWith(
      [{ listTrustFactors: async () => [factor('a')] }, {}],
      [{ listTrustFactors: async () => [factor('b')] }],
    );

    await expect(service.listTrustFactors({ kind: 'supplier', profileId: 's1', userId: null })).resolves.toEqual([
      factor('a'),
      factor('b'),
    ]);
  });

  it('adds up what is open, in a fixed order and in the transaction of the caller', async () => {
    const listCurrencyBlockers = jest.fn().mockResolvedValue([
      { reason: 'offers', count: 1 },
      { reason: 'invoices', count: 0 },
    ]);
    const service = serviceWith(
      [{ listCurrencyBlockers }],
      [
        {
          listCurrencyBlockers: async () => [
            { reason: 'subscriptions', count: 2 },
            { reason: 'offers', count: 1 },
          ],
        },
      ],
    );
    const manager = {} as never;

    await expect(service.listCurrencyBlockers('u1', manager)).resolves.toEqual([
      { reason: 'subscriptions', count: 2 },
      { reason: 'offers', count: 2 },
    ]);
    expect(listCurrencyBlockers).toHaveBeenCalledWith('u1', manager);
  });

  it('refuses a deletion with the first reason', async () => {
    const subject = { kind: 'customer', profileId: 'p1', userId: 'u1' } as const;
    const later = jest.fn();

    await expect(serviceWith([{ findDeletionBlocker: async () => null }, {}]).assertDeletable(subject)).resolves.toBe(
      undefined,
    );
    await expect(
      serviceWith([
        { findDeletionBlocker: async () => 'has invoices' },
        { findDeletionBlocker: later },
      ]).assertDeletable(subject),
    ).rejects.toThrow(new BadRequestException('has invoices'));
    expect(later).not.toHaveBeenCalled();
  });

  it('asks which references are used, if there are any', async () => {
    const listUsedReferences = jest.fn().mockResolvedValue([{ kind: 'order', value: 'PO-1' }]);
    const service = serviceWith([{ listUsedReferences }, {}]);

    await expect(service.listUsedReferences('u1', [])).resolves.toEqual([]);
    expect(listUsedReferences).not.toHaveBeenCalled();
    await expect(service.listUsedReferences('u1', [{ kind: 'order', value: 'po-1' }])).resolves.toEqual([
      { kind: 'order', value: 'PO-1' },
    ]);
  });

  it('takes the recorded time from the one area that has it', async () => {
    const filter = { limit: 10, offset: 0 };
    const listTimeEntries = jest.fn().mockResolvedValue({ items: [], total: 4 });

    await expect(serviceWith([{}]).listTimeEntries('u1', filter)).resolves.toEqual({ items: [], total: 0 });
    await expect(serviceWith([{}, { listTimeEntries }]).listTimeEntries('u1', filter)).resolves.toEqual({
      items: [],
      total: 4,
    });
    expect(listTimeEntries).toHaveBeenCalledWith('u1', filter);
  });
});
