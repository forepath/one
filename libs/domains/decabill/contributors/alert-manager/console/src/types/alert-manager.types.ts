export type AlertSeverity = 'info' | 'warning' | 'danger';
export type AlertAggregation = 'avg' | 'max' | 'min' | 'last';
export type AlertComparator = 'gt' | 'gte' | 'lt' | 'lte';
export type AlertSignal =
  | 'cpu_percent'
  | 'memory_percent'
  | 'disk_percent'
  | 'load1'
  | 'load5'
  | 'load15'
  | 'network_in'
  | 'network_out';

export type AlertDatasetRef =
  | { kind: 'signal'; signal: AlertSignal }
  | { kind: 'chart'; sourceKey: string; chartKey: string; seriesKey: string }
  | { kind: 'module'; moduleKey: string; datasetKey: string }
  | { kind: 'meter'; meterKey: string; measure: 'value' | 'included_percent' };

export interface AlertMetricCondition {
  type: 'metric';
  dataset: AlertDatasetRef;
  aggregation: AlertAggregation;
  windowMinutes: number;
  comparator: AlertComparator;
  threshold: number;
  forMinutes: number;
  recoveryThreshold?: number;
  noData?: 'ignore' | 'alert';
}

export type AlertCondition = AlertMetricCondition | { type: 'notice'; code: string };

export interface AlertRuleInput {
  name: string;
  severity: AlertSeverity;
  condition: AlertMetricCondition;
  /** Null: the default channel; empty: no message. */
  channelIds: string[] | null;
  reminderMinutes: number | null;
  enabled: boolean;
}

export type AlertRuleOrigin = 'predefined' | 'preset' | 'own';
export type AlertRuleState = 'ok' | 'pending' | 'firing';

export interface AlertRule {
  id: string;
  origin: AlertRuleOrigin;
  originName: string | null;
  presetId: string | null;
  name: string;
  nameDe: string | null;
  severity: AlertSeverity;
  condition: AlertCondition;
  unit: string | null;
  channelIds: string[] | null;
  reminderMinutes: number | null;
  enabled: boolean;
  enabledOverride: boolean;
  mutedUntil: string | null;
  state: AlertRuleState;
  lastValue: number | null;
  lastEvaluatedAt: string | null;
}

export type AlertChannelKind = 'login_email' | 'email' | 'webhook' | 'slack' | 'discord' | 'teams';
export type AlertDeliveryStatus = 'queued' | 'sent' | 'failed' | 'skipped';

export interface AlertChannel {
  id: string;
  userId: string;
  kind: AlertChannelKind;
  name: string;
  address: string | null;
  isDefault: boolean;
  enabled: boolean;
  sendResolved: boolean;
  confirmed: boolean;
  lastStatus: AlertDeliveryStatus | null;
  lastError: string | null;
  lastSentAt: string | null;
  /** No alerts are sent until then because several messages in a row failed. */
  pausedUntil: string | null;
  createdAt: string;
  /** Webhooks: only in the answer that created it. */
  signingSecret?: string;
}

export interface AlertChannelInput {
  kind?: AlertChannelKind;
  name?: string;
  email?: string;
  url?: string;
  enabled?: boolean;
  sendResolved?: boolean;
  userId?: string;
}

export interface AlertServicePreset {
  presetId: string;
  name: string;
  provided: boolean;
  updateAvailable: boolean;
  overrides: number;
}

export interface AlertServiceOverview {
  subscriptionId: string;
  itemId: string;
  serviceName: string;
  suspended: boolean;
  rules: AlertRule[];
  presets: AlertServicePreset[];
  channels: AlertChannel[];
  availablePresets: Array<{ id: string; name: string; provided: boolean }>;
  hostMetrics: { source: 'node-agent' | 'collected'; lastCollectedAt: string } | null;
  maxRules: number;
}

export interface AlertDataset {
  ref: AlertDatasetRef;
  label: string;
  group: string | null;
  unit: string | null;
  current: number | null;
}

export interface AlertServiceRow {
  subscriptionId: string;
  itemId: string;
  serviceName: string;
  userId: string;
  suspended: boolean;
}

export interface AlertPresetRule extends AlertRuleInput {
  id: string;
}

export interface AlertPresetService {
  subscriptionId: string;
  itemId: string;
  serviceName: string;
  userId: string;
  updateAvailable: boolean;
  overrides: number;
}

export interface AlertPreset {
  id: string;
  /** Null: provided to every customer. */
  userId: string | null;
  provided: boolean;
  editable: boolean;
  name: string;
  description: string | null;
  rules: AlertPresetRule[];
  services: AlertPresetService[];
  updatedAt: string;
}

export interface AlertPresetInput {
  name: string;
  description: string | null;
  rules: Array<AlertRuleInput & { id?: string }>;
  userId?: string;
}

export interface AlertIncident {
  id: string;
  userId: string;
  subscriptionId: string;
  itemId: string;
  serviceName: string;
  ruleId: string | null;
  ruleName: string;
  ruleNameDe: string | null;
  severity: AlertSeverity;
  status: 'firing' | 'resolved';
  value: number | null;
  threshold: number | null;
  unit: string | null;
  startedAt: string;
  resolvedAt: string | null;
  endReason: string | null;
  messages: Array<{
    channelId: string;
    kind: 'triggered' | 'resolved' | 'reminder' | 'test';
    status: AlertDeliveryStatus;
    error: string | null;
    createdAt: string;
  }>;
}

export interface AlertIncidentPage {
  items: AlertIncident[];
  total: number;
}

/** A service as the API addresses it. */
export interface AlertServiceRef {
  subscriptionId: string;
  itemId: string;
}

export interface AlertIncidentQuery {
  itemId?: string | null;
  userId?: string | null;
  status?: string;
  limit: number;
  offset: number;
}

/** Threshold of an active alert, as the API lists them. */
export interface AlertThreshold {
  ruleId: string;
  name: string;
  nameDe: string | null;
  severity: AlertSeverity;
  dataset: AlertDatasetRef;
  threshold: number;
}
