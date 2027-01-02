import type { AgenstraEvent } from '@agenstra/notifications-api';
import type {
  ConfigurationSyncFailedNotice,
  ConfigurationUpdatedNotice,
} from '@forepath/agenstra/backend/util-contributor-host';

import type { SettingChange } from './platform-events.types';

/** The configuration for all workspaces belongs to none. */
export const toAgentConfigUpdatedEvent = (notice: ConfigurationUpdatedNotice): AgenstraEvent => ({
  clientId: notice.clientId ?? undefined,
  data: { ...notice, changedFiles: [...(notice.changedFiles ?? [])] },
});

export const toAgentConfigSyncFailedEvent = (notice: ConfigurationSyncFailedNotice): AgenstraEvent => ({
  clientId: notice.clientId,
  data: {
    clientId: notice.clientId,
    agentId: notice.agentId,
    revision: notice.revision ?? null,
    target: notice.target,
    code: notice.code,
  },
});

export const toSettingEvent = (setting: SettingChange): AgenstraEvent => ({
  clientId: setting.clientId ?? undefined,
  data: {
    key: setting.key,
    category: setting.category ?? null,
    layer: setting.layer,
    clientId: setting.clientId ?? null,
    isSecret: setting.isSecret,
    updatedByUserId: setting.updatedByUserId ?? null,
  },
});
