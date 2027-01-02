import { DunningOfProfilesService } from './dunning-of-profiles.service';
import { inTenant, rowsByTable } from './testing/records.testing';

describe('DunningOfProfilesService', () => {
  it('counts reminders and collections that are not finished', async () => {
    const query = jest.fn(
      rowsByTable({ billing_dunning_cases: [{ open: '1', level: '2' }], billing_collection_cases: [{ open: '3' }] }),
    );

    await expect(
      inTenant(() => new DunningOfProfilesService({ query } as never).countForCustomer({ userId: 'u1' })),
    ).resolves.toEqual({ openDunningCases: 1, highestDunningLevel: 2, openCollectionCases: 3 });
    expect(query).toHaveBeenCalledWith(expect.any(String), ['u1', 'acme']);
  });
});
