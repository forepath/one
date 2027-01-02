import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { BillingIntervalType } from '../../entities/service-plan.entity';
import { SubscriptionStatus } from '../../entities/subscription.entity';
import type { SubscriptionEntity } from '../../entities/subscription.entity';
import { createEvents } from '../notification-services.testing';

import { SubscriptionsEventsService } from './subscriptions-events.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

describe('SubscriptionsEventsService', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  it('publishes subscription events with serialized dates', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new SubscriptionsEventsService(createEvents(dispatcher));
    const subscription = {
      id: 'sub-1',
      number: 'SUB-001',
      planId: 'plan-1',
      userId: 'user-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    } as SubscriptionEntity;

    publisher.publishSubscription('subscription.created', subscription);

    expect(dispatcher.publish).toHaveBeenCalledWith({
      type: 'subscription.created',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 'sub-1',
        number: 'SUB-001',
        createdAt: '2026-07-01T10:00:00.000Z',
        updatedAt: '2026-07-02T10:00:00.000Z',
      }),
    });
  });

  it('publishes subscription.provisioned and subscription.provision_failed with item metadata', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new SubscriptionsEventsService(createEvents(dispatcher));
    const subscription = {
      id: 'sub-1',
      number: 'SUB-001',
      planId: 'plan-1',
      userId: 'user-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    } as SubscriptionEntity;

    publisher.publishSubscriptionProvisioned({
      subscription,
      itemId: 'item-1',
      hostname: 'host-1',
      service: 'decabill-billing',
      providerReference: 'srv-1',
      osImage: 'ubuntu-26.04',
    });
    publisher.publishSubscriptionProvisionFailed({
      subscription,
      itemId: 'item-1',
      errorMessage: 'provider unavailable',
      providerReference: null,
    });

    expect(dispatcher.publish).toHaveBeenCalledWith({
      type: 'subscription.provisioned',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 'sub-1',
        itemId: 'item-1',
        hostname: 'host-1',
        service: 'decabill-billing',
        providerReference: 'srv-1',
        osImage: 'ubuntu-26.04',
      }),
    });
    expect(dispatcher.publish).toHaveBeenCalledWith({
      type: 'subscription.provision_failed',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 'sub-1',
        itemId: 'item-1',
        errorMessage: 'provider unavailable',
        providerReference: null,
      }),
    });
  });

  it('publishes subscription.provisioned with osImage null when the provider has no image selection', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new SubscriptionsEventsService(createEvents(dispatcher));

    publisher.publishSubscriptionProvisioned({
      subscription: {
        id: 'sub-1',
        userId: 'user-1',
        status: SubscriptionStatus.ACTIVE,
        createdAt: new Date('2026-07-01T10:00:00.000Z'),
        updatedAt: new Date('2026-07-02T10:00:00.000Z'),
      } as SubscriptionEntity,
      itemId: 'item-1',
    });

    expect(dispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'subscription.provisioned',
        data: expect.objectContaining({ itemId: 'item-1', osImage: null, providerReference: null }),
      }),
    );
  });

  it('sanitizes multiline provision failure messages for webhooks', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new SubscriptionsEventsService(createEvents(dispatcher));
    const subscription = {
      id: 'sub-1',
      number: 'SUB-001',
      planId: 'plan-1',
      userId: 'user-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    } as SubscriptionEntity;

    publisher.publishSubscriptionProvisionFailed({
      subscription,
      itemId: 'item-1',
      errorMessage: 'line1\nline2\ttoken',
    });

    expect(dispatcher.publish).toHaveBeenCalledWith({
      type: 'subscription.provision_failed',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        errorMessage: 'line1 line2 token',
      }),
    });
  });

  it('publishes subscription price changed webhook payload', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new SubscriptionsEventsService(createEvents(dispatcher));
    const subscription = {
      id: 'sub-1',
      number: 'SUB-001',
      planId: 'plan-1',
      userId: 'user-1',
      status: SubscriptionStatus.ACTIVE,
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    } as SubscriptionEntity;

    publisher.publishSubscriptionPriceChanged(
      subscription,
      { billInAdvance: true, billingIntervalType: BillingIntervalType.MONTH },
      {
        runDate: '2026-07-25',
        productName: 'Pro VPS',
        oldNet: 10,
        oldTax: 1.9,
        oldTotal: 11.9,
        newNet: 12,
        newTax: 2.28,
        newTotal: 14.28,
      },
    );

    expect(dispatcher.publish).toHaveBeenCalledWith({
      type: 'subscription.price_changed',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 'sub-1',
        number: 'SUB-001',
        runDate: '2026-07-25',
        productName: 'Pro VPS',
        oldTotal: 11.9,
        newTotal: 14.28,
        currency: 'EUR',
      }),
    });

    publisher.publishSubscriptionPriceChanged(
      { ...subscription, currency: 'USD' } as SubscriptionEntity,
      { billInAdvance: true, billingIntervalType: BillingIntervalType.MONTH },
      {
        runDate: '2026-07-25',
        productName: 'Pro VPS',
        oldNet: 11,
        oldTax: 0,
        oldTotal: 11,
        newNet: 12,
        newTax: 0,
        newTotal: 12,
      },
    );

    expect(dispatcher.publish).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ currency: 'USD', newTotal: 12 }) }),
    );
  });

  it('marks the currency of add-on prices on subscription.created', () => {
    const dispatcher = { publish: jest.fn() };
    const publisher = new SubscriptionsEventsService(createEvents(dispatcher));

    publisher.publishSubscription(
      'subscription.created',
      {
        id: 'sub-1',
        planId: 'plan-1',
        userId: 'user-1',
        status: SubscriptionStatus.ACTIVE,
        currency: 'USD',
        createdAt: new Date('2026-07-01T10:00:00.000Z'),
        updatedAt: new Date('2026-07-01T10:00:00.000Z'),
      } as SubscriptionEntity,
      undefined,
      { addons: [{ id: 'a1', key: 'backup', name: 'Backup', periodPrice: 5.5 }] },
    );

    expect(dispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ addonsCurrency: 'USD' }) }),
    );
  });

  describe('catalog, promotion, draft and master data events (allowlist payloads)', () => {
    let dispatcher: { publish: jest.Mock };
    let publisher: SubscriptionsEventsService;
    const last = () => {
      const calls = (dispatcher.publish as jest.Mock).mock.calls;

      return calls[calls.length - 1][0];
    };

    beforeEach(() => {
      dispatcher = { publish: jest.fn() };
      publisher = new SubscriptionsEventsService(createEvents(dispatcher));
    });

    it('publishes backorders without config snapshots or provider errors', () => {
      publisher.publishBackorder(
        'backorder.fulfilled',
        {
          id: 'bo-1',
          userId: 'user-1',
          serviceTypeId: 'st-1',
          planId: 'plan-1',
          status: 'fulfilled',
          requestedConfigSnapshot: { rootPassword: 'secret' },
          providerErrors: { message: 'quota' },
          failureReason: 'quota',
        } as never,
        { subscriptionId: 'sub-1' },
      );

      expect(last()).toEqual(
        expect.objectContaining({
          type: 'backorder.fulfilled',
          clientId: 'user-1',
          data: {
            backorderId: 'bo-1',
            userId: 'user-1',
            serviceTypeId: 'st-1',
            planId: 'plan-1',
            status: 'fulfilled',
            subscriptionId: 'sub-1',
          },
        }),
      );
    });
  });
});
