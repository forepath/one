import { defineJob, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { AutonomousRunOrchestratorService } from '../services/autonomous-run-orchestrator.service';

export interface AutonomousTicketPayload {
  ticket_id: string;
  client_id: string;
  agent_id: string;
}

@Injectable()
export class AutonomousTicketFinder implements JobFinder<AutonomousTicketPayload> {
  constructor(private readonly runs: AutonomousRunOrchestratorService) {}

  find(): Promise<AutonomousTicketPayload[]> {
    return this.runs.findCandidateIds(parseInt(process.env.AUTONOMOUS_TICKET_SCHEDULER_BATCH_SIZE ?? '5', 10));
  }
}

@Injectable()
export class AutonomousTicketRunner implements JobRunner<AutonomousTicketPayload> {
  constructor(private readonly runs: AutonomousRunOrchestratorService) {}

  async run(ticket: AutonomousTicketPayload): Promise<void> {
    await this.runs.tryStartRunForCandidate(ticket);
  }
}

/** Lets an agent work on a ticket on its own. */
export const autonomousTicketJob = defineJob<AutonomousTicketPayload>({
  name: 'autonomous-ticket',
  queue: 'agent-runs',
  schedule: { every: '60s', setting: 'AUTONOMOUS_TICKET_SCHEDULER_INTERVAL_MS' },
  find: AutonomousTicketFinder,
  run: AutonomousTicketRunner,
  id: ({ ticket_id }) => ['autonomous-ticket', ticket_id],
  // The real limit is the one chosen for the agent, at most a day; this only ends a run that hangs.
  timeout: '25h',
  visible: ['ticket_id', 'client_id', 'agent_id'],
});
