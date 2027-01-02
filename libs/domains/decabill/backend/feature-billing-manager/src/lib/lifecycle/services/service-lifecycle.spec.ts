import * as tenant from '@forepath/decabill/backend/util-tenant-query';

import {
  BILLING_BASE_PRICE_CONFIG_KEY,
  BILLING_FIRST_BASE_PRICE_CONFIG_KEY,
} from '../../catalog/constants/period-price.constants';
import { ProvisioningStatus } from '../../entities/subscription-item.entity';
import { SubscriptionStatus } from '../../entities/subscription.entity';
import type { ServiceLifecycleEventEntity } from '../entities/service-lifecycle-event.entity';

import { ServiceLifecycleEventsService } from './service-lifecycle-events.service';
import { ServiceLifecycleHandlerService } from './service-lifecycle-handler.service';

// A plain copy: the exports of a library cannot be replaced by a spy.
jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({
  __esModule: true,
  ...jest.requireActual('@forepath/decabill/backend/util-tenant-query'),
}));

const REPORT = { moduleKey: 'domain-manager', subscriptionId: 's1', subscriptionItemId: 'i1', type: 'ready' as const };

/** The event table in memory: unique keys, conditional updates. */
function table() {
  const rows: ServiceLifecycleEventEntity[] = [];
  const isOpen = (row: ServiceLifecycleEventEntity) => !row.processedAt;

  return {
    rows,
    repository: {
      createQueryBuilder: () => {
        let values: ServiceLifecycleEventEntity;
        const builder = {
          insert: () => builder,
          values: (row: ServiceLifecycleEventEntity) => ((values = row), builder),
          orIgnore: () => builder,
          execute: async () => {
            if (rows.some((row) => row.dedupeKey === values.dedupeKey)) return;

            rows.push({ ...values, id: `e${rows.length}`, attempts: 0, processedAt: null, nextAttemptAt: new Date(0) });
          },
        };

        return builder;
      },
      find: jest.fn(async () => rows.filter(isOpen).map((row) => ({ ...row }))),
      update: jest.fn(async (where: { id: string; attempts?: number }, columns: object) => {
        const row = rows.find(
          (entry) => entry.id === where.id && (where.attempts === undefined || entry.attempts === where.attempts),
        );

        if (row) Object.assign(row, columns);

        return { affected: row ? 1 : 0 };
      }),
    },
  };
}

describe('ServiceLifecycleEventsService', () => {
  beforeEach(() => jest.spyOn(tenant, 'getRequiredTenantId').mockReturnValue('default'));
  afterEach(() => jest.restoreAllMocks());

  it('handles a fact once, however often it is reported', async () => {
    const { repository } = table();
    const service = new ServiceLifecycleEventsService(repository as never);
    const handler = jest.fn(async () => undefined);

    service.setHandler(handler);
    await service.report({ ...REPORT, key: 'ready' });
    await service.report({ ...REPORT, key: 'ready' });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('repeats what failed later and keeps the order of a service', async () => {
    const { repository, rows } = table();
    const service = new ServiceLifecycleEventsService(repository as never);
    const handled: string[] = [];
    let broken = true;

    service.setHandler(async (event) => {
      if (broken) throw new Error('database away');

      handled.push(event.type);
    });
    await service.report({ ...REPORT, key: '1' });
    await service.report({ ...REPORT, type: 'renewed', key: '2' });
    expect(rows[0]).toMatchObject({ lastError: 'database away', processedAt: null });
    expect(rows[1].attempts).toBe(0);

    broken = false;
    rows[0].nextAttemptAt = new Date(0);
    await service.processDue();

    expect(handled).toEqual(['ready', 'renewed']);
  });

  it('leaves an event alone that another process claimed', async () => {
    const { repository } = table();
    const service = new ServiceLifecycleEventsService(repository as never);
    const handler = jest.fn();

    service.setHandler(handler);
    repository.update.mockResolvedValueOnce({ affected: 0 });
    await service.report({ ...REPORT, key: '1' });

    expect(handler).not.toHaveBeenCalled();
  });
});

describe('ServiceLifecycleHandlerService', () => {
  function setup(item: object = {}, subscription: object = {}) {
    const row = {
      id: 'i1',
      provisioningStatus: ProvisioningStatus.PENDING,
      providerReference: null,
      configSnapshot: { [BILLING_BASE_PRICE_CONFIG_KEY]: 10, [BILLING_FIRST_BASE_PRICE_CONFIG_KEY]: 5 },
      subscription: { id: 's1', planId: 'p1', status: SubscriptionStatus.ACTIVE, ...subscription },
      ...item,
    };
    const items = {
      findByIdWithRelations: jest.fn(async () => row),
      updateProviderReference: jest.fn(),
      updateProvisioningStatus: jest.fn(),
      updateConfigSnapshot: jest.fn(),
    };
    const openPositions = { findUnbilledPeriodCharges: jest.fn(async (): Promise<object[]> => []) };
    const teardown = { teardownImmediate: jest.fn() };
    const notifications = { publishSubscriptionProvisioned: jest.fn(), publishSubscriptionProvisionFailed: jest.fn() };
    const service = new ServiceLifecycleHandlerService(
      { setHandler: jest.fn() } as never,
      {} as never,
      items as never,
      { findByIdOrThrow: jest.fn(async () => ({})) } as never,
      openPositions as never,
      teardown as never,
      notifications as never,
    );
    const handle = (type: string, payload: object = {}) =>
      service.handle({ subscriptionItemId: 'i1', type, payload } as never);

    return { handle, items, openPositions, teardown, notifications };
  }

  it('activates the service with its reference once', async () => {
    const t = setup();

    await t.handle('ready', { reference: 'example.com' });
    expect(t.items.updateProviderReference).toHaveBeenCalledWith('i1', 'example.com');
    expect(t.items.updateProvisioningStatus).toHaveBeenCalledWith('i1', 'active');
    expect(t.notifications.publishSubscriptionProvisioned).toHaveBeenCalledTimes(1);

    const again = setup({ provisioningStatus: ProvisioningStatus.ACTIVE });

    await again.handle('ready', { reference: 'example.com' });
    expect(again.notifications.publishSubscriptionProvisioned).not.toHaveBeenCalled();
  });

  it('marks a refused order as failed and a repeated one as pending', async () => {
    const t = setup();

    await t.handle('failed');
    expect(t.items.updateProvisioningStatus).toHaveBeenCalledWith('i1', 'failed');

    const failed = setup({ provisioningStatus: ProvisioningStatus.FAILED });

    await failed.handle('retrying');
    expect(failed.items.updateProvisioningStatus).toHaveBeenCalledWith('i1', 'pending');
  });

  it('uses a new renewal price only once the running period is invoiced', async () => {
    const t = setup();

    t.openPositions.findUnbilledPeriodCharges.mockResolvedValueOnce([{}]);
    await expect(t.handle('renewed', { regularPrice: 12 })).rejects.toThrow('not invoiced');
    expect(t.items.updateConfigSnapshot).not.toHaveBeenCalled();

    await t.handle('renewed', { regularPrice: 12 });
    expect(t.items.updateConfigSnapshot).toHaveBeenCalledWith('i1', { [BILLING_BASE_PRICE_CONFIG_KEY]: 12 });
  });

  it('ends the subscription without a charge when the service ended elsewhere', async () => {
    const t = setup();

    await t.handle('ended_elsewhere');
    expect(t.teardown.teardownImmediate).toHaveBeenCalledWith('s1', { skipOpenPosition: true });
  });

  it('ignores facts about a subscription that is over', async () => {
    const t = setup({}, { status: SubscriptionStatus.CANCELED });

    await t.handle('ended_elsewhere');
    expect(t.teardown.teardownImmediate).not.toHaveBeenCalled();
  });
});
