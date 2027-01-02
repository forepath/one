import { type MetricChart, sanitizeMetricCharts } from '@forepath/decabill/backend/util-contributor-host';

import type { AddonMetricSampleEntity } from './addon-metric-sample.entity';

/** Script add-on samples (one row per series and run) as standard charts. */
export function chartsFromSamples(samples: AddonMetricSampleEntity[]): MetricChart[] {
  const charts = new Map<string, MetricChart & { seriesMap: Map<string, Array<[number, number]>> }>();

  for (const sample of samples) {
    let chart = charts.get(sample.chartKey);

    if (!chart) {
      chart = {
        key: sample.chartKey,
        title: sample.chartTitle,
        unit: sample.unit as never,
        series: [],
        seriesMap: new Map(),
      };
      charts.set(sample.chartKey, chart);
    }

    chart.title = sample.chartTitle;

    if (!chart.seriesMap.has(sample.seriesKey)) {
      chart.seriesMap.set(sample.seriesKey, []);
      chart.series.push({ key: sample.seriesKey, label: sample.seriesLabel, points: [] });
    }

    chart.seriesMap.get(sample.seriesKey)?.push([sample.collectedAt.getTime(), sample.value]);
  }

  return sanitizeMetricCharts(
    [...charts.values()].map(({ seriesMap, ...chart }) => ({
      ...chart,
      series: chart.series.map((series) => ({ ...series, points: seriesMap.get(series.key) ?? [] })),
    })),
  );
}
