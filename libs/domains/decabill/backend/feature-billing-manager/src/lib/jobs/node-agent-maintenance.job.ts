import { defineJob, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { NodeAgentMaintenanceJobHandler } from '../node-agents/services/node-agent-maintenance.job-handler';

@Injectable()
export class NodeAgentMaintenanceRunner implements JobRunner<object> {
  constructor(private readonly service: NodeAgentMaintenanceJobHandler) {}

  async run(): Promise<void> {
    await this.service.run();
  }
}

/** Ends stale actions and sign-ups of node agents, reports agents that went offline and deletes old measurements. */
export const nodeAgentMaintenanceJob = defineJob({
  name: 'node-agent-maintenance',
  unitName: 'node-agent-maintenance.coordinator',
  queue: 'services',
  schedule: { every: '60s', setting: 'NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL' },
  run: NodeAgentMaintenanceRunner,
  lock: () => 'node-agent-maintenance',
  timeout: '10m',
});
