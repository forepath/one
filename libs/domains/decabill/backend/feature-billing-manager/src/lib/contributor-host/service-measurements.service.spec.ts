import { ServiceMetricsService } from '../metrics/service-metrics.service';
import { MeterBillingService } from '../services/meter-billing.service';

import { ServiceMeasurementsService } from './service-measurements.service';

describe('ServiceMeasurementsService', () => {
  const metrics = { getMetrics: jest.fn().mockResolvedValue({ sources: ['source'] }) };
  const meters = { buildSubscriptionMeterSummaries: jest.fn().mockResolvedValue(['meter']) };
  const services = new Map<unknown, unknown>([
    [ServiceMetricsService, metrics],
    [MeterBillingService, meters],
  ]);
  const service = new ServiceMeasurementsService({ get: (type: unknown) => services.get(type) } as never);

  it('reads the charts of a service whoever owns it, from the wanted sources only', async () => {
    const wants = () => true;

    await expect(service.readCharts({ subscriptionId: 's', itemId: 'i' }, '24h', wants)).resolves.toEqual(['source']);
    expect(metrics.getMetrics).toHaveBeenCalledWith('s', 'i', { asAdmin: true }, '24h', wants);
  });

  it('reads the usage of the current period', async () => {
    const subscription = { id: 's' } as never;

    await expect(service.readMeters(subscription)).resolves.toEqual(['meter']);
    expect(meters.buildSubscriptionMeterSummaries).toHaveBeenCalledWith({ subscription });
  });
});
