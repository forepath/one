import { DEFAULT_TENANT } from '@forepath/shared/backend/util-http-context';
import { defineJob, JobEnqueuer, type JobFinder, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import { StoredFilesBackfillService } from '../services/stored-files-backfill.service';

export interface StoredFilesBackfillPayload {
  tenantId: string;
  offset: number;
  limit: number;
}

const PAGE_SIZE = 25;

@Injectable()
export class StoredFilesBackfillJob
  implements JobFinder<StoredFilesBackfillPayload>, JobRunner<StoredFilesBackfillPayload>
{
  constructor(
    private readonly backfill: StoredFilesBackfillService,
    private readonly jobs: JobEnqueuer,
  ) {}

  async find(): Promise<StoredFilesBackfillPayload[]> {
    return (await this.backfill.hasPendingFiles()) ? [{ tenantId: DEFAULT_TENANT, offset: 0, limit: PAGE_SIZE }] : [];
  }

  async run({ tenantId, offset = 0, limit = PAGE_SIZE }: StoredFilesBackfillPayload): Promise<void> {
    const { hasMore, nextOffset } = await this.backfill.completePage(offset, limit);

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
  find: StoredFilesBackfillJob,
  findOnce: true,
  run: StoredFilesBackfillJob,
  id: ({ offset }) => ['stored-files-backfill', 'offset', offset],
  timeout: '30m',
  priority: 10,
  visible: ['offset', 'limit'],
});
