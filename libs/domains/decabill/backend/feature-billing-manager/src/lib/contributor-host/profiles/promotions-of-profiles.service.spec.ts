import { PromotionsOfProfilesService } from './promotions-of-profiles.service';

describe('PromotionsOfProfilesService', () => {
  it('keeps the currency while credit is left', async () => {
    const query = jest.fn().mockResolvedValue([{ count: '1' }]);

    await expect(new PromotionsOfProfilesService({ query } as never).listCurrencyBlockers('u1')).resolves.toEqual([
      { reason: 'promotions', count: 1 },
    ]);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("status = 'active' AND COALESCE(remaining_amount_net, 0) > 0"),
      ['u1'],
    );
  });
});
