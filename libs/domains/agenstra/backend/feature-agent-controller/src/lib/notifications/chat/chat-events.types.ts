import type {
  ATTACHMENT_EVENTS,
  CHAT_MESSAGE_EVENTS,
  AGENT_CHAT_EVENTS,
  CHAT_SESSION_EVENTS,
  CHAT_PLAN_EVENTS,
} from './chat-events.constants';

export type AttachmentEventType = (typeof ATTACHMENT_EVENTS)[number];
export type ChatMessageEventType = (typeof CHAT_MESSAGE_EVENTS)[number];
export type AgentChatEventType = (typeof AGENT_CHAT_EVENTS)[number];
export type ChatSessionEventType = (typeof CHAT_SESSION_EVENTS)[number];
export type ChatPlanEventType = (typeof CHAT_PLAN_EVENTS)[number];

export interface ChatMessageRecord {
  agentId: string;
  direction: 'incoming' | 'outgoing';
  source: 'user' | 'agent';
  message: string;
  userId?: string | null;
  interactionKind?: string | null;
  chatId?: string | null;
}

export interface MessageFilterResult {
  agentId: string;
  direction: 'incoming' | 'outgoing';
  status: 'dropped' | 'filtered';
  filterType: string;
  filterDisplayName: string;
  reason?: string | null;
  wordCount: number;
  charCount: number;
  userId?: string | null;
  messagePreview?: string | null;
}

/** An agent could not go on with a chat. */
export interface AgentChatProblem {
  agentId: string;
  message?: string | null;
  code?: string | null;
}

export interface ChatSessionRecord {
  id: string;
  agentId: string;
  title?: string | null;
  kind?: string | null;
  lastMessageAt?: string | Date | null;
  createdAt?: string | Date | null;
  updatedAt?: string | Date | null;
}
