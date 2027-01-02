import type { ChartLine, MonitoringChart } from '@forepath/decabill/frontend/util-contributor-host';

import { ALERT_MANAGER_KEY } from '../constants/alert-manager.constants';
import { ALERT_SIGNAL_CHARTS, SUMMED_AGGREGATORS } from '../constants/alert-signals.constants';
import type { AlertThreshold } from '../types/alert-manager.types';

import { localizedRuleName } from './alert-rule-name.utils';

function line(entry: AlertThreshold, value: number, locale: string): ChartLine[] {
  return [
    { id: entry.ruleId, name: localizedRuleName(entry.name, entry.nameDe, locale), severity: entry.severity, value },
  ];
}

/** Lines of one Monitoring chart. */
export function metricThresholdLines(
  thresholds: readonly AlertThreshold[],
  source: { sourceType: string; sourceKey: string },
  chart: MonitoringChart,
  locale: string,
): ChartLine[] {
  return thresholds.flatMap((entry) => {
    const { dataset } = entry;

    if (dataset.kind === 'chart') {
      return dataset.sourceKey === source.sourceKey && dataset.chartKey === chart.key
        ? line(entry, entry.threshold, locale)
        : [];
    }

    if (dataset.kind !== 'signal') return [];

    const { charts, unit } = ALERT_SIGNAL_CHARTS[dataset.signal] ?? { charts: [], unit: 'percent' };

    // Other add-ons do not report the state of the server.
    if ((source.sourceType === 'addon' && source.sourceKey !== ALERT_MANAGER_KEY) || !charts.includes(chart.key)) {
      return [];
    }

    if (chart.unit === unit) return line(entry, entry.threshold, locale);

    // Used and total bytes instead of a share.
    const total = chart.series.find((series) => series.key === 'total')?.points.at(-1)?.[1];

    return unit === 'percent' && chart.unit === 'bytes' && total
      ? line(entry, (total * entry.threshold) / 100, locale)
      : [];
  });
}

/** Lines of one usage meter chart. */
export function meterThresholdLines(
  thresholds: readonly AlertThreshold[],
  meter: { key: string; aggregator: string },
  locale: string,
): ChartLine[] {
  if (SUMMED_AGGREGATORS.has(meter.aggregator)) return [];

  return thresholds.flatMap((entry) =>
    entry.dataset.kind === 'meter' && entry.dataset.measure === 'value' && entry.dataset.meterKey === meter.key
      ? line(entry, entry.threshold, locale)
      : [],
  );
}
