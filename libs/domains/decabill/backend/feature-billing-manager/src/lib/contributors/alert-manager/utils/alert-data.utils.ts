import type { AlertSignal } from '../../../metrics/alert-rules.types';
import type { MetricChart, MetricUnit, ServiceMetricsSource } from '../../../metrics/service-metrics.types';
import { ALERT_ADDON_KEY } from '../constants/alert-manager.constants';

export type Points = Array<[number, number]>;

/** Source keys whose values are stored by Decabill (no remote call). */
export const STORED_SIGNAL_SOURCES = ['node-agent', ALERT_ADDON_KEY] as const;

/**
 * Samples arrive every few minutes at best: shorter windows are widened to what the source delivers, so a rule never
 * flips to "no data" between two samples.
 */
const MIN_WINDOW_MINUTES: Readonly<Record<ServiceMetricsSource['sourceType'], number>> = {
  'node-agent': 5,
  addon: 12,
  provider: 15,
};

interface SignalSeries {
  charts: readonly string[];
  unit: MetricUnit;
  series: readonly string[];
}

/** Where sources keep a signal: chart and series keys differ between the node agent and the providers. */
const SIGNAL_SERIES: Readonly<Record<AlertSignal, readonly SignalSeries[]>> = {
  cpu_percent: [{ charts: ['cpu'], unit: 'percent', series: ['usage', 'cpu', 'used'] }],
  memory_percent: [{ charts: ['memory'], unit: 'percent', series: ['used', 'memory', 'usage'] }],
  disk_percent: [{ charts: ['disk', 'disk-usage'], unit: 'percent', series: ['used', 'disk', 'usage'] }],
  load1: [{ charts: ['load'], unit: 'load', series: ['load1'] }],
  load5: [{ charts: ['load'], unit: 'load', series: ['load5'] }],
  load15: [{ charts: ['load'], unit: 'load', series: ['load15'] }],
  network_in: [{ charts: ['network', 'network-bandwidth'], unit: 'bytes_per_second', series: ['rx', 'in'] }],
  network_out: [{ charts: ['network', 'network-bandwidth'], unit: 'bytes_per_second', series: ['tx', 'out'] }],
};
/** Signals a source can report as used and total bytes instead of a share. */
const RATIO_CHARTS: Partial<Record<AlertSignal, readonly string[]>> = {
  memory_percent: ['memory'],
  disk_percent: ['disk', 'disk-usage'],
};

/** Points of a signal in the charts of one source; null when the source does not report it. */
export function signalPoints(charts: readonly MetricChart[], signal: AlertSignal): Points | null {
  for (const candidate of SIGNAL_SERIES[signal]) {
    for (const chart of charts) {
      if (chart.unit !== candidate.unit || !candidate.charts.includes(chart.key)) continue;

      for (const key of candidate.series) {
        const series = chart.series.find((entry) => entry.key === key);

        if (series) return series.points;
      }
    }
  }

  for (const chart of charts) {
    if (chart.unit !== 'bytes' || !RATIO_CHARTS[signal]?.includes(chart.key)) continue;

    const used = chart.series.find((entry) => entry.key === 'used');
    const total = chart.series.find((entry) => entry.key === 'total');

    if (used && total) return ratioPoints(used.points, total.points);
  }

  return null;
}

/** Share of `used` in `total` in percent. Totals rarely change: the latest one before a point counts. */
export function ratioPoints(used: Points, total: Points): Points {
  const out: Points = [];
  let index = 0;

  for (const [time, value] of used) {
    while (index + 1 < total.length && (total[index + 1]?.[0] ?? Infinity) <= time) index += 1;

    const size = total[index]?.[1] ?? 0;

    if (size > 0) out.push([time, Math.min(100, Math.max(0, (value / size) * 100))]);
  }

  return out;
}

export function pointsSince(points: Points, now: Date, windowMinutes: number, source: ServiceMetricsSource): Points {
  const from = now.getTime() - Math.max(windowMinutes, MIN_WINDOW_MINUTES[source.sourceType]) * 60_000;

  return points.filter(([time]) => time >= from && time <= now.getTime());
}

/**
 * Best source of a signal with values in the window: node agent, own samples of the add-on, provider. Null when no
 * source has values.
 */
export function resolveSignal(
  sources: readonly ServiceMetricsSource[],
  signal: AlertSignal,
  now: Date,
  windowMinutes: number,
): Points | null {
  for (const source of orderedSignalSources(sources)) {
    const points = signalPoints(source.charts, signal);
    const recent = points ? pointsSince(points, now, windowMinutes, source) : [];

    if (recent.length > 0) return recent;
  }

  return null;
}

export function orderedSignalSources(sources: readonly ServiceMetricsSource[]): ServiceMetricsSource[] {
  const rank = (source: ServiceMetricsSource): number => {
    if (source.sourceType === 'node-agent') return 0;

    if (source.sourceType === 'addon') return source.sourceKey === ALERT_ADDON_KEY ? 1 : -1;

    return 2;
  };

  return sources.filter((source) => rank(source) >= 0).sort((a, b) => rank(a) - rank(b));
}

export function chartPoints(
  sources: readonly ServiceMetricsSource[],
  ref: { sourceKey: string; chartKey: string; seriesKey: string },
  now: Date,
  windowMinutes: number,
): { points: Points; unit: MetricUnit } | null {
  const source = sources.find((entry) => entry.sourceKey === ref.sourceKey);
  const chart = source?.charts.find((entry) => entry.key === ref.chartKey);
  const series = chart?.series.find((entry) => entry.key === ref.seriesKey);

  return source && chart && series
    ? { points: pointsSince(series.points, now, windowMinutes, source), unit: chart.unit }
    : null;
}
