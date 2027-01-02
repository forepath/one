import { type AgenstraEvent, toEventDate } from '@agenstra/notifications-api';

import type { AttachmentResponseDto } from '../../dto/attachment.dto';
import type { ChatPlanEntity } from '../../entities/chat-plan.entity';

import type { AgentChatProblem, ChatMessageRecord, ChatSessionRecord, MessageFilterResult } from './chat-events.types';

export const toAttachmentEvent = (attachment: AttachmentResponseDto): AgenstraEvent => ({
  clientId: attachment.clientId,
  data: {
    id: attachment.id,
    clientId: attachment.clientId,
    ownerType: attachment.ownerType,
    ownerId: attachment.ownerId,
    fileName: attachment.fileName,
    contentType: attachment.contentType,
    byteSize: attachment.byteSize,
    contentSha256: attachment.contentSha256,
    createdByUserId: attachment.createdByUserId ?? null,
    createdAt: toEventDate(attachment.createdAt),
  },
});

export const toChatMessageEvent = (clientId: string, message: ChatMessageRecord): AgenstraEvent => ({
  clientId,
  data: { ...message },
});

export const toAgentChatProblemEvent = (clientId: string, problem: AgentChatProblem): AgenstraEvent => ({
  clientId,
  data: { ...problem },
});

export const toMessageFilterEvent = (clientId: string, result: MessageFilterResult): AgenstraEvent => ({
  clientId,
  data: { ...result },
});

export const toChatSessionEvent = (clientId: string, session: ChatSessionRecord): AgenstraEvent => ({
  clientId,
  data: {
    id: session.id,
    agentId: session.agentId,
    title: session.title ?? null,
    kind: session.kind ?? null,
    lastMessageAt: toEventDate(session.lastMessageAt),
    createdAt: toEventDate(session.createdAt),
    updatedAt: toEventDate(session.updatedAt),
  },
});

/** Without prompt, plan, summary and the message of the failure. */
export const toChatPlanEvent = (plan: ChatPlanEntity): AgenstraEvent => ({
  clientId: plan.clientId,
  data: {
    id: plan.id,
    clientId: plan.clientId,
    agentId: plan.agentId,
    chatId: plan.chatId,
    status: plan.status,
    phase: plan.phase,
    failureCode: plan.failureCode ?? null,
    createdByUserId: plan.createdByUserId ?? null,
    startedAt: toEventDate(plan.startedAt),
    finishedAt: toEventDate(plan.finishedAt),
  },
});
