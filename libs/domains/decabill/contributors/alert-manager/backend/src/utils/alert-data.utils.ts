import type {
  AlertSignal,
  MetricChart,
  MetricUnit,
  ServiceMetricsSource,
} from '@forepath/decabill/backend/util-contributor-host';

import { ALERT_ADDON_KEY } from '../constants/alert-manager.constants';
import {
  ALERT_MIN_SOURCE_WINDOW_MINUTES,
  ALERT_RATIO_CHARTS,
  ALERT_SIGNAL_SERIES,
} from '../constants/alert-signals.constants';
import type { AlertPoints } from '../types/alert-readings.types';

/** Points of a signal in the charts of one source; null when the source does not report it. */
export function signalPoints(charts: readonly MetricChart[], signal: AlertSignal): AlertPoints | null {
  for (const candidate of ALERT_SIGNAL_SERIES[signal]) {
    for (const chart of charts) {
      if (chart.unit !== candidate.unit || !candidate.charts.includes(chart.key)) continue;

      for (const key of candidate.series) {
        const series = chart.series.find((entry) => entry.key === key);

        if (series) return series.points;
      }
    }
  }

  for (const chart of charts) {
    if (chart.unit !== 'bytes' || !ALERT_RATIO_CHARTS[signal]?.includes(chart.key)) continue;

    const used = chart.series.find((entry) => entry.key === 'used');
    const total = chart.series.find((entry) => entry.key === 'total');

    if (used && total) return ratioPoints(used.points, total.points);
  }

  return null;
}

/** Share of `used` in `total` in percent. Totals rarely change: the latest one before a point counts. */
export function ratioPoints(used: AlertPoints, total: AlertPoints): AlertPoints {
  const out: AlertPoints = [];
  let index = 0;

  for (const [time, value] of used) {
    while (index + 1 < total.length && (total[index + 1]?.[0] ?? Infinity) <= time) index += 1;

    const size = total[index]?.[1] ?? 0;

    if (size > 0) out.push([time, Math.min(100, Math.max(0, (value / size) * 100))]);
  }

  return out;
}

export function pointsSince(
  points: AlertPoints,
  now: Date,
  windowMinutes: number,
  source: ServiceMetricsSource,
): AlertPoints {
  const from = now.getTime() - Math.max(windowMinutes, ALERT_MIN_SOURCE_WINDOW_MINUTES[source.sourceType]) * 60_000;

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
): AlertPoints | null {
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
): { points: AlertPoints; unit: MetricUnit } | null {
  const source = sources.find((entry) => entry.sourceKey === ref.sourceKey);
  const chart = source?.charts.find((entry) => entry.key === ref.chartKey);
  const series = chart?.series.find((entry) => entry.key === ref.seriesKey);

  return source && chart && series
    ? { points: pointsSince(series.points, now, windowMinutes, source), unit: chart.unit }
    : null;
}
