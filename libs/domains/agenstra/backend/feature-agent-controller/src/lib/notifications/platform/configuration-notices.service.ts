import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import type {
  ConfigurationNoticesApi,
  ConfigurationSyncFailedNotice,
  ConfigurationUpdatedNotice,
  EgressPolicyNotice,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import type { EgressEventType } from '../egress/egress-events.types';
import { toEgressPolicyEvent } from '../egress/egress-events.utils';

import type { AgentConfigEventType } from './platform-events.types';
import { toAgentConfigSyncFailedEvent, toAgentConfigUpdatedEvent } from './platform-events.utils';

/** Events that contributors cause with the configuration of environments. */
@Injectable()
export class ConfigurationNoticesService implements ConfigurationNoticesApi {
  constructor(
    @Inject(AGENSTRA_EVENTS) private readonly events: AgenstraEventsApi<AgentConfigEventType | EgressEventType>,
  ) {}

  publishAgentConfigUpdated(notice: ConfigurationUpdatedNotice): void {
    this.events.publish('agent_config.updated', toAgentConfigUpdatedEvent(notice));
  }

  publishAgentConfigSyncFailed(notice: ConfigurationSyncFailedNotice): void {
    this.events.publish('agent_config.sync_failed', toAgentConfigSyncFailedEvent(notice));
  }

  publishEgressPolicy(
    type: 'egress.policy_applied' | 'egress.policy_failed',
    clientId: string,
    notice: EgressPolicyNotice,
  ): void {
    this.events.publish(type, toEgressPolicyEvent(clientId, notice));
  }
}
