import { DEFAULT_TENANT, defineJob, JobEnqueuer, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { StoredFilesBackfillJobHandler } from '../services/stored-files-backfill.job-handler';

export interface StoredFilesBackfillPayload {
  tenantId: string;
  offset: number;
  limit: number;
}

const PAGE_SIZE = 25;

@Injectable()
export class StoredFilesBackfillFinder implements JobFinder<StoredFilesBackfillPayload> {
  constructor(private readonly handler: StoredFilesBackfillJobHandler) {}

  async find(): Promise<StoredFilesBackfillPayload[]> {
    return (await this.handler.hasPendingWork()) ? [{ tenantId: DEFAULT_TENANT, offset: 0, limit: PAGE_SIZE }] : [];
  }
}

@Injectable()
export class StoredFilesBackfillRunner implements JobRunner<StoredFilesBackfillPayload> {
  constructor(
    private readonly handler: StoredFilesBackfillJobHandler,
    private readonly jobs: JobEnqueuer,
  ) {}

  async run({ tenantId, offset = 0, limit = PAGE_SIZE }: StoredFilesBackfillPayload): Promise<void> {
    const { hasMore, nextOffset } = await this.handler.processBackfillUnit(offset, limit);

    if (hasMore) {
      await this.jobs.enqueue(storedFilesBackfillJob, {
        tenantId: tenantId ?? DEFAULT_TENANT,
        offset: nextOffset,
        limit,
      });
    }
  }
}

/** Registers files that were stored before the file list existed, one page per job. */
export const storedFilesBackfillJob = defineJob<StoredFilesBackfillPayload>({
  name: 'stored-files.backfill',
  queue: 'maintenance',
  schedule: { every: '5m', setting: 'STORED_FILES_BACKFILL_INTERVAL', id: 'stored-files-backfill' },
  per: 'tenant',
  find: StoredFilesBackfillFinder,
  findOnce: true,
  run: StoredFilesBackfillRunner,
  id: ({ offset }) => ['stored-files-backfill', 'offset', offset],
  timeout: '30m',
  priority: 10,
  visible: ['offset', 'limit'],
});
