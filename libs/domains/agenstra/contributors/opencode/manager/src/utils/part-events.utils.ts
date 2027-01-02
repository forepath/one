import type { AgentResponseObject } from '@forepath/agenstra/backend/util-contributor-host';

import type { AgentPart, Part } from '../types/opencode-parts.types';
import type { OpenCodeToolCallState } from '../types/opencode-turn.types';

import { statusEvent } from './status-events.utils';
import { mapSubtaskPart, mapToolPart } from './tool-events.utils';

/**
 * OpenCode may echo Agenstra's injected prompt (context / hydration) as a text part.
 * Those must never surface in the user-visible chat transcript.
 */
function isInternalPromptText(text: string): boolean {
  return (
    text.includes('<hidden-context>') ||
    text.includes('</hidden-context>') ||
    text.includes('[SYSTEM INTERNAL - HIDDEN HYDRATION CONTEXT]') ||
    text.includes('[END HIDDEN HYDRATION CONTEXT]')
  );
}

/** Text part a delta belongs to (consumers that need the final answer only take the last part). */
function partIdOf(part: { id?: unknown }): { part_id?: string } {
  return typeof part.id === 'string' && part.id ? { part_id: part.id } : {};
}

function isPromptEcho(part: { messageID?: string; text?: string }, toolState: OpenCodeToolCallState): boolean {
  const messageId = part.messageID;

  if (messageId && toolState.userMessageIds.has(messageId)) {
    return true;
  }

  if (messageId && toolState.assistantMessageIds.has(messageId)) {
    return false;
  }

  return !!toolState.promptText && part.text === toolState.promptText;
}

function mapAgentMentionPart(part: AgentPart): AgentResponseObject[] {
  return [
    statusEvent(`Mentioned agent @${part.name}`, 'agent_mention', {
      name: part.name,
      session_id: part.sessionID,
    }),
  ];
}

export function mapPartUpdated(
  part: Part,
  delta: string | undefined,
  toolState: OpenCodeToolCallState,
): AgentResponseObject[] {
  if (part.type === 'text') {
    // Synthetic parts and echoed internal prompts are for the model only.
    if (part.synthetic === true || isInternalPromptText(part.text)) {
      return [];
    }

    // The prompt itself (user message parts) is not agent output.
    if (isPromptEcho(part, toolState)) {
      return [];
    }

    if (typeof delta === 'string' && delta.length > 0) {
      if (isInternalPromptText(delta)) {
        return [];
      }

      return [{ type: 'delta', delta, ...partIdOf(part) }];
    }

    if (part.text) {
      return [{ type: 'delta', delta: part.text, ...partIdOf(part) }];
    }

    return [];
  }

  if (part.type === 'reasoning') {
    return [{ type: 'thinking', phase: 'running' }];
  }

  if (part.type === 'tool') {
    return mapToolPart(part, toolState);
  }

  if (part.type === 'subtask') {
    return mapSubtaskPart(part, toolState);
  }

  if (part.type === 'agent') {
    return mapAgentMentionPart(part);
  }

  // OpenCode turn boundaries — track usage on finish, but do not show step noise in chat.
  if (part.type === 'step-start') {
    return [];
  }

  if (part.type === 'step-finish') {
    toolState.lastUsage = {
      inputTokens: part.tokens.input,
      outputTokens: part.tokens.output,
      reasoningTokens: part.tokens.reasoning,
      cacheReadTokens: part.tokens.cache.read,
      cacheWriteTokens: part.tokens.cache.write,
      costUsd: part.cost,
    };

    return [];
  }

  if (part.type === 'patch') {
    const files = part.files?.length ? part.files.join(', ') : part.hash;

    return [
      statusEvent(`Patch: ${files}`, 'patch', {
        session_id: part.sessionID,
        hash: part.hash,
        files: part.files,
      }),
    ];
  }

  if (part.type === 'retry') {
    const errMsg =
      part.error && typeof part.error === 'object'
        ? String(
            (part.error.data && typeof part.error.data === 'object'
              ? (part.error.data as { message?: unknown }).message
              : undefined) ??
              part.error.message ??
              'provider error',
          )
        : 'provider error';

    return [
      statusEvent(`Retry attempt ${part.attempt}: ${errMsg}`, 'retry', {
        session_id: part.sessionID,
        attempt: part.attempt,
      }),
    ];
  }

  if (part.type === 'compaction') {
    return [
      statusEvent(part.auto ? 'Automatic context compaction' : 'Context compaction', 'compaction', {
        session_id: part.sessionID,
      }),
    ];
  }

  if (part.type === 'file') {
    const label = part.filename || part.url || 'attachment';

    return [
      statusEvent(`Attachment: ${label}`, 'file_attachment', {
        session_id: part.sessionID,
        mime: part.mime,
        filename: part.filename,
        url: part.url,
      }),
    ];
  }

  return [];
}
