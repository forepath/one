import type { AlertSignal, ServiceMetricsSource } from '@forepath/decabill/backend/util-contributor-host';

import type { AlertSignalSeries } from '../types/alert-signals.types';

import { ALERT_ADDON_KEY } from './alert-manager.constants';

/** Source keys whose values are stored by Decabill (no remote call). */
export const STORED_SIGNAL_SOURCES = ['node-agent', ALERT_ADDON_KEY] as const;

/**
 * Samples arrive every few minutes at best: shorter windows are widened to what the source delivers, so a rule never
 * flips to "no data" between two samples.
 */
export const ALERT_MIN_SOURCE_WINDOW_MINUTES: Readonly<Record<ServiceMetricsSource['sourceType'], number>> = {
  'node-agent': 5,
  addon: 12,
  provider: 15,
};

/** Where sources keep a signal: chart and series keys differ between the node agent and the providers. */
export const ALERT_SIGNAL_SERIES: Readonly<Record<AlertSignal, readonly AlertSignalSeries[]>> = {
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
export const ALERT_RATIO_CHARTS: Partial<Record<AlertSignal, readonly string[]>> = {
  memory_percent: ['memory'],
  disk_percent: ['disk', 'disk-usage'],
};
