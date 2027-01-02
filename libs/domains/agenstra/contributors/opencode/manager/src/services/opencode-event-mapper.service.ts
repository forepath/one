import {
  AGENT_EVENTS,
  type AgentEventsApi,
  type AgentResponseObject,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import type { Event } from '../types/opencode-sdk.types';
import type { OpenCodeToolCallState, OpenCodeUsagePayload } from '../types/opencode-turn.types';
import {
  buildPermissionPrompt,
  mapPermissionAsked,
  mapPermissionQuestion,
  mapQuestionAsked,
} from '../utils/interaction-events.utils';
import { mapPartUpdated } from '../utils/part-events.utils';
import {
  mapSessionDiff,
  mapSessionLifecycle,
  mapSessionStatus,
  mapTodoUpdated,
  statusEvent,
} from '../utils/status-events.utils';
import { createOpenCodeToolCallState } from '../utils/tool-call-state.utils';

/**
 * Maps OpenCode SSE bus events to the existing {@link AgentResponseObject} chat model.
 */
@Injectable()
export class OpenCodeEventMapperService {
  constructor(@Inject(AGENT_EVENTS) private readonly events: AgentEventsApi) {}

  mapEvent(
    event: Event,
    toolState: OpenCodeToolCallState = createOpenCodeToolCallState(),
    agentId?: string,
  ): AgentResponseObject[] {
    const mapped = this.mapEventInternal(event, toolState);

    if (agentId) {
      for (const obj of mapped) {
        void this.events.publish(agentId, obj);
      }
    }

    return mapped;
  }

  buildFinalResult(
    aggregatedText: string,
    sessionId?: string,
    usage?: OpenCodeUsagePayload,
    automationTurnStatus?: string,
  ): AgentResponseObject {
    return {
      type: 'result',
      subtype: 'success',
      result: aggregatedText,
      ...(sessionId ? { session_id: sessionId } : {}),
      ...(usage ? { usage } : {}),
      ...(automationTurnStatus ? { automationTurnStatus } : {}),
    };
  }

  private mapEventInternal(event: Event, toolState: OpenCodeToolCallState): AgentResponseObject[] {
    switch (event.type) {
      case 'message.part.updated':
        return mapPartUpdated(event.properties.part, event.properties.delta, toolState);
      case 'message.updated':
        return this.mapMessageUpdated(event.properties.info, toolState);
      case 'session.idle':
        return [{ type: 'session_idle', session_id: event.properties.sessionID }];
      case 'session.created':
      case 'session.updated':
      case 'session.deleted':
        return mapSessionLifecycle(event.properties.info, event.type);
      case 'session.status':
        return mapSessionStatus(event.properties.sessionID, event.properties.status);
      case 'session.compacted':
        return [
          statusEvent('Context compacted', 'session_compacted', {
            session_id: event.properties.sessionID,
          }),
        ];
      case 'session.diff':
        return mapSessionDiff(event.properties.sessionID, event.properties.diff);

      case 'session.error': {
        const error = event.properties.error;
        const message =
          error && typeof error === 'object' && 'data' in error && error.data && typeof error.data === 'object'
            ? String((error.data as { message?: unknown }).message ?? 'OpenCode session error')
            : error && typeof error === 'object' && typeof error.message === 'string'
              ? error.message
              : 'OpenCode session error';

        return [
          {
            type: 'result',
            subtype: 'error',
            is_error: true,
            result: message,
            session_id: event.properties.sessionID,
          },
        ];
      }

      case 'todo.updated':
        return mapTodoUpdated(event.properties.sessionID, event.properties.todos);
      case 'command.executed':
        return [
          statusEvent(
            event.properties.arguments
              ? `Command /${event.properties.name} ${event.properties.arguments}`
              : `Command /${event.properties.name}`,
            'command',
            { session_id: event.properties.sessionID, name: event.properties.name },
          ),
        ];
      case 'file.edited':
        return [statusEvent(`File edited: ${event.properties.file}`, 'file_edited', { path: event.properties.file })];
      case 'vcs.branch.updated':
        return [
          statusEvent(event.properties.branch ? `Branch: ${event.properties.branch}` : 'Branch updated', 'vcs_branch', {
            branch: event.properties.branch,
          }),
        ];
      case 'permission.replied':
        return [
          statusEvent(
            `Permission ${event.properties.permissionID}: ${event.properties.response}`,
            'permission_replied',
            {
              session_id: event.properties.sessionID,
              questionId: event.properties.permissionID,
            },
          ),
        ];

      case 'tui.toast.show': {
        const title = event.properties.title?.trim();
        const message = title ? `${title}: ${event.properties.message}` : event.properties.message;

        if (event.properties.variant === 'error') {
          return [
            {
              type: 'result',
              subtype: 'error',
              is_error: true,
              result: message,
            },
          ];
        }

        return [statusEvent(message, `toast_${event.properties.variant}`)];
      }

      case 'permission.updated':
        return mapPermissionQuestion({
          id: event.properties.id,
          sessionID: event.properties.sessionID,
          prompt: buildPermissionPrompt(
            event.properties.type,
            event.properties.title || event.properties.type || 'Permission required',
            event.properties.pattern,
            event.properties.metadata,
          ),
          permissionType: event.properties.type,
          pattern: event.properties.pattern,
          metadata: event.properties.metadata,
          subtype: 'permission',
        });
      case 'permission.asked':
      case 'permission.v2.asked':
        return mapPermissionAsked(event);
      case 'question.asked':
      case 'question.v2.asked':
        return mapQuestionAsked(event);
      default:
        return [];
    }
  }

  private mapMessageUpdated(
    info: { role?: string; sessionID?: string; [key: string]: unknown },
    toolState: OpenCodeToolCallState,
  ): AgentResponseObject[] {
    if (typeof info.id === 'string') {
      (info.role === 'assistant' ? toolState.assistantMessageIds : toolState.userMessageIds).add(info.id);
    }

    if (info.role !== 'assistant') {
      return [];
    }

    const tokens = info.tokens as
      | {
          input?: number;
          output?: number;
          reasoning?: number;
          cache?: { read?: number; write?: number };
        }
      | undefined;
    const cost = typeof info.cost === 'number' ? info.cost : undefined;
    const structured =
      info['structured_output'] !== undefined
        ? info['structured_output']
        : info['structuredOutput'] !== undefined
          ? info['structuredOutput']
          : undefined;
    const events: AgentResponseObject[] = [];

    if (structured !== undefined) {
      events.push({
        type: 'status',
        subtype: 'structured_output',
        result: structured,
        automationTurnStatus:
          typeof structured === 'object' && structured && 'status' in (structured as object)
            ? (structured as { status?: unknown }).status
            : structured,
        session_id: typeof info.sessionID === 'string' ? info.sessionID : undefined,
      });
    }

    if (!tokens && cost === undefined) {
      return events;
    }

    toolState.lastUsage = {
      ...(typeof tokens?.input === 'number' ? { inputTokens: tokens.input } : {}),
      ...(typeof tokens?.output === 'number' ? { outputTokens: tokens.output } : {}),
      ...(typeof tokens?.reasoning === 'number' ? { reasoningTokens: tokens.reasoning } : {}),
      ...(typeof tokens?.cache?.read === 'number' ? { cacheReadTokens: tokens.cache.read } : {}),
      ...(typeof tokens?.cache?.write === 'number' ? { cacheWriteTokens: tokens.cache.write } : {}),
      ...(cost !== undefined ? { costUsd: cost } : {}),
    };

    return events;
  }
}
