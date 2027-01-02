import { setup } from '../testing/alert-services.testing';

import { AlertManagerSummary } from './alert-manager.summary';

describe('AlertManagerSummary', () => {
  it('counts the running alerts of the service', async () => {
    const { check, incidentsRepository, setCpu } = setup();
    const summary = new AlertManagerSummary(incidentsRepository as never);
    const firing = async () => await summary.getServiceSummary({ subscriptionItemId: 'item-a' } as never);

    await expect(firing()).resolves.toEqual({ firing: 0 });
    setCpu(95);
    await check();
    await expect(firing()).resolves.toEqual({ firing: 1 });
  });
});
