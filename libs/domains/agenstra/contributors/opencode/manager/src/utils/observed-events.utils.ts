import type { AgentObservedEvent, AgentObservedMessage } from '@forepath/agenstra/backend/util-contributor-host';

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

/** A message of a session, from an event or from the list of messages. */
export function observedMessageOf(value: unknown): AgentObservedMessage | null {
  const info = asRecord(value);
  const id = asString(info?.['id']);
  const sessionId = asString(info?.['sessionID']);
  const role = asString(info?.['role']);

  if (!id || !sessionId || !role) {
    return null;
  }

  const parentId = asString(info?.['parentID']);

  return { id, sessionId, role, ...(parentId ? { parentId } : {}) };
}

function observedToolCallOf(messageId: string, part: Record<string, unknown>): AgentObservedEvent | null {
  const state = asRecord(part['state']);
  const tool = asString(part['tool']);
  const callId = asString(part['callID']) ?? asString(part['id']);

  if (!tool || !callId) {
    return null;
  }

  // OpenCode reports the session that a `task` call has started in the metadata.
  const childSessionId =
    asString(asRecord(state?.['metadata'])?.['sessionId']) ??
    asString(asRecord(state?.['metadata'])?.['sessionID']) ??
    asString(asRecord(part['metadata'])?.['sessionId']) ??
    asString(asRecord(part['metadata'])?.['sessionID']);

  return {
    type: 'toolCall',
    call: {
      callId,
      messageId,
      sessionId: asString(part['sessionID']),
      tool,
      running: state?.['status'] === 'running',
      input: asRecord(state?.['input']),
      childSessionId,
    },
  };
}

/** Messages, their texts and tool calls. Everything else says nothing about who has asked for a call. */
export function observedEventOf(event: unknown): AgentObservedEvent | null {
  const root = asRecord(event);
  const properties = asRecord(root?.['properties']);

  if (root?.['type'] === 'message.updated') {
    const message = observedMessageOf(properties?.['info']);

    return message && { type: 'message', message };
  }

  if (root?.['type'] !== 'message.part.updated') {
    return null;
  }

  const part = asRecord(properties?.['part']);
  const messageId = asString(part?.['messageID']);

  if (!part || !messageId) {
    return null;
  }

  if (part['type'] === 'text' && typeof part['text'] === 'string') {
    return { type: 'text', messageId, text: part['text'] };
  }

  return part['type'] === 'tool' ? observedToolCallOf(messageId, part) : null;
}
