import type { AgentProviderOptions } from '@forepath/agenstra/backend/util-contributor-host';
import {
  AGENSTRA_AUTOMATION_AGENT_NAME,
  AGENSTRA_AUTOMATION_TURN_STATUS_SCHEMA,
  type AgenstraAutomationTurnStatus,
} from '@forepath/agenstra/shared/util-opencode-config';
import { Injectable, Logger } from '@nestjs/common';

import { OpenCodeServerClient } from '../clients/opencode-server.client';
import type { OpenCodeSessionKey } from '../types/opencode-session.types';
import { createOpenCodeToolCallState } from '../utils/tool-call-state.utils';
import { automationTurnStatusOf, interactionOf, parseModelOption } from '../utils/turn-events.utils';

import { OpenCodeEventMapperService } from './opencode-event-mapper.service';
import { OpenCodeEventsService } from './opencode-events.service';
import { OpenCodeInteractionsService } from './opencode-interactions.service';

/** Asks whether an automation goes on or is complete, when the turn itself did not say so. */
@Injectable()
export class OpenCodeTurnStatusService {
  private readonly logger = new Logger(OpenCodeTurnStatusService.name);

  constructor(
    private readonly server: OpenCodeServerClient,
    private readonly events: OpenCodeEventsService,
    private readonly eventMapper: OpenCodeEventMapperService,
    private readonly interactions: OpenCodeInteractionsService,
  ) {}

  /**
   * Follow-up constrained prompt: collect continue/complete without re-running implementation tools.
   */
  async captureAutomationTurnStatus(
    key: OpenCodeSessionKey,
    sessionId: string,
    options?: AgentProviderOptions,
  ): Promise<AgenstraAutomationTurnStatus | undefined> {
    const client = await this.server.getClient(key.agentId, key.containerId);
    const abort = new AbortController();
    const toolState = createOpenCodeToolCallState();
    let turnDone = false;
    let promptError: unknown | null = null;
    let automationTurnStatus: AgenstraAutomationTurnStatus | undefined;
    const consumer = (async () => {
      try {
        for await (const event of this.events.subscribe(key.agentId, key.containerId, sessionId, abort.signal)) {
          const mapped = this.eventMapper.mapEvent(event, toolState, key.agentId);

          for (const obj of mapped) {
            const interaction = interactionOf(obj);

            if (interaction) {
              this.interactions.trackPendingInteraction(
                key.agentId,
                interaction.requestId,
                interaction.sessionId,
                interaction.kind,
              );
              this.interactions.autoReplyAutomationInteraction(key, interaction.requestId, interaction.kind);
            }

            automationTurnStatus = automationTurnStatusOf(obj, automationTurnStatus);

            if (obj.type === 'session_idle') {
              turnDone = true;
            }
          }

          if (turnDone) {
            break;
          }
        }
      } catch (error) {
        if (!abort.signal.aborted) {
          promptError = error;
          turnDone = true;
        }
      }
    })();

    try {
      const promptResult = await client.session.promptAsync({
        path: { id: sessionId },
        body: {
          parts: [
            {
              type: 'text',
              text:
                'Report only the automation turn status for the work just performed. ' +
                'Use status "complete" if the scoped ticket work is implemented and ready for verification; ' +
                'otherwise use "continue". Do not make further code changes.',
            },
          ],
          ...(options?.model
            ? {
                model: parseModelOption(options.model),
              }
            : {}),
          agent: AGENSTRA_AUTOMATION_AGENT_NAME,
          format: {
            type: 'json_schema' as const,
            schema: { ...AGENSTRA_AUTOMATION_TURN_STATUS_SCHEMA } as Record<string, unknown>,
            retryCount: 2,
          },
        },
      });

      if (promptResult.error) {
        const err = promptResult.error as { message?: string };

        this.logger.warn(
          `Automation turn-status capture failed for agent ${key.agentId}: ${err.message ?? 'Unknown prompt error'}`,
        );

        return undefined;
      }

      const deadline = Date.now() + 120_000;

      while (!turnDone && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      if (promptError) {
        this.logger.warn(
          `Automation turn-status drain failed for agent ${key.agentId}: ${(promptError as Error).message ?? 'unknown'}`,
        );
      }

      return automationTurnStatus;
    } catch (error) {
      const err = error as { message?: string };

      this.logger.warn(`Automation turn-status capture error for agent ${key.agentId}: ${err.message ?? 'unknown'}`);

      return undefined;
    } finally {
      abort.abort();
      await consumer.catch(() => undefined);
    }
  }
}
