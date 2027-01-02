const METRIC_UNITS: ReadonlySet<string> = new Set([
  'percent',
  'bytes',
  'bytes_per_second',
  'ops_per_second',
  'packets_per_second',
  'count',
  'seconds',
  'load',
]);
const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

function formatBytes(value: number): string {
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

function formatSeconds(value: number): string {
  if (value < 60) return `${value.toFixed(0)} s`;

  return value < 3600 ? `${(value / 60).toFixed(1)} min` : `${(value / 3600).toFixed(1)} h`;
}

/** The same words as at the charts of the console. */
function formatMetric(unit: string, value: number): string {
  if (!Number.isFinite(value)) return '-';

  switch (unit) {
    case 'percent':
      return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)}%`;
    case 'bytes':
      return formatBytes(value);
    case 'bytes_per_second':
      return `${formatBytes(value)}/s`;
    case 'ops_per_second':
    case 'packets_per_second':
      return `${compact(value)}/s`;
    case 'load':
      return value.toFixed(2);
    case 'seconds':
      return formatSeconds(value);
    default:
      return compact(value);
  }
}

/** Value in the unit of its dataset; other units are labels of usage meters. */
export function alertValueText(value: number | null, unit: string | null): string {
  if (value === null) return '';

  if (unit && METRIC_UNITS.has(unit)) return formatMetric(unit, value);

  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);

  return unit ? `${number} ${unit}` : number;
}
