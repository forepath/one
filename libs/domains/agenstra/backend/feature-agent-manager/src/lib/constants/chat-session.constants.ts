import { AGENT_HANDOFF_CHAT_SESSION_KIND } from '@forepath/agenstra/shared/util-opencode-config';

/**
 * User-visible chat session kinds stored in `agent_chat_sessions`.
 * Hidden session suffixes (prompt enhance, ticket body, automation, plan) are not persisted as rows.
 * `handoff` chats are regular chats opened by the controller for a task handed over by another agent.
 */
export const AGENT_CHAT_SESSION_KINDS = ['primary', 'user', AGENT_HANDOFF_CHAT_SESSION_KIND] as const;

export type AgentChatSessionKind = (typeof AGENT_CHAT_SESSION_KINDS)[number];

/** Kinds that can be created through the chat sessions API (the primary chat is implicit). */
export const CREATABLE_AGENT_CHAT_SESSION_KINDS = ['user', AGENT_HANDOFF_CHAT_SESSION_KIND] as const;

export type CreatableAgentChatSessionKind = (typeof CREATABLE_AGENT_CHAT_SESSION_KINDS)[number];
