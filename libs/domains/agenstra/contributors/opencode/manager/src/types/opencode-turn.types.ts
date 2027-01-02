/** Token usage attached to completed assistant turns. */
export interface OpenCodeUsagePayload {
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  costUsd?: number;
}

/** Per-turn OpenCode tool-call bookkeeping. */
export interface OpenCodeToolCallState {
  emittedCalls: Set<string>;
  lastUsage?: OpenCodeUsagePayload;
  /** Messages of the session by role (from `message.updated`): text of user messages is never agent output. */
  userMessageIds: Set<string>;
  assistantMessageIds: Set<string>;
  /** The prompt of this turn: its echo may arrive before the user message's `message.updated`. */
  promptText?: string;
}
