import { expectOneTenant } from '../testing/alert-tables.testing';

import { AlertHostSamplesRepository } from './alert-host-samples.repository';

const NOW = new Date('2026-12-31T10:00:00.000Z');

describe('AlertHostSamplesRepository', () => {
  it('stays within the tenant', async () => {
    await expectOneTenant((repository) => {
      const rows = new AlertHostSamplesRepository(repository);

      return [
        () => rows.addSample('i', NOW, {} as never),
        () => rows.listInRange('i', NOW, NOW),
        () => rows.deleteSamplesBefore(NOW),
      ];
    });
  });
});
