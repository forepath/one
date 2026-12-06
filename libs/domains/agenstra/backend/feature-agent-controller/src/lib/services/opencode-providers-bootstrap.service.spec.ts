import { OpencodeProvidersBootstrapService } from './opencode-providers-bootstrap.service';

describe('OpencodeProvidersBootstrapService', () => {
  function build(state: { empty: boolean; emptyModels: boolean; noStatus: boolean }) {
    const catalog = {
      isEmpty: jest.fn().mockResolvedValue(state.empty),
      hasOnlyEmptyModels: jest.fn().mockResolvedValue(state.emptyModels),
      hasNoModelStatus: jest.fn().mockResolvedValue(state.noStatus),
    };
    const queue = { add: jest.fn().mockResolvedValue(undefined) };

    return { catalog, queue, service: new OpencodeProvidersBootstrapService(catalog as never, queue as never) };
  }

  it('refreshes once when the stored catalog predates model statuses', async () => {
    const { queue, service } = build({ empty: false, emptyModels: false, noStatus: true });

    await service.onModuleInit();

    expect(queue.add).toHaveBeenCalledWith(
      'opencode-providers.refresh',
      { reason: 'bootstrap-model-status' },
      { jobId: expect.stringContaining('opencode-providers-refresh-model-status') },
    );
  });

  it('keeps the bootstrap reasons for an empty catalog and for empty model lists', async () => {
    const empty = build({ empty: true, emptyModels: false, noStatus: false });

    await empty.service.onModuleInit();
    expect(empty.queue.add).toHaveBeenCalledWith(
      'opencode-providers.refresh',
      { reason: 'bootstrap' },
      expect.anything(),
    );
    expect(empty.catalog.hasNoModelStatus).not.toHaveBeenCalled();

    const emptyModels = build({ empty: false, emptyModels: true, noStatus: true });

    await emptyModels.service.onModuleInit();
    expect(emptyModels.queue.add).toHaveBeenCalledWith(
      'opencode-providers.refresh',
      { reason: 'bootstrap-empty-models' },
      expect.anything(),
    );
  });

  it('does nothing for a filled catalog with model statuses', async () => {
    const { queue, service } = build({ empty: false, emptyModels: false, noStatus: false });

    await service.onModuleInit();

    expect(queue.add).not.toHaveBeenCalled();
  });
});
