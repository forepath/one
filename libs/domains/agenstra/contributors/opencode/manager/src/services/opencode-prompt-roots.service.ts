import { AGENT_TOOL_CALLS, type AgentToolCallsApi } from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { PROMPT_ROOT_LOOKUP_ATTEMPTS, PROMPT_ROOT_LOOKUP_DELAY_MS } from '../constants/opencode.constants';
import type { OpencodeClient } from '../types/opencode-sdk.types';
import { observedEventOf, observedMessageOf } from '../utils/observed-events.utils';

import { OpenCodeEventsService } from './opencode-events.service';

/**
 * Tells the agent manager which prompts are its own and which tool calls answer them. That authorizes privileged
 * requests of the platform tools.
 */
@Injectable()
export class OpenCodePromptRootsService {
  private readonly logger = new Logger(OpenCodePromptRootsService.name);

  constructor(
    @Inject(AGENT_TOOL_CALLS) private readonly toolCalls: AgentToolCallsApi,
    events: OpenCodeEventsService,
  ) {
    // Every event of a container, also those of subagent sessions.
    events.addTap((agentId, event) => {
      const observed = observedEventOf(event);

      if (observed) toolCalls.observe(agentId, observed);
    });
  }

  /**
   * Prompts carrying a context ticket: find the platform's own user message (earliest user message with exactly this
   * text) so tool calls answering it can be told apart from prompts injected later.
   */
  async registerPromptRoot(client: OpencodeClient, agentId: string, sessionId: string, message: string): Promise<void> {
    if (!/ctx-[A-Za-z0-9_-]{16,}/.test(message) || typeof client.session.messages !== 'function') {
      return;
    }

    // Answer messages created before the worker event stream connected are looked up on demand (claims).
    this.toolCalls.registerMessageLookup(agentId, async (id) =>
      ((await client.session.messages?.({ path: { id } }))?.data ?? [])
        .map((entry) => observedMessageOf(entry.info))
        .filter((message) => message !== null),
    );

    for (let attempt = 0; attempt < PROMPT_ROOT_LOOKUP_ATTEMPTS; attempt++) {
      try {
        const result = await client.session.messages({ path: { id: sessionId } });
        const own = (result.data ?? []).find(
          (entry) =>
            entry.info.role === 'user' &&
            entry.parts.some((part) => part.type === 'text' && (part as { text?: unknown }).text === message),
        );

        if (own) {
          this.toolCalls.registerPromptRoot(agentId, sessionId, own.info.id, message);

          return;
        }
      } catch (error) {
        this.logger.debug(`Prompt root lookup failed for agent ${agentId}: ${(error as Error).message}`);
      }

      await new Promise((resolve) => setTimeout(resolve, PROMPT_ROOT_LOOKUP_DELAY_MS));
    }
  }
}
