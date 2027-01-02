import type { AlertAggregation, AlertComparator, AlertDatasetRef, AlertSeverity } from './alert-manager.types';

export type AlertReceivers = 'default' | 'selected' | 'none';

export interface AlertRuleForm {
  /** Rules of a preset that exist already. */
  id?: string;
  name: string;
  severity: AlertSeverity;
  dataset: AlertDatasetRef;
  /** Unit of the dataset; the thresholds below are entered in megabytes for bytes. */
  unit: string | null;
  aggregation: AlertAggregation;
  windowMinutes: string | number;
  comparator: AlertComparator;
  threshold: string | number;
  recoveryThreshold: string | number;
  forMinutes: string | number;
  noData: 'ignore' | 'alert';
  receivers: AlertReceivers;
  channelIds: string[];
  reminderMinutes: string | number;
  enabled: boolean;
}

/** Group of values in the select of a form. */
export interface AlertDatasetGroup {
  label: string;
  options: Array<{ key: string; label: string }>;
}
