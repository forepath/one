import type { AGENT_CONFIG_EVENTS, SETTING_EVENTS } from './platform-events.constants';

export type AgentConfigEventType = (typeof AGENT_CONFIG_EVENTS)[number];
export type SettingEventType = (typeof SETTING_EVENTS)[number];

/** A setting that was changed or reset. Never its value. */
export interface SettingChange {
  key: string;
  category?: string | null;
  layer: 'instance' | 'workspace';
  clientId?: string | null;
  isSecret: boolean;
  updatedByUserId?: string | null;
}
