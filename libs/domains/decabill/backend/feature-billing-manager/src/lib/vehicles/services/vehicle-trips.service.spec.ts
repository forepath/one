import { VehicleTripType } from '../constants/vehicle.constants';

import { minutesBetween, missingFields } from './vehicle-trips.service';

describe('logbook rules', () => {
  it('requires destination, purpose and business partner for business trips', () => {
    expect(missingFields({ tripType: VehicleTripType.BUSINESS, driverName: 'A' })).toEqual([
      'endAddress',
      'purpose',
      'businessPartner',
    ]);
    expect(
      missingFields({
        tripType: VehicleTripType.BUSINESS,
        driverUserId: 'u',
        endAddress: 'Customer',
        purpose: 'Meeting',
        businessPartner: 'ACME',
      }),
    ).toEqual([]);
  });

  it('needs only a driver for private trips and commutes', () => {
    expect(missingFields({ tripType: VehicleTripType.PRIVATE, driverName: 'A' })).toEqual([]);
    expect(missingFields({ tripType: VehicleTripType.COMMUTE })).toEqual(['driver']);
    expect(missingFields({})).toEqual(['tripType', 'driver']);
  });

  it('computes durations in whole minutes', () => {
    expect(minutesBetween(new Date('2026-01-01T08:00:00Z'), new Date('2026-01-01T09:29:40Z'))).toBe(90);
    expect(minutesBetween(new Date('2026-01-01T09:00:00Z'), new Date('2026-01-01T08:00:00Z'))).toBe(0);
  });
});
