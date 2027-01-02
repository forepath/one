import type { OpenCodeToolCallState } from '../types/opencode-turn.types';

/** Every turn starts with its own state. */
export function createOpenCodeToolCallState(promptText?: string): OpenCodeToolCallState {
  return {
    emittedCalls: new Set(),
    userMessageIds: new Set(),
    assistantMessageIds: new Set(),
    ...(promptText ? { promptText } : {}),
  };
}
