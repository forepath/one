import type { HeardEvent } from '@forepath/shared/backend/util-contributors';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { TrustRecomputeListener } from './trust-recompute.listener';

describe('TrustRecomputeListener', () => {
  const customers = { triggerRecomputeForUser: jest.fn() };
  const suppliers = { triggerRecomputeForProfileId: jest.fn() };
  const employees = { triggerRecomputeForUser: jest.fn() };
  const listener = new TrustRecomputeListener(customers as never, suppliers as never, employees as never);
  const hear = (type: string, data: Record<string, unknown>, scopeKey = 'tenant-a'): void =>
    listener.onEvent({ type, data, scopeKey } as HeardEvent);

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => jest.useRealTimers());

  it('counts events that come together once per profile and tenant', () => {
    const tenants: string[] = [];

    suppliers.triggerRecomputeForProfileId.mockImplementation(() => tenants.push(getTenantIdOrDefault()));

    for (let index = 0; index < 5; index++) {
      hear('supplier_invoice.created', { supplierId: 's1' });
      hear('supplier_invoice.created', { supplierId: 's1' }, 'tenant-b');
      hear('vehicle.trip.created', { trip: { driverUserId: 'u1' } });
    }

    expect(suppliers.triggerRecomputeForProfileId).not.toHaveBeenCalled();
    jest.advanceTimersByTime(2_000);

    expect(suppliers.triggerRecomputeForProfileId.mock.calls).toEqual([['s1'], ['s1']]);
    expect(tenants).toEqual(['tenant-a', 'tenant-b']);
    expect(customers.triggerRecomputeForUser.mock.calls).toEqual([['u1']]);
    expect(employees.triggerRecomputeForUser.mock.calls).toEqual([['u1']]);
  });

  it('ignores events without somebody to score', () => {
    hear('invoice.created', { userId: 'u1' });
    hear('vehicle.accident.created', { accident: { driverUserId: null } });
    jest.advanceTimersByTime(2_000);

    expect(customers.triggerRecomputeForUser).not.toHaveBeenCalled();
  });

  it('calculates nothing any more after the end of the application', () => {
    hear('user.updated', { id: 'u1' });
    listener.onModuleDestroy();
    jest.advanceTimersByTime(2_000);

    expect(customers.triggerRecomputeForUser).not.toHaveBeenCalled();
  });

  it('survives an error', () => {
    const warn = jest.spyOn(listener['logger'], 'warn').mockImplementation();

    customers.triggerRecomputeForUser.mockImplementation(() => {
      throw new Error('down');
    });
    hear('user.updated', { id: 'u1' });
    jest.advanceTimersByTime(2_000);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('down'));
  });
});
