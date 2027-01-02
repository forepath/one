import type {
  MetricChart,
  MetricSample,
  MetricSamplesApi,
  MetricSampleTarget,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { AddonMetricSamplesRepository } from './addon-metric-samples.repository';
import { chartsFromSamples } from './metric-charts.utils';

/** Values that contributors measure, stored with those of the script add-ons. */
@Injectable()
export class MetricSamplesService implements MetricSamplesApi {
  constructor(private readonly samplesRepository: AddonMetricSamplesRepository) {}

  async addSamples(
    { subscriptionId, itemId, subscriptionAddonId }: MetricSampleTarget,
    samples: readonly MetricSample[],
  ): Promise<void> {
    await this.samplesRepository.insertMany(
      samples.map((sample) => ({ ...sample, subscriptionId, itemId, subscriptionAddonId })),
    );
  }

  async findCharts(
    { itemId, subscriptionAddonId }: Pick<MetricSampleTarget, 'itemId' | 'subscriptionAddonId'>,
    from: Date,
    to: Date,
  ): Promise<MetricChart[] | null> {
    const samples = (await this.samplesRepository.findInWindow(subscriptionAddonId, from, to)).filter(
      (sample) => sample.itemId === itemId,
    );

    return samples.length > 0 ? chartsFromSamples(samples) : null;
  }
}
