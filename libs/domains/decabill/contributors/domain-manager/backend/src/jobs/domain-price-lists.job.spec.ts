import { DomainPriceListsJob } from './domain-price-lists.job';

describe('DomainPriceListsJob', () => {
  it('runs for the current tenant', async () => {
    const refreshDue = jest.fn().mockResolvedValue(undefined);

    await new DomainPriceListsJob({ refreshDue } as never).run();

    expect(refreshDue).toHaveBeenCalledWith();
  });
});
