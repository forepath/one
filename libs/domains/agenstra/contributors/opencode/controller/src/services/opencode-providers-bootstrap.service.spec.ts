import { opencodeProvidersRefreshTarget } from '../constants/opencode-providers.constants';

import { OpencodeProvidersBootstrapService } from './opencode-providers-bootstrap.service';

describe('OpencodeProvidersBootstrapService', () => {
  function build(state: { empty: boolean; emptyModels: boolean; noStatus: boolean }) {
    const catalog = {
      isEmpty: jest.fn().mockResolvedValue(state.empty),
      hasOnlyEmptyModels: jest.fn().mockResolvedValue(state.emptyModels),
      hasNoModelStatus: jest.fn().mockResolvedValue(state.noStatus),
    };
    const jobs = { enqueue: jest.fn().mockResolvedValue(undefined) };

    return { catalog, jobs, service: new OpencodeProvidersBootstrapService(catalog as never, jobs as never) };
  }

  it('refreshes once when the stored catalog predates model statuses', async () => {
    const { jobs, service } = build({ empty: false, emptyModels: false, noStatus: true });

    await service.onModuleInit();

    expect(jobs.enqueue).toHaveBeenCalledWith(
      opencodeProvidersRefreshTarget,
      { reason: 'bootstrap-model-status' },
      { id: ['coordinator', 'opencode-providers-refresh-model-status'] },
    );
  });

  it('keeps the bootstrap reasons for an empty catalog and for empty model lists', async () => {
    const empty = build({ empty: true, emptyModels: false, noStatus: false });

    await empty.service.onModuleInit();
    expect(empty.jobs.enqueue).toHaveBeenCalledWith(
      opencodeProvidersRefreshTarget,
      { reason: 'bootstrap' },
      expect.anything(),
    );
    expect(empty.catalog.hasNoModelStatus).not.toHaveBeenCalled();

    const emptyModels = build({ empty: false, emptyModels: true, noStatus: true });

    await emptyModels.service.onModuleInit();
    expect(emptyModels.jobs.enqueue).toHaveBeenCalledWith(
      opencodeProvidersRefreshTarget,
      { reason: 'bootstrap-empty-models' },
      expect.anything(),
    );
  });

  it('does nothing for a filled catalog with model statuses', async () => {
    const { jobs, service } = build({ empty: false, emptyModels: false, noStatus: false });

    await service.onModuleInit();

    expect(jobs.enqueue).not.toHaveBeenCalled();
  });
});
