import { NOW } from '../testing/alert-fixtures.testing';
import { setup } from '../testing/alert-services.testing';

import { AlertManagerCharts } from './alert-manager.charts';

describe('AlertManagerCharts', () => {
  it('shows the collected values as charts', async () => {
    const { samples, samplesRepository } = setup();
    const contribution = new AlertManagerCharts(samplesRepository as never);
    const charts = async () =>
      (await contribution.getMetrics({ subscriptionItemId: 'item-a' } as never, { from: NOW, to: NOW } as never)).map(
        ({ key }) => key,
      );

    await expect(charts()).resolves.toEqual([]);
    samples.push({ collectedAt: NOW, metrics: { at: NOW.getTime(), cpuPercent: 5 } } as never);
    await expect(charts()).resolves.toContain('cpu');
  });
});
