import { AdminPromotionsController } from './admin-promotions.controller';

describe('AdminPromotionsController', () => {
  const promotions = {
    list: jest.fn(),
    create: jest.fn(),
    get: jest.fn(),
    update: jest.fn(),
    deactivate: jest.fn(),
    listRedemptions: jest.fn(),
  };
  const controller = new AdminPromotionsController(promotions as never);

  it('lists ten entries unless asked for others', async () => {
    await controller.list();
    await controller.list(5, 10, 'save');
    await controller.listRedemptions('promo-1');

    expect(promotions.list.mock.calls).toEqual([
      [10, 0, undefined],
      [5, 10, 'save'],
    ]);
    expect(promotions.listRedemptions).toHaveBeenCalledWith('promo-1', 10, 0);
  });

  it('passes changes on', async () => {
    const dto = { name: 'Save 10' } as never;

    promotions.get.mockResolvedValue({ id: 'promo-1' });

    await controller.create(dto);
    await controller.update('promo-1', dto);
    await controller.deactivate('promo-1');

    await expect(controller.get('promo-1')).resolves.toEqual({ id: 'promo-1' });
    expect(promotions.create).toHaveBeenCalledWith(dto);
    expect(promotions.update).toHaveBeenCalledWith('promo-1', dto);
    expect(promotions.deactivate).toHaveBeenCalledWith('promo-1');
  });
});
