import { InterconnectSummary } from './interconnect.summary';

it('InterconnectSummary shows the stored state of the server', async () => {
  const lifecycle = { summary: jest.fn().mockResolvedValue({ toolingInstalled: true }) };

  await expect(
    new InterconnectSummary(lifecycle as never).getServiceSummary({ subscriptionItemId: 'item-1' } as never),
  ).resolves.toEqual({ toolingInstalled: true });
  expect(lifecycle.summary).toHaveBeenCalledWith('item-1');
});
