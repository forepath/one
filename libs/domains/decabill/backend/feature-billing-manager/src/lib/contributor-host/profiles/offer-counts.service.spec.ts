import { OfferCountsService } from './offer-counts.service';

describe('OfferCountsService', () => {
  it('asks the offers', async () => {
    const summary = {
      getCustomerCounts: jest.fn().mockResolvedValue({ pending: 1 }),
      getAdminCountsByStatus: jest.fn().mockResolvedValue({ draft: 2 }),
    };
    const service = new OfferCountsService({ get: () => summary } as never);

    await expect(service.getCustomerCounts('u1')).resolves.toEqual({ pending: 1 });
    await expect(service.getAdminCountsByStatus('u1')).resolves.toEqual({ draft: 2 });
    expect(summary.getCustomerCounts).toHaveBeenCalledWith('u1');
    expect(summary.getAdminCountsByStatus).toHaveBeenCalledWith('u1');
  });
});
