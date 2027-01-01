import type {
  AlertChannel,
  AlertIncident,
  AlertPreset,
  AlertRule,
  AlertServiceOverview,
  AlertServiceRow,
} from './alert-manager.types';

/** Test data of the specs in this folder. */
export const RULE: AlertRule = {
  id: 'rule-1',
  origin: 'own',
  originName: null,
  presetId: null,
  name: 'CPU high',
  nameDe: null,
  severity: 'warning',
  condition: {
    type: 'metric',
    dataset: { kind: 'signal', signal: 'cpu_percent' },
    aggregation: 'avg',
    windowMinutes: 15,
    comparator: 'gt',
    threshold: 90,
    forMinutes: 5,
  },
  unit: 'percent',
  channelIds: null,
  reminderMinutes: null,
  enabled: true,
  enabledOverride: false,
  mutedUntil: null,
  state: 'ok',
  lastValue: 12,
  lastEvaluatedAt: '2026-12-31T10:00:00.000Z',
};

export const CHANNEL: AlertChannel = {
  id: 'channel-1',
  userId: 'user-1',
  kind: 'webhook',
  name: 'Ops',
  address: 'https://hooks.example.com/…',
  isDefault: false,
  enabled: true,
  sendResolved: true,
  confirmed: true,
  lastStatus: null,
  lastError: null,
  lastSentAt: null,
  pausedUntil: null,
  createdAt: '2026-12-31T10:00:00.000Z',
};

export const PRESET: AlertPreset = {
  id: 'preset-1',
  userId: 'user-1',
  provided: false,
  editable: true,
  name: 'Web server',
  description: null,
  rules: [
    {
      id: 'preset-rule-1',
      name: 'CPU high',
      severity: 'warning',
      condition: RULE.condition as Extract<AlertRule['condition'], { type: 'metric' }>,
      channelIds: null,
      reminderMinutes: null,
      enabled: true,
    },
  ],
  services: [
    {
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      serviceName: 'web-1',
      userId: 'user-1',
      updateAvailable: true,
      overrides: 1,
    },
  ],
  updatedAt: '2026-12-31T10:00:00.000Z',
};

export const SERVICES: AlertServiceRow[] = [
  { subscriptionId: 'sub-1', itemId: 'item-1', serviceName: 'web-1', userId: 'user-1', suspended: false },
  { subscriptionId: 'sub-2', itemId: 'item-2', serviceName: 'web-2', userId: 'user-1', suspended: false },
];

export const OVERVIEW: AlertServiceOverview = {
  subscriptionId: 'sub-1',
  itemId: 'item-1',
  serviceName: 'web-1',
  suspended: false,
  rules: [RULE],
  presets: [{ presetId: 'preset-1', name: 'Web server', provided: false, updateAvailable: true, overrides: 1 }],
  channels: [CHANNEL],
  availablePresets: [{ id: 'preset-2', name: 'Database', provided: true }],
  hostMetrics: { source: 'node-agent', lastCollectedAt: '2026-12-31T10:00:00.000Z' },
  maxRules: 50,
};

export const INCIDENT: AlertIncident = {
  id: 'incident-1',
  userId: 'user-1',
  subscriptionId: 'sub-1',
  itemId: 'item-1',
  serviceName: 'web-1',
  ruleId: 'rule-1',
  ruleName: 'CPU high',
  ruleNameDe: 'CPU hoch',
  severity: 'danger',
  status: 'firing',
  value: 97,
  threshold: 90,
  unit: 'percent',
  startedAt: '2026-12-31T10:00:00.000Z',
  resolvedAt: null,
  endReason: null,
  messages: [],
};
