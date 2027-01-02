import {
  AGENT_EVENTS,
  AGENT_TURNS,
  type AgentEventsApi,
  type AgentProviderOptions,
  type AgentResponseObject,
  type AgentTurnsApi,
  isReadOnlyExploreResumeSessionSuffix,
  isTicketAutomationLoopResumeSessionSuffix,
  isTicketAutomationResumeSessionSuffix,
  isUnattendedAutomationResumeSessionSuffix,
} from '@forepath/agenstra/backend/util-contributor-host';
import {
  AGENSTRA_AUTOMATION_AGENT_NAME,
  type AgenstraAutomationTurnStatus,
} from '@forepath/agenstra/shared/util-opencode-config';
import { Inject, Injectable } from '@nestjs/common';

import { OpenCodeServerClient } from '../clients/opencode-server.client';
import { OPENCODE_INITIALIZATION_INSTRUCTIONS } from '../constants/opencode-instructions.constants';
import type { OpenCodeSessionKey } from '../types/opencode-session.types';
import { createOpenCodeToolCallState } from '../utils/tool-call-state.utils';
import { automationTurnStatusOf, interactionOf, parseModelOption, permissionTypeOf } from '../utils/turn-events.utils';
import { createWakeUp } from '../utils/wake-up.utils';

import { OpenCodeEventMapperService } from './opencode-event-mapper.service';
import { OpenCodeEventsService } from './opencode-events.service';
import { OpenCodeInteractionsService } from './opencode-interactions.service';
import { OpenCodePromptRootsService } from './opencode-prompt-roots.service';
import { OpenCodeSessionsService } from './opencode-sessions.service';
import { OpenCodeTurnStatusService } from './opencode-turn-status.service';

/**
 * OpenCode HTTP chat runtime — sends prompts and reports what happens until the turn ends.
 */
@Injectable()
export class OpenCodeRuntimeService {
  /** Tail of the prompt queue per OpenCode session (`agentId:suffix`): prompts of one session run one after another. */
  private readonly sessionQueues = new Map<string, Promise<void>>();

  constructor(
    private readonly server: OpenCodeServerClient,
    private readonly sessions: OpenCodeSessionsService,
    private readonly events: OpenCodeEventsService,
    private readonly eventMapper: OpenCodeEventMapperService,
    private readonly interactions: OpenCodeInteractionsService,
    private readonly promptRoots: OpenCodePromptRootsService,
    private readonly turnStatus: OpenCodeTurnStatusService,
    @Inject(AGENT_EVENTS) private readonly outbound: AgentEventsApi,
    @Inject(AGENT_TURNS) private readonly turns: AgentTurnsApi,
  ) {}

  async sendMessage(key: OpenCodeSessionKey, message: string, options?: AgentProviderOptions): Promise<string> {
    const parts: string[] = [];

    for await (const obj of this.streamChatEvents(key, message, options)) {
      parts.push(JSON.stringify(obj));
    }

    return parts.join('\n');
  }

  async *sendMessageStream(
    key: OpenCodeSessionKey,
    message: string,
    options?: AgentProviderOptions,
  ): AsyncIterable<string> {
    for await (const obj of this.streamChatEvents(key, message, options)) {
      yield JSON.stringify(obj);
    }
  }

  async sendInitialization(key: OpenCodeSessionKey, options?: AgentProviderOptions): Promise<void> {
    await this.promptAndDrain(key, OPENCODE_INITIALIZATION_INSTRUCTIONS, options);
  }

  async *streamChatEvents(
    key: OpenCodeSessionKey,
    message: string,
    options?: AgentProviderOptions,
  ): AsyncIterable<AgentResponseObject> {
    yield* this.promptAndDrain(key, message, options);
  }

  /**
   * Prompts of one session are serialized (e.g. a handoff response arriving while the user's turn in that chat still
   * runs waits for it), and every prompt is registered as a running turn of its session for the whole drain, so
   * platform MCP calls (which carry no session) can be attributed to the chat they come from.
   */
  private async *promptAndDrain(
    key: OpenCodeSessionKey,
    message: string,
    options?: AgentProviderOptions,
  ): AsyncIterable<AgentResponseObject> {
    const queueKey = `${key.agentId}:${key.resumeSessionSuffix ?? ''}`;
    const previous = this.sessionQueues.get(queueKey) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current);

    this.sessionQueues.set(queueKey, tail);

    try {
      await previous;

      const endTurn = this.turns.begin(key.agentId, key.resumeSessionSuffix);

      try {
        yield* this.drainTurn(key, message, options);
      } finally {
        endTurn();
      }
    } finally {
      release();

      if (this.sessionQueues.get(queueKey) === tail) {
        this.sessionQueues.delete(queueKey);
      }
    }
  }

  private async *drainTurn(
    key: OpenCodeSessionKey,
    message: string,
    options?: AgentProviderOptions,
  ): AsyncIterable<AgentResponseObject> {
    // A stuck directory instance (interrupted bootstrap) would end the turn at once in `MessageAbortedError`.
    await this.server.ensureInstanceReady(key.agentId, key.containerId);

    // Ticket automation starts every run in a fresh hidden session (`continue: false` on the first turn); later turns
    // of the run continue it. Without this the loop session kept every earlier run's transcript, so it grew without
    // bound and the platform prompt carrying the turn's context ticket could no longer be found in it (tool calls of
    // the run were then refused).
    if (options?.continue === false && isTicketAutomationResumeSessionSuffix(key.resumeSessionSuffix)) {
      await this.sessions.clearSession(key);
    }

    const sessionId = await this.sessions.getOrCreateSessionId(key, options);
    const client = await this.server.getClient(key.agentId, key.containerId);
    const abort = new AbortController();
    const toolState = createOpenCodeToolCallState(message);
    let aggregatedText = '';
    let turnDone = false;
    let promptError: unknown | null = null;
    let automationTurnStatus: AgenstraAutomationTurnStatus | undefined;
    const automationSession = isUnattendedAutomationResumeSessionSuffix(key.resumeSessionSuffix);
    const automationLoop = isTicketAutomationLoopResumeSessionSuffix(key.resumeSessionSuffix);
    const queue: AgentResponseObject[] = [];
    const notify = createWakeUp();
    const consumer = (async () => {
      try {
        for await (const event of this.events.subscribe(key.agentId, key.containerId, sessionId, abort.signal)) {
          const mapped = this.eventMapper.mapEvent(event, toolState, key.agentId);

          for (const obj of mapped) {
            this.answerInteraction(key, obj);
            automationTurnStatus = automationTurnStatusOf(obj, automationTurnStatus);

            if (obj.type === 'delta' && typeof obj.delta === 'string') {
              aggregatedText += obj.delta;
            } else if (obj.type === 'result' && typeof obj.result === 'string' && !obj.is_error) {
              aggregatedText = obj.result;
            }

            if (obj.type === 'session_idle') {
              turnDone = true;
              notify.wake();
              continue;
            }

            queue.push(obj);
            notify.wake();
          }

          if (turnDone) {
            break;
          }
        }
      } catch (error) {
        if (!abort.signal.aborted) {
          promptError = error;
          turnDone = true;
          notify.wake();
        }
      }
    })();

    try {
      // Implementation turns must not use format:json_schema — that constraint blocks tool use
      // and collapses the whole turn into status-only text ("Structured output captured successfully.").
      const promptResult = await client.session.promptAsync({
        path: { id: sessionId },
        body: {
          parts: [{ type: 'text', text: message }],
          ...(options?.model
            ? {
                model: parseModelOption(options.model),
              }
            : {}),
          ...(automationSession ? { agent: AGENSTRA_AUTOMATION_AGENT_NAME } : {}),
        },
      });

      if (!promptResult.error) {
        void this.promptRoots.registerPromptRoot(client, key.agentId, sessionId, message);
      }

      if (promptResult.error) {
        const err = promptResult.error as { message?: string };

        throw new Error(`OpenCode prompt failed: ${err.message ?? 'Unknown prompt error'}`);
      }
    } catch (error) {
      abort.abort();
      await this.sessions.clearSession(key);
      this.server.invalidate(key.agentId);
      throw error;
    }

    try {
      while (!turnDone || queue.length > 0) {
        const item = queue.shift();

        if (item) {
          yield item;
          continue;
        }

        if (turnDone) {
          break;
        }

        await notify.wait();
      }

      if (promptError) {
        await this.sessions.clearSession(key);
        throw promptError;
      }

      if (automationLoop && !automationTurnStatus) {
        automationTurnStatus = await this.turnStatus.captureAutomationTurnStatus(key, sessionId, options);
      }

      // Always emit a final result for automation loop turns so sync chat can settle even when
      // the model produced only tool activity and status capture failed.
      if (aggregatedText.trim() || automationTurnStatus || automationLoop) {
        const finalResult = this.eventMapper.buildFinalResult(
          aggregatedText,
          sessionId,
          toolState.lastUsage,
          automationTurnStatus,
        );

        void this.outbound.publish(key.agentId, finalResult);
        yield finalResult;
      }
    } finally {
      abort.abort();
      await consumer.catch(() => undefined);
    }
  }

  /** Nobody answers in automations and plans: the first may do everything, the second may only read. */
  private answerInteraction(key: OpenCodeSessionKey, obj: AgentResponseObject): void {
    const interaction = interactionOf(obj);

    if (!interaction) {
      return;
    }

    const { requestId, sessionId, kind } = interaction;

    this.interactions.trackPendingInteraction(key.agentId, requestId, sessionId, kind);

    if (isUnattendedAutomationResumeSessionSuffix(key.resumeSessionSuffix)) {
      this.interactions.autoReplyAutomationInteraction(key, requestId, kind);
    } else if (isReadOnlyExploreResumeSessionSuffix(key.resumeSessionSuffix)) {
      this.interactions.autoReplyPlanInteraction(key, requestId, kind, permissionTypeOf(obj));
    }
  }
}
