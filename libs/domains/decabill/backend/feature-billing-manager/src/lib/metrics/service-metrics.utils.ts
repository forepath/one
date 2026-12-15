import {
  METRIC_RANGES,
  METRIC_UNITS,
  type MetricChart,
  type MetricQuery,
  type MetricRange,
  type MetricSeries,
  type MetricUnit,
} from './service-metrics.types';

export const MAX_METRIC_CHARTS = 12;
export const MAX_METRIC_SERIES = 8;
/** Points per series sent to the console (longer series are downsampled by averaging). */
export const MAX_METRIC_POINTS = 360;
const MAX_TEXT = 80;
const KEY_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const RANGE_SECONDS: Record<MetricRange, number> = {
  '1h': 3600,
  '24h': 86_400,
  '7d': 604_800,
  '30d': 2_592_000,
};

export function isMetricRange(value: unknown): value is MetricRange {
  return typeof value === 'string' && (METRIC_RANGES as readonly string[]).includes(value);
}

export function isMetricUnit(value: unknown): value is MetricUnit {
  return typeof value === 'string' && (METRIC_UNITS as readonly string[]).includes(value);
}

/** Window ending now with a step that yields about 180 points (at least 60 s). */
export function buildMetricQuery(range: MetricRange, now = new Date()): MetricQuery {
  const seconds = RANGE_SECONDS[range];

  return {
    range,
    from: new Date(now.getTime() - seconds * 1000),
    to: now,
    stepSeconds: Math.max(60, Math.round(seconds / 180)),
  };
}

function text(value: unknown, fallback: string): string {
  const raw = typeof value === 'string' ? value.trim() : '';

  // eslint-disable-next-line no-control-regex
  return (raw || fallback).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, MAX_TEXT);
}

/** Averages neighbouring points so a series has at most `max` points. */
export function downsamplePoints(points: Array<[number, number]>, max = MAX_METRIC_POINTS): Array<[number, number]> {
  if (points.length <= max) {
    return points;
  }

  const bucket = Math.ceil(points.length / max);
  const out: Array<[number, number]> = [];

  for (let i = 0; i < points.length; i += bucket) {
    const slice = points.slice(i, i + bucket);
    const value = slice.reduce((sum, [, v]) => sum + v, 0) / slice.length;

    out.push([slice[slice.length - 1]?.[0] ?? 0, value]);
  }

  return out;
}

/**
 * Validates charts from any source (provider modules, plugins, script output): unknown units / keys are dropped,
 * values must be finite, points are sorted, clamped to the query window and downsampled. Never throws.
 */
export function sanitizeMetricCharts(raw: unknown, query?: Pick<MetricQuery, 'from' | 'to'>): MetricChart[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const from = query?.from.getTime() ?? Number.NEGATIVE_INFINITY;
  const to = query?.to.getTime() ?? Number.POSITIVE_INFINITY;
  const charts: MetricChart[] = [];
  const chartKeys = new Set<string>();

  for (const candidate of raw.slice(0, MAX_METRIC_CHARTS * 2)) {
    if (!candidate || typeof candidate !== 'object') continue;

    const chart = candidate as Record<string, unknown>;
    const key = typeof chart['key'] === 'string' ? chart['key'].trim().toLowerCase() : '';

    if (!KEY_PATTERN.test(key) || chartKeys.has(key) || !isMetricUnit(chart['unit'])) continue;

    const series: MetricSeries[] = [];
    const seriesKeys = new Set<string>();

    for (const rawSeries of Array.isArray(chart['series']) ? chart['series'].slice(0, MAX_METRIC_SERIES) : []) {
      if (!rawSeries || typeof rawSeries !== 'object') continue;

      const s = rawSeries as Record<string, unknown>;
      const seriesKey = typeof s['key'] === 'string' ? s['key'].trim().toLowerCase() : '';

      if (!KEY_PATTERN.test(seriesKey) || seriesKeys.has(seriesKey)) continue;

      const points: Array<[number, number]> = [];

      for (const point of Array.isArray(s['points']) ? s['points'] : []) {
        if (!Array.isArray(point) || point.length < 2) continue;

        const ts = Number(point[0]);
        const value = Number(point[1]);

        if (Number.isFinite(ts) && Number.isFinite(value) && ts >= from && ts <= to) {
          points.push([ts, value]);
        }
      }

      points.sort((a, b) => a[0] - b[0]);
      seriesKeys.add(seriesKey);
      series.push({ key: seriesKey, label: text(s['label'], seriesKey), points: downsamplePoints(points) });
    }

    if (series.length === 0) continue;

    chartKeys.add(key);
    charts.push({ key, title: text(chart['title'], key), unit: chart['unit'], series });

    if (charts.length >= MAX_METRIC_CHARTS) break;
  }

  return charts;
}

/** Message safe to show to customers for a failing source (no provider details). */
export const METRICS_SOURCE_UNAVAILABLE = 'Metrics are not available right now';
