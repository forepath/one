import { defineJob, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { ClientIsolationService } from '../services/client-isolation.service';

export interface IsolationCapabilitiesPayload {
  clientId: string;
}

const batchSize = () => parseInt(process.env.ISOLATION_CAPABILITIES_BATCH_SIZE ?? '25', 10);

@Injectable()
export class IsolationCapabilitiesFinder implements JobFinder<IsolationCapabilitiesPayload> {
  constructor(private readonly service: ClientIsolationService) {}

  async find(): Promise<IsolationCapabilitiesPayload[]> {
    return (await this.service.findClientIdsDue(batchSize())).map((clientId) => ({ clientId }));
  }
}

@Injectable()
export class IsolationCapabilitiesRunner implements JobRunner<IsolationCapabilitiesPayload> {
  constructor(private readonly service: ClientIsolationService) {}

  async run({ clientId }: IsolationCapabilitiesPayload): Promise<void> {
    await this.service.refresh(clientId);
  }
}

/** Asks the computer of a workspace which kinds of isolation it offers. */
export const isolationCapabilitiesJob = defineJob<IsolationCapabilitiesPayload>({
  name: 'isolation-capabilities',
  queue: 'workspaces',
  schedule: { every: '15m', setting: 'ISOLATION_CAPABILITIES_INTERVAL_MS', zeroDisables: true },
  find: IsolationCapabilitiesFinder,
  run: IsolationCapabilitiesRunner,
  id: ({ clientId }) => ['isolation-capabilities:client', clientId],
  timeout: '5m',
  visible: ['clientId'],
});
