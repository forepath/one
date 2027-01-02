import { NOW } from '../testing/alert-fixtures.testing';

import { AlertHostSamplesJob } from './alert-host-samples.job';

describe('AlertHostSamplesJob', () => {
  it('collects for the tenant at the time of the run', async () => {
    const collectTenant = jest.fn();

    await new AlertHostSamplesJob({ collectTenant } as never).run({ now: NOW } as never);
    expect(collectTenant).toHaveBeenCalledWith(NOW);
  });
});
