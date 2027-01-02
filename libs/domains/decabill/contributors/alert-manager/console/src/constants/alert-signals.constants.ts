import type { AlertSignal } from '../types/alert-manager.types';

export const ALERT_SIGNAL_UNITS: Readonly<Record<AlertSignal, string>> = {
  cpu_percent: 'percent',
  memory_percent: 'percent',
  disk_percent: 'percent',
  load1: 'load',
  load5: 'load',
  load15: 'load',
  network_in: 'bytes_per_second',
  network_out: 'bytes_per_second',
};

/** Charts that show a signal (the same mapping as the evaluation in the backend). */
export const ALERT_SIGNAL_CHARTS: Readonly<Record<AlertSignal, { charts: readonly string[]; unit: string }>> = {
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
export const SUMMED_AGGREGATORS: ReadonlySet<string> = new Set(['sum', 'sum_positive_deltas']);
