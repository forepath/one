import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { BillingIntervalType } from '../../entities/service-plan.entity';
import { createEvents } from '../notification-services.testing';

import { CatalogEventsService } from './catalog-events.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

describe('CatalogEventsService', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  it('publishes service_plan.allowed_os_images_changed with catalog ids only', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new CatalogEventsService(createEvents(dispatcher));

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

    expect(dispatcher.publish).toHaveBeenCalledWith({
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

  it('publishes service plan price recalculated webhook payload', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new CatalogEventsService(createEvents(dispatcher));

    publisher.publishServicePlanPriceRecalculated(
      { id: 'plan-1', name: 'Pro VPS' },
      {
        runDate: '2026-07-25',
        oldPeriodPriceNet: 10,
        newPeriodPriceNet: 12,
        subscriptionsAffected: 3,
      },
    );

    expect(dispatcher.publish).toHaveBeenCalledWith({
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

  describe('catalog, promotion, draft and master data events (allowlist payloads)', () => {
    let dispatcher: { publish: jest.Mock };
    let publisher: CatalogEventsService;
    const last = () => {
      const calls = (dispatcher.publish as jest.Mock).mock.calls;

      return calls[calls.length - 1][0];
    };

    beforeEach(() => {
      dispatcher = { publish: jest.fn() };
      publisher = new CatalogEventsService(createEvents(dispatcher));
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
  });
});
