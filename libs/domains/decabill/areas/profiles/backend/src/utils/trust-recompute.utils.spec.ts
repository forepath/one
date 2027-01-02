import { TRUST_RECOMPUTE_EVENTS } from '../constants/trust-recompute.constants';

import { findTrustRecomputeTarget } from './trust-recompute.utils';

describe('findTrustRecomputeTarget', () => {
  it.each([
    ['supplier_invoice.voided', { supplierId: 's1' }, { kind: 'supplier', profileId: 's1' }],
    ['supplier_profile.updated', { profileId: 's2' }, { kind: 'supplier', profileId: 's2' }],
    ['user.updated', { id: 'u1', changed: ['locked'] }, { kind: 'account', userId: 'u1' }],
    ['vat_id.validation_failed', { userId: 'u6' }, { kind: 'account', userId: 'u6' }],
    ['time_entry.created', { employeeUserId: 'u2' }, { kind: 'account', userId: 'u2' }],
    ['time_entry.updated', { employeeUserId: null, recordedByUserId: 'u5' }, { kind: 'account', userId: 'u5' }],
    ['vehicle.trip.updated', { trip: { driverUserId: 'u3' } }, { kind: 'account', userId: 'u3' }],
    ['vehicle.licence_check.created', { licenceCheck: { driverUserId: 'u4' } }, { kind: 'account', userId: 'u4' }],
    ['vehicle.accident.created', { accident: { driverUserId: null } }, null],
    ['supplier_invoice.created', { supplierId: 42 }, null],
    ['invoice.created', { userId: 'u1' }, null],
  ])('%s with %j', (type, data, expected) => {
    expect(findTrustRecomputeTarget(type, data)).toEqual(expected);
  });

  it('only listens to events that can change a score', () => {
    expect(TRUST_RECOMPUTE_EVENTS).toHaveLength(24);
    expect(TRUST_RECOMPUTE_EVENTS).not.toContain('invoice.created');
  });
});
