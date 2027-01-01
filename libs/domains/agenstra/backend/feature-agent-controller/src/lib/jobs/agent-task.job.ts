import { defineJob, JobEnqueuer, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { getAgentTaskRunTimeoutMs } from '../constants/agent-tasks.constants';
import { AgentTaskRunnerService } from '../services/agent-task-runner.service';
import { enqueueAgentTaskOccurrence, agentTaskTarget, type AgentTaskOccurrence } from '../utils/agent-task-queue.utils';

const MARGIN_MS = 10 * 60_000;

@Injectable()
export class AgentTaskFinder implements JobFinder<AgentTaskOccurrence> {
  constructor(
    private readonly tasks: AgentTaskRunnerService,
    private readonly jobs: JobEnqueuer,
  ) {}

  /** Enqueues on its own, in the transaction that moves the task to its next time. */
  async find(): Promise<void> {
    const batchSize = parseInt(process.env.AGENT_TASK_SCHEDULER_BATCH_SIZE ?? '25', 10);

    await this.tasks.failStaleRuns();
    await this.tasks.claimDueOccurrences(batchSize, (occurrence) => enqueueAgentTaskOccurrence(this.jobs, occurrence));
  }
}

@Injectable()
export class AgentTaskRunner implements JobRunner<AgentTaskOccurrence> {
  constructor(private readonly tasks: AgentTaskRunnerService) {}

  async run(occurrence: AgentTaskOccurrence): Promise<void> {
    await this.tasks.executeOccurrence(occurrence);
  }
}

/** Lets an agent work on a task at its time. */
export const agentTaskJob = defineJob<AgentTaskOccurrence>({
  ...agentTaskTarget,
  schedule: { every: '30s', setting: 'AGENT_TASK_SCHEDULER_INTERVAL_MS' },
  find: AgentTaskFinder,
  run: AgentTaskRunner,
  timeout: () => getAgentTaskRunTimeoutMs() + MARGIN_MS,
  visible: ['taskId', 'scheduledFor', 'trigger'],
});
