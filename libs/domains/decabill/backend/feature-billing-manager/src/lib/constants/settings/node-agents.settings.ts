import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { globalSetting, jobInterval } from '../../utils/setting-definitions.utils';

export const NODE_AGENTS_SETTINGS: readonly SettingDefinition[] = [
  // Node agent (agent delivery for providers flagged supportsNodeAgent; see docs features/node-agent.md)
  globalSetting('provisioning', 'BILLING_NODE_AGENT_DELIVERY', 'boolean', { defaultValue: 'true' }),
  globalSetting('provisioning', 'BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES', 'integer', {
    min: 10,
    max: 2880,
    defaultValue: '120',
  }),
  globalSetting('provisioning', 'BILLING_NODE_AGENT_KEY_ROTATION_DAYS', 'integer', {
    min: 1,
    max: 90,
    defaultValue: '7',
  }),
  globalSetting('provisioning', 'BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS', 'integer', {
    min: 30,
    max: 3600,
    defaultValue: '90',
  }),
  globalSetting('provisioning', 'BILLING_NODE_AGENT_HEARTBEAT_SECONDS', 'integer', {
    min: 10,
    max: 300,
    defaultValue: '30',
  }),
  globalSetting('provisioning', 'BILLING_NODE_AGENT_METRICS_SECONDS', 'integer', {
    min: 60,
    max: 3600,
    defaultValue: '300',
  }),
  globalSetting('provisioning', 'BILLING_NODE_AGENT_METRICS_RETENTION_DAYS', 'integer', {
    min: 1,
    max: 365,
    defaultValue: '30',
  }),
  globalSetting('provisioning', 'BILLING_NODE_AGENT_ACTION_TTL_HOURS', 'integer', {
    min: 1,
    max: 720,
    defaultValue: '24',
  }),
  globalSetting('provisioning', 'BILLING_NODE_AGENT_LISTEN_PORT', 'integer', {
    min: 1024,
    max: 65535,
    defaultValue: '17443',
  }),
  globalSetting('provisioning', 'BILLING_NODE_AGENT_SOCKET_URL', 'url', { httpsOnly: true }),
  jobInterval('NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL', '60000'),
];
