import { InternalEmployeeTrustScoreProvider } from './internal-employee-trust-score.provider';

describe('InternalEmployeeTrustScoreProvider', () => {
  const profiles = { findByIdOrThrow: jest.fn(), findByUserId: jest.fn() };
  const activity = { trustStats: jest.fn() };
  const employeeProfilesService = { isProfileComplete: jest.fn() };
  const provider = new InternalEmployeeTrustScoreProvider(
    profiles as never,
    activity as never,
    employeeProfilesService as never,
  );
  const ids = (factors: Array<{ id: string; points: number }>) =>
    Object.fromEntries(factors.map((factor) => [factor.id, factor.points]));
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

  beforeEach(() => jest.resetAllMocks());

  it('rewards complete data, regular tracking and a current licence check', async () => {
    profiles.findByIdOrThrow.mockResolvedValue({ id: 'emp-1', userId: 'user-1', hourlyCostRateNet: '55.0000' });
    employeeProfilesService.isProfileComplete.mockReturnValue(true);
    activity.trustStats.mockResolvedValue({
      trackedMonths: 3,
      latestLicenceCheck: { result: 'valid', nextCheckDue: inDays(30), licenceExpiresOn: null },
      faultAccidents: 0,
      incompleteTrips: 0,
    });

    const factors = await provider.evaluate('user-1', { kind: 'employee', profileId: 'emp-1', userId: 'user-1' });

    expect(ids(factors)).toEqual({
      employee_profile_complete: 10,
      employee_hourly_rate_set: 5,
      employee_regular_time_tracking: 15,
      employee_licence_valid: 10,
    });
    expect(activity.trustStats).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ trackingWindowMonths: 3, accidentsSince: expect.any(Date) }),
    );
  });

  it('flags overdue licence checks, accidents and incomplete trips (capped)', async () => {
    profiles.findByIdOrThrow.mockResolvedValue({ id: 'emp-2', userId: 'user-2', hourlyCostRateNet: null });
    employeeProfilesService.isProfileComplete.mockReturnValue(false);
    activity.trustStats.mockResolvedValue({
      trackedMonths: 1,
      latestLicenceCheck: { result: 'valid', nextCheckDue: inDays(-3), licenceExpiresOn: null },
      faultAccidents: 5,
      incompleteTrips: 2,
    });

    const factors = await provider.evaluate('user-2', { kind: 'employee', profileId: 'emp-2', userId: 'user-2' });

    expect(ids(factors)).toEqual({
      employee_licence_issue: -20,
      employee_accidents: -30,
      employee_incomplete_trips: -10,
    });
    expect(factors.find((factor) => factor.id === 'employee_licence_issue')?.description).toContain('overdue');
  });

  it('treats a non-valid check result as a licence issue', async () => {
    profiles.findByIdOrThrow.mockResolvedValue({ id: 'emp-3', userId: 'user-3' });
    employeeProfilesService.isProfileComplete.mockReturnValue(false);
    activity.trustStats.mockResolvedValue({
      trackedMonths: 0,
      latestLicenceCheck: { result: 'suspended', nextCheckDue: inDays(90), licenceExpiresOn: null },
      faultAccidents: 0,
      incompleteTrips: 0,
    });

    expect(ids(await provider.evaluate('user-3', { kind: 'employee', profileId: 'emp-3', userId: 'user-3' }))).toEqual({
      employee_licence_issue: -20,
    });
  });
});
