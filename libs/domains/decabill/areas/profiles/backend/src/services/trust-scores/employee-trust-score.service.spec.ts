import { CustomerTrustLevel, TrustFactorSource } from '@decabill/profiles-api';

import { EmployeeTrustScoreService } from './employee-trust-score.service';

describe('EmployeeTrustScoreService', () => {
  const profiles = { getById: jest.fn(), findByUserId: jest.fn(), saveTrustScoreSnapshot: jest.fn() };
  const contributions = { listTrustFactors: jest.fn() };
  const events = { publish: jest.fn() };
  const service = new EmployeeTrustScoreService(profiles as never, contributions as never, events as never);
  const profile = { id: 'e1', userId: 'u1', trustLevel: CustomerTrustLevel.GREEN };

  beforeEach(() => {
    jest.resetAllMocks();
    contributions.listTrustFactors.mockResolvedValue([
      { id: 'x', label: 'X', description: '', points: -60, source: 'internal_employee' },
    ]);
  });

  it('asks by the account and announces another level to it', async () => {
    profiles.getById.mockResolvedValue(profile);

    const { level, score } = await service.recomputeForProfileId('e1');

    expect(contributions.listTrustFactors).toHaveBeenCalledWith({ kind: 'employee', profileId: 'e1', userId: 'u1' });
    expect(profiles.saveTrustScoreSnapshot).toHaveBeenCalledWith('e1', expect.objectContaining({ trustLevel: level }));
    expect(events.publish).toHaveBeenCalledWith(
      'employee_trust.level_changed',
      { userId: 'u1', profileId: 'e1', previousLevel: CustomerTrustLevel.GREEN, level, score },
      'u1',
    );
  });

  it('counts the internal rate of an employee', async () => {
    profiles.getById.mockResolvedValue({ ...profile, hourlyCostRateNet: '55.00' });

    contributions.listTrustFactors.mockResolvedValue([]);

    const { factors } = await service.recomputeForProfileId('e1');

    expect(factors).toContainEqual(
      expect.objectContaining({ id: 'employee_hourly_rate_set', source: TrustFactorSource.EMPLOYEE }),
    );
  });

  it('recomputes after a change of the account, if it has an employee profile', async () => {
    profiles.findByUserId.mockResolvedValueOnce(profile).mockResolvedValueOnce(null);

    service.triggerRecomputeForUser('u1');
    service.triggerRecomputeForUser('u2');
    service.triggerRecomputeForUser(null);
    await new Promise((resolve) => setImmediate(resolve));

    expect(profiles.findByUserId).toHaveBeenCalledTimes(2);
    expect(profiles.saveTrustScoreSnapshot).toHaveBeenCalledTimes(1);
  });

  it('survives an error of the recomputation', async () => {
    const error = jest.spyOn(service['logger'], 'error').mockImplementation();

    profiles.findByUserId.mockRejectedValue(new Error('down'));
    service.triggerRecomputeForUser('u1');
    await new Promise((resolve) => setImmediate(resolve));

    expect(error).toHaveBeenCalledWith(expect.stringContaining('u1'), expect.any(Error));
  });
});
