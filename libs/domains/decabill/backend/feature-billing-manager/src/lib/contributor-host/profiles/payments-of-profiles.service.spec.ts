import { PaymentsOfProfilesService } from './payments-of-profiles.service';
import { pointsOf, subjectOf } from './testing/records.testing';

describe('PaymentsOfProfilesService', () => {
  const attempts = { countSucceededOnTimeByUserId: jest.fn(), countFailedByUserId: jest.fn() };
  const service = new PaymentsOfProfilesService(attempts as never);

  it.each([
    [3, 2, { on_time_payments: 15, failed_payments: -20 }],
    [9, 12, { on_time_payments: 25, failed_payments: -50 }],
    [0, 0, {}],
  ])('%i payments on time and %i failed ones', async (onTime, failed, expected) => {
    attempts.countSucceededOnTimeByUserId.mockResolvedValue(onTime);
    attempts.countFailedByUserId.mockResolvedValue(failed);

    expect(pointsOf(await service.listTrustFactors(subjectOf('customer')))).toEqual(expected);
  });

  it('only knows customers', async () => {
    await expect(service.listTrustFactors(subjectOf('employee'))).resolves.toEqual([]);
  });
});
