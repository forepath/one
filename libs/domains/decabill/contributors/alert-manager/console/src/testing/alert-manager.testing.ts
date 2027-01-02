import type { EnvironmentProviders, Provider } from '@angular/core';
import { provideRouter } from '@angular/router';
import { CLIPBOARD, NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideStore } from '@ngrx/store';
import { of } from 'rxjs';

import { ALERT_MANAGER_STATE } from '../constants/alert-manager-state.constants';
import { AlertManagerService } from '../services/alert-manager.service';
import type {
  AlertChannel,
  AlertIncident,
  AlertPreset,
  AlertRule,
  AlertServiceOverview,
  AlertServiceRow,
} from '../types/alert-manager.types';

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

export type AlertMocks = Record<string, jest.Mock>;

/** Answers of the API, changed by the specs where needed. */
export const createAlertService = (mocks: AlertMocks = {}): AlertMocks => ({
  getOverview: jest.fn(() => of(OVERVIEW)),
  listDatasets: jest.fn(() => of([])),
  listServices: jest.fn(() => of(SERVICES)),
  listChannels: jest.fn(() => of([CHANNEL])),
  listPresets: jest.fn(() => of([PRESET])),
  listIncidents: jest.fn(() => of({ items: [INCIDENT], total: 1 })),
  saveRule: jest.fn(() => of(RULE)),
  deleteRule: jest.fn(() => of(undefined)),
  setRuleEnabled: jest.fn(() => of(RULE)),
  muteRule: jest.fn(() => of(RULE)),
  createChannel: jest.fn(() => of(CHANNEL)),
  updateChannel: jest.fn(() => of(CHANNEL)),
  deleteChannel: jest.fn(() => of(undefined)),
  setDefaultChannel: jest.fn(() => of(CHANNEL)),
  requestCode: jest.fn(() => of(CHANNEL)),
  confirmChannel: jest.fn(() => of(CHANNEL)),
  rotateSecret: jest.fn(() => of({ ...CHANNEL, signingSecret: 'new-secret' })),
  testChannel: jest.fn(() => of(undefined)),
  savePreset: jest.fn(() => of(PRESET)),
  deletePreset: jest.fn(() => of(undefined)),
  assignPreset: jest.fn(() => of(PRESET)),
  applyPresetUpdate: jest.fn(() => of(PRESET)),
  detachPreset: jest.fn(() => of(PRESET)),
  changePresetServices: jest.fn(() => of(PRESET)),
  ...mocks,
});

/** The real state of the add-on. Only the requests to the server are replaced. */
export function provideAlertManagerTesting(
  service: AlertMocks,
  { notify, clipboard }: { notify?: object; clipboard?: object } = {},
): (Provider | EnvironmentProviders)[] {
  return [
    provideRouter([]),
    provideStore(),
    provideEffects(),
    ...ALERT_MANAGER_STATE,
    { provide: AlertManagerService, useValue: service },
    { provide: NOTIFY, useValue: notify ?? { success: jest.fn(), error: jest.fn() } },
    { provide: CLIPBOARD, useValue: clipboard ?? { copy: jest.fn() } },
  ];
}
