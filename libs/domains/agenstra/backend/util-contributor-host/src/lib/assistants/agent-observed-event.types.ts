export interface AgentObservedMessage {
  id: string;
  sessionId: string;
  role: string;
  /** Message that this one answers. */
  parentId?: string;
}

/** Call of a tool, or the news of it. */
export interface AgentObservedToolCall {
  callId: string;
  messageId: string;
  sessionId?: string;
  tool: string;
  /** Only running calls with an input authorize requests of the platform tools. */
  running: boolean;
  input?: Record<string, unknown>;
  /** Session of a subagent that this call has started. */
  childSessionId?: string;
}

/**
 * What an assistant reports while it works, in all its sessions. The agent manager derives from it which requests of the
 * platform tools answer a prompt of the platform, so nothing may be added that the assistant did not report.
 */
export type AgentObservedEvent =
  | { type: 'message'; message: AgentObservedMessage }
  | { type: 'text'; messageId: string; text: string }
  | { type: 'toolCall'; call: AgentObservedToolCall };

/** Messages of one session, oldest first. */
export type AgentSessionMessageLookup = (sessionId: string) => Promise<AgentObservedMessage[]>;
