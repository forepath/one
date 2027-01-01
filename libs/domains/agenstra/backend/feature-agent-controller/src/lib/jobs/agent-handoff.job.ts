import { defineJob, JobEnqueuer, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import {
  getAgentHandoffTurnTimeoutMs,
  AGENT_HANDOFF_RESPONSE_REPAIR_ATTEMPTS,
} from '../constants/agent-handoffs.constants';
import { AgentHandoffRunnerService } from '../services/agent-handoff-runner.service';
import { enqueueAgentHandoff, agentHandoffTarget, type AgentHandoffJob } from '../utils/agent-handoff-queue.utils';

const MARGIN_MS = 10 * 60_000;

@Injectable()
export class AgentHandoffFinder implements JobFinder<AgentHandoffJob> {
  constructor(
    private readonly handoffs: AgentHandoffRunnerService,
    private readonly jobs: JobEnqueuer,
  ) {}

  /** Enqueues on its own, because a missing delivery has an id of its own. */
  async find(): Promise<void> {
    await this.handoffs.sweep((handoff, options) => enqueueAgentHandoff(this.jobs, handoff, options));
  }
}

@Injectable()
export class AgentHandoffRunner implements JobRunner<AgentHandoffJob> {
  constructor(private readonly handoffs: AgentHandoffRunnerService) {}

  async run(handoff: AgentHandoffJob): Promise<void> {
    await this.handoffs.executeHandoff(handoff);
  }
}

/** Passes a request to another agent and brings back its answer. */
export const agentHandoffJob = defineJob<AgentHandoffJob>({
  ...agentHandoffTarget,
  schedule: { every: '60s', setting: 'AGENT_HANDOFF_SCHEDULER_INTERVAL_MS' },
  find: AgentHandoffFinder,
  run: AgentHandoffRunner,
  // The turn, its repair turns and the delivery of the answer each have the full time.
  timeout: () => getAgentHandoffTurnTimeoutMs() * (AGENT_HANDOFF_RESPONSE_REPAIR_ATTEMPTS + 2) + MARGIN_MS,
  visible: ['handoffId'],
});
