import {
  ProfileTrustRecomputeListener,
  TRUST_RECOMPUTE_COALESCE_MS,
  trustRecomputeTargets,
} from './profile-trust-recompute.listener';

describe('trustRecomputeTargets', () => {
  it('maps supplier invoice and profile events to the supplier', () => {
    expect(trustRecomputeTargets('supplier_invoice.voided', { supplierId: 's1' })).toEqual([
      { kind: 'supplier', profileId: 's1' },
    ]);
    expect(trustRecomputeTargets('supplier_profile.updated', { profileId: 's2' })).toEqual([
      { kind: 'supplier', profileId: 's2' },
    ]);
  });

  it('maps account, time and vehicle events to the account', () => {
    expect(trustRecomputeTargets('user.updated', { id: 'u1', changed: ['locked'] })).toEqual([
      { kind: 'account', userId: 'u1' },
    ]);
    expect(trustRecomputeTargets('vat_id.validation_failed', { userId: 'u6' })).toEqual([
      { kind: 'account', userId: 'u6' },
    ]);
    expect(trustRecomputeTargets('time_entry.created', { employeeUserId: 'u2' })).toEqual([
      { kind: 'account', userId: 'u2' },
    ]);
    expect(trustRecomputeTargets('time_entry.updated', { employeeUserId: null, recordedByUserId: 'u5' })).toEqual([
      { kind: 'account', userId: 'u5' },
    ]);
    expect(trustRecomputeTargets('vehicle.trip.updated', { trip: { driverUserId: 'u3' } })).toEqual([
      { kind: 'account', userId: 'u3' },
    ]);
    expect(trustRecomputeTargets('vehicle.licence_check.created', { licenceCheck: { driverUserId: 'u4' } })).toEqual([
      { kind: 'account', userId: 'u4' },
    ]);
    expect(trustRecomputeTargets('vehicle.accident.created', { accident: { driverUserId: null } })).toEqual([]);
  });

  it('ignores unrelated events', () => {
    expect(trustRecomputeTargets('invoice.created', { userId: 'u1' })).toEqual([]);
  });
});

describe('ProfileTrustRecomputeListener', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('coalesces bursts into one recompute per profile and kind', () => {
    let emit: ((type: string, scope: string, data: Record<string, unknown>) => void) | undefined;
    const publisher = { addListener: jest.fn((listener) => ((emit = listener), () => undefined)) };
    const customer = { triggerRecomputeForUser: jest.fn() };
    const supplier = { triggerRecomputeForProfileId: jest.fn() };
    const employee = { triggerRecomputeForUser: jest.fn() };
    const listener = new ProfileTrustRecomputeListener(
      publisher as never,
      customer as never,
      supplier as never,
      employee as never,
    );

    listener.onModuleInit();

    for (let i = 0; i < 5; i++) {
      emit?.('supplier_invoice.created', 'tenant-a', { supplierId: 's1' });
      emit?.('vehicle.trip.created', 'tenant-a', { trip: { driverUserId: 'u1' } });
    }

    jest.advanceTimersByTime(TRUST_RECOMPUTE_COALESCE_MS);

    expect(supplier.triggerRecomputeForProfileId).toHaveBeenCalledTimes(1);
    expect(supplier.triggerRecomputeForProfileId).toHaveBeenCalledWith('s1');
    expect(customer.triggerRecomputeForUser).toHaveBeenCalledTimes(1);
    expect(employee.triggerRecomputeForUser).toHaveBeenCalledWith('u1');

    listener.onModuleDestroy();
  });
});
