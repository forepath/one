import { DECLARED, NOW } from '../testing/alert-fixtures.testing';
import { setup } from '../testing/alert-services.testing';

import { AlertDatasetsService } from './alert-datasets.service';

describe('AlertDatasetsService', () => {
  it('offers the predefined rules of the provider, and leaves out what it cannot use', () => {
    const service = new AlertDatasetsService(
      { get: () => undefined } as never,
      {
        find: () => ({
          displayName: 'Hetzner',
          alertRules: [DECLARED, { ...DECLARED, key: 'Not valid' }],
          hasServerMetrics: true,
        }),
      },
      {} as never,
    );

    expect(
      service.declaredRules({ item: { configSnapshot: { provider: 'hetzner' } }, addons: [] } as never),
    ).toMatchObject([{ originKey: 'provider:hetzner:cpu-high', originName: 'Hetzner' }]);
  });

  it('goes on without an add-on that does not answer', async () => {
    const { access, datasets, modules } = setup();

    Object.assign(modules['example'] ?? {}, { alertDatasets: { list: async () => Promise.reject(new Error('down')) } });
    await expect(datasets.catalog((await access.find('sub-item-a', 'item-a')) as never, NOW)).resolves.toEqual([]);
  });
});
