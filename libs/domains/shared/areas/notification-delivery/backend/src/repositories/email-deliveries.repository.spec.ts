import { EmailDeliveriesRepository } from './email-deliveries.repository';

describe('EmailDeliveriesRepository', () => {
  it('stores a delivery', async () => {
    const repository = { create: jest.fn((data) => data), save: jest.fn(async (data) => ({ id: 'd1', ...data })) };

    await expect(
      new EmailDeliveriesRepository(repository as never).create({ eventType: 'user.created' } as never),
    ).resolves.toEqual({ id: 'd1', eventType: 'user.created' });
  });
});
