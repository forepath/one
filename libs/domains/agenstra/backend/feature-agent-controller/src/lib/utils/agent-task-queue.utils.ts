import type { AgentTaskRunTrigger } from '@forepath/agenstra/shared/util-opencode-config';
import { defineJobTarget, type JobEnqueuer } from '@forepath/shared/backend';

export interface AgentTaskOccurrence {
  taskId: string;
  /** ISO-8601; together with `taskId` identifies the occurrence (unique run row, stable jobId). */
  scheduledFor: string;
  trigger: AgentTaskRunTrigger;
}

/** One occurrence of a task, worked on by its agent. */
export const agentTaskTarget = defineJobTarget<AgentTaskOccurrence>({
  name: 'agent-task',
  queue: 'agent-runs',
  id: ({ taskId, scheduledFor }) => ['agent-task', taskId, Date.parse(scheduledFor)],
});

/** Enqueue one occurrence; duplicates of an in-flight occurrence are dropped by the stable jobId. */
export async function enqueueAgentTaskOccurrence(jobs: JobEnqueuer, occurrence: AgentTaskOccurrence): Promise<void> {
  await jobs.enqueue(agentTaskTarget, occurrence);
}
