import { inTenant, pointsOf, rowsByTable, subjectOf } from './testing/records.testing';
import { VehiclesOfProfilesService } from './vehicles-of-profiles.service';

describe('VehiclesOfProfilesService', () => {
  const query = jest.fn();
  const service = new VehiclesOfProfilesService({ query } as never);
  const inDays = (days: number): string => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const factors = async (): ReturnType<VehiclesOfProfilesService['listTrustFactors']> =>
    await inTenant(() => service.listTrustFactors(subjectOf('employee')));

  beforeEach(() => jest.resetAllMocks());

  it('counts what an employee did with vehicles', async () => {
    query.mockImplementation(
      rowsByTable({
        billing_vehicle_trips: [{ total: '4', km: '120' }],
        billing_vehicle_fuel_entries: [{ total: '5' }],
        billing_vehicle_accidents: [{ total: '1' }],
        billing_vehicle_licence_checks: [{ result: 'valid', checked_on: '2026-08-01', next_check_due: '2027-02-01' }],
      }),
    );

    await expect(inTenant(() => service.countForEmployee({ userId: 'u1' }))).resolves.toEqual({
      tripsLast12Months: 4,
      kmLast12Months: 120,
      fuelEntriesLast12Months: 5,
      accidentsLast12Months: 1,
      latestLicenceCheck: { result: 'valid', checkedOn: '2026-08-01', nextCheckDue: '2027-02-01' },
    });
  });

  it('knows an employee who never drove', async () => {
    query.mockResolvedValue([]);

    await expect(inTenant(() => service.countForEmployee({ userId: 'u1' }))).resolves.toMatchObject({
      tripsLast12Months: 0,
      latestLicenceCheck: null,
    });
    await expect(factors()).resolves.toEqual([]);
    await expect(service.listTrustFactors(subjectOf('customer'))).resolves.toEqual([]);
  });

  it('trusts drivers with a licence that was checked', async () => {
    query.mockImplementation(
      rowsByTable({ billing_vehicle_licence_checks: [{ result: 'valid', next_check_due: inDays(30) }] }),
    );

    expect(pointsOf(await factors())).toEqual({ employee_licence_valid: 10 });
  });

  it.each([
    [{ result: 'suspended', next_check_due: inDays(90) }, 'returned "suspended"'],
    [{ result: 'valid', next_check_due: inDays(-3) }, 'overdue'],
    [{ result: 'valid', next_check_due: inDays(90), licence_expires_on: inDays(-1) }, 'expired'],
  ])('sees a problem in %j', async (licence, expected) => {
    query.mockImplementation(rowsByTable({ billing_vehicle_licence_checks: [licence] }));

    const [factor] = await factors();

    expect(factor).toMatchObject({ id: 'employee_licence_issue', points: -20 });
    expect(factor.description).toContain(expected);
  });

  it('counts accidents and incomplete trips, up to a limit', async () => {
    query.mockImplementation(
      rowsByTable({ billing_vehicle_accidents: [{ count: '5' }], billing_vehicle_trips: [{ count: '2' }] }),
    );

    expect(pointsOf(await factors())).toEqual({ employee_accidents: -30, employee_incomplete_trips: -10 });
  });
});
