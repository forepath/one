import { defineJob, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { EgressEventsIngestService } from '../services/egress-events-ingest.service';

export interface EgressEventsIngestPayload {
  clientId: string;
}

const batchSize = () => parseInt(process.env.EGRESS_EVENTS_INGEST_BATCH_SIZE ?? '10', 10);

@Injectable()
export class EgressEventsIngestFinder implements JobFinder<EgressEventsIngestPayload> {
  constructor(private readonly service: EgressEventsIngestService) {}

  async find(): Promise<EgressEventsIngestPayload[]> {
    return (await this.service.findClientIdsDue(batchSize())).map((clientId) => ({ clientId }));
  }
}

@Injectable()
export class EgressEventsIngestRunner implements JobRunner<EgressEventsIngestPayload> {
  constructor(private readonly service: EgressEventsIngestService) {}

  async run({ clientId }: EgressEventsIngestPayload): Promise<void> {
    await this.service.ingestClient(clientId);
  }
}

/** Fetches the network events of the agents of a workspace. */
export const egressEventsIngestJob = defineJob<EgressEventsIngestPayload>({
  name: 'egress-events-ingest',
  queue: 'workspaces',
  schedule: { every: '30s', setting: 'EGRESS_EVENTS_INGEST_INTERVAL_MS', zeroDisables: true },
  find: EgressEventsIngestFinder,
  run: EgressEventsIngestRunner,
  id: ({ clientId }) => ['egress-events:client', clientId],
  timeout: '5m',
  visible: ['clientId'],
});
