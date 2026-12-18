import { runWithTenantId } from '@forepath/shared/backend';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import { SubscriptionStatus } from '../entities/subscription.entity';

import { SubscriptionReferencesService } from './subscription-references.service';

describe('SubscriptionReferencesService', () => {
  const subscription = {
    id: 'sub-1',
    userId: 'user-1',
    planId: 'plan-1',
    status: SubscriptionStatus.ACTIVE,
    customerOrderReference: 'PO-2025',
    customerOrderDate: '2025-01-02',
  };
  let subscriptionsRepository: { findById: jest.Mock; update: jest.Mock };
  let plans: { findById: jest.Mock };
  let publisher: { publishSubscription: jest.Mock };
  let search: { scheduleUpsert: jest.Mock };
  let auditLog: { log: jest.Mock };
  let customerReferences: { registerSnapshot: jest.Mock };
  let service: SubscriptionReferencesService;

  beforeEach(() => {
    subscriptionsRepository = {
      findById: jest.fn().mockResolvedValue(subscription),
      update: jest.fn(async (_id, patch) => ({ ...subscription, ...patch })),
    };
    plans = { findById: jest.fn().mockResolvedValue({ id: 'plan-1', name: 'Plan' }) };
    publisher = { publishSubscription: jest.fn() };
    search = { scheduleUpsert: jest.fn() };
    auditLog = { log: jest.fn() };
    customerReferences = { registerSnapshot: jest.fn() };
    service = new SubscriptionReferencesService(
      subscriptionsRepository as never,
      plans as never,
      publisher as never,
      search as never,
      auditLog as never,
      customerReferences as never,
    );
  });

  const run = <T>(fn: () => Promise<T>) => runWithTenantId('default', fn);

  it('replaces the references for future invoices and records the change', async () => {
    const updated = await run(() =>
      service.update(
        'sub-1',
        { orderReference: 'PO-2026', orderDate: '2026-01-05' },
        { userId: 'user-1', isAdmin: false },
        'user-1',
      ),
    );

    expect(subscriptionsRepository.update).toHaveBeenCalledWith('sub-1', {
      customerOrderReference: 'PO-2026',
      customerOrderDate: '2026-01-05',
      customerContractReference: null,
      customerProjectReference: null,
      buyerReference: null,
    });
    expect(updated.customerOrderReference).toBe('PO-2026');
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'subscription.references_update',
        context: expect.objectContaining({
          from: expect.objectContaining({ orderReference: 'PO-2025' }),
          to: expect.objectContaining({ orderReference: 'PO-2026' }),
          byAdmin: false,
        }),
      }),
    );
    expect(customerReferences.registerSnapshot).toHaveBeenCalled();
    expect(publisher.publishSubscription).toHaveBeenCalledWith(
      'subscription.updated',
      expect.any(Object),
      expect.any(Object),
    );
    expect(search.scheduleUpsert).toHaveBeenCalledWith('subscriptions', expect.any(Object));
  });

  it('clears the references with an empty payload', async () => {
    await run(() => service.update('sub-1', {}, { userId: 'admin-1', isAdmin: true }));

    expect(subscriptionsRepository.update).toHaveBeenCalledWith(
      'sub-1',
      expect.objectContaining({ customerOrderReference: null, customerOrderDate: null }),
    );
  });

  it("hides other customers' subscriptions", async () => {
    await expect(
      run(() => service.update('sub-1', {}, { userId: 'user-2', isAdmin: false }, 'user-2')),
    ).rejects.toBeInstanceOf(NotFoundException);

    subscriptionsRepository.findById.mockResolvedValue(null);
    await expect(run(() => service.update('sub-x', {}, { isAdmin: true }))).rejects.toBeInstanceOf(NotFoundException);
    expect(subscriptionsRepository.update).not.toHaveBeenCalled();
  });

  it('refuses changes to canceled subscriptions', async () => {
    subscriptionsRepository.findById.mockResolvedValue({ ...subscription, status: SubscriptionStatus.CANCELED });

    await expect(run(() => service.update('sub-1', {}, { isAdmin: true }))).rejects.toBeInstanceOf(BadRequestException);
  });
});
