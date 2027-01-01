import type {
  MeterHistorySeries,
  MetricChart,
  ServiceMetricsSource,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { ApexAnnotations } from 'ng-apexcharts';

type AlertSignal =
  | 'cpu_percent'
  | 'memory_percent'
  | 'disk_percent'
  | 'load1'
  | 'load5'
  | 'load15'
  | 'network_in'
  | 'network_out';

/** Threshold of an active alert, as the API lists them. */
export interface AlertThreshold {
  ruleId: string;
  name: string;
  nameDe: string | null;
  severity: 'info' | 'warning' | 'danger';
  dataset:
    | { kind: 'signal'; signal: AlertSignal }
    | { kind: 'chart'; sourceKey: string; chartKey: string; seriesKey: string }
    | { kind: 'module'; moduleKey: string; datasetKey: string }
    | { kind: 'meter'; meterKey: string; measure: 'value' | 'included_percent' };
  threshold: number;
}

/** A horizontal line in the unit of the chart. */
export interface ThresholdLine {
  id: string;
  name: string;
  severity: AlertThreshold['severity'];
  value: number;
}

/** Charts that show a signal (the same mapping as the evaluation in the backend). */
const SIGNAL_CHARTS: Readonly<Record<AlertSignal, { charts: readonly string[]; unit: MetricChart['unit'] }>> = {
  cpu_percent: { charts: ['cpu'], unit: 'percent' },
  memory_percent: { charts: ['memory'], unit: 'percent' },
  disk_percent: { charts: ['disk', 'disk-usage'], unit: 'percent' },
  load1: { charts: ['load'], unit: 'load' },
  load5: { charts: ['load'], unit: 'load' },
  load15: { charts: ['load'], unit: 'load' },
  network_in: { charts: ['network', 'network-bandwidth'], unit: 'bytes_per_second' },
  network_out: { charts: ['network', 'network-bandwidth'], unit: 'bytes_per_second' },
};
/** Meters whose days or months add up: a line for the whole period would be wrong in their charts. */
const SUMMED_AGGREGATORS: ReadonlySet<string> = new Set(['sum', 'sum_positive_deltas']);
const LINE_COLORS: Readonly<Record<AlertThreshold['severity'], string>> = {
  info: 'var(--bs-info)',
  warning: 'var(--bs-warning)',
  danger: 'var(--bs-danger)',
};

/** Lines of one Monitoring chart. */
export function metricThresholdLines(
  thresholds: readonly AlertThreshold[],
  source: Pick<ServiceMetricsSource, 'sourceType' | 'sourceKey'>,
  chart: MetricChart,
  locale: string,
): ThresholdLine[] {
  return thresholds.flatMap((entry) => {
    const { dataset } = entry;

    if (dataset.kind === 'chart') {
      return dataset.sourceKey === source.sourceKey && dataset.chartKey === chart.key
        ? line(entry, entry.threshold, locale)
        : [];
    }

    if (dataset.kind !== 'signal') return [];

    const { charts, unit } = SIGNAL_CHARTS[dataset.signal] ?? { charts: [], unit: 'percent' };

    // Other add-ons do not report the state of the server.
    if ((source.sourceType === 'addon' && source.sourceKey !== 'alert-manager') || !charts.includes(chart.key)) {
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
  meter: Pick<MeterHistorySeries, 'key' | 'aggregator'>,
  locale: string,
): ThresholdLine[] {
  if (SUMMED_AGGREGATORS.has(meter.aggregator)) return [];

  return thresholds.flatMap((entry) =>
    entry.dataset.kind === 'meter' && entry.dataset.measure === 'value' && entry.dataset.meterKey === meter.key
      ? line(entry, entry.threshold, locale)
      : [],
  );
}

export function thresholdAnnotations(lines: readonly ThresholdLine[]): ApexAnnotations {
  return {
    yaxis: lines.map((entry) => ({
      id: entry.id,
      y: entry.value,
      borderColor: LINE_COLORS[entry.severity],
      strokeDashArray: 4,
      label: {
        text: entry.name,
        position: 'left',
        textAnchor: 'start',
        borderWidth: 0,
        style: { background: 'transparent', color: LINE_COLORS[entry.severity] },
      },
    })),
  };
}

/** Upper end of the axis that keeps a line above all values visible. */
export function maxWithLines(max: number, lines: readonly ThresholdLine[]): number {
  const highest = Math.max(0, ...lines.map((entry) => entry.value));

  return highest >= max ? highest * 1.1 : max;
}

function line(entry: AlertThreshold, value: number, locale: string): ThresholdLine[] {
  const name = (locale.toLowerCase().startsWith('de') && entry.nameDe) || entry.name;

  return [{ id: entry.ruleId, name, severity: entry.severity, value }];
}
