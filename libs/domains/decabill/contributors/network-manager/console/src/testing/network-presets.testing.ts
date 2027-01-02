import { NETWORK_IPS_PROTECTION_KEYS } from '../constants/network-presets.constants';
import type {
  NetworkIpsState,
  NetworkPreset,
  NetworkPresetDetail,
  NetworkPresetRule,
  NetworkServicePreset,
} from '../types/network-presets.types';

export const SERVICE_REF = { subscriptionId: 'sub-1', itemId: 'item-1', adminMode: false };

export const WEB_RULE: NetworkPresetRule = {
  id: 'rule-web',
  enabled: true,
  action: 'allow',
  protocol: 'tcp',
  port: '443',
  source: null,
  destination: null,
  inInterface: null,
  family: 'both',
  comment: 'Web',
};
export const OFFICE_RULE: NetworkPresetRule = {
  ...WEB_RULE,
  id: 'rule-office',
  enabled: false,
  port: '5432',
  source: '203.0.113.0/24',
  family: 'ipv4',
  comment: null,
};

export const FIREWALL_PRESET: NetworkPreset = {
  id: 'preset-1',
  kind: 'firewall',
  userId: 'user-1',
  provided: false,
  readOnly: false,
  name: 'Web server',
  description: 'HTTPS and the office',
  version: 3,
  rules: [WEB_RULE, OFFICE_RULE],
  ips: null,
  rolloutState: 'idle',
  assignmentCounts: { pending: 0, sync: 1, update_available: 0, failed: 0 },
  createdAt: '2026-12-31T10:00:00.000Z',
  updatedAt: '2026-12-31T10:00:00.000Z',
};

export const SERVICE_PRESET: NetworkServicePreset = {
  id: 'assignment-1',
  presetId: 'preset-1',
  presetName: 'Web server',
  kind: 'firewall',
  subscriptionId: 'sub-1',
  itemId: 'item-1',
  serviceName: 'web-1',
  state: 'sync',
  overrides: {},
  issues: [],
  error: null,
  appliedVersion: 3,
  appliedAt: '2026-12-31T10:00:00.000Z',
  provided: false,
  version: 3,
  rules: [WEB_RULE, OFFICE_RULE],
  ips: null,
};

export const PRESET_DETAIL: NetworkPresetDetail = { ...FIREWALL_PRESET, assignments: [SERVICE_PRESET] };

export const IPS_STATE: NetworkIpsState = {
  status: 'active',
  error: null,
  readOnly: false,
  mode: 'block',
  protections: NETWORK_IPS_PROTECTION_KEYS.map((key) => ({
    key,
    enabled: key === 'sshd' || key === 'nginx-auth',
    maxRetries: 5,
    findTime: 600,
    banTime: key === 'nginx-auth' ? -1 : 3600,
    available: key === 'sshd',
  })),
  allowlist: ['203.0.113.0/24'],
  presetAllowlist: [],
  builtinAllowlist: [{ value: '127.0.0.0/8', reason: 'local' }],
  preset: null,
  live: {
    running: true,
    version: '1.1.0',
    foreignJails: ['postfix-own'],
    blockedCount: 2,
    blocked: [
      {
        address: '198.51.100.7',
        protection: 'sshd',
        since: '2026-12-31T09:00:00.000Z',
        until: '2026-12-31T10:00:00.000Z',
      },
      { address: '2001:db8::7', protection: 'manual', since: null, until: null },
    ],
  },
};
