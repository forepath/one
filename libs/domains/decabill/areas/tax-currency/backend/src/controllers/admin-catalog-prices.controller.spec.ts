import { CatalogPriceTargetType } from '@decabill/tax-currency-api';

import { AdminCatalogPricesController } from './admin-catalog-prices.controller';

describe('AdminCatalogPricesController', () => {
  const items = [{ currency: 'USD', amount: 11, source: 'derived' as const }];
  const views = { preview: jest.fn().mockResolvedValue(items) };
  const controller = new AdminCatalogPricesController(views as never);

  it('shows what an amount costs in other currencies', async () => {
    const query = {
      targetType: CatalogPriceTargetType.ADDON,
      eurAmount: 10,
      currencies: ['USD'],
      targetId: 'addon-1',
    };

    await expect(controller.preview(query)).resolves.toEqual({ eurAmount: 10, items });
    expect(views.preview).toHaveBeenCalledWith('addon', 10, ['USD'], 'addon-1');
  });

  it('works without further currencies and without an item', async () => {
    await controller.preview({ targetType: CatalogPriceTargetType.METER, eurAmount: 1 });

    expect(views.preview).toHaveBeenLastCalledWith('meter', 1, [], undefined);
  });
});
