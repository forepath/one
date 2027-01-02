import { ApplicationStoreSummary } from './application-store.summary';

describe('ApplicationStoreSummary', () => {
  it('asks for the applications of the service', async () => {
    const lifecycle = { summary: jest.fn().mockResolvedValue({ installations: 2 }) };

    await expect(
      new ApplicationStoreSummary(lifecycle as never).getServiceSummary({ subscriptionItemId: 'item-1' } as never),
    ).resolves.toEqual({ installations: 2 });
    expect(lifecycle.summary).toHaveBeenCalledWith('item-1');
  });
});
