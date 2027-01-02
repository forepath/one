import { type AgenstraEvent, toEventDate } from '@agenstra/notifications-api';

import type { AgentHandoffEntity } from '../../entities/agent-handoff.entity';
import type { AgentTaskRunEntity } from '../../entities/agent-task-run.entity';
import type { AgentTaskEntity } from '../../entities/agent-task.entity';

/** Without title and prompt. */
export const toAgentTaskEvent = (task: AgentTaskEntity): AgenstraEvent => ({
  clientId: task.clientId,
  data: {
    id: task.id,
    clientId: task.clientId,
    agentId: task.agentId,
    cronExpression: task.cronExpression,
    timezone: task.timezone,
    enabled: task.enabled,
    approvalStatus: task.approvedAt ? 'approved' : 'pending',
    approvedAt: toEventDate(task.approvedAt),
    approvedByUserId: task.approvedByUserId ?? null,
    createdByType: task.createdByType,
    updatedByType: task.updatedByType,
    allowedHandoffAgentIds: [...(task.allowedHandoffAgentIds ?? [])],
    allowedContentWrites: [...(task.allowedContentWrites ?? [])],
    allowedDeploymentOperations: [...(task.allowedDeploymentOperations ?? [])],
    nextRunAt: toEventDate(task.nextRunAt),
    createdAt: toEventDate(task.createdAt),
    updatedAt: toEventDate(task.updatedAt),
  },
});

/** `completed` is every end, the outcome is in `status`. Without output and transcript. */
export const toAgentTaskRunEvent = (run: AgentTaskRunEntity): AgenstraEvent => ({
  clientId: run.clientId,
  data: {
    id: run.id,
    taskId: run.taskId,
    clientId: run.clientId,
    agentId: run.agentId,
    trigger: run.trigger,
    status: run.status,
    failed: run.status === 'failed',
    scheduledFor: toEventDate(run.scheduledFor),
    startedAt: toEventDate(run.startedAt),
    finishedAt: toEventDate(run.finishedAt),
  },
});

/** `completed` is an answer or a failure, see `status`. Without title, message and answer. */
export const toAgentHandoffEvent = (handoff: AgentHandoffEntity): AgenstraEvent => ({
  clientId: handoff.clientId,
  data: {
    id: handoff.id,
    clientId: handoff.clientId,
    sourceAgentId: handoff.sourceAgentId,
    targetAgentId: handoff.targetAgentId,
    sourceChatId: handoff.sourceChatId ?? null,
    targetChatId: handoff.targetChatId ?? null,
    sourceTaskId: handoff.sourceTaskId ?? null,
    sourceTaskRunId: handoff.sourceTaskRunId ?? null,
    parentHandoffId: handoff.parentHandoffId ?? null,
    depth: handoff.depth,
    status: handoff.status,
    deliveryAttempts: handoff.deliveryAttempts ?? 0,
    delivered: !!handoff.deliveredAt,
    deliveryFailed: !!handoff.deliveryFailureMessage,
    startedAt: toEventDate(handoff.startedAt),
    finishedAt: toEventDate(handoff.finishedAt),
    deliveredAt: toEventDate(handoff.deliveredAt),
    createdAt: toEventDate(handoff.createdAt),
  },
});
