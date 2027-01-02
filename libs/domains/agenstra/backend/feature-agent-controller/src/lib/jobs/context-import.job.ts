import { defineJob, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { ContextImportOrchestratorService } from '../services/context-import-orchestrator.service';
import { ExternalImportConfigService } from '../services/external-import-config.service';

export interface ContextImportPayload {
  configId: string;
}

@Injectable()
export class ContextImportFinder implements JobFinder<ContextImportPayload> {
  constructor(private readonly configs: ExternalImportConfigService) {}

  async find(): Promise<ContextImportPayload[]> {
    const batchSize = parseInt(process.env.CONTEXT_IMPORT_SCHEDULER_CONFIG_BATCH ?? '3', 10);

    return (await this.configs.findEnabledForSchedulerBatch(batchSize)).map(({ id }) => ({ configId: id }));
  }
}

@Injectable()
export class ContextImportRunner implements JobRunner<ContextImportPayload> {
  constructor(private readonly imports: ContextImportOrchestratorService) {}

  async run({ configId }: ContextImportPayload): Promise<void> {
    await this.imports.runConfigById(configId, parseInt(process.env.CONTEXT_IMPORT_ITEM_BUDGET ?? '25', 10));
  }
}

/** Reads the next tickets and pages of an external source. */
export const contextImportJob = defineJob<ContextImportPayload>({
  name: 'context-import',
  queue: 'knowledge',
  schedule: { every: '2m', setting: 'CONTEXT_IMPORT_SCHEDULER_INTERVAL_MS', zeroDisables: true },
  find: ContextImportFinder,
  run: ContextImportRunner,
  id: ({ configId }) => ['context-import:config', configId],
  timeout: '60m',
  visible: ['configId'],
});
