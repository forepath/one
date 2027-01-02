import { defineJob, type JobFinder, type JobRunner } from '@forepath/shared/backend/util-queue';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable } from '@nestjs/common';

import { WORKSPACES_SETTINGS } from '../constants/workspaces.settings';
import { IsolationSummariesService } from '../services/isolation-summaries.service';

export interface IsolationCapabilitiesPayload {
  clientId: string;
}

@Injectable()
export class IsolationCapabilitiesJob
  implements JobFinder<IsolationCapabilitiesPayload>, JobRunner<IsolationCapabilitiesPayload>
{
  constructor(
    private readonly summaries: IsolationSummariesService,
    @Inject(WORKSPACES_SETTINGS.token) private readonly settings: SettingsOf<typeof WORKSPACES_SETTINGS>,
  ) {}

  async find(): Promise<IsolationCapabilitiesPayload[]> {
    return (await this.summaries.listIdsDue(this.settings.isolationBatchSize)).map((clientId) => ({ clientId }));
  }

  async run({ clientId }: IsolationCapabilitiesPayload): Promise<void> {
    await this.summaries.refresh(clientId);
  }
}

/** Asks the computer of a workspace which kinds of isolation it offers. */
export const isolationCapabilitiesJob = defineJob<IsolationCapabilitiesPayload>({
  name: 'isolation-capabilities',
  queue: 'workspaces',
  schedule: { every: '15m', setting: 'ISOLATION_CAPABILITIES_INTERVAL_MS', zeroDisables: true },
  find: IsolationCapabilitiesJob,
  run: IsolationCapabilitiesJob,
  id: ({ clientId }) => ['isolation-capabilities:client', clientId],
  timeout: '5m',
  visible: ['clientId'],
});
