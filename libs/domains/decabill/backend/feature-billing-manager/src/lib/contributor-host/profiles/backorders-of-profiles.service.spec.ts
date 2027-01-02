import { BackordersOfProfilesService } from './backorders-of-profiles.service';
import { pointsOf, subjectOf } from './testing/records.testing';

describe('BackordersOfProfilesService', () => {
  const backorders = { countFailedByUserId: jest.fn() };
  const service = new BackordersOfProfilesService(backorders as never);

  it.each([
    [2, { backorder_failures: -10 }],
    [9, { backorder_failures: -15 }],
    [0, {}],
  ])('%i failed orders', async (count, expected) => {
    backorders.countFailedByUserId.mockResolvedValue(count);

    expect(pointsOf(await service.listTrustFactors(subjectOf('customer')))).toEqual(expected);
  });

  it('only knows customers', async () => {
    await expect(service.listTrustFactors(subjectOf('employee'))).resolves.toEqual([]);
  });
});
