import type { MetricUnit } from '@forepath/decabill/frontend/data-access-billing-console';

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

export function formatMetricBytes(value: number): string {
  let size = Math.max(0, value);
  let index = 0;

  while (size >= 1024 && index < BYTE_UNITS.length - 1) {
    size /= 1024;
    index += 1;
  }

  return `${size >= 100 || index === 0 ? size.toFixed(0) : size.toFixed(1)} ${BYTE_UNITS[index]}`;
}

function compact(value: number): string {
  const abs = Math.abs(value);

  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;

  if (abs >= 1_000) return `${(value / 1_000).toFixed(1)}k`;

  return abs >= 10 || abs === 0 ? value.toFixed(0) : value.toFixed(2);
}

function formatMetricSeconds(value: number): string {
  if (value < 60) return `${value.toFixed(0)} s`;

  return value < 3600 ? `${(value / 60).toFixed(1)} min` : `${(value / 3600).toFixed(1)} h`;
}

/** Axis / tooltip label of a value in the chart's unit. */
export function formatMetricValue(unit: MetricUnit, value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '-';

  switch (unit) {
    case 'percent':
      return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)}%`;
    case 'bytes':
      return formatMetricBytes(value);
    case 'bytes_per_second':
      return `${formatMetricBytes(value)}/s`;
    case 'ops_per_second':
    case 'packets_per_second':
      return `${compact(value)}/s`;
    case 'load':
      return value.toFixed(2);
    case 'seconds':
      return formatMetricSeconds(value);
    default:
      return compact(value);
  }
}
