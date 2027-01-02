import { type AgenstraEvent, toEventDate } from '@agenstra/notifications-api';

import type { TicketCommentResponseDto } from '../../dto/tickets/ticket-comment-response.dto';
import type { TicketResponseDto } from '../../dto/tickets/ticket-response.dto';
import type { TicketAutomationRunEntity } from '../../entities/ticket-automation-run.entity';

import type { AutonomyChange } from './tickets-events.types';

/** `previousClientId`: the ticket came from this workspace. Only the new one gets the event. */
export const toTicketEvent = (
  ticket: TicketResponseDto,
  { previousClientId }: { previousClientId?: string } = {},
): AgenstraEvent => ({
  clientId: ticket.clientId,
  data: {
    id: ticket.id,
    clientId: ticket.clientId,
    parentId: ticket.parentId ?? null,
    title: ticket.title,
    priority: ticket.priority,
    status: ticket.status,
    createdByUserId: ticket.createdByUserId ?? null,
    preferredChatAgentId: ticket.preferredChatAgentId ?? null,
    automationEligible: ticket.automationEligible,
    createdAt: ticket.createdAt instanceof Date ? ticket.createdAt.toISOString() : ticket.createdAt,
    updatedAt: ticket.updatedAt instanceof Date ? ticket.updatedAt.toISOString() : ticket.updatedAt,
    ...(previousClientId ? { previousClientId } : {}),
  },
});

export const toTicketCommentEvent = (clientId: string, comment: TicketCommentResponseDto): AgenstraEvent => ({
  clientId,
  data: {
    id: comment.id,
    ticketId: comment.ticketId,
    authorUserId: comment.authorUserId ?? null,
    body: comment.body,
    createdAt: toEventDate(comment.createdAt),
  },
});

/** `completed` is every end, the outcome is in `status`. Without the summary of the run. */
export const toTicketAutomationRunEvent = (run: TicketAutomationRunEntity): AgenstraEvent => ({
  clientId: run.clientId,
  data: {
    id: run.id,
    ticketId: run.ticketId,
    clientId: run.clientId,
    agentId: run.agentId,
    status: run.status,
    phase: run.phase,
    failureCode: run.failureCode ?? null,
    cancellationReason: run.cancellationReason ?? null,
    branchName: run.branchName ?? null,
    baseBranch: run.baseBranch ?? null,
    iterationCount: run.iterationCount ?? 0,
    verificationPassed: run.verificationPassed ?? null,
    startedAt: toEventDate(run.startedAt),
    finishedAt: toEventDate(run.finishedAt),
  },
});

export const toAutonomyUpdatedEvent = (change: AutonomyChange): AgenstraEvent => ({
  clientId: change.clientId,
  data: {
    clientId: change.clientId,
    agentId: change.agentId,
    enabled: change.enabled,
    changed: [...change.changed],
    updatedByUserId: change.updatedByUserId ?? null,
  },
});
