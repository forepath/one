import { NotificationDispatcherService } from '@forepath/shared/backend/feature-notifications';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { InvoiceStatus } from '../constants/invoice-status.constants';
import type { InvoiceEntity } from '../entities/invoice.entity';
import { BillingIntervalType } from '../entities/service-plan.entity';
import { SubscriptionStatus } from '../entities/subscription.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';

import { BillingNotificationPublisher, letterEventTypeForStatus } from './billing-notification.publisher';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

describe('BillingNotificationPublisher', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  it('publishes invoice events with tenant scope and client id', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);
    const invoice = {
      id: 'inv-1',
      userId: 'user-1',
      status: InvoiceStatus.DRAFT,
      currency: 'EUR',
      totalGross: 100,
      balanceDue: 100,
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
    } as InvoiceEntity;

    publisher.publishInvoice('invoice.created', invoice);

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'invoice.created',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 'inv-1',
        userId: 'user-1',
        status: InvoiceStatus.DRAFT,
      }),
    });
  });

  it('publishes invoice.paid with paidAt', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);

    publisher.publishInvoice('invoice.paid', {
      id: 'inv-1',
      userId: 'user-1',
      status: InvoiceStatus.PAID,
      currency: 'EUR',
      totalGross: 100,
      balanceDue: 0,
      paidAt: new Date('2026-07-03T10:00:00.000Z'),
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
    } as InvoiceEntity);

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'invoice.paid',
        clientId: 'user-1',
        data: expect.objectContaining({ id: 'inv-1', status: InvoiceStatus.PAID, paidAt: '2026-07-03T10:00:00.000Z' }),
      }),
    );
  });

  it('publishes customer profile lifecycle events with identifiers only', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);

    publisher.publishCustomerProfile('customer_profile.updated', {
      id: 'profile-1',
      userId: 'user-1',
      customerNumber: 'C-1001',
      email: 'jane@example.com',
      addressLine1: 'Main Street 1',
    } as never);

    const call = (dispatcher.publishFireAndForget as jest.Mock).mock.calls[0][0];

    expect(call).toEqual(
      expect.objectContaining({
        type: 'customer_profile.updated',
        clientId: 'user-1',
        data: { profileId: 'profile-1', userId: 'user-1', customerNumber: 'C-1001', language: null },
      }),
    );
    expect(JSON.stringify(call)).not.toContain('jane@example.com');
    expect(JSON.stringify(call)).not.toContain('Main Street');
  });

  it('publishes subscription events with serialized dates', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);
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

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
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
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);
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

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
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
    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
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
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);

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

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'subscription.provisioned',
        data: expect.objectContaining({ itemId: 'item-1', osImage: null, providerReference: null }),
      }),
    );
  });

  it('publishes service_plan.allowed_os_images_changed with catalog ids only', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);

    publisher.publishServicePlanAllowedOsImagesChanged({
      servicePlanId: 'plan-1',
      servicePlanName: 'Pro',
      tenantId: 'tenant-a',
      serviceTypeId: 'st-1',
      previousAllowCustomerOsImageSelection: false,
      previousAllowedOsImages: [],
      nextAllowCustomerOsImageSelection: true,
      nextAllowedOsImages: ['ubuntu-26.04', 'debian-12'],
      // Extra keys from callers must not leak into the webhook payload.
      providerConfigDefaults: { secret: 'x' },
    } as never);

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'service_plan.allowed_os_images_changed',
      scopeKey: 'tenant-a',
      clientId: undefined,
      data: {
        servicePlanId: 'plan-1',
        servicePlanName: 'Pro',
        tenantId: 'tenant-a',
        serviceTypeId: 'st-1',
        previousAllowCustomerOsImageSelection: false,
        previousAllowedOsImages: [],
        nextAllowCustomerOsImageSelection: true,
        nextAllowedOsImages: ['ubuntu-26.04', 'debian-12'],
      },
    });
  });

  it('sanitizes multiline provision failure messages for webhooks', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);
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

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'subscription.provision_failed',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        errorMessage: 'line1 line2 token',
      }),
    });
  });

  it('publishes project, milestone, time entry, and ticket events with tenant scope', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);

    publisher.publishProject('project.created', {
      id: 'p1',
      userId: 'user-1',
      name: 'Website redesign',
      description: null,
      status: 'active',
      hourlyRateNet: 120,
      targetHours: 40,
      currency: 'EUR',
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    } as never);

    publisher.publishMilestone('milestone.created', 'user-1', {
      id: 'm1',
      projectId: 'p1',
      name: 'Phase 1',
      description: null,
      targetDate: new Date('2026-08-01T00:00:00.000Z'),
      sortOrder: 0,
      lockedAt: null,
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    } as never);

    publisher.publishTimeEntry('time_entry.created', 'user-1', {
      id: 'e1',
      projectId: 'p1',
      ticketId: 't1',
      recordedByUserId: 'admin-1',
      durationMinutes: 60,
      description: 'Implementation',
      startedAt: new Date('2026-07-03T08:00:00.000Z'),
      endedAt: new Date('2026-07-03T09:00:00.000Z'),
      invoiceId: null,
      billedAt: null,
      createdAt: new Date('2026-07-03T09:00:00.000Z'),
    } as never);

    publisher.publishTicket('ticket.created', 'user-1', {
      id: 't1',
      projectId: 'p1',
      parentId: null,
      milestoneId: 'm1',
      title: 'Homepage',
      status: 'todo',
      priority: 'medium',
      locked: false,
      createdByUserId: 'admin-1',
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
      updatedAt: new Date('2026-07-02T10:00:00.000Z'),
    } as never);

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'project.created',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 'p1',
        name: 'Website redesign',
      }),
    });
    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'milestone.created',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 'm1',
        projectId: 'p1',
      }),
    });
    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'time_entry.created',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 'e1',
        durationMinutes: 60,
      }),
    });
    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'ticket.created',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 't1',
        title: 'Homepage',
      }),
    });
  });

  it('publishes ticket comment events without user email', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);

    publisher.publishTicketComment('user-1', 'project-1', {
      id: 'comment-1',
      ticketId: 'ticket-1',
      userId: 'admin-1',
      userEmail: 'admin@example.com',
      authorIsStaff: true,
      body: 'Looks good',
      createdAt: new Date('2026-07-01T11:00:00.000Z'),
    });

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'ticket.comment.created',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: {
        id: 'comment-1',
        ticketId: 'ticket-1',
        projectId: 'project-1',
        userId: 'admin-1',
        body: 'Looks good',
        createdAt: '2026-07-01T11:00:00.000Z',
      },
    });
  });

  it('publishes DATEV export events without client id', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);

    publisher.publishDatevExport('datev_export.completed', {
      id: 'exp-1',
      scope: 'tenant',
      tenantId: 'default',
      periodYear: 2026,
      periodMonth: 6,
      status: 'completed',
      fileName: 'datev-export-2026-06.zip',
      bookingCount: 12,
      invoiceCount: 4,
      debtorCount: 3,
      includedTenantIds: ['default'],
      triggeredBy: 'scheduler',
      startedAt: new Date('2026-07-01T08:00:00.000Z'),
      completedAt: new Date('2026-07-01T08:05:00.000Z'),
      createdAt: new Date('2026-07-01T08:00:00.000Z'),
      updatedAt: new Date('2026-07-01T08:05:00.000Z'),
    } as never);

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'datev_export.completed',
      scopeKey: 'tenant-a',
      clientId: undefined,
      data: expect.objectContaining({
        id: 'exp-1',
        periodYear: 2026,
        periodMonth: 6,
        bookingCount: 12,
        fileName: 'datev-export-2026-06.zip',
      }),
    });
  });

  it('publishes debtor range exhausted without client id', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);

    publisher.publishDebtorRangeExhausted({
      tenantId: 'default',
      nextCandidate: 70000,
      rangeStart: 10000,
      rangeEnd: 69999,
      allocationScope: '__shared__',
    });

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'datev.debtor_range_exhausted',
      scopeKey: 'tenant-a',
      clientId: undefined,
      data: {
        tenantId: 'default',
        nextCandidate: 70000,
        rangeStart: 10000,
        rangeEnd: 69999,
        allocationScope: '__shared__',
      },
    });
  });

  it('publishes identity user lifecycle events with tenant scope', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);
    const payload = {
      id: 'user-1',
      email: 'user@example.com',
      role: 'user',
    };

    publisher.publishUserCreated(payload);
    publisher.publishUserUpdated(payload);
    publisher.publishUserDeleted(payload);

    expect(dispatcher.publishFireAndForget).toHaveBeenNthCalledWith(1, {
      type: 'user.created',
      scopeKey: 'tenant-a',
      clientId: undefined,
      data: payload,
    });
    expect(dispatcher.publishFireAndForget).toHaveBeenNthCalledWith(2, {
      type: 'user.updated',
      scopeKey: 'tenant-a',
      clientId: undefined,
      data: payload,
    });
    expect(dispatcher.publishFireAndForget).toHaveBeenNthCalledWith(3, {
      type: 'user.deleted',
      scopeKey: 'tenant-a',
      clientId: undefined,
      data: payload,
    });
  });

  it('publishes service plan price recalculated webhook payload', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);

    publisher.publishServicePlanPriceRecalculated(
      { id: 'plan-1', name: 'Pro VPS' },
      {
        runDate: '2026-07-25',
        oldPeriodPriceNet: 10,
        newPeriodPriceNet: 12,
        subscriptionsAffected: 3,
      },
    );

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
      type: 'service_plan.price_recalculated',
      scopeKey: 'tenant-a',
      clientId: undefined,
      data: {
        servicePlanId: 'plan-1',
        servicePlanName: 'Pro VPS',
        runDate: '2026-07-25',
        oldPeriodPriceNet: 10,
        newPeriodPriceNet: 12,
        subscriptionsAffected: 3,
      },
    });
  });

  it('publishes subscription price changed webhook payload', () => {
    const dispatcher = {
      publishFireAndForget: jest.fn(),
    } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);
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

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith({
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

    expect(dispatcher.publishFireAndForget).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ currency: 'USD', newTotal: 12 }) }),
    );
  });

  it('marks the currency of add-on prices on subscription.created', () => {
    const dispatcher = { publishFireAndForget: jest.fn() } as unknown as NotificationDispatcherService;
    const publisher = new BillingNotificationPublisher(dispatcher);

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

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ addonsCurrency: 'USD' }) }),
    );
  });

  describe('documents, letters, spool jobs and accounting', () => {
    const setup = () => {
      const dispatcher = { publishFireAndForget: jest.fn() } as unknown as NotificationDispatcherService;
      const publisher = new BillingNotificationPublisher(dispatcher);
      const calls = () => (dispatcher.publishFireAndForget as jest.Mock).mock.calls;
      const last = () =>
        calls()[calls().length - 1]?.[0] as {
          type: string;
          scopeKey: string;
          clientId?: string;
          data: Record<string, unknown>;
        };

      return { publisher, last };
    };

    it('adds the settlement origin to invoice and supplier invoice events', () => {
      const { publisher, last } = setup();

      publisher.publishInvoice(
        'invoice.unpaid',
        {
          id: 'inv-1',
          userId: 'user-1',
          status: InvoiceStatus.ISSUED,
          currency: 'EUR',
          totalGross: 10,
          balanceDue: 10,
          createdAt: new Date('2026-07-01T10:00:00.000Z'),
        } as InvoiceEntity,
        { source: 'bank_match', bankTransactionId: 'bt-1' },
      );
      expect(last().data).toEqual(
        expect.objectContaining({ source: 'bank_match', bankTransactionId: 'bt-1', matchMode: null }),
      );

      publisher.publishSupplierInvoicePaid({ invoiceId: 'si-1', supplierId: 'sup-1' });
      expect(last().data).toEqual({ invoiceId: 'si-1', supplierId: 'sup-1' });

      publisher.publishSupplierInvoicePaid(
        { invoiceId: 'si-1', supplierId: 'sup-1' },
        { source: 'bank_match', bankTransactionId: 'bt-1', matchMode: 'manual' },
      );
      expect(last().data).toEqual({
        invoiceId: 'si-1',
        supplierId: 'sup-1',
        source: 'bank_match',
        bankTransactionId: 'bt-1',
        matchMode: 'manual',
      });
    });

    it('publishes send events with identifiers and channel only', () => {
      const { publisher, last } = setup();
      const context = { channel: 'letter' as const, sentAt: new Date('2026-12-01T09:00:00.000Z'), spoolJobId: 'job-1' };

      publisher.publishInvoiceSent({ id: 'inv-1', userId: 'user-1', invoiceNumber: 'INV-1' }, 'credit_note', context);
      expect(last()).toEqual(
        expect.objectContaining({
          type: 'invoice.sent',
          clientId: 'user-1',
          data: {
            invoiceId: 'inv-1',
            invoiceNumber: 'INV-1',
            userId: 'user-1',
            documentKind: 'credit_note',
            channel: 'letter',
            sentAt: '2026-12-01T09:00:00.000Z',
            spoolJobId: 'job-1',
            supplementary: false,
          },
        }),
      );

      publisher.publishOfferSent(
        { id: 'off-1', userId: 'user-1', offerNumber: 'OFF-1' },
        { channel: 'manual', sentAt: '2026-12-01' },
      );
      expect(Object.keys(last().data).sort()).toEqual(
        ['channel', 'offerId', 'offerNumber', 'sentAt', 'spoolJobId', 'supplementary', 'userId'].sort(),
      );

      publisher.publishDunningNoticeSent(
        { id: 'n-1', number: 'DN-1', invoiceId: 'inv-1', level: 2, userId: 'user-1' },
        { channel: 'email', sentAt: '2026-12-01T00:00:00.000Z' },
      );
      expect(last().data).toEqual(expect.objectContaining({ noticeId: 'n-1', noticeNumber: 'DN-1', level: 2 }));

      publisher.publishOfferDeleted({ id: 'off-1', offerNumber: null, userId: 'user-1' });
      expect(last()).toEqual(
        expect.objectContaining({
          type: 'offer.deleted',
          clientId: 'user-1',
          data: { offerId: 'off-1', offerNumber: null },
        }),
      );
    });

    it('publishes letter events in the letter tenant without address or reason', () => {
      const actual = jest.requireActual('@forepath/shared/backend/util-http-context');
      const { publisher, last } = setup();

      getTenantIdOrDefaultMock.mockImplementation(actual.getTenantIdOrDefault);

      publisher.publishLetter(
        'letter.undeliverable',
        {
          id: 'letter-1',
          tenantId: 'tenant-b',
          userId: 'user-1',
          provider: 'pingen',
          externalId: 'ext-1',
          status: 'undeliverable',
          documentType: 'invoice',
          documentId: 'inv-1',
          documentNumber: 'INV-1',
          supplementary: false,
          pageCount: 2,
          country: 'DE',
          statusReason: 'Moved away',
        } as never,
        { previousStatus: 'sent' },
      );

      expect(last().scopeKey).toBe('tenant-b');
      expect(Object.keys(last().data).sort()).toEqual(
        [
          'tenantId',
          'letterId',
          'provider',
          'externalId',
          'status',
          'previousStatus',
          'documentType',
          'documentId',
          'documentNumber',
          'supplementary',
          'pageCount',
          'documentEffect',
        ].sort(),
      );
      expect(letterEventTypeForStatus('cancelled')).toBe('letter.canceled');
      expect(letterEventTypeForStatus('unknown')).toBeNull();
    });

    it('publishes spool job events without title, payload or error text', () => {
      const { publisher, last } = setup();

      publisher.publishSpoolJob(
        'spool_job.failed',
        {
          id: 'job-1',
          tenantId: 'tenant-a',
          kind: 'document.send',
          outputTarget: 'email',
          documentType: 'invoice',
          documentId: 'inv-1',
          attempts: 3,
          createdByUserId: 'admin-1',
          title: 'Send INV-1 to Jane',
          payload: { secret: true },
          error: 'SMTP said no',
        } as never,
        { status: 'failed', finishedAt: new Date('2026-12-01T09:00:00.000Z'), errorCode: 'retries_exhausted' },
      );

      expect(last().data).toEqual({
        tenantId: 'tenant-a',
        spoolJobId: 'job-1',
        kind: 'document.send',
        outputTarget: 'email',
        status: 'failed',
        documentType: 'invoice',
        documentId: 'inv-1',
        attempts: 3,
        createdByUserId: 'admin-1',
        finishedAt: '2026-12-01T09:00:00.000Z',
        errorCode: 'retries_exhausted',
      });

      publisher.publishSpoolJob('spool_job.completed', { id: 'job-2', tenantId: 'tenant-a', attempts: 1 } as never, {
        status: 'completed',
      });
      expect(last().data).not.toHaveProperty('errorCode');
    });

    it('publishes accounting events without counterparty data or texts', () => {
      const { publisher, last } = setup();

      publisher.publishAccountingBankTransaction(
        'accounting.bank_transaction.matched',
        {
          id: 'bt-1',
          tenantId: null,
          financialAccountId: 'fa-1',
          importId: 'imp-1',
          bookingDate: '2026-12-01',
          valueDate: null,
          amount: '119.00',
          currency: 'EUR',
          matchStatus: 'matched',
          journalEntryId: null,
          counterpartyName: 'Jane Doe',
          counterpartyIban: 'DE00123',
          remittance: 'INV-1 thanks',
        } as never,
        { matchMode: 'rule', targets: [{ type: 'invoice', id: 'inv-1' }], userId: null },
      );

      expect(last().data).toEqual({
        tenantId: null,
        transactionId: 'bt-1',
        financialAccountId: 'fa-1',
        importId: 'imp-1',
        bookingDate: '2026-12-01',
        valueDate: null,
        amount: 119,
        currency: 'EUR',
        matchStatus: 'matched',
        matchMode: 'rule',
        targets: [{ type: 'invoice', id: 'inv-1' }],
        journalEntryId: null,
        userId: null,
      });

      publisher.publishAccountingBankImport('accounting.bank_import.failed', {
        id: 'imp-1',
        tenantId: 'tenant-a',
        fileName: 'statement.csv',
        errorMessage: 'Line 3: Jane Doe',
        status: 'failed',
        statementCount: 0,
        transactionCount: 0,
        duplicateCount: 0,
        matchedCount: 0,
      } as never);
      expect(last().data).not.toHaveProperty('fileName');
      expect(last().data).not.toHaveProperty('errorMessage');

      publisher.publishAccountingJournalEntry('accounting.journal_entry.posted', {
        id: 'je-1',
        entryNumber: 7,
        total: '10.50',
        description: 'Private text',
        tenantId: 'tenant-a',
      } as never);
      expect(last()).toEqual(
        expect.objectContaining({
          type: 'accounting.journal_entry.posted',
          data: expect.objectContaining({ total: 10.5 }),
        }),
      );
      expect(last().data).not.toHaveProperty('description');

      publisher.publishAccountingAccount('accounting.account.created', {
        id: 'acc-1',
        chartId: 'chart-1',
        number: '1200',
        name: 'Bank',
        type: 'asset',
        isActive: true,
        isAutomatic: false,
      } as never);
      expect(last().data).not.toHaveProperty('name');

      publisher.publishAccountingChart(
        'accounting.chart.accounts_imported',
        { id: 'chart-1', code: 'SKR03' } as never,
        {
          count: 12,
        },
      );
      expect(last().data).toEqual(expect.objectContaining({ chartId: 'chart-1', count: 12 }));

      publisher.publishAccountingFinancialAccountSyncFailed(
        { id: 'fa-1', tenantId: null, kind: 'processor', processor: 'stripe', currency: 'EUR', iban: 'DE00' } as never,
        'processor_sync_failed',
      );
      expect(last().data).toEqual(expect.objectContaining({ errorCode: 'processor_sync_failed' }));
      expect(last().data).not.toHaveProperty('iban');
    });
  });

  describe('catalog, promotion, draft and master data events (allowlist payloads)', () => {
    let dispatcher: NotificationDispatcherService;
    let publisher: BillingNotificationPublisher;
    const last = () => {
      const calls = (dispatcher.publishFireAndForget as jest.Mock).mock.calls;

      return calls[calls.length - 1][0];
    };

    beforeEach(() => {
      dispatcher = { publishFireAndForget: jest.fn() } as unknown as NotificationDispatcherService;
      publisher = new BillingNotificationPublisher(dispatcher);
    });

    it('publishes service types without provider config, schema or defaults', () => {
      publisher.publishServiceType('service_type.created', {
        id: 'st-1',
        key: 'hetzner',
        name: 'Hetzner',
        isActive: true,
        providerDefaults: { HETZNER_API_TOKEN: 'secret' },
        configSchema: { a: 1 },
      } as never);

      expect(last().type).toBe('service_type.created');
      expect(last().data).toEqual({ id: 'st-1', key: 'hetzner', name: 'Hetzner', isActive: true });

      publisher.publishServiceType('service_type.deleted', { id: 'st-1' });

      expect(last().data).toEqual({ id: 'st-1', key: null, name: null, isActive: null });
    });

    it('publishes service plans and catalog addons with metadata only', () => {
      publisher.publishServicePlan('service_plan.updated', {
        id: 'plan-1',
        name: 'Small',
        serviceTypeId: 'st-1',
        isActive: true,
        billingIntervalType: BillingIntervalType.MONTH,
        billInAdvance: true,
        providerConfigDefaults: { token: 'secret' },
        description: 'internal',
      } as never);

      expect(Object.keys(last().data).sort()).toEqual(
        ['billInAdvance', 'billingIntervalType', 'id', 'isActive', 'name', 'serviceTypeId'].sort(),
      );

      publisher.publishCatalogAddon('addon.created', {
        id: 'addon-1',
        key: 'backup',
        name: 'Backup',
        implementationType: 'module',
        isActive: true,
        priceIntervalType: BillingIntervalType.MONTH,
        scriptTemplate: 'echo secret',
        configDefaultValues: { PASSWORD: 'secret' },
      } as never);

      expect(Object.keys(last().data).sort()).toEqual(
        ['billingIntervalType', 'id', 'implementationType', 'isActive', 'key', 'name'].sort(),
      );
      expect(JSON.stringify(last())).not.toContain('secret');
    });

    it('publishes scripts without templates, environment variables or default values', () => {
      publisher.publishScript('script.updated', {
        id: 'script-1',
        key: 'agenstra-controller',
        name: 'Agenstra Controller',
        provisioningMode: 'module',
        isActive: true,
        isIntegrated: true,
        moduleKey: 'agenstra-controller',
        userDataTemplate: 'echo secret',
        dockerComposeTemplate: 'secret: yes',
        envDefaultValues: { PASSWORD: 'secret' },
        environmentVariables: [{ key: 'SECRET_KEY' }],
      } as never);

      expect(last().type).toBe('script.updated');
      expect(Object.keys(last().data).sort()).toEqual(
        ['id', 'integrated', 'isActive', 'key', 'moduleKey', 'name', 'provisioningMode'].sort(),
      );
      expect(JSON.stringify(last())).not.toMatch(/secret|SECRET/);
    });

    it('publishes promotions and redemptions without description or advantage config', () => {
      publisher.publishPromotion('promotion.deactivated', {
        id: 'promo-1',
        code: 'SPRING',
        name: 'Spring sale',
        description: 'internal note',
        isActive: false,
        advantageType: 'percentage',
        advantageConfig: { percent: 10 },
        redeemableFrom: new Date('2026-01-01T00:00:00.000Z'),
        redeemableTo: new Date('2026-02-01T00:00:00.000Z'),
        maxTotalRedemptions: 10,
        maxPerUserRedemptions: 1,
        applicablePlanIds: ['plan-1'],
        subscriptionEligibility: 'both',
      } as never);

      expect(last().type).toBe('promotion.deactivated');
      expect(Object.keys(last().data).sort()).toEqual(
        [
          'advantageType',
          'applicableArticleIds',
          'applicablePlanIds',
          'articleScope',
          'code',
          'id',
          'isActive',
          'maxPerUserRedemptions',
          'maxTotalRedemptions',
          'planScope',
          'redeemableFrom',
          'redeemableTo',
          'subscriptionEligibility',
        ].sort(),
      );
      expect(last().data.redeemableFrom).toBe('2026-01-01T00:00:00.000Z');

      publisher.publishPromotionRedemptionCreated({
        promotionId: 'promo-1',
        redemptionId: 'red-1',
        subscriptionId: 'sub-1',
        code: 'SPRING',
        userId: 'user-1',
        currency: 'EUR',
      });

      expect(last()).toEqual(
        expect.objectContaining({
          type: 'promotion.redemption.created',
          clientId: 'user-1',
          data: {
            promotionId: 'promo-1',
            redemptionId: 'red-1',
            subscriptionId: 'sub-1',
            articleOrderId: null,
            code: 'SPRING',
            userId: 'user-1',
            currency: 'EUR',
          },
        }),
      );

      publisher.publishPromotionRedemptionCreated({
        promotionId: 'promo-1',
        redemptionId: 'red-2',
        subscriptionId: null,
        articleOrderId: 'order-1',
        code: 'SPRING',
        userId: 'user-1',
        currency: 'EUR',
      });

      expect(last().data).toEqual(
        expect.objectContaining({ redemptionId: 'red-2', subscriptionId: null, articleOrderId: 'order-1' }),
      );
    });

    it('publishes manual and supplier invoice draft changes', () => {
      const invoice = {
        id: 'inv-1',
        userId: 'user-1',
        status: InvoiceStatus.DRAFT,
        currency: 'EUR',
        totalGross: 100,
        balanceDue: 100,
        createdAt: new Date('2026-07-01T10:00:00.000Z'),
      } as InvoiceEntity;

      publisher.publishInvoiceDraft('invoice.updated', invoice);

      expect(last()).toEqual(
        expect.objectContaining({
          type: 'invoice.updated',
          clientId: 'user-1',
          data: expect.objectContaining({ id: 'inv-1', totalGross: 100 }),
        }),
      );

      publisher.publishInvoiceDraft('invoice.deleted', invoice);

      expect(last().data).toEqual({
        id: 'inv-1',
        subscriptionId: null,
        projectId: null,
        offerId: null,
        userId: 'user-1',
        status: InvoiceStatus.DRAFT,
      });

      publisher.publishSupplierInvoiceDraft('supplier_invoice.deleted', { invoiceId: 'si-1', supplierId: 'sup-1' });

      expect(last()).toEqual(
        expect.objectContaining({ type: 'supplier_invoice.deleted', data: { invoiceId: 'si-1', supplierId: 'sup-1' } }),
      );
    });

    it('marks customer profile updates with the changed aspect', () => {
      publisher.publishCustomerProfile(
        'customer_profile.updated',
        { id: 'profile-1', userId: 'user-1', customerNumber: 'C-1', billingCurrency: 'USD' } as never,
        ['currency'],
      );

      expect(last().data).toEqual({
        profileId: 'profile-1',
        userId: 'user-1',
        customerNumber: 'C-1',
        language: null,
        changed: ['currency'],
      });
    });

    it('publishes warehouses and compartments without names, descriptions or addresses', () => {
      publisher.publishWarehouse('warehouse.updated', {
        id: 'wh-1',
        code: 'WH-MAIN',
        isActive: true,
        name: 'Main',
        addressLine1: 'Main Street 1',
      } as never);

      expect(last().data).toEqual({ id: 'wh-1', code: 'WH-MAIN', isActive: true });

      publisher.publishWarehouseCompartment('warehouse.compartment.created', {
        id: 'c-1',
        code: 'A-01',
        warehouseId: 'wh-1',
        isActive: true,
        description: 'shelf next to the door',
      } as never);

      expect(last().data).toEqual({ id: 'c-1', code: 'A-01', warehouseId: 'wh-1', isActive: true });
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

    it('publishes dunning levels without names or texts', () => {
      publisher.publishDunningLevelsUpdated({
        reset: false,
        defaults: false,
        levels: [
          {
            level: 1,
            name: 'Reminder',
            daysAfterPrevious: 7,
            paymentDeadlineDays: 10,
            costReimbursement: 0,
            introText: 'Dear customer',
          } as never,
        ],
      });

      expect(last().data).toEqual({
        reset: false,
        defaults: false,
        levels: [{ level: 1, daysAfterPrevious: 7, paymentDeadlineDays: 10, costReimbursement: 0 }],
      });
    });

    it('publishes setting changes without the value', () => {
      publisher.publishSetting('setting.updated', {
        key: 'BILLING_SMTP_PASSWORD',
        level: 'tenant',
        tenantId: 'tenant-b',
        isSecret: true,
        value: 'secret',
      } as never);

      expect(last().type).toBe('setting.updated');
      expect(last().data).toEqual({
        tenantId: 'tenant-b',
        key: 'BILLING_SMTP_PASSWORD',
        level: 'tenant',
        isSecret: true,
      });
      expect(JSON.stringify(last())).not.toContain('secret');
    });

    it('publishes registered files without storage key or file name', () => {
      publisher.publishFileCreated({
        id: 'file-1',
        tenantId: 'tenant-b',
        scope: 'invoices',
        storageKey: 'tenant-b/invoices/RE-1001-jane-doe.pdf',
        contentSha256: 'abc',
        byteSize: '2048',
      } as never);

      expect(last().type).toBe('file.created');
      expect(last().data).toEqual({
        tenantId: 'tenant-b',
        fileId: 'file-1',
        scope: 'invoices',
        sha256: 'abc',
        byteSize: 2048,
      });
    });
  });
});
