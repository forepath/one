import {
  AGENT_RECORDS,
  type AgentProviderOptions,
  type AgentRecordsApi,
  isReadOnlyExploreResumeSessionSuffix,
  isUnattendedAutomationResumeSessionSuffix,
} from '@forepath/agenstra/backend/util-contributor-host';
import {
  AGENSTRA_AUTOMATION_AGENT_NAME,
  AGENSTRA_AUTOMATION_SESSION_PERMISSION_RULESET,
  AGENSTRA_PLAN_AGENT_NAME,
  AGENSTRA_PLAN_SESSION_PERMISSION_RULESET,
} from '@forepath/agenstra/shared/util-opencode-config';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { OpenCodeServerClient } from '../clients/opencode-server.client';
import type { OpencodeClient, Session } from '../types/opencode-sdk.types';
import type { OpenCodeSessionKey } from '../types/opencode-session.types';

/**
 * Creates and persists OpenCode HTTP session ids.
 */
@Injectable()
export class OpenCodeSessionsService {
  private readonly logger = new Logger(OpenCodeSessionsService.name);

  constructor(
    private readonly server: OpenCodeServerClient,
    @Inject(AGENT_RECORDS) private readonly agents: AgentRecordsApi,
  ) {}

  async getOrCreateSessionId(key: OpenCodeSessionKey, options?: AgentProviderOptions): Promise<string> {
    const client = await this.server.getClient(key.agentId, key.containerId);
    const knownSessionId = await this.agents.findAssistantSessionId(
      key.agentId,
      key.containerId,
      key.resumeSessionSuffix ?? options?.resumeSessionSuffix,
    );

    if (knownSessionId) {
      try {
        const existing = await client.session.get({ path: { id: knownSessionId } });

        if (existing.data?.id) {
          return existing.data.id;
        }
      } catch (error) {
        const err = error as { message?: string };

        this.logger.debug(
          `Persisted OpenCode session ${knownSessionId} unavailable for agent ${key.agentId}: ${err.message}`,
        );
      }
    }

    const created = await this.createSession(client, key);

    await this.agents.saveAssistantSession(
      key.agentId,
      key.containerId,
      created.id,
      key.resumeSessionSuffix ?? options?.resumeSessionSuffix,
    );

    return created.id;
  }

  async clearSession(key: OpenCodeSessionKey): Promise<void> {
    await this.agents.clearAssistantSession(key.agentId, key.resumeSessionSuffix);
  }

  private async createSession(client: OpencodeClient, key: OpenCodeSessionKey): Promise<Session> {
    const titleSuffix = key.resumeSessionSuffix ? ` (${key.resumeSessionSuffix})` : '';
    const automation = isUnattendedAutomationResumeSessionSuffix(key.resumeSessionSuffix);
    const readOnly = isReadOnlyExploreResumeSessionSuffix(key.resumeSessionSuffix);
    const result = await client.session.create({
      body: {
        title: `agenstra${titleSuffix}`,
        ...(automation
          ? {
              agent: AGENSTRA_AUTOMATION_AGENT_NAME,
              permission: [...AGENSTRA_AUTOMATION_SESSION_PERMISSION_RULESET],
            }
          : readOnly
            ? {
                // Plan sessions and handoff profile generation: read-only agent (edit / write / bash denied at agent
                // level) plus the explore-only session ruleset.
                agent: AGENSTRA_PLAN_AGENT_NAME,
                permission: [...AGENSTRA_PLAN_SESSION_PERMISSION_RULESET],
              }
            : {}),
      },
    });

    if (!result.data?.id) {
      const message =
        result.error && typeof result.error === 'object' && 'message' in result.error
          ? String((result.error as { message?: unknown }).message)
          : 'Unknown OpenCode session creation error';

      throw new Error(`OpenCode session creation failed: ${message}`);
    }

    return result.data;
  }
}
