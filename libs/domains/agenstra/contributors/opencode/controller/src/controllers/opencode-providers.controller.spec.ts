import { OpencodeProvidersController } from './opencode-providers.controller';

describe('OpencodeProvidersController', () => {
  const catalog = { listProviders: jest.fn(async () => ({})), getProviderOrThrow: jest.fn(async () => ({})) };
  const controller = new OpencodeProvidersController(catalog as never);

  it('keeps the size of a page within its limits', async () => {
    await controller.list();
    await controller.list('ai', 5000, -3);

    expect(catalog.listProviders.mock.calls).toEqual([
      [{ search: undefined, limit: 20, offset: 0 }],
      [{ search: 'ai', limit: 100, offset: 0 }],
    ]);
  });

  it('reads one entry', async () => {
    await controller.getOne('openai');

    expect(catalog.getProviderOrThrow).toHaveBeenCalledWith('openai');
  });
});
